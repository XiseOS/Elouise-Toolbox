// "Are you willing?" What a player sees when Nova wants to take their character through space: a gilded gate opens on their screen onto a
// small galaxy, she leaps out of it, and their character floats beside her in a bubble of starlight that keeps being tugged toward the way.
// Yes: both dive in, and the view flies through after them. No: she sets the bubble down and hops home alone.
import {createPerformance,samplePerformance} from "./reactions.mjs";
import {dismissal,readArt} from "./ui.mjs";
const W=1200,H=880,HUB={x:600,y:318,r:182},GROUND=546,DEN={x:366,y:GROUND},NEST={x:846,y:384},OPEN=1.5,LAND=1.02,YES=1.72,NO=1.85;
const TAU=Math.PI*2,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lin=(a,b,t)=>clamp((t-a)/(b-a)),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x);},mix=(a,b,k)=>a+(b-a)*k;
const back=x=>{const c=1.9;return 1+(c+1)*(x-1)**3+c*(x-1)**2;},rnd=i=>{const x=Math.sin(i*127.1+3.3)*43758.5453;return x-Math.floor(x);},frac=x=>x-Math.floor(x);
export const WORDS=["You feel a force attempt to pull you through space,","are you willing?"];
const VERT=`#version 300 es
in vec2 p;out vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}`;
// the galaxy | uOpen: how far it is open, uMood: -1 sad to 1 glad, uSpin: how far it has turned, uGulp: it swallows, uAt: its middle and size in the picture
const FRAG=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec4 uView;uniform vec3 uAt;uniform float uT,uOpen,uMood,uSpin,uGulp;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){return n(p)*.52+n(p*2.1+7.)*.28+n(p*4.3+3.)*.20;}
float star(vec2 p,float cell,float keep){vec2 q=p*cell,i=floor(q);float k=h(i);if(k<keep)return 0.;vec2 f=fract(q)-.5-.5*(vec2(h(i+3.1),h(i+8.7))-.5);float d=length(f),tw=.55+.45*sin(uT*(2.+4.*h(i+1.7))+k*40.);
 return tw*(exp(-d*d*150.)+.55*exp(-abs(f.x)*34.-abs(f.y)*5.)*step(.6,h(i+5.))+.55*exp(-abs(f.y)*34.-abs(f.x)*5.)*step(.6,h(i+5.)));}
void main(){
 vec2 q=uView.xy+(v*vec2(1.,-1.)*.5+.5)*uView.zw-uAt.xy;q/=uAt.z*max(uOpen,.001);q.y*=1.04;float r=length(q);if(r>2.4){o=vec4(0.);return;}float a=atan(q.y,q.x),lr=log(max(r,.02));
 float glad=max(uMood,0.),sad=max(-uMood,0.);
 vec3 deep=vec3(.045,.020,.130),violet=mix(vec3(.36,.16,.86),vec3(.20,.25,.62),sad),pink=mix(vec3(.93,.42,.92),vec3(.42,.52,.86),sad),cream=mix(vec3(1.,.90,.80),vec3(.80,.88,1.),sad),blue=vec3(.30,.55,1.);
 pink=mix(pink,vec3(1.,.50,.72),glad*.5);
 float tw=a+lr*1.55-uSpin;vec2 dir=vec2(cos(tw),sin(tw));
 float arms=.5+.5*cos(tw*2.+.7*sin(uT*.4)),arms3=.5+.5*cos(tw*5.+1.3);
 float edge=1.+.035*sin(a*3.-uT*1.1)+.028*sin(a*5.+uT*.8)+.05*(fbm(dir*2.2+3.)-.5);
 vec3 c=vec3(0.);float al=0.;
 // the arms outside, thrown out like a skirt of stars
 float out_=smoothstep(edge-.04,edge+.03,r),far=exp(-(r-1.)*mix(3.6,2.7,glad));
 float cloud=fbm(dir*3.1+vec2(lr*2.6,uT*.08)),v1=pow(arms,1.4)*far*(.40+1.05*cloud);
 float lo=smoothstep(.16,.24,v1),mi=smoothstep(.34,.41,v1),hi=smoothstep(.56,.62,v1);
 vec3 dust=mix(mix(violet*.62,violet,mi),pink,hi);
 float da=(lo*.36+mi*.22+hi*.24)*smoothstep(2.35,1.35,r);c=dust*da;al=da;
 float mist=exp(-max(r-edge,0.)*4.2)*.42*out_;c+=mix(violet,pink,.35)*mist;al=max(al,mist*.75);
 float s=star(dir*r*1.0+vec2(4.),7.,.80)*far*1.5*out_;c+=mix(cream,pink,.3)*s;al=max(al,s*.8);
 // the way through: walls that run away into the depth, in flat tones
 float in_=1.-smoothstep(edge-.012,edge+.012,r);
 if(in_>0.){float z=-lr*1.25+uT*(.34+.30*glad+1.8*uGulp);
  float w=fbm(dir*2.4+vec2(z*1.7,-z*1.1)),w2=fbm(dir*4.6+vec2(-z*2.3,z*1.9)+9.),band=w*.62+w2*.22+arms*.34;
  float t1=smoothstep(.44,.48,band),t2=smoothstep(.60,.635,band),t3=smoothstep(.76,.785,band);
  float depth=smoothstep(.02,.95,r);vec3 k=mix(deep,violet*.42,t1);k=mix(k,mix(violet,blue,.25*arms3),t2);k=mix(k,pink,t3*.92);k*=mix(.35,1.08,depth);
  k+=mix(violet,pink,.5)*pow(depth,5.)*.55;                                       // the rim lights the walls
  k+=cream*star(vec2(tw*1.6,z*1.9),3.2,.72)*.85*smoothstep(.08,.4,r);
  float glow=exp(-r*r*mix(19.,9.,glad)-r*2.)*(1.+.12*sin(uT*2.3));k+=mix(cream,pink,.18)*glow*mix(1.15,.45,sad);   // the other side
  float ray=pow(.5+.5*cos(a*8.+uT*.5),14.)*exp(-r*5.)*.55;k+=cream*ray*(1.-sad);
  c=mix(c,k,in_);al=mix(al,1.,in_);}
 // its rim: two strokes of light that chase each other
 float d=abs(r-edge),w=.012+.026*pow(.5+.5*sin(a*2.-uT*1.7),2.)+.010*glad,line=smoothstep(w,w*.35,d),halo=exp(-d*13.)*.62;
 float d2=abs(r-edge-.055-.03*sin(a*2.+uT)),l2=smoothstep(.010,.002,d2)*smoothstep(.35,.9,.5+.5*sin(a*2.+uT*1.3));
 c+=pink*halo+mix(pink,cream,.55)*l2*.8;c=mix(c,cream*1.05,line);al=max(al,max(line,max(halo,l2*.8)));
 float fade=smoothstep(0.,.10,uOpen);o=vec4(min(c,vec3(1.)),clamp(max(al,max(c.r,max(c.g,c.b))*.55),0.,1.))*fade;}`;
// a bank of cloud, billowing slowly, in flat tones and lit from above by the galaxy | uPuff: x, y, radius
const FLUFF=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec4 uView;uniform vec3 uPuff[14];uniform float uT,uMood,uBack,uShow;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float billow(vec2 p){return abs(n(p)-.5)*1.1+abs(n(p*2.1+5.)-.5)*.62+abs(n(p*4.2+9.)-.5)*.34;}
void main(){vec2 p=uView.xy+(v*vec2(1.,-1.)*.5+.5)*uView.zw;float slow=uT*.10+uBack*7.;
 vec2 q=p+vec2(n(p*.011+slow)-.5,n(p*.012-slow+4.)-.5)*34.;float puff=billow(p*.0155+vec2(slow*.35,-slow*.2));q.y+=(puff-.42)*20.;q.x+=(billow(p*.017+20.)-.42)*16.;
 float best=-1e3,sum=0.;vec2 nn=vec2(0.);
 for(int i=0;i<14;i++){vec3 c=uPuff[i];if(c.z<1.)continue;vec2 e=(q-c.xy)/c.z;float d=(1.-length(e))*c.z;best=max(best,d);float w=exp(clamp(d,-60.,60.)*.13);sum+=w;nn+=e*w;}
 nn/=max(sum,1e-6);float low=smoothstep(646.8,576.4,p.y+(puff-.4)*46.),edge=smoothstep(-1.2,1.2,best)*low;if(edge<=.002){o=vec4(0.);return;}
 float light=.50-.62*nn.y-.10*nn.x+(puff-.42)*-.34+.20*smoothstep(0.,26.,-best+26.)*step(nn.y,0.)-(p.y-545.6)*.0032;
 float sad=max(-uMood,0.),glad=max(uMood,0.);
 vec3 k0=mix(vec3(.17,.085,.43),vec3(.12,.13,.40),sad),k1=mix(vec3(.36,.20,.74),vec3(.25,.29,.64),sad),k2=mix(vec3(.58,.39,.94),vec3(.42,.50,.86),sad),k3=mix(vec3(.84,.68,1.),vec3(.68,.78,1.),sad),k4=mix(vec3(1.,.92,1.),vec3(.90,.95,1.),sad);
 k3=mix(k3,vec3(1.,.70,.90),glad*.45);
 vec3 c=k0;c=mix(c,k1,smoothstep(.20,.25,light));c=mix(c,k2,smoothstep(.47,.52,light));c=mix(c,k3,smoothstep(.76,.80,light)*(1.-uBack*.75));c=mix(c,k4,smoothstep(1.00,1.035,light)*(1.-uBack));
 c=mix(c,k0*1.1,uBack*.38);float rim=smoothstep(7.,0.,best)*step(nn.y,.15);c=mix(c,mix(k4,vec3(1.,.72,.95),.4),rim*.55*(1.-uBack*.4));
 float s=h(floor(p/19.)+3.),tw=.5+.5*sin(uT*3.+s*50.);vec2 f=fract(p/19.)-.5;c+=vec3(1.,.93,1.)*step(.965,s)*exp(-dot(f,f)*110.)*tw;
 float a=edge*uShow;o=vec4(c*a,a);}`;
