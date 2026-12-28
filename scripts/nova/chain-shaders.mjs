// How Astral Chains looks: every shader it is drawn with. One unit is one square of the grid, y down, measured from
// where the creature stands. chain-stage.mjs runs them. The palette (pal) and the kind of crack (KIND) come from chain-look.mjs.
/** detail 2: everything, 1: fewer trimmings, 0: the plain shapes. kind 0: sharp tears, 1: shattered floor, 2: both. */
const HEAD=(detail,kind)=>`#version 300 es
precision highp float;precision highp int;
#define DETAIL ${detail}
#define KIND ${kind}
#define OCT ${detail>1?4:detail+2}
#define NEAR ${detail>1?2:1}
uniform float uT;
#define sat(x) clamp(x,0.,1.)
uniform vec3 pal[7];
#define VOID pal[0]
#define EDGE pal[1]
#define ARM pal[2]
#define HEART pal[3]
#define CORE pal[4]
#define CREAM pal[5]
#define TINT pal[6]
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float lin(float x,float s){float i=floor(x),f=fract(x);return mix(h1(vec2(i,s)),h1(vec2(i+1.,s)),f);}
float brk(float d,float s){return lin(d*2.1,s)*.60+lin(d*5.9+.5,s+5.)*.28+lin(d*14.,s+9.)*.12;}
float st(float e,float x,float w){return smoothstep(e-w,e+w,x);}
// flat steps of the teleport's colours: h 0 at the hot edge, 1 at the cold one
vec3 ramp(float h){vec3 c=CREAM;c=mix(c,CORE,st(.16,h,.012));c=mix(c,HEART,st(.34,h,.012));c=mix(c,ARM,st(.60,h,.012));c=mix(c,EDGE*.75,st(.84,h,.012));return c;}
`;
const VERT=body=>`#version 300 es
precision highp float;
uniform mat3 projectionMatrix,translationMatrix;in vec2 aVertexPosition;out vec2 g;${body}`;
const PUT="gl_Position=vec4((projectionMatrix*translationMatrix*vec3(g,1.)).xy,0.,1.);";
/** A plain rectangle: uBox is its corner and its size. */
export const QUAD=VERT(`uniform vec4 uBox;void main(){g=uBox.xy+(aVertexPosition*.5+.5)*uBox.zw;${PUT}}`);
/** One instance: a link, or a stroke of light, with its place, turn and size. uSlip moves all of them a little. */
export const MANY=VERT(`uniform vec2 uSlip;in vec4 a,b,e;out vec2 l;flat out vec4 A,Bv,Ev;void main(){A=a;Bv=b;Ev=e;vec2 q=aVertexPosition*vec2(b.x+b.y+b.z+.42,b.y+b.z+.42);l=q;float c=cos(a.z),s=sin(a.z);g=a.xy+uSlip+mat2(c,s,-s,c)*q*a.w;${PUT}}`);
// a: x y turn scale | b: half its straight part, radius, half its thickness, half (+1 upper, -1 lower, 0 both) | e: heat, seed, alpha, 1 in the shade
const LINK=`in vec2 l;in vec2 g;flat in vec4 A,Bv,Ev;out vec4 o;
float sdf(vec2 q){return length(vec2(max(abs(q.x)-Bv.x,0.),q.y))-Bv.y;}
float along(vec2 q){float a=Bv.x,R=Bv.y,P=3.14159*R;if(q.x>a)return a+R*(1.5708+atan(q.y,q.x-a));if(q.x<-a)return 3.*a+P+R*(1.5708+atan(-q.y,-q.x-a));return q.y<0.?q.x:2.*a+P-q.x;}
`;
/** How each link bends the floor round it, added up into a texture of offsets. */
export const warp=()=>HEAD(0,0)+LINK+`void main(){float d=sdf(l),e=.02;vec2 n=normalize(vec2(sdf(l+vec2(e,0.))-sdf(l-vec2(e,0.)),sdf(l+vec2(0.,e))-sdf(l-vec2(0.,e)))+1e-5);float x=d/.17,f=x*exp(-x*x*.75);n=rot(A.z)*n;float k=.44*(1.+1.2*Ev.x)*Ev.z;o=vec4(n*f*k*.5,exp(-x*x*.55)*.5*Ev.z,0.);}`;
// A ring of space itself. You see through it, into a drift of nebula and stars; only its edges are bright.
const SPACE=()=>HEAD(1,0)+LINK+`void main(){if(Bv.w!=0.&&l.y*Bv.w>0.)discard;
 float th=Bv.z,d=sdf(l),r=d/th,ar=fwidth(d)/th,ht=Ev.x,sd=Ev.y,s=along(l)/(4.*Bv.x+6.2832*Bv.y);
 float wob=1.+.10*(vn(vec2(s*9.-uT*1.1,sd*7.))-.5)+.10*ht,in_=1.-st(wob,abs(r),ar*.7);
 vec2 p=g/A.w;float n=fbm(p*1.3+vec2(uT*.16,sd-uT*.09)),n2=vn(p*2.6-vec2(uT*.3,sd*3.));   // the nebula lies still in the world, so the chain slides across it
 vec3 c=mix(VOID*1.5,EDGE*.75,st(.34,n,.05));c=mix(c,ARM*.95,st(.47,n,.05));c=mix(c,HEART,st(.60,n+.08*n2,.05));
 float al=.30+.20*st(.34,n,.05)+.12*st(.60,n,.05);
 vec2 k=p*7.,ki=floor(k),kf=fract(k)-.5-(h2(ki)-.5)*.5;float tw=.6+.4*sin(uT*4.+h1(ki)*40.),star=step(h1(ki+3.),.30)*(1.-smoothstep(.10,.26,length(kf)))*tw;c=mix(c,CREAM,star);al=max(al,star);
 float up=.5+.5*sign(-l.y*cos(A.z)-l.x*sin(A.z)),w=max(.20,ar*1.1),e=st(wob-w,abs(r),ar*.6)*in_;                    // a thin edge, brighter on the side of the light
 vec3 ec=mix(mix(ARM,HEART,.35+.65*r*.5),mix(CORE,CREAM,.4),up*.75);c=mix(c,ec,e);al=mix(al,.72+.22*up,e);
 float run=st(.80,vn(vec2(s*7.-uT*(1.+1.5*ht),sd*5.)),.06)*(1.-e)*(1.-st(.30,abs(r),.12));c=mix(c,CREAM,run*.8);al=max(al,run*.75);     // light running through it
 c=mix(c,mix(HEART,CORE,.5),ht*.45);al=min(1.,al+ht*.22);al*=in_;
 float gl=exp(-max(abs(r)-wob,0.)*1.7)*(1.-in_)*(.26+.35*ht)*(r<0.?.45:1.);
 o=vec4(c*al+mix(ARM,HEART,ht)*gl,al+gl*.25)*Ev.z;o.rgb*=1.-.40*Ev.w;}`;
