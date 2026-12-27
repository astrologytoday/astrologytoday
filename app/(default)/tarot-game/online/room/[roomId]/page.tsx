"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc,
  Timestamp,
} from "firebase/firestore";
import {
  attachTarotUsernameExitCleanup, getTarotOnlineFirestore, getTarotOnlineUser,
  joinTarotRoom, leaveTarotRoom, startTarotPresenceHeartbeat,
  watchTarotRoom, watchTarotRoomPlayers,
  type TarotOnlinePlayer, type TarotOnlineRoom,
} from "../../../../../../lib/tarot-online/online";
import {
  advanceTarotOnlinePhaseIfExpired, initializeTarotOnlineGame, placeTarotOnlineCard,
  watchTarotOnlineGame, watchTarotOnlineHand,
  type OnlineGameState, type OnlineTarotCard,
} from "../../../../../../lib/tarot-online/game";
import "../../../tarot-game.css";
import "../../online.css";

function OnlineCardFace({ card, small = false }: { card: OnlineTarotCard; small?: boolean }) {
  const rankWords: Record<string, string> = { "2":"Two","3":"Three","4":"Four","5":"Five","6":"Six","7":"Seven","8":"Eight","9":"Nine","10":"Ten" };
  const artworkName = card.name.replace(/^(2|3|4|5|6|7|8|9|10) of /, (_, rank: string) => rankWords[rank] + " of ");
  const commonsName = card.name === "Ace of Pentacles" ? "One of Pentacles" : card.name === "Ace of Swords" ? "One of Swords" : artworkName;
  const imageUrl = "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(commonsName + " (Rider-Waite Smith tarot deck).png") + "?width=500";
  return <div className={"tarot-card" + (small ? " tarot-card-small" : "")}><span className="tarot-card-inner"><img className="tarot-card-image" src={imageUrl} alt={card.name} loading="lazy" /></span></div>;
}

type RoomChatMessage = {
  id: string; uid: string; username: string; text: string; system?: boolean; createdAt: Timestamp | null;
};

