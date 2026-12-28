// Aiming, drawn into the map itself. The floor under the tokens is copied and given back torn along the edge of the area,
// with light rising through its own seams and falling on its own stones. Tokens, names and bars lie above all of it.
// Whoever aims puts shapes here under a name of their own, every frame or whenever they change:
//   layFloor(name, {shapes, colour}) ... clearFloor(name)
// Lengths are map pixels. Shapes:
//   {kind:"circle",x,y,r}            an area; waves of light run to its middle
//   {kind:"lane",x,y,x2,y2,r}        an area; waves run along it
//   {kind:"tile",x,y,w,h,state}      a space (x,y its middle). state: "open", "chosen" (torn open into space) or "taken"
//   {kind:"mark",x,y,r,tears,twice}  the ground round a creature. tears: small cracks round it
//   {kind:"vein",x,y,x2,y2}          a crack of light running from one place to the next
//   {kind:"range",x,y,radii}         how far one can reach: a radius for every step of the way round
import {primaryLayer,frontLayer,still,floorCopy,compile} from "./scene-layers.mjs";
const MAX=32,ROWS=6,BODIES=24,STEPS=360,KIND={circle:1,lane:2,tile:3,mark:4,vein:5,range:6};
export const COLOURS={
 nova:[[.52,.24,1],[1,.42,.86]],heal:[[.10,.72,.82],[.45,1,.72]],bad:[[1,.12,.22],[1,.38,.20]],gold:[[1,.60,.18],[1,.86,.45]],
 cyan:[[.12,.62,1],[.45,.95,1]],grave:[[1,.62,.22],[.62,.32,1]],night:[[.50,.26,1],[.80,.60,1]],blood:[[1,.10,.16],[1,.40,.45]],grey:[[.42,.40,.52],[.55,.52,.66]]
};
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform vec4 uBox;in vec2 aVertexPosition;out vec2 g;
void main(){g=uBox.xy+(aVertexPosition*.5+.5)*uBox.zw;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(g,1.)).xy,0.,1.);}`;
const FRAG=`#version 300 es
precision highp float;precision highp int;
#define N ${MAX}
in vec2 g;out vec4 o;uniform int uCount;uniform vec4 A[N],B[N],C1[N],C2[N];uniform vec4 uRect,uGrid;uniform vec2 uFull;uniform float uT,uHasFloor,uShine;uniform vec4 uBody[${BODIES}];uniform sampler2D uF,uR;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+3.1));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float ring(float a,float f,float y,float o){return mix(ns(vec2(a*f+o,y)),ns(vec2((a-6.2831853)*f+o,y)),smoothstep(2.3,3.1415,a));}   // noise round a circle, without a seam
float fb(vec2 p){return ns(p)*.5+ns(p*2.03+7.)*.3+ns(p*4.1+3.)*.2;}
vec2 vor(vec2 p){vec2 n=floor(p),f=fract(p),mg,mr;float md=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=vec2(i,j),r=c+h2(n+c)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=c;}}float e=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=mg+vec2(i,j),r=c+h2(n+c)-f;if(dot(mr-r,mr-r)>.0001)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}return vec2(e,h1(n+mg+9.));}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec2 PP;vec3 pic(vec2 d){return pow(textureLod(uF,clamp(gl_FragCoord.xy+d*PP,uRect.xy+.5,uRect.zw-.5)/uFull,0.).rgb,vec3(2.2));}
float lum(vec2 d){vec3 c=textureLod(uF,clamp(gl_FragCoord.xy+d*PP,uRect.xy+.5,uRect.zw-.5)/uFull,0.).rgb;return dot(c,vec3(.35,.5,.15));}
float reach(float a,float row){float x=fract(a/6.2831853+1.)*${STEPS}.,i=floor(x);int y=int(row+.5);return mix(texelFetch(uR,ivec2(int(i)%${STEPS},y),0).r,texelFetch(uR,ivec2((int(i)+1)%${STEPS},y),0).r,x-i);}
vec3 space(vec2 p,vec3 a,vec3 b){vec2 w=vec2(fb(p*.55+uT*.02),fb(p*.55+8.));float n=fb(p*.8+w*1.6),m=fb(p*1.7-w+4.);vec3 c=vec3(.006,.003,.030)+a*pow(n,4.)*1.5+b*pow(m,5.)*1.3;
 for(int k=0;k<3;k++){float f=3.+float(k)*2.7;vec2 q=p*f+uT*vec2(.10,.05)*float(k+1),i=floor(q),s=h2(i+float(k)*9.)*.7+.15;float r=length(fract(q)-s),z=h1(i+3.);c+=step(.6,z)*(smoothstep(.10,.0,r)*1.5+.10*smoothstep(.35,0.,r))*(.55+.45*sin(uT*3.+z*40.));}return c;}
