import {powers} from "./geometry.mjs";
export {drawAura} from "./constellation.mjs";
export const clips=Object.freeze({
 wake:"wake.ogg",laser:"laser.ogg",heal:"bubbles.ogg",bind:"chain-links.ogg",unbind:"chain-release.ogg",
 leave:"star-leave.ogg",stop1:"star-stop-1.ogg",stop2:"star-stop-2.ogg",stop3:"star-stop-3.ogg",arrive:"star-arrive.ogg",
 open:"rift-open.ogg",lock:"chain-lock.ogg",strain:"chain-strain.ogg",yank:"chain-yank.ogg",snap:"chain-snap.ogg",burst:"chain-burst.ogg",close:"rift-close.ogg"
});
const CHAINS=new Set(["bind","unbind","open","lock","strain","yank","snap","burst","close"]);
let chainVolume=()=>1;
/** The chains have a volume of their own. */
export const setChainVolume=f=>{chainVolume=f;};
const loud=clip=>CHAINS.has(clip)?chainVolume():1;
const lengths = {wake:3.8,unbind:1.10,...Object.fromEntries(Object.entries(powers).map(([id,p])=>[id,p.duration/1000]))};
const images = new Map(), audioSamples = new Map();
const TAU = Math.PI * 2;
const url = (base,file) => base.replace(/\/?$/,"/") + file;
const sat = x => Math.min(1,Math.max(0,x));
const phase = (a,b,t) => {const u=sat((t-a)/(b-a)); return u*u*(3-2*u);};
const hash = n => {const x=Math.sin(n*57.17+2.6)*43758.54;return x-Math.floor(x);};
const lerp = (a,b,u) => a+(b-a)*u;
const fraction = n => n-Math.floor(n);
const rgba = (rgb,a) => "rgba("+rgb+","+sat(a)+")";
const violet="174,84,255", pearl="255,238,255", gold="255,208,158";

function bitmap(src){
 if(!images.has(src)){const img=new Image();img.decoding="async";img.src=src;images.set(src,img);}
 return images.get(src);
}
function available(image){return image.complete && image.naturalWidth>0;}
function sample(src){
 if(!audioSamples.has(src)){const clip=new Audio(src);clip.preload="auto";audioSamples.set(src,clip);}
 return audioSamples.get(src);
}
export function preloadFX(base){
 for(const name of ["companion.webp","nova.webp","leap.webp","jaws.webp","sky.webp"])bitmap(url(base,name));
 for(const name of Object.values(clips))sample(url(base,"sounds/"+name));
}
async function sound(src,elapsed,volume=.68){
 try{
  const since=performance.now()-elapsed,manager=globalThis.game?.audio;
  if(manager){
   if(manager.locked)await manager.awaitFirstGesture();
   const clip=manager.create({src,context:manager.interface,singleton:false});await clip.load();
   const offset=(performance.now()-since)/1000;
   if(offset<clip.duration)await clip.play({offset,volume});
  }else{
   const clip=sample(src).cloneNode();clip.volume=volume;clip.currentTime=elapsed/1000;await clip.play();
  }
 }catch(e){if(e.name!=="NotAllowedError")console.warn("Nova audio",e);}
}
// Where the hit lies in each of these sounds, in seconds: the crest of the rush, the knock of a stop, the arrival,
// the shatter, the lock, the first creak, the bite, the snap, the burst, the last knock.
const hits={leave:.39,stop1:.10,stop2:.10,stop3:.10,arrive:.04,open:.38,lock:.875,strain:0,yank:.06,snap:.03,burst:.05,close:.34,unbind:.13};
// Every sound is fetched and decoded before its moment, so its first instant is never lost.
function prepare(src){
 const manager=globalThis.game?.audio;
 if(!manager){const clip=sample(src).cloneNode();return {delay:0,play(offset,volume){clip.volume=volume;clip.currentTime=offset;return clip.play();}};}
 const clip=manager.create({src,context:manager.interface,singleton:false}),loaded=(async()=>{if(manager.locked)await manager.awaitFirstGesture();await clip.load();})();
 loaded.catch(()=>{});
 return {get delay(){const d=manager.interface?.outputLatency;return Number.isFinite(d)?Math.min(.3,Math.max(0,d)):0;},   // speakers and headsets answer late
  async play(offset,volume){const due=performance.now();await loaded;const at=offset+(performance.now()-due)/1000;if(at<clip.duration)await clip.play({offset:at,volume});}};
}
/** Sounds that keep time with a picture. notes: [{clip, at, volume}], at: the second in the picture at which the hit must be heard.
 *  clock(): the second the picture is at now, or null for a note that has no picture to go with. Returns a function that calls off the rest. */
