import {drawOrb} from "./orbs.mjs";
import {bubbleLimit} from "./healing.mjs";
import {buttons as choices,design,paintBase,paintMenu,inviteScene,createPerformance,samplePerformance} from "./reactions.mjs";
const asset = name => new URL("../../assets/nova/"+name, import.meta.url).href;
const powers = [
  {id:"laser",name:"Space Laser",cost:"3 actions",range:"100 × 15 ft",art:"laser-card.webp",detail:"Aim in any direction. Nova crushes space into a small black hole in front of her, which swells twice and bursts into a fixed beam through every creature in its path for 12d6 force damage.",save:"Basic Reflex · DC 36"},
  {id:"heal",name:"Healing Bubble",cost:"2 actions",range:"60 ft",art:"heal-card.webp",detail:"Restore 6d8 + 15 HP to each of two creatures, or click one twice to double the roll. Healing stops at maximum HP."},
  {id:"bind",name:"Astral Chains",cost:"2 actions",range:"60 ft",art:"bind-card.webp",detail:"Everyone in the 20 ft circle is bound through their next turn. A captive can spend 1 action to Escape with Athletics, Acrobatics or an unarmed check.",save:"No initial save · Escape DC 36"},
  {id:"passage",name:"Star Passage",cost:"2 actions",range:"Anywhere on this map",art:"passage-card.webp",detail:"Choose one or two willing characters. Mark an open tile for each. Their players are asked whether they are willing. Whoever says no stays, and so does Nova.",save:"One or two travelers · 2 actions total"},
];
const stat = {id:"stats",name:"Nova",art:"nova.webp"};
function el(tag,cls,text) {
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
function icon(kind){
  const icon=el("canvas","nova-ui-glyph");
  icon.width=icon.height=180;icon.setAttribute("aria-hidden","true");
  const c=icon.getContext("2d");
  readArt(kind==="passage"?"passage-orb.webp":"orbs.webp").then(img=>kind==="passage"?c.drawImage(img,0,0,180,180):drawOrb(c,img,kind,90,90,180)).catch(()=>{
    c.fillStyle="#321852";c.beginPath();c.arc(90,90,81,0,Math.PI*2);c.fill();
    c.font="bold 80px Georgia, serif";c.fillStyle="#ffedc8";
    c.textAlign="center";c.textBaseline="middle";
    c.fillText(({stats:"?",laser:"✦",heal:"+",bind:"∞",passage:"✧"})[kind],90,91);
  });
  return icon;
}
function image(src,cls) {
  const img=el("img",cls);img.alt="";img.src=src;img.draggable=false;return img;
}
function clamp(n,lo,hi){return Math.max(lo,Math.min(n,Math.max(lo,hi)));}
let active=null,releasePromise=null;

// Picks are local until the player confirms. Resolve each token again at that point.
export function chooseBubbles({lookup,onCast,onCancel,mount=document.body}){
  const ids=[],root=el("div","nova-bubbles"+(mount===document.body?" nova-floating":""));
  const title=el("div","nova-bubble-title","Healing Bubble"),count=el("span","nova-count");
  const copy=el("div","nova-bubble-copy"),line=el("div","nova-bubble-instruction");
  const controls=el("div","nova-bubble-actions");
  const undo=el("button","","Undo"),cancel=el("button","","Cancel"),cast=el("button","nova-heal-go","Heal");
  let closed=false;
  root.setAttribute("role","group");root.setAttribute("aria-label","Healing Bubble targets");
  copy.setAttribute("role","status");copy.setAttribute("aria-atomic","true");
  for(const button of [undo,cancel,cast])button.type="button";
  title.append(count);copy.append(title,line);controls.append(undo,cancel,cast);
  root.append(icon("heal"),copy,controls);mount.append(root);
  function refresh(message=""){
    const picks=ids.map(lookup),n=picks.length;
    const names=picks.map(t=>t?.name||"Missing creature");
    const double=n===2&&!!picks[0]&&picks[0].key===picks[1]?.key;
    count.textContent=n+" / "+bubbleLimit;
    line.classList.toggle("nova-warning",!!message);
    line.textContent=message||(n===0?"Click two creatures within 60 ft, or one twice.":
      n===1?names[0]+" · Click again to double or choose another.":
      double?names[0]+" ×2 · Double healing":names.join("  +  ")+" · One bubble each");
    line.title=line.textContent;
    undo.disabled=!n;cast.disabled=!n;
    cast.textContent=n<2?"Heal":double?"Double heal":"Heal both";
  }
  function validate(keys){
    for(const id of keys){
      const target=lookup(id);
      if(!target){refresh("Choose a visible creature. Undo any missing target.");return false;}
      if(!target.valid){refresh(target.name+" is beyond 60 ft. Choose a closer creature.");return false;}
    }
    return true;
  }
  function select(id){
    if(closed)return;
    if(ids.length>=bubbleLimit)return refresh("Both bubbles assigned. Undo to change a target.");
    if(validate([id])){ids.push(id);refresh();}
  }
  function remove(){
    closed=true;root.remove();document.removeEventListener("keydown",key,true);
  }
  function submit(){
    if(closed||!ids.length||!validate(ids))return;
    remove();onCast([...ids]);
  }
  function pop(){if(!closed){ids.pop();refresh();}}
  function key(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||e.target?.isContentEditable||
       e.target?.closest?.("input,textarea,select")||
       (e.key==="Enter"&&root.contains(e.target)&&e.target.tagName==="BUTTON"))return;
    if(e.key!=="Enter"&&e.key!=="Backspace")return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==="Enter")submit();else pop();
  }
  undo.onclick=pop;cancel.onclick=onCancel;cast.onclick=submit;
  document.addEventListener("keydown",key,true);
  refresh();
  return {ids,select,remove};
}

