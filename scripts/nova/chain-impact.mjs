// The blows of Astral Chains, the same for every style of chain: the place holds its breath, bursts, the chains are shot out, and
// they slam shut. Under the tokens: the darkness, and the ground splitting. Over them: light and splinters.
// Lengths in squares from the middle of the cast, y down.
import {frontLayer,primaryLayer,still,compile} from "./scene-layers.mjs";
import {shake,calm} from "./space-laser.mjs";
import {chainLook} from "./chain-look.mjs";
const BODIES=8,JETS=24,OVER=3.9,F=n=>new Float32Array(n);
const lin=(a,b,t)=>Math.max(0,Math.min(1,(t-a)/(b-a))),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x);};
const after=(t,d)=>t<0?0:Math.exp(-t*d);
/** t: seconds since the click | B: when things happen (astral-original.mjs) */
export function impactFrame(t,B){
 const b=t-B.burst,k=t-B.lock;
 return {gather:t<B.burst?t/B.burst:-1,burst:b,slam:k,
  dim:.66*ph(0,B.burst*.85,t)*(1-.62*ph(B.burst,B.burst+.10,t))*(1+1.5*ph(B.lock-.75,B.lock-.12,t))*(1-ph(B.lock-.01,B.lock+.55,t)),
  jolt:.62*after(b,8)+.20*after(t-B.out-.05,9)+1.0*after(k,7.5)};
}
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform float uHalf;in vec2 aVertexPosition;out vec2 l;
void main(){l=aVertexPosition*uHalf;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(l,1.)).xy,0.,1.);}`;
const SHARED=`#version 300 es
precision highp float;precision highp int;in vec2 l;out vec4 o;
uniform vec4 uBody[${BODIES}];uniform int uCount;uniform float uR,uSeed,uT,uBurst,uSlam;uniform vec3 uMain,uCold,uHeart,uLight;
#define TAU 6.2831853
float h1(float n){return fract(sin(n*127.1+uSeed*3.7)*43758.5453);}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7))+uSeed)*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);}
float vn(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
`;
const GROUND=SHARED+`uniform float uDim;
// the ground split by a blow: jagged, forked, white-hot at first, and drawn shut from the ends | x: light, y: how deep, z: heat
vec3 split(vec2 p,float len,float age,float shut,float s,int n){
 float R=length(p);if(age<=0.||R>len*1.5)return vec3(0.);float lit=0.,open=0.;
 for(int i=0;i<n;i++){float f=float(i)+s*13.,a=(float(i)+.7*h1(f))/float(n)*TAU,L=len*(.62+.62*h1(f+31.));vec2 d=vec2(cos(a),sin(a));
  float reach=L*(1.-exp(-age*15.))*(1.-shut);
  for(int j=0;j<2;j++){float x=dot(p,d),y=dot(p,vec2(-d.y,d.x)),x0=0.;
   if(j==1){x0=L*(.30+.25*h1(f+7.));float z=(h1(f+19.)>.5?1.:-1.)*.75;vec2 q=vec2(x-x0,y-(vn(x0*2.7+f*9.)-.5)*.42*min(x0*1.6,1.));x=q.x*cos(z)+q.y*sin(z);y=-q.x*sin(z)+q.y*cos(z);}
   float M=j==0?reach:min(reach-x0,L*.42);if(M<=.02||x<-.05||x>M)continue;
   y-=(vn(x*2.7+f*9.+float(j)*5.)-.5)*.42*min(x*1.6,1.)+(vn(x*9.+f*5.)-.5)*.10*min(x*3.,1.);
   float w=(j==0?.150:.085)*(1.+.5*exp(-age*6.))*(1.-x/M)*(.55+.9*vn(x*6.+f))*min(1.,.10+len*.21)+.006,e=abs(y)-w;
   open=max(open,smoothstep(.012,-.012,e));float end_=smoothstep(M,M-.22-.2*M,x)*smoothstep(-.05,.08,x);lit+=(exp(-abs(e)*mix(52.,30.,min(1.,len*.25)))*.95+exp(-max(e,0.)*mix(13.,6.,min(1.,len*.25)))*mix(.16,.30,min(1.,len*.25)))*end_;}}
 return vec3(min(lit,1.6),open,exp(-age*2.3));}
// what is seen through the ground: deep space, drifting, with stars
vec3 deep(vec2 p){float n=n2(p*1.7+uT*.12)*.6+n2(p*4.1-uT*.2)*.4;vec3 c=mix(uMain*.20,mix(uMain,uCold,.45)*.95,smoothstep(.30,.75,n));c+=uHeart*.55*smoothstep(.62,.85,n);
 vec2 q=p*7.,i=floor(q);float k=h2(i);vec2 f=fract(q)-.5-.3*(vec2(h2(i+3.),h2(i+9.))-.5);return c+vec3(1.)*step(.72,k)*exp(-dot(f,f)*90.);}
void main(){vec3 c=vec3(0.);float al=0.,R=length(l),far=uR*1.5+1.;
 al=uDim*smoothstep(1.,.25,R/far);
 vec3 S=split(l,uR*1.12,uBurst,smoothstep(.70,1.70,uBurst),1.,9);
 float hot=S.z;c+=S.y*deep(l)*(1.+1.2*hot)+S.x*mix(mix(uMain,uLight,.25),mix(uLight,vec3(1.),.6)*1.25,hot)*(.42+.58*hot);al=max(al,S.y*.96);
 for(int i=0;i<uCount;i++){vec4 b=uBody[i];vec2 p=l-b.xy;if(length(p)>b.z*4.+1.5||uSlam<=0.)continue;
  vec3 s=split(p,b.z*2.15+.75,uSlam,smoothstep(.85,1.85,uSlam),float(i)+3.,9);c=mix(c,deep(l)*(1.+1.2*s.z),s.y)+s.x*mix(mix(uMain,uLight,.25),mix(uLight,vec3(1.),.65)*1.4,s.z)*(.40+.60*s.z);al=max(al,s.y*.96);
  float g=length(p)/b.z;
  c+=mix(uMain,uLight,.4)*exp(-g*g*.75)*exp(-uSlam*6.)*.9;}
 c=min(c,vec3(1.));o=vec4(c,clamp(max(al,max(c.r,max(c.g,c.b))*.6),0.,1.));}`;
const FRONT=SHARED+`uniform float uGather;uniform vec4 uJet[${JETS}];
vec3 col=vec3(0.);float al=0.;
void lay(vec3 c,float a){col=mix(col,c,a);al=max(al,a);}
// splinters thrown up by it, dark with one lit edge
void shards(vec2 p,float age,float size,float s,int n){if(age<=0.||age>1.05)return;
 for(int i=0;i<n;i++){float f=float(i)+s*23.,a=(float(i)+h1(f))/float(n)*TAU,v=(1.5+2.6*h1(f+3.))*size,z=(1.6+2.4*h1(f+5.))*age-4.2*age*age;if(z<-.1)continue;
  vec2 q=p-vec2(cos(a),sin(a)*.85)*(size*.75+v*(1.-exp(-2.2*age))/2.2)+vec2(0.,z*.8);float r=(.05+.10*h1(f+8.))*min(1.,.45+.5*size)*(1.-smoothstep(.65,1.05,age));if(dot(q,q)>r*r*3.)continue;
  float t=age*(5.+7.*h1(f+1.))*(h1(f+2.)>.5?1.:-1.)+f;q=vec2(q.x*cos(t)+q.y*sin(t),-q.x*sin(t)+q.y*cos(t));q.x*=1.+.7*abs(sin(t*.6));
  float d=max(max(dot(q,vec2(.8,.6)),dot(q,vec2(-.95,.3))),dot(q,vec2(.2,-.98)))-r*.62,in_=smoothstep(.012,-.006,d);
  lay(mix(vec3(.10,.05,.20),uMain*.55,step(.0,q.x+q.y*.4))+uLight*smoothstep(.030,.0,abs(d+.012))*.9,in_);}}
void main(){float R=length(l),a=atan(l.y,l.x);
 // everything is drawn in
 if(uGather>=0.){float g=uGather;for(int k=0;k<2;k++){float n=k==0?46.:27.,i=floor(a/TAU*n+.5*float(k)),id=mod(i,n)+float(k)*60.,u=fract(h1(id)+g*(1.3+.6*h1(id+3.))),at=uR*1.35*pow(1.-u,1.6)+.12,y=(fract(a/TAU*n+.5*float(k))-.5)/n*TAU*R,L=.25+uR*.42*u;
   float x=(R-at)/L,m=step(0.,x)*step(x,1.)*(1.-x)*exp(-y*y*mix(9000.,2600.,u))*smoothstep(0.,.25,u);vec3 c=mix(uCold,uLight,h1(id+5.));col+=c*m*g*1.35;}
  float s=.10+.24*g*g;col+=(uLight*exp(-R*R/(s*s))*1.3+uMain*exp(-R/(s*2.2))*.6)*g*g;}
 // the burst
 if(uBurst>0.&&uBurst<1.05){float q=uBurst,f=exp(-q*11.);col+=(vec3(1.)*exp(-R*R/(.08+uR*uR*.032))*1.35+uLight*exp(-R*2.2/max(uR*.5,.5))*.8)*f;
  shards(l,q,uR*.42,2.,17);}
 // the chains are shot out of their cracks
 for(int i=0;i<${JETS};i++){vec4 j=uJet[i];if(j.w<=0.||j.w>.34)continue;float e=j.w/.34;vec2 p=l-j.xy;if(dot(p,p)>9.)continue;vec2 d=vec2(cos(j.z),sin(j.z));float x=dot(p,d),y=dot(p,vec2(-d.y,d.x)),w=.10+.30*max(x,0.),at=1.1*(1.-pow(1.-e,2.));
  col+=mix(uMain,uLight,.35)*exp(-y*y/(w*w))*smoothstep(-.05,.10,x)*exp(-max(x-at*.4,0.)*4.)*(1.-e)*(1.-e)*.9;col+=uMain*exp(-dot(p,p)*7.)*(1.-e)*1.1+vec3(1.)*exp(-dot(p,p)*45.)*(1.-e)*(1.-e);}
 // and slam shut
 for(int i=0;i<uCount;i++){vec4 b=uBody[i];vec2 p=l-b.xy;float r=b.z,g=length(p)/r;if(g>5.)continue;float s=uSlam;
  if(s>0.&&s<1.05){col+=(uLight*exp(-g*g*1.1)*.46+uMain*exp(-max(g-.7,0.)*2.2)*.55)*exp(-s*13.);
   shards(p,s,r,float(i)+5.,10);}}
 col=min(col,vec3(1.));o=vec4(col,clamp(max(al,max(col.r,max(col.g,col.b))*.6),0.,1.));}`;
const programs=()=>({ground:PIXI.Program.from(VERT,GROUND,"nova-impact-ground"),front:PIXI.Program.from(VERT,FRONT,"nova-impact-front")});
let ready=false,failed=false,warming=null;const live=new Map();
const fail=e=>{failed=true;console.warn("Elouise Toolbox | Astral Chains go without their impact on this system.",e);stopImpacts();};
/** Have the graphics card prepare it while nobody waits for it. */
export function prepareImpacts(){
 if(failed||!canvas?.app?.renderer)return Promise.resolve();
 if(canvas.app.renderer.context.webGLVersion!==2){failed=true;return Promise.resolve();}
 return warming??=compile(canvas.app.renderer,Object.values(programs())).then(()=>{ready=true;},fail);
}
const low=()=>{let z=Infinity;for(const o of canvas.tokens.placeables)if(o.visible)z=Math.min(z,o.document.elevation??0);return Number.isFinite(z)?z:0;};
class Blow{
 constructor({where,beats,age}){
  this.where=where;this.B=beats;this.calm=calm();this.ux=0;this.uy=1;this.began=performance.now()-age*1000;const p=programs(),seed=1+Math.floor(this.began%61);
  this.rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(F([-1,-1,1,-1,-1,1,1,1]),true,false),2);
  const same=()=>({uHalf:1,uBody:F(BODIES*4),uCount:0,uR:1,uSeed:seed,uT:0,uBurst:-1,uSlam:-1,uMain:F(3),uCold:F(3),uHeart:F(3),uLight:F(3)}),mesh=(program,own)=>still(new PIXI.Mesh(this.rect,new PIXI.Shader(program,{...same(),...own}),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
  this.ground=mesh(p.ground,{uDim:0});this.front=mesh(p.front,{uGather:-1,uJet:F(JETS*4)});this.back=this.over=null;
 }
 draw(now){
  const t=(now-this.began)/1000;if(t>OVER||this.gone)return false;const at=this.where(),G=canvas.dimensions?.size??canvas.grid.size,z=low();
  if(!this.back||this.back.destroyed||this.back.parent!==canvas.primary||this.back.elevation!==z){const b=still(primaryLayer(z));b.sort=-1;b.addChild(this.ground);if(this.back&&!this.back.destroyed){this.back.parent?.removeChild(this.back);this.back.destroy();}this.back=b;}
  if(!this.over||this.over.destroyed||!this.over.parent){this.over=still(frontLayer(false));this.over.addChild(this.front);}
  this.back.visible=this.over.visible=!!at;if(!at){shake(this,0,0);return true;}
  const f=impactFrame(t,this.B),c=at.cast,pal=chainLook().pal,bodies=at.bodies.slice(0,BODIES);for(const q of [this.back,this.over]){q.position.set(c.x*G,c.y*G);q.scale.set(G);}
  let half=c.r*1.6+1.6;for(const b of bodies)half=Math.max(half,Math.max(Math.abs(b.x-c.x),Math.abs(b.y-c.y))+b.r*3.4+1.2);
  for(const m of [this.ground,this.front]){const u=m.shader.uniforms;bodies.forEach((b,i)=>u.uBody.set([b.x-c.x,b.y-c.y,b.r,0],i*4));Object.assign(u,{uHalf:half,uCount:bodies.length,uR:c.r,uT:t,uBurst:f.burst,uSlam:f.slam});for(const [k,n] of [["uCold",1],["uMain",2],["uHeart",3],["uLight",5]])u[k].set(pal.slice(n*3,n*3+3));}
  this.ground.shader.uniforms.uDim=Math.min(.78,f.dim);const u=this.front.shader.uniforms;u.uGather=f.gather;u.uJet.fill(0);
  at.jets.slice(0,JETS).forEach((j,i)=>u.uJet.set([j.x-c.x,j.y-c.y,j.a,Math.max(0,t-j.at)],i*4));
  shake(this,f.jolt,t);return true;
 }
 end(){shake(this,0,0);for(const m of [this.ground,this.front])if(!m.destroyed){m.parent?.removeChild(m);m.destroy();}for(const c of [this.back,this.over])if(c&&!c.destroyed){c.parent?.removeChild(c);c.destroy();}try{this.rect.destroy();}catch{}}
}
function tick(){const now=performance.now();for(const [id,s] of live){let on=false;try{on=canvas.ready&&s.draw(now);}catch(e){fail(e);return;}if(!on){s.end();live.delete(id);}}if(!live.size)canvas.app?.ticker?.remove(tick);}
/** where(): {cast:{x,y,r}, bodies:[{x,y,r}], jets:[{x,y,a, at: when}]} in squares, or null while it must not be seen. */
export function castImpact({id,where,beats,age=0}){
 if(!ready||failed||!canvas.ready||age>OVER)return false;
 try{live.get(id)?.end();live.set(id,new Blow({where,beats,age}));canvas.app.ticker.remove(tick);canvas.app.ticker.add(tick,undefined,-10);return true;}catch(e){fail(e);return false;}
}
export function stopImpacts(){for(const s of live.values())try{s.end();}catch{}live.clear();canvas?.app?.ticker?.remove(tick);}
globalThis.Hooks?.on("canvasTearDown",stopImpacts);
