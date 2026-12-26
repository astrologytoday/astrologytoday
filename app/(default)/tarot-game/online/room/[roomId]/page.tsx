"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  attachTarotUsernameExitCleanup,
  joinTarotRoom,
  startTarotPresenceHeartbeat,
  watchTarotRoom,
  watchTarotRoomPlayers,
  type TarotOnlinePlayer,
  type TarotOnlineRoom,
} from "../../../../../../lib/tarot-online/online";
import "../../online.css";

export default function TarotOnlineRoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params.roomId;
  const router = useRouter();
  const [room, setRoom] = useState<TarotOnlineRoom | null>(null);
  const [players, setPlayers] = useState<TarotOnlinePlayer[]>([]);
  const [username, setUsername] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("tarot-online-username-v1");
    if (saved) {
      setUsername(saved);
      setJoined(true);
    }
  }, []);

  useEffect(() => watchTarotRoom(roomId, setRoom, (watchError) => setError(watchError.message)), [roomId]);
  useEffect(() => watchTarotRoomPlayers(roomId, setPlayers, (watchError) => setError(watchError.message)), [roomId]);

  useEffect(() => {
    if (!joined || !username) return;
    const stopHeartbeat = startTarotPresenceHeartbeat(roomId, username);
    const detachExitCleanup = attachTarotUsernameExitCleanup(username);
    return () => {
      stopHeartbeat();
      detachExitCleanup();
    };
  }, [joined, roomId, username]);

  async function enter(role: "PLAYER" | "SPECTATOR") {
    setBusy(true);
    setError("");
    try {
      const result = await joinTarotRoom(roomId, username, role);
      window.sessionStorage.setItem("tarot-online-username-v1", result.username);
      setUsername(result.username);
      setJoined(true);
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : "Unable to join this room.");
    } finally {
      setBusy(false);
    }
  }

  const activePlayers = players.filter((player) => player.role === "PLAYER");
  const spectators = players.filter((player) => player.role === "SPECTATOR");

  return (
    <main className="tarot-online-page">
      <header className="tarot-online-header">
        <a href="/tarot-game/online" className="tarot-online-back">← Back to Lobby</a>
        <h1>TAROCCHI</h1>
        <span>ONLINE ROOM</span>
      </header>

      {!room ? (
        <section className="tarot-online-waiting">
          <p className="tarot-online-kicker">ROOM</p>
          <h2>{error || "Loading room…"}</h2>
        </section>
      ) : (
        <section className="tarot-online-waiting">
          <p className="tarot-online-kicker">{room.status === "ACTIVE" ? "GAME READY" : "ROOM LOBBY"}</p>
          <h2>{room.name}</h2>
          <div className="tarot-online-room-settings centered">
            <span>{room.settings.timerMinutes} MIN TIMER</span>
            <span>{room.settings.deckCount} {room.settings.deckCount === 1 ? "DECK" : "DECKS"}</span>
            <span>{room.playerCount}/{room.settings.playerCount} PLAYERS</span>
          </div>

          {!joined ? (
            <div className="tarot-online-join-form">
              <label htmlFor="room-username">Choose your username</label>
              <input id="room-username" value={username} maxLength={12} onChange={(event) => { setUsername(event.target.value); setError(""); }} placeholder="Enter your name" autoComplete="nickname" />
              <div className="tarot-online-room-actions">
                {room.status === "WAITING" && <button disabled={busy} onClick={() => enter("PLAYER")}>JOIN ROOM</button>}
                {room.status === "ACTIVE" && <button className="is-watch" disabled={busy} onClick={() => enter("SPECTATOR")}>WATCH GAME</button>}
              </div>
            </div>
          ) : (
            <div className="tarot-online-presence">
              <p className="tarot-online-waiting-message">
                {room.status === "WAITING" ? <>Waiting to start<span className="tarot-online-dots"><i>.</i><i>.</i><i>.</i></span></> : "The room is full."}
              </p>
              <p>{room.status === "WAITING" ? "The game will begin automatically when all player seats are filled." : "The multiplayer game board will be connected in the next development stage."}</p>
            </div>
          )}

          <div className="tarot-online-member-list">
            <div><h3>PLAYERS</h3><span>{activePlayers.length}/{room.settings.playerCount}</span></div>
            {activePlayers.map((player) => <p key={player.uid}><span>{player.username}</span><small>{player.connected ? "CONNECTED" : "DISCONNECTED"}</small></p>)}
            {spectators.length > 0 && <><div><h3>SPECTATORS</h3><span>{spectators.length}/20</span></div>{spectators.map((player) => <p key={player.uid}><span>{player.username}</span><small>WATCHING</small></p>)}</>}
          </div>
          {error && <p className="tarot-online-error" role="alert">{error}</p>}
          <button className="tarot-online-leaderboards" onClick={() => router.push("/tarot-game/online")}>BACK TO LOBBY</button>
        </section>
      )}
    </main>
  );
}
