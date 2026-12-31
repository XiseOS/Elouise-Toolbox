// What the Axiom asks of Elouise. When Nova goes home Elouise is Paralyzed, and this one paralysis is marked, so that it
// is told apart from any other: while she has it her token is fainter (spirit-form.js), and it ends when it is removed.
const ID="elouise-toolbox",FLAG="novaParalysis";
const ours=i=>i?.type==="condition"&&i.slug==="paralyzed"&&!!i.getFlag?.(ID,FLAG);
export const axiomParalysis=actor=>{for(const i of actor?.items??[])if(ours(i))return i;return null;};
/** Why she can't call Nova now, or "". */
export const helpless=actor=>actor?.hasCondition?.("unconscious")?"Elouise must be conscious to summon Nova":actor?.hasCondition?.("paralyzed")||axiomParalysis(actor)?"Elouise can’t summon Nova while she is paralyzed":"";
export async function payToll(actor){
 if(!actor||axiomParalysis(actor))return;
 const base=game.pf2e.ConditionManager.getCondition("paralyzed").toObject();
 delete base._id;base.flags={...base.flags,[ID]:{[FLAG]:true}};
 await actor.createEmbeddedDocuments("Item",[base]);
}
/** Calls back on every screen when it comes or goes. */
export function watchToll(f){for(const event of ["createItem","deleteItem"])Hooks.on(event,i=>{if(i?.parent&&ours(i))f();});}
