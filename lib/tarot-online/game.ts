"use client";

import {
  collection, doc, onSnapshot, runTransaction, serverTimestamp, Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { getTarotOnlineUser, getTarotOnlineFirestore } from "./online";
import { buildDeck, canConnect, shuffle, sortHand, sortNewlyDealtCards, type TarotCardData } from "../tarot-game/shared";

export type OnlineTarotCard = TarotCardData;
export type OnlineBoardCard = { card: OnlineTarotCard; cell: number; ownerUid: string };
export type OnlineGamePhase = "building" | "asking" | "voting" | "judgement" | "alliance" | "hanged" | "results" | "gameover";
export type OnlineInvite = {
  fromUid: string;
  targetUid: string;
  requestTeam: string[];
  targetTeam: string[];
  votes: Record<string, boolean>;
  forced?: boolean;
};
export type OnlineGameState = {
  roomId: string;
  status: "ACTIVE" | "COMPLETED";
  phase: OnlineGamePhase;
  round: number;
  playerOrder: string[];
  playerNames: Record<string, string>;
  boards: Record<string, OnlineBoardCard[]>;
  handCounts: Record<string, number>;
  drawPileCount: number;
  trashPileCount: number;
  firstAskingUid: string;
  dealerIndex: number;
  secondsRemaining: number;
  timerSeconds: number;
  buildStartedAt: Timestamp | null;
  phaseStartedAt: Timestamp | null;
  allianceProposerUid: string | null;
  allianceMembers: string[];
  allianceStartedAt: Timestamp | null;
  askingQueue: string[];
  askingCursor: number;
  currentAskerUid: string | null;
  alliances: string[][];
  pendingInvite: OnlineInvite | null;
  hangedHolderUid: string | null;
  hangedTargets: string[];
  winningTeam: string[];
  roundAwards: Record<string, number>;
  roundPrizeCounts: Record<string, number>;
  roundTie: boolean;
  finalRound?: boolean;
  gameWinner: string | null;
  specialCardNotice?: { id: string; card: "The Hanged Man" | "The Last Judgement"; actorUid: string; targetUid: string } | null;
  allianceResultNotice?: { id: string; requesterUid: string; rejectedBy: string; votes: { label: string; yes: number; total: number; required: number }[] } | null;
  updatedAt: Timestamp | null;
};

export type OnlineGamePiles = {
  drawPile: OnlineTarotCard[];
  trashPile: OnlineTarotCard[];
  prizePiles: Record<string, OnlineTarotCard[]>;
};

const GAME_COLLECTION = "tarotGames";
const ALLIANCE_SECONDS = 120;

function getDb() { return getTarotOnlineFirestore(); }
function gameRef(roomId: string) { return doc(getDb(), GAME_COLLECTION, roomId); }
function engineRef(roomId: string) { return doc(getDb(), GAME_COLLECTION, roomId, "private", "engine"); }
function handRef(roomId: string, uid: string) { return doc(getDb(), GAME_COLLECTION, roomId, "hands", uid); }
function nameOf(game: Record<string, any>, uid: string) { return String(game.playerNames?.[uid] ?? uid); }
function groupFor(alliances: string[][], uid: string) { return alliances.find((group) => group.includes(uid)) ?? [uid]; }
function mergeGroups(alliances: string[][], members: string[]) {
  const matching = alliances.filter((group) => group.some((uid) => members.includes(uid)));
  return [...alliances.filter((group) => !matching.includes(group)), Array.from(new Set([...members, ...matching.flat()]))];
}
// Firestore rejects nested arrays. Persist each alliance as an object containing
// its member list, while keeping the game engine's string[][] representation.
function serializeAllianceGroups(alliances: string[][]) {
  return alliances.map((members) => ({ members: Array.from(new Set(members)) }));
}
function deserializeAllianceGroups(value: unknown): string[][] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: any) => {
    if (Array.isArray(entry)) return [entry.filter((uid): uid is string => typeof uid === "string")];
    if (entry && Array.isArray(entry.members)) {
      return [entry.members.filter((uid: unknown): uid is string => typeof uid === "string")];
    }
    return [];
  });
}
function neighbours(cell: number) {
  const col = cell % 7;
  return [cell - 7, cell + 7, ...(col > 0 ? [cell - 1] : []), ...(col < 6 ? [cell + 1] : [])].filter((n) => n >= 0 && n < 35);
}
function placementIsValid(card: OnlineTarotCard, cell: number, field: OnlineBoardCard[]) {
  const adjacent = neighbours(cell).map((n) => field.find((item) => item.cell === n)).filter(Boolean) as OnlineBoardCard[];
  if (!adjacent.every((item) => canConnect(card, item.card))) return false;
  if (card.name === "The Fool" && adjacent.length > 2) return false;
  for (const neighbour of adjacent) {
    if (neighbour.card.name !== "The Fool") continue;
    if (neighbours(neighbour.cell).filter((n) => n !== cell && field.some((item) => item.cell === n)).length >= 2) return false;
  }
  return true;
}
function connectedComponents(field: OnlineBoardCard[]) {
  const byCell = new Map(field.map((item) => [item.cell, item]));
  const visited = new Set<number>();
  const components: OnlineBoardCard[][] = [];
  for (const item of field) {
    if (visited.has(item.cell)) continue;
    const component: OnlineBoardCard[] = [];
    const stack = [item.cell];
    visited.add(item.cell);
    while (stack.length) {
      const cell = stack.pop()!;
      const current = byCell.get(cell);
      if (current) component.push(current);
      for (const next of neighbours(cell)) {
        if (byCell.has(next) && !visited.has(next)) { visited.add(next); stack.push(next); }
      }
    }
    components.push(component);
  }
  return components;
}
function bestString(field: OnlineBoardCard[]) {
  return connectedComponents(field).sort((a, b) =>
    b.reduce((sum, item) => sum + item.card.points, 0) - a.reduce((sum, item) => sum + item.card.points, 0) || b.length - a.length
  )[0] ?? [];
}
type AlliancePotential = { score: number; cards: OnlineTarotCard[]; field: OnlineBoardCard[] };
const alliancePotentialCache = new Map<string, AlliancePotential>();

function bestAlliancePotential(cards: OnlineTarotCard[], seedFields: OnlineBoardCard[][] = []): AlliancePotential {
  const unique = Array.from(new Map(cards
    .filter((card) => card.name !== "The Hanged Man" && card.name !== "Judgement")
    .map((card) => [card.id, card])).values())
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!unique.length) return { score: 0, cards: [], field: [] };
  const validIds = new Set(unique.map((card) => card.id));
  const usableSeeds = seedFields.map((field) => field.filter((item) => validIds.has(item.card.id))).filter((field) => field.length > 0);
  const seedKey = usableSeeds.map((field) => field.map((item) => item.cell + ":" + item.card.id).sort().join(",")).sort().join(";");
  const cacheKey = unique.map((card) => card.id).join("|") + "#" + seedKey;
  const cached = alliancePotentialCache.get(cacheKey);
  if (cached) return cached;
  type SearchState = { field: OnlineBoardCard[]; remaining: OnlineTarotCard[]; score: number };
  const width = 7, height = 5, beamWidth = 256, expansionLimit = 85000;
  let expansions = 0;
  let best: AlliancePotential = { score: 0, cards: [], field: [] };
  const neighboursOf = (cell: number) => {
    const row = Math.floor(cell / width), col = cell % width;
    return [...(row > 0 ? [cell - width] : []), ...(row < height - 1 ? [cell + width] : []), ...(col > 0 ? [cell - 1] : []), ...(col < width - 1 ? [cell + 1] : [])];
  };
  const scoreField = (field: OnlineBoardCard[]) => field.reduce((sum, item) => sum + item.card.points, 0);
  const makeState = (field: OnlineBoardCard[]): SearchState => {
    const included = new Set(field.map((item) => item.card.id));
    return { field: field.map((item) => ({ ...item })), remaining: unique.filter((card) => !included.has(card.id)), score: scoreField(field) };
  };
  const initialCell = 17;
  const beam: SearchState[] = unique.map((card) => ({
    field: [{ card, cell: initialCell, ownerUid: "" }],
    remaining: unique.filter((item) => item.id !== card.id),
    score: card.points,
  }));
  for (const seed of usableSeeds) {
    const seedState = makeState(seed);
    const occupied = new Map(seedState.field.map((item) => [item.cell, item.card]));
    const seedIsLegal = seedState.field.every((item) => {
      const adjacent = neighboursOf(item.cell).map((cell) => occupied.get(cell)).filter((card): card is OnlineTarotCard => !!card);
      return adjacent.every((card) => canConnect(item.card, card)) && (item.card.name !== "The Fool" || adjacent.length <= 2);
    });
    if (!seedIsLegal) continue;
    if (seedState.score > best.score || (seedState.score === best.score && seedState.field.length > best.cards.length)) {
      best = { score: seedState.score, cards: seedState.field.map((item) => item.card), field: seedState.field };
    }
    beam.push(seedState);
  }
  const stateKey = (state: SearchState) =>
    state.field.map((item) => item.cell + ":" + item.card.id).sort().join("|") + "/" + state.remaining.map((card) => card.id).sort().join(",");
  let currentBeam = beam;
  while (currentBeam.length && expansions < expansionLimit) {
    const expanded: SearchState[] = [];
    for (const state of currentBeam) {
      if (state.score > best.score || (state.score === best.score && state.field.length > best.cards.length)) {
        best = { score: state.score, cards: state.field.map((item) => item.card), field: state.field };
      }
      if (!state.remaining.length) continue;
      const occupied = new Map(state.field.map((item) => [item.cell, item.card]));
      const candidateCells = Array.from(new Set(state.field.flatMap((item) => neighboursOf(item.cell)))).filter((cell) => !occupied.has(cell));
      for (const card of state.remaining) {
        for (const cell of candidateCells) {
          if (++expansions > expansionLimit) break;
          const adjacent = neighboursOf(cell).map((neighbor) => occupied.get(neighbor)).filter((neighbor): neighbor is OnlineTarotCard => !!neighbor);
          if (!adjacent.length || adjacent.length > 4 || adjacent.some((neighbor) => !canConnect(card, neighbor))) continue;
          if (card.name === "The Fool" && adjacent.length > 2) continue;
          const foolAlreadyFull = adjacent.some((neighbor) => {
            if (neighbor.name !== "The Fool") return false;
            const foolItem = state.field.find((item) => item.card.name === "The Fool");
            return !!foolItem && neighboursOf(foolItem.cell).filter((neighborCell) => occupied.has(neighborCell)).length >= 2;
          });
          if (foolAlreadyFull) continue;
          expanded.push({
            field: [...state.field, { card, cell, ownerUid: "" }],
            remaining: state.remaining.filter((item) => item.id !== card.id),
            score: state.score + card.points,
          });
        }
        if (expansions > expansionLimit) break;
      }
      if (expansions > expansionLimit) break;
    }
    if (!expanded.length) break;
    const seen = new Set<string>();
    currentBeam = expanded.sort((a, b) => b.score - a.score || b.field.length - a.field.length).filter((state) => {
      const key = stateKey(state); if (seen.has(key)) return false; seen.add(key); return true;
    }).slice(0, beamWidth);
  }
  if (alliancePotentialCache.size >= 512) {
    const oldestKey = alliancePotentialCache.keys().next().value;
    if (oldestKey) alliancePotentialCache.delete(oldestKey);
  }
  alliancePotentialCache.set(cacheKey, best);
  return best;
}

