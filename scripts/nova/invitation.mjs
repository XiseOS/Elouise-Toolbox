// "Are you willing?" What a player sees when Nova wants to take their character through space: a small window at the bottom of the screen, over
// everything, while the map stays in sight and in reach. A gilded gate opens on a little galaxy, Nova leaps out to the left, and their token
// tumbles out to the right and hangs there in a bubble of space. Yes: Nova sends the bubble through. No: the bubble pops, and the token stays put.
import {dismissal,readArt} from "./ui.mjs";
const W=1200,H=920,HUB={x:600,y:318,r:182},GROUND=546,DEN={x:364,y:GROUND},NEST={x:846,y:342,r:150,ground:414},JUMP=.62,LAND=1.26,TOSS=1.12,DROP=1.76,YES=2.2,NO=1.75;
const TAU=Math.PI*2,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lin=(a,b,t)=>clamp((t-a)/(b-a)),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x);},mix=(a,b,k)=>a+(b-a)*k;
const soft=(a,b,t)=>{const x=lin(a,b,t);return x*x*x*(x*(x*6-15)+10);},out=(a,b,t)=>1-(1-lin(a,b,t))**3,rnd=i=>{const x=Math.sin(i*127.1+3.3)*43758.5453;return x-Math.floor(x);},frac=x=>x-Math.floor(x);
const REPLIES=["hold on tight!","you stay right here."];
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
  draw(s){if(g.isContextLost())return false;g.viewport(0,0,el.width,el.height);g.useProgram(hole.p);const u=hole.u,v=s.view;g.uniform4f(u.uView,v.x,v.y,v.w,v.h);g.uniform3f(u.uAt,HUB.x,HUB.y,HUB.r);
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
 c.save();c.globalAlpha=show;c.translate(0,y*.28-16);c.scale(1,.72);for(const [col,up,q] of back?[["#3d2690",0,1],["#5a3bb4",.14,.86]]:[["#5a3bb4",0,1],["#8f68e2",.14,.88],["#cfb0ff",.30,.66]]){c.fillStyle=col;c.beginPath();for(const [x,yy,r] of at){c.moveTo(x+r*q,yy-up*r);c.arc(x,yy-up*r,r*q,0,TAU);}c.fill();}c.restore();
}
const cell=(i)=>[i%3*512,Math.floor(i/3)*512];
// her drawings that share one body: only her head and ears move between them
const at=(sheet,frame,foot,mass)=>({sheet,frame,foot,mass}),POSES={calm:at("keep",2,486,254),glad:at("keep",3,486,249),laugh:at("keep",4,486,250),
 sad1:at("leave",1,497,290),sad2:at("leave",2,497,316),sad3:at("leave",3,471,331),sad4:at("leave",4,471,376),sob:at("leave",5,471,376),
 dive:at("leap",0,440,216),leap:at("leap",1,447,215),reach:at("leap",2,507,235),land:at("leap",3,468,243),squash:at("leap",4,468,287),rise:at("leap",5,471,270)};
/** How high something thrown is, 0 to 1 to 0 */
const arc=u=>4*u*(1-u);
/** One hop of hers, u 0 to 1: she gathers herself, is in the air, and lands softly. up: 0 to 1, press: how far she is pressed down */
const hop=u=>u<=0||u>=1?{up:0,press:0}:u<.24?{up:0,press:Math.sin(Math.PI/2*u/.24)}:u<.76?{up:arc((u-.24)/.52),press:-.55*Math.sin(Math.PI*(u-.24)/.52)+(1-ph(.24,.34,u))}:{up:0,press:Math.sin(Math.PI*((u-.76)/.24)**.7)*.8};
/** Nova at her feet, or in the air at the middle of her body (air) | h: height of the whole cell, sway: how far her head and tail lean, in units, light: how far she is made of light */
let bent=null;
function nova(c,art,name,x,y,h,{sx=1,sy=1,alpha=1,sway=0,light=0,air=false,turn=0,flip=1}={}){
 if(alpha<=.004)return;const {sheet,frame,foot,mass}=POSES[name],img=art[sheet],[u,v]=cell(frame),k=h/512,Q=640,edge=(Q-512)/2;bent??=document.createElement("canvas");if(bent.width!==Q){bent.width=Q;bent.height=512;}
 const b=bent.getContext("2d");b.globalCompositeOperation="source-over";b.clearRect(0,0,Q,512);for(let y=0;y<512;y+=4)b.drawImage(img,u,v+y,512,4,edge+sway/k*Math.max(0,(foot-y-2)/foot)**1.7,y,512,4);
 if(light>.004){b.globalCompositeOperation="source-atop";const g=b.createLinearGradient(0,0,0,512),a=.80*clamp(light);g.addColorStop(0,`rgba(255,232,255,${a})`);g.addColorStop(1,`rgba(190,120,255,${a})`);b.fillStyle=g;b.fillRect(0,0,Q,512);}
 c.save();c.globalAlpha*=alpha;c.translate(x,y);c.rotate(turn);c.scale(sx*flip,sy);c.drawImage(bent,-(248+edge)*k,-(air?mass:foot)*k,Q*k,512*k);c.restore();}