void main(){PP=vec2(1./dFdx(g.x),1./dFdy(g.y));
 // the floor's own shape: where it is darker than what surrounds it there is a seam; its slope catches the light
 float px=abs(dFdx(g.x)),q=max(.045,px*1.5),l0=0.,av=0.,sx=0.,sy=0.;if(uHasFloor>.5){l0=lum(vec2(0.));for(int i=0;i<36;i++){float f=(float(i)+.5)/36.,a=float(i)*2.39996;vec2 d=vec2(cos(a),sin(a))*sqrt(f);float v=lum(d*q*3.);float w=1.5-f;av+=v*w/36.;sx+=d.x*v*.22;sy+=d.y*v*.22;}}
 float seam=clamp((av-l0)*7.,0.,1.);seam=smoothstep(.05,.8,seam);vec2 slope=clamp(vec2(sx,sy)*2.0,-.16,.16);
 if(uGrid.w>.5){vec2 c=abs(fract((g-uGrid.xy)/uGrid.z+.5)-.5)*uGrid.z;float line=min(c.x,c.y);seam=max(seam,.55*smoothstep(max(.028,px*1.6),0.,line)*smoothstep(.25,.6,ns(g*2.3+3.)));}
 vec2 W=vec2(ns(g*7.),ns(g*7.+31.))-.5;vec2 J=(vec2(ns(g*2.6),ns(g*2.6+17.))-.5)*.16+W*.05;   // no edge in stone is straight
 vec2 V=vor(g*2.3+5.);float shard=smoothstep(max(.03,px*3.),.0,V.x);
 vec3 glow=vec3(0.),burn=vec3(0.),hole=vec3(0.);float open=0.,shade=1.;vec2 off=vec2(0.);
 for(int i=0;i<N;i++){if(i>=uCount)break;vec4 a=A[i],b=B[i];vec3 c1=C1[i].rgb,c2=C2[i].rgb;float k=C1[i].a,kind=b.z,state=b.w,r=C2[i].a;vec2 p=g-a.xy;if(k<=0.)continue;
  float tone=.5+.5*sin(g.x*1.3+g.y*.9+uT*.7);vec3 c=mix(c1,c2,smoothstep(.25,.85,tone));vec3 hot=mix(c,vec3(1.),.62);
  if(kind<3.5){                                                      // an area or a space
   float d,wave,along;vec2 n;
   if(kind<1.5){float l=length(p+J*.7);d=l-r;n=p/max(length(p),.01);along=atan(p.y,p.x)*r;wave=l*1.15+uT*1.5;}
   else if(kind<2.5){vec2 v=b.xy-a.xy;float L=max(length(v),.01);v/=L;vec2 z=vec2(dot(p+J*.7,v),dot(p+J*.7,vec2(-v.y,v.x)));d=box(z-vec2(L*.5,0.),vec2(L*.5,r),.05);n=vec2(-v.y,v.x)*sign(z.y);along=z.x;wave=z.x*.62-uT*2.6+abs(z.y)*.30;}
   else{vec2 h=b.xy-.03;d=box(p+J*.45,h,.05);n=abs(p.x)*h.y>abs(p.y)*h.x?vec2(sign(p.x),0.):vec2(0.,sign(p.y));along=p.x+p.y;wave=length(p)*2.-uT*1.2;}
   float in_=smoothstep(.02,-.05,d),e=abs(d);
   if(kind>2.5&&state>1.5){shade*=1.-in_*.45*k;float x=min(abs(p.x-p.y),abs(p.x+p.y))+J.x*.12;float cr=smoothstep(.05,.02,x)*smoothstep(.34,.28,length(p));shade*=1.-.8*cr;glow+=c*cr*.10*k;continue;}
   float full=kind>2.5&&state>.5?1.:0.;
   float pulse=pow(.5+.5*sin(wave*3.14159),3.),mottle=.45+.9*fb(g*1.4+uT*.05);
   // light in the seams, strongest near the edge and where a wave passes; the stones themselves are only lit
   float rim=exp(d*(kind>2.5?3.2:1.15));float up=in_*(.22+.55*rim+.85*pulse)*mottle;
   burn+=c*seam*up*1.9*k;glow+=c*in_*(.55+1.6*rim+1.0*pulse)*mottle*k;
   glow+=c*exp(-max(d,0.)*3.4)*(1.-in_)*1.7*k*(1.+dot(slope,-n)*5.);glow+=c*in_*rim*dot(slope,n)*7.*k;
   off+=n*in_*exp(d*2.6)*.055*k-n*(1.-in_)*exp(-max(d,0.)*5.)*.05*k;if(kind<2.5)off+=n*in_*(pulse-.4)*.016*k;
   // the tear along the edge: it narrows, widens and stops
   float an0=atan(p.y,p.x),tw=kind<1.5?ring(an0,r*1.15,float(i)*3.+1.,0.):ns(vec2(along*1.15,float(i)*3.+1.)),fine=kind<1.5?ring(an0,r*6.,2.,0.):ns(vec2(along*6.,2.)),wd=(kind>2.5?.030:.066)*smoothstep(.22,.72,tw)*(1.+.7*fine)+.006;wd=mix(wd,wd*.8,full);
   float jag=(ns(g*11.)-.5)*.05,t=e+jag-wd;shade*=1.-.55*smoothstep(.16,.0,t)*k;
   burn+=hot*(smoothstep(max(.017,px*1.5),.0,abs(t-.008))*1.6)*k+c*exp(-max(t,0.)*17.)*.75*k;
   float in2=smoothstep(px,-px,t)*k;hole=mix(hole,space(g*1.5+n*wd,c1,c2)*1.5+c*1.1*exp(min(t,0.)*60.),in2);open=max(open,in2);
   // hairlines splitting away from it
   float reach=smoothstep(kind>2.5?.24:.62,.05,e)*step(.42,V.y+tw*.35);burn+=mix(c,hot,.5)*shard*reach*.95*k;shade*=1.-.4*smoothstep(.09,.02,V.x)*reach*k;
   if(full>.5){float t2=d+.075+jag*1.3+(V.y-.5)*.09;float on=smoothstep(px,-px,t2)*k;vec2 z=p;float an=atan(z.y,z.x)+uT*.5+length(z)*3.4;vec3 s=space(vec2(cos(an),sin(an))*length(z)*2.2+a.xy,c1,c2)*1.5+c*exp(min(t2,0.)*15.)*1.1;s+=c*.55*pow(.5+.5*sin(atan(z.y,z.x)*3.+length(z)*11./max(b.x,b.y)*.5-uT*2.4),4.)*smoothstep(0.,.35,length(z))*fb(z*6.+uT*.3);hole=mix(hole,s,on);open=max(open,on);burn+=hot*smoothstep(max(.03,px*1.8),0.,abs(t2))*1.6*k;}
  }else if(kind<4.5){                                                // the ground round a creature
   float l=length(p+J*.4),d=l-r*1.10;float beat=.8+.2*sin(uT*3.2);vec2 n=p/max(length(p),.01);
   float pool=exp(-max(d,0.)*3.6)*smoothstep(1.15,.7,d);glow+=c*pool*2.6*beat*k*(1.+dot(slope,-n)*4.);burn+=c*seam*exp(-max(d,0.)*3.)*smoothstep(1.15,.6,d)*1.7*k;
   float an=atan(p.y,p.x);for(int m=0;m<2;m++){if(m==1&&mod(state,2.)<.5)break;float dd=abs(d-.03-float(m)*.15)+(ns(g*12.)-.5)*.035,brk=smoothstep(.28,.42,ring(an,2.2,float(m)*5.+float(i),uT*.25*(m==0?1.:-1.)));float w=.022*brk;burn+=hot*smoothstep(max(.024,px*1.7),0.,abs(dd-w))*brk*1.5*k+c*exp(-dd*16.)*.55*brk*k;float in2=smoothstep(px,-px,dd-w)*brk*k;hole=mix(hole,space(g*2.,c1,c2)*2.+c*.3,in2);open=max(open,in2);}
   if(state>1.5){for(int m=0;m<3;m++){float th=float(m)*2.0944+h1(a.xy+.37)*6.283;vec2 u=vec2(cos(th),sin(th)),z=p-u*(r*1.10+.34+.06*r);float s1=h1(a.xy+float(m)),tl=s1*1.2-.6+1.5708;vec2 v=vec2(u.x*cos(tl)-u.y*sin(tl),u.x*sin(tl)+u.y*cos(tl)),y=vec2(dot(z,v),dot(z,vec2(-v.y,v.x)));float ln=.30+.10*r,x=y.x/ln;float grow=.75+.25*sin(uT*2.1+s1*20.);float w=(1.-x*x)*.075*grow*(.6+.8*ns(vec2(y.x*13.,s1*9.)));float bend=(ns(vec2(y.x*7.,s1*30.))-.5)*.11;float t=abs(y.y+bend)-max(w,0.);if(abs(x)<1.25){float fd=smoothstep(1.25,.95,abs(x));shade*=1.-.55*smoothstep(.13,0.,t)*fd*k;burn+=hot*smoothstep(max(.022,px*1.7),0.,abs(t))*1.4*fd*k+c*exp(-max(t,0.)*15.)*.6*fd*k;float in2=smoothstep(px,-px,t)*step(abs(x),1.)*k;hole=mix(hole,space(g*2.,c1,c2)*1.8,in2);open=max(open,in2);}}}
  }else if(kind<5.5){                                                // a vein from one place to another
   vec2 v=b.xy-a.xy;float L=max(length(v),.01);v/=L;float x=dot(p,v),y=dot(p,vec2(-v.y,v.x)),u=clamp(x/L,0.,1.);float bend=(ns(vec2(x*1.1,float(i)*7.))-.5)*.55*sin(3.14159*u)+(ns(vec2(x*5.,4.))-.5)*.13;float d=abs(y-bend)+max(max(-x,x-L),0.)*2.;
   float run=pow(max(0.,1.-abs(fract(u*max(1.,L*.22)-uT*.55)-.5)*3.2),2.),w=.010+.026*run*ns(vec2(x*7.,uT));glow+=c*exp(-d*3.6)*(.9+2.6*run)*k;burn+=c*seam*exp(-d*3.)*(.5+1.7*run)*k+hot*smoothstep(max(.022,px*1.6),0.,abs(d-w))*(.65+1.*run)*k+c*exp(-d*15.)*(.35+.6*run)*k;shade*=1.-.35*smoothstep(.10,.0,d)*k;
   burn+=c*shard*exp(-d*7.)*step(.5,V.y)*1.1*k;
  }else{                                                            // how far one can reach
   float an=atan(p.y,p.x)/6.2831853;an=fract(an+1.);float R=1e3,l=length(p);R=reach(atan(p.y,p.x),b.x);float cover=0.;for(int j=0;j<N;j++){if(j>=uCount)break;if(j==i||B[j].z<5.5)continue;vec2 z=g-A[j].xy;float ro=reach(atan(z.y,z.x),B[j].x);cover=max(cover,step(length(z),ro));}
   float d=l-R+J.x*.5;if(cover>.5)d=min(d,-3.);vec2 n=p/max(l,.01);float in_=smoothstep(.02,-.04,d),rim=exp(-abs(d)*1.9),tw=smoothstep(.30,.62,ring(atan(p.y,p.x),R*1.19,uT*.06,0.));float along=an*8.,run=pow(max(0.,1.-abs(fract(along-uT*.11)-.5)*4.),2.);
   glow+=c*(in_*rim*1.7+in_*.03+exp(-max(d,0.)*5.)*(1.-in_)*.7+rim*run*1.6)*k;burn+=c*seam*in_*(rim*.9+.05)*k;float e=abs(d);burn+=hot*smoothstep(max(.020,px*1.6),0.,abs(e-.012*tw))*(.35+.65*tw+run)*k+c*exp(-e*14.)*(.25+.6*run)*k;shade*=1.-.40*smoothstep(.10,0.,e)*k;burn+=c*shard*smoothstep(.40,.05,e)*step(.66,V.y)*tw*.8*k;}
 }
 if(uShine>0.){                                                       // above the tokens, only the light, and never on a creature
  float keep=uShine*(1.-.85*smoothstep(.10,.34,av)*step(uShine,.4));for(int i=0;i<${BODIES};i++){vec4 b=uBody[i];if(b.z>0.)keep*=smoothstep(b.z*.92,b.z*1.06,length(g-b.xy));}
  vec3 c=max(burn+glow*.05,0.);c=c/(1.+max(c.r,max(c.g,c.b))*.35);c=pow(clamp(c+hole*open*.6,0.,1.),vec3(1./2.2));float a=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(.10,.5,a),0.)*keep;return;}
 if(uHasFloor<.5){vec3 c=min(pow(burn+glow*.10+hole*open,vec3(1./2.2)),1.);float a=max(1.-shade,max(max(c.r,max(c.g,c.b)),open));o=vec4(c*(1.-open*0.),a);return;}
 vec3 c=vec3(pic(off*1.06).r,pic(off).g,pic(off*.94).b);
 glow=max(glow,0.);glow=glow/(1.+max(glow.r,max(glow.g,glow.b))*.16);burn=max(burn,0.);burn=burn/(1.+max(burn.r,max(burn.g,burn.b))*.30);
 c=max(c*shade*(1.+glow*1.15)*(1.-.30*clamp(max(glow.r,glow.b)*.4,0.,1.))+glow*dot(c,vec3(.33))*.30,0.)+burn*.68;
 float pale=smoothstep(.10,.34,av);if(pale>0.){                       // on a pale floor light cannot shine: it stains the stone instead
  vec3 q=vec3(pic(off*1.06).r,pic(off).g,pic(off*.94).b)*shade*shade;float gm=max(glow.r,max(glow.g,glow.b)),bm=max(burn.r,max(burn.g,burn.b));
  vec3 dye=pow(glow/max(gm,.001),vec3(1.25))*.92+.05,ink=pow(burn/max(bm,.001),vec3(1.9))*.62;
  q*=mix(vec3(1.),dye,clamp(gm*.42,0.,.80));q=mix(q,ink,clamp(bm*.62,0.,.94));c=mix(c,q,pale);}
 c=mix(c,hole,open);o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}`;
const laid=new Map();let stage=null,failed=false,ready=false,warming=null;
const now=()=>performance.now()/1000,calm=()=>globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function build(){
 const r=canvas.app.renderer,copier=floorCopy(r),F=n=>new Float32Array(n),radii=F(STEPS*ROWS*4);
 const range=new PIXI.Texture(new PIXI.BaseTexture(new PIXI.BufferResource(radii,{width:STEPS,height:ROWS}),{width:STEPS,height:ROWS,type:PIXI.TYPES.FLOAT,format:PIXI.FORMATS.RGBA,scaleMode:PIXI.SCALE_MODES.NEAREST,mipmap:PIXI.MIPMAP_MODES.OFF,alphaMode:PIXI.ALPHA_MODES.NPM,wrapMode:PIXI.WRAP_MODES.CLAMP}));
 const u={uCount:0,A:F(MAX*4),B:F(MAX*4),C1:F(MAX*4),C2:F(MAX*4),uRect:F(4),uGrid:F(4),uFull:F(2),uBox:F(4),uT:0,uHasFloor:1,uShine:0,uBody:F(BODIES*4),uF:copier.texture,uR:range};
 const rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2);
 const mesh=still(new PIXI.Mesh(rect,new PIXI.Shader(program(),u),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP)),box={},draw=mesh._render;let layer=null,front=null;
 const shine=still(new PIXI.Mesh(rect,new PIXI.Shader(program(),{...u,uHasFloor:1,uShine:0}),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
 mesh._render=function(R){const s=this.shader.uniforms,got=copier.take(R,box,s);if(got===null)return;s.uHasFloor=got?1:0;draw.call(this,R);};
 return {mesh,shine,u,box,radii,range,
  /** The same light once more above the tokens, for the dark and for places nobody can see. */
  above(k,G,shown){
   if(!front||front.destroyed){front=still(frontLayer(true));front.addChild(shine);}
   front.visible=shown&&k>.01;front.scale.set(G);const w=shine.shader.uniforms;w.uCount=u.uCount;w.uT=u.uT;w.uShine=k;w.uFull=u.uFull;w.uRect=u.uRect;},
  layer(z){if(!layer||layer.destroyed||layer.parent!==canvas.primary||layer.elevation!==z){const old=layer;layer=still(primaryLayer(z));layer.sort=-1;layer.addChild(mesh);if(old&&!old.destroyed){old.parent?.removeChild(old);old.destroy();}}return layer;},
  dispose(){if(front&&!front.destroyed){front.removeChild(shine);front.parent?.removeChild(front);front.destroy();}shine.destroy();if(layer&&!layer.destroyed){layer.removeChild(mesh);layer.parent?.removeChild(layer);layer.destroy();}mesh.destroy();rect.destroy();range.destroy(true);copier.destroy();}};
}
function tick(){
 if(!canvas.ready)return;
 const t=now();for(const [k,e] of laid){                              // what is no longer wanted closes again
  if(e.ends){if(t-e.ends>.22)laid.delete(k);}
 }
 if(!laid.size){canvas.app.ticker.remove(tick);if(stage){stage.layer(stage.z??0).visible=false;stage.above(0,1,false);}return;}
 try{
  stage??=build();const G=canvas.dimensions?.size??canvas.grid.size,u=stage.u,H=canvas.dimensions??{};let n=0,row=0,x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,z=0;
  const all=[...laid.values()].flatMap(e=>e.shapes.map(s=>({s,e}))).sort((p,q)=>(KIND[q.s.kind]===6)-(KIND[p.s.kind]===6));
  for(const {s,e} of all){
   if(n>=MAX)break;const kind=KIND[s.kind];if(!kind||![s.x,s.y].every(Number.isFinite))continue;
   const age=t-e.at,k=(calm()?1:Math.min(1,age/.18))*(e.ends?Math.max(0,1-(t-e.ends)/.2):1)*(s.strength??1),col=COLOURS[s.colour]??s.colour??COLOURS[e.colour]??e.colour??COLOURS.nova;
   let bx=0,by=0,r=(s.r??0)/G,st=0,pad=r+1.3;
   if(kind===2||kind===5){bx=s.x2/G;by=s.y2/G;pad=r+1;}
   if(kind===3){bx=s.w/2/G;by=s.h/2/G;st=s.state==="taken"?2:s.state==="chosen"?1:0;pad=Math.max(bx,by)+1.1;}
   if(kind===4)st=(s.twice?1:0)+(s.tears?2:0);
   if(kind===6){if(row>=ROWS)continue;let far=0;for(let i=0;i<STEPS;i++){const v=s.radii[Math.floor(i*s.radii.length/STEPS)]/G;stage.radii[(row*STEPS+i)*4]=v;far=Math.max(far,v);}bx=row++;pad=far+1;}
   u.A.set([s.x/G,s.y/G,0,0],n*4);u.B.set([bx,by,kind,st],n*4);u.C1.set([...col[0],k],n*4);u.C2.set([...col[1],r],n*4);n++;
   for(const [x,y] of kind===2||kind===5?[[s.x/G,s.y/G],[bx,by]]:[[s.x/G,s.y/G]]){x0=Math.min(x0,x-pad);y0=Math.min(y0,y-pad);x1=Math.max(x1,x+pad);y1=Math.max(y1,y+pad);}
  }
  if(row)stage.range.baseTexture.update();
  stage.z=z=ground();const L=stage.layer(z);L.visible=n>0;L.scale.set(G);
  u.uCount=n;u.uT=calm()?3:t%3600;u.uBox.set([x0,y0,x1-x0,y1-y0]);const sq=(canvas.scene.grid.type??1)===1;u.uGrid.set([((H.sceneX??0)%G)/G,((H.sceneY??0)%G)/G,1,sq?1:0]);
  Object.assign(stage.box,{x:x0,y:y0,w:x1-x0,h:y1-y0,world:L.worldTransform});
  const mid=[(x0+x1)/2,(y0+y1)/2],who=canvas.tokens.placeables.filter(o=>o.visible).map(o=>[o.center.x/G,o.center.y/G,Math.min(o.w,o.h)/2/G]).sort((p,q)=>Math.hypot(p[0]-mid[0],p[1]-mid[1])-Math.hypot(q[0]-mid[0],q[1]-mid[1])).slice(0,BODIES);
  u.uBody.fill(0);who.forEach((b,i)=>u.uBody.set([...b,0],i*4));
  const dark=Math.max(0,Math.min(1,(darkness()-.1)/.55));stage.above(Math.max(dark*.7,canvas.visibility?.visible?.22:0),G,n>0);
 }catch(err){failed=true;console.error("Elouise Toolbox | the aiming light could not start",err);canvas.app.ticker.remove(tick);laid.clear();}
}
/** Put these shapes on the floor under this name, in place of the ones that were there. */
export function layFloor(name,{shapes,colour="nova"}){
 if(failed||!canvas.ready||!shapes?.length)return clearFloor(name);
 if(!laid.size){canvas.app.ticker.remove(tick);canvas.app.ticker.add(tick,undefined,-10);}   // after whoever moves something, before the picture is drawn
 const old=laid.get(name);laid.set(name,{shapes,colour,at:old&&!old.ends?old.at:now(),ends:0});
}
export function clearFloor(name){const e=laid.get(name);if(e&&!e.ends){if(calm())laid.delete(name);else e.ends=now();}}
const program=()=>PIXI.Program.from(VERT,FRAG,"nova-aim-floor");
/** Have the graphics card prepare it while nobody waits for it. */
export function warmFloor(){
 return warming??=compile(canvas.app.renderer,[program()]).then(()=>{ready=true;},err=>{failed=true;console.warn("Elouise Toolbox | aiming keeps its plain look on this system.",err);});
}
/** Whether it can be drawn right now. Until it is prepared, whoever asks draws the plain look. */
export function floorWorks(){if(!ready&&!failed&&canvas.ready)void warmFloor();return ready&&!failed;}
/** The ground everybody stands on: under the lowest creature in sight, never under the floor of this level. */
function ground(){
 let low=Infinity;for(const o of canvas.tokens.placeables)if(o.visible)low=Math.min(low,o.document.elevation??0);
 const level=canvas.level?.elevation?.bottom;if(Number.isFinite(level))low=Math.max(low,level);return Number.isFinite(low)?low:0;
}
const darkness=()=>canvas.environment?.darknessLevel??canvas.darknessLevel??canvas.scene?.environment?.darknessLevel??0;
globalThis.Hooks?.on("canvasTearDown",()=>{laid.clear();canvas.app?.ticker?.remove(tick);try{stage?.dispose();}catch{}stage=null;});
