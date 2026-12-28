// The floor of the original Astral Chains: bent, splintered and torn open, right under the tokens and at the screen's own
// sharpness. rift-stage.mjs draws the chains; their picture is laid over the tokens here, below names and bars.
import {primaryLayer,frontLayer,still,floorCopy,compile} from "./scene-layers.mjs";
const VERT=`#version 300 es
precision highp float;uniform mat3 projectionMatrix,translationMatrix;uniform vec4 uBox;in vec2 aVertexPosition;out vec2 l;
void main(){l=uBox.xy+(aVertexPosition*.5+.5)*uBox.zw;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(l,1.)).xy,0.,1.);}`;
// l: squares from where the box is anchored, y down | g: squares on the map, y up
// L: wells | Wv: waves | pg: the pane that shatters at the cast, pr its size | mk: where anything may be changed at all
const FRAG=low=>`#version 300 es
precision highp float;precision highp int;
#define WALLS ${low?8:16}
#define sat_(x) clamp(x,0.,1.)
in vec2 l;out vec4 o;uniform vec2 org,uFull;uniform vec4 uRect,L[12],Wv[16],pg,mk[24],uBody[16],lP[8],lC[8];uniform float pr,uGlow,uHasFloor;uniform vec3 cp;uniform mat3 uM,uM2;uniform sampler2D uF,pn;
uniform float uT;uniform sampler2D uN;
float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 starL(vec2 p,float s,float br){p*=s;vec2 i=floor(p),f=fract(p)-.5;float h=hh(i);vec2 o=(vec2(hh(i+7.1),hh(i+3.7))-.5)*.7;float d=length(f-o);float tw=.65+.35*sin(uT*3.+h*40.);float m=step(.62,h);vec2 q=abs(f-o);float ray=max(0.,1.-q.x*26.)*max(0.,1.-q.y*4.5)+max(0.,1.-q.y*26.)*max(0.,1.-q.x*4.5);return mix(vec3(.72,.8,1.),vec3(1.,.82,.95),hh(i+1.3))*m*br*tw*(.0028/(d*d+.0012)*smoothstep(.45,.1,d)+ray*step(.93,h)*.9);}
vec3 space(vec3 p,vec3 rd){vec2 k=rd.xy/max(.25,abs(rd.z));vec3 col=vec3(.012,.008,.05);
 for(int i=0;i<4;i++){float d=.7+float(i)*1.5;vec2 q=(p.xy+k*(d+p.z))*(.085-.012*float(i))+float(i)*.37;vec2 w=textureLod(uN,q*.7+uT*.004,0.).rg-.5;float n=textureLod(uN,q+w*.35+vec2(uT*.006,0.),0.).r;float m=textureLod(uN,q*2.3-w*.4,0.).g;float c=smoothstep(.42,.95,n*.72+m*.36);
  vec3 a=mix(vec3(.30,.06,.95),vec3(1.,.16,.62),textureLod(uN,q*.6+.4,0.).b);vec3 b=mix(vec3(.05,.35,1.),vec3(1.,.55,.28),smoothstep(.55,.8,textureLod(uN,q*.8+.7,0.).b));vec3 cc=mix(a,b,smoothstep(.35,.75,m));
  col+=cc*c*c*(1.15-.2*float(i));col*=1.-.32*smoothstep(.55,.2,n)*step(float(i),1.5);}
 col+=starL(p.xy+k*(1.+p.z),1.9,.9)+starL(p.xy+k*(2.6+p.z)+3.3,2.7,.7)+starL(p.xy+k*(5.+p.z)+9.1,3.6,.5);return col;}
uniform int rN;uniform sampler2D rA,rB;uniform vec4 rP[24],rS[24],rX[24];
vec2 rl(vec2 p,int i){vec2 d=p-rP[i].xy;return vec2(dot(d,rP[i].zw),dot(d,vec2(-rP[i].w,rP[i].z)))/rS[i].x;}
vec2 ru(vec2 q,int i){return vec2((rS[i].w+clamp(q.x/3.+.5,.003,.997))/5.,clamp(q.y/3.+.5,.003,.997));}
vec2 rot2(vec2 d,vec2 a){return vec2(dot(d,a),dot(d,vec2(-a.y,a.x)));}
vec3 dye(vec3 c,vec2 g){float s=smoothstep(.22,.78,.5+.5*sin(g.x*1.15+uT*.55+1.4*sin(g.y*.95-uT*.4)));return max(mix(uM*c,uM2*c,s),0.);}
vec2 PP;
vec3 pic(vec2 d){vec3 c=textureLod(uF,clamp(gl_FragCoord.xy+vec2(d.x,-d.y)*PP,uRect.xy+.5,uRect.zw-.5)/uFull,0.).rgb;return pow(c,vec3(2.2));}
 void main(){PP=vec2(1./dFdx(l.x),1./dFdy(l.y));vec2 g=vec2(org.x+l.x,-org.y-l.y);vec3 rd=normalize(vec3(g,0.)-cp);vec2 z=(cp+rd*((0.38-cp.z)/rd.z)).xy;
  vec2 off=vec2(0.);vec3 lit=vec3(0.);vec4 over=vec4(0.);float shade=1.;
  for(int i=0;i<12;i++){vec4 l=L[i];if(l.z<.01)continue;vec2 d=g-l.xy;float r=length(d);off+=d/max(r,.01)*exp(-r*r/(l.z*l.z))*l.w*smoothstep(0.,l.z*.5,r);}
  for(int i=0;i<16;i++){vec4 l=Wv[i];if(l.w==0.)continue;vec2 d=g-l.xy;float r=length(d),w=(r-l.z)/(.14+l.z*.07);float a=exp(-w*w)*l.w;off+=d/max(r,.01)*a*sin(w*2.6+1.2);lit+=vec3(.5,.35,1.2)*abs(a)*.32;}
  // the great pane
  if(pg.z>0.){vec2 gp=(g-pg.xy)/pr;vec2 q=gp/11.+.5;if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){vec4 p=textureLod(pn,q,0.);float b=pg.z-p.a;float on=smoothstep(0.,.05,b)*pg.w*smoothstep(4.7,3.5,length(gp)+1.3*(textureLod(uN,g*.11,0.).r-.5));float fr=exp(-max(b,0.)*5.5);off+=p.yz*on*(.05+.16*fr);float e=p.r+.006*(textureLod(uN,g*.6,0.).r-.5);float ln=smoothstep(.02,.004,e),ha=exp(-e*17.);
    lit+=on*(vec3(.8,.7,1.4)*ln*(.05+1.5*fr)+vec3(.35,.16,1.1)*ha*(.01+.5*fr));shade*=1.+on*dot(p.yz,vec2(-.5,.65))*(.16+.3*fr);}}
  for(int i=0;i<24;i++){if(i>=rN)break;if(rS[i].z<=.001)continue;vec2 q=rl(z,i);if(max(abs(q.x),abs(q.y))>1.48)continue;float ln_=rS[i].x,o=rS[i].y,gr=rS[i].z,st=rX[i].y;
    vec2 jt=(textureLod(uN,q*.9+float(i)*.17,0.).rg-.5)*.035;vec4 a=textureLod(rA,ru(q+jt,i),0.),b=textureLod(rB,ru(q+jt,i),0.);float as=abs(a.r);float dd=max(b.a,max(0.,as-o)*.2*step(b.a,.02)*step(as,1.05));float fade=smoothstep(1.48,1.1,max(abs(q.x),abs(q.y)));
    vec2 ax=rP[i].zw,ay=vec2(-ax.y,ax.x);
    // space sags into the tear, and shivers near it
    float near=exp(-b.a*b.a*9.);off+=ay*sign(a.r)*near*(.10+.16*st)*ln_*o*fade;vec2 hz=textureLod(uN,g*.33+vec2(uT*.09,-uT*.07),0.).rg-.5;off+=hz*near*.10*ln_*(o+st)*fade;
    // splinters, each bending what is behind it its own way
    float on=smoothstep(0.,.05,rX[i].x-b.b)*fade;vec2 tl=ax*a.b+ay*a.a;float wob=1.+.25*sin(uT*1.7+a.b*20.)+st*.8*sin(uT*38.+a.a*30.);off+=tl*on*ln_*.15*wob;shade*=1.+on*(dot(tl,vec2(-.5,.7))*.6);
    float el=smoothstep(.016,.003,a.g),eh=exp(-a.g*26.);float k=on*exp(-b.a*5.);float tw=.55+.45*sin(uT*2.3+a.b*17.+b.a*9.);lit+=k*(vec3(.8,.7,1.5)*el*(.12+.42*tw+.7*st)+vec3(.3,.13,1.)*eh*(.03+.16*st));shade*=1.-.4*k*smoothstep(.03,.012,a.g)*(1.-el);
    // forking cracks
    float run=smoothstep(0.,.06,gr*2.1-b.g)*fade;float tip=exp(-abs(gr*2.1-b.g)*9.)*step(gr,.995);lit+=run*(vec3(1.7,1.4,2.7)*smoothstep(1.,.35,b.r)*exp(-b.g*.75)+vec3(.45,.18,1.5)*exp(-b.r*.7)*(.22+.35*st)*exp(-b.g)+vec3(2.,1.3,3.)*tip*exp(-b.r*.7));
    // the tear: walls going down in steps to open space
    float e=o-as;if(e>0.){float dep=1.;vec3 c=vec3(0.);bool hit=false;for(int k=1;k<=WALLS;k++){float fk=float(k)*(7.2/float(WALLS));vec2 qk=q*(1.+.03*fk)+rot2((cp.xy-rP[i].xy)*-.006*fk,rP[i].zw);float sk=abs(textureLod(rA,ru(qk+jt,i),0.).r);if(sk>o){float n=textureLod(uN,vec2(qk.x*2.4,qk.y*.5+fk*.03)+float(i)*.31,0.).r;n=smoothstep(.25,.8,n);float fr=(sk-o);c=mix(vec3(1.25,.72,2.7),vec3(.10,.05,.62),pow(fk/7.,.7))*(.10+.62*n*n)*(1.2-.12*fk);c*=1.+.5*textureLod(uN,qk*5.,0.).g;hit=true;break;}}
      if(!hit){c=space(vec3(z*1.6+float(i)*3.7,.4),rd);c=c*.5+c*c*.34;c+=vec3(.42,.2,1.25)*(.03+.22*st)*exp(-length(q)*3.);}
      c+=vec3(2.5,2.,3.6)*exp(-e*46./max(o,.35))*min(1.,o*1.6)+vec3(.6,.25,1.7)*exp(-e*11.)*(.2+.45*st);float al=smoothstep(0.,.03,e);over=vec4(mix(over.rgb,c,al),max(over.a,al));}
    else{lit+=(vec3(.9,.45,2.2)*exp(-dd*48.)*.6+vec3(.36,.14,1.15)*exp(-dd*7.5)*(.16+.26*st))*step(.02,o)*fade*min(1.,o*1.5);}
    lit+=vec3(1.8,1.5,2.7)*rX[i].z*exp(-dd*40.)*fade+vec3(.4,.2,1.2)*rX[i].z*exp(-dd*9.)*fade;}
  float m=0.;for(int i=0;i<24;i++){if(mk[i].z<=0.)break;m=max(m,smoothstep(mk[i].z,mk[i].z*.72,length(g-mk[i].xy)));}
  lit=dye(max(lit,0.),g)*1.12*m;over=vec4(dye(max(over.rgb,0.),g)*1.04,over.a*m);off*=m;
  if(uGlow>0.){float k=uGlow;for(int i=0;i<16;i++){vec4 q=uBody[i];if(q.z>0.)k*=smoothstep(q.z*.94,q.z*1.04,length(g-q.xy));}vec3 c=min(mix(pow(lit+.03,vec3(1./2.2))-.2031,pow(over.rgb,vec3(1./2.2)),over.a),1.);o=vec4(c,max(over.a,max(c.r,max(c.g,c.b))))*k;return;}
  if(uHasFloor<.5){float A=1.-(1.-over.a)*min(1.,mix(1.,shade,m));vec3 c=min(mix(pow(lit+.03,vec3(1./2.2))-.2031,pow(over.rgb,vec3(1./2.2)),over.a),1.);o=vec4(c,max(A,max(c.r,max(c.g,c.b))));return;}
  vec3 c=vec3(pic(off*.95).r,pic(off).g,pic(off*1.05).b);
  vec3 lm=vec3(0.);for(int i=0;i<8;i++){if(lC[i].w<=0.)break;vec3 d=vec3(lP[i].xy-g,lP[i].z);float r=length(d),e=r/9.;lm+=lC[i].rgb*lC[i].w*d.z/r*pow(max(r,.01),-1.7)*pow(sat_(1.-e*e*e*e),2.);}
  c=c*mix(1.,shade,m)*(1.+dye(lm,g)*.3183*m)+lit;c=mix(c,over.rgb+lit*.06,over.a);o=vec4(pow(max(c,0.),vec3(1./2.2)),1.);}`;