/** A puff of cloud where something lands, u 0 to 1 */
function puff(c,x,y,u,size=1){if(u<=0||u>=1)return;const w=1-(1-u)**2.6;for(let i=0;i<13;i++){const a=Math.PI*i/12,d=(56+(70+34*rnd(i))*w)*size;c.globalAlpha=(1-u)*.95;c.fillStyle=i%3?"#cdb2ff":"#fff0ff";c.beginPath();c.arc(x-Math.cos(a)*d,y-Math.sin(a)*d*.34,(21+13*rnd(i+3))*(1-u)**.8*size,0,TAU);c.fill();}c.globalAlpha=1;}
/** Sparks thrown out where somebody bursts through the gate */
function burst(c,x,y,u,far){if(u<=0||u>=1)return;const w=1-(1-u)**3;for(let i=0;i<16;i++){const a=i/16*TAU+rnd(i)*.3,d=far*(.35+.65*w)*(.75+.5*rnd(i+4));c.globalAlpha=1-u;spark(c,x+Math.cos(a)*d,y+Math.sin(a)*d,(8+12*rnd(i+7))*(1-u*.6),["#fff6ff","#ffc4f3","#ffe6b4"][i%3],a);}c.globalAlpha=1;}
/** The player's token, ready to fill the bubble: a round one as it is, a square picture through a round window. Never stretched */
function readToken(image){
 const w=image?.videoWidth||image?.naturalWidth||image?.width||0,h=image?.videoHeight||image?.naturalHeight||image?.height||0;if(!w||!h)return null;
 const g={image,w,h,x:w/2,y:h/2,r:Math.min(w,h)/2,round:true};if(image.videoWidth)return g;
 try{const n=128,k=n/Math.max(w,h),p=document.createElement("canvas");p.width=p.height=n;const c=p.getContext("2d",{willReadFrequently:true});c.drawImage(image,0,0,w*k,h*k);const d=c.getImageData(0,0,n,n).data,on=(x,y)=>d[(y*n+x)*4+3]>60,W1=Math.max(1,Math.floor(w*k))-1,H1=Math.max(1,Math.floor(h*k))-1;
  if([[2,2],[W1-2,2],[2,H1-2],[W1-2,H1-2]].filter(([x,y])=>on(x,y)).length>=3)return g;       // a full picture
  let a=n,b=n,e=0,f=0;for(let y=0;y<=H1;y++)for(let x=0;x<=W1;x++)if(on(x,y)){a=Math.min(a,x);e=Math.max(e,x);b=Math.min(b,y);f=Math.max(f,y);}if(e<=a)return g;
  const mx=(a+e+1)/2,my=(b+f+1)/2;let far=0;for(let y=b;y<=f;y++)for(let x=a;x<=e;x++)if(on(x,y))far=Math.max(far,Math.hypot(x+.5-mx,y+.5-my));
  return {...g,x:mx/k,y:my/k,r:(far+.5)/k,round:false};
 }catch{return g;}
}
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
 const {t,gateIn:k}=s;if(k<=.01)return;const R=HUB.r+36,turn=(1-k)*.9;
 c.save();c.translate(HUB.x,HUB.y);c.scale(mix(.72,1,k)*mix(.8,1,s.gateOut),mix(.72,1,k)*mix(.8,1,s.gateOut));c.globalAlpha*=k*s.gateOut;
 c.save();c.globalAlpha*=.55;c.strokeStyle="#d7a5ff";c.lineWidth=1.3;for(const [q,dash,w] of [[R+25,[2,11],-.05],[R,[],0]]){c.save();c.rotate(s.spin*w*2+turn);c.setLineDash(dash);c.beginPath();c.arc(0,0,q,0,TAU);c.stroke();c.restore();}c.restore();
 for(let i=0;i<3;i++)crescent(c,R,-Math.PI/2+i*TAU/3+s.spin*.13-turn,1.86,25);
 for(let i=0;i<3;i++){const a=-Math.PI/2+TAU/6+i*TAU/3+s.spin*.13-turn,x=Math.cos(a)*R,y=Math.sin(a)*R,z=12+1.5*Math.sin(t*1.3+i*2);glow(c,x,y,44,"235,160,255",.6);spark(c,x,y,z+4,"#3a1a66",a);spark(c,x,y,z,"#fff3e2",a);}
 // a moon keeps its round outside it
 const a=-.9-t*.07,mx=Math.cos(a)*(R+58),my=Math.sin(a)*(R+57);
 glow(c,mx,my,38,"255,226,170",.5);c.fillStyle="#fff0cd";c.beginPath();c.arc(mx,my,14,Math.PI*.28,Math.PI*1.42);c.quadraticCurveTo(mx-3,my+1,mx+Math.cos(Math.PI*.28)*14,my+Math.sin(Math.PI*.28)*14);c.fill();
 c.restore();
}
/** Everything in front of the galaxy. s: {t, mood, yes, no: seconds since the answer or -1, still, face, hop, high, low, give, beat, view, density} */
export function paintInvitation(c,art,guest,s,sky){
 const {t,yes,no,density}=s,glad=Math.max(0,s.mood),sad=Math.max(0,-s.mood),k=out(.1,1.15,t),cloud=k;
 // the clouds give a little under everything that lands on them
 const give=[[LAND,15],[DROP,17],[DROP+.40,8]].reduce((v,[a,b])=>t>a&&!s.still?v+b*Math.exp(-(t-a)*6.5)*Math.sin((t-a)*13):v,0)+s.give*7;
 const banks={t,mood:s.mood,k:mix(.9,1,k),show:cloud,density},rise=(1-k)*46+give;
 gate(c,s);
 c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,GROUND+10,480,sad>.3?"70,90,190":"150,70,230",.34*cloud);c.restore();bank(c,sky,REAR,{...banks,back:1,y:GROUND+22+rise});
 {
  const R=NEST.r,still=s.still,H0=368;
  // the token: thrown out of the gate, two bounces, then the pull lifts it off the cloud again
  const toss=still?1:lin(TOSS,DROP,t),b1=lin(DROP,DROP+.40,t),b2=lin(DROP+.40,DROP+.66,t),lift=still?1:soft(DROP+.72,DROP+1.75,t),beat=s.beat,longing=.5-.5*Math.cos(Math.max(0,t-3.4)*TAU/5.2);
  let bx,by,size=R,seen=ph(0,.12,toss),roll=0,lit=1-ph(.05,.5,toss);
  if(toss<1){bx=mix(HUB.x,NEST.x,toss);by=mix(HUB.y,NEST.ground,toss)-arc(toss)*175;size=R*mix(.10,1,ph(0,.72,toss));roll=TAU*(1-toss)**1.4;}
  else{bx=NEST.x-(12*longing+20*glad)*(1-sad)*lift+8*sad;by=mix(NEST.ground-(still?0:(b1<1?arc(b1)*78:0)+(b2<1&&b1>=1?arc(b2)*24:0)),NEST.y+9*Math.sin(t*1.25)+14*sad-22*beat*glad,lift);roll=(still?0:.13*Math.exp(-(t-DROP)*2.6)*Math.sin((t-DROP)*8.5))+(.035*Math.sin(t*1.1)+.09*glad*Math.sin(t*4.03))*lift;}
  // the answer finds it where it is, and there it stays until it is sent
  if(yes<0&&no<0){if(guest)guest.rest=[bx,by,roll];}else if(guest?.rest)[bx,by,roll]=guest.rest;
  const from=[bx,by],go=yes>=0?lin(.50,1.16,yes):0;
  if(go>0){const u=go*go*(1.6-.6*go);bx=mix(bx,HUB.x,u);by=mix(by,HUB.y,u)-arc(u)*120;size=R*mix(1,.05,u);roll-=TAU*1.25*u;lit=ph(.55,1,u);seen=1-ph(.88,1,u);}
  // its starlight drifts into the gate, the way it would go itself
  const flow=ph(DROP+.9,DROP+1.9,t)*(1-.85*sad)*(yes>=0?1-ph(.05,.35,yes):no>=0?1-ph(0,.12,no):1);
  if(flow>.01){
   const path=(u,o)=>{const a0=Math.atan2(by-HUB.y,bx-HUB.x)+o*.34,d0=Math.hypot(bx-HUB.x,by-HUB.y)-size*.62,a=a0-u*u*(2.5+o*.35),d=mix(d0,16,u**.92);return [HUB.x+Math.cos(a)*d,HUB.y+Math.sin(a)*d];};
   c.save();c.globalCompositeOperation="screen";
   for(const [o,w,col,al] of [[-.9,24,"#7a3cff",.30],[.9,24,"#d057ff",.26],[0,40,"#a24dff",.26],[-.45,5,"#ffb7f0",.62],[.55,4,"#c9c2ff",.60],[.05,3,"#fff6ff",.85]]){const A=[],B=[];
    for(let i=0;i<=40;i++){const u=i/40,p=path(u,o),q=path(Math.min(1,u+.01),o),d=Math.hypot(q[0]-p[0],q[1]-p[1])||1,h=w*.5*Math.sin(Math.PI*clamp(u*.96+.02))**.8*(1-.45*u),X=-(q[1]-p[1])/d*h,Y=(q[0]-p[0])/d*h;A.push([p[0]+X,p[1]+Y]);B.unshift([p[0]-X,p[1]-Y]);}
    c.globalAlpha=al*flow*(1+.25*glad);c.fillStyle=col;c.beginPath();for(const q of A.concat(B))c.lineTo(...q);c.closePath();c.fill();}
   c.globalAlpha=1;for(let i=0;i<26;i++){const u=frac(rnd(i)+t*(.13+.05*rnd(i+9))),p=path(u,(rnd(i+31)-.5)*2.6),z=(5+9*rnd(i+4)**2)*flow*Math.sin(Math.PI*u)**.6*(1-.4*u);glow(c,p[0],p[1],z*2.6,"235,150,255",.5*flow);spark(c,p[0],p[1],z,i%3?"#fff6ff":"#ffe3a6",i+t*.3);}
   c.restore();}
  // Nova: thrown out in one leap, reaching for the cloud, pressed flat by the landing, and up again
  const come=still?1:lin(JUMP,LAND,t),body=(name)=>GROUND-(POSES[name].foot-POSES[name].mass)*H0/512,shade=a=>{if(a<=.01)return;c.save();c.globalAlpha=.42*a*cloud;c.fillStyle="#1c0c4a";c.beginPath();c.ellipse(DEN.x-4,GROUND-2,122*(.6+.4*a),14,0,0,TAU);c.fill();c.restore();};
  const trail=(f,u,z)=>{c.save();c.globalCompositeOperation="screen";for(let i=0;i<16;i++){const w=u-.03-i*.022;if(w<=0)break;const q=f(w);spark(c,q[0]+(rnd(i+5)-.5)*110*z,q[1]+(rnd(i+8)-.5)*130*z,(15-.8*i)*(.5+.5*rnd(i))*(.4+.6*z),i%3?"#ffd9ff":"#ffe2a0",i);}c.restore();};
  if(come>0&&come<1){
   const f=u=>[mix(HUB.x,DEN.x,u),mix(HUB.y+6,body("reach"),u)-arc(u)*150],[x,y]=f(come),z=mix(.08,1,ph(0,.74,come)),reach=come>.60;
   shade(ph(.5,1,come));trail(f,come,z);
   nova(c,art,reach?"reach":"leap",x,y,H0*z,{air:true,flip:-1,turn:reach?mix(.10,-.02,lin(.60,1,come)):mix(.98,.12,ph(.05,.60,come)),sx:1-.05*Math.sin(Math.PI*come),sy:1+.07*Math.sin(Math.PI*come),alpha:ph(0,.10,come),light:1-ph(.04,.34,come)});
  }else if(come>=1){
   const a=still?9:t-LAND,breath=.010*Math.sin(t*2),h=s.hop;
   // she lands, is pressed flat with her eyes shut, and springs up with a twirl to face the token
   let face=s.face,press=.085*h.press,up=h.up*s.high,sway=4.5*Math.sin(t*1.15)+6*glad*Math.sin(t*4.03),flip=1;const twirl=lin(.22,.52,a);
   if(a<.06){face="land";press=.10*a/.06;flip=-1;}else if(a<.22){face="squash";press=.05*Math.sin(Math.PI*lin(.06,.22,a));flip=-1;}
   else if(twirl<1){const q=-Math.cos(Math.PI*ph(.05,.80,twirl));face="laugh";flip=Math.sign(q||1)*Math.max(.14,Math.abs(q));up=arc(twirl)*52;press=.12*(1-ph(0,.25,twirl))-.04*Math.sin(Math.PI*twirl);sway=0;}
   else if(a<.78){press+=.07*Math.sin(Math.PI*lin(.52,.78,a));}
   if(yes>=0){face="laugh";const j=lin(.12,.48,yes);press+=.10*Math.sin(Math.PI*lin(0,.14,yes))-.05*Math.sin(Math.PI*j)+.07*Math.sin(Math.PI*lin(.48,.68,yes));up=Math.max(up,arc(j)*50);}
   shade(1-.45*Math.min(1,up/46));nova(c,art,face,DEN.x,GROUND-up-s.low*46,H0,{sx:1+press*.55-breath*.5,sy:1-press+breath,sway:sway*(1-s.low*.6),flip});
   // yes: she throws a handful of stars, and they carry the bubble off
   if(yes>=0){const u=lin(.20,.52,yes),f=w=>[mix(DEN.x+84,from[0]-R*.4,w),mix(GROUND-190,from[1],w)-arc(w)*120];c.save();c.globalCompositeOperation="screen";
    if(u>0&&u<1)for(let i=0;i<15;i++){const w=u-i*.028;if(w<=0)break;const q=f(w),z=(i?17-.8*i:36)*(.6+.4*rnd(i));glow(c,q[0],q[1],z*2.4,"255,170,245",.6);spark(c,q[0]+(i?rnd(i+5)-.5:0)*34,q[1]+(i?rnd(i+8)-.5:0)*34,z,i%3?"#ffe3fb":"#ffe6b0",i+t*4);}
    const hit=lin(.50,.86,yes);if(hit>0&&hit<1){glow(c,bx,by,size*1.9,"255,200,250",.8*(1-hit));}c.restore();burst(c,from[0],from[1],hit,170);}
  }
  if(!still){puff(c,DEN.x,GROUND+6,lin(LAND,LAND+.6,t));puff(c,NEST.x,GROUND+8,lin(DROP,DROP+.6,t),.95);puff(c,NEST.x,GROUND+8,lin(DROP+.40,DROP+.85,t),.6);
   burst(c,HUB.x,HUB.y,lin(JUMP,JUMP+.55,t),190);burst(c,HUB.x,HUB.y,lin(TOSS,TOSS+.5,t),170);if(yes>=0)burst(c,HUB.x,HUB.y,lin(1.08,1.6,yes),220);}
  // the token, afloat in a bubble of space
  if(toss>0&&seen>.004&&guest){
   const swell=no>=0?1+.10*ph(0,.10,no):1,whole=no>=0?(no<.10?1:0):1,B=size*swell,T=size*.735,k2=size/R;
   if(whole){
    c.save();c.globalAlpha=seen;c.globalCompositeOperation="screen";glow(c,bx,by,B*1.55,sad>.3?"110,140,255":"205,110,255",.50+.14*glad);c.restore();
    c.save();c.globalAlpha=seen;c.translate(bx,by);c.beginPath();c.arc(0,0,B,0,TAU);c.save();c.clip();
    const deep=c.createRadialGradient(-B*.2,-B*.3,B*.1,0,0,B);deep.addColorStop(0,"#4a22a0");deep.addColorStop(.55,"#220d5c");deep.addColorStop(1,"#0e0532");c.fillStyle=deep;c.fillRect(-B,-B,2*B,2*B);
    c.globalCompositeOperation="screen";for(const [a,d,q,rgb] of [[.4,.72,.62,"230,80,220"],[2.6,.70,.66,"70,110,255"],[4.4,.74,.55,"170,70,255"]])glow(c,Math.cos(a+t*.12)*d*B,Math.sin(a+t*.12)*d*B,q*B,rgb,.85);
    for(let i=0;i<26;i++){const a=rnd(i+60)*TAU+t*.12,d=B*(.70+.27*rnd(i+81));spark(c,Math.cos(a)*d,Math.sin(a)*d,(4+7*rnd(i+33)**2)*k2*(.65+.35*Math.sin(t*2+i*2)),i%4?"#fff4ff":"#ffe2a8",i);}
    c.restore();c.restore();}
   c.save();c.globalAlpha=seen;c.translate(bx+(guest.sway=no>=0||yes>=0?guest.sway??0:3*Math.sin(t*.9))*k2,by);
   c.save();c.globalCompositeOperation="source-over";glow(c,0,0,T*1.25,"14,4,44",.7);c.restore();
   c.save();c.rotate(roll);c.beginPath();c.arc(0,0,T,0,TAU);c.clip();const f=T/guest.r;c.drawImage(guest.image,-guest.x*f,-guest.y*f,guest.w*f,guest.h*f);c.restore();c.restore();
   if(whole){c.save();c.globalAlpha=seen;c.translate(bx,by);
    // the glass: a shade at the rim, lights, and a rim that shimmers
    const rim=c.createRadialGradient(0,0,B*.76,0,0,B);rim.addColorStop(0,"rgba(190,130,255,0)");rim.addColorStop(.8,"rgba(196,130,255,.22)");rim.addColorStop(1,"rgba(255,214,255,.62)");c.fillStyle=rim;c.beginPath();c.arc(0,0,B,0,TAU);c.fill();
    const w=t*.35,col=c.createLinearGradient(-B*Math.cos(w),-B*Math.sin(w),B*Math.cos(w),B*Math.sin(w));for(const [q,v] of [[0,"#fff6ff"],[.3,"#ffb8ee"],[.55,"#a99bff"],[.8,"#9fe2ff"],[1,"#fff1cf"]])col.addColorStop(q,v);
    c.strokeStyle=col;c.lineWidth=5*k2;c.beginPath();c.arc(0,0,B,0,TAU);c.stroke();
    c.lineCap="round";c.strokeStyle="rgba(255,255,255,.88)";c.lineWidth=10*k2;c.beginPath();c.arc(0,0,B*.86,Math.PI*1.13,Math.PI*1.35);c.stroke();c.beginPath();c.arc(0,0,B*.86,Math.PI*1.42,Math.PI*1.45);c.stroke();c.strokeStyle="rgba(255,255,255,.38)";c.lineWidth=6*k2;c.beginPath();c.arc(0,0,B*.88,Math.PI*.14,Math.PI*.34);c.stroke();
    if(lit>.004){c.globalAlpha=seen*lit*.8;c.fillStyle="#fbe6ff";c.beginPath();c.arc(0,0,B,0,TAU);c.fill();}
    c.restore();}
   // the pop: the rim tears into pieces, drops fly, and the token has not moved
   const pop=no>=0?lin(.10,.60,no):0;if(pop>0&&pop<1){const e=1-(1-pop)**3;if(pop<.4){c.save();c.globalCompositeOperation="screen";glow(c,bx,by,R*1.7,"235,220,255",.9*(1-pop/.4));c.restore();}c.save();c.translate(bx,by);c.lineCap="round";
    for(let i=0;i<11;i++){const a=i/11*TAU+.2,q=R*(1.04+.26*e),l=.235*(1-.8*pop);c.globalAlpha=1-pop;c.strokeStyle=["#fff3ff","#ffb8ee","#a9c4ff"][i%3];c.lineWidth=13*(1-pop)+1;c.beginPath();c.arc(0,0,q,a-l,a+l);c.stroke();}
    for(let i=0;i<26;i++){const a=i/26*TAU+rnd(i)*.3,q=R*(1.0+(.22+.42*rnd(i+4))*e),z=(8+11*rnd(i+7))*(1-pop);c.globalAlpha=1-pop*.6;if(i%2){c.fillStyle=i%4===1?"#ffd3f6":"#c4d8ff";c.beginPath();c.arc(Math.cos(a)*q,Math.sin(a)*q+26*pop*pop,z,0,TAU);c.fill();}else spark(c,Math.cos(a)*q,Math.sin(a)*q,z*1.9,"#fff6ff",a);}
    c.restore();}
  }
  if(glad>.03)for(let i=0;i<11;i++){const left=i%2,u=frac(rnd(i+40)+t*(.24+.08*rnd(i+3))),x=(left?DEN.x+16:bx)+(rnd(i+17)-.5)*220+Math.sin(t*1.1+i)*8,y=(left?GROUND-250:by-R*.86)-u*96,z=(9+7*rnd(i+23))*Math.sin(Math.PI*u)*glad*(yes>=0?1-ph(0,.3,yes):1);glow(c,x,y,z*2.6,"255,110,190",.35*glad);heart(c,x,y,z,i%3?"#ff9fd2":"#ffd0e8",.12*Math.sin(t*1.4+i));}
 }
 if(s.low>.5){for(let i=0;i<2;i++){const u=frac(t*.42+i*.5),x=DEN.x+(i?103:59),y=GROUND-46*s.low-(i?38:33)+u*u*17,z=4.6*Math.sin(Math.PI*u)**.6*(s.low-.5)*2;c.fillStyle="rgba(120,176,255,.95)";c.beginPath();c.moveTo(x,y-z*2);c.bezierCurveTo(x+z*1.3,y,x+z,y+z*1.2,x,y+z*1.2);c.bezierCurveTo(x-z,y+z*1.2,x-z*1.3,y,x,y-z*2);c.fill();}}
 // the bank in front, over their feet
 bank(c,sky,BANK,{...banks,back:0,y:GROUND+30+rise});
 for(let i=0;i<14;i++){const u=frac(rnd(i+70)+t*(.03+.03*rnd(i))),x=HUB.x+(rnd(i+11)-.5)*940+Math.sin(t*.5+i)*12,y=GROUND+40-u*440,z=(3+6*rnd(i+5))*Math.sin(Math.PI*u)*cloud;glow(c,x,y,z*2.6,"190,130,255",.4);spark(c,x,y,z,i%4?"#f6e6ff":"#ffe3ac",i);}
 // it opens and closes with a soft light
 const wake=Math.sin(Math.PI*lin(0,.8,t)),wink=Math.sin(Math.PI*(no>=0?lin(.6,1.2,no):yes>=0?lin(1.35,1.95,yes):0)),f=Math.max(wake*.7,wink*.55);
 if(f>.004&&!s.still){c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,HUB.y,300*f,"235,170,255",f);c.restore();spark(c,HUB.x,HUB.y,96*f,"#fffaff",0);}
}
/** The galaxy for a graphics card that cannot draw the real one. */
function plainGalaxy(c,s){const r=HUB.r*s.open;if(r<2)return;glow(c,HUB.x,HUB.y,r*1.8,"150,80,255",.5);const g=c.createRadialGradient(HUB.x,HUB.y,0,HUB.x,HUB.y,r);g.addColorStop(0,"#fff0fb");g.addColorStop(.2,"#b06bff");g.addColorStop(.7,"#2c1270");g.addColorStop(1,"#ffc6f5");c.fillStyle=g;c.beginPath();c.arc(HUB.x,HUB.y,r,0,TAU);c.fill();
 c.save();c.translate(HUB.x,HUB.y);c.rotate(-s.spin);c.lineWidth=5;for(let i=0;i<6;i++){c.rotate(TAU/6);c.strokeStyle=i%2?"#ff9df0aa":"#8f6bffaa";c.beginPath();for(let q=0;q<=1;q+=.05){const a=q*2.6;c.lineTo(Math.cos(a)*r*q,Math.sin(a)*r*q);}c.stroke();}c.restore();}