function arrangeAllianceFields(memberUids: string[], originalFields: Record<string, OnlineBoardCard[]>, preferredHost: string): Record<string, OnlineBoardCard[]> | null {
  const names = Array.from(new Set(memberUids));
  const originalItems = names.flatMap((uid) => (originalFields[uid] ?? []).map((item) => ({ ...item, owner: uid })));
  const uniqueItems = Array.from(new Map(originalItems.map((item) => [item.card.id, item])).values());
  const seedEntries = names.flatMap((owner) => connectedComponents(originalFields[owner] ?? []).map((field) => ({ owner, field })));
  const scoreOf = (field: OnlineBoardCard[]) => field.reduce((sum, item) => sum + item.card.points, 0);
  const baseline = seedEntries.filter(({ field }) => field.some((item) => item.card.name !== "The Hanged Man" && item.card.name !== "Judgement"))
    .sort((a, b) => scoreOf(b.field) - scoreOf(a.field) || b.field.length - a.field.length)[0];
  if (!baseline) return null;
  const potential = bestAlliancePotential(uniqueItems.map((item) => item.card), seedEntries.map((entry) => entry.field));
  const useBaseline = potential.score <= scoreOf(baseline.field);
  const selectedField = useBaseline ? baseline.field : potential.field;
  const selectedCards = useBaseline ? baseline.field.map((item) => item.card) : potential.cards;
  const strongestStringByOwner = new Map<string, number>();
  seedEntries.forEach(({ owner, field }) => strongestStringByOwner.set(owner, Math.max(strongestStringByOwner.get(owner) ?? 0, scoreOf(field))));
  const host = names.slice().sort((a, b) => {
    const cardCountDifference = (originalFields[b] ?? []).length - (originalFields[a] ?? []).length;
    if (cardCountDifference) return cardCountDifference;
    const stringDifference = (strongestStringByOwner.get(b) ?? 0) - (strongestStringByOwner.get(a) ?? 0);
    if (stringDifference) return stringDifference;
    if (a === preferredHost) return -1;
    if (b === preferredHost) return 1;
    return names.indexOf(a) - names.indexOf(b);
  })[0] ?? preferredHost;
  const selectedIds = new Set(selectedCards.map((card) => card.id));
  const boards: Record<string, OnlineBoardCard[]> = Object.fromEntries(names.map((uid) => [
    uid,
    uniqueItems.filter((item) => item.owner === uid && !selectedIds.has(item.card.id)).map(({ card, cell }) => ({ card, cell, ownerUid: uid })),
  ]));
  const width = 7, height = 5;
  const neighboursOf = (cell: number) => {
    const row = Math.floor(cell / width), col = cell % width;
    return [...(row > 0 ? [cell - width] : []), ...(row < height - 1 ? [cell + width] : []), ...(col > 0 ? [cell - 1] : []), ...(col < width - 1 ? [cell + 1] : [])];
  };
  const hostLeftovers = boards[host] ?? [];
  const isLegalCombined = (candidate: OnlineBoardCard[]) => {
    const combined = [...hostLeftovers, ...candidate];
    const occupied = new Map<number, OnlineTarotCard>();
    for (const item of combined) { if (occupied.has(item.cell)) return false; occupied.set(item.cell, item.card); }
    for (const item of combined) {
      const adjacent = neighboursOf(item.cell).map((cell) => occupied.get(cell)).filter((card): card is OnlineTarotCard => !!card);
      if (adjacent.some((card) => !canConnect(item.card, card))) return false;
      if (item.card.name === "The Fool" && adjacent.length > 2) return false;
    }
    return true;
  };
  let hostString: OnlineBoardCard[] | null = null;
  if (useBaseline && host === baseline.owner && isLegalCombined(selectedField)) hostString = selectedField.map((item) => ({ ...item, ownerUid: host }));
  else {
    const transforms = [
      (x: number, y: number) => [x, y] as const,
      (x: number, y: number) => [width - 1 - x, y] as const,
      (x: number, y: number) => [x, height - 1 - y] as const,
      (x: number, y: number) => [width - 1 - x, height - 1 - y] as const,
    ];
    for (const transform of transforms) {
      const transformed = selectedField.map((item) => {
        const x = item.cell % width, y = Math.floor(item.cell / width);
        const [tx, ty] = transform(x, y);
        return { card: item.card, x: tx, y: ty };
      });
      const minX = Math.min(...transformed.map((item) => item.x)), maxX = Math.max(...transformed.map((item) => item.x));
      const minY = Math.min(...transformed.map((item) => item.y)), maxY = Math.max(...transformed.map((item) => item.y));
      for (let offsetY = -minY; offsetY <= height - 1 - maxY && !hostString; offsetY++) {
        for (let offsetX = -minX; offsetX <= width - 1 - maxX && !hostString; offsetX++) {
          const candidate = transformed.map((item) => ({ card: item.card, cell: (item.y + offsetY) * width + item.x + offsetX, ownerUid: host }));
          if (isLegalCombined(candidate)) hostString = candidate;
        }
      }
      if (hostString) break;
    }
  }
  if (!hostString && !useBaseline) {
    const fallbackHost = baseline.owner;
    const baselineIds = new Set(baseline.field.map((item) => item.card.id));
    const fallbackBoards: Record<string, OnlineBoardCard[]> = Object.fromEntries(names.map((uid) => [
      uid,
      originalItems.filter((item) => item.owner === uid && !baselineIds.has(item.card.id)).map(({ card, cell }) => ({ card, cell, ownerUid: uid })),
    ]));
    const fallbackLeftovers = fallbackBoards[fallbackHost] ?? [];
    const occupied = new Set(fallbackLeftovers.map((item) => item.cell));
    const fallback = baseline.field.map((item) => ({ ...item, ownerUid: fallbackHost }));
    if (fallback.every((item) => !occupied.has(item.cell))) {
      const combined = [...fallbackLeftovers, ...fallback];
      const map = new Map(combined.map((item) => [item.cell, item.card]));
      const valid = combined.every((item) => {
        const adjacent = neighboursOf(item.cell).map((cell) => map.get(cell)).filter((card): card is OnlineTarotCard => !!card);
        return adjacent.every((card) => canConnect(item.card, card)) && (item.card.name !== "The Fool" || adjacent.length <= 2);
      });
      if (valid) { fallbackBoards[fallbackHost] = [...fallbackLeftovers, ...fallback]; return fallbackBoards; }
    }
  }
  if (!hostString) return null;
  boards[host] = [...hostLeftovers, ...hostString];
  return boards;
}

function autoArrangeAllianceBoards(boards: Record<string, OnlineBoardCard[]>, members: string[], proposer: string) {
  const arrangedAlliance = arrangeAllianceFields(members, boards, proposer);
  // Only alliance-member boards are rearranged. Preserve every non-member's board.
  return arrangedAlliance ? { ...boards, ...arrangedAlliance } : boards;
}

