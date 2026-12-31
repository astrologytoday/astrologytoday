"use client";

import { getApps, initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signInAnonymously,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  query,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseApp } from "../firebase/config";

export type TarotRoomStatus = "WAITING" | "ACTIVE" | "COMPLETED";
export type TarotRoomSettings = {
  playerCount: number;
  timerMinutes: number;
  deckCount: number;
};
export type TarotOnlinePlayer = {
  uid: string;
  username: string;
  usernameLower: string;
  role: "PLAYER" | "SPECTATOR";
  joinedAt: Timestamp | null;
  lastSeenAt: Timestamp | null;
  connected: boolean;
  aiControlled: boolean;
};
export type TarotOnlineRoom = {
  id: string;
  name: string;
  creatorUid: string;
  creatorUsername: string;
  settings: TarotRoomSettings;
  status: TarotRoomStatus;
  playerCount: number;
  spectatorCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

const USERNAME_LEASE_MS = 90_000;
const ROOM_COLLECTION = "tarotRooms";
const USERNAME_COLLECTION = "tarotActiveUsernames";

const ROOM_PRESENCE_GRACE_MS = 90_000;
let abandonedRoomCleanupInFlight: Promise<number> | null = null;

async function deleteCollectionDocuments(db: ReturnType<typeof getFirestore>, path: string[]) {
  const target = collection(db, path.join("/"));
  while (true) {
    const snapshot = await getDocs(target);
    if (snapshot.empty) return;
    const batch = writeBatch(db);
    snapshot.docs.slice(0, 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
    if (snapshot.size <= 450) return;
  }
}

async function deleteTarotRoomArtifacts(db: ReturnType<typeof getFirestore>, roomId: string) {
  await Promise.all([
    deleteCollectionDocuments(db, [ROOM_COLLECTION, roomId, "players"]),
    deleteCollectionDocuments(db, [ROOM_COLLECTION, roomId, "messages"]),
    deleteCollectionDocuments(db, ["tarotGames", roomId, "hands"]),
    deleteCollectionDocuments(db, ["tarotGames", roomId, "private"]),
  ]);
  await deleteDoc(doc(db, "tarotGames", roomId)).catch(() => undefined);
}

/**
 * Free, lobby-triggered cleanup for rooms whose seated players have all stopped
 * sending presence heartbeats. No scheduled functions or paid services are used.
 */
async function runAbandonedRoomCleanup(): Promise<number> {
  const { db } = getOnlineFirebase();
  const roomsQuery = query(collection(db, ROOM_COLLECTION), where("status", "in", ["WAITING", "ACTIVE"]));
  const rooms = await getDocs(roomsQuery);
  let removedRooms = 0;
  for (const roomItem of rooms.docs) {
    const roomId = roomItem.id;
    const roomRef = doc(db, ROOM_COLLECTION, roomId);
    const initialUpdatedAt = roomItem.data().updatedAt instanceof Timestamp ? roomItem.data().updatedAt.toMillis() : null;
    const initialMembers = await getDocs(collection(db, ROOM_COLLECTION, roomId, "players"));
    const memberRefs = initialMembers.docs.map((member) => doc(db, ROOM_COLLECTION, roomId, "players", member.id));
    let roomDeleted = false;
    await runTransaction(db, async (transaction) => {
      roomDeleted = false;
      const currentRoom = await transaction.get(roomRef);
      if (!currentRoom.exists()) return;
      const currentUpdatedAt = currentRoom.data().updatedAt instanceof Timestamp ? currentRoom.data().updatedAt.toMillis() : null;
      // A room changed after the initial scan (for example, someone joined); recheck next time.
      if (currentUpdatedAt !== initialUpdatedAt) return;
      const memberSnapshots = await Promise.all(memberRefs.map((memberRef) => transaction.get(memberRef)));
      const now = Date.now();
      const presentMembers = memberSnapshots.filter((member) => member.exists());
      const activeMembers = presentMembers.filter((member) => {
        const data = member.data();
        const lastSeen = data.lastSeenAt instanceof Timestamp ? data.lastSeenAt : data.joinedAt instanceof Timestamp ? data.joinedAt : null;
        return !!lastSeen && now - lastSeen.toMillis() <= ROOM_PRESENCE_GRACE_MS;
      });
      const activePlayers = activeMembers.filter((member) => member.data().role === "PLAYER");
      const activeSpectators = activeMembers.filter((member) => member.data().role === "SPECTATOR");
      const roomDataForPresence = currentRoom.data();
      const staleMembers = presentMembers.filter((member) => !activeMembers.some((active) => active.id === member.id));
      const staleGamePlayers = roomDataForPresence.status === "ACTIVE" ? staleMembers.filter((member) => member.data().role === "PLAYER") : [];
      const cleanupMembers = staleMembers.filter((member) => !staleGamePlayers.some((player) => player.id === member.id));
      const claimEntries = presentMembers.flatMap((member) => {
        const usernameLower = String(member.data().usernameLower ?? "");
        return usernameLower ? [{ member, ref: doc(db, USERNAME_COLLECTION, usernameLower) }] : [];
      });
      const claimSnapshots = await Promise.all(claimEntries.map((entry) => transaction.get(entry.ref)));
      const releaseClaimsFor = (members: typeof presentMembers) => {
        const memberIds = new Set(members.map((member) => member.id));
        claimEntries.forEach((entry, index) => {
          const claim = claimSnapshots[index];
          if (memberIds.has(entry.member.id) && claim.exists() && claim.data().uid === entry.member.id) transaction.delete(entry.ref);
        });
      };
      if (activePlayers.length === 0) {
        releaseClaimsFor(presentMembers);
        presentMembers.forEach((member) => transaction.delete(member.ref));
        transaction.delete(roomRef);
        roomDeleted = true;
        return;
      }
      releaseClaimsFor([...cleanupMembers, ...staleGamePlayers]);
      cleanupMembers.forEach((member) => transaction.delete(member.ref));
      staleGamePlayers.forEach((member) => transaction.update(member.ref, { connected: false, aiControlled: true, aiControlledAt: serverTimestamp() }));
      const roomData = currentRoom.data();
      const activeCreator = activePlayers.some((member) => member.id === roomData.creatorUid);
      const nextCreator = activeCreator ? null : [...activePlayers].sort((a, b) => {
        const aTime = a.data().joinedAt instanceof Timestamp ? a.data().joinedAt.toMillis() : 0;
        const bTime = b.data().joinedAt instanceof Timestamp ? b.data().joinedAt.toMillis() : 0;
        return aTime - bTime;
      })[0];
      if (cleanupMembers.length > 0 || staleGamePlayers.length > 0 || Number(roomData.playerCount ?? 0) !== (roomData.status === "ACTIVE" ? presentMembers.filter((member) => member.data().role === "PLAYER").length : activePlayers.length) || Number(roomData.spectatorCount ?? 0) !== activeSpectators.length || nextCreator) {
        const update: Record<string, unknown> = {
          playerCount: roomData.status === "ACTIVE" ? presentMembers.filter((member) => member.data().role === "PLAYER").length : activePlayers.length,
          spectatorCount: activeSpectators.length,
          updatedAt: serverTimestamp(),
        };
        if (nextCreator) {
          update.creatorUid = nextCreator.id;
          update.creatorUsername = String(nextCreator.data().username ?? "");
        }
        transaction.update(roomRef, update);
      }
    });
    if (roomDeleted) {
      removedRooms += 1;
      await deleteTarotRoomArtifacts(db, roomId).catch(() => undefined);
    }
  }
  return removedRooms;
}

/** Runs abandoned-room cleanup once per browser tab at a time. */
export function cleanupAbandonedTarotRooms(): Promise<number> {
  if (abandonedRoomCleanupInFlight) return abandonedRoomCleanupInFlight;
  abandonedRoomCleanupInFlight = runAbandonedRoomCleanup().finally(() => {
    abandonedRoomCleanupInFlight = null;
  });
  return abandonedRoomCleanupInFlight;
}


let onlineAuthReady: Promise<User> | null = null;

export function getTarotOnlineFirestore() {
  return getOnlineFirebase().db;
}

function getOnlineFirebase() {
  const defaultApp = getFirebaseApp();
  if (!defaultApp) throw new Error("Firebase is not configured for Tarocchi online play.");

  const existing = getApps().find((app) => app.name === "tarot-online-session");
  const app = existing ?? initializeApp(defaultApp.options, "tarot-online-session");
  return {
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

/** Uses a separate Firebase app so Practice/LIFESPACE authentication persistence is not changed. */
export async function getTarotOnlineUser() {
  const { auth } = getOnlineFirebase();
  if (!onlineAuthReady) {
    onlineAuthReady = (async () => {
      await auth.authStateReady();
      await setPersistence(auth, browserLocalPersistence);
      if (auth.currentUser) return auth.currentUser;
      const credential = await signInAnonymously(auth);
      return credential.user;
    })().catch((error) => {
      onlineAuthReady = null;
      throw error;
    });
  }

  return onlineAuthReady;
}

export function normalizeTarotUsername(input: string) {
  const words = input
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 12)
    .toLocaleLowerCase()
    .split(" ")
    .filter(Boolean);

  const username = words
    .map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1))
    .join(" ");

  return {
    username,
    usernameLower: username.toLocaleLowerCase(),
    valid: username.length > 0 && username.length <= 12,
  };
}

function roomFromSnapshot(id: string, data: Record<string, unknown>): TarotOnlineRoom {
  const settings = (data.settings ?? {}) as Partial<TarotRoomSettings>;
  return {
    id,
    name: String(data.name ?? "Tarocchi Room"),
    creatorUid: String(data.creatorUid ?? ""),
    creatorUsername: String(data.creatorUsername ?? ""),
    settings: {
      playerCount: Number(settings.playerCount ?? 4),
      timerMinutes: Number(settings.timerMinutes ?? 3),
      deckCount: Number(settings.deckCount ?? 1),
    },
    status: (data.status as TarotRoomStatus) ?? "WAITING",
    playerCount: Number(data.playerCount ?? 0),
    spectatorCount: Number(data.spectatorCount ?? 0),
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
    updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
  };
}

/**
 * Claims a globally unique username using a short lease.
 * Firestore Security Rules must restrict writes to authenticated owners and validate
 * claim ownership; client transactions alone are not a security boundary.
 */
export async function claimTarotUsername(input: string) {
  const { db } = getOnlineFirebase();
  const user = await getTarotOnlineUser();
  const normalized = normalizeTarotUsername(input);
  if (!normalized.valid) throw new Error("Enter a username with 1–12 characters.");

  const claimRef = doc(db, USERNAME_COLLECTION, normalized.usernameLower);
  const now = Date.now();

  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(claimRef);
    const existingData = existing.data();
    const expiresAtMs = Number(existingData?.expiresAtMs ?? 0);
    const existingUid = String(existingData?.uid ?? "");

    if (existing.exists() && expiresAtMs > now && existingUid !== user.uid) {
      throw new Error("That username is already in use. Please choose another.");
    }

    transaction.set(claimRef, {
      uid: user.uid,
      username: normalized.username,
      usernameLower: normalized.usernameLower,
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAtMs: now + USERNAME_LEASE_MS,
    });
  });

  return { uid: user.uid, ...normalized };
}

