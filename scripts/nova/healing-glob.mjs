// Healing Bubble, drawn inside Foundry's own scene: a glob of Nova's healing saliva is worked up and spat into a small rift in space.
// Another rift opens above the creature: the saliva wells out of it, drips, stretches and drops. It bursts over them, coats them
// like clear gel, drips off, and sinks in as light. The liquid is a handful of round drops, moved here and run together by the
// graphics card. Tokens are never bent or changed. fx.mjs keeps a plain drawing for systems where this cannot run.
import {primaryLayer,frontLayer,still,compile} from "./scene-layers.mjs";
import {powers} from "./geometry.mjs";
/** Seconds from the click. The first glob lands as the rules apply. */
export const GLOB_BEATS=Object.freeze({spit:.56,through:.74,open:.76,well:.90,fall:1.60,land:powers.heal.impact/1000,soak:.85,soaked:1.80});
const B=GLOB_BEATS,TOTAL=powers.heal.duration/1000,MAX=128,TAU=Math.PI*2;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),seg=(t,a,b)=>clamp((t-a)/(b-a)),sm=v=>v*v*(3-2*v),outC=v=>1-(1-v)**3,mix=(a,b,k)=>a+(b-a)*k;
const h=n=>{const x=Math.sin(n*127.1+11.7)*43758.5453;return x-Math.floor(x);};
const DRIPS=[1.12,1.32,1.47];
const spring=(a,f=15,d=6)=>a<=0?0:1-Math.exp(-d*a)*Math.cos(f*a);
/** Every drop of one glob, t seconds after the click. s, d: {x,y,r} in squares | lane: -1, 0 or 1, the side of her mouth it leaves from | late: seconds behind the first
 *  Returns drops [x,y,r] over the creature, the ones behind it, where the main one is over the ground, and the two rifts [x,y,size,how far open]; dir: the way she spits. */
