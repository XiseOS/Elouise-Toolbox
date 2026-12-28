/**
 * STAR PASSAGE: a teleport animation for Foundry VTT (v13 / v14). One file, no dependencies, no image or sound files.
 *
 *   1. HOLE    a black hole opens on the token; the map bends round it; the token falls in; two jets fire and it collapses
 *   2. RIFT    space tears open along the way and heals behind
 *   3. QUASAR  a second hole gives the token back, white-hot and cooling, and its disc breaks up into embers
 *
 * USE (see README.md)
 *   import { initStarPassage, teleport } from "./star-passage.mjs";
 *   Hooks.once("init", () => initStarPassage({ moduleId: "your-module-id" }));      // needs "socket": true in module.json
 *   await teleport([{ token, x, y }]);                                              // x, y: new top-left, as in token.document
 *
 * LAYOUT OF THIS FILE
 *   A. look: colours, sizes, timing        safe to tune
 *   B. shaders                             GLSL ES 1.00, premultiplied alpha; change with care
 *   C. drawing on the Foundry canvas       PIXI 7 meshes, one ticker, cleans up after itself
 *   D. public functions                    initStarPassage, teleport, play, stopAll, isPlaying
 */

/* ------------------------------------------------------------------ A. look ------------------------------------------------------------------ */

/** RGB, 0 to 1. edge: outer disc. arm: middle. heart: inner. core: hottest. void_: the dark inside the hole and the tear. */
export const PALETTE={edge:[.26,.42,1.0],arm:[.56,.20,1.0],heart:[1.0,.34,.70],core:[1.0,.76,.42],void_:[.02,.01,.06]};
/** The hole's quad half-size, in token radii. */
export const REACH=4.6;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),seg=(t,a,b)=>clamp((t-a)/(b-a)),sm=v=>v*v*(3-2*v),outC=v=>1-Math.pow(1-v,3),out5=v=>1-Math.pow(1-v,5),inC=v=>v*v*v;

/** squares: how far it goes, in token widths; an array of distances when it passes stops on the way. Returns every beat in seconds. */
export function timeline(squares=5){
  const leave=1.72,legs=[];let at=leave;
  for(const s of [squares].flat()){const cross=clamp(.20+.018*s,.24,.55);legs.push({start:at,cross,land:at+cross});at+=cross+PAUSE;}
  const {start,cross,land}=legs.at(-1);
  return {cross,leave,legs,land,moveAt:start+cross*.6,end:land+1.95};
}
const PAUSE=.13,PULSE=.85;                          // seconds: the held breath at a stop, and how long space rings there
export const MAX_STOPS=20;
const settle=a=>a<=0?.09*sm(seg(a,-.35,0)):.09*Math.exp(-4.2*a)*Math.cos(6.4*a)*(1-sm(seg(a,.8,1.25)));
export function frame(t,T){
  const fall=seg(t,.42,1.60),shut=inC(seg(t,1.42,1.76)),a=t-T.land;
  return {
    hole:{on:t<1.78,mass:sm(seg(t,.12,1.0))*(1-shut),disc:outC(seg(t,.06,.95))*(1-.97*shut),light:sm(seg(t,.04,.4))*(1+1.6*sm(seg(t,1.3,1.62)))*(1-seg(t,1.71,1.78)),pull:sm(fall)*.35+.65*fall*fall,spin:t*1.0+2.6*inC(seg(t,.5,1.78)),jet:sm(seg(t,1.56,1.64))*(1-sm(seg(t,1.68,1.78)))*.8,shoot:outC(seg(t,1.56,1.74)),spark:sm(seg(t,1.36,1.60))*(1-seg(t,1.70,1.78)),fray:0,burst:0,heat:0,time:t,token:fall<1,size:1-.10*sm(seg(t,.10,.62))},
    rifts:T.legs.map(({start,land})=>({on:t>start-.05&&t<land+.38,head:outC(seg(t,start-.05,land)),tail:sm(seg(t,start+.10,land+.30)),open:sm(seg(t,start-.05,start+.12))*(1-sm(seg(t,land+.06,land+.36))),time:t})),
    pulses:T.legs.slice(0,-1).map(({land})=>{const age=(t-land+.08)/PULSE;return {on:age>0&&age<1,age};}),
    quasar:{on:a>-.12,mass:sm(seg(a,-.12,.16))*(1-sm(seg(a,.42,1.02))),disc:outC(seg(a,-.12,.42))*(1+.42*outC(seg(a,.6,1.9))),light:sm(seg(a,-.12,.02))*(1+1.5*Math.exp(-Math.max(0,a)*5)),pull:1-outC(seg(a,.08,.92)),spin:-(1.0*a+3.4*(1-Math.exp(-2.2*Math.max(0,a+.12)))),
      jet:sm(seg(a,.0,.10))*(1-sm(seg(a,.22,.60)))*.6,shoot:outC(seg(a,.0,.30))*.75,spark:sm(seg(a,-.06,.02))*(1-sm(seg(a,.10,.34))),fray:sm(seg(a,.62,1.75)),burst:Math.max(0,a-.16)/2,heat:1-sm(seg(a,.45,1.55)),time:t+5,token:1,size:1+settle(a-.62)}
  };
}
/** The tear's path: nearly straight. n+1 points with normals; a, b in pixels. */
export function curve(a,b,n=48){
  const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy)||1,bow=Math.min(.07*L,70)*(dx>=0?1:-1),c={x:(a.x+b.x)/2+dy/L*bow,y:(a.y+b.y)/2-dx/L*bow},out=[];
  for(let i=0;i<=n;i++){const u=i/n,w=1-u,x=w*w*a.x+2*w*u*c.x+u*u*b.x,y=w*w*a.y+2*w*u*c.y+u*u*b.y,tx=2*w*(c.x-a.x)+2*u*(b.x-c.x),ty=2*w*(c.y-a.y)+2*u*(b.y-c.y),l=Math.hypot(tx,ty)||1;out.push({x,y,nx:-ty/l,ny:tx/l,u});}
  return out;
}

/* ----------------------------------------------------------------- B. shaders ---------------------------------------------------------------- */

