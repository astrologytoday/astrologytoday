"use client";

import {
  doc, onSnapshot, runTransaction, serverTimestamp, Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { getTarotOnlineUser, getTarotOnlineFirestore } from "./online";
import { buildDeck, canConnect, shuffle, type TarotCardData } from "../tarot-game/shared";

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
function bestAllianceLine(cards: OnlineTarotCard[]) {
  const unique = Array.from(new Map(cards.map((card) => [card.id, card])).values());
  const ordered = unique.slice().sort((a, b) => b.points - a.points);
  let best: OnlineTarotCard[] = [];
  let bestScore = -1;
  let visitedNodes = 0;
  const walk = (path: OnlineTarotCard[], remaining: OnlineTarotCard[]) => {
    if (++visitedNodes > 30000) return;
    const score = path.reduce((sum, card) => sum + card.points, 0);
    if (score > bestScore || (score === bestScore && path.length > best.length)) { best = path; bestScore = score; }
    if (path.length >= 35) return;
    const tail = path[path.length - 1];
    for (const next of remaining) {
      if (tail && !canConnect(tail, next)) continue;
      walk([...path, next], remaining.filter((card) => card.id !== next.id));
      if (visitedNodes > 30000) return;
    }
  };
  for (const first of ordered) {
    walk([first], ordered.filter((card) => card.id !== first.id));
    if (visitedNodes > 30000) break;
  }
  return best;
}
function autoArrangeAllianceBoards(boards: Record<string, OnlineBoardCard[]>, members: string[], proposer: string, best: OnlineTarotCard[]) {
  const snakeCells = Array.from({ length: 5 }, (_, row) =>
    Array.from({ length: 7 }, (_, col) => row * 7 + (row % 2 === 0 ? col : 6 - col))
  ).flat();
  const bestIds = new Set(best.map((card) => card.id));
  const next: Record<string, OnlineBoardCard[]> = { ...boards };
  const original = members.flatMap((uid) => (boards[uid] ?? []).map((item) => ({ uid, card: item.card })));
  members.forEach((uid) => { next[uid] = []; });
  best.forEach((card, index) => {
    const cell = snakeCells[index];
    if (cell !== undefined) next[proposer].push({ card, cell, ownerUid: proposer });
  });
  for (const item of original.filter((entry) => !bestIds.has(entry.card.id))) {
    const uid = item.uid;
    const occupied = new Set((next[uid] ?? []).map((entry) => entry.cell));
    const isolated = snakeCells.find((cell) => !occupied.has(cell) && neighbours(cell).every((n) => !occupied.has(n)));
    const cell = isolated ?? Array.from({ length: 35 }, (_, index) => index).find((candidate) => !occupied.has(candidate));
    if (cell !== undefined) next[uid].push({ card: item.card, cell, ownerUid: uid });
  }
  return next;
}

function emptyGame(input: { roomId: string; players: { uid: string; username: string }[]; timerSeconds: number; firstUid: string; dealerIndex: number; drawPile: OnlineTarotCard[] }) {
  const names = Object.fromEntries(input.players.map((player) => [player.uid, player.username]));
  return {
    roomId: input.roomId, status: "ACTIVE" as const, phase: "building" as const, round: 1,
    playerOrder: input.players.map((player) => player.uid), playerNames: names,
    boards: Object.fromEntries(input.players.map((player) => [player.uid, []])),
    handCounts: Object.fromEntries(input.players.map((player) => [player.uid, 9])),
    drawPileCount: input.drawPile.length, trashPileCount: 0,
    firstAskingUid: input.firstUid, dealerIndex, secondsRemaining: input.timerSeconds,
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
    tx.set(engine, { drawPile: deck, trashPile: [], prizePiles: Object.fromEntries(players.map((player) => [player.uid, []])), creatorUid: user.uid, createdAt: serverTimestamp() });
    players.forEach((player) => tx.set(handRef(input.roomId, player.uid), { cards: hands[player.uid], updatedAt: serverTimestamp() }));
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
      alliances: Array.isArray(d.alliances) ? d.alliances : [], pendingInvite: d.pendingInvite ?? null,
      hangedHolderUid: typeof d.hangedHolderUid === "string" ? d.hangedHolderUid : null,
      hangedTargets: Array.isArray(d.hangedTargets) ? d.hangedTargets : [],
      winningTeam: Array.isArray(d.winningTeam) ? d.winningTeam : [],
      roundAwards: d.roundAwards ?? {}, roundPrizeCounts: d.roundPrizeCounts ?? {},
      roundTie: Boolean(d.roundTie), finalRound: Boolean(d.finalRound), gameWinner: typeof d.gameWinner === "string" ? d.gameWinner : null,
      updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt : null,
    });
  }, (error) => onError?.(error));
}
export function watchTarotOnlineHand(roomId: string, uid: string, callback: (cards: OnlineTarotCard[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(handRef(roomId, uid), (snap) => callback(snap.exists() && Array.isArray(snap.data().cards) ? snap.data().cards as OnlineTarotCard[] : []), (error) => onError?.(error));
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
    if (card.name === "The Hanged Man" || card.name === "Judgement") throw new Error("That card is reserved for its special end-of-round effect.");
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
    const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
    const hands = await Promise.all(order.map((uid) => tx.get(handRef(roomId, uid))));
    const queue = order.map((_, index) => order[(first - index + order.length) % order.length])
      .filter((uid) => (boards[uid] ?? []).length > 0 || ((hands[order.indexOf(uid)].data()?.cards ?? []) as OnlineTarotCard[]).some((card) => card.name !== "The Hanged Man" && card.name !== "Judgement"));
    if (!queue.length) {
      await completeAskingInTransaction(tx, roomId, { ...state, phase: "asking", askingQueue: [], askingCursor: 0, currentAskerUid: null });
      return;
    }
    tx.update(ref, { phase: "asking", phaseStartedAt: Timestamp.now(), askingQueue: queue, askingCursor: 0, currentAskerUid: queue[0], secondsRemaining: 0, updatedAt: serverTimestamp() });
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
    else tx.update(ref, { askingCursor: next, currentAskerUid: queue[next], updatedAt: serverTimestamp() });
  });
}

