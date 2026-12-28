// What Nova's player sees while choosing: where the beam goes, whom the chains catch, where someone will arrive.
// Only the person who is aiming sees any of it. Everything here is drawn on the screen canvas, in screen pixels.
import {chainLook} from "./chain-look.mjs";
const TAU=Math.PI*2,sat=x=>Math.max(0,Math.min(1,x)),lerp=(a,b,k)=>a+(b-a)*k,frac=x=>x-Math.floor(x),hash=n=>frac(Math.sin(n*127.1+311.7)*43758.5453);
const smooth=x=>{x=sat(x);return x*x*(3-2*x);},back=x=>{x=sat(x)-1;return 1+2.6*x*x*x+1.6*x*x;};
const reduced=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"),flow=t=>reduced?.matches?0:t;
/** Whatever is drawn next stays off these creatures, so that they and their health stay easy to see. */
function spare(c,list,k=1.08){for(const p of list)if(ok(p)&&p.r>0){c.beginPath();c.rect(-1e5,-1e5,2e5,2e5);c.arc(p.x,p.y,p.r*k,0,TAU);c.clip("evenodd");}}
const ok=p=>p&&[p.x,p.y].every(Number.isFinite);
// main: lines | hot: the brightest light | deep: the haze | second: the shade that plays against it
const LASER={main:"#d6a2ff",hot:"#fff3ff",deep:"#8a3cff",second:"#ff8ade"},HEAL={main:"#8df6e4",hot:"#f2fffb",deep:"#28b7d6",second:"#c9a6ff"};
const BAD={main:"#ff8ca4",hot:"#ffe1e6",deep:"#c22c55",second:"#ffb48a"},GOLD={main:"#ffd98a",hot:"#fffbe8",deep:"#c4801f",second:"#ff9de0"},CYAN={main:"#8cf4ff",hot:"#f0feff",deep:"#2a7ae0",second:"#b99cff"},NOVA={main:"#c79bff",hot:"#fbf0ff",deep:"#7a35f0",second:"#ff9de0"};
const hex=(p,i)=>"#"+[0,1,2].map(k=>Math.round(sat(p[i*3+k])*255).toString(16).padStart(2,"0")).join("");
const mix=(a,b,k)=>"#"+[1,3,5].map(i=>Math.round(lerp(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),k)).toString(16).padStart(2,"0")).join("");
/** The colours the table chose for the chains. */
function chainPalette(){try{const p=chainLook().pal;return {main:mix(hex(p,2),"#ffffff",.42),hot:hex(p,5),deep:hex(p,2),second:mix(hex(p,3),"#ffffff",.2)};}catch{return NOVA;}}
const A=(col,a)=>col+Math.round(sat(a)*255).toString(16).padStart(2,"0");

