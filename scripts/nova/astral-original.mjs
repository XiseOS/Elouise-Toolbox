// The original Astral Chains: cracks open in space round every creature caught, and crystal chains come out and hold it.
// This file decides what happens when. rift-stage.mjs draws the chains and rift-floor.mjs the floor; both load only once needed.
//
//   cast      starlight, the place shatters, cracks open, the chains whip round and lock
//   held      for as long as the creature has the condition
//   fail      it hauls itself against the chains, the cracks strain, and it is dragged back
//   win       it hauls harder, the chains snap one after another, and it is free
//   release   the chains let go and slide back into the cracks
import {chainLook,recolour} from "./chain-look.mjs";
const SETTING="astralChainsQuality";
let ID="",S=null,stage=null,floor=null,bands=null,loading=null,refused=false,began=0,scale=1,falls=0,rest=0;
const bonds=new Map(),casts=new Map(),shifted=[];
const seconds=()=>performance.now()/1000;

/* ---- when things happen, in seconds ---- */
// From the click. The chains lock at the moment the rules apply: powers.bind.impact in geometry.mjs.
export const BEATS=Object.freeze({burst:.40,open:.48,out:1.05,lock:2.1});
const QUIET=Object.freeze({open:0,out:.2,lock:.95});            // already held when this screen first sees it
export const FAIL_HIT=1.42,WIN_SNAPS=Object.freeze([1.15,1.31,1.46]),WIN_BURST=1.46;
const FAIL=[[0,0],[.2,.15],[.36,.06],[.58,.27],[.74,.14],[1,.4],[1.34,.46],[1.45,-.2],[1.6,.08],[1.76,-.03],[1.95,0]];
const WIN=[[0,0],[.2,.18],[.34,.08],[.56,.32],[.7,.2],[.94,.5],[1.14,.56],[1.2,.66],[1.3,.68],[1.36,.78],[1.45,.8],[1.7,1.05],[2.05,.95],[2.75,0]];
const VIO=[1.0,.55,2.6],PNK=[2.0,.6,1.7],ICE=[.6,1.1,2.8],WHT=[2,1.8,2.4],TAU=Math.PI*2,SLOTS=24;

/* ---- which drawing this computer gets ---- */
export function init(moduleId){ID=moduleId;}
/** Another level was chosen. */
export function again(){refused=false;falls=rest=0;scale=1;shut();}
/** Another look was chosen: the next picture has it. */
export function restyle(){}
export function level(){
 if(refused)return "simple";
 let v="high",calm=false;
 try{v=game.settings.get(ID,SETTING);}catch{}
 try{calm=!!game.settings.get("core","photosensitiveMode");}catch{}
 return calm||globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches?"simple":v;
}
/** True while the full drawing can be used at this moment. */
export const riftsReady=()=>!!stage&&!stage.lost&&!refused&&level()!=="simple";
function shapesOf(){
 const make=()=>import("./rift-shapes.mjs").then(m=>m.shapes());
 if(typeof Worker!=="function")return make();
 return new Promise((done,no)=>{
  const w=new Worker(new URL("./rift-shapes.mjs",import.meta.url),{type:"module"});
  w.onmessage=e=>{w.terminate();done(e.data);};w.onerror=e=>{w.terminate();no(e);};w.postMessage(0);
 }).catch(make);
}
let shapes=null;
/** Get everything ready while nobody is waiting for it. */
export function prepareRifts(){
 if(stage||refused||level()==="simple"||performance.now()<rest)return loading??Promise.resolve();
 return loading??=(async()=>{
  let made=null,under=null,wraps=null;
  try{
   const [mod,F,B,sh]=await Promise.all([import("./rift-stage.mjs"),import("./rift-floor.mjs"),import("./star-bands.mjs"),shapes??=shapesOf()]);S=mod;
   const quality=level();if(quality==="simple"||!canvas.app?.renderer)return;
   if(canvas.app.renderer.context.webGLVersion!==2)return give("WebGL 2 is needed");
   made=S.createStage({shapes:sh,quality});under=F.createFloor(canvas.app.renderer,sh,quality);wraps=B.createBands(canvas.app.renderer);
   made.el.addEventListener("webglcontextlost",()=>{if(stage===made)stumble("the graphics card took its memory back");});
   await Promise.all([made.warm(),under.warm(),wraps.warm()]);
   if(made.lost)throw Error("a shader did not compile");
   if(level()!==quality){made.dispose();under.dispose();wraps.dispose();return;}
   stage=made;floor=under;bands=wraps;
  }catch(e){try{under?.dispose();wraps?.dispose();made?.dispose();}catch{}made=null;console.warn("Astral Chains |",e);stumble("it could not be got ready");}
  finally{loading=null;}
 })();
}
function shut(){settle();for(const b of bonds.values())b.gone=true;bonds.clear();casts.clear();const s=stage,f=floor,w=bands;stage=floor=bands=null;try{f?.dispose();w?.dispose();}catch{}try{s?.dispose();}catch{}}
/** Something went wrong that may well pass: start afresh, a few times, before turning to the simple drawing for good. */
function stumble(why){if(++falls>4)return give(why);console.warn("Astral Chains | starting afresh: "+why+".");rest=performance.now()+400*4**(falls-1);shut();}
function give(why){refused=true;console.warn("Astral Chains | using the simple drawing: "+why+".");shut();}
export function stopRifts(){settle();bonds.clear();casts.clear();clear();}
function clear(){floor?.hide();bands?.show([]);}

