"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  attachTarotUsernameExitCleanup,
  cleanupAbandonedTarotRooms,
  createTarotRoom,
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
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [playerCount, setPlayerCount] = useState(4);
  const [timerMinutes, setTimerMinutes] = useState(3);
  const [deckCount, setDeckCount] = useState(1);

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

  async function createRoomFromLobby() {
    const normalized = normalizeTarotUsername(username);
    if (!normalized.valid) {
      setCreateError("Your saved username is invalid. Please return to the main page and choose a username.");
      return;
    }
    setCreateBusy(true);
    setCreateError("");
    try {
      const room = await createTarotRoom({ username: normalized.username, playerCount, timerMinutes, deckCount });
      window.localStorage.setItem("tarot-online-username-v1", room.username);
      router.push("/tarot-game/online/room/" + room.roomId);
    } catch (createFailure) {
      setCreateError(createFailure instanceof Error ? createFailure.message : "Unable to create the room. Please try again.");
      setCreateBusy(false);
    }
  }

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
        <button type="button" className="tarot-online-back" onClick={() => router.push("/tarot-game")}>← Back to Main Page</button>
        <h1>LOBBY</h1>
        <span className="tarot-online-username">{username || "PLAYER"}</span>
      </header>

      {error && <p className="tarot-online-error tarot-online-lobby-error" role="alert">{error}</p>}
      <section className="tarot-online-lobby-shell" aria-label="Available Tarocchi games">
        <div className="tarot-online-room-grid-scroll">
          {loading ? <p className="tarot-online-empty">Loading rooms…</p> : rooms.length === 0 ? (
            <div className="tarot-online-empty-state">
              <p className="tarot-online-empty">There are no rooms available right now. Create one to get started.</p>
              <button type="button" className="tarot-online-create" onClick={() => { setCreateError(""); setCreateOpen(true); }}>CREATE ROOM</button>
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
      {createOpen && <div className="game-modal-backdrop tarot-online-create-backdrop"><section className="game-modal online-create-form tarot-online-create-modal" role="dialog" aria-modal="true" aria-labelledby="tarot-lobby-create-title">
        <h2 id="tarot-lobby-create-title">CREATE ROOM</h2>
        <label className="setup-label" htmlFor="lobby-player-count">Number of players</label>
        <select id="lobby-player-count" value={playerCount} onChange={(event) => setPlayerCount(Number(event.target.value))}>{[3,4,5,6,7,8].map((count) => <option key={count} value={count}>{count} players</option>)}</select>
        <label className="setup-label" htmlFor="lobby-timer">Timer</label>
        <select id="lobby-timer" value={timerMinutes} onChange={(event) => setTimerMinutes(Number(event.target.value))}>{[1,2,3,4,5].map((minutes) => <option key={minutes} value={minutes}>{minutes} minute{minutes === 1 ? "" : "s"}</option>)}</select>
        <label className="setup-label" htmlFor="lobby-decks">Number of decks</label>
        <select id="lobby-decks" value={deckCount} onChange={(event) => setDeckCount(Number(event.target.value))}>{[1,2,3,4].map((count) => <option key={count} value={count}>{count} {count === 1 ? "deck" : "decks"}</option>)}</select>
        {createError && <p className="online-form-error" role="alert">{createError}</p>}
        <button className="gold-button" onClick={() => void createRoomFromLobby()} disabled={createBusy}>{createBusy ? "CREATING ROOM…" : "CREATE ROOM"}</button>
        <button className="quiet-button" onClick={() => setCreateOpen(false)} disabled={createBusy}>Cancel</button>
      </section></div>}
        <button className="tarot-online-leaderboards" onClick={() => router.push("/tarot-game/online/leaderboards")}>LEADERBOARDS</button>
      </section>
    </main>
  );
}
