// Astral Chains: space tears open on either side of every creature caught, and chains come out, wind round it and hold it.
// This file decides what happens when and where. chain-stage.mjs draws it, and loads only once it is needed.
//
//   cast      starlight, space shudders, the cracks open, the chains whip round and lock
//   held      for as long as the creature has the condition
//   fail      it hauls itself against the chains, the cracks strain, and it is dragged back
//   win       it hauls harder, the chains snap one after another, and it is free
//   release   the chains let go and slide back into the cracks
import {initLook,chainLook} from "./chain-look.mjs";
const SETTING="astralChainsQuality";
let ID="",stage=null,loading=null,refused=false,began=0,lower=0;
const bonds=new Map(),casts=new Map(),shifted=[];
const seconds=()=>performance.now()/1000;
const TAU=Math.PI*2,V=Math.hypot,sat=x=>Math.max(0,Math.min(1,x)),lin=(a,b,t)=>sat((t-a)/(b-a)),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x);},lerp=(a,b,k)=>a+(b-a)*k;
const out=(k,p=3)=>1-(1-sat(k))**p,inn=(k,p=3)=>sat(k)**p,bump=(a,b,t)=>Math.sin(Math.PI*lin(a,b,t)),hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const back=(k,s=1.5)=>{k=sat(k);return 1+(s+1)*(k-1)**3+s*(k-1)**2;},ring=(t,te,f=4,d=5)=>t<te?0:Math.exp(-(t-te)*d)*Math.sin((t-te)*f*TAU);

/* ---- when things happen, in seconds ---- */
// From the click. The chains lock at the moment the rules apply: powers.bind.impact in geometry.mjs.
export const BEATS=Object.freeze({burst:.40,open:.48,out:1.05,lock:2.1});
const QUIET=Object.freeze({open:0,out:.2,lock:.95});            // already held when this screen first sees it
export const FAIL_HIT=1.42,WIN_SNAPS=Object.freeze([.9,1.06,1.46]),WIN_BURST=1.46;
const FAIL=[[0,0],[.2,.15],[.36,.06],[.58,.27],[.74,.14],[1,.4],[1.34,.46],[1.45,-.2],[1.6,.08],[1.76,-.03],[1.95,0]];
const WIN=[[0,0],[.2,.18],[.34,.08],[.56,.32],[.7,.2],[.94,.5],[1.14,.56],[1.2,.66],[1.3,.68],[1.36,.78],[1.45,.8],[1.7,1.05],[2.05,.95],[2.75,0]];