export async function submitTarotOnlineAllianceInvite(roomId: string, targetUid: string) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) throw new Error("The game is not ready.");
    const state = snap.data(); if (state.phase !== "asking" || state.currentAskerUid !== user.uid) throw new Error("It is not your alliance turn.");
    const order = state.playerOrder as string[]; if (!order.includes(targetUid) || targetUid === user.uid) throw new Error("Choose another player.");
    const alliances = (state.alliances ?? []) as string[][];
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
    if (![...invite.requestTeam, ...invite.targetTeam].includes(user.uid)) throw new Error("You are not part of either voting team.");
    if (typeof invite.votes[user.uid] === "boolean") throw new Error("You have already voted on this invitation.");
    const votes = { ...invite.votes, [user.uid]: accept };
    const teams = [invite.requestTeam, invite.targetTeam];
    const complete = teams.every((team) => team.every((uid) => typeof votes[uid] === "boolean"));
    if (!complete) { tx.update(ref, { pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp() }); return; }
    const approved = teams.map((team) => team.filter((uid) => votes[uid]).length >= Math.floor(team.length / 2) + 1);
    const requesterApproved = approved[0]; const targetApproved = approved[1];
    if (!requesterApproved || !targetApproved) {
      if (requesterApproved && !targetApproved) {
        const proposerHandRef = handRef(roomId, invite.fromUid);
        const proposerHand = await tx.get(proposerHandRef);
        const cards = (proposerHand.data()?.cards ?? []) as OnlineTarotCard[];
        const judgement = cards.find((card) => card.name === "Judgement");
        if (judgement) {
          tx.update(ref, { phase: "judgement", pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp() });
          return;
        }
      }
      const queue = (state.askingQueue ?? []) as string[]; const next = Number(state.askingCursor ?? 0) + 1;
      if (next >= queue.length) await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, pendingInvite: null });
      else tx.update(ref, { phase: "asking", askingCursor: next, currentAskerUid: queue[next], pendingInvite: null, updatedAt: serverTimestamp() });
      return;
    }
    const members = [...new Set([...invite.requestTeam, ...invite.targetTeam])];
    tx.update(ref, { phase: "alliance", alliances: mergeGroups(state.alliances ?? [], members), allianceProposerUid: invite.fromUid, allianceMembers: members, allianceStartedAt: Timestamp.now(), phaseStartedAt: Timestamp.now(), pendingInvite: { ...invite, votes }, updatedAt: serverTimestamp() });
  });
}

