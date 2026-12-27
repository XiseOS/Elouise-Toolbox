import {escapeDC,skills,penalties,degree} from "./chain-check.mjs";
const ID="elouise-toolbox";
export const chain=item=>item?.getFlag?.(ID,"novaChain");
export const bonds=actor=>Array.from(actor?.items??[]).filter(i=>i.type==="condition"&&chain(i)?.source);
export function offerFor(t,item){
 const bond=chain(item);
 return {token:t.id,item:item.id,cast:bond.cast??null,name:t.name};
}
// Recasting can renew the same condition item. Old messages must not release
// the new binding, even when both the token and the condition ID still match.
export function matchOffer(t,offer){
 return t?.id===offer?.token?bonds(t?.actor).find(i=>i.id===offer?.item&&(chain(i).cast??null)===offer?.cast):undefined;
}
function prepared(actor,key){
 const stat=actor.getStatistic?.(key)??actor.skills?.[key];
 const mod=[stat?.mod,stat?.check?.mod,stat?.totalModifier,stat?.value].find(Number.isFinite);
 return mod==null?null:{key,mod,stat};
}
export function escapeMethods(actor){
 const choices=Object.keys(skills).map(k=>prepared(actor,k)).filter(Boolean);
 // PF2e normally stores fists, claws and other unarmed attacks as strikes.
 // Read the prepared bonus without executing a Strike or dealing damage.
 let best=choices.find(c=>c.key==="unarmed");
 for(const strike of Array.isArray(actor.system?.actions)?actor.system.actions:[]){
  const item=strike.item,traits=item?.system?.traits?.value??[];
  if(!(item?.category==="unarmed"||item?.system?.category==="unarmed"||
       item?.isUnarmed===true||traits.includes?.("unarmed")||traits.has?.("unarmed")||item?.traits?.has?.("unarmed")))continue;
  const mod=[strike.totalModifier,strike.modifier,strike.mod].find(Number.isFinite);
  if(mod==null||best&&best.mod>=mod)continue;
  if(!best){best={key:"unarmed"};choices.push(best);}
  Object.assign(best,{mod,stat:null,detail:item.name});
 }
 return choices.sort((a,b)=>b.mod-a.mod);
}
const currentTurn=()=>{
 const c=game.combat;
 return c?.started&&c.turn!=null?[c.id,c.round,c.turn].join("/"):null;
};
function lockAfterCrit(t){
 const c=game.combat;
 if(!c?.started||c.turn==null)return null;
 const at=c.turns.findIndex(combatant=>combatant.tokenId===t.id&&(combatant.sceneId??combatant.scene?.id??c.scene?.id)===t.parent.id);
 if(at<0)return {turn:currentTurn()};
 return {combat:c.id,combatant:c.turns[at].id,round:c.round+(at<=c.turn?1:0)};
}
function waiting(lock){
 if(!lock)return false;
 if(lock.turn)return lock.turn===currentTurn();
 const c=game.combats.get(lock.combat);
 if(!c?.started||c.turn==null)return false;
 const at=c.turns.findIndex(unit=>unit.id===lock.combatant);
 return at>=0&&(c.round<lock.round||(c.round===lock.round&&c.turn<at));
}
export function escapeState(t,item){
 const last=chain(item)?.attempt;
 const step=last?.turn&&last.turn===currentTurn()?last.next:0;
 const locked=bonds(t.actor).some(i=>waiting(chain(i).attempt?.lock));
 return {methods:escapeMethods(t.actor),penalty:step,locked,turn:currentTurn(),revision:last?.id??null,last};
}
async function rollEscape(method,penalty){
 const {key,stat,mod}=method;
 let roll;
 const Modifier=game.pf2e.Modifier;
 if(typeof stat?.check?.roll==="function"&&(!penalty||typeof Modifier==="function")){
  const modifiers=penalty?[new Modifier({slug:"multiple-attack-penalty",label:"Multiple attack penalty",modifier:-penalty,type:"untyped"})]:[];
  roll=await stat.check.roll({dc:{value:escapeDC},skipDialog:true,createMessage:false,modifiers,
   extraRollOptions:["action:escape","action:escape:astral-chains","action:trait:attack"],traits:["attack"],target:null});
 }else{
  // Strikes don't expose a skill check. This uses their prepared modifier,
  // never their attack roll (which would aim at a creature's AC).
  roll=await new Roll("1d20 + @modifier - @penalty",{modifier:mod,penalty}).evaluate();
 }
 if(!roll)throw Error("Escape roll cancelled. The chains are unchanged.");
 const die=roll.dice?.find(d=>d.faces===20)?.total??roll.dice?.[0]?.total;
 if(!Number.isInteger(die)||die<1||die>20||!Number.isFinite(roll.total))throw Error("No valid Escape roll was returned.");
 const grade=[0,1,2,3].includes(roll.degreeOfSuccess)?roll.degreeOfSuccess:degree(die,roll.total);
 return {roll,result:{skill:key,penalty,die,total:roll.total,grade}};
}
export async function escapeBonds(t,pick){
 const item=matchOffer(t,pick);
 if(!item)throw Error("That binding is no longer active.");
 const {revision,locked,methods}=escapeState(t,item);
 if(revision!==pick.revision)throw Error("An Escape attempt already resolved. Check the latest result.");
 if(locked)throw Error("A critical failure prevents another Escape attempt until this creature’s next turn.");
 const method=methods.find(m=>m.key===pick.skill);
 if(!method||!penalties.includes(pick.penalty))throw Error("Choose an available Escape check and attack penalty.");
 const actor=t.actor,turn=currentTurn();
 const {roll,result}=await rollEscape(method,pick.penalty);
 const live=matchOffer(t,pick);
 if(!live||actor.uuid!==t.actor?.uuid||t.parent.tokens.get(t.id)!==t||
   (chain(live).attempt?.id??null)!==revision)throw Error("The binding changed during the roll. No chain was removed.");
 if(result.grade>=2){
  const removed=await actor.deleteEmbeddedDocuments("Item",[live.id]);
  if(!removed?.some(i=>i.id===live.id)||matchOffer(t,pick))throw Error("Escape succeeded, but Foundry could not remove this binding. Check the condition.");
 }else{
  const attempt={...result,id:foundry.utils.randomID(),turn,next:Math.min(10,pick.penalty+5),
   lock:result.grade===0?lockAfterCrit(t):null};
  await live.setFlag(ID,"novaChain",{...chain(live),attempt});
 }
 return {roll,result,otherChains:bonds(actor).length};
}
