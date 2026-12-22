"use client";

import { useEffect, useMemo, useState } from "react";
import "./tarot-game.css";

type CardKind = "PC" | "SC" | "EC" | "WC";
type TarotCardData = {
  id: string;
  name: string;
  kind: CardKind;
  points: number;
  sign?: string;
  planet?: string;
  element?: string;
  modality?: string;
  major?: boolean;
  suit?: string;
  glyph: string;
};

const signData = [
  ["Aries", "♈", "Fire", "Cardinal", "Mars"],
  ["Taurus", "♉", "Earth", "Fixed", "Venus"],
  ["Gemini", "♊", "Air", "Mutable", "Mercury"],
  ["Cancer", "♋", "Water", "Cardinal", "Moon"],
  ["Leo", "♌", "Fire", "Fixed", "Sun"],
  ["Virgo", "♍", "Earth", "Mutable", "Mercury"],
  ["Libra", "♎", "Air", "Cardinal", "Venus"],
  ["Scorpio", "♏", "Water", "Fixed", "Mars"],
  ["Sagittarius", "♐", "Fire", "Mutable", "Jupiter"],
  ["Capricorn", "♑", "Earth", "Cardinal", "Saturn"],
  ["Aquarius", "♒", "Air", "Fixed", "Saturn"],
  ["Pisces", "♓", "Water", "Mutable", "Jupiter"],
] as const;

const majors = [
  ["The Emperor", "Aries"], ["The Hierophant", "Taurus"], ["The Lovers", "Gemini"],
  ["The Chariot", "Cancer"], ["Strength", "Leo"], ["The Hermit", "Virgo"],
  ["Justice", "Libra"], ["Death", "Scorpio"], ["Temperance", "Sagittarius"],
  ["The Devil", "Capricorn"], ["The Star", "Aquarius"], ["The Moon", "Pisces"],
] as const;

const planetCards = [
  ["The Magician", "Mercury", "☿"], ["The High Priestess", "Moon", "☽"],
  ["The Empress", "Venus", "♀"], ["Wheel of Fortune", "Jupiter", "♃"],
  ["The Tower", "Mars", "♂"], ["The Sun", "Sun", "☉"], ["The World", "Saturn", "♄"],
] as const;

const suits = [
  { name: "Wands", element: "Fire", glyph: "♣", signs: ["Aries", "Leo", "Sagittarius"], decans: ["Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars", "Mercury", "Moon", "Saturn"], court: ["Sagittarius", "Leo", "Aries"] },
  { name: "Cups", element: "Water", glyph: "♥", signs: ["Cancer", "Scorpio", "Pisces"], decans: ["Venus", "Mercury", "Moon", "Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars"], court: ["Pisces", "Scorpio", "Cancer"] },
  { name: "Swords", element: "Air", glyph: "♠", signs: ["Libra", "Aquarius", "Gemini"], decans: ["Moon", "Saturn", "Jupiter", "Venus", "Mercury", "Moon", "Jupiter", "Mars", "Sun"], court: ["Gemini", "Aquarius", "Libra"] },
  { name: "Pentacles", element: "Earth", glyph: "♦", signs: ["Capricorn", "Taurus", "Virgo"], decans: ["Jupiter", "Mars", "Sun", "Mercury", "Moon", "Saturn", "Sun", "Venus", "Mercury"], court: ["Virgo", "Taurus", "Capricorn"] },
];

const signGlyph = (name?: string) => signData.find((s) => s[0] === name)?.[1] ?? "✦";
const signElement = (name?: string) => signData.find((s) => s[0] === name)?.[2];
const signModality = (name?: string) => signData.find((s) => s[0] === name)?.[3];
const signRuler = (name?: string) => signData.find((s) => s[0] === name)?.[4];
const sisterSigns: Record<string, string> = {
  Aries: "Libra", Taurus: "Scorpio", Gemini: "Sagittarius", Cancer: "Capricorn",
  Leo: "Aquarius", Virgo: "Pisces", Libra: "Aries", Scorpio: "Taurus",
  Sagittarius: "Gemini", Capricorn: "Cancer", Aquarius: "Leo", Pisces: "Virgo",
};

