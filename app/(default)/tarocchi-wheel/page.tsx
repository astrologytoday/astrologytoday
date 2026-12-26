"use client";

import { useEffect, useState } from "react";
import "./tarocchi-wheel.css";

const wheelImages = [
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/Tarocchi%20Wheel.png", alt: "Tarocchi astrological wheel without highlighted signs" },
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/%E2%99%8B%EF%B8%8E%20%E2%99%91%EF%B8%8E%20.png", alt: "Cancer and Capricorn highlighted on the astrological wheel" },
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/%E2%99%90%EF%B8%8E%20%E2%99%8A%EF%B8%8E%20.png", alt: "Sagittarius and Gemini highlighted on the astrological wheel" },
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/%E2%99%8F%EF%B8%8E%20%E2%99%89%EF%B8%8E.png", alt: "Scorpio and Taurus highlighted on the astrological wheel" },
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/%E2%99%88%EF%B8%8E%20%E2%99%8E%EF%B8%8E%20.png", alt: "Aries and Libra highlighted on the astrological wheel" },
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/%E2%99%93%EF%B8%8E%20%E2%99%8D%EF%B8%8E%20.png", alt: "Pisces and Virgo highlighted on the astrological wheel" },
  { src: "https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/%E2%99%8C%EF%B8%8E%20%E2%99%92%EF%B8%8E%20.png", alt: "Leo and Aquarius highlighted on the astrological wheel" },
];

const signData = [
  { sign: "Aries", major: "The Emperor", element: "Fire", modality: "Cardinal", ruler: "Mars", sister: "Libra" },
  { sign: "Taurus", major: "The Hierophant", element: "Earth", modality: "Fixed", ruler: "Venus", sister: "Scorpio" },
  { sign: "Gemini", major: "The Lovers", element: "Air", modality: "Mutable", ruler: "Mercury", sister: "Sagittarius" },
  { sign: "Cancer", major: "The Chariot", element: "Water", modality: "Cardinal", ruler: "Moon", sister: "Capricorn" },
  { sign: "Leo", major: "Strength", element: "Fire", modality: "Fixed", ruler: "Sun", sister: "Aquarius" },
  { sign: "Virgo", major: "The Hermit", element: "Earth", modality: "Mutable", ruler: "Mercury", sister: "Pisces" },
  { sign: "Libra", major: "Justice", element: "Air", modality: "Cardinal", ruler: "Venus", sister: "Aries" },
  { sign: "Scorpio", major: "Death", element: "Water", modality: "Fixed", ruler: "Mars", sister: "Taurus" },
  { sign: "Sagittarius", major: "Temperance", element: "Fire", modality: "Mutable", ruler: "Jupiter", sister: "Gemini" },
  { sign: "Capricorn", major: "The Devil", element: "Earth", modality: "Cardinal", ruler: "Saturn", sister: "Cancer" },
  { sign: "Aquarius", major: "The Star", element: "Air", modality: "Fixed", ruler: "Saturn", sister: "Leo" },
  { sign: "Pisces", major: "The Moon", element: "Water", modality: "Mutable", ruler: "Jupiter", sister: "Virgo" },
] as const;

const royalBySign: Record<string, string> = {
  Aries: "King of Wands", Taurus: "Queen of Pentacles", Gemini: "Knight of Swords",
  Cancer: "King of Cups", Leo: "Queen of Wands", Virgo: "Knight of Pentacles",
  Libra: "King of Swords", Scorpio: "Queen of Cups", Sagittarius: "Knight of Wands",
  Capricorn: "King of Pentacles", Aquarius: "Queen of Swords", Pisces: "Knight of Cups",
};

const suitData = [
  { suit: "Wands", element: "Fire", signs: ["Aries", "Leo", "Sagittarius"], decans: ["Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars", "Mercury", "Moon", "Saturn"] },
  { suit: "Swords", element: "Air", signs: ["Libra", "Aquarius", "Gemini"], decans: ["Moon", "Saturn", "Jupiter", "Venus", "Mercury", "Moon", "Jupiter", "Mars", "Sun"] },
  { suit: "Cups", element: "Water", signs: ["Cancer", "Scorpio", "Pisces"], decans: ["Venus", "Mercury", "Moon", "Mars", "Sun", "Venus", "Saturn", "Jupiter", "Mars"] },
  { suit: "Pentacles", element: "Earth", signs: ["Capricorn", "Taurus", "Virgo"], decans: ["Jupiter", "Mars", "Sun", "Mercury", "Moon", "Saturn", "Sun", "Venus", "Mercury"] },
] as const;