const COMMON=`precision highp float;
uniform vec3 cEdge,cArm,cHeart,cCore,cVoid;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0.,1.);
  return mix(mix(mix(h13(i),h13(i+e.yxx),f.x),mix(h13(i+e.xyx),h13(i+e.yyx),f.x),f.y),mix(mix(h13(i+e.xxy),h13(i+e.yxy),f.x),mix(h13(i+e.xyy),h13(i+e.yyy),f.x),f.y),f.z);}
vec3 film(vec3 c){float m=max(c.r,max(c.g,c.b));if(m>.8)c*=(.8+.2*(1.-exp((.8-m)/.5)))/m;return min(c+max(m-1.5,0.)*.13,vec3(1.));}
// the map underneath, where the host can give it
uniform sampler2D uMap;uniform vec2 uMapO,uMapS;uniform float uHasMap;
`;
const TOKEN=`
uniform sampler2D uTok;uniform vec2 uTokScale;
vec4 tok(vec2 s){vec2 uv=s*uTokScale*.5+.5;return texture2D(uTok,uv)*step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);}
`;
export const HOLE_FRAG=COMMON+TOKEN+`varying vec2 vP;
uniform float uMass,uDisc,uLight,uPull,uSpin,uTime,uPx,uSeed,uToken,uRoll,uJet,uShoot,uFray,uBurst,uHeat,uSize,uAim,uSpark;
uniform vec4 uOther[6];         // other holes open now: x, y, size, how far open; all in this one's token radii
uniform vec4 uKeep[8];          // tokens standing near, with their names: centre and half size. The floor bends, they do not
const float TILT=-.32;     // below zero: the near side of the disc is the lower one, in front of the token
// the burning disc at one crossing: r in token radii, an the angle, tow how fast it comes toward you
vec4 disc(vec2 q,float tow){
  float r=length(q),o=3.0*uDisc,i=.98;if(r>o*1.15||r<i*.6)return vec4(0.);
  float w=uSpin*(3.4/pow(r,1.2)+.5);vec2 c=rot(w)*(q/r);
  float a=vn3(vec3(c*2.2,r*5.)+uSeed),b=vn3(vec3(c*4.5,r*13.+a*2.)),d=vn3(vec3(c*8.,r*21.));
  float g=a*.5+b*.32+d*.26,dn=smoothstep(.30+.42*uFray,.78+.12*uFray,g+.10*uFray);
  float edge=smoothstep(i*.80,i*1.12,r)*(1.-smoothstep(.45,1.08,r/o+.35*(a-.5)));
  float h=(r-i)/2.3;vec3 hue=mix(vec3(1.,.93,.80),cCore,smoothstep(0.,.14,h));hue=mix(hue,cHeart,smoothstep(.10,.36,h));hue=mix(hue,cArm,smoothstep(.32,.68,h));hue=mix(hue,cEdge,smoothstep(.62,1.05,h));
  float beam=pow(1.+.24*tow,1.7),hot=.62+1.75*exp(-h*4.2);
  // stars caught in it
  vec2 sg=vec2(log(r)*9.,atan(c.y,c.x)*8.),k=floor(sg),j=h2(k+uSeed);vec2 f=fract(sg)-.2-.6*j;float st=exp(-(f.x*f.x*90.+f.y*f.y*16.))*step(h1(k+4.),.30);
  return vec4(hue*(dn*hot+.10)*beam*edge+mix(hue,vec3(1.),.7)*st*edge*1.5*(.5+.5*beam),clamp(edge*(.18*(1.-uFray)+dn*.85),0.,1.))*(1.-smoothstep(.55,1.,uFray));
}
vec4 token(vec2 p){
  if(uToken<.5||uPull>=.999)return vec4(0.);
  float g=uPull;p/=uSize;vec2 q=rot(-uRoll)*p;
  // falls down and in; the near side is drawn out along the disc
  float rr=length(q);float tw=g*g*3.6/(rr+.55);vec2 s=rot(-tw)*q;
  s=vec2(s.x/(1.+.9*g*(1.-.5*g)),s.y*(1.+1.9*g*g))/max(1.-.86*g*g,.05);s=rot(uRoll)*s;
  vec4 tk=tok(s);
  float n=.75*fbm(rot(-uRoll)*s*vec2(1.3,4.2)+uSeed)+.42*(1.-min(length(s),1.)),cut=smoothstep(.22,1.,g)*1.15-.04,left=smoothstep(cut-.02,cut+.14,n),rim=(1.-smoothstep(0.,.17,abs(n-cut)))*smoothstep(.2,.4,g);
  float hot=smoothstep(.25,.9,g);vec3 glow=mix(cHeart,cCore,smoothstep(.2,.9,n));
  vec3 c=mix(tk.rgb,(dot(tk.rgb,vec3(.4))+.35)*glow*2.*tk.a,hot)*left+glow*tk.a*rim*1.7;
  // just back: white-gold where it is bright, cooling to its own colours
  float lum=dot(tk.rgb,vec3(.33,.5,.17)),ht=uHeat*uHeat;c=mix(c,(mix(cHeart,cCore,smoothstep(0.,.45,lum+.2*ht))*(.25+1.7*lum)+vec3(1.,.95,.88)*lum*lum)*tk.a*left+glow*tk.a*rim*1.7,ht*.9);
  return vec4(c,tk.a*clamp(left+rim*.7,0.,1.));
}
void main(){
  vec2 p=vP;float R=length(p);if(R>4.55){gl_FragColor=vec4(0.);return;}
  float rs=.385*uMass;vec3 x=vec3(p,4.6),v=vec3(0.,0.,-1.);
  vec3 ax=normalize(vec3(sin(uRoll)*-1.,cos(uRoll),0.)),n=normalize(ax*cos(TILT)+vec3(0.,0.,1.)*sin(TILT)),e1=normalize(cross(n,vec3(0.,0.,1.))),e2=cross(n,e1);
  vec3 L=cross(x,v);float h2_=dot(L,L),sd=dot(x,n),caught=0.;vec3 col=vec3(0.);vec3 tc=vec3(0.);float T=1.,TA=0.,halo=0.;
  for(int i=0;i<STEPS;i++){
    float r=length(x);if(r<rs*1.02){caught=1.;if(x.z>0.){vec4 k=token(p);tc+=T*k.rgb;TA+=T*k.a;T*=1.-k.a;}break;}if(x.z<-4.6||(r>5.2&&dot(x,v)>0.))break;
    float dt=clamp(.16*r,.03,.42)*90./float(STEPS);vec3 ox=x;
    vec3 ac=-1.5*rs*h2_*x/(r*r*r*r*r+1e-5);v+=ac*dt;x+=v*dt;
    float ns=dot(x,n);
    if(ox.z>0.&&x.z<=0.){vec4 k=token(p);tc+=T*k.rgb;TA+=T*k.a;T*=1.-k.a;}
    if(ns*sd<0.){float m=sd/(sd-ns);vec3 c=mix(ox,x,m);vec2 q=vec2(dot(c,e1),dot(c,e2));vec3 vel=normalize(cross(n,c));vec4 d=disc(q,-dot(vel,normalize(v)));col+=T*d.rgb;T*=1.-d.a*.9;}
    sd=ns;halo+=exp(-abs(ns)*5.5)*exp(-r*1.25)*dt;
    if(T<.02)break;
  }
  col+=mix(cHeart,cArm,smoothstep(.8,2.6,R))*halo*.55*min(1.,uDisc*1.3)*(1.-smoothstep(0.,.8,uFray))*T;
  // the photon ring: light that went all the way round
  float ring=exp(-pow((R-2.62*rs)/.022,2.))*uMass*step(.02,rs);col+=vec3(1.,.90,.78)*ring*.55*(.6+.4*fbm(p*3.+uTime))*T;
  // stars drawn in from outside
  float an=atan(p.y,p.x)+1.4*log(R+.1);vec2 sg=vec2(log(R+.02)*3.+uTime*2.2+uSpin*.5,(an+uSpin*.35)*5.4113),k=floor(sg),j=h2(k+vec2(3.,uSeed));k.y=mod(k.y,34.);j=h2(k+vec2(3.,uSeed));vec2 f=(fract(sg)-.25-.5*j)*vec2(R/3.,R/5.4113);
  float z=uPx*(.7+.8*j.x);vec2 ee=min(fract(sg),1.-fract(sg));float st=exp(-(f.x*f.x/(z*z*(4.+34.*min(R*.4,1.5)))+f.y*f.y/(z*z)))*step(h1(k+9.),.34)*smoothstep(4.4,3.,R)*smoothstep(1.,1.9,R)*smoothstep(0.,.12,ee.x);
  col+=mix(vec3(1.),mix(cEdge,cCore,step(.55,j.y)),.35)*st*T*min(uDisc,1.)*1.2*(1.-uFray)*(1.-step(.0001,uBurst)*.6);
  // the jet: thrown the way it travels, out of the dark, knotted and wound
  if(uJet>.003){vec2 q=rot(uAim)*p;float y=abs(q.y),sg1=sign(q.y),wd=.055+.050*y,f0=(y-uTime*9.);
    float n=fbm(vec2(f0*1.1,sg1*4.+uSeed)),n2=fbm(vec2(f0*.9+7.,q.x*5.+sg1*3.+uSeed)),qx=q.x-(n2-.5)*.20*y;
    float core_=exp(-pow(qx/(wd*(.35+.45*n)),2.)),sheath=exp(-pow(qx/(wd*2.6),2.))*pow(n2*1.55,3.),aura=exp(-abs(q.x)/(wd*3.6)),knot=pow(max(0.,sin(f0*1.5+4.*n)),10.)*exp(-pow(qx/(wd*1.5),2.));
    float len=smoothstep(uShoot*4.5,uShoot*4.5-1.3,y)*smoothstep(4.5,2.2,y)*smoothstep(.25,.95,y+.4*(1.-uMass));
    vec3 jc=mix(mix(vec3(1.),cCore,.25),mix(cHeart,cArm,smoothstep(1.5,3.8,y)),smoothstep(.6,3.2,y));
    float front=mix(T,1.,smoothstep(1.,1.8,y))*(q.y>0.?1.:.0);
    col+=(jc*core_*(.7+2.*n)+mix(cHeart,cEdge,smoothstep(.8,3.4,y))*sheath*1.0+mix(jc,vec3(1.),.4)*knot*.8+mix(cHeart,cArm,.5)*aura*.30)*len*uJet*front;}
  // the token itself while it has no shape: the point of light that falls in, crosses and opens again
  col+=(mix(cCore,vec3(1.),.75)*exp(-R*R*55.)*1.9+cHeart*exp(-R*7.)*.9)*uSpark;
  // embers: thrown out fast, slowing, going out one by one
  if(uBurst>0.){float ea=atan(p.y,p.x);for(int l=0;l<3;l++){float fl=float(l),N=38.+20.*fl,a=(ea/6.28318+.5)*N,c=floor(a),q=fract(a);vec2 j=h2(vec2(c,fl*13.+uSeed));
    float ub=max(uBurst-.16*h1(vec2(c,fl+3.)),0.),dc=2.2+3.2*j.y,far=.25+.95*h1(vec2(c,fl+8.))+(.5+3.0*j.x*j.x)*(1.-exp(-ub*dc)),sp=exp(-ub*dc),dx=R-far,dy=(q-.3-.4*j.y)*6.28318/N*R,z=uPx*(.65+.9*j.y),ln=z*(1.2+(3.+11.*j.y)*sp);
    float s=exp(-dy*dy/(z*z)-dx*dx/(ln*ln))*(1.-smoothstep(.2+.55*j.x,.45+.55*j.x,uBurst))*(.7+.3*sin(uTime*20.+c*3.))*smoothstep(0.,.05,ub)*step(h1(vec2(c,fl+21.)),.72);
    col+=mix(vec3(1.),mix(cCore,mix(cHeart,cEdge,step(.7,j.y)),step(.4,j.y)),.5)*s*1.7*smoothstep(4.4,3.7,R);}}
  col+=mix(cHeart,cCore,.55)*exp(-max(R-.9,0.)*4.)*uHeat*uHeat*(1.-uPull)*.30*T;
  float calm=1.,soft=1.;for(int i=0;i<8;i++){vec4 q=uKeep[i];if(q.z>0.){vec2 e=max(abs(p-q.xy)-q.zw,0.);float l=length(e);calm*=smoothstep(0.,.85,l);soft*=smoothstep(-.02,.22,l);}}
  soft=mix(.38,1.,soft);                                  // its light only brushes them
  col=film(col*uLight)*soft;T=mix(1.-TA,T,soft);float al=clamp(TA+(1.-T-TA)*min(uLight,1.)+max(col.r,max(col.g,col.b))*.6*(1.-TA),0.,1.);col+=tc;
  // behind it all, the map: bent round the hole and darkened toward it
  float E=2.0*rs,w=smoothstep(4.4,2.4,R),k2=E*E/(R*R+.02);vec2 src=p*(1.-min(k2*2.1,1.9)*w)*rot(uMass*w*.55*exp(-R*.55));
  src=mix(p,src,calm);
  float shade=clamp(uMass*1.05*exp(-pow(R/2.5,2.)),0.,.86)*smoothstep(4.3,1.9,R)*mix(.35,1.,calm);
  vec3 back=vec3(0.);float ba;
  if(uHasMap>.5){back=texture2D(uMap,uMapO+src*uMapS).rgb*(1.-shade);back+=back*uMass*w*exp(-pow((R-E*1.5)/.5,2.))*1.0;ba=smoothstep(4.45,4.1,R)*step(.001,uMass);back*=ba;}
  else ba=shade;
  // the floor belongs to the nearest hole: this one must not paint its picture of the map over a neighbour
  float mine=1.;for(int i=0;i<6;i++){vec4 q=uOther[i];if(q.z>0.)mine*=mix(1.,smoothstep(-.35,.35,length(p-q.xy)/q.z-R),q.w);}
  back*=mine;ba*=mine;
  if(caught>.5){back=cVoid;ba=1.;}
  col+=back*(1.-al);al=al+ba*(1.-al);
  gl_FragColor=vec4(min(col,vec3(1.)),al);
}`;
export const RIFT_FRAG=COMMON+`varying vec2 vP;            // x along 0..1, y across -1..1
float lin(float x,float s){float i=floor(x),f=fract(x);float a=h1(vec2(i,s)),b=h1(vec2(i+1.,s));return mix(a,b,f);}      // straight between points: broken, not wavy
float brk(float d,float s){return lin(d*.019,s)*.60+lin(d*.052+.5,s+5.)*.28+lin(d*.13,s+9.)*.12;}
uniform float uHead,uTail,uOpen,uTime,uLen,uWide,uPx,uSeed,uEnd;
void main(){
  float x=vP.x,d=x*uLen,Y=vP.y*uWide;
  float a=clamp((uHead-x)/.16,0.,1.),b=clamp((x-uTail)/.30,0.,1.);
  float body=pow(sin(3.1416*clamp(x,0.,1.)),.75),half_=uWide*.66*uOpen*pow(a,.8)*sqrt(b)*(.05+body)*smoothstep(0.,.05,x)*smoothstep(1.,.95,x);
  float mid=(brk(d,uSeed)-.5)*uWide*.52*body,up=half_*(.10+1.15*pow(brk(d,uSeed+21.),1.7)),dn=half_*(.10+1.15*pow(brk(d,uSeed+43.),1.7));
  float y=Y-mid,e=y>0.?up-y:dn+y;                       // px inside the tear
  float in_=smoothstep(-.8,.8,e);
  // deep space going past: three depths of stars, drawn out by speed
  float gas=fbm(vec2(d*.006-uTime*4.,Y*.028+uSeed)),gas2=fbm(vec2(d*.014-uTime*9.,Y*.05+gas*2.));
  vec3 col=cVoid*1.2+mix(cEdge,cArm,smoothstep(.35,.65,gas))*pow(gas,3.)*1.5+cHeart*pow(gas2,4.)*2.2;
  for(int l=0;l<3;l++){float fl=float(l);vec2 cs=vec2(120.+90.*fl,5.+4.*fl),g=vec2((d-uTime*(900.+1100.*fl))/cs.x,(Y+fl*3.)/cs.y);g.x+=h1(vec2(floor(g.y),fl+uSeed));vec2 k=floor(g),f=fract(g),j=h2(k+fl*17.);
    float s=smoothstep(.05,.8,f.x)*smoothstep(1.,.93,f.x)*exp(-pow((f.y-.5)*cs.y/(.75+.45*fl),2.))*step(j.x,.5);col+=mix(vec3(1.),mix(cEdge,cCore,step(.6,j.y)),.45)*s*(.7+.45*fl);}
  col*=in_;float al=in_;
  // its burning edge, and the light it throws on the map
  float live=step(.6,half_),hh=clamp(half_/6.,0.,1.);vec3 lip=mix(cHeart,cCore,smoothstep(.3,.7,vn(vec2(d*.03-uTime*6.,uSeed))));
  float ln=exp(-e*e/3.2)*1.5+exp(-abs(e)/6.)*.55;vec3 g1=lip*ln+vec3(1.)*exp(-e*e/1.1)*.5;float gl=exp(-max(-e,0.)/11.)*(1.-in_);
  col+=(g1+mix(cArm,cHeart,.35)*gl*.42)*hh*live;
  // what is crossing: the token as a point of burning light, dragging the edge shut behind it
  float bk=(uHead-x)*uLen,hr=length(vec2(bk*(bk>0.?.16:1.),y)),run=1.-smoothstep(.985,1.,uHead);
  col+=(mix(cCore,vec3(1.),.75)*exp(-hr*hr/60.)*1.8+cHeart*exp(-hr/15.)*.9)*run;
  // cracks running off it
  for(int i=0;i<9;i++){float fi=float(i),x0=(fi+.3+.5*h1(vec2(fi,uSeed)))/9.*uLen,sd=h1(vec2(fi,uSeed+2.))>.5?1.:-1.,t1=abs(Y-mid)*step(0.,(Y-mid)*sd),len=uWide*(.35+.55*h1(vec2(fi,uSeed+4.)));
    float lx=x0-t1*(.7+.9*h1(vec2(fi,8.)))+(lin(t1*.11,fi+uSeed)-.5)*13.*smoothstep(0.,14.,t1),w=1.-smoothstep(len*.3,len,t1),lit=clamp((uHead-x0/uLen)/.05,0.,1.)*(1.-clamp((uTail+.25-x0/uLen)/.25,0.,1.));
    float c=abs(d-lx);col+=(vec3(1.,.9,.85)*exp(-c*c/1.0)*.9+mix(cHeart,cArm,.4)*exp(-c/4.)*.5)*w*lit*uOpen*step(.5,t1)*(1.-in_);}
  float fade=smoothstep(1.,.62,abs(vP.y))*smoothstep(uEnd*.25,uEnd*1.9,uLen-d+uEnd*2.*(1.-smoothstep(.95,1.,uHead)));col=film(col)*fade;al=max(al*fade,max(col.r,max(col.g,col.b))*.8);
  gl_FragColor=vec4(min(col,vec3(1.)),clamp(al,0.,1.));
}`;

