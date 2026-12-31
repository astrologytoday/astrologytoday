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
  advanceTarotOnlinePhaseIfExpired, initializeTarotOnlineGame, placeTarotOnlineCard, returnTarotOnlineCard,
  watchTarotOnlineGame, watchTarotOnlineHand, watchTarotOnlinePiles,
  submitTarotOnlineAllianceInvite, voteTarotOnlineAllianceInvite, passTarotOnlineAskingTurn,
  moveTarotOnlineAllianceCard, finishTarotOnlineAlliance, resolveTarotOnlineAllianceTimer, reorderTarotOnlineHand,
  resolveTarotOnlineHangedMan, resolveTarotOnlineJudgement, startNextTarotOnlineRound, runTarotOnlineAITakeover,
  type OnlineGameState, type OnlineTarotCard, type OnlineGamePiles,
} from "../../../../../../lib/tarot-online/game";
import { CardFace, cardInfoSymbols, displayCardTitle, formatCardConnections, normalizeCardName, riderWaiteDescription, type TarotCardData } from "../../../../../../lib/tarot-game/shared";
import "../../../tarot-game.css";
import "../../online.css";


type RoomChatMessage = {
  id: string; uid: string; username: string; text: string; system?: boolean; createdAt: Timestamp | null;
};

const ONLINE_ALLIANCE_TIMER_MS = 2 * 60 * 1000;

const USERNAME_COLORS = ["#a34d43", "#397a70", "#6b5ca5", "#a06a32", "#3970a5", "#8b4f7d", "#5f7d37", "#ad536d"];

function usernameColor(uid: string) {
  let hash = 0;
  for (let index = 0; index < uid.length; index++) hash = (hash * 31 + uid.charCodeAt(index)) | 0;
  return USERNAME_COLORS[Math.abs(hash) % USERNAME_COLORS.length];
}

function safeOnlineError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  return /firestore transactions require all reads to be executed before all writes/i.test(message)
    ? "The game is syncing. Please wait."
    : message || fallback;
}

