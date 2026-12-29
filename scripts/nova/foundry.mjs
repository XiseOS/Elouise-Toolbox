import {gateGM} from "./gate-gm.mjs";
import {site,traveler,sizeOf} from "./passage-rules.mjs";
import {chooseArrival,choosePassage,waitingPassage,paintPassage} from "./passage.mjs";
import {travelMs,travelling,isLanding,isPlaying,poseOf,clockOf,MAX_STOPS,goHome,homeBeats,initTravel,depart} from "./travel.mjs";
import {powers,planCast,shapeOf,vacant,landingSpots} from "./rules.mjs";
import {resolve,rollBeam,rollBubbles,expireChains,bonds,ownBonds,releasePlan,actionRecord,spend} from "./actions.mjs";
import {escapeDC,penalties,resultLine,outcome} from "./chain-check.mjs";
import {escapeBonds,escapeState,offerFor,matchOffer} from "./escape.mjs";
import {escapePanel} from "./escape-ui.mjs";
import {allocations} from "./healing.mjs";
import {showMenu,confirmEnd,prepareMenu,chooseBubbles,chooseChains} from "./ui.mjs";
import {setChainVolume,preloadFX,overMap,playFX,playScore,drawAura,drawBonds} from "./fx.mjs";
import {caption,drawAim,drawArrivals,drawBubbleChoices,drawChainChoice,ghost,marker,nova as novaPicture,route} from "./aim-look.mjs";
import {bubbleShapes,chainShapes,powerShapes,tile,tripShapes} from "./aim-shapes.mjs";
import {clearFloor,floorWorks,layFloor} from "./aim-floor.mjs";

