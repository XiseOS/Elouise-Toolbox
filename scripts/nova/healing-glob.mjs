// Healing Bubble, drawn inside Foundry's own scene: a glob of Nova's healing saliva is worked up, spat, and flies in an arc
// with strings of it trailing behind; it bursts over the creature, coats it like clear gel, drips, and sinks in as light.
// The liquid is a handful of round drops, moved here and run together by the graphics card. Tokens are never bent or changed.
// fx.mjs keeps a plain drawing for systems where this cannot run.
import {primaryLayer,frontLayer,still,compile} from "./scene-layers.mjs";
import {powers} from "./geometry.mjs";
/** Seconds from the click. The first glob lands as the rules apply. */
export const GLOB_BEATS=Object.freeze({spit:.66,land:powers.heal.impact/1000,soak:.85,soaked:1.80});
const B=GLOB_BEATS,TOTAL=powers.heal.duration/1000,MAX=88,TAU=Math.PI*2;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),seg=(t,a,b)=>clamp((t-a)/(b-a)),sm=v=>v*v*(3-2*v),outC=v=>1-(1-v)**3,mix=(a,b,k)=>a+(b-a)*k;
const h=n=>{const x=Math.sin(n*127.1+11.7)*43758.5453;return x-Math.floor(x);};
const spring=(a,f=15,d=6)=>a<=0?0:1-Math.exp(-d*a)*Math.cos(f*a);
/** Every drop of one glob, t seconds after the click. s, d: {x,y,r} in squares | lane: -1, 0 or 1, the side it swings to | late: seconds behind the first
 *  Returns drops [x,y,r], and where the main one is over the ground. */