function emptyGame(input: { roomId: string; players: { uid: string; username: string }[]; timerSeconds: number; firstUid: string; dealerIndex: number; drawPile: OnlineTarotCard[] }) {
  const names = Object.fromEntries(input.players.map((player) => [player.uid, player.username]));
  return {
    roomId: input.roomId, status: "ACTIVE" as const, phase: "building" as const, round: 1,
    playerOrder: input.players.map((player) => player.uid), playerNames: names,
    boards: Object.fromEntries(input.players.map((player) => [player.uid, []])),
    handCounts: Object.fromEntries(input.players.map((player) => [player.uid, 9])),
    drawPileCount: input.drawPile.length, trashPileCount: 0,
    firstAskingUid: input.firstUid, dealerIndex: input.dealerIndex, secondsRemaining: input.timerSeconds,
    timerSeconds: input.timerSeconds, buildStartedAt: Timestamp.now(), phaseStartedAt: null,
    allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null,
    askingQueue: [], askingCursor: 0, currentAskerUid: null, alliances: [],
    pendingInvite: null, hangedHolderUid: null, hangedTargets: [],
    winningTeam: [], roundAwards: {}, roundPrizeCounts: {}, roundTie: false, gameWinner: null,
    updatedAt: null,
  };
}

export async function initializeTarotOnlineGame(input: {
  roomId: string; creatorUid: string; settings: { playerCount: number; timerMinutes: number; deckCount: number };
  players: { uid: string; username: string; role: "PLAYER" | "SPECTATOR" }[];
}) {
  const db = getDb(); const user = await getTarotOnlineUser();
  if (user.uid !== input.creatorUid) throw new Error("Only the room creator can initialize the game.");
  const players = input.players.filter((player) => player.role === "PLAYER");
  if (players.length !== input.settings.playerCount) throw new Error("Waiting for all player seats to fill.");
  const game = doc(db, GAME_COLLECTION, input.roomId);
  const engine = doc(db, GAME_COLLECTION, input.roomId, "private", "engine");
  const deck = shuffle(buildDeck(input.settings.deckCount)) as OnlineTarotCard[];
  const dealerIndex = 0;
  const firstIndex = Math.floor(Math.random() * players.length);
  const hands: Record<string, OnlineTarotCard[]> = Object.fromEntries(players.map((player) => [player.uid, []]));
  for (let pass = 0; pass < 9; pass++) for (let offset = 1; offset <= players.length; offset++) {
    const recipient = players[(dealerIndex + offset) % players.length];
    const card = deck.shift(); if (card) hands[recipient.uid].push(card);
  }
  await runTransaction(db, async (tx) => {
    const existing = await tx.get(game); if (existing.exists()) return;
    const state = emptyGame({ roomId: input.roomId, players, timerSeconds: input.settings.timerMinutes * 60, firstUid: players[firstIndex].uid, dealerIndex, drawPile: deck });
    tx.set(game, state);
    tx.set(doc(db, "tarotRooms", input.roomId, "messages", "system-turn-order"), {
      uid: "system", username: "TAROCCHI",
      text: "Starting Turn Order: " + players.map((player) => player.username).join(" → "),
      system: true, createdAt: serverTimestamp(),
    });
    tx.set(engine, { drawPile: deck, trashPile: [], prizePiles: Object.fromEntries(players.map((player) => [player.uid, []])), creatorUid: user.uid, createdAt: serverTimestamp() });
    players.forEach((player) => tx.set(handRef(input.roomId, player.uid), { cards: sortHand(hands[player.uid]), updatedAt: serverTimestamp() }));
  });
}

export function watchTarotOnlineDrawPile(roomId: string, callback: (cards: OnlineTarotCard[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(engineRef(roomId), (snap) => callback(snap.exists() ? (snap.data().drawPile ?? []) as OnlineTarotCard[] : []), (error) => onError?.(error));
}
export function watchTarotOnlinePiles(roomId: string, callback: (piles: OnlineGamePiles) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(engineRef(roomId), (snap) => {
    const data = snap.data() ?? {};
    callback({ drawPile: (data.drawPile ?? []) as OnlineTarotCard[], trashPile: (data.trashPile ?? []) as OnlineTarotCard[], prizePiles: (data.prizePiles ?? {}) as Record<string, OnlineTarotCard[]> });
  }, (error) => onError?.(error));
}
export function watchTarotOnlineGame(roomId: string, callback: (state: OnlineGameState | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(gameRef(roomId), (snap) => {
    if (!snap.exists()) { callback(null); return; }
    const d = snap.data();
    callback({
      roomId, status: d.status === "COMPLETED" ? "COMPLETED" : "ACTIVE",
      phase: (d.phase ?? "building") as OnlineGamePhase, round: Number(d.round ?? 1),
      playerOrder: Array.isArray(d.playerOrder) ? d.playerOrder : [], playerNames: d.playerNames ?? {},
      boards: d.boards ?? {}, handCounts: d.handCounts ?? {},
      drawPileCount: Number(d.drawPileCount ?? 0), trashPileCount: Number(d.trashPileCount ?? 0),
      firstAskingUid: String(d.firstAskingUid ?? ""), dealerIndex: Number(d.dealerIndex ?? 0),
      secondsRemaining: Number(d.secondsRemaining ?? 0), timerSeconds: Number(d.timerSeconds ?? 180),
      buildStartedAt: d.buildStartedAt instanceof Timestamp ? d.buildStartedAt : null,
      phaseStartedAt: d.phaseStartedAt instanceof Timestamp ? d.phaseStartedAt : null,
      allianceProposerUid: typeof d.allianceProposerUid === "string" ? d.allianceProposerUid : null,
      allianceMembers: Array.isArray(d.allianceMembers) ? d.allianceMembers : [],
      allianceStartedAt: d.allianceStartedAt instanceof Timestamp ? d.allianceStartedAt : null,
      askingQueue: Array.isArray(d.askingQueue) ? d.askingQueue : [], askingCursor: Number(d.askingCursor ?? 0),
      currentAskerUid: typeof d.currentAskerUid === "string" ? d.currentAskerUid : null,
      alliances: deserializeAllianceGroups(d.alliances), pendingInvite: d.pendingInvite ?? null,
      hangedHolderUid: typeof d.hangedHolderUid === "string" ? d.hangedHolderUid : null,
      hangedTargets: Array.isArray(d.hangedTargets) ? d.hangedTargets : [],
      winningTeam: Array.isArray(d.winningTeam) ? d.winningTeam : [],
      roundAwards: d.roundAwards ?? {}, roundPrizeCounts: d.roundPrizeCounts ?? {},
      roundTie: Boolean(d.roundTie), finalRound: Boolean(d.finalRound), gameWinner: typeof d.gameWinner === "string" ? d.gameWinner : null,
      specialCardNotice: d.specialCardNotice && typeof d.specialCardNotice.id === "string" ? d.specialCardNotice : null,
      allianceResultNotice: d.allianceResultNotice && typeof d.allianceResultNotice.id === "string" ? { id: d.allianceResultNotice.id, requesterUid: typeof d.allianceResultNotice.requesterUid === "string" ? d.allianceResultNotice.requesterUid : "", rejectedBy: typeof d.allianceResultNotice.rejectedBy === "string" ? d.allianceResultNotice.rejectedBy : "A player", votes: Array.isArray(d.allianceResultNotice.votes) ? d.allianceResultNotice.votes : [] } : null,
      updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt : null,
    });
  }, (error) => onError?.(error));
}
export function watchTarotOnlineHand(roomId: string, uid: string, callback: (cards: OnlineTarotCard[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(handRef(roomId, uid), (snap) => callback(snap.exists() && Array.isArray(snap.data().cards) ? snap.data().cards as OnlineTarotCard[] : []), (error) => onError?.(error));
}

export async function reorderTarotOnlineHand(roomId: string, orderedCardIds: string[]) {
  const user = await getTarotOnlineUser(); const db = getDb();
  const game = gameRef(roomId); const hand = handRef(roomId, user.uid);
  await runTransaction(db, async (tx) => {
    const [gameSnap, handSnap] = await Promise.all([tx.get(game), tx.get(hand)]);
    if (!gameSnap.exists() || !handSnap.exists()) throw new Error("The game is not ready.");
    if (gameSnap.data().phase !== "building") throw new Error("The building phase has ended.");
    const cards = (handSnap.data().cards ?? []) as OnlineTarotCard[];
    const byId = new Map(cards.map((card) => [card.id, card]));
    const included = new Set<string>();
    const reordered = orderedCardIds.flatMap((id) => {
      const card = byId.get(id);
      if (!card || included.has(id)) return [];
      included.add(id);
      return [card];
    });
    cards.forEach((card) => { if (!included.has(card.id)) reordered.push(card); });
    tx.update(hand, { cards: reordered, updatedAt: serverTimestamp() });
  });
}

export async function placeTarotOnlineCard(roomId: string, cell: number, cardId: string) {
  if (!Number.isInteger(cell) || cell < 0 || cell >= 35) throw new Error("Choose a valid board space.");
  const user = await getTarotOnlineUser(); const db = getDb(); const game = gameRef(roomId); const hand = handRef(roomId, user.uid);
  await runTransaction(db, async (tx) => {
    const [gs, hs] = await Promise.all([tx.get(game), tx.get(hand)]);
    if (!gs.exists() || !hs.exists()) throw new Error("The game is not ready.");
    const state = gs.data(); const cards = (hs.data().cards ?? []) as OnlineTarotCard[];
    if (state.phase !== "building") throw new Error("The building phase has ended.");
    const boards = state.boards ?? {}; const field = (boards[user.uid] ?? []) as OnlineBoardCard[];
    if (field.some((item) => item.cell === cell)) throw new Error("That board space is occupied.");
    const card = cards.find((item) => item.id === cardId);
    if (!card) throw new Error("That card is no longer in your hand.");
    if (card.name === "The Hanged Man" || card.name === "Judgement") throw new Error("This card is a wild card that cannot be placed.");
    if (!placementIsValid(card, cell, field)) throw new Error("That placement would create an invalid connection.");
    tx.update(hand, { cards: cards.filter((item) => item.id !== cardId), updatedAt: serverTimestamp() });
    tx.update(game, { [`boards.${user.uid}`]: [...field, { card, cell, ownerUid: user.uid }], [`handCounts.${user.uid}`]: Math.max(0, cards.length - 1), updatedAt: serverTimestamp() });
  });
}
export async function returnTarotOnlineCard(roomId: string, cell: number) {
  const user = await getTarotOnlineUser(); const db = getDb(); const game = gameRef(roomId); const hand = handRef(roomId, user.uid);
  await runTransaction(db, async (tx) => {
    const [gs, hs] = await Promise.all([tx.get(game), tx.get(hand)]);
    if (!gs.exists() || !hs.exists()) throw new Error("The game is not ready.");
    const state = gs.data(); if (state.phase !== "building") throw new Error("The building phase has ended.");
    const cards = (hs.data().cards ?? []) as OnlineTarotCard[]; const boards = state.boards ?? {};
    const field = (boards[user.uid] ?? []) as OnlineBoardCard[]; const placed = field.find((item) => item.cell === cell); if (!placed) return;
    tx.update(hand, { cards: [...cards, placed.card], updatedAt: serverTimestamp() });
    tx.update(game, { [`boards.${user.uid}`]: field.filter((item) => item.cell !== cell), [`handCounts.${user.uid}`]: cards.length + 1, updatedAt: serverTimestamp() });
  });
}

export async function advanceTarotOnlinePhaseIfExpired(roomId: string) {
  const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data();
    if (state.phase !== "building" || !(state.buildStartedAt instanceof Timestamp)) return;
    if (Date.now() < state.buildStartedAt.toMillis() + Number(state.timerSeconds ?? 180) * 1000) return;
    const order = (state.playerOrder ?? []) as string[];
    const first = Math.max(0, order.indexOf(String(state.firstAskingUid ?? order[0])));
    const boards = { ...((state.boards ?? {}) as Record<string, OnlineBoardCard[]>) };
    const handSnaps = await Promise.all(order.map((uid) => tx.get(handRef(roomId, uid))));
    const hands: Record<string, OnlineTarotCard[]> = {};
    handSnaps.forEach((snap, index) => { hands[order[index]] = (snap.data()?.cards ?? []) as OnlineTarotCard[]; });

    // Match Practice: if a player reaches the end of the building timer without
    // placing anything, place one randomly selected card from their hand.
    for (const uid of order) {
      if ((boards[uid] ?? []).length > 0 || !hands[uid].length) continue;
      const forced = hands[uid][Math.floor(Math.random() * hands[uid].length)];
      const openCell = Array.from({ length: 35 }, (_, cell) => cell).find((cell) =>
        !(boards[uid] ?? []).some((item) => item.cell === cell)
      );
      if (openCell === undefined) continue;
      boards[uid] = [{ card: forced, cell: openCell, ownerUid: uid }];
      hands[uid] = hands[uid].filter((card) => card.id !== forced.id);
      tx.update(handRef(roomId, uid), { cards: hands[uid], updatedAt: serverTimestamp() });
    }

    const queue = order.map((_, index) => order[(first - index + order.length) % order.length])
      .filter((uid) => (boards[uid] ?? []).length > 0 || hands[uid].some((card) => card.name !== "The Hanged Man" && card.name !== "Judgement"));
    const handCounts = Object.fromEntries(order.map((uid) => [uid, hands[uid].length]));
    if (!queue.length) {
      await completeAskingInTransaction(tx, roomId, { ...state, boards, handCounts, phase: "asking", askingQueue: [], askingCursor: 0, currentAskerUid: null });
      return;
    }
    tx.update(ref, { boards, handCounts, phase: "asking", phaseStartedAt: Timestamp.now(), askingQueue: queue, askingCursor: 0, currentAskerUid: queue[0], secondsRemaining: 0, updatedAt: serverTimestamp() });
  });
}
export async function passTarotOnlineAskingTurn(roomId: string) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data();
    if (state.phase !== "asking" || state.currentAskerUid !== user.uid) throw new Error("It is not your alliance turn.");
    const queue = state.askingQueue as string[]; const next = Number(state.askingCursor ?? 0) + 1;
    if (next >= queue.length) await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next });
    else tx.update(ref, { askingCursor: next, currentAskerUid: queue[next], phaseStartedAt: Timestamp.now(), updatedAt: serverTimestamp() });
    tx.set(doc(collection(db, "tarotRooms", roomId, "messages")), {
      uid: "system", username: "TAROCCHI",
      text: String(state.playerNames?.[user.uid] ?? "Player") + " did not form an alliance.",
      system: true, createdAt: serverTimestamp(),
    });
  });
}