const planetSections = [
  { planet: "SUN", major: "The Sun", cards: ["Strength", "Queen of Wands", "V of Wands", "VI of Wands", "VII of Wands", "IV of Pentacles", "VI of Cups", "VIII of Pentacles", "X of Swords", "III of Wands"] },
  { planet: "VENUS", major: "The Empress", cards: ["Justice", "King of Swords", "II of Swords", "III of Swords", "IV of Swords", "The Hierophant", "Queen of Pentacles", "V of Pentacles", "VI of Pentacles", "VII of Pentacles", "VII of Cups", "IX of Pentacles", "II of Cups", "IV of Wands", "V of Swords"] },
  { planet: "MERCURY", major: "The Magician", cards: ["The Hermit", "Knight of Pentacles", "VIII of Pentacles", "IX of Pentacles", "X of Pentacles", "The Lovers", "Knight of Swords", "VIII of Swords", "IX of Swords", "X of Swords", "VIII of Wands", "III of Cups", "V of Pentacles", "VI of Swords"] },
  { planet: "MOON", major: "The High Priestess", cards: ["The Chariot", "King of Cups", "II of Cups", "III of Cups", "IV of Cups", "IX of Wands", "II of Swords", "VI of Pentacles", "VII of Swords"] },
  { planet: "SATURN", major: "The World", cards: ["The Devil", "King of Pentacles", "II of Pentacles", "III of Pentacles", "IV of Pentacles", "The Star", "Queen of Swords", "V of Swords", "VI of Swords", "VII of Swords", "X of Wands", "III of Swords", "V of Wands", "VII of Pentacles", "VIII of Cups"] },
  { planet: "JUPITER", major: "Wheel of Fortune", cards: ["Temperance", "Knight of Wands", "VIII of Wands", "IX of Wands", "X of Wands", "The Moon", "Knight of Cups", "VIII of Cups", "IX of Cups", "X of Cups", "II of Pentacles", "IV of Swords", "VI of Wands", "VIII of Swords"] },
  { planet: "MARS", major: "The Tower", cards: ["The Emperor", "King of Wands", "II of Wands", "III of Wands", "IV of Wands", "Death", "Queen of Cups", "V of Cups", "VI of Cups", "VII of Cups", "III of Pentacles", "VII of Wands", "IX of Swords", "X of Cups"] },
];

const sisterSets = [
  { sign: "CANCER", cards: ["The Chariot", "King of Cups", "II of Cups", "III of Cups", "IV of Cups"] },
  { sign: "CAPRICORN", cards: ["The Devil", "King of Pentacles", "II of Pentacles", "III of Pentacles", "IV of Pentacles"] },
  { sign: "LIBRA", cards: ["Justice", "King of Swords", "II of Swords", "III of Swords", "IV of Swords"] },
  { sign: "ARIES", cards: ["The Emperor", "King of Wands", "II of Wands", "III of Wands", "IV of Wands"] },
  { sign: "SCORPIO", cards: ["Death", "Queen of Cups", "V of Cups", "VI of Cups", "VII of Cups"] },
  { sign: "TAURUS", cards: ["The Hierophant", "Queen of Pentacles", "V of Pentacles", "VI of Pentacles", "VII of Pentacles"] },
  { sign: "AQUARIUS", cards: ["The Star", "Queen of Swords", "V of Swords", "VI of Swords", "VII of Swords"] },
  { sign: "LEO", cards: ["Strength", "Queen of Wands", "V of Wands", "VI of Wands", "VII of Wands"] },
  { sign: "PISCES", cards: ["The Moon", "Knight of Cups", "VIII of Cups", "IX of Cups", "X of Cups"] },
  { sign: "VIRGO", cards: ["The Hermit", "Knight of Pentacles", "VIII of Pentacles", "IX of Pentacles", "X of Pentacles"] },
  { sign: "GEMINI", cards: ["The Lovers", "Knight of Swords", "VIII of Swords", "IX of Swords", "X of Swords"] },
  { sign: "SAGITTARIUS", cards: ["Temperance", "Knight of Wands", "VIII of Wands", "IX of Wands", "X of Wands"] },
];

