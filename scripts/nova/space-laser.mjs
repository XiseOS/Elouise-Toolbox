// Space Laser, drawn inside Foundry's own scene:
//   under the tokens   the floor: bent round the orb, struck by the beam, torn open, and slowly closing again
//   above the tokens   a small black hole in front of Nova, and the beam it lets go
// Tokens, names and bars are never bent. fx.mjs keeps a plain drawing for systems where this cannot run.
import {primaryLayer,frontLayer,still,floorCopy,compile} from "./scene-layers.mjs";
import {HOLE_FRAG,PALETTE,REACH} from "./star-passage.mjs";
import {powers} from "./geometry.mjs";
/** Seconds from the click. The beam leaves at the moment the rules apply. */
export const LASER_BEATS=Object.freeze({first:.72,second:1.24,strain:1.34,fire:powers.laser.impact/1000,hold:1.12,heal:1.75,healed:5.6});
const B=LASER_BEATS,TOTAL=B.fire+B.healed;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),seg=(t,a,b)=>clamp((t-a)/(b-a)),sm=v=>v*v*(3-2*v),outC=v=>1-(1-v)**3;
const spring=(t,at)=>t<at?0:1-Math.exp(-7*(t-at))*Math.cos(11*(t-at));           // past its mark, back, and at rest
/** Everything that moves, at t seconds. size: the radius of the orb in squares. */
export function laserFrame(t){
 const a=t-B.fire,strain=seg(t,B.strain,B.fire)**1.6*(a<0?1:Math.exp(-12*a)),gone=sm(seg(a,B.hold,B.hold+.34));
 // it only ever grows: two leaps, a creep in between, and a last swelling it cannot hold
 const grown=.11*outC(seg(t,.04,.5))+.10*spring(t,B.first)+.14*spring(t,B.second)+.05*seg(t,.5,B.fire)+.19*seg(t,B.strain,B.fire)**2;
 const size=grown*(a<0?1:.46+.54*Math.exp(-15*a))*(1-gone);
 return {
  a,size,mass:outC(seg(t,.04,.45)),disc:outC(seg(t,.10,.60)),light:sm(seg(t,.03,.2))*(1+1.1*Math.exp(-9*Math.abs(t-B.first-.05))+1.3*Math.exp(-9*Math.abs(t-B.second-.05))+.25*seg(t,.5,B.strain)+1.1*strain)*(1-sm(seg(a,B.hold+.2,B.hold+.36))),
  spin:t*1.6+3*Math.max(0,t-B.first)+5*Math.max(0,t-B.second)**1.2,waves:[t-B.first,t-B.second,a],strain,power:.30*outC(seg(t,.04,.5))+.32*outC(seg(t,B.first,B.first+.2))+.48*outC(seg(t,B.second,B.second+.2))+.6*strain,cracked:t<B.second?0:outC(seg(t,B.second,B.second+.17))*(1+.45*seg(t,B.strain,B.fire)),
  head:a<=0?0:1-(1-seg(a,0,.24))**1.5,width:a<=0?0:(1+.38*Math.exp(-a*9)*Math.cos(a*22))*(1-sm(seg(a,B.hold,B.hold+.30)))+.03*(1-seg(a,B.hold+.3,B.hold+.42)),beam:a<=0?0:1-sm(seg(a,B.hold+.18,B.hold+.42)),
  heat:a<=0?0:Math.exp(-Math.max(0,a-B.hold)*1.05),heal:(a-B.heal)/(B.healed-B.heal)
 };
}
const NOISE=`
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
const vec3 cBlue=vec3(.26,.42,1.),cArm=vec3(.56,.20,1.),cPink=vec3(1.,.34,.70),cGold=vec3(1.,.76,.42),cVoid=vec3(.020,.010,.060);`;
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform vec4 uBox;in vec2 aVertexPosition;out vec2 l;
void main(){l=uBox.xy+(aVertexPosition*.5+.5)*uBox.zw;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(l,1.)).xy,0.,1.);}`;
// l: squares from the orb, y down | q: the same, x the way it fires | uLen: how far the cracks run | uHalf: half the width of the beam
const FLOOR=`#version 300 es
precision highp float;precision highp int;in vec2 l;out vec4 o;
uniform vec2 uDir,uFull;uniform vec4 uRect,uBody[16];uniform sampler2D uF;uniform float uLen,uHalf,uSeed,uT,uSize,uMass,uA,uHead,uBeam,uHeat,uHeal,uGlow,uHasFloor,uStrain,uPower,uCrack;uniform vec3 uWave;
${NOISE}
float lin(float x,float s){float i=floor(x),f=fract(x);return mix(h1(vec2(i,s)),h1(vec2(i+1.,s)),f);}      // straight between points: broken, not wavy
// the ground as pieces: which one this is, its middle, and how far its nearest edge is
const float SZ=1.75;
void piece(vec2 q,out vec2 id,out vec2 mid,out float edge){vec2 g=q*SZ+uSeed*3.,n=floor(g),f=fract(g),mg=vec2(0.),mr=vec2(0.);float b=9.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=vec2(i,j),r=c+.02+.96*h2(n+c)-f;float d=dot(r,r);if(d<b){b=d;mr=r;mg=c;}}
 edge=9.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 c=mg+vec2(i,j),r=c+.02+.96*h2(n+c)-f;if(dot(mr-r,mr-r)>.0001)edge=min(edge,dot(.5*(mr+r),normalize(r-mr)));}
 id=n+mg;mid=q+mr/SZ;edge/=SZ;}
