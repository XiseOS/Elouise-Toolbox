// The base token stays put. All trajectories, sparks and facial details follow the token space.
const tau=2*Math.PI, U=627, sin=Math.sin, cos=Math.cos;
const clamp=n=>Math.min(1,Math.max(0,n)), mix=(a,b,k)=>a+(b-a)*k;
const phase=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
const frac=x=>x-Math.floor(x), hash=x=>frac(sin(x*13.566+3.46)*7357.143);
const palette=[
 ["#fffbfe","#fed4ff","#cd57ff","#722cff"],
 ["#ffffeb","#ffe9c6","#ffaf61","#ff729e"],
 ["#ffffff","#cdf8ff","#72caff","#564aff"],
 ["#fffafc","#ffd9ff","#ff5cea","#923dff"]
];
const reduced=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const sprites=new Map();
function starTexture(color,point){
 const id=2*color+Number(point);
 if(sprites.has(id))return sprites.get(id);
 const img=typeof OffscreenCanvas==="function"?new OffscreenCanvas(160,160):document.createElement("canvas");
 img.width=img.height=160;
 const c=img.getContext("2d"),p=palette[color];
 c.translate(80,80);
 const haze=c.createRadialGradient(0,0,0,0,0,80);
 for(const [a,v] of [[0,p[0]],[.053,p[1]+"f3"],[.128,p[2]+"b1"],[.27,p[2]+"5b"],[.52,p[3]+"29"],[1,p[3]+"00"]])haze.addColorStop(a,v);
 c.fillStyle=haze;c.fillRect(-80,-80,160,160);
 if(point){
  for(const [w,h,col,rot] of [[32,35,p[1]+"a5",.785],[61,76,p[1]+"b0",0],[43,65,p[0],0]]){
   c.save();c.rotate(rot);c.fillStyle=col;c.beginPath();c.moveTo(0,-h);
   c.bezierCurveTo(2,-h*.15,w*.13,-2,w,0);c.bezierCurveTo(w*.13,2,2,h*.15,0,h);
   c.bezierCurveTo(-2,h*.15,-w*.13,2,-w,0);c.bezierCurveTo(-w*.13,-2,-2,-h*.15,0,-h);
   c.fill();c.restore();
  }
 }
 sprites.set(id,img);return img;
}
function flare(c,x,y,size,color,alpha=1,angle=0,ray=true){
 if(size<1.6||alpha<.014)return;
 const img=starTexture(color,ray),old=c.globalAlpha;
 c.globalAlpha=clamp(alpha)*old;
 if(angle){
  c.save();c.translate(x,y);c.rotate(angle);
  c.drawImage(img,-size,-size,2*size,2*size);c.restore();
 }else c.drawImage(img,x-size,y-size,size*2,size*2);
 c.globalAlpha=old;
}
// Foreground arcs hug the illustration. The tail fans out and becomes translucent as it cools.
const comets=[
 [1.035,.924,-.37,1.58,.22,0,106,1.03],
 [1.045,.944,-.37,1.58,3.54,1,77,.61],
 [1.09,.948,.53,-1.11,4.90,2,94,.82],
 [.91,.871,-.03,-1.52,3.28,3,68,.48]
];
function meteor(c,t,row,boost,zoom){
 const [rx,ry,tilt,speed,offset,color,size,arc]=row;
 const head=offset+t*speed+.19*sin(1.38*t+offset);
 const flicker=.8+.2*sin(t*4.4+offset);
 const height=ry+.027*cos(.91*t+offset);
 const radius=rx+.018*sin(t*1.6);
 const gain=.66+.29*sin(head*2+1.1)**2+.1*boost;
 c.save();c.rotate(tilt);c.scale(U*radius,U*height);c.rotate(head);
 if(speed<0)c.scale(1,-1);
 const trail=arc*(.86+.15*cos(head*1.7)),tx=cos(trail),ty=-sin(trail);
 function ribbon(thickness,band,opacity){
  const g=c.createLinearGradient(tx,ty,1,0);
  g.addColorStop(0,band[3]+"00");g.addColorStop(.37,band[3]+"5a");g.addColorStop(.82,band[2]+"cb");g.addColorStop(1,band[0]);
  c.save();c.globalAlpha*=opacity*gain;c.beginPath();c.moveTo(tx,ty);
  for(let i=1;i<=16;i++){
   const k=i/16,rad=1+thickness*k**1.5*(.92+.08*cos(k*8+t*4)),a=(k-1)*trail;
   c.lineTo(rad*cos(a),rad*sin(a));
  }
  for(let i=16;i>=1;i--){
   const k=i/16,rad=1-thickness*k**1.35,a=(k-1)*trail;
   c.lineTo(rad*cos(a),rad*sin(a));
  }
  c.closePath();c.fillStyle=g;c.fill();c.restore();
 }
 const v=1+.38*zoom;
 ribbon(.052*v,palette[color],.52);
 ribbon(.013*v,[palette[color][0],palette[color][1],palette[color][1],palette[color][2]],.94);
 // Fine grains shed by the comet have separate lifetimes and speeds.
 for(let i=0;i<9;i++){
  const k=frac(hash(13+i)+t*(.65+.54*hash(i+89))),a=-k*trail*.88;
  const rad=1+(.058*hash(i*9)-.029)*k*3;
  const s=.008*(1-k)*v;
  c.fillStyle=palette[color][1]+"cb";c.fillRect(rad*cos(a)-s,rad*sin(a)-s,2*s,2*s);
 }
 c.restore();
 const x=U*radius*cos(head),y=U*height*sin(head),X=x*cos(tilt)-y*sin(tilt),Y=x*sin(tilt)+y*cos(tilt);
 flare(c,X,Y,size*(1+.29*zoom)*flicker*(1+.25*boost),color,gain,.25*sin(head)+.13);
}
const dust=Array.from({length:72},(_,i)=>({
 a:hash(71*i)*tau,speed:(hash(22+i)*.44+.09)*(i%3===0?-1:1),off:hash(i+31),
 rate:.29+.54*hash(i+200),band:hash(i+911),brightness:hash(i+440),
 color:i%8===0?1:i%4===0?2:i%3===0?3:0
}));
function starwind(c,t,boost,zoom,small){
 const max=small?38:dust.length;
 for(let i=0;i<max;i++){
  const d=dust[i],k=frac(t*d.rate+d.off),a=d.a+t*d.speed+.17*sin(k*Math.PI);
  const rad=U*(.86+.145*d.band+k*(.08+.24*d.brightness));
  const x=rad*cos(a),y=rad*sin(a)*.981;
  // Leave the token name clear for small pieces on the battlefield.
  const clearance=phase(y,845,623),life=sin(Math.PI*k)*clearance;
  if(life<.08)continue;
  const flicker=.46+.54*(.5+.5*sin(5.35*t+i))**3;
  const size=(10+29*d.brightness+16*boost)*(.45+.79*flicker)*life*(1+.84*zoom);
  if(i%4===0){
   const r=size*.218;c.fillStyle=palette[d.color][1]+"f4";
   c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }else flare(c,x,y,size,d.color,.5+.48*flicker,0,i%3!==0);
 }
}
// Flash of dust from each compass point. The pause between blooms leaves the rim readable.
const stones=[[628,105,0],[1124,628,1],[628,1103,3],[92,633,2]];
function starburst(c,t,index,zoom,still){
 const [X,Y,col]=stones[index],angle=index*Math.PI/2-Math.PI/2;
 const k=frac((t+.43-index*1.27)/5.08);
 const a=k*5.08,b=still?0:phase(a,0,.265)*(1-phase(a,.275,.88));
 const base=.5+.4*cos(2.94*t-index*1.73),x=X-U,y=Y-U;
 flare(c,x,y,93+base*45+145*b,col,.51+.38*b,0,false);
 flare(c,x,y,(46+34*base+98*b)*(1+.18*zoom),col,.62+.35*b,.25*b);
 if(still||a<.2||a>1.45)return;
 const u=(a-.2)/1.25;
 for(let j=0;j<13;j++){
  const life=clamp((u-.095*hash(j*17))*(1+.49*hash(j+29))),phaseAngle=angle+(hash(j+88)-.5)*3.27;
  if(life===0||life===1)continue;
  const d=(165+hash(j+93)*166)*(1-(1-life)**2);
  const bx=x+d*cos(phaseAngle)-life*life*124*sin(angle),by=y+d*sin(phaseAngle)+life*life*124*cos(angle);
  const size=(23+hash(j+119)*41)*sin(life*Math.PI)**.76*(1+.52*zoom);
  flare(c,bx,by,size,j%3===0?1:col,phase(by,833,615)*.94,.37*life,j%3!==2);
 }
}
// Lid contours follow both differently foreshortened eyes on the 1254-pixel crest.
const eyes=[
 {a:[511,661],open:[566,616,674,621,711,729],closed:[559,769,637,707,711,729],pupil:[625,691],glint:[592,668]},
 {a:[815,748],open:[832,704,868,714,900,734],closed:[840,794,881,807,900,734],pupil:[845,751],glint:[834,739]}
];
function blink(t){
 const v=t%10.8;
 const close=(at,down,hold,up)=>phase(v,at,at+down)*(1-phase(v,at+down+hold,at+down+hold+up));
 return Math.max(close(1.34,.148,.064,.226),close(5.05,.132,.066,.247),close(5.61,.083,.045,.147),close(9.08,.175,.1,.264));
}
function face(c,t,boost,still,zoom){
 c.save();c.translate(-U,-U);
 const lid=still?0:blink(t),open=1-lid;
 for(const [id,e] of eyes.entries()){
  const [x,y]=e.a;
  const glimmer=.42+.42*(.5+.5*cos(t*3.97))**3;
  const [ex,ey]=e.pupil;
  flare(c,ex,ey,(id?66:109)*(1+.29*boost),3,open*(.37+.24*glimmer+.24*boost),0,false);
  const dx=sin(t*1.45)*6+2.7*sin(t*3.88);
  flare(c,e.glint[0]+dx*(id ? .45 : 1),e.glint[1]-1.4*sin(t*2.7),(id?9:17)*(1+.42*zoom+.37*glimmer),2,open*.92,.17);
  flare(c,ex,ey,(id?18:32)*(.64+.63*glimmer+.59*boost),0,open*.76,-.07);
  if(lid<.002)continue;
  const o=e.open,z=e.closed,m=o.map((value,i)=>mix(value,z[i],lid));
  // The moving dark lash is drawn as a tapered curved wedge, with a mauve shadow.
  c.save();c.beginPath();c.moveTo(x,y);c.bezierCurveTo(...o);
  c.bezierCurveTo(m[2],m[3],m[0],m[1],x,y);c.closePath();
  const g=c.createLinearGradient(x,y-14,x+(id?7:38),ey+(id?32:44));
  g.addColorStop(0,"#ae89b6");g.addColorStop(.25,"#d4b8d5");g.addColorStop(.74,"#efdeea");g.addColorStop(1,"#e3cfde");
  c.fillStyle=g;c.fill();
  c.strokeStyle="#2d1635";c.lineWidth=1.6;c.stroke();
  const v=(id?8:16)*(.96-.19*lid);
  c.beginPath();c.moveTo(x,y);c.bezierCurveTo(m[0],m[1]+v*.6,m[2],m[3]+v*.46,m[4],m[5]);
  c.bezierCurveTo(m[2],m[3]-.98*v,m[0],m[1]-v,x,y);
  c.fillStyle="#1d0f25";c.fill();
  c.restore();
 }
 const pulse=.5+.5*sin(3.1*t);
 flare(c,758,607,108+42*pulse+101*boost,3,.54+.37*boost,0,false);
 flare(c,758,607,52+22*pulse+56*boost,0,.89,-.06);
 for(let i=0;i<2;i++){
  const k=frac(t*.47+i*.53),light=sin(k*Math.PI)**1.4;
  const x=i?mix(916,1123,k):mix(372,182,k),y=i?mix(501,188,k):mix(389,30,k);
  flare(c,x,y,67*light+5,i?2:1,light*.87,.24);
 }
 // Glancing light across the tips of the mane and the gems in both ears.
 for(const [j,[x,y]] of [[340,363],[950,476],[251,531],[1000,729],[1060,896],[308,851],[772,1038],[769,195]].entries()){
  const k=(.5+.5*sin(t*(1.9+.3*(j%3))+j*2.28))**5;
  flare(c,x,y,(24+48*k)*(1+zoom*.27),j<2?1:j%2?0:2,k*.95,.14*sin(j+t));
 }
 c.restore();
}
export function drawAura(c,x,y,r,t,pose={}){
 if(!Number.isFinite(r)||r<3||pose.alpha===0)return;
 const still=reduced?.matches===true;
 if(still)t=.85;
 const zoom=1-phase(r,32,144),small=r<30;
 const surge=still?0:(.5+.5*sin(t*2.47-1.11))**6;
 c.save();c.translate(x,y);if(pose.angle)c.rotate(pose.angle);
 c.scale((pose.sx??1)*r/U,(pose.sy??1)*r/U);
 c.globalAlpha*=clamp(pose.alpha??1);
 starwind(c,t,surge,zoom,small);
 for(let i=0;i<(small?2:comets.length);i++)meteor(c,t,comets[i],surge,zoom);
 for(let i=0;i<4;i++)starburst(c,t,i,zoom,still);
 if(pose.portrait!==false&&r>=15&&pose.face!==0){c.globalAlpha*=clamp(pose.face??1);face(c,t,surge,still,zoom);}
 c.restore();
}