/* ---- which drawing this computer gets ---- */
const LEVELS=["high","medium","low"];
export function initRifts(moduleId){
 ID=moduleId;
 game.settings.register(ID,SETTING,{name:"Astral Chains animation",hint:"How finely the cracks in space and their chains are drawn on this computer. Choose a lower level if it struggles. Simple is the flat version.",scope:"client",config:true,type:String,default:"high",
  choices:{high:"High",medium:"Medium",low:"Low",simple:"Simple"},onChange:()=>{refused=false;lower=0;shut();if(level()!=="simple")void prepareRifts();}});
 initLook(ID,()=>{if(stage)stage.prepare(chainLook()).catch(e=>give(e.message));});
}
export function level(){
 if(refused)return "simple";
 let v="high",calm=false;
 try{v=game.settings.get(ID,SETTING);}catch{}
 try{calm=!!game.settings.get("core","photosensitiveMode");}catch{}
 if(calm||globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return "simple";
 return LEVELS.includes(v)?LEVELS[Math.min(LEVELS.length-1,LEVELS.indexOf(v)+lower)]:"simple";
}
/** True while the full drawing can be used at this moment. */
export const riftsReady=()=>!!stage&&!stage.lost&&!refused&&level()!=="simple";
/** Get everything ready while nobody is waiting for it. */
export function prepareRifts(){
 if(refused||level()==="simple"||stage&&stage.quality===level())return Promise.resolve();
 return loading??=(async()=>{
  let made=null;
  try{
   const mod=await import("./chain-stage.mjs"),quality=level();if(quality==="simple"||!canvas.app?.renderer)return;
   made=mod.createStage(canvas.app.renderer,{quality});await made.warm(chainLook());
   if(level()!==quality||made.lost){made.dispose();return;}
   strip();stage?.dispose();stage=made;                             // whatever is on screen goes on with the new one
  }catch(e){made?.dispose();if(stage)return;refused=true;console.warn("Astral Chains | the full drawing is not available here; using the simple one.",e);}
  finally{loading=null;}
 })();
}
/** Forget what was drawn, not what is happening. */
function strip(){for(const b of [...bonds.values(),...hubs,...casts.values()]){b.view?.destroy();b.view=null;}}
function shut(){settle();strip();bonds.clear();hubs.clear();casts.clear();const s=stage;stage=null;if(s)try{s.dispose();}catch{}}
function give(why){refused=true;console.warn("Astral Chains | using the simple drawing: "+why+".");shut();}
export function stopRifts(){settle();strip();bonds.clear();hubs.clear();casts.clear();}

/* ---- where the cracks open: in squares, y down ---- */
const grid=()=>canvas.dimensions?.size??canvas.grid.size;
const centre=t=>{const g=grid();return {x:t.center.x/g,y:t.center.y/g,r:Math.max(t.w,t.h)/2/g};};
const number=s=>{let h=7;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return h%997;};
// The tears stand close about the creature: where, how long, how far off the tangent. One chain runs from the first through
// to the second; a second chain comes out of the third and closes behind its back.
const TEARS=[[-.44,1.75,.5],[Math.PI-.44,1.75,.5],[-1.86,1.6,-.35]],GAP=.95,HAUL=.45;
const SIZE=.46,WELL=.66;
/* How many are caught decides which animation it is:
 *   alone   one             wide cracks, chains crossed over it, space ringing
 *   few     two             small cracks that open one after another, and a single chain across each
 *   ring    three to five   Constellation: stars light on everyone, and one chain runs round through three shared cracks
 *   hole    six or more     Singularity: three cracks spiral into one rip in space, and chains sweep out of it to everyone */
const RING=3,HOLE=6,REACH=7,WAYS=Object.freeze({
 alone:{crack:.88,gap:.90,link:1,near:.58,step:.05,well:.9,dim:.85,light:1},
 few:{crack:.66,gap:.70,link:.86,near:.44,step:.15,well:.55,dim:.55,light:.5},
 ring:{link:.86,near:.44,well:.40,dim:.40,light:.4},
 hole:{link:.80,near:.44,well:.24,dim:.25,light:.25}});
const hubs=new Set();
/** Tears round one creature, turned so that they keep clear of other creatures and of other tears. */
function lay(b){
 const W=WAYS[b.way],rs=b.rs=Math.max(.2,b.r)**.6,others=canvas.tokens.placeables.filter(t=>t.id!==b.id&&t.visible).map(centre);
 const near=[...bonds.values(),...hubs].filter(o=>o!==b).flatMap(o=>o.rifts.map(r=>({x:o.x+r.x,y:o.y+r.y,len:r.len})));
 const area=canvas.dimensions?.rect,g=grid();let best=null;
 for(const f of [1,.8])for(let k=0;k<24;k++){
  const turn=(k%2?-1:1)*Math.ceil(k/2)*TAU/24,d=b.r+GAP*W.gap*rs*lerp(.8,1,(f-.8)/.2);let cost=.10*Math.abs(turn)+1.5*(1-f);
  const L=TEARS.map(([a,len,tilt],i)=>({x:Math.cos(a+turn)*d,y:Math.sin(a+turn)*d,len:len*rs*f*W.crack,rot:a+turn+Math.PI/2+tilt+.7*(hash(b.seed+i*5)-.5)}));
  for(const r of L)for(const e of [-.33,0,.33]){                   // along the whole of it, not only its middle
   const x=b.x+r.x+Math.cos(r.rot)*r.len*e,y=b.y+r.y+Math.sin(r.rot)*r.len*e;
   for(const o of others)cost+=.9*Math.max(0,1-(V(x-o.x,y-o.y)-o.r*.8)/(.45*rs+.1));
   for(const o of near)cost+=1.1*Math.max(0,1-V(x-o.x,y-o.y)/((r.len+o.len)*.45));
   if(area&&(x*g<area.x||y*g<area.y||x*g>area.x+area.width||y*g>area.y+area.height))cost+=.3;
  }
  if(!best||cost<best.cost)best={cost,L,turn};
 }
 b.near=W.near*rs;b.rifts=best.L.map((r,i)=>({...r,seed:i*3.7+13+b.seed%41}));b.lines=b.way==="few"?[[0,1,-1,1.5],[2,-1,-1,.42]]:b.r<.75?[[0,1,-1,1.5],[2,-1,1,.85]]:[[0,1,1,1.5],[2,-1,-1,1.25]];
 b.dir=best.turn+1.1;b.half=Math.max(...b.rifts.map(r=>V(r.x,r.y)+r.len*.5))+1.5*b.near+.25;b.at={x:b.x,y:b.y};
}
/** A good place for a shared crack: near (x,y), clear of everyone and of the cracks already there. */
function clearing(h,x,y,len,face,others){
 const area=canvas.dimensions?.rect,g=grid();let best=null;
 for(const d of [0,.35,.7,1.1,1.6])for(let k=0;k<(d?16:1);k++){
  const a=k/16*TAU,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;
  for(const turn of [0,.6,-.6,1.2]){
   const rot=face+turn;let cost=.22*d+.05*Math.abs(turn);
   for(const e of [-.45,-.2,0,.2,.45]){
    const qx=px+Math.cos(rot)*len*e,qy=py+Math.sin(rot)*len*e;
    for(const o of others)cost+=Math.max(0,1-(V(qx-o.x,qy-o.y)-o.r)/.35);
    for(const o of h.rifts)cost+=.8*Math.max(0,1-V(qx-h.x-o.x,qy-h.y-o.y)/1.2);
    if(area&&(qx*g<area.x||qy*g<area.y||qx*g>area.x+area.width||qy*g>area.y+area.height))cost+=.4;
   }
   if(!best||cost<best.cost)best={cost,x:px-h.x,y:py-h.y,len,rot};
  }
 }
 return best;
}
/** Bind many creatures to one thing: a constellation, or a singularity. */
function gather(list,way,beats,born,loud){
 const n=list.length,x=list.reduce((s,b)=>s+b.x,0)/n,y=list.reduce((s,b)=>s+b.y,0)/n,seed=list[0].seed,others=canvas.tokens.placeables.filter(t=>t.visible).map(centre);
 const ang=b=>Math.atan2(b.y-y,b.x-x),L=[...list].sort((a,b)=>ang(a)-ang(b)),h={way,x,y,seed,beats,born,loud,rifts:[],members:L,view:null,near:.5,half:0,end:0,R:0};
 if(way==="ring"){
  // the three longest ways between neighbours each pass through a crack
  const edges=L.map((b,i)=>{const a=L[(i+n-1)%n];return {a,b,d:V(a.x-b.x,a.y-b.y)-a.r-b.r};});
  for(const [j,e] of [...edges].sort((p,q)=>q.d-p.d).slice(0,3).entries()){
   const r={...clearing(h,(e.a.x+e.b.x)/2,(e.a.y+e.b.y)/2,1.05,Math.atan2(e.b.y-e.a.y,e.b.x-e.a.x)+Math.PI/2,others),seed:j*3.7+13+seed%41};
   h.rifts.push(r);e.b.tear=r;e.a.exit=r;
  }
  h.half=Math.max(...h.rifts.map(r=>V(r.x,r.y)+.6),...L.map(b=>V(b.x-x,b.y-y)))+1.2;
 }else{
  h.R=Math.min(1.7,1.05+.06*n);h.half=h.R*2.6+.6;
  for(let j=0;j<3;j++)h.rifts.push({x:0,y:0,len:1.3,rot:0,seed:j*3.7+13+seed%41});
 }
 hubs.add(h);
 L.forEach((b,i)=>{
  Object.assign(b,{hub:h,prev:L[(i+n-1)%n],turn:way==="ring"?i:0,count:way==="ring"?n:1,rs:Math.max(.2,b.r)**.6,at:{x:b.x,y:b.y}});b.near=WAYS[way].near*b.rs;
 });
 for(const b of L){
  tether(b,true);let turns=1.25;
  if(b.exit){const ex=h.x+b.exit.x-b.x,ey=h.y+b.exit.y-b.y;turns=(b.sx-b.x)*ex+(b.sy-b.y)*ey<0?1.5:1;}   // it leaves on the side where it is going
  b.lines=[[0,b.exit?1:-1,-1,turns]];
 }
}
const holds=b=>bonds.get(b.id)===b&&seenHere(b)&&b.act?.kind!=="release"&&!(b.act?.kind==="win"&&seconds()-b.born-b.act.at>WIN_BURST);
/** Where a shared chain comes from: a crack, the singularity, or the neighbour who is still held. It swings over when that one gets away. */
function tether(b,now=false){
 const h=b.hub;let tx=h.x,ty=h.y;
 if(h.way==="ring"){
  let q=b;for(let i=0;i<9&&!q.tear&&(q===b||!holds(q));i++)q=q.prev;
  if(q!==b&&holds(q)){tx=q.x+(q.mx??0);ty=q.y+(q.my??0);}else if(q.tear){tx=h.x+q.tear.x;ty=h.y+q.tear.y;}
 }
 const t=seconds(),k=now?1:1-Math.exp(-7*Math.min(.1,t-b.tied));
 b.tied=t;b.sx=now?tx:lerp(b.sx,tx,k);b.sy=now?ty:lerp(b.sy,ty,k);
 const x=b.sx-b.x,y=b.sy-b.y;if(!b.act)b.dir=b.exit?Math.atan2(b.y-h.y,b.x-h.x):Math.atan2(-y,-x);
 b.half=Math.max(V(x,y)*1.05+.3,b.exit?V(h.x+b.exit.x-b.x,h.y+b.exit.y-b.y)+.3:0,b.r+1.2);
}
/** Begin a binding for all of these at once. */
function bindAll(ids,beats,born,loud){
 const L=ids.filter(i=>!bonds.has(i)&&canvas.tokens.get(i)).slice(0,LIMIT-bonds.size).map(i=>{const t=canvas.tokens.get(i);return {id:i,token:t,...centre(t)};});if(!L.length)return;
 const seen=L.filter(seenHere),n=seen.length||1,x=seen.reduce((s,b)=>s+b.x,0)/n,y=seen.reduce((s,b)=>s+b.y,0)/n,close=seen.filter(b=>V(b.x-x,b.y-y)<REACH);
 const shared=close.length>=HOLE?"hole":close.length>=RING?"ring":"",way=n+[...bonds.values()].filter(holds).length>1?"few":"alone";
 const made=L.map(b=>bind(b.id,beats,born,loud,shared&&close.includes(b)?shared:way)).filter(Boolean);
 if(shared)gather(made.filter(b=>b.way===shared),shared,beats,born,loud);
}
const LIMIT=16,room=()=>LIMIT-bonds.size;
function bind(id,beats,born,loud,way){
 const t=canvas.tokens.get(id);if(!t||room()<1)return null;
 const b={id,token:t,...centre(t),seed:number(id),beats,born,loud,act:null,rifts:[],since:seconds(),view:null,way};
 if(way==="alone"||way==="few")lay(b);bonds.set(id,b);return b;
}

/* ---- what the module tells it ---- */
/** A cast, age seconds after the click. ids: everyone caught. Returns false when the simple drawing should play instead. */
export function castRifts({id,shape,ids,nova,age=0}){
 if(!riftsReady()||!canvas.ready)return false;
 const g=grid(),born=seconds()-age,targets=ids.filter(i=>canvas.tokens.get(i)&&!bonds.has(i));
 for(const i of ids)if(bonds.has(i)){const b=bonds.get(i);b.act={kind:"renew",at:born+BEATS.lock-b.born};}
 casts.set(id,{id,born,ids,nova,view:null,x:shape.end.x/g,y:shape.end.y/g,r:shape.r/g,from:{x:shape.source.x/g,y:shape.source.y/g}});
 bindAll(targets,BEATS,born,true);
 return true;
}
/** An Escape check has been rolled. Returns how many chains hold it and the clock its sounds go by, or null when it is not drawn here. */
export function struggle(id,free){
 const b=bonds.get(id);if(!b||!riftsReady())return null;
 const t=seconds()-b.born,at=Math.max(t,b.beats.lock+.25);
 b.act={kind:free?"win":"fail",at};
 return {chains:b.lines.length,clock:()=>bonds.get(id)===b?seconds()-b.born-at:null};
}
export function letGo(id){
 const b=bonds.get(id);if(!b||["win","release"].includes(b.act?.kind))return;
 b.act={kind:"release",at:Math.max(seconds()-b.born,b.beats.out)};
}
/** Is this creature's binding drawn in full now? */
export const boundInFull=id=>bonds.has(id)&&riftsReady();
const drop=b=>{b.view?.destroy();b.view=null;bonds.delete(b.id);};
/** Called every frame with the ids of everyone who has the condition and can be seen. Returns true when a binding has just run out. */
export function holdRifts(held){
 if(!riftsReady())return false;
 const t=seconds();let ended=false;
 for(const b of [...bonds.values()]){
  const age=t-b.born;
  if(b.act?.kind==="win"&&age>b.act.at+3||b.act?.kind==="release"&&age>b.act.at+1.6||b.token.destroyed){drop(b);continue;}
  if(held.has(b.id)){
   b.last=t;
   // Moved by the GM or by another effect: the cracks close and open again where it stands now.
   // Where many are bound together the chain simply follows, unless it goes far.
   const p=centre(b.token),far=b.hub?V(p.x-b.hub.x,p.y-b.hub.y)>REACH+3:V(p.x-b.at.x,p.y-b.at.y)>.55;if(!b.act&&age>b.beats.lock+.5&&far)letGo(b.id);
  }else if(!b.act&&(b.last?t-b.last>.7:age>b.beats.lock+4)){ended||=!!b.last&&seenHere(b);letGo(b.id);}   // time for the message that says how it ended
 }
 const fresh=[...held].filter(id=>!bonds.has(id));if(fresh.length)bindAll(fresh,QUIET,t,false);
 for(const h of [...hubs]){
  if(!h.end&&!h.members.some(b=>bonds.get(b.id)===b&&(!b.act||["fail","renew"].includes(b.act.kind))))h.end=t+(h.members.some(b=>b.act?.kind==="win"&&bonds.get(b.id)===b)?WIN_BURST:0);
  if(h.end&&t-h.end>1.7){h.view?.destroy();hubs.delete(h);}
 }
 for(const c of [...casts.values()])if(t-c.born>4){c.view?.destroy();casts.delete(c.id);}
 return ended;
}

/* ---- the drawing ---- */
const keys=(K,t)=>{if(t<=K[0][0])return K[0][1];for(let i=1;i<K.length;i++)if(t<K[i][0]){const k=(t-K[i-1][0])/(K[i][0]-K[i-1][0]);return K[i-1][1]+(K[i][1]-K[i-1][1])*k*k*(3-2*k);}return K[K.length-1][1];};
/** One creature's moment: how hard it pulls, and where its picture is, in squares off its place. */
function moment(b){
 const t=seconds()-b.born,B=b.beats,kind=b.act?.kind,a=b.act?t-b.act.at:-1;
 if(kind==="fail"&&a>2.2||kind==="renew"&&a>1)b.act=null;
 const now=b.act&&a>=0?kind:"",fail=now==="fail"?a:-1,win=now==="win"?a:-1,free=now==="release"?a:-1;
 const haul=fail>=0?keys(FAIL,fail):win>=0?keys(WIN,win):0,quake=fail>=0&&fail<FAIL_HIT||win>=0&&win<WIN_BURST?Math.max(0,haul):0;
 const lock=kind==="renew"&&b.act?b.act.at:B.lock,sh=.03*quake,jolt=b.loud?ring(t,lock,7,9)*.05:0;
 return {t,fail,win,free,haul,q:quake,lock,hit:fail>=0?fail-FAIL_HIT:-1,burst:win>=0?win-WIN_BURST:-1,
  x:(Math.cos(b.dir)*HAUL*haul+Math.sin(t*67)*sh+jolt)*b.r,y:(Math.sin(b.dir)*HAUL*haul+Math.cos(t*73)*sh+jolt*.6)*b.r,turn:-.05*Math.sin(t*21)*quake+.06*haul*Math.sin(t*3.1)};
}
/** Once and a half round the body in depth: z<0 is behind it. a starts on the side that faces the tear. */
function wind(m,r,to,h0,h1,dir,turns=1.5){
 const sq=.16,n=54,c=Math.cos(to),q=Math.sin(to),P=[];
 for(let i=0;i<=n;i++){
  const u=i/n,a=u*turns*TAU,h=lerp(h0,h1,u),z=Math.sin(a)*dir,R=Math.sqrt(1.13**2-h*h)*m.tight*(z<0?.985:1),X=Math.cos(a)*R,Y=h+z*R*sq;
  P.push([m.x+(X*c-Y*q)*r,m.y+(X*q+Y*c)*r,z*R*Math.sqrt(1-sq*sq)*r]);
 }
 return P;
}
/** Round the corners off a line. */
function soft(P){for(let k=0;k<2;k++){const o=[P[0]];for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1];o.push([lerp(a[0],b[0],.25),lerp(a[1],b[1],.25),lerp(a[2],b[2],.25)],[lerp(a[0],b[0],.75),lerp(a[1],b[1],.75),lerp(a[2],b[2],.75)]);}o.push(P[P.length-1]);P=o;}return P;}
/** Points along a line by the length travelled. */
function measure(P){
 const S=[0];for(let i=1;i<P.length;i++)S.push(S[i-1]+V(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1],P[i][2]-P[i-1][2]));
 const len=S[S.length-1];let i=1;
 return {len,at(d){d=Math.max(0,Math.min(len,d));while(i>1&&S[i-1]>d)i--;while(i<P.length-1&&S[i]<d)i++;const k=(d-S[i-1])/(S[i]-S[i-1]||1),a=P[i-1],b=P[i];return [lerp(a[0],b[0],k),lerp(a[1],b[1],k),lerp(a[2],b[2],k)];}};
}
const TOOTH=.21,ROUND=.205,THICK=.092;                             // a link: half its straight side, its bend, half its thickness
/** Light struck off a point: n strokes flying out. */
function strike(L,x,y,k,n,far,r0,size,seed=0){
 if(k<=0||k>=1)return;
 for(let i=0;i<n;i++){const h=hash(i*3+n+seed),a=(i+.6*hash(i+seed))/n*TAU,e=(r0+far*out(k)*(.35+.75*h))*size;L.push([x+Math.cos(a)*e,y+Math.sin(a)*e,a,1,(.10+.42*h)*size*(1-k)**1.4,0,.026*(1-k)+.002,0,0,i%3*.28,1,0]);}
}
const pulse=(x,w)=>{x-=Math.floor(x);x=Math.min(x,1-x);return Math.exp(-(x*x)/(w*w));};
/** 0 while a binding merely holds, 1 while something happens. */
const stir=(b,m)=>sat(Math.max(b.loud?1-ph(m.lock+.5,m.lock+1.6,m.t):.35*(1-ph(m.lock,m.lock+.6,m.t)),b.act?.kind==="renew"?bump(m.lock-.2,m.lock+1,m.t):0,m.q*2.5,m.fail>=0?1-ph(FAIL_HIT+.2,2.2,m.fail):0,m.win>=0?1:0,m.free>=0?.5:0));
/** Everything there is to draw of one creature's binding at this moment. */
function binding(b,m){
 const {t}=m,W=WAYS[b.way],busy=stir(b,m),B=b.beats,TR=b.r,RS=b.rs,loud=b.loud?1:.25,links=[],lights=[],wells=[],{hit}=m,br=m.burst,over=br>0?br:-1,size=SIZE*TR*W.link;
 m.tight=1+.02*Math.sin(t*1.3)-.05*ring(t,m.lock)*loud-(hit>0?.10*Math.exp(-hit*4.5)*Math.cos(hit*16):0)+(1-ph(B.lock-.45,B.lock,t))*.50+.03*m.q+(m.free>=0?.35*ph(0,.45,m.free):0);
 const shut=i=>m.win>=0?m.win-WIN_BURST-.40-.05*i:m.free>=0?m.free-.55-.05*i:-1;
 const rA=new Float32Array(16),rB=new Float32Array(16);
 b.rifts.forEach((r,i)=>{
  const o0=B.open+W.step*i*(b.loud?1:.3),g=shut(i),o=back(lin(o0,o0+.5,t))*(1-inn(lin(0,.42,g),2))*(1+.07*Math.sin(t*2.1+i*2)+.16*m.q+.25*Math.max(0,ring(t,m.lock,3,5))*loud);
  rA.set([r.x,r.y,Math.cos(r.rot),Math.sin(r.rot)],i*4);rB.set([r.len*(.35+.65*sat(o)),Math.max(0,o),r.seed,.85*bump(o0,o0+.2,t)**2*loud+.8*bump(.15,.42,g)],i*4);
 });
 const pitch=2*(TOOTH+ROUND-THICK)*size;
 b.lines.forEach(([from,to,dir,turns],ci)=>{
  // in a crowd each waits for the one before it
  const span=B.lock-.10-B.out,R=b.hub?{x:b.sx-b.x,y:b.sy-b.y}:b.rifts[from],E=b.hub?(b.exit?{x:b.hub.x+b.exit.x-b.x,y:b.hub.y+b.exit.y-b.y}:null):b.rifts[to],t0=B.out+(b.hub?span*b.turn/b.count:.06*ci),go=lin(t0,b.hub?t0+span/b.count:B.lock-.10,t),n=b.lines.length;if(go<=0||over>1.5||m.free>.7)return;
  // out of the singularity it sweeps round like the arm of a galaxy
  const D=V(R.x,R.y),sway=b.way==="hole"?D*ph(1.2,2.6,D)*(.20+.02*Math.sin(t*.8+b.seed))*(1-.5*m.q):0,arm=sway?[[.75,.55],[.5,.9],[.25,.75]].map(([f,e])=>[R.x*f-R.y/D*sway*e,R.y*f+R.x/D*sway*e,0]):[],near=arm[2]??[R.x,R.y];
  const Q=measure(soft([[R.x,R.y,0],...arm,...wind(m,TR,Math.atan2(near[1],near[0]),-.12,.12,dir,turns),...(E?[[E.x,E.y,0]]:[])])),tip=go**1.25*(2.25-1.25*go)*Q.len;
  // while it holds, light runs round the constellation, or out from the singularity
  const idle=!b.hub||t<m.lock?()=>0:b.way==="ring"?u=>.55*pulse(t*.28-(b.turn+u)/b.count,.07):(u,d)=>.45*pulse(t*.35-d*.16,.09);
  const k=m.win>=0?m.win-WIN_SNAPS[3-n+ci]:-1,home=k>0?inn(lin(.04,.80,k),1.7):0,slide=m.free>=0?inn(lin(0,.66,m.free),1.7):0,N=Math.floor(Q.len/pitch);
  for(let i=0;i<=N;i++){
   let d=(i+.35)*pitch;if(d>tip)continue;const u=d/Q.len,first=!E||u<.5;if(slide)d=first?d*(1-slide):Q.len-(Q.len-d)*(1-slide);
   let [x,y,z]=Q.at(d);const p=Q.at(d-pitch*.42),q=Q.at(d+pitch*.42);let a=Math.atan2(q[1]-p[1],q[0]-p[0]),flat=Math.min(1,V(q[0]-p[0],q[1]-p[1])/(pitch*.84)),A=1,sc=1,turn=0;
   const wav=((1-ph(B.lock-.35,B.lock,t))*.20*Math.sin(d/TR*2.6-t*9+ci*2)*Math.sin(Math.PI*u)+.035*m.q*Math.sin(d/TR*9+t*60)+.06*loud*(t>m.lock?Math.exp(-(t-m.lock)*6)*Math.sin(d/TR*7+t*50):0)+(hit>0?.07*Math.exp(-hit*6)*Math.sin(d/TR*7+t*50):0))*TR;
   x-=Math.sin(a)*wav;y+=Math.cos(a)*wav;
   if(k>0){                                                          // it has snapped: one half lashes home, the other flies apart
    const h=hash(i*3+ci*17),h2=hash(i*7+ci*5);
    if(u>.45){const e=out(lin(0,.95,k),2.4),w=Math.atan2(y-m.y,x-m.x)+(h2-.5)*.5;x+=Math.cos(w)*(.6+1.3*h)*e*RS;y+=Math.sin(w)*(.6+1.1*h)*e*RS;turn=(h-.5)*9*e;sc=1-inn(lin(.25,.95,k),1.6);z=1;}
    else{d*=1-home;const c=Q.at(d),f=Q.at(d+pitch*.4),w=.22*u*(1-home)*TR;x=c[0]+Math.sin(d*5-t*26)*w;y=c[1]+Math.cos(d*5-t*26)*w;a=Math.atan2(f[1]-c[1],f[0]-c[0]);sc=1-inn(home)*.9;}
   }
   if(slide){sc*=1-.9*inn(slide);A*=1-ph(.35,.8,slide);}
   sc*=lerp(.35,1,ph(0,.55*TR,d))*lerp(.35,1,ph(0,.55*TR,Q.len-d));A*=(b.way==="hole"?ph(.12,.6,d):ph(-.05,.30*TR,d))*ph(-.05,.25*TR,Q.len-d);
   if(go<1)sc*=lerp(.55,1,ph(0,.8*TR,tip-d));if(sc<.04)continue;
   const pull=Math.max(0,-Math.cos(Math.atan2(y,x)-b.dir)),heat=sat(m.q*(.35+.8*pull)*(.7+.3*Math.sin(d/TR*5-t*24))+.8*loud*bump(m.lock-.05,m.lock+.5,t)+(hit>-.05&&m.fail>0?.85*bump(-.05,.5,hit):0)+(k>0?.5*(1-k):0)+idle(u,d)+(go<1?.7*loud*(1-ph(0,1.1*TR,tip-d)):0));
   const odd=i&1;links.push({x,y,z,a:a+turn,s:size*sc,odd,al:Math.max(0,(TOOTH+ROUND)*lerp(1,flat,sc>.3?1:0)-ROUND)*(1+.10*m.q*pull),R:odd?ROUND*.6:ROUND,th:odd?THICK*.92:THICK,h:heat,sd:hash(i*1.7+ci*9)*10,A});
  }
  if(go<1&&b.loud){const [x,y]=Q.at(tip);lights.push([x,y,0,1,.26*RS,0,0,0,1,.05,1,0]);}
  if(k>0&&k<.6){const [x,y]=Q.at(Q.len*.6),q=k/.6;for(let i=0;i<9;i++){const w=i/9*TAU+hash(i+ci),e=(.2+1.3*out(q)*(.5+.6*hash(i*3)))*TR;lights.push([x+Math.cos(w)*e,y+Math.sin(w)*e,w,1,.16*(1-q)*TR,0,.022*(1-q)+.002,0,0,.1+.5*hash(i),1,0]);}}
 });
 // light struck off at the three great beats
 if(b.loud||m.lock!==B.lock)strike(lights,m.x,m.y,lin(m.lock,m.lock+.6,t),Math.round(22*W.light)+2,1.1,.95,TR);
 strike(lights,m.x,m.y,m.fail>=0?lin(0,.55,hit):0,20,1.0,.95,TR);strike(lights,m.x,m.y,lin(0,1,over),44,2.2,.7,TR);
 // how space bends: a well at the creature, and a ring on each beat
 const calm=m.free>=0?1-ph(.3,1.1,m.free):1,live=ph(B.open-.05,B.open+.5,t)*(over>0?1-ph(.4,1.2,over):calm);
 const wk=WELL*W.well*lerp(.7,1,busy)*Math.sqrt(TR)*(.55*ph(B.open-.05,B.open+.6,t)+.45*ph(B.lock-.4,B.lock+.05,t))*(1+.5*m.q+.4*Math.max(0,ring(t,m.lock,3,4))*loud+(hit>0?.8*Math.exp(-hit*5):0))*(over>0?1-ph(0,.7,over):calm)-(over>0?.45*bump(0,.7,over):0);
 wells.push([m.x*.8,m.y*.8,-1.25*RS,wk]);
 const wave=(k,R,a)=>{if(k>0&&k<1)wells.push([m.x,m.y,(.3+R*out(k,1.6))*RS,a*lerp(.4,1,W.light)*(1-k)**1.2]);};
 if(b.loud||m.lock!==B.lock){wave(lin(m.lock,m.lock+1,t),2.8,.26);wave(lin(m.lock+.12,m.lock+1.1,t),2.2,.14);}
 if(m.fail>=0)wave(lin(0,.9,hit),2.8,.26);wave(lin(0,1.2,over),3.6,.38);wave(lin(.14,1.3,over),2.8,.22);
 return {rA,rB,links,lights,wells,T:[m.x*.8,m.y*.8,live,0],busy,dim:W.dim*lerp(.7,1,busy)*live,rs:.66*RS,near:b.near,half:b.half,body:[m.x,m.y,TR]};
}
/** What many creatures are bound to: the cracks of a constellation, or a singularity. */
function hubbing(h){
 const t=seconds()-h.born,B=h.beats,g=h.end?seconds()-h.end-.45:-1,rA=new Float32Array(16),rB=new Float32Array(16),wells=[],lights=[],loud=h.loud?1:.25,ring3=Math.max(0,ring(t,B.lock,3,5))*loud;let busy=h.end?.6:0,pull=0;
 for(const b of h.members)if(bonds.get(b.id)===b&&b.now){busy=Math.max(busy,b.now.busy);pull=Math.max(pull,b.now.q);}
 const live=ph(B.open-.05,B.open+.5,t)*(1-ph(0,.5,g)),put=(i,x,y,rot,len,o,fl)=>{rA.set([x,y,Math.cos(rot),Math.sin(rot)],i*4);rB.set([len*(.35+.65*sat(o)),Math.max(0,o),h.rifts[i].seed,fl],i*4);};
 const d={rA,rB,links:[],lights,wells,hole:[0,0,0,0],T:[0,0,live,0],busy,dim:.45*live,rs:1,near:h.near,half:h.half,body:[0,0,.01],shared:true};
 if(h.way==="ring"){
  h.rifts.forEach((r,i)=>{
   let q=0;for(const b of h.members)if((b.tear===r||b.exit===r)&&bonds.get(b.id)===b&&b.now)q=Math.max(q,b.now.q);
   const o0=B.open+.18*i*loud,o=back(lin(o0,o0+.5,t))*(1-inn(lin(.05*i,.42+.05*i,g),2))*(1+.06*Math.sin(t*1.7+i*2)+.18*q+.25*ring3);
   put(i,r.x,r.y,r.rot,r.len,o,.85*bump(o0,o0+.2,t)**2*loud+.8*bump(.15,.42,g));
  });
  // the star map: a star on everyone, joined by lines, before the chain follows them; all of it flashes when the loop closes
  const n=h.members.length,fade=1-ph(B.lock+.1,B.lock+.7,t);d.T[2]=0;
  if(h.loud&&fade>0)h.members.forEach((b,i)=>{
   if(!seenHere(b))return;const x=b.x-h.x,y=b.y-h.y,t0=B.burst+.45*i/n,s=back(lin(t0,t0+.3,t));if(s<=0)return;
   lights.push([x,y-b.r*.95,.12*Math.sin(t*2+i),1,(.34+.30*bump(B.lock-.08,B.lock+.35,t))*b.rs*s*fade,0,0,0,1,.05+.2*(i%3),1,0]);
   const p=b.prev;if(!seenHere(p))return;const via=b.tear?[[b.tear.x,b.tear.y]]:[],P=[[p.x-h.x,p.y-h.y],...via,[x,y]],e=ph(t0+.12,t0+.5,t);
   for(let q=1;q<P.length;q++){const [ax,ay]=P[q-1],dx=P[q][0]-ax,dy=P[q][1]-ay,D=V(dx,dy),a=Math.atan2(dy,dx),N=Math.max(2,Math.round(D/.30));for(let k=0;k<N;k++){const u=(k+.5)/N;if((q-1+u)/(P.length-1)>e)break;lights.push([ax+dx*u,ay+dy*u,a,1,.10,0,.012*fade+.001,0,0,.1+.2*(i%3),fade*.9,0]);}}
  });
  strike(lights,0,0,h.loud?lin(B.lock,B.lock+.7,t):0,26,h.half*.7,.4,1);
  const w=lin(B.lock,B.lock+1.1,t);if(h.loud&&w>0&&w<1)wells.push([0,0,.3+h.half*out(w,1.6),.20*(1-w)**1.2]);
  return d;
 }
 // the singularity: the cracks fall towards each other, turning, and tear into one
 const s0=h.loud?B.open:0,fall=h.loud?inn(lin(s0+.12,s0+.60,t),1.8):1,R=h.R;
 if(fall<1)h.rifts.forEach((r,i)=>{const a=i/3*TAU+h.seed+fall*3.6,e=lerp(R*1.55,.10,fall);put(i,Math.cos(a)*e,Math.sin(a)*e,a+Math.PI/2+.5*fall,r.len*(1-.45*fall),back(lin(s0-.06+.04*i,s0+.26+.04*i,t)),.85*bump(s0,s0+.2,t)+ph(.75,1,fall));});
 const open=(h.loud?back(lin(s0+.50,s0+.95,t)):ph(0,.5,t))*(1-inn(lin(0,.5,g),2)),kick=h.loud?bump(s0+.48,s0+.85,t):0;
 d.hole=[0,0,R*(.25+.75*sat(open))*(1+.03*Math.sin(t*1.3)+.10*pull+.16*ring3),Math.max(0,open)];d.flare=sat(.8*kick+.7*pull+.6*ring3+(g>0?bump(0,.5,g):0));d.dim=.7*live;
 strike(lights,0,0,h.loud?lin(s0+.52,s0+1.15,t):0,34,R*2,.35,1);strike(lights,0,0,lin(.42,.95,g),24,R*1.4,.2,1);
 for(const [a,b,w,k] of [[s0+.52,s0+1.5,R*2.4,.34],[B.lock,B.lock+1,R*2.2,.22]]){const e=lin(a,b,t);if(h.loud&&e>0&&e<1)wells.push([0,0,.3+w*out(e,1.6),k*(1-e)**1.2]);}
 const e=lin(.4,1.2,g);if(e>0&&e<1)wells.push([0,0,.3+R*2*out(e,1.6),.25*(1-e)]);
 return d;
}
/** The cast itself: a stream of starlight from Nova, and space ringing like a struck bell where it lands. */
function casting(c,t){
 const lights=[],wells=[],{burst}=BEATS,fx=c.from.x-c.x,fy=c.from.y-c.y,n=canvas.tokens.get(c.nova),k=c.r/4;
 const cs=lin(.03,burst,t),L=V(fx,fy)||1,up=Math.min(.8,.12*L);
 if(n?.visible&&cs<1)for(let i=0;i<14;i++){const u=ph(0,1,sat(cs*1.35-i*.025)),x=lerp(fx,0,u),y=lerp(fy,0,u)-Math.sin(Math.PI*u)*up,a=Math.atan2(-fy-up*Math.PI*Math.cos(Math.PI*u),-fx);lights.push(i?[x,y+.05*Math.sin(i*4+u*12),a,1,.26,0,.03*(1-i/15),0,0,.05+i*.06,1,0]:[x,y,0,1,.42,0,0,0,1,.05,1,0]);}
 strike(lights,0,0,lin(burst,burst+.7,t),30,2.6,.3,Math.max(.5,k));
 const w=lin(burst,burst+1,t),v=lin(burst+.12,burst+1.2,t);if(w>0&&w<1)wells.push([0,0,.3+c.r*1.15*out(w,1.6),.30*(1-w)**1.2]);if(v>0&&v<1)wells.push([0,0,.2+c.r*.8*out(v,1.6),.16*(1-v)**1.2]);
 return {rA:new Float32Array(16),rB:new Float32Array(16),links:[],lights,wells,pane:[c.r,c.r*1.3*out(w,2),chainLook().style===2?1-ph(BEATS.lock-.6,BEATS.lock,t):0,0],T:[0,0,0,0],dim:0,rs:1,near:1,half:c.r*1.3+1,body:[0,0,.01]};
}
const seenHere=b=>!b.token.destroyed&&b.token.visible;
const darkness=()=>sat(canvas.environment?.darknessLevel??canvas.darknessLevel??canvas.scene?.environment?.darknessLevel??0);
/** Hand one drawing over, or put it out of sight when it is not on this screen. */
function show(o,d,t,look,dark){
 // Where two bindings share the floor, each darkens and bends it a little less, and leaves the other's cracks alone.
 const list=[...bonds.values(),...hubs],near=list.filter(b=>b!==o&&V(b.x-o.x,b.y-o.y)<b.half+d.half),by=near.length;
 const keep=near.filter(b=>!b.token||seenHere(b)).flatMap(b=>b.R?[0,1.05,2.1].map(a=>[b.x-o.x,b.y-o.y,a,b.R*.8*sat((seconds()-b.born-b.beats.open)*2)]):b.rifts.map(r=>[b.x+r.x-o.x,b.y+r.y-o.y,r.rot,r.len*.5*sat((seconds()-b.born-b.beats.open)*3)])).filter(r=>r[3]>0).sort((a,b)=>V(a[0],a[1])-V(b[0],b[1]));if(by){d.dim/=1+.6*by;d.wells=d.wells.map(w=>[w[0],w[1],w[2],w[3]/Math.sqrt(1+.7*by)]);}
 const g=grid(),w=canvas.stage.worldTransform,k=V(w.a,w.b),s=canvas.app.renderer.screen,p=w.apply({x:o.x*g,y:o.y*g}),far=(d.half+3)*g*k;
 if(p.x<-far||p.y<-far||p.x>s.width+far||p.y>s.height+far){o.view?.hide();return;}
 // Under everyone who stands near it, on whatever height: nobody's picture may be bent.
 const bodies=[];let low=o.token?.document.elevation??0;
 for(const q of canvas.tokens.placeables){if(!q.visible)continue;const c=centre(q);if(Math.max(Math.abs(c.x-o.x),Math.abs(c.y-o.y))>d.half+c.r)continue;low=Math.min(low,q.document.elevation??0);bodies.push(q.id===o.id?[...d.body,0,1]:[c.x-o.x,c.y-o.y,c.r,0]);}
 bodies.sort((a,b)=>V(a[0],a[1])-V(b[0],b[1]));
 (o.view??=stage.view()).set({...d,x:o.x*g,y:o.y*g,grid:g,scale:k*canvas.app.renderer.resolution,elevation:low,t,look,dark,bodies,keep,box:[-d.half,-d.half,2*d.half,2*d.half]});
}
/** Nothing here may ever stop Foundry's own clock. */
const safely=f=>()=>{try{f();}catch(e){console.error("Astral Chains |",e);give("an error while drawing");}};
/** Before Foundry draws: get this moment ready, and move the pictures of those who struggle.
 *  settle() puts them back as soon as they have been drawn. Nothing else ever sees them moved. */