export function playScore(base,notes,clock){
 const left=notes.filter(n=>loud(n.clip)>0).map(n=>({...n,volume:(n.volume??.68)*loud(n.clip),start:n.at-hits[n.clip],sound:prepare(url(base,"sounds/"+clips[n.clip]))}));
 const step=()=>{
  for(const n of [...left]){
   const t=clock(n);if(t===null)continue;
   const late=t+n.sound.delay-n.start;if(late<-.006)continue;
   left.splice(left.indexOf(n),1);
   if(late<Math.max(.6,hits[n.clip]+.3))n.sound.play(late>.03?late:0,n.volume).catch(e=>{if(e.name!=="NotAllowedError")console.warn("Nova audio",e);});
  }
  if(!left.length||performance.now()-began>3e4)clearInterval(timer);
 };
 const began=performance.now(),timer=setInterval(step,8);
 return ()=>{left.length=0;clearInterval(timer);};
}
function halo(c,x,y,r,color,alpha){
 if(r<.1||alpha<=0)return;
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,rgba(color,alpha));g.addColorStop(.38,rgba(color,alpha*.50));g.addColorStop(1,rgba(color,0));
 c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function glint(c,x,y,r,rotation=0,color="#fff4ff"){
 if(r<.1)return;
 c.save();c.translate(x,y);c.rotate(rotation);c.fillStyle=color;c.beginPath();c.moveTo(0,-r);
 c.quadraticCurveTo(r*.06,-r*.08,r*.69,0);c.quadraticCurveTo(r*.06,r*.08,0,r);
 c.quadraticCurveTo(-r*.06,r*.08,-r*.69,0);c.quadraticCurveTo(-r*.06,-r*.08,0,-r);c.fill();c.restore();
}
function oval(c,x,y,rx,ry,color,width,angle=0,from=0,to=TAU){
 if(rx<=0||ry<=0)return;
 c.beginPath();c.ellipse(x,y,rx,ry,angle,from,to);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function portrait(c,img,x,y,r,angle,alpha){
 if(!available(img)||alpha<=0||r<=0)return;
 c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=alpha;
 const k=2*r/Math.max(img.naturalHeight,img.naturalWidth);
 c.drawImage(img,-img.naturalWidth*k/2,-img.naturalHeight*k/2,img.naturalWidth*k,img.naturalHeight*k);c.restore();
}
// Paint a moving nebula into the letter shapes on a small isolated surface.
let wordSurface;
function starTitle(c,x,y,size,t){
 const w=Math.ceil(size*4.8),h=Math.ceil(size*1.48);
 wordSurface??=document.createElement("canvas");
 if(wordSurface.width!==w||wordSurface.height!==h){wordSurface.width=w;wordSurface.height=h;}
 const k=wordSurface.getContext("2d"),cx=w/2,cy=h/2;k.clearRect(0,0,w,h);
 k.save();k.textAlign="center";k.textBaseline="middle";k.font="bold "+size+"px Georgia, serif";
 k.fillStyle="#a18ade";k.fillText("N O V A",cx,cy);
 k.globalCompositeOperation="source-atop";
 const paint=k.createLinearGradient(0,0,w,h);paint.addColorStop(0,"#ceb5ff");paint.addColorStop(.33,"#54448c");paint.addColorStop(.55,"#ae89dc");paint.addColorStop(.82,"#64529a");paint.addColorStop(1,"#e7c2ef");k.fillStyle=paint;k.fillRect(0,0,w,h);
 for(let i=0;i<8;i++){
  const px=(i/7+.035*Math.sin(t*.78+i))*w,py=cy+Math.sin(i*1.92+t*.8)*h*.24;
  halo(k,px,py,size*(.29+.14*hash(i)),i%2?"255,173,226":"129,205,255",.76);
 }
 for(let i=0;i<105;i++){
  const px=fraction(hash(i+33)+t*.014)*w,py=hash(108+i)*h;
  const r=size*(i%9?.012:.049)*(.65+.35*Math.sin(t*2+i));
  if(i%9) {k.fillStyle="#f6eeff";k.fillRect(px,py,Math.max(1,r),Math.max(.7,r));}
  else glint(k,px,py,r,.05,"#ffffff");
 }
 k.globalCompositeOperation="source-over";k.lineWidth=Math.max(.65,size*.010);k.strokeStyle="#f5dffd";k.strokeText("N O V A",cx,cy);k.restore();
 c.save();c.shadowColor="#9b63da";c.shadowBlur=size*.19;c.drawImage(wordSurface,x-w/2,y-h/2);c.restore();
}
function starscape(c,w,h,t,base){
 const x=w*.5,cy=h*.43;
 const sky=c.createRadialGradient(x,cy,1,x,cy,Math.max(w,h)*.69);
 sky.addColorStop(0,"#432565");sky.addColorStop(.38,"#1d1440");sky.addColorStop(.88,"#090822");sky.addColorStop(1,"#040619");
 c.fillStyle=sky;c.fillRect(0,0,w,h);
 const backdrop=bitmap(url(base,"sky.webp"));
 if(available(backdrop)){
  const scale=Math.max(w/backdrop.naturalWidth,h/backdrop.naturalHeight)*(1.02+.025*t);
  const tw=scale*backdrop.naturalWidth,th=scale*backdrop.naturalHeight;
  c.save();c.globalAlpha*=.85;c.drawImage(backdrop,(w-tw)/2,(h-th)/2,tw,th);c.restore();
 }
 c.save();c.globalCompositeOperation="screen";
 for(let i=0;i<20;i++){
  const k=hash(i),xc=w*(k+.016*Math.sin(i+t*.42)),yc=h*(.85-k*.62+.21*Math.sin(i*3.1+t*.18));
  halo(c,xc,yc,h*(.12+hash(i+15)*.37),i%3?"100,74,193":"229,84,193",.16*hash(i+20));
 }
 for(let i=0;i<240;i++){
  const sx=hash(i+6)*w,sy=fraction(hash(2*i+330)+t*(.004+.005*hash(i+24)))*h;
  const light=.27+.73*Math.pow(.5+.5*Math.sin(t*1.7+i*2.83),2);
  if(i%8===0)glint(c,sx,sy,(2+5*hash(i+48))*light,0,i%3?"#ffdbff":"#aadaff");
  else{c.fillStyle=rgba(pearl,light*.77);c.fillRect(sx,sy,1.35,1.35);}
 }
 c.restore();
}
function gate(c,x,y,r,t,open){
 if(open<.002)return;
 c.save();c.translate(x,y);c.globalAlpha*=open;
 c.scale(.2+.8*open,.27*open);
 const sky=c.createRadialGradient(0,0,1,0,0,r);
 for(const [u,color] of [[0,"#050319"],[.56,"#140635"],[.73,"#3e1175"],[.9,"#9031db"],[.965,"#efe3ff"],[1,"#8731ce"]])sky.addColorStop(u,color);
 halo(c,0,0,r*1.6,violet,.96);
 c.fillStyle=sky;c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
 for(let i=0;i<95;i++){
  const a=i*2.39+t*(.4+hash(i)),d=(.15+hash(i+52)*.85)*r;
  glint(c,d*Math.cos(a),d*Math.sin(a),(.003+hash(i)*.02)*r,a,"#ffe7ff");
 }
 for(let i=0;i<12;i++){
  const a=t*(i%2?.95:-.76)+i*2.39,d=r*(.53+i*.055);
  oval(c,0,0,d,d,rgba(i%2?pearl:gold,.32+.44*hash(i)),r*(i%4?.005:.012),0,a,a+.41+hash(i+12)*2.5);
 }
 for(let i=0;i<12;i++){
  const a=t*.22+i*TAU/12;
  glint(c,r*1.07*Math.cos(a),r*1.07*Math.sin(a),r*(i%3?.049:.096),a+Math.PI/2,"#ffe8b7");
 }
 c.restore();
}
const poses=[
 [57,7,387,438],[545,6,406,445],[1064,4,392,507],
 [47,531,395,454],[548,585,465,400],[1059,594,442,395]
];
function wake(c,points,t,w,h,base){
 const dim=phase(0,.27,t)*(1-phase(2.84,3.55,t)),mid=w*.5,S=Math.min(h*.515,w*.65),floor=h*.722;
 const dest=points[0]??{x:mid,y:floor-S*.43,r:32},land=phase(2.83,3.64,t);
 const opening=phase(.06,.57,t)*(1-phase(1.18,1.68,t)),gx=mid-.12*S,gy=h*.112;
 const fall=sat((t-.53)/.92);
 const leap=bitmap(url(base,"leap.webp")),crest=bitmap(url(base,"nova.webp"));
 c.save();c.globalAlpha=dim;
 starscape(c,w,h,t,base);
 // The rift is overhead. Dust pours from its near edge into the landing light.
 gate(c,gx,gy,S*.81,t,opening);
 if(opening>.01){
  c.save();c.beginPath();c.rect(0,gy,w,h);c.clip();
  c.translate(gx,gy);c.scale(1,1.42);
  halo(c,0,S*.09,S*.77,"176,114,255",.39*opening);
  for(let i=0;i<18;i++){
   const off=(hash(i+8)-.5)*1.13;
   c.save();c.translate(S*off,0);c.rotate(-off*.22+.025*Math.sin(t*1.1+i));
   c.scale(.065+.087*hash(i+51),1);
   halo(c,0,0,S*(.45+.51*hash(i)),pearl,.12*opening*(.6+.4*Math.sin(i+3*t)));
   c.restore();
  }
  c.restore();
 }
 for(let i=0;i<67;i++){
  const f=fraction(hash(i+99)+t*(.42+.37*hash(i))),a=gx+S*(hash(i+40)-.5)*(1.07+.45*f),b=lerp(gy,floor,f*f);
  const flash=Math.sin(Math.PI*f)*phase(.35,.91,t)*(1-phase(1.52,2.18,t));
  glint(c,a,b,S*(.009+.035*hash(i))*flash,0,i%4?"#ecd4ff":"#ffdcad");
 }
 const ground=phase(.67,1.47,t)*(1-phase(2.63,3.08,t));
 c.save();c.translate(mid,floor);c.scale(1,.19);c.globalAlpha*=ground;
 halo(c,0,0,S*.97,violet,.7);halo(c,.06*S,-.02*S,S*.61,pearl,.47);
 for(let i=0;i<3;i++){
  const n=phase(1.42+i*.08,2.21+i*.13,t),r=S*(.26+.94*n);
  oval(c,0,0,r,r,rgba(pearl,Math.sin(n*Math.PI)*.82),S*.012);
 }
 for(let i=0;i<8;i++){
  const start=t*.32+TAU*i/8;
  oval(c,0,0,S*.64,S*.64,rgba(gold,.69),S*.003,0,start,start+.59);
  glint(c,S*.64*Math.cos(start),S*.64*Math.sin(start),S*.036,start);
 }
 c.restore();c.restore();
 // Separate, hand-aligned drawings for the tuck, reach, paw strike, compression and recovery.
 const index=t<.88?0:t<1.17?1:t<1.45?2:t<1.56?3:t<1.81?4:5;
 const [sx,sy,sw,sh]=poses[index],size=S*(.49+.51*phase(.5,1.53,t));
 const k=size/(index===2?501:446);
 const down=fall*.41+.59*fall*fall;
 const feet=lerp(gy-S*.018,floor,down);
 const centerX=mid-S*.12*(1-down)+Math.sin(fall*Math.PI)*S*.07;
 const cx=lerp(centerX,dest.x,land),cy=lerp(feet-sh*k/2,dest.y,land)-Math.sin(land*Math.PI)*S*.22;
 const avatar=phase(2.91,3.39,t),show=phase(.51,.69,t)*(1-phase(3.69,3.8,t));
 c.save();
 if(t<1.4){c.beginPath();c.rect(0,gy,w,h);c.clip();}
 if(available(leap)){
  c.globalAlpha=show*(1-avatar);
  const factor=lerp(1,2*(dest.r||30)/size,land);
  c.drawImage(leap,sx,sy,sw,sh,cx-sw*k*factor/2,cy-sh*k*factor/2,sw*k*factor,sh*k*factor);
 }else portrait(c,bitmap(url(base,"companion.webp")),cx,cy,size*.49,0,show*(1-avatar));
 c.restore();
 if(opening>.01)oval(c,gx,gy,S*.81*(.2+.8*opening),.219*S*opening,rgba(pearl,opening),S*.008,0,.03,Math.PI-.03);
 const burst=phase(1.435,1.96,t);
 if(burst>0&&burst<1)for(let i=0;i<42;i++){
  const a=hash(i+3)*Math.PI,d=S*burst*(.26+.58*hash(i+2));
  glint(c,mid+d*Math.cos(a),floor-d*.48*Math.sin(a),S*.04*(1-burst),i,i%3?"#efbfff":"#ffdc98");
 }
 // A bright answering star just above Nova's ears as she looks up.
 const spark=phase(1.77,2.04,t)*(1-phase(2.49,2.88,t));
 for(let i=0;i<3;i++){
  const x=mid+S*(.53+.10*i),y=floor-S*(.63+.18*Math.sin(i+spark*.8));
  halo(c,x,y,S*.105,gold,.34*spark);glint(c,x,y,S*(i===0?.073:.035)*spark,.14*i,"#ffedc9");
 }
 portrait(c,crest,cx,cy,lerp(S*.405,dest.r||30,land),0,avatar*show);
 const title=phase(1.44,1.97,t)*(1-phase(2.71,3.04,t));
 if(title>0){
  c.save();c.globalAlpha=title;
  const font=Math.max(22,Math.min(h*.119,w*.144)),ty=h*.874+(1-title)*S*.049;
  starTitle(c,mid,ty,font,t);
  for(const sign of [-1,1]){
   glint(c,mid+sign*font*2.18,ty,font*.13,0,"#ffdfa8");
   glint(c,mid+sign*font*2.47,ty,font*.048,0,"#ffdcb1");
  }
  c.restore();
 }
}
// Fixed mouth point. The third drawing has its open throat at (548,569) in a 724 px cell.
function laser(c,points,t,w,h,base){
 if(points.length<2)return;
 const [s,d,...hits]=points,a=d.start??s,dx=d.x-a.x,dy=d.y-a.y,len=Math.hypot(dx,dy);
 if(len<1)return;
 const r=Math.max(1,d.r),ang=Math.atan2(dy,dx),appear=phase(0,.27,t)*(1-phase(2.62,3.05,t));
 const charge=phase(.12,.96,t)*(1-phase(1.02,1.26,t)),beam=phase(.953,1.08,t)*(1-phase(2.4,2.77,t));
 const head=bitmap(url(base,"jaws.webp")),dim=phase(.06,.68,t)*(1-phase(2.48,3.03,t));
 const face=Math.min(len*.30,Math.max(127,Math.min(540,Math.max(s.r*3.3,r*3.20))));
 const cell=t<.29||t>2.76?0:t<.60||t>2.64?1:2;
 const flare=phase(.92,1.014,t)*(1-phase(1.04,1.34,t));
 c.save();
 c.fillStyle=rgba("14,4,36",.29*dim);c.fillRect(0,0,w,h);
 c.translate(a.x,a.y);c.rotate(ang);
 if(dx<0)c.scale(1,-1);
 const side=face*(.77+.23*appear);
 const ox=-side*.26,oy=-side*.166;
 c.save();c.globalAlpha=appear;
 halo(c,ox,oy,face*.79,violet,.68);
 const night=c.createRadialGradient(ox,oy,0,ox,oy,face*.51);
 night.addColorStop(0,"#12072c");night.addColorStop(.71,"#1d0c3f");night.addColorStop(1,"#21054500");
 c.fillStyle=night;c.fillRect(ox-face*.52,oy-face*.52,face*1.04,face*1.04);
 for(let i=0;i<8;i++){
  const start=TAU*i/8+t*.31;
  oval(c,ox,oy,face*.446,face*.446,rgba(gold,.73),1.25,0,start,start+.67);
  glint(c,ox+face*.446*Math.cos(start),oy+face*.446*Math.sin(start),face*(i%2?.02:.041),start,"#ffe5b6");
 }
 if(available(head))c.drawImage(head,cell*724,0,724,724,-side*548/724,-side*569/724,side,side);
 c.restore();
 const muzzle=Math.min(face*.16,r*.48);
 if(charge>.001){
  for(let i=0;i<59;i++){
   const k=fraction(hash(2*i+6)+t*(.86+.44*hash(i))),z=(1-k)**1.4*face*.82;
   const theta=(hash(i+1)-.5)*Math.PI*1.1+k*.6;
   const px=Math.cos(theta)*z,py=Math.sin(theta)*z;
   glint(c,px,py,face*.036*Math.sin(Math.PI*k)*charge,theta+Math.PI/2,i%5?"#fbccff":"#ffdc98");
  }
  for(let i=0;i<3;i++){
   const u=fraction(t*1.63+i/3),rad=muzzle+face*.36*(1-u);
   oval(c,face*.11*(1-u),0,rad*.36,rad,rgba(i===2?gold:pearl,charge*Math.sin(u*Math.PI)),1.6);
  }
  halo(c,0,0,muzzle*3.3,violet,charge);halo(c,0,0,muzzle*1.21,pearl,charge);
  glint(c,0,0,muzzle*1.57*charge,t*.88);
 }
 if(beam>.001){
  const reach=len*phase(.955,1.035,t);
  const half=r*beam;
  // A brilliant column with a fixed axis. The streaming plasma and compression rings move independently.
  c.save();
  c.beginPath();c.rect(0,-half*1.75,reach,half*3.5);c.clip();
  c.beginPath();c.moveTo(0,-muzzle*.27);c.bezierCurveTo(half*.83,-muzzle*.36,half*.74,-half*1.74,half*2.50,-half*1.74);
  c.lineTo(reach,-half*1.74);c.lineTo(reach,half*1.74);c.lineTo(half*2.50,half*1.74);
  c.bezierCurveTo(half*.74,half*1.74,half*.83,muzzle*.36,0,muzzle*.27);c.closePath();c.clip();
  const g=c.createLinearGradient(0,-half*1.74,0,half*1.74);
  for(const [u,col] of [[0,"#782eff00"],[.11,"#8128ff29"],[.204,"#b241ffe0"],[.232,"#ffc5ff"],[.247,"#b06cff"],[.29,"#7235fb"],[.352,"#dd8bff"],[.392,"#ffebff"],[.431,"#ffffff"],[.58,"#ffffff"],[.626,"#e2efff"],[.672,"#bc9dff"],[.73,"#5e3eff"],[.777,"#e6bbff"],[.816,"#822cffb8"],[1,"#7025fc00"]])g.addColorStop(u,col);
  c.fillStyle=g;c.fillRect(0,-half*1.74,reach,half*3.48);
  c.globalCompositeOperation="lighter";
  for(let i=0;i<100;i++){
   const u=fraction(t*(.67+.89*hash(i+23))+hash(3*i+16)),start=u*len,sign=i%2?1:-1;
   const off=sign*half*(.28+hash(i+24)*1.02);
   const length=len*(.014+hash(i)*.16);
   c.beginPath();c.moveTo(start-length,off*.84);c.lineTo(start,off);c.lineTo(start-length*.76,off+half*.025);
   c.fillStyle=rgba(i%5?pearl:gold,(.12+.6*hash(i+13))*Math.sin(u*Math.PI));c.fill();
  }
  c.restore();
  for(let i=0;i<6;i++){
   const u=fraction(1.25*t+i/6),x=u*reach,diam=half*(1+.46*u)*phase(.012,.148,u);
   oval(c,x,0,diam*.19,diam,rgba(i%3?pearl:gold,.85*(1-u)*beam),Math.max(1,r*.029),0,-1.34,1.34);
   oval(c,x,0,diam*.19,diam,rgba(pearl,.46*(1-u)*beam),1.45,0,1.84,4.44);
  }
  for(let i=0;i<53;i++){
   const u=fraction(hash(i)*5+t*(.69+.38*hash(i))),y=half*(i%2?1:-1)*(1+hash(i+15)*.79);
   glint(c,u*reach,y,(2+half*.113*hash(i+5))*beam*Math.sin(Math.PI*u),Math.PI*.5,i%3?"#e8c3ff":"#ffeca4");
  }
  halo(c,0,0,muzzle*.62,pearl,.72*beam);
  glint(c,0,0,muzzle*.45*beam,.18);
  halo(c,reach,0,r*(2.45+.4*flare),violet,.96*beam);
  halo(c,reach,0,1.16*r,pearl,.90*beam);
  glint(c,reach,0,r*(1.46+flare)*beam,.12);
  for(let i=0;i<56;i++){
   const k=fraction(t*.94+hash(i)),z=(.22+1.93*k)*r,b=i*2.39;
   glint(c,reach+z*Math.cos(b),z*Math.sin(b),r*.176*beam*Math.sin(k*Math.PI),b,i%4?"#ecd4ff":"#ffd28d");
  }
 }
 c.restore();
 for(const target of hits){
  const q=phase(.98,1.34,t),z=target.r*(1+q);
  if(q>0&&q<1)oval(c,target.x,target.y,z,z,rgba(gold,1-q),3);
  const ash=phase(2.32,2.63,t)*(1-phase(2.67,3.21,t));
  for(let i=0;i<11;i++){
   const x=target.x+Math.cos(i*2.4)*target.r*1.16,y=target.y+Math.sin(i*2.4)*target.r-(t-2.33)*target.r;
   glint(c,x,y,target.r*.19*ash,i,i%2?"#ffdfa1":"#d4c1ff");
  }
 }
}
function bubble(c,x,y,r,t,alpha,small=false){
 if(r<.25||alpha<.002)return;
 c.save();c.globalAlpha*=alpha;c.translate(x,y);
 const sh=c.createRadialGradient(-r*.22,-r*.23,0,0,0,r);
 for(const [u,col] of [[0,"#e3fff630"],[.28,"#54d4f32b"],[.54,"#94ffe029"],[.74,"#7086ff48"],[.9,"#93ffeba1"],[.97,"#ffe7ffb5"],[1,"#e9fff8"]])sh.addColorStop(u,col);
 c.fillStyle=sh;c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
 const edge=c.createLinearGradient(-r,-r,r,r);
 for(const [u,col] of [[0,"#fff9c1"],[.32,"#befffe"],[.51,"#daa5ff"],[.72,"#99e3ff"],[1,"#ffefcb"]])edge.addColorStop(u,col);
 oval(c,0,0,r,r,edge,Math.max(.7,r*.034));
 oval(c,0,0,.847*r,.847*r,"#eefffc",Math.max(.5,r*.064),0,3.56,4.37);
 if(!small){
  oval(c,0,0,.897*r,.897*r,"#fff2cd",r*.04,0,.51,1.56);
  oval(c,0,0,.718*r,.718*r,"#b2fff7",r*.019,0,.56,1.07);
  c.fillStyle="#ffffffeb";c.beginPath();c.ellipse(-r*.39,-r*.55,r*.147,r*.057,-.61,0,TAU);c.fill();
  glint(c,r*.6,r*.57,r*.19*(.9+.3*Math.sin(t*7)),.08);
  glint(c,-r*.75,-r*.52,r*.26,0,"#fffeda");
 }
 c.restore();
}
function samePlace(a,b){return a.x===b.x&&a.y===b.y;}
function chargeMark(c,d,r,count,t){
 const top=d.y-r-18+1.6*Math.sin(t*2.7),y=top>=15?top:d.y+r+16,x=d.x;
 c.save();
 const col=count===2?"#ffe5ac":"#affff0";
 halo(c,x,y,27,count===2?"254,177,71":"124,236,255",.28);
 c.fillStyle="#151129fa";c.strokeStyle=col;c.lineWidth=1.3;
 c.beginPath();c.roundRect(x-18,y-12,36,24,12);c.fill();c.stroke();
 c.fillStyle=col;c.textBaseline="middle";c.textAlign="center";c.font="700 14px system-ui, sans-serif";
 c.fillText(count+"×",x,y+.4);c.restore();
}
export function drawBubbleChoices(c,s,picks,t){
 const stacked=picks.length===2&&samePlace(...picks);
 c.save();
 for(const d of stacked?picks.slice(0,1):picks){
  const r=Math.max(18,d.r*1.17+2),col=stacked?"#ffe5ac":"#b9fff2";
  oval(c,d.x,d.y,r,r,col,1.3);
  if(stacked)oval(c,d.x,d.y,r+4,r+4,"#9affed",1);
  for(let i=0;i<3;i++){
   const a=t*.95+i*TAU/3;
   oval(c,d.x,d.y,r+2,r+2,col,1.8,0,a-.48,a);
   glint(c,d.x+Math.cos(a)*(r+2),d.y+Math.sin(a)*(r+2),5.5+Math.sin(4*t+i),.1,col);
  }
  const n=Math.hypot(d.x-s.x,d.y-s.y);
  if(n>r+s.r)for(let i=0;i<7;i++){
   const f=fraction(t*.52+i/7),u=lerp(s.r/n,1-r/n,f),k=Math.sin(Math.PI*f);
   bubble(c,lerp(s.x,d.x,u),lerp(s.y,d.y,u)+6*Math.sin(7*u-2*t)*k,2.4+1.6*k,t,k*.87,true);
  }
  chargeMark(c,d,r,stacked?2:1,t);
 }
 c.restore();
}
function heal(c,points,t){
 const [s,a,b]=points;
 if(!a)return;
 if(!b)return journey(c,s,a,t,0,false);
 const stacked=samePlace(a,b);
 const side=(a.x-s.x)*(b.y-s.y)-(a.y-s.y)*(b.x-s.x)>=0?-1:1;
 journey(c,s,a,t,side,stacked);
 journey(c,s,b,t,-side,stacked);
}
function journey(c,s,d,t,lane,stacked){
 const dy=d.y-s.y,dx=d.x-s.x,len=Math.hypot(dx,dy),r=Math.max(9,d.r);
 const u=phase(.10,2.24,t),float=Math.min(68,Math.max(23,(s.r+r)*.72));
 const self=len<2;
 const pos=k=>{
  const swing=Math.sin(k*Math.PI);
  if(self)return {x:s.x+float*(lane?lane*(1.55+.28*Math.cos(TAU*k))*swing:Math.sin(TAU*k)*1.07),y:s.y-float*1.95*swing};
  const wave=(Math.sin(k*TAU*1.67)*(lane ? .51 : .73)+lane*(stacked?1.32:.55))*swing*float;
  return {x:s.x+dx*k-dy/len*wave,y:s.y+dy*k-float*.77*swing+dx/len*wave};
 };
 const {x,y}=pos(u),travel=phase(0,.35,t)*(1-phase(2.14,2.41,t)),wrap=phase(2.02,2.49,t);
 const merging=stacked&&lane>0;
 const fade=merging?1-phase(1.75,2.13,t):1-phase(2.81,3.19,t);
 if(merging&&!fade)return;
 const small=Math.max(18,Math.min(49,r*.84+s.r*.15)),rad=lerp(small*phase(.02,.44,t),Math.max(r,small)*(stacked?1.86:1.5),wrap);
 for(let i=1;i<=16;i++){
  const q=sat(u-i*.021),p=pos(q),f=1-i/17;
  if(q===0)continue;
  const px=p.x+Math.sin(i*3.1+t*2)*small*.28,py=p.y+small*(.31*Math.sin(i*3-t*4)+.48-i/15);
  if(i%3)glint(c,px,py,small*.17*f*travel,i,"#ffe8ae");
  else bubble(c,px,py,small*.31*f,t,travel*f,true);
 }
 halo(c,x,y,rad*2.15,"93,247,233",.34*fade);
 bubble(c,x,y,rad,t,fade);
 if(merging){glint(c,x,y,small*.51*travel*fade,.06,"#fffacc");return;}
 halo(c,x,y,small*.85,"165,255,208",travel*.59);
 glint(c,x,y,small*.51*travel,.06,"#fffacc");
 if(wrap>0){
  const n=phase(2.17,3.25,t);
  if(stacked){
   c.save();c.globalAlpha*=Math.sin(Math.PI*n);
   oval(c,d.x,d.y,rad*1.06,rad*1.06,"#ffe7ae",1.8);
   chargeMark(c,d,rad,2,t);
   c.restore();
  }
  oval(c,d.x,d.y,rad*(1+n*.61),rad*(1+n*.61),rgba("199,255,237",Math.sin(n*Math.PI)*.52),1.6);
  for(let i=0;i<24;i++){
   const k=sat(n*1.19-hash(i)*.19),a=i*2.396,px=d.x+Math.cos(a)*rad*(.58+.9*k),py=d.y+Math.sin(a)*rad*.81-rad*k*.86;
   const size=rad*.16*Math.sin(k*Math.PI);
   if(i%4)glint(c,px,py,size,0,i%3?"#eafff6":"#ffe695");
   else bubble(c,px,py,size*.95,t,1-k,true);
  }
 }
}
function link(c,x,y,angle,size,index,alpha){
 c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=alpha;
 const a=size*.73,b=size*(index%2?.19:.42),lw=Math.max(1.2,size*.22);
 oval(c,0,0,a,b,"#230f32",lw*1.6);oval(c,0,0,a,b,index%2?"#8b629d":"#ab87b7",lw);
 oval(c,0,0,a,b,"#ffe2c4",lw*.48,0,3.29,5.82);c.restore();
}
function chainSeal(c,d,t,active){
 const r=d.r;if(r<1)return;
 c.save();c.translate(d.x,d.y);
 const haze=c.createRadialGradient(0,0,0,0,0,r);
 haze.addColorStop(0,"#805dba12");haze.addColorStop(.71,"#836ade20");haze.addColorStop(1,active?"#b69aff63":"#91aaff34");
 c.fillStyle=haze;c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
 const tint=active?"#ffeac2":"#d4d7ff",w=Math.max(1,r*.009);
 oval(c,0,0,r,r,tint,w);oval(c,0,0,r*.914,r*.914,"#ae94f5",w*.76);
 for(let i=0;i<12;i++){
  const a=TAU*i/12+t*.28;
  oval(c,0,0,r*.82,r*.82,rgba(gold,.6),w*.65,0,a,a+.41);
  const x=Math.cos(a)*r*.82,y=Math.sin(a)*r*.82;
  glint(c,x,y,r*(i%3?.031:.06),a,tint);
  const next=a+TAU*5/12;
  c.beginPath();c.moveTo(x,y);c.lineTo(Math.cos(next)*r*.82,Math.sin(next)*r*.82);c.strokeStyle=rgba(pearl,.14);c.lineWidth=.8;c.stroke();
 }
 const count=Math.max(48,Math.min(126,Math.floor(r*.38/2)*2)),sz=r*.96*TAU/count;
 for(let i=0;i<count;i++){
  const a=i*TAU/count-t*(active?.36:.13);
  link(c,r*.958*Math.cos(a),r*.958*Math.sin(a),a+Math.PI/2,sz*.94,i,active?1:.76);
 }
 c.restore();
}
export function drawBonds(c,d,t,amount=1,opacity=1){
 const r=Math.max(d.r,6);
 for(const side of [-1,1]){
  const tilt=side*.51,cs=Math.cos(tilt),sn=Math.sin(tilt);
  const rx=r*(1.55-.47*amount),ry=r*.31;
  for(let i=0;i<26;i++){
   if(i/26>amount)break;
   const a=i*TAU/26-Math.PI/2,x=rx*Math.cos(a),y=ry*Math.sin(a),tx=-rx*Math.sin(a),ty=ry*Math.cos(a);
   link(c,d.x+x*cs-y*sn,d.y+x*sn+y*cs,Math.atan2(tx*sn+ty*cs,tx*cs-ty*sn),r*.245,i,opacity*(Math.sin(a)<-.3?.38:1));
  }
 }
 if(amount>.88){
  halo(c,d.x,d.y,.35*r,violet,.83*opacity);
  glint(c,d.x,d.y,r*(.31+.044*Math.sin(t*3))*opacity,.15,"#ffebb0");
 }
}
export function drawChainChoice(c,d,t,selected,hover){
 const r=Math.max(d.r*1.24,15),col=selected?"#ffdfa1":hover?"#fbeaff":"#cdacff";
 c.save();
 oval(c,d.x,d.y,r,r,col,selected||hover?1.9:1);
 if(selected||hover){
  for(let i=0;i<4;i++){
   const a=t*1.2+i*TAU/4,rr=r+3;
   oval(c,d.x,d.y,rr,rr,col,2,0,a-.62,a);
   glint(c,d.x+Math.cos(a)*rr,d.y+Math.sin(a)*rr,5+Math.sin(t*5),a,col);
  }
 }
 if(selected){
  c.translate(d.x,d.y-r-15);
  c.fillStyle=col;c.beginPath();c.arc(0,0,10,0,TAU);c.fill();
  c.strokeStyle="#291239";c.lineWidth=2.4;c.lineCap="round";
  c.beginPath();c.moveTo(-4,0);c.lineTo(-1,3);c.lineTo(5,-4);c.stroke();
 }
 c.restore();
}
function unbind(c,points,t){
 c.save();
 const burst=Math.sin(Math.PI*phase(.025,.43,t)),out=phase(.08,.99,t);
 for(const d of points){
  const r=Math.max(d.r,9);
  halo(c,d.x,d.y,2.4*r,"201,139,255",burst*.72);
  glint(c,d.x,d.y,1.26*r*burst,.08,"#fff4d9");
  oval(c,d.x,d.y,r*(.58+1.67*out),r*(.58+1.67*out),rgba(gold,.84*(1-out)),2);
  for(const side of [-1,1]){
   for(let i=0;i<26;i++){
    const theta=i*TAU/26-Math.PI/2,cs=Math.cos(theta),sn=Math.sin(theta);
    const n=hash(i+side*53),k=sat((t-.05-n*.14)/(.56+.36*n));
    if(k===1)continue;
    const fling=1-(1-k)**2,scale=1+.8*fling,tilt=side*.51;
    const x=r*(1.08*cs*scale+Math.sign(cs)*fling*(.5+n));
    const y=r*(.31*sn*scale+(n-.55)*1.3*fling);
    const dx=d.x+x*Math.cos(tilt)-y*Math.sin(tilt);
    const dy=d.y+y*Math.cos(tilt)+x*Math.sin(tilt)+r*(1.55*k*k-.8*k);
    const angle=Math.atan2(.31*cs,-1.08*sn)+tilt+side*k*(3+6*n);
    link(c,dx,dy,angle,r*.25*(1-k*.42),i,(1-k)*(sn<-.3?.48:1));
    if(i%2===0)glint(c,dx,dy,r*.29*Math.sin(Math.PI*k),theta+k,i%4?"#ffeabc":"#fbddff");
   }
  }
 }
 c.restore();
}
// The simple drawing. It was made for a lock at .86 s; the chains now lock at powers.bind.impact.
function bind(c,points,since){
 const lock=powers.bind.impact/1000,t=since<lock?since*.86/lock:.86+since-lock;
 if(points.length<2)return;
 const [,d,...hits]=points,fade=1-phase(1.38,2.31,t),rise=phase(0,.37,t);
 c.save();c.globalAlpha=rise*fade;
 chainSeal(c,{...d,r:d.r*(.79+.21*rise)},t,true);
 c.restore();
 for(let i=0;i<hits.length;i++){
  const target=hits[i],r=target.r,angle=Math.atan2(target.y-d.y,target.x-d.x);
  const pull=phase(.14,.80,t),snare=phase(.51,.91,t);
  for(const sign of [-1,1]){
   const a=angle+sign*.82,ox=d.x+d.r*.94*Math.cos(a),oy=d.y+d.r*.94*Math.sin(a);
   const dx=target.x-ox,dy=target.y-oy,len=Math.hypot(dx,dy);
   if(len<2)continue;
   const count=Math.max(4,Math.min(65,Math.round(len/Math.max(r*.31,6))));
   const retreat=phase(.87,1.39,t);
   for(let j=0;j<=count;j++){
    const u=j/count;if(u>pull||u<retreat)continue;
    const bend=Math.sin(Math.PI*u)*r*.56*sign,theta=Math.atan2(dy,dx)+Math.atan2(Math.PI*r*.56*sign*Math.cos(Math.PI*u),len);
    link(c,ox+dx*u-dy/len*bend,oy+dy*u+dx/len*bend,theta,len/count*.96,j,fade);
   }
  }
  if(snare>0)drawBonds(c,target,t,snare,fade);
  const burst=Math.sin(phase(.74,1.19,t)*Math.PI);
  halo(c,target.x,target.y,r*1.91,"184,153,254",burst*.7);
  glint(c,target.x,target.y,r*burst,.22,"#fff7da");
 }
}
export function drawAim(c,kind,points,t,valid=true,distance){
 if(points.length<2)return;
 const [s,d,...hits]=points;
 const col=!valid?"#ff95aa":kind==="heal"?"#aaffdf":kind==="bind"?"#c9ceff":"#ecc7ff";
 c.save();
 if(kind==="laser"){
  const start=d.start,dx=d.x-start.x,dy=d.y-start.y,n=Math.hypot(dx,dy);
  c.save();c.translate(start.x,start.y);c.rotate(Math.atan2(dy,dx));
  const g=c.createLinearGradient(0,-d.r,0,d.r);
  g.addColorStop(0,"#b059ff61");g.addColorStop(.43,"#c28cff1c");g.addColorStop(.5,"#f8eaff63");g.addColorStop(.56,"#c28cff21");g.addColorStop(1,"#b059ff61");
  c.fillStyle=g;c.fillRect(0,-d.r,n,d.r*2);c.strokeStyle=col;c.lineWidth=1.36;c.strokeRect(0,-d.r,n,d.r*2);
  for(let i=0;i<10;i++){
   const u=fraction(t*.33+i/10),x=u*n,size=Math.min(d.r*.32,9);
   c.globalAlpha=.72*Math.sin(Math.PI*u);c.beginPath();c.moveTo(x-size,-size);c.lineTo(x,0);c.lineTo(x-size,size);c.stroke();
  }
  c.restore();
 }else{
  c.beginPath();c.setLineDash([3,8]);c.lineDashOffset=-t*33;c.strokeStyle=col;c.lineWidth=1.6;c.moveTo(s.x,s.y);c.lineTo(d.x,d.y);c.stroke();c.setLineDash([]);
  if(kind==="bind"){
   if(valid)chainSeal(c,d,t,false);
   else{oval(c,d.x,d.y,d.r,d.r,col,1.9);c.fillStyle="#cf315820";c.fill();}
   glint(c,d.x,d.y,11,.16,col);
  }else bubble(c,d.x,d.y,Math.max(14,d.r*1.17),t,.7);
 }
 for(const hit of hits){
  const r=hit.r*1.12+3;
  oval(c,hit.x,hit.y,r,r,"#fff5b4",1.9);
  for(let i=0;i<4;i++){const a=i*TAU/4+t*.6;glint(c,hit.x+Math.cos(a)*r,hit.y+Math.sin(a)*r,5,a,"#fff0ad");}
 }
 const status=kind==="laser"?"100 × 15 ft":kind==="bind"?"20 ft radius":(valid?"Heal":"Choose a creature");
 const label=valid?status+(kind==="heal"?"":"  ·  "+hits.length+" caught"):distance>60?"Out of range":kind==="bind"?"Outside the field":status;
 const mx=kind==="laser"?lerp(s.x,d.x,.29):d.x,my=kind==="laser"?lerp(s.y,d.y,.29)-d.r-18:d.y-Math.max(d.r,12)-17;
 c.font="600 12px system-ui, sans-serif";c.textAlign="center";c.textBaseline="middle";
 const width=c.measureText(label).width+18,px=Math.max(width/2+2,Math.min((globalThis.innerWidth||c.canvas.width)-width/2-2,mx)),py=Math.max(16,my);
 c.fillStyle="#110b24e8";c.fillRect(px-width/2,py-12,width,24);c.fillStyle=col;c.fillText(label,px,py);
 c.restore();
}
const effect = {wake,laser,heal,bind,unbind};
export function playFX(kind,getPoints,base,elapsedMs=0,mute=false){
 if(!Object.hasOwn(effect,kind)||elapsedMs>=lengths[kind]*1000)return;
 preloadFX(base);const since=performance.now()-Math.max(0,elapsedMs);if(!mute&&loud(kind)>0)void sound(url(base,"sounds/"+clips[kind]),Math.max(0,elapsedMs),.68*loud(kind));
 const layer=document.createElement("canvas");layer.setAttribute("aria-hidden","true");layer.style.cssText="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:"+(kind==="wake"?2147483600:85);
 document.body.append(layer);const c=layer.getContext("2d");let id,closed=false;
 const stop=()=>{closed=true;cancelAnimationFrame(id);layer.remove();};
 function draw(now){
  if(closed)return;
  const t=(now-since)/1000;
  if(t>=lengths[kind]){stop();return;}
  const w=innerWidth,h=innerHeight,ratio=Math.min(1.5,devicePixelRatio||1);
  if(layer.width!==Math.round(w*ratio)||layer.height!==Math.round(h*ratio)){layer.width=Math.round(w*ratio);layer.height=Math.round(h*ratio);}
  c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
  effect[kind](c,getPoints?.()??[],t,w,h,base);
  id=requestAnimationFrame(draw);
 }
 draw(performance.now());return stop;
}
/** A place where Nova could arrive. p: {x,y,w,h} on the screen */
export function drawArrival(c,p,time,free,chosen){
 if(!p||![p.x,p.y,p.w,p.h].every(Number.isFinite))return;
 const w=p.w*.92,h=p.h*.92,r=Math.min(w,h)/2,beat=.5+.5*Math.sin(time*2.6);
 c.save();c.translate(p.x,p.y);
 const col=free?"168,120,255":"150,140,170";
 c.beginPath();c.roundRect(-w/2,-h/2,w,h,r*.22);
 const g=c.createRadialGradient(0,0,0,0,0,r*1.3);
 if(free&&chosen){g.addColorStop(0,"rgba(12,5,34,.86)");g.addColorStop(.55,"rgba(70,30,150,.62)");g.addColorStop(1,"rgba(200,150,255,.42)");}
 else{g.addColorStop(0,`rgba(${col},${free?.10:.03})`);g.addColorStop(1,`rgba(${col},${free?.24+.12*beat:.08})`);}
 c.fillStyle=g;c.fill();
 c.lineWidth=chosen?2.6:1.5;c.strokeStyle=free?(chosen?"#f3e6ff":`rgba(196,160,255,${.55+.35*beat})`):"rgba(170,160,190,.35)";
 if(free){c.shadowBlur=chosen?16:7;c.shadowColor="#9a5cff";}c.stroke();c.shadowBlur=0;
 if(!free){c.strokeStyle=chosen?"#ff879f":"rgba(170,160,190,.45)";c.lineWidth=chosen?2.6:1.5;c.beginPath();c.moveTo(-r*.28,-r*.28);c.lineTo(r*.28,r*.28);c.moveTo(r*.28,-r*.28);c.lineTo(-r*.28,r*.28);c.stroke();}
 else if(chosen){                                                    // a small portal turning
  c.globalCompositeOperation="lighter";
  for(let k=0;k<3;k++){c.save();c.rotate(time*(1.1+.5*k)*(k&1?-1:1));c.scale(1,.86);c.beginPath();c.arc(0,0,r*(.38+.17*k),k,k+3.9);c.lineWidth=2.4-.5*k;c.strokeStyle=["#ffd9f6","#c07bff","#6f7bff"][k];c.stroke();c.restore();}
  for(let i=0;i<9;i++){const u=(time*.55+i/9)%1,a=i*2.4+time*.7+u*2.2,d=r*.92*(1-u),q=1.1+1.7*(1-u);c.globalAlpha=Math.sin(Math.PI*u);c.fillStyle=i%3?"#e9d8ff":"#ff9de0";c.beginPath();c.arc(Math.cos(a)*d,Math.sin(a)*d,q,0,Math.PI*2);c.fill();}
 }else{const q=r*(.10+.03*beat);c.fillStyle=`rgba(236,220,255,${.55+.4*beat})`;c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,d=i&1?q*.35:q*1.6;c.lineTo(Math.cos(a)*d,Math.sin(a)*d);}c.fill();}
 c.restore();
}