function buildDeck(): TarotCardData[] {
  const cards: TarotCardData[] = [];
  planetCards.forEach(([name, planet, glyph]) => cards.push({ id: name, name, kind: "PC", points: 8, planet, glyph }));
  majors.forEach(([name, sign]) => cards.push({ id: name, name, kind: "SC", points: 8, sign, planet: signRuler(sign), element: signElement(sign), modality: signModality(sign), major: true, glyph: signGlyph(sign) }));
  suits.forEach((suit) => {
    cards.push({ id: "Ace of " + suit.name, name: "Ace of " + suit.name, kind: "EC", points: 5, element: suit.element, suit: suit.name, glyph: suit.glyph });
    cards.push({ id: "Page of " + suit.name, name: "Page of " + suit.name, kind: "EC", points: 2, element: suit.element, suit: suit.name, glyph: suit.glyph });
    for (let n = 2; n <= 10; n++) {
      const index = n - 2;
      const sign = suit.signs[Math.floor(index / 3)];
      cards.push({ id: n + " of " + suit.name, name: n + " of " + suit.name, kind: "SC", points: 1, sign, planet: suit.decans[index], element: suit.element, modality: signModality(sign), suit: suit.name, glyph: signGlyph(sign) });
    }
    ["Knight", "Queen", "King"].forEach((rank, index) => {
      const sign = suit.court[index];
      cards.push({ id: rank + " of " + suit.name, name: rank + " of " + suit.name, kind: "SC", points: 5, sign, planet: signRuler(sign), element: suit.element, modality: signModality(sign), suit: suit.name, glyph: signGlyph(sign) });
    });
  });
  cards.push(
    { id: "The Fool", name: "The Fool", kind: "WC", points: 0, glyph: "☼" },
    { id: "The Hanged Man", name: "The Hanged Man", kind: "WC", points: 0, glyph: "⊹" },
    { id: "Judgement", name: "Judgement", kind: "WC", points: 0, glyph: "♧" },
  );
  return cards;
}

const FULL_DECK = buildDeck();

function shuffle<T,>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const inconjunctiveSigns: Record<string, string[]> = {
  Aries: ["Virgo", "Scorpio"], Taurus: ["Libra", "Sagittarius"],
  Gemini: ["Scorpio", "Capricorn"], Cancer: ["Sagittarius", "Aquarius"],
  Leo: ["Capricorn", "Pisces"], Virgo: ["Aries", "Aquarius"],
  Libra: ["Pisces", "Taurus"], Scorpio: ["Aries", "Gemini"],
  Sagittarius: ["Taurus", "Cancer"], Capricorn: ["Gemini", "Leo"],
  Aquarius: ["Cancer", "Virgo"], Pisces: ["Libra", "Leo"],
};

function majorSignAllowsConnection(major: TarotCardData, other: TarotCardData): boolean {
  if (!major.sign || !other.sign) return false;
  if (major.sign === other.sign) return true;
  // Opposite (sister) signs always connect, regardless of Major or Minor Arcana.
  if (sisterSigns[major.sign] === other.sign) return true;
  const excludedByAspect = inconjunctiveSigns[major.sign]?.includes(other.sign) ?? false;
  const excludedByModality = signModality(major.sign) === signModality(other.sign) &&
    signElement(major.sign) !== signElement(other.sign);
  if (excludedByAspect || excludedByModality) return false;
  const rulingPlanet = signRuler(major.sign);
  return other.planet === rulingPlanet || signRuler(other.sign) === rulingPlanet;
}

function canConnect(a: TarotCardData, b: TarotCardData): boolean {
  if (a.id === "The Fool" || b.id === "The Fool") return true;
  if (a.kind === "WC" || b.kind === "WC") return false;
  if (a.kind === "EC" && b.kind === "SC") return a.element === b.element;
  if (b.kind === "EC" && a.kind === "SC") return a.element === b.element;
  if (a.kind === "PC" && b.kind === "SC") return b.planet === a.planet || signRuler(b.sign) === a.planet;
  if (b.kind === "PC" && a.kind === "SC") return a.planet === b.planet || signRuler(a.sign) === b.planet;
  if (a.kind === "SC" && b.kind === "SC") {
    if (a.major && b.major) return majorSignAllowsConnection(a, b) && majorSignAllowsConnection(b, a);
    if (a.major) return majorSignAllowsConnection(a, b);
    if (b.major) return majorSignAllowsConnection(b, a);
    return !!a.sign && !!b.sign && (a.sign === b.sign || sisterSigns[a.sign] === b.sign);
  }
  return false;
}