/** Space struck at a stop: a ring runs outward and bends the map as it passes. Nobody appears in it. */
export const PULSE_FRAG=COMMON+`varying vec2 vP;
uniform float uAge,uSeed,uBend;
float ringAt(float R,float a){return (R-(.15+3.1*(1.-pow(1.-a,2.6))))/(.30+.34*a);}
void main(){
  vec2 p=vP;float R=length(p);if(R>4.3){gl_FragColor=vec4(0.);return;}
  vec2 dir=p/max(R,.001);float amp=smoothstep(0.,.07,uAge)*pow(1.-uAge,1.4),b=clamp(uAge-.13,0.,1.);
  float d=ringAt(R,uAge),e=ringAt(R,b),amp2=amp*.5*step(.13,uAge);
  float push=d*exp(-d*d)*1.15*amp+e*exp(-e*e)*1.0*amp2,dent=exp(-R*R*2.2)*pow(1.-uAge,5.)*smoothstep(0.,.05,uAge);
  float near=smoothstep(4.2,3.4,R);push*=near;
  vec3 col=vec3(0.);float al=0.;
  if(uHasMap>.5){
    vec2 q=p-dir*push*.62-p*dent*.55,sp=dir*push*.09;
    col=vec3(texture2D(uMap,uMapO+(q+sp)*uMapS).r,texture2D(uMap,uMapO+q*uMapS).g,texture2D(uMap,uMapO+(q-sp)*uMapS).b);
    col*=1.+.55*push;col*=1.-.75*dent;al=clamp(smoothstep(.01,.10,abs(push))+smoothstep(.02,.2,dent),0.,1.)*uBend;
  }else al=.6*dent*uBend;
  col*=al;
  float an=atan(dir.y,dir.x),wisp=.45+.75*vn(vec2(cos(an)*2.4+uSeed,sin(an)*2.4+uAge*3.));
  vec3 li=mix(cCore,mix(cHeart,cArm,smoothstep(.15,.55,uAge)),smoothstep(0.,.3,uAge));
  li=li*(exp(-d*d*9.)*.85*wisp*amp+exp(-e*e*7.)*.35*amp2)*near+mix(cCore,vec3(1.),.6)*exp(-R*R*7.)*pow(1.-uAge,9.)*1.3;
  li=film(li);col=col*(1.-.5*max(li.r,max(li.g,li.b)))+li;al=max(al,max(li.r,max(li.g,li.b))*.8);
  gl_FragColor=vec4(min(col,vec3(1.)),clamp(al,0.,1.));
}`;