import {novaLink} from "../shared/nova-link.js";
import {adoptNova} from "./adopt.mjs";
import {regatherSpirit} from "../thralls/system/spirit-form.js";
import {projectCast} from "./geometry.mjs";
import {prepareLaser,fireLaser,laserFailed} from "./space-laser.mjs";
import {askWilling} from "./invitation.mjs";
import {prepareImpacts,castImpact} from "./chain-impact.mjs";
import {prepareGlobs,spitGlobs,globsFailed} from "./healing-glob.mjs";
import {initRifts,prepareRifts,level as chainLevel,castRifts,struggle,letGo,holdRifts,boundInFull,startRifts,haltRifts,BEATS,FAIL_HIT,winSnaps,WIN_BURST,chainVolume,riftSpots} from "./astral-rifts.mjs";
const ID="elouise-toolbox",base="modules/"+ID+"/assets/nova/",portrait=base+"nova.webp";
// The standalone nova-axiom module does all of this too. While it is on, this copy stays asleep.
let awake=true;
const on=(event,fn)=>Hooks.on(event,(...args)=>awake?fn(...args):undefined);
const mark=d=>d?.getFlag(ID,"novaSummon");
const now=()=>game.time.serverTime;
const lead=()=>game.users.activeGM?.id===game.user.id;
const owns=(d,u)=>!!u&&(u.isGM||d?.actor?.testUserPermission(u,"OWNER"));
const uid=()=>foundry.utils.randomID();
const warn=m=>ui.notifications.warn(m);
const novaFor=d=>Array.from(d.parent.tokens).find(t=>mark(t)?.caster===d.id);
// How long ago something began, in ms. The server's clock can start over or lag when Foundry restarts, so a time saved
// earlier may lie in its future. What was already in the world when this page loaded is over, whatever the clock says.
const past=new Set();
function age(key,start){
 const n=now()-start;
 return past.has(key)||!Number.isFinite(n)||n<-5000?Infinity:Math.max(0,n);
}
const bornKey=d=>"born"+d.id+mark(d).born,endKey=d=>"end"+d.id+mark(d).ending,gateKey=(d,s)=>"gate"+d.id+s.lastPassage?.start;
Hooks.once("setup",()=>{
 for(const scene of game.scenes)for(const d of scene.tokens){
  const old=d.flags?.["nova-axiom"]?.summon;if(old)past.add("born"+d.id+old.born);
  const s=d.flags?.[ID]?.novaSummon??old;if(!s)continue;
  past.add("born"+d.id+s.born).add("end"+d.id+s.ending).add(gateKey(d,s));if(s.cast)past.add(s.cast.id);
 }
});
const leaving=d=>!!mark(d)?.ending&&age(endKey(d),mark(d).ending)<9000;
const ready=d=>!!mark(d)&&age(bornKey(d),mark(d).born)>=3800&&!leaving(d);
const casting=d=>{
 if(travelling(d.id))return true;
 const s=mark(d),c=s?.cast;
 return (!!c&&age(c.id,c.start)<(powers[c.kind]?.duration??0))||(!!s?.lastPassage&&age(gateKey(d,s),s.lastPassage.start)<travelMs);
};
const escapeHtml=s=>String(s).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
let queue=Promise.resolve(),menu,menuToken,aim,mouse,hud,frame;
const seen=new Set(),masked=new WeakMap();
function enqueue(job){queue=queue.then(job).catch(e=>{console.error(ID,e);warn(e.message);});return queue;}
function board(){return canvas.app?.canvas??canvas.app?.view;}
function project(p){
 const rect=board().getBoundingClientRect(),v=canvas.stage.toGlobal(p);
 return {x:rect.left+v.x*rect.width/canvas.app.screen.width,y:rect.top+v.y*rect.height/canvas.app.screen.height};
}
function scenePoint(e){
 const rect=board().getBoundingClientRect();
 return canvas.stage.toLocal({x:(e.clientX-rect.left)*canvas.app.screen.width/rect.width,y:(e.clientY-rect.top)*canvas.app.screen.height/rect.height});
}
function screen(t){
 const a=project(t.center),b=project({x:t.center.x+t.w/2,y:t.center.y});return {...a,r:Math.max(4,Math.hypot(b.x-a.x,b.y-a.y))};
}
// A travelling token is where Star Passage draws it, not where its document says. null while it is out of sight.
function drawn(t){
 if(!isPlaying(t.id))return {...screen(t),angle:0,alpha:1,face:1};
 const at=poseOf(t.id);if(!at)return null;
 const a=project(at),b=project({x:at.x+at.r,y:at.y});
 return {...at,x:a.x,y:a.y,r:Math.max(4,Math.hypot(b.x-a.x,b.y-a.y))};
}
function under(p){return canvas.tokens.placeables.slice().reverse().find(t=>t.visible&&t.bounds.contains(p.x,p.y));}
function whisper(user,content){return ChatMessage.create({whisper:[user.id],content:escapeHtml(content)});}
function releaseOwner(caster,state,user){
 if(user?.isGM)return true;
 if(!owns(caster,user))return false;
 const players=Array.from(game.users).filter(u=>!u.isGM&&owns(caster,u));
 const assigned=players.filter(u=>u.character?.id===caster.actorId);
 const candidates=assigned.length?assigned:players;
 const selected=candidates.find(u=>u.id===state.invoker)??candidates.sort((a,b)=>a.id.localeCompare(b.id))[0];
 return selected?.id===user.id;
}
function selected(){
 const list=canvas.tokens.controlled;
 if(list.length===1)return list[0].document;
 if(!list.length){const mine=canvas.tokens.placeables.filter(t=>game.user.character&&game.user.character.id===t.document.actorId);if(mine.length===1)return mine[0].document;}
}
async function request(d,kind,target){
 const gm=game.users.activeGM;if(!gm)return warn("An active GM is needed for Nova.");
 await ChatMessage.create({content:"Nova · "+escapeHtml(kind==="passage"?"Star Passage":kind==="unbind"?"Release Chains":powers[kind]?.name??kind),whisper:[gm.id],
  flags:{[ID]:{novaRequest:{scene:d.parent.id,token:d.id,kind,target,nonce:mark(d)?.nonce??null}}}});
}
async function dismiss(nova){
 const s=mark(nova);
 if(!s)return;
 const caster=nova.parent.tokens.get(s.caster);
 if(casting(nova))return warn("Wait for Nova’s power to finish.");
 if(!ready(nova))return warn("Nova is still arriving or departing.");
 if(!releaseOwner(caster,s,game.user))return warn("Elouise’s player or a GM can dismiss Nova.");
 stopAim();close();
 if(await confirmEnd()&&nova.parent.tokens.get(nova.id)&&mark(nova)?.born===s.born)await request(nova,"dismiss");
}
async function activate(){
 if(!canvas.ready)return warn("Select Elouise’s token.");
 const d=selected();if(!d?.actor||!owns(d,game.user))return warn("Select Elouise or her Nova.");
 const nova=mark(d)?d:novaFor(d);
 if(nova)return dismiss(nova);
 if(d.actor.hasCondition("unconscious"))warn("Elouise must be conscious to summon Nova.");
 else beginSummon(d);
}
/* ---- where she arrives: one of the places next to Elouise, chosen before anything plays ---- */
function beginSummon(d){
 if(!game.users.activeGM)return warn("An active GM is needed for Nova.");
 if(liveOffer)return warn("Finish your current invitation first.");
 if(!d.object?.visible)return warn("Select Elouise’s token.");
 close();stopAim();
 if(!arrivals(d).some(s=>s.free))return warn("Nova needs an empty space next to Elouise.");
 aim={t:d.object,kind:"summon",spot:null};
 aim.picker=chooseArrival({onCancel:stopAim,onSummon:()=>arrive(aim?.spot)});
 aim.picker.say("Click a glowing space next to Elouise.");
}
const arrivals=d=>landingSpots(d,t=>game.user.isGM||(!t.hidden&&!!t.object?.visible)).map(s=>{const g=d.parent.grid.size;return {...s,point:{x:s.x+g/2,y:s.y+g/2}};});
const inside=(s,p,g)=>p.x>=s.x&&p.x<s.x+g&&p.y>=s.y&&p.y<s.y+g;
function arrive(spot){
 const d=aim?.t.document;if(!d||!spot)return;
 const now_=arrivals(d).find(s=>s.x===spot.x&&s.y===spot.y);
 if(!now_?.free)return aim.picker.say("Something stands there. Choose a glowing space.",true);
 stopAim();request(d,"summon",{x:spot.x,y:spot.y}).catch(err=>warn(err.message));
}
function clickArrival(p){
 const d=aim.t.document,s=arrivals(d).find(s=>inside(s,p,d.parent.grid.size));
 if(!s)return aim.picker.say("Too far. Choose a glowing space next to Elouise.",true);
 arrive(s);
}
function paintArrival(c,ms){
 const d=aim.t.document;
 if(d.parent!==canvas.scene||!d.parent.tokens.get(d.id)||!aim.t.visible||novaFor(d)||d.actor?.hasCondition("unconscious")){stopAim();return;}
 const g=d.parent.grid.size,all=arrivals(d),at=mouse&&scenePoint({clientX:mouse.x,clientY:mouse.y}),over=at&&all.find(s=>inside(s,at,g));
 if(over)aim.spot=over;                                              // the last one pointed at stays chosen for the button and Enter
 else if(aim.spot)aim.spot=all.find(s=>s.x===aim.spot.x&&s.y===aim.spot.y)??null;
 const pick=aim.spot,low=all.length?Math.max(...all.map(s=>landingMarker(s)).map(p=>p.y+p.h/2)):0;aim.picker.place(low>innerHeight*.72);   // the bar never lies over a space
 if(pick)aim.picker.say(pick.free?"Nova arrives here. Click to summon her.":"Something stands there. Choose a glowing space.",!pick.free,pick.free);
 if(floorWorks()){if(pick?.free)standIn(c,pick,novaPicture(),ms);return all.map(s=>tile(s,!s.free?"taken":s===pick?"chosen":"open",!s.free&&s===pick?{colour:"bad"}:s.free&&pick?.free&&s!==pick?{strength:.42}:{}));}
 const shown=all.map(s=>({...landingMarker(s),free:s.free}));
 drawArrivals(c,screen(aim.t),shown,shown[all.indexOf(pick)]??null,ms/1000);
}
async function summon(d,user,at){
 if(novaFor(d)||mark(d)||d.actor.hasCondition("unconscious"))return;
 const spots=landingSpots(d),want=at&&Number.isFinite(at.x)&&Number.isFinite(at.y)?spots.find(s=>Math.hypot(s.x-at.x,s.y-at.y)<1):null;
 if(!spots.some(s=>s.free))return whisper(user,"Nova needs an empty space next to Elouise.");
 if(at&&!want?.free)return whisper(user,"Nova cannot arrive there. Summon her again and choose another space next to Elouise.");
 const {x,y}=want??spots.find(s=>s.free),pos={x,y};
 const tokenId=uid(),ownership={...d.actor.ownership};
 for(const u of game.users)if(!u.isGM&&owns(d,u))ownership[u.id]=3;
 const token={name:"Nova",actorLink:true,texture:{src:portrait},movementAction:"blink",width:1,height:1,disposition:d.disposition,sight:{enabled:true}};
 const actor=await Actor.create({name:"Nova",type:"npc",img:portrait,ownership,prototypeToken:token,
  flags:{[ID]:{novaTokenId:tokenId,novaScene:d.parent.id}},system:{details:{level:{value:15},alliance:d.actor.alliance},traits:{size:{value:"sm"}},
  attributes:{hp:{max:218,value:218},ac:{value:36},speed:{value:60}},perception:{mod:26},saves:{fortitude:{value:25},reflex:{value:29},will:{value:27}}}});
 try{
  const [created]=await d.parent.createEmbeddedDocuments("Token",[{...token,...pos,_id:tokenId,actorId:actor.id,elevation:d.elevation,hidden:d.hidden,
   ...(d.level?{level:d.level?.id??d.level}:{}),
   flags:{[ID]:{novaSummon:{caster:d.id,invoker:user.id,born:now(),nonce:uid()}},pf2e:{autoscale:false}}}],{keepId:true});
  if(!created.hidden)await ChatMessage.create({content:"Elouise summons Nova.",flags:{[ID]:{novaEntrance:{scene:d.parent.id,token:created.id,born:mark(created).born}}}});
 }catch(e){if(!d.parent.tokens.get(tokenId))await actor.delete();throw e;}
}
async function cleanActor(d){
 const actor=game.actors.get(d.actorId);
 if(actor?.getFlag(ID,"novaTokenId")===d.id&&actor.getFlag(ID,"novaScene")===d.parent.id)await actor.delete();
}
async function releaseChains(d,ids,user,s,record){
 if(record?.spent>=3)return whisper(user,"Nova has no action left to release chains this turn.");
 const plan=releasePlan(d,ids);
 if(!plan)return whisper(user,"The selection changed. Choose creatures still held by this Nova.");
 const freed=[];
 for(const {t,items} of plan){
  try{
   const removed=await t.actor.deleteEmbeddedDocuments("Item",items);
   if(removed.length)freed.push(t);
  }catch(error){console.error(ID,"Could not remove Astral Chains",error);}
 }
 if(!freed.length)return whisper(user,"No chains were removed. No action spent.");
 const actions=spend(record,"unbind");
 await d.setFlag(ID,"novaSummon",{...s,nonce:uid(),actions});
 const names=freed.map(t=>escapeHtml(t.name)).join(", ");
 const partial=freed.length<plan.length?" Some chains could not be removed.":"";
 const left=actions?" · "+(3-actions.spent)+" Nova action"+(actions.spent===2?"":"s")+" remaining":"";
 await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:d.actor,token:d}),
  content:"<b>Release Chains · 1 action</b>"+left+"<p>Nova lifts her chains from "+names+"."+partial+"</p>",
  flags:{[ID]:{novaUnbound:{scene:d.parent.id,start:now(),ids:freed.map(t=>t.id),cost:1}}}});
}
async function farewell(d){
 if(d.parent?.tokens.get(d.id)!==d||!mark(d)?.ending)return;
 const actor=d.parent.tokens.get(mark(d).caster)?.actor;
 if(actor&&!actor.hasCondition("unconscious"))await actor.increaseCondition("unconscious");
 await d.delete();
}
async function handle(q,user){
 const d=game.scenes.get(q.scene)?.tokens.get(q.token);if(!d?.actor||!owns(d,user))return;
 if(q.kind==="summon")return summon(d,user,q.target);
 if(q.kind==="escape")return resolveEscape(d,q.target,user);
 const s=mark(d);if(!s||s.nonce!==q.nonce)return;
 const caster=d.parent.tokens.get(s.caster);if(!caster?.actor||!owns(caster,user))return;
 if(q.kind==="dismiss"){
  if(!ready(d)||casting(d)||!releaseOwner(caster,s,user))return;
  // Nova goes home first. Elouise falls once her light has sunk in.
  await d.setFlag(ID,"novaSummon",{...s,nonce:uid(),ending:now()});
  setTimeout(()=>enqueue(()=>farewell(d)),d.hidden?0:homeBeats(d,caster).fall);
  return;
 }
 if((q.kind!=="passage"&&q.kind!=="unbind"&&!Object.hasOwn(powers,q.kind))||!ready(d)||d.actor.system.attributes.hp.value<=0||d.actor.hasCondition("unconscious"))return;
 if(casting(d))return whisper(user,"Nova is still channeling.");
 const record=actionRecord(d);
 if(q.kind==="passage")return gate.start(d,q.target,user,s,record);
 if(record&&s.lastPassage?.turn===record.turn&&q.kind!=="unbind"&&spend(record,q.kind).spent>3)
  return whisper(user,"Nova has too few actions left after Star Passage.");
 if(q.kind==="unbind")return releaseChains(d,q.target,user,s,record);
 const plan=planCast(d,q.kind,q.target);
 if(!plan?.shape.valid)return whisper(user,powers[q.kind].hint);
 const {shape,targets}=plan;
 const cast={kind:q.kind,start:now(),id:uid(),shape,ids:targets.map(t=>t.id)};
 await d.setFlag(ID,"novaSummon",{...s,nonce:uid(),cast,actions:spend(record,q.kind)});
 // Freeze the geometry and the affected creatures at the click. Apply results on impact.
 const apply=async()=>{
  if(!d.parent.tokens.get(d.id)||!mark(d))return;
  const lines=[],offers=[];
  const roll=q.kind==="heal"?await rollBubbles():q.kind==="laser"&&targets.length?await rollBeam():null;
  const living=cast.ids.map(id=>d.parent.tokens.get(id)).filter(target=>target?.actor&&!target.hidden);
  for(const {target,count} of allocations(living,t=>t.actor.uuid)){
   let outcome;
   try{
    outcome=await resolve(d,target,q.kind,roll,q.kind==="heal"?count:1);
    if(q.kind==="bind"){
     const item=ownBonds(d,target)[0];
     if(!item)throw Error("No Astral Chains condition was created.");
     offers.push(offerFor(target,item));continue;
    }
   }
   catch(error){console.error(ID,error);outcome="Could not resolve this creature. "+error.message;}
   lines.push("<b>"+escapeHtml(target.name)+"</b> · "+escapeHtml(outcome));
  }
  if(offers.length){
   const names=offers.map(o=>escapeHtml(o.name)).join(", ");
   const summary='<div class="nova-escape-summary"><b>Astral Chains · Escape DC '+escapeDC+
    '</b><p>Restrained · '+names+'.</p>Escape costs 1 action. Roll Athletics, Acrobatics or an unarmed check. Select the bound token and use <code>/nova-escape</code>.</div>';
   await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:d.actor,token:d}),
    content:summary+(lines.length?"<p>"+lines.join("<br>")+"</p>":""),
    flags:{[ID]:{novaEscapeOffers:{scene:d.parent.id,offers}}}});
   return;
  }
  const header="<b>"+powers[q.kind].name+"</b>"+(q.kind==="heal"?" · "+roll.total+" HP per bubble":roll?" · "+roll.total+" force":"");
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:d.actor,token:d}),content:header+"<p>"+(lines.join("<br>")||"No creatures caught.")+"</p>"});
 };
 setTimeout(()=>enqueue(apply),Math.max(0,cast.start+powers[q.kind].impact-now()));
}
const gate=gateGM({mark,owns,ready,casting,lead,now,uid,whisper,enqueue,escapeHtml});
let offers=[],liveOffer=null;
function landingMarker(v){
 if(!v?.point)return;
 const p=project(v.point),corner=project({x:v.x,y:v.y});
 const w=2*Math.abs(p.x-corner.x),h=2*Math.abs(p.y-corner.y);
 return {...p,r:Math.min(w,h)/2,w,h,error:v.error};
}
function beginPassage(t){
 const d=t.document;
 if(!owns(d,game.user)||!ready(d)||casting(d)||!t.visible)return;
 if(actionRecord(d)?.spent>1)return warn("Nova needs two actions for Star Passage.");
 if(!game.users.activeGM)return warn("An active GM is needed for Star Passage.");
 if(liveOffer)return warn("Finish your current invitation first.");
 const nonce=mark(d).nonce,find=id=>d.parent.tokens.get(id);
 aim={t,kind:"passage",nonce};
 aim.picker=choosePassage({
  lookup(id){const token=find(id);return token?.object?.visible?traveler(d,token):null;},
  landing:(id,p,prev)=>site(d,find(id),p,prev,false),
  onCancel:stopAim,
  onCast(picks){
   stopAim();
   if(!t.visible||!ready(d)||casting(d)||nonce!==mark(d).nonce)return warn("Nova changed. Make a fresh selection.");
   request(d,"passage",picks).catch(err=>warn(err.message));
  }
 });
}
async function replyOffer(q){
 const gm=game.users.activeGM;
 if(!gm)return warn("Nova needs an active GM. No travel requested.");
 await ChatMessage.create({whisper:[gm.id],content:"Star Passage · "+(q.cancel?"Cancelled":q.point?"Accepted":"Declined"),
  flags:{[ID]:{novaGateReply:q}}});
}
function finishOffer(){
 const state=liveOffer;liveOffer=null;
 if(state){clearTimeout(state.timer);state.picker?.remove();}
}
function answer(q){
 if(!liveOffer)return;
 const {event}=liveOffer;
 finishOffer();
 replyOffer({id:event.id,index:event.index,...q}).catch(e=>warn(e.message));nextOffer();
}
function nextOffer(){
 if(liveOffer||!offers.length)return;
 const e=offers.shift();
 if(e.until<=now())return nextOffer();
 close();stopAim();
 const scene=game.scenes.get(e.scene),nova=scene?.tokens.get(e.token),target=scene?.tokens.get(e.traveler);
 const state=liveOffer={event:e,nova,target};
 state.timer=setTimeout(()=>{if(liveOffer===state){finishOffer();nextOffer();}},Math.max(1,e.until-now()));
 if(e.type==="waiting"){
  state.picker=waitingPassage({text:"Waiting for the travelers to accept their tiles.",onCancel:()=>answer({cancel:true})});return;
 }
 if(!nova||!target||!owns(target,game.user))return answer({point:null});
 const route=src=>src?foundry.utils.getRoute?.(src)??src:null;
 state.picker=askWilling({name:target.name,picture:[target.texture?.src,target.ring?.subject?.texture,target.actor?.img].map(route),onReply:yes=>answer({point:yes?e.point:null}),
  onShow:()=>{const from=performance.now();playScore(base,[{clip:"invite",at:.42}],()=>(performance.now()-from)/1000);}});
}
function receiveOffer(msg){
 const e=msg.getFlag(ID,"novaPassage");
 if(!msg.author?.isGM||!e)return;
 if(e.type==="end"){
  offers=offers.filter(o=>o.id!==e.id);
  if(liveOffer?.event.id===e.id){finishOffer();nextOffer();}
 }else if(e.recipient===game.user.id&&["waiting","offer"].includes(e.type)&&e.until>now()){
  offers.push(e);nextOffer();
 }
}
// The picture of a creature, for the ghost of it that stands where it will arrive.
const faces=new Map();
function face(d){
 const src=d?.texture?.src;if(!src||!/\.(webp|png|jpe?g|avif|svg)(\?|$)/i.test(src))return null;
 let i=faces.get(src);if(!i){if(faces.size>40)faces.clear();i=new Image();i.src=src;faces.set(src,i);}
 return i;
}
/** Whoever will stand in this space, as a ghost of them. */
function standIn(c,v,img,ms){const p=landingMarker(v);if(!p||!img)return;c.save();c.translate(p.x,p.y);ghost(c,img,p.r*.9,ms/1000);c.restore();}

