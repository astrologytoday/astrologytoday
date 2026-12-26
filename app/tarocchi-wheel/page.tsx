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

const zodiacCards = [
  ["Aries", "The Emperor"], ["Taurus", "The Hierophant"], ["Gemini", "The Lovers"],
  ["Cancer", "The Chariot"], ["Leo", "Strength"], ["Virgo", "The Hermit"],
  ["Libra", "Justice"], ["Scorpio", "Death"], ["Sagittarius", "Temperance"],
  ["Capricorn", "The Devil"], ["Aquarius", "The Star"], ["Pisces", "The Moon"],
] as const;

const planetCards = [
  ["Sun", "The Sun"], ["Venus", "The Empress"], ["Mercury", "The Magician"],
  ["Moon", "The High Priestess"], ["Saturn", "The World"], ["Jupiter", "Wheel of Fortune"],
  ["Mars", "The Tower"],
] as const;

const planetaryConnections = [
  { planet: "SUN", major: "The Sun", cards: ["Strength", "5 of Wands", "6 of Wands", "7 of Wands", "4 of Pentacles", "6 of Cups", "8 of Pentacles", "10 of Swords", "3 of Wands"] },
  { planet: "VENUS", major: "The Empress", cards: ["Justice", "2 of Swords", "3 of Swords", "4 of Swords", "The Hierophant", "5 of Pentacles", "6 of Pentacles", "7 of Pentacles", "7 of Cups", "9 of Pentacles", "2 of Cups", "4 of Wands", "5 of Swords"] },
  { planet: "MERCURY", major: "The Magician", cards: ["The Hermit", "8 of Pentacles", "9 of Pentacles", "10 of Pentacles", "The Lovers", "8 of Swords", "9 of Swords", "10 of Swords", "8 of Wands", "3 of Cups", "5 of Pentacles", "6 of Swords"] },
  { planet: "MOON", major: "The High Priestess", cards: ["The Chariot", "2 of Cups", "3 of Cups", "4 of Cups", "9 of Wands", "2 of Swords", "6 of Pentacles", "7 of Swords"] },
  { planet: "SATURN", major: "The World", cards: ["The Devil", "2 of Pentacles", "3 of Pentacles", "4 of Pentacles", "The Star", "5 of Swords", "6 of Swords", "7 of Swords", "10 of Wands", "3 of Swords", "5 of Wands", "7 of Pentacles", "8 of Cups"] },
  { planet: "JUPITER", major: "Wheel of Fortune", cards: ["Temperance", "8 of Wands", "9 of Wands", "10 of Wands", "The Moon", "8 of Cups", "9 of Cups", "10 of Cups", "2 of Pentacles", "4 of Swords", "6 of Wands", "8 of Swords"] },
  { planet: "MARS", major: "The Tower", cards: ["The Emperor", "2 of Wands", "3 of Wands", "4 of Wands", "Death", "5 of Cups", "6 of Cups", "7 of Cups", "3 of Pentacles", "7 of Wands", "9 of Swords", "10 of Cups"] },
];

const signSets = [
  { sign: "CANCER", cards: ["The Chariot", "2 of Cups", "3 of Cups", "4 of Cups"] },
  { sign: "CAPRICORN", cards: ["The Devil", "2 of Pentacles", "3 of Pentacles", "4 of Pentacles"] },
];

function cardImageUrl(name: string) {
  const words: Record<string, string> = { "2": "Two", "3": "Three", "4": "Four", "5": "Five", "6": "Six", "7": "Seven", "8": "Eight", "9": "Nine", "10": "Ten" };
  const artworkName = name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, rank: string) => words[rank] + " of ");
  const commonsName = name === "Ace of Pentacles" ? "One of Pentacles" : name === "Ace of Swords" ? "One of Swords" : artworkName;
  return "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(commonsName + " (Rider-Waite Smith tarot deck).png") + "?width=500";
}

function CardImage({ name, size = "medium" }: { name: string; size?: "medium" | "small" }) {
  return (
    <figure className={"connection-card " + (size === "small" ? "connection-card-small" : "")}>
      <img src={cardImageUrl(name)} alt={name} loading="lazy" />
      <figcaption>{name.toUpperCase()}</figcaption>
    </figure>
  );
}

function CardRow({ cards, size = "medium" }: { cards: string[]; size?: "medium" | "small" }) {
  return <div className="connection-card-row">{cards.map((name, index) => <CardImage key={name + "-" + index} name={name} size={size} />)}</div>;
}

