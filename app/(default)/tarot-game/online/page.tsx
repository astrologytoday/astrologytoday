"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  attachTarotUsernameExitCleanup,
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
    return watchTarotRooms(
      (nextRooms) => {
        setRooms(nextRooms.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)));
        setLoading(false);
      },
      (subscriptionError) => {
        setError(subscriptionError.message || "Unable to load rooms.");
        setLoading(false);
      },
    );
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
      <header className="tarot-online-header">
        <a href="/tarot-game" className="tarot-online-back">← Back to Main Room</a>
        <h1>TAROCCHI</h1>
        <span>ONLINE LOBBY</span>
      </header>

      <section className="tarot-online-content">
        <div className="tarot-online-intro">
          <p className="tarot-online-kicker">FIND A GAME</p>
          <h2>Join a room</h2>
          <p>Choose an available room below, or create your own game.</p>
          <label htmlFor="lobby-username">Your username</label>
          <input
            id="lobby-username"
            value={username}
            maxLength={12}
            onChange={(event) => { setUsername(event.target.value); setError(""); }}
            placeholder="Enter your name"
            autoComplete="nickname"
          />
          <button className="tarot-online-create" onClick={() => router.push("/tarot-game?online=create")}>CREATE A ROOM</button>
          {error && <p className="tarot-online-error" role="alert">{error}</p>}
        </div>

        <div className="tarot-online-room-list">
          <div className="tarot-online-room-heading">
            <h2>AVAILABLE ROOMS</h2>
            <span>{rooms.length} {rooms.length === 1 ? "ROOM" : "ROOMS"}</span>
          </div>
          {loading ? <p className="tarot-online-empty">Loading rooms…</p> : rooms.length === 0 ? (
            <p className="tarot-online-empty">There are no rooms available right now. Create one to get started.</p>
          ) : rooms.map((room) => {
            const active = room.status === "ACTIVE";
            const full = room.playerCount >= room.settings.playerCount;
            return (
              <article className="tarot-online-room-card" key={room.id}>
                <div className="tarot-online-room-main">
                  <h3>{room.name}</h3>
                  <span className={"tarot-online-status" + (active ? " is-active" : "")}>{active ? "ACTIVE" : "WAITING TO START"}</span>
                </div>
                <div className="tarot-online-room-settings">
                  <span>{room.settings.timerMinutes} MIN TIMER</span>
                  <span>{room.settings.deckCount} {room.settings.deckCount === 1 ? "DECK" : "DECKS"}</span>
                  <span>{room.playerCount}/{room.settings.playerCount} PLAYERS</span>
                </div>
                <div className="tarot-online-room-actions">
                  {!active && <button disabled={full || busyRoomId === room.id} onClick={() => enterRoom(room, "PLAYER")}>{busyRoomId === room.id ? "PLEASE WAIT…" : "JOIN"}</button>}
                  {active && <button className="is-watch" disabled={busyRoomId === room.id || room.spectatorCount >= 20} onClick={() => enterRoom(room, "SPECTATOR")}>{busyRoomId === room.id ? "PLEASE WAIT…" : "WATCH"}</button>}
                </div>
              </article>
            );
          })}
        </div>

        <button className="tarot-online-leaderboards" disabled>LEADERBOARDS · COMING SOON</button>
      </section>
    </main>
  );
}
