"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  attachTarotUsernameExitCleanup,
  getTarotOnlineUser,
  joinTarotRoom,
  leaveTarotRoom,
  startTarotPresenceHeartbeat,
  watchTarotRoom,
  watchTarotRoomPlayers,
  type TarotOnlinePlayer,
  type TarotOnlineRoom,
} from "../../../../../../lib/tarot-online/online";
import { advanceTarotOnlinePhaseIfExpired, initializeTarotOnlineGame, placeTarotOnlineCard, watchTarotOnlineGame, watchTarotOnlineHand, type OnlineGameState, type OnlineTarotCard } from "../../../../../../lib/tarot-online/game";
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
  const [userUid, setUserUid] = useState("");
  const [game, setGame] = useState<OnlineGameState | null>(null);
  const [myHand, setMyHand] = useState<OnlineTarotCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [gameError, setGameError] = useState("");
  const [clockNow, setClockNow] = useState(Date.now());

  useEffect(() => {
    let cancelled = false;
    void getTarotOnlineUser().then((user) => { if (!cancelled) setUserUid(user.uid); }).catch((authError) => { if (!cancelled) setError(authError instanceof Error ? authError.message : "Unable to connect."); });
    const saved = window.localStorage.getItem("tarot-online-username-v1");
    if (saved) setUsername(saved);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => watchTarotRoom(roomId, setRoom, (watchError) => setError(watchError.message)), [roomId]);
  useEffect(() => watchTarotRoomPlayers(roomId, setPlayers, (watchError) => setError(watchError.message)), [roomId]);

  useEffect(() => {
    if (!userUid) return;
    const me = players.find((player) => player.uid === userUid);
    if (me) { setJoined(true); setUsername(me.username); }
  }, [players, userUid]);

  useEffect(() => {
    if (!joined || !username) return;
    return attachTarotUsernameExitCleanup(username, roomId);
  }, [joined, roomId, username]);

  useEffect(() => {
    if (!joined || !username) return;
    const stopHeartbeat = startTarotPresenceHeartbeat(roomId, username);
    return () => {
      stopHeartbeat();
    };
  }, [joined, roomId, username]);

  async function enter(role: "PLAYER" | "SPECTATOR") {
    setBusy(true);
    setError("");
    try {
      const result = await joinTarotRoom(roomId, username, role);
      window.localStorage.setItem("tarot-online-username-v1", result.username);
      setUsername(result.username);
      setJoined(true);
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : "Unable to join this room.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!room || room.status !== "ACTIVE") return;
    return watchTarotOnlineGame(roomId, setGame, (watchError) => setGameError(watchError.message));
  }, [room?.status, roomId]);

  useEffect(() => {
    if (!userUid || !joined || !room || room.status !== "ACTIVE") return;
    return watchTarotOnlineHand(roomId, userUid, setMyHand, (watchError) => setGameError(watchError.message));
  }, [userUid, joined, room?.status, roomId]);

  useEffect(() => {
    if (!game || game.phase !== "building" || !game.buildStartedAt) return;
    const updateClock = () => {
      const now = Date.now();
      setClockNow(now);
      const deadline = game.buildStartedAt!.toMillis() + game.timerSeconds * 1000;
      if (now >= deadline) {
        void advanceTarotOnlinePhaseIfExpired(roomId).catch((timerError) => {
          setGameError(timerError instanceof Error ? timerError.message : "Unable to advance the game timer.");
        });
      }
    };
    updateClock();
    const interval = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(interval);
  }, [game?.phase, game?.buildStartedAt, game?.timerSeconds, roomId]);

  useEffect(() => {
    if (!room || room.status !== "ACTIVE" || !userUid || room.creatorUid !== userUid) return;
    const seated = players.filter((player) => player.role === "PLAYER");
    if (seated.length !== room.settings.playerCount) return;
    void initializeTarotOnlineGame({ roomId, creatorUid: userUid, settings: room.settings, players: seated.map((player) => ({ uid: player.uid, username: player.username, role: player.role })) }).catch((initError) => setGameError(initError instanceof Error ? initError.message : "Unable to initialize game."));
  }, [room, players, userUid, roomId]);

  async function exitRoom() {
    if (joined) {
      try {
        await leaveTarotRoom(roomId);
      } catch (leaveError) {
        setError(leaveError instanceof Error ? leaveError.message : "Unable to leave the room cleanly.");
      }
    }
    router.push("/tarot-game/online");
  }

  async function playCard(cell: number) {
    if (!selectedCardId) return;
    try {
      await placeTarotOnlineCard(roomId, cell, selectedCardId);
      setSelectedCardId(null);
      setGameError("");
    } catch (playError) {
      setGameError(playError instanceof Error ? playError.message : "Unable to play that card.");
    }
  }

  const activePlayers = players.filter((player) => player.role === "PLAYER");
  const spectators = players.filter((player) => player.role === "SPECTATOR");
  const myRole = players.find((player) => player.uid === userUid)?.role ?? null;
  const canReturnToLobby = joined && myRole === "SPECTATOR";

  return (
    <main className="tarot-online-page">
      <header className="tarot-online-header">
        {canReturnToLobby ? <button type="button" className="tarot-online-back" onClick={() => void exitRoom()}>← Back to Lobby</button> : <span />}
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
                {room.status === "WAITING" ? <>Waiting to start<span className="tarot-online-dots"><i>.</i><i>.</i><i>.</i></span></> : "The game has started."}
              </p>
              <p>{room.status === "WAITING" ? "The game will begin automatically when all player seats are filled." : "Preparing the shared game board…"}</p>
            </div>
          )}

          {room.status === "ACTIVE" && joined && (
            <section className="tarot-online-game">
              <div className="tarot-online-game-heading">
                <span>ROUND {game?.round ?? 1}</span>
                <span>{game?.phase === "building" ? "BUILD YOUR BOARD" : game?.phase?.toUpperCase() ?? "INITIALIZING"}</span>
                <span>{game?.phase === "building" && game.buildStartedAt ? Math.max(0, Math.ceil((game.buildStartedAt.toMillis() + game.timerSeconds * 1000 - clockNow) / 1000)) : game?.secondsRemaining ?? room.settings.timerMinutes * 60}s</span>
              </div>
              {!game ? <p className="tarot-online-presence">Initializing the shared game…</p> : (
                <>
                  <div className="tarot-online-boards">
                    {game.playerOrder.map((uid) => (
                      <div className="tarot-online-player-board" key={uid}>
                        <h3>{game.playerNames[uid]}{uid === userUid ? " (YOU)" : ""} · {game.handCounts[uid] ?? 0} cards</h3>
                        <div className="tarot-online-grid">
                          {Array.from({ length: 35 }, (_, cell) => {
                            const placed = (game.boards[uid] ?? []).find((item) => item.cell === cell);
                            return <button key={cell} type="button" disabled={uid !== userUid || game.phase !== "building" || !!placed || !selectedCardId} onClick={() => void playCard(cell)} title={placed?.card.name ?? (uid === userUid ? "Place selected card" : "Opponent board")}>
                              {placed ? <><span>{placed.card.glyph}</span><small>{placed.card.name}</small></> : ""}
                            </button>;
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  {activePlayers.some((player) => player.uid === userUid) && (
                    <div className="tarot-online-hand">
                      <h3>YOUR HAND</h3>
                      <div className="tarot-online-hand-cards">
                        {myHand.map((card) => <button type="button" key={card.id} className={selectedCardId === card.id ? "is-selected" : ""} onClick={() => setSelectedCardId(selectedCardId === card.id ? null : card.id)}>
                          <span>{card.glyph}</span><small>{card.name}</small><small>{card.points} pts</small>
                        </button>)}
                      </div>
                      <p>Select a card, then choose an empty space on your board.</p>
                    </div>
                  )}
                </>
              )}
              {gameError && <p className="tarot-online-error" role="alert">{gameError}</p>}
            </section>
          )}
          <div className="tarot-online-member-list">
            <div><h3>PLAYERS</h3><span>{activePlayers.length}/{room.settings.playerCount}</span></div>
            {activePlayers.map((player) => <p key={player.uid}><span>{player.username}</span><small>{player.connected ? "CONNECTED" : "DISCONNECTED"}</small></p>)}
            {spectators.length > 0 && <><div><h3>SPECTATORS</h3><span>{spectators.length}/20</span></div>{spectators.map((player) => <p key={player.uid}><span>{player.username}</span><small>WATCHING</small></p>)}</>}
          </div>
          {error && <p className="tarot-online-error" role="alert">{error}</p>}
          {canReturnToLobby && <button className="tarot-online-leaderboards" onClick={() => void exitRoom()}>BACK TO LOBBY</button>}
        </section>
      )}
    </main>
  );
}