/** The galaxy in a canvas of its own, as large as the window; null where the graphics card will not have it. view: what the window shows, in the units of the picture */
function galaxy(){
 const el=document.createElement("canvas"),g=el.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:"low-power"});if(!g)return null;
 const drop=()=>g.getExtension("WEBGL_lose_context")?.loseContext(),shader=(type,src)=>{const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s);return s;};
 const make=(src,names)=>{const p=g.createProgram();g.attachShader(p,shader(g.VERTEX_SHADER,VERT));g.attachShader(p,shader(g.FRAGMENT_SHADER,src));g.bindAttribLocation(p,0,"p");g.linkProgram(p);
  if(!g.getProgramParameter(p,g.LINK_STATUS)){console.warn("Nova invitation",g.getProgramInfoLog(p)||g.getAttachedShaders(p).map(s=>g.getShaderInfoLog(s)).join(" "));return null;}return {p,u:Object.fromEntries(names.map(n=>[n,g.getUniformLocation(p,n)]))};};
 const hole=make(FRAG,["uView","uAt","uT","uOpen","uMood","uSpin","uGulp"]),fluff=hole&&make(FLUFF,["uView","uPuff[0]","uT","uMood","uBack","uShow"]);if(!fluff){drop();return null;}
 g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);g.clearColor(0,0,0,0);
 const flat=new Float32Array(42),TOP=400,DEEP=270,LEFT=20,WIDE=1160;
 return {el,lost:()=>g.isContextLost(),end:drop,
  size(w,h){if(el.width!==w||el.height!==h){el.width=w;el.height=h;}},
  /** A bank of cloud, painted into c at once. density: pixels for one unit */
  cloud(c,puffs,s,density){if(g.isContextLost())return false;const w=Math.min(el.width,Math.ceil(WIDE*density)),h=Math.min(el.height,Math.ceil(DEEP*density));flat.fill(0);puffs.forEach((q,i)=>flat.set(q,i*3));
   g.viewport(0,0,w,h);g.enable(g.SCISSOR_TEST);g.scissor(0,0,w,h);g.useProgram(fluff.p);const u=fluff.u;g.uniform4f(u.uView,LEFT,TOP,WIDE,DEEP);g.uniform3fv(u["uPuff[0]"],flat);g.uniform1f(u.uT,s.t);g.uniform1f(u.uMood,s.mood);g.uniform1f(u.uBack,s.back);g.uniform1f(u.uShow,s.show);
   g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLES,0,3);g.disable(g.SCISSOR_TEST);c.drawImage(el,0,el.height-h,w,h,LEFT,TOP,WIDE,DEEP);return true;},
  draw(s){if(g.isContextLost())return false;g.viewport(0,0,el.width,el.height);g.useProgram(hole.p);const u=hole.u,v=s.view;g.uniform4f(u.uView,v.x,v.y,v.w,v.h);g.uniform3f(u.uAt,HUB.x+s.px*.35,HUB.y+s.py*.35,HUB.r*s.zoom);
   for(const [n,x] of [["uT",s.t],["uOpen",s.open],["uMood",s.mood],["uSpin",s.spin],["uGulp",s.gulp]])g.uniform1f(u[n],x);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLES,0,3);return true;}};
}
// ---- small brushes
function glow(c,x,y,r,rgb,a){if(r<.2||a<=.004)return;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${rgb},${Math.min(1,a)})`);g.addColorStop(.35,`rgba(${rgb},${Math.min(1,a)*.42})`);g.addColorStop(1,`rgba(${rgb},0)`);c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);}
function spark(c,x,y,r,col,turn=0){if(r<.35)return;c.save();c.translate(x,y);c.rotate(turn);c.fillStyle=col;c.beginPath();for(let i=0;i<4;i++){const a=i*Math.PI/2,b=a+Math.PI/4;c[i?"lineTo":"moveTo"](Math.cos(a)*r,Math.sin(a)*r);c.quadraticCurveTo(Math.cos(a)*r*.2,Math.sin(a)*r*.2,Math.cos(b)*r*.17,Math.sin(b)*r*.17);c.quadraticCurveTo(Math.cos(a+Math.PI/2)*r*.2,Math.sin(a+Math.PI/2)*r*.2,Math.cos(a+Math.PI/2)*r,Math.sin(a+Math.PI/2)*r);}c.fill();c.restore();}
function heart(c,x,y,s,col,turn=0){if(s<.6)return;c.save();c.translate(x,y);c.rotate(turn);c.beginPath();c.moveTo(0,s);c.bezierCurveTo(-s*1.75,-s*.15,-s*.75,-s*1.4,0,-s*.38);c.bezierCurveTo(s*.75,-s*1.4,s*1.75,-s*.15,0,s);c.fillStyle=col;c.fill();c.fillStyle="rgba(255,255,255,.75)";c.beginPath();c.ellipse(-s*.42,-s*.42,s*.17,s*.26,.6,0,TAU);c.fill();c.restore();}
// where the cloud swells: x from the middle, y from the ground, radius
const BANK=[[-404,44,40],[-352,22,60],[-286,2,74],[-214,16,66],[-140,24,64],[-66,30,60],[8,32,58],[82,30,60],[156,20,66],[232,2,76],[304,18,64],[366,36,50],[414,50,34]],REAR=[[-440,16,48],[-372,-16,70],[-290,-6,66],[-196,10,58],[-96,20,54],[4,22,52],[104,18,56],[204,4,64],[300,-20,74],[384,-6,62],[446,20,42]];
/** One bank, by the graphics card or, without it, in plain circles. k: how far it has gathered */
function bank(c,sky,puffs,{t,mood,k,back,y,show,density}){
 if(show<=.004||k<=.01)return;const at=puffs.map(([x,dy,r],i)=>[HUB.x+x*mix(.35,1,k)+Math.sin(t*.5+i*1.7)*6,y+dy*k+Math.sin(t*.9+i*2.3)*3*k,Math.max(0,r*k*(1+.03*Math.sin(t*.8+i*1.3)))]);
 if(sky?.cloud(c,at,{t,mood,back,show},density))return;
 c.save();c.globalAlpha=show;for(const [col,up,q] of back?[["#3d2690",0,1],["#5a3bb4",.14,.86]]:[["#5a3bb4",0,1],["#8f68e2",.14,.88],["#cfb0ff",.30,.66]]){c.fillStyle=col;c.beginPath();for(const [x,yy,r] of at){c.moveTo(x+r*q,yy-up*r);c.arc(x,yy-up*r,r*q,0,TAU);}c.fill();}c.restore();
}
const cell=(i)=>[i%3*512,Math.floor(i/3)*512];
/** Nova at her feet | sheet, frame: her pose, h: height of the whole cell, foot: where the ground is in the cell, sway: how far her head and tail lean, in units */
let bent=null;
function nova(c,img,frame,x,y,h,foot,{turn=0,sx=1,sy=1,alpha=1,dy=0,flip=1,sway=0}={}){if(alpha<=.004)return;const [u,v]=cell(frame),k=h/512;c.save();c.globalAlpha*=alpha;c.translate(x,y+dy);c.rotate(turn);c.scale(sx*flip,sy);
 if(!sway)c.drawImage(img,u,v,512,512,-256*k,-foot*k,512*k,512*k);
 else{const Q=640,edge=(Q-512)/2;bent??=document.createElement("canvas");if(bent.width!==Q){bent.width=Q;bent.height=512;}const b=bent.getContext("2d");b.clearRect(0,0,Q,512);
  for(let y=0;y<512;y+=4)b.drawImage(img,u,v+y,512,4,edge+sway/k*Math.max(0,(foot-y-2)/foot)**1.7,y,512,4);c.drawImage(bent,-(256+edge)*k,-foot*k,Q*k,512*k);}
 c.restore();}
// ---- the gate
const sheen=(c,R,stops)=>{const g=c.createLinearGradient(-R*.8,-R,R*.8,R);stops.forEach((q,i)=>g.addColorStop(i/(stops.length-1),q));return g;};
/** A slender crescent of bevelled metal round the gate, with a star set in its middle | at: its middle, len: how far it reaches, both in radians */
function crescent(c,R,at,len,thick){
 const N=48,P=(r,a)=>[Math.cos(a)*r,Math.sin(a)*r],w=u=>Math.sin(Math.PI*u)**1.25,band=(p,q)=>{c.beginPath();for(let i=0;i<=N;i++){const u=i/N;c.lineTo(...P(R+thick*p*w(u),at+(u-.5)*len));}for(let i=N;i>=0;i--){const u=i/N;c.lineTo(...P(R+thick*q*w(u),at+(u-.5)*len));}c.closePath();};
 band(.62,-.62);c.lineJoin="round";c.strokeStyle="rgba(24,8,52,.9)";c.lineWidth=5;c.stroke();c.fillStyle=sheen(c,R,["#6d4a92","#3a2263","#241245","#54336f","#2a154f"]);c.fill();
 band(.62,.14);c.fillStyle=sheen(c,R,["#fff4e6","#d9b0b8","#8a649f","#e7c0b6","#fff0de","#a57ba6"]);c.fill();
 band(-.34,-.62);c.fillStyle=sheen(c,R,["#c79ac0","#6f4a94","#f0c9b4","#7d5599","#e5b7b4"]);c.fill();
 band(.12,.03);c.fillStyle="rgba(255,150,245,.8)";c.fill();
 const [x,y]=P(R,at);glow(c,x,y,52,"226,120,255",.75);spark(c,x,y,33,"rgba(30,10,62,.9)",at);spark(c,x,y,29,"#efb2ff",at);spark(c,x,y,17,"#fff",at);
}
function gate(c,s){
 const {t,gateIn:k,mood}=s;if(k<=.01)return;const R=HUB.r+36,turn=(1-k)*2.4,sad=Math.max(0,-mood);
 c.save();c.translate(HUB.x,HUB.y);c.scale(mix(.4,1,k)*s.gateOut,mix(.4,1,k)*s.gateOut);c.globalAlpha*=clamp(k*1.4)*clamp(s.gateOut*1.5);
 c.save();c.globalAlpha*=.55;c.strokeStyle="#d7a5ff";c.lineWidth=1.3;for(const [q,dash,w] of [[R+25,[2,11],-.05],[R,[],0]]){c.save();c.rotate(s.spin*w*2+turn);c.setLineDash(dash);c.beginPath();c.arc(0,0,q,0,TAU);c.stroke();c.restore();}c.restore();
 for(let i=0;i<3;i++)crescent(c,R,-Math.PI/2+i*TAU/3+s.spin*.16-turn*(i%2?-1:1),1.86,25);
 for(let i=0;i<3;i++){const a=-Math.PI/2+TAU/6+i*TAU/3+s.spin*.16+turn,x=Math.cos(a)*R,y=Math.sin(a)*R,z=12+3*Math.sin(t*2.4+i*2);glow(c,x,y,44,"235,160,255",.6);spark(c,x,y,z+4,"#3a1a66",a);spark(c,x,y,z,"#fff3e2",a);}
 // a little planet and a moon keep their rounds outside it
 const at=(a,q)=>[Math.cos(a)*q,Math.sin(a)*q*.98],[mx,my]=at(-.9-t*.16,R+58),[px,py]=at(2.6-t*.10,R+66);
 c.fillStyle="#1c0c3a";c.beginPath();c.arc(px,py,18.5,0,TAU);c.fill();const g=c.createLinearGradient(px-14,py-14,px+14,py+14);g.addColorStop(0,sad>.4?"#cfe0ff":"#ffd0ea");g.addColorStop(.42,sad>.4?"#7f9bf0":"#e07fd8");g.addColorStop(.44,sad>.4?"#5468c8":"#9a4fd0");g.addColorStop(1,"#3b2288");c.fillStyle=g;c.beginPath();c.arc(px,py,16,0,TAU);c.fill();c.strokeStyle="#ffe7c6";c.lineWidth=3;c.beginPath();c.ellipse(px,py,29,8,-.42,-.28,Math.PI+.28);c.stroke();
 glow(c,mx,my,38,"255,226,170",.5);c.fillStyle="#fff0cd";c.beginPath();c.arc(mx,my,14,Math.PI*.28,Math.PI*1.42);c.quadraticCurveTo(mx-3,my+1,mx+Math.cos(Math.PI*.28)*14,my+Math.sin(Math.PI*.28)*14);c.fill();
 c.restore();
}
/** Where she is on a leap between two places, 0 to 1: gathered, thrown, and down with her weight */
const leapAt=(a,b,u,high)=>[mix(a[0],b[0],u),mix(a[1],b[1],u)-Math.sin(Math.PI*u)*high];
/** Everything in front of the galaxy. s: {t, mood, open, yes, no: seconds since the answer or -1, still, zoom: the flight through, px, py: how far the nearest things lean after the mouse} */
export function paintInvitation(c,art,guest,s,sky){
 const {t,sample,yes,no,density}=s,glad=Math.max(0,s.mood),sad=Math.max(0,-s.mood),k=clamp(back(lin(.18,.95,t)),0,1.06),leave=yes>=0?ph(.62,1.02,yes):no>=0?ph(1.35,1.75,no):0,cloud=k*(1-leave),still=s.still;
 const banks={t,mood:s.mood,k:k*(1-.18*leave*(no>=0)),show:1-leave,density};
 // things nearer to the eye lean further, and rush past sooner
 const layer=(near,draw,rush=near)=>{const z=1+(s.zoom-1)*rush;c.save();c.translate(HUB.x+s.px*near,HUB.y+s.py*near);c.scale(z,z);c.translate(-HUB.x,-HUB.y);draw();c.restore();};
 // far stars, all over the window
 layer(.12,()=>{for(let i=0;i<54;i++){const x=s.view.x+rnd(i+200)*s.view.w,y=s.view.y+rnd(i+320)*s.view.h,z=(1.6+4.4*rnd(i+90)**2)*(.55+.45*Math.sin(t*(1+rnd(i))+i*2))*clamp(t*1.6-rnd(i))*(1-leave);spark(c,x,y,z,i%5?"rgba(226,208,255,.75)":"rgba(255,226,176,.85)",i);}
  if(!still){const u=frac(t/5.3)*5.3,n=Math.floor(t/5.3);if(u<.7&&t>2&&yes<0&&no<0){const x0=s.view.x+(.12+.5*rnd(n+7))*s.view.w,y0=s.view.y+(.05+.2*rnd(n+3))*s.view.h,x=x0+u*560,y=y0+u*215,a=Math.sin(Math.PI*u/.7),g=c.createLinearGradient(x,y,x-150,y-58);g.addColorStop(0,`rgba(255,246,255,${.9*a})`);g.addColorStop(1,"rgba(200,140,255,0)");c.strokeStyle=g;c.lineWidth=3;c.lineCap="round";c.beginPath();c.moveTo(x,y);c.lineTo(x-150,y-58);c.stroke();spark(c,x,y,9*a,"#fff");}}});
 layer(.35,()=>gate(c,s),1);
 // a tug every few seconds; eager when it is welcome
 const beat=frac((t-1.9)/2.9),tug=t<1.9||yes>=0||no>=0||still?0:(Math.exp(-(((beat-.40)/.09)**2))-.30*Math.exp(-(((beat-.62)/.08)**2)))*(1-.9*sad)*(1+.35*glad),float=Math.sin(t*1.45)*9,arrive=back(lin(1.05,1.8,t));
 const pull=yes>=0?ph(.12,.86,yes)**1.7:0,drop=no>=0?ph(.10,.62,no):0,ang=pull*3.4,rest=GROUND-52;
 const nx=NEST.x-36*tug-22*glad+26*sad,ny=NEST.y+float-12*tug+22*sad-16*glad-(1-arrive)*190,dx=nx-HUB.x,dy=ny-HUB.y,q=1-pull,bx=HUB.x+(dx*Math.cos(ang)+dy*Math.sin(ang))*q,by=HUB.y+(-dx*Math.sin(ang)+dy*Math.cos(ang))*q+drop*(rest-ny),size=114*clamp(arrive,0,1.1)*mix(1,.05,pull);
 layer(.8,()=>{c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,GROUND+10,480,sad>.3?"70,90,190":"150,70,230",.34*cloud);c.restore();bank(c,sky,REAR,{...banks,back:1,y:GROUND+22});});
 layer(1,()=>{
  // the ribbon of starlight between them, and a pulse that runs along it with every tug
  if(arrive>.3&&yes<0&&no<.15){const from=[DEN.x+66,GROUND-150],to=[bx-size*.93,by+6],amp=70+14*Math.sin(t*1.2)+30*tug,on=ph(1.45,2.1,t)*(1-.72*sad),N=40,ends=u=>Math.sin(Math.PI*clamp(u))**.5;
   const P=u=>{const v=1-u;return [v*v*v*from[0]+3*v*v*u*(from[0]+100)+3*v*u*u*(to[0]-90)+u*u*u*to[0],v*v*v*from[1]+3*v*v*u*(from[1]-amp)+3*v*u*u*(to[1]-amp*.5)+u*u*u*to[1]+Math.sin(u*6.5-t*3)*7*ends(u)];};
   c.save();c.globalCompositeOperation="screen";c.lineCap="round";const run=1-clamp((beat-.18)/.34);
   for(const [w,col,a] of [[36,"#6f30ff",.30],[17,"#d368ff",.42],[7,"#ffb4ee",.7],[3,"#fffafe",1]]){const L=[],R2=[];
    for(let i=0;i<=N;i++){const u=i/N,p=P(u),q=P(u+.01),d=Math.hypot(q[0]-p[0],q[1]-p[1])||1,lit=beat>.18&&beat<.52&&!still?Math.exp(-(((u-run)/.10)**2)):0,h=w*.5*ends(u)*(1+1.3*lit),X=-(q[1]-p[1])/d*h,Y=(q[0]-p[0])/d*h;L.push([p[0]+X,p[1]+Y]);R2.unshift([p[0]-X,p[1]-Y]);}
    c.globalAlpha=a*on;c.fillStyle=col;c.beginPath();for(const q of L.concat(R2))c.lineTo(...q);c.closePath();c.fill();}
   c.globalAlpha=1;for(let i=0;i<20;i++){const u=1-frac(rnd(i)+t*(.17+.13*rnd(i+9))),p=P(u),off=(rnd(i+31)-.5)*58*ends(u),z=(8+13*rnd(i+4))*on*ends(u)*(.62+.38*Math.sin(t*6+i));glow(c,p[0],p[1]+off,z*2.2,"240,150,255",.55*on);spark(c,p[0],p[1]+off,z,i%3?"#fff6ff":"#ffe3a6",t*.5+i);}
   c.restore();}
  // Nova
  const H0=368,IN=.40,den=[DEN.x,GROUND],home=[HUB.x,HUB.y+46],up=lin(IN,LAND,t),shade=(a)=>{if(a<=0)return;c.save();c.globalAlpha=.42*a*clamp(cloud);c.fillStyle="#1c0c4a";c.beginPath();c.ellipse(DEN.x+4,GROUND-2,118*(.55+.45*a),15,0,0,TAU);c.fill();c.restore();};
  const flight=(u,a,b,high,pose,look)=>{for(const g of [3,2,1,0]){const w=clamp(u-g*.055),[x,y]=leapAt(a,b,w,high),o=look(w);nova(c,art.leap,pose(w),x,y,H0*o.z,o.foot,{flip:o.flip,turn:o.turn,sx:o.sx??1,sy:o.sy??1,alpha:o.alpha*(g?.16/g:1)});}
   const [x,y]=leapAt(a,b,u,high);c.save();c.globalCompositeOperation="screen";for(let i=0;i<14;i++){const w=clamp(u-.03-i*.022),[tx,ty]=leapAt(a,b,w,high),z=(13-.7*i)*(.5+.5*rnd(i))*look(w).z;spark(c,tx+(rnd(i+5)-.5)*90*look(w).z,ty-120*look(w).z+(rnd(i+8)-.5)*110*look(w).z,z,i%3?"#ffd9ff":"#ffe2a0",i+t*3);}c.restore();return [x,y];};
  const back_=yes>=0?lin(.17,.76,yes):no>=0?lin(.74,1.28,no):0;
  if(back_>0){shade(1-ph(0,.4,back_));if(back_<1)flight(back_,den,home,165,u=>u<.70?1:0,u=>({z:mix(1,.05,u**1.7),foot:400,turn:mix(-.40,.85,u),alpha:1-ph(.88,1,u),sx:1+.10*Math.sin(Math.PI*u),sy:1-.06*Math.sin(Math.PI*u)}));}
  else if(up<1&&!still){shade(ph(.4,1,up));if(up>0)flight(up,home,den,130,u=>u<.36?1:u<.80?2:3,u=>({z:mix(.05,1,ph(0,.78,u)),foot:u<.80?430:488,flip:-1,turn:mix(.38,0,ph(.1,.9,u)),alpha:ph(0,.12,u),sx:1-.05*Math.sin(Math.PI*u),sy:1+.09*Math.sin(Math.PI*u)}));}
  else{
   shade(1);const since=t-LAND,spring=since<.9&&!still?Math.exp(-since*6.5)*Math.cos(since*17)*.16:0,crouch=yes>=0?ph(0,.13,yes)*.17:no>=.55?ph(.55,.72,no)*.17:0,b=still?0:t*5.2,hop=glad*Math.abs(Math.sin(b)),press=glad*Math.max(0,1-hop*3.2)*.055,breath=.011*Math.sin(t*2.2);
   if(since<.15&&!still)nova(c,art.leap,3,DEN.x,GROUND,H0,488,{flip:-1,sx:1+spring,sy:1-spring});
   else {const {sheet,frame}=sample,foot=sheet==="keep"?486:[497,497,497,471,471,471][frame],pose=s.pose,fresh=still?0:Math.exp(-(t-pose.at)*13)*Math.cos((t-pose.at)*24)*.045,lean=still?0:7*Math.sin(t*1.25)+3.5*Math.sin(t*2.9+1)+10*tug+13*glad*Math.sin(b),o={sx:1+spring+crouch+press-breath*.5+fresh,sy:1-spring-crouch-press+breath-fresh,dy:-hop*21-44*(sheet==="leave"?ph(.1,.8,sad):0),sway:sheet==="leave"?lean*.35:lean,turn:.022*Math.sin(b)*glad};
    const blend=still?1:lin(0,.085,t-pose.at);if(blend<1&&pose.was)nova(c,art[pose.was.sheet],pose.was.frame,DEN.x,GROUND,H0,pose.was.sheet==="keep"?486:[497,497,497,471,471,471][pose.was.frame],o);nova(c,art[sheet],frame,DEN.x,GROUND,H0,foot,{...o,alpha:blend<1&&pose.was?blend:1});}
  }
  if(t>LAND&&t<LAND+.7&&!still){const u=(t-LAND)/.7;for(let i=0;i<13;i++){const a=Math.PI*(i/12),d=54+(100+40*rnd(i))*(1-(1-u)**2.4);c.globalAlpha=(1-u)*.9;c.fillStyle=i%3?"#cdb2ff":"#fff0ff";c.beginPath();c.arc(DEN.x-Math.cos(a)*d,GROUND+4-Math.sin(a)*d*.30,(11+9*rnd(i+3))*(1-u*.75),0,TAU);c.fill();}c.globalAlpha=1;}
  // the bubble with the character in it
  const pop=no>=0?ph(.50,.66,no):0,vis=arrive>0?clamp(arrive*2)*(1-ph(.86,1,pull)):0,gone=no>=0?ph(1.3,1.7,no):0;
  if(vis>0&&guest.image){
   c.save();c.globalAlpha=vis*(1-gone);c.globalCompositeOperation="screen";glow(c,bx,by,size*1.75,sad>.3?"110,140,255":"205,110,255",.42+.20*tug+.12*glad);c.restore();
   const birth=t<2.8?Math.exp(-Math.max(0,t-1.55)*4)*Math.sin(Math.max(0,t-1.55)*17)*.12:0,lean=-.11*tug+.05*Math.sin(t*1.1)+pull*7-.06*glad*Math.sin(t*5.2),wob=1+.022*Math.sin(t*2.6)+.07*tug+birth+.02*glad*Math.sin(t*10.4),wide=size*wob,tall=size/wob;
   if(pull>.02)for(let i=1;i<6;i++){const p2=Math.max(0,pull-i*.035),a2=p2*3.4,q2=1-p2,x=HUB.x+(dx*Math.cos(a2)+dy*Math.sin(a2))*q2,y=HUB.y+(-dx*Math.sin(a2)+dy*Math.cos(a2))*q2;spark(c,x+(rnd(i)-.5)*30*q2,y+(rnd(i+4)-.5)*30*q2,(20-2*i)*q2,i%2?"#ffd5fb":"#fff1c2",i+t);}
   c.save();c.globalAlpha=vis*(1-gone);c.translate(bx,by);c.rotate(lean);
   const f=size*1.40/Math.max(guest.w,guest.h),plop=1+.13*Math.exp(-Math.max(0,(no<0?0:no)-.62)*7)*Math.sin(Math.max(0,(no<0?0:no)-.62)*20);c.save();c.shadowColor="rgba(20,4,60,.55)";c.shadowBlur=14;c.shadowOffsetY=5;c.drawImage(guest.image,-guest.w*f/2*plop,-guest.h*f/2+guest.h*f*(1-1/plop),guest.w*f*plop,guest.h*f/plop);c.restore();
   c.globalAlpha*=1-pop;const o=1+pop*.38,g=c.createRadialGradient(0,0,size*.45,0,0,size*1.02);g.addColorStop(0,"rgba(190,150,255,0)");g.addColorStop(.72,"rgba(178,140,255,.10)");g.addColorStop(.93,"rgba(255,170,240,.34)");g.addColorStop(1,"rgba(255,235,255,.62)");
   c.scale(o,o);c.fillStyle=g;c.beginPath();c.ellipse(0,0,wide,tall,0,0,TAU);c.fill();
   const w1=t*.7,rim=c.createLinearGradient(-size*Math.cos(w1),-size*Math.sin(w1),size*Math.cos(w1),size*Math.sin(w1));rim.addColorStop(0,"#fff6ff");rim.addColorStop(.3,"#ffb8ee");rim.addColorStop(.55,"#a99bff");rim.addColorStop(.8,"#9fe2ff");rim.addColorStop(1,"#fff1cf");c.strokeStyle=rim;c.lineWidth=3.2;c.stroke();
   c.rotate(-lean);c.lineCap="round";c.strokeStyle="rgba(255,255,255,.9)";c.lineWidth=7*size/114;c.beginPath();c.ellipse(0,0,wide*.82,tall*.82,0,Math.PI*1.10,Math.PI*1.36);c.stroke();c.beginPath();c.ellipse(0,0,wide*.82,tall*.82,0,Math.PI*1.43,Math.PI*1.47);c.stroke();c.strokeStyle="rgba(255,255,255,.35)";c.lineWidth=4*size/114;c.beginPath();c.ellipse(0,0,wide*.86,tall*.86,0,Math.PI*.12,Math.PI*.34);c.stroke();c.restore();
   if(pop>0&&pop<1)for(let i=0;i<14;i++){const a=i/14*TAU;c.globalAlpha=1-pop;spark(c,bx+Math.cos(a)*size*(1+pop*.8),by+Math.sin(a)*size*(1+pop*.8),13*(1-pop)+3,i%2?"#ffd9fb":"#cfe0ff",a);}c.globalAlpha=1;
  }
 });
 // the bank in front, over their feet
 layer(1.45,()=>bank(c,sky,BANK,{...banks,back:0,y:GROUND+30}));
 layer(1.1,()=>{
  for(let i=0;i<22;i++){const u=frac(rnd(i+70)+t*(.05+.05*rnd(i))),x=HUB.x+(rnd(i+11)-.5)*940+Math.sin(t+i)*12,y=GROUND+40-u*440,z=(3+7*rnd(i+5))*Math.sin(Math.PI*u)*cloud*(.6+.4*Math.sin(t*3+i*2));glow(c,x,y,z*2.6,"190,130,255",.4);spark(c,x,y,z,i%4?"#f6e6ff":"#ffe3ac",i);}
  if(glad>.03)for(let i=0;i<12;i++){const left=i%2,u=frac(rnd(i+40)+t*(.30+.14*rnd(i+3))),x=(left?DEN.x+20:bx)+(rnd(i+17)-.5)*(left?230:190)+Math.sin(t*2.4+i)*14,y=(left?GROUND-250:by-size*.75)-u*120,z=(8+9*rnd(i+23))*Math.sin(Math.PI*u)*glad*(yes>=0?1-ph(.1,.5,yes):1);glow(c,x,y,z*2.7,"255,110,190",.35*glad);heart(c,x,y,z,i%3?"#ff9fd2":"#ffd0e8",.25*Math.sin(t*3+i));}
  if(sad>.03&&no<.6)for(let i=0;i<7;i++){const u=frac(rnd(i+44)+t*(.26+.1*rnd(i))),x=DEN.x+4+(i%2)*74+rnd(i+13)*16,y=GROUND-112+u*64,z=5*Math.sin(Math.PI*u)*sad;c.fillStyle="rgba(170,200,255,.85)";c.beginPath();c.moveTo(x,y-z*2);c.bezierCurveTo(x+z*1.3,y,x+z,y+z*1.2,x,y+z*1.2);c.bezierCurveTo(x-z,y+z*1.2,x-z*1.3,y,x,y-z*2);c.fill();}
 });
 // it opens with a star; the flight through; it closes with a wink
 const wake=t<.7?Math.sin(Math.PI*lin(0,.7,t)):0,wink=no>=0?Math.sin(Math.PI*lin(1.28,1.72,no)):0,f=Math.max(wake*.8,wink*.6);
 if(f>0&&!still){c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,HUB.y,330*f,"235,170,255",f);c.restore();const wide=1+2.2*wake;c.save();c.translate(HUB.x,HUB.y);c.scale(wide,1);spark(c,0,0,135*f,"#fffaff",0);c.restore();spark(c,HUB.x,HUB.y,66*f,"#ffe2f7",t*.5+Math.PI/4);}
 if(yes>.45){const u=lin(.45,1.65,yes),far=Math.hypot(s.view.w,s.view.h)*.62;c.save();c.globalCompositeOperation="screen";c.lineCap="round";c.translate(HUB.x,HUB.y);
  for(let i=0;i<72;i++){const v=frac(rnd(i)+u*(1.5+rnd(i+4))),a=i/72*TAU+rnd(i+9)*.09,r0=far*v**2.2+30,len=(20+330*v*v)*clamp(u*3),b=Math.sin(Math.PI*v)*clamp(u*4);c.globalAlpha=b;c.strokeStyle=["#ffffff","#ffc1f4","#b69cff","#9fd8ff"][i%4];c.lineWidth=1.2+4.2*v;c.beginPath();c.moveTo(Math.cos(a)*r0,Math.sin(a)*r0);c.lineTo(Math.cos(a)*(r0+len),Math.sin(a)*(r0+len));c.stroke();}
  c.restore();c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,HUB.y,mix(90,far*.8,ph(.3,1,u)),"246,212,255",.85*Math.sin(Math.PI*clamp(u*.8+.05)));c.restore();}
}
/** The galaxy for a graphics card that cannot draw the real one. */
function plainGalaxy(c,s){const r=HUB.r*s.open;if(r<2)return;glow(c,HUB.x,HUB.y,r*1.8,"150,80,255",.5);const g=c.createRadialGradient(HUB.x,HUB.y,0,HUB.x,HUB.y,r);g.addColorStop(0,"#fff0fb");g.addColorStop(.2,"#b06bff");g.addColorStop(.7,"#2c1270");g.addColorStop(1,"#ffc6f5");c.fillStyle=g;c.beginPath();c.arc(HUB.x,HUB.y,r,0,TAU);c.fill();
 c.save();c.translate(HUB.x,HUB.y);c.rotate(-s.spin);c.lineWidth=5;for(let i=0;i<6;i++){c.rotate(TAU/6);c.strokeStyle=i%2?"#ff9df0aa":"#8f6bffaa";c.beginPath();for(let q=0;q<=1;q+=.05){const a=q*2.6;c.lineTo(Math.cos(a)*r*q,Math.sin(a)*r*q);}c.stroke();}c.restore();}
let font=null;const letters=()=>font??=Promise.all([["libertinus","400"],["cormorant","600"]].map(async([file,weight])=>{const f=new FontFace("Nova Invitation",`url("${new URL("../../assets/nova/fonts/"+file+".woff2",import.meta.url).href}")`,{weight});document.fonts.add(await f.load());})).catch(()=>{});
const sheets=()=>Promise.all(["keep-poses.webp","leave-poses.webp","leap.webp"].map(readArt)).then(([keep,leave,leap])=>({keep,leave,leap}));
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const letterRow=(cls,text,from)=>{const p=node("p",cls);p.setAttribute("aria-hidden","true");let i=0;if(cls==="big")p.append(node("i"));for(const w of text.split(" ")){const s=node("span","w");for(const ch of w){const b=node("b","",ch);if(b.textContent==="?")b.className="ask";b.style.setProperty("--in",(from+.021*i)+"s");b.style.setProperty("--n",i++);s.append(b);}p.append(s," ");}if(cls==="big")p.append(node("i"));return p;};
let open=null;
/** Ask a player whether Nova may take their character along. onReply(true or false) is called once, never after remove().
 *  onShow: called as it opens (for the sound). */
export function askWilling({name,picture,onReply,onShow}){
 let gone=false,shut=null;const reply=v=>{if(gone)return;gone=true;onReply(v);};
 (async()=>{
  const ready=Promise.all([sheets().catch(()=>null),letters(),new Promise(done=>{const i=new Image();i.onload=()=>done(i);i.onerror=()=>readArt("passage-orb.webp").then(done,()=>done(null));i.src=picture;})]);
  for(let w;(w=dismissal()??open);)await w;                       // one window at a time
  if(gone)return;
  let done;open=new Promise(r=>{done=r;});
  try{const [art,,image]=await Promise.race([ready,new Promise(r=>setTimeout(r,4000,[null,null,null]))]);if(!gone)await show({name,art,image,reply,onShow,handle:f=>{shut=f;}});}
  finally{open=null;done();}
 })().catch(e=>{console.warn("Nova invitation",e);reply(false);});
 return {remove(){gone=true;shut?.();}};
}
function show({name,art,image,reply,onShow,handle}){return new Promise(resolve=>{
 const calm=matchMedia("(prefers-reduced-motion: reduce)").matches||!!globalThis.game?.settings?.get?.("core","photosensitiveMode");
 const dlg=node("dialog","nova-invite"),stage=node("div","nova-invite-stage"),sky=art?galaxy():null,front=art?node("canvas"):null;dlg.tabIndex=-1;dlg.setAttribute("aria-label",WORDS.join(" ")+(name?" ("+name+")":""));
 const say=node("div","nova-invite-say");say.append(letterRow("small",WORDS[0],1.25),letterRow("big",WORDS[1],2.2));
 const row=node("div","nova-invite-row"),yes=node("button","nova-invite-yes"),no=node("button","nova-invite-no");
 for(const [b,text,plate] of [[yes,"Yes","choice-yes.webp"],[no,"No","choice-no.webp"]]){const i=node("img");i.alt=text;i.draggable=false;i.src=new URL("../../assets/nova/"+plate,import.meta.url).href;b.type="button";b.setAttribute("aria-label",text);b.append(i,node("i"));row.append(b);}
 if(sky)dlg.append(sky.el);if(front)dlg.append(front);stage.append(say,row);dlg.append(stage);if(calm)dlg.classList.add("still");
 const perf=createPerformance(),guest={image,w:image?.naturalWidth||256,h:image?.naturalHeight||256};
 let mood=0,spin=0,want=null,hover=null,focus=null,raf=0,last=performance.now(),answer=null,said=0,closed=false,px=0,py=0,mx=0,my=0,fine=1,slow=0,pose={key:"",at:-9,now:null,was:null};const began=last;
 const end=()=>{if(closed)return;closed=true;cancelAnimationFrame(raf);sky?.end();if(dlg.open)dlg.close();dlg.remove();resolve();};
 function decide(v){if(answer!==null)return;answer=v;said=performance.now();dlg.classList.add(v?"yes":"no");yes.disabled=no.disabled=true;want=v?"stay":"end";
  if(calm||!art){reply(v);end();return;}
  setTimeout(()=>reply(v),v?560:420);setTimeout(()=>dlg.classList.add("gone"),v?1180:1480);setTimeout(end,(v?YES:NO)*1000);}
 const feel=()=>{if(answer===null)want=hover??focus;};
 for(const [b,v,m] of [[yes,true,"stay"],[no,false,"end"]]){b.onclick=e=>{e.stopPropagation();decide(v);};b.onpointerenter=()=>{hover=m;feel();};b.onpointerleave=()=>{if(hover===m)hover=null;feel();};b.onfocus=()=>{focus=b.matches(":focus-visible")?m:null;feel();};b.onblur=()=>{focus=null;feel();};}
 dlg.addEventListener("cancel",e=>{e.preventDefault();decide(false);});
 dlg.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Escape"){e.preventDefault();decide(false);}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();(e.key==="ArrowLeft"?yes:no).focus({focusVisible:true});}});
 for(const n of ["contextmenu","pointerdown","wheel"])dlg.addEventListener(n,e=>{e.stopPropagation();if(n==="contextmenu")e.preventDefault();},{passive:false});
 dlg.addEventListener("pointermove",e=>{if(calm||e.pointerType==="touch")return;mx=e.clientX/innerWidth*2-1;my=e.clientY/innerHeight*2-1;});
 handle(()=>{if(answer===null)end();});                           // called off; a farewell that has begun is played to its end
 function frame(now){
  if(closed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;const t=calm?9:(now-began)/1000,goal=want==="stay"?1:want==="end"?-1:0;mood=calm?goal:mood+(goal-mood)*(1-Math.exp(-dt*7));
  const y=answer===true?(now-said)/1000:-1,n=answer===false?(now-said)/1000:-1,gulp=y>=0?ph(0,.8,y):0,ease=1-Math.exp(-dt*4);spin+=dt*(.42+.75*Math.max(0,mood)-.26*Math.max(0,-mood)+3.4*gulp)*(calm?0:1);
  px+=(-mx*15-px)*ease;py+=(-my*9-py)*ease;
  const born=calm?1:t<.32?0:Math.max(0,1-Math.exp(-(t-.32)*5)*Math.cos((t-.32)*8)),shutting=y>=0?1+.10*Math.sin(Math.PI*lin(0,.75,y)):n>=0?1-ph(1.12,1.55,n):1;
  const sample=samplePerformance(perf,answer===false&&n>.55?null:want,t,calm),key=sample.sheet+sample.frame;if(key!==pose.key)pose={key,at:t,was:pose.now,now:{sheet:sample.sheet,frame:sample.frame}};
  // the picture is as large as the window; its own 1200 by 880 lie on the stage
  if(!calm&&t>1){slow=dt>.036?slow+1:Math.max(0,slow-.5);if(slow>14&&fine>.45){fine*=.78;slow=0;}}
  const box=stage.getBoundingClientRect(),scale=box.width/W||1,d=Math.min(2,devicePixelRatio||1),VW=innerWidth,VH=innerHeight,few=(max)=>Math.min(d,Math.sqrt(max/(VW*VH))),fq=few(3.2e6*fine),gq=Math.min(few(1.15e6*fine),1.5);
  const fw=Math.round(VW*fq),fh=Math.round(VH*fq),view={x:-box.left/scale,y:-box.top/scale,w:VW/scale,h:VH/scale};
  const s={t,mood,spin,gulp,yes:y,no:n,still:calm,px,py,pose,view,sample,density:gq*scale,zoom:y>=0?Math.exp(2.5*ph(.60,1.62,y)**1.35):1,gateIn:calm?1:clamp(back(lin(.42,1.15,t)),0,1.08),gateOut:n>=0?1-ph(1.15,1.52,n):1,open:Math.max(0,born*shutting*(1+.045*Math.max(0,mood)-.13*Math.max(0,-mood)+.012*Math.sin(t*2.1)))};
  if(front.width!==fw||front.height!==fh){front.width=fw;front.height=fh;}const c=front.getContext("2d");c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,fw,fh);c.setTransform(fq*scale,0,0,fq*scale,box.left*fq,box.top*fq);c.imageSmoothingQuality="high";
  sky?.size(Math.round(VW*gq),Math.round(VH*gq));if(!sky||sky.lost())plainGalaxy(c,s);
  paintInvitation(c,art,guest,s,sky);sky?.draw(s);
 }
 document.body.append(dlg);dlg.showModal();dlg.focus();            // no button is ready to be pressed: it may appear while somebody types
 try{onShow?.();}catch{ /* silent */ }
 if(art)raf=requestAnimationFrame(frame);else dlg.classList.add("plain","still");
});}