/** Her range on the screen, in pixels. */
function reachOf(t,kind){
 const p=shapeOf(t.document),a=project(p),b=project({x:p.x+powers[kind].range*canvas.grid.size/canvas.scene.grid.distance,y:p.y});return Math.hypot(b.x-a.x,b.y-a.y);
}
function castPoints(shape,targets){
 const a=project(shape.source),b=project({x:shape.source.x+1,y:shape.source.y});
 const list=projectCast(shape,targets.map(shapeOf),project,Math.hypot(b.x-a.x,b.y-a.y)),first=list.length-targets.length;
 targets.forEach((d,i)=>{list[first+i].id=d.id;});return list;
}
// The same active GM who resolves casts also rolls Escape. Other clients can
// choose a statistic, never the bonus, die, DC, degree or item to delete.
const cards=new Set();
function updateCards(){
 for(const card of cards){
  if(!card.root.isConnected)cards.delete(card);
  else card.refresh();
 }
}
function offerState(t,offer){
 const item=matchOffer(t,offer);if(!item)return null;
 const {methods,...rest}=escapeState(t,item);
 return {name:t.name,...rest,methods:methods.map(({key,mod,detail})=>({key,mod,detail}))};
}
function submitEscape(t,offer,pick){
 if(!t?.actor||!owns(t,game.user))return warn("Select a creature you control.");
 const target={...offer,...pick};
 if(!lead())return request(t,"escape",target);
 return enqueue(()=>handle({kind:"escape",scene:t.parent.id,token:t.id,target},game.user));
}
on("renderChatMessageHTML",(m,html)=>{
 if(!game.user.isGM||!m.author?.isGM)return;
 const data=m.getFlag(ID,"novaEscapeOffers");
 if(!Array.isArray(data?.offers)||!data.offers.length||!data.offers.every(o=>o?.token&&o?.item))return;
 const scene=game.scenes.get(data.scene);
 if(!scene)return;
 const token=offer=>scene.tokens.get(offer.token);
 const host=html.querySelector(".nova-escape-summary")??html.querySelector(".message-content")??html;
 if(host.querySelector(".nova-break"))return;
 // Keep unrelated chat content such as partial-cast warnings.
 if(host.classList.contains("nova-escape-summary"))host.replaceChildren();
 const card=escapePanel(host,data.offers,offer=>offerState(token(offer),offer),
  (offer,pick)=>Promise.resolve(submitEscape(token(offer),offer,pick)).catch(e=>warn(e.message)));
 cards.add(card);
});
for(const event of ["createItem","updateItem","deleteItem","updateActor","updateCombat","deleteCombat","deleteToken","canvasReady"]){
 on(event,()=>{if(cards.size)queueMicrotask(updateCards);});
}
async function resolveEscape(d,pick,user){
 let attempt;
 try{attempt=await escapeBonds(d,pick);}
 catch(error){return whisper(user,error.message);}
 const {roll,result,otherChains}=attempt,freed=result.grade>=2;
 const name=escapeHtml(d.name),users=Array.from(game.users).filter(u=>u.isGM||u.id===user.id).map(u=>u.id);
 const suffix=freed&&otherChains?" Another binding still holds this creature.":"";
 const line=freed&&otherChains?"One binding broke.":outcome(result.grade);
 updateCards();
 await ChatMessage.create({whisper:users,rolls:[roll],
  content:"<b>"+name+" · Escape · 1 action</b><p>"+escapeHtml(resultLine(result))+"</p><b>"+line+suffix+"</b>"});
 // The roll details stay private, but the same release cue is visible to the table.
 if(freed&&!d.hidden)await ChatMessage.create({
  content:"<b>"+name+"</b> breaks "+(otherChains?"one set of ":"")+"Nova’s Astral Chains.",
  flags:{[ID]:{novaUnbound:{scene:d.parent.id,start:now(),ids:[d.id],cost:0,escape:true}}}
 });
}
function escapeSelected(skill,penalty){
 const t=canvas.ready&&selected();
 if(!t?.actor||!owns(t,game.user))return warn("Select the creature held by Astral Chains.");
 const item=bonds(t.actor)[0];
 if(!item)return warn("No Astral Chains are holding this creature.");
 const state=escapeState(t,item);
 if(state.locked)return warn("Wait until this creature’s next turn to try Escape again.");
 if(!state.methods.length)return warn("This creature has no available Escape check.");
 const method=skill?state.methods.find(m=>m.key===skill):state.methods[0];
 const map=penalty==null?state.penalty:Number(penalty);
 if(!method||!penalties.includes(map))return warn("Choose Athletics, Acrobatics or Unarmed and a penalty of 0, 5 or 10.");
 return submitEscape(t,offerFor(t,item),{skill:method.key,penalty:map,revision:state.revision});
}
Hooks.once("init",()=>{
 awake=!game.modules.get("nova-axiom")?.active;
 if(!awake)return;
 game.modules.get(ID).nova={activate,escape:escapeSelected};
 initTravel(onTravel,regatherSpirit);initRifts(ID);setChainVolume(chainVolume);
});
Hooks.once("ready",async()=>{
 if(!awake)return;
 if(lead()){
  await adoptNova();
  // Foundry closed while Nova was on her way home: finish it.
  for(const scene of game.scenes)for(const d of Array.from(scene.tokens))if(mark(d)?.ending)enqueue(()=>farewell(d));
 }
 // Foundry is busy enough while it opens. Those who may dismiss her have that window made ready once she is here.
 setTimeout(()=>preloadFX(base),5000);
 if(lead()&&!game.macros.some(m=>m.getFlag(ID,"novaLauncher")))await Macro.create({name:"Summon Nova",type:"chat",command:"/nova-axiom",img:portrait,ownership:{default:2},flags:{[ID]:{novaLauncher:true}}});
});
on("chatMessage",(_,text)=>{
 const [cmd,skill,penalty]=text.trim().toLowerCase().split(/\s+/);
 if(!["/nova-axiom","/nova-escape"].includes(cmd)||(cmd==="/nova-axiom"&&skill))return;
 Promise.resolve(cmd==="/nova-axiom"?activate():escapeSelected(skill,penalty)).catch(e=>warn(e.message));return false;
});
on("createChatMessage",m=>{
 receiveOffer(m);
 const reply=m.getFlag(ID,"novaGateReply");
 if(reply&&lead())enqueue(()=>gate.response(reply,m.author));
 const released=m.getFlag(ID,"novaUnbound");
 if(released&&m.author?.isGM&&canvas.ready&&canvas.scene.id===released.scene&&now()-released.start<1100){
  const visible=()=>canvas.ready&&canvas.scene.id===released.scene?
    released.ids.map(id=>canvas.scene.tokens.get(id)?.object).filter(t=>t?.visible).map(screen):[];
  if(visible().length)freeOf(released,visible);
 }
 const event=m.getFlag(ID,"novaEntrance");
 if(event&&m.author?.isGM&&canvas.ready&&canvas.scene.id!==event.scene&&now()-event.born<3800)playFX("wake",()=>[],base,Math.max(0,now()-event.born));
 const q=m.getFlag(ID,"novaRequest");if(lead()&&q)enqueue(()=>handle(q,m.author));});
