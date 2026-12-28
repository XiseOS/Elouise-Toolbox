// All lengths are in feet. The caller supplies scene units per foot.
export const powers={
 laser:{name:"Space Laser",range:100,width:15,impact:1900,duration:3600,hint:"Aim in any direction and click to fire a fixed 100 × 15 ft beam."},
 heal:{name:"Healing Bubble",range:60,impact:2210,duration:3260,hint:"Choose up to two creatures within 60 ft, or click one twice for double healing."},
 bind:{name:"Astral Chains",range:60,radius:20,impact:2100,duration:3600,hint:"Place the 20 ft radius within 60 ft. Everyone inside is chained, including allies."}
};
export const distance2D=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
export const finitePoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p.y);
export function area(kind,source,point,unit=1){
 if(!finitePoint(point)||!finitePoint(source)||!Number.isFinite(unit)||unit<=0||!Object.hasOwn(powers,kind))return null;
 const n=distance2D(source,point),power=powers[kind];
 if(!Number.isFinite(n))return null;
 if(kind==="laser"){
  if(n<.001*unit)return null;
  const ux=(point.x-source.x)/n,uy=(point.y-source.y)/n,offset=source.r??0;
  const start={x:source.x+ux*offset,y:source.y+uy*offset};
  const len=power.range*unit,end={x:start.x+ux*len,y:start.y+uy*len};
  return {kind,source,start,end,ux,uy,len,r:power.width*unit/2,valid:true};
 }
 return {kind,source,end:{x:point.x,y:point.y},r:kind==="bind"?power.radius*unit:point.r??0,valid:n<=power.range*unit+1e-6,distance:n/unit};
}
// A creature's round token must overlap the template. Tangent squares are safe.
export function overlaps(shape,p){
 if(!shape?.valid||!finitePoint(p))return false;
 const radius=Math.max(0,p.r??0);
 if(shape.kind==="bind")return distance2D(p,shape.end)<shape.r+radius-1e-7;
 if(shape.kind!=="laser")return false;
 const x=p.x-shape.start.x,y=p.y-shape.start.y;
 const forward=x*shape.ux+y*shape.uy,side=Math.abs(y*shape.ux-x*shape.uy);
 const a=Math.max(0,-forward,forward-shape.len),b=Math.max(0,side-shape.r);
 return radius>0?Math.hypot(a,b)<radius-1e-7:a===0&&b===0;
}
// Common renderer parameters for projected scene points and the practice field.
export function projectCast(shape,targets,project,scale){
 const map=p=>({...project(p),r:(p.r??0)*scale});
 if(shape.kind==="heal")return [map(shape.source),...targets.map(map)];
 const aim={...project(shape.end),r:shape.r*scale,valid:shape.valid};
 if(shape.kind==="laser")aim.start=project(shape.start);
 return [map(shape.source),aim,...targets.map(map)];
}
