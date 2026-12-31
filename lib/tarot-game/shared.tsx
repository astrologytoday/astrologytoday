import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

export type CardKind = "PC" | "SC" | "EC" | "WC";
export type TarotCardData = {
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

export const signData = [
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

export const majors = [
  ["The Emperor", "Aries"], ["The Hierophant", "Taurus"], ["The Lovers", "Gemini"],
  ["The Chariot", "Cancer"], ["Strength", "Leo"], ["The Hermit", "Virgo"],
  ["Justice", "Libra"], ["Death", "Scorpio"], ["Temperance", "Sagittarius"],
  ["The Devil", "Capricorn"], ["The Star", "Aquarius"], ["The Moon", "Pisces"],
] as const;

export const planetCards = [
  ["The Magician", "Mercury", "☿"], ["The High Priestess", "Moon", "☽"],
  ["The Empress", "Venus", "♀"], ["Wheel of Fortune", "Jupiter", "♃"],
  ["The Tower", "Mars", "♂"], ["The Sun", "Sun", "☉"], ["The World", "Saturn", "♄"],
] as const;

export const suits = [
  { name: "Pentacles", element: "Earth", glyph: "♦", signs: ["Capricorn", "Taurus", "Virgo"], decans: ["Jupiter", "Mars", "Sun", "Mercury", "Moon", "Saturn", "Sun", "Venus", "Mercury"], court: ["Virgo", "Taurus", "Capricorn"] },
  { name: "Cups", element: "Water", glyph: "♥", signs: ["Cancer", "Scorpio", "Pisces"], decans: ["Venus", "Mercury", "Moon", "Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars"], court: ["Pisces", "Scorpio", "Cancer"] },
  { name: "Wands", element: "Fire", glyph: "♣", signs: ["Aries", "Leo", "Sagittarius"], decans: ["Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars", "Mercury", "Moon", "Saturn"], court: ["Sagittarius", "Leo", "Aries"] },
  { name: "Swords", element: "Air", glyph: "♠", signs: ["Libra", "Aquarius", "Gemini"], decans: ["Moon", "Saturn", "Jupiter", "Venus", "Mercury", "Moon", "Jupiter", "Mars", "Sun"], court: ["Gemini", "Aquarius", "Libra"] },
];

export const signGlyph = (name?: string) => signData.find((s) => s[0] === name)?.[1] ?? "✦";
export const signElement = (name?: string) => signData.find((s) => s[0] === name)?.[2];
export const signModality = (name?: string) => signData.find((s) => s[0] === name)?.[3];
export const signRuler = (name?: string) => signData.find((s) => s[0] === name)?.[4];
export const sisterSigns: Record<string, string> = {
  Aries: "Libra", Taurus: "Scorpio", Gemini: "Sagittarius", Cancer: "Capricorn",
  Leo: "Aquarius", Virgo: "Pisces", Libra: "Aries", Scorpio: "Taurus",
  Sagittarius: "Gemini", Capricorn: "Cancer", Aquarius: "Leo", Pisces: "Virgo",
};

export function buildSingleDeck(): TarotCardData[] {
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

export function sortHand(cards: TarotCardData[]): TarotCardData[] {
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

export function sortNewlyDealtCards(cards: TarotCardData[]): TarotCardData[] {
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

export function buildDeck(deckCount = 1): TarotCardData[] {
  return Array.from({ length: deckCount }, (_, deckIndex) =>
    buildSingleDeck().map((card) => ({
      ...card,
      id: deckIndex === 0 ? card.id : `${card.id} [Deck ${deckIndex + 1}]`,
    }))
  ).flat();
}

export function hasPlayableCards(cards: TarotCardData[]): boolean {
  // The Fool can still be played. Judgement and The Hanged Man are special-effect cards,
  // so neither one keeps an exhausted-deck game alive.
  return cards.some((card) => card.name !== "The Hanged Man" && card.name !== "Judgement");
}

export function shuffle<T,>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const inconjunctiveSigns: Record<string, string[]> = {
  Aries: ["Virgo", "Scorpio"], Taurus: ["Libra", "Sagittarius"],
  Gemini: ["Scorpio", "Capricorn"], Cancer: ["Sagittarius", "Aquarius"],
  Leo: ["Capricorn", "Pisces"], Virgo: ["Aries", "Aquarius"],
  Libra: ["Pisces", "Taurus"], Scorpio: ["Aries", "Gemini"],
  Sagittarius: ["Taurus", "Cancer"], Capricorn: ["Gemini", "Leo"],
  Aquarius: ["Cancer", "Virgo"], Pisces: ["Libra", "Leo"],
};

export function majorSignAllowsConnection(major: TarotCardData, other: TarotCardData): boolean {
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

export function canConnect(a: TarotCardData, b: TarotCardData): boolean {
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

export function formatCardConnections(card: TarotCardData): string[] {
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

export function displayCardTitle(name: string): string {
  const roman: Record<string, string> = { "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI", "7": "VII", "8": "VIII", "9": "IX", "10": "X" };
  return name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, number: string) => roman[number] + " OF ").toUpperCase();
}

export const cardInfoSymbols: Record<string, string> = {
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

export function normalizeCardName(name: string): string {
  const rankWords: Record<string, string> = { "2":"Two", "3":"Three", "4":"Four", "5":"Five", "6":"Six", "7":"Seven", "8":"Eight", "9":"Nine", "10":"Ten" };
  return name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, rank: string) => rankWords[rank] + " of ");
}

export function riderWaiteDescription(card: TarotCardData): string {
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
    "Knight of Wands": "Departure, flight, emigration, absence. Change of residence. Alternatively, alienation, division, and discord. Intimacy, lively debate, serious matters.",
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

export function CardFace({ card, small = false, onClick, selected = false, draggable = false, dragging = false, onPointerDown, cardRef }: { card: TarotCardData; small?: boolean; onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void; selected?: boolean; draggable?: boolean; dragging?: boolean; onPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void; cardRef?: (node: HTMLButtonElement | null) => void }) {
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
    <button type="button" draggable={false} className={"tarot-card" + (small ? " tarot-card-small" : "") + (selected ? " is-selected" : "") + (dragging ? " is-dragging" : "") + (draggable ? " is-draggable" : "")} onClick={(event) => onClick?.(event)} onPointerDown={onPointerDown} ref={cardRef} aria-label={card.name}>
      <span className="tarot-card-inner">
        <img className="tarot-card-image" src={imageUrl} alt={card.name} loading="lazy" />
        
      </span>
    </button>
  );
}