/* Going home: a token leaps up and dives into another. */
/** squares: how far apart the two are, in token widths. Every beat in seconds. fall: the light has sunk in. */
export function homeline(squares=1){
  const leap=.66,cross=clamp(.62+.02*squares,.62,.95),land=leap+cross;
  return {leap,cross,land,fall:land+1.05,end:land+1.45};
}
/** Its road: up and a little away, over the top, and down into the other. r: token radius. */
export function homePath(a,b,r,n=64){
  const dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy)||1,ux=dx/L,h=Math.min(3.4*r+.16*L,7*r),out=[];
  const p1={x:a.x-ux*1.5*r,y:a.y-h},p2={x:b.x-ux*.2*r,y:b.y-h*1.15};
  for(let i=0;i<=n;i++){const u=i/n,w=1-u,c0=w*w*w,c1=3*w*w*u,c2=3*w*u*u,c3=u*u*u;
    const tx=3*(w*w*(p1.x-a.x)+2*w*u*(p2.x-p1.x)+u*u*(b.x-p2.x)),ty=3*(w*w*(p1.y-a.y)+2*w*u*(p2.y-p1.y)+u*u*(b.y-p2.y)),l=Math.hypot(tx,ty)||1;
    out.push({x:c0*a.x+c1*p1.x+c2*p2.x+c3*b.x,y:c0*a.y+c1*p1.y+c2*p2.y+c3*b.y,nx:-ty/l,ny:tx/l,dir:Math.atan2(ty,tx),u});}
  return out;
}
// The one who goes home, drawn out along the way it is flying. x of vP is forward.
export const DIVE_FRAG=COMMON+TOKEN+`varying vec2 vP;
uniform float uGo,uHeat,uShiver,uDir,uTime,uSeed,uFade;
vec4 body(vec2 q){
  q.y+=sin(q.x*2.6+uTime*19.)*(.07*uGo+.05*uShiver);q.x+=sin(q.y*5.-uTime*31.)*.045*uShiver;
  float b=max(-q.x,0.);q.y*=1.+uGo*(.30+.34*b);q.x/=q.x<0.?1.+1.5*uGo:1.+.18*uGo;
  return tok(rot(-uDir)*q);
}
void main(){
  vec2 p=vP;float R=length(p);if(R>4.55){gl_FragColor=vec4(0.);return;}
  vec4 k=body(p);float lum=dot(k.rgb,vec3(.33,.5,.17)),ht=uHeat*uHeat;
  vec3 c=mix(k.rgb,(mix(cHeart,cCore,smoothstep(0.,.45,lum+.2*ht))*(.3+1.7*lum)+vec3(1.,.95,.88)*lum*lum)*k.a,ht);float al=k.a;
  // what it leaves behind itself: its own shape, thinner each time
  for(int i=1;i<4;i++){float f=float(i);vec4 g=body(p+vec2(f*.72*uGo,0.));float a=g.a*uGo*(.46-.11*f);vec3 h=mix(cHeart,mix(cArm,cEdge,(f-1.)*.5),.6)*(.35+1.3*dot(g.rgb,vec3(.4)))*a;c+=h*(1.-al);al+=a*(1.-al);}
  // starlight streaming off it
  float back=max(-p.x,0.),wd=.95*exp(-back*.42)+.05,st=fbm(vec2(p.x*.9+uTime*11.,p.y*7.+uSeed));
  float tail=exp(-p.y*p.y/(wd*wd))*smoothstep(4.3,.4,back)*step(p.x,.4)*pow(st*1.55,3.)*uGo*smoothstep(.4,-.5,p.x);
  vec2 sg=vec2(p.x*1.6+uTime*8.,p.y*8.),id=floor(sg),j=h2(id+uSeed);vec2 f2=fract(sg)-.2-.6*j;
  float sp=exp(-(f2.x*f2.x*14.+f2.y*f2.y*40.))*step(j.x,.22)*exp(-p.y*p.y/(wd*wd*2.6))*smoothstep(4.3,1.,back)*smoothstep(.2,-.8,p.x)*uGo;
  vec3 li=mix(cHeart,mix(cArm,cEdge,smoothstep(1.4,3.6,back)),smoothstep(.2,1.6,back))*tail*1.5+mix(vec3(1.),cCore,j.y)*sp*1.3;
  li+=mix(cHeart,cCore,.5)*exp(-max(R-.8,0.)*3.2)*(.30*uGo+.55*ht)*(1.-al*.75);
  li=film(li);c+=li;al=max(al,max(li.r,max(li.g,li.b))*.8);
  gl_FragColor=vec4(min(c,vec3(1.)),clamp(al,0.,1.))*uFade;
}`;
// Space drawn in toward a point, with the light that goes the same way.
export const SINK_FRAG=COMMON+`varying vec2 vP;
uniform float uPull,uGlow,uRing,uTime,uSeed,uPx;
void main(){
  vec2 p=vP;float R=length(p);if(R>4.4){gl_FragColor=vec4(0.);return;}
  float near=smoothstep(4.2,2.6,R),bend=uPull*near;
  vec3 col=vec3(0.);float al=0.;
  if(uHasMap>.5){
    vec2 src=rot(-bend*1.5*exp(-R*.95))*p*(1.+bend*.62*exp(-R*R*.32)),off=(src-p)*.05;
    col=vec3(texture2D(uMap,uMapO+(src+off)*uMapS).r,texture2D(uMap,uMapO+src*uMapS).g,texture2D(uMap,uMapO+(src-off)*uMapS).b);
    col*=1.-.38*bend*exp(-pow((R-1.5)/.9,2.));al=smoothstep(.01,.09,length(src-p));
  }else al=.3*bend*exp(-pow((R-1.5)/.9,2.));
  col*=al;
  float an=atan(p.y,p.x)+1.1*log(R+.1);vec2 sg=vec2(log(R+.02)*3.+uTime*4.6,(an+uTime*.9)*5.4113),k=floor(sg);k.y=mod(k.y,34.);vec2 j=h2(k+vec2(3.,uSeed)),f=(fract(sg)-.25-.5*j)*vec2(R/3.,R/5.4113);
  float z=uPx*(.8+.9*j.x);vec2 ee=min(fract(sg),1.-fract(sg));
  float s=exp(-(f.x*f.x/(z*z*(6.+44.*min(R*.4,1.5)))+f.y*f.y/(z*z)))*step(h1(k+9.),.46)*smoothstep(4.2,2.8,R)*smoothstep(.2,.8,R)*smoothstep(0.,.12,ee.x);
  vec3 li=mix(vec3(1.),mix(cHeart,cCore,step(.55,j.y)),.45)*s*1.4*min(uPull*1.6,1.);
  // rings closing on the heart, then the heart itself
  for(int i=0;i<2;i++){float u=uRing*1.35-.30*float(i);if(u>0.&&u<1.){float r=2.7*pow(1.-u,1.5)+.1,w=.05+.12*(1.-u);li+=mix(cArm,cCore,u)*exp(-pow((R-r)/w,2.))*sin(3.1416*u)*.75;}}
  li+=(mix(cHeart,cArm,smoothstep(.3,1.7,R))*exp(-R*R*1.0)*.75+vec3(1.,.93,.86)*exp(-R*R*7.)*.95)*uGlow;
  li=film(li);col=col*(1.-.6*max(li.r,max(li.g,li.b)))+li;al=max(al,max(li.r,max(li.g,li.b))*.85);
  gl_FragColor=vec4(min(col,vec3(1.)),clamp(al,0.,1.));
}`;

const VERTEX=`precision highp float;
attribute vec2 aVertexPosition;attribute vec2 aLocal;uniform mat3 projectionMatrix;uniform mat3 translationMatrix;varying vec2 vP;
void main(){vP=aLocal;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(aVertexPosition,1.)).xy,0.,1.);}`;

/* --------------------------------------------------- C. drawing on the Foundry canvas -------------------------------------------------------- */

const QUALITY={high:{steps:90,octaves:5},medium:{steps:64,octaves:4},low:{steps:44,octaves:3}};
const DESIGN=78;                                  // the look was drawn for a token of this radius, in pixels; the tear's detail scales from it
const active=new Map();                           // token id -> Jump
const programs=new Map();                         // quality -> {hole, rift, pulse, dive, sink}
let config={moduleId:null,quality:"high",level:null};
let ticking=false;

function programsFor(quality){
  const q=QUALITY[quality]??QUALITY.high,key=`${q.steps}/${q.octaves}`;
  if(!programs.has(key)){const head=`#define STEPS ${q.steps}\n#define OCT ${q.octaves}\n`;programs.set(key,{hole:PIXI.Program.from(VERTEX,head+HOLE_FRAG,"star-passage-hole"),rift:PIXI.Program.from(VERTEX,head+RIFT_FRAG,"star-passage-rift"),pulse:PIXI.Program.from(VERTEX,head+PULSE_FRAG,"star-passage-pulse"),dive:PIXI.Program.from(VERTEX,head+DIVE_FRAG,"star-passage-dive"),sink:PIXI.Program.from(VERTEX,head+SINK_FRAG,"star-passage-sink")});}
  return programs.get(key);
}
const colours=()=>({cEdge:PALETTE.edge,cArm:PALETTE.arm,cHeart:PALETTE.heart,cCore:PALETTE.core,cVoid:PALETTE.void_});

