// Astral Chains as three bands of night sky. Each comes out of its own crack, winds once round the creature and is fastened
// with the others by a small black hole. astral-original.mjs decides what happens when; this only draws it:
//   under the token   space sinking in round it, the way from the cracks, and the far side of every band
//   over the token    the near side, and the clasp, in the tokens' own layer; where the scene is dark once more above its lighting. The picture of the token itself is never copied, bent or covered further.
// Lengths in here are half the creature's width, y down, measured from its middle.
import {primaryLayer,frontLayer,still,compile} from "./scene-layers.mjs";
const TAU=Math.PI*2,HUB=.43;
// how each band lies: its tilt, how flat it looks, how wide it is
const LIE=[[.56,.36,.118],[-.56,.36,.118],[.05,.27,.100]].map(([roll,ratio,width])=>{const k=1/Math.hypot(Math.sin(roll),Math.cos(roll)/ratio);return {roll,ratio,width,k};});
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform float uHalf;in vec2 aVertexPosition;out vec2 p;
void main(){p=aVertexPosition*uHalf;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(p,1.)).xy,0.,1.);}`;
const FRAG=`#version 300 es
precision highp float;precision highp int;
in vec2 p;out vec4 o;uniform float uT,uFront,uSink,uFlash,uPit;uniform float uGlow,uPart;uniform vec4 uBody[12];uniform vec2 uPitAt;uniform vec3 uFrom;uniform vec4 uLie[3],uRun[3],uWay[3],uFeel[3],uHub;uniform vec3 uDark,uCold,uMain,uHeart,uLight;
#define TAU 6.2831853
float px;float g(float x){return exp(-x*x);}float sat_(float x){return clamp(x,0.,1.);}
float h1(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
float ns(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
vec2 turn(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x+s*v.y,-s*v.x+c*v.y);}
void cover(vec3 c,float a){a=sat_(a);o=o*(1.-a)+vec4(c*a,a);}
void shine(vec3 c){o.rgb+=c;o.a=max(o.a,sat_(max(c.r,max(c.g,c.b))*.85));}
float dust(vec2 q){vec2 i=floor(q);float h=h1(i);vec2 d=fract(q)-.2-.6*vec2(h,h1(i+15.3));return (.4+.6*(.5+.5*cos(h*66.+uT*3.2)))*exp(-dot(d,d)*(60.+260.*h))*step(.45,h);}
// d: across it, outward | w: half its width | s: along it, from the crack | n: how near this part is | f: strain, heat, tip, seed
void band(float d,float w,float s,float near_,vec4 f,float lead,float in_,float from){
 float on=smoothstep(lead,lead-.10,s)*in_*(from>0.?smoothstep(from-.16,from,s):1.);if(on<.002||abs(d)>w+.34)return;
 w*=mix(1.,.40+.60*smoothstep(0.,.5,lead-s),step(s,lead));                       // it runs out to a point
 float tw=.5+.5*sin(s*2.1+f.w*2.+uT*.45);d+=(ns(vec2(s*7.,uT*21.))-.5)*.05*f.x;w*=(.86+.18*tw)*(1.-.16*f.x);
 float e=abs(d)-w,aa=max(px*.85,.004),u=d/w,lit=.42+.58*near_;
 vec3 tone=mix(uMain,uCold,.5+.5*sin(s*1.35+f.w*2.1-uT*.5));tone=mix(tone,uHeart,.55*pow(.5+.5*sin(s*.8-uT*.7+f.w),4.));
 cover(uDark*.6,on*.62*g(max(e-.01,0.)/.060));                                    // its shadow on what lies behind
 shine(on*lit*tone*(.40*g(max(e,0.)/.055)+(.20+.35*f.y)*g(max(e,0.)/.15)));
 // the sky inside, streaming towards the clasp
 vec2 q=vec2(s*2.7-uT*.42,u*.62+f.w*7.);float n=ns(q*1.5+vec2(ns(q*2.+3.),0.)),m=ns(q*4.+9.);
 vec3 sky=uDark*1.5+tone*(.10+1.15*pow(sat_(.75*n+.35*m),3.2))+uHeart*.55*pow(m*n,2.);
 sky+=(uLight*.8+.2)*(1.5*dust(vec2(s*7.-uT*1.1,u*1.25+f.w*5.))+.9*dust(vec2(s*15.-uT*1.7,u*2.6+f.w*9.)));
 sky+=tone*.38*g((u+.60)/.20);sky*=1.-.35*g((u-.75)/.25);                         // round, not flat
 float run=pow(.5+.5*cos(s*2.4-uT*3.4+f.w*2.),14.);sky+=mix(tone,uLight,.6)*run*(.30+.5*f.y)*(1.-u*u*.6);
 float split=smoothstep(.10,.02,abs(ns(vec2(s*6.,u*1.7+f.w*3.))-.5))*f.x;sky+=uLight*split*1.3;   // under strain it cracks with light
 float in2=smoothstep(aa,-aa,e);cover(sky*lit*(1.+.5*f.y),on*in2*.84);
 // two drawn edges, one bright and one coloured, and a thread wound about it
 float r1=g((d-w)/max(.013,aa*1.1)),r2=g((d+w)/max(.010,aa));shine(on*lit*(mix(tone,uLight,.72)*r1*1.15+mix(tone,uLight,.25)*r2*.95));
 float wav=sin(s*5.2-uT*1.3+f.w*2.),th=g((d-w*1.32*wav)/max(.0065,aa*.9));shine(on*lit*mix(tone,uLight,.45)*th*(cos(s*5.2-uT*1.3+f.w*2.)>0.?.9:.9*(1.-in2)));
 // small stars set along it
 float st=(fract(s*1.7+f.w*.3)-.5)/1.7,arm=g(st*d/.00030)*g(length(vec2(st,d))/.060);shine(on*lit*uLight*(arm*1.1+1.2*g(length(vec2(st*1.2,d))/.016)));
 shine(on*mix(tone,uLight,.3)*f.y*.15*in2*(.4+.6*n)+on*(tone+uLight)*1.5*g((lead-s-.05)/.07)*g(d/(w*1.5))*f.z);
}
void bands(){
 for(int i=2;i>=0;i--){
  vec4 L=uLie[i],R=uRun[i],W=uWay[i],F=uFeel[i];if(R.x<=.001)continue;                 // L roll,ratio,cy,R | R lead,angle,dir,width | W crack, where it meets the ring
  vec2 v=W.zw-W.xy;float len=max(length(v),.01),from=uFrom[i]*(len+.12);v/=len;
  if(uFront<.5){vec2 q=p-W.xy;float x=dot(q,v),y=dot(q,vec2(-v.y,v.x));float far=dot(vec2(-v.y,v.x),W.xy)>0.?1.:-1.;
   y+=sin(x/len*3.14159)*(.05*sin(x*4.-uT*6.)*F.z+.012*F.x*sin(uT*70.));
   if(x>-.05&&x<len+.02)band(y*far,R.w*(.60+.18*x/len),x,.45+.35*(1.-x/len),F,R.x,smoothstep(.0,.42,x)*smoothstep(len+.02,len-.01,x),from);}
  vec2 q=turn(p-vec2(0.,L.z),L.x)/vec2(1.,L.y);float h=max(length(q),.001);vec2 n=q/h;float nearer=n.y;
  if((nearer>=0.)!=(uFront>.5)||abs(h-L.w)>1.1)continue;
  float d=(h-L.w)/length(n/vec2(1.,L.y)),a=atan(n.y,n.x),go=mod((a-R.y)*R.z+TAU*2.,TAU);
  band(d,R.w*(.64+.36*abs(nearer)),len+go*L.w,smoothstep(-1.,.9,nearer),F,R.x,1.,from);
  if(go<.5)band(d,R.w*(.64+.36*abs(nearer)),len+(go+TAU)*L.w,smoothstep(-1.,.9,nearer),F,R.x,1.-smoothstep(.1,.5,go),from);
 }
}
// the ground open beneath it: a ragged edge, walls going down, and the night sky turning below
void pit(){
 vec2 z=p-uPitAt;float r=length(z);if(uPit<=.01||r>1.9)return;float a=atan(z.y,z.x);vec2 c=z/max(r,.001);
 float e=r-uPit*(1.20+.34*(ns(c*2.3+5.)-.5)+.20*(ns(c*6.3+2.)-.5)+.07*(ns(c*17.)-.5));
 vec3 tone=mix(uCold,uMain,ns(c*1.9+2.));cover(uDark*.5,.75*g(max(e,0.)/.11));
 if(e<.02){float in_=smoothstep(px,-px,e),dp=-e;float w=ns(vec2(a*7.,1.))*.6+ns(vec2(a*19.,dp*5.))*.4,ledge=pow(.5+.5*sin(dp*44.+w*11.),3.),face=.5+.5*dot(c,vec2(-.45,-.89));
  vec3 wall=(mix(uMain,uLight,.25)*(.10+.50*w*w*w+.30*ledge*w)*(.35+.9*face))*max(0.,1.-dp*2.6)+uDark*1.2;
  float t=uT*.35+1.3/(r+.35);vec2 q=mat2(cos(t),-sin(t),sin(t),cos(t))*z;float n=ns(q*2.6+ns(q*3.+4.)),m=ns(q*6.+8.);
  vec3 deep=uDark*1.3+tone*.62*pow(n,3.5)+uHeart*.55*pow(n*m,2.)*2.+tone*.10*smoothstep(.45,.6,ns(q*2.1+vec2(ns(q*4.),5.)))+(uLight+.1)*(1.3*dust(q*7.)+.9*dust(q*13.+4.));deep+=mix(uMain,uHeart,.4)*.30*g(r/.55);
  cover(mix(wall,deep,smoothstep(.13,.27,dp+.14*(w-.5))),in_);shine(in_*tone*.38*g(dp/.05));}
 shine(mix(tone,uLight,.75)*g(e/max(.016,px*1.2))*1.1+tone*(.55*g(max(e,0.)/.07)+.20*g(max(e,0.)/.24))*smoothstep(-.03,.0,e));
}
// space sinks in around the creature: a ragged dark fold, a bright lip, starlight falling over it
void sink(){
 float r=length(p);if(r>2.3||uSink<=.001)return;float a=atan(p.y,p.x);vec2 c=p/max(r,.001);
 float k=ns(c*2.1+vec2(uT*.13,3.))+.5*ns(c*4.7-uT*.21),e=r-(1.02+.34*k),fold=g(e/.17),out_=smoothstep(2.2,1.2,r);
 cover(uDark*.8,uSink*out_*(.62*fold+.35*g((e-.14)/.30)));
 vec3 tone=mix(uCold,uMain,ns(c*1.7+7.));float bits=smoothstep(.35,.8,ns(c*3.3+vec2(uT*.3,9.)));
 shine(uSink*out_*(mix(tone,uLight,.25)*g((e-.03)/max(.034,px))*bits*.24+tone*(.34*g((e-.05)/.10)*bits+.13*g((e-.2)/.28))));
 for(int i=0;i<2;i++){float N=i==0?46.:27.,u=(a/TAU+.5+.02*r)*N,id=mod(floor(u),N),h=h1(vec2(id,3.+float(i))),t=fract(uT*(.20+.25*h)+h*7.),R=mix(2.05,1.08,t*t),x=(fract(u)-.3-.4*h)*TAU/N*r;
  shine(uSink*mix(tone,uLight,.5)*g(x/max(.0065,px*.8))*smoothstep(R-.01,R+.02,r)*smoothstep(R+.10+.22*h,R,r)*sin(3.14159*t)*step(.38,h)*.9);}
}
void clasp(){
 float k=uHub.z;if(k<=.01)return;vec2 v=(p-uHub.xy)/k;float r=length(v);if(r>.62)return;float aa=max(px/k,.004),a=atan(v.y,v.x);
 vec3 tone=mix(uMain,uCold,.5+.5*cos(2.*a+uT*.8));float body=abs(v.x)*1.12+abs(v.y)*.86;
 cover(uDark*.6,.80*g(r/.20));shine(tone*(.36+.9*uFlash)*g(r/.24));
 cover(uDark*1.4+tone*.10,smoothstep(aa,-aa,body-.165));
 shine(mix(tone,uLight,.75)*g((body-.166)/max(.0075,aa))+tone*.8*g((body-.206)/max(.006,aa)));
 shine((uLight+.2)*g(v.x*v.y/.0011)*g(r/(.21+.16*uFlash))*(.8+uFlash));
 vec2 q=turn(v,.36);float ring=length(q*vec2(1.,3.6));vec3 hot=mix(uHeart,uCold,.5+q.x*3.);
 float swirl=.65+.35*sin(a*3.-uT*5.);shine(mix(hot,uLight,.35)*g((ring-.135)/.026)*swirl*step(q.y,0.)*1.1);
 cover(vec3(0.),smoothstep(aa,-aa,r-.082));shine((uLight+tone*.4)*g((r-.087)/max(.0075,aa))*1.15);
 shine(mix(hot,uLight,.45)*g((ring-.135)/.026)*swirl*step(0.,q.y)*1.35);
 shine(uLight*uFlash*.9*g(r/.11)+tone*uFlash*g((r-.30-.2*(1.-uFlash))/.03));
}
void main(){px=length(vec2(dFdx(p.x),dFdy(p.x)))*.75;o=vec4(0.);if(uFront<.5){pit();sink();}bands();if(uFront>.5)clasp();o=min(o,1.);
 if(uGlow>0.){float k=uGlow;for(int i=0;i<12;i++){vec4 b=uBody[i];if(b.z>0.)k*=smoothstep(b.z*.90,b.z*1.02,length(p-b.xy));}o*=k;}o*=uPart;if(o.a<.002)discard;}`;
export function createBands(renderer){
 const program=PIXI.Program.from(VERT,FRAG,"astral-star-bands"),views=new Map(),F=n=>new Float32Array(n);
 const rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2);
 class View{
  constructor(){
   this.u={uT:0,uHalf:2,uSink:0,uFlash:0,uPit:0,uGlow:0,uPart:1,uBody:F(48),uPitAt:F(2),uFrom:F(3),uLie:F(12),uRun:F(12),uWay:F(12),uFeel:F(12),uHub:F(4),uDark:F(3),uCold:F(3),uMain:F(3),uHeart:F(3),uLight:F(3)};
   const mesh=front=>still(new PIXI.Mesh(rect,new PIXI.Shader(program,{...this.u,uFront:front}),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
   this.under=mesh(0);this.over=mesh(1);this.lit=mesh(1);this.shine=mesh(0);   // shine: what lies under the token once more, round everybody, where the scene is dark
   this.back=this.near=this.front=null;
  }
  /** d: {x,y,r in squares (y down), grid, elevation of the ground, height of the creature, t, pal, sink, flash, hub, bands:[{x,y the crack, tip 0..1, loose, tight, strain, heat, seed}]} */
  set(d){
   if(!this.back||this.back.destroyed||this.back.parent!==canvas.primary||this.back.elevation!==d.elevation){const b=still(primaryLayer(d.elevation));b.sort=1;b.addChild(this.under);if(this.back&&!this.back.destroyed){this.back.parent?.removeChild(this.back);this.back.destroy();}this.back=b;}
   if(!this.near||this.near.destroyed||this.near.parent!==canvas.primary||this.near.elevation!==d.height){const b=still(primaryLayer(d.height,true));b.addChild(this.over);if(this.near&&!this.near.destroyed){this.near.parent?.removeChild(this.near);this.near.destroy();}this.near=b;}
   if(!this.front||this.front.destroyed||!this.front.parent){this.front=still(frontLayer(false));this.front.addChild(this.shine,this.lit);}
   for(const c of [this.back,this.near,this.front]){c.position.set(d.x*d.grid,d.y*d.grid);c.scale.set(d.r*d.grid);c.visible=true;}
   const u=this.u,slim=.66+.34*Math.max(0,Math.min(1,(d.r-.45)/.55));let half=2.3;   // finer on smaller creatures
   u.uRun.fill(0);
   d.bands.slice(0,3).forEach((b,i)=>{
    const {roll,ratio,width,k}=LIE[i],R=(.985+.55*b.loose-.045*b.tight)*(1+.03*Math.sin(d.t*1.7+i*2)*b.loose),cy=HUB-k*.985,wx=b.x/d.r,wy=b.y/d.r;
    // where a line from the crack touches the ring, on whichever side leaves it behind the creature
    const c=Math.cos(roll),s=Math.sin(roll),qx=c*wx+s*(wy-cy),qy=(-s*wx+c*(wy-cy))/ratio,D=Math.max(Math.hypot(qx,qy),R*1.02),A=Math.atan2(qy,qx),f=Math.acos(R/D),dir=Math.sin(A+f)<Math.sin(A-f)?1:-1,a=A+dir*f;
    const ex=Math.cos(a)*R,ey=Math.sin(a)*R*ratio,tx=c*ex-s*ey,ty=s*ex+c*ey+cy,len=Math.hypot(tx-wx,ty-wy);
    u.uLie.set([roll,ratio,cy,R],i*4);u.uRun.set([b.tip*(len+R*(TAU+.4)),a,dir,width*slim*(1-.12*b.loose)],i*4);u.uWay.set([wx,wy,tx,ty],i*4);u.uFeel.set([b.strain,b.heat,b.loose,b.seed%7],i*4);u.uFrom[i]=b.from??0;
    half=Math.max(half,Math.abs(wx)+.3,Math.abs(wy)+.3);
   });
   u.uPitAt.set(d.pitAt??[0,0]);u.uHub.set([0,HUB,d.hub,0]);["uDark","uCold","uMain","uHeart","uLight"].forEach((n,i)=>u[n].set(d.pal.slice([0,1,2,3,5][i]*3,[0,1,2,3,5][i]*3+3)));
   u.uBody.fill(0);(d.bodies??[]).slice(0,12).forEach(([x,y,r],i)=>u.uBody.set([(x-d.x)/d.r,(y-d.y)/d.r,r/d.r,0],i*4));
   for(const m of [this.under,this.over,this.lit,this.shine])Object.assign(m.shader.uniforms,{uT:d.t%3600,uHalf:half,uSink:d.sink,uFlash:d.flash,uPit:d.pit??0});this.shine.shader.uniforms.uGlow=d.dark??0;this.lit.shader.uniforms.uPart=d.dark??0;this.shine.visible=this.lit.visible=(d.dark??0)>.02;
  }
  destroy(){for(const c of [this.back,this.near,this.front])if(c&&!c.destroyed){c.removeChildren();c.parent?.removeChild(c);c.destroy();}for(const m of [this.under,this.over,this.lit,this.shine])if(!m.destroyed)m.destroy();}
 }
 return {
  warm:()=>compile(renderer,[program]),
  /** Everyone who is held now: [[id, what set() takes], ...]. Whoever is missing is put away. */
  show(list){const now=new Set(list.map(([id])=>id));for(const [id,v] of views)if(!now.has(id)){v.destroy();views.delete(id);}for(const [id,d] of list){let v=views.get(id);if(!v)views.set(id,v=new View());v.set(d);}},
  dispose(){for(const v of views.values())v.destroy();views.clear();try{rect.destroy();}catch{}}
 };
}