function CardFace({ card, small = false, onClick, selected = false }: { card: TarotCardData; small?: boolean; onClick?: () => void; selected?: boolean }) {
  const suitClass = card.element?.toLowerCase() ?? (card.kind === "PC" ? "planet" : card.kind === "WC" ? "wild" : "spirit");
  const rank = Number(card.name.match(/^\\d+/)?.[0] ?? 0);
  const planetGlyph: Record<string, string> = { Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂", Jupiter: "♃", Saturn: "♄" };
  const planetName = card.planet ?? "";
  const emblem = card.kind === "EC" ? (card.suit === "Wands" ? "♣" : card.suit === "Cups" ? "♥" : card.suit === "Swords" ? "♠" : "♦") : card.kind === "WC" ? card.glyph : planetGlyph[planetName] ?? card.glyph;
  const accent = card.element === "Fire" ? "#a94f32" : card.element === "Water" ? "#416d83" : card.element === "Air" ? "#687b82" : card.element === "Earth" ? "#64724c" : card.kind === "PC" ? "#80613a" : "#795c83";
  const sign = card.sign ?? (card.kind === "PC" ? card.planet : card.element);
  const artLabel = card.kind === "SC" ? (card.major ? "MAJOR ARCANA" : rank ? "DECAN " + rank : "COURT CARD") : card.kind === "PC" ? "PLANET CARD" : card.kind === "EC" ? "ELEMENT CARD" : "WILD CARD";
  const motif = card.major ? "major" : card.kind === "PC" ? "planet" : card.kind === "EC" ? "element" : card.kind === "WC" ? "wild" : rank ? "number" : "court";
  return (
    <button type="button" className={"tarot-card " + suitClass + (small ? " tarot-card-small" : "") + (selected ? " is-selected" : "")} onClick={onClick} aria-label={card.name}>
      <span className="tarot-card-inner">
        <span className="tarot-card-title">{card.name}</span>
        <span className="tarot-card-meta">
          <span>{card.sign ? signGlyph(card.sign) + " " + card.sign : card.kind === "PC" ? "PLANET" : card.kind === "EC" ? card.element : "ARCANA"}</span>
          <span className="tarot-card-planet" title={planetName || card.element || "Wild"}>{emblem} {planetName || card.element || "Wild"}</span>
        </span>
        <span className={"tarot-card-art tarot-art-" + motif} style={{ "--card-accent": accent } as React.CSSProperties}>
          <svg className="tarot-illustration" viewBox="0 0 100 150" role="img" aria-label={card.name + " tarot illustration"}>
            <rect x="2" y="2" width="96" height="146" rx="2" fill="#ead9b5" stroke="#6e5433" strokeWidth="1.2" />
            <path d="M7 7H93V143H7Z" fill="none" stroke="#9b7748" strokeWidth=".7" />
            <path d="M7 42 Q50 28 93 42 V143 H7Z" fill="#d8c18d" opacity=".72" />
            <circle cx="76" cy="25" r="10" fill="#d5a34d" stroke="#75572f" strokeWidth="1" />
            <path d="M7 100 L29 70 L43 91 L63 58 L93 100 V143 H7Z" fill="#829071" stroke="#536449" strokeWidth="1" />
            <path d="M7 116 Q28 99 48 115 T93 112 V143 H7Z" fill="#6d8067" stroke="#536449" strokeWidth=".8" />
            <path d="M7 129 Q28 119 48 130 T93 127" fill="none" stroke="#e6d5aa" strokeWidth="1" />
            {motif === "major" && <>
              <path d="M34 117 L37 72 Q50 59 63 72 L66 117Z" fill={accent} stroke="#4c3a2b" strokeWidth="1.2"/>
              <circle cx="50" cy="57" r="9" fill="#d4ad7c" stroke="#4c3a2b" strokeWidth="1"/>
              <path d="M39 49 L50 37 L61 49 L57 53 L43 53Z" fill="#b18b4f" stroke="#6e5433" strokeWidth="1"/>
              <path d="M36 81 L19 103 M64 81 L81 103" stroke="#4c3a2b" strokeWidth="3" strokeLinecap="round"/>
              <path d="M43 117 L40 137 M57 117 L60 137" stroke="#4c3a2b" strokeWidth="3"/>
              <circle cx="50" cy="92" r="8" fill="#ead9b5" stroke="#4c3a2b" strokeWidth="1"/>
              <text x="50" y="96" textAnchor="middle" fontSize="11" fill="#4c3a2b">{emblem}</text>
            </>}
            {motif === "court" && <>
              <path d="M32 118 L35 70 Q50 57 65 70 L68 118Z" fill={accent} stroke="#4c3a2b" strokeWidth="1.2"/>
              <circle cx="50" cy="56" r="9" fill="#d4ad7c" stroke="#4c3a2b" strokeWidth="1"/>
              <path d="M39 47 L42 35 L50 43 L58 35 L61 47Z" fill="#b18b4f" stroke="#6e5433" strokeWidth="1"/>
              <path d="M34 82 L19 94 M66 82 L81 94" stroke="#4c3a2b" strokeWidth="3" strokeLinecap="round"/>
              <path d="M50 68 V108" stroke="#f2e4c6" strokeWidth="1.4"/>
              <text x="50" y="103" textAnchor="middle" fontSize="12" fill="#f2e4c6">{emblem}</text>
            </>}
            {motif === "number" && <>
              <circle cx="50" cy="79" r="24" fill="#e8d6ae" stroke="#75572f" strokeWidth="1.3"/>
              <circle cx="50" cy="79" r="19" fill="none" stroke="#a17b45" strokeWidth=".8"/>
              <text x="50" y="87" textAnchor="middle" fontSize="27" fill={accent} fontFamily="Georgia,serif">{emblem}</text>
              {Array.from({length: Math.min(rank,10)},(_,i) => <circle key={i} cx={50+34*Math.cos((i/Math.max(rank,1))*Math.PI*2-Math.PI/2)} cy={79+34*Math.sin((i/Math.max(rank,1))*Math.PI*2-Math.PI/2)} r="2.2" fill="#8b683b" stroke="#f3e5c4" strokeWidth=".6"/>)}
            </>}
            {motif === "planet" && <>
              <circle cx="50" cy="77" r="27" fill="#eadab8" stroke="#75572f" strokeWidth="1.5"/>
              <ellipse cx="50" cy="77" rx="38" ry="12" fill="none" stroke={accent} strokeWidth="2" transform="rotate(-24 50 77)"/>
              <text x="50" y="88" textAnchor="middle" fontSize="34" fill={accent} fontFamily="Georgia,serif">{emblem}</text>
              <path d="M50 39V29 M50 115V125 M12 77H22 M78 77H88" stroke="#75572f" strokeWidth="1"/>
            </>}
            {motif === "element" && <>
              <path d={card.element === "Fire" ? "M50 42 C68 64 72 80 50 112 C28 88 31 65 50 42Z" : card.element === "Water" ? "M50 40 C38 60 25 75 30 91 C36 111 64 111 70 91 C75 75 62 60 50 40Z" : card.element === "Air" ? "M50 39 L72 78 L50 116 L28 78Z" : "M50 39 L72 61 L64 103 L36 103 L28 61Z"} fill={accent} stroke="#4c3a2b" strokeWidth="1.5"/>
              <text x="50" y="87" textAnchor="middle" fontSize="20" fill="#f7ebd0">{emblem}</text>
            </>}
            {motif === "wild" && <>
              <path d="M50 37 L61 65 L88 69 L68 88 L73 116 L50 102 L27 116 L32 88 L12 69 L39 65Z" fill="#8a6c91" stroke="#4c3a2b" strokeWidth="1.3"/>
              <text x="50" y="88" textAnchor="middle" fontSize="23" fill="#f7ebd0">{emblem}</text>
            </>}
            <path d="M12 12h8M12 12v8M88 12h-8M88 12v8M12 138h8M12 138v-8M88 138h-8M88 138v-8" stroke="#8b683b" strokeWidth="1" fill="none"/>
          </svg>
          <span className="art-caption">{artLabel}</span>
        </span>
        <span className="tarot-card-footer"><span>{card.kind} · {card.element ?? card.planet ?? "ARCANA"}</span><span>{card.points} pts</span></span>
      </span>
    </button>
  );
}

type PlacedCard = { card: TarotCardData; cell: number };
type AIPlayer = { id: string; name: string; cards: TarotCardData[]; points: number };
type GamePhase = "building" | "asking" | "judgement" | "hanged" | "exclude" | "results";

function buildAIString(hand: TarotCardData[]): TarotCardData[] {
  for (let i = 0; i < hand.length; i++) {
    for (let j = i + 1; j < hand.length; j++) {
      if (canConnect(hand[i], hand[j])) return [hand[i], hand[j]];
    }
  }
  return hand.length ? [hand.slice().sort((a, b) => b.points - a.points)[0]] : [];
}

function stringsCanJoin(first: TarotCardData[], second: TarotCardData[]): boolean {
  if (!first.length || !second.length) return false;
  if (first.some((card) => card.id === "The Fool") || second.some((card) => card.id === "The Fool")) return true;
  return first.some((a) => second.some((b) => canConnect(a, b)));
}

export default function TarotGamePage() {
  const [playerCount, setPlayerCount] = useState(4);
  const [started, setStarted] = useState(false);
  const [hand, setHand] = useState<TarotCardData[]>([]);
  const [deck, setDeck] = useState<TarotCardData[]>([]);
  const [placed, setPlaced] = useState<PlacedCard[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(60);
  const [locked, setLocked] = useState(false);
  const [notice, setNotice] = useState("Choose a player count, then start a practice round.");
  const [round, setRound] = useState(1);
  const [aiPlayers, setAiPlayers] = useState<AIPlayer[]>([]);
  const [phase, setPhase] = useState<GamePhase>("building");
  const [judgementTarget, setJudgementTarget] = useState<string | null>(null);
  const [excludedPlayer, setExcludedPlayer] = useState<string | null>(null);
  const [collectedPoints, setCollectedPoints] = useState<Record<string, number>>({});
  const [roundAward, setRoundAward] = useState<Record<string, number>>({});
  const [teamNames, setTeamNames] = useState<string[]>([]);
  const [dealerIndex, setDealerIndex] = useState(0);

  const selectedCard = useMemo(() => hand.find((card) => card.id === selected), [hand, selected]);
  const placedByCell = useMemo(() => new Map(placed.map((item) => [item.cell, item.card])), [placed]);
  const score = placed.reduce((sum, item) => sum + item.card.points, 0);

  useEffect(() => {
    if (!started || locked || seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [started, locked, seconds]);

  useEffect(() => {
    if (seconds === 0 && started) {
      setLocked(true);
      setSelected(null);
      setPhase("asking");
      setNotice("Time is up. Choose a player to ask to join your string.");
    }
  }, [seconds, started]);

  function startRound(nextRound = 1) {
    const shuffled = shuffle(FULL_DECK);
    const handSize = nextRound === 1 ? 9 : 7;
    const playerNames = opponentNames.slice(0, playerCount - 1);
    const nextAI: AIPlayer[] = playerNames.map((name, index) => {
      const aiHand = shuffled.slice(handSize * (index + 1), handSize * (index + 2));
      const cards = buildAIString(aiHand);
      return { id: "ai-" + index, name, cards, points: cards.reduce((sum, card) => sum + card.points, 0) };
    });
    setDeck(shuffled.slice(handSize * playerCount));
    setHand(shuffled.slice(0, handSize));
    setAiPlayers(nextAI);
    setPhase("building");
    setJudgementTarget(null);
    setExcludedPlayer(null);
    setTeamNames([]);
    setRoundAward({});
    setDealerIndex(0);
    setPlaced([]);
    setSelected(null);
    setSeconds(60);
    setLocked(false);
    setStarted(true);
    setRound(nextRound);
    setNotice("Select a card from your hand, then choose a space on your playing field. AI players are building their own strings.");
  }

  function placeAt(cell: number) {
    if (!selectedCard || locked || placedByCell.has(cell)) return;
    const row = Math.floor(cell / 7);
    const col = cell % 7;
    const neighbors = [cell - 7, cell + 7, ...(col > 0 ? [cell - 1] : []), ...(col < 6 ? [cell + 1] : [])];
    const adjacent = neighbors.filter((n) => n >= 0 && n < 35 && placedByCell.has(n)).map((n) => placedByCell.get(n)!);
    if (adjacent.length && !adjacent.some((other) => canConnect(selectedCard, other))) {
      setNotice("That placement would create an invalid connection. Choose another space.");
      return;
    }
    if (adjacent.length > 0 && adjacent.some((other) => !canConnect(selectedCard, other))) {
      setNotice("Every touching edge must form a valid connection. Choose a different space.");
      return;
    }
    setPlaced((items) => [...items, { card: selectedCard, cell }]);
    setHand((items) => items.filter((card) => card.id !== selectedCard.id));
    setSelected(null);
    setNotice(adjacent.length ? "Valid connection placed." : "Single card placed. It can remain unconnected.");
  }

  function removePlaced(cell: number) {
    if (locked) return;
    const item = placed.find((entry) => entry.cell === cell);
    if (!item) return;
    setPlaced((items) => items.filter((entry) => entry.cell !== cell));
    setHand((items) => [...items, item.card]);
    setNotice("Card returned to your hand.");
  }

  function endBuilding() {
    if (!started || locked) return;
    setLocked(true);
    setSelected(null);
    setPhase("asking");
    setNotice("The fields are locked. Choose an opponent and ask them to join your string.");
  }

  function beginPrizeSequence(team: string[]) {
    setTeamNames(team);
    if (hand.some((card) => card.id === "The Hanged Man")) {
      setPhase("hanged");
      setNotice("A Hanged Man is in your hand. Decide whether to use it before prize cards are collected.");
      return;
    }
    const hangedHolder = aiPlayers.find((player) => player.cards.some((card) => card.id === "The Hanged Man"));
    if (hangedHolder && team.includes(hangedHolder.name)) {
      const target = team.find((name) => name !== hangedHolder.name);
      resolvePrize(target ?? null);
      return;
    }
    resolvePrize(null);
  }

  function askAI(playerId: string) {
    if (phase !== "asking") return;
    const target = aiPlayers.find((player) => player.id === playerId);
    if (!target) return;
    const userCards = placed.map((item) => item.card);
    const legal = stringsCanJoin(userCards, target.cards);
    const rivalBest = Math.max(0, ...aiPlayers.filter((player) => player.id !== playerId).map((player) => player.points));
    const userPoints = userCards.reduce((sum, card) => sum + card.points, 0);
    const aiCanWinAlone = target.points > rivalBest;
    const partnerIsMuchSmaller = userPoints < target.points * 0.55;
    const combinedWins = target.points + userPoints > rivalBest;
    const accepts = legal && !(aiCanWinAlone && partnerIsMuchSmaller) && combinedWins;
    if (accepts) {
      setNotice(target.name + " accepts. Their string joins yours. The team has " + (target.points + userPoints) + " points.");
      beginPrizeSequence(["You", target.name]);
      return;
    }
    setNotice(!legal ? target.name + " rejects. The strings do not have a legal connecting edge." : target.name + " rejects. Their own string gives them a better chance of winning without splitting the prize.");
    if (hand.some((card) => card.id === "Judgement")) {
      setJudgementTarget(playerId);
      setPhase("judgement");
    }
  }

  function useJudgement(useIt: boolean) {
    if (!useIt || !judgementTarget) {
      setPhase("asking");
      setJudgementTarget(null);
      setNotice("The Last Judgement was not used. You may ask another player.");
      return;
    }
    const target = aiPlayers.find((player) => player.id === judgementTarget);
    const legal = !!target && stringsCanJoin(placed.map((item) => item.card), target.cards);
    setHand((cards) => cards.filter((card) => card.id !== "Judgement"));
    setJudgementTarget(null);
    if (!target || !legal) {
      setPhase("asking");
      setNotice("The Last Judgement cannot override an invalid connection. The strings remain separate.");
      return;
    }
    setNotice("The Last Judgement is used. The legal strings are forced together.");
    beginPrizeSequence(["You", target.name]);
  }

  function resolvePrize(excluded: string | null) {
    const allCards = [...placed.map((item) => item.card), ...aiPlayers.flatMap((player) => player.cards)].filter((card) => card.kind !== "WC");
    const order = ["You", ...aiPlayers.map((player) => player.name)];
    const start = (dealerIndex + 1) % order.length;
    const clockwise = [...order.slice(start), ...order.slice(0, start)];
    const totals: Record<string, number> = {};
    let recipientIndex = 0;
    allCards.forEach((card) => {
      const recipient = clockwise[recipientIndex % clockwise.length];
      recipientIndex++;
      if (recipient !== excluded) totals[recipient] = (totals[recipient] ?? 0) + card.points;
    });
    setExcludedPlayer(excluded);
    setRoundAward(totals);
    setCollectedPoints((current) => {
      const next = { ...current };
      Object.entries(totals).forEach(([name, points]) => { next[name] = (next[name] ?? 0) + points; });
      return next;
    });
    setPhase("results");
    setNotice(excluded ? excluded + " was excluded by The Hanged Man. Prize cards have been distributed clockwise." : "Prize cards have been distributed clockwise from the player after the dealer.");
  }

  function chooseHangedTarget(name: string) {
    setHand((cards) => cards.filter((card) => card.id !== "The Hanged Man"));
    resolvePrize(name);
  }

  const opponentNames = ["North Star", "Moon Garden", "The Seeker", "Sun Keeper", "Wild Rose", "The Oracle", "Stargazer"];

  return (
    <main className="tarot-game-shell">
      <header className="tarot-topbar">
        <a className="tarot-brand" href="/">ASTROLOGY TODAY <span>✦</span></a>
        <div className="tarot-topbar-right"><span className="prototype-pill">PLAYABLE PROTOTYPE</span><span className="tarot-round-label">ROUND {round}</span></div>
      </header>

      <section className="tarot-intro">
        <p className="tarot-eyebrow">A game of symbols, strategy & connection</p>
        <h1>The Tarot Game</h1>
        <p>Build connections across the astrological deck. Arrange your cards, read the table, and create the strongest string before the clock runs out.</p>
      </section>

      <section className="tarot-game-layout">
        <aside className="tarot-sidebar">
          <div className="tarot-panel">
            <div className="panel-kicker">GAME SETUP</div>
            <h2>Gather your players</h2>
            <label className="setup-label" htmlFor="player-count">Players</label>
            <select id="player-count" value={playerCount} onChange={(event) => setPlayerCount(Number(event.target.value))} disabled={started && !locked}>
              {[3, 4, 5, 6, 7, 8].map((count) => <option key={count} value={count}>{count} players</option>)}
            </select>
            <button className="gold-button" onClick={() => startRound(1)}> {started ? "Restart practice round" : "Start practice round"} </button>
            <p className="setup-note">Local practice mode · {playerCount} seats · 78-card deck</p>
          </div>

          <div className="tarot-panel tarot-score-panel">
            <div className="panel-kicker">YOUR PLAYING FIELD</div>
            <div className="score-line"><span>String points</span><strong>{score}</strong></div>
            <div className="score-line"><span>Cards placed</span><strong>{placed.length}</strong></div>
            <div className="score-line"><span>Cards in hand</span><strong>{hand.length}</strong></div>
            <div className="score-line"><span>Deck remaining</span><strong>{deck.length}</strong></div>
          </div>

          <div className="tarot-panel tarot-rules-panel">
            <div className="panel-kicker">ROUND TIMER</div>
            <div className={"timer-readout" + (seconds <= 10 ? " timer-warning" : "")}>{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</div>
            <div className="timer-track"><span style={{ width: (seconds / 60) * 100 + "%" }} /></div>
            <p>{locked ? "Field locked" : started ? "Build your strings" : "Timer starts when you deal"}</p>
            {started && !locked && <button className="quiet-button" onClick={endBuilding}>End building phase</button>}
            {phase === "results" && <button className="quiet-button" onClick={() => startRound(round + 1)}>Deal next practice round</button>}
          </div>
        </aside>

        <div className="tarot-main-column">
          <section className="table-surface">
            <div className="table-heading"><div><span className="panel-kicker">THE TABLE</span><h2>Playing fields</h2></div><span className="table-status">{started ? (locked ? "ROUND LOCKED" : "BUILDING PHASE") : "WAITING TO START"}</span></div>
            <div className="player-zones" style={{ gridTemplateColumns: playerCount > 4 ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))" }}>
              <div className="player-zone your-zone">
                <div className="zone-head"><span className="player-avatar">Y</span><div><strong>You</strong><small>YOUR TABLE</small></div><span className="zone-points">{score} pts</span></div>
                <div className="placement-grid">
                  {Array.from({ length: 35 }, (_, cell) => {
                    const card = placedByCell.get(cell);
                    return <div key={cell} className={"placement-cell" + (card ? " occupied" : "") + (selectedCard && !card && !locked ? " can-place" : "")} onClick={() => card ? removePlaced(cell) : placeAt(cell)} role="button" tabIndex={0} aria-label={card ? "Remove " + card.name : "Place selected card"} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") card ? removePlaced(cell) : placeAt(cell); }}>
                      {card && <CardFace card={card} small />}
                      {!card && selectedCard && !locked && <span className="cell-plus">+</span>}
                    </div>;
                  })}
                </div>
                <small className="zone-help">{locked ? "This field is locked." : "Select a card below, then choose a space. Click a placed card to return it to your hand."}</small>
              </div>
              {aiPlayers.map((player, index) => (
                <div className="player-zone opponent-zone" key={player.id}>
                  <div className="zone-head"><span className="player-avatar opponent-avatar">{player.name.charAt(0)}</span><div><strong>{player.name}</strong><small>AI PLAYER {index + 1}</small></div><span className="zone-points">{player.points} pts</span></div>
                  <div className="ai-string">{player.cards.map((card) => <span className="ai-card-chip" key={card.id}>{card.name} <small>+{card.points}</small></span>)}</div>
                  <div className="ai-decision">
                    {phase === "asking" && <button className="ask-button" onClick={() => askAI(player.id)} disabled={!placed.length}>Ask to join</button>}
                    {phase === "results" && <small>Prize points this round: {roundAward[player.name] ?? 0} · Total: {collectedPoints[player.name] ?? 0}</small>}
                    {phase !== "asking" && phase !== "results" && <small>{teamNames.includes(player.name) ? "Joined your team" : "Waiting for a challenge"}</small>}
                  </div>
                </div>
              ))}
            </div>
            <div className="table-footer"><span>✦ Each card has four connection edges</span><span>Cards cannot be rotated</span><span>Maximum four neighbours per card</span></div>
          </section>

          <section className="hand-panel">
            <div className="hand-heading"><div><span className="panel-kicker">YOUR HAND</span><h2>Cards in hand <span>({hand.length})</span></h2></div><span className="hand-instruction">{locked ? "Round complete" : selectedCard ? "Choose a space on your table" : "Select a card to place it"}</span></div>
            {hand.length ? <div className="hand-cards">{hand.map((card) => <CardFace key={card.id} card={card} onClick={() => { if (!locked) { setSelected(card.id === selected ? null : card.id); setNotice(card.id === selected ? "Card deselected." : card.name + " selected. Choose a space on your field."); } }} selected={selected === card.id} />)}</div> : <div className="empty-hand">{started ? "Your hand is empty. You have placed all your cards." : "Your cards will appear here when the round begins."}</div>}
            <p className="game-notice" role="status">{notice}</p>
            {phase === "results" && <div className="round-results">
              <strong>Round prize distribution</strong>
              <div>{Object.entries(roundAward).map(([name, points]) => <span key={name}>{name}: {points} points</span>)}</div>
              {excludedPlayer && <p>{excludedPlayer} received no prize cards. Their share went to the trash.</p>}
            </div>}
          </section>
        </div>
      </section>

      {(phase === "judgement" || phase === "hanged" || phase === "exclude") && <div className="game-modal-backdrop">
        <section className="game-modal" role="dialog" aria-modal="true">
          {phase === "judgement" && <>
            <p className="panel-kicker">SPECIAL CARD</p><h2>Use The Last Judgement?</h2>
            <p>You were rejected by {aiPlayers.find((player) => player.id === judgementTarget)?.name}. Judgement can force the strings together only if the connection is legal.</p>
            <div className="modal-actions"><button className="quiet-button" onClick={() => useJudgement(false)}>No</button><button className="gold-button" onClick={() => useJudgement(true)}>Yes</button></div>
          </>}
          {phase === "hanged" && <>
            <p className="panel-kicker">SPECIAL CARD</p><h2>Use Hanged Man?</h2>
            <p>Choose whether to prevent one member of the winning team from receiving prize cards this round.</p>
            <div className="modal-actions"><button className="quiet-button" onClick={() => { setHand((cards) => cards.filter((card) => card.id !== "The Hanged Man")); resolvePrize(null); }}>No</button><button className="gold-button" onClick={() => setPhase("exclude")}>Yes</button></div>
          </>}
          {phase === "exclude" && <>
            <p className="panel-kicker">THE HANGED MAN</p><h2>Choose a player to exclude</h2>
            <p>The selected winning player will receive no prize cards. Their share goes to the trash.</p>
            <div className="exclude-options">{teamNames.map((name) => <button key={name} className="ask-button" onClick={() => chooseHangedTarget(name)}>{name}</button>)}</div>
          </>}
        </section>
      </div>}
      <footer className="tarot-footer"><span>ASTROLOGY TODAY</span><span>THE TAROT GAME · EARLY PLAYABLE BUILD</span></footer>
    </main>
  );
}