export async function resolveTarotOnlineJudgement(roomId: string, useIt: boolean) {
  const user = await getTarotOnlineUser(); const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) throw new Error("The game is not ready.");
    const state = snap.data(); const invite = state.pendingInvite as OnlineInvite | null;
    if (state.phase !== "judgement" || !invite || invite.fromUid !== user.uid) throw new Error("You cannot resolve this Judgement decision.");
    const queue = state.askingQueue as string[]; const next = Number(state.askingCursor ?? 0) + 1;
    if (!useIt) {
      if (next >= queue.length) await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, pendingInvite: null });
      else tx.update(ref, { phase: "asking", askingCursor: next, currentAskerUid: queue[next], pendingInvite: null, updatedAt: serverTimestamp() });
      return;
    }
    const hand = handRef(roomId, user.uid); const handSnap = await tx.get(hand);
    const cards = (handSnap.data()?.cards ?? []) as OnlineTarotCard[];
    if (!cards.some((card) => card.name === "Judgement")) throw new Error("The Last Judgement is no longer in your hand.");
    const remainingCards = cards.filter((card) => card.name !== "Judgement");
    const members = [...new Set([...invite.requestTeam, ...invite.targetTeam])];
    tx.update(hand, { cards: remainingCards, updatedAt: serverTimestamp() });
    tx.update(ref, {
      phase: "alliance", alliances: mergeGroups(state.alliances ?? [], members),
      allianceProposerUid: invite.fromUid, allianceMembers: members,
      allianceStartedAt: Timestamp.now(), phaseStartedAt: Timestamp.now(),
      pendingInvite: { ...invite, forced: true },
      [`handCounts.${user.uid}`]: remainingCards.length,
      updatedAt: serverTimestamp(),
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
    if (!(state.allianceMembers as string[]).includes(fromUid) || !(state.allianceMembers as string[]).includes(toUid)) throw new Error("Cards can only move between alliance members' boards.");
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

async function completeAskingInTransaction(tx: any, roomId: string, state: Record<string, any>, excludedUid: string | null = null, skipHangedUid: string | null = null) {
  const engine = engineRef(roomId);
  const engineSnap = await tx.get(engine);
  const privateData = engineSnap.data() ?? {};
  const drawPile = (privateData.drawPile ?? []) as OnlineTarotCard[];
  const trashPile = (privateData.trashPile ?? []) as OnlineTarotCard[];
  const prizePiles = (privateData.prizePiles ?? {}) as Record<string, OnlineTarotCard[]>;
  const order = state.playerOrder as string[];
  const groups = order.map((uid) => groupFor(state.alliances ?? [], uid)).filter((group, index, all) => all.findIndex((other) => other.slice().sort().join("|") === group.slice().sort().join("|")) === index);
  const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
  const teamScores = groups.map((members) => ({ members, score: Math.max(0, ...members.map((uid) => bestString(boards[uid] ?? []).reduce((sum, item) => sum + item.card.points, 0))) }));
  const high = Math.max(0, ...teamScores.map((team) => team.score));
  const winners = high > 0 ? teamScores.filter((team) => team.score === high) : [];
  const handSnaps = await Promise.all(order.map((uid) => tx.get(handRef(roomId, uid))));
  const hands: Record<string, OnlineTarotCard[]> = {};
  handSnaps.forEach((snap, index) => { hands[order[index]] = (snap.data()?.cards ?? []) as OnlineTarotCard[]; });
  const playableCounts = order.map((uid) => hands[uid].filter((card) => card.name !== "The Hanged Man" && card.name !== "Judgement").length);
  const playersWithPlayable = playableCounts.filter((count) => count > 0).length;
  const finalRound = playersWithPlayable <= 1 || (drawPile.length === 0 && playersWithPlayable === 0);
  if (winners.length !== 1) {
    const cards = Object.values(boards).flat().map((item) => item.card);
    tx.update(engine, { trashPile: [...trashPile, ...cards], prizePiles, drawPile });
    tx.update(gameRef(roomId), { phase: "results", winningTeam: [], roundAwards: {}, roundPrizeCounts: {}, roundTie: winners.length > 1, finalRound, trashPileCount: trashPile.length + cards.length, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, updatedAt: serverTimestamp() });
    return;
  }
  const winningMembers = winners[0].members;
  const hangedHolders: string[] = [];
  hands && Object.entries(hands).forEach(([uid, cards]) => {
    if (uid !== skipHangedUid && cards.some((card) => card.name === "The Hanged Man")) hangedHolders.push(uid);
  });
  const hangedHolder = hangedHolders[0] ?? null;
  if (hangedHolder && winningMembers.length > 1 && excludedUid === null) {
    tx.update(gameRef(roomId), { phase: "hanged", hangedHolderUid: hangedHolder, hangedTargets: winningMembers.filter((uid) => uid !== hangedHolder), winningTeam: winningMembers, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, updatedAt: serverTimestamp() });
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
  tx.update(gameRef(roomId), {
    phase: "results", winningTeam: winningMembers, roundAwards: awards, roundPrizeCounts: counts, roundTie: false,
    hangedHolderUid: null, hangedTargets: [], trashPileCount: nextTrash.length,
    allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null,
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
    if (expired || forceAuto) {
      const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
      const members = state.allianceMembers as string[];
      const cards = members.flatMap((uid) => (boards[uid] ?? []).map((item) => item.card));
      const best = bestAllianceLine(cards);
      state.boards = autoArrangeAllianceBoards(boards, members, proposer, best);
    }
    const queue = state.askingQueue as string[]; const next = Number(state.askingCursor ?? 0) + 1;
    if (next >= queue.length) {
      await completeAskingInTransaction(tx, roomId, { ...state, askingCursor: next, allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null });
    } else {
      tx.update(ref, { boards: state.boards, phase: "asking", askingCursor: next, currentAskerUid: queue[next], allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, updatedAt: serverTimestamp() });
    }
  });
}

export async function resolveTarotOnlineAllianceTimer(roomId: string, proposerConnected: boolean) {
  const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data(); if (state.phase !== "alliance") return;
    const started = state.allianceStartedAt instanceof Timestamp ? state.allianceStartedAt.toMillis() : 0;
    if (proposerConnected && Date.now() < started + ALLIANCE_SECONDS * 1000) return;
    const proposer = String(state.allianceProposerUid ?? "");
    const boards = (state.boards ?? {}) as Record<string, OnlineBoardCard[]>;
    const members = state.allianceMembers as string[];
    const cards = members.flatMap((uid) => (boards[uid] ?? []).map((item) => item.card));
    const best = bestAllianceLine(cards);
    const nextBoards = autoArrangeAllianceBoards(boards, members, proposer, best);
    const queue = state.askingQueue as string[]; const next = Number(state.askingCursor ?? 0) + 1;
    if (next >= queue.length) await completeAskingInTransaction(tx, roomId, { ...state, boards: nextBoards, askingCursor: next });
    else tx.update(ref, { boards: nextBoards, phase: "asking", askingCursor: next, currentAskerUid: queue[next], allianceProposerUid: null, allianceMembers: [], allianceStartedAt: null, pendingInvite: null, updatedAt: serverTimestamp() });
  });
}

export async function resolveTarotOnlineHangedMan(roomId: string, excludedUid: string | null) {
  const db = getDb(); const ref = gameRef(roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); if (!snap.exists()) return;
    const state = snap.data(); if (state.phase !== "hanged") return;
    const holder = String(state.hangedHolderUid ?? "");
    const hand = handRef(roomId, holder); const handSnap = await tx.get(hand);
    const cards = (handSnap.data()?.cards ?? []) as OnlineTarotCard[];
    await completeAskingInTransaction(tx, roomId, state, excludedUid, holder);
    const remainingCards = cards.filter((card) => card.name !== "The Hanged Man");
    tx.update(hand, { cards: remainingCards, updatedAt: serverTimestamp() });
    tx.update(ref, { [`handCounts.${holder}`]: remainingCards.length, updatedAt: serverTimestamp() });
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
    const playableCount = order.filter((uid) => hands[uid].some((card) => card.name !== "The Hanged Man" && card.name !== "Judgement")).length;
    if (state.finalRound || deck.length === 0 || playableCount <= 1) {
      const prizePiles = (privateData.prizePiles ?? {}) as Record<string, OnlineTarotCard[]>;
      const scores = order.map((uid) => ({ uid, score: (prizePiles[uid] ?? []).reduce((sum, card) => sum + card.points, 0) }));
      const high = Math.max(0, ...scores.map((item) => item.score)); const winners = scores.filter((item) => item.score === high);
      const heldCards = order.flatMap((uid) => hands[uid]);
      const trashPile = (privateData.trashPile ?? []) as OnlineTarotCard[];
      tx.update(engine, { trashPile: [...trashPile, ...heldCards] });
      for (const uid of order) tx.set(handRef(roomId, uid), { cards: [], updatedAt: serverTimestamp() });
      tx.update(ref, { phase: "gameover", status: "COMPLETED", gameWinner: winners.length === 1 ? winners[0].uid : "TIE", handCounts: Object.fromEntries(order.map((uid) => [uid, 0])), trashPileCount: trashPile.length + heldCards.length, updatedAt: serverTimestamp() });
      return;
    }
    const nextRound = Number(state.round ?? 1) + 1; const dealerIndex = (Number(state.dealerIndex ?? 0) + 1) % order.length;
    for (let pass = 0; pass < 7; pass++) for (let offset = 1; offset <= order.length; offset++) {
      const recipient = order[(dealerIndex + offset) % order.length]; const card = deck.shift(); if (card) hands[recipient].push(card);
    }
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
      finalRound: false, updatedAt: serverTimestamp(),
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