export async function submitTarotOnlineAllianceInvite(roomId: string, targetUid: string) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) throw new Error("The game is not ready.");
    const state = snap.data(); if (state.phase !== "asking" || state.currentAskerUid !== user.uid) throw new Error("It is not your alliance turn.");
    const order = state.playerOrder as string[]; if (!order.includes(targetUid) || targetUid === user.uid) throw new Error("Choose another player.");
    const alliances = deserializeAllianceGroups(state.alliances);
    const requestTeam = groupFor(alliances, user.uid); const targetTeam = groupFor(alliances, targetUid);
    if (requestTeam.some((uid) => targetTeam.includes(uid))) throw new Error("That player is already in your alliance.");
    const votes: Record<string, boolean> = { [user.uid]: true };
    tx.update(ref, { phase: "voting", pendingInvite: { fromUid: user.uid, targetUid, requestTeam, targetTeam, votes }, updatedAt: serverTimestamp() });
  });
}

export async function voteTarotOnlineAllianceInvite(roomId: string, accept: boolean) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) throw new Error("The game is not ready.");
    const state = snap.data(); const invite = state.pendingInvite as OnlineInvite | null;
    if (state.phase !== "voting" || !invite) throw new Error("There is no active alliance invitation.");
    if (![...invite.requestTeam, ...invite.targetTeam].includes(user.uid)) throw new Error("You are not part of either alliance team.");
    const existingVotes = invite.votes ?? {};
    if (typeof existingVotes[user.uid] === "boolean") throw new Error("You have already voted on this invitation.");
    const votes = { ...existingVotes, [user.uid]: accept };
    const countTeamVotes = (members: string[]) => {
      const yes = members.filter((uid) => votes[uid] === true).length;
      const no = members.filter((uid) => votes[uid] === false).length;
      const required = Math.floor(members.length / 2) + 1;
      return { approved: yes >= required, rejected: no > members.length - required };
    };
    const requestVote = countTeamVotes(invite.requestTeam);
    const targetVote = countTeamVotes(invite.targetTeam);
    const queue = (state.askingQueue ?? []) as string[];
    const next = Number(state.askingCursor ?? 0) + 1;
    const declineInvite = async (notice?: { id: string; requesterUid: string; rejectedBy: string; votes: { label: string; yes: number; total: number; required: number }[] }) => {
      if (next >= queue.length) {
        await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, pendingInvite: null, ...(notice ? { allianceResultNotice: notice } : {}) });
      } else {
        tx.update(ref, {
          phase: "asking", askingCursor: next, currentAskerUid: queue[next],
          phaseStartedAt: Timestamp.now(), pendingInvite: null,
          ...(notice ? { allianceResultNotice: notice } : {}), updatedAt: serverTimestamp(),
        });
      }
    };

    // The proposer may invoke The Last Judgement when either team's majority
    // rejects the proposal, including rejection by their own requesting team.
    if (requestVote.rejected || targetVote.rejected) {
      const proposerHandSnap = await tx.get(handRef(roomId, invite.fromUid));
      const proposerCards = (proposerHandSnap.data()?.cards ?? []) as OnlineTarotCard[];
      if (proposerCards.some((card) => card.name === "Judgement")) {
        tx.update(ref, {
          phase: "judgement",
          pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp(),
        });
        tx.set(doc(collection(db, "tarotRooms", roomId, "messages")), {
          uid: "system", username: "TAROCCHI",
          text: "The alliance invitation was declined by majority vote.",
          system: true, createdAt: serverTimestamp(),
        });
      } else {
        const rejectedTeams = [
          ...(requestVote.rejected ? [{ label: invite.requestTeam.map((uid) => state.playerNames?.[uid] ?? "Player").join(" + "), members: invite.requestTeam }] : []),
          ...(targetVote.rejected ? [{ label: invite.targetTeam.map((uid) => state.playerNames?.[uid] ?? "Player").join(" + "), members: invite.targetTeam }] : []),
        ];
        const rejectedBy = rejectedTeams.map(({ label }) => label).join(" + ");
        const voteDetails = rejectedTeams.map(({ label, members }) => ({
          label,
          yes: members.filter((uid) => votes[uid] === true).length,
          total: members.length,
          required: Math.floor(members.length / 2) + 1,
        }));
        const noticeId = "alliance-rejected-" + Date.now() + "-" + user.uid;
        await declineInvite({ id: noticeId, requesterUid: invite.fromUid, rejectedBy, votes: voteDetails });
        tx.set(doc(collection(db, "tarotRooms", roomId, "messages")), {
          uid: "system", username: "TAROCCHI",
          text: "The alliance invitation was declined by majority vote.",
          system: true, createdAt: serverTimestamp(),
        });
      }
      return;
    }

    // Both alliances must independently reach a majority before they merge.
    if (requestVote.approved && targetVote.approved) {
      const members = [...new Set([...invite.requestTeam, ...invite.targetTeam, invite.fromUid])];
      const startedAt = Timestamp.now();
      tx.update(ref, {
        phase: "alliance", alliances: serializeAllianceGroups(mergeGroups(deserializeAllianceGroups(state.alliances), members)),
        allianceProposerUid: invite.fromUid, allianceMembers: members,
        allianceStartedAt: startedAt, phaseStartedAt: startedAt,
        pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp(),
      });
      tx.set(doc(collection(db, "tarotRooms", roomId, "messages")), {
        uid: "system", username: "TAROCCHI",
        text: members.map((uid) => String(state.playerNames?.[uid] ?? "Player")).join(" + ") + " have joined an alliance!",
        system: true, createdAt: serverTimestamp(),
      });
      return;
    }

    // Keep collecting votes while either team's majority is still undecided.
    tx.update(ref, { pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp() });
  });
}
export async function resolveTarotOnlineJudgement(roomId: string, useIt: boolean, forceSkip = false) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) throw new Error("The game is not ready.");
    const state = snap.data(); const invite = state.pendingInvite as OnlineInvite | null;
    if (state.phase !== "judgement" || !invite || (!forceSkip && invite.fromUid !== user.uid)) throw new Error("You cannot resolve this Judgement decision.");
    const queue = state.askingQueue as string[]; const next = Number(state.askingCursor ?? 0) + 1;
    if (!useIt) {
      if (next >= queue.length) await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, pendingInvite: null });
      else tx.update(ref, { phase: "asking", askingCursor: next, currentAskerUid: queue[next], phaseStartedAt: Timestamp.now(), pendingInvite: null, updatedAt: serverTimestamp() });
      return;
    }
    const hand = handRef(roomId, user.uid); const handSnap = await tx.get(hand);
    const cards = (handSnap.data()?.cards ?? []) as OnlineTarotCard[];
    if (!cards.some((card) => card.name === "Judgement")) throw new Error("The Last Judgement is no longer in your hand.");
    const remainingCards = cards.filter((card) => card.name !== "Judgement");
    const members = [...new Set([...invite.requestTeam, ...invite.targetTeam, invite.fromUid])];
    const startedAt = state.phaseStartedAt instanceof Timestamp ? state.phaseStartedAt : Timestamp.now();
    tx.update(hand, { cards: remainingCards, updatedAt: serverTimestamp() });
    tx.update(ref, {
      phase: "alliance", alliances: serializeAllianceGroups(mergeGroups(deserializeAllianceGroups(state.alliances), members)),
      allianceProposerUid: invite.fromUid, allianceMembers: members,
      allianceStartedAt: startedAt,
      phaseStartedAt: startedAt,
      pendingInvite: { ...invite, forced: true },
      specialCardNotice: { id: "judgement-" + Date.now(), card: "The Last Judgement", actorUid: invite.fromUid, targetUid: invite.targetUid },
      [`handCounts.${user.uid}`]: remainingCards.length,
      updatedAt: serverTimestamp(),
    });
    tx.set(doc(collection(db, "tarotRooms", roomId, "messages")), {
      uid: "system", username: "TAROCCHI",
      text: members.map((uid) => String(state.playerNames?.[uid] ?? "Player")).join(" + ") + " have joined an alliance!",
      system: true, createdAt: serverTimestamp(),
    });
  });
}