/* ---- the pieces ---- */
function glow(c,x,y,r,col,a){if(r<=0||a<=0)return;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,A(col,a));g.addColorStop(.4,A(col,a*.42));g.addColorStop(1,A(col,0));c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);}
function star(c,x,y,r,col,rot=0){if(r<.2)return;c.save();c.translate(x,y);c.rotate(rot);c.fillStyle=col;c.beginPath();for(let i=0;i<4;i++){const a=i*TAU/4,b=a+TAU/8;c.lineTo(Math.cos(a)*r,Math.sin(a)*r);c.quadraticCurveTo(0,0,Math.cos(b)*r*.16,Math.sin(b)*r*.16);}c.closePath();c.fill();c.restore();}
function arc(c,r,w,col,a=0,b=TAU){if(r<=0)return;c.beginPath();c.arc(0,0,r,a,b);c.lineWidth=w;c.strokeStyle=col;c.stroke();}
// A star seal, drawn once in white for each size it is needed in, then tinted and turned.
const art=new Map();
export function sealArt(layer,big,col){
 const key=layer+big+col;let e=art.get(key);if(e)return e;
 if(art.size>40)art.clear();
 const S=big?768:384,R=S/2-6,u=big?1:2.2;e=document.createElement("canvas");e.width=e.height=S;const c=e.getContext("2d");c.translate(S/2,S/2);c.lineCap=c.lineJoin="round";const L=(w,a)=>{c.lineWidth=w*u;c.strokeStyle=A(col,a);c.fillStyle=A(col,a);};
 if(layer==="rim"){
  L(2.6,1);c.beginPath();c.arc(0,0,R-2,0,TAU);c.stroke();L(1.1,.6);c.beginPath();c.arc(0,0,R*.955,0,TAU);c.stroke();
  const n=big?120:36;for(let i=0;i<n;i++){const a=i*TAU/n,m=i%10===0?.09:i%5===0?.058:.026;L(i%10?1.1:2,i%5?.45:.95);c.beginPath();c.moveTo(Math.cos(a)*R*.955,Math.sin(a)*R*.955);c.lineTo(Math.cos(a)*R*(.955-m),Math.sin(a)*R*(.955-m));c.stroke();}
 }else if(layer==="runes"){
  L(1.2,.55);for(const q of [.86,.72]){c.beginPath();c.arc(0,0,R*q,0,TAU);c.stroke();}
  // small star signs: a few points joined by lines, no two alike
  const n=big?22:10;for(let i=0;i<n;i++){c.save();c.rotate(i*TAU/n);c.translate(R*.79,0);c.rotate(Math.PI/2);const h=R*.05,P=[];for(let k=0;k<4;k++)P.push([(hash(i*7+k)-.5)*h*1.7,(k/3-.5)*h*1.8]);L(1.5,.8);c.beginPath();P.forEach((p,k)=>k?c.lineTo(...p):c.moveTo(...p));c.stroke();if(hash(i*3)>.5){c.beginPath();c.moveTo(...P[1]);c.lineTo(h*.9,P[2][1]);c.stroke();}L(1,1);for(const p of P){c.beginPath();c.arc(...p,1.9*u,0,TAU);c.fill();}c.restore();}
 }else{                                                              // a seven-pointed star with a light on every point
  const q=R*.70,P=[...Array(7)].map((_,i)=>[Math.cos(i*TAU/7-Math.PI/2)*q,Math.sin(i*TAU/7-Math.PI/2)*q]);
  for(const [k,w,al] of [[3,1.5,.62],[2,1,.34]]){L(w,al);c.beginPath();for(let i=0;i<=7;i++)c.lineTo(...P[i*k%7]);c.stroke();}
  L(1,.95);for(const [x,y] of P){c.beginPath();c.arc(x,y,3.4*u,0,TAU);c.fill();}L(1.2,.5);c.beginPath();c.arc(0,0,R*.30,0,TAU);c.stroke();c.setLineDash([2*u,7*u]);c.beginPath();c.arc(0,0,R*.36,0,TAU);c.stroke();
 }
 art.set(key,e);return e;
}
/** The seal itself, lying at x,y. heart: how much of its middle shows. */
function seal(c,x,y,r,t,P,{alpha=1,heart=1,turn=1,hollow=false}={}){
 if(r<3)return;const big=r>84,T=flow(t)*turn;c.save();c.translate(x,y);
 const g=c.createRadialGradient(0,0,r*.2,0,0,r*1.12);g.addColorStop(0,A(P.deep,hollow?0:.05*alpha));g.addColorStop(.72,A(P.deep,hollow?0:.15*alpha));g.addColorStop(.89,A(P.deep,.42*alpha));g.addColorStop(1,A(P.deep,0));c.fillStyle=g;c.beginPath();c.arc(0,0,r*1.12,0,TAU);c.fill();
 c.globalCompositeOperation="lighter";
 for(const [layer,col,v,a] of [["rim",P.main,.10,.95],["runes",P.main,-.16,.72],["heart",P.second,.07,.55*heart]]){if(a<=0)continue;c.save();c.rotate(T*v);c.globalAlpha=a*alpha;const e=sealArt(layer,big,col);c.drawImage(e,-r,-r,2*r,2*r);c.restore();}
 // two comets chase each other round the rim
 for(let k=0;k<2;k++){const a=T*.9+k*Math.PI;for(let i=0;i<16;i++){const b=a-i*.045,f=1-i/16;c.globalAlpha=f*f*.8*alpha;c.fillStyle=i<3?P.hot:P.second;c.beginPath();c.arc(Math.cos(b)*r*.985,Math.sin(b)*r*.985,Math.max(1,Math.min(4,r*.022))*f+.4,0,TAU);c.fill();}c.globalAlpha=alpha;star(c,Math.cos(a)*r*.985,Math.sin(a)*r*.985,Math.min(13,5+r*.03),P.hot,T);}
 c.restore();
}
/** How far she reaches. */
function reach(c,x,y,r,t,P,strong){
 if(!(r>10)||r>6000)return;c.save();c.translate(x,y);const g=c.createRadialGradient(0,0,r*.9,0,0,r);g.addColorStop(0,A(P.deep,0));g.addColorStop(1,A(P.deep,strong?.24:.12));c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
 arc(c,r+1.5,3.4,"#0b061a70");c.setLineDash([14,8,2,8]);c.lineDashOffset=-flow(t)*12;arc(c,r,1.5,A(P.main,strong?.95:.55));c.setLineDash([]);
 const n=Math.max(8,Math.round(r/46));for(let i=0;i<n;i++){const a=i*TAU/n-flow(t)*.03;star(c,Math.cos(a)*r,Math.sin(a)*r,3.4+1.4*Math.sin(t*2+i),A(P.hot,strong?.95:.6));}c.restore();
}
/** A braid of light from a to b. */
function tether(c,a,b,t,P,{bow=0,alpha=1}={}){
 const d0=Math.hypot(b.x-a.x,b.y-a.y),g=(p,k)=>p.r>0?Math.min(p.r*1.1,d0*.45)*k/(d0||1):0,ga=g(a,1),gb=g(b,1),ex=b.x-a.x,ey=b.y-a.y;   // from edge to edge, never across a creature
 a={x:a.x+ex*ga,y:a.y+ey*ga};b=b.edge?b:{x:b.x-ex*gb,y:b.y-ey*gb};const dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy);if(n<8)return;const nx=-dy/n,ny=dx/n,T=flow(t),at=(u,s)=>{const w=Math.sin(Math.PI*u),h=4*u*(1-u)*bow+w*Math.min(7,n*.03)*Math.sin(u*n/34-T*4+s);return [a.x+dx*u+nx*h,a.y+dy*u+ny*h];};
 c.save();c.lineCap="round";const steps=Math.max(10,Math.min(70,Math.round(n/9)));
 for(const [s,w,col,al] of [[0,7,P.deep,.16],[0,1.8,P.main,.85],[Math.PI,1.3,P.second,.7]]){c.beginPath();for(let i=0;i<=steps;i++)c.lineTo(...at(i/steps,s));c.strokeStyle=A(col,al*alpha);c.lineWidth=w;c.stroke();}
 c.globalCompositeOperation="lighter";const m=Math.max(2,Math.min(7,Math.round(n/70)));for(let i=0;i<m;i++){const u=frac(T*.42+i/m),f=Math.sin(Math.PI*u)*alpha;for(let k=0;k<6;k++){const v=u-k*.012;if(v>0){const [x,y]=at(v,0);c.fillStyle=A(k?P.second:P.hot,f*(1-k/6)*.8);c.beginPath();c.arc(x,y,2.6-k*.33,0,TAU);c.fill();}}const [x,y]=at(u,0);star(c,x,y,7*f,P.hot,T*2);}
 c.restore();
}
// When each creature was first caught, so that its mark can snap shut.
const since=new Map();
function caughtFor(id,t){const e=since.get(id);if(!e||t-e.seen>.25||t<e.at){since.set(id,{at:t,seen:t});if(since.size>200)since.clear();return 0;}e.seen=t;return t-e.at;}
/** The mark on a creature that will be affected. */
function lock(c,p,t,P,id=""){
 if(!ok(p))return;const k=id?back(caughtFor(id,t)/.28):1,r=Math.max(13,p.r*1.10)*lerp(1.6,1,k),T=flow(t);c.save();c.translate(p.x,p.y);c.globalAlpha=sat(k*1.4);
 {const g=c.createRadialGradient(0,0,r*.8,0,0,r*1.45);g.addColorStop(0,A(P.deep,0));g.addColorStop(.3,A(P.deep,.42+.1*Math.sin(t*3)));g.addColorStop(1,A(P.deep,0));c.fillStyle=g;c.beginPath();c.arc(0,0,r*1.45,0,TAU);c.fill();}
 const w=Math.max(1.8,Math.min(3.4,r*.06));for(const [ww,col] of [[w+3,"#0c0619b0"],[w,P.main]])for(let i=0;i<4;i++){c.save();c.rotate(i*TAU/4+TAU/8+(1-k)*1.2);c.lineCap="round";arc(c,r,ww,col,-.42,.42);c.beginPath();c.moveTo(r+1,-3.2-w);c.lineTo(r+7+w,0);c.lineTo(r+1,3.2+w);c.fillStyle=col;c.fill();c.restore();}
 c.save();c.rotate(-T*.5);c.setLineDash([3,7]);arc(c,r*.88,1.2,A(P.hot,.7));c.setLineDash([]);c.restore();
 c.restore();
}
/** A small plate of dark glass with a line of text. */
function plate(c,x,y,text,sub,P,pips=0){
 c.save();c.textBaseline="middle";c.textAlign="left";const F="600 13px Signika, system-ui, sans-serif",G="500 12px Signika, system-ui, sans-serif";
 c.font=F;const a=c.measureText(text).width;c.font=G;const b=sub?c.measureText(sub).width+17:0,w=a+b+40,h=28,W=globalThis.innerWidth||1e4,H=globalThis.innerHeight||1e4,X=Math.max(6,Math.min(W-w-6,x-w/2)),Y=Math.max(6,Math.min(H-h-6,y-h/2));
 c.shadowBlur=14;c.shadowColor=A(P.deep,.8);const g=c.createLinearGradient(X,Y,X+w,Y+h);g.addColorStop(0,"#1d0f3af2");g.addColorStop(1,"#0d0820f2");c.fillStyle=g;c.beginPath();c.roundRect(X,Y,w,h,h/2);c.fill();c.shadowBlur=0;
 const e=c.createLinearGradient(X,0,X+w,0);e.addColorStop(0,P.main);e.addColorStop(.5,A(P.second,.55));e.addColorStop(1,P.main);c.strokeStyle=e;c.lineWidth=1.3;c.stroke();c.strokeStyle="#ffffff1c";c.lineWidth=1;c.beginPath();c.roundRect(X+2.5,Y+2.5,w-5,h-5,h/2-2.5);c.stroke();
 star(c,X+15,Y+h/2,7,P.hot);c.font=F;c.fillStyle=P.hot;c.fillText(text,X+27,Y+h/2+.5);
 if(sub){c.fillStyle=A(P.main,.55);c.fillRect(X+27+a+8,Y+8,1,h-16);c.font=G;c.fillStyle=P.main;c.fillText(sub,X+27+a+17,Y+h/2+.5);}
 c.restore();
}
/** Whoever will stand there, as a ghost. */
export function ghost(c,img,r,t,P=NOVA,a=.62){
 const w=img?.naturalWidth||img?.videoWidth||img?.width,h=img?.naturalHeight||img?.videoHeight||img?.height;if(!w||!h||img.complete===false)return;
 const k=2*r/Math.max(w,h);c.save();c.translate(0,Math.sin(flow(t)*2)*r*.035);c.globalAlpha*=a*(.9+.1*Math.sin(t*2.3));c.shadowBlur=14;c.shadowColor=P.main;try{c.drawImage(img,-w*k/2,-h*k/2,w*k,h*k);}catch{}c.restore();
}
/** A space someone can arrive in. state: "open", "chosen" or "taken" */
function portal(c,p,t,P,state,img){
 const w=(p.w||p.r*2)*.94,h=(p.h||p.r*2)*.94,r=Math.min(w,h)/2,T=flow(t),beat=.5+.5*Math.sin(T*2.4+(p.x+p.y)*.012);c.save();c.translate(p.x,p.y);
 const frame=()=>{c.beginPath();c.roundRect(-w/2,-h/2,w,h,r*.24);};
 if(state==="taken"){
  frame();c.fillStyle="#0b071870";c.fill();c.strokeStyle=A(P.main,.38);c.lineWidth=1.2;c.setLineDash([5,6]);c.stroke();c.setLineDash([]);
  c.lineCap="round";for(const [ww,col] of [[4.5,"#0b0718c0"],[2,A(P.main,.75)]]){c.lineWidth=ww;c.strokeStyle=col;c.beginPath();c.moveTo(-r*.2,-r*.2);c.lineTo(r*.2,r*.2);c.moveTo(r*.2,-r*.2);c.lineTo(-r*.2,r*.2);c.stroke();}
 }else{
  const on=state==="chosen";frame();const g=c.createRadialGradient(0,0,0,0,0,r*1.35);
  if(on){g.addColorStop(0,"#07021aee");g.addColorStop(.5,A(mix(P.deep,"#120630",.55),.82));g.addColorStop(1,A(P.deep,.42));}else{g.addColorStop(0,"#0c062266");g.addColorStop(.62,A(P.deep,.15));g.addColorStop(1,A(P.deep,.36+.14*beat));}
  c.fillStyle=g;c.fill();
  c.save();frame();c.clip();                                         // a window onto the stars
  c.globalCompositeOperation="lighter";const n=on?22:9;for(let i=0;i<n;i++){const a=hash(i*3+1)*TAU+T*(on?.35:.06),d=on?r*1.3*(1-frac(T*.28+hash(i*5))):r*1.3*Math.sqrt(hash(i*7+2)),q=(on?1.9:1.2)*(.5+hash(i*9));c.fillStyle=A(i%3?P.hot:P.second,(on?.9:.55)*(.35+.65*Math.sin(T*2+i*2)**2)*Math.min(1,d/(r*.4)));c.beginPath();c.arc(Math.cos(a)*d,Math.sin(a)*d,q,0,TAU);c.fill();}
  if(on)for(let k=0;k<4;k++){c.save();c.rotate(T*(1.5-.25*k)+k*TAU/4);c.beginPath();for(let i=0;i<=22;i++){const u=i/22,q=r*(.16+1.02*u);c.lineTo(Math.cos(u*2.7)*q,Math.sin(u*2.7)*q);}c.lineWidth=Math.max(2,r*.09);c.strokeStyle=A(k&1?P.second:P.main,.26);c.stroke();c.restore();}
  c.restore();
  if(on){c.save();seal(c,0,0,r*.98,t,P,{alpha:.9,heart:.4,turn:3});c.restore();ghost(c,img,r*.93,t,P);}
  else star(c,0,0,r*(.17+.05*beat),A(P.hot,.65+.35*beat));
  // corners, a little apart from the space, closing on the chosen one
  const o=on?2+1.5*beat:0,l=r*.34;c.lineCap=c.lineJoin="round";for(const [ww,col] of [[on?5.5:4,"#0b0618a8"],[on?2.6:1.6,on?P.hot:A(P.main,.8)]]){c.lineWidth=ww;c.strokeStyle=col;for(const sx of [-1,1])for(const sy of [-1,1]){const X=sx*(w/2+o),Y=sy*(h/2+o);c.beginPath();c.moveTo(X-sx*l,Y);c.lineTo(X-sx*r*.12,Y);c.quadraticCurveTo(X,Y,X,Y-sy*r*.12);c.lineTo(X,Y-sy*l);c.stroke();}}
 }
 c.restore();
}