/** The map as the player sees it round one hole, so that the hole can bend it. Foundry may draw its interface on a separate, see-through
 *  layer, so the map cannot be read while the hole itself is being drawn: that gives an empty picture, a black disc. It is read from the
 *  finished screen instead (see photograph). When there is nothing to read, `view` stays empty and the shader darkens the map instead. */
class Backdrop{
  constructor(){
    const self=this;this.ok=true;this.rect=null;this.size="";this.view=NO_MAP;this.at=-Infinity;
    const Copy=class extends PIXI.Resource{upload(renderer){return self.copy(renderer);}};
    this.base=new PIXI.BaseTexture(new Copy(4,4),{mipmap:PIXI.MIPMAP_MODES.OFF,scaleMode:PIXI.SCALE_MODES.LINEAR,wrapMode:PIXI.WRAP_MODES.CLAMP});
    this.texture=new PIXI.Texture(this.base);
  }
  /** Take the picture from the screen. centre and radius are in the space that `world` maps to the screen. */
  take(renderer,world,centre,radius){
    this.view=NO_MAP;if(!this.ok)return;
    const gl=renderer.gl,res=renderer.resolution,TW=gl.drawingBufferWidth,TH=gl.drawingBufferHeight;
    const c=world.apply(centre),k=Math.hypot(world.a,world.b)*res,cx=c.x*res,cy=TH-c.y*res,h=radius*REACH*k+2;
    const x0=Math.max(0,Math.floor(cx-h)),y0=Math.max(0,Math.floor(cy-h)),x1=Math.min(TW,Math.ceil(cx+h)),y1=Math.min(TH,Math.ceil(cy+h));
    if(x1-x0<4||y1-y0<4)return;
    const w=x1-x0,t=y1-y0;while(gl.getError()!==gl.NO_ERROR);
    if(!lit(gl,x0,y0+(t>>1),w,1)&&!lit(gl,x0+(w>>1),y0,1,t))return;                                  // nothing there, or all black: no use bending it
    this.rect=[x0,y0,w,t];this.base.update();renderer.texture.bind(this.base);
    if(gl.getError()!==gl.NO_ERROR){this.ok=false;console.warn("Star Passage | the map cannot be bent on this system; darkening it instead.");return;}
    this.view={uHasMap:1,uMapO:[(cx-x0)/w,(cy-y0)/t],uMapS:[radius*k/w,-radius*k/t]};
  }
  copy(renderer){
    const gl=renderer.gl,r=this.rect;if(!r)return true;
    const size=`${r[2]}x${r[3]}`;
    if(size===this.size)gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,...r);else{gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGB,...r,0);this.size=size;}
    return true;
  }
  destroy(){this.texture.destroy(true);}
}
const NO_MAP={uHasMap:0,uMapO:[0,0],uMapS:[0,0]};
/** Is anything but black in this strip of the screen? */
function lit(gl,x,y,w,h){const p=new Uint8Array(w*h*4);gl.readPixels(x,y,w,h,gl.RGBA,gl.UNSIGNED_BYTE,p);for(let i=0;i<p.length;i+=4)if(p[i]+p[i+1]+p[i+2]>12)return true;return false;}

/** Draw the scene once without the effects and let each open hole take its picture. The browser never shows this drawing: the normal one
 *  follows in the same frame. Taken again REFRESH ms later while the hole is open, for light and sight that change meanwhile. */
const REFRESH=250;
function photograph(now){
  const due=[...active.values()].flatMap(j=>j.views?.()??[]).filter(v=>now-v.backdrop.at>=v.every);if(!due.length)return;
  const layers=[...active.values()].map(j=>j.layer).filter(l=>l?.visible),renderer=canvas.app.renderer;
  try{
    for(const l of layers)l.visible=false;
    renderer.render(canvas.app.stage);renderer.renderTexture.bind(null);
    for(const v of due){v.backdrop.at=now;v.backdrop.take(renderer,v.layer.parent.worldTransform,v.at,v.radius);}
  }catch(e){for(const v of due){v.backdrop.ok=false;v.backdrop.view=NO_MAP;}console.warn("Star Passage | the map cannot be bent here; darkening it instead.",e);}
  finally{for(const l of layers)l.visible=true;}
}

/** The token's own picture, with its scale, flip, tint and rotation, in a square texture. */
function portrait(token,radius){
  const m=token.mesh,texture=m?.texture??token.texture;if(!texture?.baseTexture?.valid)return null;
  const centre=token.center,s=new PIXI.Sprite(texture);
  if(m){s.anchor.set(m.anchor?.x??.5,m.anchor?.y??.5);s.scale.set(m.scale.x,m.scale.y);s.rotation=m.rotation;s.tint=m.tint??0xFFFFFF;
    const dx=m.x-centre.x,dy=m.y-centre.y;s.position.set(Math.abs(dx)<radius?dx:0,Math.abs(dy)<radius?dy:0);}
  else{s.anchor.set(.5);s.width=token.w;s.height=token.h;}
  const reach=Math.min(Math.max(radius,Math.hypot(s.width,s.height)/2),radius*3),size=512,k=size/(2*reach),holder=new PIXI.Container();
  s.position.set((s.x+reach)*k,(s.y+reach)*k);s.scale.set(s.scale.x*k,s.scale.y*k);holder.addChild(s);
  const target=PIXI.RenderTexture.create({width:size,height:size,resolution:1});
  canvas.app.renderer.render(holder,{renderTexture:target,clear:true});holder.destroy({children:true});
  return {texture:target,scale:radius/reach};
}

function mesh(program,uniforms,position,local,mode){
  const g=new PIXI.Geometry().addAttribute("aVertexPosition",position,2).addAttribute("aLocal",local,2);
  const m=new PIXI.Mesh(g,new PIXI.Shader(program,uniforms),undefined,mode);m.state.blend=true;m.blendMode=PIXI.BLEND_MODES.NORMAL;m.state.culling=false;m.state.depthTest=false;m.eventMode="none";m.visible=false;
  // its size never comes from its points, and it must not be skipped while its centre is off screen
  m.cullable=false;return m;
}

/** The clock starts on the second frame: the first one may be slow, and the opening must not be skipped because of it. */
function startOf(run,now){run.frames=(run.frames??0)+1;return run.frames<3?now:run.start;}