export async function moveTarotOnlineAllianceCard(roomId: string, fromUid: string, fromCell: number, toUid: string, toCell: number) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) throw new Error("The game is not ready.");
    const state = snap.data();
    if (state.phase !== "alliance" || state.allianceProposerUid !== user.uid) throw new Error("Only the alliance proposer can rearrange these cards.");
    const startedAt = state.allianceStartedAt instanceof Timestamp ? state.allianceStartedAt.toMillis() : 0;
    if (!startedAt || Date.now() >= startedAt + ALLIANCE_SECONDS * 1000) throw new Error("The two-minute alliance timer has ended.");
    if (!Number.isInteger(fromCell) || fromCell < 0 || fromCell >= 35 || !Number.isInteger(toCell) || toCell < 0 || toCell >= 35) throw new Error("Choose a valid board space.");
    const proposerUid = String(state.allianceProposerUid ?? "");
    const editableMembers = new Set([
      ...((state.allianceMembers ?? []) as string[]),
      proposerUid,
      ...groupFor(deserializeAllianceGroups(state.alliances), proposerUid),
    ]);
    if (!editableMembers.has(fromUid) || !editableMembers.has(toUid)) throw new Error("Cards can only move between alliance members' boards.");
    const boards = state.boards ?? {}; const source = (boards[fromUid] ?? []) as OnlineBoardCard[]; const destination = (boards[toUid] ?? []) as OnlineBoardCard[];
    const item = source.find((entry) => entry.cell === fromCell); if (!item) throw new Error("That card is no longer in that space.");
    const destWithout = destination.filter((entry) => !(fromUid === toUid && entry.cell === fromCell));
    if (destWithout.some((entry) => entry.cell === toCell)) throw new Error("That board space is occupied.");
    if (!placementIsValid(item.card, toCell, destWithout)) throw new Error("That placement would create an invalid connection.");
    const nextSource = source.filter((entry) => entry.cell !== fromCell);
    const moved = { ...item, cell: toCell, ownerUid: toUid };
    const nextDestination = fromUid === toUid ? [...nextSource, moved] : [...destination, moved];
    tx.update(ref, { [`boards.${fromUid}`]: fromUid === toUid ? nextDestination : nextSource, [`boards.${toUid}`]: nextDestination, updatedAt: serverTimestamp() });
  });
}

async function completeAskingInTransaction(tx: any, roomId: string, state: Record<string, any>, excludedUid: string | null = null, skipHangedUid: string | null = null, specialCardNotice: Record<string, string> | null = null, preloaded?: { privateData: Record<string, any>; hands: Record<string, OnlineTarotCard[]> }) {
  const engine = engineRef(roomId);
  const privateData = preloaded?.privateData ?? (await tx.get(engine)).data() ?? {};
  const drawPile = (privateData.drawPile ?? []) as OnlineTarotCard[];
  const trashPile = (privateData.trashPile ?? []) as OnlineTarotCard[];
  const prizePiles = (privateData.prizePiles ?? {}) as Record<string, OnlineTarotCard[]>;
  const order = state.playerOrder as string[];
  const alliances = deserializeAllianceGroups(state.alliances);
  const groups = order.map((uid) => groupFor(alliances, uid)).filter((group, index, all) => all.findIndex((other) => other.slice().sort().join("|") === group.slice().sort().join("|")) === index);
  const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
  const teamScores = groups.map((members) => ({ members, score: Math.max(0, ...members.map((uid) => bestString(boards[uid] ?? []).reduce((sum, item) => sum + item.card.points, 0))) }));
  const high = Math.max(0, ...teamScores.map((team) => team.score));
  const winners = high > 0 ? teamScores.filter((team) => team.score === high) : [];
  const hands: Record<string, OnlineTarotCard[]> = preloaded?.hands ?? {};
  if (!preloaded) {
    const handSnaps = await Promise.all(order.map((uid) => tx.get(handRef(roomId, uid))));
    handSnaps.forEach((snap, index) => { hands[order[index]] = (snap.data()?.cards ?? []) as OnlineTarotCard[]; });
  }
  const playersHoldingCards = order.filter((uid) => hands[uid].length > 0).length;
  const finalRound = drawPile.length === 0 && playersHoldingCards <= 1;
  if (winners.length !== 1) {
    const cards = Object.values(boards).flat().map((item) => item.card);
    tx.update(engine, { trashPile: [...trashPile, ...cards], prizePiles, drawPile });
    tx.update(gameRef(roomId), { phase: "results", winningTeam: [], roundAwards: {}, roundPrizeCounts: {}, roundTie: winners.length > 1, finalRound, trashPileCount: trashPile.length + cards.length, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, ...(specialCardNotice ? { specialCardNotice } : {}), ...(state.allianceResultNotice ? { allianceResultNotice: state.allianceResultNotice } : {}), updatedAt: serverTimestamp() });
    return;
  }
  const winningMembers = winners[0].members;
  const hangedHolders: string[] = [];
  hands && Object.entries(hands).forEach(([uid, cards]) => {
    if (uid !== skipHangedUid && cards.some((card) => card.name === "The Hanged Man")) hangedHolders.push(uid);
  });
  const hangedHolder = hangedHolders[0] ?? null;
  const hasHangedTarget = winningMembers.some((uid) => uid !== hangedHolder);
  if (hangedHolder && hasHangedTarget && excludedUid === null) {
    tx.update(gameRef(roomId), { phase: "hanged", hangedHolderUid: hangedHolder, hangedTargets: winningMembers.filter((uid) => uid !== hangedHolder), winningTeam: winningMembers, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, ...(state.allianceResultNotice ? { allianceResultNotice: state.allianceResultNotice } : {}), updatedAt: serverTimestamp() });
    return;
  }
  const fieldCards = Object.values(boards).flat().map((item) => item.card);
  const prizeCards = fieldCards.filter((card) => card.kind !== "WC");
  const discarded = fieldCards.filter((card) => card.kind === "WC");
  const clockwise = [...order.slice(state.dealerIndex ?? 0), ...order.slice(0, state.dealerIndex ?? 0)].filter((uid) => winningMembers.includes(uid));
  const awards: Record<string, number> = {}; const counts: Record<string, number> = {};
  const roundPiles: Record<string, OnlineTarotCard[]> = {};
  shuffle(prizeCards).forEach((card, index) => {
    const recipient = clockwise[index % clockwise.length];
    if (recipient === excludedUid) discarded.push(card);
    else { (roundPiles[recipient] ??= []).push(card); }
  });
  Object.entries(roundPiles).forEach(([uid, cards]) => {
    (prizePiles[uid] ??= []).push(...cards);
    awards[uid] = cards.reduce((sum, card) => sum + card.points, 0);
    counts[uid] = cards.length;
  });
  const nextTrash = [...trashPile, ...discarded];
  tx.update(engine, { trashPile: nextTrash, prizePiles, drawPile });
  tx.set(doc(collection(getDb(), "tarotRooms", roomId, "messages")), {
    uid: "system", username: "TAROCCHI",
    text: winningMembers.map((uid) => String(state.playerNames?.[uid] ?? "Player")).join(" + ") + " won the round and added " + Object.values(counts).reduce((sum, count) => sum + count, 0) + " cards to their prize pile!",
    system: true, createdAt: serverTimestamp(),
  });
  tx.update(gameRef(roomId), {
    phase: "results", winningTeam: winningMembers, roundAwards: awards, roundPrizeCounts: counts, roundTie: false,
    hangedHolderUid: null, hangedTargets: [], trashPileCount: nextTrash.length,
    allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null,
    ...(specialCardNotice ? { specialCardNotice } : {}),
    ...(state.allianceResultNotice ? { allianceResultNotice: state.allianceResultNotice } : {}),
    finalRound, updatedAt: serverTimestamp(),
  });
}

