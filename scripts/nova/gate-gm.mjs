// Invitations live only on the active GM. Resolve the map, owners, costs and
// destinations anew when the last answer arrives. No document is held open.
import {validate,approver,instructions,moveOptions} from "./passage-rules.mjs";
import {depart,interrupt} from "./travel.mjs";
import {actionRecord,spend} from "./actions.mjs";
const ID="elouise-toolbox",life=90000;
export function gateGM({mark,owns,ready,casting,lead,now,uid,whisper,enqueue,escapeHtml}){
 const pending=new Map();
 function clear(batch){
  clearTimeout(batch.timer);pending.delete(batch.id);
 }
 function send(users,flag,content){
  const whisper=[...new Set(users)];
  return ChatMessage.create({whisper,content,flags:{[ID]:{novaPassage:flag}}});
 }
 async function finish(batch,message){
  clear(batch);
  await send([batch.user.id,...batch.owners],{type:"end",id:batch.id},escapeHtml(message));
 }
 function check(batch){
  const d=game.scenes.get(batch.scene)?.tokens.get(batch.token);
  const s=d&&mark(d),user=game.users.get(batch.user.id);
  const caster=d?.parent.tokens.get(s?.caster);
  if(!lead()||!user?.active||!s||s.nonce!==batch.nonce||!caster?.actor||!owns(d,user)||!owns(caster,user)||
      !ready(d)||casting(d)||d.hidden||d.actor.system.attributes.hp.value<=0||d.actor.hasCondition("unconscious"))
   return {error:"Nova is unavailable or has already acted."};
  const record=actionRecord(d);
  if((record?.turn??null)!==batch.turn)return {error:"Nova’s turn changed. Choose the travelers again."};
  if(record?.spent>1)return {error:"Nova needs two actions for Star Passage."};
  if(now()>=batch.until)return {error:"The invitation expired."};
  // Whoever declined stays where they are. The others go.
  const going=batch.picks.map((p,i)=>i).filter(i=>!batch.stays?.has(i));
  const plan=validate(d,going.map(i=>batch.picks[i]));
  if(plan.error)return plan;
  const owners=plan.routes.map(({t})=>approver(t,game.users,game.users.activeGM,user)?.id);
  if(owners.some(o=>!o)||batch.owners&&going.some((i,n)=>batch.owners[i]!==owners[n]))return {error:"A traveler’s owner is offline or has changed."};
  return {d,s,record,owners,routes:plan.routes};
 }
 async function commit(batch){
  const v=check(batch);
  if(v.error)return finish(batch,v.error+" No actions spent.");
  const {d,s,routes,record}=v,begun=now();
  clear(batch);
  // Everyone has agreed, so the invitation can no longer run out.
  batch.until=Infinity;
  let result,moved=[],reason;
  try{
   await depart(d.parent,routes,async()=>{
    // About two seconds have passed. The field may have changed since departure.
    const live=check(batch);
    if(live.error){reason=live.error;throw Error(reason);}
    try{
     result=await d.parent.moveTokens(instructions(routes,batch.id),{...moveOptions,constrainOptions:{...moveOptions.constrainOptions}});
    }catch(e){console.error(ID,"Star Passage movement",e)}
    moved=routes.filter(r=>{
     const live=d.parent.tokens.get(r.id);
     return live&&live.x===r.x&&live.y===r.y;
    });
    if(!moved.length)throw Error("No one moved.");
   });
  }catch(e){
   if(!reason)console.error(ID,"Star Passage",e);
   if(!moved.length)return finish(batch,(reason??"Star Passage stopped.")+" No one moved and no actions were spent.");
  }
  if(moved.length!==routes.length)interrupt(d.parent,routes);
  const actions=spend(record,"passage");
  if(d.parent.tokens.get(d.id)&&mark(d)?.nonce===s.nonce)
   await d.setFlag(ID,"novaSummon",{...mark(d),nonce:uid(),actions,lastPassage:{start:begun,turn:record?.turn??null}});
  const names=moved.map(v=>escapeHtml(v.t.name)).join(" and ");
  const stayed=batch.stays.size?" "+[...batch.stays].map(i=>escapeHtml(batch.names[i])).join(" and ")+" would rather stay.":"";
  const left=actions?" · "+(3-actions.spent)+" action"+(actions.spent===2?"":"s")+" left":"";
  const issue=moved.length!==routes.length||!result||routes.some(r=>result[r.id]===false)?" Some movement was interrupted. Check the field.":"";
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:d.actor,token:d}),
   content:"<b>Star Passage · 2 actions</b>"+left+"<p>Nova transports "+names+"."+stayed+issue+"</p>",
   flags:{[ID]:{novaPassage:{type:"end",id:batch.id}}}});
 }
 async function start(d,picks,user,s,record){
  const old=Array.from(pending.values()).find(p=>p.scene===d.parent.id&&p.token===d.id);
  if(old&&old.nonce===s.nonce&&now()<old.until)return whisper(user,"Nova is waiting for an answer. Cancel that invitation before starting another.");
  if(old)await finish(old,"The previous invitation closed.");
  const id=uid().slice(0,12),batch={id,scene:d.parent.id,token:d.id,user,picks,nonce:s.nonce,turn:record?.turn??null,until:now()+life};
  const plan=check(batch);
  if(plan.error)return whisper(user,plan.error);
  batch.owners=plan.owners;
  batch.picks=plan.routes.map(({id,key,point})=>({id,key,point}));
  batch.names=plan.routes.map(({t})=>t.name);batch.stays=new Set();
  batch.accepted=plan.owners.map(o=>o===user.id);
  if(batch.accepted.every(Boolean))return commit(batch);
  pending.set(id,batch);
  batch.timer=setTimeout(()=>enqueue(()=>pending.has(id)&&lead()?finish(batch,"Star Passage expired. No actions spent."):clear(batch)),life);
  const common={id,scene:batch.scene,token:d.id,until:batch.until};
  try{
   await send([user.id],{...common,type:"waiting",recipient:user.id},"Star Passage · Waiting for consent.");
   for(const [i,row] of plan.routes.entries()){
    if(batch.accepted[i])continue;
    const recipient=plan.owners[i];
    await send([recipient],{...common,type:"offer",recipient,index:i,traveler:row.id,point:row.point},
      "<b>Star Passage</b> · Nova invites "+escapeHtml(row.t.name)+" to teleport. Answer in the window on your screen.");
   }
  }catch(e){console.error(ID,e);await finish(batch,"Invitation failed. No actions spent.")}
 }
 async function response(q,user){
  const batch=pending.get(q?.id);if(!user||!batch||!lead())return;
  if(q.cancel&&user.id===batch.user.id)return finish(batch,"Star Passage cancelled. No actions spent.");
  const i=q.index;
  if(!Number.isInteger(i)||batch.owners[i]!==user.id||batch.accepted[i])return;
  if(!q.point){
   batch.stays.add(i);
   if(batch.stays.size===batch.picks.length)return finish(batch,batch.names[i]+" would rather stay. No one moved and no actions were spent.");
  }
  const v=check(batch);
  if(v.error)return finish(batch,v.error+" No actions spent.");
  batch.accepted[i]=true;
  if(batch.accepted.every(Boolean))return commit(batch);
 }
 return {start,response};
}
