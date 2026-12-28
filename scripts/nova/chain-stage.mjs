// Draws what astral-rifts.mjs decides, inside Foundry's own scene and at its full sharpness:
//   under the tokens   the floor, bent and broken open, and whatever of a chain runs behind the creature
//   above the tokens   the chains in front of it and their light, below names, bars and the grid
// The floor is copied at the moment it has been drawn and no token has, so no picture of a token and nothing of the
// interface is ever bent, moved or drawn a second time.
import {QUAD,MANY,warp,body,shade,spark,floor} from "./chain-shaders.mjs";
export const LEVELS=Object.freeze({high:{detail:2,warp:1024},medium:{detail:1,warp:640},low:{detail:0,warp:0}});
const FAN=PIXI.DRAW_MODES.TRIANGLE_STRIP,CORNERS=[-1,-1,1,-1,-1,1,1,1],STEP=48;
const nothing=()=>{};

function primaryLayer(elevation){
 const c=new PIXI.Container(),primary=canvas.primary,P=globalThis.foundry?.canvas?.groups?.PrimaryCanvasGroup;
 c.sortLayer=(P?.SORT_LAYERS?.TOKENS??700)-3;c.sort=0;c.zIndex=0;c.elevation=elevation;
 primary.addChild(c);primary.sortDirty=true;return c;
}
/** low: a shared crack, whose light stays beneath every chain. */
function frontLayer(low){
 const c=new PIXI.Container(),home=canvas.interface??canvas.stage;
 c.zIndex=low?-1e6-1:-1e6;c.astralLow=low;home.addChildAt(c,low?0:home.children.filter(o=>o.astralLow).length);if("sortDirty" in home)home.sortDirty=true;return c;
}
const still=c=>{c.eventMode="none";c.interactiveChildren=false;c.calculateBounds=nothing;c._calculateBounds=nothing;return c;};

