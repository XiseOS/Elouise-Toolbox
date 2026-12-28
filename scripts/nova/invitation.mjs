// "Are you willing?" What a player sees when Nova wants to take their character through space: a gilded gate opens on their screen onto a
// small galaxy, she floats out of it, and their own token hovers beside her as a bubble whose starlight is already drifting into the gate.
// Yes: both are drawn in, and the view follows them through. No: the bubble floats off, she turns to starlight and the gate closes.
// One calm movement at a time: nothing springs, shakes or changes its drawing halfway.
import {dismissal,readArt} from "./ui.mjs";
const W=1200,H=880,HUB={x:600,y:318,r:182},GROUND=546,DEN={x:366,y:GROUND},NEST={x:838,y:356,r:136},LAND=1.75,YES=1.95,NO=1.75;
const TAU=Math.PI*2,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lin=(a,b,t)=>clamp((t-a)/(b-a)),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x);},mix=(a,b,k)=>a+(b-a)*k;
const soft=(a,b,t)=>{const x=lin(a,b,t);return x*x*x*(x*(x*6-15)+10);},out=(a,b,t)=>1-(1-lin(a,b,t))**3,rnd=i=>{const x=Math.sin(i*127.1+3.3)*43758.5453;return x-Math.floor(x);},frac=x=>x-Math.floor(x);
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
// her drawings that share one body: only her head and ears move between them
const POSES={calm:{sheet:"keep",frame:2,foot:486},glad:{sheet:"keep",frame:3,foot:486},laugh:{sheet:"keep",frame:4,foot:486},sad:{sheet:"leave",frame:1,foot:497}};
/** Nova at her feet | h: height of the whole cell, sway: how far her head and tail lean, in units, light: how far she is made of light */
let bent=null;
function nova(c,art,name,x,y,h,{sx=1,sy=1,alpha=1,sway=0,light=0}={}){
 if(alpha<=.004)return;const {sheet,frame,foot}=POSES[name],img=art[sheet],[u,v]=cell(frame),k=h/512,Q=640,edge=(Q-512)/2;bent??=document.createElement("canvas");if(bent.width!==Q){bent.width=Q;bent.height=512;}
 const b=bent.getContext("2d");b.globalCompositeOperation="source-over";b.clearRect(0,0,Q,512);for(let y=0;y<512;y+=4)b.drawImage(img,u,v+y,512,4,edge+sway/k*Math.max(0,(foot-y-2)/foot)**1.7,y,512,4);
 if(light>.004){b.globalCompositeOperation="source-atop";const g=b.createLinearGradient(0,0,0,512),a=.80*clamp(light);g.addColorStop(0,`rgba(255,232,255,${a})`);g.addColorStop(1,`rgba(190,120,255,${a})`);b.fillStyle=g;b.fillRect(0,0,Q,512);}
 c.save();c.globalAlpha*=alpha;c.translate(x,y);c.scale(sx,sy);c.drawImage(bent,-(256+edge)*k,-foot*k,Q*k,512*k);c.restore();}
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
/** Everything in front of the galaxy. s: {t, mood, yes, no: seconds since the answer or -1, still, zoom: the flight through, px, py: how far the nearest things lean after the mouse, face, dip} */
export function paintInvitation(c,art,guest,s,sky){
 const {t,yes,no,density}=s,glad=Math.max(0,s.mood),sad=Math.max(0,-s.mood),k=out(.1,1.15,t),leave=yes>=0?soft(.75,1.25,yes):no>=0?soft(.75,1.45,no):0,cloud=k*(1-leave);
 const banks={t,mood:s.mood,k:mix(.9,1,k),show:cloud,density},rise=(1-k)*46;
 // things nearer to the eye lean further, and pass by sooner
 const layer=(near,draw,rush=near)=>{const z=1+(s.zoom-1)*rush;c.save();c.translate(HUB.x+s.px*near,HUB.y+s.py*near);c.scale(z,z);c.translate(-HUB.x,-HUB.y);draw();c.restore();};
 layer(.12,()=>{for(let i=0;i<46;i++){const x=s.view.x+rnd(i+200)*s.view.w,y=s.view.y+rnd(i+320)*s.view.h,z=(1.6+4*rnd(i+90)**2)*(.75+.25*Math.sin(t*(.5+.5*rnd(i))+i*2))*k*(1-leave);spark(c,x,y,z,i%5?"rgba(226,208,255,.7)":"rgba(255,226,176,.8)",i);}});
 layer(.35,()=>gate(c,s),1);
 layer(.8,()=>{c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,GROUND+10,480,sad>.3?"70,90,190":"150,70,230",.34*cloud);c.restore();bank(c,sky,REAR,{...banks,back:1,y:GROUND+22+rise});});
 layer(1,()=>{
  // where the token is: one slow breath of floating, and a slow longing for the gate
  const here=soft(1.15,2.15,t),longing=.5-.5*Math.cos(Math.max(0,t-2)*TAU/5.2),R=NEST.r,nx=NEST.x-(10*longing+20*glad)*(1-sad)+16*sad,ny=NEST.y+7*Math.sin(t*1.05)+10*sad-6*glad,pull=yes>=0?soft(.05,.98,yes):0,off=no>=0?soft(-.15,1.0,no):0;
  // both are drawn in on a quarter turn, slow at first
  const into=(x,y,p,way)=>{const a=way*p*1.5,q=1-p,dx=x-HUB.x,dy=y-HUB.y;return [HUB.x+(dx*Math.cos(a)-dy*Math.sin(a))*q,HUB.y+(dx*Math.sin(a)+dy*Math.cos(a))*q];};
  const [bx0,by0]=into(nx,ny,pull,-1),bx=bx0+70*off,by=by0-36*off,size=R*mix(.86,1,here)*mix(1,.07,pull)*mix(1,.9,off),seen=here*(1-soft(.74,.95,pull))*(1-soft(.25,.95,off));
  // its starlight drifts into the gate, the way it would go itself
  const flow=ph(1.9,2.9,t)*(1-.8*sad)*(yes>=0?1-ph(.5,.95,yes):no>=0?1-ph(0,.4,no):1);
  if(flow>.01){
   const path=(u,o)=>{const a0=Math.atan2(by-HUB.y,bx-HUB.x)+o*.34,d0=Math.hypot(bx-HUB.x,by-HUB.y)-size*.62,a=a0-u*u*(2.5+o*.35),d=mix(d0,16,u**.92);return [HUB.x+Math.cos(a)*d,HUB.y+Math.sin(a)*d];};
   c.save();c.globalCompositeOperation="screen";
   for(const [o,w,col,al] of [[-.9,24,"#7a3cff",.30],[.9,24,"#d057ff",.26],[0,40,"#a24dff",.26],[-.45,5,"#ffb7f0",.62],[.55,4,"#c9c2ff",.60],[.05,3,"#fff6ff",.85]]){const A=[],B=[];
    for(let i=0;i<=40;i++){const u=i/40,p=path(u,o),q=path(Math.min(1,u+.01),o),d=Math.hypot(q[0]-p[0],q[1]-p[1])||1,h=w*.5*Math.sin(Math.PI*clamp(u*.96+.02))**.8*(1-.45*u),X=-(q[1]-p[1])/d*h,Y=(q[0]-p[0])/d*h;A.push([p[0]+X,p[1]+Y]);B.unshift([p[0]-X,p[1]-Y]);}
    c.globalAlpha=al*flow*(1+.25*glad);c.fillStyle=col;c.beginPath();for(const q of A.concat(B))c.lineTo(...q);c.closePath();c.fill();}
   c.globalAlpha=1;for(let i=0;i<26;i++){const u=frac(rnd(i)+t*(.13+.05*rnd(i+9))),p=path(u,(rnd(i+31)-.5)*2.6),z=(5+9*rnd(i+4)**2)*flow*Math.sin(Math.PI*u)**.6*(1-.4*u);glow(c,p[0],p[1],z*2.6,"235,150,255",.5*flow);spark(c,p[0],p[1],z,i%3?"#fff6ff":"#ffe3a6",i+t*.3);}
   c.restore();}
  // Nova: she floats out of the gate as light, and becomes herself on the way
  const come=s.still?1:soft(.62,LAND,t),go=yes>=0?soft(.16,1.0,yes):0,fade=no>=0?soft(.05,1.0,no):0,H0=368,mid=170;
  if(come>0){
   let [x,y]=[mix(HUB.x,DEN.x,come),mix(HUB.y+10,GROUND-mid,come)-Math.sin(Math.PI*come)*34];if(go>0)[x,y]=into(x,y,go,-1);
   const z=mix(.10,1,come)*mix(1,.06,go),breath=.008*Math.sin(t*1.7)*(1-go),touch=s.still?0:.022*Math.sin(Math.PI*lin(LAND-.12,LAND+.5,t)),dip=s.dip+touch,light=Math.max(1-soft(.35,.95,come),soft(.25,.95,go),fade*.9);
   c.save();c.globalAlpha=.40*soft(.75,1,come)*(1-soft(0,.35,go))*(1-fade)*cloud;c.fillStyle="#1c0c4a";c.beginPath();c.ellipse(DEN.x+4,GROUND-2,118,14,0,0,TAU);c.fill();c.restore();
   const halo=Math.max(1-soft(.7,1,come),soft(.15,.6,go)*(1-soft(.9,1,go)),Math.sin(Math.PI*fade));if(halo>.01){c.save();c.globalCompositeOperation="screen";glow(c,x,y,230*z+30,"222,140,255",.6*halo);c.restore();}
   nova(c,art,s.face,x,y+mid*z-fade*14,H0*z,{sx:1+dip*.6-breath*.5,sy:1-dip+breath,alpha:ph(0,.16,come)*(1-soft(.74,.95,go))*(1-soft(.35,1,fade)),light,sway:(4.5*Math.sin(t*.95)+5*glad*Math.sin(t*1.9))*(1-go)});
   // starlight she sheds as she comes, and as she goes
   c.save();c.globalCompositeOperation="screen";const shed=come<1?Math.sin(Math.PI*come):go>0?Math.sin(Math.PI*go):0;
   if(shed>.01)for(let i=0;i<18;i++){const p=clamp((go>0?go:come)-.02-i*.014);let q=[mix(HUB.x,DEN.x,go>0?1:p),mix(HUB.y+10,GROUND-mid,go>0?1:p)-(go>0?0:Math.sin(Math.PI*p)*34)];if(go>0)q=into(q[0],q[1],p,-1);const w=(1-i/20)*shed*(z*.6+.4);spark(c,q[0]+(rnd(i+5)-.5)*150*z,q[1]+(rnd(i+8)-.5)*190*z,(5+9*rnd(i))*w,i%3?"#ffdcff":"#ffe6b4",i);}
   if(fade>0&&fade<1)for(let i=0;i<34;i++){const u=clamp(fade*1.7-rnd(i+2)*.7);if(u>0&&u<1)spark(c,DEN.x+(rnd(i+5)-.5)*220+(HUB.x-DEN.x)*.5*u*u,GROUND-20-rnd(i+8)*270-90*u,(5+9*rnd(i))*Math.sin(Math.PI*u),i%3?"#dfe4ff":"#ffe6b4",i);}
   c.restore();
  }
  // the token is the bubble
  if(seen>0&&guest){
   c.save();c.globalAlpha=seen;c.globalCompositeOperation="screen";glow(c,bx,by,size*1.62,sad>.3?"110,140,255":"205,110,255",.50+.14*glad);c.restore();
   c.save();c.globalAlpha=seen;c.translate(bx,by);
   const glass=c.createRadialGradient(0,-size*.2,size*.2,0,0,size);glass.addColorStop(0,"rgba(120,80,210,.30)");glass.addColorStop(1,"rgba(60,24,140,.62)");c.fillStyle=glass;c.beginPath();c.arc(0,0,size,0,TAU);c.fill();
   c.save();c.beginPath();c.arc(0,0,size*(guest.round?.955:1),0,TAU);c.clip();const f=size*(guest.round?.955:.945)/guest.r;c.drawImage(guest.image,-guest.x*f,-guest.y*f,guest.w*f,guest.h*f);c.restore();
   // glass over it: a shade at the rim, two lights, a rim that shimmers
   const rim=c.createRadialGradient(0,0,size*.74,0,0,size);rim.addColorStop(0,"rgba(190,130,255,0)");rim.addColorStop(.8,"rgba(196,130,255,.22)");rim.addColorStop(1,"rgba(255,214,255,.60)");c.fillStyle=rim;c.beginPath();c.arc(0,0,size,0,TAU);c.fill();
   const w=t*.35,col=c.createLinearGradient(-size*Math.cos(w),-size*Math.sin(w),size*Math.cos(w),size*Math.sin(w));for(const [q,v] of [[0,"#fff6ff"],[.3,"#ffb8ee"],[.55,"#a99bff"],[.8,"#9fe2ff"],[1,"#fff1cf"]])col.addColorStop(q,v);
   c.strokeStyle=col;c.lineWidth=4*size/R;c.beginPath();c.arc(0,0,size,0,TAU);c.stroke();
   c.lineCap="round";c.strokeStyle="rgba(255,255,255,.80)";c.lineWidth=7*size/R;c.beginPath();c.arc(0,0,size*.885,Math.PI*1.13,Math.PI*1.33);c.stroke();c.beginPath();c.arc(0,0,size*.885,Math.PI*1.39,Math.PI*1.415);c.stroke();c.strokeStyle="rgba(255,255,255,.32)";c.lineWidth=4*size/R;c.beginPath();c.arc(0,0,size*.90,Math.PI*.14,Math.PI*.32);c.stroke();
   const lit=Math.max(1-soft(.35,1,here),soft(.35,.95,pull));if(lit>.004){c.globalAlpha=seen*lit*.8;c.fillStyle="#fbe6ff";c.beginPath();c.arc(0,0,size,0,TAU);c.fill();}
   c.restore();
  }
  if(glad>.03)for(let i=0;i<7;i++){const left=i%2,u=frac(rnd(i+40)+t*(.17+.05*rnd(i+3))),x=(left?DEN.x+16:bx)+(rnd(i+17)-.5)*220+Math.sin(t*1.1+i)*8,y=(left?GROUND-250:by-R*.86)-u*96,z=(9+7*rnd(i+23))*Math.sin(Math.PI*u)*glad*(yes>=0?1-ph(0,.35,yes):1);glow(c,x,y,z*2.6,"255,110,190",.35*glad);heart(c,x,y,z,i%3?"#ff9fd2":"#ffd0e8",.12*Math.sin(t*1.4+i));}
 });
 // the bank in front, over their feet
 layer(1.45,()=>bank(c,sky,BANK,{...banks,back:0,y:GROUND+30+rise}));
 layer(1.1,()=>{for(let i=0;i<14;i++){const u=frac(rnd(i+70)+t*(.03+.03*rnd(i))),x=HUB.x+(rnd(i+11)-.5)*940+Math.sin(t*.5+i)*12,y=GROUND+40-u*440,z=(3+6*rnd(i+5))*Math.sin(Math.PI*u)*cloud;glow(c,x,y,z*2.6,"190,130,255",.4);spark(c,x,y,z,i%4?"#f6e6ff":"#ffe3ac",i);}});
 // it opens and closes with a soft light, and the way through is one long bloom
 const wake=Math.sin(Math.PI*lin(0,1,t)),wink=no>=0?Math.sin(Math.PI*lin(.8,1.5,no)):0,f=Math.max(wake*.7,wink*.55);
 if(f>.004&&!s.still){c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,HUB.y,300*f,"235,170,255",f);c.restore();spark(c,HUB.x,HUB.y,96*f,"#fffaff",0);}
 if(yes>.7){const u=lin(.7,1.9,yes),far=Math.hypot(s.view.w,s.view.h)*.62;c.save();c.globalCompositeOperation="screen";c.lineCap="round";c.translate(HUB.x,HUB.y);
  for(let i=0;i<44;i++){const v=lin(rnd(i)*.45,rnd(i)*.45+.55,u);if(v<=0||v>=1)continue;const a=i/44*TAU+rnd(i+9)*.12,r0=far*v**2.4+40,len=30+260*v*v,x0=Math.cos(a),y0=Math.sin(a),g=c.createLinearGradient(x0*r0,y0*r0,x0*(r0+len),y0*(r0+len)),q=["255,240,255","255,193,244","182,156,255","159,216,255"][i%4];g.addColorStop(0,`rgba(${q},0)`);g.addColorStop(1,`rgba(${q},.75)`);c.globalAlpha=Math.sin(Math.PI*v);c.strokeStyle=g;c.lineWidth=1.4+3.6*v;c.beginPath();c.moveTo(x0*r0,y0*r0);c.lineTo(x0*(r0+len),y0*(r0+len));c.stroke();}
  c.restore();c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,HUB.y,mix(60,far*.95,soft(0,1,u)),"246,216,255",.9*soft(0,.45,u));c.restore();}
}
/** The galaxy for a graphics card that cannot draw the real one. */
function plainGalaxy(c,s){const r=HUB.r*s.open;if(r<2)return;glow(c,HUB.x,HUB.y,r*1.8,"150,80,255",.5);const g=c.createRadialGradient(HUB.x,HUB.y,0,HUB.x,HUB.y,r);g.addColorStop(0,"#fff0fb");g.addColorStop(.2,"#b06bff");g.addColorStop(.7,"#2c1270");g.addColorStop(1,"#ffc6f5");c.fillStyle=g;c.beginPath();c.arc(HUB.x,HUB.y,r,0,TAU);c.fill();
 c.save();c.translate(HUB.x,HUB.y);c.rotate(-s.spin);c.lineWidth=5;for(let i=0;i<6;i++){c.rotate(TAU/6);c.strokeStyle=i%2?"#ff9df0aa":"#8f6bffaa";c.beginPath();for(let q=0;q<=1;q+=.05){const a=q*2.6;c.lineTo(Math.cos(a)*r*q,Math.sin(a)*r*q);}c.stroke();}c.restore();}