function before(){
 settle();if(stage?.lost){give("the graphics card took its memory back");return;}
 if(!riftsReady()||!canvas.ready)return;
 if(!bonds.size&&!casts.size)return;
 if(!began)began=seconds();
 const g=grid(),t=seconds()-began,look=chainLook(),dark=ph(.1,.65,darkness());
 for(const c of casts.values()){const a=seconds()-c.born;if(a>BEATS.lock){c.view?.hide();continue;}show(c,casting(c,a),t,look,dark);}
 for(const h of hubs){if(h.members.some(b=>seenHere(b)))show(h,hubbing(h),t,look,dark);else h.view?.hide();}
 for(const b of bonds.values()){
  if(!seenHere(b)){b.view?.hide();continue;}
  const p=centre(b.token);if(!b.act||b.act.kind==="renew"){b.x=p.x;b.y=p.y;}b.r=p.r;
  if(b.hub)tether(b);const m=moment(b),d=binding(b,m);b.mx=m.x;b.my=m.y;b.now={q:m.q,busy:d.busy};show(b,d,t,look,dark);
  const mesh=b.token.mesh;if(!mesh||mesh.destroyed||!m.x&&!m.y&&!m.turn)continue;
  shifted.push({mesh,x:mesh.position.x,y:mesh.position.y,r:mesh.rotation});
  mesh.position.set(mesh.position.x+m.x*g,mesh.position.y+m.y*g);mesh.rotation+=m.turn;
 }
}
function after(){settle();pace();}
function settle(){for(const {mesh,x,y,r} of shifted.splice(0))if(!mesh.destroyed){mesh.position.set(x,y);mesh.rotation=r;}}