const signGlowPairs = [["Aries", "Libra"], ["Taurus", "Scorpio"], ["Gemini", "Sagittarius"], ["Cancer", "Capricorn"], ["Leo", "Aquarius"], ["Virgo", "Pisces"]];

const decanCardGroups = [
  { title: "EXAMPLE · SATURN", description: "Libra, Leo, Taurus and Sagittarius all have decans in Saturn, so all of these cards will connect with Saturn.", cards: ["The World", "III of Swords", "V of Wands", "VII of Pentacles", "X of Wands"] },
  { title: "EXAMPLE · THE EMPEROR", description: "If a decan shares the same element, has a harmonized element, or is directly to the left or right of a sign AND shares the planet of a Major Arcana sign card, then that decan can connect. For example, Fire and Air signs Leo and Gemini have decans in Mars which is the ruling planet of The Emperor (Aries), so these cards can connect. Pisces also has a Mars decan and is directly beside Aries in the Zodiac, so this card will also connect.", cards: ["The Emperor", "VII of Wands", "IX of Swords", "X of Cups"], excluded: "Scorpio and Capricorn have decans in Mars, but do not have the correct element nor are they directly beside Aries, so these cards cannot connect.", excludedCards: ["The Emperor", "V of Cups", "III of Pentacles"] },
];

function cardImageUrl(name: string) {
  const words: Record<string, string> = { II: "Two", III: "Three", IV: "Four", V: "Five", VI: "Six", VII: "Seven", VIII: "Eight", IX: "Nine", X: "Ten" };
  const artworkName = name.replace(/^(II|III|IV|V|VI|VII|VIII|IX|X) of /, (_, rank: string) => words[rank] + " of ");
  const commonsName = artworkName === "Ace of Pentacles" ? "One of Pentacles" : artworkName === "Ace of Swords" ? "One of Swords" : artworkName;
  return "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(commonsName + " (Rider-Waite Smith tarot deck).png") + "?width=500";
}

function displayCardName(name: string) {
  return name.replace(/^(II|III|IV|V|VI|VII|VIII|IX|X) of /, "$1 OF ").toUpperCase();
}

function CardImage({ name, size = "medium", glowing = false, large = false }: { name: string; size?: "medium" | "small"; glowing?: boolean; large?: boolean }) {
  return <figure className={"connection-card" + (size === "small" ? " connection-card-small" : "") + (large ? " connection-card-large" : "") + (glowing ? " connection-card-glowing" : "")}>
    <img src={cardImageUrl(name)} alt={name} loading="lazy" />
    <figcaption>{displayCardName(name)}</figcaption>
  </figure>;
}

function CardRow({ cards, size = "medium" }: { cards: string[]; size?: "medium" | "small" }) {
  return <div className="connection-card-row">{cards.map((name, index) => <CardImage key={name + "-" + index} name={name} size={size} />)}</div>;
}

function PlanetCardRow({ major, cards, symbol = "+", size = "medium" }: { major: string; cards: string[]; symbol?: string; size?: "medium" | "small" }) {
  return <div className="major-plus-row"><CardImage name={major} large /><span className="plus-symbol">{symbol}</span><CardRow cards={cards} size={size} /></div>;
}