/** One token going from one place to another. Drawing only: it never changes a document. */
class Jump{
  constructor(token,from,to,{seed=0,quality="high",via=[]}={}){
    this.token=token;this.id=token.id;this.from=from;this.to=to;this.radius=Math.max(token.w,token.h)/2;
    this.meshAlpha=token.mesh?.alpha??1;this.tokenAlpha=token.alpha??1;
    const route=[from,...via,to];this.time=timeline(lengths(route).map(L=>L/(2*this.radius)));this.start=null;this.done=new Promise(r=>{this.finish=r;});
    this.art=portrait(token,this.radius);this.backdrop=new Backdrop();this.layer=new PIXI.Container();this.layer.eventMode="none";this.layer.sortableChildren=false;
    const p=programsFor(quality),r=this.radius,h=r*REACH,e=REACH,none=PIXI.Texture.EMPTY;
    const hole=(at,roll,sd,aim)=>{
      const m=mesh(p.hole,{...colours(),uTok:this.art?.texture??none,uTokScale:[this.art?.scale??1,this.art?.scale??1],uMap:this.backdrop.texture,uMapO:[0,0],uMapS:[0,0],uHasMap:0,uRoll:roll,uSeed:sd,uPx:1/DESIGN,
        uMass:0,uDisc:0,uLight:0,uPull:0,uSpin:0,uTime:0,uToken:0,uJet:0,uShoot:0,uFray:0,uBurst:0,uHeat:0,uSize:1,uSpark:0,uAim:aim,uOther:new Float32Array(24),uKeep:new Float32Array(32)},[at.x-h,at.y-h,at.x+h,at.y-h,at.x-h,at.y+h,at.x+h,at.y+h],[-e,-e,e,-e,-e,e,e,e],PIXI.DRAW_MODES.TRIANGLE_STRIP);
      const draw=m._render;m._render=renderer=>{renderer.batch.flush();Object.assign(m.shader.uniforms,this.backdrop.view);
        const z=Math.hypot(m.worldTransform.a,m.worldTransform.b)*r;m.shader.uniforms.uPx=clamp(1/z,1/130,1/42);draw.call(m,renderer);};
      return m;};
    this.paths=route.slice(1).map((q,i)=>curve(route[i],q));
    const way=(a,b)=>Math.atan2(a.x-b.x,b.y-a.y),first=this.paths[0],last=this.paths.at(-1);            // the angle that turns "up" in the shader into the way it goes
    this.out=hole(from,-.17,3.7+seed,way(first[0],first[4]));this.in_=hole(to,.17,8.2+seed,way(last.at(-5),last.at(-1)));
    this.pulses=via.map((at,i)=>{
      const b=new Backdrop(),m=mesh(p.pulse,{...colours(),uMap:b.texture,uMapO:[0,0],uMapS:[0,0],uHasMap:0,uAge:0,uBend:1,uSeed:seed+i*3.1},[at.x-h,at.y-h,at.x+h,at.y-h,at.x-h,at.y+h,at.x+h,at.y+h],[-e,-e,e,-e,-e,e,e,e],PIXI.DRAW_MODES.TRIANGLE_STRIP);
      const draw=m._render;m._render=renderer=>{renderer.batch.flush();Object.assign(m.shader.uniforms,b.view);draw.call(m,renderer);};
      return {at,mesh:m,backdrop:b};});
    const w=64/DESIGN*r;
    this.rifts=this.paths.map((path,i)=>{const pos=[],loc=[],L=Math.hypot(route[i+1].x-route[i].x,route[i+1].y-route[i].y);for(const q of path){pos.push(q.x+q.nx*w,q.y+q.ny*w,q.x-q.nx*w,q.y-q.ny*w);loc.push(q.u,1,q.u,-1);}
    return mesh(p.rift,{...colours(),uMap:none,uMapO:[0,0],uMapS:[0,0],uHasMap:0,uHead:0,uTail:0,uOpen:0,uTime:0,uLen:L/r*DESIGN,uWide:64,uPx:1,uSeed:4.4+seed+i*2.7,uEnd:i===this.paths.length-1?DESIGN:8},pos,loc,PIXI.DRAW_MODES.TRIANGLE_STRIP);});
    this.layer.addChild(this.out,this.in_,...this.pulses.map(p=>p.mesh),...this.rifts);
    (canvas.interface??canvas.stage).addChild(this.layer);
  }
  /** Its picture is drawn here instead. Name and bars fade out as it leaves, and in again once it stands at the other end. */
  hide(s=0){
    const t=this.token;if(t.destroyed)return;if(this.art&&t.mesh&&!t.mesh.destroyed)t.mesh.alpha=0;
    const c=t.center,near=p=>Math.hypot(c.x-p.x,c.y-p.y)<this.radius*.5,a=s-this.time.land;
    t.alpha=!this.art?0:this.tokenAlpha*(a>0?(near(this.to)?sm(seg(a,1.0,1.6)):0):near(this.from)?1-sm(seg(s,0,.3)):0);
  }
  /** Both ends are drawn only for someone who could see the token there. */
  seen(point){
    const t=this.token;if(t.destroyed||t.document.hidden&&!game.user.isGM)return false;
    if(game.user.isGM||t.isOwner||!canvas.scene?.tokenVision)return true;
    try{return canvas.visibility.testVisibility(point,{tolerance:this.radius,object:t});}catch{return t.visible;}
  }
  clock(now){return this.start===null?0:Math.max(0,now-this.start)/1000;}
  /** Where a hole is open now, if one is. The two are never open together, so they share one picture. */
  hole(){return this.out.visible?this.from:this.in_.visible?this.to:null;}
  /** Every picture of the map that is wanted now. A pulse is over so soon that one will do. */
  views(){
    const {layer,radius}=this,at=this.hole(),out=at?[{backdrop:this.backdrop,at,layer,radius,every:REFRESH}]:[];
    for(const p of this.pulses)if(p.mesh.visible)out.push({backdrop:p.backdrop,at:p.at,layer,radius,every:Infinity});
    return out;
  }
  /** Where the token's picture is at this moment and what has become of it, for effects of your own that belong to the token.
   *  It follows token() in the shader: it winds round the hole and shrinks into it, crosses as a point of light, then unwinds. */
  pose(now){
    const f=frame(this.clock(now),this.time),r=this.radius;
    const near=(at,g,size)=>({x:at.x,y:at.y,r:r*size*(1-.86*g*g),angle:-2.3*g*g,alpha:1-sm(seg(g,.5,.97)),face:1-sm(seg(g,.04,.3))});
    if(this.in_.visible&&f.quasar.pull<.97)return near(this.to,f.quasar.pull,f.quasar.size);
    const i=f.rifts.findIndex((o,n)=>this.rifts[n].visible&&o.head>0&&o.head<.995);                  // between two legs it is out of sight
    if(i>=0){const path=this.paths[i],p=path[Math.round(f.rifts[i].head*(path.length-1))];return {x:p.x,y:p.y,r:r*.34,angle:0,alpha:.85,face:0};}
    if(this.out.visible&&f.hole.token)return near(this.from,f.hole.pull,f.hole.size);
    return null;
  }
  tick(now){
    if(this.token.destroyed)return this.end();
    this.start=startOf(this,now);const t=(now-this.start)/1000,T=this.time;if(t>=T.end)return this.end();
    const f=frame(t,T),set=(m,o,on)=>{m.visible=on;if(on)Object.assign(m.shader.uniforms,o);};
    const hole=o=>({uMass:o.mass,uDisc:o.disc,uLight:o.light,uPull:o.pull,uSpin:o.spin,uTime:o.time,uToken:o.token&&this.art?1:0,uJet:o.jet,uShoot:o.shoot,uFray:o.fray,uBurst:o.burst,uHeat:o.heat,uSize:o.size,uSpark:o.spark});
    if(f.hole.on)this.sawOut=this.sawOut??this.seen(this.from);
    if(f.quasar.on)this.sawIn=this.sawIn??this.seen(this.to);
    if(f.quasar.on&&!this.in_.visible)this.backdrop.at=-Infinity;                                   // the second hole needs its own picture at once
    set(this.out,hole(f.hole),f.hole.on&&!!this.sawOut);set(this.in_,hole(f.quasar),f.quasar.on&&!!this.sawIn);
    // Where the landing hole opens it bends the map itself. From then on a pulse gives only its light.
    f.pulses.forEach((o,i)=>{const p=this.pulses[i];if(o.on)p.saw??=this.seen(p.at);set(p.mesh,{uAge:o.age,uBend:1-f.quasar.mass},o.on&&!!p.saw);});
    f.rifts.forEach((o,i)=>{                                                                        // a leg shows to those who can see both its ends
      const a=i?this.pulses[i-1]:null,b=this.pulses[i]??null;
      const both=o.on&&(a?(a.saw??=this.seen(a.at)):this.sawOut)&&(b?(b.saw??=this.seen(b.at)):(this.sawIn??=this.seen(this.to)));
      set(this.rifts[i],{uHead:o.head,uTail:o.tail,uOpen:o.open,uTime:o.time},!!both);});
    this.hide(t);
  }
  end(){
    if(this.ended)return;this.ended=true;active.delete(this.id);const t=this.token;
    if(!t.destroyed){t.alpha=this.tokenAlpha;if(t.mesh&&!t.mesh.destroyed)t.mesh.alpha=this.meshAlpha;try{t.renderFlags?.set({refreshState:true});}catch{}}
    for(const m of [this.out,this.in_,...this.rifts,...this.pulses.map(p=>p.mesh)])try{m.geometry.dispose();}catch{}
    this.layer.destroy({children:true});this.backdrop.destroy();for(const p of this.pulses)p.backdrop.destroy();this.art?.texture.destroy(true);this.finish();
  }
}