// A ring of falling light round a dark hole.
const LIGHT=()=>HEAD(2,0)+LINK+`void main(){if(Bv.w!=0.&&l.y*Bv.w>0.)discard;float th=Bv.z,d=sdf(l),r=d/th,s=along(l),aa=fwidth(d)*.8,L=4.*Bv.x+6.2832*Bv.y,ht=Ev.x,sd=Ev.y;vec3 c;float al;
  float fl=uT*(1.5+2.*ht),u=s/L;float n1=vn(vec2(u*6.-fl*.8,r*2.6+sd*9.)),n2=vn(vec2(u*14.-fl*1.6,r*6.+sd*5.)),n3=vn(vec2(u*9.-fl*2.2,r*13.+sd));float x=(r+1.)*.5;// 0 inner, 1 outer
  float fray=1.05+.55*(n1-.5)+.75*(n2-.45)*x;float body=st(-1.,r,aa/th)*(1.-st(fray,r,aa/th*1.3));float h=x*.95+.34*(n1-.5)+.22*(n2-.5)-.30*ht;c=ramp(h);float gap=st(.60,n3+.12*n2,.03)*st(.12,x,.05);c=mix(c,VOID,gap*.85);
  c*=.80+.35*step(0.,-l.y*cos(A.z)-l.x*sin(A.z));al=body;float hole=(1.-st(-1.,r,.02))*(Ev.w>.5?.5:.16);c=mix(VOID*.6,c,body);al=max(al,hole);float out_=exp(-max(r-fray,0.)*1.9)*(1.-body)*(1.-hole)*.45*step(-1.,r);c=mix(c,ARM*.55,step(al,.01));al=max(al,0.);o=vec4(c*al+mix(ARM,HEART,ht)*out_*.55,al+out_*.35)*Ev.z;o.rgb*=1.-.45*Ev.w;}`;