export default function TarotOnlineRoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params.roomId;
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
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
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [sfxVolume, setSfxVolume] = useState(2);
  const [soundMuted, setSoundMuted] = useState(false);
  const [firstNoticeOpen, setFirstNoticeOpen] = useState(false);
  const leavingRef = useRef(false);
  const myRole = players.find((player) => player.uid === userUid)?.role ?? null;

  useEffect(() => {
    let cancelled = false;
    void getTarotOnlineUser().then((user) => { if (!cancelled) setUserUid(user.uid); }).catch((authError) => { if (!cancelled) setError(authError instanceof Error ? authError.message : "Unable to connect."); });
    const saved = window.localStorage.getItem("tarot-online-username-v1");
    if (saved) setUsername(saved);
    try {
      const prefs = JSON.parse(window.localStorage.getItem("tarocchi-audio-preferences-v1") || "{}");
      if (typeof prefs.musicVolume === "number") setMusicVolume(prefs.musicVolume);
      if (typeof prefs.sfxVolume === "number") setSfxVolume(prefs.sfxVolume);
      if (typeof prefs.soundMuted === "boolean") setSoundMuted(prefs.soundMuted);
    } catch { /* Use the default local audio preferences. */ }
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
    return startTarotPresenceHeartbeat(roomId, username);
  }, [joined, roomId, username]);

  useEffect(() => {
    if (!joined || myRole !== "PLAYER") return;
    window.history.pushState({ tarocchiRoomGuard: true }, "", window.location.href);
    const handleBrowserBack = () => {
      if (leavingRef.current) return;
      leavingRef.current = true;
      void leaveTarotRoom(roomId).catch(() => undefined).finally(() => router.push("/tarot-game/online"));
    };
    window.addEventListener("popstate", handleBrowserBack);
    return () => window.removeEventListener("popstate", handleBrowserBack);
  }, [joined, myRole, roomId, router]);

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
      if (now >= deadline) void advanceTarotOnlinePhaseIfExpired(roomId).catch((timerError) => setGameError(timerError instanceof Error ? timerError.message : "Unable to advance the game timer."));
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

  useEffect(() => {
    const db = getTarotOnlineFirestore();
    const messagesQuery = query(collection(db, "tarotRooms", roomId, "messages"), orderBy("createdAt", "asc"));
    return onSnapshot(messagesQuery, (snapshot) => {
      setChatMessages(snapshot.docs.map((item) => {
        const data = item.data();
        return { id: item.id, uid: String(data.uid ?? ""), username: String(data.username ?? "Tarocchi"), text: String(data.text ?? ""), system: data.system === true, createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null };
      }));
    }, (chatError) => setError(chatError.message || "Unable to load chat."));
  }, [roomId]);

  useEffect(() => {
    if (!game || !room || !game.playerOrder.length) return;
    const db = getTarotOnlineFirestore();
    const turnOrder = game.playerOrder.map((uid) => game.playerNames[uid] ?? "Player").join(" → ");
    void setDoc(doc(db, "tarotRooms", roomId, "messages", "system-turn-order"), {
      uid: "system", username: "TAROCCHI", text: "Turn Order: " + turnOrder, system: true, createdAt: serverTimestamp(),
    }, { merge: true }).catch((chatError) => setError(chatError.message));
    setFirstNoticeOpen(true);
  }, [game?.roomId, game?.firstAskingUid]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = soundMuted ? 0 : musicVolume;
    if (room?.status === "ACTIVE" && game) void audio.play().catch(() => undefined);
    else audio.pause();
  }, [room?.status, game?.roomId, musicVolume, soundMuted]);

  useEffect(() => {
    window.localStorage.setItem("tarocchi-audio-preferences-v1", JSON.stringify({ musicVolume, sfxVolume, soundMuted }));
  }, [musicVolume, sfxVolume, soundMuted]);

  async function exitRoom() {
    if (joined) {
      try { await leaveTarotRoom(roomId); }
      catch (leaveError) { setError(leaveError instanceof Error ? leaveError.message : "Unable to leave the room cleanly."); }
    }
    router.push("/tarot-game/online");
  }

  async function sendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = chatText.trim();
    if (!text || !joined || !username || chatBusy) return;
    setChatBusy(true);
    try {
      await addDoc(collection(getTarotOnlineFirestore(), "tarotRooms", roomId, "messages"), {
        uid: userUid, username, text: text.slice(0, 500), system: false, createdAt: serverTimestamp(),
      });
      setChatText("");
    } catch (chatError) { setError(chatError instanceof Error ? chatError.message : "Unable to send message."); }
    finally { setChatBusy(false); }
  }

  async function playCard(cell: number) {
    if (!selectedCardId) return;
    try { await placeTarotOnlineCard(roomId, cell, selectedCardId); setSelectedCardId(null); setGameError(""); }
    catch (playError) { setGameError(playError instanceof Error ? playError.message : "Unable to play that card."); }
  }

  const activePlayers = players.filter((player) => player.role === "PLAYER");
  const spectators = players.filter((player) => player.role === "SPECTATOR");
  const canReturnToLobby = joined && myRole === "SPECTATOR";
  const playerOrder = game?.playerOrder ?? activePlayers.map((player) => player.uid);
  const displayNames = game?.playerNames ?? Object.fromEntries(activePlayers.map((player) => [player.uid, player.username]));
  const firstAskingName = game?.playerNames[game.firstAskingUid] ?? "A player";

  return (
    <main className="tarot-game-shell tarot-online-board-shell">
      <audio ref={audioRef} src="https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/Tarocchi%20Music.mp3" loop preload="auto" />
      <header className="tarot-topbar tarot-online-game-topbar">
        <div className="tarot-online-audio-anchor">
          <button type="button" className="tarot-online-audio-trigger" aria-label="Audio settings" onClick={() => setAudioOpen((open) => !open)}>♫</button>
          {audioOpen && <section className="tarot-online-audio-popup" aria-label="Audio settings">
            <div className="panel-kicker">AUDIO SETTINGS</div>
            <label className="setup-label" htmlFor="online-music-volume">Music Volume</label>
            <input id="online-music-volume" className="sidebar-volume" type="range" min="0" max="1" step="0.01" value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} />
            <label className="setup-label" htmlFor="online-sfx-volume">Sound Effect Volume</label>
            <input id="online-sfx-volume" className="sidebar-volume" type="range" min="0" max="2" step="0.01" value={sfxVolume} onChange={(event) => setSfxVolume(Number(event.target.value))} />
            <label className="sidebar-mute"><input type="checkbox" checked={soundMuted} onChange={() => setSoundMuted((muted) => !muted)} /><span>{soundMuted ? "Unmute audio" : "Mute audio"}</span></label>
          </section>}
        </div>
        <h1 className="tarot-header-title">TAROCCHI</h1>
        <span className="tarot-online-room-username">{username}</span>
      </header>

      {!room ? <p className="tarot-online-board-loading">{error || "Loading room…"}</p> : (
        <section className="tarot-game-layout tarot-online-game-layout">
          <aside className="tarot-sidebar tarot-online-chat-sidebar">
            <section className="tarot-panel tarot-online-chat-panel">
              <div className="panel-kicker">ROOM CHAT</div>
              <div className="tarot-online-chat-messages" aria-live="polite">
                {chatMessages.map((message) => <div className={"tarot-online-chat-message" + (message.system ? " is-system" : "")} key={message.id}>
                  <strong>{message.system ? "TAROCCHI" : message.username}</strong><p>{message.text}</p>
                </div>)}
                <div ref={chatEndRef} />
              </div>
              <form className="tarot-online-chat-form" onSubmit={sendChat}>
                <input aria-label="Chat message" maxLength={500} value={chatText} onChange={(event) => setChatText(event.target.value)} placeholder={joined ? "Write a message…" : "Join to chat"} disabled={!joined || chatBusy} />
                <button type="submit" disabled={!joined || chatBusy || !chatText.trim()}>SEND</button>
              </form>
            </section>
            {error && <p className="tarot-online-error" role="alert">{error}</p>}
          </aside>

          <div className="tarot-main-column tarot-online-board-column">
            <section className={"table-surface tarot-online-table-surface" + (room.status === "WAITING" ? " is-waiting" : "")}>
              <div className="tarot-online-table-meta">
                <span>{room.settings.playerCount} PLAYERS</span><span>{room.settings.timerMinutes} MIN TIMER</span><span>{room.settings.deckCount} {room.settings.deckCount === 1 ? "DECK" : "DECKS"}</span>
                {game?.phase === "building" && game.buildStartedAt && <strong>{String(Math.floor(Math.max(0, Math.ceil((game.buildStartedAt.toMillis() + game.timerSeconds * 1000 - clockNow) / 1000)) / 60)).padStart(2, "0")}:{String(Math.max(0, Math.ceil((game.buildStartedAt.toMillis() + game.timerSeconds * 1000 - clockNow) / 1000)) % 60).padStart(2, "0")}</strong>}
              </div>
              <div className="tarot-online-board-grid">
                {playerOrder.map((uid) => {
                  const playerBoard = game?.boards[uid] ?? [];
                  const isMine = uid === userUid;
                  return <div className={"player-zone tarot-online-seat-board" + (isMine ? " is-mine" : "")} key={uid}>
                    <div className="zone-head"><span className="player-avatar">{(displayNames[uid] ?? "P").charAt(0)}</span><div><strong>{displayNames[uid] ?? "Player"}</strong><small>{isMine ? "YOUR TABLE" : "PLAYER TABLE"}</small></div></div>
                    <div className="placement-grid">
                      {Array.from({ length: 35 }, (_, cell) => {
                        const placed = playerBoard.find((item) => item.cell === cell);
                        return <div key={cell} className={"placement-cell" + (placed ? " occupied" : "") + (isMine && selectedCardId && !placed ? " can-place" : "")} onClick={() => { if (isMine && !placed && game?.phase === "building") void playCard(cell); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const draggedId = event.dataTransfer.getData("text/plain"); if (isMine && !placed && draggedId && game?.phase === "building") { setSelectedCardId(draggedId); void placeTarotOnlineCard(roomId, cell, draggedId).then(() => setSelectedCardId(null)).catch((dropError) => setGameError(dropError instanceof Error ? dropError.message : "Unable to place that card.")); } }} role="button" tabIndex={0} aria-label={placed?.card.name ?? (isMine ? "Place selected card" : "Board space")}>
                          {placed && <OnlineCardFace card={placed.card} small /> }
                          {!placed && isMine && selectedCardId && <span className="cell-plus">+</span>}
                        </div>;
                      })}
                    </div>
                  </div>;
                })}
              </div>
              {room.status === "WAITING" && <div className="tarot-online-waiting-overlay"><p>Waiting to join<span className="tarot-online-dots"><i>.</i><i>.</i><i>.</i></span></p></div>}
              {room.status === "ACTIVE" && !game && <div className="tarot-online-waiting-overlay"><p>Initializing game<span className="tarot-online-dots"><i>.</i><i>.</i><i>.</i></span></p></div>}
            </section>

            {room.status === "ACTIVE" && game && myRole === "PLAYER" && <section className="hand-panel tarot-online-hand-panel">
              <div className="hand-heading"><span className="panel-kicker">YOUR HAND ({myHand.length})</span></div>
              <div className="hand-cards tarot-online-real-hand">
                {myHand.map((card) => <button type="button" draggable key={card.id} className={"tarot-online-hand-card" + (selectedCardId === card.id ? " is-selected" : "")} onDragStart={(event) => { event.dataTransfer.setData("text/plain", card.id); setSelectedCardId(card.id); }} onClick={() => setSelectedCardId(selectedCardId === card.id ? null : card.id)}>
                  <OnlineCardFace card={card} small /><small>{card.name}</small>
                </button>)}
              </div>
            </section>}
            {gameError && <p className="tarot-online-error" role="alert">{gameError}</p>}
          </div>
        </section>
      )}

      {room && !joined && <section className="tarot-online-join-gate">
        <label htmlFor="room-username">Choose your username</label>
        <input id="room-username" value={username} maxLength={12} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your name" />
        {room.status === "WAITING" ? <button onClick={() => void enter("PLAYER")} disabled={busy}>JOIN ROOM</button> : <button onClick={() => void enter("SPECTATOR")} disabled={busy}>WATCH GAME</button>}
      </section>}
      {canReturnToLobby && <button type="button" className="tarot-online-spectator-back" onClick={() => void exitRoom()}>BACK TO LOBBY</button>}
      {room && firstNoticeOpen && game && <div className="game-modal-backdrop first-asking-backdrop"><section className="game-modal first-asking-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">THE FIRST MOVE</p><h2>{firstAskingName} is the first to start an alliance.</h2>
        <button className="gold-button" onClick={() => { setFirstNoticeOpen(false); if (!soundMuted) void audioRef.current?.play().catch(() => undefined); }}>Continue</button>
      </section></div>}
    </main>
  );
}