let font=null;const letters=()=>font??=Promise.all([["libertinus","400"],["cormorant","600"]].map(async([file,weight])=>{const f=new FontFace("Nova Invitation",`url("${new URL("../../assets/nova/fonts/"+file+".woff2",import.meta.url).href}")`,{weight});document.fonts.add(await f.load());})).catch(()=>{});
const sheets=()=>Promise.all(["keep-poses.webp","leave-poses.webp"].map(readArt)).then(([keep,leave])=>({keep,leave}));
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
 const dlg=node("dialog","nova-invite"),stage=node("div","nova-invite-stage"),sky=art?galaxy():null,front=art?node("canvas"):null;dlg.tabIndex=-1;dlg.setAttribute("aria-label",WORDS.join(" ")+(name?" ("+name+")":""));
 const say=node("div","nova-invite-say");say.append(letterRow("small",WORDS[0],1.5),letterRow("big",WORDS[1],2.25));
 const row=node("div","nova-invite-row"),yes=node("button","nova-invite-yes"),no=node("button","nova-invite-no");
 for(const [b,text,plate] of [[yes,"Yes","choice-yes.webp"],[no,"No","choice-no.webp"]]){const i=node("img");i.alt=text;i.draggable=false;i.src=new URL("../../assets/nova/"+plate,import.meta.url).href;b.type="button";b.setAttribute("aria-label",text);b.append(i,node("i"));row.append(b);}
 if(sky)dlg.append(sky.el);if(front)dlg.append(front);stage.append(say,row);dlg.append(stage);if(calm)dlg.classList.add("still");
 const guest=readToken(image);
 let mood=0,spin=0,want=null,hover=null,focus=null,raf=0,last=performance.now(),answer=null,said=0,closed=false,px=0,py=0,mx=0,my=0,fine=1,slow=0,face="calm",next="calm",turned=-9,heed=null,since=0;const began=last;
 const end=()=>{if(closed)return;closed=true;cancelAnimationFrame(raf);sky?.end();image?.pause?.();if(dlg.open)dlg.close();dlg.remove();resolve();};
 function decide(v){if(answer!==null)return;answer=v;said=performance.now();dlg.classList.add(v?"yes":"no");yes.disabled=no.disabled=true;want=v?"stay":"end";
  if(calm||!art){reply(v);end();return;}
  setTimeout(()=>reply(v),v?620:420);setTimeout(()=>dlg.classList.add("gone"),v?1400:1220);setTimeout(end,(v?YES:NO)*1000);}
 const feel=()=>{if(answer===null)want=hover??focus;};
 for(const [b,v,m] of [[yes,true,"stay"],[no,false,"end"]]){b.onclick=e=>{e.stopPropagation();decide(v);};b.onpointerenter=()=>{hover=m;feel();};b.onpointerleave=()=>{if(hover===m)hover=null;feel();};b.onfocus=()=>{focus=b.matches(":focus-visible")?m:null;feel();};b.onblur=()=>{focus=null;feel();};}
 dlg.addEventListener("cancel",e=>{e.preventDefault();decide(false);});
 dlg.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Escape"){e.preventDefault();decide(false);}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();(e.key==="ArrowLeft"?yes:no).focus({focusVisible:true});}});
 for(const n of ["contextmenu","pointerdown","wheel"])dlg.addEventListener(n,e=>{e.stopPropagation();if(n==="contextmenu")e.preventDefault();},{passive:false});
 dlg.addEventListener("pointermove",e=>{if(calm||e.pointerType==="touch")return;mx=e.clientX/innerWidth*2-1;my=e.clientY/innerHeight*2-1;});
 handle(()=>{if(answer===null)end();});                           // called off; a farewell that has begun is played to its end
 function frame(now){
  if(closed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;const t=calm?9:(now-began)/1000;
  // she minds a choice only once the mouse rests on it
  if(want!==heed){since+=dt;if(since>.10||answer!==null||calm){heed=want;since=0;}}else since=0;
  const goal=heed==="stay"?1:heed==="end"?-1:0;mood=calm?goal:mood+(goal-mood)*(1-Math.exp(-dt*4.2));
  const y=answer===true?(now-said)/1000:-1,n=answer===false?(now-said)/1000:-1,gulp=y>=0?soft(.1,1.1,y):0,ease=1-Math.exp(-dt*2.6);spin+=dt*(.30+.28*Math.max(0,mood)-.14*Math.max(0,-mood)+1.7*gulp)*(calm?0:1);
  px+=(-mx*9-px)*ease;py+=(-my*5-py)*ease;
  // a new face comes at the bottom of a small bow, where the change of drawing cannot be seen
  const u=calm?1:(t-turned)/.34,laugh=heed==="stay"&&!calm&&u>1&&(t-turned)%4.4>3.6,mine=heed==="stay"?laugh||(face==="laugh"&&(t-turned)%4.4>3.6)?"laugh":"glad":heed==="end"?"sad":"calm";
  if(u>=1&&t>LAND+.1){if((face==="glad"||face==="laugh")&&(mine==="glad"||mine==="laugh"))face=next=mine;else if(mine!==next){next=mine;turned=t;}}
  const v=clamp((t-turned)/.34);if(calm||v>=.45)face=next;const dip=calm?0:.045*Math.sin(Math.PI*v**.85)*(v<1);
  const shut=n>=0?1-soft(.4,1.35,n):1;
  // the picture is as large as the window; its own 1200 by 880 lie on the stage
  if(!calm&&t>1){slow=dt>.036?slow+1:Math.max(0,slow-.5);if(slow>14&&fine>.45){fine*=.78;slow=0;}}
  const box=stage.getBoundingClientRect(),scale=box.width/W||1,d=Math.min(2,devicePixelRatio||1),VW=innerWidth,VH=innerHeight,few=(max)=>Math.min(d,Math.sqrt(max/(VW*VH))),fq=few(3.2e6*fine),gq=Math.min(few(1.15e6*fine),1.5);
  const fw=Math.round(VW*fq),fh=Math.round(VH*fq),view={x:-box.left/scale,y:-box.top/scale,w:VW/scale,h:VH/scale};
  const s={t,mood,spin,gulp,yes:y,no:n,still:calm,px,py,face,dip,view,density:gq*scale,zoom:y>=0?Math.exp(2.7*soft(.55,2.05,y)):1,gateIn:calm?1:out(.25,1.5,t),gateOut:n>=0?1-soft(.4,1.2,n):1,open:Math.max(0,(calm?1:out(.12,1.35,t))*shut*(1+.03*Math.max(0,mood)-.07*Math.max(0,-mood)+.006*Math.sin(t*1.2)))};
  if(front.width!==fw||front.height!==fh){front.width=fw;front.height=fh;}const c=front.getContext("2d");c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,fw,fh);c.setTransform(fq*scale,0,0,fq*scale,box.left*fq,box.top*fq);c.imageSmoothingQuality="high";
  sky?.size(Math.round(VW*gq),Math.round(VH*gq));if(!sky||sky.lost())plainGalaxy(c,s);
  paintInvitation(c,art,guest,s,sky);sky?.draw(s);
 }
 document.body.append(dlg);dlg.showModal();dlg.focus();            // no button is ready to be pressed: it may appear while somebody types
 try{onShow?.();}catch{ /* silent */ }
 if(art)raf=requestAnimationFrame(frame);else dlg.classList.add("plain","still");
});}