/* ---- where the cracks open ---- */
const grid=()=>canvas.dimensions?.size??canvas.grid.size;
const centre=t=>{const g=grid();return {x:t.center.x/g,y:-t.center.y/g,r:Math.max(t.w,t.h)/2/g};};
const gap=(a,b)=>Math.abs(((a-b)%TAU+TAU*1.5)%TAU-Math.PI);
const number=s=>{let h=7;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return h%997;};
/** Cracks that meet beneath one creature, where the ground opens. */
function layBelow(b,room){
 const {x,y,r}=b,n=Math.min(room,3),out=[];
 for(let j=0;j<n;j++){const a=TAU*(j/n+S.hash(b.seed)/3)+.35*(S.hash(b.seed+j)-.5);out.push({j,a,x:x+Math.cos(a)*r*.86,y:y+Math.sin(a)*r*.86,len:.16+.78*r,rot:a,v:(b.seed+j*2)%5,seed:b.seed%89+j*5,dir:j%2?-1:1,delay:.06*j,turn:4});}
 b.dir=-Math.PI/2+.5*(S.hash(b.seed+9)-.5);b.rifts=out;b.at={x,y};
}
/** How far the ground is open beneath it, 0 to 1: for the cast, again whenever it fights the bands, and when it is let go. */
function pitOf(b,m){
 const {ph}=S,B=b.beats,t=m.t;let k=b.loud?ph(B.open,B.open+.45,t)*(1-ph(B.lock+.62,B.lock+1.12,t)):0;
 if(m.fail>=0)k=Math.max(k,.80*ph(.25,.75,m.fail)*(1-ph(FAIL_HIT+.40,FAIL_HIT+.80,m.fail)));
 if(m.win>=0)k=Math.max(k,.80*ph(.25,.75,m.win)*(1-ph(WIN_BURST+.35,WIN_BURST+.95,m.win)));
 if(m.free>=0)k=Math.max(k,.85*ph(0,.25,m.free)*(1-ph(.75,1.15,m.free)));
 return k;
}
/** Cracks round one creature: spread out, and clear of the other creatures and of each other. */
function lay(b,room){
 b.below=chainLook().chains==="rising";if(b.below)return layBelow(b,room);
 const {x,y,r}=b,{hash}=S,n=Math.min(room,3),d=r*1.28+.50,len=Math.min(2,.28+.62*r),out=[];
 const others=canvas.tokens.placeables.filter(t=>t.id!==b.id&&t.visible).map(centre);
 const near=[...bonds.values()].filter(o=>o!==b).flatMap(o=>o.rifts);
 for(let j=0;j<n;j++){
  let best=null;
  for(let k=0;k<18;k++){
   const a=TAU*(k+hash(b.seed))/18,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;let cost=.25*hash(b.seed+k*7+j);
   for(const o of others)cost+=2.4*Math.max(0,1-(Math.hypot(px-o.x,py-o.y)-o.r)/(len*.75));
   for(const o of near)cost+=1.6*Math.max(0,1-Math.hypot(px-o.x,py-o.y)/((len+o.len)*.8));
   for(const o of out)cost+=3*Math.max(0,1-gap(a,o.a)/(TAU/n*.92));
   if(!best||cost<best.cost)best={cost,a,x:px,y:py};
  }
  out.push({j,a:best.a,x:best.x,y:best.y,len,rot:best.a+Math.PI/2+(hash(b.seed+j*3+1)-.5)*.5,v:(b.seed+j*2)%5,seed:b.seed%89+j*5,dir:j%2?-1:1,delay:.09*j+.16*hash(b.seed+2)});
 }
 // It struggles away from its cracks. The one that holds it back the most snaps last.
 let vx=0,vy=0;for(const o of out){vx-=Math.cos(o.a);vy-=Math.sin(o.a);}
 b.dir=Math.hypot(vx,vy)>.25?Math.atan2(vy,vx):out[0].a+Math.PI/2;
 out.sort((p,q)=>Math.cos(q.a-b.dir)-Math.cos(p.a-b.dir)).forEach((o,j)=>{o.j=j;});
 // Each goes most of the way round by itself and they cross one another, so that together they are a proper binding.
 for(const o of out){o.dir=o.j%2?-1:1;o.turn=n===3?[3.6,4.0,5.6][o.j]:n===2?[4.2,5.7][o.j]:5.7;}
 b.rifts=out;b.at={x,y};
}
const room=()=>SLOTS-[...bonds.values()].reduce((n,b)=>n+b.rifts.length,0);
function bind(id,beats,born,loud,share=99){
 const t=canvas.tokens.get(id);if(!t)return null;
 const n=Math.min(share,room());if(n<1)return null;
 const b={id,token:t,...centre(t),seed:number(id),beats,born,loud,act:null,rifts:[],since:seconds()};
 lay(b,n);bonds.set(id,b);return b;
}

/* ---- what the module tells it ---- */
/** A cast, age seconds after the click. ids: everyone caught. Returns false when the simple drawing should play instead. */
export function castRifts({id,shape,ids,nova,age=0}){
 if(!riftsReady()||!canvas.ready)return false;
 const g=grid(),born=seconds()-age,targets=ids.filter(i=>canvas.tokens.get(i)&&!bonds.has(i));
 for(const i of ids)if(bonds.has(i)){const b=bonds.get(i);b.act={kind:"renew",at:born+BEATS.lock-b.born};}
 casts.set(id,{id,born,ids,nova,x:shape.end.x/g,y:-shape.end.y/g,r:shape.r/g,from:{x:shape.source.x/g,y:-shape.source.y/g}});
 targets.forEach((i,k)=>bind(i,BEATS,born,true,Math.max(1,Math.floor(room()/(targets.length-k)))));
 return true;
}
/** An Escape check has been rolled. Returns how many cracks hold it and the clock its sounds go by, or null when it is not drawn here. */
export function struggle(id,free){
 const b=bonds.get(id);if(!b||!riftsReady())return null;
 const t=seconds()-b.born,at=Math.max(t,b.beats.lock+.25);
 b.act={kind:free?"win":"fail",at};
 return {chains:b.rifts.length,clock:()=>bonds.get(id)===b?seconds()-b.born-at:null};
}
export function letGo(id){
 const b=bonds.get(id);if(!b||["win","release"].includes(b.act?.kind))return;
 b.act={kind:"release",at:Math.max(seconds()-b.born,b.beats.out)};
}
/** Where the chains of these creatures come out, in squares with y down, which way they are shot, and when after the click. */
export const riftSpots=ids=>ids.flatMap(i=>{const b=bonds.get(i);return !b||!b.loud?[]:b.rifts.map(r=>({x:r.x,y:-r.y,a:b.below?Math.atan2(-Math.sin(r.a),Math.cos(r.a)):Math.atan2(r.y-b.y,b.x-r.x),at:b.beats.out+.6*r.delay+(b.below?.10:.02)}));});
/** Is this creature's binding drawn in full now? */
export const boundInFull=id=>bonds.has(id)&&riftsReady();
/** Called every frame with the ids of everyone who has the condition and can be seen. Returns true when a binding has just run out. */
export function holdRifts(held){
 if(!riftsReady())return false;
 const t=seconds();let ended=false;
 for(const b of [...bonds.values()]){
  const age=t-b.born;
  if(b.act?.kind==="win"&&age>b.act.at+3||b.act?.kind==="release"&&age>b.act.at+1.6||b.token.destroyed){bonds.delete(b.id);continue;}
  if(held.has(b.id)){
   b.last=t;
   // Moved by the GM or by another effect: the cracks close and open again where it stands now.
   const p=centre(b.token);if(!b.act&&age>b.beats.lock+.5&&Math.hypot(p.x-b.at.x,p.y-b.at.y)>(b.below?.01:.55)){if(b.below){for(const o of b.rifts){o.x+=p.x-b.at.x;o.y+=p.y-b.at.y;}b.at=p;}else letGo(b.id);}
  }else if(!b.act&&(b.last?t-b.last>.7:age>b.beats.lock+4)){ended||=!!b.last&&seenHere(b);letGo(b.id);}   // time for the message that says how it ended
 }
 for(const id of held)if(!bonds.has(id))bind(id,QUIET,t,false);
 for(const c of [...casts.values()])if(t-c.born>4)casts.delete(c.id);
 return ended;
}