export function globFrame(t,s,d,{lane=0,late=0,coat=true,seed=1}={}){
 const at=n=>B[n]+late,spit=at("spit"),land=at("land"),dx=d.x-s.x,dy=d.y-s.y,len=Math.hypot(dx,dy),self=len<.05,ux=self?1:dx/len,uy=self?0:dy/len,drops=[],R=clamp(.20+.16*d.r,.25,.42);
 const add=(x,y,r,to=drops)=>{if(r>.006&&to.length<MAX)to.push([x,y,r]);},behind=[];
 const mouth={x:s.x+ux*s.r*.62-uy*lane*.30,y:s.y+uy*s.r*.62+ux*lane*.30+s.r*.10},gate={x:mouth.x+ux*.80-uy*lane*.16,y:mouth.y+uy*.80+ux*lane*.16},top={x:d.x,y:d.y-d.r-.82},W=R*1.45;
 const near=[gate.x,gate.y,.35,outC(seg(t,spit-.24,spit-.02))*(1-sm(seg(t,at("through")+.04,at("through")+.20)))];
 const over=[top.x,top.y,W,clamp(spring(t-at("open"),13,8),0,1.15)*(1-sm(seg(t,land+.42,land+.68)))];
 let ground=null,a=t-land;
 if(t<spit){
  // worked up: it wells out, gulp by gulp, and shivers just before it goes
  const g=seg(t,.04,spit),grow=(.42*outC(seg(g,0,.30))+.30*outC(seg(g,.34,.56))+.28*outC(seg(g,.62,.84))),r=R*grow*(1+.05*Math.sin(t*19)),back=.16*sm(seg(g,.78,1)),x=mouth.x+(ux*(.20-back)),y=mouth.y+uy*(.20-back);
  add(x,y,r*.86);for(let i=0;i<4;i++){const q=TAU*i/4+t*2.4;add(x+Math.cos(q)*r*.34*(1+.35*Math.sin(t*12+i*2)),y+Math.sin(q)*r*.34*(1+.35*Math.cos(t*10+i)),r*.58);}
  for(let i=0;i<9;i++){const u=(t*1.7+h(i+seed))%1,q=TAU*h(i*3+seed)+u*2.2,far=(1-u)*(s.r*.95+.15);add(x+Math.cos(q)*far,y+Math.sin(q)*far*.85,.050*Math.sin(Math.PI*u)*(1-g*.4));}
  ground={x,y,z:.1,r};
 }else if(a<0){
  // spat, and gone through the rift
  if(t<at("through")+.16){
   const k=(t-spit)/(B.through-B.spit),put=(q,r,w=0)=>{if(q>=0)add(mix(mouth.x+ux*.04,gate.x+ux*.30,q)-uy*w,mix(mouth.y+uy*.04,gate.y+uy*.30,q)+ux*w,r);},e=k*k*.6+k*.4;
   for(let i=0;i<9;i++){const w=Math.sin(i*1.1-t*24)*.030*i/5;put(Math.min(1.25,e-i*.085),R*.80*(1-i/10)**1.3+.014,w);}
   for(let i=0;i<6;i++){const v=k*(.5+.5*h(i+seed*5)),q=(h(i*7+seed)-.5)*.5*k;put(v<.95?v:-1,.022+.025*h(i*3+seed),q);}
  }
  // it wells out of the other one, and hangs
  if(t>at("well")){
   const w=seg(t,at("well"),at("fall")),e=1-(1-w)**1.8,f=seg(t,at("fall"),land),from=top.y+.08+(.40+.40*R)*e+.025*Math.sin(t*11)*(1-f),end=d.y-d.r*.35,y=mix(from,end,f*f*(1.25-.25*f)),size=R*(.30+.70*e),long=1+.16*Math.sin(t*9)*(1-f)+.45*Math.sin(Math.PI*Math.min(1,f*1.25)),sway=.030*Math.sin(t*5.2+seed)*(1-f);
   add(d.x+sway,y,size*.78);for(let i=0;i<5;i++){const q=TAU*i/5+t*1.6;add(d.x+sway+Math.cos(q)*size*.36/Math.sqrt(long),y+Math.sin(q)*size*.36*long,size*.48);}
   // its neck: wide at the rift, thin in the middle, until it lets go
   const tear=seg(f,.18,.62),y0=top.y-.02;
   for(let i=0;i<13;i++){const j=i/12,thick=mix(.30*size,.045,Math.min(1,f*2.6)),mid=Math.sin(Math.PI*Math.min(1,j*1.08)),v=thick*(1-(.50+.30*f)*mid)+.012;if(tear>0&&j>.30*(1-tear)&&j<.30+.70*tear)continue;add(d.x+sway*j+Math.sin(j*7-t*9)*.014*f*4*mid,mix(y0,y-size*.4,j),v);}
   add(d.x,y0,W*.22*(1-.45*f));for(const q of [-1,1])add(d.x+q*W*.36,y0-.01,W*.12*Math.min(1,w*2)*(1-.5*f));
   ground={x:d.x,y:d.y+d.r*.25,z:clamp(end-y,0,2)+.2,r:size};
  }
 }else{
  // it bursts over them
  const r=d.r;
  if(coat){
   const on=spring(a,17,6.5),gone=sm(seg(a,B.soak,B.soaked)),from=Math.exp(-a*16),full=Math.min(1,on),wob=(i,k)=>1+k*Math.exp(-a*3)*Math.sin(a*19+i*2.4)+.025*Math.sin(t*3.1+i*1.7);
   // behind them: the thick of it, bulging out all round
   add(d.x,d.y-r*.35*from,r*.98*on,behind);
   for(let i=0;i<13;i++){const q=TAU*(i+.6*h(i+seed))/13,w=wob(i,.10);add(d.x+Math.cos(q)*r*.90*on*w,d.y+Math.sin(q)*r*.90*on*w,r*(.17+.12*h(i*7+seed))*full*(1-.6*gone),behind);}
   // over them: it lands on top of them and slides down across them, thick at the front of every run and thin behind it
   const slide=sm(seg(a,.02,.75));
   for(let i=0;i<5;i++){const q=(i-2)/2.4,y=-.86+.16*q*q+.30*slide*(.6+.8*h(i*7+seed));add(d.x+q*r*.86*on,d.y+y*r,r*(.23-.05*Math.abs(q)+.04*Math.sin(t*4+i*2))*full*(1-.30*slide)*(1-.5*gone));}
   for(let i=0;i<5;i++){
    const q=((i+.5+.55*(h(i*13+seed)-.5))/5*2-1)*.80,e=outC(seg(a,.05+.20*h(i+seed*3),.95+.5*h(i*3))),edge=Math.sqrt(1-q*q)*r,L=(.16+.32*h(i*17+seed))*Math.min(1.3,.5+r),y0=d.y-edge*.80,y1=d.y+edge*.96+L,w=(.055+.045*r+.040*h(i*19))*full*(1-.75*gone);if(e<=0)continue;
    const head=mix(y0,y1,e);for(let j=0;j<8;j++){const u=j/7,y=mix(y0,head,u);add(d.x+q*r+Math.sin(u*5+i*2.3+seed)*.045*r,y,w*(j===7?1.45:.58+.42*u*u+.16*Math.sin(u*9-t*3+i)));}
    const o=a-.80-.5*h(i*23+seed);if(o>0&&o<.42)add(d.x+q*r+Math.sin(5+i*2.3+seed)*.045*r,head+.05+.25*o+2.2*o*o,w*1.15*(1-(o/.42)**3));}
   // and gathers round their feet
   for(let i=0;i<7;i++){const q=Math.PI*(.12+.76*(i+.5*h(i*31+seed))/6.5),w=wob(i+5,.08),up=full*sm(seg(a,.04+.03*i,.40+.03*i));add(d.x+Math.cos(q)*r*.84*w,d.y+Math.sin(q)*r*.84*w,r*(.15+.09*h(i*37+seed))*up*(1-.6*gone));}
  }
  // the crown of the splash
  for(let i=0;i<10;i++){const q=TAU*(i+.7*h(i*3+seed))/10,sp=.9+1.7*h(i*5+seed),life=.42+.34*h(i*7+seed),e=a/life;if(e>=1)continue;const far=r*.85+sp*(1-Math.exp(-3.4*a))/2.2,z=(1.7+1.5*h(i*11))*a-4.6*a*a,sz=(.055+.085*h(i*9+seed))*(1-e**3)*Math.min(1,a*22);
   add(d.x+Math.cos(q)*far,d.y+Math.sin(q)*far*.92-z,sz);for(let j=1;j<=3;j++){const u=j/3.4,b=mix(far,r*.86,u);if(a>.30-.05*j)break;add(d.x+Math.cos(q)*b,d.y+Math.sin(q)*b*.92-z*(1-u)**1.5,sz*(.62-.42*Math.sin(Math.PI*u*.8)*Math.min(1,a*5)));}}
 }
 // before it, and after it, single drips fall from the rift
 for(let i=0;i<6;i++){const born=i<3?at("well")-B.well+DRIPS[i]:land+.10+.17*(i-3),e=t-born;if(e<-.16||e>.5)continue;const x=d.x+(h(i*5+seed)-.5)*W*.9,y0=top.y+(i<3?.34:.06),size=.034+.030*h(i*3+seed);if(e<0){add(x,y0+.10*(1+e/.16),size*(1+e/.16));continue;}const y=y0+.10+.5*e+4.6*e*e;if(y>d.y-d.r*.45)continue;for(let j=0;j<4;j++)add(x,y-j*.045*Math.min(1,e*6),size*(1-j*.26));}
 return {drops,behind,ground,a,near,over,dir:[ux,uy]};
}
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform vec4 uBox;in vec2 aVertexPosition;out vec2 l;
void main(){l=uBox.xy+(aVertexPosition*.5+.5)*uBox.zw;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(l,1.)).xy,0.,1.);}`;
const NOISE=`
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
const vec3 cMint=vec3(.22,.98,.76),cAqua=vec3(.20,.74,1.),cPearl=vec3(.94,1.,.99),cRose=vec3(1.,.56,.88),cViolet=vec3(.62,.42,1.),cGold=vec3(1.,.82,.46);`;
// l: squares on the map | uDrop: x, y, radius | uBody: the creature, and how long ago it was hit
const LIQUID=`#version 300 es
precision highp float;precision highp int;in vec2 l;out vec4 o;
uniform vec4 uDrop[${MAX}],uBody,uNear,uOver;uniform vec2 uDir;uniform int uCount;uniform float uT,uSoak,uGold,uSeed,uCoat,uBack,uPart,uLit;
${NOISE}
// a small tear in space. e: how far from its middle, 1 at the rim | returns light and cover
vec4 rift(vec2 p,vec2 axes,float open,float s){
 if(open<.01||dot(p,p)>4.)return vec4(0.);axes*=vec2(open,min(open*open,1.1));vec2 q=p/max(axes,.004);float an=atan(q.y,q.x),e=length(q)*(1.+.10*sin(an*3.+uT*5.+s)+.06*sin(an*7.-uT*8.+s*2.)),m=min(axes.x,axes.y),d=(e-1.)*m*1.3;
 float in_=smoothstep(.02,-.02,d);vec3 c=mix(vec3(.05,.01,.14),vec3(.24,.07,.46),vn(p*5.+vec2(uT*.7,s)))*in_+mix(cViolet,cMint,.5+.5*sin(an*2.-uT*4.))*in_*exp(min(d,0.)*9.)*.35;
 vec2 g=p*13.+s,k=h2(floor(g));float st=exp(-dot(fract(g)-.25-.5*k,fract(g)-.25-.5*k)*70.)*step(.55,k.x)*(.6+.4*sin(uT*9.+k.y*30.));c+=cPearl*st*in_;
 float rim=exp(-abs(d)*46.),halo=exp(-max(d,0.)*9.);c+=mix(cRose,cPearl,rim)*rim*.95+cViolet*halo*(1.-in_)*.42;
 for(int i=0;i<7;i++){float f=float(i),q1=6.2832*(f+h1(vec2(f,s)))/7.,u=fract(uT*1.3+h1(vec2(s,f)));vec2 w=p-vec2(cos(q1),sin(q1))*axes*(1.05+.75*u);c+=mix(cMint,cRose,step(.5,h1(vec2(f,s+4.))))*exp(-dot(w,w)*1500.)*(1.-u);}
 return vec4(c,clamp(in_*.94+rim*.6+halo*.12,0.,1.))*min(open*1.6,1.);}