export default function TarotOnlineRoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params.roomId;
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const chatSnapshotReadyRef = useRef(false);
  const playGameSoundRef = useRef<(kind: "card" | "place" | "button" | "chat" | "win" | "round-win" | "popup") => void>(() => {});
  const roundWinPlayedRef = useRef<string | null>(null);
  const popupStateRef = useRef<string[]>([]);
  const handCardNodesRef = useRef(new Map<string, HTMLButtonElement>());
  const dragMovedRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const cardInfoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const winPlayedRoomRef = useRef<string | null>(null);
  const [room, setRoom] = useState<TarotOnlineRoom | null>(null);
  const [roomLoaded, setRoomLoaded] = useState(false);
  const [players, setPlayers] = useState<TarotOnlinePlayer[]>([]);
  const [playersLoaded, setPlayersLoaded] = useState(false);
  const [username, setUsername] = useState("");
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [userUid, setUserUid] = useState("");
  const [game, setGame] = useState<OnlineGameState | null>(null);
  const [myHand, setMyHand] = useState<OnlineTarotCard[]>([]);
  const [drawPileCards, setDrawPileCards] = useState<OnlineTarotCard[]>([]);
  const [trashPileCards, setTrashPileCards] = useState<OnlineTarotCard[]>([]);
  const [prizePiles, setPrizePiles] = useState<Record<string, OnlineTarotCard[]>>({});
  const [allianceSelectedCard, setAllianceSelectedCard] = useState<{ uid: string; cell: number } | null>(null);
  const [deckViewerOpen, setDeckViewerOpen] = useState(false);
  const [trashViewerOpen, setTrashViewerOpen] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [draggedHandCardId, setDraggedHandCardId] = useState<string | null>(null);
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number } | null>(null);
  const [selectedInfoCard, setSelectedInfoCard] = useState<OnlineTarotCard | null>(null);
  const [cardInfoVisible, setCardInfoVisible] = useState(false);
  const [showAllOpponentBoards, setShowAllOpponentBoards] = useState(false);
  const [gameError, setGameError] = useState("");
  const [clockNow, setClockNow] = useState(Date.now());
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [peopleMenuOpen, setPeopleMenuOpen] = useState(false);
  const [mutedChatUsers, setMutedChatUsers] = useState<string[]>([]);
  const [chatSoundsMuted, setChatSoundsMuted] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [sfxVolume, setSfxVolume] = useState(2);
  const [soundMuted, setSoundMuted] = useState(false);
  const [firstNoticeOpen, setFirstNoticeOpen] = useState(false);
  const [hangedTargetsOpen, setHangedTargetsOpen] = useState(false);
  const [dismissedSpecialNoticeId, setDismissedSpecialNoticeId] = useState<string | null>(null);
  const [dismissedAllianceResultId, setDismissedAllianceResultId] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const leavingRef = useRef(false);
  const lastAiCoordinatorCheckRef = useRef(0);
  const firstNoticeShownRef = useRef(false);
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

  useEffect(() => watchTarotRoom(roomId, (nextRoom) => { setRoom(nextRoom); setRoomLoaded(true); }, (watchError) => setError(watchError.message)), [roomId]);

  useEffect(() => {
    if (roomLoaded && room === null && joined) router.replace("/tarocchi/online");
  }, [roomLoaded, room, joined, router]);
  useEffect(() => watchTarotRoomPlayers(roomId, (nextPlayers) => { setPlayers(nextPlayers); setPlayersLoaded(true); }, (watchError) => setError(watchError.message)), [roomId]);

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
      void leaveTarotRoom(roomId).catch(() => undefined).finally(() => router.push("/tarocchi/online"));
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
    if (!room || room.status !== "ACTIVE") return;
    return watchTarotOnlinePiles(roomId, (piles: OnlineGamePiles) => {
      setDrawPileCards(piles.drawPile);
      setTrashPileCards(piles.trashPile);
      setPrizePiles(piles.prizePiles);
    }, (watchError) => setGameError(watchError.message));
  }, [room?.status, roomId]);

  useEffect(() => {
    if (game?.phase !== "alliance") setAllianceSelectedCard(null);
    if (game?.phase !== "hanged") setHangedTargetsOpen(false);
    // Placement errors belong to the building phase, not later decision dialogs.
    if (game?.phase === "voting" || game?.phase === "judgement" || game?.phase === "hanged") setGameError("");
  }, [game?.phase]);

  useEffect(() => {
    if (!game) return;
    const updateClock = () => {
      const now = Date.now();
      setClockNow(now);
      if (game.phase === "building" && game.buildStartedAt) {
        const deadline = game.buildStartedAt.toMillis() + game.timerSeconds * 1000;
        if (now >= deadline) void advanceTarotOnlinePhaseIfExpired(roomId).catch((timerError) => setGameError(safeOnlineError(timerError, "Unable to advance the game timer.")));
      }
      if (playersLoaded) {
        const isFreshlyConnected = (uid: string) => {
          const player = players.find((entry) => entry.uid === uid);
          const lastSeen = player?.lastSeenAt?.toMillis() ?? player?.joinedAt?.toMillis() ?? 0;
          return !!player && player.connected && !player.aiControlled && (!lastSeen || now - lastSeen < 4 * 60 * 1000);
        };
        const resolverUid = game.playerOrder.find((uid) => isFreshlyConnected(uid));
        if (resolverUid === userUid && now - lastAiCoordinatorCheckRef.current >= 5000) {
          lastAiCoordinatorCheckRef.current = now;
          void runTarotOnlineAITakeover(roomId).catch((aiError) => {
            setGameError(safeOnlineError(aiError, "Unable to run the disconnected-player AI."));
          });
        }
        if (resolverUid === userUid && game.phase === "alliance" && game.allianceProposerUid) {
          const proposerConnected = isFreshlyConnected(game.allianceProposerUid);
          const allianceExpired = !!game.allianceStartedAt && now >= game.allianceStartedAt.toMillis() + ONLINE_ALLIANCE_TIMER_MS;
          if (!proposerConnected || allianceExpired) {
            void resolveTarotOnlineAllianceTimer(roomId, proposerConnected).catch((timerError) => setGameError(safeOnlineError(timerError, "Unable to resolve the alliance turn.")));
          }
        }
        if (resolverUid === userUid && ["asking", "voting", "judgement", "hanged"].includes(game.phase) && game.phaseStartedAt && now >= game.phaseStartedAt.toMillis() + ONLINE_ALLIANCE_TIMER_MS) {
          void resolveTarotOnlineAllianceTimer(roomId, true).catch((timerError) => setGameError(safeOnlineError(timerError, "Unable to advance the alliance turn.")));
        }
      }
    };
    updateClock();
    const interval = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(interval);
  }, [game?.phase, game?.buildStartedAt, game?.timerSeconds, game?.phaseStartedAt, game?.allianceStartedAt, game?.allianceProposerUid, game?.hangedHolderUid, game?.pendingInvite?.fromUid, players, playersLoaded, roomId, userUid]);

  useEffect(() => {
    if (!room || room.status !== "ACTIVE" || !userUid || room.creatorUid !== userUid) return;
    const seated = players.filter((player) => player.role === "PLAYER");
    if (seated.length !== room.settings.playerCount) return;
    void initializeTarotOnlineGame({ roomId, creatorUid: userUid, settings: room.settings, players: seated.map((player) => ({ uid: player.uid, username: player.username, role: player.role })) }).catch((initError) => setGameError(initError instanceof Error ? initError.message : "Unable to initialize game."));
  }, [room, players, userUid, roomId]);

  useEffect(() => {
    const db = getTarotOnlineFirestore();
    const messagesQuery = query(collection(db, "tarotRooms", roomId, "messages"), orderBy("createdAt", "asc"));
    chatSnapshotReadyRef.current = false;
    return onSnapshot(messagesQuery, (snapshot) => {
      if (chatSnapshotReadyRef.current) snapshot.docChanges().forEach((change) => {
        if (change.type !== "added") return;
        const data = change.doc.data();
        const senderUid = String(data.uid ?? "");
        if (data.system !== true && senderUid && senderUid !== userUid && !chatSoundsMuted && !mutedChatUsers.includes(senderUid)) playGameSoundRef.current("chat");
      });
      chatSnapshotReadyRef.current = true;
      setChatMessages(snapshot.docs.map((item) => {
        const data = item.data();
        return { id: item.id, uid: String(data.uid ?? ""), username: String(data.username ?? "Tarocchi"), text: String(data.text ?? ""), system: data.system === true, createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null };
      }));
    }, (chatError) => setError(chatError.message || "Unable to load chat."));
  }, [roomId, userUid, chatSoundsMuted, mutedChatUsers]);

  useEffect(() => {
    if (!game || !room || !game.playerOrder.length || !playersLoaded || !myRole) return;
    if (!firstNoticeShownRef.current) {
      firstNoticeShownRef.current = true;
      if (myRole !== "SPECTATOR") setFirstNoticeOpen(true);
    }
  }, [game?.roomId, game?.firstAskingUid, myRole, playersLoaded]);

  useEffect(() => {
    if (!joined || !game || game.phase !== "asking" || !game.currentAskerUid) return;
    const db = getTarotOnlineFirestore();
    const messageId = `system-alliance-turn-${game.round}-${game.askingCursor}`;
    const askerName = game.playerNames[game.currentAskerUid] ?? "Player";
    void setDoc(doc(db, "tarotRooms", roomId, "messages", messageId), {
      uid: "system", username: "TAROCCHI",
      text: askerName + ((game.alliances.find((team) => team.includes(game.currentAskerUid!)) ?? [game.currentAskerUid]).length > 1 ? " and their allies are deciding whether to expand the alliance." : " is deciding whether to join an alliance."),
      system: true, createdAt: serverTimestamp(),
    }, { merge: true }).catch((chatError) => setError(chatError.message));
  }, [joined, game?.phase, game?.round, game?.askingCursor, game?.currentAskerUid, roomId]);

  useEffect(() => { const panel = chatMessagesRef.current; if (panel) panel.scrollTo({ top: panel.scrollHeight, behavior: "smooth" }); }, [chatMessages]);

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

  async function invitePlayer(targetUid: string) {
    try { await submitTarotOnlineAllianceInvite(roomId, targetUid); setGameError(""); }
    catch (actionError) { setGameError(actionError instanceof Error ? actionError.message : "Unable to send the alliance invitation."); }
  }

  async function voteOnInvite(accept: boolean) {
    try { await voteTarotOnlineAllianceInvite(roomId, accept); setGameError(""); }
    catch (actionError) {
      setGameError(safeOnlineError(actionError, "Unable to submit your alliance vote."));
    }
  }

  async function passAllianceTurn() {
    try { await passTarotOnlineAskingTurn(roomId); setGameError(""); }
    catch (actionError) { setGameError(actionError instanceof Error ? actionError.message : "Unable to end your asking turn."); }
  }

  async function endAllianceTurn() {
    try { await finishTarotOnlineAlliance(roomId); setAllianceSelectedCard(null); setGameError(""); }
    catch (actionError) { setGameError(actionError instanceof Error ? actionError.message : "Unable to finish the alliance turn."); }
  }

  async function moveAllianceCard(fromUid: string, fromCell: number, toUid: string, toCell: number) {
    try {
      await moveTarotOnlineAllianceCard(roomId, fromUid, fromCell, toUid, toCell);
      setAllianceSelectedCard(null);
      setGameError("");
    } catch (actionError) { setGameError(actionError instanceof Error ? actionError.message : "Unable to move that alliance card."); }
  }

  async function resolveHanged(excludedUid: string | null) {
    try { await resolveTarotOnlineHangedMan(roomId, excludedUid); setGameError(""); }
    catch (actionError) { setGameError(actionError instanceof Error ? actionError.message : "Unable to resolve The Hanged Man."); }
  }

  async function continueRound() {
    try { await startNextTarotOnlineRound(roomId); setGameError(""); }
    catch (actionError) { setGameError(actionError instanceof Error ? actionError.message : "Unable to continue the game."); }
  }

  async function exitRoom() {
    if (joined) {
      try { await leaveTarotRoom(roomId); }
      catch (leaveError) { setError(leaveError instanceof Error ? leaveError.message : "Unable to leave the room cleanly."); }
    }
    router.push("/tarocchi/online");
  }

  async function exitToLeaderboards() {
    if (joined) {
      try { await leaveTarotRoom(roomId); }
      catch (leaveError) { setError(leaveError instanceof Error ? leaveError.message : "Unable to leave the room cleanly."); }
    }
    router.push("/tarocchi/online/leaderboards");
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

  function getAudioContext() {
    if (typeof window === "undefined") return null;
    if (!audioContextRef.current) {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return null;
      const context = new AudioContextClass();
      const master = context.createGain();
      master.gain.value = soundMuted ? 0 : sfxVolume;
      master.connect(context.destination);
      audioContextRef.current = context;
      masterGainRef.current = master;
    }
    if (audioContextRef.current.state === "suspended") void audioContextRef.current.resume();
    return audioContextRef.current;
  }

  function playGameSound(kind: "card" | "place" | "button" | "chat" | "win" | "round-win" | "popup") {
    const context = getAudioContext();
    const master = masterGainRef.current;
    if (!context || !master || soundMuted || sfxVolume <= 0) return;
    const now = context.currentTime;
    const playTone = (frequency: number, start: number, duration: number, volume: number, type: OscillatorType = "sine", endFrequency?: number) => {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.linearRampToValueAtTime(volume, start + Math.min(0.025, duration * 0.2));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(envelope);
      envelope.connect(master);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    };
    if (kind === "card") {
      const length = Math.floor(context.sampleRate * 0.16);
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const envelope = context.createGain();
      source.buffer = buffer;
      filter.type = "lowpass";
      filter.frequency.value = 1450;
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.linearRampToValueAtTime(0.085, now + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      source.connect(filter);
      filter.connect(envelope);
      envelope.connect(master);
      source.start(now);
      source.stop(now + 0.17);
    } else if (kind === "place") {
      playTone(145, now, 0.13, 0.15, "triangle", 82);
      playTone(440, now + 0.012, 0.075, 0.029);
    } else if (kind === "chat") {
      playTone(740, now, 0.11, 0.075, "sine", 880);
      playTone(988, now + 0.09, 0.13, 0.06, "sine", 1175);
    } else if (kind === "round-win") {
      [[659.25,0],[783.99,0.13],[987.77,0.27]].forEach(([frequency, offset]) => playTone(frequency, now + offset, 0.24, 0.045));
      playTone(523.25, now, 0.42, 0.022, "triangle");
    } else if (kind === "popup") {
      playTone(180, now, 0.11, 0.11, "triangle", 95);
      playTone(620, now + 0.008, 0.045, 0.035, "sine", 310);
    } else if (kind === "win") {
      [[523.25,0],[659.25,0.14],[783.99,0.28],[1046.5,0.48],[783.99,0.72],[1046.5,0.92],[1318.51,1.16]].forEach(([frequency, offset]) => playTone(frequency, now + offset, 0.58, 0.065));
      playTone(261.63, now, 1.45, 0.035, "triangle");
      playTone(392, now + 0.28, 1.2, 0.025, "sine");
    } else {
      playTone(523.25, now, 0.085, 0.029);
    }
  }

  playGameSoundRef.current = playGameSound;

  useEffect(() => {
    if (game?.phase !== "results" || !game.winningTeam.length) return;
    const roundKey = roomId + "-" + game.round;
    if (roundWinPlayedRef.current === roundKey) return;
    roundWinPlayedRef.current = roundKey;
    playGameSoundRef.current("round-win");
  }, [game?.phase, game?.round, game?.winningTeam.length, roomId]);

  useEffect(() => {
    if (game?.phase !== "gameover" || winPlayedRoomRef.current === roomId) return;
    winPlayedRoomRef.current = roomId;
    playGameSoundRef.current("win");
  }, [game?.phase, roomId]);

  useEffect(() => {
    if (!draggedHandCardId) return;
    const move = (event: PointerEvent) => {
      setDragPointer({ x: event.clientX, y: event.clientY });
      const start = dragStartRef.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 && !dragMovedRef.current) {
        dragMovedRef.current = true;
        playGameSoundRef.current("card");
      }
    };
    const finish = (event: PointerEvent) => {
      if (dragMovedRef.current && game?.phase === "building") {
        const pointerX = event.clientX;
        const pointerY = event.clientY;
        const cardRects = myHand.flatMap((card, index) => {
          const node = handCardNodesRef.current.get(card.id);
          return node ? [{ index, rect: node.getBoundingClientRect() }] : [];
        });
        if (cardRects.length) {
          const rowTop = Math.min(...cardRects.map(({ rect }) => rect.top));
          const rowBottom = Math.max(...cardRects.map(({ rect }) => rect.bottom));
          const rowLeft = Math.min(...cardRects.map(({ rect }) => rect.left));
          const rowRight = Math.max(...cardRects.map(({ rect }) => rect.right));
          if (pointerY >= rowTop - 12 && pointerY <= rowBottom + 12 && pointerX >= rowLeft - 12 && pointerX <= rowRight + 12) {
            const from = myHand.findIndex((card) => card.id === draggedHandCardId);
            const rowCenters = Array.from(new Set(cardRects.map(({ rect }) => Math.round(rect.top))))
              .map((top) => ({
                top,
                center: cardRects.filter(({ rect }) => Math.round(rect.top) === top)
                  .reduce((sum, item, _, list) => sum + item.rect.top / list.length + item.rect.height / (2 * list.length), 0),
              }));
            const nearestRow = rowCenters.reduce((best, row) =>
              Math.abs(pointerY - row.center) < Math.abs(pointerY - best.center) ? row : best
            );
            const rowCards = cardRects.filter(({ rect }) => Math.abs(rect.top - nearestRow.top) < 4).sort((a, b) => a.rect.left - b.rect.left);
            if (from >= 0 && rowCards.length) {
              let insertionIndex: number;
              const firstCenter = rowCards[0].rect.left + rowCards[0].rect.width / 2;
              const last = rowCards[rowCards.length - 1];
              const lastCenter = last.rect.left + last.rect.width / 2;
              if (pointerX < firstCenter) insertionIndex = rowCards[0].index;
              else if (pointerX > lastCenter) insertionIndex = last.index + 1;
              else {
                const nearest = rowCards.reduce((best, item) =>
                  Math.abs(pointerX - (item.rect.left + item.rect.width / 2)) <
                  Math.abs(pointerX - (best.rect.left + best.rect.width / 2)) ? item : best
                );
                insertionIndex = pointerX > nearest.rect.left + nearest.rect.width / 2 ? nearest.index + 1 : nearest.index;
              }
              const reordered = [...myHand];
              const [moving] = reordered.splice(from, 1);
              if (insertionIndex > from) insertionIndex--;
              insertionIndex = Math.max(0, Math.min(reordered.length, insertionIndex));
              if (insertionIndex !== from) {
                reordered.splice(insertionIndex, 0, moving);
                setMyHand(reordered);
                void reorderTarotOnlineHand(roomId, reordered.map((card) => card.id))
                  .catch((reorderError) => setGameError(reorderError instanceof Error ? reorderError.message : "Unable to sort your hand."));
              }
            }
          }
        }
      }
      setDraggedHandCardId(null);
      setDragPointer(null);
      dragStartRef.current = null;
    };
    const cancel = () => {
      setDraggedHandCardId(null);
      setDragPointer(null);
      dragStartRef.current = null;
      dragMovedRef.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [draggedHandCardId, game?.phase, myHand, roomId]);

  useEffect(() => () => {
    if (cardInfoTimerRef.current) clearTimeout(cardInfoTimerRef.current);
  }, []);

  useEffect(() => {
    if (masterGainRef.current) masterGainRef.current.gain.setTargetAtTime(soundMuted ? 0 : sfxVolume, audioContextRef.current?.currentTime ?? 0, 0.04);
  }, [sfxVolume, soundMuted]);

  useEffect(() => () => { void audioContextRef.current?.close(); }, []);

  async function playCard(cell: number) {
    if (!selectedCardId) return;
    try { await placeTarotOnlineCard(roomId, cell, selectedCardId); playGameSound("place"); setSelectedCardId(null); setGameError(""); }
    catch (playError) { setGameError(playError instanceof Error ? playError.message : "Unable to play that card."); }
  }

  async function returnCard(cell: number) {
    try { await returnTarotOnlineCard(roomId, cell); setGameError(""); }
    catch (returnError) { setGameError(returnError instanceof Error ? returnError.message : "Unable to return that card."); }
  }

  const activePlayers = players.filter((player) => player.role === "PLAYER");
  const spectators = players.filter((player) => player.role === "SPECTATOR");
  const canReturnToLobby = joined && myRole === "SPECTATOR";
  const playerOrder = game?.playerOrder ?? activePlayers.map((player) => player.uid);
  const displayNames = game?.playerNames ?? Object.fromEntries(activePlayers.map((player) => [player.uid, player.username]));
  const firstAskingName = game?.playerNames[game.firstAskingUid] ?? "A player";
  const sortedHand = myHand;
  const secondsLeft = game?.phase === "building" && game.buildStartedAt
    ? Math.max(0, Math.ceil((game.buildStartedAt.toMillis() + game.timerSeconds * 1000 - clockNow) / 1000))
    : ["asking", "voting", "judgement", "alliance", "hanged"].includes(game?.phase ?? "") && game?.phaseStartedAt
      ? Math.max(0, Math.ceil((game.phaseStartedAt.toMillis() + ONLINE_ALLIANCE_TIMER_MS - clockNow) / 1000))
      : null;
  const timerLabel = secondsLeft === null
    ? room?.status === "WAITING" ? `${String(room.settings.timerMinutes).padStart(2, "0")}:00` : "--:--"
    : `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;
  const isAllianceProposer = game?.phase === "alliance" && game.allianceProposerUid === userUid;
  // Always include the recorded proposer as a member of the active alliance.
  // This keeps proposer controls available even if an older room snapshot has
  // an incomplete allianceMembers array.
  const allianceMemberUids = new Set([
    ...(game?.allianceMembers ?? []),
    ...(game?.allianceProposerUid ? [game.allianceProposerUid] : []),
    ...(game?.allianceProposerUid
      ? game?.alliances.find((group) => group.includes(game.allianceProposerUid!)) ?? []
      : []),
  ]);
  const isAllianceMember = allianceMemberUids.has(userUid);
  const isCurrentAsker = game?.phase === "asking" && game.currentAskerUid === userUid;
  const shouldShowOpponentBoards = myRole === "SPECTATOR" || showAllOpponentBoards || game?.phase === "asking" || game?.phase === "voting" || game?.phase === "judgement" || game?.phase === "alliance";
  const activeInvite = game?.pendingInvite ?? null;
  const canVoteOnInvite = !!activeInvite && [...activeInvite.requestTeam, ...activeInvite.targetTeam].includes(userUid);
  const hasVotedOnInvite = !!activeInvite && typeof activeInvite.votes[userUid] === "boolean";
  const myAlliance = game?.alliances.find((group) => group.includes(userUid)) ?? [userUid];
  const previewSeatOrder = (() => {
    const seats = playerOrder;
    if (!seats.length) return [];
    const firstSeatIndex = Math.max(0, seats.indexOf(game?.firstAskingUid ?? seats[0]));
    return seats.map((_, index) => seats[(firstSeatIndex - index + seats.length) % seats.length]);
  })();
  const previewColumns = room && room.settings.playerCount <= 4 ? 2 : 4;

  useEffect(() => {
    const active = [
      showRules && "rules", deckViewerOpen && "deck", trashViewerOpen && "trash",
      audioOpen && "audio", peopleMenuOpen && "people", cardInfoVisible && "card-info",
      firstNoticeOpen && "first-notice",
      game?.phase === "voting" && activeInvite && canVoteOnInvite && (!hasVotedOnInvite || activeInvite.fromUid === userUid) ? "vote" : null,
      game?.phase === "judgement" && activeInvite?.fromUid === userUid ? "judgement" : null,
      game?.phase === "hanged" ? "hanged" : null,
      game?.phase === "results" && !trashViewerOpen ? "results" : null,
      game?.phase === "gameover" && !trashViewerOpen ? "gameover" : null,
      game?.specialCardNotice && dismissedSpecialNoticeId !== game.specialCardNotice.id ? "special-card" : null,
      game?.allianceResultNotice && game.allianceResultNotice.requesterUid === userUid && dismissedAllianceResultId !== game.allianceResultNotice.id ? "alliance-result" : null,
    ].filter((value): value is string => typeof value === "string");
    if (active.some((key) => !popupStateRef.current.includes(key))) playGameSoundRef.current("popup");
    popupStateRef.current = active;
  }, [showRules, deckViewerOpen, trashViewerOpen, audioOpen, peopleMenuOpen, cardInfoVisible, firstNoticeOpen, game?.phase, game?.specialCardNotice?.id, game?.allianceResultNotice?.id, dismissedSpecialNoticeId, dismissedAllianceResultId, activeInvite?.fromUid, canVoteOnInvite, hasVotedOnInvite, userUid, game?.finalRound]);


  return (
    <main className="tarot-game-shell tarot-online-board-shell" onClick={(event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest(".tarot-online-real-hand")) return;
      if (target.closest(".tarot-card")) playGameSound("card");
      else if (target.closest("button")) playGameSound("button");
    }}>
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
        <button type="button" className="tarot-online-room-username tarot-online-top-link" onClick={() => setShowRules(true)}>RULES</button>
      </header>

      {!room ? <p className="tarot-online-board-loading">{error || "Loading room…"}</p> : (
        <section className="tarot-game-layout tarot-online-game-layout">
          <aside className="tarot-sidebar tarot-online-chat-sidebar">
            <section className="tarot-panel tarot-online-chat-panel">
              <div className="tarot-online-chat-header"><button type="button" className="tarot-online-people-trigger" aria-expanded={peopleMenuOpen} onClick={() => setPeopleMenuOpen((open) => !open)}>{players.length} USERS</button><strong>{timerLabel}</strong></div>{peopleMenuOpen && <div className="tarot-online-people-menu" role="dialog" aria-label="People in this room"><div className="tarot-online-people-list">{players.map((person) => <div className="tarot-online-person-row" key={person.uid}><span style={{ color: usernameColor(person.uid) }}>{person.username}{person.uid === userUid ? " (You)" : ""}</span><button type="button" disabled={person.uid === userUid} onClick={() => setMutedChatUsers((current) => current.includes(person.uid) ? current.filter((uid) => uid !== person.uid) : [...current, person.uid])}>{mutedChatUsers.includes(person.uid) ? "UNMUTE" : "MUTE"}</button></div>)}</div><label className="tarot-online-mute-chat"><input type="checkbox" checked={chatSoundsMuted} onChange={(event) => setChatSoundsMuted(event.target.checked)} /><span>Mute chat sounds</span></label></div>}<div className="panel-kicker">ROOM CHAT</div>
              <div className="tarot-online-chat-messages" ref={chatMessagesRef} aria-live="polite">
                {chatMessages.filter((message) => message.system || message.uid === userUid || !mutedChatUsers.includes(message.uid)).map((message) => <div className={"tarot-online-chat-message" + (message.system ? " is-system" : "")} key={message.id}>
                  <strong style={message.system ? undefined : { color: usernameColor(message.uid) }}>{message.system ? "TAROCCHI" : message.username}</strong><p>{message.text}</p>
                </div>)}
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
              <div className={"player-zones building-phase-layout" + (shouldShowOpponentBoards ? " has-expanded-opponent" + (previewColumns === 2 ? " online-preview-small" : " online-preview-large") : "")}>
                {shouldShowOpponentBoards && <div className="opponent-previews">
                  {playerOrder.filter((uid) => uid !== userUid).map((uid) => {
                    const playerBoard = game?.boards[uid] ?? [];
                    const name = displayNames[uid] ?? "Player";
                    const player = players.find((entry) => entry.uid === uid);
                    const seatIndex = previewSeatOrder.indexOf(uid);
                    const sameAlliance = myAlliance.includes(uid);
                    const canProposeTo = isCurrentAsker && !sameAlliance && myRole === "PLAYER";
                    const allianceEditable = !!isAllianceProposer && allianceMemberUids.has(uid);
                    return <div className="player-zone opponent-zone" key={uid} style={shouldShowOpponentBoards ? {gridColumn: `${(seatIndex % previewColumns) + 1} / span 1`, gridRow: `${Math.floor(seatIndex / previewColumns) + 1} / span 1`} : undefined}>
                      <div className="zone-head"><span className="player-avatar opponent-avatar">{name.charAt(0)}</span><div><strong>{name}</strong><small>{player?.aiControlled ? "AI CONTROLLED" : sameAlliance ? "ALLIANCE MEMBER" : "PLAYER TABLE"}</small></div>
                        {canProposeTo && <button type="button" className="gold-button tarot-online-join-alliance" onClick={() => void invitePlayer(uid)}>JOIN ALLIANCE</button>}
                        {allianceEditable && <button type="button" className="gold-button tarot-online-end-alliance" onClick={() => void endAllianceTurn()}>END TURN</button>}
                      </div>
                      <div className="placement-grid">
                        {Array.from({ length: 35 }, (_, cell) => {
                          const placed = playerBoard.find((item) => item.cell === cell);
                          const selected = allianceSelectedCard?.uid === uid && allianceSelectedCard.cell === cell;
                          return <div key={cell} className={"placement-cell" + (placed ? " occupied" : "") + (allianceEditable ? " is-alliance-editable" : "") + (selected ? " is-alliance-selected" : "")}
                            onClick={() => {
                              if (!allianceEditable) return;
                              if (allianceSelectedCard) {
                                if (placed && allianceSelectedCard.uid === uid && allianceSelectedCard.cell === cell) { setAllianceSelectedCard(null); return; }
                                if (!placed) void moveAllianceCard(allianceSelectedCard.uid, allianceSelectedCard.cell, uid, cell);
                                else setAllianceSelectedCard({ uid, cell });
                              } else if (placed) setAllianceSelectedCard({ uid, cell });
                            }}
                            role={allianceEditable ? "button" : undefined} tabIndex={allianceEditable ? 0 : undefined}>
                            {placed && <CardFace card={placed.card as TarotCardData} small />}
                            {!placed && allianceEditable && <span className="cell-plus">+</span>}
                          </div>;
                        })}
                      </div>
                    </div>
                  })}
                </div>}
                {myRole !== "SPECTATOR" && !(room.status === "ACTIVE" && userUid && !playerOrder.includes(userUid)) && <div className="player-zone your-zone" style={{transform:shouldShowOpponentBoards ? "none" : "translate(-96px, 0px)", ...(shouldShowOpponentBoards ? {gridColumn:`${(Math.max(0, previewSeatOrder.indexOf(userUid)) % previewColumns) + 1} / span 1`,gridRow:`${Math.floor(Math.max(0, previewSeatOrder.indexOf(userUid)) / previewColumns) + 1} / span 1`} : {})}}>
                  <div className="zone-head"><span className="player-avatar">{(username || "P").charAt(0)}</span><div><strong>{username || "You"}</strong><small>{isAllianceMember ? "ALLIANCE MEMBER" : "YOUR TABLE"}</small></div>
                    {isCurrentAsker && <button type="button" className="quiet-button tarot-online-pass-turn" onClick={() => void passAllianceTurn()}>END TURN</button>}
                    {isAllianceProposer && <button type="button" className="gold-button tarot-online-end-alliance" onClick={() => void endAllianceTurn()}>END TURN</button>}
                  </div>
                  <div className="placement-grid">
                    {Array.from({ length: 35 }, (_, cell) => {
                      const placed = (game?.boards[userUid] ?? []).find((item) => item.cell === cell);
                      const allianceEditable = !!isAllianceProposer && allianceMemberUids.has(userUid);
                      const selected = allianceSelectedCard?.uid === userUid && allianceSelectedCard.cell === cell;
                      return <div key={cell} className={"placement-cell" + (placed ? " occupied" : "") + (!placed && selectedCardId && game?.phase === "building" ? " can-place" : "") + (allianceEditable ? " is-alliance-editable" : "") + (selected ? " is-alliance-selected" : "")}
                        onClick={() => {
                          if (allianceEditable) {
                            if (allianceSelectedCard) {
                              if (placed && allianceSelectedCard.uid === userUid && allianceSelectedCard.cell === cell) { setAllianceSelectedCard(null); return; }
                              if (!placed) void moveAllianceCard(allianceSelectedCard.uid, allianceSelectedCard.cell, userUid, cell);
                              else setAllianceSelectedCard({ uid: userUid, cell });
                            } else if (placed) setAllianceSelectedCard({ uid: userUid, cell });
                            return;
                          }
                          if (room.status !== "ACTIVE" || game?.phase !== "building" || myRole !== "PLAYER") return;
                          if (placed) void returnCard(cell); else void playCard(cell);
                        }}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => { event.preventDefault(); const draggedId = event.dataTransfer.getData("text/plain"); if (!placed && draggedId && game?.phase === "building" && myRole === "PLAYER") { setSelectedCardId(draggedId); void placeTarotOnlineCard(roomId, cell, draggedId).then(() => { playGameSound("place"); setSelectedCardId(null); }).catch((dropError) => setGameError(dropError instanceof Error ? dropError.message : "Unable to place that card.")); } }}
                        role="button" tabIndex={0} aria-label={placed?.card.name ?? "Place selected card"}>
                        {placed && <CardFace card={placed.card as TarotCardData} small />}
                        {!placed && (selectedCardId && game?.phase === "building" || allianceEditable) && <span className="cell-plus">+</span>}
                      </div>;
                    })}
                  </div>
                  <small className="zone-help">{room.status === "WAITING" ? "Your board will begin when all player seats are filled." : game?.phase === "building" ? "Select a card below, then choose a space. Click a placed card to return it to your hand." : isAllianceProposer ? "Select a card, then choose a + space on any alliance member’s grid. You have three minutes." : game?.phase === "asking" ? "Choose JOIN ALLIANCE on another player's board, or END TURN." : game?.phase === "alliance" ? "The alliance proposer is rearranging the shared fields." : "The building phase has ended."}</small>
                </div>}
                {showAllOpponentBoards && game?.phase === "building" && <button type="button" className="see-all-opponents" onClick={() => setShowAllOpponentBoards(false)}>Back to Building Phase</button>}
              </div>
              {game?.phase === "building" && !showAllOpponentBoards && myRole !== "SPECTATOR" && <div className="table-decks">
                <button type="button" className="table-deck-button prize-deck" onClick={() => setDeckViewerOpen(true)}><img src="https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/tarot%20deck.png" alt="" /><span>DECK</span><small>{drawPileCards.length} cards</small></button>
                <button type="button" className="table-deck-button trash-deck" onClick={() => setTrashViewerOpen(true)}><img src="https://pub-aaf69efb40de4f3c99e759fb275b11c9.r2.dev/tarot%20deck.png" alt="" /><span>TRASH PILE</span><small>{game.trashPileCount ?? 0} cards</small></button>
              </div>}
              {game?.phase === "building" && !showAllOpponentBoards && myRole !== "SPECTATOR" && <section className="game-activity building-activity card-information-panel" style={{position:"absolute",top:87,right:47,width:282,height:407,maxHeight:"none",translate:"24px 0px"}} aria-live="polite" aria-label="Card information">
                {selectedInfoCard && <div className={"card-information-details" + (cardInfoVisible ? " is-visible" : "")}>
                  <strong className="card-information-title">{displayCardTitle(selectedInfoCard.name)}</strong>
                  <div className="card-information-overview"><div className="card-info-card-wrap"><CardFace card={selectedInfoCard as TarotCardData} small />{cardInfoSymbols[normalizeCardName(selectedInfoCard.name)] && <span className="card-info-symbol" style={{right:-166,bottom:-176,fontSize:13,transform:"translate(1px, -6px)"}} aria-hidden="true">{cardInfoSymbols[normalizeCardName(selectedInfoCard.name)]}</span>}</div><p>{riderWaiteDescription(selectedInfoCard as TarotCardData)}</p></div>
                  {selectedInfoCard.name === "Judgement" || selectedInfoCard.name === "The Hanged Man" ? <><strong className="card-connections-heading" style={{marginTop:12,marginBottom:12}}>WILD CARD</strong><p className="wild-card-information">{selectedInfoCard.name === "Judgement" ? "If rejected from joining an alliance, the holder can enact this card to force the alliance." : "After a round has finished and prize cards are about to be distributed to the winners, the holder can enact this card to exclude one person from collecting prizes. Their prizes instead go to the trash pile."}</p></> : <><strong className="card-connections-heading" style={{marginTop:12,marginBottom:12}}>CARD CONNECTIONS</strong><ul className="card-connections-list" style={{gap:4}}>{formatCardConnections(selectedInfoCard as TarotCardData).map((name) => <li key={name}>{name}</li>)}</ul></>}
                </div>}<div className="card-information-footer-position"><div className="card-information-divider" /><p className={"card-placement-error" + (gameError ? " is-visible" : "")}>{gameError}</p></div>
              </section>}
              {!shouldShowOpponentBoards && <button type="button" className="preview-boards-bubble" style={{position:"absolute",right:227,bottom:38,width:112,transform:"translate(28px, 0px)"}} onClick={() => setShowAllOpponentBoards(true)}><span className="preview-boards-mini">{previewSeatOrder.filter((uid) => uid !== userUid).slice(0,4).map((uid) => <span className="preview-mini-board" key={uid}><b>{(displayNames[uid] ?? "P").slice(0,8)}</b><i>{Array.from({length:12},(_,cell)=><em key={cell}>{(game?.boards[uid] ?? []).some((item)=>item.cell===cell) ? "✦" : ""}</em>)}</i></span>)}</span><strong>PREVIEW BOARDS</strong></button>}
              {room.status === "WAITING" && <div className="tarot-online-waiting-overlay"><p>Waiting to join<span className="tarot-online-dots"><i>.</i><i>.</i><i>.</i></span></p></div>}
              {room.status === "ACTIVE" && !game && <div className="tarot-online-waiting-overlay"><p>Initializing game<span className="tarot-online-dots"><i>.</i><i>.</i><i>.</i></span></p></div>}
            </section>

            {room.status === "ACTIVE" && game && myRole === "PLAYER" && <section className="hand-panel tarot-online-hand-panel">
              <div className="hand-heading"><span className="panel-kicker">YOUR HAND ({myHand.length})</span></div>
              <div className="hand-cards tarot-online-real-hand">
                {sortedHand.map((card) => <CardFace
                  key={card.id}
                  card={card as TarotCardData}
                  draggable={true}
                  dragging={draggedHandCardId === card.id}
                  cardRef={(node) => { if (node) handCardNodesRef.current.set(card.id, node); else handCardNodesRef.current.delete(card.id); }}
                  onPointerDown={(event) => {
                    if (game?.phase !== "building" || event.button !== 0) return;
                    event.preventDefault();
                    dragMovedRef.current = false;
                    dragStartRef.current = { x: event.clientX, y: event.clientY };
                    setDraggedHandCardId(card.id);
                    setDragPointer({ x: event.clientX, y: event.clientY });
                  }}
                  onClick={() => {
                    if (game?.phase === "building" && !dragMovedRef.current) {
                      playGameSound("card");
                      setSelectedCardId(card.id === selectedCardId ? null : card.id);
                      setCardInfoVisible(false);
                      if (cardInfoTimerRef.current) clearTimeout(cardInfoTimerRef.current);
                      cardInfoTimerRef.current = setTimeout(() => {
                        setSelectedInfoCard(card);
                        cardInfoTimerRef.current = setTimeout(() => setCardInfoVisible(true), 20);
                      }, 300);
                    }
                    dragMovedRef.current = false;
                  }}
                  selected={selectedCardId === card.id}
                />)}
                {draggedHandCardId && dragPointer && myHand.some((card) => card.id === draggedHandCardId) && <div className="hand-drag-ghost" style={{ left: dragPointer.x, top: dragPointer.y }}><CardFace card={myHand.find((card) => card.id === draggedHandCardId)! as TarotCardData} /></div>}
              </div>
            </section>}
          </div>
        </section>
      )}

      {room && !joined && <section className="tarot-online-join-gate">
        <label htmlFor="room-username">Choose your username</label>
        <input id="room-username" value={username} maxLength={12} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your name" />
        {room.status === "WAITING" ? <button onClick={() => void enter("PLAYER")} disabled={busy}>JOIN ROOM</button> : <button onClick={() => void enter("SPECTATOR")} disabled={busy}>WATCH GAME</button>}
      </section>}
      {canReturnToLobby && <button type="button" className="tarot-online-spectator-back" onClick={() => void exitRoom()}>BACK TO LOBBY</button>}
      {showRules && <div className="game-modal-backdrop tarot-online-rules-backdrop"><section className="game-modal rules-modal tarot-online-rules-modal" role="dialog" aria-modal="true" aria-labelledby="tarot-online-rules-title">
        <div className="rules-text"><h2 id="tarot-rules-title">GAMEPLAY</h2><ol><li>Each player places cards on their grid to form connections. Connections are formed either vertically or horizontally.</li><li>Once the timer runs out, players can now connect their cards with one another to form alliances. Players must follow a turn order when asking another player to join their team. Each player can choose to form an alliance or remain alone.</li><li>The person or team who has the string of cards with the highest points wins the round.</li><li>After a round ends, grids are cleared and all of the cards are collected, shuffled, and distributed to the winners as prize cards.</li><li>Rounds continue until the deck is empty and no more than one player has cards left in their hand.</li><li>At the end of the game, each player counts the number of points in their prize pile. The person with the highest number of points is declared the winner.</li></ol><h2>RULES</h2><ol><li>Aces and Pages can connect to any card of the same suit, but not to other Aces and Pages.</li><li>Numerically, cards are grouped by II, III, IV, versus V, VI, VII, versus VIII, IX, X.</li><li>Suits are grouped by Swords &amp; Wands versus Cups &amp; Pentacles, e.g., the Knight of Swords can connect with the Knight of Wands.</li><li>Any card that is a II, III, or IV of Swords or Wands can be matched with any other card that is a II, III, or IV of Swords or Wands.</li><li>The Major Arcana cards are grouped by sign and planet. Any card that represents a planet will connect with a sign that belongs to the same planet and vice versa.</li><li>Any card that represents a sign will connect to a card that represents its own sign or its sister sign, e.g., Libra cards will match with Aries cards.</li><li>Cards can connect with up to four other cards, one for each side of the card; except for The Fool, which can only connect two cards.</li><li>Cards can be arranged in any way on a grid, but only the string of cards with the highest points counts towards the player or team’s final score for each round. Unconnected cards and strings with lower points value are not counted towards the player or team’s final score.</li><li>If a player has already formed an alliance by the time their turn comes around, any decision to form further alliances must be approved by a majority vote of the team members.</li></ol><h2>WILD CARDS</h2><ul><li><strong>The Fool:</strong> The Fool cannot connect to more than two cards, but can connect any two cards.</li><li><strong>The Hanged Man:</strong> After a round has finished and prize cards are about to be distributed to the winners, the holder can enact this card to exclude one person from collecting prizes. Their prizes instead go to the trash pile.</li><li><strong>The Last Judgement:</strong> If rejected from joining an alliance, the holder can enact this card to force the alliance.</li></ul><h2>CARD POINTS</h2><div className="rules-points-list"><div><span>MAJOR ARCANA</span><strong>8 points</strong></div><div><span>ROYALS</span><strong>5 points</strong></div><div><span>ACES</span><strong>5 points</strong></div><div><span>PAGES</span><strong>2 points</strong></div><div><span>NUMERALS</span><strong>1 point</strong></div><div><span>WILD CARDS</span><strong>0 points</strong></div></div></div>
        <button className="gold-button" onClick={() => setShowRules(false)}>Close</button>
      </section></div>}
      {deckViewerOpen && <div className="game-modal-backdrop"><section className="game-modal tarot-online-pile-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">DECK</p><h2>Cards remaining</h2><p>{drawPileCards.length} cards remaining in the deck</p>
        <div className="prize-pile-gallery">{drawPileCards.map((card, index) => <div key={card.id + "-deck-" + index}><CardFace card={card as TarotCardData} onClick={() => { setSelectedInfoCard(card); setCardInfoVisible(true); }} /><small>{card.name} · {card.points} pts</small></div>)}</div>
        <button className="quiet-button" onClick={() => setDeckViewerOpen(false)}>Close deck</button>
      </section></div>}
      {trashViewerOpen && <div className="game-modal-backdrop"><section className="game-modal tarot-online-pile-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">TRASH PILE</p><h2>Discarded cards</h2><p>{trashPileCards.length} cards · {trashPileCards.reduce((sum, card) => sum + card.points, 0)} points</p>
        {trashPileCards.length ? <div className="prize-pile-gallery">{trashPileCards.map((card, index) => <div key={card.id + "-trash-" + index}><CardFace card={card as TarotCardData} /><small>{card.name} · {card.points} pts</small></div>)}</div> : <p className="tarot-online-empty-pile">The trash pile is empty.</p>}
        <button className="quiet-button" onClick={() => setTrashViewerOpen(false)}>Close trash pile</button>
      </section></div>}
      {game?.phase === "voting" && activeInvite && canVoteOnInvite && (!hasVotedOnInvite || activeInvite.fromUid === userUid) && <div className="game-modal-backdrop"><section className="game-modal tarot-online-alliance-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">ALLIANCE INVITATION</p>
        <h2>{displayNames[activeInvite.fromUid] ?? "A player"} proposes an alliance</h2>
        <p>{activeInvite.requestTeam.map((uid) => displayNames[uid] ?? "Player").join(" + ")} invited {activeInvite.targetTeam.map((uid) => displayNames[uid] ?? "Player").join(" + ")}.</p>
        <div className="alliance-vote-list">
          {[...activeInvite.requestTeam, ...activeInvite.targetTeam].map((uid) => <div className="alliance-vote-card" key={uid}><span>{displayNames[uid] ?? "Player"}{uid === userUid ? " (You)" : ""}</span><strong>{typeof activeInvite.votes[uid] === "boolean" ? activeInvite.votes[uid] ? "ACCEPTED" : "REJECTED" : "PENDING"}</strong></div>)}
        </div>
        {gameError && gameError !== "That placement would create an invalid connection." && <p role="alert" style={{ color: "#b65b5b", marginTop: 12 }}>{gameError}</p>}
        {canVoteOnInvite && !hasVotedOnInvite && myRole === "PLAYER"
          ? <div className="modal-actions"><button className="quiet-button" onClick={() => void voteOnInvite(false)}>REJECT</button><button className="gold-button" onClick={() => void voteOnInvite(true)}>ACCEPT</button></div>
          : <p>{hasVotedOnInvite ? "Waiting for them to respond…" : "Waiting for the remaining votes…"}</p>}
      </section></div>}
      {game?.phase === "judgement" && activeInvite && activeInvite.fromUid === userUid && <div className="game-modal-backdrop"><section className="game-modal tarot-online-alliance-modal" role="dialog" aria-modal="true">
        {activeInvite.fromUid === userUid
          ? <><p className="panel-kicker">REQUEST DECLINED</p>
            <h2>{[...(activeInvite.requestTeam.filter((uid) => activeInvite.votes[uid] === false).length > activeInvite.requestTeam.length - (Math.floor(activeInvite.requestTeam.length / 2) + 1) ? [activeInvite.requestTeam] : []), ...(activeInvite.targetTeam.filter((uid) => activeInvite.votes[uid] === false).length > activeInvite.targetTeam.length - (Math.floor(activeInvite.targetTeam.length / 2) + 1) ? [activeInvite.targetTeam] : [])].map((team) => team.map((uid) => displayNames[uid] ?? "Player").join(" + ")).join(" + ")} rejected your request to join</h2>
            <div className="alliance-vote-list">{[activeInvite.requestTeam, activeInvite.targetTeam].filter((team) => team.some((uid) => activeInvite.votes[uid] === false) && team.filter((uid) => activeInvite.votes[uid] === false).length > team.length - (Math.floor(team.length / 2) + 1)).map((team) => {
              const yes = team.filter((uid) => activeInvite.votes[uid] === true).length;
              const required = Math.floor(team.length / 2) + 1;
              const label = team.map((uid) => displayNames[uid] ?? "Player").join(" + ");
              return <div className="alliance-vote-card" key={label}><span>{label}</span><strong>{yes} / {team.length}</strong><small>{required} votes required</small></div>;
            })}</div>
            <p>You still hold The Last Judgement. Would you like to use it?</p>
            <div className="modal-actions"><button className="quiet-button" onClick={() => void resolveTarotOnlineJudgement(roomId, false)}>No</button><button className="gold-button" onClick={() => void resolveTarotOnlineJudgement(roomId, true)}>Use The Last Judgement</button></div></>
          : <p>A player is deciding whether or not to use a Special Card.</p>}
      </section></div>}
      {game?.phase === "hanged" && <div className="game-modal-backdrop"><section className="game-modal tarot-online-alliance-modal" role="dialog" aria-modal="true">
        {game.hangedHolderUid === userUid
          ? <><p className="panel-kicker">SPECIAL CARD</p><h2>Use Hanged Man?</h2><p>Choose whether to prevent one member of the winning team from receiving prize cards this round.</p>{!hangedTargetsOpen
            ? <div className="modal-actions"><button className="quiet-button" onClick={() => void resolveHanged(null)}>No</button><button className="gold-button" onClick={() => game.hangedTargets.length === 1 ? void resolveHanged(game.hangedTargets[0]) : setHangedTargetsOpen(true)}>Yes</button></div>
            : <><p>Choose a player to exclude. Their share of the prize cards will go to the trash.</p><div className="exclude-options">{game.hangedTargets.map((uid) => <button key={uid} className="ask-button" onClick={() => void resolveHanged(uid)}>{displayNames[uid] ?? "Player"}</button>)}</div></>}</>
          : <p>A player is deciding whether or not to use a Special Card.</p>}
      </section></div>}
      {game?.phase === "results" && !trashViewerOpen && <div className="game-modal-backdrop"><section className="game-modal tarot-online-alliance-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">ROUND COMPLETE</p>
        <h2>{game.roundTie ? "Game tie" : game.winningTeam.length ? game.winningTeam.map((uid) => displayNames[uid] ?? "Player").join(" + ") + " won the round" : "No winning team"}</h2>
        <p>{game.roundTie || !game.winningTeam.length ? "No prize cards were awarded this round." : "Prize cards have been distributed among the winning team:"}</p>
        <div className="round-results-modal-list">{playerOrder.map((uid) => <div key={uid}><span>{displayNames[uid] ?? "Player"}</span><strong>{game.roundPrizeCounts[uid] ?? 0} cards · {game.roundAwards[uid] ?? 0} points</strong></div>)}</div>
        <p>{trashPileCards.length} cards in the trash pile. The playing fields remain visible so you can inspect every card before continuing.</p>
        <div className="modal-actions"><button className="gold-button" onClick={() => void continueRound()}>{game.finalRound ? "Finish game and reveal winner" : "Continue playing"}</button></div>
      </section></div>}
      {game?.allianceResultNotice && game.allianceResultNotice.requesterUid === userUid && dismissedAllianceResultId !== game.allianceResultNotice.id && <div className="game-modal-backdrop"><section className="game-modal tarot-online-alliance-modal" role="alertdialog" aria-modal="true" aria-labelledby="alliance-result-title">
        <p className="panel-kicker">REQUEST DECLINED</p>
        <h2 id="alliance-result-title">{game.allianceResultNotice.rejectedBy} rejected your request to join</h2>
        <p>Your asking turn is complete.</p>
        <div className="alliance-vote-list">{game.allianceResultNotice.votes.map((vote) => <div className="alliance-vote-card" key={vote.label}>
          <span>{vote.label}</span><strong>{vote.yes} / {vote.total}</strong><small>{vote.required} votes required</small>
        </div>)}</div>
        <button className="gold-button" onClick={() => setDismissedAllianceResultId(game.allianceResultNotice!.id)}>CONTINUE</button>
      </section></div>}
      {game?.specialCardNotice && dismissedSpecialNoticeId !== game.specialCardNotice.id && <div className="hanged-alert-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="online-special-card-title"><div className="hanged-alert-card">
        <p className="panel-kicker">SPECIAL CARD PLAYED</p>
        <h2 id="online-special-card-title">{game.specialCardNotice.card}</h2>
        <p><strong>{game.specialCardNotice.actorUid === userUid ? "You" : displayNames[game.specialCardNotice.actorUid] ?? "A player"}</strong> used {game.specialCardNotice.card} against <strong>{game.specialCardNotice.targetUid === userUid ? "you" : displayNames[game.specialCardNotice.targetUid] ?? "a player"}</strong>.</p>
        <p>{game.specialCardNotice.card === "The Hanged Man"
          ? (game.specialCardNotice.targetUid === userUid ? "You have" : (displayNames[game.specialCardNotice.targetUid] ?? "The player") + " has") + " been excluded from this round’s prize-card distribution. Their share will be sent to the trash pile."
          : game.specialCardNotice.actorUid === userUid
            ? "You can now form an alliance with " + (displayNames[game.specialCardNotice.targetUid] ?? "the player") + "."
            : (displayNames[game.specialCardNotice.actorUid] ?? "The proposer") + " can now form an alliance with " + (displayNames[game.specialCardNotice.targetUid] ?? "the player") + "."}</p>
        <button className="gold-button" onClick={() => setDismissedSpecialNoticeId(game.specialCardNotice?.id ?? null)}>Continue</button>
      </div></div>}
      {game?.phase === "gameover" && !trashViewerOpen && <div className="game-modal-backdrop"><section className="game-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">GAME COMPLETE</p>
        <div className="game-winner-announcement">
          <span className="game-winner-sparkle" aria-hidden="true">✦</span>
          <h2>{game.gameWinner === "TIE" ? "It's a Tie!" : game.gameWinner === userUid ? "You Won!" : (displayNames[game.gameWinner ?? ""] ?? "A player") + " wins!"}</h2>
          <span className="game-winner-sparkle" aria-hidden="true">✦</span>
        </div>
        {game.gameWinner === "TIE" && <p>{playerOrder.filter((uid) => (prizePiles[uid] ?? []).reduce((sum, card) => sum + card.points, 0) === Math.max(0, ...playerOrder.map((id) => (prizePiles[id] ?? []).reduce((sum, card) => sum + card.points, 0)))).map((uid) => displayNames[uid] ?? "Player").join(", ")}</p>}
        <div className="round-results-modal-list">{playerOrder.map((uid) => ({
          uid, cards: (prizePiles[uid] ?? []).length,
          points: (prizePiles[uid] ?? []).reduce((sum, card) => sum + card.points, 0),
        })).sort((a, b) => b.points - a.points || b.cards - a.cards).map((entry, index) =>
          <div key={entry.uid}><span>{index + 1}. {displayNames[entry.uid] ?? "Player"}</span><strong>{entry.cards} cards · {entry.points} points</strong></div>
        )}</div>
        <button className="gold-button" onClick={() => void exitToLeaderboards()}>LEADERBOARDS</button>
      </section></div>}
      {room && firstNoticeOpen && game && <div className="game-modal-backdrop first-asking-backdrop"><section className="game-modal first-asking-modal" role="dialog" aria-modal="true">
        <p className="panel-kicker">THE FIRST MOVE</p><h2>{firstAskingName} is the first to start an alliance.</h2>
        <button className="gold-button" onClick={() => { setFirstNoticeOpen(false); if (!soundMuted) void audioRef.current?.play().catch(() => undefined); }}>Continue</button>
      </section></div>}
    </main>
  );
}