/* ---- the drawing ---- */
const keys=(K,t)=>{if(t<=K[0][0])return K[0][1];for(let i=1;i<K.length;i++)if(t<K[i][0]){const k=(t-K[i-1][0])/(K[i][0]-K[i-1][0]);return K[i-1][1]+(K[i][1]-K[i-1][1])*k*k*(3-2*k);}return K[K.length-1][1];};
const ring=(t,te,f=9,d=4.5)=>t<te?0:Math.exp(-(t-te)*d)*Math.sin((t-te)*f*TAU);
/** One creature's moment, read once a frame: how hard it pulls, and where everything stands. */
function moment(b){
 const {lin,ph}=S,t=seconds()-b.born,B=b.beats,k=b.act?.kind,a=b.act?t-b.act.at:-1;
 if(k==="fail"&&a>2.2||k==="renew"&&a>1)b.act=null;
 const n=b.rifts.length,m={t,a,win:k==="win"&&a>=0?a:-1,fail:k==="fail"&&a>=0?a:-1,free:k==="release"&&a>=0?a:-1,lock:k==="renew"&&b.act?b.act.at:B.lock};
 if(!b.act)m.a=m.win=m.fail=m.free=-1;
 m.haul=m.fail>=0?keys(FAIL,m.fail):m.win>=0?keys(WIN,m.win):0;
 m.snap=j=>m.win>=0?WIN_SNAPS[3-n+j]:1e9;
 m.gone=j=>m.win>=0?B0(b)+WIN_BURST+.42+.07*j:m.free>=0?B0(b)+.55+.05*j:1e9;
 m.quake=m.fail>=0&&m.fail<FAIL_HIT||m.win>=0&&m.win<WIN_BURST?Math.max(0,m.haul):0;
 return m;
}
const B0=b=>b.act.at;
/** The bands bite: how hard they squeeze the creature at this moment, 0 to 1. Then comes a tug towards the crack that holds most. */
const TUG=.20,bite=x=>x<=0?0:x<.09?x/.09:Math.exp(-(x-.09)*4.2)*(1+.35*Math.sin((x-.09)*17));
const grip=(b,m)=>b.act&&m.win>=0?0:Math.min(1,(b.loud||m.lock!==b.beats.lock?bite(m.t-m.lock+.05):0)+(m.fail>=0?.9*bite(m.fail-FAIL_HIT+.03):0));
const tug=(b,m)=>{const one=x=>x<=0?0:Math.exp(-x*5.5)*Math.sin(Math.min(x*17,x*13+.6));return b.loud&&m.win<0&&m.free<0?one(m.t-b.beats.lock-TUG):0;};
const pullOf=(b,r,m)=>{if(m.win>WIN_BURST+.05)return 0;const h=Math.max(0,m.haul),k=Math.max(0,-Math.cos(r.a-b.dir));return Math.min(1,h*(.35+1.5*k)*1.15);};
function drawRift(s,b,r,m){
 const {V3,lin,ph,back,bump,out,hash,rnd,spin,ZR}=S,{t}=m,T=b.beats.open+r.delay,G=b.below?1e9:m.gone(r.j),pit=b.below?pitOf(b,m):1,st=pullOf(b,r,m),snap=m.win>=0?m.snap(r.j)+b.act.at:1e9;
 if(pit<=.01){r.slot=-1;return;}
 const gr=ph(0,.5,pit)*out(lin(T,T+.42,t))*(1-ph(G+.16,G+.55,t)),pop=back(lin(T+.24,T+.66,t)),shut=1-ph(G,G+.3,t)**1.5;
 const jolt=.22*Math.max(0,ring(t,m.lock,3.2,5))*(b.loud?1:.3)+(m.fail>=0?.3*Math.max(0,ring(m.fail,FAIL_HIT,3.2,5)):0)+.4*Math.max(0,ring(t,snap,3,5));
 const o=Math.max(0,pit*pop*shut*(.86+.05*Math.sin(t*1.9+r.seed*2)+.26*st+jolt)),far=pit*(.62*ph(T+.1,T+.7,t)+.2*st+.04*Math.sin(t*1.3+r.seed))*(1-ph(G+.1,G+.5,t));
 const fl=Math.max(bump(T+.18,T+.5,t)*.45*(b.loud?1:.4),bump(G+.2,G+.62,t)*1.2,.45*bump(snap,snap+.25,t));
 r.slot=gr<=0&&fl<=0?-1:s.rift(r.x,r.y,r.rot,r.len*(1+.05*st),r.v,o,gr,far,st+.5*fl,fl);
 if(r.slot<0)return;
 s.mask(r.x,r.y,r.len*2.1);
 const p=V3(r.x,r.y,ZR);s.lamp(r.x,r.y,.9,"#b39cff",r.len*1.05*o+3*fl*r.len+1.3*st);
 const w=t-T-.26;if(b.loud&&w>0&&w<.75)s.wave(r.x,r.y,w*2.6*r.len,.13*r.len*(1-w/.75));
 const c=t-G-.3;if(c>0&&c<.8)s.wave(r.x,r.y,c*3.2*r.len,.17*r.len*(1-c/.8));
 if(shut<1&&c<.1)s.pull(r.x,r.y,r.len,r.len*.26*ph(G,G+.34,t));
 // light spilling out of it
 const ux=Math.cos(r.rot),uy=Math.sin(r.rot);s.glow(p,r.len*1.6,VIO,.04*o+.12*fl,r.rot,.5);
 for(let i=0;i<9;i++){const k=(i+.5)/9*2-1+.05*Math.sin(t*.8+i),e=(1-k*k)*o,q=.35+.65*Math.sin(t*(1.1+hash(i+r.seed))+i*2.4)**2;for(const z of [1,-1])s.glow(V3(r.x+ux*k*r.len*.85-uy*z*r.len*.3,r.y+uy*k*r.len*.85+ux*z*r.len*.3,.55),r.len*(.34+.2*hash(i*3+r.seed)),VIO,.045*e*q*(1+st),r.rot+Math.PI/2+k*.55*z,.2);}
 // splinters of the room, knocked loose, hanging, then drawn back in
 const N=r.len>1?17:10;
 for(let i=0;i<N;i++){
  const h=hash(i*3+r.seed*17),q=hash(i*7+r.seed*5),k=(q-.5)*2.1,z=i&1?1:-1,f=out(lin(T+.26+.1*h,T+.9+.25*h,t)),e=Math.max(ph(G+.02+.1*h,G+.34,t),1-pit);if(f<=0||e>=1)continue;
  const d=(.2+.62*h)*f*(1-e)*(1+.12*st),qx=r.x+(ux*k*.95-uy*z*d)*r.len,qy=r.y+(uy*k*.95+ux*z*d)*r.len;if(b.below&&Math.hypot(qx-b.px,qy-b.py)<b.r*1.15)continue;const up=ZR+.1+(1.1*bump(T+.26,T+1.1,t)*h+.16+.42*hash(i+9))*f*(1-e)+.045*Math.sin(t*1.2+i*2);
  s.put(s.glass,V3(qx,qy,up),spin(rnd(i+r.seed*9),(hash(i+4)-.5)*1.5+(1-f)*7+e*6+.22*Math.sin(t*.7+i)+st*.12*Math.sin(t*43+i)),r.len*(.045+.105*hash(i*5+r.seed)**1.6)*Math.min(1,f*4)*(1-e*.7),.12*bump(T+.26,T+.8,t)+.35*e);
 }
 for(let i=0;i<14;i++){const u=(t*(.22+.25*hash(i+r.seed))+hash(i*3+r.seed))%1,k=(hash(i*5+r.seed)-.5)*1.5;s.glow(V3(r.x+ux*k*r.len*.8+(hash(i+2)-.5)*u*.7*r.len,r.y+uy*k*r.len*.8+(hash(i+6)-.5)*u*.7*r.len,ZR+u*1.5),.022+.03*hash(i),i%3?VIO:WHT,1.5*Math.sin(Math.PI*u)*o);}
 if(fl>.02)s.flare(p.clone().add(V3(0,0,.2)),r.len*(.8+1.2*fl),WHT,.22*fl,r.rot);
 if(b.loud)s.sparks(p,lin(T+.24,T+1,t),N+8,r.len*1.5,r.seed*31,[VIO,WHT],.04);
 s.sparks(p,lin(G+.3,G+1.05,t),N+8,r.len*1.2,r.seed*37,[VIO,WHT],.045);
}
// The way a chain runs: from far away inside the crack, slantwise up along it, over its near edge, into its own share of the
// ring round the body and, for some, across it. The links stay readable in the crack because it never dives straight down.
function route(s,b,r,t,o){
 const {V3,lerp,sat,ZR,THREE}=S,R=b.r,n=b.rifts.length,P=[],size=linkSize(b);
 const lo=o.loose,D=Math.hypot(r.x-b.px,r.y-b.py),A=Math.atan2(r.y-b.py,r.x-b.px),rr=R*(1.045+.34*lo-.035*o.tight),z0=.13+(.035+.1*Math.min(R,2))*r.j+lo*.32;
 const tg=Math.acos(Math.min(.95,rr/Math.max(D,rr*1.06))),a0=A+r.dir*Math.min(tg,1.25)*(1-.3*lo),ex=b.px+Math.cos(a0)*rr,ey=b.py+Math.sin(a0)*rr;
 const ax=Math.cos(r.rot),ay=Math.sin(r.rot),on=ax*(r.x-ex)+ay*(r.y-ey)>=0?1:-1,L=r.len,cam=s.cam.position,vx=-ay,vy=ax,to=vx*(b.px-r.x)+vy*(b.py-r.y)>=0?1:-1;
 // k: how far along the crack, side: from its middle line (0) to the lip that faces the body (1) and past it, z: depth
 const spot=(k,side,z)=>{const x=k*on,y=s.crack(r.v,x,to*Math.min(1,side))+to*Math.max(0,side-1);return V3(r.x+(ax*x+vx*y)*L+(r.x-cam.x)*z/(ZR-cam.z),r.y+(ay*x+vy*y)*L+(r.y-cam.y)*z/(ZR-cam.z),ZR+z);};
 for(const [k,w,z] of [[.98,0,-1.2],[.68,0,-.84],[.36,.02,-.48],[.06,.22,-.18]]){const q=spot(k,w,z*L),m=.022*L*(-z);q.x+=Math.sin(t*1.5+z*3+r.seed)*m;q.y+=Math.cos(t*1.2+z*3)*m;P.push(q);}
 const c=spot(-.18,.86,0),lip=spot(-.34,1.17,.07+.12*lo);r.lip=c;P.push(c,lip);
 const e=V3(ex,ey,z0);for(const k of [.35,.68]){const m=lip.clone().lerp(e,k);m.z+=.12*Math.sin(Math.PI*k)*(1-.75*o.st)*(1-o.tight*.3)+.15*lo;P.push(m);}
 // Round the body, then over the top of it and down on the other side.
 const turn=r.turn,K=Math.round(turn/.30);
 for(let k=0;k<=K;k++){const a=a0+r.dir*turn*k/K,q=rr*(1+.05*lo*Math.sin(k*1.1+t*6));P.push(V3(b.px+Math.cos(a)*q,b.py+Math.sin(a)*q,z0+.04*Math.sin(k*.9+r.seed)+lo*.10*Math.sin(k*.8+t*5)));}
 if(straps(b,r)){
  const a=a0+r.dir*turn,d=a+r.dir*(2.35+.3*r.j),p=V3(Math.cos(a)*rr,Math.sin(a)*rr,0),q=V3(Math.cos(d)*rr*.99,Math.sin(d)*rr*.99,0),top=z0+.06+.18*Math.min(R,2)+.06*r.j;
  for(const [k,z] of [[.12,.75],[.32,1],[.55,1.04],[.78,.95],[.94,.5]]){const m=p.clone().lerp(q,k);P.push(V3(b.px+m.x*.98,b.py+m.y*.98,lerp(z0,top+.2*lo,z)));}P.push(V3(b.px+q.x,b.py+q.y,z0+.02));
 }
 // the taut run hums, the slack one swings
 const X=new THREE.CatmullRomCurve3(P,false,"centripetal").getPoints(P.length*7),nx=-Math.sin(A),ny=Math.cos(A);
 for(let i=0;i<X.length;i++){const u=sat((i-35)/21),w=Math.sin(Math.PI*u),tail=sat((i-35)/20)*lo,a=w*o.hum*Math.sin(u*TAU+t*70)+w*o.swing*Math.sin(u*5-t*6+r.seed)+tail*.05*R*Math.sin(i*.13-t*11+r.seed);X[i].x+=nx*a;X[i].y+=ny*a;if(i>35)X[i].z=Math.max(.07,X[i].z+w*o.hum*.6*Math.cos(t*61));}
 return X;
}
const linkSize=b=>Math.min(.7,.062+.195*b.r),straps=(b,r)=>r.j<(b.r>.6?b.rifts.length-1:1)||b.rifts.length===1;
const part=(X,i)=>{let a=0,b=0;for(let k=1;k<X.length;k++){const d=X[k].distanceTo(X[k-1]);a+=d;if(k<=i)b+=d;}return b/a;};
function drawChain(s,b,r,m){
 const {V3,lin,ph,lerp,sat,bump}=S,{t}=m,size=linkSize(b),t0=b.beats.out+.6*r.delay,L=b.beats.lock;if(t<t0||r.slot<0&&m.win<0)return;
 const st=pullOf(b,r,m),sn=m.snap(r.j),hit=m.fail-FAIL_HIT,loud=b.loud?1:.25,unwind=m.free>=0?ph(0,.62,m.free):0;
 const o={loose:1-ph(L-.32,L,t)+unwind*.8,tight:(hit>0?1.2*ph(0,.08,hit)*(1-ph(.5,.8,hit)):0)+.35*Math.max(0,ring(t,m.lock,3,5)),st,
  hum:.022*st+(t<m.lock+.8?.05*Math.abs(ring(t,m.lock,1,6)):0)+(hit>0?.05*Math.exp(-hit*6):0),swing:.035*(1-st)*(1+2.2*Math.max(0,m.haul)*Math.max(0,Math.cos(r.a-b.dir)))};
 const X=r.path=route(s,b,r,t,o),go=lin(t0,L-.1,t);let tip=lerp(part(X,14),1,Math.min(1,go**1.5*(1.35-.35*go)));if(unwind)tip*=1-unwind;if(tip<=.01)return;
 const inside=part(X,30),rid=r.slot;
 const heat=u=>{const p=.42*Math.exp(-(((u-((t*.42+r.j*.23)%1.5))/.045)**2));return .04+p+st*.26*(.5+.5*Math.sin(u*60-t*32))+.28*loud*bump(m.lock-.06,m.lock+.35,t)*Math.exp(-Math.abs(u-.6)*2)+(hit>-.04?.24*bump(-.04,.38,hit):0);};
 if(m.win<sn){
  const e=s.chain(X,{tip,size,heat,rid,inside,seed:r.seed,barb:straps(b,r)?1-.45*ph(L-.1,L+.3,t):1-ph(L-.3,L-.05,t)});
  // its light on the edge it runs over, and dust knocked loose there under strain
  s.glow(r.lip,size*1.5,VIO,.30+.5*st);s.glow(r.lip,size*.55,WHT,.16+.5*st);
  if(go<1&&b.loud){s.glow(e.p,size*1.6,VIO,.8);s.flare(e.p,size*2.4,WHT,.55,t*3);s.sparks(V3(r.x,r.y,S.ZR+.1),lin(t0,t0+.8,t),18,r.len*1.3,r.seed*13,[VIO,ICE],.035);}
  return;
 }
 const k=m.win-sn,cut=part(X,46),back=lin(0,.62,k);
 if(back<1&&rid>=0){                                              // the broken end lashes back into the crack
  const c=lerp(cut,inside*.35,back**1.7),w=bump(-.1,.6,k),Y=X.map((p,i)=>{const u=sat((i-34)/14);return p.clone().add(V3(Math.sin(i*.35-t*26)*.14*u*w,Math.cos(i*.32-t*24)*.14*u*w,.25*u*bump(0,.6,k)));});
  s.chain(Y,{tip:c,size,heat:.3*(1-back),rid,inside,seed:r.seed});
 }
 // what was round the body holds until the last one goes, then all of it bursts
 const z=lin(WIN_BURST,WIN_BURST+1.35,m.win);
 if(z<=0||!r.X){r.X=X;r.c={x:b.px,y:b.py};}
 if(z<1)s.chain(z>0?r.X:X,{tip:1,from:cut+.02,size,heat:.08+.26*(1-lin(sn,WIN_BURST+.1,m.win)),burst:z,seed:r.seed*7,spread:{...r.c,k:.6+.9*b.r}});
 r.sp??=X[46].clone();
 if(k<.8){s.sparks(r.sp,k/.8+.001,34,1.5,r.seed*51,[VIO,WHT,ICE],.055);s.flare(r.sp,1.4*(1-lin(0,.3,k))**2+.01,WHT,.6);if(k<.6)s.wave(r.sp.x,r.sp.y,k*3,.1*(1-k/.6));}
}
/** The same moment for the bands of night sky: star-bands.mjs draws them, and their sparks are added here. */
function drawBands(s,b,m,effect){
 const {V3,lin,ph,sat,bump,ZR}=S,{t}=m,L=b.beats.lock,hit=m.fail-FAIL_HIT,over=m.win>=0?lin(WIN_BURST,WIN_BURST+.55,m.win):m.free>=0?ph(.1,.8,m.free):0,list=[];
 const tight=(hit>0?1.5*ph(0,.08,hit)*(1-ph(.4,.9,hit)):0)+2.2*grip(b,m),shut=ph(L-.08,L+.08,t),pit=b.below?pitOf(b,m):0;
 for(const r of b.rifts){
  const t0=b.beats.out+.6*r.delay,sn=m.snap(r.j),k=m.win-sn,st=k>0?0:pullOf(b,r,m),go=lin(t0+.08,L-.34,t),free=m.free>=0?ph(.08,.75,m.free):0,back=k>0?ph(0,.62,k):free;
  const loose=.95-.60*ph(L-.46,L-.16,t)-.35*lin(L-.13,L+.01,t)**2+(k>0?1.1*S.out(lin(0,.5,k)):0)+free*.7,tip=go**1.8*(1.6-.6*go)*(1-back);
  if(["stardust","lightning"].includes(effect)&&r.slot>=0)r.path=route(s,b,r,t,{loose:0,tight:0,st,hum:0,swing:0});
  const out_=b.below?1.22*b.r:0;list.push({x:out_?b.x+Math.cos(r.a)*out_:r.x,y:out_?b.y+Math.sin(r.a)*out_:r.y,from:b.below?1-ph(.12,.60,pit):0,tip,loose,tight,strain:sat(st*1.1+.55*bump(m.lock+TUG-.06,m.lock+TUG+.30,t)*(b.loud?1:0)),heat:sat(.55*bump(m.lock-.06,m.lock+.5,t)*(b.loud?1:.2)+(hit>-.04?.8*bump(-.04,.5,hit):0)+.5*st+(k>0?.8*(1-back):0)),seed:r.seed});
  if(go>0&&go<1&&b.loud)s.sparks(V3(r.x,r.y,ZR+.1),lin(t0,t0+.8,t),16,r.len*1.2,r.seed*13,[VIO,ICE],.03);
  if(k>0&&k<.8){const p=V3(b.px+Math.cos(r.a)*b.r*.95,b.py+Math.sin(r.a)*b.r*.95,.4);s.sparks(p,k/.8+.001,30,1.3*(.5+b.r),r.seed*51,[VIO,WHT,ICE],.05);s.flare(p,1.1*(1-lin(0,.3,k))**2+.01,WHT,.5);}
 }
 if(!list.some(q=>q.tip>.01)&&over>=1)return null;
 return {bands:list,pit,pitAt:[(b.x-b.px)/b.r,(b.py-b.y)/b.r],sink:ph(b.beats.out,L,t)*(1-over)*(.85+.15*Math.sin(t*1.6)+.5*bump(m.lock-.1,m.lock+.5,t)),flash:Math.max(b.loud?bump(m.lock-.08,m.lock+.55,t):0,hit>-.05?bump(-.05,.6,hit):0,.45*m.quake,m.win>0?bump(WIN_BURST-.35,WIN_BURST+.2,m.win):0),
  hub:shut*(1-over)*(1+.55*bump(m.lock-.1,m.lock+.3,t)+.10*Math.sin(t*2.1)+.35*m.quake*Math.abs(Math.sin(t*31))*.5)*(m.win>0?1+.5*bump(WIN_BURST-.3,WIN_BURST+.4,m.win):1)};
}
function drawBody(s,b,m){
 const {V3,lin,bump,out}=S,{t}=m,p=V3(b.px,b.py,b.r*.5),loud=b.loud||m.lock!==b.beats.lock;
 s.mask(b.px,b.py,b.r*1.28+.50+Math.min(2,.28+.62*b.r)*.8);
 const im=lin(m.lock-.03,m.lock+.65,t);
 if(loud){
  if(im>0&&im<1){s.sparks(p,im,46,b.r*1.8,b.seed%50*41,[VIO,WHT],.045);if(chainLook().chains==="original")s.flare(p,b.r*2.2*(1-im)**2,WHT,.28);s.wave(b.x,b.y,im*3.6*b.r+.1,.27*b.r*(1-im)**1.3);}
  s.pull(b.x,b.y,b.r*1.9,b.r*.34*bump(m.lock-.22,m.lock+.2,t));s.lamp(b.px,b.py,1.3+b.r*.5,"#8a5cff",4*b.r*bump(m.lock-.05,m.lock+.4,t));
 }
 const h=Math.max(0,m.haul),dx=Math.cos(b.dir),dy=Math.sin(b.dir),k=.6+.4*b.r;
 if(m.quake)s.pull(b.px-dx*.4*b.r,b.py-dy*.4*b.r,1.7*b.r,-.12*h*b.r);
 const f=lin(FAIL_HIT-.01,FAIL_HIT+.63,m.fail);
 if(m.fail>0&&f>0&&f<1){s.sparks(p,f,60,1.9*k,77,[VIO,WHT],.05);s.flare(p,2.2*k*(1-f)**2,WHT,.16);s.wave(b.x,b.y,(f*3.4+.1)*k,.2*k*(1-f));s.lamp(b.x,b.y,1.8,"#9a70ff",4*(1-f)**2);}
 const w=lin(WIN_BURST,WIN_BURST+1.2,m.win);
 if(m.win>0&&w>0&&m.win<WIN_BURST+1.5){
  s.mask(b.px,b.py,4.6*k*Math.min(1,.5+w));
  if(w<1){
   s.sparks(p,w,150,3.1*k,91,[VIO,WHT,ICE,PNK],.06);s.flare(p,3.2*k*(1-Math.min(1,w*3))**2,WHT,.28);s.wave(b.px,b.py,out(w)*4.6*k,.34*k*(1-w));if(w<.7)s.wave(b.px,b.py,out(w)*3.1*k,.2*k*(1-w/.7));s.lamp(b.px,b.py,2,"#b8a0ff",4*(1-w)**2);
   for(let i=0;i<16;i++){const an=i*TAU/16,e=out(w);s.smoke(V3(b.px+Math.cos(an)*(.5+2*e)*k,b.py+Math.sin(an)*(.5+2*e)*k,.3+.5*e),(.55+.9*e)*k,VIO.map(x=>x*.4),.6*(1-w)**1.5,i*.13,an,.2);}
  }
 }
}
/** The cast itself: a stream of starlight from Nova, then the whole place shatters like glass. */
function drawCast(s,c){
 const {V3,lin,ph,bump,out,lerp,hash}=S,t=seconds()-c.born,{burst,lock}=BEATS;if(t>lock+1)return;
 const n=canvas.tokens.get(c.nova);if(!n?.visible)return;
 const a=lin(0,burst+.32,t),L=Math.hypot(c.x-c.from.x,c.y-c.from.y)||1,nx=-(c.y-c.from.y)/L,ny=(c.x-c.from.x)/L;
 if(a<1){s.reach(c.from.x,c.from.y,1.4);for(let i=0;i<80;i++){const u=Math.max(0,Math.min(1,a*1.7-hash(i)*.7));if(u<=0||u>=1)continue;const e=ph(0,1,u),w=(hash(i+5)-.5)*Math.min(2.2,.5+L*.25)*Math.sin(Math.PI*u);(i%7?s.glow:s.flare)(V3(lerp(c.from.x,c.x,e)+nx*w,lerp(c.from.y,c.y,e)+ny*w,.6+1.6*Math.sin(Math.PI*u)*(.4+hash(i+8)*.7)),i%7?.06+.05*hash(i):.38,[VIO,ICE,PNK][i%3],1.9*Math.sin(Math.PI*u));}}
 const g=lin(burst-.02,burst+1.0,t),fade=1-ph(lock-.5,lock+.55,t),k=c.r/4;
 if(fade>0&&g>0){s.pane(c.x,c.y,c.r,1.22*out(g),fade);s.mask(c.x,c.y,c.r*1.45);}
 const w=t-burst;if(w>0&&w<1.1)s.wave(c.x,c.y,w*5*k,.34*k*(1-w/1.1));
 s.reach(c.x,c.y,1.5);s.flare(V3(c.x,c.y,.5),3.2*k*bump(burst-.1,burst+.44,t),WHT,.5);s.sparks(V3(c.x,c.y,.3),lin(burst,burst+1.1,t),60,2.6*k,5,[VIO,ICE,WHT],.05);
}
function view(){
 // Where the scene is about to be drawn, not where it last was: moving the map must not leave the chains behind.
 const T=canvas.stage.transform,s=canvas.app.renderer.screen;T.updateLocalTransform();const m=T.localTransform;
 return {w:s.width,h:s.height,x:m.tx,y:m.ty,unit:Math.hypot(m.a,m.b)*grid(),dpr:canvas.app.renderer.resolution};
}
/* ---- something more, if the table wants it: one kind at a time, only while the chains hold ---- */
function drawExtra(s,b,m,kind){
 const {V3,ph,lerp,hash,sat,bump}=S,{t}=m,R=b.r,out_=m.win>=0?1-ph(WIN_SNAPS[1],WIN_BURST,m.win):m.free>=0?1-ph(0,.4,m.free):1,E=ph(m.lock-.25,m.lock+.6,t)*out_;if(E<=.01)return;
 const P=(x,y,z=.6)=>V3(b.px+x,b.py+y,z),k=.7+.3*R,up=1+m.quake*1.2;
 if(kind==="stardust"){                                              // out of every crack, along its chain, and once round the creature
  for(const r of b.rifts){const X=r.path;if(!X)continue;
   for(let i=0;i<34;i++){const h=hash(i*3+r.seed),u=(t*(.11+.05*h)*up+hash(i*7+r.seed))%1,q=X[Math.min(X.length-1,28+Math.floor(u*(X.length-29)))],w=(hash(i+5)-.5)*.5*R,a=Math.sin(Math.PI*u)*E;
    (i%9?s.glow:s.flare)(V3(q.x+w*Math.cos(t+i),q.y+w*Math.sin(t*1.2+i),q.z+.25),(i%9?.045+.05*h:.28)*k,[VIO,WHT,PNK][i%3],a*(i%9?1.9:1.1),t*.5+i);}}
 }else if(kind==="comets"){
  for(let c=0;c<3;c++){const tilt=c*1.05+.2,A=R*1.45+.18,B=R*(.62+.1*c);
   for(let i=0;i<22;i++){const a=t*(1.5+.2*c)*(c&1?-1:1)*(1+.5*m.quake)+c*2.1-(c&1?-1:1)*i*.055,x=Math.cos(a)*A,y=Math.sin(a)*B,X=x*Math.cos(tilt)-y*Math.sin(tilt),Y=x*Math.sin(tilt)+y*Math.cos(tilt),behind=Math.sin(a)<0&&Math.hypot(X,Y)<R*1.02;if(behind)continue;
    const q=P(X,Y,.8+.3*Math.sin(a)),f=1-i/22;if(!i)s.flare(q,.42*k,WHT,1.1*E,t);s.glow(q,(.14*f+.02)*k,i<3?WHT:[VIO,PNK,ICE][c],1.3*f*f*E);}}
 }else if(kind==="lightning"){
  for(let c=0;c<3;c++){const T=t*2.6+c*.37,beat=Math.floor(T),f=T-beat,h=hash(beat*5+c*31+b.seed);if(h>.62&&!m.quake)continue;const e=(1-f)**1.6*E,L=b.rifts.filter(r=>r.path);if(!L.length)continue;
   const r=L[(beat+c)%L.length],o=L[(beat+c+1)%L.length],p=r.path[Math.floor(lerp(30,r.path.length*.7,hash(beat+c*3)))],q=o.path[Math.floor(lerp(36,o.path.length*.95,hash(beat*3+c)))];let a=p.clone();a.z+=.2;const N=7,D=q.clone().sub(p),nx=-D.y,ny=D.x;
   for(let i=1;i<=N;i++){const u=i/N,j=(hash(beat*11+i*3+c)-.5)*.42*Math.sin(Math.PI*u),z=p.clone().addScaledVector(D,u).add(V3(nx*j,ny*j,.25));s.beam(a,z,.028*k*(1-.4*u),WHT,1.9*e);s.beam(a,z,.10*k,VIO,.5*e);a=z;}
   s.flare(p,.5*k,WHT,.8*e);s.flare(q,.4*k,ICE,.8*e);s.lamp(q.x,q.y,.8,"#b39cff",2.2*e);}
 }else if(kind==="gravity"){                                         // the floor sinks beneath it, ring after ring falls in, stones float
  s.mask(b.px,b.py,R*2.3+.5);s.pull(b.px,b.py,R*1.8,R*(.20+.05*Math.sin(t*1.6))*E*up);
  for(let i=0;i<2;i++){const u=(t*.42+i*.5)%1;s.wave(b.px,b.py,lerp(R*2.3+.3,R*.8,u*u),.10*R*Math.sin(Math.PI*u)*E);}
  for(let i=0;i<13;i++){const a=i*TAU/13+t*.22+.4*hash(i+b.seed),u=(t*.16+hash(i*3+b.seed))%1,d=R*lerp(2.1,1.25,u)+.12,f=Math.sin(Math.PI*u)*E,q=P(Math.cos(a)*d,Math.sin(a)*d,.3+.9*f+.1*Math.sin(t+i));s.put(s.glass,q,S.spin(S.rnd(i+b.seed),t*.8+i),(.075+.075*hash(i*5))*k*f,.05);if(i%3===0)s.glow(q,.16*k,VIO,.35*f);}
 }else if(kind==="constellation"){
  const n=7,A=[];for(let i=0;i<n;i++){const a=i*TAU/n+t*.16,d=R*(1.28+.22*hash(i+b.seed))+.08;A.push(P(Math.cos(a)*d,Math.sin(a)*d,.7));}
  for(let i=0;i<n;i++){const e=ph(i/n*.6,i/n*.6+.5,E),tw=.75+.25*Math.sin(t*2.4+i*2),q=A[i],z=A[(i+1)%n],far=A[(i+3)%n];s.flare(q,(.30+.14*hash(i*3))*k,i%3?WHT:PNK,1.1*e*tw,.1*Math.sin(t+i));s.beam(q,q.clone().lerp(z,e),.016*k,WHT,.75*e);if(i%3===1)s.beam(q,q.clone().lerp(far,e),.011*k,VIO,.8*e);
   const u=(t*.35+i/n)%1;s.glow(q.clone().lerp(z,u),.07*k,WHT,1.4*Math.sin(Math.PI*u)*e);}
 }else if(kind==="nebula"){
  for(let i=0;i<20;i++){const a=i*TAU/20+t*.34+.5*Math.sin(t*.3+i),d=R*(1.22+.20*Math.sin(i*2.3+t*.5))+.08,q=P(Math.cos(a)*d,Math.sin(a)*d,.35);s.smoke(q,(.50+.22*hash(i))*(.45+.55*R),[VIO,PNK,ICE][i%3].map(x=>x*1.25),.95*E,i*.13+b.seed*.01,a+t*.1,.42);if(i%4===0)s.flare(P(Math.cos(a)*d*1.05,Math.sin(a)*d*1.05,.6),.16*k,WHT,.8*E*(.5+.5*Math.sin(t*2+i)),0);}
 }
}
const darkness=()=>Math.max(0,Math.min(1,canvas.environment?.darknessLevel??canvas.darknessLevel??canvas.scene?.environment?.darknessLevel??0));
let was="",drew=0;
const seenHere=b=>!b.token.destroyed&&b.token.visible;
/** The chains and the floor for the picture that is about to be drawn. */
function picture(){
 if(!bonds.size&&!casts.size){clear();return;}
 const v=view(),look=chainLook(),key=[v.x,v.y,v.unit,v.w,v.h,v.dpr,look.colour,look.effect,look.chains].join(),live=[...bonds.values()].filter(seenHere);
 const busy=casts.size||live.some(b=>b.act||seconds()-b.born<b.beats.lock+1);
 // Chains that only hold are drawn at half the rate, unless the map is being moved.
 const tick=performance.now();if(!busy&&key===was&&tick-drew<29)return;was=key;drew=tick;
 if(!began)began=seconds();
 const t=seconds()-began,g=grid();v.colour=recolour(look);
 const sky=["bands","rising"].includes(look.chains),wrapped=[];
 const f=stage.frame(t,v,()=>{
  for(const c of casts.values())drawCast(stage,c);
  for(const b of live)if(b.below!==(look.chains==="rising"))lay(b,b.rifts.length);
  const all=live.map(b=>[b,moment(b)]);
  for(const [b,m] of all){const s=shiftOf(b,m);b.px=b.x+s.x;b.py=b.y-s.y;}
  for(const [b,m] of all)for(const r of b.rifts)drawRift(stage,b,r,m);
  for(const [b,m] of all){if(sky)wrapped.push([b,drawBands(stage,b,m,look.effect)]);else for(const r of b.rifts)drawChain(stage,b,r,m);drawBody(stage,b,m);drawExtra(stage,b,m,look.effect);}
 },scale);
 if(!f){clear();return;}
 if(f.empty)floor.hide();
 // Under everyone who stands near it, on whatever height: nobody's picture may be bent.
 let low=Infinity;const bodies=[];
 for(const q of canvas.tokens.placeables){if(!q.visible)continue;const c=centre(q);if(c.x+c.r<f.box[0]||c.x-c.r>f.box[2]||c.y+c.r<f.box[1]||c.y-c.r>f.box[3])continue;low=Math.min(low,q.document.elevation??0);const b=bonds.get(q.id);bodies.push([b?.px??c.x,b?.py??c.y,c.r,0]);}
 if(!f.empty)floor.set({f,el:stage.el,grid:g,elevation:Number.isFinite(low)?low:0,t,colour:v.colour,dark:S.ph(.1,.65,darkness()),bodies:bodies.slice(0,16)});
 const lift=f.cam.z/(f.cam.z-S.ZR),seen=(x,y)=>[f.cam.x+(x-f.cam.x)*lift,f.cam.y+(y-f.cam.y)*lift];   // the cracks stand a little above the floor
 bands.show(wrapped.filter(([,d])=>d).map(([b,d])=>[b.id,{...d,x:b.px,y:-b.py,r:b.r,grid:g,elevation:Number.isFinite(low)?low:0,height:Math.max(b.token.document.elevation??0,b.token.mesh?.elevation??0),t,pal:look.pal,dark:S.ph(.1,.65,darkness()),bodies:bodies.map(([x,y,r])=>[x,-y,r]).sort((p,q)=>Math.hypot(p[0]-b.px,p[1]+b.py)-Math.hypot(q[0]-b.px,q[1]+b.py)),bands:d.bands.map(q=>{const [x,y]=seen(q.x,q.y);return {...q,x:x-b.px,y:b.py-y};})}]));
}
function after(){settle();pace();}
/** How far a struggling creature's picture is off its square, in squares, y down, and how it is turned. */
function shiftOf(b,m){
 const t=m.t,sh=.028*m.quake*b.r*2,far=.85*m.haul*Math.min(1.4,.45+.55*b.r),lock=b.loud?ring(t,m.lock,7,9)*.05*b.r:0;
 if(["bands","rising"].includes(chainLook().chains)){const g=grip(b,m),q=.17*(.5+b.r)*tug(b,m);return {x:Math.cos(b.dir)*(far-q)+Math.sin(t*67)*sh,y:-Math.sin(b.dir)*(far-q)-Math.cos(t*73)*sh,turn:-.05*Math.sin(t*21)*m.quake+.1*m.haul*Math.sin(t*3.1)-.05*tug(b,m)*(b.seed%2?1:-1),wide:(1-.13*g)*(b.below?1-.09*tug(b,m):1),tall:(1+.045*g)*(b.below?1-.09*tug(b,m):1)};}
 return {x:Math.cos(b.dir)*far+Math.sin(t*67)*sh+lock,y:-Math.sin(b.dir)*far-Math.cos(t*73)*sh-lock*.6,turn:-.05*Math.sin(t*21)*m.quake+.1*m.haul*Math.sin(t*3.1)};
}
/** Nothing here may ever stop Foundry's own clock. */
const safely=f=>()=>{try{f();}catch(e){console.error("Astral Chains |",e);stumble("an error while drawing");}};
/** Before Foundry draws: get this moment ready, and move the pictures of those who struggle.
 *  settle() puts them back as soon as they have been drawn. Nothing else ever sees them moved. */
