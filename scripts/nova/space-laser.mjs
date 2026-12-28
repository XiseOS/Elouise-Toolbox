// Space Laser, drawn inside Foundry's own scene:
//   under the tokens   the floor: bent round the orb, struck by the beam, torn open, and slowly closing again
//   above the tokens   a small black hole in front of Nova, and the beam it lets go
// Tokens, names and bars are never bent. fx.mjs keeps a plain drawing for systems where this cannot run.
import {primaryLayer,frontLayer,still,floorCopy,compile} from "./scene-layers.mjs";
import {powers} from "./geometry.mjs";
/** Seconds from the click. The beam leaves at the moment the rules apply. */
export const LASER_BEATS=Object.freeze({first:.95,second:1.75,strain:1.90,fire:powers.laser.impact/1000,hold:1.05,rip:1.21,heal:1.7,healed:5.6});
const AHEAD=.44,B=LASER_BEATS,TOTAL=B.fire+B.healed;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),seg=(t,a,b)=>clamp((t-a)/(b-a)),sm=v=>v*v*(3-2*v),outC=v=>1-(1-v)**3;
const spring=(t,at)=>t<at?0:1-Math.exp(-7*(t-at))*Math.cos(11*(t-at));           // past its mark, back, and at rest
/** Everything that moves, at t seconds. size: the radius of the orb in squares. */
export function laserFrame(t){
 const a=t-B.fire,black=a<0?sm(seg(t,B.fire-.20,B.fire-.11)):0;             // for a breath before it goes, it swallows all the light
 const strain=seg(t,B.strain,B.fire)**1.6*(a<0?1-black:Math.exp(-12*a)),gone=sm(seg(a,B.hold,B.hold+.18));
 // it only ever grows: two leaps, a creep in between, and a last swelling it cannot hold
 const grown=.11*outC(seg(t,.04,.65))+.10*spring(t,B.first)+.14*spring(t,B.second)+.05*seg(t,.5,B.fire)+.14*seg(t,B.strain,B.fire)**2;
 const size=grown*(a<0?1:(1+.16*Math.exp(-14*a))*(1-.30*seg(a,.1,B.hold)))*(1-gone);
 return {
  a,size,back:Math.max(0,AHEAD-.10-.62*grown)+(a<0?0:.13*Math.exp(-6*a)*Math.cos(9*a)+.03*(1-gone)),leak:a<0?.35*outC(seg(t,B.second,B.second+.15))*(1-seg(t,B.second+.2,B.strain+.2))+seg(t,B.strain,B.fire)**1.3:1-gone,open:a<0?0:outC(seg(a,0,.05))*(1-gone),mass:outC(seg(t,.04,.45)),disc:outC(seg(t,.10,.70))*(1-.62*black)*(a<0?1:1-.45*seg(a,.1,B.hold)),light:sm(seg(t,.03,.2))*(1+1.1*Math.exp(-9*Math.abs(t-B.first-.05))+1.3*Math.exp(-9*Math.abs(t-B.second-.05))+.25*seg(t,.5,B.strain)+1.1*strain)*(1-sm(seg(a,B.hold+.08,B.hold+.18)))*(1-.88*black),
  spin:t*1.6+3*Math.max(0,t-B.first)+5*Math.max(0,t-B.second)**1.2,waves:[t-B.first,t-B.second,a],strain,power:(.30*outC(seg(t,.04,.5))+.32*outC(seg(t,B.first,B.first+.2))+.48*outC(seg(t,B.second,B.second+.2))+.6*strain)*(1-.92*black),
  dim:a<0?.22*seg(t,.1,.9)+.20*outC(seg(t,B.first,B.first+.3))+.22*outC(seg(t,B.second,B.second+.3))+.12*seg(t,B.strain,B.fire)+.18*black:.50*seg(a,.02,.22)*(1-sm(seg(a,B.rip+.1,B.rip+1.5))),cracked:t<B.second?0:outC(seg(t,B.second,B.second+.17))*(1+.45*seg(t,B.strain,B.fire)),
  width:a<=0?0:(1+.55*Math.exp(-9*a)+.22*Math.exp(-7*Math.max(0,a-.58))*seg(a,.54,.58))*(1-sm(seg(a,B.hold-.02,B.hold+.12)))+.02,beam:a<=0?0:1-sm(seg(a,B.hold+.12,B.rip)),
  jolt:a<0?.05*strain+.16*Math.exp(-13*Math.max(0,t-B.first))*(t>B.first)+.30*Math.exp(-11*Math.max(0,t-B.second))*(t>B.second):Math.exp(-6.5*a)+.13*(1-seg(a,B.hold-.1,B.hold))+(a>B.rip?.55*Math.exp(-7*(a-B.rip)):0),
  heat:a<=0?0:Math.exp(-Math.max(0,a-B.rip)*.95),heal:(a-B.heal)/(B.healed-B.heal)
 };
}
const NOISE=`
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
const vec3 cBlue=vec3(.26,.42,1.),cArm=vec3(.56,.20,1.),cPink=vec3(1.,.34,.70),cGold=vec3(1.,.76,.42),cVoid=vec3(.020,.010,.060);`;
const ROCKS=`
#define HOLD ${B.hold.toFixed(3)}
#define RIP ${B.rip.toFixed(3)}
// stones thrown up by the blow and again when the ground splits. where: on the ground, squares from the orb along the beam | up: how high | big: radius, 0 when there is none
void rock(float c,float sd,float wave,out vec2 where,out float up,out float big,out vec3 spin){vec2 id=vec2(c*2.+wave*57.,sd*3.+uSeed);float x0=(c+.5+.8*(h1(id)-.5))*.72,h=h1(id+3.),g=h1(id+5.);big=0.;up=0.;where=vec2(0.);spin=vec3(0.);
 if(x0<.7||x0>uLen-.3||h1(id+9.)<.18+.20*wave)return;float t=uA-(wave<.5?.03+.05*x0/uLen+.07*g:RIP+.02+.05*x0/uLen+.08*g);if(t<=0.||t>1.9)return;
 float v=2.6+4.2*h*h,T=v/5.6,f=min(t,T),b=max(t-T,0.),T2=T*.42,f2=min(b,T2);up=v*f-5.6*f*f+max(v*.42*f2-5.6*f2*f2,0.);float go=(.30+1.35*g)*(1.-exp(-(f+f2*.5)*2.1));
 where=vec2(x0+(h1(id+13.)-.15)*1.5*(f+f2*.4),sd*(uHalf*(.45+.40*h1(id+15.))+go));big=(.035+.16*pow(h1(id+17.),2.4))*smoothstep(0.,.06,t)*(1.-smoothstep(1.35,1.85,t));spin=vec3(g*6.+(f+f2*.5)*(5.+9.*h)*(g>.5?1.:-1.),g,h);}`;
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform vec4 uBox;in vec2 aVertexPosition;out vec2 l;
void main(){l=uBox.xy+(aVertexPosition*.5+.5)*uBox.zw;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(l,1.)).xy,0.,1.);}`;
// l: squares from the orb, y down | q: the same, x the way it fires | uLen: how far the cracks run | uHalf: half the width of the beam
const FLOOR=`#version 300 es
#define WALLS 12
precision highp float;precision highp int;in vec2 l;out vec4 o;
uniform vec2 uDir,uFull;uniform vec4 uRect,uBody[16];uniform sampler2D uF;uniform float uLen,uHalf,uSeed,uT,uSize,uMass,uA,uBeam,uHeat,uHeal,uGlow,uHasFloor,uStrain,uPower,uCrack,uBack,uWidth,uDim;uniform vec2 uKick;uniform vec3 uWave;
${NOISE}${ROCKS}
float lin(float x,float s){float i=floor(x),f=fract(x);return mix(h1(vec2(i,s)),h1(vec2(i+1.,s)),f);}      // straight between points: broken, not wavy
// the ground as pieces: which one this is, its middle, and how far its nearest edge is
const float SZ=1.55;
void piece(vec2 q,out vec2 id,out vec2 mid,out float edge){vec2 g=q*SZ+uSeed*3.,n=floor(g),f=fract(g),mg=vec2(0.),mr=vec2(0.);float b=9.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=vec2(i,j),r=c+.02+.96*h2(n+c)-f;float d=dot(r,r);if(d<b){b=d;mr=r;mg=c;}}
 edge=9.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 c=mg+vec2(i,j),r=c+.02+.96*h2(n+c)-f;if(dot(mr-r,mr-r)>.0001)edge=min(edge,dot(.5*(mr+r),normalize(r-mr)));}
 id=n+mg;mid=q+mr/SZ;edge/=SZ;}
