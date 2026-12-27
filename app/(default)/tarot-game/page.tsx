"use client";

import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import "./tarot-game.css";
import { useRouter } from "next/navigation";
import { attachTarotUsernameExitCleanup, claimTarotUsername, createTarotRoom } from "../../../lib/tarot-online/online";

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
  { name: "Pentacles", element: "Earth", glyph: "♦", signs: ["Capricorn", "Taurus", "Virgo"], decans: ["Jupiter", "Mars", "Sun", "Mercury", "Moon", "Saturn", "Sun", "Venus", "Mercury"], court: ["Virgo", "Taurus", "Capricorn"] },
  { name: "Cups", element: "Water", glyph: "♥", signs: ["Cancer", "Scorpio", "Pisces"], decans: ["Venus", "Mercury", "Moon", "Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars"], court: ["Pisces", "Scorpio", "Cancer"] },
  { name: "Wands", element: "Fire", glyph: "♣", signs: ["Aries", "Leo", "Sagittarius"], decans: ["Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars", "Mercury", "Moon", "Saturn"], court: ["Sagittarius", "Leo", "Aries"] },
  { name: "Swords", element: "Air", glyph: "♠", signs: ["Libra", "Aquarius", "Gemini"], decans: ["Moon", "Saturn", "Jupiter", "Venus", "Mercury", "Moon", "Jupiter", "Mars", "Sun"], court: ["Gemini", "Aquarius", "Libra"] },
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

function buildSingleDeck(): TarotCardData[] {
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

function sortHand(cards: TarotCardData[]): TarotCardData[] {
  const suitOrder: Record<string, number> = { Pentacles: 0, Cups: 1, Wands: 2, Swords: 3 };
  const rankOrder = (card: TarotCardData) => {
    const match = card.name.match(/^(\\d+) of /);
    if (match) return Number(match[1]);
    if (card.name.startsWith("Knight of ")) return 11;
    if (card.name.startsWith("Queen of ")) return 12;
    if (card.name.startsWith("King of ")) return 13;
    return 99;
  };
  const groupOrder = (card: TarotCardData) => {
    if (card.suit && !card.name.startsWith("Ace of ") && !card.name.startsWith("Page of ")) return 0;
    if (card.kind === "PC" || card.major) return 1;
    if (card.kind === "WC") return 2;
    if (card.name.startsWith("Ace of ")) return 3;
    if (card.name.startsWith("Page of ")) return 4;
    return 5;
  };
  return [...cards].sort((a, b) =>
    groupOrder(a) - groupOrder(b) ||
    (groupOrder(a) === 0 ? (suitOrder[a.suit ?? ""] ?? 9) - (suitOrder[b.suit ?? ""] ?? 9) || rankOrder(a) - rankOrder(b) : 0) ||
    (groupOrder(a) >= 3 ? (suitOrder[a.suit ?? ""] ?? 9) - (suitOrder[b.suit ?? ""] ?? 9) : 0) ||
    a.name.localeCompare(b.name) ||
    a.id.localeCompare(b.id)
  );
}

function sortNewlyDealtCards(cards: TarotCardData[]): TarotCardData[] {
  const suitOrder: Record<string, number> = { Pentacles: 0, Cups: 1, Wands: 2, Swords: 3 };
  const rankOrder = (card: TarotCardData) => {
    if (card.name.startsWith("Ace of ")) return 1;
    const number = card.name.match(/^(\\d+) of /);
    if (number) return Number(number[1]) + 1;
    if (card.name.startsWith("Page of ")) return 12;
    if (card.name.startsWith("Knight of ")) return 13;
    if (card.name.startsWith("Queen of ")) return 14;
    if (card.name.startsWith("King of ")) return 15;
    return 99;
  };
  const suited = cards.filter((card) => !!card.suit).sort((a, b) =>
    (suitOrder[a.suit ?? ""] ?? 9) - (suitOrder[b.suit ?? ""] ?? 9) ||
    rankOrder(a) - rankOrder(b) ||
    a.name.localeCompare(b.name)
  );
  const majorArcana = sortHand(cards.filter((card) => !card.suit));
  return [...suited, ...majorArcana];
}

function buildDeck(deckCount = 1): TarotCardData[] {
  return Array.from({ length: deckCount }, (_, deckIndex) =>
    buildSingleDeck().map((card) => ({
      ...card,
      id: deckIndex === 0 ? card.id : `${card.id} [Deck ${deckIndex + 1}]`,
    }))
  ).flat();
}

function hasPlayableCards(cards: TarotCardData[]): boolean {
  // The Fool can still be played. Judgement and The Hanged Man are special-effect cards,
  // so neither one keeps an exhausted-deck game alive.
  return cards.some((card) => card.name !== "The Hanged Man" && card.name !== "Judgement");
}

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
  if (a.name === "The Fool" || b.name === "The Fool") return true;
  if (a.kind === "WC" || b.kind === "WC") return false;
  const restrictedMajorElements: Record<string, string> = {
    "The Emperor": "Fire",
    "The Hierophant": "Earth",
    "The Lovers": "Air",
    "The Chariot": "Water",
    "Strength": "Fire",
    "The Hermit": "Earth",
    "Justice": "Air",
    "Death": "Water",
    "Temperance": "Fire",
    "The Devil": "Earth",
    "The Star": "Air",
    "The Moon": "Water",
  };
  const isRestrictedAceOrPage = (major: TarotCardData, elementCard: TarotCardData) =>
    major.major === true &&
    elementCard.kind === "EC" &&
    /^(Ace|Page) of /.test(elementCard.name) &&
    restrictedMajorElements[major.name] === elementCard.element;
  if (a.kind === "EC" && b.kind === "SC") {
    if (isRestrictedAceOrPage(b, a)) return false;
    return a.element === b.element;
  }
  if (b.kind === "EC" && a.kind === "SC") {
    if (isRestrictedAceOrPage(a, b)) return false;
    return a.element === b.element;
  }
  if (a.kind === "PC" && b.kind === "SC") return b.planet === a.planet || signRuler(b.sign) === a.planet;
  if (b.kind === "PC" && a.kind === "SC") return a.planet === b.planet || signRuler(a.sign) === b.planet;
  if (a.kind === "SC" && b.kind === "SC") {
    // Distinct Major Arcana sign cards may connect, including sister signs,
    // but two copies of the same Major Arcana card cannot connect to each other.
    if (a.major && b.major) return a.name !== b.name && majorSignAllowsConnection(a, b) && majorSignAllowsConnection(b, a);
    if (a.major) return majorSignAllowsConnection(a, b);
    if (b.major) return majorSignAllowsConnection(b, a);
    return !!a.sign && !!b.sign && (a.sign === b.sign || sisterSigns[a.sign] === b.sign);
  }
  return false;
}

function formatCardConnections(card: TarotCardData): string[] {
  if (card.name === "The Fool") return ["Any card"];
  if (card.kind === "EC" && /^(?:Ace|Page) of /.test(card.name)) return card.suit ? [card.suit] : [];
  const isNumericalCard = /^(?:[2-9]|10) of /.test(card.name);
  const connected = buildSingleDeck().filter((candidate) =>
    (candidate.kind === "SC" || candidate.kind === "PC") &&
    candidate.name !== "The Fool" &&
    (candidate.name !== card.name || isNumericalCard) &&
    canConnect(card, candidate)
  );
  const suitOrder = ["Swords", "Wands", "Cups", "Pentacles"];
  const numerals = connected.filter((candidate) => /^(?:[2-9]|10) of /.test(candidate.name));
  const getRuns = (values: number[]) => {
    const result: number[][] = [];
    for (const value of [...new Set(values)].sort((a, b) => a - b)) {
      const last = result[result.length - 1];
      if (last && value === last[last.length - 1] + 1) last.push(value);
      else result.push([value]);
    }
    return result;
  };
  const roman: Record<number, string> = { 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII", 9: "IX", 10: "X" };
  const formatRuns = (runs: number[][]) => runs.map((run) =>
    run.length > 1 ? roman[run[0]] + "-" + roman[run[run.length - 1]] : roman[run[0]]
  ).join(", ");
  const rangesBySuit = new Map(suitOrder.map((suit) => [
    suit,
    getRuns(numerals
      .filter((candidate) => candidate.suit === suit)
      .map((candidate) => Number(candidate.name.match(/^(\d+)/)?.[1] ?? 0))
      .filter((value) => value >= 2 && value <= 10)),
  ]));
  const numericGroups = new Map<string, { suits: string[]; ranges: string }>();
  for (const suit of suitOrder) {
    const runs = rangesBySuit.get(suit) ?? [];
    if (!runs.length) continue;
    const ranges = formatRuns(runs);
    const existing = numericGroups.get(ranges);
    if (existing) existing.suits.push(suit);
    else numericGroups.set(ranges, { suits: [suit], ranges });
  }
  const royalGroups = new Map<string, { suits: string[]; ranks: string[] }>();
  for (const rank of ["Knight", "Queen", "King"]) {
    const matchingSuits = suitOrder.filter((suit) =>
      connected.some((candidate) => candidate.name === rank + " of " + suit)
    );
    if (!matchingSuits.length) continue;
    const key = matchingSuits.join("|");
    const existing = royalGroups.get(key);
    if (existing) existing.ranks.push(rank);
    else royalGroups.set(key, { suits: matchingSuits, ranks: [rank] });
  }
  const usedRoyalGroups = new Set<string>();
  const numericLines = [...numericGroups.values()].map(({ suits, ranges }) => {
    const key = suits.join("|");
    const matchingRoyals = royalGroups.get(key);
    if (matchingRoyals) {
      usedRoyalGroups.add(key);
      return ranges + ", " + matchingRoyals.ranks.join(", ") + " of " + suits.join(" / ");
    }
    return ranges + " of " + suits.join(" / ");
  });
  const royalLines = [...royalGroups.entries()]
    .filter(([key]) => !usedRoyalGroups.has(key))
    .map(([, group]) => group.ranks.join(", ") + " of " + group.suits.join(" / "));
  const majorLines = connected
    .filter((candidate) => candidate.major || candidate.kind === "PC")
    .map((candidate) => candidate.name);
  return [...numericLines, ...royalLines, ...majorLines];
}

function displayCardTitle(name: string): string {
  const roman: Record<string, string> = { "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI", "7": "VII", "8": "VIII", "9": "IX", "10": "X" };
  return name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, number: string) => roman[number] + " OF ").toUpperCase();
}

const cardInfoSymbols: Record<string, string> = {
  "The Fool":"🜁","The Hanged Man":"🜄","Judgement":"🜂","The Magician":"☿","The High Priestess":"☽","The Empress":"♀",
  "The Emperor":"♈︎","The Hierophant":"♉︎","The Lovers":"♊︎","The Chariot":"♋︎","Strength":"♌︎","The Hermit":"♍︎",
  "Wheel of Fortune":"♃","Justice":"♎︎","Death":"♏︎","Temperance":"♐︎","The Devil":"♑︎","The Tower":"♂",
  "The Star":"♒︎","The Moon":"♓︎","The Sun":"☉","The World":"♄",
  "Ace of Swords":"🜁","Ace of Wands":"🜂","Ace of Pentacles":"🜃","Ace of Cups":"🜄",
  "Page of Swords":"🜁","Page of Wands":"🜂","Page of Pentacles":"🜃","Page of Cups":"🜄",
  "Two of Wands":"♈︎ ♂","Three of Wands":"♈︎ ☉","Four of Wands":"♈︎ ♀","Five of Wands":"♌︎ ♄","Six of Wands":"♌︎ ♃","Seven of Wands":"♌︎ ♂",
  "Eight of Wands":"♐︎ ☿","Nine of Wands":"♐︎ ☽","Ten of Wands":"♐︎ ♄","Two of Cups":"♋︎ ♀","Three of Cups":"♋︎ ☿","Four of Cups":"♋︎ ☽",
  "Five of Cups":"♏︎ ♂","Six of Cups":"♏︎ ☉","Seven of Cups":"♏︎ ♀","Eight of Cups":"♓︎ ♄","Nine of Cups":"♓︎ ♃","Ten of Cups":"♓︎ ♂",
  "Two of Swords":"♎︎ ☽","Three of Swords":"♎︎ ♄","Four of Swords":"♎︎ ♃","Five of Swords":"♒︎ ♀","Six of Swords":"♒︎ ☿","Seven of Swords":"♒︎ ☽",
  "Eight of Swords":"♊︎ ♃","Nine of Swords":"♊︎ ♂","Ten of Swords":"♊︎ ☉","Two of Pentacles":"♑︎ ♃","Three of Pentacles":"♑︎ ♂","Four of Pentacles":"♑︎ ☉",
  "Five of Pentacles":"♉︎ ☿","Six of Pentacles":"♉︎ ☽","Seven of Pentacles":"♉︎ ♄","Eight of Pentacles":"♍︎ ☉","Nine of Pentacles":"♍︎ ♀","Ten of Pentacles":"♍︎ ☿",
  "Knight of Cups":"♓︎","Knight of Pentacles":"♍︎","Knight of Swords":"♊︎","Knight of Wands":"♐︎","Queen of Cups":"♏︎","Queen of Pentacles":"♉︎",
  "Queen of Swords":"♒︎","Queen of Wands":"♌︎","King of Cups":"♋︎","King of Pentacles":"♑︎","King of Swords":"♎︎","King of Wands":"♈︎",
};

function normalizeCardName(name: string): string {
  const rankWords: Record<string, string> = { "2":"Two", "3":"Three", "4":"Four", "5":"Five", "6":"Six", "7":"Seven", "8":"Eight", "9":"Nine", "10":"Ten" };
  return name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, rank: string) => rankWords[rank] + " of ");
}

function riderWaiteDescription(card: TarotCardData): string {
  const meanings: Record<string, string> = {
    "The Fool": "Folly, mania, extravagance, intoxication, delirium, frenzy. A new beginning. Alternatively, negligence, absence, distribution, apathy, vanity.",
    "The Magician": "A skilled master of the craft. Also sickness, pain, loss, disaster, snares of enemies; self-confidence, will. Alternatively, a physician, Magus, mental disease, disgrace.",
    "The High Priestess": "Secrets, mystery, the future as yet unrevealed; silence, tenacity; mystery, wisdom, science. Alternatively, passion, moral or physical ardour, conceit, surface knowledge.",
    "The Empress": "Fruitfulness, action, initiative; the unknown, clandestine; also difficulty, doubt, ignorance. Alternatively, light, truth, the unravelling of involved matters, public rejoicings.",
    "The Emperor": "Stability, power, protection; a great person; aid, reason, conviction; authority and will. Alternatively, benevolence, compassion; confusion to enemies, obstruction, immaturity.",
    "The Hierophant": "Marriage, alliance, servitude; mercy and goodness; inspiration. Alternatively, society, overkindness, weakness.",
    "The Lovers": "Attraction, love, beauty, trials overcome. Alternatively, failure, foolish designs; marriage frustrated; contrarieties of all kinds.",
    "The Chariot": "War, triumph, presumption, vengeance, trouble. Alternatively, riot, quarrel, dispute, litigation, defeat.",
    "Strength": "Power, energy, action, courage; complete success and honours. Alternatively, despotism, abuse of power, weakness, discord, disgrace.",
    "The Hermit": "Prudence; treason, roguery, corruption. Alternatively, concealment, disguise, policy, fear, unreasoned caution.",
    "Wheel of Fortune": "Destiny, fortune, success, elevation, luck, felicity. Alternatively, increase, abundance, superfluity.",
    "Justice": "Equity, rightness, executive; triumph of the deserving side in law. Alternatively, law in all its departments, legal complications, bigotry, bias, excessive severity.",
    "The Hanged Man": "Wisdom, discernment, trials, sacrifice, intuition, divination, prophecy. Alternatively, selfishness.",
    "Death": "End, mortality, destruction, corruption. Alternatively, inertia, sleep, lethargy, petrifaction, somnambulism; hope destroyed.",
    "Temperance": "Economy, moderation, frugality. Alternatively, things connected with churches, religions, sects; disunion; unfortunate combinations; competing interests.",
    "The Devil": "Ravage, violence, vehemence, extraordinary efforts, force, fatality; predestined forces not necessarily evil. Alternatively, evil fatality, weakness, pettiness, blindness.",
    "The Tower": "Misery, distress, indigence, adversity, calamity, disgrace, deception, ruin; unforeseen catastrophe. Alternatively, the same in lesser degree; oppression, imprisonment, tyranny.",
    "The Star": "Loss, theft, privation, abandonment; hope and bright prospects. Alternatively, arrogance, haughtiness, impotence.",
    "The Moon": "Hidden enemies, danger, darkness, terror, deception, occult forces, error. Alternatively, instability, silence.",
    "The Sun": "Material happiness, fortunate marriage, contentment. Alternatively, the same in a lesser sense.",
    "Judgement": "Change of position, renewal; total loss through lawsuit. Alternatively, decision, sentence.",
    "The World": "Assured success, voyage, route, emigration, flight, change of place. Alternatively, inertia, fixity, stagnation, permanence.",
    "Ace of Wands": "Creation, invention, enterprise, beginning; birth, family, and in a sense the virility which is behind them; money, fortune, inheritance. Alternatively, decadence, ruin, clouded joy.",
    "Two of Wands": "Between the alternative readings there is no marriage possible; the Lord of Dominion; on the one hand, riches, fortune, magnificence; on the other, physical suffering, disease, chagrin, sadness.",
    "Three of Wands": "He symbolizes cooperation in business; virtue, established strength. Alternatively, the end of troubles and disappointment.",
    "Four of Wands": "They are for once almost on the surface; country life, haven of refuge, harmony, prosperity, peace, and the perfected work of these. Insomnia, journey near at hand.",
    "Five of Wands": "Strenuous competition and struggle of the search after riches and fortune. A card of gold, gain, opulence. Also strife; litigation, disputes, trickery, contradiction.",
    "Six of Wands": "Victory and great news, such as might be carried in state by the King's courier; the crown of hope, and so forth. Alternatively, apprehension, fear, disloyalty.",
    "Seven of Wands": "It signifies valour. On the intellectual plane, it signifies discussion, wordy strife; in business, negotiation. Alternatively, perplexity, embarrassments, anxiety. It is also a caution against indecision.",
    "Eight of Wands": "Swiftness, as that of an express messenger; great haste, great hope, speed towards an end which promises assured felicity; also the arrows of love. Domestic disputes for a married person.",
    "Nine of Wands": "Strength in opposition. Delay, suspension. A good friend. Alternatively, obstacles, adversity. A small profit, imprudence, usury.",
    "Ten of Wands": "The chief meaning is oppression simply, but it is also fortune, gain, any kind of success, and then it is the oppression of these things. It is also a card of false-seeming or disguise.",
    "Page of Wands": "Beside a man, he will bear favourable testimony concerning him. Young man in search of young lady. Disquiet, dispute, dangerous illness. Alternatively, anecdotes, bad news, indecision.",
    "Knight of Wands": "Departure, flight, emigration, absence. Change of residence. Alternatively, alienation, division, and discord. Intimacy, lively debate, serious matters. For a woman, marriage, but frustrated.",
    "Queen of Wands": "Love of money, or a certain success in business. Deception by women; great debate. Alternatively, good, economical, obliging, serviceable.",
    "King of Wands": "Great honour. May mean news of unexpected inheritance. Generally favourable; may signify a good marriage. Alternatively, advice that should be followed. Projects, commerce.",
    "Ace of Cups": "House of the true heart, joy, contentment, nourishment, abundance, fertility; Inflexible will, unalterable law. Alternatively, house of the false heart, instability.",
    "Two of Cups": "Love, passion, friendship, union, the interrelation of the sexes. Favourable in things of pleasure and business, as well as love; also wealth and honour. Alternatively, mistrust and apprehension.",
    "Three of Cups": "The conclusion of any matter in plenty, perfection and merriment; happy issue, victory. Alternatively, expedition, dispatch, end; excess in physical enjoyment; pleasures of the senses.",
    "Four of Cups": "Weariness, imaginary vexations, as if the wine of this world had caused satiety only; a fairy gift is now offered the wastrel, but he sees no consolation therein. Luxury, blended pleasures, insomnia.",
    "Five of Cups": "It signifies loss in pleasure, but something remains over; three have been taken, but two are left; it is a card of inheritance, but not corresponding to expectations. Alternatively, false projects.",
    "Six of Cups": "A card of the past and of memories such as childhood; happiness, enjoyment, but coming rather from the past. Transformation, new environment; pleasure.",
    "Seven of Cups": "Fairy favours, illusionary success, debauchery; sentiment, imagination. Alternatively, desire, will, determination, project.",
    "Eight of Cups": "The card speaks for itself, but is sometimes interpreted as walking away from enterprises; indolence. Alternatively, great joy, happiness, feasting. Perfect satisfaction.",
    "Nine of Cups": "Victory, success, advantage. Happiness; material happiness. Alternatively, truth, loyalty, liberty, good business.",
    "Ten of Cups": "Contentment; the perfection of that state; also perfection of human love and friendship; perfect satisfaction. End of of the false heart; indignation; violence, disappointment.",
    "Page of Cups": "A studious youth; news, message; application, reflection, meditation; also these things directed to business. A young man who is unfortunate in love. Alternatively, seduction, deception, obstacles.",
    "Knight of Cups": "An invitation is at hand. Alternatively, trickery, swindling, duplicity, fraud. A duel or personal encounter; alliance.",
    "Queen of Cups": "Loving intelligence; success, happiness, wisdom, virtue; a perfect spouse and a good mother. Distinguished woman but one not to be trusted. Alternatively, a perverse woman; vice, depravity.",
    "King of Cups": "Fair man, man of business, law, or divinity; responsible; also equity, art and science; creative intelligence. Alternatively, dishonest, double-dealing man; vice, scandal, considerable loss.",
    "Ace of Swords": "A card of great force, in love as well as in hatred. Triumph, great prosperity or great misery. The results might be disastrous; also conception, childbirth.",
    "Two of Swords": "Conformity, friendship; tenderness, affection, intimacy. Peace and restoration. Alternatively, falsehood, duplicity, disloyalty. Dealings with rogues.",
    "Three of Swords": "Absence, delay, division, sorrow, and all that the design signifies naturally. Alternatively, disorder; a meeting with one whom the Querent has compromised; also a nun.",
    "Four of Swords": "Retreat, solitude, hermit's repose, exile, tomb and coffin. Rest from strife; a truce. Alternatively, a certain success following wise administration, economy, precaution.",
    "Five of Swords": "Degradation, defeat, destruction, infamy, dishonour, loss. An attack on the fortune of the Querent. A sign of sorrow and mourning.",
    "Six of Swords": "The card signifies a pleasant voyage; science, earned success. Alternatively, declaration, confession, publicity; one account says that it is a proposal of love. Unfavourable issue of lawsuit.",
    "Seven of Swords": "Design, attempt, wish, hope, confidence; unstable effort, futility; also quarrelling, a plan that may fail, annoyance. Alternatively, good advice that's probably neglected, counsel, instruction.",
    "Eight of Swords": "Bad news, crisis, conflict; also sickness; shortened force, interference, what is unforeseen; fatality.",
    "Nine of Swords": "Cruelty, death, failure, delay, deception, disappointment, despair. An ecclesiastic, a priest; bad omen. Alternatively, imprisonment, shame. Good ground for suspicion against a doubtful person.",
    "Ten of Swords": "This card signifies ruin, although it is not especially a card of violent death. Change; new condition; condemnation. Alternatively, advantage, profit, success, but none of these are permanent.",
    "Page of Swords": "Authority, overseeing, spying, examination. An indiscreet person will pry into the Querent's secrets. That which is unforeseen, unprepared state; sickness is also intimated. Astonishing news.",
    "Knight of Swords": "Skill, bravery, wrath, war, ruin. A soldier, man of arms; heroic action predicted for soldier. Alternatively, imprudence, incapacity, extravagance. Dispute with an imbecile person.",
    "Queen of Swords": "Female sadness and embarrassment, absence, sterility, privation, separation. Sincere friends; deception by women; great debate. Alternatively, malice, bigotry, deceit. Gluttony; bad company.",
    "King of Swords": "Power, command, authority, law, and so forth. A lawyer, senator, doctor. Alternatively, cruelty, perversity, evil intention. A bad man; also a caution to put an end to a ruinous lawsuit.",
    "Ace of Pentacles": "Perfect contentment, ecstasy; also speedy intelligence; gold. It shews prosperity, comfortable material conditions. The most favourable of all cards. Alternatively, the evil side of wealth.",
    "Two of Pentacles": "Gaiety and recreation. News and messages in writing; harmonious change. Troubles are more imaginary than real. Alternatively, enforced gaiety, simulated enjoyment.",
    "Three of Pentacles": "Material works, trade and skilled labour; usually, however, regarded as a card of aristocracy, renown, glory. If for a man, celebrity for his eldest son. Alternatively, mediocrity, in work and otherwise.",
    "Four of Pentacles": "The surety of possessions, earthly power, cleaving to that which one has; gifts, inheritance. Alternatively, suspense, delay, opposition, hindrances.",
    "Five of Pentacles": "The card foretells material trouble above all. Conquest of fortune by reason; worry. Alternatively, disorder, chaos, ruin, discord, profligacy. Troubles in love.",
    "Six of Pentacles": "Presents, gifts, gratification, material success; attention, vigilance. The present must not be relied on. Alternatively, desire, cupidity, envy, jealousy, illusion. A check on the Querent's ambition.",
    "Seven of Pentacles": "A card of money, business, barter. Alternatively, failure, successes unfulfilled; cause for anxiety regarding money which it may be proposed to lend. Impatience, apprehension, suspicion.",
    "Eight of Pentacles": "Employment, craftsmanship, skill in craft and business. Alternatively, voided ambition, vanity, the ingenious mind turned to cunning deceit and intrigue.",
    "Nine of Pentacles": "Prudence, success, accomplishment, discernment. Alternatively, roguery, deception, voided project, bad faith. Vain hopes.",
    "Ten of Pentacles": "Gain, riches; family matters, house or dwelling. Alternatively, chance, fatality, loss, robbery, gambling, games of hazard; sometimes gift, dowry, pension. Expectation justified. Disappointment.",
    "Page of Pentacles": "Study, scholarship; another reading says news, messages and the bringer thereof; also rule, management. Alternatively, prodigality, liberality, luxury; unfavourable news. Sometimes degradation.",
    "Knight of Pentacles": "A useful man; useful discoveries. Alternatively, inertia, idleness, stagnation; also placidity, discouragement, carelessness. A brave man out of employment.",
    "Queen of Pentacles": "Opulence, generosity, magnificence, security, liberty. Alternatively, evil, suspicion, suspense, fear, mistrust. An illness.",
    "King of Pentacles": "Valour, business and normal intellectual aptitude, sometimes mathematical gifts and attainments of this kind; success in these paths. Alternatively, vice, perversity, corruption. An old and vicious man.",
    "3 of Swords": "A heart pierced by three swords hangs beneath a stormy sky. The image represents heartbreak, sorrow, painful truth, and emotional separation."
  };
  const meaning = meanings[normalizeCardName(card.name)];
  if (meaning) return meaning;
  if (card.kind === "PC") return "This Planet Card represents the planetary principle of " + (card.planet ?? "its associated planet") + " within the game's astrological connections.";
  if (card.kind === "WC") return "This special card has a unique effect in the game and is held for its designated moment.";
  const suitThemes: Record<string, string> = { Wands: "ambition, energy, creativity, and action", Cups: "emotion, relationships, imagination, and connection", Swords: "thought, communication, conflict, and discernment", Pentacles: "work, resources, practical matters, and material life" };
  const rank = card.name.match(/^(Ace|Page|Knight|Queen|King|[0-9]+) of /)?.[1] ?? "card";
  const themes: Record<string, string> = { Ace: "a new opportunity or beginning", "2": "balance, choice, or the meeting of two forces", "3": "growth, collaboration, or the development of an idea", "4": "stability, structure, or a pause for reflection", "5": "conflict, disruption, or a challenging change", "6": "movement toward harmony, assistance, or transition", "7": "assessment, persistence, or a test of conviction", "8": "focused effort, movement, or the development of skill", "9": "near-completion, independence, or a personal culmination", "10": "completion, culmination, or the consequences of a full cycle", Page: "curiosity, a developing outlook, or a message", Knight: "movement, pursuit, or the active expression of an idea", Queen: "mature understanding or the inward expression of the suit", King: "mastery, responsibility, or the outward expression of the suit" };
  return "In the Rider–Waite tradition, this card's imagery is associated with " + (themes[rank] ?? "its suit's themes") + ", expressed through " + (suitThemes[card.suit ?? ""] ?? "the card's symbolism") + ".";
}