let font=null;const letters=()=>font??=Promise.all([["libertinus","400"],["cormorant","600"]].map(async([file,weight])=>{const f=new FontFace("Nova Invitation",`url("${new URL("../../assets/nova/fonts/"+file+".woff2",import.meta.url).href}")`,{weight});document.fonts.add(await f.load());})).catch(()=>{});
const sheets=()=>Promise.all(["keep-poses.webp","leave-poses.webp","leap.webp"].map(readArt)).then(([keep,leave,leap])=>({keep,leave,leap}));
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const letterRow=(cls,text,from)=>{const p=node("p",cls);p.setAttribute("aria-hidden","true");let i=0;if(cls==="big")p.append(node("i"));for(const w of text.split(" ")){const s=node("span","w");for(const ch of w){const b=node("b","",ch);if(b.textContent==="?")b.className="ask";b.style.setProperty("--in",(from+.021*i)+"s");i++;s.append(b);}p.append(s," ");}if(cls==="big")p.append(node("i"));return p;};
// the first of these that can be shown; a moving token moves here too
async function readPicture(list){for(const src of list){if(!src)continue;const got=await new Promise(done=>{
  if(/\.(webm|mp4|m4v|ogv)(\?|$)/i.test(src)){const v=document.createElement("video");v.muted=v.loop=v.playsInline=true;v.onloadeddata=()=>{v.play().catch(()=>{});done(v);};v.onerror=()=>done(null);setTimeout(done,2500,null);v.src=src;}
  else{const i=new Image();i.onload=()=>done(i);i.onerror=()=>done(null);i.src=src;}});if(got)return got;}
 return readArt("passage-orb.webp").catch(()=>null);}