// the chasm along the beam. It splits as the beam strikes, bursts wide when the beam lets go, and is drawn shut from its far end back to Nova
float zip(){return mix(uLen+2.4,-1.2,uHeal);}
float openAt(float x){float s=max(uA-.02-.05*x/uLen,0.),k=max(uA-RIP-.04*x/uLen,0.);
 float b=.70*(1.-exp(-8.*s)*cos(10.*s))+.30*(1.-exp(-9.*k)*cos(13.*k));return b*(1.-.35*uHeal)*smoothstep(-.25,.8,x)*smoothstep(uLen+.1,uLen-2.6,x)*pow(smoothstep(0.,3.4,zip()-x),.8);}
float line(float x){return ((lin(x*.55,uSeed)-.5)*.42+(lin(x*2.3,uSeed+5.)-.5)*.22)*uHalf;}
float wide(float x,float sd){return uHalf*(.17+.30*pow(lin(x*.70,uSeed+21.+sd),1.4)+.22*lin(x*2.4,uSeed+33.+sd)+.08*lin(x*7.3,uSeed+43.+sd));}
// rays the second pulse breaks round the orb
float star(vec2 p){float R=length(p),an=atan(p.y,p.x),N=7.,v=(an/6.2832+.5)*N,f=floor(v),e=-9.,sh=1.-smoothstep(.45,.98,uHeal);if(sh<=0.)return e;
 for(int i=-1;i<=1;i++){float c=mod(f+float(i),N),j=h1(vec2(c,uSeed+61.)),th=(f+float(i)+.5+(j-.5)*.8)/N*6.2832-3.14159,L=(.95+1.25*h1(vec2(c,uSeed+67.)))*uCrack*(.4+.6*sh),da=an-th;if(cos(da)<=0.)continue;
  float r=R*cos(da),y=R*sin(da)+(lin(R*2.9,c+uSeed)-.5)*.40*smoothstep(.15,.7,R)+(lin(R*8.,c+uSeed+3.)-.5)*.07,w=(.050+.10*j)*(.75+.55*uStrain+.25*step(.01,uA))*pow(clamp(1.-r/L,0.,1.),.85)*sh;
  e=max(e,r>L?-length(vec2(y,r-L)):w-abs(y)-.003);
  float b=L*(.35+.25*j),sd=j>.5?1.:-1.,t=r-b,Lb=L*.42;if(t>-.04){float yb=y-sd*t*.75+(lin(t*6.,c+90.)-.5)*.10;e=max(e,t>Lb?-length(vec2(yb*.8,t-Lb)):.55*w+.02*sh*(1.-t/Lb)-abs(yb)*.8-.012);}}
 return e;}
// above zero it is open; below, how far the nearest crack is
float gThin;
float rift(vec2 q){float e=-9.;gThin=0.;
 if(uA>0.&&q.x>-1.&&q.x<uLen+1.){float op=openAt(q.x),y=q.y-line(q.x),sd=y>0.?1.:-1.;e=wide(q.x,sd)*op-abs(y)-.012*(1.-min(op*8.,1.));
  float c=floor(q.x/1.25);for(int i=-2;i<=1;i++)for(int k=0;k<2;k++){float s_=k==0?1.:-1.;vec2 id=vec2(c+float(i),s_*3.+uSeed);if(h1(id)<.42)continue;
   float x0=(c+float(i)+.15+.7*h1(id+7.))*1.25,ob=openAt(x0);if(ob<.02)continue;float t=(q.y-line(x0))*s_-wide(x0,s_)*ob*.35,L=uHalf*(.60+1.45*h1(id+11.))*min(ob*1.3,1.15),sl=.45+.95*h1(id+17.);if(t<0.)continue;
   float lx=x0+t*sl+(lin(t*2.7,id.x*3.+s_)-.5)*.50*smoothstep(0.,.35,t)+(lin(t*8.,id.x+s_+9.)-.5)*.08,d=abs(q.x-lx)*.8,w=(.10+.22*h1(id+23.))*pow(clamp(1.-t/L,0.,1.),1.35)*ob;
   e=max(e,t>L?-length(vec2(d,t-L)):w-d-.004);
   float t2=t-L*.38,L2=L*.45;if(t2>0.){float l2=q.x-(x0+L*.38*sl+t2*(sl-1.5)+(lin(t2*5.,id.x+40.)-.5)*.16);d=abs(l2)*.65;e=max(e,t2>L2?-length(vec2(d,t2-L2)):.5*w+.015-d-.015);}}}
 if(uCrack>0.&&dot(q,q)<14.){float z=star(q);if(z>e){e=z;gThin=1.;}}return e;}
vec2 PP;vec3 pic(vec2 d){vec3 c=textureLod(uF,clamp(gl_FragCoord.xy+d*PP,uRect.xy+.5,uRect.zw-.5)/uFull,0.).rgb;return pow(c,vec3(2.2));}
vec3 deep(vec2 q){vec3 c=cVoid*.10;for(int i=0;i<3;i++){float f=float(i);vec2 u=q*(.50+.35*f)+vec2(uT*.05*(1.+f),f*3.7+uSeed);float n=fbm(u+fbm(u*1.7)*.9);c+=mix(cArm,i==1?cPink:cBlue,vn(u*.8+4.))*pow(n,7.)*(1.9-.4*f);}
 for(int i=0;i<2;i++){float f=float(i);vec2 u=q*(4.5+4.*f)+f*9.,k=floor(u),j=h2(k+uSeed);float d=length(fract(u)-.2-.6*j);c+=mix(vec3(1.),cBlue,.4*j.y)*exp(-d*d*mix(900.,150.,pow(j.y,5.)))*step(.66,h1(k+3.))*(.6+.4*sin(uT*3.+40.*j.x))*(.8+2.6*j.y*j.y);}return c;}