// A ring of metal, shaded in flat steps as in a drawing, with light in its veins.
const METAL=()=>HEAD(1,0)+LINK+`void main(){if(Bv.w!=0.&&l.y*Bv.w>0.)discard;
 float th=Bv.z,d=sdf(l),r=d/th,ar=fwidth(d)/th,ht=Ev.x,sd=Ev.y,in_=1.-st(1.12,abs(r),ar*.7);vec2 e=vec2(.01,0.);
 vec2 dir=normalize(vec2(sdf(l+e.xy)-sdf(l-e.xy),sdf(l+e.yx)-sdf(l-e.yx))+1e-5);float q=clamp(r,-1.,1.);vec3 n=vec3(rot(A.z)*dir*q,sqrt(max(0.,1.-q*q)));
 float li=dot(n,normalize(vec3(-.45,-.62,.62))),sp=dot(n,normalize(vec3(-.30,-.46,.84))),bk=dot(n,normalize(vec3(.62,.60,.35)));
 vec3 base=mix(vec3(.68,.66,.86),TINT,.42)*1.12,c=mix(VOID*2.+ARM*.16,base*.46+ARM*.06,st(.12,li,.03));c=mix(c,base*.80,st(.42,li,.03));c=mix(c,mix(base,CREAM,.45),st(.72,li,.03));
 c=mix(c,mix(ARM,EDGE,.4)*.85,st(.62,bk,.05)*.75);c=mix(c,vec3(1.),st(.965,sp,.012));                     // light from the crack behind, and one hard glint
 float v=vn(l*5.+sd*3.),ve=(1.-st(.035+.05*ht,abs(v-.5),.02))*st(-.1,li,.2);c=mix(c,mix(HEART,CREAM,ht*.7),ve*(.25+.75*ht)*(.7+.3*sin(uT*3.+sd)));c=mix(c,mix(HEART,CORE,ht),ht*.38);
 c=mix(c,VOID,st(.93,abs(r),ar*.7));                                                                          // drawn round in ink
 float gl=exp(-max(abs(r)-1.12,0.)*2.2)*(1.-in_)*(.12+.40*ht);o=vec4(c*in_+mix(ARM,HEART,ht)*gl,in_+gl*.25)*Ev.z;o.rgb*=1.-.42*Ev.w;}`;
