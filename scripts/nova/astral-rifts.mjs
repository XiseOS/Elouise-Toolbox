// Astral Chains: cracks open in space round every creature caught, and chains come out of them and hold it.
// This file decides what happens when. rift-stage.mjs draws it, and loads only once it is needed.
//
//   cast      starlight, the place shatters, cracks open, the chains whip round and lock
//   held      for as long as the creature has the condition
//   fail      it hauls itself against the chains, the cracks strain, and it is dragged back
//   win       it hauls harder, the chains snap one after another, and it is free
//   release   the chains let go and slide back into the cracks
const SETTING="astralChainsQuality";
let ID="",S=null,stage=null,loading=null,refused=false,began=0,scale=1;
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
export function initRifts(moduleId){
 ID=moduleId;
 game.settings.register(ID,SETTING,{name:"Astral Chains animation",hint:"The cracks in space and their chains are drawn in 3D. Choose a lower level if a computer struggles. Simple is the flat version.",scope:"client",config:true,type:String,default:"high",
  choices:{high:"High",medium:"Medium",low:"Low",simple:"Simple"},onChange:()=>{refused=false;shut();if(level()!=="simple")void prepareRifts();}});
}
export function level(){
 if(refused)return "simple";
 let v="high",calm=false;
 try{v=game.settings.get(ID,SETTING);}catch{}
 try{calm=!!game.settings.get("core","photosensitiveMode");}catch{}
 return calm||globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches?"simple":v;
}
/** True while the 3D drawing can be used at this moment. */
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
 if(stage||refused||level()==="simple")return Promise.resolve();
 return loading??=(async()=>{
  try{
   const [mod,sh]=await Promise.all([import("./rift-stage.mjs"),shapes??=shapesOf()]);S=mod;
   const quality=level();if(quality==="simple")return;
   const made=S.createStage({shapes:sh,quality});
   made.el.setAttribute("aria-hidden","true");made.el.style.cssText="position:fixed;left:0;top:0;pointer-events:none;z-index:4;display:none";
   made.el.addEventListener("webglcontextlost",()=>{if(stage===made)give("the graphics card took its memory back");});
   await made.warm();
   if(made.lost){made.dispose();throw Error("a shader did not compile");}
   if(level()!==quality){made.dispose();return;}
   document.body.append(made.el);stage=made;
  }catch(e){refused=true;console.warn("Astral Chains | 3D is not available here; using the simple drawing.",e);}
  finally{loading=null;}
 })();
}
function shut(){settle();for(const b of bonds.values())b.gone=true;bonds.clear();casts.clear();const s=stage;stage=null;if(s)try{s.dispose();}catch{}}
function give(why){refused=true;console.warn("Astral Chains | using the simple drawing: "+why+".");shut();}
export function stopRifts(){settle();bonds.clear();casts.clear();if(stage)stage.el.style.display="none";}