export function chooseChains({targets,onRelease,onCancel,mount=document.body}){
  const root=el("div","nova-select-chains"+(mount===document.body?" nova-floating":""));
  const intro=el("div","nova-chains-intro"),copy=el("div"),title=el("div","nova-bubble-title","Release Chains");
  title.append(el("span","nova-cost","1 action"));
  const note=el("div","nova-bubble-instruction","Select names or chained tokens. Only your choices will be freed.");
  copy.append(title,note);intro.append(icon("bind"),copy);
  const list=el("div","nova-chain-names"),controls=el("div","nova-bubble-actions");
  const all=el("button","","Select all"),cancel=el("button","","Cancel"),cast=el("button","nova-release-go","Release selected");
  const count=el("span","nova-count");
  let closed=false,choices=[],focusId=null;
  const selected=new Set(),rows=new Map();
  for(const button of [all,cancel,cast])button.type="button";
  root.setAttribute("role","group");root.setAttribute("aria-label","Release Chains");
  list.setAttribute("role","group");list.setAttribute("aria-label","Creatures held by Nova");
  count.setAttribute("role","status");controls.append(count,all,cancel,cast);
  root.append(intro,list,controls);
  function refresh(){
    const n=selected.size;
    count.textContent=n+" of "+choices.length+" selected";
    cast.disabled=!n;
    all.textContent=n===choices.length?"Clear all":"Select all";
    for(const [id,b] of rows)b.setAttribute("aria-pressed",String(selected.has(id)));
  }
  function select(id){
    if(closed||!rows.has(id))return;
    if(selected.has(id))selected.delete(id);else selected.add(id);
    refresh();
  }
  function sync(){
    if(closed)return;
    const next=targets();
    if(!next.length){remove();onCancel();return;}
    if(next.length===choices.length&&next.every((v,i)=>v.id===choices[i].id&&v.name===choices[i].name&&v.key===choices[i].key))return;
    for(const old of choices)if(!next.some(v=>v.id===old.id&&v.key===old.key))selected.delete(old.id);
    focusId=null;choices=next;rows.clear();list.replaceChildren();
    for(const {id,name} of choices){
      const b=el("button","nova-captive",name);
      b.type="button";b.setAttribute("aria-label",name);b.onclick=()=>select(id);
      b.onpointerenter=b.onfocus=()=>{focusId=id;};
      b.onpointerleave=b.onblur=()=>{if(focusId===id)focusId=null;};
      rows.set(id,b);list.append(b);
    }
    refresh();
  }
  function remove(){
    closed=true;root.remove();clearInterval(timer);document.removeEventListener("keydown",key,true);
  }
  function submit(){
    if(closed||!selected.size)return;
    const ids=[...selected];sync();
    if(closed||ids.length!==selected.size)return;
    remove();onRelease(ids);
  }
  function key(e){
    if(e.key!=="Enter"||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target?.isContentEditable||
      e.target?.closest?.("input,textarea,select")||root.contains(e.target))return;
    e.preventDefault();e.stopImmediatePropagation();submit();
  }
  all.onclick=()=>{
    const full=selected.size===choices.length;
    selected.clear();if(!full)for(const {id} of choices)selected.add(id);
    refresh();
  };
  cancel.onclick=()=>{remove();onCancel();};cast.onclick=submit;
  const timer=setInterval(sync,250);
  mount.append(root);document.addEventListener("keydown",key,true);sync();
  return {remove,select,get choices(){return choices;},selected,get focusId(){return focusId;}};
}