void main(){
 const float K=15.;float sum=0.,rad=0.;vec2 gr=vec2(0.);
 for(int i=0;i<uCount;i++){vec3 p=uDrop[i].xyz;vec2 d=l-p.xy;float L=length(d),w=exp(-K*max(L-p.z,-2.));sum+=w;rad+=w*p.z;gr+=w*d/max(L,.001);}
 vec3 col=vec3(0.);float al=0.,px=length(vec2(dFdx(l.x),dFdy(l.y)))*.7;
 vec3 tint=cMint;
 {vec2 n=l-uNear.xy;vec4 a1=rift(vec2(dot(n,vec2(-uDir.y,uDir.x)),dot(n,uDir)),vec2(uNear.z,uNear.z*.36),uNear.w,uSeed),a2=rift(l-uOver.xy,vec2(uOver.z,uOver.z*.36),uOver.w,uSeed+9.);col=a1.rgb+a2.rgb;al=max(a1.a,a2.a);}
 if(sum>1e-7){float d=-log(sum)/K;rad/=sum;gr/=sum;float in_=smoothstep(px,-px,d),pass=1.;
  // it goes in at one rift and comes out at the other
  if(uBody.w<=0.){if(uNear.w>.01)pass*=smoothstep(.05,-.03,dot(l-uNear.xy,uDir));if(l.y<uOver.y+uOver.z&&abs(l.x-uOver.x)<uOver.z*1.5&&distance(l,uNear.xy)>uNear.z*1.6*step(.01,uNear.w))pass=smoothstep(uOver.y-uOver.z*.22,uOver.y+uOver.z*.02,l.y);}
  in_*=pass;
  // light it gives off
  float glow=(exp(-max(d,0.)*14.)*.16+exp(-max(d,0.)*3.)*.055)*(1.-.55*uBack);glow*=smoothstep(1.3,.5,d)*(1.-uSoak)*pass;col+=mix(tint,cAqua,.25)*glow*(1.-in_);
  if(in_>0.){
   // a round surface over it, and gel inside
   float u=clamp(-d/max(rad*.95,.03),0.,1.),z=sqrt(max(1.-(1.-u)*(1.-u),0.));vec2 g=normalize(gr+1e-5)*(1.-u);float big=uBack,on_=(1.-uBack)*uCoat*smoothstep(0.,.10,uBody.w);
   vec2 rip=vec2(vn(l*6.+vec2(uT*1.3,uSeed)),vn(l*6.+vec2(uSeed+7.,-uT*1.1)))-.5;vec3 N=normalize(vec3(g+rip*(.20+.16*big),z+.12));
   float fres=pow(1.-clamp(N.z,0.,1.),2.2);vec3 Li=normalize(vec3(-.50,-.68,.62)),H=normalize(Li+vec3(0.,0.,1.));
   float film=fres*2.1+.9*vn(l*2.3+uT*.35+uSeed)+N.x*.5;vec3 iri=.5+.5*cos(6.2832*(film+vec3(0.,.33,.67)));iri=mix(mix(cAqua,cViolet,iri.x),mix(cRose,cMint,iri.y*.8),iri.z*.8);
   vec3 body=mix(tint*.30+cViolet*.26,mix(tint,cPearl,.20),.55+.45*dot(N,Li));body=mix(body,iri,clamp(.26+.70*fres,0.,.88));
   // light goes in at the top left and gathers at the far side
   float well=pow(clamp(dot(normalize(g+1e-4),normalize(vec2(.50,.68)))*.5+.5,0.,1.),3.)*smoothstep(.0,.55,length(g))*smoothstep(1.02,.62,length(g));body+=mix(tint,cPearl,.55)*well*mix(.60,.16,big);
   // bubbles caught in it
   for(int k=0;k<2;k++){float f=float(k);vec2 q=(l+g*.03)*mix(7.,13.,f)+vec2(uSeed*3.,uT*(.55+.5*f)),c=floor(q);vec2 j=h2(c+f*17.);float r=.10+.20*j.x,e=length(fract(q)-.32-.36*j)/r,on=step(.62,h1(c+5.+f*9.));body+=cPearl*on*(smoothstep(1.06,.96,e)*smoothstep(.62,1.,e)*.55+exp(-dot((fract(q)-.32-.36*j)/r+vec2(.35,.42),(fract(q)-.32-.36*j)/r+vec2(.35,.42))*16.)*.9)*smoothstep(.10,.4,u);}
   // and small stars
   for(int k=0;k<2;k++){float f=float(k);vec2 q=(l+g*.05)*mix(5.5,9.5,f)+vec2(uT*(.35-.8*f),-uT*.4)+uSeed*2.,c=floor(q);vec2 j=h2(c+31.*f),e=abs(fract(q)-.3-.4*j);float tw=.5+.5*sin(uT*7.+40.*j.x);body+=mix(mix(cPearl,cRose,j.y*.7),cGold,uGold)*exp(-e.x*e.y*420.-dot(e,e)*55.)*step(.45,h1(c+3.+f*5.))*tw*(1.5-.5*big);}
   float s=max(dot(N,H),0.),spec=smoothstep(mix(.955,.978,big),mix(.985,.992,big),s)*mix(1.15,.95,big)+pow(s,30.)*mix(.40,.10,big)+smoothstep(.982,.995,dot(N,normalize(vec3(.46,.54,.72))))*.40;
   // on the coat the light is one thin crescent along the top, as on a drop of water
   float ga=dot(normalize(g+1e-4),normalize(vec2(-.55,-.84))),gl=length(g),cres=smoothstep(.86,.95,ga)*smoothstep(.735,.765,gl)*smoothstep(.815,.785,gl)*.8;spec=mix(spec,cres*.95+spec*smoothstep(.62,.80,gl)*.30,big);
   float a=mix(.64+.32*fres,.46+.40*fres+.10*vn(l*5.+uT*.5),big)*(1.-.40*on_)*(1.-.18*uBack);a=max(a,smoothstep(.0,.10,u)*(1.-smoothstep(.10,.30,u))*.62);
   body=mix(body,vec3(.07,.22,.30)+cViolet*.14,smoothstep(.15,.0,u)*.72);       // a darker line where it is thinnest, so it stands off any floor
   // it sinks in: gone in patches, each edge alight
   float n=.65*vn(l*5.5+uSeed)+.35*vn(l*13.),cut=uSoak*1.3-.15,left=smoothstep(cut-.02,cut+.10,n),edge=(1.-smoothstep(0.,.12,abs(n-cut)))*step(.001,uSoak)*(1.-uSoak);
   a*=left;vec3 c=body*a+vec3(1.)*spec*left+mix(tint,cPearl,.6)*edge*mix(.70,.30,uBack);col=mix(col,c,in_);al=max(al,clamp(a+spec*left+edge*.4,0.,1.)*in_);}
 }
 // what it does to them: a thin film over them with light running down it, light sinking inward, and motes rising
 float a=uBody.w;if(a>0.&&uCoat>.5&&uBack<.5){vec2 d=l-uBody.xy;float r=uBody.z,R=length(d)/r;
  {float n=vn(d/r*2.4+vec2(uSeed,-uT*.5)),m=vn(d/r*vec2(5.,2.2)+vec2(n*2.,-uT*1.1+uSeed)),in2=smoothstep(1.02,.86,R+.10*(n-.5))*smoothstep(0.,.18,a)*(1.-uSoak),sheen=pow(1.-abs(2.*m-1.),7.);vec3 ir=.5+.5*cos(6.2832*(n*1.4+R*.8+vec3(0.,.33,.67)));
   vec3 f=mix(tint,mix(cViolet,cRose,ir.x),.45*ir.y);float fa=in2*(.08+.10*smoothstep(.5,1.,R)+.16*sheen);col=col*(1.-fa*.4*(1.-al))+f*fa*(1.-al*.75);al=max(al,fa*.55);}
  col+=cPearl*exp(-R*R*1.9)*exp(-a*13.)*.50;
  for(int i=0;i<2;i++){float f=float(i),q=(a-.45-.42*f)/.60;if(q<=0.||q>=1.)continue;float an=atan(d.y,d.x),w=(R-1.12*(1.-q*q)-.22*(vn(vec2(cos(an),sin(an))*2.6+uSeed+f*5.)-.5))/(.10+.10*q);col+=mix(mix(tint,cViolet,.45),cPearl,q)*exp(-w*w)*sin(3.1416*q)*.17;}
  col+=tint*exp(-R*R*1.5)*.06*smoothstep(.3,.9,a)*smoothstep(1.95,1.2,a);
  for(int i=0;i<16;i++){float f=float(i);vec2 j=h2(vec2(f,uSeed+3.)),k=h2(vec2(f+40.,uSeed));float q=(a-.25-.95*j.x)/(.65+.35*k.y);if(q<=0.||q>=1.)continue;vec2 p=d-vec2((j.y*2.-1.)*r*.95+.06*sin(uT*4.+f*2.),r*(.75-1.0*k.x)-q*(.55+.5*r));float z=(.045+.05*k.x)*sin(3.1416*q);
   vec2 e=abs(p)/max(z,.004);float star=i%4==0?max(smoothstep(.34,.22,min(e.x,e.y))*smoothstep(1.05,.9,max(e.x,e.y)),0.)*.95:exp(-(e.x*e.y)*9.-dot(e,e)*.55);col+=mix(cPearl,mix(tint,mix(cRose,cGold,uGold),step(.75-.45*uGold,k.y)),.55+.25*uGold)*(star*1.15+exp(-dot(e,e)*.35)*.16);}}
 float see=1.;if(uLit>.5&&uBody.w>0.)see=mix(1.,.24+.70*smoothstep(.70,1.,min(col.r,col.g)),smoothstep(1.12,.70,distance(l,uBody.xy)/uBody.z)*smoothstep(0.,.12,uBody.w));   // over the darkness: only its light, the creature stays visible
 col=min(col,vec3(1.));o=vec4(col,clamp(max(al,max(col.r,max(col.g,col.b))*.55),0.,1.))*uPart*see;}`;
// under the tokens: its shadow and its light on the floor, and the puddle that drains away
const UNDER=`#version 300 es
precision highp float;in vec2 l;out vec4 o;uniform vec4 uOver,uBody;uniform float uT,uSeed,uGold,uSoak,uCoat;
${NOISE}
void main(){vec3 col=vec3(0.);float al=0.;vec3 tint=cMint;
 if(uOver.w>0.){vec2 d=l-uOver.xy;float r=uOver.w*(1.+.5*uOver.z),k=length(d*vec2(1.,1.25))/r;al=smoothstep(1.35,.25,k)*.46/(1.+.7*uOver.z);col+=tint*exp(-k*1.3)*.09;}
 float a=uBody.w;if(a>0.&&uCoat>.5){vec2 d=(l-uBody.xy-vec2(0.,uBody.z*.62))*vec2(1.,1.75);float an=atan(d.y,d.x),R=length(d)/uBody.z,g=1.-exp(-a*7.),e=(1.16+.07*sin(an*3.+uSeed)+.05*sin(an*5.-uSeed*2.)+.03*sin(an*8.+uSeed*3.))*g,s=e-R,left=smoothstep(uSoak*1.3-.15,uSoak*1.3-.05,vn(l*5.+uSeed)*.7+vn(l*12.)*.3);
  float in_=smoothstep(0.,.10,s)*left,rim=smoothstep(.30,.05,s)*in_;al=max(al,in_*.34);col+=mix(tint,cViolet,.25)*(in_*.10+rim*.14);col+=tint*exp(-max(R-.8,0.)*2.4)*(exp(-a*4.)*.40+.07*(1.-uSoak));}
 o=vec4(min(col,vec3(1.)),clamp(al,0.,1.));}`;
const programs=()=>({liquid:PIXI.Program.from(VERT,LIQUID,"nova-glob-liquid"),under:PIXI.Program.from(VERT,UNDER,"nova-glob-under")});
let ready=false,failed=false,warming=null;const live=new Map();
const fail=e=>{failed=true;console.warn("Elouise Toolbox | Healing Bubble keeps its plain look on this system.",e);stopGlobs();};
/** Have the graphics card prepare it while nobody waits for it. */
export function prepareGlobs(){
 if(failed||!canvas?.app?.renderer)return Promise.resolve();
 if(canvas.app.renderer.context.webGLVersion!==2){failed=true;return Promise.resolve();}
 return warming??=compile(canvas.app.renderer,Object.values(programs())).then(()=>{ready=true;},fail);
}
const floorOf=()=>{let low=Infinity;for(const o of canvas.tokens.placeables)if(o.visible)low=Math.min(low,o.document.elevation??0);const level=canvas.level?.elevation?.bottom;if(Number.isFinite(level))low=Math.max(low,level);return Number.isFinite(low)?low:0;};
const heightOf=()=>{let top=0;for(const o of canvas.tokens.placeables)if(o.visible)top=Math.max(top,o.document.elevation??0,o.mesh?.elevation??0);return top;};
const darkness=()=>clamp(canvas.environment?.darknessLevel??canvas.darknessLevel??canvas.scene?.environment?.darknessLevel??0);
// back: under every token | near: over them, in their own layer of the scene | front: the same once more above the scene's lighting, as far as it is dark
class Spit{
 constructor({where,age,count,stacked}){
  this.where=where;this.began=performance.now()-age*1000;const rect=this.rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2),p=programs(),base=1+Math.floor(this.began%53);
  const mesh=(program,own)=>still(new PIXI.Mesh(rect,new PIXI.Shader(program,own),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
  this.globs=Array.from({length:count},(_,i)=>{const seed=base+i*13,gold=stacked?1:0,common=()=>({uBox:new Float32Array(4),uBody:new Float32Array(4),uT:0,uSoak:0,uGold:gold,uSeed:seed,uCoat:stacked&&i?0:1,uBack:0,uPart:1,uLit:0});
   const wet={...common(),uDrop:new Float32Array(MAX*4),uCount:0,uNear:new Float32Array(4),uOver:new Float32Array(4),uDir:new Float32Array(2)};
   return {seed,lane:count>1?(i?-1:1):0,late:i?(stacked?.16:.12):0,coat:!(stacked&&i),behind:mesh(p.liquid,{...common(),uBack:1,uDrop:new Float32Array(MAX*4),uCount:0,uNear:new Float32Array(4),uOver:new Float32Array(4),uDir:new Float32Array(2)}),liquid:mesh(p.liquid,wet),lit:mesh(p.liquid,{...wet,uLit:1}),under:mesh(p.under,{...common(),uOver:new Float32Array(4)})};});
 }
 layers(G){
  const z=floorOf();if(!this.back||this.back.destroyed||this.back.parent!==canvas.primary||this.back.elevation!==z){const b=still(primaryLayer(z));for(const g of this.globs)b.addChild(g.under);for(const g of this.globs)b.addChild(g.behind);if(this.back&&!this.back.destroyed){this.back.parent?.removeChild(this.back);this.back.destroy();}this.back=b;}
  if(!this.front||this.front.destroyed||!this.front.parent){this.front=still(frontLayer(false));for(const g of this.globs)this.front.addChild(g.lit);}
  const top=heightOf();if(!this.near||this.near.destroyed||this.near.parent!==canvas.primary||this.near.elevation!==top){const b=still(primaryLayer(top,true));for(const g of this.globs)b.addChild(g.liquid);if(this.near&&!this.near.destroyed){this.near.parent?.removeChild(this.near);this.near.destroy();}this.near=b;}
  for(const c of [this.back,this.near,this.front])c.scale.set(G);
 }
 /** Each leaves her mouth on the side of the creature it is for, so that their ways do not cross. */
 side(s,d,o,lane){const c=(d.x-s.x)*(o.y-s.y)-(d.y-s.y)*(o.x-s.x);return Math.abs(c)<.05?lane:c>0?-1:1;}
 /** Returns false when it is over. */
 draw(now){
  const t=(now-this.began)/1000;if(t>=TOTAL)return false;const G=canvas.dimensions?.size??canvas.grid.size;this.layers(G);
  const at=this.where(),shown=!!at;this.back.visible=this.near.visible=this.front.visible=shown;if(!shown)return true;const dark=sm(seg(darkness(),.1,.65));
  const sq=p=>({x:p.x/G,y:p.y/G,r:Math.max(.2,p.r/G)}),s=sq(at.source);
  this.globs.forEach((g,i)=>{
   const to=at.targets[i];g.liquid.visible=g.under.visible=!!to;g.lit.visible=!!to&&dark>.02;g.behind.visible=false;if(!to)return;const d=sq(to),lane=at.targets.length>1?this.side(s,d,sq(at.targets[1-i]),g.lane):g.lane,f=globFrame(t,s,d,{...g,lane}),u=g.liquid.shader.uniforms,v=g.under.shader.uniforms,soak=sm(seg(f.a,B.soak,B.soaked));
   let x0=d.x,y0=d.y,x1=d.x,y1=d.y;if(f.a<0){x0=y0=Infinity;x1=y1=-Infinity;}else{const e=d.r+1.15;x0-=e;y0-=e;x1+=e;y1+=e;}
   f.drops.forEach(([x,y,r],k)=>{u.uDrop.set([x,y,r,0],k*4);x0=Math.min(x0,x-r);y0=Math.min(y0,y-r);x1=Math.max(x1,x+r);y1=Math.max(y1,y+r);});
   for(const [n,q] of [["uNear",f.near],["uOver",f.over]]){u[n].set(q);if(q[3]>.01){x0=Math.min(x0,q[0]-q[2]);y0=Math.min(y0,q[1]-q[2]);x1=Math.max(x1,q[0]+q[2]);y1=Math.max(y1,q[1]+q[2]);}}u.uDir.set(f.dir);if(x0>x1){x0=x1=d.x;y0=y1=d.y;}
   const pad=1.25;u.uBox.set([x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad]);u.uCount=f.drops.length;u.uT=v.uT=t;u.uSoak=v.uSoak=soak;for(const q of [u,v])q.uBody.set([d.x,d.y,d.r,Math.max(0,f.a)]);
   Object.assign(g.lit.shader.uniforms,{uCount:u.uCount,uT:t,uSoak:soak,uPart:dark});for(const k of ["uBox","uBody"])g.lit.shader.uniforms[k]=u[k];
   if(f.behind.length){const b=g.behind.shader.uniforms,e=d.r*1.35+1.;g.behind.visible=true;f.behind.forEach(([x,y,r],k)=>b.uDrop.set([x,y,r,0],k*4));b.uCount=f.behind.length;b.uT=t;b.uSoak=soak;b.uBox.set([d.x-e,d.y-e,2*e,2*e]);b.uBody.set(u.uBody);}
   if(f.ground)v.uOver.set([f.ground.x,f.ground.y,f.ground.z,f.ground.r]);else v.uOver.fill(0);
   const c=f.ground??d,e=f.ground?2.2:d.r*2.1+.8;v.uBox.set([c.x-e,c.y-e,2*e,2*e]);
  });
  return true;
 }
 end(){for(const g of this.globs)for(const m of [g.liquid,g.lit,g.behind,g.under])if(!m.destroyed){m.parent?.removeChild(m);m.destroy();}for(const c of [this.back,this.near,this.front])if(c&&!c.destroyed){c.parent?.removeChild(c);c.destroy();}try{this.rect.destroy();}catch{}}
}
function tick(){const now=performance.now();for(const [id,s] of live){let on=false;try{on=canvas.ready&&s.draw(now);}catch(e){fail(e);return;}if(!on){s.end();live.delete(id);}}if(!live.size)canvas.app?.ticker?.remove(tick);}
/** where(): {source, targets} on the map now, each {x,y,r}, or null while it must not be seen | count: one or two globs | stacked: both for the same creature
 *  age: seconds since the click. False when it cannot be drawn here. */
export function spitGlobs({id,where,count,stacked=false,age=0}){
 if(!ready||failed||!canvas.ready||!count)return false;
 try{live.get(id)?.end();live.set(id,new Spit({where,age,count,stacked}));canvas.app.ticker.remove(tick);canvas.app.ticker.add(tick,undefined,-10);return true;}catch(e){fail(e);return false;}
}
export function stopGlobs(){for(const s of live.values())try{s.end();}catch{}live.clear();canvas?.app?.ticker?.remove(tick);}
globalThis.Hooks?.on("canvasTearDown",stopGlobs);