/** A link. style 0: space itself, 1: light, 2: metal. */
export const body=style=>[SPACE,LIGHT,METAL][style]();
/** The shadow the links lay on the creature, and nowhere else. uTok: its middle, its radius, how dark. */
export const shade=()=>HEAD(0,0)+LINK+`uniform vec4 uTok;void main(){float d=sdf(l)-Bv.z;o=vec4(0.,0.,0.,uTok.w*(1.-smoothstep(-.02,.055,d))*Ev.z*step(.3,Ev.z)*smoothstep(uTok.z,uTok.z*.94,length(g-uTok.xy)));}`;
/** Strokes and points of light. b: length,_,width | e: kind, tone, alpha */
export const spark=()=>HEAD(0,0)+LINK+`void main(){vec2 q=l/vec2(Bv.x+Bv.y+Bv.z,Bv.z);float m;if(Ev.x<.5){float u=q.x*.5+.5;m=(1.-st(pow(sat(u),1.6)*.9*step(u,1.),abs(q.y),.12))*step(0.,u)*step(u,1.);}else{vec2 k=abs(l)/Bv.x;m=1.-st(1.,sqrt(k.x)+sqrt(k.y),.05);}vec3 c=ramp(Ev.y);o=vec4(c*m,m)*Ev.z;}`;
// rA: a crack's middle and direction | rB: length, how far open, seed, flash | wl: wells (z<0: radius) and waves (z>0: where the ring is), w strength
// T: the creature, and how much light swirls round it | uBody: pictures that light must not cover | uKeep: cracks of others, their middle, direction and half their length
/** The floor: bent, broken open, and lit. With uGlow it draws the cracks alone, for dark places. */
export const floor=(detail,kind)=>HEAD(detail,kind)+`in vec2 g;out vec4 o;uniform sampler2D uF,uW;uniform vec2 uFull;uniform vec4 uRect,uBox,uPane,uHole,rA[4],rB[4],wl[8],T,uBody[12],uKeep[20];uniform float uDim,uGlow,uHasFloor,uRS,uS,uBusy,uFlare;
// broken floor: nearest plate, distance to its border
vec4 plate(vec2 p){vec2 n=floor(p),f=fract(p),mg=vec2(0.),mr=vec2(0.);float md=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 b=vec2(i,j),q=b+h2(n+b)*.9+.05-f;float d=dot(q,q);if(d<md){md=d;mr=q;mg=b;}}md=9.;for(int j=-NEAR;j<=NEAR;j++)for(int i=-NEAR;i<=NEAR;i++){vec2 b=mg+vec2(i,j),q=b+h2(n+b)*.9+.05-f;if(dot(mr-q,mr-q)>1e-4)md=min(md,dot(.5*(mr+q),normalize(q-mr)));}return vec4(n+mg,md,0.);}
float ang(float d,float s){return lin(d*1.9,s)*.74+lin(d*4.6+.4,s+6.)*.26;}
// the floor as it stood a moment ago, w in squares: read at the screen's own pixels, so what is not bent stays exactly as it was
vec2 PP;
vec3 floor_(vec2 w){return textureLod(uF,clamp(gl_FragCoord.xy+(w-g)*PP,uRect.xy+.5,uRect.zw-.5)/uFull,0.).rgb;}
// 1 where the floor is free, 0 on a crack that belongs to somebody else
float free_(vec2 w){float f=1.;for(int i=0;i<20;i++){vec4 q=uKeep[i];if(q.w<=0.)break;vec2 e=w-q.xy;float c=cos(q.z),s=sin(q.z);f*=smoothstep(.22*uS,.95*uS,length(vec2(max(abs(dot(e,vec2(c,s)))-q.w,0.),dot(e,vec2(-s,c)))));}return f;}
void main(){PP=vec2(1./dFdx(g.x),1./dFdy(g.y));vec2 bq=(g-uBox.xy)/uBox.zw;float win=smoothstep(1.,.72,max(abs(bq.x*2.-1.),abs(bq.y*2.-1.)));vec4 W=textureLod(uW,bq,0.);vec2 off=W.xy;float sh=1.-.42*min(W.z,1.);vec3 lit=vec3(0.),ov=vec3(0.);float oa=0.;vec4 v=vec4(0.);bool gotv=false;float ps=2.7/mix(1.,uS,.75);
 for(int i=0;i<8;i++){vec4 q=wl[i];if(q.w==0.)continue;vec2 d=g-q.xy;float r=length(d)+1e-4;if(q.z>0.){float z=(r-q.z)/(.20+q.z*.09),a=exp(-z*z)*q.w;off+=d/r*a*sin(z*2.3+1.);sh*=1.+a*z*1.3;}else{float R=-q.z,x=r/R,k=q.w*exp(-x*x*.75);off+=(rot(k*1.9)*(d*(1.+k*1.25))-d);sh*=1.-.40*min(1.,abs(q.w))*exp(-x*x*1.6);}}
 for(int i=0;i<4;i++){vec4 a=rA[i],b=rB[i];if(b.y<=.004)continue;vec2 e=g-a.xy;vec2 q=vec2(dot(e,a.zw),dot(e,vec2(-a.w,a.z)));if(length(vec2(max(abs(q.x)-b.x*.5,0.),q.y))>1.6*uS)continue;float len=b.x,op=b.y,sd=b.z,fl=b.w,x=q.x/len+.5,bow=.16*len*(4.*(x-.5)*(x-.5)-1.)*.25;float Y=q.y-bow;float X=clamp(x,0.,1.),body=pow(sin(3.14159*X),.75),d=q.x+7.;
  const bool sh_=KIND==1,pl_=KIND>0;float half_=(sh_?.50:.44)*op*body,mid=((sh_?ang(d,sd):brk(d,sd))-.5)*(sh_?.62:.40)*body*min(1.,op*2.),up=half_*(.12+1.15*pow(sh_?ang(d,sd+21.):brk(d,sd+21.),1.6)),dn=half_*(.12+1.15*pow(sh_?ang(d,sd+43.):brk(d,sd+43.),1.6)),y=Y-mid,ed=(y>0.?up-y:dn+y);float inx=step(0.,x)*step(x,1.);
  float nr=exp(-Y*Y*5./(uS*uS))*smoothstep(-.25,.15,x)*smoothstep(1.25,.85,x);off-=vec2(-a.w,a.z)*Y/(abs(Y)+.10*uS)*nr*.42*uS*op;off+=a.zw*sin(Y*6./uS+uT*1.4)*nr*.20*uS*op;sh*=1.-.50*nr*min(1.,op);
  float in_=st(0.,ed,.007)*inx*step(.012,half_);
  if(pl_&&in_<1.&&length(vec2(max(abs(q.x)-len*.42,0.),q.y))<1.35*uS){// the floor round it is shattered into plates that have slipped
   if(!gotv){v=plate(g*ps);gotv=true;}vec2 pc=(v.xy+h2(v.xy)*.9+.05)/ps-a.xy;vec2 pq=vec2(dot(pc,a.zw),dot(pc,vec2(-a.w,a.z)));float pd=length(vec2(max(abs(pq.x)-len*.42,0.),max(abs(pq.y)-.12,0.))),rch=(.34+.55*h1(v.xy+3.))*uS*min(1.,op*1.4)*mix(.66,1.,uBusy),on=step(pd,rch);
   if(on>0.){vec2 j=h2(v.xy+9.)-.5;off+=(j*.16+normalize(pc+1e-4)*.05)*uS*op;sh*=.80+.42*h1(v.xy+5.);float w=.020*sqrt(uS)*(1.-.55*pd/rch),bd=v.z/ps,k=1.-st(w,bd,.005);float hot=1.-st(.40,pd/rch+.5*(vn(g*3.+uT*.5)-.5),.12);vec3 lc=mix(VOID*1.2,mix(ARM,CREAM,.45),(1.-st(w*.55,bd,.004))*hot);ov=mix(ov,lc,k*(1.-oa));oa=max(oa,k);lit+=ARM*exp(-bd*26.)*.30*hot;float hi=(1.-st(w+.016,bd,.004))*(1.-k)*step(0.,j.x);lit+=ARM*.10*hi;}}
  if(in_>0.&&sh_){// a deep nebula, seen through a hole with thickness
   vec2 pq=g*.95+vec2(sd,uT*.03);float n=fbm(pq*1.5+fbm(pq*2.)*.9),n2=fbm(pq*1.1+21.);vec3 c=VOID*1.2;c=mix(c,ARM*.30,st(.36,n,.02));vec3 hu=mix(EDGE,HEART,st(.50,n2,.06));c=mix(c,mix(ARM*.55,hu*.55,.5),st(.46,n,.02));c=mix(c,hu*.85,st(.56,n,.02));c=mix(c,mix(hu,CREAM,.45),st(.67,n,.02));
   for(int k=0;k<2;k++){float z=5.+5.*float(k);vec2 s=(g-a.xy*.12*float(k))*z,si=floor(s),sf=fract(s)-.5-(h2(si)-.5)*.6;vec2 q4=abs(sf);float big=step(h1(si+7.),.18);float tw=.7+.3*sin(uT*3.+h1(si)*30.);c=mix(c,CREAM,step(h1(si+2.),.34)*max(1.-st(.055*tw,length(sf),.03),big*(1.-st(.40*tw,sqrt(q4.x)+sqrt(q4.y),.06))));}
   float wall=y>0.?up-y:9.;c=mix(c,mix(VOID,ARM,.30+.25*step(.5,fract(d*3.1+sd))),1.-st(.085*min(1.,half_*4.),wall,.006));
   c=mix(c,CREAM,1.-st(.015,ed,.006));c=mix(c,mix(ARM,CREAM,.35),(1.-st(.032,ed,.006))*st(.015,ed,.006));c=mix(c,mix(HEART,CREAM,st(.55,fl,.15)),st(.25,fl,.2));ov=mix(ov,c,in_);oa=max(oa,in_);}
  else if(in_>0.){vec3 c=VOID*1.1;vec2 pq=g*1.4+vec2(sd,0.);float n=fbm(vec2(d*.8-uT*.35,Y*2.6+sd));c=mix(c,EDGE*.24,st(.46,n,.012));c=mix(c,ARM*.46,st(.545,n,.012));c=mix(c,ARM*.8,st(.625,n,.012));c=mix(c,HEART*.85,st(.70,n,.012));
   for(int k=0;k<3;k++){float fk=float(k);vec2 z=vec2((d*(y>0.?1.:1.)-uT*(1.2+1.1*fk))/(1.0+.5*fk),(Y+fk*.03)/(.055+.03*fk));z.x+=h1(vec2(floor(z.y),fk+sd));vec2 ii=floor(z),f=fract(z);float s=step(h1(ii+fk*17.),.34)*(1.-st(.30*f.x,abs(f.y-.5),.06))*step(f.x,.97);c=mix(c,mix(CREAM,mix(EDGE,HEART,h1(ii+4.)),.5),s*.95);}
   vec2 si=floor(g*7.);vec2 sf=fract(g*7.)-.5-(h2(si)-.5)*.6;c=mix(c,CREAM,step(h1(si+2.),.25)*(1.-st(.07,length(sf),.03)));
   c=mix(c,mix(CREAM,CORE,.3),1.-st(.016,ed,.006));c=mix(c,HEART,(1.-st(.040+.02*vn(vec2(d*6.-uT*2.,sd)),ed,.006))*st(.016,ed,.006));c=mix(c,mix(HEART,CREAM,st(.55,fl,.15)),st(.25,fl,.2));ov=mix(ov,c,in_);oa=max(oa,in_);}
  else{float o_=max(-ed,0.)+max(0.,abs(x-.5)-.5)*len;lit+=((sh_?mix(ARM,CREAM,.25):HEART)*exp(-o_*24./uS)*.75+ARM*exp(-o_*6./uS)*.34)*min(1.,op*2.)*(1.+2.*fl);
   if(abs(y)<.92*uS)for(int k=0;k<9;k++){float fk=float(k),x0=(fk+.3+.5*h1(vec2(fk,sd)))/9.*len+7.-len*.5,sg=h1(vec2(fk,sd+2.))>.5?1.:-1.,t1=abs(y)*step(0.,y*sg),ln=(.28+.62*h1(vec2(fk,sd+4.)))*uS*min(1.,op*1.3);if(t1<=0.||t1>ln)continue;float lx=x0-t1*(.9*h1(vec2(fk,8.+sd))-.35)+(lin(t1*9.,fk+sd)-.5)*.17*smoothstep(0.,.12,t1);float w=.017*(1.-t1/ln),k_=1.-st(w,abs(d-lx),.006);vec3 cc=mix(VOID,mix(HEART,CREAM,.35),st(.0,w-abs(d-lx)-.006,.003)*(1.-t1/ln));ov=mix(ov,cc,k_*(1.-oa));oa=max(oa,k_);}
   if(pl_&&uBusy>.02)for(int k=0;k<5;k++){// lightning creeping out along the fractures, while something happens
    float fk=float(k),s2=sd+fk*3.7,an=(h1(vec2(fk,s2))-.5)*2.2+(k<3?0.:3.14159),x0=(k<3?.5:-.5)*len*(.55+.45*h1(vec2(fk,sd+1.)));vec2 b0=vec2(x0,0.);vec2 r_=rot(-an)*(q-b0);float ln=(.75+.75*h1(vec2(fk,sd+6.)))*uS*min(1.,op*1.2),u=r_.x/ln;if(u<=0.||u>1.||abs(r_.y)>.75)continue;float beat=floor(uT*5.+fk*1.7),jig=(lin(r_.x*5.,s2)-.5)*.42+(lin(r_.x*15.,s2+beat)-.5)*.10,dd=abs(r_.y-jig*smoothstep(0.,.15,u)),on=(.35+.65*step(.45,h1(vec2(beat,s2))))*uBusy;
    float w=.012*(1.-u)*on+.003,m=1.-st(w,dd,.004);float br=1.;float fu=u-.45;if(fu>0.){float d2=abs(r_.y-jig-fu*ln*(h1(vec2(fk,s2+2.))>.5?.75:-.75)-(lin(r_.x*12.,s2+4.)-.5)*.10);m=max(m,1.-st(.007*(1.-u)+.002,d2,.004));}m*=min(1.,uBusy*2.);lit+=ARM*exp(-dd*22.)*.45*(1.-u)*on;ov=mix(ov,mix(ARM,CREAM,.35+.6*on),m*(1.-oa));oa=max(oa,m*on);}}}
 if(uPane.z>0.){// the whole place cracks like glass, from the middle outwards
  float R=length(g-T.xy),run=uPane.y-R+.5*(vn(g*1.7)-.5);if(run>0.&&R<uPane.x*1.15){vec4 p=plate(g*1.05+3.);vec2 j=h2(p.xy+5.)-.5;float on=uPane.z*smoothstep(uPane.x*1.1,uPane.x*.7,R)*st(.03,run,.03),hot=exp(-run*2.2),bd=p.z/1.05;off+=j*on*(.10+.26*hot);sh*=1.+on*(j.x+j.y)*(.20+.4*hot);float k=(1.-st(.010+.016*hot,bd,.006))*on;ov=mix(ov,mix(ARM,CREAM,.25+.75*hot),k*(1.-oa));oa=max(oa,k*(.35+.65*hot));lit+=ARM*exp(-bd*16.)*(.10+.7*hot)*on;}}
 if(KIND>0&&DETAIL>0&&uBusy>.02)for(int i=0;i<4;i++){vec4 a=rA[i],b=rB[i];if(b.y<=.004||length(g-a.xy)>b.x*.5+1.4)continue;for(int k=0;k<6;k++){// loose shards of floor, hanging over the break
   float fk=float(k),s=b.z+fk*5.3,side=h1(vec2(s,1.))>.5?1.:-1.;vec2 c0=vec2((h1(vec2(s,2.))-.5)*b.x*1.05,side*(.22+.55*h1(vec2(s,3.)))*uS*min(1.,b.y));c0=a.xy+rot(atan(a.w,a.z))*c0+.05*vec2(sin(uT*.9+s),cos(uT*.7+s*2.));float R=(.055+.075*h1(vec2(s,4.)))*sqrt(uS)*min(1.,b.y)*sqrt(min(1.,uBusy));if(length(g-c0)>R*1.7+.11)continue;
   for(int z=DETAIL>1?0:1;z<2;z++){vec2 p=rot(uT*.25*(h1(vec2(s,5.))-.5)+s)*(g-c0-(z==0?vec2(.05,.09):vec2(0.)));float dd=-9.;for(int m=0;m<5;m++){float an=(float(m)+.7*h1(vec2(s,8.+float(m))))*1.2566;dd=max(dd,dot(p,vec2(cos(an),sin(an)))-R*(.55+.7*h1(vec2(s,20.+float(m)))));}float in2=1.-st(0.,dd,.005);if(z==0){ov*=1.-.45*in2;sh*=1.-.45*in2;}else if(in2>0.){vec3 c=floor_(c0+p*1.0)*(1.1+.5*h1(vec2(s,6.)))+ARM*.10;c=mix(c,mix(ARM,CREAM,.55),st(-.016,dd,.004)*step(p.y+p.x*.4,0.)+.6*st(-.012,dd,.004)*step(0.,p.y+p.x*.4)*.6);ov=mix(ov,c,in2);oa=max(oa,in2);}}}}
 if(uHole.w>.004){// the singularity: three cracks twisted into one, turning; its arms are open space, never a plain disc
  vec2 p=g-uHole.xy;float R=uHole.z,r=length(p)/R+1e-4;if(r<2.3){float lg=log(r+.14),an=atan(p.y,p.x),arm=mix(1.,.5+.5*cos(3.*(an+1.55*lg)-uT*.75),smoothstep(.16,.42,r));vec2 tw=rot(1.55*lg-uT*.25)*p/R;
   float jag=vn(tw*7.+uT*.1)*.6+vn(tw*17.)*.4,F=arm+.7*(1.-smoothstep(.25,.62,r))-smoothstep(.30,1.42,r)*.98-.9*smoothstep(1.15,1.75,r)+(jag-.5)*.30*smoothstep(.3,.6,r),gr=length(vec2(dFdx(F)*PP.x,dFdy(F)*PP.y)),ed=F/max(gr,.35);float in_=st(0.,ed,.008);
   float k=uHole.w*exp(-r*r*.80)*smoothstep(2.3,1.6,r);off+=(rot(-(.80+.4*uFlare)*k)*(p*(1.+.30*k))-p);sh*=1.-.5*min(1.,uHole.w)*exp(-r*r*.7);
   if(in_>0.){float n=fbm(tw*vec2(2.6,2.6)+vec2(3.,uT*.05)),n2=fbm(tw*1.7+11.),q=n+.16*(r-.55)+.10*uFlare;vec3 hu=mix(EDGE,HEART,st(.46,n2,.05)),c=VOID*1.1;q-=.05;c=mix(c,ARM*.34,st(.40,q,.014));c=mix(c,mix(ARM,hu,.4)*.62,st(.49,q,.014));c=mix(c,hu*.9,st(.58,q,.014));c=mix(c,mix(hu,CREAM,.55),st(.67,q,.014));
    for(int k=0;k<2;k++){float z=5.5+5.*float(k);vec2 s=(tw*R)*z,si=floor(s),sf=fract(s)-.5-(h2(si)-.5)*.6;c=mix(c,CREAM,step(h1(si+2.),.30)*(1.-st(.06*(.7+.3*sin(uT*3.+h1(si)*30.)),length(sf),.03)));}
    float si_=.5+.5*cos(an-uT*.5),cr=.25+.05*(vn(tw*5.+uT*.2)-.5)+.016*cos(3.*an+uT*.9);c=mix(c,vec3(.004,.002,.012),1.-st(cr,r,.012));float ph=abs(r-cr-.012);c=mix(c,mix(HEART,CREAM,.75),1.-st((.004+.034*si_*si_)+.02*uFlare,ph,.008));c+=mix(ARM,HEART,.5)*exp(-ph*11.)*(.15+.4*si_+.6*uFlare)*step(cr,r);
    c=mix(c,CREAM,1.-st(.018,ed,.007));c=mix(c,mix(HEART,ARM,.25),(1.-st(.048,ed,.008))*st(.018,ed,.007));c=mix(c,mix(HEART,CREAM,.7),uFlare*.35);ov=mix(ov,c,in_);oa=max(oa,in_);}
   float o_=max(-ed,0.);lit+=(HEART*exp(-o_*16.)*.7+ARM*exp(-o_*4.5)*.30)*min(1.,uHole.w)*smoothstep(2.3,1.5,r)*(1.+1.4*uFlare)*(1.-in_);}}
 lit*=win;
 // cracks of another binding, already drawn here, stay as they are
 float own=win*free_(g);if(uKeep[0].w>0.)off*=free_(g+off)*free_(g+off*.5);
 off*=own;sh=mix(1.,max(sh,.05),own);
 // in the dark: the cracks once more, over the shade, but never over anyone's picture
 if(uGlow>0.){float m=uGlow*win;for(int i=0;i<12;i++){vec4 q=uBody[i];if(q.z>0.)m*=smoothstep(q.z*.94,q.z*1.02,length(g-q.xy));}o=vec4(ov*oa+lit*(1.-oa),oa)*m;return;}
 float dk=uDim*own*smoothstep(5.8,1.2,length(g-T.xy)/uRS);
 if(uHasFloor<.5){float a=1.-(1.-oa)*sh*(1.-.45*dk);o=vec4(ov*oa+lit*(1.-oa),a);return;}
 vec2 ca=off*min(.05,.02/max(length(off),1e-3));vec3 c=vec3(floor_(g+off-ca).r,floor_(g+off).g,floor_(g+off+ca).b);c=mix(c,c*TINT,dk);c=c*sh+lit;
 // strokes of light drawn round and in, as at the teleport
 if(DETAIL>0&&T.z>.01){vec2 p=(g-T.xy)/uRS;float R=length(p);if(R<4.4){float an=atan(p.y,p.x)+1.1*log(R+.1);vec2 sg=vec2(log(R+.02)*3.+uT*1.5,(an+uT*.30)*5.4113),k=floor(sg);k.y=mod(k.y,34.);vec2 j=h2(k+vec2(3.,7.)),f=fract(sg);vec2 ff=(f-.25-.5*j)*vec2(R/3.,R/5.4113);float z=.0085*(.8+.8*j.x),s=exp(-(ff.x*ff.x/(z*z*(6.+48.*min(R*.4,1.5)))+ff.y*ff.y/(z*z)))*step(h1(k+9.),.30)*smoothstep(4.2,2.8,R)*smoothstep(1.1,1.7,R)*smoothstep(0.,.12,min(f.x,1.-f.x));c+=mix(CREAM,mix(EDGE,CORE,step(.5,j.y)),.45)*st(.35,s,.15)*.55*T.z*mix(.30,1.,uBusy)*win;}}
 c=mix(c,ov,oa);o=vec4(c,1.);}`;
