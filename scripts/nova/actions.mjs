import {bubbleFormula,healingResult} from "./healing.mjs";
import {chain as boundBy,bonds} from "./escape.mjs";
import {escapeDC} from "./chain-check.mjs";
export {bonds};
const ID="elouise-toolbox";
// A condition belongs to a particular summoned token. Other restraints
// (including a second Nova's) must survive a selective release.
export function ownBonds(nova,t){
 if(!nova?.uuid||!t?.actor||t.parent!==nova.parent)return [];
 const conditions=t.actor.itemTypes?.condition??Array.from(t.actor.items??[]);
 return conditions.filter(i=>i.type==="condition"&&boundBy(i)?.source===nova.uuid);
}
export function releasePlan(nova,ids){
 const pool=nova.parent.tokens;
 if(!Array.isArray(ids)||!ids.length||ids.length>pool.size)return null;
 const seen=new Set(),plan=[];
 for(const id of ids){
  if(typeof id!=="string"||!id.length)return null;
  const t=pool.get(id);
  if(!t?.actor||t.hidden||seen.has(t.actor.uuid))return null;
  const items=ownBonds(nova,t);
  if(!items.length)return null;
  seen.add(t.actor.uuid);
  plan.push({t,items:items.map(i=>i.id)});
 }
 return plan;
}

// Keep a small Nova-only action record. Her initiative controls the refresh
// when she has her own entry, otherwise use Elouise's turn.
export function actionRecord(nova){
 const combat=game.combat;
 if(!combat?.started||!combat.turns?.length||combat.turn==null)return null;
 const state=nova.getFlag(ID,"novaSummon");
 const index=id=>combat.turns.findIndex(c=>c.tokenId===id&&(c.sceneId??c.scene?.id??combat.scene?.id)===nova.parent.id);
 let at=index(nova.id);
 if(at<0)at=index(state.caster);
 if(at<0)return null;
 const turn=combat.id+"/"+combat.turns[at].id+"/"+(combat.round-(combat.turn<at?1:0));
 const spent=state.actions?.turn===turn?state.actions.spent:0;
 return {turn,spent};
}
export function spend(record,kind){
 if(!record)return null;
 const cost={laser:3,bind:2,heal:2,unbind:1,passage:2}[kind];
 return {turn:record.turn,spent:record.spent+cost};
}
async function check(actor,stat,dc){
 const s=actor.getStatistic?.(stat)??actor.saves?.[stat];
 if(!s?.check)throw Error("This creature has no "+stat+" statistic.");
 const roll=await s.check.roll({dc:{value:dc},skipDialog:true,createMessage:false});
 if(!roll)throw Error("The "+stat+" roll was cancelled.");
 const total=roll.total,die=roll.dice?.[0]?.total;
 const raw=total>=dc+10?3:total>=dc?2:total<=dc-10?0:1;
 return {total,degree:roll.degreeOfSuccess??Math.max(0,Math.min(3,raw+(die===20?1:die===1?-1:0)))};
}
const grade=["critical failure","failure","success","critical success"];
async function restrain(nova,t){
 const combat=game.combat,turn=combat?.started&&combat.combatants.find(c=>c.tokenId===t.id&&(c.sceneId??c.scene?.id??combat.scene?.id)===t.parent.id);
 const data={source:nova.uuid,cast:foundry.utils.randomID(),attempt:null,combat:turn?combat.id:null,combatant:turn?turn.id:null,round:turn?combat.round+(combat.turns.indexOf(turn)<=combat.turn?1:0):0,until:game.time.worldTime+6};
 const existing=bonds(t.actor).find(i=>boundBy(i).source===nova.uuid);
 if(existing?.slug==="restrained"){await existing.setFlag(ID,"novaChain",data);return;}
 const base=game.pf2e.ConditionManager.getCondition("restrained").toObject();
 delete base._id;base.flags={...base.flags,[ID]:{novaChain:data}};
 await t.actor.createEmbeddedDocuments("Item",[base]);
 // Chains thrown before 0.4.2 only immobilized. Thrown again, they become the full thing.
 if(existing)await t.actor.deleteEmbeddedDocuments("Item",[existing.id]);
}
export async function rollBeam(){
 const Damage=CONFIG.Dice.rolls.find(r=>r.name==="DamageRoll");
 if(!Damage)throw Error("PF2e force damage roll is unavailable.");
 return new Damage("{12d6[force]}").evaluate();
}
export async function rollBubbles(){return new Roll(bubbleFormula).evaluate();}
export async function resolve(nova,t,kind,roll,count=1){
 if(kind==="bind"){
  await restrain(nova,t);
  return "Restrained by Astral Chains. Escape DC "+escapeDC+".";
 }
 const actor=t.actor,hp=actor.system.attributes.hp;
 if(kind==="heal"){
  const {next,restored,requested}=healingResult(hp.value,hp.max,roll.total,count);
  if(restored)await actor.update({"system.attributes.hp.value":next});
  const amount=count===2?"Double heal ("+roll.total+" × 2 = "+requested+"). ":"";
  return amount+"Restored "+restored+" HP."+(restored<requested?" At maximum HP.":"");
 }
 const save=await check(actor,"reflex",36);
 const result="Reflex "+save.total+" ("+grade[save.degree]+"). ";
 const mult=[2,1,.5,0][save.degree];
 if(!mult)return result+"0 damage.";
 const harm=mult===1?roll:roll.alter(mult,0);
 await actor.applyDamage({damage:harm,token:t,rollOptions:new Set(["item:trait:force"])});
 return result+harm.total+" force before resistances.";
}
export async function expireChains(){
 const seen=new Set();
 for(const scene of game.scenes)for(const d of scene.tokens){
  const a=d.actor;if(!a||seen.has(a.uuid))continue;seen.add(a.uuid);
  const expired=bonds(a).filter(i=>{
   const b=boundBy(i);if(!b.combat)return game.time.worldTime>=b.until;
   const c=game.combats.get(b.combat),unit=c?.combatants.get(b.combatant);
   return !c?.started||!unit||c.round>b.round||(c.round===b.round&&c.turn>c.turns.indexOf(unit));
  });
  if(expired.length)await a.deleteEmbeddedDocuments("Item",expired.map(i=>i.id));
 }
}