function before(){
 settle();if(stage?.lost){stumble("the graphics card took its memory back");return;}
 if(!riftsReady()||!canvas.ready){clear();return;}
 const g=grid();
 for(const b of bonds.values()){
  if(!seenHere(b))continue;
  const p=centre(b.token);if(!b.act||b.act.kind==="renew"){b.x=p.x;b.y=p.y;}b.r=p.r;
  const mesh=b.token.mesh;if(!mesh||mesh.destroyed)continue;
  const s=shiftOf(b,moment(b));if(!s.x&&!s.y&&!s.turn&&(s.wide??1)===1)continue;
  shifted.push({mesh,x:mesh.position.x,y:mesh.position.y,r:mesh.rotation,sx:mesh.scale.x,sy:mesh.scale.y});
  mesh.position.set(mesh.position.x+s.x*g,mesh.position.y+s.y*g);mesh.rotation+=s.turn;if(s.wide)mesh.scale.set(mesh.scale.x*s.wide,mesh.scale.y*s.tall);
 }
 picture();
}
function settle(){for(const {mesh,x,y,r,sx,sy} of shifted.splice(0))if(!mesh.destroyed){mesh.position.set(x,y);mesh.rotation=r;mesh.scale.set(sx,sy);}}

/* ---- keeping up ---- */
let last=0,usual=17,now_=17,slow=0;
function pace(){
 if(globalThis.novaKeepDetail)return;
 if(document.querySelector(".elouise-radial")){last=performance.now();now_=usual;slow=0;return;}   // the wheel has work of its own, which says nothing about the chains                                  // for testing: full quality however slow it is
 const n=performance.now(),d=Math.min(400,n-last);last=n;if(d<=0)return;
 const on=stage&&(casts.size||bonds.size);
 if(!on){usual+=(d-usual)*Math.min(.3,d/900);now_=usual;slow=0;return;}
 now_+=(d-now_)*Math.min(.5,d/300);
 const cap=canvas.app.ticker.maxFPS?1500/canvas.app.ticker.maxFPS:0;
 slow=now_>Math.max(30,usual*1.7,cap)?slow+d:Math.max(0,slow-2*d);
 if(slow<1300)return;                                              // that long without a break
 slow=0;now_=usual;
 if(scale>.45){scale=scale>.8?.7:.45;return;}
}
let ticker=null;
const first=safely(before),then=safely(after);
export function startRifts(){
 stopRifts();ticker?.remove(first);ticker?.remove(then);ticker=canvas.app.ticker;
 ticker.add(first,null,PIXI.UPDATE_PRIORITY.LOW+.25);ticker.add(then,null,PIXI.UPDATE_PRIORITY.UTILITY-1);
}
export function haltRifts(){ticker?.remove(first);ticker?.remove(then);ticker=null;stopRifts();}
export const riftState=()=>({ready:riftsReady(),level:level(),scale,frame:Math.round(now_),usual:Math.round(usual),bonds:[...bonds.values()].map(b=>({id:b.id,t:+(seconds()-b.born).toFixed(2),act:b.act?.kind??null,rifts:b.rifts.length})),links:stage?.links()??0});