export function showMenu(anchorCallback,stats,onPower,options={}){
  if(releasePromise)return null;
  if(active?.element.isConnected)return active;
  const root=el("div","nova-ui-orbit");
  root.setAttribute("role","group");root.setAttribute("aria-label","Nova’s Axiom");
  const buttons=new Map();
  let nextCheck=0,available=false,cardRelease=null;
  const release=el("button","nova-chain-shortcut","Release Chains · 1 action");
  release.type="button";release.hidden=true;root.append(release);
  function unbind(){remove();options.onChains?.();}
  release.onclick=unbind;
  function checkChains(){
    available=!!options.available?.();
    release.hidden=!available;
    if(cardRelease)cardRelease.hidden=!available;
  }
  let selected=null,card=null,frame=0,anchor,closed=false,lastVisit=performance.now(),pointer=null,touch=false;
  const handle={element:root,remove};
  active=handle;
  function remove(){
    if(closed)return;closed=true;cancelAnimationFrame(frame);root.remove();
    document.removeEventListener("pointermove",move,true);
    document.removeEventListener("pointerdown",outside,true);
    document.removeEventListener("keydown",key,true);
    if(active===handle)active=null;
  }
  function key(e){if(e.key==="Escape"){remove();}}
  function use(entry){remove();onPower(entry.id);}
  function choose(entry){
    lastVisit=performance.now();
    if(selected===entry)return;
    selected=entry;card?.remove();cardRelease=null;
    buttons.forEach((b,id)=>b.setAttribute("aria-expanded",String(id===entry.id)));
    card=el("section","nova-ui-card nova-ui-"+entry.id);card.setAttribute("aria-label",entry.name);root.append(card);
    const banner=el("div","nova-ui-banner");
    banner.append(image(asset(entry.art),"nova-ui-banner-art"));
    card.append(banner);
    const body=el("div","nova-ui-card-body");
    card.append(body);
    if(entry===stat){
      body.append(el("div","nova-ui-eyebrow","Level 15 · Axiom"),el("h3",null,"Nova"));
      const list=el("dl","nova-ui-stats");
      const values=typeof stats==="function"?stats():stats;
      for(const [name,value] of [["Health",values.hp],["Teleport",values.speed],["Armor Class",values.ac],["Axiom save DC",36]]){
        list.append(el("dt",null,name),el("dd",null,String(value??"—")));
      }
      body.append(list);
      if(options.onDismiss){
        const dismiss=el("button","nova-ui-use","Dismiss Nova…");
        dismiss.type="button";dismiss.onclick=()=>{remove();options.onDismiss();};body.append(dismiss);
      }
    }else{
      body.append(el("div","nova-ui-eyebrow",entry.cost+" · "+entry.range),el("h3",null,entry.name),el("p",null,entry.detail));
      if(entry.save)body.append(el("div","nova-ui-save",entry.save));
      const button=el("button","nova-ui-use","Use "+entry.name);
      button.type="button";button.addEventListener("click",e=>{e.stopPropagation();use(entry);});body.append(button);
      if(entry.id==="bind"&&options.onChains){
        cardRelease=el("button","nova-ui-use nova-free","Release Chains · 1 action");
        cardRelease.type="button";cardRelease.onclick=unbind;
        body.append(cardRelease);checkChains();
      }
    }
    position();
  }
  function insideAnchor(p){
    return anchor && Math.hypot(p.x-anchor.x,p.y-anchor.y)<=anchor.r+8;
  }
  function move(e){pointer={x:e.clientX,y:e.clientY};touch=e.pointerType==="touch";}
  function outside(e){
    touch=e.pointerType==="touch";move(e);
    if(root.contains(e.target)||insideAnchor(pointer))return;
    remove();
  }
  for(const entry of [...powers,stat]){
    const b=el("button","nova-ui-badge nova-ui-"+entry.id);
    b.type="button";b.setAttribute("aria-label",entry===stat?"Nova’s statistics":entry.name);
    b.setAttribute("aria-expanded","false");b.append(icon(entry.id));buttons.set(entry.id,b);root.append(b);
    b.addEventListener("pointerenter",e=>{if(e.pointerType!=="touch")choose(entry);});
    b.addEventListener("focus",()=>{if(!touch)choose(entry);});
    b.addEventListener("click",e=>{
      e.stopPropagation();
      if(entry!==stat&&(!touch||selected===entry)){use(entry);return;}
      choose(entry);
    });
  }
  function position(){
    anchor=anchorCallback();
    if(!anchor||!Number.isFinite(anchor.x)||!Number.isFinite(anchor.r)){remove();return;}
    const {x,y,r}=anchor,W=window.innerWidth,H=window.innerHeight;
    const size=Math.min(clamp(r*1.04,43,64),(H-14)/3.2),spacing=size+1,edge=Math.max(0,r)+size*.62;
    const rowY=clamp(y,spacing+size/2+4,H-spacing-size/2-4);
    const gateBelow=y+edge+size/2+5<H;
    const gateY=clamp(y+(gateBelow?edge:-edge),size/2+4,H-size/2-4);
    if(available){
      const w=release.offsetWidth,h=release.offsetHeight;
      const bottom=Math.max(gateY+size/2,rowY+spacing+size/2,y+r)+9;
      const top=Math.min(y-r,rowY-spacing-size/2,gateY-size/2)-h-9;
      release.style.left=clamp(x-w/2,4,W-w-4)+"px";
      release.style.top=clamp(bottom+h<H-5?bottom:top,4,H-h-4)+"px";
    }
    let selectedX=x,selectedY=y;
    for(const [i,entry] of [...powers,stat].entries()){
      const left=entry===stat;
      const below=entry.id==="passage";
      const bx=clamp(below?x:x+(left?-edge:edge)-(i===1||left?0:size*.10),size/2+3,W-size/2-3);
      const by=below?gateY:left?clamp(y,size/2+3,H-size/2-3):rowY+(i-1)*spacing;
      const b=buttons.get(entry.id);
      b.style.width=size+"px";b.style.height=size+"px";b.style.left=(bx-size/2)+"px";b.style.top=(by-size/2)+"px";
      if(entry===selected){selectedX=bx;selectedY=by;}
    }
    if(card){
      const cw=card.offsetWidth,ch=card.offsetHeight,pad=size/2+7;
      const onLeft=selected===stat;
      const preferred=onLeft?selectedX-pad-cw:selected?.id==="passage"?x+edge+pad:selectedX+pad;
      const alternate=onLeft?x+r+size+7:x-r-size-7-cw;
      const cx=clamp(preferred>=5&&preferred+cw<=W-5?preferred:alternate,5,W-cw-5);
      const cy=clamp(selectedY-Math.min(ch*.45,110),5,H-ch-5);
      card.style.left=cx+"px";card.style.top=cy+"px";
    }
  }
  function tick(now){
    if(now>=nextCheck){checkChains();nextCheck=now+250;}
    position();if(closed)return;
    if(pointer&&!touch){
      const hovered=insideAnchor(pointer)||root.contains(document.elementFromPoint(pointer.x,pointer.y));
      if(hovered)lastVisit=now;
      else if(now-lastVisit>500){remove();return;}
    }
    frame=requestAnimationFrame(tick);
  }
  document.body.append(root);position();
  if(!closed){
    document.addEventListener("pointermove",move,true);document.addEventListener("pointerdown",outside,true);
    document.addEventListener("keydown",key,true);frame=requestAnimationFrame(tick);
  }
  return handle;
}