/** A token goes home into another and does not come back: it stays out of sight until its document is deleted. Drawing only. */
class Home{
  constructor(token,host,{quality="high",skip=0}={}){
    this.token=token;this.id=token.id;this.skip=skip;this.calm=quality==="fade";
    this.meshAlpha=token.mesh?.alpha??1;this.tokenAlpha=token.alpha??1;this.start=null;this.done=new Promise(r=>{this.finish=r;});
    const r=this.radius=Math.max(token.w,token.h)/2,from=this.from={x:token.center.x,y:token.center.y},to=this.to={x:host.center.x,y:host.center.y};
    this.time=homeline(Math.hypot(to.x-from.x,to.y-from.y)/(2*r));this.warps=[];
    if(this.calm)return;
    this.art=portrait(token,r);this.layer=new PIXI.Container();this.layer.eventMode="none";
    const p=programsFor(quality),e=REACH,quad=[-e,-e,e,-e,-e,e,e,e],none=PIXI.Texture.EMPTY;
    const warp=(prog,at,big,extra)=>{
      const b=new Backdrop(),h=big*e,m=mesh(prog,{...colours(),uMap:b.texture,uMapO:[0,0],uMapS:[0,0],uHasMap:0,...extra},[at.x-h,at.y-h,at.x+h,at.y-h,at.x-h,at.y+h,at.x+h,at.y+h],quad,PIXI.DRAW_MODES.TRIANGLE_STRIP);
      const draw=m._render;m._render=renderer=>{renderer.batch.flush();Object.assign(m.shader.uniforms,b.view);draw.call(m,renderer);};
      const w={at,mesh:m,backdrop:b,radius:big,every:prog===p.pulse?Infinity:REFRESH};this.warps.push(w);return w;};
    const big=Math.max(r,Math.max(host.w,host.h)/2),sink={uPull:0,uGlow:0,uRing:0,uTime:0,uPx:1/60};
    this.gather=warp(p.sink,from,r,{...sink,uSeed:2.3});this.host=warp(p.sink,to,big,{...sink,uSeed:6.1});
    this.kick=warp(p.pulse,from,r,{uAge:0,uBend:1,uSeed:1.7});this.hit=warp(p.pulse,to,big,{uAge:0,uBend:1,uSeed:5.2});
    this.path=homePath(from,to,r);const w=40/DESIGN*r,pos=[],loc=[];let len=0;
    this.path.forEach((q,i)=>{if(i)len+=Math.hypot(q.x-this.path[i-1].x,q.y-this.path[i-1].y);pos.push(q.x+q.nx*w,q.y+q.ny*w,q.x-q.nx*w,q.y-q.ny*w);loc.push(q.u,1,q.u,-1);});
    this.rift=mesh(p.rift,{...colours(),uMap:none,uMapO:[0,0],uMapS:[0,0],uHasMap:0,uHead:0,uTail:0,uOpen:0,uTime:0,uLen:len/r*DESIGN,uWide:40,uPx:1,uSeed:8.8,uEnd:8},pos,loc,PIXI.DRAW_MODES.TRIANGLE_STRIP);
    this.body=mesh(p.dive,{...colours(),uTok:this.art?.texture??none,uTokScale:[this.art?.scale??1,this.art?.scale??1],uMap:none,uMapO:[0,0],uMapS:[0,0],uHasMap:0,uGo:0,uHeat:0,uShiver:0,uDir:0,uTime:0,uSeed:3.3,uFade:1},quad.map(v=>v*r),quad,PIXI.DRAW_MODES.TRIANGLE_STRIP);
    this.layer.addChild(this.gather.mesh,this.host.mesh,this.kick.mesh,this.hit.mesh,this.rift,this.body);
    (canvas.interface??canvas.stage).addChild(this.layer);
  }
  hide(){const t=this.token;if(t.destroyed)return;if(t.mesh&&!t.mesh.destroyed)t.mesh.alpha=0;t.alpha=0;}
  views(){return this.warps.filter(w=>w.mesh.visible).map(w=>({backdrop:w.backdrop,at:w.at,layer:this.layer,radius:w.radius,every:w.every}));}
  /** Where it is at t seconds, how large, and how fast it is going. */
  at(t){
    const T=this.time,g=seg(t,0,T.leap),k=seg(t,T.leap,T.land),u=.38*k+.62*k*k*k,i=Math.min(u*64,63.999),n=Math.floor(i),a=this.path[n],b=this.path[n+1],f=i-n;
    const crouch=sm(seg(g,.1,.75))*(1-sm(seg(g,.8,1))),rise=Math.sin(Math.PI*Math.pow(k,.8));
    return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f+crouch*.16*this.radius,dir:a.dir,k,size:(1-.16*crouch)*(1+.62*rise)*(1-.72*sm(seg(k,.72,1))),go:sm(seg(k,0,.22)),heat:Math.max(.5*sm(seg(g,.55,1))*(1-sm(seg(k,.05,.3))),sm(seg(k,.66,.98))),shiver:sm(seg(g,.15,.9))*(1-sm(seg(k,0,.2)))};
  }
  clock(now){return this.start===null?this.skip:Math.max(0,now-this.start)/1000+this.skip;}
  pose(now){
    const t=this.clock(now),T=this.time;
    if(this.calm){const c=this.from;return {x:c.x,y:c.y,r:this.radius,angle:0,alpha:1-sm(seg(t,T.leap,T.land)),face:1};}
    if(t>=T.land||!this.body.visible)return null;
    const q=this.at(t);return {x:q.x,y:q.y,r:this.radius*q.size,angle:0,alpha:1-sm(seg(q.k,.8,1)),face:1-sm(seg(q.k,0,.12))};
  }
  seen(point){
    const t=this.token;if(game.user.isGM)return true;if(t.destroyed||t.document.hidden)return false;
    if(t.isOwner||!canvas.scene?.tokenVision)return true;
    try{return canvas.visibility.testVisibility(point,{tolerance:this.radius,object:t});}catch{return t.visible;}
  }
  tick(now){
    this.start=startOf(this,now);const t=this.clock(now),T=this.time;
    // the last of it: wait for the document to go, but never leave a token hidden for good
    if(t>=T.end&&(this.token.destroyed||t>=T.end+4))return this.end();
    if(this.calm){const a=1-sm(seg(t,T.leap,T.land)),k=this.token;if(!k.destroyed){k.alpha=this.tokenAlpha*a;if(k.mesh&&!k.mesh.destroyed)k.mesh.alpha=this.meshAlpha*a;}return;}
    this.sawFrom??=this.seen(this.from);if(t>T.leap)this.sawTo??=this.seen(this.to);
    const set=(m,o,on)=>{m.visible=!!on;if(on)Object.assign(m.shader.uniforms,o);},a=t-T.land,q=this.at(Math.min(t,T.land)),age=(t-T.leap+.05)/PULSE,hit=(a+.04)/PULSE;
    set(this.gather.mesh,{uPull:sm(seg(t,0,.5))*(1-sm(seg(t,T.leap-.08,T.leap+.12))),uGlow:.28*sm(seg(t,.2,.6))*(1-sm(seg(t,T.leap,T.leap+.15))),uRing:seg(t,.02,T.leap+.1),uTime:t},t<T.leap+.15&&this.sawFrom);
    set(this.kick.mesh,{uAge:age},age>0&&age<1&&this.sawFrom);
    const beat=.62*Math.exp(-Math.pow((a-.42)/.10,2))+.50*Math.exp(-Math.pow((a-.74)/.13,2));              // her heart takes it in: two beats, then dark
    set(this.host.mesh,{uPull:.75*sm(seg(a,-.30,.0))*(1-sm(seg(a,.12,.95))),uGlow:Math.min(1.25,1.25*Math.exp(-Math.max(a,0)*5.5)*sm(seg(a,-.06,.03))+beat),uRing:seg(a,.02,1.0),uTime:t+4},a>-.30&&a<1.12&&this.sawTo);
    set(this.hit.mesh,{uAge:hit},hit>0&&hit<1&&this.sawTo);
    set(this.rift,{uHead:Math.min(1,.38*q.k+.62*q.k*q.k*q.k),uTail:sm(seg(t,T.leap+.26,T.land+.34)),uOpen:sm(seg(t,T.leap+.02,T.leap+.2))*(1-sm(seg(t,T.land+.06,T.land+.4))),uTime:t},t>T.leap&&t<T.land+.42&&this.sawFrom&&this.sawTo);
    set(this.body,{uGo:q.go,uHeat:q.heat,uShiver:q.shiver,uDir:q.dir*q.go,uTime:t,uFade:1-sm(seg(q.k,.93,1))},t<T.land&&this.sawFrom);
    this.body.position.set(q.x,q.y);this.body.scale.set(q.size);this.body.rotation=q.dir*q.go;
    this.hide();
  }
  end(){
    if(this.ended)return;this.ended=true;active.delete(this.id);const t=this.token;
    if(!t.destroyed){t.alpha=this.tokenAlpha;if(t.mesh&&!t.mesh.destroyed)t.mesh.alpha=this.meshAlpha;try{t.renderFlags?.set({refreshState:true});}catch{}}
    if(this.layer){for(const m of [this.rift,this.body,...this.warps.map(w=>w.mesh)])try{m.geometry.dispose();}catch{}this.layer.destroy({children:true});}
    for(const w of this.warps)w.backdrop.destroy();this.art?.texture.destroy(true);this.finish();
  }
}

/** Tell every open hole where the others are. */
function neighbours(){
  const still=(canvas.tokens?.placeables??[]).filter(t=>t.visible&&!active.has(t.id));
  const open=[];for(const j of active.values())if(j instanceof Jump&&!j.ended)for(const [m,at] of [[j.out,j.from],[j.in_,j.to]])if(m.visible)open.push({m,at,r:j.radius});
  for(const a of open){
    const list=a.m.shader.uniforms.uOther.fill(0),far=b=>Math.hypot(b.at.x-a.at.x,b.at.y-a.at.y);
    open.filter(b=>b!==a&&far(b)>1&&far(b)<(a.r+b.r)*REACH).sort((b,c)=>far(b)-far(c)).slice(0,6).forEach((b,i)=>list.set([(b.at.x-a.at.x)/a.r,(b.at.y-a.at.y)/a.r,b.r/a.r,clamp(b.m.shader.uniforms.uMass*4)],i*4));
    const keep=a.m.shader.uniforms.uKeep.fill(0);
    still.map(t=>({x:(t.center.x-a.at.x)/a.r,y:(t.center.y-a.at.y)/a.r,w:t.w/2/a.r,h:t.h/2/a.r})).filter(t=>Math.hypot(t.x,t.y)<REACH+Math.max(t.w,t.h)&&(Math.abs(t.x)>t.w||Math.abs(t.y)>t.h))
      .sort((b,c)=>Math.hypot(b.x,b.y)-Math.hypot(c.x,c.y)).slice(0,8).forEach((t,i)=>keep.set([t.x,t.y+13/a.r,t.w+.05,t.h+13/a.r],i*4));   // 26 px below it: the name
  }
}
function tick(){
  const now=performance.now();
  for(const j of [...active.values()])try{j.tick(now);}catch(e){console.error("Star Passage |",e);j.end();}
  neighbours();
  photograph(now);
  if(!active.size&&ticking){canvas.app.ticker.remove(tick);ticking=false;}
}