function CardFace({ card, small = false, onClick, selected = false, draggable = false, dragging = false, onPointerDown, cardRef }: { card: TarotCardData; small?: boolean; onClick?: () => void; selected?: boolean; draggable?: boolean; dragging?: boolean; onPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void; cardRef?: (node: HTMLButtonElement | null) => void }) {
  const rankWords: Record<string, string> = { "2": "Two", "3": "Three", "4": "Four", "5": "Five", "6": "Six", "7": "Seven", "8": "Eight", "9": "Nine", "10": "Ten" };
  const artworkName = card.name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, rank: string) => rankWords[rank] + " of ");
  // Wikimedia catalogs these two Ace scans under "One of ..." rather than "Ace of ...".
  const commonsName = card.name === "Ace of Pentacles"
    ? "One of Pentacles"
    : card.name === "Ace of Swords"
      ? "One of Swords"
      : artworkName;
  const imageUrl = "https://commons.wikimedia.org/wiki/Special:FilePath/" +
    encodeURIComponent(commonsName + " (Rider-Waite Smith tarot deck).png") + "?width=500";
  return (
    <button type="button" draggable={false} className={"tarot-card" + (small ? " tarot-card-small" : "") + (selected ? " is-selected" : "") + (dragging ? " is-dragging" : "") + (draggable ? " is-draggable" : "")} onClick={onClick} onPointerDown={onPointerDown} ref={cardRef} aria-label={card.name}>
      <span className="tarot-card-inner">
        <img className="tarot-card-image" src={imageUrl} alt={card.name} loading="lazy" />
        
      </span>
    </button>
  );
}

type PlacedCard = { card: TarotCardData; cell: number; originalCell?: number; originalOwner?: string };
type AIPlayer = { id: string; name: string; hand: TarotCardData[]; cards: TarotCardData[]; points: number; field?: PlacedCard[] };
type GamePhase = "building" | "asking" | "ai-asking" | "ai-invite" | "joining" | "judgement" | "hanged" | "exclude" | "ask-rejected" | "ask-feedback" | "results" | "gameover";

const aiCellForIndex = (index: number) => index; // Legacy fallback; active AI grids use layoutAIString().

function buildAIString(hand: TarotCardData[]): TarotCardData[] {
  // The Hanged Man and Judgement are held for their end-of-round effects.
  // Only The Fool is a playable wild card.
  const playableHand = hand.filter((card) => card.name !== "The Hanged Man" && card.name !== "Judgement");
  if (!playableHand.length) return [];
  // When exactly two playable cards remain, the AI plays both even if they
  // cannot legally connect to one another. They are placed in separate cells.
  if (hand.length === 2 && playableHand.length === 2) return playableHand;

  // Find the longest legal sequence the AI can build, rather than stopping at
  // the first compatible pair. Every new card must connect to the previous
  // card in the sequence, so the result can be laid out as one continuous string.
  let best: TarotCardData[] = [];
  let bestPoints = -1;
  let explored = 0;
  const searchLimit = 50000;

  function search(path: TarotCardData[], remaining: TarotCardData[]) {
    explored++;
    const points = path.reduce((sum, card) => sum + card.points, 0);
    if (path.length > best.length || (path.length === best.length && points > bestPoints)) {
      best = path;
      bestPoints = points;
    }
    if (!remaining.length || path.length === playableHand.length || explored >= searchLimit) return;

    const last = path[path.length - 1];
    const nextCards = remaining
      .filter((card) => (canConnect(last, card) && !path.some((item) => item.name === "The Fool") && card.name !== "The Fool") || (card.name === "The Fool" && path.length === 1 && last.name !== "The Fool" && canConnect(last, card)) || (last.name === "The Fool" && path.length === 1 && canConnect(last, card)))
      .sort((a, b) => b.points - a.points);

    for (const next of nextCards) {
      search(
        [...path, next],
        remaining.filter((card) => card.id !== next.id),
      );
      if (best.length === playableHand.length || explored >= searchLimit) return;
    }
  }

  const starts = playableHand.slice().sort((a, b) => b.points - a.points);
  for (const first of starts) {
    search([first], hand.filter((card) => card.id !== first.id));
    if (best.length === hand.length || explored >= searchLimit) break;
  }

  return best;
}

function stringsCanJoin(first: TarotCardData[], second: TarotCardData[]): boolean {
  if (!first.length || !second.length) return false;
  // A Fool may bridge exactly two cards. It can accept another string only
  // when it is currently at an exposed end, not when it already has two neighbours.
  const foolHasRoom = (cards: TarotCardData[]) => {
    const index = cards.findIndex((card) => card.name === "The Fool");
    return index < 0 || index === 0 || index === cards.length - 1;
  };
  if (!foolHasRoom(first) || !foolHasRoom(second)) return false;
  return first.some((a) => second.some((b) => canConnect(a, b)));
}

const alliancePotentialCache = new Map<string, { score: number; cards: TarotCardData[]; field: PlacedCard[] }>();

/**
 * Finds the strongest legal connected arrangement from an unrestricted pool
 * of alliance cards. Cards may be reordered and placed in any legal grid cell,
 * including branches. The bounded beam search prevents combinatorial searches
 * from blocking the browser during an invitation decision.
 */
