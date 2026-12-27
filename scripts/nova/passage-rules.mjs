import {creature} from "./rules.mjs";
import {bonds} from "./escape.mjs";
const ID="elouise-toolbox";
const plane=t=>t?.level?.id??t?.level??null;
const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
const overlaps=(a,b)=>a.x+a.w>b.x+.01&&a.y+a.h>b.y+.01&&a.x<b.x+b.w-.01&&a.y<b.y+b.h-.01;
export const travelKey=t=>JSON.stringify([t.uuid,t.actor.uuid,plane(t),t.x,t.y,t.elevation,t.width,t.height]);
export function traveler(nova,t){
 if(!t||t.parent!==nova.parent||!creature(nova,t))return {error:"Choose a visible character on this map."};
 if(t.id===nova.id||t.getFlag?.(ID,"novaSummon"))return {error:"Nova stays behind. Select someone else."};
 if(bonds(t.actor).length)return {error:"Release Astral Chains before teleporting "+t.name+"."};
 return {key:travelKey(t),actor:t.actor.uuid,name:t.name};
}
export function sizeOf(t){
 const g=t.parent.grid,z=t.getSize?.();
 return {w:z?.width??t.width*(g.sizeX||g.size),h:z?.height??t.height*(g.sizeY||g.size)};
}
export function site(nova,t,p,prior=[],hidden=true){
 const error=traveler(nova,t).error;
 if(error)return {error};
 if(!valid(p)||Math.abs(p.x)>1e8||Math.abs(p.y)>1e8)return {error:"Choose a tile on the field."};
 const sc=nova.parent,g=sc.grid,R=sc.dimensions.sceneRect,{w,h}=sizeOf(t);
 let x=p.x-w/2,y=p.y-h/2;
 if(!g.isGridless&&g.type!==0){
  if(t.width<=1&&t.height<=1&&g.getCenterPoint){
   const q=g.getCenterPoint(p);x=q.x-w/2;y=q.y-h/2;
  }else if(t.getSnappedPosition){
   const q=t.getSnappedPosition({x,y});x=q.x;y=q.y;
  }else{
   const W=g.sizeX||g.size,H=g.sizeY||g.size;
   x=R.x+Math.round((x-R.x)/W)*W;y=R.y+Math.round((y-R.y)/H)*H;
  }
 }
 x=Math.round(x);y=Math.round(y);
 const spot={x,y,w,h,point:{x:x+w/2,y:y+h/2}};
 if(!valid(spot)||!R.contains(x,y)||!R.contains(x+w-.01,y+h-.01))spot.error="Keep the whole token on the map.";
 else if(x===t.x&&y===t.y)spot.error="Choose a different tile.";
 else if(prior.some(other=>overlaps(spot,other)))spot.error="Give each traveler a separate landing.";
 else for(const other of sc.tokens){
  if(other.id===t.id||plane(other)!==plane(t)||(!hidden&&(other.hidden||!other.object?.visible)))continue;
  if(overlaps(spot,{x:other.x,y:other.y,...sizeOf(other)})){spot.error="That landing is unavailable. Try an open tile.";break}
 }
 return spot;
}
export function validate(nova,picks){
 if(!Array.isArray(picks)||!picks.length||picks.length>2)return {error:"Choose one or two travelers."};
 const ids=new Set(),routes=[];
 for(const a of picks){
  const t=typeof a?.id==="string"&&nova.parent.tokens.get(a.id);
  const v=traveler(nova,t);
  if(v.error)return v;
  if(ids.has(v.actor))return {error:"Select each traveler once."};
  if(a.key!==v.key)return {error:"A traveler moved or changed. Pick again."};
  const b=site(nova,t,a.point,routes);
  if(b.error)return b;
  ids.add(v.actor);
  routes.push({...b,t,id:t.id,key:v.key});
 }
 return {routes};
}
export function approver(t,users,gm,requester){
 const eligible=Array.from(users).filter(user=>!user.isGM&&t.actor.testUserPermission(user,"OWNER"));
 const assigned=eligible.filter(u=>u.character?.id===t.actorId);
 const pool=assigned.length?assigned:eligible;
 if(!pool.length)return gm;
 return pool.find(u=>u.active&&u.id===requester.id)??pool.find(u=>u.active)??null;
}
export function instructions(routes,batch){
 return Object.fromEntries(routes.map(({id,x,y},i)=>[id,{id:"NVG"+batch+i,
  destination:{x,y,action:"blink",snapped:false}}]));
}
export const moveOptions={animate:false,autoRotate:false,pan:false,method:"api",showRuler:false,split:true,
 constrainOptions:{ignoreCost:true,ignoreWalls:true}};