export function globFrame(t,s,d,{lane=0,late=0,coat=true,seed=1}={}){
 const spit=B.spit+late,land=B.land+late,dx=d.x-s.x,dy=d.y-s.y,len=Math.hypot(dx,dy),self=len<.05,ux=self?0:dx/len,uy=self?-1:dy/len,drops=[],R=clamp(.20+.16*d.r,.25,.42);
 const add=(x,y,r)=>{if(r>.006&&drops.length<MAX)drops.push([x,y,r]);};
 const mouth={x:s.x+ux*s.r*.62-uy*lane*.30,y:s.y+uy*s.r*.62+ux*lane*.30+s.r*.10};
 const high=self?1.35:clamp(.45+.17*len,.6,1.7);
 const at=k=>{const swing=Math.sin(Math.PI*k),e=k*(1.12-.12*k);return {gx:mix(mouth.x,d.x,e)-uy*lane*swing*(self?.8:.10*len+.35),gy:mix(mouth.y,d.y,e)+ux*lane*swing*(self?.8:.10*len+.35),z:high*4*k*(1-k)};};
 let ground=null,a=t-land;
 if(t<spit){
  // worked up: it wells out, gulp by gulp, and shivers just before it goes
  const g=seg(t,.04,spit),grow=(.42*outC(seg(g,0,.30))+.30*outC(seg(g,.34,.56))+.28*outC(seg(g,.62,.84))),r=R*grow*(1+.05*Math.sin(t*19)),back=.16*sm(seg(g,.78,1)),x=mouth.x+(ux*(.20-back)),y=mouth.y+uy*(.20-back);
  add(x,y,r*.86);for(let i=0;i<4;i++){const q=TAU*i/4+t*2.4;add(x+Math.cos(q)*r*.34*(1+.35*Math.sin(t*12+i*2)),y+Math.sin(q)*r*.34*(1+.35*Math.cos(t*10+i)),r*.58);}
  for(let i=0;i<9;i++){const u=(t*1.7+h(i+seed))%1,q=TAU*h(i*3+seed)+u*2.2,far=(1-u)*(s.r*.95+.15);add(x+Math.cos(q)*far,y+Math.sin(q)*far*.85,.050*Math.sin(Math.PI*u)*(1-g*.4));}
  ground={x,y,z:.1,r};
 }else if(a<0){
  const k=(t-spit)/(land-spit),p=at(k),put=(q,r,ox=0,oy=0)=>add(q.gx+ox,q.gy-q.z+oy,r*(1+.20*q.z)),n=at(Math.min(1,k+.02)),vx=n.gx-p.gx,vy=(n.gy-n.z)-(p.gy-p.z),v=Math.hypot(vx,vy)||1,fx=vx/v,fy=vy/v,st=1+.75*Math.exp(-k*7)+.12*Math.sin(t*15);
  put(p,R*.84);for(let i=0;i<5;i++){const q=TAU*i/5+t*4.5,ex=Math.cos(q)*R*.36*st,ey=Math.sin(q)*R*.36/st*(1+.4*Math.sin(t*14+i*2.1));put(p,R*.55,fx*ex-fy*ey,fy*ex+fx*ey);}
  // the tail, thick and then stringy
  for(let i=1;i<=13;i++){const kk=k-i*.019-.012;if(kk<0)break;const q=at(kk),w=Math.sin(i*.9-t*17)*.028*i/6;put(q,R*.70*(1-i/14)**2.1+.012,-fy*w,fx*w);}
  // and two long strands of it, whipping about
  for(let n=0;n<2;n++)for(let i=0;i<9;i++){const kk=k-.13-i*.021;if(kk<0)break;const q=at(kk),side=(n?1:-1),w=side*(.055+.034*i)*(.7+.5*Math.sin(t*9+n*2))+Math.sin(i*1.1-t*21+n*3)*.018*i/3;put(q,.034*(1-i/11)+(i===8?.022:0),-fy*w,fx*w);}
  // beads that were left behind and fall
  for(let i=0;i<9;i++){const from=.05+.70*h(i+seed*7),since=(k-from)*(land-spit);if(since<0||since>.55)continue;const q=at(Math.max(0,from-.05)),e=since/.55;add(q.gx+(h(i*5+seed)-.5)*.75*since+fx*.35*since,q.gy-q.z+(h(i*9)-.5)*.4*since+2.5*since*since,(.030+.050*h(i*11+seed))*(1-e*e));}
  // the last string between it and her mouth: it thins in the middle and snaps
  const u=seg(t,spit,spit+.36);if(u<1){const e=at(Math.max(0,k-.22)),x1=e.gx,y1=e.gy-e.z;for(let i=0;i<=14;i++){const j=i/14,mid=1-Math.abs(2*j-1),gap=u>.62?(u-.62)/.38:0;if(mid>1-gap)continue;add(mix(mouth.x,x1,j),mix(mouth.y,y1,j)+Math.sin(Math.PI*j)*.16*u,.055*(1-.75*u*mid)*(1-gap*.6));}}
  ground={x:p.gx,y:p.gy,z:p.z,r:R};
 }else{
  // it bursts over them
  const r=d.r;
  if(coat){
   const on=spring(a,17,6.5),gone=sm(seg(a,B.soak,B.soaked)),from=Math.exp(-a*16);add(d.x-ux*r*.35*from,d.y-uy*r*.35*from,r*.97*on);
   for(let i=0;i<13;i++){const q=TAU*(i+.6*h(i+seed))/13,w=1+.10*Math.exp(-a*3)*Math.sin(a*19+i*2.4)+.025*Math.sin(t*3.1+i*1.7);add(d.x+Math.cos(q)*r*.88*on*w,d.y+Math.sin(q)*r*.88*on*w,r*(.17+.12*h(i*7+seed))*Math.min(1,on)*(1-.6*gone));}
   // and runs down
   for(let i=0;i<5;i++){const q=(i+.5+.6*(h(i*13+seed)-.5))/5*2-1,e=outC(seg(a,.10+.22*h(i+seed*3),1.15+.4*h(i*3))),L=(.18+.34*h(i*17+seed))*Math.min(1.3,.5+r),x=d.x+q*r*.80,y=d.y+Math.sqrt(Math.max(0,1-q*q*.64))*r*.93,w=(.045+.035*h(i*19))*(1-.8*gone);if(e<=0)continue;for(let j=1;j<=6;j++)add(x+Math.sin(j*.8+i*2)*.012,y+L*e*j/6,w*(j===6?1.35:.66-.05*j));}
  }
  // the crown of the splash
  for(let i=0;i<10;i++){const q=TAU*(i+.7*h(i*3+seed))/10,sp=.9+1.7*h(i*5+seed),life=.42+.34*h(i*7+seed),e=a/life;if(e>=1)continue;const far=r*.85+sp*(1-Math.exp(-3.4*a))/2.2,z=(1.7+1.5*h(i*11))*a-4.6*a*a,sz=(.055+.085*h(i*9+seed))*(1-e**3)*Math.min(1,a*22);
   add(d.x+Math.cos(q)*far,d.y+Math.sin(q)*far*.92-z,sz);for(let j=1;j<=3;j++){const u=j/3.4,b=mix(far,r*.86,u);if(a>.30-.05*j)break;add(d.x+Math.cos(q)*b,d.y+Math.sin(q)*b*.92-z*(1-u)**1.5,sz*(.62-.42*Math.sin(Math.PI*u*.8)*Math.min(1,a*5)));}}
 }
 return {drops,ground,a,dir:[ux,uy]};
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
uniform vec4 uDrop[${MAX}],uBody;uniform int uCount;uniform float uT,uSoak,uGold,uSeed,uCoat;
${NOISE}
void main(){
 const float K=15.;float sum=0.,rad=0.;vec2 gr=vec2(0.);
 for(int i=0;i<uCount;i++){vec3 p=uDrop[i].xyz;vec2 d=l-p.xy;float L=length(d),w=exp(-K*max(L-p.z,-2.));sum+=w;rad+=w*p.z;gr+=w*d/max(L,.001);}
 vec3 col=vec3(0.);float al=0.,px=length(vec2(dFdx(l.x),dFdy(l.y)))*.7;
 vec3 tint=cMint;
 if(sum>1e-7){float d=-log(sum)/K;rad/=sum;gr/=sum;float in_=smoothstep(px,-px,d);
  // light it gives off
  float glow=exp(-max(d,0.)*14.)*.16+exp(-max(d,0.)*3.)*.055;glow*=smoothstep(1.3,.5,d)*(1.-uSoak);col+=mix(tint,cAqua,.25)*glow*(1.-in_);
  if(in_>0.){
   // a round surface over it, and gel inside
   float u=clamp(-d/max(rad*.95,.03),0.,1.),z=sqrt(max(1.-(1.-u)*(1.-u),0.));vec2 g=normalize(gr+1e-5)*(1.-u);float big=smoothstep(.20,.40,rad)*uCoat*smoothstep(0.,.06,uBody.w);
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
   float a=mix(.64+.32*fres,.09+.66*fres+.08*vn(l*5.+uT*.5),big);a=max(a,smoothstep(.0,.10,u)*(1.-smoothstep(.10,.30,u))*.62);
   body=mix(body,vec3(.07,.22,.30)+cViolet*.14,smoothstep(.15,.0,u)*.72);       // a darker line where it is thinnest, so it stands off any floor
   // it sinks in: gone in patches, each edge alight
   float n=.65*vn(l*5.5+uSeed)+.35*vn(l*13.),cut=uSoak*1.3-.15,left=smoothstep(cut-.02,cut+.10,n),edge=(1.-smoothstep(0.,.12,abs(n-cut)))*step(.001,uSoak)*(1.-uSoak);
   a*=left;vec3 c=body*a+vec3(1.)*spec*left+mix(tint,cPearl,.6)*edge*.75;col=mix(col,c,in_);al=max(al,clamp(a+spec*left+edge*.4,0.,1.)*in_);}
 }
 // what it does to them: light sinking inward, and motes rising
 float a=uBody.w;if(a>0.&&uCoat>.5){vec2 d=l-uBody.xy;float r=uBody.z,R=length(d)/r;
  col+=cPearl*exp(-R*R*1.9)*exp(-a*13.)*.50;
  for(int i=0;i<2;i++){float f=float(i),q=(a-.45-.42*f)/.60;if(q<=0.||q>=1.)continue;float an=atan(d.y,d.x),w=(R-1.12*(1.-q*q)-.22*(vn(vec2(cos(an),sin(an))*2.6+uSeed+f*5.)-.5))/(.10+.10*q);col+=mix(mix(tint,cViolet,.45),cPearl,q)*exp(-w*w)*sin(3.1416*q)*.34;}
  col+=tint*exp(-R*R*1.5)*.11*smoothstep(.3,.9,a)*smoothstep(1.95,1.2,a);
  for(int i=0;i<16;i++){float f=float(i);vec2 j=h2(vec2(f,uSeed+3.)),k=h2(vec2(f+40.,uSeed));float q=(a-.25-.95*j.x)/(.65+.35*k.y);if(q<=0.||q>=1.)continue;vec2 p=d-vec2((j.y*2.-1.)*r*.95+.06*sin(uT*4.+f*2.),r*(.75-1.0*k.x)-q*(.55+.5*r));float z=(.045+.05*k.x)*sin(3.1416*q);
   vec2 e=abs(p)/max(z,.004);float star=i%4==0?max(smoothstep(.34,.22,min(e.x,e.y))*smoothstep(1.05,.9,max(e.x,e.y)),0.)*.95:exp(-(e.x*e.y)*9.-dot(e,e)*.55);col+=mix(cPearl,mix(tint,mix(cRose,cGold,uGold),step(.75-.45*uGold,k.y)),.55+.25*uGold)*(star*1.15+exp(-dot(e,e)*.35)*.16);}}
 col=min(col,vec3(1.));o=vec4(col,clamp(max(al,max(col.r,max(col.g,col.b))*.55),0.,1.));}`;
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
class Spit{
 constructor({where,age,count,stacked}){
  this.where=where;this.began=performance.now()-age*1000;const rect=this.rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2),p=programs(),base=1+Math.floor(this.began%53);
  const mesh=(program,own)=>still(new PIXI.Mesh(rect,new PIXI.Shader(program,own),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
  this.globs=Array.from({length:count},(_,i)=>{const seed=base+i*13,gold=stacked?1:0,common=()=>({uBox:new Float32Array(4),uBody:new Float32Array(4),uT:0,uSoak:0,uGold:gold,uSeed:seed,uCoat:stacked&&i?0:1});
   return {seed,lane:count>1?(i?-1:1):0,late:i?(stacked?.16:.12):0,coat:!(stacked&&i),liquid:mesh(p.liquid,{...common(),uDrop:new Float32Array(MAX*4),uCount:0}),under:mesh(p.under,{...common(),uOver:new Float32Array(4)})};});
 }
 layers(G){
  const z=floorOf();if(!this.back||this.back.destroyed||this.back.parent!==canvas.primary||this.back.elevation!==z){const b=still(primaryLayer(z));for(const g of this.globs)b.addChild(g.under);if(this.back&&!this.back.destroyed){this.back.parent?.removeChild(this.back);this.back.destroy();}this.back=b;}
  if(!this.front||this.front.destroyed||!this.front.parent){this.front=still(frontLayer(false));for(const g of this.globs)this.front.addChild(g.liquid);}
  this.back.scale.set(G);this.front.scale.set(G);
 }
 /** Returns false when it is over. */
 draw(now){
  const t=(now-this.began)/1000;if(t>=TOTAL)return false;const G=canvas.dimensions?.size??canvas.grid.size;this.layers(G);
  const at=this.where(),shown=!!at;this.back.visible=this.front.visible=shown;if(!shown)return true;
  const sq=p=>({x:p.x/G,y:p.y/G,r:Math.max(.2,p.r/G)}),s=sq(at.source);
  this.globs.forEach((g,i)=>{
   const to=at.targets[i];g.liquid.visible=g.under.visible=!!to;if(!to)return;const d=sq(to),f=globFrame(t,s,d,g),u=g.liquid.shader.uniforms,v=g.under.shader.uniforms,soak=sm(seg(f.a,B.soak,B.soaked));
   let x0=d.x,y0=d.y,x1=d.x,y1=d.y;if(f.a<0){x0=y0=Infinity;x1=y1=-Infinity;}else{const e=d.r+1.15;x0-=e;y0-=e;x1+=e;y1+=e;}
   f.drops.forEach(([x,y,r],k)=>{u.uDrop.set([x,y,r,0],k*4);x0=Math.min(x0,x-r);y0=Math.min(y0,y-r);x1=Math.max(x1,x+r);y1=Math.max(y1,y+r);});
   const pad=1.25;u.uBox.set([x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad]);u.uCount=f.drops.length;u.uT=v.uT=t;u.uSoak=v.uSoak=soak;for(const q of [u,v])q.uBody.set([d.x,d.y,d.r,Math.max(0,f.a)]);
   if(f.ground)v.uOver.set([f.ground.x,f.ground.y,f.ground.z,f.ground.r]);else v.uOver.fill(0);
   const c=f.ground??d,e=f.ground?2.2:d.r*2.1+.8;v.uBox.set([c.x-e,c.y-e,2*e,2*e]);
  });
  return true;
 }
 end(){for(const g of this.globs)for(const m of [g.liquid,g.under])if(!m.destroyed){m.parent?.removeChild(m);m.destroy();}for(const c of [this.back,this.front])if(c&&!c.destroyed){c.parent?.removeChild(c);c.destroy();}try{this.rect.destroy();}catch{}}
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
