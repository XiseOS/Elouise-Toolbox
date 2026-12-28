// "Are you willing?" What a player sees when Nova wants to take their character through space: a small galaxy opens on their screen,
// she jumps out of it, and their character floats beside her in a bubble of starlight that keeps being tugged toward the way through.
// Yes: both dive in and it closes to a star. No: she is sad, the bubble drifts down and the galaxy folds up.
import {createPerformance,samplePerformance} from "./reactions.mjs";
import {dismissal,readArt} from "./ui.mjs";
const W=1200,H=880,HUB={x:600,y:322,r:206},GROUND=546,DEN={x:366,y:GROUND},NEST={x:846,y:384},OPEN=1.5,LAND=1.02,YES=1.55,NO=1.35;
const TAU=Math.PI*2,clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lin=(a,b,t)=>clamp((t-a)/(b-a)),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x);},mix=(a,b,k)=>a+(b-a)*k;
const back=x=>{const c=1.9;return 1+(c+1)*(x-1)**3+c*(x-1)**2;},rnd=i=>{const x=Math.sin(i*127.1+3.3)*43758.5453;return x-Math.floor(x);},frac=x=>x-Math.floor(x);
export const WORDS=["You feel a force attempt to pull you through space,","are you willing?"];
const VERT=`#version 300 es
in vec2 p;out vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}`;
// the galaxy | uOpen: how far it is open, uMood: -1 sad to 1 glad, uSpin: how far it has turned, uGulp: it swallows, uAt: its middle and size in the picture
const FRAG=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec2 uSize;uniform vec3 uAt;uniform float uT,uOpen,uMood,uSpin,uGulp;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){return n(p)*.52+n(p*2.1+7.)*.28+n(p*4.3+3.)*.20;}
float star(vec2 p,float cell,float keep){vec2 q=p*cell,i=floor(q);float k=h(i);if(k<keep)return 0.;vec2 f=fract(q)-.5-.5*(vec2(h(i+3.1),h(i+8.7))-.5);float d=length(f),tw=.55+.45*sin(uT*(2.+4.*h(i+1.7))+k*40.);
 return tw*(exp(-d*d*150.)+.55*exp(-abs(f.x)*34.-abs(f.y)*5.)*step(.6,h(i+5.))+.55*exp(-abs(f.y)*34.-abs(f.x)*5.)*step(.6,h(i+5.)));}
void main(){
 vec2 q=(v*vec2(1.,-1.)*.5+.5)*uSize-uAt.xy;q/=uAt.z*max(uOpen,.001);q.y*=1.06;float r=length(q),a=atan(q.y,q.x),lr=log(max(r,.02));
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
 float fade=smoothstep(0.,.10,uOpen)*smoothstep(0.,70.,(1.-v.y)*.5*uSize.y);o=vec4(min(c,vec3(1.)),clamp(max(al,max(c.r,max(c.g,c.b))*.55),0.,1.))*fade;}`;
// a bank of cloud, billowing slowly, in flat tones and lit from above by the galaxy | uPuff: x, y, radius
const FLUFF=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec2 uSize;uniform vec3 uPuff[14];uniform float uT,uMood,uBack,uShow;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float billow(vec2 p){return abs(n(p)-.5)*1.1+abs(n(p*2.1+5.)-.5)*.62+abs(n(p*4.2+9.)-.5)*.34;}
void main(){vec2 p=(v*vec2(1.,-1.)*.5+.5)*uSize;float slow=uT*.10+uBack*7.;
 vec2 q=p+vec2(n(p*.011+slow)-.5,n(p*.012-slow+4.)-.5)*34.;float puff=billow(p*.0155+vec2(slow*.35,-slow*.2));q.y+=(puff-.42)*22.;q.x+=(billow(p*.017+20.)-.42)*22.;
 float best=-1e3,sum=0.;vec2 nn=vec2(0.);
 for(int i=0;i<14;i++){vec3 c=uPuff[i];if(c.z<1.)continue;vec2 e=(q-c.xy)/c.z;float d=(1.-length(e))*c.z;best=max(best,d);float w=exp(clamp(d,-60.,60.)*.13);sum+=w;nn+=e*w;}
 nn/=max(sum,1e-6);float low=smoothstep(uSize.y*.735,uSize.y*.655,p.y+(puff-.4)*46.),edge=smoothstep(-1.2,1.2,best)*low;if(edge<=.002){o=vec4(0.);return;}
 float light=.50-.62*nn.y-.10*nn.x+(puff-.42)*-.75+.20*smoothstep(0.,26.,-best+26.)*step(nn.y,0.)-(p.y-uSize.y*.62)*.0032;
 float sad=max(-uMood,0.),glad=max(uMood,0.);
 vec3 k0=mix(vec3(.17,.085,.43),vec3(.12,.13,.40),sad),k1=mix(vec3(.36,.20,.74),vec3(.25,.29,.64),sad),k2=mix(vec3(.58,.39,.94),vec3(.42,.50,.86),sad),k3=mix(vec3(.84,.68,1.),vec3(.68,.78,1.),sad),k4=mix(vec3(1.,.92,1.),vec3(.90,.95,1.),sad);
 k3=mix(k3,vec3(1.,.70,.90),glad*.45);
 vec3 c=k0;c=mix(c,k1,smoothstep(.20,.25,light));c=mix(c,k2,smoothstep(.47,.52,light));c=mix(c,k3,smoothstep(.76,.80,light)*(1.-uBack*.75));c=mix(c,k4,smoothstep(1.00,1.035,light)*(1.-uBack));
 c=mix(c,k0*1.1,uBack*.38);float rim=smoothstep(7.,0.,best)*step(nn.y,.15);c=mix(c,mix(k4,vec3(1.,.72,.95),.4),rim*.55*(1.-uBack*.4));
 float s=h(floor(p/19.)+3.),tw=.5+.5*sin(uT*3.+s*50.);vec2 f=fract(p/19.)-.5;c+=vec3(1.,.93,1.)*step(.955,s)*exp(-dot(f,f)*110.)*tw;
 float a=edge*uShow;o=vec4(c*a,a);}`;
