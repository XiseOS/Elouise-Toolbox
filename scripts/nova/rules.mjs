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
export function landing(caster){
 const scene=caster.parent,g=scene.grid.size;
 const steps=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
 for(const [dx,dy] of steps){
  const x=caster.x+(dx>0?caster.width:dx)*g,y=caster.y+(dy>0?caster.height:dy)*g;
  if(vacant(scene,x,y,1,1))return {x,y};
 }
 return null;
}