// how badly a piece is hurt, how much of it is broken away, and when it finds its way home
void hurt(vec2 id,vec2 mid,out float m,out float gap,out float seal){float ay=abs(mid.y),h=h1(id+2.),h_=h1(id+9.),s=max(uA-.17*mid.x/uLen,0.);
 float lane=smoothstep(uHalf*1.35,uHalf*.55,ay+.35*(h-.5))*smoothstep(-.5,.5,mid.x)*smoothstep(uLen+.4,uLen-.4,mid.x),burst=1.-exp(-8.*s)*cos(12.*s);
 float ring=smoothstep(2.5,.4,length(mid)+.6*(h-.5))*uCrack*(.30+.22*uStrain),late=clamp(.50*(1.-ay/uHalf)+.22*h_,0.,.66),k=smoothstep(late,late+.30,uHeal);
 float axis=smoothstep(uHalf*.62,uHalf*.10,ay+.5*(h_-.5))*lane*burst;m=max(lane*burst,ring)*(1.-k);gap=m*(.012+.040*h)+axis*(1.-k)*(.05+.24*h);
 float z=(uHeal-late-.27)/.05;seal=max(lane,min(ring*2.,1.))*(exp(-z*z)+.35*smoothstep(-.5,.5,z)*exp(-max(z,0.)*.5))*step(.001,uHeal);}
// what the second pulse breaks: jagged rays round the orb, joined here and there like struck glass
float star(vec2 p){float R=length(p),an=atan(p.y,p.x),N=9.,v=(an/6.2832+.5)*N,f=floor(v),e=-9.,go=uCrack,sh=1.-smoothstep(0.,.75,uHeal*2.2);if(sh<=0.)return e;
 for(int i=-2;i<=2;i++){float c=mod(f+float(i),N),c2=mod(c+1.,N),j=h1(vec2(c,uSeed+61.)),th=(f+float(i)+.5+(j-.5)*.75)/N*6.2832-3.14159,th2=(f+float(i)+1.5+(h1(vec2(c2,uSeed+61.))-.5)*.75)/N*6.2832-3.14159;
  float L=(1.0+1.35*h1(vec2(c,uSeed+67.)))*go,da=an-th,r=R*cos(da),y=R*sin(da)+(lin(R*3.3,c+uSeed)-.5)*.34*smoothstep(.2,.8,R);
  if(cos(da)>0.){float w=(.055+.090*j)*(.6+.55*uStrain+.25*uBeam)*pow(clamp(1.-r/L,0.,1.),.7)*sh-.004;e=max(e,r>L?-length(vec2(y,r-L)):w-abs(y));
   float b=.45+.35*j,sd=j>.5?1.:-1.,t=(r-L*b),yb=y-sd*t*.85+(lin(t*6.,c+90.)-.5)*.12,Lb=L*.34;if(t<0.)e=max(e,-length(vec2(y-0.,t)));else e=max(e,t>Lb?-length(vec2(yb*.76,t-Lb)):.034*(1.-t/Lb)*sh-abs(yb)*.76);}
  float u=(an-th)/(th2-th);if(u>0.&&u<=1.&&h1(vec2(c,uSeed+71.))<.72){float rc=(.62+.75*h1(vec2(c,uSeed+73.)))*min(go,1.2),d=abs(R-rc-(lin(u*3.,c+uSeed+77.)-.5)*.30);e=max(e,(.020*step(rc,L)*sh-.002)-d);}
 }return e;}
