"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  attachTarotUsernameExitCleanup,
  cleanupAbandonedTarotRooms,
  joinTarotRoom,
  normalizeTarotUsername,
  watchTarotRooms,
  type TarotOnlineRoom,
} from "../../../../lib/tarot-online/online";
import "./online.css";

export default function TarotOnlineLobbyPage() {
  const router = useRouter();
  const [rooms, setRooms] = useState<TarotOnlineRoom[]>([]);
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const saved = window.localStorage.getItem("tarot-online-username-v1") ?? "";
    if (saved) setUsername(saved);
    else router.replace("/tarot-game?online=join");
  }, [router]);

  useEffect(() => {
    if (!username) return;
    return attachTarotUsernameExitCleanup(username);
  }, [username]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const cleanupInterval = window.setInterval(() => { void cleanupAbandonedTarotRooms().catch(() => undefined); }, 30_000);
    void cleanupAbandonedTarotRooms().catch((cleanupError) => {
      if (active) setError(cleanupError instanceof Error ? cleanupError.message : "Unable to clean up abandoned rooms.");
    }).finally(() => {
      if (!active) return;
      unsubscribe = watchTarotRooms(
        (nextRooms) => {
          setRooms(nextRooms.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)));
          setLoading(false);
        },
        (subscriptionError) => {
          setError(subscriptionError.message || "Unable to load rooms.");
          setLoading(false);
        },
      );
    });
    return () => {
      active = false;
      unsubscribe?.();
      window.clearInterval(cleanupInterval);
    };
  }, []);

  async function enterRoom(room: TarotOnlineRoom, role: "PLAYER" | "SPECTATOR") {
    const normalized = normalizeTarotUsername(username);
    if (!normalized.valid) {
      setError("Please enter a username with up to 12 characters.");
      return;
    }

    setBusyRoomId(room.id);
    setError("");
    try {
      const joined = await joinTarotRoom(room.id, normalized.username, role);
      window.localStorage.setItem("tarot-online-username-v1", joined.username);
      router.push("/tarot-game/online/room/" + room.id);
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : "Unable to enter this room.");
    } finally {
      setBusyRoomId(null);
    }
  }

  return (
    <main className="tarot-online-page">
      <header className="tarot-online-header tarot-online-lobby-header">
        <a href="/tarot-game" className="tarot-online-back">← Back to Main Page</a>
        <h1>LOBBY</h1>
        <span className="tarot-online-username">{username || "PLAYER"}</span>
      </header>

      {error && <p className="tarot-online-error tarot-online-lobby-error" role="alert">{error}</p>}
      <section className="tarot-online-lobby-shell" aria-label="Available Tarocchi games">
        <div className="tarot-online-room-grid-scroll">
          {loading ? <p className="tarot-online-empty">Loading rooms…</p> : rooms.length === 0 ? (
            <div className="tarot-online-empty-state">
              <p className="tarot-online-empty">There are no rooms available right now. Create one to get started.</p>
              <button type="button" className="tarot-online-create" onClick={() => router.push("/tarot-game?online=create")}>CREATE ROOM</button>
            </div>
          ) : (
            <div className="tarot-online-room-grid">
              {rooms.map((room) => {
                const active = room.status === "ACTIVE";
                const full = room.playerCount >= room.settings.playerCount;
                const spectatorsFull = room.spectatorCount >= 20;
                return (
                  <article className="tarot-online-room-tile" key={room.id}>
                    <div className="tarot-online-mini-board" aria-hidden="true">
                      {Array.from({ length: 35 }, (_, index) => <span key={index} />)}
                    </div>
                    <div className="tarot-online-tile-overlay">
                      <h3 className="tarot-online-room-creator">{room.creatorUsername}’s Room</h3>
                      <h2>{active ? "ACTIVE" : "WAITING TO START…"}</h2>
                      <div className="tarot-online-tile-details">
                        <span>{room.settings.playerCount} PLAYERS</span>
                        <span>{room.settings.timerMinutes} MIN TIMER</span>
                        <span>{room.settings.deckCount} {room.settings.deckCount === 1 ? "DECK" : "DECKS"}</span>
                      </div>
                    </div>
                    <div className="tarot-online-tile-actions">
                      <button disabled={active || full || busyRoomId === room.id} onClick={() => enterRoom(room, "PLAYER")}>
                        {busyRoomId === room.id ? "…" : "JOIN"}
                      </button>
                      <button className="is-watch" disabled={spectatorsFull || busyRoomId === room.id} onClick={() => enterRoom(room, "SPECTATOR")}>
                        {busyRoomId === room.id ? "…" : "WATCH"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
        <button className="tarot-online-leaderboards" onClick={() => router.push("/tarot-game/online/leaderboards")}>LEADERBOARDS</button>
      </section>
    </main>
  );
}