function getMajorConnections(sign: string) {
  const major = signData.find((item) => item.sign === sign)!;
  const excluded: Record<string, string[]> = {
    Aries: ["Virgo", "Scorpio"], Taurus: ["Libra", "Sagittarius"], Gemini: ["Scorpio", "Capricorn"],
    Cancer: ["Sagittarius", "Aquarius"], Leo: ["Capricorn", "Pisces"], Virgo: ["Aries", "Aquarius"],
    Libra: ["Pisces", "Taurus"], Scorpio: ["Aries", "Gemini"], Sagittarius: ["Taurus", "Cancer"],
    Capricorn: ["Gemini", "Leo"], Aquarius: ["Cancer", "Virgo"], Pisces: ["Libra", "Leo"],
  };
  const otherSignAllowed = (other: typeof major) => {
    if (other.sign === sign || other.sign === major.sister) return true;
    if (excluded[sign]?.includes(other.sign)) return false;
    if (major.modality === other.modality && major.element !== other.element) return false;
    return other.ruler === major.ruler;
  };
  const requestedOrders: Record<string, string[]> = {
    Taurus: ["The Empress", "Death", "Queen of Wands", "Queen of Swords", "Queen of Cups", "Queen of Pentacles", "V of Pentacles", "V of Cups", "VI of Pentacles", "VI of Cups", "VII of Pentacles", "VII of Cups", "II of Cups", "IV of Wands", "IX of Pentacles"],
    Gemini: ["The Magician", "Temperance", "Knight of Wands", "Knight of Swords", "Knight of Cups", "Knight of Pentacles", "VIII of Swords", "VIII of Wands", "IX of Swords", "IX of Wands", "X of Swords", "X of Wands", "III of Cups", "V of Pentacles", "VI of Swords"],
    Leo: ["The Sun", "The Star", "Queen of Wands", "Queen of Swords", "Queen of Cups", "Queen of Pentacles", "V of Wands", "V of Swords", "VI of Wands", "VI of Swords", "VII of Wands", "VII of Swords", "VIII of Pentacles", "X of Swords", "III of Wands"],
    Virgo: ["The Magician", "The Moon", "Knight of Wands", "Knight of Swords", "Knight of Cups", "Knight of Pentacles", "VIII of Pentacles", "VIII of Cups", "IX of Pentacles", "IX of Cups", "X of Pentacles", "X of Cups", "III of Cups", "V of Pentacles"],
    Scorpio: ["The Tower", "Queen of Wands", "Queen of Swords", "Queen of Cups", "Queen of Pentacles", "V of Cups", "V of Pentacles", "VI of Cups", "VI of Pentacles", "VII of Cups", "VII of Pentacles", "III of Pentacles", "VI of Cups"],
    Sagittarius: ["Wheel of Fortune", "The Lovers", "VIII of Wands", "VIII of Swords", "IX of Wands", "IX of Swords", "X of Wands", "X of Swords", "II of Pentacles", "IV of Swords", "VI of Wands"],
    Capricorn: ["The World", "The Chariot", "King of Wands", "King of Swords", "King of Cups", "King of Pentacles", "II of Pentacles", "II of Cups", "III of Pentacles", "III of Cups", "IV of Pentacles", "IV of Cups", "The Star", "Queen of Swords", "V of Swords", "VI of Swords", "VII of Swords", "VII of Pentacles", "VIII of Cups", "X of Wands"],
    Aquarius: ["The World", "Strength", "Queen of Wands", "Queen of Swords", "Queen of Cups", "Queen of Pentacles", "V of Swords", "V of Wands", "VI of Swords", "VI of Wands", "VII of Swords", "VII of Wands", "The Devil", "King of Pentacles", "II of Pentacles", "III of Pentacles", "IV of Pentacles", "III of Swords", "VIII of Cups", "X of Wands"],
    Pisces: ["Wheel of Fortune", "The Hermit", "Knight of Wands", "Knight of Swords", "Knight of Cups", "Knight of Pentacles", "VIII of Cups", "VIII of Pentacles", "IX of Cups", "IX of Pentacles", "X of Cups", "X of Pentacles", "II of Pentacles"],
  };
  if (requestedOrders[sign]) return requestedOrders[sign];
  const sisterMajor = signData.find((other) => other.sign === major.sister)?.major;
  const otherMajors = signData
    .filter((other) => other.sign !== sign && other.sign !== major.sister && otherSignAllowed(other))
    .map((other) => other.major);
  const royals = signData.filter(otherSignAllowed).map((other) => royalBySign[other.sign]);
  const numericals: { name: string; rank: number; suit: number; index: number }[] = [];
  const rankOrder = ["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  suitData.forEach((suit, suitIndex) => {
    for (let index = 0; index < 9; index++) {
      const cardSign = suit.signs[Math.floor(index / 3)];
      const cardPlanet = suit.decans[index];
      const isSameOrSister = cardSign === sign || cardSign === major.sister;
      const disallowed = excluded[sign]?.includes(cardSign) || (major.modality === signData.find((s) => s.sign === cardSign)?.modality && major.element !== suit.element);
      if (isSameOrSister || (!disallowed && (cardPlanet === major.ruler || signData.find((s) => s.sign === cardSign)?.ruler === major.ruler))) {
        numericals.push({ name: rankOrder[index] + " of " + suit.suit, rank: index, suit: suitIndex, index });
      }
    }
  });
  numericals.sort((a, b) => a.rank - b.rank || a.suit - b.suit || a.index - b.index);
  const planetMajor: Record<string, string> = { Mercury: "The Magician", Moon: "The High Priestess", Venus: "The Empress", Jupiter: "Wheel of Fortune", Mars: "The Tower", Sun: "The Sun", Saturn: "The World" };
  if (sign === "Aries") {
    return ["The Tower", "Justice", "King of Wands", "King of Swords", "II of Wands", "II of Swords", "III of Wands", "III of Swords", "IV of Wands", "IV of Swords", "VI of Wands", "IX of Swords", "X of Cups"];
  }
  const ordered = [
    planetMajor[major.ruler],
    sisterMajor,
    ...otherMajors,
    ...royals,
    ...numericals.map((card) => card.name),
  ].filter((card): card is string => Boolean(card));
  return [...new Set(ordered)];
}