export async function finishTarotOnlineAlliance(roomId: string, forceAuto = false) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data(); if (state.phase !== "alliance") return;
    const proposer = String(state.allianceProposerUid ?? "");
    const started = state.allianceStartedAt instanceof Timestamp ? state.allianceStartedAt.toMillis() : 0;
    const expired = Date.now() >= started + ALLIANCE_SECONDS * 1000;
    if (!forceAuto && user.uid !== proposer) throw new Error("Only the alliance proposer can end this turn.");
    if (forceAuto && !expired) return;
    if (forceAuto) {
      const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
      const members = state.allianceMembers as string[];
      state.boards = autoArrangeAllianceBoards(boards, members, proposer);
    }
    const queue = state.askingQueue as string[]; const next = Number(state.askingCursor ?? 0) + 1;
    if (next >= queue.length) {
      await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null });
    } else {
      tx.update(ref, { boards: state.boards, phase: "asking", askingCursor: next, currentAskerUid: queue[next], phaseStartedAt: Timestamp.now(), allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, updatedAt: serverTimestamp() });
    }
  });
}

export async function resolveTarotOnlineAllianceTimer(roomId: string, proposerConnected: boolean) {
  const db = getDb(); const ref = gameRef(roomId);
  const timeoutMessageRef = doc(collection(db, "tarotRooms", roomId, "messages"));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data();
    const now = Date.now();
    const startedAt = state.phaseStartedAt instanceof Timestamp ? state.phaseStartedAt.toMillis() : 0;
    const expired = !!startedAt && now >= startedAt + ALLIANCE_SECONDS * 1000;
    const queue = (state.askingQueue ?? []) as string[];
    const next = Number(state.askingCursor ?? 0) + 1;

    if (state.phase === "hanged") {
      if (!expired) return;
      await completeAskingInTransaction(tx, roomId, state, null, String(state.hangedHolderUid ?? ""));
      return;
    }

    if (state.phase === "asking" || state.phase === "voting" || state.phase === "judgement") {
      if (!expired) return;
      if (next >= queue.length) {
        await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, pendingInvite: null });
      } else {
        tx.update(ref, {
          phase: "asking", askingCursor: next, currentAskerUid: queue[next],
          phaseStartedAt: Timestamp.now(), pendingInvite: null, updatedAt: serverTimestamp(),
        });
      }
      if (state.phase === "voting") {
        tx.set(timeoutMessageRef, {
          uid: "system", username: "TAROCCHI",
          text: "The alliance invitation expired before both teams reached a majority.",
          system: true, createdAt: serverTimestamp(),
        });
      }
      return;
    }

    if (state.phase !== "alliance") return;
    const allianceStarted = state.allianceStartedAt instanceof Timestamp ? state.allianceStartedAt.toMillis() : startedAt;
    const allianceExpired = !!allianceStarted && now >= allianceStarted + ALLIANCE_SECONDS * 1000;
    if (proposerConnected && !allianceExpired) return;
    const proposer = String(state.allianceProposerUid ?? "");
    const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
    const members = (state.allianceMembers ?? []) as string[];
    // If the proposer disconnects, the AI assembles the strongest legal string.
    // If their timer expires while connected, their current arrangement stands.
    const nextBoards = proposerConnected ? boards : autoArrangeAllianceBoards(boards, members, proposer);
    if (next >= queue.length) {
      await completeAskingInTransaction(tx, roomId, { ...state, boards: nextBoards, askingCursor: next, pendingInvite: null });
    } else {
      tx.update(ref, {
        boards: nextBoards, phase: "asking", askingCursor: next, currentAskerUid: queue[next],
        phaseStartedAt: Timestamp.now(), allianceProposerUid: null, allianceMembers: [],
        allianceStartedAt: null, pendingInvite: null, updatedAt: serverTimestamp(),
      });
    }
  });
}
export async function resolveTarotOnlineHangedMan(roomId: string, excludedUid: string | null, forceSkip = false) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data(); if (state.phase !== "hanged") return;
    const holder = String(state.hangedHolderUid ?? "");
    if (!forceSkip && user.uid !== holder) throw new Error("Only the Hanged Man holder can make this decision.");
    const hand = handRef(roomId, holder); const handSnap = await tx.get(hand);
    const cards = (handSnap.data()?.cards ?? []) as OnlineTarotCard[];
    if (excludedUid && !(state.hangedTargets as string[]).includes(excludedUid)) throw new Error("Choose a member of the winning alliance.");
    const notice = excludedUid ? { id: "hanged-" + Date.now(), card: "The Hanged Man", actorUid: holder, targetUid: excludedUid } : null;
    await completeAskingInTransaction(tx, roomId, state, excludedUid, holder, notice);
    if (excludedUid) {
      const remainingCards = cards.filter((card) => card.name !== "The Hanged Man");
      tx.update(hand, { cards: remainingCards, updatedAt: serverTimestamp() });
      tx.update(ref, { [`handCounts.${holder}`]: remainingCards.length, updatedAt: serverTimestamp() });
    }
  });
}