let open=null;
/** picture: the character's token, or a list to try in turn. */
/** Ask a player whether Nova may take their character along. onReply(true or false) is called once, never after remove().
 *  onShow: called as it opens (for the sound). */
export function askWilling({name,picture,onReply,onShow}){
 let gone=false,shut=null;const reply=v=>{if(gone)return;gone=true;onReply(v);};
 (async()=>{
  const ready=Promise.all([sheets().catch(()=>null),letters(),readPicture([picture].flat())]);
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
 const dlg=node("div","nova-invite"),stage=node("div","nova-invite-stage"),sky=art?galaxy():null,front=art?node("canvas"):null;dlg.tabIndex=-1;dlg.popover="manual";dlg.setAttribute("role","alertdialog");dlg.setAttribute("aria-label",WORDS.join(" ")+(name?" ("+name+")":""));
 const say=node("div","nova-invite-say");say.append(letterRow("small",WORDS[0],.95),letterRow("big",WORDS[1],1.75));
 const row=node("div","nova-invite-row"),yes=node("button","nova-invite-yes"),no=node("button","nova-invite-no");
 for(const [b,text,plate] of [[yes,"Yes","choice-yes.webp"],[no,"No","choice-no.webp"]]){const i=node("img");i.alt=text;i.draggable=false;i.src=new URL("../../assets/nova/"+plate,import.meta.url).href;b.type="button";b.setAttribute("aria-label",text);b.append(i,node("i"));row.append(b);}
 stage.append(node("div","nova-invite-dusk"),node("div","nova-invite-card"));if(sky)stage.append(sky.el);if(front)stage.append(front);stage.append(say,row);dlg.append(stage);if(calm)dlg.classList.add("still");
 const guest=readToken(image);
 let mood=0,spin=0,want=null,hover=null,focus=null,raf=0,last=performance.now(),answer=null,said=0,closed=false,fine=1,slow=0,face="calm",heed=null,since=0,level=0,stepped=0,low=0,jump=-9,joy=false,idle=0,give=0;const began=last;
 const end=()=>{if(closed)return;closed=true;cancelAnimationFrame(raf);sky?.end();image?.pause?.();removeEventListener("resize",place);dlg.remove();resolve();};
 function decide(v){if(answer!==null)return;answer=v;said=performance.now();dlg.classList.add(v?"yes":"no");{const p=letterRow("big",REPLIES[v?0:1],.18);p.classList.add("nova-invite-reply");stage.append(p);}yes.disabled=no.disabled=true;want=v?"stay":"end";if(v)level=0;
  if(calm||!art){reply(v);end();return;}
  setTimeout(()=>reply(v),v?860:420);setTimeout(()=>dlg.classList.add("gone"),v?1720:1270);setTimeout(end,(v?YES:NO)*1000);}
 // at the bottom, in the middle, and clear of the hotbar
 function place(){const bar=document.querySelector("#hotbar")?.getBoundingClientRect(),up=bar&&bar.width&&bar.bottom>innerHeight-40&&bar.height<140?innerHeight-bar.top:0;dlg.style.bottom=Math.round(up+8)+"px";}
 const feel=()=>{if(answer===null)want=hover??focus;};
 for(const [b,v,m] of [[yes,true,"stay"],[no,false,"end"]]){b.onclick=e=>{e.stopPropagation();decide(v);};b.onpointerenter=()=>{hover=m;feel();};b.onpointerleave=()=>{if(hover===m)hover=null;feel();};b.onfocus=()=>{focus=b.matches(":focus-visible")?m:null;feel();};b.onblur=()=>{focus=null;feel();};}
 dlg.addEventListener("cancel",e=>{e.preventDefault();decide(false);});
 dlg.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Escape"){e.preventDefault();decide(false);}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();(e.key==="ArrowLeft"?yes:no).focus({focusVisible:true});}});
 for(const n of ["contextmenu","pointerdown","wheel"])dlg.addEventListener(n,e=>{e.stopPropagation();if(n==="contextmenu")e.preventDefault();},{passive:false});
 handle(()=>{if(answer===null)end();});                           // called off; a farewell that has begun is played to its end
 function frame(now){
  if(closed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;const t=calm?9:(now-began)/1000;
  // she minds a choice only once the mouse rests on it
  if(want!==heed){since+=dt;if(since>.10||answer!==null||calm){heed=want;since=0;}}else since=0;
  const goal=heed==="stay"?1:heed==="end"?-1:0;mood=calm?goal:mood+(goal-mood)*(1-Math.exp(-dt*4.2));
  const y=answer===true?(now-said)/1000:-1,n=answer===false?(now-said)/1000:-1,gulp=y>=0?soft(.1,1.2,y):0;spin+=dt*(.30+.28*Math.max(0,mood)-.14*Math.max(0,-mood)+1.7*gulp)*(calm?0:1);
  // her little play: hops while she is welcome, one now and then while she waits, and down on the cloud when she is not
  const LONG=joy?.62:.70,free=t-jump>=LONG,down=heed==="end";
  if(calm){level=down?4:0;low=down?1:0;}
  else if(t>LAND+.80&&y<0){
   if(free){if(heed==="stay"&&!level){jump=t;joy=true;}else if(!level&&!down){if(!idle)idle=t+2.6;if(t>idle){jump=t;joy=false;idle=t+4.6;}}}
   if(t-stepped>.085&&(down?free&&level<4:level>0)){level+=down?1:-1;stepped=t;}
   low+=((level/4)-low)*(1-Math.exp(-dt*11));
  }
  const air=calm?1:clamp((t-jump)/LONG),leapt=hop(air);give+=((air>.76&&air<1?1:0)-give)*(1-Math.exp(-dt*14));
  face=level?(level===4&&!calm&&t%3.9<.17?"sob":"sad"+level):!calm&&t<LAND+1.5?"laugh":air<1?(air>.2&&air<.9?"laugh":"glad"):heed==="stay"?"glad":"calm";
  const shut=n>=0?1-soft(.45,1.15,n):y>=0?(1+.12*Math.sin(Math.PI*lin(.95,1.35,y)))*(1-soft(1.25,1.80,y)):1;
  if(!calm&&t>1){slow=dt>.036?slow+1:Math.max(0,slow-.5);if(slow>14&&fine>.5){fine*=.8;slow=0;}}
  const VW=stage.clientWidth||1,VH=stage.clientHeight||1,scale=VW/W,d=Math.min(2.5,Math.max(1.5,devicePixelRatio||1))*fine,fw=Math.round(VW*d),fh=Math.round(VH*d);
  const s={t,mood,spin,gulp,yes:y,no:n,still:calm,face,hop:leapt,high:joy?34:46,low,give,beat:.5-.5*Math.cos(t*4.03*2),view:{x:0,y:0,w:W,h:VH/scale},density:d*scale,gateIn:calm?1:out(.12,.95,t),gateOut:n>=0?1-soft(.45,1.1,n):y>=0?1-soft(1.2,1.75,y):1,open:Math.max(0,(calm?1:out(.05,.80,t))*shut*(1+.03*Math.max(0,mood)-.07*Math.max(0,-mood)+.006*Math.sin(t*1.2)))};
  if(front.width!==fw||front.height!==fh){front.width=fw;front.height=fh;}const c=front.getContext("2d");c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,fw,fh);c.setTransform(d*scale,0,0,d*scale,0,0);c.imageSmoothingQuality="high";
  sky?.size(fw,fh);if(!sky||sky.lost())plainGalaxy(c,s);
  paintInvitation(c,art,guest,s,sky);sky?.draw(s);
 }
 document.body.append(dlg);place();addEventListener("resize",place);dlg.showPopover?.();            // it takes no focus: it may appear while somebody types or moves
 try{onShow?.();}catch{ /* silent */ }
 if(art)raf=requestAnimationFrame(frame);else dlg.classList.add("plain","still");
});}