// it cools like metal: white, pink, violet, out, and not everywhere at once
vec3 burn(float h,vec2 q){h=clamp(h*1.7-.85*(.6*vn(q*1.7+uSeed)+.4*vn(q*5.+vec2(0.,uT*.4)))*(1.2-h),0.,1.);return cArm*.42*smoothstep(0.,.35,h)+cPink*1.0*smoothstep(.22,.62,h)+vec3(.8,1.05,.75)*1.25*smoothstep(.50,.95,h);}
void main(){
 PP=vec2(1./dFdx(l.x),1./dFdy(l.y));vec2 q=vec2(dot(l,uDir),dot(l,vec2(-uDir.y,uDir.x)));float ay=abs(q.y);vec2 lo=l+uDir*uBack;float R=length(lo);
 float beside=length(vec2(max(max(-q.x,q.x-uLen),0.),ay));if(beside>uHalf*4.3&&R>9.4)discard;
 float rim=max(smoothstep(uHalf*4.2,uHalf*2.6,beside),smoothstep(5.3,3.6,R));
 vec2 off=vec2(0.),ux=uDir,uy=vec2(-uDir.y,uDir.x);vec3 lit=vec3(0.),over=vec3(0.),lamp=vec3(0.);float al=0.,shade=1.,sun=0.;
 // space leans into the orb
 float rs=max(uSize,.001),pull=uMass*smoothstep(.02,.2,uSize);vec2 dir=lo/max(R,.02);
 off+=dir*rs*rs*(2.6+1.6*uPower)/(R+rs*.6)*pull*smoothstep(5.2,1.,R);shade*=1.-.62*pull*exp(-R*R/(rs*rs*18.));
 lit+=mix(cPink,cArm,smoothstep(rs,rs*5.,R))*exp(-R/(rs*2.6+.02))*.16*pull;
 off+=(vec2(vn(l*4.+uT*33.),vn(l*4.+9.-uT*31.))-.5)*.16*uStrain*smoothstep(3.6,.5,R);
 // each pulse rolls through the floor
 for(int i=0;i<3;i++){float a=uWave[i];if(a<=0.||a>1.1)continue;float g=float(i),r=(1.6+1.1*g)*(1.-exp(-a*2.6))*1.9,w=(R-r)/(.22+.30*a),k=exp(-w*w)*pow(1.-a/1.1,1.6);off+=dir*k*w*(.13+.05*g);shade*=max(1.+k*w*(.45+.12*g)*dot(dir,normalize(vec2(-.5,-.8))),.2);lit+=mix(cPink,cArm,a)*k*exp(-a*5.)*.05;}
 off+=uKick;
 if(uA>0.){
  float x=clamp(q.x,0.,uLen),here=smoothstep(0.,.02,uA-.01-.05*q.x/uLen)*smoothstep(-.5,.4,q.x)*smoothstep(uLen+.4,uLen-.6,q.x),sg=sign(q.y);
  // the blow: the floor is thrown aside, and shivers while the beam holds
  float s=max(uA-.01-.05*x/uLen,0.),w=(ay-uHalf*(.35+2.4*(1.-exp(-s*3.2))))/(.22+.35*s),k=exp(-w*w)*exp(-s*3.)*here;off+=uy*sg*k*w*.42;lit+=mix(cPink,cBlue,smoothstep(0.,.5,s))*k*.10;shade*=1.+k*w*1.1;
  off+=(vec2(vn(q*5.+uT*31.),vn(q*5.+9.-uT*29.))-.5)*.10*uBeam*here*smoothstep(uHalf*1.9,uHalf*.5,ay);
  // it lights the place up, hard and close, and flickers
  sun=here*uBeam*min(uWidth,1.15)*(.86+.14*sin(uT*61.)+.10*(vn(vec2(q.x*.7-uT*19.,uT*9.))-.5));float far=length(vec2(max(max(-q.x,q.x-uLen),0.)*1.3,max(ay-uHalf*.35,0.))),flood=smoothstep(uHalf*4.2,uHalf*2.4,beside);lamp+=(mix(cPink,cArm,smoothstep(.2,2.6,far))*3.4/(1.+far*far*1.1)+vec3(1.,.80,.72)*2.6*exp(-far*2.4))*sun*flood;
  float fs=max(uA-.01-.05*x/uLen,0.);lamp+=vec3(1.,.75,.8)*9.*exp(-fs*8.)*exp(-far*.42)*flood*step(.001,fs);
  float kick=max(uA-RIP,0.);lamp+=mix(cPink,cGold,.35)*3.0*exp(-kick*6.)*step(.001,kick)*exp(-far*.9)*flood;
  // the beam is squeezed space: everything beside it is drawn in
  off+=uy*sg*.34*uBeam*here*exp(-max(ay-uHalf*.8,0.)*1.5);shade*=1.-.35*uBeam*here*exp(-max(ay-uHalf*.9,0.)*2.);
 }
 if(uCrack>0.&&(beside<uHalf*2.9||dot(q,q)<14.)){
  float soft=max(smoothstep(uHalf*2.9,uHalf*1.9,beside)*step(0.,uA),smoothstep(3.7,2.4,length(q)));
  float e=rift(q),thin=gThin,n=max(-e,0.),orbs=clamp(.45+.55*uStrain,0.,1.),hot=uA>0.?clamp(uHeat*uHeat,0.,1.):orbs,near=soft;vec2 id,mid;float d;piece(q,id,mid,d);
  // the ground beside it is broken glass: every piece lies at its own angle and shows the floor a little askew
  float h=h1(id+2.),ob=uA>0.?openAt(mid.x):0.,m=max(smoothstep(uHalf*1.25,uHalf*.25,abs(mid.y-line(mid.x))+.5*(h-.5))*min(ob*1.25,1.1),smoothstep(2.3,.5,length(mid)+.7*(h-.5))*min(uCrack,1.2)*.62*(1.-smoothstep(.35,.9,uHeal)));
  vec2 j=h2(id+5.)-.5,rel=q-mid;float turn=(h1(id+17.)-.5)*.7*m+.05*(uBeam+uStrain)*m*sin(uT*37.+j.x*40.);vec2 mv=j*.42*m+vec2(-rel.y,rel.x)*turn,lean=ux*j.x+uy*j.y;
  off+=ux*mv.x+uy*mv.y;shade*=1.+clamp(dot(lean,vec2(-1.1,1.7))*(1.-.6*min(sun,1.))-dot(j,vec2(0.,sign(q.y)))*2.4*min(sun,1.),-.68,.95)*m;
  vec2 fc=normalize(l-(ux*mid.x+uy*mid.y)+1e-4);float edge=smoothstep(.030,.004,d)*min(m*1.8,1.),face=dot(fc,vec2(-.55,-.83));shade*=1.-.72*edge*step(face,.25);lit+=mix(cArm,vec3(.95,.85,1.),.55)*smoothstep(.034,.012,d)*min(m*1.6,1.)*smoothstep(.35,.95,face)*(.10+.30*hot);
  // light welling up out of it
  lit+=mix(cArm,mix(cPink,cGold,.25*hot),hot)*near*(exp(-n*3.2)*(.004+.22*hot)+exp(-n*22.)*(.030+.55*hot));shade*=1.-.55*exp(-n*4.)*(1.-hot);
  float run=uA>RIP?pow(.5+.5*sin(q.x*1.5+uT*5.2+3.*vn(q*.8)),10.)*smoothstep(0.,.8,uA-RIP)*(1.-uHeal)*smoothstep(uHalf*1.6,0.,ay):0.;lit+=mix(cArm,cPink,.4)*run*(exp(-n*16.)*.42+exp(-n*3.5)*.05);
  if(e>0.){
   // looking in: walls going down in terraces, and open space at the bottom
   vec2 up=vec2(dot(vec2(0.,-1.),ux),dot(vec2(0.,-1.),uy))*.75+q/(uLen+4.)*.25;float hit=1.,sk=0.;for(int k=1;k<=WALLS;k++){sk=float(k)/float(WALLS);if(rift(q+up*sk*.62)-sk*.085<0.){hit=0.;break;}}
   vec3 c;if(hit<.5){float a0=sk-1./float(WALLS),a1=sk;for(int k=0;k<3;k++){float am=(a0+a1)*.5;if(rift(q+up*am*.62)-am*.085<0.)a1=am;else a0=am;}sk=a1;
     // a slab of the floor itself, then the raw stone under it, lit from the deep and by whatever burns above
     vec2 at=q+up*sk*.62;vec3 slab=pic(-off)*1.15+vec3(.012,.008,.02);float grain=.45+.55*vn(vec2(at.x*7.,sk*26.))+.35*vn(vec2(at.x*21.,sk*9.));
     vec3 stone=mix(vec3(.050,.034,.080),vec3(.006,.003,.022),sk)*(.55+1.1*step(.45,vn(vec2(at.x*2.6,sk*13.+vn(at*3.)))));c=mix(slab,stone,smoothstep(.10,.16,sk+.05*(grain-.7)))*grain*(1.15-.55*sk);
     c*=mix(.85,.30,smoothstep(.0,.8,sk));c+=cArm*.012*sk*sk*grain+burn(hot,q)*(.06+.62*sk*sk)*grain;c*=1.+min(lamp,vec3(2.))*.5;}
   else c=deep(q*1.05-l*.16)*1.05+burn(hot,q);
   c=mix(c,cVoid*.05+burn(hot,q)*step(0.,uA)+deep(q*1.3)*.16,thin*smoothstep(.010,.030,e)*.88);float lip=smoothstep(mix(.024,.016,thin),mix(.008,.006,thin),e);c=mix(c,mix(vec3(.42,.24,.80),vec3(1.4,1.0,.88),hot)*(.80+.50*hot),lip*(.30+.70*smoothstep(.25,.75,vn(q*2.3)))*(.85+.15*hot));
   // what is left of the ground hangs in there
   float isle=h1(id+31.),gi=.045+.13*h1(id+37.);if(isle<.42&&e>.05&&uA>0.){vec2 bob=vec2(0.,.035*sin(uT*1.7+isle*50.));float in_=d-gi;if(in_>0.){vec3 g=pic(-(off+bob+lean*.3))*(.62+.5*max(dot(lean,vec2(-1.,1.6)),-.5));g+=mix(cArm,cPink,hot)*exp(-in_*40.)*(.12+.5*hot);c=mix(c,g,smoothstep(0.,.012,in_)*uHasFloor);}}
   over=c;al=smoothstep(0.,.012,e);}
  // where it knits together: a bright stitch running home, and the scar it leaves
  float zx=zip()-.55;if(uHeal>0.&&uHeal<1.){vec2 zp=vec2(max(zx,0.),line(max(zx,0.))),dz=q-zp;float live=smoothstep(uLen+.5,uLen-1.,zx)*(1.-smoothstep(.93,1.,uHeal)),r2=dot(dz,dz),ys=q.y-line(q.x),beh=q.x-zx;
   lit+=(vec3(1.,.94,.97)*exp(-r2*70.)*2.2+cPink*exp(-sqrt(r2)*3.6)*.55+vec3(1.,.85,.95)*exp(-dz.x*dz.x*500.-dz.y*dz.y*7.)*1.2)*live;
   lit+=mix(cPink,cArm,smoothstep(0.,3.,beh))*(exp(-abs(ys)*60.)*1.1+exp(-abs(ys)*10.)*.12)*step(0.,beh)*exp(-max(beh,0.)*.55)*smoothstep(uLen,uLen-1.,q.x)*step(0.,q.x)*(1.-smoothstep(.93,1.,uHeal));}
 }
 // shadows of what flies overhead
 if(uA>0.&&uA<HOLD+2.4&&ay<uHalf*3.){float c0=floor(q.x/.72),sh=0.;for(int w=0;w<2;w++)for(int i=-2;i<=2;i++)for(int k=0;k<2;k++){vec2 p;float up,big;vec3 sp;rock(c0+float(i),k==0?1.:-1.,float(w),p,up,big,sp);if(big<=0.)continue;float dd=length(q-p)/(big*(1.1+.5*up));sh=max(sh,smoothstep(1.35,.45-.2*min(up,1.),dd)*.78/(1.+up*.55));}shade*=1.-sh;lit*=1.-sh*.7;lamp*=1.-sh*.6;over*=1.-sh*.6;}
 off*=rim;shade=mix(1.,shade,rim);shade*=1.-uDim*max(smoothstep(9.3,3.2,R),smoothstep(uHalf*4.2,uHalf*2.,beside)*step(0.,uA));lit*=rim;lamp*=rim;al*=rim;
 if(uGlow>0.){lit+=lamp*.055;float k=uGlow;for(int i=0;i<16;i++){vec4 b=uBody[i];if(b.z>0.)k*=smoothstep(b.z*.94,b.z*1.06,length(l-b.xy));}
  vec3 c=min(mix(pow(lit+.03,vec3(1./2.2))-.2031,pow(over,vec3(1./2.2)),al),1.);o=vec4(c,max(al,max(c.r,max(c.g,c.b))))*k;return;}
 if(uHasFloor<.5){lit+=lamp*.05;float A=1.-(1.-al)*min(1.,shade);vec3 c=min(mix(pow(lit+.03,vec3(1./2.2))-.2031,pow(over,vec3(1./2.2)),al),1.);o=vec4(c,max(A,max(c.r,max(c.g,c.b))));return;}
 vec3 c=vec3(pic(-off*.94).r,pic(-off).g,pic(-off*1.06).b)*shade*(1.+lit*1.6+lamp*1.35)+lit+lamp*.010;c=mix(c,over,al);o=vec4(pow(max(c,0.),vec3(1./2.2)),1.);}`;
const BEAM=`#version 300 es
precision highp float;precision highp int;in vec2 l;out vec4 o;
uniform vec2 uDir;uniform vec4 uHit[8];uniform float uLen,uHalf,uSeed,uT,uSize,uA,uWidth,uBeam,uStrain,uPower,uBack;uniform vec3 uWave;
${NOISE}${ROCKS}
vec3 film(vec3 c){float m=max(c.r,max(c.g,c.b));if(m>.8)c*=(.8+.2*(1.-exp((.8-m)/.5)))/m;return min(c+max(m-1.5,0.)*.13,vec3(1.));}
// it leaves the mouth of the orb and is at its full width within a square
float flare(float x){float u=1.-clamp(x/1.15,0.,1.);return 1.-pow(u,1.8);}
void main(){
 vec2 q=vec2(dot(l,uDir),dot(l,vec2(-uDir.y,uDir.x)));vec2 lo=l+uDir*uBack;float R=length(lo);if(abs(q.y)>uHalf*3.2&&R>4.6)discard;if(q.x<-4.6||q.x>uLen+2.6)discard;
 vec3 col=vec3(0.);float dark=0.;
 // light and dust dragged in while it gathers, hardest just before it goes
 float gather=(1.-step(0.,uA))*smoothstep(.02,.12,uSize)*smoothstep(4.4,2.6,R);
 if(gather>0.){float an=atan(lo.y,lo.x)+.9*log(R+.05);for(int i=0;i<2;i++){float f=float(i),N=26.+15.*f,v=(an/6.2832+.5)*N,k=floor(v);k=mod(k,N);vec2 j=h2(vec2(k,f*7.+uSeed));float sp=.35+.7*j.x+.9*uPower,u=fract(j.y*7.+uT*sp+R*.0),r=mix(3.6,uSize*1.1,u*u);
   float dx=(R-r)/(.10+.55*u),dy=(fract(v)-.5)*6.2832/N*R;col+=mix(vec3(1.),mix(cPink,cBlue,step(.5,j.x)),.5)*exp(-dx*dx-dy*dy/((.00035+.0007*j.x)*mix(.12,.9,u)))*sin(3.14*u)*gather*(.25+1.15*uPower)*step(j.y,.30+.6*uPower);}}
 for(int i=0;i<3;i++){float a=uWave[i];if(a<=0.||a>.62||i==2)continue;float g=float(i),r=uSize+(1.5+.9*g)*(1.-exp(-a*4.6)),w=(R-r)/(.030+.10*a);col+=mix(vec3(1.,.9,.95),mix(cPink,cArm,.4),smoothstep(0.,.3,a))*(exp(-w*w)+.22*exp(-abs(w)*.5))*pow(1.-a/.62,1.8)*(.34+.42*g);}
 if(uStrain>.002){float an=atan(q.y,q.x),k=0.;for(int i=0;i<2;i++){float f=float(i),N=9.+5.*f,v=(an/6.2832+.5)*N+uT*(.5-f),c=mod(floor(v),N),j=h1(vec2(c,f+uSeed)),w=(fract(v)-.5)/N*6.2832*R;
   k+=exp(-w*w/(.0003+.0011*uStrain*R))*exp(-max(R-uSize,0.)/(.25+1.5*j*uStrain))*step(uSize*.9,R)*step(.35,j)*(.6+.4*sin(uT*38.+j*30.));}
  col+=mix(vec3(1.,.93,.95),cPink,smoothstep(uSize,uSize+1.3,R))*k*uStrain*1.2;}
 if(uA>=0.&&uA<.5){float fw=q.x/max(R,.01),k=exp(-uA*7.),N=52.,v=(atan(q.y,q.x)/6.2832+.5)*N,c=floor(v);vec2 j=h2(vec2(c,uSeed));float r=(2.4+4.6*j.x)*(1.-exp(-uA*(5.+4.*j.y))),dx=(R-r)/(.20+.6*k),dy=(fract(v)-.5)*6.2832/N*R;col+=mix(cGold,vec3(1.),j.y)*exp(-dx*dx-dy*dy*1400.)*smoothstep(.35,.8,fw)*k*1.9;
  col+=vec3(1.,.94,.96)*(exp(-dot(l-uDir*.7,l-uDir*.7)*1.5)*2.0+exp(-length(l-uDir*.5)*1.1)*.45)*exp(-uA*11.);}
 if(uA>0.&&uBeam>0.){float S=max(uSize,.02),x=q.x+uBack,xm=.73*S,M=.64*S,T=uT,fro=smoothstep(0.,.045,x-xm+.19*S*sqrt(max(1.-q.y*q.y/(M*M),0.)))*smoothstep(uLen+.5,uLen-1.6,x);
  // first a needle of light, all the way; then everything follows it
  float needle=smoothstep(.30,.03,uWidth)*fro*uBeam;col+=(vec3(1.,.96,.98)*exp(-q.y*q.y*1300.)*1.9+cPink*exp(-abs(q.y)*11.)*.45)*needle;
  float s=uA-.01-.05*x/uLen;if(s>0.&&uWidth>.03){
   float W=(1.-exp(-s*70.)),fl=exp(-s*7.),thin=min(1.,uWidth*2.);
   // whoever stands in it parts the stream
   float open_=0.;vec2 bend=q;for(int i=0;i<8;i++){vec4 h=uHit[i];if(h.z<=0.)continue;vec2 d=q-vec2(dot(h.xy,uDir),dot(h.xy,vec2(-uDir.y,uDir.x)));float r2=dot(d,d)/(h.z*h.z*1.3);float rr=length(d),in_=smoothstep(h.z*1.55,h.z*.75,rr);bend.y-=d.y*.30*in_;open_=max(open_,smoothstep(h.z*1.35,h.z*.55,rr)*.95);}
   float H=mix(M*.94*min(uWidth*1.2,1.),uHalf*uWidth*W,flare(x-xm))*(1.+.05*sin(x*1.7-T*21.)),y=bend.y/max(H,.02),a=abs(y);vec3 b=vec3(0.);float body=0.;
   // shells inside one another, each turning, each with a far side and a near side
   for(int i=0;i<4;i++){float f=float(i),rr=.34+.20*f+.05*(vn(vec2(x*1.1-T*(13.-f),f*9.+sign(y)))-.5)*(1.+f);if(a>=rr)continue;float sn=y/rr,cs=sqrt(max(1.-sn*sn,.0)),ph=asin(clamp(sn,-1.,1.)),turn=T*(3.4-.7*f)*(i==1||i==3?-1.:1.),path=min(1./(cs+.16),3.2);
    vec3 hue=i==0?mix(vec3(1.),cGold,.45):i==1?mix(cPink,cGold,.30):i==2?mix(cPink,cArm,.55):mix(cArm,cBlue,.60);float sp=21.-3.6*f;
    for(int z=0;z<2;z++){float an=z==0?3.1416-ph:ph,near=float(z);vec2 u=vec2((x-T*sp)*(.36+.05*f),an*(1.35+.35*f)+turn+f*11.+x*.55*(i==1||i==3?-1.:1.));
     float n=vn(u)*.62+vn(u*vec2(2.3,2.6)+3.)*.38,ri=1.-abs(2.*n-1.),fil=pow(ri,9.),mist=n*n;b*=1.-near*.16*fil;b+=hue*(fil*(.35+1.55*near)*mix(.7,1.3,cs)+mist*(.05+.13*near)*path)*(1.12-.14*f);}
    body=max(body,smoothstep(0.,.35,cs));}
   // the heart, too bright to look at, with bolts running through it
   float hy=bend.y/max(H,.02),bolt=pow(vn(vec2((x-T*30.)*.55,2.)),3.),root=exp(-max(x-xm,0.)*1.9),knot=root*(.5+.5*cos((x-xm)*7.5-T*3.)),core=exp(-hy*hy*(190.-120.*bolt)*mix(1.,.10,root))*3.2+exp(-hy*hy*38.*mix(1.,.16+.25*(1.-knot),root))*(.80+1.2*bolt+1.1*knot);b+=vec3(1.,.95,.93)*core+cGold*exp(-a*7.5)*.55+cPink*exp(-a*3.4)*.34;
   // arcs coiled round it: large and bright where they come toward us, small and dim behind
   for(int i=0;i<2;i++){float f=float(i),ph=x*(.95+.12*f)-T*(10.5+f)+f*2.0944,z=cos(ph),jag=(vn(vec2(x*5.-T*30.,f*7.))-.5)*.13+(vn(vec2(x*13.-T*50.,f*3.))-.5)*.05,yy=(.90+.10*z)*sin(ph)+jag,d=abs(y-yy)*H,near=.5+.5*z,th=mix(.010,.034,near*near),live=smoothstep(.25,.55,vn(vec2(x*.45-T*6.,f*5.+T)));
    float hide=mix(clamp(1.-core*.7,0.,1.),1.,step(0.,z));vec3 hue=i==0?cGold:i==1?cPink:mix(cBlue,vec3(1.),.25);b+=(vec3(1.,.97,.98)*exp(-d*d/(th*th))*(.35+1.7*near)+hue*exp(-d/(th*4.5))*(.10+.75*near))*live*hide*smoothstep(.2,.9,x);}
   // rings of force it punches through the air: a near half in front, a far half behind
   for(int i=0;i<2;i++){float u=fract(T*.95+float(i)/2.),cx=xm+u*(uLen+.5),fk=flare(cx-xm),hh=mix(M*1.15,uHalf*uWidth*W*(1.02+.34*u),fk),wx=hh*.30;vec2 e2=vec2((x-cx)/wx,q.y/max(hh,.05));float e=length(e2),near=smoothstep(-.35,.6,-e2.x),d=(e-1.)*mix(hh,wx,abs(e2.x)/max(e,.01)),th=mix(.012,.040,near);
    float hide=mix(clamp(1.-core*.8-body*.45,0.,1.),1.,near);vec3 g=(vec3(1.,.96,.95)*exp(-d*d/(th*th))+mix(cPink,cArm,u)*exp(-abs(d)/(th*3.2))*.55)*(.30+1.0*near)*hide*(1.-u*.75)*thin;b+=g;body=max(body,max(g.r,g.b)*.6);}
   b+=vec3(1.,.93,.95)*fl*3.2*smoothstep(1.05,.45,a);b*=.82+.55*smoothstep(.50,.95,vn(vec2(x*.55-T*17.,1.5)))+.6*exp(-pow((uA-.60)*8.,2.));
   float env=smoothstep(1.06,.80,a),spill=exp(-max(a-.75,0.)*H*2.6)*.26;b+=mix(cPink,cArm,smoothstep(.8,1.8,a))*spill*step(.02,uWidth);
   b*=fro*min(1.,W*2.5);float part=1.-.80*open_*(1.-fl);b*=mix(1.,part,step(.001,open_));col+=b;dark=max(dark,env*fro*.80*part*min(1.,W));
   // bow wave and spray where it strikes somebody
   for(int i=0;i<8;i++){vec4 h=uHit[i];if(h.z<=0.)continue;float si=uA-h.w;if(si<0.)continue;vec2 d=q-vec2(dot(h.xy,uDir),dot(h.xy,vec2(-uDir.y,uDir.x)));float r_=length(d),fc=-d.x/max(r_,.01),an=atan(d.y,d.x),rough=vn(vec2(an*5.+(d.y>0.?-T:T)*9.,T*7.))-.5,rd=h.z*(1.02+.40*(1.-max(fc,0.))+.20*rough),w=(r_-rd)/(.022+.10*(1.-fc)*(.6+rough)),str=thin*(1.+1.6*exp(-si*7.));
    col+=(vec3(1.,.97,.95)*exp(-w*w)*1.5+mix(cGold,cPink,.5)*exp(-abs(r_-rd)*7.)*.55)*smoothstep(.0,.75,fc)*str*(.55+.9*(rough+.5));
    vec2 g=vec2(an*9.,0.);float ck=floor(g.x);vec2 j=h2(vec2(ck,float(i)+uSeed));float u=fract(j.x+T*(2.4+2.*j.y)),rr=rd+u*(.7+1.5*j.y)*(.6+h.z),dx=(r_-rr)/(.07+.22*u),dy=(fract(g.x)-.5)/9.*r_;col+=mix(vec3(1.),cGold,u)*exp(-dx*dx-dy*dy*1700.)*(1.-u)*1.9*str*smoothstep(-.95,-.2,fc);}
  }
 }
 // spent, it falls in on itself: one last spark
 if(uA>HOLD+.10&&uA<RIP+.6){float z=max(uA-RIP+.05,0.),k=exp(-z*9.)*smoothstep(HOLD+.10,RIP-.04,uA),f=length(l);col+=(vec3(1.,.96,.98)*exp(-f*f*60.)*2.+cPink*exp(-f*5.)*.6+vec3(1.,.9,.97)*(exp(-abs(q.x)*34.-abs(q.y)*2.2)+exp(-abs(q.y)*34.-abs(q.x)*3.5))*.8)*k;}
 if(uA>0.&&uA<HOLD+2.4){vec2 upq=vec2(-uDir.y,-uDir.x);float c0=floor(q.x/.72);
  for(int w=0;w<2;w++)for(int i=-4;i<=4;i++)for(int k=0;k<2;k++){vec2 p;float up,big;vec3 sp;rock(c0+float(i),k==0?1.:-1.,float(w),p,up,big,sp);if(big<=0.)continue;float sz=big*(1.+.42*up);vec2 d=q-p-upq*up*.95;if(dot(d,d)>sz*sz*2.6)continue;
   float ca=cos(sp.x),sa=sin(sp.x);vec2 e=mat2(ca,sa,-sa,ca)*d/sz;e.x*=.80+.35*sp.y;float poly=-9.,face=0.;for(int n=0;n<6;n++){float an=(float(n)+.55*(h1(vec2(float(n),sp.y*91.))-.5))*1.0472,v=dot(e,vec2(cos(an),sin(an)))-(.62+.30*h1(vec2(float(n),sp.z*77.)));if(v>poly){poly=v;face=an;}}
   float solid=smoothstep(.05,-.05,poly);if(solid<=0.)continue;vec2 fn=vec2(cos(face+sp.x),sin(face+sp.x)),fl_=vec2(dot(fn,uDir),0.);float top=step(poly,-.34),toward=max(-fn.y*sign(p.y),0.),glow=uBeam*min(uWidth,1.);
   vec3 c=vec3(.085,.075,.115)*(top>.5?1.5:.55+.7*max(dot(fn,upq),0.))*(.75+.5*vn(e*5.+sp.y*9.));c+=(mix(cPink,cGold,.45)*(1.-top)*toward*1.25+cPink*.10)*glow+mix(cArm,cPink,.3)*(1.-top)*max(dot(fn,-upq),0.)*.30*(1.-glow);
   col=mix(col,c,solid);dark=max(dark,solid);}}
 if(uA>.3&&uA<${B.healed.toFixed(2)}-.9){vec2 upq=vec2(-uDir.y,-uDir.x);vec2 g=q/.46;vec2 c0=floor(g);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 id=c0+vec2(i,j);if(id.x<0.||id.x*.46>uLen-1.)continue;vec2 h=h2(id+uSeed);float u=fract(h.x*9.+uA*(.35+.45*h.y)),keep=step(.52,h1(id+7.))*smoothstep(uHalf*1.15,uHalf*.3,abs(id.y+.5)*.46);
   vec2 at=(id+.3+.4*h)*.46+upq*(u-.3)*.42+vec2(0.,.05*sin(uA*5.+h.x*30.));float d=length(q-at),sz=.010+.016*h.y;col+=mix(cPink,vec3(1.,.9,.95),h.y)*(exp(-d*d/(sz*sz))*1.4+exp(-d/(sz*2.4))*.22)*sin(3.14*u)*keep*smoothstep(.3,1.3,uA)*(1.-smoothstep(${(B.healed-2.6).toFixed(2)},${(B.healed-.9).toFixed(2)},uA));}}
 // whoever stands in the way
 for(int i=0;i<8;i++){vec4 h=uHit[i];if(h.z<=0.)continue;float s=uA-h.w;if(s<0.||s>1.6)continue;vec2 d=l-h.xy;float r=length(d),k=exp(-s*3.2),w=(r-h.z*(1.+.55*(1.-exp(-s*5.))))/(.02+.05*s),an=atan(d.y,d.x);
  float ray=pow(.5+.5*sin(an*7.+h1(vec2(float(i),uSeed))*20.),14.)*exp(-pow(r/(h.z*1.9),2.));col+=(mix(cPink,vec3(1.),.6)*(exp(-w*w)*.8*exp(-s*6.))+cPink*exp(-r/h.z*1.3)*.22)*k;}
 col=film(col);float mc=max(col.r,max(col.g,col.b)),al=clamp(max(mc*.88+dark*(1.-mc),dark),0.,1.);o=vec4(min(col,vec3(1.)),al);}`;
// The orb: a ball of squeezed space. q: in its own radii, x the way it fires. Its axis leans a little toward the viewer, so the side it opens on is in sight
const ORB=`#version 300 es
precision highp float;in vec2 l;out vec4 o;
uniform vec2 uDir;uniform float uSize,uBack,uT,uSeed,uLight,uDisc,uPower,uStrain,uLeak,uOpen,uSpin;uniform vec2 uShiver;
${NOISE}
mat2 rot(float a){float c=cos(a),d=sin(a);return mat2(c,d,-d,c);}
vec3 film(vec3 c){float m=max(c.r,max(c.g,c.b));if(m>.8)c*=(.8+.2*(1.-exp((.8-m)/.5)))/m;return min(c+max(m-1.5,0.)*.13,vec3(1.));}
vec3 heat(float h){vec3 c=mix(vec3(1.,.95,.90),cGold,smoothstep(0.,.22,h));c=mix(c,cPink,smoothstep(.12,.45,h));c=mix(c,cArm,smoothstep(.40,.75,h));return mix(c,cBlue,smoothstep(.70,1.05,h));}
// burning gas going round: it shears as it goes, but is renewed before it can wind up into lines
float gas(vec2 p,float r,float speed){float n=0.;vec2 d=p/max(r,.01);for(int k=0;k<2;k++){float f=fract(uT*.55+.5*float(k)),w=1.-abs(2.*f-1.);vec2 c=rot(-uSpin*speed-(f-.5)*4.2/r-1.7*log(r))*d;
  float a=vn(c*2.1+vec2(r*1.9,uSeed+9.*float(k))),b=vn(c*5.2+vec2(uSeed,r*4.6+a*1.5+5.*float(k)));n+=w*(a*.55+b*.45);}return n;}
