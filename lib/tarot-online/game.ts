"use client";

import {
  doc, onSnapshot, runTransaction, serverTimestamp, Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { getTarotOnlineUser, getTarotOnlineFirestore } from "./online";
import { buildDeck, canConnect, shuffle, type TarotCardData } from "../tarot-game/shared";

export type OnlineTarotCard = TarotCardData;
export type OnlineBoardCard = { card: OnlineTarotCard; cell: number; ownerUid: string };
export type OnlineGamePhase = "building" | "asking" | "results" | "gameover";
export type OnlineGameState = {
  roomId: string;
  status: "ACTIVE" | "COMPLETED";
  phase: OnlineGamePhase;
  round: number;
  playerOrder: string[];
  playerNames: Record<string, string>;
  boards: Record<string, OnlineBoardCard[]>;
  handCounts: Record<string, number>;
  drawPileCount: number;
  trashPileCount: number;
  firstAskingUid: string;
  dealerIndex: number;
  secondsRemaining: number;
  timerSeconds: number;
  buildStartedAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

const GAME_COLLECTION = "tarotGames";

function onlinePlacementIsValid(card: OnlineTarotCard, cell: number, field: OnlineBoardCard[]) {
  const col = cell % 7;
  const adjacentCells = [
    ...(cell >= 7 ? [cell - 7] : []),
    ...(cell < 28 ? [cell + 7] : []),
    ...(col > 0 ? [cell - 1] : []),
    ...(col < 6 ? [cell + 1] : []),
  ];
  const adjacent = adjacentCells.map((n) => field.find((item) => item.cell === n)).filter(Boolean) as OnlineBoardCard[];
  // Match Practice: a card may be placed anywhere on the grid, including as a single card.
  if (!adjacent.every((item) => canConnect(card,item.card))) return false;
  if (card.name === "The Fool" && adjacent.length > 2) return false;
  for (const neighbour of adjacent) {
    if (neighbour.card.name !== "The Fool") continue;
    const neighbourCol = neighbour.cell % 7;
    const cells = [neighbour.cell - 7,neighbour.cell + 7,...(neighbourCol > 0 ? [neighbour.cell - 1] : []),...(neighbourCol < 6 ? [neighbour.cell + 1] : [])];
    const degree = cells.filter((n) => field.some((item) => item.cell === n)).length;
    if (degree >= 2) return false;
  }
  return true;
}


function getDb() {
  return getTarotOnlineFirestore();
}

function makeDeck(deckCount: number): OnlineTarotCard[] {
  return shuffle(buildDeck(deckCount)) as OnlineTarotCard[];
}

export async function initializeTarotOnlineGame(input: {
  roomId: string; creatorUid: string; settings: { playerCount:number; timerMinutes:number; deckCount:number };
  players: {uid:string; username:string; role:"PLAYER"|"SPECTATOR"}[];
}) {
  const db=getDb();
  const user=await getTarotOnlineUser();
  if(user.uid!==input.creatorUid) throw new Error("Only the room creator can initialize the game.");
  const players=input.players.filter(p=>p.role==="PLAYER");
  if(players.length!==input.settings.playerCount) throw new Error("Waiting for all player seats to fill.");
  const gameRef=doc(db,GAME_COLLECTION,input.roomId);
  const secretRef=doc(db,GAME_COLLECTION,input.roomId,"private","engine");
  const deck=makeDeck(input.settings.deckCount);
  const dealerIndex=0;
  const firstIndex=Math.floor(Math.random()*players.length);
  const hands:Record<string,OnlineTarotCard[]>={};
  players.forEach(p=>hands[p.uid]=[]);
  for(let pass=0;pass<9;pass++){
    for(let offset=1;offset<=players.length;offset++){
      const recipient=players[(dealerIndex+offset)%players.length];
      const card=deck.shift();
      if(card) hands[recipient.uid].push(card);
    }
  }
  const names=Object.fromEntries(players.map(p=>[p.uid,p.username]));
  const state:OnlineGameState={
    roomId:input.roomId,status:"ACTIVE",phase:"building",round:1,
    playerOrder:players.map(p=>p.uid),playerNames:names,
    boards:Object.fromEntries(players.map(p=>[p.uid,[]])),
    handCounts:Object.fromEntries(players.map(p=>[p.uid,hands[p.uid].length])),
    drawPileCount:deck.length,trashPileCount:0,
    firstAskingUid:players[firstIndex].uid,dealerIndex,
    secondsRemaining:input.settings.timerMinutes*60,timerSeconds:input.settings.timerMinutes*60,buildStartedAt:null,updatedAt:null,
  };
  await runTransaction(db,async tx=>{
    const existing=await tx.get(gameRef);
    if(existing.exists()) return;
    tx.set(gameRef,{...state,buildStartedAt:serverTimestamp(),updatedAt:serverTimestamp()});
    tx.set(secretRef,{drawPile:deck,creatorUid:user.uid,createdAt:serverTimestamp()});
    players.forEach(player=>{
      tx.set(doc(db,GAME_COLLECTION,input.roomId,"hands",player.uid),{
        cards:hands[player.uid],updatedAt:serverTimestamp(),
      });
    });
  });
}

/** Watches the shared remaining deck for the Practice-style deck viewer. */
export function watchTarotOnlineDrawPile(roomId:string,callback:(cards:OnlineTarotCard[])=>void,onError?:(error:Error)=>void):Unsubscribe{
  return onSnapshot(doc(getDb(),GAME_COLLECTION,roomId,"private","engine"),snap=>{
    callback(snap.exists() ? ((snap.data().drawPile ?? []) as OnlineTarotCard[]) : []);
  },error=>onError?.(error));
}


export function watchTarotOnlineGame(roomId:string,callback:(state:OnlineGameState|null)=>void,onError?:(error:Error)=>void):Unsubscribe{
  return onSnapshot(doc(getDb(),GAME_COLLECTION,roomId),snap=>{
    if(!snap.exists()){callback(null);return;}
    const d=snap.data();
    // Keep the snapshot mapper aligned with OnlineGameState, including pile counts.
    const drawPileCount = Number(d.drawPileCount ?? 0);
    const trashPileCount = Number(d.trashPileCount ?? 0);
    callback({
      roomId,status:d.status==="COMPLETED"?"COMPLETED":"ACTIVE",
      phase:(d.phase??"building") as OnlineGamePhase,round:Number(d.round??1),
      playerOrder:Array.isArray(d.playerOrder)?d.playerOrder:[],
      playerNames:(d.playerNames??{}) as Record<string,string>,
      boards:(d.boards??{}) as Record<string,OnlineBoardCard[]>,
      handCounts:(d.handCounts??{}) as Record<string,number>,
      drawPileCount,trashPileCount,
      firstAskingUid:String(d.firstAskingUid??""),dealerIndex:Number(d.dealerIndex??0),
      secondsRemaining:Number(d.secondsRemaining??0),timerSeconds:Number(d.timerSeconds??180),
      buildStartedAt:d.buildStartedAt instanceof Timestamp?d.buildStartedAt:null,
      updatedAt:d.updatedAt instanceof Timestamp?d.updatedAt:null,
    });
  },error=>onError?.(error));
}

export function watchTarotOnlineHand(roomId:string,uid:string,callback:(cards:OnlineTarotCard[])=>void,onError?:(error:Error)=>void):Unsubscribe{
  return onSnapshot(doc(getDb(),GAME_COLLECTION,roomId,"hands",uid),snap=>{
    callback(snap.exists()&&Array.isArray(snap.data().cards)?snap.data().cards as OnlineTarotCard[]:[]);
  },error=>onError?.(error));
}

/** Atomically moves a card from the acting player's private hand onto their public board. */
export async function placeTarotOnlineCard(roomId:string,cell:number,cardId:string){
  if(!Number.isInteger(cell)||cell<0||cell>=35) throw new Error("Choose a valid board space.");
  const db=getDb();const user=await getTarotOnlineUser();
  const gameRef=doc(db,GAME_COLLECTION,roomId);
  const handRef=doc(db,GAME_COLLECTION,roomId,"hands",user.uid);
  await runTransaction(db,async tx=>{
    const [gameSnap,handSnap]=await Promise.all([tx.get(gameRef),tx.get(handRef)]);
    if(!gameSnap.exists()||!handSnap.exists()) throw new Error("The game is not ready.");
    const game=gameSnap.data();const hand=(handSnap.data().cards??[]) as OnlineTarotCard[];
    if(game.phase!=="building") throw new Error("The building phase has ended.");
    if(!(game.playerOrder as string[]).includes(user.uid)) throw new Error("Spectators cannot play cards.");
    const boards=(game.boards??{}) as Record<string,OnlineBoardCard[]>;
    const board=boards[user.uid]??[];
    if(board.some(item=>item.cell===cell)) throw new Error("That board space is occupied.");
    const card=hand.find(item=>item.id===cardId);
    if(!card) throw new Error("That card is no longer in your hand.");
    if(card.name==="The Hanged Man"||card.name==="Judgement") throw new Error("That card is reserved for its special end-of-round effect.");
    if (!onlinePlacementIsValid(card, cell, board)) throw new Error("That placement would create an invalid connection.");
    tx.update(handRef,{cards:hand.filter(item=>item.id!==cardId),updatedAt:serverTimestamp()});
    tx.update(gameRef,{
      [`boards.${user.uid}`]:[...board,{card,cell,ownerUid:user.uid}],
      [`handCounts.${user.uid}`]:Math.max(0,hand.length-1),
      updatedAt:serverTimestamp(),
    });
  });
}


/** Returns one of the current player's placed cards to their hand during the building phase. */
export async function returnTarotOnlineCard(roomId:string,cell:number){
  if(!Number.isInteger(cell)||cell<0||cell>=35) throw new Error("Choose a valid board space.");
  const db=getDb();const user=await getTarotOnlineUser();
  const gameRef=doc(db,GAME_COLLECTION,roomId);
  const handRef=doc(db,GAME_COLLECTION,roomId,"hands",user.uid);
  await runTransaction(db,async tx=>{
    const [gameSnap,handSnap]=await Promise.all([tx.get(gameRef),tx.get(handRef)]);
    if(!gameSnap.exists()||!handSnap.exists()) throw new Error("The game is not ready.");
    const game=gameSnap.data();const hand=(handSnap.data().cards??[]) as OnlineTarotCard[];
    if(game.phase!=="building") throw new Error("The building phase has ended.");
    if(!(game.playerOrder as string[]).includes(user.uid)) throw new Error("Spectators cannot move cards.");
    const boards=(game.boards??{}) as Record<string,OnlineBoardCard[]>;
    const board=boards[user.uid]??[];
    const placed=board.find(item=>item.cell===cell);
    if(!placed) return;
    tx.update(handRef,{cards:[...hand,placed.card],updatedAt:serverTimestamp()});
    tx.update(gameRef,{
      [`boards.${user.uid}`]:board.filter(item=>item.cell!==cell),
      [`handCounts.${user.uid}`]:hand.length+1,
      updatedAt:serverTimestamp(),
    });
  });
}


/** Any connected player may advance the shared phase once the persisted build timer expires. */
export async function advanceTarotOnlinePhaseIfExpired(roomId: string) {
  const db = getDb();
  const gameRef = doc(db, GAME_COLLECTION, roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(gameRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.phase !== "building" || !(data.buildStartedAt instanceof Timestamp)) return;
    const duration = Number(data.timerSeconds ?? 180) * 1000;
    if (Date.now() < data.buildStartedAt.toMillis() + duration) return;
    tx.update(gameRef, {
      phase: "asking",
      secondsRemaining: 0,
      phaseChangedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}
