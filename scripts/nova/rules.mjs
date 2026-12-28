import {powers,area,overlaps} from "./geometry.mjs";
import {bubbleIds} from "./healing.mjs";
export {powers};
export function center(token){
 const g=token.parent.grid.size;
 return {x:token.x+token.width*g/2,y:token.y+token.height*g/2,elevation:token.elevation??0};
}
export function distance(scene,a,b){
 const factor=scene.grid.distance/scene.grid.size;
 return Math.hypot((a.x-b.x)*factor,(a.y-b.y)*factor,(a.elevation??0)-(b.elevation??0));
}

export const foot=scene=>scene.grid.size/scene.grid.distance;
export const shapeOf=d=>({...center(d),r:d.parent.grid.size*Math.min(d.width,d.height)/2});
const plane=d=>d.level?.id??d.level??null;
export function creature(nova,d){
 return !!d?.actor&&!d.hidden&&["npc","character","familiar"].includes(d.actor.type)&&plane(d)===plane(nova);
}
export function planCast(nova,kind,point,choices=nova.parent.tokens){
 const scene=nova.parent,source=shapeOf(nova);
 if(kind==="heal"){
  const ids=bubbleIds(point);
  if(!ids)return null;
  const targets=ids.map(id=>scene.tokens.get(id));
  if(!targets.every(t=>creature(nova,t)))return null;
  const shape=area(kind,source,shapeOf(targets[0]),foot(scene));
  if(!shape)return null;
  shape.distance=Math.max(...targets.map(t=>distance(scene,source,center(t))));
  shape.valid=shape.distance<=powers.heal.range+.001;
  return {shape,targets};
 }
 const shape=area(kind,source,point,foot(scene));
 if(!shape)return null;
 if(kind==="bind"&&!scene.dimensions.sceneRect.contains(point.x,point.y))shape.valid=false;
 const targets=shape.valid?Array.from(choices).filter(t=>
  !(kind==="laser"&&t.id===nova.id)&&creature(nova,t)&&overlaps(shape,shapeOf(t))):[];
 return {shape,targets};
}
export function vacant(scene,x,y,width,height,except){
 const g=scene.grid.size,rect=scene.dimensions.sceneRect;
 return rect.contains(x,y)&&rect.contains(x+width*g-.01,y+height*g-.01)&&!Array.from(scene.tokens).some(t=>
  t.id!==except && x<t.x+t.width*g && x+width*g>t.x && y<t.y+t.height*g && y+height*g>t.y);
}
/** Every place within 5 ft of the caster where Nova could arrive, straight neighbours first: [{x,y,free}].
 *  seen(token): leave out of the count whoever this returns false for (a player must not learn where hidden creatures stand). */
export function landingSpots(caster,seen=()=>true){
 const scene=caster.parent,G=scene.grid,g=G.size,R=scene.dimensions.sceneRect,out=[];
 const hidden=new Set(Array.from(scene.tokens).filter(t=>t.id!==caster.id&&!seen(t)).map(t=>t.id));
 const others=hidden.size?{grid:G,dimensions:scene.dimensions,tokens:Array.from(scene.tokens).filter(t=>!hidden.has(t.id))}:scene;
 const add=(x,y,far)=>{if(R.contains(x,y)&&R.contains(x+g-.01,y+g-.01)&&!out.some(o=>Math.hypot(o.x-x,o.y-y)<g*.4))out.push({x,y,far,free:vacant(others,x,y,1,1)});};
 if(G.type>1&&G.getCenterPoint){                                    // hexes: the ones that touch it
  const cx=caster.x+caster.width*g/2,cy=caster.y+caster.height*g/2,d=(Math.max(caster.width,caster.height)/2+.5)*g,n=caster.width>1?18:12;
  for(let i=0;i<n;i++){const a=i*2*Math.PI/n,q=G.getCenterPoint({x:cx+Math.cos(a)*d,y:cy+Math.sin(a)*d});
   if(Math.hypot(q.x-cx,q.y-cy)>g*.6)add(q.x-g/2,q.y-g/2,0);}
 }else{
  const small=caster.width<1||caster.height<1,on=(v,o)=>small?o+Math.floor((v-o)/g+1e-6)*g:v,X=on(caster.x,R.x),Y=on(caster.y,R.y);
  const w=Math.max(1,Math.ceil(caster.width)),h=Math.max(1,Math.ceil(caster.height)),n=Math.min(3,Math.max(1,Math.floor(5/(G.distance||5))));
  for(let j=-n;j<h+n;j++)for(let i=-n;i<w+n;i++){
   const dx=i<0?-i:i>=w?i-w+1:0,dy=j<0?-j:j>=h?j-h+1:0;if(!dx&&!dy)continue;
   add(X+i*g,Y+j*g,Math.max(dx,dy)*2+(dx&&dy?1:0));
  }
 }
 return out.sort((a,b)=>a.far-b.far);
}
