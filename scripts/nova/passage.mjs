// Pick a traveler, then a tile. A second traveler can be selected before or after
// the first tile. Coordinates are always map points, never viewport pixels.
const Tau=2*Math.PI;
const color=i=>i?"#8cf8ff":"#ffda89";
const elem=(tag,cls,label)=>{
 const node=document.createElement(tag);node.className=cls;
 if(label!=null)node.textContent=label;
 if(tag==="button")node.type="button";
 return node;
};
export function itinerary(lookup,landing){
 let rows=[],history=[];
 const current=()=>rows.findIndex(r=>!r.point);
 function check(){
  const picked=rows.map(r=>lookup(r.id));
  const result=[];
  for(const [i,t] of picked.entries()){
   const row=rows[i];
   if(!t||t.error||t.key!==row.key)return t?.error||"A traveler moved or left. Undo that choice.";
   if(!row.point)return "Choose a landing for "+t.name+".";
   const dest=landing(row.id,row.point,result);
   if(!dest||dest.error)return dest?.error||"Choose an open tile.";
   result.push(dest);
  }
  return rows.length?null:"Select a willing character.";
 }
 function push(next){history.push(rows);rows=next;}
 function pick(id,p){
  if(id){
   const t=lookup(id);
   if(!t||t.error)return t?.error||"Choose a visible, willing character.";
   if(rows.some(r=>r.id===id||r.actor===t.actor))return "Choose a different traveler or click an open tile.";
   if(rows.length>=2)return "Two travelers selected. Undo to change one.";
   push([...rows,{id,key:t.key,actor:t.actor,name:t.name}]);return;
  }
  if(!rows.length)return "Select a willing character first.";
  const index=current();
  if(index<0)return "Choose another traveler or use Undo to change a landing.";
  const v=landing(rows[index].id,p,rows.filter(r=>r.point));
  if(!v||v.error)return v?.error||"Choose an open tile.";
  push(rows.map((r,j)=>index===j?{...r,...v,point:v.point}:r));
 }
 function choices(){
  return rows.map(({id,point,key})=>({id,point:{x:point.x,y:point.y},key}));
 }
 return {get rows(){return rows},get index(){return current()},pick,check,choices,
  get canUndo(){return history.length>0},back(){if(history.length)rows=history.pop()}};
}
function buildBar(mount,title,detail){
 const node=elem("div","nova-bubbles nova-route"+(mount===document.body?" nova-floating":""));
 const icon=elem("img","nova-ui-glyph");icon.alt="";icon.src=new URL("../../assets/nova/passage-orb.webp",import.meta.url).href;
 const body=elem("div","nova-bubble-copy"),heading=elem("div","nova-bubble-title",title);
 const sub=elem("span","nova-count",detail);
 const line=elem("div","nova-bubble-instruction");
 const actions=elem("div","nova-bubble-actions");
 node.setAttribute("role","group");node.setAttribute("aria-label",title);
 line.setAttribute("role","status");line.setAttribute("aria-atomic","true");
 heading.append(sub);body.append(heading,line);node.append(icon,body,actions);mount.append(node);
 const add=(name,cb,primary=false)=>{
  const button=elem("button",primary?"nova-heal-go":"",name);actions.append(button);button.onclick=cb;return button;
 };
 return {node,sub,add,say(msg,warn=false){
  line.textContent=msg;line.classList.toggle("nova-warning",!!warn);
 }};
}
export function choosePassage({lookup,landing,onCast,onCancel,mount=document.body}){
 const trip=itinerary(lookup,landing),bar=buildBar(mount,"Star Passage","2 actions");
 const undo=bar.add("Undo",back),cancel=bar.add("Cancel",onCancel),send=bar.add("Teleport",submit,true);
 let closed=false;
 function update(err){
  const n=trip.rows.length,pending=trip.index;
  bar.sub.textContent="2 actions · "+n+"/2";
  send.textContent=n===2?"Teleport both":"Teleport";
  send.disabled=!n||pending!==-1;undo.disabled=!trip.canUndo;
  const message=!n?"Select one or two willing characters.":pending>=0?
   "Choose an open tile for "+trip.rows[pending].name+" ("+(pending+1)+").":
   n===1?trip.rows[0].name+" ready. Add a traveler or teleport now.":
   trip.rows.map((r,i)=>(i+1)+" · "+r.name).join("     ");
  bar.say(err||message,!!err);
 }
 function back(){trip.back();update()}
 function submit(){
  if(closed)return;
  const error=trip.check();if(error)return update(error);
  const batch=trip.choices();remove();onCast(batch);
 }
 function key(e){
  if(e.target?.closest?.("input,textarea,select,button,[contenteditable=true]")||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
  if(!["Enter","Backspace"].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.key==="Enter")submit();else back();
 }
 function remove(){closed=true;bar.node.remove();document.removeEventListener("keydown",key,true)}
 document.addEventListener("keydown",key,true);update();
 return {trip,select:(id,p)=>{if(!closed)update(trip.pick(id,p))},remove,
  preview(p){if(!p||trip.index<0)return;return landing(trip.rows[trip.index].id,p,trip.rows.filter(r=>r.point))}};
}
// A GM invitation is local to the designated owner. No answer is a refusal.
export function answerPassage({name,landing,initial,onReply,mount=document.body}){
 const bar=buildBar(mount,"Travel with Nova?",name);
 let closed=false,dest=initial;
 const decline=bar.add("Decline",()=>answer(false));
 const accept=bar.add("Accept",()=>answer(true),true);
 function answer(yes){if(closed)return;closed=true;bar.node.remove();onReply(yes?dest.point:null)}
 function update(msg){
  accept.disabled=!!dest.error;
  bar.say(msg||dest.error||"Use the marked tile or click another open tile.",!!(msg||dest.error));
 }
 update();
 return {get dest(){return dest},preview:landing,select(p){const v=landing(p);if(!v||v.error)return update(v?.error||"Choose an empty tile.");dest=v;update()},
  decline:()=>answer(false),remove(){closed=true;bar.node.remove()}};
}
/** Where Nova arrives. */
export function chooseArrival({onSummon,onCancel,mount=document.body}){
 const bar=buildBar(mount,"Summon Nova","within 5 ft");
 bar.add("Cancel",onCancel);const go=bar.add("Summon here",onSummon,true);go.disabled=true;
 let last="";
 return {remove:()=>bar.node.remove(),
  place(top){bar.node.style.top=top?"min(90px,10vh)":"";bar.node.style.bottom=top?"auto":"";},
  say(text,warn=false,ready=false){const k=text+warn+ready;if(k===last)return;last=k;bar.say(text,warn);go.disabled=!ready;}};
}
export function waitingPassage({text,onCancel,mount=document.body}){
 const bar=buildBar(mount,"Star Passage","2 actions");
 bar.say(text);bar.add("Cancel",onCancel);
 return {remove:()=>bar.node.remove()};
}
function coin(c,p,i,r){
 const x=p.x,y=p.y-r-11;c.save();c.textAlign="center";c.textBaseline="middle";
 c.beginPath();c.arc(x,y,10.5,0,Tau);c.fillStyle="#130c26";c.fill();
 c.lineWidth=1.5;c.strokeStyle=color(i);c.stroke();c.fillStyle=color(i);
 c.font="bold 14px system-ui";c.fillText(String(i+1),x,y);c.restore();
}
export function marker(c,p,i,time,tile=false,ghost=false){
 if(!p||![p.x,p.y,p.r].every(Number.isFinite))return;
 const r=Math.max(11,p.r+3),col=p.error?"#ff879f":color(i);
 c.save();c.translate(p.x,p.y);
 if(tile&&p.w&&p.h){
  c.strokeStyle=col;c.lineWidth=1.6;c.fillStyle=col+"26";c.fillRect(-p.w/2,-p.h/2,p.w,p.h);c.strokeRect(-p.w/2,-p.h/2,p.w,p.h);
 }
 c.lineWidth=1.6;c.strokeStyle=col;c.beginPath();c.arc(0,0,r,0,Tau);c.stroke();
 c.rotate((i?-.72:.72)*time);c.fillStyle=col;c.shadowBlur=6;c.shadowColor=col;
 for(let j=0;j<4;j++){
  c.rotate(Tau/4);c.beginPath();c.moveTo(r-5,0);c.lineTo(r,3);c.lineTo(r+6,0);c.lineTo(r,-3);c.fill();
  c.beginPath();c.arc(0,0,r+4,.22,1.08);c.stroke();
 }
 c.restore();
 if(!ghost)coin(c,p,i,r);
}
export function route(c,a,b,i,time){
 if(!a||!b)return;
 c.save();const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),lift=Math.min(110,d*.19)*(i?1:-1);
 c.beginPath();c.moveTo(a.x,a.y);c.quadraticCurveTo(a.x+dx/2,a.y+dy/2+lift*2,b.x,b.y);
 c.setLineDash([2,8]);c.lineDashOffset=-time*19;c.strokeStyle=(b.error?"#ff879f":color(i))+"b8";c.lineWidth=1.65;c.stroke();
 c.fillStyle=color(i);
 for(let j=0;j<4;j++){
  const u=(time*.49+j/4)%1,x=a.x+dx*u,y=a.y+dy*u+4*u*(1-u)*lift;
  c.beginPath();c.moveTo(x,y-5);c.lineTo(x+2.9,y);c.lineTo(x,y+5);c.lineTo(x-2.9,y);c.fill();
 }
 c.restore();
}
export function paintPassage(c,picker,hover,mouse,source,project,t){
 const {trip}=picker;
 for(const [i,r] of trip.rows.entries()){
  const a=source(r.id),point=r.point?r:i===trip.index&&!hover?picker.preview(mouse):null;
  const b=point?.point&&project(point);
  if(b){route(c,a,b,i,t);marker(c,b,i,t,true,!r.point)}
  marker(c,a,i,t);
 }
 if(hover&&trip.rows.length<2&&!trip.rows.some(r=>r.id===hover))marker(c,source(hover),trip.rows.length,t,false,true);
}