vec2 PP;vec3 pic(vec2 d){vec3 c=textureLod(uF,clamp(gl_FragCoord.xy+d*PP,uRect.xy+.5,uRect.zw-.5)/uFull,0.).rgb;return pow(c,vec3(2.2));}
vec3 deep(vec2 q){vec3 c=cVoid*.30;for(int i=0;i<3;i++){float f=float(i);vec2 u=q*(.50+.35*f)+vec2(uT*.05*(1.+f),f*3.7+uSeed);float n=fbm(u+fbm(u*1.7)*.9);c+=mix(cArm,i==1?cPink:cBlue,vn(u*.8+4.))*pow(n,7.)*(3.0-.6*f);}
 for(int i=0;i<2;i++){float f=float(i);vec2 u=q*(4.5+4.*f)+f*9.,k=floor(u),j=h2(k+uSeed);float d=length(fract(u)-.2-.6*j);c+=mix(vec3(1.),cBlue,.4*j.y)*exp(-d*d*mix(900.,150.,pow(j.y,5.)))*step(.66,h1(k+3.))*(.6+.4*sin(uT*3.+40.*j.x))*(.5+1.7*j.y*j.y);}return c;}
void main(){
 PP=vec2(1./dFdx(l.x),1./dFdy(l.y));vec2 q=vec2(dot(l,uDir),dot(l,vec2(-uDir.y,uDir.x)));float R=length(l),ay=abs(q.y);
 float beside=length(vec2(max(max(-q.x,q.x-uLen),0.),ay));if(beside>uHalf*2.9&&R>5.4)discard;
 float rim=max(smoothstep(uHalf*2.85,uHalf*1.7,beside),smoothstep(5.3,3.6,R));
 vec2 off=vec2(0.),ux=uDir,uy=vec2(-uDir.y,uDir.x);vec3 lit=vec3(0.),over=vec3(0.);float al=0.,shade=1.;
 // space leans into the orb
 float rs=max(uSize,.001),pull=uMass*smoothstep(.02,.2,uSize);vec2 dir=l/max(R,.02);
 off+=dir*rs*rs*(2.6+1.6*uPower)/(R+rs*.6)*pull*smoothstep(5.2,1.,R);shade*=1.-.62*pull*exp(-R*R/(rs*rs*18.));
 lit+=mix(cPink,cArm,smoothstep(rs,rs*5.,R))*exp(-R/(rs*2.6+.02))*.16*pull;
 off+=(vec2(vn(l*4.+uT*33.),vn(l*4.+9.-uT*31.))-.5)*.16*uStrain*smoothstep(3.6,.5,R);
 // each pulse rolls through the floor
 for(int i=0;i<3;i++){float a=uWave[i];if(a<=0.||a>1.1)continue;float g=float(i),r=(1.6+1.1*g)*(1.-exp(-a*2.6))*1.9,w=(R-r)/(.22+.30*a),k=exp(-w*w)*pow(1.-a/1.1,1.6);off+=dir*k*w*(.12+.17*g);lit+=mix(cPink,cArm,a)*k*(.05+.085*g);}
 if(uA>0.){
  float x=clamp(q.x,0.,uLen),here=step(q.x/uLen,uHead)*smoothstep(-.5,.4,q.x)*smoothstep(uLen+.4,uLen-.6,q.x),sg=sign(q.y);
  // the blow: the floor is thrown aside, and shivers while the beam holds
  float s=max(uA-.17*x/uLen,0.),w=(ay-uHalf*(.35+2.4*(1.-exp(-s*3.2))))/(.22+.35*s),k=exp(-w*w)*exp(-s*3.)*here;off+=uy*sg*k*w*.42;lit+=mix(cPink,cBlue,smoothstep(0.,.5,s))*k*.30;
  off+=(vec2(vn(q*5.+uT*31.),vn(q*5.+9.-uT*29.))-.5)*.10*uBeam*here*smoothstep(uHalf*1.9,uHalf*.5,ay);
  // the beam is squeezed space: everything beside it is drawn in
  off+=uy*sg*.34*uBeam*here*exp(-max(ay-uHalf*.8,0.)*1.5);shade*=1.-.35*uBeam*here*exp(-max(ay-uHalf*.9,0.)*2.);
 }
 // everything it passes comes apart, hangs there, and slides home again
 if(uCrack>0.){vec2 id,mid;float d,m,gap,seal;piece(q,id,mid,d);hurt(id,mid,m,gap,seal);
  if(m+seal>.001){vec2 j=h2(id+5.)-.5,rel=q-mid;float turn=(h1(id+17.)-.5)*.75*m+.05*uBeam*m*sin(uT*37.+j.x*40.),hot=clamp(max(uHeat*uHeat,uStrain*.6),0.,1.);
   vec2 mv=(vec2(.10,sign(mid.y)*.10)*step(.01,uA)+j*.34)*m+vec2(-rel.y,rel.x)*turn+rel*(.10*m);off+=ux*mv.x+uy*mv.y;
   vec2 lean=ux*j.x+uy*j.y;shade*=1.+clamp(dot(lean,vec2(-.8,1.3)),-.6,.6)*m;float in_=d-gap;
   vec2 n=normalize(l-(ux*mid.x+uy*mid.y)+1e-4);float bev=smoothstep(.055,.0,in_)*min(m*2.,1.);shade*=1.+bev*dot(n,vec2(-.55,-.8))*.9;
   float live=.12+1.5*pow(vn(q*1.5+uSeed+uT*.25),2.);
   lit+=live*(mix(cArm,mix(cPink,cGold,.45),hot)*exp(-max(in_,0.)*46.)*(.08+1.15*hot)+mix(cArm,cPink,hot)*exp(-max(in_,0.)*11.)*(.015+.11*hot))*min(m*1.6,1.);
   lit+=(mix(cPink,vec3(1.),.45)*exp(-d*70.)*.85+cArm*exp(-d*13.)*.16)*seal;
   if(in_<0.&&gap>.001){vec2 up=l+vec2(0.,-.085),qu=vec2(dot(up,uDir),dot(up,uy)),id2,mid2;float d2,m2,g2,s2;piece(qu,id2,mid2,d2);hurt(id2,mid2,m2,g2,s2);float wall=smoothstep(-.006,.012,d2-g2);
    vec3 c=mix(deep(q*1.05-l*.14),mix(cArm*.16,mix(cPink,cGold,.3)*.75,hot)*(.45+.8*vn(l*vec2(16.,5.))),wall);c+=mix(cArm,mix(cPink,cGold,.4),hot)*exp(in_*55.)*(.10+.95*hot)*live;over=c;al=smoothstep(0.,.014,-in_);}}}
 if(uCrack>0.&&R<4.4){float e=star(l),n=max(-e,0.),hot=clamp(.55+.5*uStrain+.2*sin(uT*21.+R*5.),0.,1.)*(uA>0.?uHeat:1.),on=1.-smoothstep(0.,.75,uHeal*2.2);
  off+=dir*exp(-n*6.)*.07*on;shade*=1.-.35*exp(-n*5.)*on;lit+=(mix(cArm,cPink,hot)*exp(-n*11.)*(.03+.17*hot)+mix(cPink,mix(cGold,vec3(1.),.5),hot)*exp(-n*70.)*(.20+.95*hot))*on;
  if(e>0.){vec3 c=deep(q*1.1-l*.12)+mix(cPink,cGold,hot)*exp(-e*52.)*(.25+.9*hot);float k=smoothstep(0.,.018,e);over=mix(over,c,k);al=max(al,k);}}
 off*=rim;lit*=rim;al*=rim;shade=mix(1.,shade,rim);
 if(uGlow>0.){float k=uGlow;for(int i=0;i<16;i++){vec4 b=uBody[i];if(b.z>0.)k*=smoothstep(b.z*.94,b.z*1.06,length(l-b.xy));}
  vec3 c=min(mix(pow(lit+.03,vec3(1./2.2))-.2031,pow(over,vec3(1./2.2)),al),1.);o=vec4(c,max(al,max(c.r,max(c.g,c.b))))*k;return;}
 if(uHasFloor<.5){float A=1.-(1.-al)*min(1.,shade);vec3 c=min(mix(pow(lit+.03,vec3(1./2.2))-.2031,pow(over,vec3(1./2.2)),al),1.);o=vec4(c,max(A,max(c.r,max(c.g,c.b))));return;}
 vec3 c=vec3(pic(-off*.94).r,pic(-off).g,pic(-off*1.06).b)*shade*(1.+lit*1.6)+lit;c=mix(c,over,al);o=vec4(pow(max(c,0.),vec3(1./2.2)),1.);}`;
const BEAM=`#version 300 es
precision highp float;precision highp int;in vec2 l;out vec4 o;
uniform vec2 uDir;uniform vec4 uHit[8];uniform float uLen,uHalf,uSeed,uT,uSize,uA,uHead,uWidth,uBeam,uStrain,uPower;uniform vec3 uWave;
${NOISE}
vec3 film(vec3 c){float m=max(c.r,max(c.g,c.b));if(m>.8)c*=(.8+.2*(1.-exp((.8-m)/.5)))/m;return min(c+max(m-1.5,0.)*.13,vec3(1.));}
void main(){
 vec2 q=vec2(dot(l,uDir),dot(l,vec2(-uDir.y,uDir.x)));float R=length(l);if(abs(q.y)>uHalf*2.3&&R>4.6)discard;if(q.x<-4.6||q.x>uLen+2.6)discard;
 vec3 col=vec3(0.);float dark=0.;
 // light and dust dragged in while it gathers, hardest just before it goes
 float gather=(1.-step(0.,uA))*smoothstep(.02,.12,uSize)*smoothstep(4.4,2.6,R);
 if(gather>0.){float an=atan(l.y,l.x)+.9*log(R+.05);for(int i=0;i<2;i++){float f=float(i),N=26.+15.*f,v=(an/6.2832+.5)*N,k=floor(v);k=mod(k,N);vec2 j=h2(vec2(k,f*7.+uSeed));float sp=.35+.7*j.x+.9*uPower,u=fract(j.y*7.+uT*sp+R*.0),r=mix(3.6,uSize*1.1,u*u);
   float dx=(R-r)/(.10+.55*u),dy=(fract(v)-.5)*6.2832/N*R;col+=mix(vec3(1.),mix(cPink,cBlue,step(.5,j.x)),.5)*exp(-dx*dx-dy*dy/(.00035+.0007*j.x))*sin(3.14*u)*gather*(.25+1.15*uPower)*step(j.y,.30+.6*uPower);}}
 for(int i=0;i<3;i++){float a=uWave[i];if(a<=0.||a>.62)continue;float g=float(i),r=uSize+(1.5+.9*g)*(1.-exp(-a*4.6)),w=(R-r)/(.030+.10*a);col+=mix(vec3(1.,.9,.95),mix(cPink,cArm,.4),smoothstep(0.,.3,a))*(exp(-w*w)+.22*exp(-abs(w)*.5))*pow(1.-a/.62,1.8)*(.34+.42*g);}
 if(uStrain>.002){float an=atan(q.y,q.x),k=0.;for(int i=0;i<2;i++){float f=float(i),N=9.+5.*f,v=(an/6.2832+.5)*N+uT*(.5-f),c=mod(floor(v),N),j=h1(vec2(c,f+uSeed)),w=(fract(v)-.5)/N*6.2832*R;
   k+=exp(-w*w/(.0003+.0011*uStrain*R))*exp(-max(R-uSize,0.)/(.25+1.5*j*uStrain))*step(uSize*.9,R)*step(.35,j)*(.6+.4*sin(uT*38.+j*30.));}
  col+=mix(vec3(1.,.93,.95),cPink,smoothstep(uSize,uSize+1.3,R))*k*uStrain*1.2;}
 if(uA>=0.&&uA<.5){float fw=q.x/max(R,.01),k=exp(-uA*7.);for(int i=0;i<2;i++){float f=float(i),r=.4+(4.4-1.5*f)*(1.-exp(-uA*(9.-2.*f))),w=(R-r)/(.05+.35*uA);col+=mix(vec3(1.),mix(cGold,cPink,f),.45)*(exp(-w*w)+.25*exp(-abs(w)*.7)*step(R,r))*smoothstep(.25,.95,fw)*k*1.3;}
  float N=46.,v=(atan(q.y,q.x)/6.2832+.5)*N,c=floor(v);vec2 j=h2(vec2(c,uSeed));float r=(2.2+4.2*j.x)*(1.-exp(-uA*(5.+4.*j.y))),dx=(R-r)/(.16+.5*k),dy=(fract(v)-.5)*6.2832/N*R;col+=mix(cGold,vec3(1.),j.y)*exp(-dx*dx-dy*dy*260.)*smoothstep(.45,.8,fw)*k*1.7;
  col+=vec3(1.,.92,.95)*exp(-dot(l,l)*1.1)*exp(-uA*15.)*1.5;}
 if(uA>0.&&uWidth>0.){
  float x=q.x,head=uHead*(uLen+.3),mouth=mix(.20,1.,smoothstep(0.,2.1,x)),tip=smoothstep(uLen+.5,uLen-2.8,x),H=uHalf*uWidth*mouth*mix(.55,1.,tip);
  float in_=smoothstep(-.12,.12,x)*smoothstep(head+.05,head-.7,x)*uBeam,y=q.y/max(H,.012),T=uT;
  float wob=(fbm(vec2(x*.9-T*13.,sign(y)*4.+uSeed))-.5),a=abs(y)*(1.+wob*.34),in1=smoothstep(1.,.955,a),flash=exp(-uA*7.);
  // inside: space itself, squeezed and rushing by
  float sq=y/(1.+.9*y*y),n1=fbm(vec2(x*.34-T*7.5,sq*5.+uSeed)),n2=fbm(vec2(x*.75-T*12.,sq*11.+5.));
  vec3 b=cVoid*.5+mix(cBlue,cArm,n2)*pow(n1,2.6)*.95+cPink*pow(n2,5.)*1.5*smoothstep(.0,.8,a);
  for(int i=0;i<3;i++){float f=float(i);vec2 g=vec2((x-T*(17.-3.5*f))/(1.5-.3*f)+f*.37,sq*(9.+5.*f)+f*3.),k=floor(g),j=h2(k+f*31.+uSeed);vec2 p_=fract(g)-vec2(.2+.6*j.x,.5);b+=mix(vec3(1.),mix(cBlue,cGold,step(.6,j.y)),.35)*exp(-p_.x*p_.x*26.-p_.y*p_.y*110.)*step(h1(k+4.),.34)*(1.5-.3*f);}
  // lines of space pressed ever closer together toward its skin
  float fold=pow(.5+.5*cos(6.2832*(2.1/(1.12-min(a,1.))+wob*2.6)),9.);b+=mix(cArm,mix(cPink,cGold,a*a*.6),a*a)*fold*(.10+.85*a*a*a);
  // shudders running along it, each a lens of its own
  float bow=fract((x+1.1*y*y)*.21-T*2.3),press=pow(bow,16.)*smoothstep(1.,.93,bow);b=b*(1.+1.1*press)+mix(cArm,cPink,.5)*press*.34*(.4+.6*n2);
  b=mix(b,vec3(1.,.93,.95)*1.7,flash*smoothstep(1.,.1,a));
  float vis=in1*in_;col+=b*vis;dark+=vis*.97;
  // the skin, where it is pressed hardest: a hard line of light, and its glow outside
  float d=(a-.965)*H,rim=exp(-d*d*1500.)*1.9+exp(-pow((a-.86)*H,2.)*2600.)*.55*step(a,1.),out_=step(.965,a);
  col+=(mix(vec3(1.,.95,.92),cGold,.25+.35*wob)*rim*(.75+.7*vn(vec2(x*1.8-T*22.,sign(y)*3.)))+mix(cPink,cArm,smoothstep(0.,.5,d))*exp(-abs(d)*7.)*(.62*out_+.20))*in_*min(1.,uWidth*1.6)*mix(.35,1.,tip);
  // the front of it, tearing forward
  float hd=(x-head+.35)/.55;col+=vec3(1.,.93,.96)*exp(-hd*hd)*exp(-y*y*1.4)*2.*(1.-smoothstep(.20,.32,uA))*in_;
  // broken pieces of the world, torn loose and carried off
  for(int i=0;i<2;i++){float f=float(i);vec2 g=vec2((x-T*(6.5+4.*f))/1.15,(q.y+(vn(vec2(x*.4-T*3.,f))-.5)*.5)/.62+f*.5),k=floor(g),j=h2(k+f*17.+uSeed);if(h1(k+f*3.+8.)>.30)continue;vec2 p_=(fract(g)-.5-(j-.5)*.3)*vec2(1.15,.62);float an=T*(4.+7.*j.x)*(j.y>.5?1.:-1.)+j.y*9.,ca=cos(an),sa=sin(an);p_=mat2(ca,sa,-sa,ca)*p_;p_.x*=.7+.6*j.x;
   float t3=max(max(dot(p_,vec2(.95,.31))-.05*j.x,dot(p_,vec2(-.55,.83))-.04*j.y),max(dot(p_,vec2(-.80,-.60))-.045*fract(j.x*7.),dot(p_,vec2(.35,-.94))-.03*fract(j.y*5.)))-(.022+.045*j.y),w=smoothstep(uHalf*.70,uHalf*.95,abs(q.y))*smoothstep(uHalf*1.75,uHalf*1.15,abs(q.y))*in_*min(1.,uWidth*1.5);
   float solid=smoothstep(.008,-.008,t3)*w;col=mix(col,cVoid*1.5+cArm*.10*(.5+.5*ca),solid);dark=max(dark*(1.-solid),solid);col+=mix(cPink,cGold,j.x)*exp(-t3*t3*6000.)*w*.95;}
  // rings of pressure
  for(int i=0;i<4;i++){float u=fract(T*1.05+float(i)*.25),c=u*(uLen-1.)+.6,h_=uHalf*(1.02+.28*u)*uWidth*smoothstep(0.,.10,u),e=length(vec2((x-c)/.26,q.y/max(h_,.05)))-1.;float fr=step(0.,x-c)*.75+.25;col+=mix(vec3(1.,.86,.95),cArm,u)*exp(-e*e*190.)*(1.-u)*fr*.85*uBeam*step(c,head)*min(1.,uWidth)*step(h_*.9,abs(q.y));}
  // the mouth, and the far end
  float m2=dot(l,l)/(uSize*uSize*2.2+.05);col+=mix(vec3(1.),cPink,.25)*exp(-m2*1.7)*(.55+.9*exp(-uA*5.))*uBeam*(.35+min(uWidth,1.))*step(0.,q.x+uSize*.4);
  vec2 far=vec2((x-uLen)*.8,q.y);col+=mix(cPink,cArm,.4)*exp(-dot(far,far)/(uHalf*uHalf*.8))*.55*uBeam*uWidth*step(.99,uHead);
 }
 // whoever stands in the way
 for(int i=0;i<8;i++){vec4 h=uHit[i];if(h.z<=0.)continue;float s=uA-h.w;if(s<0.||s>1.6)continue;vec2 d=l-h.xy;float r=length(d),k=exp(-s*3.2),w=(r-h.z*(1.+.55*(1.-exp(-s*5.))))/(.04+.12*s),an=atan(d.y,d.x);
  float ray=pow(.5+.5*sin(an*7.+h1(vec2(float(i),uSeed))*20.),14.)*exp(-pow(r/(h.z*1.9),2.));col+=(mix(cGold,vec3(1.),.4)*(exp(-w*w)*.9+ray*.45)+cPink*exp(-r/h.z*1.3)*.22)*k;}
 col=film(col);float mc=max(col.r,max(col.g,col.b)),al=clamp(max(mc*.88+dark*(1.-mc),dark),0.,1.);o=vec4(min(col,vec3(1.)),al);}`;
const HOLE_VERT=`precision highp float;attribute vec2 aVertexPosition;uniform mat3 projectionMatrix,translationMatrix;uniform float uSpan;varying vec2 vP;
void main(){vP=aVertexPosition*${REACH.toFixed(1)};gl_Position=vec4((projectionMatrix*translationMatrix*vec3(aVertexPosition*uSpan,1.)).xy,0.,1.);}`;
const programs=()=>({floor:PIXI.Program.from(VERT,FLOOR,"nova-laser-floor"),beam:PIXI.Program.from(VERT,BEAM,"nova-laser-beam"),
 orb:PIXI.Program.from(HOLE_VERT,"#define STEPS 80\n#define OCT 3\n"+HOLE_FRAG.replace("else ba=shade;","else ba=0.;"),"nova-laser-orb")});   // the floor below does the bending and the shade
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
class Shot{
 constructor({shape,targets,seen,age}){
  const G=this.G=canvas.dimensions?.size??canvas.grid.size,{ux,uy}=shape;this.seen=seen;this.began=performance.now()-age*1000;
  const ahead=.80,at=this.at={x:shape.start.x/G+ux*ahead,y:shape.start.y/G+uy*ahead},len=shape.len/G-ahead,half=shape.r/G,seed=1+Math.floor(this.began%89);
  const u={uDir:[ux,uy],uLen:len,uHalf:half,uSeed:seed,uT:0,uSize:0,uA:-1,uHead:0,uBeam:0,uWave:[0,0,0],uBox:F(4)};
  const rect=this.rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2),p=programs();
  const mesh=(program,own)=>still(new PIXI.Mesh(rect,new PIXI.Shader(program,own),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
  copier??=floorCopy(canvas.app.renderer);
  const ground=()=>({...u,uBox:F(4),uFull:F(2),uRect:F(4),uBody:F(64),uF:copier.texture,uMass:0,uHeat:0,uHeal:0,uGlow:0,uHasFloor:1,uStrain:0,uPower:0,uCrack:0});
  this.ground=mesh(p.floor,ground());this.glow=mesh(p.floor,ground());
  const hit=F(32);targets.slice(0,8).forEach((t,i)=>{const x=t.x/G-at.x,y=t.y/G-at.y;hit.set([x,y,Math.max(.2,t.r/G),.17*clamp((x*ux+y*uy)/len)],i*4);});
  this.beam=mesh(p.beam,{...u,uBox:F(4),uWidth:0,uStrain:0,uPower:0,uHit:hit});
  const [edge,arm,heart,core,void_]=[PALETTE.edge,PALETTE.arm,PALETTE.heart,PALETTE.core,PALETTE.void_],none=PIXI.Texture.EMPTY;
  this.orb=mesh(p.orb,{cEdge:edge,cArm:arm,cHeart:heart,cCore:core,cVoid:void_,uTok:none,uTokScale:[1,1],uMap:none,uMapO:[0,0],uMapS:[0,0],uHasMap:0,uRoll:Math.atan2(-ux,uy),uSeed:seed,uPx:1/60,uMass:0,uDisc:0,uLight:0,uPull:1,uSpin:0,uTime:0,uToken:0,
   uJet:0,uShoot:0,uFray:0,uBurst:0,uHeat:0,uSize:1,uInner:1,uSpark:0,uOther:F(24),uKeep:F(32),uSpan:0});
  this.box={};const draw=this.ground._render,box=this.box;
  this.ground._render=function(r){const s=this.shader.uniforms,got=copier.take(r,box,s);if(got===null)return;s.uHasFloor=got?1:0;draw.call(this,r);};
  // the boxes the drawing needs, in squares from the orb
  const bound=(pad,round,over)=>{const ex=ux*(len+over),ey=uy*(len+over),x0=Math.min(-round,ex-pad),y0=Math.min(-round,ey-pad),x1=Math.max(round,ex+pad),y1=Math.max(round,ey+pad);return [x0,y0,x1-x0,y1-y0];};
  this.wide=bound(half*2.9,5.4,.2);this.slim=bound(half*2.4,4.6,1.2);this.near=[-5.4,-5.4,10.8,10.8];
 }
 layers(){
  const z=floorOf();if(!this.back||this.back.destroyed||this.back.parent!==canvas.primary||this.back.elevation!==z){const b=still(primaryLayer(z));b.addChild(this.ground);if(this.back&&!this.back.destroyed){this.back.parent?.removeChild(this.back);this.back.destroy();}this.back=b;}
  if(!this.front||this.front.destroyed||!this.front.parent){this.front=still(frontLayer(false));this.front.addChild(this.glow,this.orb,this.beam);}
  for(const c of [this.back,this.front]){c.position.set(this.at.x*this.G,this.at.y*this.G);c.scale.set(this.G);}
 }
 /** Returns false when it is over. */
 draw(now){
  const t=(now-this.began)/1000;if(t>=TOTAL)return false;
  this.layers();const shown=!!this.seen();this.back.visible=this.front.visible=shown;if(!shown)return true;
  const f=laserFrame(t),G=this.G,box=f.a>0?this.wide:this.near,dark=clamp((darkness()-.1)/.55);
  Object.assign(this.box,{x:box[0],y:box[1],w:box[2],h:box[3],world:this.back.worldTransform});
  for(const m of [this.ground,this.glow]){const s=m.shader.uniforms;s.uBox.set(box);Object.assign(s,{uT:t,uSize:f.size,uMass:f.mass,uA:f.a,uHead:f.head,uBeam:f.beam*Math.min(1,f.width),uStrain:f.strain,uPower:f.power,uCrack:f.cracked,uHeat:f.heat,uHeal:clamp(f.heal),uWave:f.waves});}
  const g=this.glow.shader.uniforms;g.uGlow=dark*.9;this.glow.visible=dark>.02;
  if(dark>.02){g.uBody.fill(0);canvas.tokens.placeables.filter(o=>o.visible).map(o=>[o.center.x/G-this.at.x,o.center.y/G-this.at.y,Math.min(o.w,o.h)/2/G]).sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1])).slice(0,16).forEach((b,i)=>g.uBody.set([...b,0],i*4));}
  const b=this.beam.shader.uniforms;this.beam.visible=f.a<B.hold+1.7;b.uBox.set(f.a>0?this.slim:[-4.6,-4.6,9.2,9.2]);Object.assign(b,{uT:t,uSize:f.size,uA:f.a,uHead:f.head,uWidth:f.width,uBeam:f.beam,uPower:f.power,uStrain:f.strain,uWave:f.waves});
  this.orb.visible=f.size>.004&&f.light>.004;this.orb.position.set(.035*f.strain*Math.sin(t*91),.035*f.strain*Math.sin(t*117+1));const h=this.orb.shader.uniforms,px=f.size*G*Math.hypot(this.front.worldTransform.a,this.front.worldTransform.b)/G;
  Object.assign(h,{uSpan:f.size*REACH,uMass:f.mass,uDisc:f.disc,uLight:f.light,uSpin:f.spin,uTime:t,uPx:clamp(1/Math.max(px,1),1/130,1/14)});
  return true;
 }
 end(){for(const m of [this.ground,this.glow,this.beam,this.orb])if(!m.destroyed){m.parent?.removeChild(m);m.destroy();}for(const c of [this.back,this.front])if(c&&!c.destroyed){c.parent?.removeChild(c);c.destroy();}try{this.rect.destroy();}catch{}}
}
function tick(){const now=performance.now();for(const [id,s] of live){let on=false;try{on=canvas.ready&&s.draw(now);}catch(e){fail(e);return;}if(!on){s.end();live.delete(id);}}if(!live.size)canvas.app?.ticker?.remove(tick);}
/** shape: from geometry.mjs | targets: [{x,y,r}] on the map | seen(): whether to show it now | age: seconds since the click. False when it cannot be drawn here. */
export function fireLaser({id,shape,targets=[],seen=()=>true,age=0}){
 if(!ready||failed||!canvas.ready||!shape?.valid)return false;
 try{live.get(id)?.end();live.set(id,new Shot({shape,targets,seen,age}));canvas.app.ticker.remove(tick);canvas.app.ticker.add(tick,undefined,-10);return true;}catch(e){fail(e);return false;}
}
export function stopLasers(){for(const s of live.values())try{s.end();}catch{}live.clear();canvas?.app?.ticker?.remove(tick);}
globalThis.Hooks?.on("canvasTearDown",()=>{stopLasers();try{copier?.destroy();}catch{}copier=null;});