/* ---- keeping up ---- */
let last=0,usual=17,now_=17,slow=0;
function pace(){
 if(globalThis.novaKeepDetail)return;                              // for testing: full detail however slow it is
 const n=performance.now(),d=Math.min(400,n-last);last=n;if(d<=0)return;
 if(loading&&(casts.size||bonds.size)){now_=usual;slow=0;return;}   // getting the next level ready is slow by itself
 if(!stage||!casts.size&&!bonds.size){usual+=(d-usual)*Math.min(.3,d/900);now_=usual;slow=0;return;}
 now_+=(d-now_)*Math.min(.5,d/300);
 const cap=canvas.app.ticker.maxFPS?1500/canvas.app.ticker.maxFPS:0;
 slow=now_>Math.max(30,usual*1.7,cap)?slow+d:Math.max(0,slow-2*d);
 if(slow<1300)return;                                              // that long without a break
 slow=0;now_=usual;
 if(level()!=="low"){lower++;void prepareRifts();return;}
 give("this computer cannot keep up with it. Set Astral Chains animation to Low, or try again after reloading");
}
let ticker=null;
const first=safely(before),then=safely(after);
export function startRifts(){
 stopRifts();ticker?.remove(first);ticker?.remove(then);ticker=canvas.app.ticker;
 ticker.add(first,null,PIXI.UPDATE_PRIORITY.LOW+.25);ticker.add(then,null,PIXI.UPDATE_PRIORITY.UTILITY-1);
}
export function haltRifts(){ticker?.remove(first);ticker?.remove(then);ticker=null;stopRifts();}
export const riftState=()=>({ready:riftsReady(),level:level(),frame:Math.round(now_),usual:Math.round(usual),bends:stage?.bends()??false,look:(({colour,cracks,chains})=>[colour,cracks,chains].join("/"))(chainLook()),bonds:[...bonds.values()].map(b=>({id:b.id,t:+(seconds()-b.born).toFixed(2),act:b.act?.kind??null,way:b.way,rifts:(b.hub??b).rifts.length})),links:stage?.links()??0});