const artNames={original:"dismiss.webp",stage:"star-stage.webp",keep:"keep-poses.webp",leave:"leave-poses.webp"};
let loading=null;
const bitmaps=new Map();
function readArt(name){
 if(bitmaps.has(name))return bitmaps.get(name);
 const job=new Promise((resolve,reject)=>{
  const photo=new Image();
  photo.onload=async()=>{
   // Pre-decode the large atlases before the dialog's first visible frame.
   try{await photo.decode?.();}catch{ /* Already loaded, drawImage can decode on demand. */ }
   resolve(photo);
  };
  photo.onerror=()=>{bitmaps.delete(name);reject(new Error("Cannot load "+name));};
  photo.src=asset(name);
 });
 bitmaps.set(name,job);
 return job;
}
export function prepareMenu(){
 for(const name of ["orbs.webp","passage-orb.webp","passage-card.webp"])void readArt(name).catch(()=>{});
 if(loading)return loading;
 loading=Promise.all(Object.entries(artNames).map(async([key,name])=>[key,await readArt(name)]))
  .then(Object.fromEntries).catch(e=>{loading=null;console.warn("Nova menu",e);return null;});
 return loading;
}

export function confirmEnd(){
 if(releasePromise)return Promise.resolve(false);
 return askNova({title:"Dismiss Nova?",note:"Nova will return to the stars. Elouise will fall unconscious when the Axiom ends.",picture:artNames.original,focus:"stay",escape:"stay",
  labels:choices.map(b=>b.label),plate:paintBase}).then(choice=>choice==="end");
}
const invitation="You feel a force attempt to pull you through space, are you willing?",invitePlate="willing-stage.webp";
/** Ask a player whether Nova may take their character along. onReply(true or false) is called once, never after remove(). */
export function askWilling({name,picture,onReply}){
 let gone=false,shut=null;
 const guest={image:null,x:0,y:0,w:1,h:1},job=new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error("no picture"));i.src=picture;});
 job.catch(()=>readArt("passage-orb.webp")).then(i=>{const w=i.naturalWidth||256,h=i.naturalHeight||256;Object.assign(guest,{image:i,w,h});}).catch(()=>{});
 (async()=>{
  while(releasePromise)await releasePromise;                      // one window at a time
  if(gone)return;
  const plate=await Promise.race([readArt(invitePlate).catch(()=>null),new Promise(r=>setTimeout(r,1500,null))]);
  while(releasePromise)await releasePromise;
  if(gone)return;
  let left=0;const scene=inviteScene(guest,()=>left?Math.min(1,(performance.now()-left)/520):0);
  const choice=await askNova({title:"Come with Nova?",note:invitation,who:name,picture:invitePlate,escape:"end",labels:["Yes","No"],
   plate:plate?c=>{c.clearRect(0,0,design.w,design.h);c.drawImage(plate,0,0,design.w,design.h);}:null,scene:(...a)=>{if(guest.image)scene(...a);},
   handle:close=>{shut=close;},parting:choice=>{if(choice==="stay"){left=performance.now();return 560;}return 0;}});
  if(!gone){gone=true;onReply(choice==="stay");}
 })().catch(e=>{console.warn("Nova invitation",e);if(!gone){gone=true;onReply(false);}});
 return {remove(){gone=true;shut?.();}};
}
/** The window with Nova in it. Resolves to "stay" (left button), "end" (right button) or what Escape stands for. */
function askNova({title:heading,note:words,who,picture:pictureName,focus=null,escape,labels,plate:paintPlate,scene,handle,parting}){
 active?.remove();
 const dlg=el("dialog","nova-ui-release");
 dlg.setAttribute("aria-labelledby","nova-release-title");
 dlg.setAttribute("aria-describedby","nova-release-note");
 const title=el("h2","nova-release-copy",who?heading+" ("+who+")":heading);
 title.id="nova-release-title";
 const note=el("p","nova-release-copy",words);
 note.id="nova-release-note";
 const picture=image(asset(pictureName),"nova-release-picture");
 const layer=el("canvas","nova-release-live");
 layer.setAttribute("aria-hidden","true");
 dlg.append(picture,layer,title,note);
 let hover=null,focused=null,keyboard=false,raf=0,stopped=false,render=null;
 const perf=createPerformance(),reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
 function update(){
  dlg.dataset.reaction=hover||(keyboard&&focused)||"idle";
  if(render){cancelAnimationFrame(raf);raf=requestAnimationFrame(render);}
 }
 dlg.addEventListener("keydown",e=>{
  if(e.key==="Escape"){
   e.preventDefault();e.stopPropagation();leave(escape);return;
  }
  if(e.key==="Tab"||e.key==="ArrowLeft"||e.key==="ArrowRight"){
   e.stopPropagation();
   keyboard=true;hover=null;
   if(e.key!=="Tab"){
    e.preventDefault();
    dlg.querySelector(e.key==="ArrowLeft"?"[value=stay]":"[value=end]").focus();
   }
   update();
  }
 });
 dlg.addEventListener("pointermove",e=>{
  if(e.pointerType==="touch"||leaving)return;
  const choice=e.target.closest?.(".nova-choice")?.value??null;
  if(keyboard||hover!==choice){keyboard=false;hover=choice;update();}
 });
 let leaving=false;
 /** Close with this answer, after its little farewell if it has one. */
 function leave(answer){
  if(leaving)return;leaving=true;const wait=render&&!reduced.matches?parting?.(answer)??0:0;
  if(wait){hover=answer;update();setTimeout(()=>dlg.close(answer),wait);}else dlg.close(answer);
 }
 if(!focus)dlg.tabIndex=-1;                   // it may appear while somebody types: no button is ready to be pressed
 dlg.addEventListener("cancel",e=>{e.preventDefault();leave(escape);});
 for(const [i,def] of choices.entries()){
  const button=el("button","nova-choice");
  button.type="button";button.value=def.id;button.autofocus=def.id===focus;
  button.setAttribute("aria-label",labels[i]);
  button.append(el("span","nova-release-copy",labels[i]));
  for(const [prop,px,total] of [["left",def.left,design.w],["top",def.top,design.h],["width",def.right-def.left,design.w],["height",def.bottom-def.top,design.h]]){
   button.style.setProperty("--region-"+prop,100*px/total+"%");
  }
  button.addEventListener("pointerenter",()=>{keyboard=false;hover=def.id;update();});
  button.addEventListener("pointerleave",()=>{if(hover===def.id&&!leaving){hover=null;update();}});
  button.addEventListener("focus",()=>{focused=def.id;update();});
  button.addEventListener("blur",()=>{if(focused===def.id)focused=null;update();});
  button.addEventListener("click",e=>{e.stopPropagation();leave(def.id);});
  dlg.append(button);
 }
 // Use the supplied artwork as a fallback on a slow connection.
 const showPicture=()=>{
  if(!stopped&&picture.naturalWidth&&!dlg.classList.contains("nova-playing"))dlg.classList.add("nova-has-art");
 };
 const fallback=setTimeout(()=>{
  if(picture.complete)showPicture();
  else picture.addEventListener("load",showPicture,{once:true});
 },400);
 dlg.classList.add("nova-pending");
 const showText=setTimeout(()=>dlg.classList.remove("nova-pending"),440);
 document.body.append(dlg);
 const run=prepareMenu();
 const start=performance.now();
 function refreshMotion(){update();}
 reduced.addEventListener?.("change",refreshMotion);
 releasePromise=new Promise(resolve=>{
  dlg.addEventListener("close",()=>{
   stopped=true;clearTimeout(fallback);clearTimeout(showText);
   cancelAnimationFrame(raf);reduced.removeEventListener?.("change",refreshMotion);
   render=null;dlg.remove();releasePromise=null;
   resolve(dlg.returnValue||escape);
  },{once:true});
  dlg.showModal();if(!focus)dlg.focus();
 });
 handle?.(()=>{if(dlg.open)dlg.close(escape);});
 run.then(art=>{
  if(!art||!paintPlate||stopped||!dlg.open)return;
  const plate=el("canvas");plate.width=design.w;plate.height=design.h;
  paintPlate(plate.getContext("2d"),art);
  clearTimeout(fallback);clearTimeout(showText);
  dlg.classList.add("nova-has-art");
  const ctx=layer.getContext("2d");
  let previous=-Infinity;
  render=now=>{
   if(stopped||!dlg.open)return;
   if(!reduced.matches)raf=requestAnimationFrame(render);
   if(!reduced.matches&&now-previous<1000/48)return;
   previous=now;
   const scale=Math.min(1,Math.max(1,dlg.clientWidth)*(window.devicePixelRatio||1)/design.w);
   const w=Math.round(design.w*scale),h=Math.round(design.h*scale);
   if(w!==layer.width||h!==layer.height){layer.width=w;layer.height=h;}
   ctx.setTransform(w/design.w,0,0,h/design.h,0,0);
   const t=Math.max(0,(now-start)/1000);
   const sample=samplePerformance(perf,dlg.dataset.reaction,t,reduced.matches);
   paintMenu(ctx,plate,art,sample,t,scene);
   if(!dlg.classList.contains("nova-playing")){
    dlg.classList.add("nova-playing");dlg.classList.remove("nova-pending");
   }
  };
  render(performance.now());
 });
 return releasePromise;
}