export default function TarocchiWheelPage() {
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    wheelImages.slice(1).forEach(({ src }) => { const image = new Image(); image.src = src; });
    let cycleTimer: number | undefined;
    const firstCycleTimer = window.setTimeout(() => {
      setActiveImage(1);
      cycleTimer = window.setInterval(() => setActiveImage((current) => current === wheelImages.length - 1 ? 1 : current + 1), 3000);
    }, 7000);
    return () => { window.clearTimeout(firstCycleTimer); if (cycleTimer !== undefined) window.clearInterval(cycleTimer); };
  }, []);


  return <main className="tarocchi-wheel-page">
    <header className="tarocchi-wheel-topbar">
      <a className="tarocchi-wheel-back" href="/tarot-game">← <span>BACK TO TAROCCHI</span></a>
    </header>

    <article className="card-connections-document">
      <h1>HOW TO CONNECT CARDS</h1>
      <p className="connections-intro">Use the relationships below to understand Tarocchi’s card connection system.</p>

      <section className="connection-section">
        <h2>ACES AND PAGES</h2>
        <p>All Aces and Pages represent the 4 elements, and can connect with any card that matches their suit.</p>
        <div className="element-pair"><div className="element-copy"><span>FIRE 🜂 + AIR 🜁</span><p>Wands represent Fire and connect with Swords, which represent Air.</p></div><CardRow cards={["Ace of Wands", "Page of Wands", "Ace of Swords", "Page of Swords"]} /></div>
        <div className="element-pair"><div className="element-copy"><span>EARTH 🜃 + WATER 🜄</span><p>Pentacles represent Earth and connect with Cups, which represent Water.</p></div><CardRow cards={["Ace of Pentacles", "Page of Pentacles", "Ace of Cups", "Page of Cups"]} /></div>
      </section>

      <section className="connection-section">
        <h2>NUMERICAL GROUPS</h2>
        <p>Numerical cards can be connected simply by remembering that Swords connect with Wands (Air + Fire) and Pentacles connect with Cups (Earth + Water) and that the numbers of three numerical groups connect: II-IV, V-VII, and VIII-X.\n\nThese numerical groups represent the sign’s modalities.</p>
        <div className="modality-grid"><div><span>CARDINAL</span><strong>II · III · IV</strong><small>KINGS</small></div><div><span>FIXED</span><strong>V · VI · VII</strong><small>QUEENS</small></div><div><span>MUTABLE</span><strong>VIII · IX · X</strong><small>KNIGHTS</small></div></div>
        <p>Any card with a Wands or Swords suit that has one of the three Fixed numbers (5-7) can connect.</p>
        <div className="planet-example fixed-example">
          <div><span>EXAMPLE · FIXED SET</span><p>Cards in the Fixed numerical group connect across Wands and Swords.</p></div>
          <div className="fixed-example-options">
            <div><CardImage name="V of Wands" /><span className="plus-symbol">+</span><CardImage name="VII of Wands" /></div>
            <span className="fixed-or">OR</span>
            <div><CardImage name="VI of Wands" /><span className="plus-symbol">+</span><CardImage name="VI of Swords" /></div>
          </div>
        </div>
      </section>

      <section className="connection-section">
        <h2>SIGN CARDS</h2>
        <p>The card connections are divided by the 12 signs and their sister signs.</p>
        <div className="zodiac-card-grid">{signData.map(({ sign, major }) => <div className="zodiac-card-item" key={sign}><CardImage name={major} /><span>{sign.toUpperCase()}</span></div>)}</div>
        <h3>SISTER-SIGN CARD SETS</h3>
        <p>Each sign has a set containing 1 Major Arcana card, 1 Royal and 3 numerical cards corresponding to its element and modality. These sets connect with their sister sign’s sets which share the same Royal and numerical cards with a complementary suit.</p>
        <div className="sign-set-grid">{sisterSets.map(({ sign, cards }) => <div className="sign-set" key={sign}><h4>{sign}</h4><CardRow cards={cards} /></div>)}</div>
      </section>

      <section className="connection-section">
        <h2>PLANETARY CARDS</h2>
        <div className="planet-card-grid">{[["Sun", "The Sun"], ["Venus", "The Empress"], ["Mercury", "The Magician"], ["Moon", "The High Priestess"], ["Saturn", "The World"], ["Jupiter", "Wheel of Fortune"], ["Mars", "The Tower"]].map(([planet, card]) => <div className="planet-card-item" key={planet}><CardImage name={card} /><span>{planet.toUpperCase()}</span></div>)}</div>
        <p>Each of a planet’s cards will connect with cards associated with that planet.</p>
        <div className="planet-example"><div><span>EXAMPLE · THE SUN</span><p>The Sun is ruled by Leo, so all of Leo’s cards connect with the Sun.</p></div><PlanetCardRow major="The Sun" cards={["Strength", "Queen of Wands", "V of Wands", "VI of Wands", "VII of Wands"]} /></div>
      </section>

      <section className="connection-section decan-section">
        <h2>ASTROLOGICAL DECANS</h2>
        <p>The Zodiac is divided into twelve sections of 30°, representing the twelve signs. Each sign is further divided into three 10° subsections called decans. Every Tarot card represents a decan containing 1 sign and 1 planet.</p>
        <div className="tarocchi-wheel-animation"><div className="tarocchi-wheel-image-stack">
          <img className="tarocchi-wheel-image tarocchi-wheel-base" src={wheelImages[0].src} alt={wheelImages[0].alt} draggable={false} fetchPriority="high" />
          {wheelImages.slice(1).map((image, index) => <img key={image.src} className={"tarocchi-wheel-image tarocchi-wheel-highlight" + (activeImage === index + 1 ? " is-active" : "")} src={image.src} alt={image.alt} draggable={false} />)}
        </div></div>
        <h3 className="section-subheading">DECAN CARD SETS</h3>
        <p>Each Major Arcana planet or sign card will connect with decans associated with the ruling planet.</p>
        {decanCardGroups.map((group) => <div className="planet-example decan-example-card" key={group.title}>
          <div className="decan-example-copy">
            <span>{group.title}</span>
            <p>{group.description}</p>
          </div>
          <PlanetCardRow major={group.cards[0]} cards={group.cards.slice(1)} size="medium" />
          {group.excluded && <div className="decan-example-excluded">
            <p>{group.excluded}</p>
            <PlanetCardRow major={group.excludedCards![0]} cards={group.excludedCards!.slice(1)} symbol="≠" size="medium" />
          </div>}
        </div>)}
      </section>

      <section className="connection-section planetary-lists-section">
        <h2>MAJOR ARCANA CONNECTIONS</h2>
        <p>Each Major Arcana card with its corresponding card connections.</p>
        {planetSections.map(({ planet, major, cards }) => <div className="planetary-list" key={planet}><h3>{planet} · {major.toUpperCase()}</h3><PlanetCardRow major={major} cards={cards} size="small" /></div>)}
        {signData.map(({ sign, major }) => <div className="planetary-list" key={sign}><h3>{sign.toUpperCase()} · {major.toUpperCase()}</h3><PlanetCardRow major={major} cards={getMajorConnections(sign)} size="small" /></div>)}
      </section>
    </article>
  </main>;
}
