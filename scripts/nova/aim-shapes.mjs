// What each choice of Nova's player looks like as light in the floor. Everything is in map coordinates.
import {chainLook} from "./chain-look.mjs";
const body=(t,o={})=>({kind:"mark",x:t.center.x,y:t.center.y,r:Math.min(t.w,t.h)/2,...o});
const vein=(a,b,o={})=>({kind:"vein",x:a.x,y:a.y,x2:b.x,y2:b.y,...o});
const range=(t,r,o={})=>({kind:"range",x:t.center.x,y:t.center.y,radii:Array(72).fill(r),...o});
/** The colours the table chose for the chains. */
function chains(){try{const p=chainLook().pal,c=i=>[p[i*3],p[i*3+1],p[i*3+2]];return [c(2),c(3)].flat().every(Number.isFinite)?[c(2),c(3)]:"nova";}catch{return "nova";}}
/** One of her powers. plan: null while no creature is pointed at | far: her range */
export function powerShapes(kind,t,plan,hits,far){
 if(!plan)return [range(t,far,{colour:"heal",strength:.7})];
 const {shape:s}=plan;
 if(kind==="laser")return [{kind:"lane",x:s.start.x,y:s.start.y,x2:s.end.x,y2:s.end.y,r:s.r},...hits.map(h=>body(h,{colour:"gold"}))];
 if(kind==="bind"){const c=chains(),zone={kind:"circle",x:s.end.x,y:s.end.y,r:s.r};
  return s.valid?[{...zone,colour:c},...hits.map(h=>body(h,{colour:c,tears:true}))]:[range(t,far,{colour:c,strength:.8}),{...zone,colour:"bad"}];}
 const colour=s.valid?"heal":"bad";
 return [...(s.valid?[]:[range(t,far,{colour:"heal",strength:.8})]),...hits.flatMap(h=>[vein(t.center,h.center,{colour}),body(h,{colour})])];
}
/** Those already chosen for a bubble. */
export function bubbleShapes(t,picks){
 const twice=picks.length===2&&picks[0]===picks[1];
 return (twice?picks.slice(0,1):picks).flatMap(h=>[vein(t.center,h.center,{colour:"heal"}),body(h,{colour:"heal",twice})]);
}
export const chainShapes=list=>list.map(({t,selected,hover})=>body(t,{colour:selected?"gold":chains(),twice:selected||hover,strength:selected||hover?1:.6}));
export const tile=(v,state,o={})=>({kind:"tile",x:v.point.x,y:v.point.y,w:2*Math.abs(v.point.x-v.x),h:2*Math.abs(v.point.y-v.y),state,...o});
/** One traveler of Star Passage: from where they stand to where they will land. */
export function tripShapes(t,v,i){
 const colour=i?"cyan":"gold",out=t?[body(t,{colour})]:[];
 if(v?.point){if(v.error)out.push(tile(v,"taken",{colour:"bad"}));else{if(t)out.unshift(vein(t.center,v.point,{colour}));out.push(tile(v,"chosen",{colour}));}}
 return out;
}
