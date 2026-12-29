// Where Astral Chains draws inside Foundry's own scene, shared by all of its styles:
//   under the tokens   the floor, bent and broken open
//   above the tokens   the chains and their light, below names, bars and the grid
// The floor is copied at the moment it has been drawn and no token has, so no picture of a token and nothing of the
// interface is ever bent, moved or drawn a second time.
const nothing=()=>{};
/** above: just over the tokens of that height, in the same layer of the scene as they are. */
export function primaryLayer(elevation,above=false){
 const c=new PIXI.Container(),primary=canvas.primary,P=globalThis.foundry?.canvas?.groups?.PrimaryCanvasGroup;
 c.sortLayer=(P?.SORT_LAYERS?.TOKENS??700)+(above?1:-3);c.sort=0;c.zIndex=0;c.elevation=elevation;
 primary.addChild(c);primary.sortDirty=true;return c;
}
/** low: a shared crack, whose light stays beneath every chain. */
export function frontLayer(low){
 const c=new PIXI.Container(),home=canvas.interface??canvas.stage;
 c.zIndex=low?-1e6-1:-1e6;c.astralLow=low;home.addChildAt(c,low?0:home.children.filter(o=>o.astralLow).length);if("sortDirty" in home)home.sortDirty=true;return c;
}
export const still=c=>{c.eventMode="none";c.interactiveChildren=false;c.calculateBounds=nothing;c._calculateBounds=nothing;return c;};
/** A copy of the floor, used by one drawing after another. */
export function floorCopy(renderer){
 const gl=renderer.gl,copy=PIXI.RenderTexture.create({width:8,height:8,resolution:1,scaleMode:PIXI.SCALE_MODES.LINEAR});
 let canCopy=true,checked=0;
 /** Copy what has been drawn so far under the box. False when copying does not work here, null when the box is off the screen. */
 function take(r,box,uniforms){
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
 return {take,texture:copy,works:()=>canCopy,destroy:()=>copy.destroy(true)};
}
/** Shaders are compiled while nobody waits for them, off to the side where the driver can. */
export async function compile(renderer,progs){
 const gl=renderer.gl,side=gl.getExtension("KHR_parallel_shader_compile"),made=[];
 if(side)for(const p of progs){                                     // the same source, once more by hand: the browser remembers the result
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

/** Keeps one effect's shaders ready. A failure that may well pass, such as a busy graphics card, is tried again a few times;
 *  only when that does not help either is it `failed`, and whoever asks turns to the plain look. */
export function keepReady(name,programs,stop=()=>{}){
 let ready=false,failed=false,warming=null,falls=0,rest=0;
 const me={
  get ready(){return ready&&!failed;},get failed(){return failed;},
  prepare(){
   const r=globalThis.canvas?.app?.renderer;if(failed||ready||!r)return Promise.resolve();
   if(r.context.webGLVersion!==2){failed=true;return Promise.resolve();}
   if(!warming&&performance.now()<rest)return Promise.resolve();
   return warming??=compile(r,Object.values(programs())).then(()=>{ready=true;},me.fail).finally(()=>{warming=null;});
  },
  fail(e){
   ready=false;failed=++falls>4;const wait=400*4**(falls-1);rest=performance.now()+wait;
   console.warn("Elouise Toolbox | "+name+(failed?" keeps its plain look on this system.":" starts afresh."),e);
   try{stop();}catch(err){console.warn("Elouise Toolbox |",err);}
   if(!failed)setTimeout(()=>void me.prepare(),wait+20);
  }};
 return me;
}