float shell(vec2 g){vec2 n=floor(g),f=fract(g),mr=vec2(0.),mg=vec2(0.);float b=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=vec2(i,j),v=c+.05+.9*h2(n+c+uSeed)-f;float d=dot(v,v);if(d<b){b=d;mr=v;mg=c;}}
 float e=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=mg+vec2(i,j),v=c+.05+.9*h2(n+c+uSeed)-f;if(dot(mr-v,mr-v)>.0001)e=min(e,dot(.5*(mr+v),normalize(v-mr)));}return e;}
void main(){
 if(uSize<.003)discard;vec2 w=l+uDir*uBack-uShiver,q=vec2(dot(w,uDir),dot(w,vec2(-uDir.y,uDir.x)))/uSize;float px=length(vec2(dFdx(l.x),dFdy(l.y)))/uSize*.7;
 // swollen, it does not hold its shape
 float an=atan(q.y,q.x);q/=1.+uStrain*.045*sin(an*3.+uT*31.)+uStrain*.03*sin(an*5.-uT*43.);float R=length(q);if(R>4.6)discard;
 vec3 col=vec3(0.),glow=vec3(0.);float cover=0.,fade=smoothstep(4.6,2.6,R)*mix(1.,mix(.30,1.,smoothstep(-1.35,.25,q.x)),smoothstep(1.02,1.35,R)),in_=smoothstep(1.+px,1.-px,R);
 // the light it bends round itself: the far side of the disc, seen over the top of the ball
 if(R>.9){float n=gas(q,R,.8),x=R-1.,tongue=smoothstep(.30,.85,n+.28-x*(.62-.16*min(uPower,1.5))),lick=pow(n,2.)*exp(-x*1.5);
  col+=heat(x*.62+.32*(1.-n))*(tongue*1.7+lick*.7)*exp(-x*1.25)*(.55+.45*uDisc)*(1.-in_);glow+=mix(cPink,cArm,smoothstep(0.,1.6,x))*exp(-x*1.7)*.34*(1.-in_);}
 // the disc: thin, and seen almost from its edge. The far half passes behind the ball, the near half in front
 vec2 d=vec2(q.x/.30,q.y);float r=length(d),outer=1.35+1.75*uDisc;vec4 disc=vec4(0.);
 if(r>1.1&&r<outer*1.25){float n=gas(d,r,1.),h=(r-1.3)/max(outer-1.3,.1),e=smoothstep(1.18,1.42,r)*(1.-smoothstep(.55,1.10,h+.45*(n-.5))),fil=smoothstep(.34,.78,n),toward=1.+.20*q.y/r;
  disc=vec4(heat(h*.95+.10*(1.-n))*(.22+1.9*fil)*(1.25-.45*h)*toward*toward*e,e*(.35+.6*fil));}
 float near=smoothstep(.02,-.02,q.x);col=mix(col+disc.rgb*(1.-in_)*(1.-near),col,0.);cover=max(cover,disc.a*(1.-in_)*(1.-near)*.7);
 // the ball
 if(in_>0.){float z=sqrt(max(1.-R*R,0.)),rim=pow(1.-z,2.6);vec2 e=rot(-uSpin*.35-1.9*(1.-R))*q/(.42+z);
  vec3 c=cVoid*.25;float n=fbm(e*1.5+vec2(uSeed,uT*.25)),m=fbm(e*2.6-vec2(uT*.3,uSeed));c+=(cArm*pow(n,3.)*2.2+cPink*pow(m,4.)*2.6+cBlue*pow(n*m,2.)*2.5)*smoothstep(.10,.95,R)*(.35+.35*uPower);
  vec2 g=e*3.4,k=floor(g),j=h2(k+uSeed);float sd=length(fract(g)-.2-.6*j);c+=mix(vec3(1.),cPink,j.x*.6)*exp(-sd*sd*mix(700.,160.,j.y))*step(.55,h1(k+3.))*(.5+.5*sin(uT*5.+30.*j.x))*1.3;
  c+=mix(cArm,cPink,.45+.4*q.y)*rim*(.75+.55*uPower);c+=vec3(.75,.65,1.)*pow(max(dot(vec3(q,z),normalize(vec3(-.35,-.62,.70))),0.),26.)*.16;
  // it cracks like a shell, and what is inside shines through
  if(uLeak>.01){vec2 u=vec2(q.x-.55,q.y)/(.55+z);u+=(vec2(vn(u*3.1+uSeed),vn(u*3.1+uSeed+9.))-.5)*.42+(vec2(vn(u*11.),vn(u*11.+5.))-.5)*.09;float far=length(q-vec2(.72,0.)),a=shell(u*1.55),b=shell(u*3.6+7.)+.16*smoothstep(.62,.38,vn(u*1.9+3.)),reach=(1.-smoothstep(.15+1.45*uLeak,.55+1.75*uLeak,far+.5*(vn(u*2.4+uSeed*2.)-.5)))*(.8+.2*sin(uT*47.)),wd=(.012+.060*uLeak)*(.35+1.1*vn(u*2.7+4.))*(1.25-.45*far);
   glow+=(vec3(1.,.95,.98)*smoothstep(wd,wd*.3,a)*1.9+mix(cPink,cGold,.2)*exp(-a*11.)*(.35+.85*uLeak)+vec3(1.,.72,.88)*smoothstep(.030,.004,b)*.8*uLeak)*reach*min(uLeak*2.,1.4)*in_;}
  col=mix(col,c,in_);cover=max(cover,in_);}
 float rr=(R-1.015)/max(.028,px*1.2);col+=vec3(1.,.93,.92)*(exp(-rr*rr)*1.25+exp(-abs(rr)*.30)*.24)*(.60+.40*gas(q,1.,1.4)+.35*uPower);
 col=mix(col,disc.rgb,disc.a*near*.96);col+=disc.rgb*near*.35;cover=max(cover,disc.a*near);
 // sparks held in orbit, more with every pulse
 for(int i=0;i<4;i++){float f=float(i),on=smoothstep(.18+.30*f,.34+.30*f,uPower)*uDisc;if(on<=0.)continue;vec2 v=rot(.55+f*1.9+.12*uT)*q;float rad=1.42+.24*f;v.y/=.26+.10*f;float vr=length(v),dl=abs(vr-rad)*mix(1.,.33,abs(v.y)/max(vr,.01)),ph=fract(atan(v.y,v.x)/6.2832-uT*(1.05-.12*f)*(mod(f,2.)<.5?1.:-1.)+f*.37);if(mod(f,2.)>.5)ph=1.-ph;
  float tail=pow(ph,7.)*smoothstep(1.,.97,ph),front=v.y>0.?1.:1.-in_;col+=(vec3(1.,.96,.97)*exp(-dl*dl/(.0002+.0011*tail+px*px))*1.5+mix(cPink,cBlue,f*.33)*exp(-dl*13.)*.45)*tail*front*on;}
 // the blade of light along the disc when it leaps
 glow+=mix(vec3(1.,.9,.95),cPink,smoothstep(0.,2.5,abs(q.y)))*exp(-abs(q.x)*(17.-7.*uStrain))*exp(-abs(q.y)*.85)*(.15*uPower+.65*uStrain)*(1.-in_*.75);
 // broken open: the lip of the mouth, and the inside lit by what comes out
 if(uOpen>0.){vec2 m=vec2((q.x-.73)/.19,q.y/.64);float e=length(m),dm=(e-1.)*mix(.64,.19,abs(m.x)/max(e,.01));glow+=(vec3(1.,.96,.97)*exp(-dm*dm*900.)*2.2+vec3(1.,.70,.82)*exp(-abs(dm)*7.)*.95+cPink*exp(-abs(dm)*2.4)*.35)*uOpen*(R<1.?1.:exp(-(R-1.)*3.));}
 col=film((col*uLight+glow*max(uLight,min(uLeak*1.1,1.)))*fade);float lum=max(col.r,max(col.g,col.b)),al=clamp(max(cover*fade*smoothstep(0.,.12,max(uLight,uLeak)),lum*.92),0.,1.);
 o=vec4(col,al);}`;
const programs=()=>({floor:PIXI.Program.from(VERT,FLOOR,"nova-laser-floor"),beam:PIXI.Program.from(VERT,BEAM,"nova-laser-beam"),
 orb:PIXI.Program.from(VERT,ORB,"nova-laser-orb")});
const F=n=>new Float32Array(n);
let ready=false,failed=false,warming=null,copier=null;const live=new Map();
const fail=e=>{failed=true;console.warn("Elouise Toolbox | Space Laser keeps its plain look on this system.",e);stopLasers();};
/** Have the graphics card prepare it while nobody waits for it. */
export function prepareLaser(){
 if(failed||!canvas?.app?.renderer)return Promise.resolve();
 if(canvas.app.renderer.context.webGLVersion!==2){failed=true;return Promise.resolve();}
 return warming??=compile(canvas.app.renderer,Object.values(programs())).then(()=>{ready=true;},fail);
}
const darkness=()=>canvas.environment?.darknessLevel??canvas.darknessLevel??canvas.scene?.environment?.darknessLevel??0;
const floorOf=()=>{let low=Infinity;for(const o of canvas.tokens.placeables)if(o.visible)low=Math.min(low,o.document.elevation??0);const level=canvas.level?.elevation?.bottom;if(Number.isFinite(level))low=Math.max(low,level);return Number.isFinite(low)?low:0;};
// The blow is felt: the whole picture jolts a few pixels, as one. Nothing in the scene itself moves, and those who asked for calm are left alone.
export const calm=()=>{try{return !!game.settings.get("core","photosensitiveMode")||matchMedia("(prefers-reduced-motion: reduce)").matches;}catch{return false;}};
let shaker=null;
/** who: {ux, uy: the way it is thrown, calm} | force: 0 to 1 | t: seconds. The strongest blow wins. */
export function shake(who,force,t){
 const view=canvas?.app?.view;if(!view?.style)return;
 if(force<.02||who.calm){if(shaker===who){shaker=null;view.style.translate="";}return;}
 if(shaker&&shaker!==who&&shaker.force>force){who.force=force;return;}
 shaker=who;who.force=force;const px=Math.min(11,force*11);view.style.translate=`${(px*(Math.sin(t*71)*.7+who.ux*Math.cos(t*53)*.6)).toFixed(1)}px ${(px*(Math.sin(t*89+1)*.7+who.uy*Math.cos(t*53)*.6)).toFixed(1)}px`;
}
class Shot{
 constructor({shape,targets,seen,age}){
  const G=this.G=canvas.dimensions?.size??canvas.grid.size,{ux,uy}=shape;this.seen=seen;this.calm=calm();this.ux=ux;this.uy=uy;this.began=performance.now()-age*1000;
  const ahead=AHEAD,at=this.at={x:shape.start.x/G+ux*ahead,y:shape.start.y/G+uy*ahead},len=shape.len/G-ahead,half=shape.r/G,seed=1+Math.floor(this.began%89);
  const u={uDir:[ux,uy],uLen:len,uHalf:half,uSeed:seed,uT:0,uSize:0,uBack:0,uA:-1,uBeam:0,uWave:[0,0,0],uBox:F(4)};
  const rect=this.rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2),p=programs();
  const mesh=(program,own)=>still(new PIXI.Mesh(rect,new PIXI.Shader(program,own),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
  copier??=floorCopy(canvas.app.renderer);
  const ground=()=>({...u,uBox:F(4),uFull:F(2),uRect:F(4),uBody:F(64),uF:copier.texture,uMass:0,uWidth:0,uHeat:0,uHeal:0,uGlow:0,uHasFloor:1,uStrain:0,uPower:0,uCrack:0,uDim:0,uKick:[0,0]});
  this.ground=mesh(p.floor,ground());this.glow=mesh(p.floor,ground());
  const hit=F(32);targets.slice(0,8).forEach((t,i)=>{const x=t.x/G-at.x,y=t.y/G-at.y;hit.set([x,y,Math.max(.2,t.r/G),.02+.05*clamp((x*ux+y*uy)/len)],i*4);});
  this.beam=mesh(p.beam,{...u,uBox:F(4),uWidth:0,uStrain:0,uPower:0,uHit:hit});
  this.orb=mesh(p.orb,{uDir:[ux,uy],uSeed:seed,uBox:F(4),uSize:0,uBack:0,uT:0,uLight:0,uDisc:0,uPower:0,uStrain:0,uLeak:0,uOpen:0,uSpin:0,uShiver:[0,0]});
  this.box={};const draw=this.ground._render,box=this.box;
  this.ground._render=function(r){const s=this.shader.uniforms,got=copier.take(r,box,s);if(got===null)return;s.uHasFloor=got?1:0;draw.call(this,r);};
  // the boxes the drawing needs, in squares from the orb
  const bound=(pad,round,over)=>{const ex=ux*(len+over),ey=uy*(len+over),x0=Math.min(-round,ex-pad),y0=Math.min(-round,ey-pad),x1=Math.max(round,ex+pad),y1=Math.max(round,ey+pad);return [x0,y0,x1-x0,y1-y0];};
  this.wide=bound(half*4.3,9.4,.2);this.slim=bound(half*3.2,4.6,1.2);this.near=[-9.4,-9.4,18.8,18.8];
 }
 layers(){
  const z=floorOf();if(!this.back||this.back.destroyed||this.back.parent!==canvas.primary||this.back.elevation!==z){const b=still(primaryLayer(z));b.addChild(this.ground);if(this.back&&!this.back.destroyed){this.back.parent?.removeChild(this.back);this.back.destroy();}this.back=b;}
  if(!this.front||this.front.destroyed||!this.front.parent){this.front=still(frontLayer(false));this.front.addChild(this.glow,this.orb,this.beam);}
  for(const c of [this.back,this.front]){c.position.set(this.at.x*this.G,this.at.y*this.G);c.scale.set(this.G);}
 }
 /** Returns false when it is over. */
 draw(now){
  const t=(now-this.began)/1000;if(t>=TOTAL)return false;
  this.layers();const shown=!!this.seen();this.back.visible=this.front.visible=shown;if(!shown){shake(this,0,0);return true;}
  const f=laserFrame(t),G=this.G,box=f.a>0?this.wide:this.near,dark=clamp((darkness()-.1)/.55);
  Object.assign(this.box,{x:box[0],y:box[1],w:box[2],h:box[3],world:this.back.worldTransform});
  for(const m of [this.ground,this.glow]){const s=m.shader.uniforms;s.uBox.set(box);Object.assign(s,{uT:t,uSize:f.size,uBack:f.back,uMass:f.mass,uA:f.a,uBeam:f.beam*Math.min(1,f.width),uStrain:f.strain,uPower:f.power,uCrack:f.cracked,uDim:f.dim,uKick:[.07*f.jolt*Math.sin(t*83),.07*f.jolt*Math.sin(t*97+2)],uHeat:f.heat,uWidth:f.width,uHeal:clamp(f.heal),uWave:f.waves});}
  const g=this.glow.shader.uniforms;g.uGlow=dark*.9;this.glow.visible=dark>.02;
  if(dark>.02){g.uBody.fill(0);canvas.tokens.placeables.filter(o=>o.visible).map(o=>[o.center.x/G-this.at.x,o.center.y/G-this.at.y,Math.min(o.w,o.h)/2/G]).sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1])).slice(0,16).forEach((b,i)=>g.uBody.set([...b,0],i*4));}
  const b=this.beam.shader.uniforms;shake(this,f.jolt,t);b.uBox.set(f.a>0?this.slim:[-4.6,-4.6,9.2,9.2]);Object.assign(b,{uT:t,uSize:f.size,uBack:f.back,uA:f.a,uWidth:f.width,uBeam:f.beam,uPower:f.power,uStrain:f.strain,uWave:f.waves});
  this.orb.visible=f.size>.004;const h=this.orb.shader.uniforms,e=f.size*4.6+.05;h.uBox.set([-this.ux*f.back-e,-this.uy*f.back-e,2*e,2*e]);
  Object.assign(h,{uSize:f.size,uBack:f.back,uT:t,uLight:f.light,uDisc:f.disc,uPower:f.power,uStrain:f.strain,uLeak:f.leak,uOpen:f.open,uSpin:f.spin,uShiver:[.045*f.strain*Math.sin(t*91),.045*f.strain*Math.sin(t*117+1)]});
  return true;
 }
 end(){shake(this,0,0);for(const m of [this.ground,this.glow,this.beam,this.orb])if(!m.destroyed){m.parent?.removeChild(m);m.destroy();}for(const c of [this.back,this.front])if(c&&!c.destroyed){c.parent?.removeChild(c);c.destroy();}try{this.rect.destroy();}catch{}}
}
function tick(){const now=performance.now();for(const [id,s] of live){let on=false;try{on=canvas.ready&&s.draw(now);}catch(e){fail(e);return;}if(!on){s.end();live.delete(id);}}if(!live.size)canvas.app?.ticker?.remove(tick);}
/** shape: from geometry.mjs | targets: [{x,y,r}] on the map | seen(): whether to show it now | age: seconds since the click. False when it cannot be drawn here. */
export function fireLaser({id,shape,targets=[],seen=()=>true,age=0}){
 if(!ready||failed||!canvas.ready||!shape?.valid)return false;
 try{live.get(id)?.end();live.set(id,new Shot({shape,targets,seen,age}));canvas.app.ticker.remove(tick);canvas.app.ticker.add(tick,undefined,-10);return true;}catch(e){fail(e);return false;}
}
export function stopLasers(){for(const s of live.values())try{s.end();}catch{}live.clear();canvas?.app?.ticker?.remove(tick);}
globalThis.Hooks?.on("canvasTearDown",()=>{stopLasers();try{copier?.destroy();}catch{}copier=null;});