for(const event of ["updateCombat","deleteCombat","deleteCombatant","updateWorldTime"])on(event,()=>{if(lead())enqueue(expireChains);});
on("deleteToken",d=>{if(lead())enqueue(async()=>{
 if(mark(d)){
  await cleanActor(d);
  for(const t of d.parent.tokens){
   const linked=bonds(t.actor).filter(i=>i.getFlag(ID,"novaChain").source===d.uuid);
   if(linked.length)await t.actor.deleteEmbeddedDocuments("Item",linked.map(i=>i.id));
  }
  return;
 }
 const summon=novaFor(d);if(summon)await summon.delete();
});});

// Chains that break, or that Nova lifts. Where a creature's chains are drawn in full they end there, each in its own way.
function freeOf({ids,escape,start},visible){
 const solid=ids.filter(boundInFull),flat=ids.filter(id=>!solid.includes(id));
 if(flat.length&&chainLevel()!=="simple"){if(!solid.length)liftSound();}
 else if(flat.length)playFX("unbind",()=>{const all=visible();return all.length?flat.map(id=>canvas.scene.tokens.get(id)?.object).filter(t=>t?.visible).map(screen):[];},base,Math.max(0,now()-start),solid.length>0);
 if(!solid.length)return;
 if(!escape){for(const id of solid)letGo(id);liftSound();return;}
 for(const id of solid){
  const s=struggle(id,true);if(!s)continue;
  const snaps=winSnaps().slice(3-s.chains,-1).map(at=>({clip:"snap",at,volume:.6}));
  playScore(base,[{clip:"strain",at:0,volume:.6},...snaps,{clip:"burst",at:WIN_BURST},{clip:"close",at:WIN_BURST+.78,volume:.55}],s.clock);
 }
}
let lifted=-1e9;
function liftSound(volume=.68){
 const t=performance.now();if(t-lifted<600)return;lifted=t;       // many at once still make one sound
 playScore(base,[{clip:"unbind",at:.14,volume},{clip:"close",at:.88,volume:volume*.8}],()=>(performance.now()-t)/1000);
}
// A failed Escape: everyone who can see the creature sees it try, and sees the chains win.
on("updateItem",(item,changes)=>{
 if(!changes?.flags?.[ID]?.novaChain?.attempt||!canvas.ready)return;
 const last=item.getFlag(ID,"novaChain")?.attempt;if(!last||last.grade>=2)return;
 for(const t of canvas.tokens.placeables){
  if(!t.visible||!t.actor||t.actor.uuid!==item.parent?.uuid)continue;
  const s=struggle(t.id,false);
  if(s)playScore(base,[{clip:"strain",at:0,volume:.6},{clip:"yank",at:FAIL_HIT}],s.clock);
 }
});
function mask(t,ms){
 if(!t?.mesh||ms<=0)return;const mesh=t.mesh,old=masked.get(mesh);
 if(old)clearTimeout(old.timer);
 const original=old?.original??mesh.renderable;mesh.renderable=false;
 const timer=setTimeout(()=>{if(!mesh.destroyed)mesh.renderable=original;masked.delete(mesh);},ms);masked.set(mesh,{original,timer});
}
function cue(d){
 const s=mark(d),t=d.object;if(!s||!canvas.ready||canvas.scene.id!==d.parent.id||!t?.visible)return;
 if(leaving(d)){
  const caster=d.parent.tokens.get(s.caster),key=endKey(d);
  if(seen.has(key)||!caster?.object)return;
  seen.add(key);if(menuToken===t)close();if(aim?.t===t)stopAim();
  const gone=age(key,s.ending),{leap,land}=homeBeats(d,caster);
  goHome(t,caster.object,gone/1000);
  playScore(base,[{clip:"leave",at:leap/1000+.08},{clip:"arrive",at:land/1000}].filter(n=>n.at*1000>gone),inTime(d.id,gone/1000));return;
 }
 const old=age(bornKey(d),s.born),key="wake"+d.uuid+s.born;
 if(old<3800&&!seen.has(key)){
  preloadFX(base);if(owns(d,game.user))setTimeout(prepareMenu,4000);void prepareRifts();void prepareLaser();void prepareGlobs();void prepareImpacts();
  seen.add(key);mask(t,3540-old);playFX("wake",()=>t.visible?[screen(t)]:[],base,old);
 }
 const c=s.cast;
 if(!c?.shape||!Object.hasOwn(powers,c.kind)||seen.has(c.id)||age(c.id,c.start)>=powers[c.kind].duration)return;
 const visible=()=>c.ids.map(id=>d.parent.tokens.get(id)).filter(v=>v?.object?.visible);
 if(c.kind==="heal"&&!visible().length)return;
 seen.add(c.id);
 const round=o=>({x:o.center.x,y:o.center.y,r:Math.min(o.w,o.h)/2}),globs=()=>{const v=visible();return !t.visible||!v.length?null:{source:round(t),targets:v.map(d=>round(d.object))};};
 const kind=c.kind,chains=kind==="bind",began=performance.now()-age(c.id,c.start),since=()=>(performance.now()-began)/1000;
 // Each has its full drawing, and a plain one only for those who chose it or whose computer has no other.
 const plain=()=>chains?chainLevel()==="simple":kind==="laser"?laserFailed():kind==="heal"?globsFailed():true;
 const start=()=>chains?castRifts({id:c.id,shape:c.shape,ids:c.ids,nova:d.id,age:since()})
  :kind==="heal"?spitGlobs({id:c.id,where:globs,count:visible().length,stacked:c.ids.length===2&&c.ids[0]===c.ids[1],age:since()})
  :kind==="laser"&&fireLaser({id:c.id,shape:c.shape,age:since(),seen:()=>t.visible,targets:visible().map(v=>({x:v.object.center.x,y:v.object.center.y,r:Math.min(v.object.w,v.object.h)/2}))});
 const here=()=>canvas.ready&&canvas.scene.id===d.parent.id,last=chains?2:powers[kind].duration/1000-.5;let blow=false;
 const strike=()=>{blow=castImpact({id:c.id,beats:BEATS,age:since(),where:()=>{
  const v=visible();if(!here()||!t.visible&&!v.length)return null;const G=canvas.dimensions?.size??canvas.grid.size;
  return {cast:{x:c.shape.end.x/G,y:c.shape.end.y/G,r:c.shape.r/G},bodies:v.map(d=>{const o=round(d.object);return {x:o.x/G,y:o.y/G,r:Math.max(.25,o.r/G)};}),jets:riftSpots(v.map(d=>d.id))};
 }});};
 const full=!plain();
 if(full)playScore(base,chains?[{clip:"open",at:BEATS.burst},{clip:"boom",at:BEATS.burst,volume:.40},{clip:"boom",at:BEATS.lock,volume:.95},{clip:"lock",at:powers.bind.impact/1000}]:[{clip:kind,at:powers[kind].impact/1000}],since);
 else if(chains)playScore(base,[{clip:"lock",at:powers.bind.impact/1000}],since);
 let drawn=false;
 const begin=()=>{
  if(!here()||since()>last)return;
  if(!drawn&&plain()){
   playFX(kind,()=>{
    if(!here()||!t.visible)return [];
    const targets=visible();
    return kind==="heal"&&!targets.length?[]:castPoints(c.shape,targets);
   },base,age(c.id,c.start),chains||full);return;
  }
  drawn||=!!start();if(chains&&!blow)strike();
  if(drawn&&(!chains||blow||since()>1))return;
  // Something is still being made ready: it joins in as soon as it is.
  void(chains?prepareRifts():kind==="laser"?prepareLaser():prepareGlobs());if(chains)void prepareImpacts();setTimeout(begin,40);
 };
 begin();
}
on("drawToken",t=>cue(t.document));
on("refreshToken",t=>{if(mark(t.document)&&!seen.has("wake"+t.document.uuid+mark(t.document).born)&&age(bornKey(t.document),mark(t.document).born)<3800)cue(t.document);});
on("updateToken",cue);
on("preMoveToken",(d,m)=>{
 if(!["dragging","keyboard","api"].includes(m.method))return;
 if(bonds(d.actor).length){warn("Astral Chains · Escape DC "+escapeDC+". Use Roll Escape in chat or select the captive and type /nova-escape.");return false;}
 // The journey itself is setting this token down.
 if(isLanding(d.id))return;
 if(travelling(d.id)&&m.method!=="api")return false;
 if(!mark(d))return;
 if(!ready(d)||casting(d))return false;
 // With waypoints on the ruler, Foundry sends one move per stop. The first one speaks for the whole route.
 const {dest,via}=m.method==="api"?{dest:m.destination,via:[]}:routeOf(d,m);
 if(!dest||!Number.isFinite(dest.x)||!Number.isFinite(dest.y))return;
 // Any distance will do: each 60 ft is one more action, which the table keeps track of.
 if(!vacant(d.parent,dest.x,dest.y,d.width,d.height,d.id)){
  warn("Choose an empty space for Nova’s teleport.");return false;
 }
 // Moves made by a macro or another module go through as they are.
 if(m.method==="api"||(!via.length&&dest.x===d.x&&dest.y===d.y))return;
 blink(d,dest,via).catch(e=>{console.error(ID,e);warn(e.message);});
 return false;
});
// Where the ruler ends, and the stops the player set on the way. Squares merely passed through are not stops.
function routeOf(d,m){
 const real=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y),rest=(m.pending?.waypoints??[]).filter(real);
 const dest=rest.at(-1)??m.destination,all=[...(m.passed?.waypoints??[]),...(rest.length?[m.destination]:[]),...rest.slice(0,-1)];
 const via=[];let last=d;
 for(const p of all){
  const stop=p===m.destination||!p?.intermediate&&(p?.explicit||p?.checkpoint);
  if(!real(p)||!stop||p.x===last.x&&p.y===last.y)continue;
  via.push({x:p.x,y:p.y,elevation:p.elevation??d.elevation});last=p;
 }
 if(via.length&&real(dest)&&via.at(-1).x===dest.x&&via.at(-1).y===dest.y)via.pop();
 return {dest,via:via.slice(0,MAX_STOPS)};
}
// Hold Nova where she stands, play the journey, and move her while she is out of sight.
function blink(d,dest,via=[]){
 const {x,y}=dest,elevation=dest.elevation??d.elevation,nonce=mark(d).nonce;
 return depart(d.parent,[{t:d,x,y,via:via.map(p=>({x:p.x,y:p.y}))}],async()=>{
  if(d.parent.tokens.get(d.id)!==d||mark(d)?.nonce!==nonce)throw Error("Nova’s teleport was interrupted.");
  if(!vacant(d.parent,x,y,d.width,d.height,d.id))throw Error("Something is standing where Nova was about to land.");
  await d.move([{x,y,elevation,...(dest.level!=null?{level:dest.level}:{}),action:"blink",snapped:false}],
   {method:"api",animate:false,autoRotate:false,showRuler:false,pan:false,constrainOptions:{ignoreWalls:true,ignoreCost:true}});
  if(Math.abs(d.x-x)>=1||Math.abs(d.y-y)>=1)throw Error("Nova’s teleport was interrupted.");
 });
}
function canSee(t,p){
 if(!t?.visible||t.document.hidden||t.destroyed)return false;
 if(game.user.isGM||t.isOwner||!canvas.scene?.tokenVision)return true;
 return canvas.visibility?.testVisibility?.(p,{tolerance:2,object:t})??true;
}
// Runs once per journey on every client, as it starts.
const cues=new Map();
// The time a sound goes by: that of the animation on this screen, or the plain clock where none is playing.
function inTime(id,from=0){
 const began=performance.now()-from*1000;
 return n=>{
  const c=clockOf(id);
  if(n.stop&&!c?.stops)return null;                 // no ripple here, no sound for it
  return c?c.t:(performance.now()-began)/1000;
 };
}
function onTravel({scene,rows,beats,cancelled,ids}){
 if(cancelled){for(const id of ids){cues.get(id)?.();cues.delete(id);}return;}
 if(liveOffer&&liveOffer.event.scene===scene.id&&!rows.some(r=>r.t.id===liveOffer.event.token)&&
   (liveOffer.event.type==="waiting"||rows.some(r=>r.t.id===liveOffer.event.traveler))){finishOffer();nextOffer();}
 if(!canvas.ready||canvas.scene!==scene)return;
 if(rows.some(r=>menuToken===r.t.object))close();
 if(rows.some(r=>aim?.t===r.t.object))stopAim();
 const sees=({t},p)=>{const {w,h}=sizeOf(t);return canSee(t.object,{x:p.x+w/2,y:p.y+h/2});};
 if(!rows.some(r=>[{x:r.t.x,y:r.t.y},...(r.via??[]),r].some(p=>sees(r,p))))return;
 // One set of sounds for the whole group. The last to land gives the time.
 const last=beats.reduce((a,b,i)=>b.land>beats[a].land?i:a,0),{legs,land}=beats[last],lead=rows[last];
 const notes=[{clip:"leave",at:legs[0].start+.02},{clip:"arrive",at:land}];
 (lead.via??[]).forEach((p,i)=>{if(sees(lead,p))notes.push({clip:"stop"+(i%3+1),at:legs[i].land,volume:.6,stop:true});});
 const cue=playScore(base,notes,inTime(lead.t.id));
 for(const r of rows)cues.set(r.t.id,cue);
}
function stopAim(){aim?.picker?.remove();aim=null;if(!liveOffer)clearFloor("nova");}
function close(){menu?.remove();menu=null;menuToken=null;}
function caught(nova){
 if(!canvas.ready||canvas.scene.id!==nova.parent.id)return [];
 const actors=new Set(),rows=[];
 for(const t of canvas.tokens.placeables){
  if(!t.visible||!t.actor||t.document.hidden||actors.has(t.actor.uuid))continue;
  const chains=ownBonds(nova,t.document);
  if(!chains.length)continue;
  actors.add(t.actor.uuid);
  rows.push({id:t.id,name:t.document.name,key:t.actor.uuid+"/"+chains.map(i=>i.id).join("/")});
 }
 return rows;
}
function selectChains(t){
 close();stopAim();
 const d=t.document;
 if(!t.visible||!ready(d)||casting(d)||!owns(d,game.user))return;
 if(!caught(d).length)return warn("Nova has no creatures in chains.");
 if(actionRecord(d)?.spent>=3)return warn("Nova has no action left to release chains this turn.");
 aim={t,kind:"unbind"};
 aim.picker=chooseChains({
  targets:()=>caught(d),
  onRelease(ids){
   stopAim();
   if(t.visible&&ready(d)&&!casting(d))request(d,"unbind",ids).catch(err=>warn(err.message));
  },
  onCancel:stopAim
 });
}
// Elouise's command wheel opens right beside Nova, and the pointer sweeps across her to aim it.
const wheelOpen=()=>!!document.querySelector(".elouise-radial");
function open(t){
 if(wheelOpen()||aim||liveOffer||!canvas.ready||!t?.visible||masked.has(t.mesh)||casting(t.document)||!ready(t.document)||!owns(t.document,game.user))return;
 if(novaLink.steers(t.document.parent.tokens.get(mark(t.document).caster)?.actorId))return;   // whoever has Elouise's wheel finds all of it there
 if(menuToken===t&&menu?.element.isConnected)return;
 close();menuToken=t;
 const hp=t.actor.system.attributes.hp,state=mark(t.document);
 const canDismiss=releaseOwner(t.document.parent.tokens.get(state.caster),state,game.user);
 menu=showMenu(()=>canvas.ready&&t.visible&&ready(t.document)?screen(t):null,{hp:hp.value+" / "+hp.max,speed:"60 ft",ac:36},kind=>begin(t,kind),{
  available:()=>caught(t.document).length,
  onChains:()=>selectChains(t),
  onDismiss:canDismiss?()=>dismiss(t.document).catch(err=>warn(err.message)):null
 });
}
/** Aim one of her powers: from her own menu, or from Elouise's wheel. */
function begin(t,kind){
  close();if(kind==="passage")return beginPassage(t);aim={t,kind};if(kind==="bind"){void prepareRifts();void prepareImpacts();}if(kind==="laser")void prepareLaser();if(kind==="heal")void prepareGlobs();
  if(kind!=="heal")return ui.notifications.info(powers[kind].hint+" Press Escape or right-click to cancel.");
  aim.picker=chooseBubbles({
   lookup(id){
    const target=t.document.parent.tokens.get(id);
    if(!target?.object?.visible)return null;
    const plan=planCast(t.document,"heal",id);
    return plan?{name:target.name,key:target.actor.uuid,valid:plan.shape.valid}:null;
   },
   onCast(ids){
    stopAim();
    if(t.visible&&ready(t.document)&&!casting(t.document))request(t.document,kind,ids).catch(err=>warn(err.message));
   },
   onCancel:stopAim
  });
}
/* ---- Elouise's command wheel holds her too ---- */
const costs={laser:3,heal:2,bind:2,passage:2,unbind:1};
/** Bring her into view first, when she is off the screen. */
function inView(t){
 const p=screen(t),m=60;if(p.x>m&&p.y>m&&p.x<innerWidth-m&&p.y<innerHeight-m)return Promise.resolve();
 return canvas.animatePan({x:t.center.x,y:t.center.y,duration:350});
}
novaLink.state=actorId=>{
 if(!awake||!canvas.ready)return null;
 const mine=Array.from(canvas.scene.tokens).filter(d=>d.actorId===actorId&&owns(d,game.user)&&!mark(d));if(!mine.length)return null;
 const d=mine.find(novaFor)??mine[0],nova=novaFor(d);
 if(!nova){
  const why=d.actor?.hasCondition("unconscious")?"Elouise must be conscious to summon Nova":!game.users.activeGM?"The GM has to be online":!d.object?.visible?"Elouise is out of sight":"";
  return {here:false,why,summon:()=>beginSummon(d)};
 }
 const t=nova.object,hp=nova.actor?.system?.attributes?.hp,record=actionRecord(nova),left=record?Math.max(0,3-record.spent):null,travelled=!!record&&mark(nova).lastPassage?.turn===record.turn,held=caught(nova).length;
 const busy=liveOffer?"Finish the current invitation first":leaving(nova)?"Nova is on her way home":!ready(nova)?"Nova is still arriving":casting(nova)?"Nova is still channeling":!t?.visible?"Nova is out of sight":"";
 const down=hp?.value<=0||nova.actor?.hasCondition?.("unconscious")?"Nova has fallen":"";
 // off: it would be refused. low: she is short of actions, which the table may still allow.
 const check=kind=>{
  const short=left!=null&&costs[kind]>left?(left?"Nova has only "+left+" action"+(left===1?"":"s")+" left this turn":"Nova has no actions left this turn"):"";
  const off=busy||down||(kind==="unbind"?(!held?"No one is in her chains":short&&!left?short:""):kind==="passage"||travelled?short:"");
  return {cost:costs[kind],off,low:off?"":short};
 };
 return {here:true,token:t,name:nova.name,img:nova.texture?.src??portrait,hp:hp?.value??0,hpMax:hp?.max??0,left,held,busy,
  powers:Object.fromEntries(Object.keys(costs).map(k=>[k,check(k)])),
  use:async kind=>{await inView(t);if(kind==="unbind")selectChains(t);else if(t.visible&&ready(nova)&&!casting(nova)){stopAim();begin(t,kind);}},
  find:()=>{t.control({releaseOthers:true});return canvas.animatePan({x:t.center.x,y:t.center.y,duration:350});},
  sheet:()=>nova.actor?.sheet?.render(true),
  dismiss:releaseOwner(d,mark(nova),game.user)?()=>dismiss(nova).catch(err=>warn(err.message)):null};
};
on("hoverToken",(t,on)=>{if(on)open(t);});
on("controlToken",(t,on)=>{if(on)open(t);});
document.addEventListener("pointermove",e=>{
 mouse=canvas.ready&&e.target===board()?{x:e.clientX,y:e.clientY}:null;
 if(!aim&&mouse&&canvas.activeLayer===canvas.tokens)open(under(scenePoint(e)));
});
document.addEventListener("pointerdown",e=>{
 if(!canvas.ready||e.target!==board()||e.button!==0)return;
 const t=under(scenePoint(e));if(!aim){open(t);return;}
 e.preventDefault();e.stopImmediatePropagation();
 const {t:n,kind}=aim;
 if(kind==="summon"){clickArrival(scenePoint(e));return;}
 if(!ready(n.document)||casting(n.document)||!n.visible){stopAim();return;}
 if(kind==="passage"){aim.picker.select(t?.id,scenePoint(e));return;}
 if(kind==="heal"||kind==="unbind"){if(t)aim.picker.select(t.id);else stopAim();return;}
 const p=scenePoint(e),target={x:p.x,y:p.y};
 if(!planCast(n.document,kind,target,[])?.shape.valid)return warn(powers[kind].hint);
 stopAim();request(n.document,kind,target).catch(err=>warn(err.message));
},true);
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&aim?.kind==="summon"&&aim.spot&&!e.target.closest?.("input,textarea,button,[contenteditable]")){e.preventDefault();e.stopImmediatePropagation();arrive(aim.spot);return;}
 if(e.key==="Escape"){if(liveOffer)answer(liveOffer.event.type==="waiting"?{cancel:true}:{point:null});stopAim();close();}});
