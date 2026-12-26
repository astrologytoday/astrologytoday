"use client";

import {
  collection, doc, onSnapshot, runTransaction, serverTimestamp, Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { getTarotOnlineUser } from "./online";
import { getFirebaseApp } from "../firebase/config";
import { getFirestore } from "firebase/firestore";

export type OnlineTarotCard = {
  id: string; name: string; kind: "PC" | "SC" | "EC" | "WC"; points: number;
  sign?: string; planet?: string; element?: string; modality?: string;
  major?: boolean; suit?: string; glyph: string;
};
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
  firstAskingUid: string;
  dealerIndex: number;
  secondsRemaining: number;
  updatedAt: Timestamp | null;
};

const GAME_COLLECTION = "tarotGames";

function getDb() {
  const app = getFirebaseApp();
  if (!app) throw new Error("Firebase is not configured.");
  return getFirestore(app);
}

function makeDeck(deckCount: number): OnlineTarotCard[] {
  const signs = [
    ["Aries","♈","Fire","Cardinal","Mars"],["Taurus","♉","Earth","Fixed","Venus"],
    ["Gemini","♊","Air","Mutable","Mercury"],["Cancer","♋","Water","Cardinal","Moon"],
    ["Leo","♌","Fire","Fixed","Sun"],["Virgo","♍","Earth","Mutable","Mercury"],
    ["Libra","♎","Air","Cardinal","Venus"],["Scorpio","♏","Water","Fixed","Mars"],
    ["Sagittarius","♐","Fire","Mutable","Jupiter"],["Capricorn","♑","Earth","Cardinal","Saturn"],
    ["Aquarius","♒","Air","Fixed","Saturn"],["Pisces","♓","Water","Mutable","Jupiter"],
  ] as const;
  const majors = [["The Emperor","Aries"],["The Hierophant","Taurus"],["The Lovers","Gemini"],["The Chariot","Cancer"],["Strength","Leo"],["The Hermit","Virgo"],["Justice","Libra"],["Death","Scorpio"],["Temperance","Sagittarius"],["The Devil","Capricorn"],["The Star","Aquarius"],["The Moon","Pisces"]] as const;
  const planets = [["The Magician","Mercury","☿"],["The High Priestess","Moon","☽"],["The Empress","Venus","♀"],["Wheel of Fortune","Jupiter","♃"],["The Tower","Mars","♂"],["The Sun","Sun","☉"],["The World","Saturn","♄"]] as const;
  const suits = [
    {name:"Pentacles",element:"Earth",glyph:"♦",signs:["Capricorn","Taurus","Virgo"],decans:["Jupiter","Mars","Sun","Mercury","Moon","Saturn","Sun","Venus","Mercury"],court:["Virgo","Taurus","Capricorn"]},
    {name:"Cups",element:"Water",glyph:"♥",signs:["Cancer","Scorpio","Pisces"],decans:["Venus","Mercury","Moon","Mars","Sun","Venus","Saturn","Jupiter","Mars"],court:["Pisces","Scorpio","Cancer"]},
    {name:"Wands",element:"Fire",glyph:"♣",signs:["Aries","Leo","Sagittarius"],decans:["Mars","Sun","Venus","Saturn","Jupiter","Mars","Mercury","Moon","Saturn"],court:["Sagittarius","Leo","Aries"]},
    {name:"Swords",element:"Air",glyph:"♠",signs:["Libra","Aquarius","Gemini"],decans:["Moon","Saturn","Jupiter","Venus","Mercury","Moon","Jupiter","Mars","Sun"],court:["Gemini","Aquarius","Libra"]},
  ];
  const signInfo = (name:string) => signs.find(s=>s[0]===name);
  const base: OnlineTarotCard[] = [];
  planets.forEach(([name,planet,glyph])=>base.push({id:name,name,kind:"PC",points:8,planet,glyph}));
  majors.forEach(([name,sign])=>{const info=signInfo(sign);base.push({id:name,name,kind:"SC",points:8,sign,planet:info?.[4],element:info?.[2],modality:info?.[3],major:true,glyph:info?.[1]??"✦"});});
  suits.forEach(suit=>{
    base.push({id:"Ace of "+suit.name,name:"Ace of "+suit.name,kind:"EC",points:5,element:suit.element,suit:suit.name,glyph:suit.glyph});
    base.push({id:"Page of "+suit.name,name:"Page of "+suit.name,kind:"EC",points:2,element:suit.element,suit:suit.name,glyph:suit.glyph});
    for(let n=2;n<=10;n++){const index=n-2;const sign=suit.signs[Math.floor(index/3)];const info=signInfo(sign);base.push({id:n+" of "+suit.name,name:n+" of "+suit.name,kind:"SC",points:1,sign,planet:suit.decans[index],element:suit.element,modality:info?.[3],suit:suit.name,glyph:info?.[1]??"✦"});}
    ["Knight","Queen","King"].forEach((rank,index)=>{const sign=suit.court[index];const info=signInfo(sign);base.push({id:rank+" of "+suit.name,name:rank+" of "+suit.name,kind:"SC",points:5,sign,planet:info?.[4],element:suit.element,modality:info?.[3],suit:suit.name,glyph:info?.[1]??"✦"});});
  });
  base.push({id:"The Fool",name:"The Fool",kind:"WC",points:0,glyph:"☼"},{id:"The Hanged Man",name:"The Hanged Man",kind:"WC",points:0,glyph:"⊹"},{id:"Judgement",name:"Judgement",kind:"WC",points:0,glyph:"♧"});
  const deck = Array.from({length:deckCount},(_,i)=>base.map(card=>({...card,id:i===0?card.id:`${card.id} [Deck ${i+1}]`}))).flat();
  for(let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
  return deck;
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
    firstAskingUid:players[firstIndex].uid,dealerIndex,
    secondsRemaining:input.settings.timerMinutes*60,updatedAt:null,
  };
  await runTransaction(db,async tx=>{
    const existing=await tx.get(gameRef);
    if(existing.exists()) return;
    tx.set(gameRef,{...state,updatedAt:serverTimestamp()});
    tx.set(secretRef,{drawPile:deck,creatorUid:user.uid,createdAt:serverTimestamp()});
    players.forEach(player=>{
      tx.set(doc(db,GAME_COLLECTION,input.roomId,"hands",player.uid),{
        cards:hands[player.uid],updatedAt:serverTimestamp(),
      });
    });
  });
}