export function createStage(renderer,{quality="high"}={}){
 const gl=renderer.gl,level=LEVELS[quality]??LEVELS.high,cache=new Map(),views=new Set();
 if(renderer.context.webGLVersion!==2)throw Error("WebGL 2 is needed");
 const canWarp=level.warp>0&&!!gl.getExtension("EXT_color_buffer_float");
 const quad=()=>new PIXI.Buffer(new Float32Array(CORNERS),true,false);
 const rect=new PIXI.Geometry().addAttribute("aVertexPosition",quad(),2);
 const program=(key,vert,frag)=>{if(!cache.has(key))cache.set(key,PIXI.Program.from(vert,frag,"astral-chains-"+key));return cache.get(key);};
 const floorKey=kind=>`floor-${level.detail}-${kind}`;
 const floorProgram=kind=>program(floorKey(kind),QUAD,floor(level.detail,kind));
 const P={warp:()=>program("warp",MANY,warp()),shade:()=>program("shade",MANY,shade()),spark:()=>program("spark",MANY,spark())};
 const bodyProgram=style=>program("body-"+style,MANY,body(style));
 // one copy of the floor, used by one drawing after another
 const copy=PIXI.RenderTexture.create({width:8,height:8,resolution:1,scaleMode:PIXI.SCALE_MODES.LINEAR}),blank=PIXI.RenderTexture.create({width:4,height:4,resolution:1});
 renderer.renderTexture.bind(blank);renderer.renderTexture.clear([0,0,0,0]);renderer.renderTexture.bind(null);
 let canCopy=true,checked=0,lost=false;
 const ready=new Set();

 function mesh(geometry,prog,uniforms){
  const m=still(new PIXI.Mesh(geometry,new PIXI.Shader(prog,uniforms),undefined,FAN));m.visible=false;return m;
 }
 function swarm(){
  const buffer=new PIXI.Buffer(new Float32Array(12*64),false,false),geometry=new PIXI.Geometry().addAttribute("aVertexPosition",quad(),2);
  ["a","b","e"].forEach((n,i)=>geometry.addAttribute(n,buffer,4,false,PIXI.TYPES.FLOAT,STEP,i*16,true));
  let data=buffer.data;
  return {geometry,fill(rows){
   const need=rows.length*12;if(need>data.length)data=new Float32Array(Math.ceil(need*1.5/12)*12);
   for(let i=0;i<rows.length;i++)data.set(rows[i],i*12);
   if(rows.length)buffer.update(data);geometry.instanceCount=rows.length;return rows.length>0;
  }};
 }
 /** Copy what has been drawn so far under the box. Returns false when there is nothing to copy from. */
 function takeFloor(r,box,uniforms){
  if(!canCopy)return false;
  r.batch.flush();
  const v=r.framebuffer.viewport,m=r.projection.projectionMatrix.clone().append(box.world),p=m.apply(new PIXI.Point(box.x,box.y)),q=m.apply(new PIXI.Point(box.x+box.w,box.y+box.h));
  const X=[p.x,q.x].map(x=>v.x+(x*.5+.5)*v.width),Y=[p.y,q.y].map(y=>v.y+(y*.5+.5)*v.height);
  const x0=Math.max(v.x,Math.floor(Math.min(...X))-2),x1=Math.min(v.x+v.width,Math.ceil(Math.max(...X))+2),y0=Math.max(v.y,Math.floor(Math.min(...Y))-2),y1=Math.min(v.y+v.height,Math.ceil(Math.max(...Y))+2);
  if(x1-x0<2||y1-y0<2)return null;
  const W=v.x+v.width,H=v.y+v.height;
  if(copy.width<W||copy.height<H)copy.resize(Math.max(W,copy.width),Math.max(H,copy.height));
  const from=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),cut=gl.isEnabled(gl.SCISSOR_TEST);
  let to=copy.framebuffer.glFramebuffers[r.CONTEXT_UID];
  if(!to||to.dirtyId!==copy.framebuffer.dirtyId||to.dirtyFormat!==copy.framebuffer.dirtyFormat||to.dirtySize!==copy.framebuffer.dirtySize){
   const now=r.framebuffer.current,vp=v.clone();r.framebuffer.bind(copy.framebuffer);r.framebuffer.bind(now,vp);to=copy.framebuffer.glFramebuffers[r.CONTEXT_UID];
  }
  if(checked<3)while(gl.getError()!==gl.NO_ERROR);
  if(cut)gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,from);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,to.framebuffer);
  gl.blitFramebuffer(x0,y0,x1,y1,x0,y0,x1,y1,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,from);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,read);
  if(cut)gl.enable(gl.SCISSOR_TEST);
  if(checked<3){checked++;if(gl.getError()!==gl.NO_ERROR){canCopy=false;console.warn("Astral Chains | the floor cannot be bent on this system; shading it instead.");return false;}}
  uniforms.uFull=[copy.width,copy.height];uniforms.uRect=[x0,y0,x1,y1];return true;
 }

 /** Everything drawn for one creature, or for one cast. */
 class View{
  constructor(){
   this.back=still(new PIXI.Container());this.front=still(new PIXI.Container());
   this.all=canWarp?swarm():null;this.behind=swarm();this.before=swarm();this.lights=swarm();this.kind=this.style=-1;
   const pal=new Float32Array(21),slip=new Float32Array(2),tok=new Float32Array(4);
   this.u={uT:0,pal,uW:blank,uF:copy,uFull:new Float32Array(2),uRect:new Float32Array(4),uPane:new Float32Array(4),uBox:new Float32Array(4),rA:new Float32Array(16),rB:new Float32Array(16),wl:new Float32Array(32),T:new Float32Array(4),uBody:new Float32Array(48),uKeep:new Float32Array(80),uDim:0,uGlow:0,uHasFloor:1,uRS:1,uS:1,uBusy:1,uFlare:0,uHole:new Float32Array(4)};
   const one=(extra={})=>({uT:0,pal,uSlip:slip,...extra});
   if(canWarp){this.warpTo=PIXI.RenderTexture.create({width:16,height:16,resolution:1,type:PIXI.TYPES.HALF_FLOAT,format:PIXI.FORMATS.RGBA,scaleMode:PIXI.SCALE_MODES.LINEAR});this.warp=mesh(this.all.geometry,P.warp(),one());this.warp.blendMode=PIXI.BLEND_MODES.ADD;}
   const start=[...ready].find(k=>k.startsWith("body-"))?.slice(5)|0;
   this.rear=mesh(this.behind.geometry,bodyProgram(start),one());
   this.shadow=mesh(this.before.geometry,P.shade(),one({uSlip:new Float32Array(2),uTok:tok}));
   this.fore=mesh(this.before.geometry,bodyProgram(start),one());this.shine=mesh(this.lights.geometry,P.spark(),one());
   this.back.addChild(this.rear);this.front.addChild(this.shadow,this.fore,this.shine);
   this.pal=pal;this.tok=tok;this.box={};views.add(this);
  }
  cracks(kind){
   if(this.kind===kind||this.kind>=0&&!ready.has(floorKey(kind)))return;   // keep the old kind until the new one is ready
   this.kind=kind;this.ground?.destroy();this.glow?.destroy();
   this.ground=mesh(rect,floorProgram(kind),this.u);this.glow=mesh(rect,floorProgram(kind),{...this.u,uGlow:0});
   const self=this,draw=this.ground._render;
   this.ground._render=function(r){const got=takeFloor(r,self.box,self.u);if(got===null)return;this.shader.uniforms.uHasFloor=got?1:0;draw.call(this,r);};
   this.back.addChildAt(this.ground,0);this.front.addChildAt(this.glow,0);
  }
  links(style){
   if(this.style===style||!ready.has("body-"+style))return;
   this.style=style;for(const m of [this.rear,this.fore]){const s=new PIXI.Shader(bodyProgram(style),{uT:0,pal:this.pal,uSlip:new Float32Array(2)});m.shader=s;}
  }
  /** d: {x,y in pixels of the scene, grid, elevation, t, look, box, rA, rB, wells, T, dim, dark, bodies, keep, rs, near, links, lights, body:[x,y,r]} */
  set(d){
   this.cracks(d.look.kind);this.links(d.look.style);
   if(this.back.parent!==canvas.primary||this.back.elevation!==d.elevation){this.back.parent?.removeChild(this.back);const b=primaryLayer(d.elevation);still(b);b.addChild(...this.back.removeChildren());this.back.destroy();this.back=b;}
   if(!this.front.parent){const f=still(frontLayer(!!d.shared));f.addChild(...this.front.removeChildren());this.front.destroy();this.front=f;}
   for(const c of [this.back,this.front]){c.position.set(d.x,d.y);c.scale.set(d.grid);c.visible=true;}
   const u=this.u;this.pal.set(d.look.pal);u.uT=d.t;u.uBox.set(d.box);u.rA.set(d.rA);u.rB.set(d.rB);u.wl.fill(0);d.wells.slice(0,8).forEach((q,i)=>u.wl.set(q,i*4));u.T.set(d.T);u.uDim=d.dim;u.uRS=d.rs;u.uS=d.near;u.uBusy=d.busy??1;u.uFlare=d.flare??0;u.uHole.set(d.hole??[0,0,0,0]);
   u.uKeep.fill(0);d.keep.slice(0,20).forEach((q,i)=>u.uKeep.set(q,i*4));u.uBody.fill(0);d.bodies.slice(0,12).forEach((q,i)=>u.uBody.set(q.slice(0,4),i*4));
   for(const m of [this.ground,this.glow]){const s=m.shader.uniforms;for(const k of ["uT","uDim","uRS","uS","uBusy","uFlare"])s[k]=u[k];}
   this.glow.shader.uniforms.uGlow=d.dark;this.glow.visible=d.dark>.02;this.ground.visible=true;
   this.tok.set(d.body);this.tok[3]=d.look.style?.62:.34;u.uPane.set(d.pane??[0,0,0,0]);
   // What the creature itself hides lies under it, and so does whatever only passes by somebody else.
   const others=d.bodies.filter(q=>!q[4]),under=l=>{const e=Math.hypot(l.x-d.body[0],l.y-d.body[1])/d.body[2];return e<1.16?l.z<0:others.some(q=>Math.hypot(l.x-q[0],l.y-q[1])<1.02*q[2]);};
   const row=(l,half)=>[l.x,l.y,l.a,l.s,l.al,l.R,l.th,half,l.h,l.sd,l.A,l.z<-.05&&under(l)?1:0];
   // Links truly pass through one another: over at one crossing, under at the next.
   const woven=L=>{const o=L.filter(l=>l.odd),e=L.filter(l=>!l.odd);return [...o.map(l=>row(l,1)),...e.map(l=>row(l,1)),...e.map(l=>row(l,-1)),...o.map(l=>row(l,-1))];};
   this.rear.visible=this.behind.fill(woven(d.links.filter(under)));
   this.fore.visible=this.shadow.visible=this.before.fill(woven(d.links.filter(l=>!under(l))));
   this.shadow.shader.uniforms.uSlip=[.03*d.body[2],.055*d.body[2]];
   this.shine.visible=this.lights.fill(d.lights);
   for(const m of [this.rear,this.fore,this.shine,this.shadow,this.warp])if(m)m.shader.uniforms.uT=d.t;
   Object.assign(this.box,{x:d.box[0],y:d.box[1],w:d.box[2],h:d.box[3],world:this.back.worldTransform});
   u.uW=blank;
   if(canWarp&&d.links.length&&this.all.fill(d.links.map(l=>row(l,0)))){
    const per=Math.min(d.scale*d.grid,level.warp/Math.max(d.box[2],d.box[3])),w=Math.max(8,Math.ceil(d.box[2]*per/32)*32),h=Math.max(8,Math.ceil(d.box[3]*per/32)*32);
    if(this.warpTo.width!==w||this.warpTo.height!==h)this.warpTo.resize(w,h);
    this.warp.visible=true;renderer.render(this.warp,{renderTexture:this.warpTo,clear:true,transform:new PIXI.Matrix(w/d.box[2],0,0,h/d.box[3],-d.box[0]*w/d.box[2],-d.box[1]*h/d.box[3])});
    u.uW=this.warpTo;
   }
   this.ground.shader.uniforms.uW=this.glow.shader.uniforms.uW=u.uW;this.count=d.links.length;
  }
  hide(){this.back.visible=this.front.visible=false;this.count=0;}
  destroy(){
   views.delete(this);
   for(const c of [this.back,this.front])if(!c.destroyed){c.parent?.removeChild(c);c.destroy({children:true});}
   this.warp?.destroy();this.warpTo?.destroy(true);
   for(const s of [this.all,this.behind,this.before,this.lights])try{s?.geometry.destroy();}catch{}
  }
 }

 // Shaders are compiled while nobody waits for them, off to the side where the driver can.
 async function compile(progs){
  const side=gl.getExtension("KHR_parallel_shader_compile"),made=[];
  if(side)for(const p of progs){                                    // the same source, once more by hand: the browser remembers the result
   const o=gl.createProgram(),s=[[gl.VERTEX_SHADER,p.vertexSrc],[gl.FRAGMENT_SHADER,p.fragmentSrc]].map(([k,src])=>{const x=gl.createShader(k);gl.shaderSource(x,src);gl.compileShader(x);gl.attachShader(o,x);return x;});
   (/\bin vec4 a,b,e;/.test(p.vertexSrc)?["a","aVertexPosition","b","e"]:["aVertexPosition"]).forEach((n,i)=>gl.bindAttribLocation(o,i,n));
   gl.linkProgram(o);made.push([o,s]);
  }
  for(let i=0;i<600&&made.some(([o])=>!gl.isContextLost()&&!gl.getProgramParameter(o,side.COMPLETION_STATUS_KHR));i++)await new Promise(r=>setTimeout(r,25));
  try{
   if(gl.isContextLost())throw Error("the graphics card is busy elsewhere");
   for(const p of progs){
    const s=new PIXI.Shader(p,{});renderer.shader.bind(s,true);const g=p.glPrograms[renderer.CONTEXT_UID]?.program;
    if(!g||!gl.getProgramParameter(g,gl.LINK_STATUS))throw Error("a shader did not compile: "+(g?gl.getProgramInfoLog(g):""));
    await new Promise(r=>setTimeout(r,0));
   }
  }finally{for(const [o,s] of made){for(const x of s)gl.deleteShader(x);gl.deleteProgram(o);}renderer.shader.reset();}
 }
 return {
  get lost(){return lost||gl.isContextLost();},quality,
  async warm({kind,style}){await compile([bodyProgram(style),P.shade(),P.spark(),...(canWarp?[P.warp()]:[]),floorProgram(kind)]);ready.add(floorKey(kind)).add("body-"+style);},
  async prepare({kind,style}){
   const want=[[floorKey(kind),()=>floorProgram(kind)],["body-"+style,()=>bodyProgram(style)]].filter(([k])=>!ready.has(k));
   if(want.length){await compile(want.map(([,p])=>p()));for(const [k] of want)ready.add(k);}
  },
  view:()=>new View(),
  links:()=>[...views].reduce((n,v)=>n+(v.count??0),0),bends:()=>canCopy,
  dispose(){for(const v of [...views])v.destroy();copy.destroy(true);blank.destroy(true);try{rect.destroy();}catch{}}
 };
}