/** The galaxy in its own canvas; null where the graphics card will not have it. */
function galaxy(){
 const el=document.createElement("canvas"),g=el.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:"low-power",preserveDrawingBuffer:false});if(!g)return null;
 const make=(type,src)=>{const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s);return s;},pr=g.createProgram();
 g.attachShader(pr,make(g.VERTEX_SHADER,VERT));g.attachShader(pr,make(g.FRAGMENT_SHADER,FRAG));g.bindAttribLocation(pr,0,"p");g.linkProgram(pr);
 const fl=g.createProgram();g.attachShader(fl,make(g.VERTEX_SHADER,VERT));g.attachShader(fl,make(g.FRAGMENT_SHADER,FLUFF));g.bindAttribLocation(fl,0,"p");g.linkProgram(fl);
 if(!g.getProgramParameter(fl,g.LINK_STATUS)){console.warn("Nova invitation",g.getProgramInfoLog(fl)||[...g.getAttachedShaders(fl)].map(s=>g.getShaderInfoLog(s)).join(" "));g.getExtension("WEBGL_lose_context")?.loseContext();return null;}
 if(!g.getProgramParameter(pr,g.LINK_STATUS)){console.warn("Nova invitation",g.getProgramInfoLog(pr)||[...g.getAttachedShaders(pr)].map(s=>g.getShaderInfoLog(s)).join(" "));g.getExtension("WEBGL_lose_context")?.loseContext();return null;}
 g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);
 const u=Object.fromEntries(["uSize","uAt","uT","uOpen","uMood","uSpin","uGulp"].map(n=>[n,g.getUniformLocation(pr,n)]));
 const cu=Object.fromEntries(["uSize","uPuff[0]","uT","uMood","uBack","uShow"].map(n=>[n,g.getUniformLocation(fl,n)])),flat=new Float32Array(42),size=(w,h)=>{if(el.width!==w||el.height!==h){el.width=w;el.height=h;}g.viewport(0,0,w,h);};
 return {el,
  /** A bank of cloud, painted into c at once: only the strip where it is */
  cloud(c,puffs,s){if(g.isContextLost())return false;const w=el.width,h=el.height,top=Math.floor(h*.50),deep=Math.ceil(h*.26);flat.fill(0);puffs.forEach((q,i)=>flat.set(q,i*3));g.viewport(0,0,w,h);g.enable(g.SCISSOR_TEST);g.scissor(0,h-top-deep,w,deep);g.useProgram(fl);g.uniform2f(cu.uSize,W,H);g.uniform3fv(cu["uPuff[0]"],flat);g.uniform1f(cu.uT,s.t);g.uniform1f(cu.uMood,s.mood);g.uniform1f(cu.uBack,s.back);g.uniform1f(cu.uShow,s.show);
   g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLES,0,3);g.disable(g.SCISSOR_TEST);c.drawImage(el,0,top,w,deep,0,top/h*H,W,deep/h*H);return true;},
  lost:()=>g.isContextLost(),size,draw(s,w,h){if(g.isContextLost())return false;size(w,h);g.useProgram(pr);g.uniform2f(u.uSize,W,H);g.uniform3f(u.uAt,HUB.x,HUB.y,HUB.r);
   for(const [n,x] of [["uT",s.t],["uOpen",s.open],["uMood",s.mood],["uSpin",s.spin],["uGulp",s.gulp]])g.uniform1f(u[n],x);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLES,0,3);return true;},
  end(){g.getExtension("WEBGL_lose_context")?.loseContext();}};
}
// ---- small brushes
function glow(c,x,y,r,rgb,a){if(r<.2||a<=.004)return;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${rgb},${Math.min(1,a)})`);g.addColorStop(.35,`rgba(${rgb},${Math.min(1,a)*.42})`);g.addColorStop(1,`rgba(${rgb},0)`);c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);}
function spark(c,x,y,r,col,turn=0){if(r<.35)return;c.save();c.translate(x,y);c.rotate(turn);c.fillStyle=col;c.beginPath();for(let i=0;i<4;i++){const a=i*Math.PI/2,b=a+Math.PI/4;c[i?"lineTo":"moveTo"](Math.cos(a)*r,Math.sin(a)*r);c.quadraticCurveTo(Math.cos(a)*r*.2,Math.sin(a)*r*.2,Math.cos(b)*r*.17,Math.sin(b)*r*.17);c.quadraticCurveTo(Math.cos(a+Math.PI/2)*r*.2,Math.sin(a+Math.PI/2)*r*.2,Math.cos(a+Math.PI/2)*r,Math.sin(a+Math.PI/2)*r);}c.fill();c.restore();}
function heart(c,x,y,s,col,turn=0){if(s<.6)return;c.save();c.translate(x,y);c.rotate(turn);c.beginPath();c.moveTo(0,s);c.bezierCurveTo(-s*1.75,-s*.15,-s*.75,-s*1.4,0,-s*.38);c.bezierCurveTo(s*.75,-s*1.4,s*1.75,-s*.15,0,s);c.fillStyle=col;c.fill();c.fillStyle="rgba(255,255,255,.75)";c.beginPath();c.ellipse(-s*.42,-s*.42,s*.17,s*.26,.6,0,TAU);c.fill();c.restore();}
// where the cloud swells: x from the middle, y from the ground, radius
const BANK=[[-404,44,40],[-352,22,60],[-286,2,74],[-214,16,66],[-140,24,64],[-66,30,60],[8,32,58],[82,30,60],[156,20,66],[232,2,76],[304,18,64],[366,36,50],[414,50,34]],REAR=[[-440,16,48],[-372,-16,70],[-290,-6,66],[-196,10,58],[-96,20,54],[4,22,52],[104,18,56],[204,4,64],[300,-20,74],[384,-6,62],[446,20,42]];
/** One bank, by the graphics card or, without it, in plain circles. k: how far it has gathered */
function bank(c,sky,puffs,{t,mood,k,back,y,show}){
 if(show<=.004||k<=.01)return;const at=puffs.map(([x,dy,r],i)=>[HUB.x+x*mix(.35,1,k)+Math.sin(t*.5+i*1.7)*6,y+dy*k+Math.sin(t*.9+i*2.3)*3*k,Math.max(0,r*k*(1+.03*Math.sin(t*.8+i*1.3)))]);
 if(sky?.cloud(c,at,{t,mood,back,show}))return;
 c.save();c.globalAlpha=show;for(const [col,up,q] of back?[["#3d2690",0,1],["#5a3bb4",.14,.86]]:[["#5a3bb4",0,1],["#8f68e2",.14,.88],["#cfb0ff",.30,.66]]){c.fillStyle=col;c.beginPath();for(const [x,yy,r] of at){c.moveTo(x+r*q,yy-up*r);c.arc(x,yy-up*r,r*q,0,TAU);}c.fill();}c.restore();
}
const cell=(i)=>[i%3*512,Math.floor(i/3)*512];
/** Nova at her feet | sheet, frame: her pose, h: height of the whole cell, foot: where the ground is in the cell */
function nova(c,img,frame,x,y,h,foot,{turn=0,sx=1,sy=1,alpha=1,dy=0,flip=1}={}){const [u,v]=cell(frame),k=h/512;c.save();c.globalAlpha*=alpha;c.translate(x,y+dy);c.rotate(turn);c.scale(sx*flip,sy);c.drawImage(img,u,v,512,512,-256*k,-foot*k,512*k,512*k);c.restore();}
/** Everything in front of the galaxy. s: {t, mood, open, yes, no: seconds since the answer or -1, still} */
export function paintInvitation(c,art,guest,s,sky){
 const {t,sample,yes,no}=s,glad=Math.max(0,s.mood),sad=Math.max(0,-s.mood),k=back(lin(.25,.95,t)),leave=yes>=0?ph(.55,1.15,yes):no>=0?ph(.75,1.3,no):0,cloud=clamp(k,0,1.06)*(1-leave),banks={t,mood:s.mood,k:clamp(k,0,1.06)*(1-.22*leave),show:1-leave};
 c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,GROUND+10,470,sad>.3?"70,90,190":"150,70,230",.34*cloud);c.restore();
 // a tug every few seconds; eager when it is welcome
 const beat=frac((t-1.7)/2.7),tug=t<1.7||yes>=0||no>=0?0:Math.exp(-(((beat-.42)/.10)**2))*(1-.9*sad)*(1+.3*glad),float=Math.sin(t*1.5)*9,arrive=back(lin(1.0,1.75,t));
 const pull=yes>=0?ph(.10,.85,yes)**1.6:0,drop=no>=0?ph(.12,.8,no):0,ang=pull*2.4;
 // from its nest the bubble spirals into the galaxy
 const nx=NEST.x-34*tug-26*glad+30*sad,ny=NEST.y+float-10*tug+26*sad-16*glad+(1-arrive)*-160,dx=nx-HUB.x,dy=ny-HUB.y,q=1-pull,bx=HUB.x+(dx*Math.cos(ang)+dy*Math.sin(ang))*q,by=HUB.y+(-dx*Math.sin(ang)+dy*Math.cos(ang))*q+drop*(GROUND-40-ny),size=112*clamp(arrive,0,1.1)*mix(1,.10,pull);
 bank(c,sky,REAR,{...banks,back:1,y:GROUND+22});
 // the stream of stars between them
 if(arrive>.3&&yes<0&&no<.2){const from=[DEN.x+66,GROUND-150],to=[bx-size*.9,by+4],amp=84+20*Math.sin(t*1.3)+34*tug,on=ph(1.3,1.9,t)*(1-.75*sad)*(no>=0?0:1),P=u=>{const v=1-u;return [v*v*v*from[0]+3*v*v*u*(from[0]+90)+3*v*u*u*(to[0]-90)+u*u*u*to[0],v*v*v*from[1]+3*v*v*u*(from[1]-amp)+3*v*u*u*(to[1]-amp*.55)+u*u*u*to[1]];};
  c.save();c.globalCompositeOperation="screen";c.lineCap="round";
  const N=44,ends=u=>Math.sin(Math.PI*clamp(u))**.55;
  for(const [w,col,a,wind,turn] of [[46,"#6a2cff",.26,0,0],[22,"#c05cff",.34,0,0],[7,"#ff8fe2",.75,17,0],[5,"#9fb4ff",.75,17,Math.PI],[2.6,"#fff6fe",1,17,0]]){
   const at=u=>{const p=P(u);return [p[0],p[1]+Math.sin(u*9+t*4.2+turn)*wind*ends(u)*(1+.5*tug)];};c.strokeStyle=col;
   for(let i=0;i<N;i++){const u=i/N;c.globalAlpha=a*on*ends(u+.01)*(wind?.72+.28*Math.sin(u*14+t*8+turn):1);c.lineWidth=w*(.35+.65*ends(u))*(1+.45*tug);c.beginPath();c.moveTo(...at(u));c.lineTo(...at(u+1.02/N));c.stroke();}}
  c.globalAlpha=1;for(let i=0;i<26;i++){const u=1-frac(rnd(i)+t*(.20+.15*rnd(i+9))),p=P(u),off=(rnd(i+31)-.5)*66*ends(u),z=(9+13*rnd(i+4))*on*ends(u)*(.62+.38*Math.sin(t*6+i));glow(c,p[0],p[1]+off,z*2.2,"240,150,255",.6*on);spark(c,p[0],p[1]+off,z,i%3?"#fff6ff":"#ffe3a6",t*.5+i);}
  c.restore();}
 // Nova: out of the galaxy, down on the cloud, and whatever she feels about the answer
 const H0=372,jump=lin(.34,LAND,t),shadow=clamp(jump)*(yes>=0?1-ph(.12,.4,yes):1)*(1-leave);
 c.save();c.globalAlpha=.45*shadow*clamp(cloud);c.fillStyle="#1c0c4a";c.beginPath();c.ellipse(DEN.x+4,GROUND-2,118*(.5+.5*jump),15,0,0,TAU);c.fill();c.restore();
 if(yes>=.14){const u=lin(.14,.78,yes),x=mix(DEN.x,HUB.x,u),y=mix(GROUND,HUB.y+70*(1-u),u)-Math.sin(Math.PI*u)*150,z=mix(1,.07,u**1.5);nova(c,art.leap,u<.72?1:0,x,y-(1-z)*60*(1-u),H0*z,400,{turn:mix(-.42,.9,u),alpha:1-ph(.86,1,u)});}
 else if(jump<1&&!s.still){if(jump>0){const u=jump,x=mix(HUB.x,DEN.x,u),y=mix(HUB.y+40,GROUND,u*u)-Math.sin(Math.PI*u)*120,z=mix(.08,1,ph(0,.75,u));nova(c,art.leap,u<.35?1:u<.8?2:3,x,y,H0*z,u<.8?430:488,{flip:-1,turn:mix(.35,0,u),alpha:ph(0,.12,u)});}}
 else {
  const since=t-LAND,squash=since<.5?Math.exp(-since*8)*Math.cos(since*21)*.13:0,hop=yes>=0?-.16*lin(0,.14,yes):0,bounce=glad*Math.abs(Math.sin(t*5.4))*17,breath=.008*Math.sin(t*2.3);
  if(since<.16&&!s.still)nova(c,art.leap,3,DEN.x,GROUND,H0,488,{flip:-1,sx:1+squash,sy:1-squash});
  else {const {sheet,frame}=sample,foot=sheet==="keep"?486:[497,497,497,471,471,471][frame];nova(c,art[sheet],frame,DEN.x,GROUND,H0,foot,{sx:1+squash-hop*.6+breath,sy:1-squash+hop-breath,dy:-bounce-44*(sheet==="leave"?ph(.1,.8,sad):0),turn:.02*Math.sin(t*5.4)*glad,alpha:no>=0?1-ph(.85,1.25,no):1});}
 }
 if(t>LAND&&t<LAND+.6&&!s.still){const u=(t-LAND)/.6;for(let i=0;i<9;i++){const a=Math.PI*(i/8),d=60+110*(1-(1-u)**2);c.globalAlpha=(1-u)*.85;c.fillStyle="#b99bff";c.beginPath();c.arc(DEN.x-Math.cos(a)*d,GROUND+2-Math.sin(a)*d*.22,15*(1-u*.6),0,TAU);c.fill();}c.globalAlpha=1;}
 // the bubble with the character in it
 const pop=no>=0?ph(.62,.78,no):0,vis=arrive>0?clamp(arrive*2)*(1-ph(.80,1,pull)):0;
 if(vis>0&&guest.image){
  c.save();c.globalAlpha=vis*(1-leave*(no>=0?1:0));c.globalCompositeOperation="screen";glow(c,bx,by,size*1.75,sad>.3?"110,140,255":"205,110,255",.42+.18*tug+.12*glad);c.restore();
  const lean=-.10*tug+.05*Math.sin(t*1.1)+pull*5-.05*glad*Math.sin(t*5.4),wob=1+.028*Math.sin(t*2.6)+.06*tug,wide=size*wob,tall=size/wob;
  c.save();c.globalAlpha=vis*(no>=0?1-ph(.95,1.3,no):1);c.translate(bx,by);c.rotate(lean);
  const f=size*1.40/Math.max(guest.w,guest.h),plop=1+.10*Math.sin(clamp((no-.62)/.3)*Math.PI);c.save();c.beginPath();c.ellipse(0,0,wide*1.3,tall*1.3,0,0,TAU);c.shadowColor="rgba(20,4,60,.55)";c.shadowBlur=14;c.shadowOffsetY=5;
  c.drawImage(guest.image,-guest.w*f/2*plop,-guest.h*f/2/plop,guest.w*f*plop,guest.h*f/plop);c.restore();
  // the skin of light: a thin rainbow rim, a sheen, two highlights
  c.globalAlpha=vis*(1-pop);const o=1+pop*.35,g=c.createRadialGradient(0,0,size*.45,0,0,size*1.02);g.addColorStop(0,"rgba(190,150,255,0)");g.addColorStop(.72,"rgba(178,140,255,.10)");g.addColorStop(.93,"rgba(255,170,240,.34)");g.addColorStop(1,"rgba(255,235,255,.62)");
  c.scale(o,o);c.fillStyle=g;c.beginPath();c.ellipse(0,0,wide,tall,0,0,TAU);c.fill();
  const rim=c.createLinearGradient(-size,-size,size,size);rim.addColorStop(0,"#fff6ff");rim.addColorStop(.3,"#ffb8ee");rim.addColorStop(.55,"#a99bff");rim.addColorStop(.8,"#9fe2ff");rim.addColorStop(1,"#fff1cf");c.strokeStyle=rim;c.lineWidth=3.2;c.stroke();
  c.lineCap="round";c.strokeStyle="rgba(255,255,255,.88)";c.lineWidth=7*size/112;c.beginPath();c.ellipse(0,0,wide*.82,tall*.82,0,Math.PI*1.10,Math.PI*1.36);c.stroke();c.beginPath();c.ellipse(0,0,wide*.82,tall*.82,0,Math.PI*1.43,Math.PI*1.47);c.stroke();c.strokeStyle="rgba(255,255,255,.35)";c.lineWidth=4*size/112;c.beginPath();c.ellipse(0,0,wide*.86,tall*.86,0,Math.PI*.12,Math.PI*.34);c.stroke();c.restore();
  if(pop>0&&pop<1)for(let i=0;i<12;i++){const a=i/12*TAU;c.globalAlpha=1-pop;spark(c,bx+Math.cos(a)*size*(1+pop*.7),by+Math.sin(a)*size*(1+pop*.7),12*(1-pop)+3,i%2?"#ffd9fb":"#cfe0ff",a);}c.globalAlpha=1;
 }
 // the bank in front, over their feet
 bank(c,sky,BANK,{...banks,back:0,y:GROUND+30});
 // little lights: hearts for a welcome, slow blue drops for a no, stars always
 c.save();for(let i=0;i<26;i++){const u=frac(rnd(i+70)+t*(.05+.05*rnd(i))),x=HUB.x+(rnd(i+11)-.5)*940+Math.sin(t+i)*12,y=GROUND+40-u*440,z=(3+7*rnd(i+5))*Math.sin(Math.PI*u)*cloud*(.6+.4*Math.sin(t*3+i*2));glow(c,x,y,z*2.6,"190,130,255",.4);spark(c,x,y,z,i%4?"#f6e6ff":"#ffe3ac",i);}
 if(glad>.03)for(let i=0;i<12;i++){const left=i%2,u=frac(rnd(i+40)+t*(.30+.14*rnd(i+3))),x=(left?DEN.x+20:bx)+(rnd(i+17)-.5)*(left?230:190)+Math.sin(t*2.4+i)*10,y=(left?GROUND-250:by-size*.75)-u*120,z=(8+9*rnd(i+23))*Math.sin(Math.PI*u)*glad*(yes>=0?1-ph(.2,.6,yes):1);glow(c,x,y,z*2.7,"255,110,190",.35*glad);heart(c,x,y,z,i%3?"#ff9fd2":"#ffd0e8",.25*Math.sin(t*3+i));}
 if(sad>.03)for(let i=0;i<7;i++){const u=frac(rnd(i+44)+t*(.26+.1*rnd(i))),x=DEN.x+4+(i%2)*74+rnd(i+13)*16,y=GROUND-112+u*64,z=5*Math.sin(Math.PI*u)*sad;c.fillStyle="rgba(170,200,255,.85)";c.beginPath();c.moveTo(x,y-z*2);c.bezierCurveTo(x+z*1.3,y,x+z,y+z*1.2,x,y+z*1.2);c.bezierCurveTo(x-z,y+z*1.2,x-z*1.3,y,x,y-z*2);c.fill();}
 c.restore();
 // it opens and it closes with a star
 const wake=t<.62?Math.sin(Math.PI*lin(0,.62,t)):0,bye=yes>=0?Math.sin(Math.PI*lin(.70,1.45,yes)):no>=0?.45*Math.sin(Math.PI*lin(.85,1.3,no)):0,f=Math.max(wake*.7,bye);
 if(f>0&&!s.still){c.save();c.globalCompositeOperation="screen";glow(c,HUB.x,HUB.y,330*f,"235,170,255",f);c.restore();spark(c,HUB.x,HUB.y,(yes>=0?235:130)*f,"#fffaff",t*.5);spark(c,HUB.x,HUB.y,(yes>=0?120:66)*f,"#ffe2f7",t*.5+Math.PI/4);
  if(yes>=.8){const u=lin(.8,1.5,yes);for(let i=0;i<22;i++){const a=i/22*TAU+rnd(i),d=(90+330*rnd(i+6))*(1-(1-u)**2.4);c.globalAlpha=1-u;const x=HUB.x+Math.cos(a)*d,y=HUB.y+Math.sin(a)*d+60*u*u;i%4?spark(c,x,y,(9+13*rnd(i+2))*(1-u*.5),i%3?"#ffe9ff":"#ffdc9b",a+u*3):heart(c,x,y,9+6*rnd(i),"#ffa6d6",a*.2);}}}
}
/** The galaxy for a graphics card that cannot draw the real one. */
function plainGalaxy(c,s){const r=HUB.r*s.open;if(r<2)return;glow(c,HUB.x,HUB.y,r*1.8,"150,80,255",.5);const g=c.createRadialGradient(HUB.x,HUB.y,0,HUB.x,HUB.y,r);g.addColorStop(0,"#fff0fb");g.addColorStop(.2,"#b06bff");g.addColorStop(.7,"#2c1270");g.addColorStop(1,"#ffc6f5");c.fillStyle=g;c.beginPath();c.arc(HUB.x,HUB.y,r,0,TAU);c.fill();
 c.save();c.translate(HUB.x,HUB.y);c.rotate(-s.spin);c.lineWidth=5;for(let i=0;i<6;i++){c.rotate(TAU/6);c.strokeStyle=i%2?"#ff9df0aa":"#8f6bffaa";c.beginPath();for(let q=0;q<=1;q+=.05){const a=q*2.6;c.lineTo(Math.cos(a)*r*q,Math.sin(a)*r*q);}c.stroke();}c.restore();}
let font=null;const letters=()=>font??=(async()=>{const f=new FontFace("Nova Invitation",`url("${new URL("../../assets/nova/fonts/fredoka.woff2",import.meta.url).href}")`,{weight:"300 700"});document.fonts.add(await f.load());})().catch(()=>{});
const sheets=()=>Promise.all(["keep-poses.webp","leave-poses.webp","leap.webp"].map(readArt)).then(([keep,leave,leap])=>({keep,leave,leap}));
const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const letterRow=(cls,text,from)=>{const p=node("p",cls);p.setAttribute("aria-hidden","true");let i=0;for(const w of text.split(" ")){const s=node("span","w");for(const ch of w){const b=node("b","",ch);b.style.animationDelay=(from+.022*i++)+"s";s.append(b);}p.append(s," ");}return p;};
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
 const say=node("div","nova-invite-say");say.append(letterRow("small",WORDS[0],1.15),letterRow("big",WORDS[1],2.15));
 const row=node("div","nova-invite-row"),yes=node("button","nova-invite-yes"),no=node("button","nova-invite-no");
 for(const [b,text,plate] of [[yes,"Yes","choice-yes.webp"],[no,"No","choice-no.webp"]]){const i=node("img");i.alt=text;i.draggable=false;i.src=new URL("../../assets/nova/"+plate,import.meta.url).href;b.type="button";b.setAttribute("aria-label",text);b.append(i,node("i"));row.append(b);}
 if(sky){sky.el.className="sky";stage.append(sky.el);}if(front){front.className="front";stage.append(front);}stage.append(say,row);dlg.append(stage);if(calm)dlg.classList.add("still");
 const perf=createPerformance(),guest={image,w:image?.naturalWidth||256,h:image?.naturalHeight||256};
 let mood=0,spin=0,want=null,hover=null,focus=null,raf=0,last=performance.now(),answer=null,said=0,closed=false;const began=last;
 const end=()=>{if(closed)return;closed=true;cancelAnimationFrame(raf);sky?.end();if(dlg.open)dlg.close();dlg.remove();resolve();};
 function decide(v){if(answer!==null)return;answer=v;said=performance.now();dlg.classList.add(v?"yes":"no");yes.disabled=no.disabled=true;want=v?"stay":"end";
  if(calm||!art){reply(v);end();return;}
  setTimeout(()=>reply(v),v?560:420);setTimeout(()=>dlg.classList.add("gone"),v?950:800);setTimeout(end,(v?YES:NO)*1000);}
 const feel=()=>{if(answer===null)want=hover??focus;};
 for(const [b,v,m] of [[yes,true,"stay"],[no,false,"end"]]){b.onclick=e=>{e.stopPropagation();decide(v);};b.onpointerenter=()=>{hover=m;feel();};b.onpointerleave=()=>{if(hover===m)hover=null;feel();};b.onfocus=()=>{focus=b.matches(":focus-visible")?m:null;feel();};b.onblur=()=>{focus=null;feel();};}
 dlg.addEventListener("cancel",e=>{e.preventDefault();decide(false);});
 dlg.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Escape"){e.preventDefault();decide(false);}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();(e.key==="ArrowLeft"?yes:no).focus({focusVisible:true});}});
 for(const n of ["contextmenu","pointerdown","wheel"])dlg.addEventListener(n,e=>{e.stopPropagation();if(n==="contextmenu")e.preventDefault();},{passive:false});
 handle(()=>{if(answer===null)end();});                           // called off; a farewell that has begun is played to its end
 function frame(now){
  if(closed)return;raf=requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;const t=calm?9:(now-began)/1000,goal=want==="stay"?1:want==="end"?-1:0;mood=calm?goal:mood+(goal-mood)*(1-Math.exp(-dt*7));
  const y=answer===true?(now-said)/1000:-1,n=answer===false?(now-said)/1000:-1,gulp=y>=0?ph(0,.7,y):0;spin+=dt*(.42+.75*Math.max(0,mood)-.26*Math.max(0,-mood)+5*gulp)*(calm?0:1);
  const born=calm?1:t<.30?0:Math.max(0,1+Math.exp(-(t-.30)*4.6)*-Math.cos((t-.30)*7.6)),shutting=y>=0?1+.13*Math.sin(Math.PI*lin(0,.75,y))-ph(.74,1.06,y)*1.02:n>=0?1-ph(.55,1.05,n):1,s={t,mood,spin,gulp,yes:y,no:n,still:calm,open:Math.max(0,born*shutting*(1+.045*Math.max(0,mood)-.13*Math.max(0,-mood)+.012*Math.sin(t*2.1))),sample:samplePerformance(perf,want,t,calm)};
  const w=Math.max(1,stage.clientWidth),d=Math.min(2,devicePixelRatio||1),fw=Math.round(Math.min(W*1.6,w*d)),fh=Math.round(fw*H/W),gw=Math.round(Math.min(1100,w*Math.min(d,1.25)));
  if(front.width!==fw||front.height!==fh){front.width=fw;front.height=fh;}const c=front.getContext("2d");c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,fw,fh);c.setTransform(fw/W,0,0,fw/W,0,0);
  sky?.size(gw,Math.round(gw*H/W));c.imageSmoothingQuality="high";if(!sky||sky.lost())plainGalaxy(c,s);
  paintInvitation(c,art,guest,s,sky);sky?.draw(s,gw,Math.round(gw*H/W));
 }
 document.body.append(dlg);dlg.showModal();dlg.focus();            // no button is ready to be pressed: it may appear while somebody types
 try{onShow?.();}catch{ /* silent */ }
 if(art)raf=requestAnimationFrame(frame);else dlg.classList.add("plain","still");
});}
