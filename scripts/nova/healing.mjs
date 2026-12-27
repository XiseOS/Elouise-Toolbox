// One ID per bubble. A repeated ID spends both bubbles on the same recipient.
export const bubbleLimit=2;
export const bubbleFormula="6d8+15";
export function bubbleIds(value){
 const ids=typeof value==="string"?[value]:value;
 if(!Array.isArray(ids)||ids.length<1||ids.length>bubbleLimit)return null;
 for(const id of ids)if(typeof id!=="string"||!id.length)return null;
 return [...ids];
}

// Keep both paths for the animation. Group them only when writing HP.
export function allocations(targets,identity=t=>t){
 const groups=new Map();
 for(const target of targets){
  const key=identity(target);
  if(!groups.has(key))groups.set(key,{target,count:0});
  groups.get(key).count++;
 }
 return [...groups.values()];
}
export function healingResult(hp,maximum,roll,count){
 if(![hp,maximum,roll].every(Number.isFinite)||roll<0||![1,2].includes(count))throw Error("Invalid healing values.");
 const requested=roll*count;
 const restored=Math.max(0,Math.min(maximum-hp,requested));
 return {next:hp+restored,restored,requested};
}