function bestAlliancePotential(
  cards: TarotCardData[],
  seedFields: PlacedCard[][] = [],
): { score: number; cards: TarotCardData[]; field: PlacedCard[] } {
  const unique = Array.from(new Map(cards
    .filter((card) => card.name !== "The Hanged Man" && card.name !== "Judgement")
    .map((card) => [card.id, card])).values())
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!unique.length) return { score: 0, cards: [], field: [] };

  const validIds = new Set(unique.map((card) => card.id));
  const usableSeeds = seedFields
    .map((field) => field.filter((item) => validIds.has(item.card.id)))
    .filter((field) => field.length > 0);
  const seedKey = usableSeeds
    .map((field) => field.map((item) => item.cell + ":" + item.card.id).sort().join(","))
    .sort()
    .join(";");
  const cacheKey = unique.map((card) => card.id).join("|") + "#" + seedKey;
  const cached = alliancePotentialCache.get(cacheKey);
  if (cached) return cached;

  type SearchState = { field: PlacedCard[]; remaining: TarotCardData[]; score: number };
  const width = 7;
  const height = 5;
  const beamWidth = 256;
  const expansionLimit = 85000;
  let expansions = 0;
  let best: { score: number; cards: TarotCardData[]; field: PlacedCard[] } = { score: 0, cards: [], field: [] };
  const neighboursOf = (cell: number) => {
    const row = Math.floor(cell / width);
    const col = cell % width;
    return [
      ...(row > 0 ? [cell - width] : []),
      ...(row < height - 1 ? [cell + width] : []),
      ...(col > 0 ? [cell - 1] : []),
      ...(col < width - 1 ? [cell + 1] : []),
    ];
  };
  const scoreField = (field: PlacedCard[]) => field.reduce((sum, item) => sum + item.card.points, 0);
  const makeState = (field: PlacedCard[]): SearchState => {
    const included = new Set(field.map((item) => item.card.id));
    return {
      field: field.map((item) => ({ ...item })),
      remaining: unique.filter((card) => !included.has(card.id)),
      score: scoreField(field),
    };
  };

  const initialCell = 17;
  const beam: SearchState[] = unique.map((card) => ({
    field: [{ card, cell: initialCell }],
    remaining: unique.filter((item) => item.id !== card.id),
    score: card.points,
  }));
  for (const seed of usableSeeds) {
    const seedState = makeState(seed);
    const occupied = new Map(seedState.field.map((item) => [item.cell, item.card]));
    const seedIsLegal = seedState.field.every((item) => {
      const adjacent = neighboursOf(item.cell).map((cell) => occupied.get(cell)).filter((card): card is TarotCardData => !!card);
      return adjacent.every((card) => canConnect(item.card, card)) &&
        (item.card.name !== "The Fool" || adjacent.length <= 2);
    });
    if (!seedIsLegal) continue;
    if (seedState.score > best.score ||
      (seedState.score === best.score && seedState.field.length > best.cards.length)) {
      best = { score: seedState.score, cards: seedState.field.map((item) => item.card), field: seedState.field };
    }
    beam.push(seedState);
  }

  const stateKey = (state: SearchState) =>
    state.field.map((item) => item.cell + ":" + item.card.id).sort().join("|") +
    "/" + state.remaining.map((card) => card.id).sort().join(",");

  let currentBeam = beam;
  while (currentBeam.length && expansions < expansionLimit) {
    const expanded: SearchState[] = [];
    for (const state of currentBeam) {
      if (state.score > best.score ||
        (state.score === best.score && state.field.length > best.cards.length)) {
        best = {
          score: state.score,
          cards: state.field.map((item) => item.card),
          field: state.field,
        };
      }
      if (!state.remaining.length) continue;

      const occupied = new Map(state.field.map((item) => [item.cell, item.card]));
      const candidateCells = Array.from(new Set(state.field.flatMap((item) => neighboursOf(item.cell))))
        .filter((cell) => !occupied.has(cell));
      for (const card of state.remaining) {
        for (const cell of candidateCells) {
          if (++expansions > expansionLimit) break;
          const adjacent = neighboursOf(cell)
            .map((neighbor) => occupied.get(neighbor))
            .filter((neighbor): neighbor is TarotCardData => !!neighbor);
          if (!adjacent.length || adjacent.length > 4 || adjacent.some((neighbor) => !canConnect(card, neighbor))) continue;
          if (card.name === "The Fool" && adjacent.length > 2) continue;
          const foolAlreadyFull = adjacent.some((neighbor) => {
            if (neighbor.name !== "The Fool") return false;
            const foolItem = state.field.find((item) => item.card.name === "The Fool");
            return !!foolItem && neighboursOf(foolItem.cell)
              .filter((neighborCell) => occupied.has(neighborCell)).length >= 2;
          });
          if (foolAlreadyFull) continue;
          const nextField = [...state.field, { card, cell }];
          expanded.push({
            field: nextField,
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
    currentBeam = expanded
      .sort((a, b) => b.score - a.score || b.field.length - a.field.length)
      .filter((state) => {
        const key = stateKey(state);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, beamWidth);
  }

  if (alliancePotentialCache.size >= 512) {
    const oldestKey = alliancePotentialCache.keys().next().value;
    if (oldestKey) alliancePotentialCache.delete(oldestKey);
  }
  alliancePotentialCache.set(cacheKey, best);
  return best;
}

/**
 * Search freely for a stronger string, but never sacrifice the strongest
 * string that already existed before the alliance. Existing strings seed the
 * search; unused cards remain on their original owner's field.
 */
function arrangeAllianceFields(
  memberNames: string[],
  originalFields: Record<string, PlacedCard[]>,
  preferredHost: string,
): Record<string, PlacedCard[]> | null {
  const names = Array.from(new Set(memberNames));
  const originalItems = names.flatMap((name) =>
    (originalFields[name] ?? []).map((item) => ({ ...item, owner: name })),
  );
  const uniqueItems = Array.from(new Map(originalItems.map((item) => [item.card.id, item])).values());
  const seedEntries = names.flatMap((owner) =>
    connectedComponents(originalFields[owner] ?? []).map((field) => ({ owner, field })),
  );
  const scoreOf = (field: PlacedCard[]) => field.reduce((sum, item) => sum + item.card.points, 0);
  const baseline = seedEntries
    .filter(({ field }) => field.some((item) => item.card.name !== "The Hanged Man" && item.card.name !== "Judgement"))
    .sort((a, b) => scoreOf(b.field) - scoreOf(a.field) || b.field.length - a.field.length)[0];
  if (!baseline) return null;

  const potential = bestAlliancePotential(
    uniqueItems.map((item) => item.card),
    seedEntries.map((entry) => entry.field),
  );
  const useBaseline = potential.score <= scoreOf(baseline.field);
  const selectedField = useBaseline ? baseline.field : potential.field;
  const selectedCards = useBaseline ? baseline.field.map((item) => item.card) : potential.cards;
  const strongestStringByOwner = new Map<string, number>();
  seedEntries.forEach(({ owner, field }) => {
    strongestStringByOwner.set(owner, Math.max(strongestStringByOwner.get(owner) ?? 0, scoreOf(field)));
  });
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
  const boards: Record<string, PlacedCard[]> = Object.fromEntries(names.map((name) => [
    name,
    uniqueItems
      .filter((item) => item.owner === name && !selectedIds.has(item.card.id))
      .map(({ card, cell }) => ({ card, cell })),
  ]));

  const width = 7;
  const height = 5;
  const neighboursOf = (cell: number) => {
    const row = Math.floor(cell / width);
    const col = cell % width;
    return [
      ...(row > 0 ? [cell - width] : []),
      ...(row < height - 1 ? [cell + width] : []),
      ...(col > 0 ? [cell - 1] : []),
      ...(col < width - 1 ? [cell + 1] : []),
    ];
  };
  const hostLeftovers = boards[host] ?? [];
  const isLegalCombined = (candidate: PlacedCard[]) => {
    const combined = [...hostLeftovers, ...candidate];
    const occupied = new Map<number, TarotCardData>();
    for (const item of combined) {
      if (occupied.has(item.cell)) return false;
      occupied.set(item.cell, item.card);
    }
    for (const item of combined) {
      const adjacent = neighboursOf(item.cell)
        .map((cell) => occupied.get(cell))
        .filter((card): card is TarotCardData => !!card);
      if (adjacent.some((card) => !canConnect(item.card, card))) return false;
      if (item.card.name === "The Fool" && adjacent.length > 2) return false;
    }
    return true;
  };

  let hostString: PlacedCard[] | null = null;
  if (useBaseline && host === baseline.owner && isLegalCombined(selectedField)) {
    // Keep the existing winning string exactly where it already works.
    hostString = selectedField.map((item) => ({ ...item }));
  } else {
    const transforms = [
      (x: number, y: number) => [x, y] as const,
      (x: number, y: number) => [width - 1 - x, y] as const,
      (x: number, y: number) => [x, height - 1 - y] as const,
      (x: number, y: number) => [width - 1 - x, height - 1 - y] as const,
    ];
    for (const transform of transforms) {
      const transformed = selectedField.map((item) => {
        const x = item.cell % width;
        const y = Math.floor(item.cell / width);
        const [tx, ty] = transform(x, y);
        return { card: item.card, x: tx, y: ty };
      });
      const minX = Math.min(...transformed.map((item) => item.x));
      const maxX = Math.max(...transformed.map((item) => item.x));
      const minY = Math.min(...transformed.map((item) => item.y));
      const maxY = Math.max(...transformed.map((item) => item.y));
      for (let offsetY = -minY; offsetY <= height - 1 - maxY && !hostString; offsetY++) {
        for (let offsetX = -minX; offsetX <= width - 1 - maxX && !hostString; offsetX++) {
          const candidate = transformed.map((item) => ({
            card: item.card,
            cell: (item.y + offsetY) * width + item.x + offsetX,
          }));
          if (isLegalCombined(candidate)) hostString = candidate;
        }
      }
      if (hostString) break;
    }
  }

  // If the higher-scoring layout cannot fit on the preferred host, fall back
  // to the original best string on its existing board rather than lowering score.
  if (!hostString && !useBaseline) {
    const fallbackHost = baseline.owner;
    const baselineIds = new Set(baseline.field.map((item) => item.card.id));
    const fallbackBoards: Record<string, PlacedCard[]> = Object.fromEntries(names.map((name) => [
      name,
      originalItems
        .filter((item) => item.owner === name && !baselineIds.has(item.card.id))
        .map(({ card, cell }) => ({ card, cell })),
    ]));
    const fallbackLeftovers = fallbackBoards[fallbackHost] ?? [];
    const occupied = new Set(fallbackLeftovers.map((item) => item.cell));
    const fallback = baseline.field.map((item) => ({ ...item }));
    if (fallback.every((item) => !occupied.has(item.cell))) {
      const combined = [...fallbackLeftovers, ...fallback];
      const map = new Map(combined.map((item) => [item.cell, item.card]));
      const valid = combined.every((item) => {
        const adjacent = neighboursOf(item.cell).map((cell) => map.get(cell)).filter((card): card is TarotCardData => !!card);
        return adjacent.every((card) => canConnect(item.card, card)) &&
          (item.card.name !== "The Fool" || adjacent.length <= 2);
      });
      if (valid) {
        fallbackBoards[fallbackHost] = [...fallbackLeftovers, ...fallback];
        return fallbackBoards;
      }
    }
  }
  if (!hostString) return null;
  boards[host] = [...hostLeftovers, ...hostString];
  return boards;
}

function aiGridLayoutIsLegal(cards: TarotCardData[]): boolean {
  if (cards.length > 35) return false;
  if (cards.length && layoutAIString(cards).length !== cards.length) return false;
  const occupied = new Map<number, TarotCardData>();
  layoutAIString(cards).forEach(({ card, cell }) => occupied.set(cell, card));
  for (const [cell, card] of occupied) {
    const col = cell % 7;
    const neighbors = [cell - 7, cell + 7, ...(col > 0 ? [cell - 1] : []), ...(col < 6 ? [cell + 1] : [])]
      .filter((next) => next >= 0 && next < 35 && occupied.has(next));
    if (neighbors.some((next) => !canConnect(card, occupied.get(next)!))) return false;
    if (card.name === "The Fool" && neighbors.length > 2) return false;
  }
  return true;
}

function layoutAIString(cards: TarotCardData[]): PlacedCard[] {
  if (!cards.length) return [];
  if (cards.length > 35) return [];
  if (cards.length === 2 && !canConnect(cards[0], cards[1])) {
    // Keep the two remaining cards separate so they are both visible without
    // creating an accidental connection between them.
    return [{ card: cards[0], cell: 16 }, { card: cards[1], cell: 18 }];
  }

  // Lay the string along an induced path: each new card touches only the
  // previous card in the sequence. This prevents accidental side contacts
  // from creating illegal connections, while leaving open spaces around the
  // entire string for future alliances.
  const width = 7;
  const height = 5;
  const neighborsOf = (cell: number) => {
    const row = Math.floor(cell / width);
    const col = cell % width;
    return [
      ...(row > 0 ? [cell - width] : []),
      ...(row < height - 1 ? [cell + width] : []),
      ...(col > 0 ? [cell - 1] : []),
      ...(col < width - 1 ? [cell + 1] : []),
    ];
  };

  // A stable seed gives different players/card strings different shapes,
  // without changing positions between renders.
  const seed = cards.reduce((value, card) => {
    for (let i = 0; i < card.id.length; i++) value = (value * 31 + card.id.charCodeAt(i)) >>> 0;
    return value;
  }, 2166136261);
  const preferredStart = 10 + (seed % 15);
  const startCells = [preferredStart, 17, 9, 11, 23, 15, 3, 31];

  let explored = 0;
  const searchLimit = 30000;

  for (const startCell of startCells) {
    const path = [startCell];
    const occupied = new Set(path);

    const search = (index: number): boolean => {
      if (index === cards.length) return true;
      if (++explored > searchLimit) return false;

      const previousCell = path[path.length - 1];
      const previousCard = cards[index - 1];
      const nextCard = cards[index];
      if (!canConnect(previousCard, nextCard)) return false;

      const candidates = neighborsOf(previousCell).filter((cell) => {
        if (occupied.has(cell)) return false;
        // The new cell must touch exactly the previous card, not an earlier
        // card elsewhere in the string.
        return neighborsOf(cell).filter((neighbor) => occupied.has(neighbor)).length === 1;
      });

      const score = (cell: number) => {
        const open = neighborsOf(cell).filter((neighbor) => !occupied.has(neighbor)).length;
        const previousDirection = path.length > 1
          ? previousCell - path[path.length - 2]
          : 0;
        const nextDirection = cell - previousCell;
        const turns = previousDirection !== 0 && nextDirection !== previousDirection ? 1 : 0;
        const row = Math.floor(cell / width);
        const col = cell % width;
        const edgePenalty = row === 0 || row === height - 1 || col === 0 || col === width - 1 ? 1 : 0;
        // Prefer turning into roomy spaces, but avoid hugging the board edge.
        return open * 3 + turns * 2 - edgePenalty + (((cell * 17 + seed) % 11) / 100);
      };
      candidates.sort((a, b) => score(b) - score(a));

      for (const cell of candidates) {
        path.push(cell);
        occupied.add(cell);
        if (search(index + 1)) return true;
        occupied.delete(cell);
        path.pop();
        if (explored > searchLimit) break;
      }
      return false;
    };

    if (search(1)) {
      return cards.map((card, index) => ({ card, cell: path[index] }));
    }
    if (explored > searchLimit) break;
  }

  // Deterministic fallback: a 23-cell induced path through the 7×5 grid.
  // It preserves edge-to-edge legality while avoiding invisible fields when
  // the randomized search reaches its exploration limit.
  const fallbackCells = [0, 1, 2, 3, 4, 5, 6, 13, 20, 19, 18, 17, 16, 15, 14, 21, 28, 29, 30, 31, 32, 33, 34];
  if (cards.length <= fallbackCells.length && cards.every((card, index) => index === 0 || canConnect(cards[index - 1], card))) {
    return cards.map((card, index) => ({ card, cell: fallbackCells[index] }));
  }
  return [];
}

function visibleAIField(player: AIPlayer): PlacedCard[] {
  // An empty persisted field must not hide cards that still exist in the
  // player's authoritative cards array. Rebuild a legal display layout.
  return player.field?.length ? player.field : layoutAIString(player.cards);
}

/**
 * Simulates adding one complete connected string to an alliance member's
 * board. Alliance rearrangement uses the same adjacency and connection rules
 * as normal building; it only changes which cards can be picked up and moved.
 */
function fitAllianceField(target: PlacedCard[], source: TarotCardData[]): PlacedCard[] | null {
  if (!source.length) return null;
  if (new Set([...target.map((item) => item.card.id), ...source.map((card) => card.id)]).size !== target.length + source.length) return null;
  if (!target.length) return layoutAIString(source);
  return attachAIStringToField(target, source);
}

/**
 * Places a rival string anywhere it can legally attach to an existing field.
 * The returned board preserves the actual hypothetical geometry, allowing
 * later rival teams to attach to any exposed card, not just a linear endpoint.
 */
function attachAIStringToField(target: PlacedCard[], source: TarotCardData[]): PlacedCard[] | null {
  if (!target.length || !source.length || target.length + source.length > 35) return null;
  const width = 7;
  const neighborsOf = (cell: number) => {
    const row = Math.floor(cell / width);
    const col = cell % width;
    return [
      ...(row > 0 ? [cell - width] : []),
      ...(row < 4 ? [cell + width] : []),
      ...(col > 0 ? [cell - 1] : []),
      ...(col < 6 ? [cell + 1] : []),
    ];
  };
  const orientations = [source, [...source].reverse()];
  for (const oriented of orientations) {
    const search = (index: number, occupied: Map<number, TarotCardData>): Map<number, TarotCardData> | null => {
      if (index === oriented.length) return occupied;
      const card = oriented[index];
      const previousCell = index > 0
        ? Array.from(occupied.entries()).find(([, value]) => value.id === oriented[index - 1].id)?.[0]
        : undefined;
      const candidateCells = index === 0
        ? Array.from(occupied.keys()).flatMap((cell) => neighborsOf(cell))
        : previousCell === undefined ? [] : neighborsOf(previousCell);
      for (const cell of new Set(candidateCells)) {
        if (cell < 0 || cell >= 35 || occupied.has(cell)) continue;
        const adjacentCells = neighborsOf(cell).filter((neighbor) => occupied.has(neighbor));
        if (!adjacentCells.length) continue;
        const adjacentCards = adjacentCells.map((neighbor) => occupied.get(neighbor)!);
        if (adjacentCards.some((neighbor) => !canConnect(card, neighbor))) continue;
        if (card.name === "The Fool" && adjacentCards.length > 2) continue;
        const existingFoolWouldOverflow = adjacentCells.some((neighbor) => {
          if (occupied.get(neighbor)?.name !== "The Fool") return false;
          return neighborsOf(neighbor).filter((next) => occupied.has(next)).length >= 2;
        });
        if (existingFoolWouldOverflow) continue;
        const next = new Map(occupied);
        next.set(cell, card);
        const result = search(index + 1, next);
        if (result) return result;
      }
      return null;
    };
    const initial = new Map<number, TarotCardData>(target.map(({ card, cell }) => [cell, card]));
    const result = search(0, initial);
    if (result) return Array.from(result.entries()).map(([cell, card]) => ({ card, cell }));
  }
  return null;
}

function foolPlacementIsValid(card: TarotCardData, adjacent: TarotCardData[], field: PlacedCard[]): boolean {
  // The Fool is a bridge: it may touch two cards, but never three or more.
  if (card.name === "The Fool" && adjacent.length > 2) return false;
  for (const neighbour of adjacent) {
    if (neighbour.name !== "The Fool") continue;
    const placedNeighbour = field.find((item) => item.card.id === neighbour.id);
    if (!placedNeighbour) continue;
    const col = placedNeighbour.cell % 7;
    const cells = [placedNeighbour.cell - 7, placedNeighbour.cell + 7, ...(col > 0 ? [placedNeighbour.cell - 1] : []), ...(col < 6 ? [placedNeighbour.cell + 1] : [])];
    const degree = cells.filter((cell) => field.some((item) => item.cell === cell)).length;
    if (degree >= 2) return false;
  }
  return true;
}

function canAnyCardAttachToField(source: PlacedCard[], targetField: PlacedCard[]): boolean {
  if (!source.length || !targetField.length) return false;
  const occupied = new Map<number, TarotCardData>(targetField.map(({ card, cell }) => [cell, card]));
  return source.some(({ card }) => {
    for (const occupiedCell of occupied.keys()) {
      const row = Math.floor(occupiedCell / 7);
      const col = occupiedCell % 7;
      const candidates = [
        ...(row > 0 ? [occupiedCell - 7] : []),
        ...(row < 4 ? [occupiedCell + 7] : []),
        ...(col > 0 ? [occupiedCell - 1] : []),
        ...(col < 6 ? [occupiedCell + 1] : []),
      ];
      for (const cell of candidates) {
        if (occupied.has(cell)) continue;
        const cellCol = cell % 7;
        const adjacentCells = [
          ...(cell >= 7 ? [cell - 7] : []),
          ...(cell < 28 ? [cell + 7] : []),
          ...(cellCol > 0 ? [cell - 1] : []),
          ...(cellCol < 6 ? [cell + 1] : []),
        ].filter((neighbor) => occupied.has(neighbor));
        if (!adjacentCells.length || adjacentCells.length > 4) continue;
        const adjacentCards = adjacentCells.map((neighbor) => occupied.get(neighbor)!);
        if (adjacentCards.every((neighbor) => canConnect(card, neighbor)) &&
          foolPlacementIsValid(card, adjacentCards, targetField)) return true;
      }
    }
    return false;
  });
}

function connectedComponents(items: PlacedCard[]): PlacedCard[][] {
  const remaining = new Map(items.map((item) => [item.cell, item]));
  const components: PlacedCard[][] = [];
  while (remaining.size) {
    const first = remaining.values().next().value as PlacedCard;
    const queue = [first];
    const component: PlacedCard[] = [];
    remaining.delete(first.cell);
    while (queue.length) {
      const current = queue.shift()!;
      component.push(current);
      const col = current.cell % 7;
      const neighbors = [current.cell - 7, current.cell + 7, ...(col > 0 ? [current.cell - 1] : []), ...(col < 6 ? [current.cell + 1] : [])];
      neighbors.forEach((cell) => {
        const next = remaining.get(cell);
        if (next) { remaining.delete(cell); queue.push(next); }
      });
    }
    components.push(component);
  }
  return components;
}

export default function TarotGamePage() {
  const [masterVolume, setMasterVolume] = useState(2);
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [soundMuted, setSoundMuted] = useState(false);
  const [showAllOpponentBoards, setShowAllOpponentBoards] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [onlineMode, setOnlineMode] = useState(false);
  const [onlineEntryOpen, setOnlineEntryOpen] = useState(false);
  const [onlineCreateOpen, setOnlineCreateOpen] = useState(false);
  const [onlineJoinOpen, setOnlineJoinOpen] = useState(false);
  const [onlineJoinBusy, setOnlineJoinBusy] = useState(false);
  const router = useRouter();
  const [onlineUsername, setOnlineUsername] = useState("");
  const [onlinePlayerCount, setOnlinePlayerCount] = useState(4);
  const [onlineTimerMinutes, setOnlineTimerMinutes] = useState(3);
  const [onlineDeckCount, setOnlineDeckCount] = useState(1);
  const [onlineUsernameError, setOnlineUsernameError] = useState("");
  const [onlineCreateBusy, setOnlineCreateBusy] = useState(false);

  async function handleJoinOnlineLobby() {
    if (!onlineUsername.trim()) {
      setOnlineUsernameError("Please create a username.");
      return;
    }
    setOnlineJoinBusy(true);
    setOnlineUsernameError("");
    try {
      const claimed = await claimTarotUsername(onlineUsername);
      window.localStorage.setItem("tarot-online-username-v1", claimed.username);
      setOnlineUsername(claimed.username);
      setOnlineEntryOpen(false);
      router.push("/tarot-game/online");
    } catch (error) {
      setOnlineUsernameError(error instanceof Error ? error.message : "Unable to reserve that username. Please try again.");
    } finally {
      setOnlineJoinBusy(false);
    }
  }

  async function handleCreateOnlineRoom() {
    if (!onlineUsername.trim()) {
      setOnlineUsernameError("Please create a username.");
      return;
    }
    setOnlineCreateBusy(true);
    setOnlineUsernameError("");
    try {
      const room = await createTarotRoom({
        username: onlineUsername,
        playerCount: onlinePlayerCount,
        timerMinutes: onlineTimerMinutes,
        deckCount: onlineDeckCount,
      });
      window.localStorage.setItem("tarot-online-username-v1", room.username);
      router.push("/tarot-game/online/room/" + room.roomId);
    } catch (error) {
      setOnlineUsernameError(error instanceof Error ? error.message : "Unable to create the room. Please try again.");
    } finally {
      setOnlineCreateBusy(false);
    }
  }
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const savedUsername = window.localStorage.getItem("tarot-online-username-v1") ?? "";
    if (savedUsername) setOnlineUsername(savedUsername);
    if (params.get("online") === "create") {
      setOnlineMode(true);
      setOnlineEntryOpen(true);
      setOnlineCreateOpen(true);
    } else if (params.get("online") === "join") {
      setOnlineMode(true);
      setOnlineEntryOpen(true);
      setOnlineJoinOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!onlineUsername || typeof window === "undefined") return;
    return attachTarotUsernameExitCleanup(onlineUsername);
  }, [onlineUsername]);

  function getAudioContext() {
    if (typeof window === "undefined") return null;
    if (!audioContextRef.current) {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return null;
      const context = new AudioContextClass();
      const master = context.createGain();
      master.gain.value = soundMuted ? 0 : masterVolume;
      master.connect(context.destination);
      audioContextRef.current = context;
      masterGainRef.current = master;
    }
    if (audioContextRef.current.state === "suspended") void audioContextRef.current.resume();
    return audioContextRef.current;
  }

  function playGameSound(kind: "card" | "place" | "button" | "click" | "alliance" | "reject" | "flourish" | "win" | "pop") {
    const context = getAudioContext();
    const master = masterGainRef.current;
    if (!context || !master || soundMuted || masterVolume <= 0) return;
    const now = context.currentTime;
    if (kind === "card") {
      const length = Math.floor(context.sampleRate * 0.16);
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const envelope = context.createGain();
      source.buffer = buffer;
      filter.type = "lowpass";
      filter.frequency.value = 1450;
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.linearRampToValueAtTime(0.085, now + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      source.connect(filter); filter.connect(envelope); envelope.connect(master);
      source.start(now); source.stop(now + 0.17);
      return;
    }
    const playTone = (frequency: number, start: number, duration: number, volume: number, type: OscillatorType = "sine", endFrequency?: number) => {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.linearRampToValueAtTime(volume, start + Math.min(0.025, duration * 0.2));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(envelope); envelope.connect(master);
      oscillator.start(start); oscillator.stop(start + duration + 0.02);
    };
    if (kind === "place") {
      playTone(145, now, 0.13, 0.15, "triangle", 82);
      playTone(440, now + 0.012, 0.075, 0.029);
    } else if (kind === "alliance") {
      [[392,0],[493.88,0.075],[587.33,0.15],[783.99,0.24]].forEach(([f,t]) => playTone(f, now+t, 0.62, 0.062));
      playTone(196, now, 0.48, 0.051, "triangle");
    } else if (kind === "reject") {
      playTone(174.61, now, 0.28, 0.085, "triangle", 130.81);
    } else if (kind === "flourish") {
      [[293.66,0],[369.99,0.12],[440,0.24],[587.33,0.38],[739.99,0.52]].forEach(([f,t]) => playTone(f, now+t, 0.42, 0.053));
    } else if (kind === "button") {
      playTone(523.25, now, 0.085, 0.029);
    } else if (kind === "click") {
      playTone(523.25, now, 0.085, 0.029);
    } else if (kind === "win") {
      [[523.25,0],[659.25,0.14],[783.99,0.28],[1046.5,0.48],[783.99,0.72],[1046.5,0.92],[1318.51,1.16]].forEach(([f,t]) => playTone(f, now+t, 0.58, 0.065));
      playTone(261.63, now, 1.45, 0.035, "triangle");
      playTone(392, now+0.28, 1.2, 0.025, "sine");
    } else if (kind === "pop") {
      playTone(180, now, 0.11, 0.135, "triangle", 95);
      playTone(620, now + 0.008, 0.045, 0.04, "sine", 310);
    }
  }

  useEffect(() => {
    if (masterGainRef.current) masterGainRef.current.gain.setTargetAtTime(soundMuted ? 0 : masterVolume, audioContextRef.current?.currentTime ?? 0, 0.04);
  }, [masterVolume, soundMuted]);


  useEffect(() => () => { void audioContextRef.current?.close(); }, []);
  const [playerCount, setPlayerCount] = useState(4);
  const [deckCount, setDeckCount] = useState(1);
  const [started, setStarted] = useState(false);
  const [hand, setHand] = useState<TarotCardData[]>([]);
  const [draggedHandCardId, setDraggedHandCardId] = useState<string | null>(null);
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number } | null>(null);
  const dragMovedRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const handCardNodesRef = useRef(new Map<string, HTMLButtonElement>());
  const [deck, setDeck] = useState<TarotCardData[]>([]);
  const [placed, setPlaced] = useState<PlacedCard[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [roundTimerMinutes, setRoundTimerMinutes] = useState(3);
  const [seconds, setSeconds] = useState(180);
  const [notice, setNotice] = useState("Choose a player count, then start a practice round.");
  const [activityLog, setActivityLog] = useState<string[]>([]);
  const [invalidPlacementMessage, setInvalidPlacementMessage] = useState<string | null>(null);
  const invalidPlacementTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedInfoCard, setSelectedInfoCard] = useState<TarotCardData | null>(null);
  const [cardInfoVisible, setCardInfoVisible] = useState(false);
  const cardInfoFooterOffset = -17;
  const cardInfoMessageOffset = -9;
  const cardInfoSymbolX = 1;
  const cardInfoSymbolY = 1;
  const cardInfoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [round, setRound] = useState(1);
  const [aiPlayers, setAiPlayers] = useState<AIPlayer[]>([]);
  const [phase, setPhase] = useState<GamePhase>("building");

  useEffect(() => {
    const audio = musicRef.current;
    if (!audio) return;
    audio.volume = soundMuted ? 0 : musicVolume;
    if ((started || phase === "gameover") && !soundMuted && musicVolume > 0) void audio.play().catch(() => undefined);
    else audio.pause();
  }, [started, phase, musicVolume, soundMuted]);
  const [judgementTarget, setJudgementTarget] = useState<string | null>(null);
  const [excludedPlayer, setExcludedPlayer] = useState<string | null>(null);
  const [roundAward, setRoundAward] = useState<Record<string, number>>({});
  const [prizePiles, setPrizePiles] = useState<Record<string, TarotCardData[]>>({});
  const [roundPrizeCards, setRoundPrizeCards] = useState<Record<string, TarotCardData[]>>({});
  const [winningTeam, setWinningTeam] = useState<string[]>([]);
  const [gameWinner, setGameWinner] = useState<string | null>(null);
  const [teamNames, setTeamNames] = useState<string[]>([]);
  const [dealerIndex, setDealerIndex] = useState(0);
  const [askingStartIndex, setAskingStartIndex] = useState<number | null>(null);
  const [joiningTarget, setJoiningTarget] = useState<string | null>(null);
  const [joiningCardId, setJoiningCardId] = useState<string | null>(null);
  const [joiningPlaced, setJoiningPlaced] = useState<PlacedCard[]>([]);
  const [joiningSourceIds, setJoiningSourceIds] = useState<string[]>([]);
  const [joiningSourceOwners, setJoiningSourceOwners] = useState<Record<string, string>>({});
  const [joiningBoards, setJoiningBoards] = useState<Record<string, PlacedCard[]>>({});
  const [joiningSelectedOwner, setJoiningSelectedOwner] = useState<string | null>(null);
  const [joiningTargetNames, setJoiningTargetNames] = useState<string[]>([]);
  const [askingQueue, setAskingQueue] = useState<string[]>([]);
  const [askingCursor, setAskingCursor] = useState(0);
  const [resolveAskingAfterJoin, setResolveAskingAfterJoin] = useState(false);
  const [alliances, setAlliances] = useState<string[][]>([]);
  const [pendingInvite, setPendingInvite] = useState<{ from: string; to: string; requestTeam?: string[]; targetTeam?: string[]; humanTeam?: "request" | "target" } | null>(null);
  const [prizePileViewer, setPrizePileViewer] = useState<string | null>(null);
  const [trashPile, setTrashPile] = useState<TarotCardData[]>([]);
  const [trashPileViewer, setTrashPileViewer] = useState(false);
  const [deckViewer, setDeckViewer] = useState(false);
  const [deckViewerCards, setDeckViewerCards] = useState<TarotCardData[]>([]);
  const [hangedAlert, setHangedAlert] = useState<{ actor: string; target: string; card: "The Hanged Man" | "The Last Judgement" } | null>(null);
  const [userAskedThisTurn, setUserAskedThisTurn] = useState(false);
  const [rejectedBy, setRejectedBy] = useState<string | null>(null);
  const [askFeedback, setAskFeedback] = useState<{ title: string; message: string; votes?: { label: string; yes: number; total: number; required: number }[]; next?: { type: "join"; targetId: string } } | null>(null);
  const [roundTieSummary, setRoundTieSummary] = useState<string | null>(null);
  const [roundResultsMinimized, setRoundResultsMinimized] = useState(false);
  const [hangedBy, setHangedBy] = useState<string | null>(null);
  const [gameEnding, setGameEnding] = useState(false);
  const [allianceNotice, setAllianceNotice] = useState<{ members: string[]; score: number } | null>(null);
  const [firstAskingPlayer, setFirstAskingPlayer] = useState<string | null>(null);
  const [seatOrderAnchor, setSeatOrderAnchor] = useState<string | null>(null);
  const [firstAskingNoticeOpen, setFirstAskingNoticeOpen] = useState(false);

  useEffect(() => {
    if (!draggedHandCardId) return;
    const move = (event: PointerEvent) => {
      setDragPointer({ x: event.clientX, y: event.clientY });
      const start = dragStartRef.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 && !dragMovedRef.current) {
        dragMovedRef.current = true;
        playGameSound("card");
      }
    };
    const finish = (event: PointerEvent) => {
      if (dragMovedRef.current && !locked && phase === "building") {
        const pointerX = event.clientX;
        const pointerY = event.clientY;
        setHand((cards) => {
          const from = cards.findIndex((card) => card.id === draggedHandCardId);
          if (from < 0) return cards;
          const cardRects = cards.flatMap((card, index) => {
            const node = handCardNodesRef.current.get(card.id);
            return node ? [{ index, rect: node.getBoundingClientRect() }] : [];
          });
          if (!cardRects.length) return cards;
          const rowTop = Math.min(...cardRects.map(({ rect }) => rect.top));
          const rowBottom = Math.max(...cardRects.map(({ rect }) => rect.bottom));
          const rowLeft = Math.min(...cardRects.map(({ rect }) => rect.left));
          const rowRight = Math.max(...cardRects.map(({ rect }) => rect.right));
          if (pointerY < rowTop - 12 || pointerY > rowBottom + 12 || pointerX < rowLeft - 12 || pointerX > rowRight + 12) return cards;
          // Resolve the destination row first, then the horizontal insertion
          // slot within that row. Using X alone made second-row drops jump
          // into the first row, and excluding the final slot made end drops flaky.
          const rowCenters = Array.from(new Set(cardRects.map(({ rect }) => Math.round(rect.top))))
            .map((top) => ({
              top,
              center: cardRects.filter(({ rect }) => Math.round(rect.top) === top)
                .reduce((sum, item, _, list) => sum + item.rect.top / list.length + item.rect.height / (2 * list.length), 0),
            }));
          const nearestRow = rowCenters.reduce((best, row) =>
            Math.abs(pointerY - row.center) < Math.abs(pointerY - best.center) ? row : best
          );
          const rowCards = cardRects
            .filter(({ rect }) => Math.abs(rect.top - nearestRow.top) < 4)
            .sort((a, b) => a.rect.left - b.rect.left);
          if (!rowCards.length) return cards;
          let insertionIndex: number;
          const firstCenter = rowCards[0].rect.left + rowCards[0].rect.width / 2;
          const last = rowCards[rowCards.length - 1];
          const lastCenter = last.rect.left + last.rect.width / 2;
          if (pointerX < firstCenter) insertionIndex = rowCards[0].index;
          else if (pointerX > lastCenter) insertionIndex = last.index + 1;
          else {
            const nearest = rowCards.reduce((best, item) =>
              Math.abs(pointerX - (item.rect.left + item.rect.width / 2)) <
              Math.abs(pointerX - (best.rect.left + best.rect.width / 2)) ? item : best
            );
            insertionIndex = pointerX > nearest.rect.left + nearest.rect.width / 2
              ? nearest.index + 1
              : nearest.index;
          }
          const reordered = [...cards];
          const [moving] = reordered.splice(from, 1);
          if (insertionIndex > from) insertionIndex--;
          insertionIndex = Math.max(0, Math.min(reordered.length, insertionIndex));
          if (insertionIndex === from) return cards;
          reordered.splice(insertionIndex, 0, moving);
          return reordered;
        });
      }
      setDraggedHandCardId(null);
      setDragPointer(null);
      dragStartRef.current = null;
    };
    const cancel = () => {
      setDraggedHandCardId(null);
      setDragPointer(null);
      dragStartRef.current = null;
      dragMovedRef.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [draggedHandCardId, phase]);

  const sortedHand = hand;
  const selectedCard = useMemo(() => hand.find((card) => card.id === selected), [hand, selected]);
  const placedByCell = useMemo(() => new Map(placed.map((item) => [item.cell, item.card])), [placed]);
  const userBestString = bestString(connectedComponents(placed));
  const score = userBestString.reduce((sum, item) => sum + item.card.points, 0);
  const previewSeatOrder = (() => {
    const seats = ["You", ...aiPlayers.map((player) => player.id)];
    const visualFirstPlayer = seatOrderAnchor ?? firstAskingPlayer;
    const firstSeat = visualFirstPlayer === "You" ? "You" : aiPlayers.find((player) => player.name === visualFirstPlayer)?.id ?? seats[0];
    const start = Math.max(0, seats.indexOf(firstSeat));
    const clockwiseSeatOrder = seats.map((_, index) => seats[(start - index + seats.length) % seats.length]);
    // Keep the visual seat order fixed for the entire game. The asking queue
    // controls only the active-player highlight, never the board positions.
    return clockwiseSeatOrder;
  })();
  const activeAskingSeatId =
    phase === "building"
      ? firstAskingPlayer === "You"
        ? "You"
        : aiPlayers.find((player) => player.name === firstAskingPlayer)?.id ?? null
      : phase === "asking" || phase === "joining" || (phase === "ask-feedback" && askFeedback?.next?.type === "join")
        ? "You"
        : phase === "ai-invite"
          ? aiPlayers.find((player) => player.name === pendingInvite?.from)?.id ?? null
          : phase === "ai-asking" || phase === "ask-feedback" || phase === "ask-rejected"
            ? askingQueue[askingCursor] ?? null
            : null;

  function announce(message: string) {
    setNotice(message);
    if (/selected\. Choose a space|(?:Single card|Valid connection) placed\.|Card returned to your hand\.|Card deselected\./i.test(message)) return;
    setActivityLog((items) => [...items, message]);
  }

  function showAskFeedback(
    title: string,
    message: string,
    options?: {
      votes?: { label: string; yes: number; total: number; required: number }[];
      next?: { type: "join"; targetId: string };
    },
  ) {
    announce(message);
    setAskFeedback({ title, message, ...options });
    setPhase("ask-feedback");
  }

  function continueAfterAskFeedback() {
    const next = askFeedback?.next;
    setAskFeedback(null);
    if (next?.type === "join") {
      beginJoining(next.targetId);
      return;
    }
    startAIAsking();
  }

  useEffect(() => {
    if (!resolveAskingAfterJoin) return;
    setResolveAskingAfterJoin(false);
    // Resolve from the committed alliance and field state after the final join.
    completeAsking();
  }, [resolveAskingAfterJoin, alliances, aiPlayers, placed, joiningTarget, joiningPlaced]);

  useEffect(() => {
    if (!started || locked || firstAskingNoticeOpen || seconds <= 0) return;
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [started, locked, firstAskingNoticeOpen, seconds]);

  useEffect(() => {
    if (seconds === 0 && started) {
      if (!placed.length && hand.length) {
        const forced = hand[Math.floor(Math.random() * hand.length)];
        const openCell = Array.from({ length: 35 }, (_, index) => index).find((cell) => !placed.some((item) => item.cell === cell));
        if (openCell !== undefined) {
          setPlaced([{ card: forced, cell: openCell }]);
          setHand((cards) => cards.filter((card) => card.id !== forced.id));
          announce("Time expired before you placed a card, so " + forced.name + " was placed randomly for you.");
        }
      }
      setLocked(true);
      setSelected(null);
      announce("Game board placements are complete.");
      beginAskingOrder();
      announce("Time is up. Alliance invitations will proceed from the highlighted player, moving clockwise to the left.");
    }
  }, [seconds, started]);

  function startRound(nextRound = 1) {
    setRoundResultsMinimized(false);
    setShowAllOpponentBoards(false);
    setSelectedInfoCard(null);
    setCardInfoVisible(false);
    if (cardInfoTimerRef.current) clearTimeout(cardInfoTimerRef.current);
    setDeckViewer(false);
    setDeckViewerCards([]);
    if (nextRound === 1) setActivityLog([]);
    let remainingDeck = nextRound === 1 ? shuffle(buildDeck(deckCount)) : deck.slice();
    let nextHand = nextRound === 1 ? [] : hand.slice();
    let nextAI: AIPlayer[] = nextRound === 1
      ? opponentNames.slice(0, playerCount - 1).map((name, index) => ({ id: "ai-" + index, name, hand: [], cards: [], points: 0, field: [] }))
      : aiPlayers.map((player) => ({ ...player, hand: player.hand.slice(), cards: [], points: 0, field: [] }));
    const nextDealer = nextRound === 1 ? 0 : (dealerIndex + 1) % playerCount;
    if (nextRound === 1) {
      setGameEnding(false);
      setAskingStartIndex(null);
      setPrizePiles(Object.fromEntries(["You", ...nextAI.map((player) => player.name)].map((name) => [name, []])));
      setTrashPile([]);
      setGameWinner(null);
    }
    const order = ["You", ...nextAI.map((player) => player.name)];
    const firstIndex = nextRound === 1
      ? Math.floor(Math.random() * order.length)
      : (askingStartIndex ?? 0) % order.length;
    setFirstAskingPlayer(order[firstIndex]);
    if (nextRound === 1) {
      setSeatOrderAnchor(order[firstIndex]);
      setAskingStartIndex(firstIndex);
      setFirstAskingNoticeOpen(true);
      playGameSound("pop");
    }
    const existingHandCount = nextHand.length;
    const handMap: Record<string, TarotCardData[]> = { You: nextHand };
    nextAI.forEach((player) => { handMap[player.name] = player.hand.slice(); });
    for (let pass = 0; pass < (nextRound === 1 ? 9 : 7); pass++) {
      for (let offset = 1; offset <= order.length; offset++) {
        if (!remainingDeck.length) break;
        const recipient = order[(nextDealer + offset) % order.length];
        handMap[recipient].push(remainingDeck.shift()!);
      }
      if (!remainingDeck.length) break;
    }
    const dealtHand = handMap.You.slice(existingHandCount);
    nextHand = [
      ...handMap.You.slice(0, existingHandCount),
      ...(nextRound === 1 ? sortHand(dealtHand) : sortNewlyDealtCards(dealtHand)),
    ];
    nextAI = nextAI.map((player) => {
      const aiHand = handMap[player.name];
      const cards = buildAIString(aiHand);
      const used = new Set(cards.map((card) => card.id));
      return { ...player, hand: aiHand.filter((card) => !used.has(card.id)), cards, points: cards.reduce((sum, card) => sum + card.points, 0) };
    });
    setDeck(remainingDeck);
    setHand(nextHand);
    setAiPlayers(nextAI);
    setPhase("building");
    setJudgementTarget(null);
    setExcludedPlayer(null);
    setHangedBy(null);
    setRoundTieSummary(null);
    setTeamNames([]);
    setWinningTeam([]);
    setRoundAward({});
    setRoundPrizeCards({});
    setDealerIndex(nextDealer);
    setJoiningTarget(null);
    setJoiningCardId(null);
    setJoiningPlaced([]);
    setJoiningSourceIds([]);
    setJoiningSourceOwners({});
    setJoiningBoards({});
    setJoiningSelectedOwner(null);
    setJoiningTargetNames([]);
    setAskingQueue([]);
    setAskingCursor(0);
    setUserAskedThisTurn(false);
    setAlliances([]);
    setPendingInvite(null);
    setAskFeedback(null);
    setPrizePileViewer(null);
    setPlaced([]);
    setSelected(null);
    setSeconds(roundTimerMinutes * 60);
    setLocked(false);
    setStarted(true);
    if (musicRef.current) {
      musicRef.current.volume = soundMuted ? 0 : musicVolume;
      if (!soundMuted && musicVolume > 0) void musicRef.current.play().catch(() => undefined);
    }
    setRound(nextRound);
    announce("Round " + nextRound + ": unused cards carry forward. You have " + nextHand.length + " cards in hand.");
  }

  function resetGame() {
    musicRef.current?.pause();
    if (musicRef.current) musicRef.current.currentTime = 0;
    dragMovedRef.current = false;
    dragStartRef.current = null;
    handCardNodesRef.current.clear();

    setMasterVolume(2);
    setMusicVolume(0.25);
    setShowAllOpponentBoards(false);
    setPlayerCount(4);
    setDeckCount(1);
    setStarted(false);
    setHand([]);
    setDraggedHandCardId(null);
    setDragPointer(null);
    setDeck([]);
    setPlaced([]);
    setSelected(null);
    setSelectedInfoCard(null);
    setCardInfoVisible(false);
    setInvalidPlacementMessage(null);
    if (cardInfoTimerRef.current) clearTimeout(cardInfoTimerRef.current);
    if (invalidPlacementTimerRef.current) clearTimeout(invalidPlacementTimerRef.current);
    setLocked(false);
    setRoundTimerMinutes(3);
    setSeconds(180);
    setShowResetConfirm(false);
    setNotice("Choose a player count, then start a practice round.");
    setActivityLog([]);
    setRound(1);
    setAiPlayers([]);
    setPhase("building");
    setJudgementTarget(null);
    setExcludedPlayer(null);
    setRoundAward({});
    setPrizePiles({});
    setRoundPrizeCards({});
    setWinningTeam([]);
    setGameWinner(null);
    setTeamNames([]);
    setDealerIndex(0);
    setAskingStartIndex(null);
    setJoiningTarget(null);
    setJoiningCardId(null);
    setJoiningPlaced([]);
    setJoiningSourceIds([]);
    setJoiningSourceOwners({});
    setJoiningBoards({});
    setJoiningSelectedOwner(null);
    setJoiningTargetNames([]);
    setAskingQueue([]);
    setAskingCursor(0);
    setResolveAskingAfterJoin(false);
    setAlliances([]);
    setPendingInvite(null);
    setPrizePileViewer(null);
    setDeckViewer(false);
    setDeckViewerCards([]);
    setTrashPile([]);
    setTrashPileViewer(false);
    setDeckViewer(false);
    setDeckViewerCards([]);
    setHangedAlert(null);
    setUserAskedThisTurn(false);
    setRejectedBy(null);
    setAskFeedback(null);
    setRoundTieSummary(null);
    setRoundResultsMinimized(false);
    setHangedBy(null);
    setGameEnding(false);
    setAllianceNotice(null);
    setFirstAskingPlayer(null);
    setSeatOrderAnchor(null);
    setFirstAskingNoticeOpen(false);
  }

  function closeFirstAskingNotice() {
    setFirstAskingNoticeOpen(false);
    announce(firstAskingPlayer === "You" ? "You have the first asking turn. The alliance-asking sequence will begin." : (firstAskingPlayer ?? "The first player") + " has the first asking turn. The alliance-asking sequence will begin.");
  }

  function placeAt(cell: number) {
    if (!selectedCard || locked || placedByCell.has(cell)) return;
    if (selectedCard.name === "The Hanged Man" || selectedCard.name === "Judgement") {
      announce(selectedCard.name + " cannot be played onto the field. Keep it in your hand for its special end-of-round effect.");
      return;
    }
    const row = Math.floor(cell / 7);
    const col = cell % 7;
    const neighbors = [cell - 7, cell + 7, ...(col > 0 ? [cell - 1] : []), ...(col < 6 ? [cell + 1] : [])];
    const adjacent = neighbors.filter((n) => n >= 0 && n < 35 && placedByCell.has(n)).map((n) => placedByCell.get(n)!);
    if (!foolPlacementIsValid(selectedCard, adjacent, placed)) {
      announce("The Fool can connect two cards as a bridge, but cannot touch more than two cards.");
      return;
    }
    if (adjacent.length && !adjacent.some((other) => canConnect(selectedCard, other))) {
      setInvalidPlacementMessage("That placement would create an invalid connection. Choose another space.");
      if (invalidPlacementTimerRef.current) clearTimeout(invalidPlacementTimerRef.current);
      invalidPlacementTimerRef.current = setTimeout(() => setInvalidPlacementMessage(null), 5000);
      announce("That placement would create an invalid connection. Choose another space.");
      return;
    }
    if (adjacent.length > 0 && adjacent.some((other) => !canConnect(selectedCard, other))) {
      setInvalidPlacementMessage("That placement would create an invalid connection. Choose another space.");
      if (invalidPlacementTimerRef.current) clearTimeout(invalidPlacementTimerRef.current);
      invalidPlacementTimerRef.current = setTimeout(() => setInvalidPlacementMessage(null), 5000);
      announce("Every touching edge must form a valid connection. Choose a different space.");
      return;
    }
    playGameSound("place");
    setPlaced((items) => [...items, { card: selectedCard, cell }]);
    setHand((items) => items.filter((card) => card.id !== selectedCard.id));
    setSelected(null);
    announce(adjacent.length ? "Valid connection placed." : "Single card placed. It can remain unconnected.");
  }

  function removePlaced(cell: number) {
    if (locked) return;
    const item = placed.find((entry) => entry.cell === cell);
    if (!item) return;
    setPlaced((items) => items.filter((entry) => entry.cell !== cell));
    setHand((items) => [...items, item.card]);
    announce("Card returned to your hand.");
  }

  function beginJoining(playerId: string) {
    const target = aiPlayers.find((player) => player.id === playerId);
    if (!target) return;
    const currentTeam = alliances.find((group) => group.includes("You")) ?? ["You"];
    const targetTeam = alliances.find((group) => group.includes(target.name)) ?? [target.name];
    const memberNames = Array.from(new Set([...currentTeam, ...targetTeam]));
    const boards: Record<string, PlacedCard[]> = { You: placed };
    aiPlayers.forEach((member) => {
      if (memberNames.includes(member.name)) boards[member.name] = visibleAIField(member);
    });
    const source = currentTeam.flatMap((name) => boards[name] ?? []);
    setJoiningTarget(playerId);
    setJoiningCardId(null);
    setJoiningSelectedOwner(null);
    setJoiningPlaced([]);
    setJoiningBoards(boards);
    setJoiningTargetNames(targetTeam);
    setJoiningSourceIds(source.map((entry) => entry.card.id));
    setJoiningSourceOwners(Object.fromEntries(currentTeam.flatMap((owner) => (boards[owner] ?? []).map((entry) => [entry.card.id, owner]))));
    setPhase("joining");
    announce(target.name + " accepts. You can now rearrange cards across every field belonging to either alliance, including moving cards between members' fields. Finish when the layout is ready.");
  }

  function selectCardForJoin(cell: number, owner = "You") {
    if (phase !== "joining") return;
    const item = (joiningBoards[owner] ?? []).find((entry) => entry.cell === cell);
    if (!item) return;
    if (joiningCardId === item.card.id) {
      setJoiningCardId(null);
      setJoiningSelectedOwner(null);
      announce("Card deselected.");
      return;
    }
    setJoiningCardId(item.card.id);
    setJoiningSelectedOwner(owner);
    announce(item.card.name + " selected from " + owner + "'s field. Choose a legal empty space on any alliance member's field.");
  }

  function placeJoinAt(owner: string, cell: number) {
    if (phase !== "joining" || !joiningCardId || !joiningSelectedOwner) return;
    const source = (joiningBoards[joiningSelectedOwner] ?? []).find((entry) => entry.card.id === joiningCardId);
    if (!source) return;
    const withoutSelected = Object.fromEntries(Object.entries(joiningBoards).map(([name, field]) =>
      [name, field.filter((entry) => entry.card.id !== joiningCardId)]
    )) as Record<string, PlacedCard[]>;
    const destination = withoutSelected[owner] ?? [];
    if (destination.some((entry) => entry.cell === cell)) return;
    const col = cell % 7;
    const adjacentCells = [cell - 7, cell + 7, ...(col > 0 ? [cell - 1] : []), ...(col < 6 ? [cell + 1] : [])]
      .filter((next) => next >= 0 && next < 35);
    const adjacent = adjacentCells
      .map((next) => destination.find((entry) => entry.cell === next)?.card)
      .filter((card): card is TarotCardData => !!card);
    // An isolated placement is legal, even on a field that already contains
    // other strings. Only cards that actually touch the moved card must connect.
    if (adjacent.some((card) => !canConnect(source.card, card))) {
      announce("That placement would create an invalid connection. Every touching card must legally connect.");
      return;
    }
    if (!foolPlacementIsValid(source.card, adjacent, destination)) {
      announce("The Fool can bridge two cards, but cannot touch more than two cards.");
      return;
    }
    const candidate = [...destination, { card: source.card, cell }];
    setJoiningBoards({ ...withoutSelected, [owner]: candidate });
    setJoiningCardId(null);
    setJoiningSelectedOwner(null);
    announce(source.card.name + " moved from " + joiningSelectedOwner + "'s field to " + owner + "'s field.");
  }

  function isLegalJoinPlacement(owner: string, cell: number): boolean {
    if (!joiningCardId || !joiningSelectedOwner) return false;
    const source = (joiningBoards[joiningSelectedOwner] ?? []).find((entry) => entry.card.id === joiningCardId);
    if (!source) return false;
    const destination = (joiningBoards[owner] ?? []).filter((entry) => entry.card.id !== joiningCardId);
    if (destination.some((entry) => entry.cell === cell)) return false;
    if (!destination.length) return true;
    const col = cell % 7;
    const adjacentCells = [cell - 7, cell + 7, ...(col > 0 ? [cell - 1] : []), ...(col < 6 ? [cell + 1] : [])]
      .filter((next) => next >= 0 && next < 35);
    const adjacent = adjacentCells
      .map((next) => destination.find((entry) => entry.cell === next)?.card)
      .filter((card): card is TarotCardData => !!card);
    // Empty spaces are valid whether or not this field already has cards.
    // If the new card touches anything, every resulting connection must be legal.
    return adjacent.every((card) => canConnect(source.card, card)) &&
      foolPlacementIsValid(source.card, adjacent, destination);
  }

  function finishJoining() {
    if (!joiningTarget) return;
    // Finishing confirms the alliance, not a required direction of card movement.
    // Keep every card on whichever member's field it currently occupies.
    setJoiningCardId(null);
    setJoiningSelectedOwner(null);
    setPlaced(joiningBoards.You ?? []);
    setAiPlayers((players) => players.map((player) => {
      const field = joiningBoards[player.name];
      if (!field) return player;
      const cards = field.map((entry) => entry.card);
      return { ...player, cards, field, points: cards.reduce((sum, card) => sum + card.points, 0) };
    }));
    const target = aiPlayers.find((player) => player.id === joiningTarget);
    if (!target) return;
    mergeAlliance("You", target.name);
    announce("The alliance is complete. All member fields have been updated and team scores recalculated.");
    setJoiningTarget(null);
    setJoiningCardId(null);
    setJoiningSelectedOwner(null);
    setJoiningPlaced([]);
    setJoiningSourceIds([]);
    setJoiningSourceOwners({});
    setJoiningBoards({});
    setJoiningTargetNames([]);
    if (askingCursor + 1 >= askingQueue.length) {
      setAskingCursor(askingCursor + 1);
      setResolveAskingAfterJoin(true);
    } else {
      startAIAsking();
    }
  }

  function endBuilding() {
    if (!started || locked) return;
    if (!placed.length && hand.length) {
      const forced = hand[Math.floor(Math.random() * hand.length)];
      const openCell = Array.from({ length: 35 }, (_, index) => index).find((cell) => !placedByCell.has(cell));
      if (openCell !== undefined) {
        setPlaced([{ card: forced, cell: openCell }]);
        setHand((cards) => cards.filter((card) => card.id !== forced.id));
        announce("You did not place a card this round, so " + forced.name + " was placed randomly for you.");
      }
    }
    setLocked(true);
    setSelected(null);
    announce("Game board placements are complete.");
    beginAskingOrder();
    announce("The fields are locked. Alliance invitations will proceed from the highlighted player, moving clockwise to the left.");
  }

  function beginPrizeSequence(team: string[]) {
    // completeAsking already selected the sole highest-scoring alliance. Do not re-rank it against individual player scores.

    setTeamNames(team);
    if (hand.some((card) => card.name === "The Hanged Man") && !(team.length === 1 && team[0] === "You")) {
      announce("You hold The Hanged Man. You may choose whether to play it before prize distribution.");
      setPhase("hanged");
      announce("A Hanged Man is in your hand. Decide whether to use it before prize cards are collected.");
      return;
    }
    const hangedHolder = aiPlayers.find((player) => player.hand.some((card) => card.name === "The Hanged Man"));
    if (hangedHolder) {
      // The Hanged Man can be used by any player, not only someone on the
      // winning team. The AI estimates each winner's share of the prize-point
      // pool, then rolls a personality-like risk threshold from 15 to 35.
      const fields = getFieldComponents();
      const prizePointPool = Object.values(fields).reduce((total, components) => {
        const selected = bestString(components);
        return total + selected.reduce((sum, item) => sum + (item.card.kind === "WC" ? 0 : item.card.points), 0);
      }, 0);
      const expectedShare = prizePointPool / Math.max(1, team.length);
      const triggerThreshold = 15 + Math.floor(Math.random() * 5) * 5;
      // Start treating The Hanged Man as a must-use endgame resource once
      // the remaining deck is down to roughly two rounds of cards.
      const endgamePriority = deck.length <= playerCount * 14;
      const possibleTargets = team.filter((name) => name !== hangedHolder.name);
      if (possibleTargets.length && (expectedShare >= triggerThreshold || endgamePriority)) {
        const points = (name: string) => bestString(fields[name] ?? []).reduce((sum, item) => sum + item.card.points, 0);
        const excluded = possibleTargets.slice().sort((a, b) => points(b) - points(a))[0];
        setAiPlayers((players) => players.map((player) => player.id === hangedHolder.id
          ? { ...player, hand: player.hand.filter((card) => card.name !== "The Hanged Man") }
          : player));
        setHangedBy(hangedHolder.name);
        const reason = endgamePriority
          ? "The deck is nearly exhausted, so the AI used its Hanged Man rather than risk finishing with it in hand."
          : "The estimated prize share was " + Math.round(expectedShare) + " points, meeting its random " + triggerThreshold + "-point trigger.";
        announce(hangedHolder.name + " played The Hanged Man against " + excluded + ". " + reason);
        setHangedAlert({ actor: hangedHolder.name, target: excluded, card: "The Hanged Man" });
        resolvePrize(excluded, team);
      } else {
        announce(hangedHolder.name + " held The Hanged Man. The estimated prize share (" + Math.round(expectedShare) + " points) did not meet its random " + triggerThreshold + "-point trigger, or there was no eligible target.");
        resolvePrize(null, team);
      }
      return;
    }
    resolvePrize(null, team);
  }

  function beginAskingOrder() {
    const seats = ["You", ...aiPlayers.map((player) => player.id)];
    const firstIndex = askingStartIndex === null
      ? Math.floor(Math.random() * seats.length)
      : askingStartIndex % seats.length;
    const orderedSeats = seats.map((_, index) => seats[(firstIndex - index + seats.length) % seats.length]);
    const humanHasCardsToOffer = placed.length > 0 || hasPlayableCards(hand);
    const queue = humanHasCardsToOffer ? orderedSeats : orderedSeats.filter((seat) => seat !== "You");
    setAskingStartIndex((firstIndex - 1 + seats.length) % seats.length);
    setAskingQueue(queue);
    setAskingCursor(0);
    setPendingInvite(null);
    if (!humanHasCardsToOffer) {
      announce("You have no cards on your field or playable cards in your hand, so your asking turn is skipped.");
    }
    if (!queue.length) {
      completeAsking();
      return;
    }
    if (queue[0] === "You") {
      setPhase("asking");
      announce("It is your asking turn. Invitations proceed from the highlighted starting player.");
    } else {
      setPhase("ai-asking");
      announce((aiPlayers.find((player) => player.id === queue[0])?.name ?? "The next player") + " has the first asking turn. Invitations proceed clockwise to the left.");
    }
  }

  function startAIAsking() {
    // The human has completed their turn (or declined an invitation). Advance
    // exactly one seat in the clockwise asking queue rather than restarting
    // the computer sequence from the beginning.
    const nextCursor = askingCursor + 1;
    setPendingInvite(null);
    setAskingCursor(nextCursor);
    if (nextCursor >= askingQueue.length) {
      completeAsking();
      return;
    }
    if (askingQueue[nextCursor] === "You") {
      setPhase("asking");
      announce("It is your asking turn. Invitations proceed clockwise to the left.");
    } else {
      setPhase("ai-asking");
      announce((aiPlayers.find((player) => player.id === askingQueue[nextCursor])?.name ?? "The next player") + " is taking the next asking turn clockwise to the left.");
    }
  }

  function mergeAlliance(first: string, second: string) {
    playGameSound("alliance");
    setAlliances((current) => {
      const matching = current.filter((group) => group.includes(first) || group.includes(second));
      const merged = Array.from(new Set([first, second, ...matching.flat()]));
      return [...current.filter((group) => !matching.includes(group)), merged];
    });
  }

  function automaticallyArrangeHumanAlliance(memberNames: string[]): boolean {
    const names = Array.from(new Set(memberNames));
    const components = getFieldComponents();
    const originalFields = Object.fromEntries(names.map((name) => [
      name,
      (components[name] ?? []).flat(),
    ])) as Record<string, PlacedCard[]>;
    const arranged = arrangeAllianceFields(names, originalFields, "You");
    if (!arranged) return false;

    setPlaced(arranged.You ?? []);
    setAiPlayers((players) => players.map((player) => {
      const field = arranged[player.name];
      if (!field) return player;
      const cards = field.map((item) => item.card);
      return { ...player, cards, field, points: cards.reduce((sum, card) => sum + card.points, 0) };
    }));
    setAlliances((current) => {
      const matching = current.filter((group) => group.some((name) => names.includes(name)));
      const merged = Array.from(new Set([...names, ...matching.flat()]));
      return [...current.filter((group) => !matching.includes(group)), merged];
    });
    return true;
  }


  function getFieldComponents() {
    const fields: Record<string, PlacedCard[]> = { You: placed };
    aiPlayers.forEach((player) => {
      fields[player.name] = phase === "joining" ? (joiningBoards[player.name] ?? visibleAIField(player)) : visibleAIField(player);
    });
    if (phase === "joining") fields.You = joiningBoards.You ?? placed;
    return Object.fromEntries(Object.entries(fields).map(([name, items]) => [name, connectedComponents(items)])) as Record<string, PlacedCard[][]>;
  }

  function bestString(components: PlacedCard[][]) {
    return components.slice().sort((a, b) => {
      const points = (items: PlacedCard[]) => items.reduce((sum, item) => sum + item.card.points, 0);
      return points(b) - points(a) || b.length - a.length;
    })[0] ?? [];
  }

  function evaluateAllianceInvitation(
    acceptingGroup: string[],
    joiningGroup: string[],
    fields: Record<string, PlacedCard[][]>,
    allNames: string[],
  ) {
    const cardsOf = (group: string[]) => {
      const cards = group.flatMap((name) =>
        (fields[name] ?? []).flatMap((component) => component.map((item) => item.card)),
      );
      return Array.from(new Map(cards.map((card) => [card.id, card])).values());
    };
    const seedFieldsOf = (group: string[]) => group.flatMap((name) => fields[name] ?? []);
    const scoreOf = (group: string[]) => bestAlliancePotential(cardsOf(group), seedFieldsOf(group)).score;
    const prizeScoreOf = (name: string) => (prizePiles[name] ?? []).reduce((sum, card) => sum + card.points, 0);
    const groupFor = (name: string) => alliances.find((group) => group.includes(name)) ?? [name];
    const uniqueGroups = new Map<string, string[]>();
    allNames.forEach((name) => {
      const group = groupFor(name);
      uniqueGroups.set(group.slice().sort().join("|"), group);
    });
    const excluded = new Set([...acceptingGroup, ...joiningGroup]);
    const rivalGroups = Array.from(uniqueGroups.values()).filter((group) => !group.some((name) => excluded.has(name)));
    const groupPrizeScore = (group: string[]) => group.reduce((sum, name) => sum + prizeScoreOf(name), 0);
    const groupPrizeCardCount = (group: string[]) => group.reduce((sum, name) => sum + (prizePiles[name]?.length ?? 0), 0);
    const remainingAskingCapacity = (group: string[]) => group.filter((name) => {
      const seatId = name === "You" ? "You" : aiPlayers.find((player) => player.name === name)?.id;
      if (!seatId) return false;
      const queueIndex = askingQueue.indexOf(seatId);
      return queueIndex > askingCursor;
    }).length;

    const acceptingCards = cardsOf(acceptingGroup);
    const joiningCards = cardsOf(joiningGroup);
    const rivalCards = rivalGroups.map(cardsOf);
    const acceptingScore = bestAlliancePotential(acceptingCards, seedFieldsOf(acceptingGroup)).score;
    const joiningScore = bestAlliancePotential(joiningCards, seedFieldsOf(joiningGroup)).score;
    const combinedScore = bestAlliancePotential(
      [...acceptingCards, ...joiningCards],
      [...seedFieldsOf(acceptingGroup), ...seedFieldsOf(joiningGroup)],
    ).score;

    const acceptingPrizeScore = groupPrizeScore(acceptingGroup);
    const joiningPrizeScore = groupPrizeScore(joiningGroup);
    const combinedPrizeScore = acceptingPrizeScore + joiningPrizeScore;
    const acceptingPrizeCards = groupPrizeCardCount(acceptingGroup);
    const joiningPrizeCards = groupPrizeCardCount(joiningGroup);
    const combinedPrizeCards = acceptingPrizeCards + joiningPrizeCards;

    // Rival teams remain separate unless they have a future asking turn that
    // could actually create a new coalition. Never pool unrelated teams as if
    // they were already one alliance.
    const rivalScores = rivalGroups.map((group) => scoreOf(group));
    const currentRivalBest = Math.max(0, ...rivalScores);
    const rivalBest = currentRivalBest;
    const outsideGroups = [joiningGroup, ...rivalGroups];
    const outsideFutureTurns = outsideGroups.reduce((sum, group) => sum + remainingAskingCapacity(group), 0);
    let strongestOutsideThreat = Math.max(0, ...outsideGroups.map((group) => scoreOf(group)));
    for (let i = 0; i < outsideGroups.length; i++) {
      for (let j = i + 1; j < outsideGroups.length; j++) {
        if (remainingAskingCapacity(outsideGroups[i]) + remainingAskingCapacity(outsideGroups[j]) === 0) continue;
        const pairScore = bestAlliancePotential(
          [...cardsOf(outsideGroups[i]), ...cardsOf(outsideGroups[j])],
          [...seedFieldsOf(outsideGroups[i]), ...seedFieldsOf(outsideGroups[j])],
        ).score;
        strongestOutsideThreat = Math.max(strongestOutsideThreat, pairScore);
      }
    }
    // A third team with multiple remaining turns can recruit two teams whose
    // own turns have already passed. Include those possible three-team threats.
    if (outsideFutureTurns >= 2) {
      for (let i = 0; i < outsideGroups.length; i++) {
        for (let j = i + 1; j < outsideGroups.length; j++) {
          for (let k = j + 1; k < outsideGroups.length; k++) {
            const trioScore = bestAlliancePotential(
              [...cardsOf(outsideGroups[i]), ...cardsOf(outsideGroups[j]), ...cardsOf(outsideGroups[k])],
              [...seedFieldsOf(outsideGroups[i]), ...seedFieldsOf(outsideGroups[j]), ...seedFieldsOf(outsideGroups[k])],
            ).score;
            strongestOutsideThreat = Math.max(strongestOutsideThreat, trioScore);
          }
        }
      }
    }

    // A team's ability to build a larger coalition declines as its members'
    // individual asking turns are consumed. Remaining turns create genuine
    // future expansion opportunities; spent turns are not treated as if they
    // can be used again.
    const joiningRemainingTurns = remainingAskingCapacity(joiningGroup);
    let futureOpportunityScore = combinedScore;
    let futureExpansionCapacity = 0;
    const futureGroups = rivalGroups;
    futureExpansionCapacity = Array.from(uniqueGroups.values())
      .reduce((sum, group) => sum + remainingAskingCapacity(group), 0);
    if (futureExpansionCapacity > 0) {
      for (const group of futureGroups) {
        // A team whose own asking turn has passed can still be invited by a
        // different team with a remaining turn. Only the inviter needs a turn.
        const projected = bestAlliancePotential(
          [...acceptingCards, ...joiningCards, ...cardsOf(group)],
          [...seedFieldsOf(acceptingGroup), ...seedFieldsOf(joiningGroup), ...seedFieldsOf(group)],
        ).score;
        futureOpportunityScore = Math.max(futureOpportunityScore, projected);
      }
    }
    if (futureExpansionCapacity >= 2) {
      for (let i = 0; i < futureGroups.length; i++) {
        for (let j = i + 1; j < futureGroups.length; j++) {
          const projected = bestAlliancePotential(
            [...acceptingCards, ...joiningCards, ...cardsOf(futureGroups[i]), ...cardsOf(futureGroups[j])],
            [...seedFieldsOf(acceptingGroup), ...seedFieldsOf(joiningGroup), ...seedFieldsOf(futureGroups[i]), ...seedFieldsOf(futureGroups[j])],
          ).score;
          futureOpportunityScore = Math.max(futureOpportunityScore, projected);
        }
      }
    }
    if (futureExpansionCapacity >= 3) {
      for (let i = 0; i < futureGroups.length; i++) {
        for (let j = i + 1; j < futureGroups.length; j++) {
          for (let k = j + 1; k < futureGroups.length; k++) {
            const projected = bestAlliancePotential(
              [...acceptingCards, ...joiningCards, ...cardsOf(futureGroups[i]), ...cardsOf(futureGroups[j]), ...cardsOf(futureGroups[k])],
              [...seedFieldsOf(acceptingGroup), ...seedFieldsOf(joiningGroup), ...seedFieldsOf(futureGroups[i]), ...seedFieldsOf(futureGroups[j]), ...seedFieldsOf(futureGroups[k])],
            ).score;
            futureOpportunityScore = Math.max(futureOpportunityScore, projected);
          }
        }
      }
    }

    const contributionRatio = combinedScore > 0 ? joiningScore / combinedScore : 0;
    const currentHighestTeamScore = Math.max(0, ...Array.from(uniqueGroups.values()).map(scoreOf));
    const alreadySafe = acceptingScore > strongestOutsideThreat;
    const allianceCanWin = combinedScore >= rivalBest && combinedScore > 0;
    const futureCoalitionCanWin = futureOpportunityScore >= rivalBest && futureOpportunityScore > 0;
    const acceptingIsBehind = acceptingScore < rivalBest;
    const improvesPosition = combinedScore > acceptingScore;
    const accepts = !alreadySafe && improvesPosition &&
      (allianceCanWin || futureCoalitionCanWin || acceptingIsBehind);

    // A partner who still has unspent asking turns can help recruit additional
    // members. This is deliberately a small tie-break influence, not a
    // substitute for actual card strength or legal connection potential.
    const expansionValue = Math.max(0, futureOpportunityScore - combinedScore);
    const attractivenessScore = combinedScore +
      Math.round(expansionValue * 0.25) +
      Math.min(3, joiningRemainingTurns);

    return {
      accepts,
      acceptingScore,
      joiningScore,
      combinedScore,
      currentRivalBest,
      rivalBest,
      strongestOutsideThreat,
      contributionRatio,
      currentHighestTeamScore,
      acceptingAlreadyLeads: acceptingScore >= currentHighestTeamScore,
      alreadySafe,
      allianceCanWin,
      futureCoalitionCanWin,
      futureOpportunityScore,
      futureExpansionCapacity,
      joiningRemainingTurns,
      attractivenessScore,
      acceptingPrizeScore,
      joiningPrizeScore,
      combinedPrizeScore,
      acceptingPrizeCards,
      joiningPrizeCards,
      combinedPrizeCards,
      currentRivalPrizeBest: Math.max(0, ...rivalGroups.map(groupPrizeScore)),
    };
  }
  function completeAsking() {
    const names = ["You", ...aiPlayers.map((player) => player.name)];
    const parent = new Map<string, string>(names.map((name) => [name, name] as [string, string]));
    const find = (name: string): string => {
      const current = parent.get(name) ?? name;
      if (current === name) return name;
      const root = find(current);
      parent.set(name, root);
      return root;
    };
    const unite = (first: string, second: string) => {
      if (!parent.has(first) || !parent.has(second)) return;
      const firstRoot = find(first);
      const secondRoot = find(second);
      if (firstRoot !== secondRoot) parent.set(secondRoot, firstRoot);
    };
    alliances.forEach((group) => {
      for (let index = 1; index < group.length; index++) unite(group[0], group[index]);
    });
    const grouped = new Map<string, string[]>();
    names.forEach((name) => {
      const root = find(name);
      grouped.set(root, [...(grouped.get(root) ?? []), name]);
    });
    const fields = getFieldComponents();
    const scoreOf = (name: string) => bestString(fields[name] ?? []).reduce((sum, item) => sum + item.card.points, 0);
    const ranked = Array.from(grouped.values()).map((group) => ({
      group,
      // An alliance is one connected playing field, not the sum of every
      // member's leftover cards. Joining cards are already included on the
      // host's field; unjoined cards left on a member's original field do
      // not increase the alliance score.
      points: Math.max(0, ...group.map((name) => scoreOf(name))),
    }));
    const high = Math.max(0, ...ranked.map((entry) => entry.points));
    const winners = ranked.filter((entry) => entry.points === high && high > 0);
    if (winners.length !== 1) {
      setTeamNames([]);
      if (winners.length > 1) {
        const tiedTeams = winners.map((entry) => entry.group.join(" + ") + " had " + entry.points + " points");
        setRoundTieSummary(tiedTeams.join("; "));
        announce("Game tie. " + tiedTeams.join("; ") + ". No prize cards are awarded; all field cards go to the trash.");
      } else {
        setRoundTieSummary(null);
        announce("No team scored any points. No prize cards are awarded; all field cards go to the trash.");
      }
      resolvePrize(null, []);
      return;
    }
    announce("Asking is complete. " + winners[0].group.join(" + ") + " is the sole winning team with " + high + " points. Only this team will split the prize cards.");
    beginPrizeSequence(winners[0].group);
  }
  function finishAsking() {
    if (phase !== "asking") return;
    startAIAsking();
  }

  useEffect(() => {
    if (phase !== "ai-asking" || allianceNotice) return;
    const timer = window.setTimeout(() => runAIAskingTurn(), 850);
    return () => window.clearTimeout(timer);
  }, [phase, askingCursor, allianceNotice]);

  function runAIAskingTurn() {
    if (phase !== "ai-asking") return;
    if (askingCursor >= askingQueue.length) {
      completeAsking();
      return;
    }
    if (askingQueue[askingCursor] === "You") {
      setPhase("asking");
      announce("It is your asking turn. Invitations proceed clockwise to the left.");
      return;
    }
    const actor = aiPlayers.find((player) => player.id === askingQueue[askingCursor]);
    if (!actor) {
      setAskingCursor((value) => value + 1);
      return;
    }
    const actorGroup = alliances.find((group) => group.includes(actor.name)) ?? [actor.name];
    // Asking turns belong to individual players. Alliance membership changes
    // who votes on an invitation, not whether a player gets their own turn.
    const currentFields = getFieldComponents();
    const currentScore = (name: string) => bestString(currentFields[name] ?? []).reduce((sum, item) => sum + item.card.points, 0);
    const teamPoints = (group: string[]) => Math.max(0, ...group.map(currentScore));
    const teamLabel = (group: string[]) => group.join(" + ") + " (" + teamPoints(group) + " pts)";
    const groupForCandidate = (name: string) => alliances.find((group) => group.includes(name)) ?? [name];
    const allNames = ["You", ...aiPlayers.map((player) => player.name)];
    const candidateGroups = Array.from(new Map(allNames.map((name) => {
      const group = groupForCandidate(name);
      return [group.slice().sort().join("|"), group] as [string, string[]];
    })).values()).filter((group) => !group.some((name) => actorGroup.includes(name)));

    // Look ahead through the asking turns that remain after this invitation.
    // Each future turn can create at most one additional alliance. The search
    // keeps complete connected strings intact and uses the real board fitter,
    // rather than assuming that pairwise-compatible cards will fit together.
    const futureTurnBudget = Math.max(0, askingQueue.length - askingCursor - 1);
    const cardsForNames = (names: string[]) => Array.from(new Map(
      names.flatMap((name) => (currentFields[name] ?? []).flatMap((component) => component.map((item) => item.card)))
        .map((card) => [card.id, card]),
    ).values());
    const projectBestSeedScore = (
      seedGroups: string[][],
      assumeCurrentMerge: boolean,
      availableFutureTurns = futureTurnBudget,
    ) => {
      const seedNames = assumeCurrentMerge ? seedGroups.flat() : actorGroup;
      const seedCards = cardsForNames(seedNames);
      let best = bestAlliancePotential(seedCards).score;
      // Every remaining asking turn can initiate at most one additional
      // alliance. A turn that has already passed is not counted as a future
      // invitation opportunity, although that player can still be invited.
      const futureGroups = candidateGroups.filter(
        (group) => !group.some((name) => seedNames.includes(name)),
      );
      const maxAdditionalTeams = Math.min(3, availableFutureTurns, futureGroups.length);
      const evaluateCombination = (chosen: string[][]) => {
        const cards = [...seedCards, ...chosen.flatMap(cardsForNames)];
        best = Math.max(best, bestAlliancePotential(cards).score);
      };
      // Evaluate every remaining team and every feasible two-/three-team
      // extension, rather than dropping lower-scoring teams from a shortlist.
      for (let size = 1; size <= maxAdditionalTeams; size++) {
        const choose = (start: number, selected: string[][]) => {
          if (selected.length === size) {
            evaluateCombination(selected);
            return;
          }
          for (let index = start; index <= futureGroups.length - (size - selected.length); index++) {
            choose(index + 1, [...selected, futureGroups[index]]);
          }
        };
        choose(0, []);
      }
      return best;
    };

    const candidates = candidateGroups.map((group) => {
      const host = group.find((name) => (currentFields[name] ?? []).some((component) => component.length)) ?? group[0];
      return {
        name: host,
        cards: bestString(currentFields[host] ?? []).map((item) => item.card),
        points: Math.max(0, ...group.map(currentScore)),
      };
    }).flatMap((candidate) => {
      // A leading or tied team can still be a valuable target if accepting
      // would put the combined alliance ahead of rival teams, while allowing
      // the evaluator to consider complete rearrangements across both fields.
      const targetGroup = groupForCandidate(candidate.name);
      const targetDecision = evaluateAllianceInvitation(
        targetGroup,
        actorGroup,
        currentFields,
        allNames,
      );
      const actorDecision = evaluateAllianceInvitation(
        actorGroup,
        targetGroup,
        currentFields,
        allNames,
      );
      const hasJudgement = actor.hand.some((card) => card.name === "Judgement");
      // Do not spend an asking turn on a team whose own strategic evaluation
      // says the offer is unattractive, unless Judgement can legally override
      // its rejection. This avoids repeatedly approaching a secure leader.
      if (!targetDecision.accepts && !hasJudgement) return [];
      const projectedScore = projectBestSeedScore(
        [actorGroup, targetGroup],
        true,
        futureTurnBudget,
      );
      // Compare acting now with waiting one more asking turn. The latter has
      // one fewer opportunity to recruit another team, so its best achievable
      // coalition is a real measure of the cost of delay, not an arbitrary
      // urgency bonus.
      const bestIfWaiting = projectBestSeedScore(
        [actorGroup],
        false,
        Math.max(0, futureTurnBudget - 1),
      );
      const urgencyGain = projectedScore - bestIfWaiting;
      const leaderScore = Math.max(0, ...candidateGroups.map((group) => teamPoints(group)));
      const reachesLeader = projectedScore > leaderScore;
      // Smaller alliances remain valid stepping stones when they improve the
      // actor's best legal coalition and leave future invitation turns to grow.
      return !actorDecision.alreadySafe &&
        actorDecision.combinedScore > actorDecision.acceptingScore
        ? [{ ...candidate, projectedScore, urgencyGain, reachesLeader }]
        : [];
    }).sort((a, b) => {
      const evaluateForActor = (candidateName: string) => evaluateAllianceInvitation(
        actorGroup,
        groupForCandidate(candidateName),
        currentFields,
        allNames,
      );
      const aDecision = evaluateForActor(a.name);
      const bDecision = evaluateForActor(b.name);
      const aWin = aDecision.allianceCanWin ? 1 : 0;
      const bWin = bDecision.allianceCanWin ? 1 : 0;
      // If either option can produce a sole winner, prefer that option.
      // When both can win, favour the player with fewer existing prize cards.
      // Prefer the invitation that leaves the actor with the strongest
      // legally achievable coalition after the remaining asking turns.
      // This rewards building a rival team early when later players can still join.
      return Number(b.reachesLeader) - Number(a.reachesLeader) ||
        b.projectedScore - a.projectedScore ||
        b.urgencyGain - a.urgencyGain ||
        bWin - aWin ||
        bDecision.attractivenessScore - aDecision.attractivenessScore ||
        (aWin && bWin ? aDecision.joiningPrizeCards - bDecision.joiningPrizeCards : 0) ||
        (bDecision.combinedScore - bDecision.strongestOutsideThreat) - (aDecision.combinedScore - aDecision.strongestOutsideThreat) ||
        bDecision.contributionRatio - aDecision.contributionRatio;
    });
    const target = candidates[0];
    if (!target) {
      announce(actor.name + " chose not to form an alliance because no mutually beneficial legal option was available.");
      setAskingCursor((value) => value + 1);
      return;
    }
    if (target.name === "You") {
      setPendingInvite({ from: actor.name, to: "You" });
      setPhase("ai-invite");
      announce(teamLabel(actorGroup) + " asked You (" + currentScore("You") + " pts) to join. Accept or reject the invitation in the prompt.");
      return;
    }
    const targetPlayer = aiPlayers.find((player) => player.name === target.name);
    const groupFor = (name: string) => alliances.find((group) => group.includes(name)) ?? [name];
    const targetGroup = groupFor(target.name);
    // Require the human's explicit vote whenever either side includes You.
    if (actorGroup.includes("You") || targetGroup.includes("You")) {
      const humanTeam = actorGroup.includes("You") ? "request" : "target";
      setPendingInvite({
        from: actor.name,
        to: target.name,
        requestTeam: actorGroup,
        targetTeam: targetGroup,
        humanTeam,
      });
      setPhase("ai-invite");
      announce(teamLabel(actorGroup) + " asked " + teamLabel(targetGroup) + " to join. Your vote is required before the invitation can proceed.");
      return;
    }
    const allNamesForVote = ["You", ...aiPlayers.map((player) => player.name)];
    const targetEvaluation = evaluateAllianceInvitation(targetGroup, actorGroup, currentFields, allNamesForVote);
    const actorEvaluation = evaluateAllianceInvitation(actorGroup, targetGroup, currentFields, allNamesForVote);
    const countTeamVotes = (team: string[], evaluation: ReturnType<typeof evaluateAllianceInvitation>) => {
      // Every AI member uses the same team-level strategic test. A team
      // that can overtake the current leader by joining approves the alliance.
      const yesVotes = evaluation.accepts ? team.length : 0;
      return { yesVotes, requiredVotes: Math.floor(team.length / 2) + 1 };
    };
    const targetVote = countTeamVotes(targetGroup, targetEvaluation);
    // The player initiates the invitation, but every member of the
    // requesting alliance must approve it by majority vote.
    const actorVote = countTeamVotes(actorGroup, actorEvaluation);
    const targetApproved = targetVote.yesVotes >= targetVote.requiredVotes;
    const actorApproved = actorVote.yesVotes >= actorVote.requiredVotes;
    const accepts = !!targetPlayer && targetApproved && actorApproved;
    if (accepts) {
      const memberNames = Array.from(new Set([...actorGroup, ...targetGroup]));
      const originalFields = Object.fromEntries(memberNames.map((name) => [
        name,
        (currentFields[name] ?? []).flat(),
      ])) as Record<string, PlacedCard[]>;
      const rearrangedFields = targetPlayer
        ? arrangeAllianceFields(memberNames, originalFields, targetPlayer.name)
        : null;
      if (!targetPlayer || !rearrangedFields) {
        announce(teamLabel(actorGroup) + " asked " + teamLabel(targetGroup) + " to join, but no complete legal rearrangement could be placed on the alliance fields. The invitation was declined.");
      } else {
        setAiPlayers((players) => players.map((player) => {
          const field = rearrangedFields[player.name];
          if (!field) return player;
          const cards = field.map((item) => item.card);
          return { ...player, cards, field, points: cards.reduce((sum, card) => sum + card.points, 0) };
        }));
        mergeAlliance(actor.name, target.name);
        const allianceScore = Math.max(0, ...memberNames.map((name) =>
          bestString(connectedComponents(rearrangedFields[name] ?? [])).reduce((sum, item) => sum + item.card.points, 0)
        ));
        setAllianceNotice({ members: memberNames, score: allianceScore });
        announce(teamLabel(actorGroup) + " asked " + teamLabel(targetGroup) + " to join. Both teams approved by majority: " + actorGroup.join(" + ") + " voted " + actorVote.yesVotes + "/" + actorGroup.length + ", and " + targetGroup.join(" + ") + " voted " + targetVote.yesVotes + "/" + targetGroup.length + ". Their cards were rearranged legally across the alliance fields.");
      }
    } else {
      const hasJudgement = actor.hand.some((card) => card.name === "Judgement");
      // Judgement is a response to rejection, not a reward reserved for the
      // currently strongest alliance. If the rejected strings can legally join,
      // the holder should normally spend the card and force that connection.
      // Judgement can override the target team's rejection, but it cannot
      // override the requesting team's own majority decision.
      const forcedMemberNames = Array.from(new Set([...actorGroup, ...targetGroup]));
      const forcedOriginalFields = Object.fromEntries(forcedMemberNames.map((name) => [
        name,
        (currentFields[name] ?? []).flat(),
      ])) as Record<string, PlacedCard[]>;
      const forcedFields = hasJudgement && actorApproved && !targetApproved && targetPlayer
        ? arrangeAllianceFields(forcedMemberNames, forcedOriginalFields, targetPlayer.name)
        : null;
      if (forcedFields && targetPlayer) {
        setAiPlayers((players) => players.map((player) => {
          const field = forcedFields[player.name];
          if (!field) return player;
          const cards = field.map((item) => item.card);
          return {
            ...player,
            cards,
            field,
            points: cards.reduce((sum, card) => sum + card.points, 0),
            hand: player.id === actor.id ? player.hand.filter((card) => card.name !== "Judgement") : player.hand,
          };
        }));
        mergeAlliance(actor.name, target.name);
        const allianceScore = Math.max(0, ...forcedMemberNames.map((name) =>
          bestString(connectedComponents(forcedFields[name] ?? [])).reduce((sum, item) => sum + item.card.points, 0)
        ));
        setAllianceNotice({ members: forcedMemberNames, score: allianceScore });
        setHangedAlert({ actor: actor.name, target: target.name, card: "The Last Judgement" });
        announce(teamLabel(actorGroup) + " asked " + teamLabel(targetGroup) + " to join. " + target.name + " rejected, so " + actor.name + " used The Last Judgement to force the alliance. Their cards were legally rearranged across the alliance fields.");
      } else {
        playGameSound("reject");
        const rejectedTeams = [!actorApproved ? actorGroup.join(" + ") + " voted " + actorVote.yesVotes + "/" + actorGroup.length : "", !targetApproved ? targetGroup.join(" + ") + " voted " + targetVote.yesVotes + "/" + targetGroup.length : ""].filter(Boolean).join("; ");
        announce(teamLabel(actorGroup) + " asked " + teamLabel(targetGroup) + " to join, but the alliance was rejected by majority vote. " + rejectedTeams + ". Both teams must approve.");
      }
    }
    setAskingCursor((value) => value + 1);
  }

  function respondToAIInvite(accept: boolean) {
    if (!pendingInvite) return;
    if (!accept && !pendingInvite.requestTeam) playGameSound("reject");
    const actor = aiPlayers.find((player) => player.name === pendingInvite.from);
    if (!actor) return;

    // Count AI votes independently on both sides, then add the human's
    // explicit vote to whichever alliance contains You.
    if (pendingInvite.requestTeam && pendingInvite.targetTeam && pendingInvite.humanTeam) {
      const requestTeam = pendingInvite.requestTeam;
      const targetTeam = pendingInvite.targetTeam;
      const fields = getFieldComponents();
      const allNames = ["You", ...aiPlayers.map((player) => player.name)];
      const requestEvaluation = evaluateAllianceInvitation(requestTeam, targetTeam, fields, allNames);
      const targetEvaluation = evaluateAllianceInvitation(targetTeam, requestTeam, fields, allNames);
      const countAIYesVotes = (team: string[], evaluation: ReturnType<typeof evaluateAllianceInvitation>) =>
        evaluation.accepts ? team.filter((name) => name !== "You").length : 0;
      const requestAIYes = countAIYesVotes(requestTeam, requestEvaluation);
      const targetAIYes = countAIYesVotes(targetTeam, targetEvaluation);
      const requestYes = requestAIYes + (pendingInvite.humanTeam === "request" && accept ? 1 : 0);
      const targetYes = targetAIYes + (pendingInvite.humanTeam === "target" && accept ? 1 : 0);
      const requestRequired = Math.floor(requestTeam.length / 2) + 1;
      const targetRequired = Math.floor(targetTeam.length / 2) + 1;
      const requestApproved = requestEvaluation.accepts && requestYes >= requestRequired;
      const targetApproved = targetEvaluation.accepts && targetYes >= targetRequired;

      if (!requestApproved) {
        playGameSound("reject");
        announce("The invitation was rejected by the requesting team (" + requestYes + "/" + requestTeam.length + " votes; " + requestRequired + " required).");
      } else if (!targetApproved) {
        const hasJudgement = actor.hand.some((card) => card.name === "Judgement");
        const forcedMembers = Array.from(new Set([...requestTeam, ...targetTeam]));
        const forced = hasJudgement && automaticallyArrangeHumanAlliance(forcedMembers);
        if (forced) {
          setAiPlayers((players) => players.map((player) => player.id === actor.id
            ? { ...player, hand: player.hand.filter((card) => card.name !== "Judgement") }
            : player));
          setHangedAlert({ actor: actor.name, target: "You", card: "The Last Judgement" });
          announce("The requesting team approved, but the target team rejected. " + actor.name + " used The Last Judgement to force the alliance. The AI automatically rearranged the cards across all member fields, placing the strongest legal string on your board.");
        } else {
          announce("The invitation was rejected by the target team (" + targetYes + "/" + targetTeam.length + " votes; " + targetRequired + " required)." + (hasJudgement ? " No complete legal rearrangement was possible, so Judgement could not complete the alliance." : ""));
        }
      } else {
        const memberNames = Array.from(new Set([...requestTeam, ...targetTeam]));
        if (automaticallyArrangeHumanAlliance(memberNames)) {
          announce("Both teams approved the alliance. The requesting team voted " + requestYes + "/" + requestTeam.length + ", and the target team voted " + targetYes + "/" + targetTeam.length + ". The AI automatically rearranged cards across all member fields and placed the strongest legal string on your board. All remaining cards were preserved on alliance fields.");
        } else {
          announce("Both teams approved, but no complete legal arrangement could be placed across the alliance fields. The alliance was not completed.");
        }
      }
      setPendingInvite(null);
      setPhase("ai-asking");
      setAskingCursor((value) => value + 1);
      return;
    }

    if (accept) {
      // Let the player choose the exact legal placement on the AI grid. The previous
      // automatic straight-line placement could silently fail on occupied/edge cells.
      setPendingInvite(null);
      beginJoining(actor.id);
      announce("You accepted " + actor.name + "'s invitation. Move cards between member boards using the normal legal connection rules. The alliance score is its highest connected string on any one member's board.");
      return;
    }
    const canUseJudgement = actor.hand.some((card) => card.name === "Judgement") &&
      actor.points + bestString(connectedComponents(placed)).reduce((sum, item) => sum + item.card.points, 0) >
        Math.max(0, ...aiPlayers.filter((player) => player.id !== actor.id).map((player) => player.points));
    if (canUseJudgement) {
      // The AI is forcing the human player onto its field. Consume Judgement,
      // but preserve the human's manual placement choice instead of merging
      // alliance state without actually moving any cards.
      setAiPlayers((players) => players.map((player) => player.id === actor.id
        ? { ...player, hand: player.hand.filter((card) => card.name !== "Judgement") }
        : player));
      setHangedAlert({ actor: actor.name, target: "You", card: "The Last Judgement" });
      setPendingInvite(null);
      beginJoining(actor.id);
      announce(actor.name + " used The Last Judgement to override your rejection. Choose and place at least one of your cards on " + actor.name + "'s field to complete the forced alliance.");
      return;
    } else {
      announce("You declined " + actor.name + "'s invitation.");
    }
    setPendingInvite(null);
    setPhase("ai-asking");
    setAskingCursor((value) => value + 1);
  }

  function askAI(playerId: string) {
    if (phase !== "asking" || userAskedThisTurn) return;
    const clickedTarget = aiPlayers.find((player) => player.id === playerId);
    if (!clickedTarget) return;
    const requestTeam = alliances.find((group) => group.includes("You")) ?? ["You"];
    const targetTeam = alliances.find((group) => group.includes(clickedTarget.name)) ?? [clickedTarget.name];
    if (targetTeam.some((name) => requestTeam.includes(name))) {
      announce("That player is already part of your team.");
      return;
    }
    setUserAskedThisTurn(true);
    const fields = getFieldComponents();
    const allNames = ["You", ...aiPlayers.map((player) => player.name)];
    const hostFor = (team: string[]) => team
      .map((name) => ({ name, cards: bestString(fields[name] ?? []) }))
      .sort((a, b) => b.cards.reduce((sum, item) => sum + item.card.points, 0) - a.cards.reduce((sum, item) => sum + item.card.points, 0))[0];
    const sourceHost = hostFor(requestTeam);
    const targetHost = hostFor(targetTeam);
    const targetPlayer = aiPlayers.find((player) => player.name === targetHost?.name);
    if (!targetPlayer) return;
    const requestEvaluation = requestTeam.length > 1
      ? evaluateAllianceInvitation(requestTeam, targetTeam, fields, allNames)
      : null;
    const targetEvaluation = evaluateAllianceInvitation(targetTeam, requestTeam, fields, allNames);
    const requestAI = requestTeam.filter((name) => name !== "You");
    const requestYes = requestTeam.length > 1
      ? 1 + (requestEvaluation?.accepts ? requestAI.length : 0)
      : 1;
    const requestRequired = Math.floor(requestTeam.length / 2) + 1;
    const requestApproved = requestTeam.length === 1 || requestYes >= requestRequired;
    if (!requestApproved) {
      showAskFeedback(
        "Your teammates rejected the proposal",
        "You proposed joining " + targetTeam.join(" + ") + ", but your own team did not approve it. The vote was " + requestYes + "/" + requestTeam.length + " in favour; " + requestRequired + " votes were required. The other team was not asked, and no cards were moved."
      );
      return;
    }

    const targetAI = targetTeam.filter((name) => name !== "You");
    const targetYes = targetEvaluation.accepts ? targetAI.length : 0;
    const targetRequired = Math.floor(targetTeam.length / 2) + 1;
    const targetApproved = targetYes >= targetRequired;
    if (!targetApproved) {
      playGameSound("reject");
      setRejectedBy(targetTeam.join(" + "));
      setJudgementTarget(hand.some((card) => card.name === "Judgement") ? targetPlayer.id : null);
      setPhase("ask-rejected");
      announce(targetTeam.join(" + ") + " rejected your request (" + targetYes + "/" + targetTeam.length + " votes to accept; " + targetRequired + " required).");
      return;
    }

    const acceptedMessage = requestTeam.length > 1
      ? "Your team approved the proposal (" + requestYes + " of " + requestTeam.length + " votes; " + requestRequired + " required). " + targetTeam.join(" + ") + " accepted (" + targetYes + " of " + targetTeam.length + " votes; " + targetRequired + " required). Continue to place at least one card from your team's field onto their grid."
      : targetTeam.join(" + ") + " accepted your invitation. Continue to choose at least one card from your field and place it on their grid to complete the alliance.";
    const voteDetails = [
      ...(requestTeam.length > 1 ? [{ label: "Your team", yes: requestYes, total: requestTeam.length, required: requestRequired }] : []),
      { label: targetTeam.join(" + "), yes: targetYes, total: targetTeam.length, required: targetRequired },
    ];
    showAskFeedback(
      "Alliance accepted",
      acceptedMessage,
      {
        ...(requestTeam.length > 1 ? { votes: voteDetails } : {}),
        next: { type: "join", targetId: targetPlayer.id },
      }
    );
  }

  function useJudgement(useIt: boolean) {
    const target = judgementTarget ? aiPlayers.find((player) => player.id === judgementTarget) : null;
    setRejectedBy(null);
    setJudgementTarget(null);
    if (!useIt) {
      setPhase("asking");
      announce("You declined to use The Last Judgement. Your asking turn is complete.");
      startAIAsking();
      return;
    }
    if (!target) {
      setPhase("asking");
      announce("The Last Judgement could not identify the team you asked to join.");
      startAIAsking();
      return;
    }
    // The Last Judgement guarantees membership, regardless of whether any
    // cards can currently connect. The player still gets the normal manual
    // rearrangement phase and can finish even if no cards are moved.
    setHand((cards) => cards.filter((card) => card.name !== "Judgement"));
    beginJoining(target.id);
    announce("The Last Judgement overrides the rejection and forces the alliance. Rearrange cards if you can, then choose Finish Joining to finalize the alliance.");
  }

  function resolvePrize(excluded: string | null, winningTeamOverride?: string[]) {
    // The highest-scoring string determines the winning team only. Once a team
    // wins, every eligible card on every player's board enters the prize pool.
    const requestedWinners = winningTeamOverride ?? teamNames;
    const resolvedTeam = Array.from(new Set(requestedWinners.flatMap((name) =>
      alliances.find((group) => group.includes(name)) ?? [name]
    )));
    const fields = getFieldComponents();
    const prizeCards: TarotCardData[] = [];
    const discardedCards: TarotCardData[] = [];
    Object.values(fields).flat(2).forEach((item) => {
      if (item.card.kind !== "WC") prizeCards.push(item.card);
      else discardedCards.push(item.card);
    });
    const order = ["You", ...aiPlayers.map((player) => player.name)];
    const clockwise = [...order.slice(dealerIndex), ...order.slice(0, dealerIndex)];
    const recipients = resolvedTeam.length ? clockwise.filter((name) => resolvedTeam.includes(name)) : [];
    const piles: Record<string, TarotCardData[]> = {};
    if (recipients.length) {
      shuffle(prizeCards).forEach((card, index) => {
        const recipient = recipients[index % recipients.length];
        if (recipient === excluded) discardedCards.push(card);
        else {
          if (!piles[recipient]) piles[recipient] = [];
          piles[recipient].push(card);
        }
      });
    } else {
      discardedCards.push(...prizeCards);
    }
    const totals: Record<string, number> = {};
    Object.entries(piles).forEach(([name, cards]) => { totals[name] = cards.reduce((sum, card) => sum + card.points, 0); });
    setExcludedPlayer(excluded);
    setWinningTeam(resolvedTeam);
    setTeamNames(resolvedTeam);
    setRoundAward(totals);
    setRoundPrizeCards(piles);
    setPrizePiles((current) => {
      const next = { ...current };
      Object.entries(piles).forEach(([name, cards]) => { next[name] = [...(next[name] ?? []), ...cards]; });
      return next;
    });
    const allHeldCards = [...hand, ...aiPlayers.flatMap((player) => player.hand)];
    const playableCardsRemain = hasPlayableCards(hand) || aiPlayers.some((player) => hasPlayableCards(player.hand));
    // Special-effect cards alone do not keep a player active. If only one
    // player has playable cards left, the game ends after this resolution.
    const playersStillHoldingPlayableCards = [hand, ...aiPlayers.map((player) => player.hand)].filter((cards) => hasPlayableCards(cards)).length;
    const finalRound = playersStillHoldingPlayableCards <= 1 || (deck.length === 0 && !playableCardsRemain);
    // End after this prize resolution if only one player still has cards in hand,
    // so the game never enters a round with just one active player. Also end when
    // the deck is empty and no playable cards remain.
    const strandedCards = finalRound ? allHeldCards : [];
    setTrashPile((current) => [...current, ...discardedCards, ...strandedCards]);
    if (finalRound) {
      setGameEnding(true);
      setHand([]);
    }
    // Keep every field visible during the results review. startRound() clears
    // the boards only after the player explicitly starts the next round.
    setAiPlayers((players) => players.map((player) => ({
      ...player,
      points: player.cards.reduce((sum, card) => sum + card.points, 0),
      hand: finalRound ? [] : excluded === player.name ? player.hand.filter((card) => card.name !== "The Hanged Man") : player.hand,
    })));
    setPhase("results");
    playGameSound("flourish");
    announce(!resolvedTeam.length
      ? "No single winning team. All active field cards were sent to the trash pile."
      : "The winning team received all eligible cards from every player's board, including unconnected cards and additional strings. Played wild cards went to the trash. Prize cards were dealt evenly and randomly among the winning team.");
  }
  function finishGame() {
    const playableCardsRemain = hasPlayableCards(hand) || aiPlayers.some((player) => hasPlayableCards(player.hand));
    const playersStillHoldingPlayableCards = [hand, ...aiPlayers.map((player) => player.hand)].filter((cards) => hasPlayableCards(cards)).length;
    if (!gameEnding && deck.length > 0 && playersStillHoldingPlayableCards > 1 && playableCardsRemain) {
      announce("The game continues because more than one player still has cards to play.");
      startRound(round + 1);
      return;
    }
    // The deck is empty and no playable cards remain. Discard unused special cards.
    const cardsStillHeld = [...hand, ...aiPlayers.flatMap((player) => player.hand)];
    if (cardsStillHeld.length) {
      setTrashPile((current) => [...current, ...cardsStillHeld]);
      setHand([]);
      setAiPlayers((players) => players.map((player) => ({ ...player, hand: [] })));
    }
    const names = ["You", ...aiPlayers.map((player) => player.name)];
    const totals = names.map((name) => ({ name, points: (prizePiles[name] ?? []).reduce((sum, card) => sum + card.points, 0) }));
    const high = Math.max(0, ...totals.map((entry) => entry.points));
    const leaders = totals.filter((entry) => entry.points === high);
    setGameWinner(leaders.length === 1 ? leaders[0].name : "Tie: " + leaders.map((entry) => entry.name).join(", "));
    setPhase("gameover");
    setStarted(false);
    playGameSound("win");
    announce("The game has ended because only one player remained with cards, or no playable cards remained. Final scores are based on each player's own Prize Card Pile.");
  }

  function chooseHangedTarget(name: string) {
    // The Hanged Man can never target its holder. Validate against the
    // winning team as well, so stale or invalid UI choices cannot exclude
    // someone who is not eligible for this round's prize distribution.
    if (name === "You" || !teamNames.includes(name)) return;
    setHand((cards) => cards.filter((card) => card.name !== "The Hanged Man"));
    setHangedBy("You");
    setHangedAlert({ actor: "You", target: name, card: "The Hanged Man" });
    announce("You played The Hanged Man against " + name + ". Their share of this round's prize cards will go to the trash.");
    resolvePrize(name, teamNames);
  }

  function showCardInfo(card: TarotCardData) {
    if (cardInfoTimerRef.current) clearTimeout(cardInfoTimerRef.current);
    setCardInfoVisible(false);
    setSelectedInfoCard(card);
    cardInfoTimerRef.current = setTimeout(() => setCardInfoVisible(true), 20);
  }

  const opponentNames = ["North Star", "Moon Garden", "The Seeker", "Sun Keeper", "Wild Rose", "The Oracle", "Stargazer"];

  return (
    <main className="tarot-game-shell" onClick={(event) => { const target = event.target; if (!(target instanceof HTMLElement)) return; if (target.closest(".card-information-overview")) return; if (target.closest(".prize-pile-gallery")) return; if (target.closest(".tarot-card") && !target.closest(".hand-cards")) playGameSound("card"); else if (target.closest("button") && !target.closest(".tarot-card")) playGameSound(target.closest(".game-modal") ? "click" : "button"); }}>
      {firstAskingNoticeOpen && <div className="game-modal-backdrop first-asking-backdrop">
        <section className="game-modal first-asking-modal" role="dialog" aria-modal="true" aria-labelledby="first-asking-title">
          <p className="panel-kicker">THE FIRST MOVE</p>
          <h2 id="first-asking-title">{firstAskingPlayer === "You" ? "You’re" : firstAskingPlayer + " is"} the first to choose an alliance.</h2>
          <button className="gold-button" onClick={closeFirstAskingNotice}>Continue</button>
        </section>
      </div>}
      {hangedAlert && <div className="hanged-alert-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="hanged-alert-title"><div className="hanged-alert-card"><p className="panel-kicker">SPECIAL CARD PLAYED</p><h2 id="hanged-alert-title">{hangedAlert.card}</h2><p><strong>{hangedAlert.actor}</strong> used {hangedAlert.card} against <strong>{hangedAlert.target === "You" ? "you" : hangedAlert.target}</strong>.</p><p>{hangedAlert.card === "The Hanged Man" ? hangedAlert.target + (hangedAlert.target === "You" ? " have" : " has") + " been excluded from this round’s prize-card distribution. Their share will be sent to the trash pile." : hangedAlert.actor + " was rejected and used The Last Judgement to force the legal connection with " + hangedAlert.target + "."}</p><button className="gold-button" onClick={() => setHangedAlert(null)}>Continue</button></div></div>}
      <audio ref={musicRef} src="https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/Tarocchi%20Music.mp3" loop preload="auto" />
      <header className="tarot-topbar">
        <a className="tarot-moon-logo tarot-dharma-link" href="/tarocchi-wheel" aria-label="Open the Tarocchi card connections page" title="Card connections" style={{ width: 53, height: 53, fontSize: 41.34, transform: "translate(-5px, 4px)" }} onClick={(event) => event.stopPropagation()}>☽</a>
        <h1 className="tarot-header-title">TAROCCHI</h1>
        <button type="button" className="tarot-round-label rules-trigger" onClick={() => setShowRules(true)}>RULES</button>
      </header>

      <section className="tarot-game-layout">
        <aside className="tarot-sidebar">
          <div className="tarot-panel">
            <div className="panel-kicker">GAME SETUP</div>
                        <label className="setup-label" htmlFor="player-count">Players</label>
            <select id="player-count" value={playerCount} onChange={(event) => setPlayerCount(Number(event.target.value))} disabled={started}>
              {[3, 4, 5, 6, 7, 8].map((count) => <option key={count} value={count}>{count} players</option>)}
            </select>
            <label className="setup-label" htmlFor="round-timer">Round timer</label>
            <select id="round-timer" value={roundTimerMinutes} onChange={(event) => { const minutes = Number(event.target.value); setRoundTimerMinutes(minutes); if (!started) setSeconds(minutes * 60); }} disabled={started}>
              {[1, 2, 3, 4, 5].map((minutes) => <option key={minutes} value={minutes}>{minutes} minute{minutes === 1 ? "" : "s"}</option>)}
            </select>
            <label className="setup-label" htmlFor="deck-count">Number of decks</label>
            <select id="deck-count" value={deckCount} onChange={(event) => setDeckCount(Number(event.target.value))} disabled={started}>
              {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count} {count === 1 ? "deck" : "decks"}</option>)}
            </select>
            <button className="gold-button" onClick={() => onlineMode ? startRound(1) : setOnlineEntryOpen(true)} disabled={started}>START</button>
            <button type="button" className={"online-mode-toggle" + (onlineMode ? " is-practice" : "")} onClick={() => setOnlineMode((value) => !value)} disabled={started}>{onlineMode ? "PRACTICE" : "PLAY ONLINE"}</button>
          </div>

          <div className="tarot-panel tarot-score-panel">
            <div className="panel-kicker">TURN ORDER / PRIZE PILE</div>
            {previewSeatOrder.map((seatId) => {
              const name = seatId === "You" ? "You" : aiPlayers.find((player) => player.id === seatId)?.name ?? seatId;
              return <div className={"score-line" + (activeAskingSeatId === seatId ? " is-asking" : "")} key={seatId}><span>{name}</span><strong>{prizePiles[name]?.length ?? 0} cards</strong></div>;
            })}
          </div>

          <div className="tarot-panel tarot-rules-panel">
            <div className="panel-kicker">ROUND TIMER</div>
            <div className={"timer-readout" + (seconds <= 10 ? " timer-warning" : "")}>{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</div>
            <div className="timer-track"><span style={{ width: (seconds / (roundTimerMinutes * 60)) * 100 + "%" }} /></div>
            <p>{phase === "gameover" ? "Game complete" : started ? (locked ? "Alliance phase" : "Build your strings") : "Timer starts when you deal"}</p>
            {started && !locked && <button className="quiet-button" onClick={endBuilding}>End building phase</button>}
            {(phase === "asking" || phase === "joining") && <button className="quiet-button" onClick={phase === "joining" ? finishJoining : finishAsking}>End turn</button>}
            {phase === "ai-asking" && <p className="asking-turn-label">{askingCursor < askingQueue.length ? (aiPlayers.find((player) => player.id === askingQueue[askingCursor])?.name ?? "Next computer") + " is considering an alliance…" : "All computer turns are complete. Resolving the winning team."}</p>}
            {phase === "results" && (!gameEnding && (deck.length > 0 || hasPlayableCards(hand) || aiPlayers.some((player) => hasPlayableCards(player.hand)))
              ? <button className="quiet-button" onClick={() => startRound(round + 1)}>Continue playing / deal next round</button>
              : <button className="quiet-button" onClick={finishGame}>Finish game and reveal winner</button>)}
            
          </div>
          <div className="tarot-panel tarot-audio-panel">
            <div className="panel-kicker">AUDIO SETTINGS</div>
            <label className="setup-label" htmlFor="tarot-music-volume">Music Volume</label>
            <input id="tarot-music-volume" className="sidebar-volume" aria-label="Music volume" type="range" min="0" max="1" step="0.01" value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} />
            <label className="setup-label" htmlFor="tarot-sfx-volume">Sound Effect Volume</label>
            <input id="tarot-sfx-volume" className="sidebar-volume" aria-label="Sound effect volume" type="range" min="0" max="2" step="0.01" value={masterVolume} onChange={(event) => { setMasterVolume(Number(event.target.value)); if (!soundMuted) getAudioContext(); }} />
            <label className="sidebar-mute"><input type="checkbox" checked={soundMuted} onChange={() => setSoundMuted((muted) => !muted)} /><span>{soundMuted ? "Unmute audio" : "Mute audio"}</span></label>
            <button className="quiet-button reset-game-button" onClick={() => setShowResetConfirm(true)}>RESET GAME</button>
          </div>
        </aside>

        <div className="tarot-main-column">
          <section className="table-surface">
            
            <div className={"player-zones" + (showAllOpponentBoards ? " has-expanded-opponent" : "") + (phase !== "building" ? " alliance-phase-layout" : " building-phase-layout") + (showAllOpponentBoards ? " alliance-phase-layout" : "") + (playerCount <= 4 ? " alliance-small-game" : " alliance-large-game")}>
              <div className="opponent-previews">
              {(showAllOpponentBoards || phase !== "building" ? [...aiPlayers].sort((a, b) => previewSeatOrder.indexOf(a.id) - previewSeatOrder.indexOf(b.id)) : aiPlayers.slice(0, 4)).map((player, index) => {
                const isJoinTarget = joiningTarget === player.id;
                const isJoinMember = phase === "joining" && Object.prototype.hasOwnProperty.call(joiningBoards, player.name);
                const yourCurrentTeam = alliances.find((group) => group.includes("You")) ?? ["You"];
                const targetTeam = alliances.find((group) => group.includes(player.name)) ?? [player.name];
                const isAlreadyTeammate = targetTeam.some((name) => yourCurrentTeam.includes(name));
                const aiField = phase === "joining" ? (joiningBoards[player.name] ?? visibleAIField(player)) : visibleAIField(player);
                const aiBoard = new Map<number, TarotCardData>();
                aiField.forEach(({ card, cell }) => aiBoard.set(cell, card));
                return (
                  <div className={"player-zone opponent-zone" + (isJoinTarget ? " joining-zone" : "") + (activeAskingSeatId === player.id ? " is-asking" : "")} key={player.id} style={(showAllOpponentBoards || phase !== "building") ? {
                    gridColumn: `${(previewSeatOrder.indexOf(player.id) % (playerCount <= 4 ? 2 : 4)) + 1} / span 1`,
                    gridRow: `${Math.floor(previewSeatOrder.indexOf(player.id) / (playerCount <= 4 ? 2 : 4)) + 1} / span 1`,
                  } : undefined}>
                    <div className="zone-head"><span className="player-avatar opponent-avatar">{player.name.charAt(0)}</span><div><strong>{player.name}</strong><small>AI PLAYER {index + 1}</small></div><span className="zone-points">{bestString(connectedComponents(aiField)).reduce((sum, item) => sum + item.card.points, 0)} pts</span></div>
                    <div className="placement-grid ai-placement-grid">
                      {Array.from({ length: 35 }, (_, cell) => {
                        const card = aiBoard.get(cell);
                        return <div key={cell} className={"placement-cell" + (card ? " occupied" : "") + ((isJoinMember && !card && phase === "joining" && joiningCardId) ? " can-place" : "")} onClick={() => { if (phase === "joining" && isJoinMember) { if (card) selectCardForJoin(cell, player.name); else if (joiningCardId) placeJoinAt(player.name, cell); } }} role="button" tabIndex={0} aria-label={card ? (isJoinMember ? "Select " + card.name + " from " + player.name + "'s field" : card.name) : "Move selected card here"} onKeyDown={(event) => { if ((event.key === "Enter" || event.key === " ") && phase === "joining" && isJoinMember) { if (card) selectCardForJoin(cell, player.name); else if (joiningCardId) placeJoinAt(player.name, cell); } }}>
                          {card && <CardFace card={card} small selected={joiningCardId === card.id} />}
                          {!card && isJoinMember && phase === "joining" && joiningCardId && <span className="cell-plus">+</span>}
                        </div>;
                      })}
                    </div>
                    
                    <div className="ai-decision">
                      {phase === "asking" && !isAlreadyTeammate && <button className="ask-button" onClick={() => askAI(player.id)} disabled={userAskedThisTurn}>{userAskedThisTurn ? "Asked this turn" : "Join alliance"}</button>}
                      {phase === "asking" && isAlreadyTeammate && <small>Already on your team</small>}
                      {phase === "ai-asking" && askingQueue[askingCursor] === player.id && <small>Taking asking turn…</small>}
                      
                      
                      {phase !== "asking" && phase !== "ai-asking" && phase !== "ai-invite" && phase !== "joining" && phase !== "results" && teamNames.includes(player.name) && <small>Joined your team</small>}
                    </div>
                  </div>
                );
              })}
              </div>
              <div className={"player-zone your-zone" + (activeAskingSeatId === "You" ? " is-asking" : "")} style={(showAllOpponentBoards || phase !== "building") ? {
                gridColumn: `${(previewSeatOrder.indexOf("You") % (playerCount <= 4 ? 2 : 4)) + 1} / span 1`,
                gridRow: `${Math.floor(previewSeatOrder.indexOf("You") / (playerCount <= 4 ? 2 : 4)) + 1} / span 1`,
              } : undefined}>
                <div className="zone-head"><span className="player-avatar">Y</span><div><strong>You</strong><small>YOUR TABLE</small></div><span className="zone-points">{phase === "joining" ? bestString(connectedComponents(joiningBoards.You ?? placed)).reduce((sum, item) => sum + item.card.points, 0) : score} pts</span></div>
                <div className="placement-grid">
                  {Array.from({ length: 35 }, (_, cell) => {
                    const board = phase === "joining" ? (joiningBoards.You ?? placed) : placed;
                    const card = board.find((item) => item.cell === cell)?.card;
                    return <div key={cell} className={"placement-cell" + (card ? " occupied" : "") + (phase === "joining" && !card && joiningCardId ? " can-place" : "") + (selectedCard && !card && !locked && phase !== "joining" ? " can-place" : "")} onClick={() => phase === "joining" ? (card ? selectCardForJoin(cell, "You") : joiningCardId ? placeJoinAt("You", cell) : undefined) : card ? removePlaced(cell) : placeAt(cell)} role="button" tabIndex={0} aria-label={card ? (phase === "joining" ? "Select " + card.name + " from your field" : "Remove " + card.name) : "Place or move selected card"} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") phase === "joining" ? (card ? selectCardForJoin(cell, "You") : joiningCardId ? placeJoinAt("You", cell) : undefined) : card ? removePlaced(cell) : placeAt(cell); }}>
                      {card && <CardFace card={card} small selected={joiningCardId === card.id} />}
                      {!card && ((phase === "joining" && joiningCardId) || (selectedCard && !locked && phase !== "joining")) && <span className="cell-plus">+</span>}
                    </div>;
                  })}
                </div>
                
                <small className="zone-help">{phase === "joining" ? "" : locked ? "This field is locked." : "Select a card below, then choose a space. Click a placed card to return it to your hand."}</small>
              </div>
              {showAllOpponentBoards && <button type="button" className="see-all-opponents" onClick={() => setShowAllOpponentBoards(false)}>Back to Building Phase</button>}
            </div>
            {phase === "building" && !showAllOpponentBoards && <div className="table-decks"><button type="button" className="table-deck-button prize-deck" onClick={() => { setPrizePileViewer(null); setTrashPileViewer(false); setDeckViewerCards(shuffle(deck)); setDeckViewer(true); }} aria-label={"Open deck, " + deck.length + " cards remaining"}><img src="https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/tarot%20deck.png" alt="" /><span>DECK</span><small>{deck.length} cards</small></button><button type="button" className="table-deck-button trash-deck" onClick={() => { setPrizePileViewer(null); setDeckViewer(false); setTrashPileViewer(true); }} aria-label={"Open trash pile, " + trashPile.length + " cards"}><img src="https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/tarot%20deck.png" alt="" /><span>TRASH PILE</span><small>{trashPile.length} cards</small></button></div>}
          {phase === "building" && !showAllOpponentBoards && <>
            <section className="game-activity building-activity card-information-panel" style={{position:"absolute",top:87,right:47,width:282,height:407,maxHeight:"none",transform:"none"}} aria-live="polite" aria-label="Card information">{selectedInfoCard ? <div className={"card-information-details" + (cardInfoVisible ? " is-visible" : "")}><strong className="card-information-title">{displayCardTitle(selectedInfoCard.name)}</strong><div className="card-information-overview"><div className="card-info-card-wrap"><CardFace card={selectedInfoCard} small />{cardInfoSymbols[normalizeCardName(selectedInfoCard.name)] && <span className="card-info-symbol" style={{right:-166,bottom:-176,fontSize:13,transform:`translate(${cardInfoSymbolX}px, ${cardInfoSymbolY}px)`}} aria-hidden="true">{cardInfoSymbols[normalizeCardName(selectedInfoCard.name)]}</span>}</div><p>{riderWaiteDescription(selectedInfoCard)}</p></div>{selectedInfoCard.name === "Judgement" || selectedInfoCard.name === "The Hanged Man" ? <><strong className="card-connections-heading" style={{marginTop:12,marginBottom:12}}>WILD CARD</strong><p className="wild-card-information">{selectedInfoCard.name === "Judgement" ? "If rejected from joining an alliance, the holder can enact this card to force the alliance." : "After a round has finished and prize cards are about to be distributed to the winners, the holder can enact this card to exclude one person from collecting prizes. Their prizes instead go to the trash pile."}</p></> : <><strong className="card-connections-heading" style={{marginTop:12,marginBottom:12}}>CARD CONNECTIONS</strong><ul className="card-connections-list" style={{gap:4}}>{formatCardConnections(selectedInfoCard).map((name) => <li key={name}>{name}</li>)}</ul></>}</div> : null}<div className="card-information-footer-position"><div className="card-information-divider" style={{display:selectedInfoCard ? "block" : "none",transform:`translateY(${25 + cardInfoFooterOffset}px)`}} /><p className={"card-placement-error" + (invalidPlacementMessage ? " is-visible" : "")} style={{transform:`translateY(${20 + cardInfoMessageOffset}px)`}} role="status">{invalidPlacementMessage ?? ""}</p></div></section>
            <button type="button" className="preview-boards-bubble" style={{position:"absolute",right:227,bottom:38,width:112}} onClick={() => setShowAllOpponentBoards(true)}><span className="preview-boards-mini">{previewSeatOrder.slice(0,4).map((id) => id === "You" ? ({ id: "You", name: "You", field: placed }) : (() => { const player = aiPlayers.find((item) => item.id === id)!; return { id: player.id, name: player.name, field: visibleAIField(player) }; })()).map(({ id, name, field }) => <span className="preview-mini-board" key={id}><b>{name}</b><i>{Array.from({ length: 12 }, (_, cell) => <em key={cell}>{field.some((item) => item.cell === cell) ? "✦" : ""}</em>)}</i></span>)}</span><strong>PREVIEW BOARDS</strong></button>
          </>}
          </section>

          <div className="hand-activity-layout">
          <section className="hand-panel">
            <div className="hand-heading"><div><span className="panel-kicker">YOUR HAND ({hand.length})</span></div></div>
            {hand.length ? <div className="hand-cards">{sortedHand.map((card) => <CardFace key={card.id} card={card} draggable={true} dragging={draggedHandCardId === card.id} cardRef={(node) => { if (node) handCardNodesRef.current.set(card.id, node); else handCardNodesRef.current.delete(card.id); }} onPointerDown={(event) => { if (locked || phase !== "building" || event.button !== 0) return; event.preventDefault(); dragMovedRef.current = false; dragStartRef.current = { x: event.clientX, y: event.clientY }; setDraggedHandCardId(card.id); setDragPointer({ x: event.clientX, y: event.clientY }); }} onClick={() => { if (!locked && !dragMovedRef.current) { playGameSound("card"); setSelected(card.id === selected ? null : card.id); setCardInfoVisible(false); if (cardInfoTimerRef.current) clearTimeout(cardInfoTimerRef.current); cardInfoTimerRef.current = setTimeout(() => { setSelectedInfoCard(card); cardInfoTimerRef.current = setTimeout(() => setCardInfoVisible(true), 20); }, 300); announce(card.id === selected ? "Card deselected." : card.name + " selected. Choose a space on your field."); } dragMovedRef.current = false; }} selected={selected === card.id} />)}{draggedHandCardId && dragPointer && hand.some((card) => card.id === draggedHandCardId) && <div className="hand-drag-ghost" style={{ left: dragPointer.x, top: dragPointer.y }}><CardFace card={hand.find((card) => card.id === draggedHandCardId)!} /></div>}</div> : <div className="empty-hand">{started ? "Your hand is empty. You have placed all your cards." : "Your cards will appear here when the round begins."}</div>}
            {phase === "joining" && <p className="game-notice alliance-rearrangement-instructions" role="status">Alliance rearrangement: click a card already on either member's field to select it, then click an empty space on either field to move it. Only cards already on the fields can be moved here; cards in your hand stay in your hand. Finish when the layout is ready.</p>}
            {phase !== "building" && phase !== "asking" && phase !== "joining" && <p className="game-notice" role="status">{notice}</p>}

            {phase === "results" && <div className="round-results">
              <strong>Round prize distribution</strong>
              {winningTeam.length > 0 && <p>Winning player/team: {winningTeam.join(" + ")}</p>}
              <div>{Object.entries(roundPrizeCards).map(([name, cards]) => <span key={name}>{name}: {cards.length} cards · {roundAward[name] ?? 0} points</span>)}</div>
              <p>{trashPile.length} cards currently in the trash pile. The winning team received all eligible cards from every player’s board, including unconnected cards and additional strings.</p>
              {excludedPlayer && <p>{excludedPlayer} received no prize cards. Their share went to the trash.</p>}
            </div>}
            
          </section>
          </div>
        </div>
      </section>

      {showRules && <div className="game-modal-backdrop rules-backdrop"><section className="game-modal rules-modal" role="dialog" aria-modal="true" aria-labelledby="tarot-rules-title"><div className="rules-text"><h2 id="tarot-rules-title">GAMEPLAY</h2><ol><li>Seven cards are dealt to each player at the start of each round, except for the first round when nine cards are dealt.</li><li>Each player places cards on their grid to form connections. Connections are formed either vertically or horizontally.</li><li>Once everyone has placed their desired cards on their grids or the timer runs out, players can now connect their cards with one another to form teams. Players must follow a turn order when asking another player or team to form an alliance. Each player can choose to form a team or remain alone.</li><li>The person or team who has the string of cards with the highest points wins the round.</li><li>Grids are cleared, and all cards from the grids are shuffled and distributed to the winners as prize cards.</li><li>Rounds continue until only one person has cards left in their hand, at which point the game is over.</li><li>At the end of the game, each player counts the number of points in their prize pile. The person with the highest number of points is declared the winner.</li></ol><h2>CARD CONNECTIONS</h2><ol><li>Numerically, cards are grouped by II, III, IV, versus V, VI, VII, versus VIII, IX, X.</li><li>Suits are grouped by Swords &amp; Wands versus Cups &amp; Pentacles, e.g., the Knight of Swords can connect with the Knight of Wands.</li><li>Any card that is a II, III, or IV of Swords or Wands can be matched with any other card that is a II, III, or IV of Swords or Wands.</li><li>The Major Arcana cards are grouped by sign and planet. Any card that represents a planet will connect with a sign that belongs to the same planet and vice versa.</li><li>Any card that represents a sign will connect to a card that represents its own sign or its sister sign, e.g., Libra cards will match with Aries cards.</li></ol><h2>WILD CARDS</h2><ul><li><strong>The Fool:</strong> The Fool cannot connect to more than two cards, but can connect any two cards.</li><li><strong>The Hanged Man:</strong> After a round has finished and prize cards are about to be distributed to the winners, the holder can enact this card to exclude one person from collecting prizes. Their prizes instead go to the trash pile.</li><li><strong>The Last Judgement:</strong> If rejected from joining an alliance, the holder can enact this card to force the alliance.</li></ul><h2>RULES</h2><ol><li>Aces and Pages can connect to any card of the same suit.</li><li>You cannot put the Hanged Man or The Last Judgement cards on your grid unless they are the only cards in your hand.</li><li>Cards can connect with up to four other cards, one for each side of the card; except for The Fool, which can only connect two cards.</li><li>Aces, Pages, and cards that represent planets cannot connect with themselves.</li><li>Cards can be arranged in any way on a grid, but only the string of cards with the highest points counts towards the player or team’s final score for each round. Unconnected cards and strings with lower points value are not counted towards the player or team’s final score.</li><li>If a player has already formed an alliance by the time their turn comes around, any decision to form further alliances must be approved by a majority vote of the team members.</li><li>If two or more players have the same amount of points at the end of a round, the round ends in a tie and all prize cards go to the trash pile.</li><li>Prize cards are dealt to winners in turn order until they run out.</li></ol><h2>CARD POINTS</h2><div className="rules-points-list"><div><span>MAJOR ARCANA</span><strong>8 points</strong></div><div><span>ROYALS</span><strong>5 points</strong></div><div><span>ACES</span><strong>5 points</strong></div><div><span>PAGES</span><strong>2 points</strong></div><div><span>NUMERALS</span><strong>1 point</strong></div><div><span>WILD CARDS</span><strong>0 points</strong></div></div></div><button className="gold-button" onClick={() => setShowRules(false)}>Close</button></section></div>}
      {onlineEntryOpen && <div className="game-modal-backdrop online-entry-backdrop"><section className="game-modal online-entry-modal" role="dialog" aria-modal="true" aria-labelledby="online-entry-title"><h2 id="online-entry-title">PLAY ONLINE</h2>{!onlineCreateOpen && !onlineJoinOpen ? <div className="online-entry-actions"><button className="gold-button" onClick={() => setOnlineJoinOpen(true)}>JOIN ROOM</button><button className="gold-button" onClick={() => setOnlineCreateOpen(true)}>CREATE ROOM</button></div> : onlineJoinOpen ? <div className="online-create-form"><label className="setup-label" htmlFor="online-join-username">Create your username</label><input id="online-join-username" maxLength={12} value={onlineUsername} onChange={(event) => { setOnlineUsername(event.target.value); setOnlineUsernameError(""); }} placeholder="Enter your name" autoComplete="nickname" />{onlineUsernameError && <p className="online-form-error" role="alert">{onlineUsernameError}</p>}<button className="gold-button" onClick={handleJoinOnlineLobby} disabled={onlineJoinBusy}>{onlineJoinBusy ? "PLEASE WAIT…" : "ENTER LOBBY"}</button></div> : <div className="online-create-form"><label className="setup-label" htmlFor="online-username">Username</label><input id="online-username" maxLength={12} value={onlineUsername} onChange={(event) => { setOnlineUsername(event.target.value); setOnlineUsernameError(""); }} placeholder="Enter your name" autoComplete="nickname" />{onlineUsernameError && <p className="online-form-error" role="alert">{onlineUsernameError}</p>}<label className="setup-label" htmlFor="online-player-count">Number of players</label><select id="online-player-count" value={onlinePlayerCount} onChange={(event) => setOnlinePlayerCount(Number(event.target.value))}>{[3,4,5,6,7,8].map((count) => <option key={count} value={count}>{count} players</option>)}</select><label className="setup-label" htmlFor="online-timer">Timer</label><select id="online-timer" value={onlineTimerMinutes} onChange={(event) => setOnlineTimerMinutes(Number(event.target.value))}>{[1,2,3,4,5].map((minutes) => <option key={minutes} value={minutes}>{minutes} minute{minutes===1?"":"s"}</option>)}</select><label className="setup-label" htmlFor="online-decks">Number of decks</label><select id="online-decks" value={onlineDeckCount} onChange={(event) => setOnlineDeckCount(Number(event.target.value))}>{[1,2,3,4].map((count) => <option key={count} value={count}>{count} {count===1?"deck":"decks"}</option>)}</select><button className="gold-button" onClick={handleCreateOnlineRoom} disabled={onlineCreateBusy}>{onlineCreateBusy ? "CREATING ROOM…" : "CREATE ROOM"}</button></div>}<button className="quiet-button" onClick={() => { setOnlineEntryOpen(false); setOnlineCreateOpen(false); setOnlineJoinOpen(false); setOnlineUsernameError(""); }}>Cancel</button></section></div>}{showResetConfirm && <div className="game-modal-backdrop reset-confirm-backdrop"><section className="game-modal reset-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="reset-confirm-title"><h2 id="reset-confirm-title">Are you sure you want to reset the game?</h2><div className="reset-confirm-actions"><button className="gold-button" onClick={resetGame}>YES</button><button className="quiet-button" onClick={() => setShowResetConfirm(false)}>NO</button></div></section></div>}

      {(allianceNotice || phase === "ai-invite" || phase === "judgement" || phase === "hanged" || phase === "exclude" || phase === "ask-rejected" || phase === "ask-feedback" || (phase === "results" && !roundResultsMinimized) || phase === "gameover" || prizePileViewer || trashPileViewer || deckViewer) && <div className="game-modal-backdrop">
        <section className={"game-modal" + (phase === "results" && !prizePileViewer && !trashPileViewer && !deckViewer ? " round-results-dialog" : "")} role="dialog" aria-modal="true">
          {allianceNotice && <div className="alliance-formed-notice">
            <p className="panel-kicker">ALLIANCE FORMED</p>
            <h2>{allianceNotice.members.join(" + ")}</h2>
            <p>The alliance has formed successfully. Their strongest legal connected string is worth {allianceNotice.score} points.</p>
            <button className="gold-button" onClick={() => setAllianceNotice(null)}>Continue</button>
          </div>}
          {!allianceNotice && phase === "gameover" && !prizePileViewer && !trashPileViewer && !deckViewer && <>
            <p className="panel-kicker">GAME COMPLETE</p>
            <div className="game-winner-announcement">
              <span className="game-winner-sparkle" aria-hidden="true">✦</span>
              <h2>{gameWinner === "You" ? "You Won!" : gameWinner?.startsWith("Tie:") ? "It's a Tie!" : gameWinner + " wins!"}</h2>
              <span className="game-winner-sparkle" aria-hidden="true">✦</span>
            </div>
            {gameWinner?.startsWith("Tie:") && <p>{gameWinner.replace("Tie: ", "")}</p>}
            <div className="round-results-modal-list">
              {["You", ...aiPlayers.map((player) => player.name)]
                .map((name) => ({
                  name,
                  cards: (prizePiles[name] ?? []).length,
                  points: (prizePiles[name] ?? []).reduce((sum, card) => sum + card.points, 0),
                }))
                .sort((a, b) => b.points - a.points || b.cards - a.cards)
                .map((entry, index) => (
                  <div key={entry.name}><span>{index + 1}. {entry.name}</span><strong>{entry.cards} cards · {entry.points} points</strong></div>
                ))}
            </div>
            <button className="gold-button" onClick={() => startRound(1)}>Start a new game</button>
          </>}
          {phase === "results" && !prizePileViewer && !trashPileViewer && <>
            <div className="round-results-modal-heading"><p className="panel-kicker">ROUND COMPLETE</p><button className="quiet-button round-minimize-button" onClick={() => setRoundResultsMinimized(true)} aria-label="Minimize round results" title="Minimize">—</button></div>
            <h2>{winningTeam.length ? winningTeam.join(" + ") + " won the round" : roundTieSummary ? "Game tie" : "No winning team"}</h2>
            <p>{winningTeam.length
              ? "Prize cards have been distributed among the winning team:"
              : roundTieSummary
                ? roundTieSummary + ". No prize cards were awarded this round."
                : "No team scored any points. No prize cards were awarded this round."}</p>
            <div className="round-results-modal-list">
              {["You", ...aiPlayers.map((player) => player.name)].map((name) => (
                <div key={name}><span>{name}</span><strong>{roundPrizeCards[name]?.length ?? 0} cards · {roundAward[name] ?? 0} points</strong></div>
              ))}
            </div>
            <p>{trashPile.length} cards in the trash pile. The playing fields remain visible so you can inspect every card before continuing.</p>
              {excludedPlayer && hangedBy && <p>{hangedBy} used The Hanged Man against {excludedPlayer === "You" ? "you" : excludedPlayer}. {excludedPlayer === "You" ? "You collected no prize points this round." : excludedPlayer + " collected no prize points this round."} Their share went to the trash.</p>}
            {excludedPlayer && !hangedBy && <p>{excludedPlayer} was excluded by The Hanged Man; their share went to the trash.</p>}
            <button className="gold-button" onClick={() => !gameEnding && (deck.length > 0 || hasPlayableCards(hand) || aiPlayers.some((player) => hasPlayableCards(player.hand))) ? startRound(round + 1) : finishGame()}>
              {!gameEnding && (deck.length > 0 || hasPlayableCards(hand) || aiPlayers.some((player) => hasPlayableCards(player.hand))) ? "Continue playing" : "Finish game and reveal winner"}
            </button>
          </>}
          {deckViewer && <>
            <p className="panel-kicker">DECK</p><h2>Cards remaining</h2>
            <p>{deck.length} cards remaining in the deck</p>
            <div className="prize-pile-gallery">{deckViewerCards.map((card, index) => <div key={card.id + "-deck-" + index}><CardFace card={card} onClick={() => showCardInfo(card)} /><small>{card.name} · {card.points} pts</small></div>)}</div>
            <button className="quiet-button" onClick={() => { setDeckViewer(false); setDeckViewerCards([]); }}>Close deck</button>
          </>}
          {trashPileViewer && <>
            <p className="panel-kicker">TRASH PILE</p><h2>Discarded cards</h2>
            <p>{trashPile.length} cards · {trashPile.reduce((sum, card) => sum + card.points, 0)} points</p>
            <div className="prize-pile-gallery">{trashPile.map((card, index) => <div key={card.id + "-trash-" + index}><CardFace card={card} onClick={() => showCardInfo(card)} /><small>{card.name} · {card.points} pts</small></div>)}</div>
            <button className="quiet-button" onClick={() => setTrashPileViewer(false)}>Close trash pile</button>
          </>}
          {prizePileViewer && <>
            <p className="panel-kicker">PRIZE PILE</p><h2>{prizePileViewer}</h2>
            <p>{(prizePiles[prizePileViewer] ?? []).length} cards · {(prizePiles[prizePileViewer] ?? []).reduce((sum, card) => sum + card.points, 0)} points</p>
            <div className="prize-pile-gallery">{(prizePiles[prizePileViewer] ?? []).map((card, index) => <div key={card.id + "-" + index}><CardFace card={card} /><small>{card.name} · {card.points} pts</small></div>)}</div>
            <button className="quiet-button" onClick={() => setPrizePileViewer(null)}>Close prize pile</button>
          </>}
          {phase === "ask-feedback" && askFeedback && <>
            <p className="panel-kicker">ALLIANCE REQUEST RESULT</p>
            <h2>{askFeedback.title}</h2>
            <p className="alliance-feedback-copy">{askFeedback.message}</p>
            {askFeedback.votes && <div className="alliance-vote-list">
              {askFeedback.votes.map((vote) => <div className="alliance-vote-card" key={vote.label}>
                <span>{vote.label}</span>
                <strong>{vote.yes} / {vote.total}</strong>
                <small>{vote.required} votes required</small>
              </div>)}
            </div>}
            <button className="gold-button" onClick={continueAfterAskFeedback}>Continue</button>
          </>}
          {phase === "ask-rejected" && rejectedBy && <>
            <p className="panel-kicker">REQUEST DECLINED</p>
            <h2>{rejectedBy} rejected your request to join</h2>
            <p>{judgementTarget
              ? "You still hold The Last Judgement. Would you like to use it?"
              : "Your asking turn is complete."}</p>
            {judgementTarget
              ? <div className="modal-actions"><button className="quiet-button" onClick={() => {
                  useJudgement(false)}}>No</button><button className="gold-button" onClick={() => {
                  useJudgement(true)}}>Use The Last Judgement</button></div>
              : <button className="gold-button" onClick={() => {
                  setRejectedBy(null);
                  startAIAsking();
                }}>Next Turn</button>}
          </>}
          {phase === "ai-invite" && pendingInvite && <>
            <p className="panel-kicker">{pendingInvite.requestTeam ? "TEAM ALLIANCE VOTE" : "INVITATION TO JOIN"}</p><h2>{pendingInvite.requestTeam ? pendingInvite.from + " proposes joining " + (pendingInvite.targetTeam ?? []).join(" + ") : pendingInvite.from + " asks you to join"}</h2>
            <p>{pendingInvite.requestTeam
              ? "Your alliance is considering joining " + (pendingInvite.targetTeam ?? [pendingInvite.to]).join(" + ") + ". Your vote counts toward the majority of the " + (pendingInvite.humanTeam === "request" ? "requesting" : "target") + " team. A tie means rejection."
              : "Would you like to connect your string with " + pendingInvite.from + "'s? You can accept or reject."}</p>
            <div className="modal-actions"><button className="quiet-button" onClick={() => respondToAIInvite(false)}>{pendingInvite.requestTeam ? "Vote Reject" : "Reject"}</button><button className="gold-button" onClick={() => respondToAIInvite(true)}>{pendingInvite.requestTeam ? "Vote Accept" : "Accept"}</button></div>
          </>}
          {phase === "hanged" && <>
            <p className="panel-kicker">SPECIAL CARD</p><h2>Use Hanged Man?</h2>
            <p>Choose whether to prevent one member of the winning team from receiving prize cards this round.</p>
            <div className="modal-actions"><button className="quiet-button" onClick={() => { announce("You chose not to play The Hanged Man. The card remains in your hand, and all winning teammates remain eligible for prize cards."); resolvePrize(null); }}>No</button><button className="gold-button" onClick={() => {
              const eligibleTargets = teamNames.filter((name) => name !== "You");
              if (eligibleTargets.length === 1) {
                chooseHangedTarget(eligibleTargets[0]);
              } else if (eligibleTargets.length > 1) {
                setPhase("exclude");
              } else {
                setHand((cards) => cards.filter((card) => card.name !== "The Hanged Man"));
                announce("There are no other eligible winners to target with The Hanged Man.");
                resolvePrize(null, teamNames);
              }
            }}>Yes</button></div>
          </>}
          {phase === "exclude" && <>
            <p className="panel-kicker">THE HANGED MAN</p><h2>Choose a player to exclude</h2>
            <p>The selected winning player will receive no prize cards. Their share goes to the trash.</p>
            <div className="exclude-options">{teamNames.filter((name) => name !== "You").map((name) => <button key={name} className="ask-button" onClick={() => chooseHangedTarget(name)}>{name}</button>)}</div>
          </>}
        </section>
      </div>}
      {phase === "results" && roundResultsMinimized && <button className="round-results-restore" onClick={() => setRoundResultsMinimized(false)}>Round complete · View results</button>}
      <footer className="tarot-footer"><span>ASTROLOGY TODAY</span><span>TAROCCHI · EARLY PLAYABLE BUILD</span></footer>
    </main>
  );
}