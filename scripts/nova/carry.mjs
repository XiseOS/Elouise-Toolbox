// When the chains tug at a creature its picture moves for that one drawing. This makes everything that is drawn over or
// around that picture move with it: our own looks (spirit form, glows), Sequencer's effects that are attached to it, and
// what other modules hang on a token. It is all put back as soon as it has been drawn, so nobody ever finds it moved.
const looks=new Set();
/** Another look of ours to take along: a function that gives the drawn parts it has for a token id. */
export const comesAlong=parts=>{looks.add(parts);};

// What Foundry itself hangs on a token: its bars, name and markers stay with the square.
const OWN=["border","bars","nameplate","tooltip","effects","targetArrows","targetPips","levelIndicator","turnMarker","voidMesh","ruler","controlIcon","hud"];
const WIDEST=3;                                                     // times the token: an aura wider than this lies on the map, and stays
const sizes=new WeakMap(),alive=o=>o&&!o.destroyed&&o.position&&o.scale;
function small(o,token){
 let size=sizes.get(o);
 if(size===undefined){
  try{const b=o.getLocalBounds();size=Math.max(b.width*Math.abs(o.scale.x),b.height*Math.abs(o.scale.y));}catch{size=0;}
  if(size>0)sizes.set(o,size);                                      // nothing loaded yet: asked again next time
 }
 return size<=WIDEST*Math.max(token.w,token.h);
}
function attached(token){
 const all=globalThis.Sequencer?.EffectManager?.effects;if(!all)return [];
 const uuid=token.document.uuid;
 return [...all].filter(e=>{const d=e?.data;return d?.attachTo?.active&&!d.stretchTo&&!d.screenSpace&&!d.screenSpaceAboveUI&&(d.source===uuid||e.source===token)&&alive(e)&&small(e,token);});
}
const linked=(o,token)=>o.object===token||o.objectToLink===token;
/** Each source on its own: another module's surprise must not stop the rest. */
const from=f=>{try{return f()??[];}catch{return [];}};
/** Moves a token's picture and all that belongs to it, turned and squeezed about its middle. Returns what put() needs. */
export function carry(token,{x,y,turn=0,wide=1,tall=1}){
 const mesh=token.mesh,at={x:mesh.position.x,y:mesh.position.y},c=Math.cos(turn),s=Math.sin(turn),moved=[],seen=new Set();
 const move=(o,ox=0,oy=0)=>{
  if(!alive(o)||seen.has(o))return;seen.add(o);
  const px=o.position.x,py=o.position.y,dx=(px+ox-at.x)*wide,dy=(py+oy-at.y)*tall;
  moved.push({o,x:px,y:py,r:o.rotation,sx:o.scale.x,sy:o.scale.y});
  o.position.set(at.x+x+c*dx-s*dy-ox,at.y+y+s*dx+c*dy-oy);o.rotation+=turn;o.scale.set(o.scale.x*wide,o.scale.y*tall);
 };
 move(mesh);
 for(const parts of looks)for(const o of from(()=>parts(token.id)))move(o);
 for(const o of from(()=>attached(token)))move(o);
 for(const o of from(()=>(canvas.primary?.children??[]).filter(o=>linked(o,token)&&small(o,token))))move(o);
 for(const o of from(()=>{const own=new Set(OWN.map(k=>token[k]));return token.children.filter(o=>!own.has(o)&&small(o,token));}))move(o,token.position.x,token.position.y);
 return moved;
}
/** Puts it all back. */
export function put(moved){for(const {o,x,y,r,sx,sy} of moved.splice(0).reverse())if(!o.destroyed){o.position.set(x,y);o.rotation=r;o.scale.set(sx,sy);}}