document.addEventListener("contextmenu",e=>{if(aim||liveOffer?.event.type==="waiting"){if(liveOffer)answer({cancel:true});stopAim();e.preventDefault();e.stopImmediatePropagation();}},true);
const REACH=2;                                                  // how far her light goes, in her own radii
let held=new Set(),looked=-1e9,shown="",painted=-1e9;
function paint(ms){
 frame=requestAnimationFrame(paint);if(!canvas.ready)return;
 if(menu&&wheelOpen())close();
 if(ms-looked>90){                                               // who is in chains: ten times a second is plenty
  looked=ms;held=new Set();
  for(const t of canvas.tokens.placeables)if(t.visible&&t.actor?.itemTypes?.condition?.some(i=>i.getFlag(ID,"novaChain")))held.add(t.id);
 }
 if(held.size)void prepareRifts();
 if(holdRifts(held))liftSound(.4);
 const tokens=canvas.tokens.placeables.filter(t=>t.visible&&(ready(t.document)||isPlaying(t.id)));
 if(!tokens.length&&liveOffer?.event.type!=="offer"&&aim?.kind!=="summon"){hud?.remove();hud=null;stopAim();close();clearFloor("nova");return;}
 if(!hud){hud=document.createElement("canvas");hud.style.cssText="position:fixed;pointer-events:none";overMap(hud);shown="";}
 const whole=!!(aim||liveOffer),lit=[],bound=[];let x0=innerWidth,y0=innerHeight,x1=0,y1=0;
 const place=(t,list)=>{
  const p=drawn(t),r=p&&p.r*REACH+4;if(!p||p.alpha<=0||p.x+r<0||p.y+r<0||p.x-r>innerWidth||p.y-r>innerHeight)return;
  list.push([t,p]);x0=Math.min(x0,p.x-r);y0=Math.min(y0,p.y-r);x1=Math.max(x1,p.x+r);y1=Math.max(y1,p.y+r);
 };
 for(const t of tokens)if(!masked.has(t.mesh))place(t,lit);
 for(const t of canvas.tokens.placeables)if(held.has(t.id)&&!boundInFull(t.id))place(t,bound);
 // The picture is only as large as what is in it, unless somebody is choosing.
 if(whole){x0=y0=0;x1=innerWidth;y1=innerHeight;}
 else if(!lit.length&&!bound.length){if(shown!=="none"){shown="none";hud.style.display="none";}clearFloor("nova");return;}
 else{x0=Math.max(0,Math.floor(x0));y0=Math.max(0,Math.floor(y0));x1=Math.min(innerWidth,x1);y1=Math.min(innerHeight,y1);}
 const key=[...lit,...bound].map(([,p])=>[p.x,p.y,p.r]).join()+whole+innerWidth+"x"+innerHeight;
 if(!whole&&key===shown&&ms-painted<12)return;                  // a fast screen needs no more than this while nothing moves
 shown=key;painted=ms;hud.style.display="";
 const dpr=whole?Math.min(2,Math.max(1,devicePixelRatio||1)):1,step=n=>whole?n:Math.ceil(n/64)*64,cw=step(x1-x0),ch=step(y1-y0),W=Math.round(cw*dpr),H=Math.round(ch*dpr);   // sharp while choosing
 if(hud.width!==W||hud.height!==H){hud.width=W;hud.height=H;hud.style.width=cw+"px";hud.style.height=ch+"px";}
 hud.style.left=x0+"px";hud.style.top=y0+"px";
 const c=hud.getContext("2d");c.setTransform(dpr,0,0,dpr,-x0*dpr,-y0*dpr);c.clearRect(x0,y0,cw,ch);
 for(const [t,p] of lit){
  const doc=t.document,tex=doc.texture;
  drawAura(c,p.x,p.y,p.r,ms/1000,{
   angle:p.angle+(doc.lockRotation?0:(doc.rotation||0)*Math.PI/180),face:p.face,
   sx:tex?.scaleX??1,sy:tex?.scaleY??1,alpha:(doc.alpha??1)*p.alpha,
   portrait:tex?.src?.split("?")[0].endsWith("nova.webp")??false
  });
 }
 for(const [,p] of bound)drawBonds(c,p,ms/1000,1,p.alpha);
 const shapes=aim||liveOffer?paintAim(c,ms,tokens):null;
 if(shapes?.length)layFloor("nova",{shapes});else clearFloor("nova");
}
/** What the one who aims sees. Gives back the light that belongs in the floor; where that cannot be drawn, all of it is drawn on the screen. */
function paintAim(c,ms,tokens){
 if(!aim)return;
 if(aim.kind==="summon")return paintArrival(c,ms);
 const inFloor=floorWorks();
 if(!tokens.includes(aim.t)||casting(aim.t.document)){stopAim();return;}
 if(aim.kind==="passage"){
  if(aim.nonce!==mark(aim.t.document)?.nonce){stopAim();return;}
  const at=mouse&&scenePoint({clientX:mouse.x,clientY:mouse.y});
  if(inFloor){
   const {trip}=aim.picker,hover=at&&under(at),find=id=>{const o=canvas.scene.tokens.get(id)?.object;return o?.visible?o:null;},out=[];
   for(const [i,row] of trip.rows.entries()){
    const who=find(row.id),v=row.point?row:i===trip.index&&at&&!hover?aim.picker.preview(at):null;
    out.push(...tripShapes(who,v,i));if(v?.point&&!v.error)standIn(c,v,face(who?.document),ms);
    if(trip.rows.length>1&&who){const p=screen(who);caption(c,{x:p.x,y:p.y-p.r-14},String(i+1));if(v?.point){const q=landingMarker(v);caption(c,{x:q.x,y:q.y-q.h/2-14},String(i+1));}}
   }
   if(hover&&trip.rows.length<2&&!trip.rows.some(row=>row.id===hover.id))out.push(...tripShapes(hover,null,trip.rows.length));
   return out;
  }
  paintPassage(c,aim.picker,at&&under(at)?.id,at,id=>{
   const t=canvas.scene.tokens.get(id)?.object;
   return t?.visible?{...screen(t),img:face(t.document)}:null;
  },landingMarker,ms/1000);
  return;
 }
 if(aim.kind==="unbind"){
  const picker=aim.picker,hover=mouse&&under(scenePoint({clientX:mouse.x,clientY:mouse.y}))?.id;
  if(inFloor)return chainShapes(picker.choices.map(({id})=>({t:canvas.scene.tokens.get(id)?.object,selected:picker.selected.has(id),hover:picker.focusId===id||hover===id})).filter(e=>e.t?.visible));
  for(const {id} of picker.choices){
   const target=canvas.scene.tokens.get(id)?.object;
   if(target?.visible)drawChainChoice(c,screen(target),ms/1000,picker.selected.has(id),picker.focusId===id||hover===id);
  }
  return;
 }
 const picks=aim.picker?.ids.map(id=>aim.t.document.parent.tokens.get(id)?.object).filter(o=>o?.visible)??[];
 const out=inFloor?bubbleShapes(aim.t,picks):null;
 if(inFloor&&picks.length===2&&picks[0]===picks[1]){const p=screen(picks[0]);caption(c,{x:p.x,y:p.y-p.r-16},"Double healing");}
 if(picks.length&&!inFloor)drawBubbleChoices(c,screen(aim.t),picks.map(screen),ms/1000);
 if(!mouse||aim.picker?.ids.length===2)return out;
 const point=scenePoint({clientX:mouse.x,clientY:mouse.y});
 if(picks.includes(under(point)))return out;
 const visible=canvas.tokens.placeables.filter(t=>t.visible).map(t=>t.document);
 const {kind,t}=aim;
 const plan=planCast(t.document,kind,kind==="heal"?under(point)?.id:point,visible);
 if(inFloor){
  if(!plan&&kind!=="heal")return out;
  const hits=plan?.targets.map(d=>d.object).filter(Boolean)??[],p=powers[kind],bad=plan&&!plan.shape.valid;
  if(plan){const q=kind==="bind"?project({x:plan.shape.end.x,y:plan.shape.end.y-plan.shape.r}):{...mouse},on=kind==="bind"?null:under(point);
   if(on){const h=screen(on);q.x=h.x;q.y=Math.min(q.y,h.y-h.r+(kind==="heal"?22:8));}   // words never lie on a creature
   caption(c,{x:q.x,y:q.y-(kind==="bind"?18:kind==="heal"?40:26)},bad?(plan.shape.distance>p.range?Math.ceil(plan.shape.distance)+" / "+p.range+" ft":"Outside the map"):kind==="heal"?"":hits.length?hits.length+" caught":"",bad);}
  return [...out,...powerShapes(kind,t,plan,hits,p.range*canvas.grid.size/canvas.scene.grid.distance)];
 }
 if(plan){
  drawAim(c,kind,castPoints(plan.shape,plan.targets),ms/1000,plan.shape.valid,plan.shape.distance,reachOf(t,kind));
 }else if(kind==="heal"){
  drawAim(c,"heal",[screen(t),{...mouse,r:16}],ms/1000,false,undefined,reachOf(t,kind));
 }
}
on("canvasReady",()=>{setTimeout(()=>{if(canvas.ready)floorWorks();},1200);startRifts();if(Array.from(canvas.scene.tokens).some(mark))setTimeout(()=>{if(canvas.scene?.tokens.some(d=>mark(d)&&owns(d,game.user)))void prepareMenu();void prepareRifts();void prepareLaser();void prepareGlobs();void prepareImpacts();},2500);cancelAnimationFrame(frame);frame=requestAnimationFrame(paint);for(const d of canvas.scene.tokens)cue(d);});
on("canvasTearDown",()=>{haltRifts();cancelAnimationFrame(frame);hud?.remove();hud=null;close();stopAim();seen.clear();
 for(const cue of cues.values())clearTimeout(cue);
 cues.clear();
 if(liveOffer){const cancel=liveOffer.event.type==="waiting";offers=[];answer(cancel?{cancel:true}:{point:null});}});