/** For people who ask for less motion or flashing: a short fade out and in, timed so that the real move falls between the two. */
class Fade{
  constructor(token,from,to,via=[]){
    this.token=token;this.id=token.id;this.meshAlpha=token.mesh?.alpha??1;this.tokenAlpha=token.alpha??1;this.start=null;
    this.moveAt=timeline(lengths([from,...via,to]).map(L=>L/Math.max(token.w,token.h))).moveAt;this.done=new Promise(r=>{this.finish=r;});
  }
  tick(now){
    if(this.token.destroyed)return this.end();
    this.start=startOf(this,now);const s=(now-this.start)/1000-this.moveAt;if(s>=.65)return this.end();
    this.show(Math.max(1-seg(s,-.40,-.05),seg(s,.30,.65)));
  }
  clock(now){return this.start===null?0:Math.max(0,now-this.start)/1000;}
  pose(){const t=this.token,c=t.center;return {x:c.x,y:c.y,r:Math.max(t.w,t.h)/2,angle:0,alpha:this.shown??1,face:1};}
  show(a){this.shown=a;const t=this.token;if(t.destroyed)return;t.alpha=this.tokenAlpha*a;if(t.mesh&&!t.mesh.destroyed)t.mesh.alpha=this.meshAlpha*a;}
  end(){if(this.ended)return;this.ended=true;active.delete(this.id);this.show(1);this.finish();}
}

/* ---------------------------------------------------------- D. public functions --------------------------------------------------------------- */

function level(){
  let q=config.level;
  if(!q&&config.moduleId)try{q=game.settings.get(config.moduleId,"starPassageQuality");}catch{}
  q??=config.quality;
  let calm=false;try{calm=!!game.settings.get("core","photosensitiveMode");}catch{}
  if(calm||globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return q==="off"?"off":"fade";
  return q;
}
const centreOf=(token,x,y)=>({x:x+token.w/2,y:y+token.h/2});
const lengths=route=>route.slice(1).map((p,i)=>Math.hypot(p.x-route[i].x,p.y-route[i].y));
const stops=via=>Array.isArray(via)?via.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)).slice(0,MAX_STOPS).map(({x,y})=>({x,y})):[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));

/** Call once, in your "init" hook.
 *  moduleId   your module's id: used for the socket channel and for one per-player setting
 *  setting    false: do not add the setting (then pass `quality`: "high", "medium", "low", "fade" or "off") */
export function initStarPassage({moduleId,setting=true,quality="high"}={}){
  if(!moduleId)throw new Error("Star Passage | initStarPassage needs a moduleId");
  config={moduleId,quality,level:setting?null:quality};
  if(setting)game.settings.register(moduleId,"starPassageQuality",{name:"Star Passage animation",hint:"How much detail the teleport animation is drawn with on this computer.",scope:"client",config:true,type:String,default:quality,
    choices:{high:"High",medium:"Medium",low:"Low",fade:"Simple fade",off:"Off"}});
  Hooks.once("ready",()=>game.socket.on(`module.${moduleId}`,data=>{if(data?.type==="starPassage")receive(data);}));
  Hooks.on("canvasTearDown",stopAll);
  // build the shaders while nobody is waiting, so that the first teleport does not stutter
  Hooks.on("canvasReady",()=>setTimeout(warmUp,1500));
}
function warmUp(){
  const q=level();if(!QUALITY[q]||!canvas?.ready||warmUp.done===q)return;warmUp.done=q;
  try{const p=programsFor(q),box=new PIXI.Container(),target=PIXI.RenderTexture.create({width:4,height:4}),tex=PIXI.Texture.EMPTY;
    for(const prog of [p.hole,p.rift,p.pulse,p.dive,p.sink]){const m=mesh(prog,{...colours(),uTok:tex,uMap:tex,uTokScale:[1,1],uMapO:[0,0],uMapS:[0,0],uOther:new Float32Array(24),uKeep:new Float32Array(32)},[0,0,4,0,0,4,4,4],[9,9,9,9,9,9,9,9],PIXI.DRAW_MODES.TRIANGLE_STRIP);m.visible=true;box.addChild(m);}
    canvas.app.renderer.render(box,{renderTexture:target,clear:true});box.destroy({children:true});target.destroy(true);
  }catch(e){console.warn("Star Passage |",e);}
}
function receive(data){
  if(!canvas?.ready||data.sceneId!==canvas.scene?.id||!Array.isArray(data.jumps))return;
  if(data.cancel){for(const j of data.jumps.slice(0,20))active.get(j?.id)?.end();return;}
  const jumps=[];for(const j of data.jumps.slice(0,20)){const token=canvas.tokens.get(j?.id);if(token&&Number.isFinite(j.x)&&Number.isFinite(j.y))jumps.push({token,x:j.x,y:j.y,via:j.via,seed:+j.seed||0});}
  play(jumps);
}

/** Only the animation, only on this screen, moving nothing. Resolves when it has finished.
 *  jumps: [{token, x, y, via}], where token is a Token on the canvas and x, y its new top-left corner.
 *  via, optional: [{x, y}], corners it passes on the way. Space pulses there, but the token does not appear */
export async function play(jumps){
  const q=level();if(q==="off"||!canvas?.ready)return;
  const runs=[];
  for(const {token,x,y,via,seed=0} of jumps){
    if(!token||token.destroyed||!Number.isFinite(x)||!Number.isFinite(y))continue;
    active.get(token.id)?.end();
    try{const a={x:token.center.x,y:token.center.y},b=centreOf(token,x,y),mid=stops(via).map(p=>centreOf(token,p.x,p.y));
      const j=q==="fade"||!mid.length&&Math.hypot(b.x-a.x,b.y-a.y)<token.w*.5?new Fade(token,a,b,mid):new Jump(token,a,b,{seed,quality:q,via:mid});active.set(token.id,j);runs.push(j.done);}
    catch(e){console.error("Star Passage |",e);}
  }
  if(runs.length&&!ticking){ticking=true;canvas.app.ticker.add(tick,undefined,PIXI.UPDATE_PRIORITY.LOW+1);tick();}
  await Promise.all(runs);
}

/** Only this screen: `token` leaps up and dives into `host`. It stays hidden afterwards; delete its document once homeline().fall has passed.
 *  elapsed: seconds since it began, for someone who joins late. */
export async function goHome(token,host,elapsed=0){
  const q=level();if(q==="off"||!canvas?.ready||!token||token.destroyed||!host||host.destroyed)return;
  active.get(token.id)?.end();
  try{const j=new Home(token,host,{quality:q,skip:Math.max(0,elapsed)});active.set(token.id,j);
    if(!ticking){ticking=true;canvas.app.ticker.add(tick,undefined,PIXI.UPDATE_PRIORITY.LOW+1);}
    tick();await j.done;}
  catch(e){console.error("Star Passage |",e);}
}

/** The whole teleport: plays on every connected player's screen and moves the tokens while nobody can see them.
 *  jumps      [{token, x, y}], one or several at once
 *  move       optional async (jumps) => {...}: do the move yourself, for example through your own GM relay when the user does not
 *             own the token. It is called at the right moment. Without it, the tokens are moved here and the user must own them
 *  Resolves when the animation has finished; throws if the move was not possible. */
export async function teleport(jumps,{move=null}={}){
  jumps=(Array.isArray(jumps)?jumps:[jumps]).map(j=>({...j,token:j.token?.object??j.token,via:stops(j.via),seed:Math.floor(Math.random()*40)}));
  if(!jumps.length)return;
  for(const j of jumps){
    if(!j.token?.document||!Number.isFinite(j.x)||!Number.isFinite(j.y))throw new Error("Star Passage | each jump needs {token, x, y}");
    if(!move&&!j.token.document.canUserModify(game.user,"update"))throw new Error(`Star Passage | ${game.user.name} may not move ${j.token.document.name}: pass a move function`);
  }
  const sceneId=canvas.scene.id,tell=(extra={})=>{if(config.moduleId)game.socket.emit(`module.${config.moduleId}`,{type:"starPassage",sceneId,jumps:jumps.map(j=>({id:j.token.id,x:j.x,y:j.y,seed:j.seed,...(j.via.length?{via:j.via}:{})})),...extra});};
  tell();
  const shown=play(jumps);
  // the moment comes from the timing itself, not from this screen's animation, so it is the same with the animation turned off
  const at=Math.max(...jumps.map(j=>{const b=centreOf(j.token,j.x,j.y);return timeline(lengths([j.token.center,...j.via.map(p=>centreOf(j.token,p.x,p.y)),b]).map(L=>L/Math.max(j.token.w,j.token.h))).moveAt;}));
  await wait(at*1000);
  try{if(move)await move(jumps);else await Promise.all(jumps.map(moveToken));}
  catch(e){for(const j of jumps)active.get(j.token.id)?.end();tell({cancel:true});throw e;}
  await shown;
}
async function moveToken({token,x,y}){
  const doc=token.document;
  if(typeof doc.move==="function"){await doc.move([{x,y,action:"displace"}],{animate:false,method:"api",showRuler:false,pan:false,constrainOptions:{ignoreWalls:true,ignoreCost:true}});
    if(Math.abs(doc.x-x)<1&&Math.abs(doc.y-y)<1)return;}
  await doc.update({x,y},{animate:false,teleport:true});
}
export function isPlaying(tokenId){return active.has(tokenId);}
/** Where a travelling token is drawn right now: {x, y, r, angle, alpha, face}, on the scene. null: nowhere to be seen. */
export function poseOf(tokenId){return active.get(tokenId)?.pose(performance.now())??null;}
/** The second its animation is at on this screen, and how many stops it shows. null: it is not playing here. For sound that must keep time. */
export function clockOf(tokenId){const j=active.get(tokenId);return j?{t:j.clock(performance.now()),stops:j.pulses?.length??0}:null;}
export function stopAll(){for(const j of [...active.values()])j.end();}
