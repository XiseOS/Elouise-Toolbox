// Every teleport goes through here: Nova's own movement and Star Passage.
// star-passage.mjs draws the journey. This file decides who sets off, when the
// real token moves, and what the rest of the module should know meanwhile.
import {teleport,timeline,initStarPassage,isPlaying,poseOf,clockOf,stopAll,MAX_STOPS,goHome,homeline} from "./star-passage.mjs";
export {isPlaying,poseOf,clockOf,MAX_STOPS,goHome};
export const travelMs=4300; // a little longer than the longest journey without stops
const ID="elouise-toolbox",channel="module."+ID;
const away=new Map();       // token id -> when it is certainly back
const landing=new Set();    // tokens this client is putting down right now
let watch=()=>{},arrived=()=>{};
export const travelling=id=>(away.get(id)??0)>performance.now();
export const isLanding=id=>landing.has(id);

// How far each leg goes, in token widths.
function squares({t,x,y,via=[]}){
 const o=t.object,g=t.parent.grid,w=o?.w??t.width*(g.sizeX||g.size),h=o?.h??t.height*(g.sizeY||g.size);
 const route=[{x:t.x,y:t.y},...via,{x,y}];
 return route.slice(1).map((p,i)=>Math.hypot(p.x-route[i].x,p.y-route[i].y)/Math.max(w,h));
}
// When Nova reaches Elouise, and when her light has gone out in her. In milliseconds.
export function homeBeats(nova,caster){
 const {leap,land,fall}=homeline(squares({t:nova,x:caster.x,y:caster.y})[0]);
 return {leap:leap*1000,land:land*1000,fall:fall*1000};
}
const stopsOf=j=>Array.isArray(j?.via)?j.via.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)).slice(0,MAX_STOPS):[];
const beats=rows=>rows.map(r=>timeline(squares(r)));
function note(scene,jumps){
 if(!scene||!Array.isArray(jumps))return;
 const rows=jumps.map(j=>({t:scene.tokens.get(j?.id),x:j?.x,y:j?.y,via:stopsOf(j)})).filter(r=>r.t&&Number.isFinite(r.x)&&Number.isFinite(r.y));
 if(!rows.length)return;
 const all=beats(rows);
 rows.forEach((r,i)=>{away.set(r.t.id,performance.now()+Math.max(travelMs,all[i].end*1000+80));follow(r.t);});
 watch({scene,rows,beats:all});
}
// The animation gives a token back as faint as it found it. For Elouise in spirit form that is already
// see-through, and her form would thin her again from there. So once the light has gone, set the token's
// real opacity, then let her mist gather anew.
const following=new Map(); // token document -> has its animation been seen yet
let ticker=null;
function follow(t){
 if(!canvas?.app?.ticker||!t.object)return;
 following.set(t,{seen:false,since:performance.now()});
 if(!ticker){ticker=canvas.app.ticker;ticker.add(settle,null,PIXI.UPDATE_PRIORITY.LOW+.5);} // after star-passage.mjs, before the frame is drawn
}
function settle(){
 for(const [t,f] of [...following]){
  if(isPlaying(t.id)){f.seen=true;continue;}
  if(!f.seen&&performance.now()-f.since<1000)continue;
  following.delete(t);
  const o=t.object;
  if(!f.seen||!o||o.destroyed||!o.mesh||o.mesh.destroyed)continue;
  o.mesh.alpha=(o.alpha??1)*(t.alpha??1);
  arrived(t.id);
 }
 if(!following.size){ticker.remove(settle);ticker=null;}
}
function forget(jumps){
 if(!Array.isArray(jumps))return;
 for(const j of jumps)away.delete(j?.id);
 watch({cancelled:true,ids:jumps.map(j=>j?.id)});
}
// onTravel hears about every journey once, on every client, as it begins. onArrived hears about each token as its light fades.
export function initTravel(onTravel,onArrived=()=>{}){
 watch=onTravel;arrived=onArrived;
 initStarPassage({moduleId:ID});
 Hooks.once("ready",()=>game.socket.on(channel,m=>{
  // star-passage.mjs plays this message by itself. Here it is only noted.
  if(m?.type!=="starPassage")return;
  if(m.cancel)forget(m.jumps);else note(game.scenes.get(m.sceneId),m.jumps);
 }));
}
// rows: [{t, x, y, via}] with token documents and new top-left corners. via, optional: corners passed on the way.
// move: async function that puts the tokens down, called while nobody can see them.
// Settles with move's own result as soon as they have moved, not when the light fades.
export function depart(scene,rows,move){
 const jumps=rows.map(({t,x,y,via})=>({id:t.id,x,y,...(via?.length?{via}:{})})),ids=jumps.map(j=>j.id);
 const put=async()=>{
  for(const id of ids)landing.add(id);
  try{return await move();}finally{for(const id of ids)landing.delete(id);}
 };
 note(scene,jumps);
 return new Promise((resolve,reject)=>{
  const failed=e=>{forget(jumps);reject(e);};
  if(canvas?.ready&&canvas.scene===scene&&rows.every(r=>r.t.object)){
   teleport(rows.map(({t,x,y,via})=>({token:t.object,x,y,via})),{move:async()=>resolve(await put())}).catch(failed);
   return;
  }
  // The GM may be looking at another map. The players still see the journey.
  const tell=extra=>game.socket.emit(channel,{type:"starPassage",sceneId:scene.id,jumps:jumps.map(j=>({...j,seed:Math.floor(Math.random()*40)})),...extra});
  tell();
  setTimeout(()=>put().then(resolve,e=>{tell({cancel:true});failed(e);}),Math.max(...beats(rows).map(b=>b.moveAt))*1000);
 });
}
// Only part of a group arrived. End the picture so every token shows where it stands.
export function interrupt(scene,rows){
 const jumps=rows.map(r=>({id:r.t.id}));
 game.socket.emit(channel,{type:"starPassage",sceneId:scene.id,jumps,cancel:true});
 stopAll();forget(jumps);
}
