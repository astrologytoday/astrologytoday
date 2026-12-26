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

export default function TarocchiWheelPage() {
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    wheelImages.slice(1).forEach(({ src }) => {
      const image = new Image();
      image.src = src;
    });

    const firstCycleTimer = window.setTimeout(() => setActiveImage(1), 7000);
    const cycleTimer = window.setInterval(() => {
      setActiveImage((current) => current === 0 || current === wheelImages.length - 1 ? 1 : current + 1);
    }, 10000);

    return () => {
      window.clearTimeout(firstCycleTimer);
      window.clearInterval(cycleTimer);
    };
  }, []);

  return (
    <main className="tarocchi-wheel-page">
      <header className="tarocchi-wheel-topbar">
        <a className="tarocchi-wheel-back" href="/tarot-game" aria-label="Back to Tarocchi game">←</a>
      </header>
      <section className="tarocchi-wheel-stage" aria-label="Animated astrological wheel showing sister signs">
        <div className="tarocchi-wheel-image-stack">
          {wheelImages.map((image, index) => (
            <img
              key={image.src}
              className={`tarocchi-wheel-image${activeImage === index ? " is-active" : ""}`}
              src={image.src}
              alt={image.alt}
              draggable={false}
              fetchPriority={index === 0 || index === 1 ? "high" : "auto"}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