/* ---- each of her powers ---- */
function beam(c,s,d,t){
 const P=LASER,a=d.start,dx=d.x-a.x,dy=d.y-a.y,n=Math.hypot(dx,dy),r=d.r,T=flow(t);if(n<2)return;c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(dy,dx));
 const lane=()=>{c.beginPath();c.moveTo(0,-r);c.lineTo(n,-r);c.lineTo(n,r);c.lineTo(0,r);c.closePath();};
 lane();c.fillStyle="#0d042a6b";c.fill();const g=c.createLinearGradient(0,-r,0,r);for(const [u,al] of [[0,.55],[.16,.16],[.5,.34],[.84,.16],[1,.55]])g.addColorStop(u,A(P.deep,al));c.fillStyle=g;c.fill();
 c.save();lane();c.clip();c.globalCompositeOperation="lighter";
 for(let k=0;k<4;k++){c.beginPath();const m=Math.max(24,Math.min(90,Math.round(n/9)));for(let i=0;i<=m;i++){const u=i/m;c.lineTo(u*n,r*(.16+.42*sat(u*5))*Math.sin(u*n/(r*2.1+12)-T*5+k*TAU/4)*Math.cos(k*.8));}c.lineWidth=k?2:Math.max(3,r*.3);c.strokeStyle=A(k&1?P.second:P.main,k?.55:.15);c.stroke();}
 for(let i=0;i<34;i++){const u=frac(T*(.35+.5*hash(i))+hash(i*3)),y=(hash(i*5)-.5)*1.8*r,l=(12+34*hash(i*7))*Math.min(1,n/400),f=Math.sin(Math.PI*u),q=c.createLinearGradient(u*n-l,0,u*n,0);q.addColorStop(0,A(P.hot,0));q.addColorStop(1,A(i%3?P.hot:P.second,.8*f));c.strokeStyle=q;c.lineWidth=1+1.1*hash(i*9);c.beginPath();c.moveTo(u*n-l,y);c.lineTo(u*n,y);c.stroke();}
 for(let i=0;i<6;i++){const u=frac(T*.5+i/6),x=u*n,h=Math.min(r*.55,30),f=Math.sin(Math.PI*u);c.strokeStyle=A(P.hot,.62*f);c.lineWidth=Math.max(2,h*.13);c.lineJoin="round";c.beginPath();c.moveTo(x-h*.8,-h);c.lineTo(x,0);c.lineTo(x-h*.8,h);c.stroke();}
 c.restore();
 for(const y of [-r,r]){c.lineWidth=4.5;c.strokeStyle="#0b0618a0";c.beginPath();c.moveTo(0,y);c.lineTo(n,y);c.stroke();c.lineWidth=1.8;c.strokeStyle=P.main;c.stroke();c.setLineDash([26,74]);c.lineDashOffset=-T*150;c.lineWidth=3;c.strokeStyle=P.hot;c.stroke();c.setLineDash([]);const z=Math.sign(y);for(let i=1;i<10;i++){c.lineWidth=1.4;c.strokeStyle=A(P.main,i===5?1:.6);c.beginPath();c.moveTo(n*i/10,y);c.lineTo(n*i/10,y-z*r*(i===5?.34:.18));c.stroke();}}
 c.translate(n,0);c.lineJoin="round";for(const [ww,col] of [[6,"#0b0618a0"],[2.6,P.hot]]){c.lineWidth=ww;c.strokeStyle=col;c.beginPath();c.moveTo(-1,-r);c.lineTo(r*.42,0);c.lineTo(-1,r);c.stroke();}star(c,r*.42,0,9+2*Math.sin(t*5),P.hot,0);c.translate(-n,0);
 c.restore();
}
function chainRing(c,x,y,r,t,P){                                       // links all round the edge
 const l=Math.max(8,Math.min(19,r*.075)),n=Math.max(12,Math.round(TAU*r/(l*.82)/2)*2),T=flow(t);c.save();c.translate(x,y);c.rotate(T*.09);
 for(const [ww,col] of [[l*.36+2.4,"#0b0618b0"],[l*.2,P.main],[l*.07,P.hot]])for(let i=0;i<n;i++){c.save();c.rotate(i*TAU/n);c.translate(r,0);c.lineWidth=ww;c.strokeStyle=col;c.beginPath();if(i&1){c.lineCap="round";c.moveTo(0,-l*.42);c.lineTo(0,l*.42);}else c.roundRect(-l*.27,-l*.55,l*.54,l*1.1,l*.27);c.stroke();c.restore();}
 c.restore();
}
export function drawAim(c,kind,points,t,valid=true,distance,far=0){
 if(points.length<2)return;const [s,d,...hits]=points;if(!ok(s)||!ok(d))return;c.save();
 if(kind==="laser"){
  const q=Math.max(14,s.r*1.12);c.save();spare(c,[...hits,{...s,r:q}],1);beam(c,s,d,t);c.restore();seal(c,s.x,s.y,q*1.16,t,LASER,{heart:0,turn:4,hollow:true});for(const h of hits)lock(c,h,t,GOLD,h.id);
  const mx=lerp(d.start.x,d.x,.5),my=lerp(d.start.y,d.y,.5),dx=d.x-d.start.x,dy=d.y-d.start.y,n=Math.hypot(dx,dy)||1,z=dx>=0?1:-1;
  plate(c,mx+dy/n*z*(d.r+26),my-dx/n*z*(d.r+26),"100 × 15 ft",hits.length?hits.length+" caught":"no one caught",LASER);
 }else if(kind==="bind"){
  const P=valid?chainPalette():BAD,near=[...hits,s];c.save();spare(c,near);reach(c,s.x,s.y,far,t,P,!valid);tether(c,s,{x:d.x,y:d.y},t,P);
  glow(c,d.x,d.y,d.r*.7,P.deep,.2);seal(c,d.x,d.y,d.r*.93,t,P,{heart:valid?1:0});if(valid)chainRing(c,d.x,d.y,d.r,t,P);else{c.save();c.translate(d.x,d.y);arc(c,d.r,2.4,P.main);c.restore();}
  if(valid)for(let i=0;i<16;i++){const u=frac(flow(t)*.3+i/16),a=i*2.4+u*1.1,q=d.r*(1-u)*.92;c.fillStyle=A(i%3?P.hot:P.second,Math.sin(Math.PI*u)*.85);c.beginPath();c.arc(d.x+Math.cos(a)*q,d.y+Math.sin(a)*q,2.2*(1-u*.5),0,TAU);c.fill();}
  star(c,d.x,d.y,13+2*Math.sin(t*4),P.hot,flow(t)*.4);c.restore();for(const h of hits)lock(c,h,t,GOLD,h.id);
  plate(c,d.x,d.y-d.r-26,valid?"20 ft radius":distance>60?"Out of range":"Outside the field",valid?(hits.length?hits.length+" caught":"no one caught"):distance>60?Math.round(distance)+" / 60 ft":"",P);
 }else{
  const none=distance===undefined,P=valid?HEAL:none?{...HEAL,main:"#9fb7d6"}:BAD,r=Math.max(16,d.r*1.14);reach(c,s.x,s.y,far,t,P,!valid&&!none);tether(c,s,d,t,P,{alpha:none?.55:1});
  if(!none)seal(c,d.x,d.y,r*1.22,t,P,{heart:0,turn:3,hollow:true});bubble(c,d.x,d.y,r,t,P,none?.6:1);
  plate(c,d.x,d.y-r*1.22-22,valid?"Heal":none?"Choose a creature":"Out of range",!valid&&!none?Math.round(distance)+" / 60 ft":"",P);
 }
 c.restore();
}
function bubble(c,x,y,r,t,P,a=1){
 const T=flow(t);c.save();c.translate(x,y);c.scale(1+.018*Math.sin(T*3),1-.018*Math.sin(T*3));c.globalAlpha*=a;const g=c.createRadialGradient(-r*.25,-r*.3,0,0,0,r);g.addColorStop(0,A(P.hot,0));g.addColorStop(.68,A(P.deep,.05));g.addColorStop(.88,A(P.second,.28));g.addColorStop(1,A(P.main,.62));c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
 const e=c.createConicGradient?.(T*.8,0,0);if(e){for(const [u,k] of [[0,P.main],[.25,P.hot],[.5,P.second],[.75,"#ffe6b8"],[1,P.main]])e.addColorStop(u,k);}arc(c,r,Math.max(1.6,r*.05),e??P.main);
 c.lineCap="round";arc(c,r*.8,Math.max(1.4,r*.07),A("#ffffff",.8),3.6,4.35);arc(c,r*.8,Math.max(1.4,r*.07),A("#ffffff",.7),4.55,4.68);c.restore();
}
/** The creatures already chosen for a bubble. */
export function drawBubbleChoices(c,s,picks,t){
 const twice=picks.length===2&&picks[0].x===picks[1].x&&picks[0].y===picks[1].y;c.save();
 (twice?picks.slice(0,1):picks).forEach((d,i)=>{
  const P=twice?{...HEAL,main:"#ffe2a0",second:"#8df6e4"}:HEAL,r=Math.max(18,d.r*1.14);tether(c,s,d,t,P,{bow:i?-26:26});seal(c,d.x,d.y,r*1.25,t,P,{heart:0,turn:4,hollow:true});bubble(c,d.x,d.y,r,t,P);
  for(let k=0;k<(twice?6:3);k++){const a=flow(t)*1.3+k*TAU/(twice?6:3),q=r*1.12;bubble(c,d.x+Math.cos(a)*q,d.y+Math.sin(a)*q,Math.max(3.5,r*.11),t+k,P);}
  const y=d.y-r*1.25-20;plate(c,d.x,y<20?d.y+r*1.25+20:y,twice?"2 bubbles":"1 bubble",twice?"double healing":"",P);
 });c.restore();
}
/** A creature whose chains can be lifted. */
export function drawChainChoice(c,d,t,selected,hover){
 const P=selected?GOLD:chainPalette(),r=Math.max(d.r*1.2,15);c.save();if(selected||hover)seal(c,d.x,d.y,r*1.2,t,P,{heart:0,turn:4,hollow:true});c.globalAlpha=selected||hover?1:.75;chainRing(c,d.x,d.y,r,selected?t*3:t,P);
 if(selected){const y=d.y-r-20;c.save();c.translate(d.x,y);glow(c,0,0,26,P.main,.5);c.fillStyle=P.main;c.strokeStyle="#241034";c.lineWidth=2;c.beginPath();c.arc(0,0,11.5,0,TAU);c.fill();c.stroke();c.lineWidth=2.8;c.lineCap=c.lineJoin="round";c.beginPath();c.moveTo(-4.6,.4);c.lineTo(-1.2,3.8);c.lineTo(5.2,-3.8);c.stroke();c.restore();}
 else if(hover)plate(c,d.x,d.y-r*1.2-20,"Set free","",P);c.restore();
}
/** Star Passage: the coin that says which traveler. */
function coin(c,x,y,i,P){c.save();c.translate(x,y);glow(c,0,0,24,P.main,.45);c.rotate(Math.PI/4);c.fillStyle="#140a2cf5";c.strokeStyle=P.main;c.lineWidth=1.7;c.beginPath();c.roundRect(-10,-10,20,20,4.5);c.fill();c.stroke();c.rotate(-Math.PI/4);c.fillStyle=P.hot;c.font="700 14px Signika, system-ui, sans-serif";c.textAlign="center";c.textBaseline="middle";c.fillText(String(i+1),0,1);c.restore();}
export function marker(c,p,i,time,tile=false,soft=false,img=null){
 if(!ok(p)||!Number.isFinite(p.r))return;const P=p.error?BAD:i?CYAN:GOLD;
 if(tile){portal(c,p,time,P,p.error?"taken":"chosen",img);if(p.error)plate(c,p.x,p.y+(p.h||p.r*2)/2+22,"Not here","",P);}
 else{const r=Math.max(12,p.r*1.12);seal(c,p.x,p.y,r*1.16,time,P,{heart:0,turn:4,hollow:true,alpha:soft?.75:1});lock(c,p,time,P);}
 if(!soft)coin(c,p.x,p.y-(tile?(p.h||p.r*2)/2:p.r*1.3)-15,i,P);
}
export function route(c,a,b,i,time){if(ok(a)&&ok(b)){const n=Math.hypot(b.x-a.x,b.y-a.y);tether(c,a,b,time,b.error?BAD:i?CYAN:GOLD,{bow:Math.min(90,n*.17)*(i?1:-1)});}}
/** The spaces where Nova can arrive. from: Elouise | spots: [{x,y,w,h,free}] on the screen | pick: the one pointed at */
let her=null;
export function nova(){if(!her){her=new Image();her.src=new URL("../../assets/nova/nova.webp",import.meta.url).href;}return her;}
/** A few words on the map itself, for what the light cannot say. */
export function caption(c,p,text,bad=false){
 if(!ok(p)||!text)return;c.save();c.font="700 16px Signika, system-ui, sans-serif";c.textAlign="center";c.textBaseline="middle";c.lineJoin="round";
 const w=c.measureText(text).width/2+8,x=Math.max(w,Math.min((globalThis.innerWidth||1e4)-w,p.x)),y=Math.max(16,p.y);
 c.strokeStyle="#0b0618d8";c.lineWidth=5;c.strokeText(text,x,y);c.fillStyle=bad?"#ffb3bf":"#fbf0ff";c.fillText(text,x,y);c.restore();
}
export function drawArrivals(c,from,spots,pick,t){
 nova();
 seal(c,from.x,from.y,from.r*1.1,t,NOVA,{heart:0,turn:3,hollow:true,alpha:.8});
 for(const s of spots)if(s!==pick)portal(c,s,t,NOVA,s.free?"open":"taken");
 if(pick){if(pick.free)tether(c,from,pick,t,NOVA,{alpha:.8});portal(c,pick,t,pick.free?NOVA:BAD,pick.free?"chosen":"taken",her);}
}