export function createFloor(renderer,shapes,quality){
 const copier=floorCopy(renderer),T=PIXI.TYPES,program=PIXI.Program.from(VERT,FRAG(quality==="low"),"astral-rift-floor-"+(quality==="low"));
 const data=(d,w,h,type,wrap)=>new PIXI.Texture(new PIXI.BaseTexture(new PIXI.BufferResource(d,{width:w,height:h}),{width:w,height:h,type,format:PIXI.FORMATS.RGBA,scaleMode:PIXI.SCALE_MODES.LINEAR,mipmap:PIXI.MIPMAP_MODES.OFF,alphaMode:PIXI.ALPHA_MODES.NPM,wrapMode:wrap?PIXI.WRAP_MODES.REPEAT:PIXI.WRAP_MODES.CLAMP}));
 const tex={uN:data(shapes.noise,256,256,T.UNSIGNED_BYTE,true),rA:data(shapes.a,1920,384,T.HALF_FLOAT),rB:data(shapes.b,1920,384,T.HALF_FLOAT),pn:data(shapes.pane,560,560,T.HALF_FLOAT)};
 const F=n=>new Float32Array(n),u={uT:0,uF:copier.texture,...tex,uFull:F(2),uRect:F(4),uBox:F(4),org:F(2),cp:F(3),uM:F(9),uM2:F(9),L:F(48),Wv:F(64),pg:F(4),pr:1,mk:F(96),uBody:F(64),lP:F(32),lC:F(32),rN:0,rP:F(96),rS:F(96),rX:F(96),uGlow:0,uHasFloor:1};
 const rect=new PIXI.Geometry().addAttribute("aVertexPosition",new PIXI.Buffer(new Float32Array([-1,-1,1,-1,-1,1,1,1]),true,false),2);
 const mesh=extra=>still(new PIXI.Mesh(rect,new PIXI.Shader(program,{...u,...extra}),undefined,PIXI.DRAW_MODES.TRIANGLE_STRIP));
 const ground=mesh(),glow=mesh(),box={};let back=null,front=null,chains=null,source=null;
 const draw=ground._render;
 ground._render=function(r){const s=this.shader.uniforms,got=copier.take(r,box,s);if(got===null)return;s.uHasFloor=got?1:0;draw.call(this,r);};
 const fill=(a,list)=>{a.fill(0);list.forEach((v,i)=>{if((i+1)*4<=a.length)a.set(v.slice(0,4),i*4);});};
 return {
  warm:()=>compile(renderer,[program]),bends:copier.works,
  /** f: what rift-stage.mjs returned | grid, elevation, t, colour, dark, bodies:[x,y up,r] | el: the picture of the chains */
  set({f,el,grid,elevation,t,colour,dark,bodies}){
   if(!back||back.destroyed||back.parent!==canvas.primary||back.elevation!==elevation){const b=still(primaryLayer(elevation));b.addChild(ground);if(back&&!back.destroyed){back.parent?.removeChild(back);back.destroy();}back=b;}
   if(!front||front.destroyed||!front.parent){front=still(frontLayer(false));if(source!==el){source=el;chains=still(new PIXI.Sprite(PIXI.Texture.from(new PIXI.BaseTexture(el,{mipmap:PIXI.MIPMAP_MODES.OFF,scaleMode:PIXI.SCALE_MODES.LINEAR,alphaMode:PIXI.ALPHA_MODES.UNPACK}))));}front.addChild(glow,chains);}
   const [x0,y0,x1,y1]=f.box,ox=(x0+x1)/2,oy=-(y0+y1)/2,w=x1-x0,h=y1-y0;            // squares, y down from here on
   for(const c of [back,front]){c.position.set(ox*grid,oy*grid);c.scale.set(grid);c.visible=true;}
   u.uT=t;u.uBox.set([-w/2,-h/2,w,h]);u.org.set([ox,oy]);u.cp.set([f.cam.x,f.cam.y,f.cam.z]);u.uM.set(colour.a);u.uM2.set(colour.b);u.pg.set(f.pane.slice(0,4));u.pr=f.pane[4];
   fill(u.L,f.bent);fill(u.Wv,f.waves);fill(u.mk,f.masks.map(m=>[...m,0]));fill(u.uBody,bodies);fill(u.lP,f.lamps.map(q=>[q.position.x,q.position.y,q.position.z,0]));fill(u.lC,f.lamps.map(q=>[q.color.r,q.color.g,q.color.b,q.intensity]));
   u.rN=f.rifts.rN.value;for(const k of ["rP","rS","rX"])f.rifts[k].value.forEach((v,i)=>u[k].set([v.x,v.y,v.z,v.w],i*4));
   for(const m of [ground,glow]){const s=m.shader.uniforms;s.uT=u.uT;s.pr=u.pr;s.rN=u.rN;}
   glow.shader.uniforms.uGlow=dark;glow.visible=dark>.02;
   Object.assign(box,{x:-w/2,y:-h/2,w,h,world:back.worldTransform});
   const b=chains.texture.baseTexture;if(b.width!==el.width||b.height!==el.height)b.resource.resize(el.width,el.height);b.update();
   const [X,Y,W,H]=f.rect;chains.position.set(X-ox,Y-oy);chains.scale.set(W/el.width,H/el.height);
  },
  hide(){for(const c of [back,front])if(c&&!c.destroyed)c.visible=false;},
  dispose(){for(const c of [back,front])if(c&&!c.destroyed){c.parent?.removeChild(c);c.destroy({children:false});}for(const m of [ground,glow,chains])if(m&&!m.destroyed)m.destroy();try{chains?.texture.destroy(true);}catch{}for(const q of Object.values(tex))q.destroy(true);copier.destroy();try{rect.destroy();}catch{}}
 };
}