export function watchTarotOnlineGame(roomId:string,callback:(state:OnlineGameState|null)=>void,onError?:(error:Error)=>void):Unsubscribe{
  return onSnapshot(doc(getDb(),GAME_COLLECTION,roomId),snap=>{
    if(!snap.exists()){callback(null);return;}
    const d=snap.data();
    callback({
      roomId,status:d.status==="COMPLETED"?"COMPLETED":"ACTIVE",
      phase:(d.phase??"building") as OnlineGamePhase,round:Number(d.round??1),
      playerOrder:Array.isArray(d.playerOrder)?d.playerOrder:[],
      playerNames:(d.playerNames??{}) as Record<string,string>,
      boards:(d.boards??{}) as Record<string,OnlineBoardCard[]>,
      handCounts:(d.handCounts??{}) as Record<string,number>,
      firstAskingUid:String(d.firstAskingUid??""),dealerIndex:Number(d.dealerIndex??0),
      secondsRemaining:Number(d.secondsRemaining??0),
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
    tx.update(handRef,{cards:hand.filter(item=>item.id!==cardId),updatedAt:serverTimestamp()});
    tx.update(gameRef,{
      [`boards.${user.uid}`]:[...board,{card,cell,ownerUid:user.uid}],
      [`handCounts.${user.uid}`]:Math.max(0,hand.length-1),
      updatedAt:serverTimestamp(),
    });
  });
}
