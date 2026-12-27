// Nova used to be her own module, "nova-axiom". Once that is off, the GM's client takes over what it left in the
// world: the Summon Nova macro, a Nova who is still out, her actor, and any Astral Chains still holding someone.
const OLD="nova-axiom",ID="elouise-toolbox";
const names={launcher:"novaLauncher",summon:"novaSummon",tokenId:"novaTokenId",scene:"novaScene",chain:"novaChain"};
const path=s=>typeof s==="string"?s.replace(/^modules\/nova-axiom\//,"modules/"+ID+"/assets/nova/"):s;
function taken(doc){
 const old=doc?.flags?.[OLD];
 if(!old)return null;
 const mine=doc.flags[ID]??{},out={};
 for(const [from,to] of Object.entries(names))if(old[from]!==undefined&&mine[to]===undefined)out["flags."+ID+"."+to]=old[from];
 return Object.keys(out).length?out:null;
}
export async function adoptNova(){
 let n=0;
 const change=async(doc,more={})=>{
  const flags=taken(doc);if(!flags)return;
  try{await doc.update({...flags,...more});n++;}catch(e){console.warn(ID+" | Nova: could not take over "+doc.uuid,e);}
 };
 const chains=async actor=>{for(const item of Array.from(actor?.items??[]))await change(item);};
 for(const macro of Array.from(game.macros))await change(macro,{img:path(macro.img)});
 for(const actor of Array.from(game.actors)){
  if(taken(actor))await change(actor,{img:path(actor.img),"prototypeToken.texture.src":path(actor.prototypeToken?.texture?.src)});
  await chains(actor);
 }
 for(const scene of Array.from(game.scenes))for(const token of Array.from(scene.tokens)){
  await change(token,{"texture.src":path(token.texture?.src)});
  if(!token.actorLink)await chains(token.actor);
 }
 if(n)console.log(ID+" | Nova: took over "+n+" documents from the nova-axiom module.");
}
