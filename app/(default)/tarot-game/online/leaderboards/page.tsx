"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { watchTarotLeaderboards, type TarotLeaderboardEntry } from "../../../../../lib/tarot-online/online";
import "../online.css";

export default function TarotOnlineLeaderboardsPage() {
  const router = useRouter();
  const [entries, setEntries] = useState<TarotLeaderboardEntry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => watchTarotLeaderboards(
    (nextEntries) => { setEntries(nextEntries); setLoading(false); },
    (watchError) => { setError(watchError.message || "Unable to load leaderboards."); setLoading(false); },
  ), []);

  return (
    <main className="tarot-online-page">
      <header className="tarot-online-header">
        <button type="button" className="tarot-online-back" onClick={() => router.push("/tarot-game/online")}>← Back to Lobby</button>
        <h1>LEADERBOARDS</h1>
        <span />
      </header>
      <section className="tarot-online-leaderboard-list">
        <div className="tarot-online-room-heading tarot-online-ranked-heading">
          <h2>RANKED</h2>
        </div>
        <div className="tarot-online-leaderboard-row">
          <span>RANK</span><span>PLAYER</span><span>SCORE</span><span>WINS</span>
        </div>
        {loading ? <p className="tarot-online-empty">Loading leaderboards…</p> : error ? <p className="tarot-online-error">{error}</p> : entries.length === 0 ? (
          <p className="tarot-online-empty">No leaderboard results have been recorded yet.</p>
        ) : entries.map((entry, index) => (
          <div className="tarot-online-leaderboard-row" key={entry.id}>
            <span>{index + 1}</span><span>{entry.username}</span><span>{entry.score.toLocaleString()}</span><span>{entry.wins.toLocaleString()}</span>
          </div>
        ))}
      </section>
    </main>
  );
}