/* ---- where the cracks open ---- */
const grid=()=>canvas.dimensions?.size??canvas.grid.size;
const centre=t=>{const g=grid();return {x:t.center.x/g,y:-t.center.y/g,r:Math.max(t.w,t.h)/2/g};};
const gap=(a,b)=>Math.abs(((a-b)%TAU+TAU*1.5)%TAU-Math.PI);
const number=s=>{let h=7;for(const c of String(s))h=(h*31+c.charCodeAt(0))>>>0;return h%997;};
/** Cracks round one creature: spread out, and clear of the other creatures and of each other. */
function lay(b,room){
 const {x,y,r}=b,{hash}=S,n=Math.min(room,r>.7?3:2),d=r*1.6+.52,len=Math.min(2.2,.36+.76*r),out=[];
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
 out.sort((p,q)=>Math.cos(q.a-b.dir)-Math.cos(p.a-b.dir)).forEach((o,j)=>{o.j=j;o.dir=j%2?-1:1;});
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
 return {cracks:b.rifts.length,clock:()=>bonds.get(id)===b?seconds()-b.born-at:null};
}
export function letGo(id){
 const b=bonds.get(id);if(!b||["win","release"].includes(b.act?.kind))return;
 b.act={kind:"release",at:Math.max(seconds()-b.born,b.beats.out)};
}
/** Is this creature's binding drawn in 3D now? */
export const boundIn3D=id=>bonds.has(id)&&riftsReady();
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
   const p=centre(b.token);if(!b.act&&age>b.beats.lock+.5&&Math.hypot(p.x-b.at.x,p.y-b.at.y)>.55){letGo(b.id);}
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
const pullOf=(b,r,m)=>{if(m.win>WIN_BURST+.05)return 0;const h=Math.max(0,m.haul),k=Math.max(0,-Math.cos(r.a-b.dir));return Math.min(1,h*(.35+1.5*k)*1.15);};
function drawRift(s,b,r,m){
 const {V3,lin,ph,back,bump,out,hash,rnd,spin,ZR}=S,{t}=m,T=b.beats.open+r.delay,G=m.gone(r.j),st=pullOf(b,r,m),snap=m.win>=0?m.snap(r.j)+b.act.at:1e9;
 const gr=out(lin(T,T+.42,t))*(1-ph(G+.16,G+.55,t)),pop=back(lin(T+.24,T+.66,t)),shut=1-ph(G,G+.3,t)**1.5;
 const jolt=.22*Math.max(0,ring(t,m.lock,3.2,5))*(b.loud?1:.3)+(m.fail>=0?.3*Math.max(0,ring(m.fail,FAIL_HIT,3.2,5)):0)+.4*Math.max(0,ring(t,snap,3,5));
 const o=Math.max(0,pop*shut*(.86+.05*Math.sin(t*1.9+r.seed*2)+.26*st+jolt)),far=(.62*ph(T+.1,T+.7,t)+.2*st+.04*Math.sin(t*1.3+r.seed))*(1-ph(G+.1,G+.5,t));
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
  const h=hash(i*3+r.seed*17),q=hash(i*7+r.seed*5),k=(q-.5)*2.1,z=i&1?1:-1,f=out(lin(T+.26+.1*h,T+.9+.25*h,t)),e=ph(G+.02+.1*h,G+.34,t);if(f<=0||e>=1)continue;
  const d=(.2+.62*h)*f*(1-e)*(1+.12*st),up=ZR+.1+(1.1*bump(T+.26,T+1.1,t)*h+.16+.42*hash(i+9))*f*(1-e)+.045*Math.sin(t*1.2+i*2);
  s.put(s.glass,V3(r.x+(ux*k*.95-uy*z*d)*r.len,r.y+(uy*k*.95+ux*z*d)*r.len,up),spin(rnd(i+r.seed*9),(hash(i+4)-.5)*1.5+(1-f)*7+e*6+.22*Math.sin(t*.7+i)+st*.12*Math.sin(t*43+i)),r.len*(.045+.105*hash(i*5+r.seed)**1.6)*Math.min(1,f*4)*(1-e*.7),.12*bump(T+.26,T+.8,t)+.35*e);
 }
 for(let i=0;i<14;i++){const u=(t*(.22+.25*hash(i+r.seed))+hash(i*3+r.seed))%1,k=(hash(i*5+r.seed)-.5)*1.5;s.glow(V3(r.x+ux*k*r.len*.8+(hash(i+2)-.5)*u*.7*r.len,r.y+uy*k*r.len*.8+(hash(i+6)-.5)*u*.7*r.len,ZR+u*1.5),.022+.03*hash(i),i%3?VIO:WHT,1.5*Math.sin(Math.PI*u)*o);}
 if(fl>.02)s.flare(p.clone().add(V3(0,0,.2)),r.len*(.8+1.2*fl),WHT,.22*fl,r.rot);
 if(b.loud)s.sparks(p,lin(T+.24,T+1,t),N+8,r.len*1.5,r.seed*31,[VIO,WHT],.04);
 s.sparks(p,lin(G+.3,G+1.05,t),N+8,r.len*1.2,r.seed*37,[VIO,WHT],.045);
}
// The way a chain runs: from far down in the crack, out over its lip, round the body and across it.
function route(s,b,r,t,o){
 const {V3,lerp,sat,ZR,THREE}=S,R=b.r,n=b.rifts.length,cam=s.cam.position,c=V3(r.x,r.y,ZR),dir=c.clone().sub(cam).divideScalar(ZR-cam.z),deep=z=>c.clone().addScaledVector(dir,z-ZR),P=[];
 const lo=o.loose,D=Math.hypot(r.x-b.px,r.y-b.py),A=Math.atan2(r.y-b.py,r.x-b.px),rr=R*(1.045+.95*lo-.035*o.tight),z0=.13+(.035+.1*Math.min(R,2))*r.j+lo*.45;
 const tg=Math.acos(Math.min(.95,rr/Math.max(D,rr*1.06))),a0=A+r.dir*Math.min(tg,1.25)*(1-.3*lo),ax=Math.cos(r.rot),ay=Math.sin(r.rot),sg=ax*(b.x-r.x)+ay*(b.y-r.y)+.001*r.dir>0?-1:1;
 for(const [z,k] of [[-2.6,.95],[-1.7,.72],[-.9,.46],[-.3,.22]])P.push(deep(z).add(V3(ax*sg*k*r.len+Math.sin(t*1.7+z*2+r.seed)*.04*r.len,ay*sg*k*r.len+Math.cos(t*1.4+z*2)*.04*r.len,0)));
 P.push(c.clone());const lip=V3(lerp(r.x,b.px,.13),lerp(r.y,b.py,.13),ZR+.24+.35*lo);P.push(lip);
 const e=V3(b.px+Math.cos(a0)*rr,b.py+Math.sin(a0)*rr,z0);for(const k of [.35,.68]){const m=lip.clone().lerp(e,k);m.z+=.2*Math.sin(Math.PI*k)*(1-.75*o.st)*(1-o.tight*.3)+.35*lo;P.push(m);}
 const turn=n===3?[3.6,4.0,5.6][r.j]:n===2?[4.2,5.7][r.j]:5.7,K=Math.round(turn/.32);
 for(let k=0;k<=K;k++){const a=a0+r.dir*turn*k/K,q=rr*(1+.22*lo*Math.sin(k*1.3+t*7));P.push(V3(b.px+Math.cos(a)*q,b.py+Math.sin(a)*q,z0+.04*Math.sin(k*.9+r.seed)+lo*.25*Math.sin(k*.8+t*5)));}
 if(r.j<n-1||n===1){                                              // and over the top of it
  const a=a0+r.dir*turn,d=a+r.dir*(2.35+.3*r.j),p=V3(Math.cos(a)*rr,Math.sin(a)*rr,0),q=V3(Math.cos(d)*rr*.99,Math.sin(d)*rr*.99,0),top=z0+.06+.18*Math.min(R,2)+.06*r.j;
  for(const [k,z] of [[.12,.75],[.32,1],[.55,1.04],[.78,.95],[.94,.5]]){const m=p.clone().lerp(q,k);P.push(V3(b.px+m.x*.98,b.py+m.y*.98,lerp(z0,top+.3*lo,z)));}P.push(V3(b.px+q.x,b.py+q.y,z0+.02));
 }
 // the taut run hums, the slack one swings
 const X=new THREE.CatmullRomCurve3(P,false,"centripetal").getPoints(P.length*7),nx=-Math.sin(A),ny=Math.cos(A);
 for(let i=0;i<X.length;i++){const u=sat((i-35)/21),w=Math.sin(Math.PI*u),tail=sat((i-35)/20)*lo,a=w*o.hum*Math.sin(u*TAU+t*70)+w*o.swing*Math.sin(u*5-t*6+r.seed)+tail*.16*R*Math.sin(i*.17-t*13+r.seed);X[i].x+=nx*a;X[i].y+=ny*a;if(i>35)X[i].z=Math.max(.1,X[i].z+w*o.hum*.6*Math.cos(t*61));}
 return X;
}
const part=(X,i)=>{let a=0,b=0;for(let k=1;k<X.length;k++){const d=X[k].distanceTo(X[k-1]);a+=d;if(k<=i)b+=d;}return b/a;};
function drawChain(s,b,r,m){
 const {V3,lin,ph,lerp,sat,bump}=S,{t}=m,size=Math.min(.75,.085+.23*b.r),t0=b.beats.out+.6*r.delay,L=b.beats.lock;if(t<t0||r.slot<0&&m.win<0)return;
 const st=pullOf(b,r,m),sn=m.snap(r.j),hit=m.fail-FAIL_HIT,loud=b.loud?1:.25,unwind=m.free>=0?ph(0,.62,m.free):0;
 const o={loose:1-ph(L-.32,L,t)+unwind*.8,tight:(hit>0?1.2*ph(0,.08,hit)*(1-ph(.5,.8,hit)):0)+.35*Math.max(0,ring(t,m.lock,3,5)),st,
  hum:.022*st+(t<m.lock+.8?.05*Math.abs(ring(t,m.lock,1,6)):0)+(hit>0?.05*Math.exp(-hit*6):0),swing:.035*(1-st)*(1+2.2*Math.max(0,m.haul)*Math.max(0,Math.cos(r.a-b.dir)))};
 const X=route(s,b,r,t,o),go=lin(t0,L-.1,t);let tip=lerp(part(X,14),1,go**1.25*(3-2*go));if(unwind)tip*=1-unwind;if(tip<=.01)return;
 const inside=part(X,30),rid=r.slot;
 const heat=u=>{const p=.42*Math.exp(-(((u-((t*.42+r.j*.23)%1.5))/.045)**2));return .04+p+st*.26*(.5+.5*Math.sin(u*60-t*32))+.28*loud*bump(m.lock-.06,m.lock+.35,t)*Math.exp(-Math.abs(u-.6)*2)+(hit>-.04?.24*bump(-.04,.38,hit):0);};
 if(m.win<sn){
  const e=s.chain(X,{tip,size,heat,rid,inside,seed:r.seed,barb:1});
  if(go<1&&b.loud){s.glow(e.p,size*1.6,VIO,.8);s.flare(e.p,size*2.4,WHT,.55,t*3);s.sparks(V3(r.x,r.y,S.ZR+.1),lin(t0,t0+.8,t),18,r.len*1.3,r.seed*13,[VIO,ICE],.035);}
  return;
 }
 const k=m.win-sn,cut=part(X,46),back=lin(0,.62,k);
 if(back<1&&rid>=0){                                              // the broken end lashes back into the crack
  const c=lerp(cut,inside*.35,back**1.7),w=bump(-.1,.6,k),Y=X.map((p,i)=>{const u=sat((i-34)/14);return p.clone().add(V3(Math.sin(i*.5-t*34)*.34*u*w,Math.cos(i*.45-t*31)*.34*u*w,.55*u*bump(0,.6,k)));});
  s.chain(Y,{tip:c,size,heat:.3*(1-back),rid,inside,seed:r.seed});
 }
 // what was round the body holds until the last one goes, then all of it bursts
 const z=lin(WIN_BURST,WIN_BURST+1.35,m.win);
 if(z<=0||!r.X){r.X=X;r.c={x:b.px,y:b.py};}
 if(z<1)s.chain(z>0?r.X:X,{tip:1,from:cut+.02,size,heat:.08+.26*(1-lin(sn,WIN_BURST+.1,m.win)),burst:z,seed:r.seed*7,spread:{...r.c,k:.6+.9*b.r}});
 r.sp??=X[46].clone();
 if(k<.8){s.sparks(r.sp,k/.8+.001,34,1.5,r.seed*51,[VIO,WHT,ICE],.055);s.flare(r.sp,1.4*(1-lin(0,.3,k))**2+.01,WHT,.6);if(k<.6)s.wave(r.sp.x,r.sp.y,k*3,.1*(1-k/.6));}
}
function drawBody(s,b,m){
 const {V3,lin,bump,out}=S,{t}=m,p=V3(b.px,b.py,b.r*.5),loud=b.loud||m.lock!==b.beats.lock;
 s.mask(b.px,b.py,b.r*1.6+.52+Math.min(2.2,.36+.76*b.r)*.8);
 const im=lin(m.lock-.03,m.lock+.65,t);
 if(loud){
  if(im>0&&im<1){s.sparks(p,im,46,b.r*1.8,b.seed%50*41,[VIO,WHT],.045);s.flare(p,b.r*2.2*(1-im)**2,WHT,.28);s.wave(b.x,b.y,im*3*b.r+.1,.15*b.r*(1-im));}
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
 const w=t-burst;if(w>0&&w<1.1)s.wave(c.x,c.y,w*4.2*k,.24*k*(1-w/1.1));
 s.reach(c.x,c.y,1.5);s.flare(V3(c.x,c.y,.5),3.2*k*bump(burst-.1,burst+.44,t),WHT,.5);s.sparks(V3(c.x,c.y,.3),lin(burst,burst+1.1,t),60,2.6*k,5,[VIO,ICE,WHT],.05);
}
function view(){
 const src=canvas.app.canvas??canvas.app.view,rect=src.getBoundingClientRect(),k=rect.width/canvas.app.screen.width,m=canvas.stage.worldTransform;
 return {source:src,left:rect.left,top:rect.top,w:rect.width,h:rect.height,x:m.tx*k,y:m.ty*k,unit:Math.hypot(m.a,m.b)*k*grid()};
}
let was="",skip=false;
const seenHere=b=>!b.token.destroyed&&b.token.visible;
/** After Foundry has drawn its picture, in the same breath, so that the two can never come apart. */
function after(){
 settle();pace();
 if(!stage)return;
 if(stage.lost){give("the graphics driver refused it");return;}
 if(!riftsReady()||!bonds.size&&!casts.size||!canvas.ready){stage.el.style.display="none";return;}
 const v=view(),key=[v.x,v.y,v.unit,v.w,v.h,v.left,v.top].join(),live=[...bonds.values()].filter(seenHere);
 const busy=casts.size||live.some(b=>b.act||seconds()-b.born<b.beats.lock+1);
 // Chains that only hold are drawn at half the rate, unless the map is being moved.
 skip=!skip;if(!busy&&skip&&key===was)return;was=key;
 if(!began)began=seconds();
 try{stage.frame(seconds()-began,v,()=>{
  for(const c of casts.values())drawCast(stage,c);
  const all=live.map(b=>[b,moment(b)]);
  for(const [b,m] of all){const s=shiftOf(b,m);b.px=b.x+s.x;b.py=b.y-s.y;}
  for(const [b,m] of all)for(const r of b.rifts)drawRift(stage,b,r,m);
  for(const [b,m] of all){for(const r of b.rifts)drawChain(stage,b,r,m);drawBody(stage,b,m);}
 },scale);}catch(e){console.error("Astral Chains |",e);give("an error while drawing");}
}
/** How far a struggling creature's picture is off its square, in squares, y down, and how it is turned. */
function shiftOf(b,m){
 const t=m.t,sh=.028*m.quake*b.r*2,far=1.2*m.haul*Math.min(1.4,.45+.55*b.r),lock=b.loud?ring(t,m.lock,7,9)*.05*b.r:0;
 return {x:Math.cos(b.dir)*far+Math.sin(t*67)*sh+lock,y:-Math.sin(b.dir)*far-Math.cos(t*73)*sh-lock*.6,turn:-.05*Math.sin(t*21)*m.quake+.1*m.haul*Math.sin(t*3.1)};
}
/** Nothing here may ever stop Foundry's own clock. */
const safely=f=>()=>{try{f();}catch(e){console.error("Astral Chains |",e);give("an error while drawing");}};
/** Before Foundry draws: move the picture. settle() puts it back as soon as it has been drawn. Nothing else ever sees it moved. */
function before(){
 settle();if(!riftsReady()||!canvas.ready)return;
 const g=grid();
 for(const b of bonds.values()){
  if(!seenHere(b))continue;
  const p=centre(b.token);if(!b.act||b.act.kind==="renew"){b.x=p.x;b.y=p.y;}b.r=p.r;
  const mesh=b.token.mesh;if(!mesh||mesh.destroyed)continue;
  const s=shiftOf(b,moment(b));if(!s.x&&!s.y&&!s.turn)continue;
  shifted.push({mesh,x:mesh.position.x,y:mesh.position.y,r:mesh.rotation});
  mesh.position.set(mesh.position.x+s.x*g,mesh.position.y+s.y*g);mesh.rotation+=s.turn;
 }
}
function settle(){for(const {mesh,x,y,r} of shifted.splice(0))if(!mesh.destroyed){mesh.position.set(x,y);mesh.rotation=r;}}

/* ---- keeping up ---- */
let last=0,usual=17,now_=17,slow=0;
function pace(){
 if(globalThis.novaKeep3D)return;                                  // for testing: full quality however slow it is
 const n=performance.now(),d=Math.min(400,n-last);last=n;if(d<=0)return;
 const on=stage&&stage.el.style.display!=="none"&&(casts.size||bonds.size);
 if(!on){usual+=(d-usual)*Math.min(.3,d/900);now_=usual;slow=0;return;}
 now_+=(d-now_)*Math.min(.5,d/300);
 const cap=canvas.app.ticker.maxFPS?1500/canvas.app.ticker.maxFPS:0;
 slow=now_>Math.max(30,usual*1.7,cap)?slow+d:Math.max(0,slow-2*d);
 if(slow<1300)return;                                              // that long without a break
 slow=0;now_=usual;
 if(scale>.45){scale=scale>.8?.7:.45;return;}
 give("this computer cannot keep up with it. Set Astral Chains animation to Low, or try again after reloading");
}
let ticker=null;
const first=safely(before),then=safely(after);
export function startRifts(){
 stopRifts();ticker?.remove(first);ticker?.remove(then);ticker=canvas.app.ticker;
 ticker.add(first,null,PIXI.UPDATE_PRIORITY.LOW+.25);ticker.add(then,null,PIXI.UPDATE_PRIORITY.UTILITY-1);
}
export function haltRifts(){ticker?.remove(first);ticker?.remove(then);ticker=null;stopRifts();}
export const riftState=()=>({ready:riftsReady(),level:level(),scale,frame:Math.round(now_),usual:Math.round(usual),bonds:[...bonds.values()].map(b=>({id:b.id,t:+(seconds()-b.born).toFixed(2),act:b.act?.kind??null,rifts:b.rifts.length})),links:stage?.links()??0});
