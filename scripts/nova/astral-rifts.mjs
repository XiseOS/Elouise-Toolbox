// Astral Chains, as the rest of the module sees it. Two drawings stand behind it and the table's choice of style decides
// between them: astral-original.mjs, the crystal chains out of shattered space, and astral-space.mjs, the chains of space or light.
import {initLook,chainLook} from "./chain-look.mjs";
import * as original from "./astral-original.mjs";
import * as space from "./astral-space.mjs";
const SETTING="astralChainsQuality",VOLUME="chainVolume";
let ID="",one=original,running=false;
const chosen=()=>["original","bands","rising"].includes(chainLook().chains)?original:space;
export function initRifts(moduleId){
 ID=moduleId;original.init(ID);space.init(ID);
 game.settings.register(ID,SETTING,{name:"Astral Chains animation",hint:"How finely the cracks in space and their chains are drawn on this computer. Choose a lower level if it struggles. Simple is the flat version.",scope:"client",config:true,type:String,default:"high",
  choices:{high:"High",medium:"Medium",low:"Low",simple:"Simple"},onChange:()=>{original.again();space.again();if(one.level()!=="simple")void one.prepareRifts();}});
 game.settings.register(ID,VOLUME,{name:"Astral Chains sound",hint:"How loud the cracks and chains are on this computer. 0 turns their sounds off.",scope:"client",config:true,type:Number,default:.6,range:{min:0,max:1,step:.05}});
 initLook(ID,()=>{if(!follow())one.restyle();});
}
/** Turns to the drawing the table chose. Whoever is held stays held: the other drawing takes them over at its next picture. */
function follow(){
 const next=chosen();if(next===one)return false;
 if(running)one.haltRifts();one=next;if(running)one.startRifts();void one.prepareRifts();return true;
}
/** How loud the chains are here, from 0 to 1. */
export const chainVolume=()=>{try{return Math.max(0,Math.min(1,Number(game.settings.get(ID,VOLUME))));}catch{return .6;}};
export const BEATS=original.BEATS,FAIL_HIT=original.FAIL_HIT,WIN_BURST=original.WIN_BURST;
export const winSnaps=()=>one.WIN_SNAPS;
export const level=()=>one.level(),riftsReady=()=>one.riftsReady(),prepareRifts=()=>{follow();return one.prepareRifts();},castRifts=c=>one.castRifts(c),struggle=(id,free)=>one.struggle(id,free),letGo=id=>one.letGo(id),boundInFull=id=>one.boundInFull(id),holdRifts=held=>one.holdRifts(held);
export const riftSpots=ids=>one.riftSpots?.(ids)??[];
export function startRifts(){follow();running=true;one.startRifts();}
export function haltRifts(){running=false;original.haltRifts();space.haltRifts();}
export const riftState=()=>({...one.riftState(),engine:one===original?"original":"space",look:(({colour,cracks,chains,effect})=>[colour,cracks,chains,effect].join("/"))(chainLook())});