export default function TarocchiWheelPage() {
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    wheelImages.slice(1).forEach(({ src }) => {
      const image = new Image();
      image.src = src;
    });
    let cycleTimer: number | undefined;
    const firstCycleTimer = window.setTimeout(() => {
      setActiveImage(1);
      cycleTimer = window.setInterval(() => {
        setActiveImage((current) => current === wheelImages.length - 1 ? 1 : current + 1);
      }, 3000);
    }, 7000);
    return () => {
      window.clearTimeout(firstCycleTimer);
      if (cycleTimer !== undefined) window.clearInterval(cycleTimer);
    };
  }, []);

  return (
    <main className="tarocchi-wheel-page">
      <header className="tarocchi-wheel-topbar">
        <a className="tarocchi-wheel-back" href="/tarot-game" aria-label="Back to Tarocchi game">←</a>
        <span className="tarocchi-wheel-brand">TAROCCHI</span>
      </header>

      <article className="card-connections-document">
        <p className="connections-eyebrow">THE TAROCCHI SYSTEM</p>
        <h1>CARD CONNECTIONS</h1>
        <p className="connections-intro">The cards connect through the elements, modalities, zodiac signs, and planetary rulers. Use the relationships below to understand how the Tarot forms a connected astrological system.</p>

        <section className="connection-section">
          <h2>THE FOUR ELEMENTS</h2>
          <p>All Aces and Pages represent the four elements, and can connect with any card that matches their suit.</p>
          <div className="element-pair">
            <div className="element-copy"><span>FIRE <i>🜂</i> + AIR <i>🜁</i></span><p>Wands represent Fire and connect with Swords, which represent Air.</p></div>
            <CardRow cards={["Ace of Wands", "Page of Wands", "Ace of Swords", "Page of Swords"]} />
          </div>
          <div className="element-pair">
            <div className="element-copy"><span>EARTH <i>🜃</i> + WATER <i>🜄</i></span><p>Pentacles represent Earth and connect with Cups, which represent Water.</p></div>
            <CardRow cards={["Ace of Pentacles", "Page of Pentacles", "Ace of Cups", "Page of Cups"]} />
          </div>
        </section>

        <section className="connection-section">
          <h2>THE THREE MODALITIES</h2>
          <p>Numerical cards connect through their elemental pairings: Swords with Wands, and Pentacles with Cups. Their numbers are grouped into three sets representing the zodiac's modalities.</p>
          <div className="modality-grid">
            <div><span>CARDINAL</span><strong>II · III · IV</strong><small>Initiation and beginnings</small></div>
            <div><span>FIXED</span><strong>V · VI · VII</strong><small>Stability and persistence</small></div>
            <div><span>MUTABLE</span><strong>VIII · IX · X</strong><small>Adaptation and transition</small></div>
          </div>
        </section>

        <section className="connection-section">
          <h2>THE TWELVE SIGNS</h2>
          <p>The card connections are divided by the twelve zodiac signs and their sister signs. Each sign has a set containing one Major Arcana card and three numerical cards corresponding to its element and modality.</p>
          <div className="zodiac-card-grid">
            {zodiacCards.map(([sign, card]) => <div className="zodiac-card-item" key={sign}><CardImage name={card} size="small" /><span>{sign}</span></div>)}
          </div>
          <p className="connection-note">Opposite signs are sister signs. Each pair connects with the other: Cancer with Capricorn, Sagittarius with Gemini, Scorpio with Taurus, Aries with Libra, Pisces with Virgo, and Leo with Aquarius.</p>
          <h3>EXAMPLE: SISTER-SIGN CARD SETS</h3>
          <p>Cancer and Capricorn each have their own sets of cards, and the two sets connect with one another.</p>
          <div className="sign-set-grid">
            {signSets.map(({ sign, cards }) => <div className="sign-set" key={sign}><h4>{sign}</h4><CardRow cards={cards} size="small" /></div>)}
          </div>
        </section>

        <section className="connection-section">
          <h2>THE SEVEN PLANETS</h2>
          <p>The cards are also divided by the seven planets. Each Planet Card connects with the cards associated with that planet.</p>
          <div className="planet-card-grid">
            {planetCards.map(([planet, card]) => <div className="planet-card-item" key={planet}><CardImage name={card} size="small" /><span>{planet.toUpperCase()}</span></div>)}
          </div>
          <div className="planet-example">
            <div><span>EXAMPLE · THE SUN</span><p>The Sun is ruled by Leo, so all of Leo's cards connect with the Sun.</p></div>
            <CardRow cards={["Strength", "5 of Wands", "6 of Wands", "7 of Wands"]} size="small" />
          </div>
        </section>

        <section className="connection-section">
          <h2>ASTROLOGICAL DECANS</h2>
          <p>The Zodiac is divided into twelve sections of 30°, representing the twelve signs. Each sign is further divided into three 10° subsections called decans. Every Tarot decan card represents one sign and one planet.</p>
          <div className="tarocchi-wheel-animation">
            <div className="tarocchi-wheel-image-stack">
              <img className="tarocchi-wheel-image tarocchi-wheel-base" src={wheelImages[0].src} alt={wheelImages[0].alt} draggable={false} fetchPriority="high" />
              {wheelImages.slice(1).map((image, index) => <img key={image.src} className={"tarocchi-wheel-image tarocchi-wheel-highlight" + (activeImage === index + 1 ? " is-active" : "")} src={image.src} alt={image.alt} draggable={false} />)}
            </div>
            <span>THE TWELVE SIGNS AND THEIR SISTER-SIGN AXES</span>
          </div>
          <p>Astrological decans associated with the Sun, such as the Six of Cups (Scorpio Sun), connect with the Sun cards. Venus cards connect with decans ruled by Venus, and the same principle applies to the other planets.</p>
        </section>

        <section className="connection-section planetary-lists-section">
          <h2>PLANETARY CARD CONNECTIONS</h2>
          <p>Each Planet Card connects with its corresponding Major Arcana sign cards and the decan cards ruled by that planet.</p>
          {planetaryConnections.map(({ planet, major, cards }) => <div className="planetary-list" key={planet}>
            <div className="planetary-list-heading"><span>{planet} CARDS</span><CardImage name={major} size="small" /></div>
            <CardRow cards={cards} size="small" />
          </div>)}
        </section>
      </article>
    </main>
  );
}