export async function startNextTarotOnlineRound(roomId: string) {
  const db = getDb(); const ref = gameRef(roomId); const engine = engineRef(roomId);
  await runTransaction(db, async (tx) => {
    const [snap, engineSnap] = await Promise.all([tx.get(ref), tx.get(engine)]);
    if (!snap.exists() || !engineSnap.exists()) throw new Error("The game is not ready.");
    const state = snap.data(); if (state.phase !== "results") throw new Error("The round has not finished.");
    const privateData = engineSnap.data() ?? {}; const deck = (privateData.drawPile ?? []) as OnlineTarotCard[];
    const order = state.playerOrder as string[]; const handSnaps = await Promise.all(order.map((uid) => tx.get(handRef(roomId, uid))));
    const hands: Record<string, OnlineTarotCard[]> = {}; handSnaps.forEach((item, index) => { hands[order[index]] = (item.data()?.cards ?? []) as OnlineTarotCard[]; });
    const playersHoldingCards = order.filter((uid) => hands[uid].length > 0).length;
    if (deck.length === 0 && playersHoldingCards <= 1) {
      const prizePiles = (privateData.prizePiles ?? {}) as Record<string, OnlineTarotCard[]>;
      const scores = order.map((uid) => ({ uid, score: (prizePiles[uid] ?? []).reduce((sum, card) => sum + card.points, 0) }));
      const high = Math.max(0, ...scores.map((item) => item.score)); const winners = scores.filter((item) => item.score === high);
      const heldCards = order.flatMap((uid) => hands[uid]);
      const trashPile = (privateData.trashPile ?? []) as OnlineTarotCard[];
      const leaderboardRefs = order.map((uid) => doc(db, "tarotLeaderboardsV2", uid));
      const leaderboardSnaps = await Promise.all(leaderboardRefs.map((leaderboardRef) => tx.get(leaderboardRef)));
      const winnerUid = winners.length === 1 ? winners[0].uid : null;
      leaderboardRefs.forEach((leaderboardRef, index) => {
        const uid = order[index];
        const previous = leaderboardSnaps[index].data() ?? {};
        const score = scores.find((entry) => entry.uid === uid)?.score ?? 0;
        tx.set(leaderboardRef, {
          username: String(state.playerNames?.[uid] ?? "Player"),
          score: Math.max(Number(previous.score ?? 0), score),
          wins: Number(previous.wins ?? 0) + (winnerUid === uid ? 1 : 0),
          gamesPlayed: Number(previous.gamesPlayed ?? 0) + 1,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      });
      tx.update(engine, { trashPile: [...trashPile, ...heldCards] });
      for (const uid of order) tx.set(handRef(roomId, uid), { cards: [], updatedAt: serverTimestamp() });
      tx.update(ref, { phase: "gameover", status: "COMPLETED", allianceResultNotice: null, gameWinner: winnerUid ?? "TIE", handCounts: Object.fromEntries(order.map((uid) => [uid, 0])), trashPileCount: trashPile.length + heldCards.length, leaderboardRecorded: true, updatedAt: serverTimestamp() });
      return;
    }
    const nextRound = Number(state.round ?? 1) + 1; const dealerIndex = (Number(state.dealerIndex ?? 0) + 1) % order.length;
    const newlyDealt: Record<string, OnlineTarotCard[]> = Object.fromEntries(order.map((uid) => [uid, []]));
    for (let pass = 0; pass < 7; pass++) for (let offset = 1; offset <= order.length; offset++) {
      const recipient = order[(dealerIndex + offset) % order.length]; const card = deck.shift(); if (card) newlyDealt[recipient].push(card);
    }
    for (const uid of order) hands[uid] = [...hands[uid], ...sortNewlyDealtCards(newlyDealt[uid])];
    const firstIndex = (order.indexOf(String(state.firstAskingUid)) - 1 + order.length) % order.length;
    const firstUid = order[firstIndex];
    for (const uid of order) tx.set(handRef(roomId, uid), { cards: hands[uid], updatedAt: serverTimestamp() });
    tx.update(engine, { drawPile: deck });
    tx.update(ref, {
      phase: "building", round: nextRound, dealerIndex, firstAskingUid: firstUid,
      boards: Object.fromEntries(order.map((uid) => [uid, []])),
      handCounts: Object.fromEntries(order.map((uid) => [uid, hands[uid].length])),
      drawPileCount: deck.length, secondsRemaining: Number(state.timerSeconds ?? 180),
      buildStartedAt: Timestamp.now(), phaseStartedAt: null,
      allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null,
      askingQueue: [], askingCursor: 0, currentAskerUid: null, alliances: [], pendingInvite: null,
      hangedHolderUid: null, hangedTargets: [], winningTeam: [], roundAwards: {}, roundPrizeCounts: {}, roundTie: false,
      specialCardNotice: null, allianceResultNotice: null, finalRound: false, updatedAt: serverTimestamp(),
    });
  });
}


/**
 * Coordinates AI decisions for disconnected seats. The first fresh player
 * heartbeat is the sole coordinator; every state transition is transactional.
 */
export async function runTarotOnlineAITakeover(roomId: string) {
  const user = await getTarotOnlineUser();
  const db = getDb();
  const ref = gameRef(roomId);
  const systemMessageRef = doc(collection(db, "tarotRooms", roomId, "messages"));
  const staleAfterMs = 4 * 60 * 1000;
  const playerRef = (uid: string) => doc(db, "tarotRooms", roomId, "players", uid);

  await runTransaction(db, async (tx) => {
    const gameSnap = await tx.get(ref);
    if (!gameSnap.exists()) return;
    const state = gameSnap.data();
    if (state.status !== "ACTIVE" || state.phase === "gameover") return;
    const order = (state.playerOrder ?? []) as string[];
    if (!order.length) return;

    const playerRefs = order.map(playerRef);
    const playerSnaps = await Promise.all(playerRefs.map((item) => tx.get(item)));
    const playerData = new Map<string, Record<string, any>>(order.map((uid, index) => [uid, (playerSnaps[index].data() ?? {}) as Record<string, any>]));
    const now = Date.now();
    const isLive = (uid: string) => {
      const data = playerData.get(uid);
      const lastSeen = data?.lastSeenAt instanceof Timestamp ? data.lastSeenAt.toMillis() : data?.joinedAt instanceof Timestamp ? data.joinedAt.toMillis() : 0;
      return !!data && data.role === "PLAYER" && data.connected === true && data.aiControlled !== true && !!lastSeen && now - lastSeen < staleAfterMs;
    };
    const coordinator = order.find(isLive);
    if (!coordinator || coordinator !== user.uid) return;

    const staleUids = order.filter((uid) => {
      const data = playerData.get(uid);
      const lastSeen = data?.lastSeenAt instanceof Timestamp ? data.lastSeenAt.toMillis() : data?.joinedAt instanceof Timestamp ? data.joinedAt.toMillis() : 0;
      // A transient connected=false flag is not enough to hand a live seat to
      // the AI. Require an actually stale heartbeat unless AI already owns it.
      return !!data && data.role === "PLAYER" && (
        data.aiControlled === true || !lastSeen || now - lastSeen >= staleAfterMs
      );
    });
    if (!staleUids.length) return;
    const newlyTakenOverUids = staleUids.filter((uid) => playerData.get(uid)?.aiControlled !== true);

    // Read every hand and the private engine before making any transaction writes.
    const handRefs = order.map((uid) => handRef(roomId, uid));
    const handSnaps = await Promise.all(handRefs.map((item) => tx.get(item)));
    const hands: Record<string, OnlineTarotCard[]> = {};
    handSnaps.forEach((snap, index) => { hands[order[index]] = (snap.data()?.cards ?? []) as OnlineTarotCard[]; });
    const engine = engineRef(roomId);
    const engineSnap = await tx.get(engine);
    const privateData = engineSnap.data() ?? {};
    const boards = { ...((state.boards ?? {}) as Record<string, OnlineBoardCard[]>) };
    const handCounts = { ...((state.handCounts ?? {}) as Record<string, number>) };
    const playerUpdates = staleUids.filter((uid) =>
      playerData.get(uid)?.aiControlled !== true ||
      (state.phase === "building" && playerData.get(uid)?.aiBuildRound !== state.round)
    ).map((uid) => ({
      ref: playerRef(uid),
      data: {
        connected: false, aiControlled: true, aiControllerUid: coordinator,
        aiControlledAt: serverTimestamp(),
        ...(state.phase === "building" ? { aiBuildRound: state.round } : {}),
      },
    }));
    const handUpdates: Array<{ uid: string; cards: OnlineTarotCard[] }> = [];
    let gameUpdate: Record<string, unknown> | null = null;
    let completion: { state: Record<string, any>; excludedUid?: string | null; skipHangedUid?: string | null; notice?: Record<string, string> | null } | null = null;

    const teamScore = (members: string[]) => Math.max(0, ...members.map((uid) =>
      bestString(boards[uid] ?? []).reduce((sum, item) => sum + item.card.points, 0)
    ));
    const potentialScore = (members: string[]) => {
      const unique = Array.from(new Set(members));
      const fields = unique.map((uid) => boards[uid] ?? []).filter((field) => field.length);
      const cards = unique.flatMap((uid) => (boards[uid] ?? []).map((item) => item.card));
      return bestAlliancePotential(cards, fields).score;
    };
    const queue = (state.askingQueue ?? []) as string[];
    const next = Number(state.askingCursor ?? 0) + 1;
    const advanceAsking = () => {
      if (next >= queue.length) completion = { state: { ...state, askingCursor: next, pendingInvite: null } };
      else gameUpdate = {
        phase: "asking", askingCursor: next, currentAskerUid: queue[next],
        phaseStartedAt: Timestamp.now(), pendingInvite: null, updatedAt: serverTimestamp(),
      };
    };

    if (state.phase === "building") {
      const buildUids = staleUids.filter((uid) => playerData.get(uid)?.aiBuildRound !== state.round);
      for (const uid of buildUids) {
        const existing = boards[uid] ?? [];
        const existingIds = new Set(existing.map((item) => item.card.id));
        const playable = (hands[uid] ?? []).filter((card) => card.name !== "The Hanged Man" && card.name !== "Judgement");
        if (!playable.length) continue;
        const best = bestAlliancePotential([...existing.map((item) => item.card), ...playable], existing.length ? [existing] : []);
        if (!best.field.length) continue;
        const placedIds = new Set(best.field.filter((item) => !existingIds.has(item.card.id)).map((item) => item.card.id));
        if (placedIds.size) {
          const selectedIds = new Set(best.field.map((item) => item.card.id));
          const untouched = existing.filter((item) => !selectedIds.has(item.card.id));
          boards[uid] = [...untouched, ...best.field.map((item) => ({ ...item, ownerUid: uid }))];
          hands[uid] = hands[uid].filter((card) => !placedIds.has(card.id));
          handUpdates.push({ uid, cards: hands[uid] });
          handCounts[uid] = hands[uid].length;
        }
      }
      if (handUpdates.length) gameUpdate = { boards, handCounts, updatedAt: serverTimestamp() };
    } else if (state.phase === "asking" && staleUids.includes(String(state.currentAskerUid ?? ""))) {
      const asker = String(state.currentAskerUid);
      tx.set(doc(db, "tarotRooms", roomId, "messages", `system-alliance-turn-${state.round}-${state.askingCursor}`), {
        uid: "system", username: "TAROCCHI",
        text: String(state.playerNames?.[asker] ?? "Player") + " is deciding whether to join an alliance.",
        system: true, createdAt: serverTimestamp(),
      }, { merge: true });
      const alliances = deserializeAllianceGroups(state.alliances);
      const ownTeam = groupFor(alliances, asker);
      let target: string | null = null;
      let gain = 0;
      for (const candidate of order) {
        if (candidate === asker) continue;
        const targetTeam = groupFor(alliances, candidate);
        if (ownTeam.some((uid) => targetTeam.includes(uid))) continue;
        const combined = [...new Set([...ownTeam, ...targetTeam])];
        const improvement = potentialScore(combined) - Math.max(teamScore(ownTeam), teamScore(targetTeam));
        if (improvement > gain) { gain = improvement; target = candidate; }
      }
      if (target) {
        const targetTeam = groupFor(alliances, target);
        gameUpdate = {
          phase: "voting", phaseStartedAt: Timestamp.now(),
          pendingInvite: { fromUid: asker, targetUid: target, requestTeam: ownTeam, targetTeam, votes: { [asker]: true } },
          updatedAt: serverTimestamp(),
        };
      } else advanceAsking();
    } else if (state.phase === "voting" && state.pendingInvite) {
      const invite = state.pendingInvite as OnlineInvite;
      const votes = { ...(invite.votes ?? {}) };
      const members = [...invite.requestTeam, ...invite.targetTeam];
      let votesChanged = false;
      for (const uid of staleUids) {
        if (members.includes(uid) && typeof votes[uid] !== "boolean") {
          const ownTeam = invite.requestTeam.includes(uid) ? invite.requestTeam : invite.targetTeam;
          votes[uid] = potentialScore(members) > teamScore(ownTeam);
          votesChanged = true;
        }
      }
      if (votesChanged) {
      const countVotes = (team: string[]) => {
        const yes = team.filter((uid) => votes[uid] === true).length;
        const no = team.filter((uid) => votes[uid] === false).length;
        const majority = Math.floor(team.length / 2) + 1;
        return { approved: yes >= majority, rejected: no > team.length - majority };
      };
      const requestVote = countVotes(invite.requestTeam);
      const targetVote = countVotes(invite.targetTeam);
      if (requestVote.rejected || targetVote.rejected) {
        tx.set(systemMessageRef, {
          uid: "system", username: "TAROCCHI",
          text: "The alliance invitation was declined by majority vote.",
          system: true, createdAt: serverTimestamp(),
        });
        if (staleUids.includes(invite.fromUid) && (hands[invite.fromUid] ?? []).some((card) => card.name === "Judgement")) {
          gameUpdate = { phase: "judgement", phaseStartedAt: Timestamp.now(), pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp() };
        } else {
          advanceAsking();
          const rejectedTeams = [
            ...(requestVote.rejected ? [{ label: invite.requestTeam.map((uid) => state.playerNames?.[uid] ?? "Player").join(" + "), members: invite.requestTeam }] : []),
            ...(targetVote.rejected ? [{ label: invite.targetTeam.map((uid) => state.playerNames?.[uid] ?? "Player").join(" + "), members: invite.targetTeam }] : []),
          ];
          const rejectionNotice = {
            id: "alliance-rejected-ai-" + now,
            requesterUid: invite.fromUid,
            rejectedBy: rejectedTeams.flatMap(({ members }) => members.filter((uid) => votes[uid] === false).map((uid) => String(state.playerNames?.[uid] ?? "Player"))).join(" + "),
            votes: rejectedTeams.map(({ label, members }) => ({
              label,
              yes: members.filter((uid) => votes[uid] === true).length,
              total: members.length,
              required: Math.floor(members.length / 2) + 1,
            })),
          };
          if (next >= queue.length) completion = { state: { ...state, askingCursor: next, pendingInvite: null, allianceResultNotice: rejectionNotice } };
          else gameUpdate = { ...(gameUpdate ?? {}), allianceResultNotice: rejectionNotice };
        }
      } else if (requestVote.approved && targetVote.approved) {
        const allianceMembers = [...new Set([...invite.requestTeam, ...invite.targetTeam, invite.fromUid])];
        const startedAt = Timestamp.now();
        gameUpdate = {
          phase: "alliance", alliances: serializeAllianceGroups(mergeGroups(deserializeAllianceGroups(state.alliances), allianceMembers)),
          allianceProposerUid: invite.fromUid, allianceMembers,
          allianceStartedAt: startedAt, phaseStartedAt: startedAt,
          pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp(),
        };
        tx.set(systemMessageRef, {
          uid: "system", username: "TAROCCHI",
          text: allianceMembers.map((uid) => String(state.playerNames?.[uid] ?? "Player")).join(" + ") + " have joined an alliance!",
          system: true, createdAt: serverTimestamp(),
        });
      } else gameUpdate = { pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp() };
      }
    } else if (state.phase === "judgement" && state.pendingInvite && staleUids.includes(String(state.pendingInvite.fromUid))) {
      const invite = state.pendingInvite as OnlineInvite;
      const proposer = invite.fromUid;
      const judgement = (hands[proposer] ?? []).find((card) => card.name === "Judgement");
      if (judgement) {
        hands[proposer] = hands[proposer].filter((card) => card.id !== judgement.id);
        handUpdates.push({ uid: proposer, cards: hands[proposer] });
        handCounts[proposer] = hands[proposer].length;
        const allianceMembers = [...new Set([...invite.requestTeam, ...invite.targetTeam, proposer])];
        const startedAt = Timestamp.now();
        gameUpdate = {
          phase: "alliance", alliances: serializeAllianceGroups(mergeGroups(deserializeAllianceGroups(state.alliances), allianceMembers)),
          allianceProposerUid: proposer, allianceMembers,
          allianceStartedAt: startedAt, phaseStartedAt: startedAt,
          pendingInvite: { ...invite, forced: true },
          specialCardNotice: { id: "judgement-ai-" + now, card: "The Last Judgement", actorUid: proposer, targetUid: invite.targetUid },
          handCounts, updatedAt: serverTimestamp(),
        };
        tx.set(systemMessageRef, {
          uid: "system", username: "TAROCCHI",
          text: allianceMembers.map((uid) => String(state.playerNames?.[uid] ?? "Player")).join(" + ") + " have joined an alliance!",
          system: true, createdAt: serverTimestamp(),
        });
      } else advanceAsking();
    } else if (state.phase === "alliance" && staleUids.includes(String(state.allianceProposerUid ?? ""))) {
      const proposer = String(state.allianceProposerUid);
      const arranged = autoArrangeAllianceBoards(boards, (state.allianceMembers ?? []) as string[], proposer);
      if (next >= queue.length) completion = {
        state: { ...state, boards: arranged, askingCursor: next, pendingInvite: null, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null },
      };
      else gameUpdate = {
        boards: arranged, phase: "asking", askingCursor: next, currentAskerUid: queue[next],
        phaseStartedAt: Timestamp.now(), allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null,
        pendingInvite: null, updatedAt: serverTimestamp(),
      };
    } else if (state.phase === "hanged" && staleUids.includes(String(state.hangedHolderUid ?? ""))) {
      const holder = String(state.hangedHolderUid);
      const prizePointPool = Object.values(boards).reduce((total, board) =>
        total + bestString(board).reduce((sum, item) => sum + (item.card.kind === "WC" ? 0 : item.card.points), 0), 0);
      const expectedShare = prizePointPool / Math.max(1, (state.winningTeam as string[] | undefined)?.length ?? 1);
      const triggerThreshold = 15 + Math.floor(Math.random() * 5) * 5;
      const endgamePriority = ((privateData.drawPile ?? []) as OnlineTarotCard[]).length <= order.length * 14;
      const targets = ((state.hangedTargets ?? []) as string[]).slice().sort((a, b) =>
        bestString(boards[b] ?? []).reduce((sum, item) => sum + item.card.points, 0) -
        bestString(boards[a] ?? []).reduce((sum, item) => sum + item.card.points, 0));
      const target = targets[0] ?? null;
      const useHangedMan = !!target && (expectedShare >= triggerThreshold || endgamePriority);
      if (useHangedMan) {
        hands[holder] = (hands[holder] ?? []).filter((card) => card.name !== "The Hanged Man");
        handUpdates.push({ uid: holder, cards: hands[holder] });
        handCounts[holder] = hands[holder].length;
        completion = {
          state: { ...state }, excludedUid: target, skipHangedUid: holder,
          notice: { id: "hanged-ai-" + now, card: "The Hanged Man", actorUid: holder, targetUid: target },
        };
      } else {
        completion = { state: { ...state }, excludedUid: null, skipHangedUid: holder };
       }
    }

    if (completion) {
      await completeAskingInTransaction(tx, roomId, completion.state, completion.excludedUid ?? null, completion.skipHangedUid ?? null, completion.notice ?? null, { privateData, hands });
    } else if (gameUpdate) tx.update(ref, gameUpdate);

    handUpdates.forEach(({ uid, cards }) => tx.update(handRef(roomId, uid), { cards, updatedAt: serverTimestamp() }));
    if (handUpdates.length) tx.update(ref, { handCounts, updatedAt: serverTimestamp() });
    playerUpdates.forEach(({ ref: memberRef, data }) => tx.update(memberRef, data));
    newlyTakenOverUids.forEach((uid) => {
      tx.set(doc(collection(db, "tarotRooms", roomId, "messages")), {
        uid: "system", username: "TAROCCHI",
        text: String(state.playerNames?.[uid] ?? "A player") + " has disconnected. Their seat has been replaced by a computer player.",
        system: true, createdAt: serverTimestamp(),
      });
    });
  });
}

export async function advanceTarotOnlineGameIfReady(roomId: string) {
  const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data(); if (state.phase !== "asking") return;
    const queue = state.askingQueue as string[]; const cursor = Number(state.askingCursor ?? 0);
    if (cursor < queue.length) return;
    await completeAskingInTransaction(tx, roomId, state);
  });
}