export async function refreshTarotUsernameLease(username: string) {
  const { db } = getOnlineFirebase();
  const user = await getTarotOnlineUser();
  const normalized = normalizeTarotUsername(username);
  if (!normalized.valid) return;

  const claimRef = doc(db, USERNAME_COLLECTION, normalized.usernameLower);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(claimRef);
    if (!snapshot.exists() || snapshot.data().uid !== user.uid) {
      throw new Error("Your username session has expired. Please claim your username again.");
    }
    transaction.update(claimRef, {
      updatedAt: serverTimestamp(),
      expiresAtMs: Date.now() + USERNAME_LEASE_MS,
    });
  });
}

export async function releaseTarotUsername(username: string) {
  const { db } = getOnlineFirebase();
  const user = await getTarotOnlineUser();
  const normalized = normalizeTarotUsername(username);
  if (!normalized.valid) return;

  const claimRef = doc(db, USERNAME_COLLECTION, normalized.usernameLower);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(claimRef);
    if (snapshot.exists() && snapshot.data().uid === user.uid) {
      transaction.delete(claimRef);
    }
  });
}

export function watchTarotRooms(
  callback: (rooms: TarotOnlineRoom[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getOnlineFirebase();
  const roomsQuery = query(
    collection(db, ROOM_COLLECTION),
    where("status", "in", ["WAITING", "ACTIVE"]),
  );

  return onSnapshot(
    roomsQuery,
    (snapshot) => callback(snapshot.docs.map((item) => roomFromSnapshot(item.id, item.data()))),
    (error) => onError?.(error),
  );
}

async function createTarotRoomInternal(input: {
  username: string;
  playerCount: number;
  timerMinutes: number;
  deckCount: number;
}) {
  await cleanupAbandonedTarotRooms().catch(() => 0);
  const { db } = getOnlineFirebase();
  const user = await getTarotOnlineUser();
  const normalized = await claimTarotUsername(input.username);

  if (![3, 4, 5, 6, 7, 8].includes(input.playerCount)) {
    throw new Error("Choose between 3 and 8 players.");
  }
  if (![1, 2, 3, 4, 5].includes(input.timerMinutes)) {
    throw new Error("Choose a timer between 1 and 5 minutes.");
  }
  if (![1, 2, 3, 4].includes(input.deckCount)) {
    throw new Error("Choose between 1 and 4 decks.");
  }

  const roomRef = doc(collection(db, ROOM_COLLECTION));
  const creatorRef = doc(db, ROOM_COLLECTION, roomRef.id, "players", user.uid);

  await runTransaction(db, async (transaction) => {
    const claimRef = doc(db, USERNAME_COLLECTION, normalized.usernameLower);
    const claim = await transaction.get(claimRef);
    if (!claim.exists() || claim.data().uid !== user.uid) {
      throw new Error("Your username reservation expired. Please try again.");
    }

    transaction.set(roomRef, {
      name: normalized.username + "'s Room",
      creatorUid: user.uid,
      creatorUsername: normalized.username,
      settings: {
        playerCount: input.playerCount,
        timerMinutes: input.timerMinutes,
        deckCount: input.deckCount,
      },
      status: "WAITING" satisfies TarotRoomStatus,
      playerCount: 1,
      spectatorCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.set(creatorRef, {
      uid: user.uid,
      username: normalized.username,
      usernameLower: normalized.usernameLower,
      role: "PLAYER",
      connected: true,
      aiControlled: false,
      joinedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    });
    transaction.set(doc(collection(db, ROOM_COLLECTION, roomRef.id, "messages")), {
      uid: "system", username: "TAROCCHI",
      text: normalized.username + " has joined the room",
      system: true, createdAt: serverTimestamp(),
    });
  });

  return { roomId: roomRef.id, username: normalized.username, uid: user.uid };
}


let createRoomInFlight: Promise<{ roomId: string; username: string; uid: string }> | null = null;

/** Deduplicates rapid double-clicks and repeated submit events in the same tab. */
export function createTarotRoom(input: {
  username: string;
  playerCount: number;
  timerMinutes: number;
  deckCount: number;
}) {
  if (createRoomInFlight) return createRoomInFlight;
  createRoomInFlight = createTarotRoomInternal(input).finally(() => {
    createRoomInFlight = null;
  });
  return createRoomInFlight;
}

export async function joinTarotRoom(roomId: string, username: string, role: "PLAYER" | "SPECTATOR" = "PLAYER") {
  const { db } = getOnlineFirebase();
  const user = await getTarotOnlineUser();
  const normalized = await claimTarotUsername(username);
  const roomRef = doc(db, ROOM_COLLECTION, roomId);
  const playerRef = doc(db, ROOM_COLLECTION, roomId, "players", user.uid);

  await runTransaction(db, async (transaction) => {
    const [roomSnapshot, playerSnapshot] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(playerRef),
    ]);

    if (!roomSnapshot.exists()) throw new Error("This room no longer exists.");
    const room = roomSnapshot.data();
    const status = room.status as TarotRoomStatus;
    const settings = room.settings as TarotRoomSettings;

    if (playerSnapshot.exists()) {
      transaction.update(playerRef, { connected: true, aiControlled: false, aiControllerUid: null, aiBuildRound: null, leftAt: null, lastSeenAt: serverTimestamp() });
      return;
    }

    if (role === "PLAYER") {
      if (status !== "WAITING") throw new Error("This game has already started. You can watch instead.");
      if (Number(room.playerCount ?? 0) >= settings.playerCount) throw new Error("This room is full.");
      transaction.set(playerRef, {
        uid: user.uid,
        username: normalized.username,
        usernameLower: normalized.usernameLower,
        role,
        connected: true,
        aiControlled: false,
        joinedAt: serverTimestamp(),
      });
      transaction.set(doc(collection(db, ROOM_COLLECTION, roomId, "messages")), {
        uid: "system", username: "TAROCCHI",
        text: normalized.username + " has joined the room",
        system: true, createdAt: serverTimestamp(),
      });
      const nextPlayerCount = Number(room.playerCount ?? 0) + 1;
      transaction.update(roomRef, {
        playerCount: nextPlayerCount,
        status: nextPlayerCount >= settings.playerCount ? "ACTIVE" : "WAITING",
        startedAt: nextPlayerCount >= settings.playerCount ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    } else {
      if (Number(room.spectatorCount ?? 0) >= 20) throw new Error("This room has reached its spectator limit.");
      transaction.set(playerRef, {
        uid: user.uid,
        username: normalized.username,
        usernameLower: normalized.usernameLower,
        role,
        connected: true,
        joinedAt: serverTimestamp(),
      });
      transaction.set(doc(collection(db, ROOM_COLLECTION, roomId, "messages")), {
        uid: "system", username: "TAROCCHI",
        text: normalized.username + " has joined the room",
        system: true, createdAt: serverTimestamp(),
      });
      transaction.update(roomRef, {
        spectatorCount: Number(room.spectatorCount ?? 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
  });

  return { roomId, username: normalized.username, uid: user.uid, role };
}

export function watchTarotRoomPlayers(
  roomId: string,
  callback: (players: TarotOnlinePlayer[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getOnlineFirebase();
  return onSnapshot(
    collection(db, ROOM_COLLECTION, roomId, "players"),
    (snapshot) => callback(snapshot.docs.map((item) => {
      const data = item.data();
      return {
        uid: item.id,
        username: String(data.username ?? ""),
        usernameLower: String(data.usernameLower ?? ""),
        role: data.role === "SPECTATOR" ? "SPECTATOR" : "PLAYER",
        joinedAt: data.joinedAt instanceof Timestamp ? data.joinedAt : null,
        lastSeenAt: data.lastSeenAt instanceof Timestamp ? data.lastSeenAt : null,
        connected: Boolean(data.connected),
        aiControlled: Boolean(data.aiControlled),
      };
    })),
    (error) => onError?.(error),
  );
}

export async function getTarotRoom(roomId: string) {
  const { db } = getOnlineFirebase();
  const snapshot = await getDoc(doc(db, ROOM_COLLECTION, roomId));
  return snapshot.exists() ? roomFromSnapshot(snapshot.id, snapshot.data()) : null;
}

/** Best-effort page-exit cleanup; the lease expiry is the fallback if the browser is terminated. */
export function attachTarotUsernameExitCleanup(username: string, roomId?: string) {
  const handler = () => {
    // Best effort: pagehide is not guaranteed to wait for network work.
    // The username lease remains the fallback if the browser is terminated.
    if (roomId) {
      void leaveTarotRoom(roomId).catch(() => undefined);
    } else {
      void releaseTarotUsername(username).catch(() => undefined);
    }
  };
  window.addEventListener("pagehide", handler);
  return () => window.removeEventListener("pagehide", handler);
}


/** Refreshes the username lease and room presence while the player is on the site. */
export function startTarotPresenceHeartbeat(roomId: string, username: string) {
  const { db } = getOnlineFirebase();
  let stopped = false;

  const beat = async () => {
    if (stopped) return;
    try {
      const user = await getTarotOnlineUser();
      await refreshTarotUsernameLease(username);
      const playerRef = doc(db, ROOM_COLLECTION, roomId, "players", user.uid);
      await runTransaction(db, async (transaction) => {
        const player = await transaction.get(playerRef);
        if (player.exists()) {
          const wasAiControlled = player.data().aiControlled === true;
          transaction.update(playerRef, {
            connected: true,
            aiControlled: false,
            aiControllerUid: null,
            ...(wasAiControlled ? { aiBuildRound: null } : {}),
            lastSeenAt: serverTimestamp(),
          });
          if (wasAiControlled) {
            transaction.set(doc(collection(db, ROOM_COLLECTION, roomId, "messages")), {
              uid: "system",
              username: "TAROCCHI",
              text: String(player.data().username ?? "A player") + " has reconnected.",
              system: true,
              createdAt: serverTimestamp(),
            });
          }
        }
      });
    } catch {
      // A later heartbeat can recover from transient network interruptions.
    }
  };

  void beat();
  const interval = window.setInterval(() => void beat(), 10_000);
  return () => {
    stopped = true;
    window.clearInterval(interval);
  };
}


export function watchTarotRoom(
  roomId: string,
  callback: (room: TarotOnlineRoom | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getOnlineFirebase();
  return onSnapshot(
    doc(db, ROOM_COLLECTION, roomId),
    (snapshot) => callback(snapshot.exists() ? roomFromSnapshot(snapshot.id, snapshot.data()) : null),
    (error) => onError?.(error),
  );
}


/** Removes the current member from a room and reconciles seat counts atomically. */
export async function leaveTarotRoom(roomId: string) {
  const { db } = getOnlineFirebase();
  const user = await getTarotOnlineUser();
  const roomRef = doc(db, ROOM_COLLECTION, roomId);
  const memberRef = doc(db, ROOM_COLLECTION, roomId, "players", user.uid);
  let releasedUsername = "";
  let roomDeleted = false;
  const existingMembers = await getDocs(collection(db, ROOM_COLLECTION, roomId, "players"));
  await runTransaction(db, async (transaction) => {
    const [roomSnap, memberSnap] = await Promise.all([
      transaction.get(roomRef),
      transaction.get(memberRef),
    ]);
    if (!roomSnap.exists() || !memberSnap.exists()) return;
    const room = roomSnap.data();
    const member = memberSnap.data();
    releasedUsername = String(member.username ?? "");
    const isPlayer = member.role === "PLAYER";
    if (isPlayer && room.status === "ACTIVE") {
      transaction.update(memberRef, {
        connected: false, aiControlled: true, leftAt: serverTimestamp(),
        aiControlledAt: serverTimestamp(), lastSeenAt: serverTimestamp(),
      });
      releasedUsername = String(member.username ?? "");
      return;
    }
    const nextCreator = existingMembers.docs
      .filter((item) => item.id !== user.uid && item.data().role === "PLAYER")
      .sort((a, b) => {
        const aTime = a.data().joinedAt instanceof Timestamp ? a.data().joinedAt.toMillis() : 0;
        const bTime = b.data().joinedAt instanceof Timestamp ? b.data().joinedAt.toMillis() : 0;
        return aTime - bTime;
      })[0];
    const nextPlayers = Math.max(0, Number(room.playerCount ?? 0) - (isPlayer ? 1 : 0));
    const nextSpectators = Math.max(0, Number(room.spectatorCount ?? 0) - (isPlayer ? 0 : 1));
    transaction.delete(memberRef);
    if (isPlayer && nextPlayers === 0) {
      transaction.delete(roomRef);
      roomDeleted = true;
    } else {
      const update: Record<string, unknown> = {
        playerCount: nextPlayers,
        spectatorCount: nextSpectators,
        updatedAt: serverTimestamp(),
      };
      if (isPlayer && room.creatorUid === user.uid) {
        update.creatorUid = nextCreator?.id ?? "";
        update.creatorUsername = String(nextCreator?.data().username ?? "");
      }
      transaction.update(roomRef, update);
    }
  });
  if (releasedUsername) await releaseTarotUsername(releasedUsername).catch(() => undefined);
  if (roomDeleted) await deleteTarotRoomArtifacts(db, roomId).catch(() => undefined);
}

export type TarotLeaderboardEntry = { id: string; username: string; score: number; winRate: number };

/** Watches the clean-slate leaderboard: best single-game score and win percentage. */
export function watchTarotLeaderboards(
  callback: (entries: TarotLeaderboardEntry[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getOnlineFirebase();
  const leaderboardQuery = query(collection(db, "tarotLeaderboardsV2"), orderBy("score", "desc"), limit(500));
  return onSnapshot(leaderboardQuery, (snapshot) => callback(snapshot.docs.map((item) => {
    const data = item.data();
    const gamesPlayed = Number(data.gamesPlayed ?? 0);
    const wins = Number(data.wins ?? 0);
    return { id: item.id, username: String(data.username ?? "Unknown"), score: Number(data.score ?? 0), winRate: gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0 };
  })), (error) => onError?.(error));
}
