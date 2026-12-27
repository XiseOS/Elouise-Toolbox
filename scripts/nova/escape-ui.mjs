import {escapeDC,skills,signed,threshold,penalties,resultLine} from "./chain-check.mjs";
const element=(tag,cls,text)=>{
 const n=document.createElement(tag);n.className=cls;
 if(text!=null)n.textContent=text;
 return n;
};
function picker(label,options,initial){
 const s=element("select","nova-break-input");
 s.setAttribute("aria-label",label);s.title=label;
 for(const {text,value,title} of options){
  const opt=element("option","",text);opt.value=value;
  if(title)opt.title=title;s.append(opt);
 }
 s.value=initial;
 return s;
}
// All bonuses and control state are computed on the GM's client. They never
// appear in the public cast message's HTML or flags.
export function escapePanel(mount,offers,read,submit){
 const root=element("section","nova-break");
 root.setAttribute("aria-label","Astral Chains escape checks");
 const banner=element("div","nova-break-art");
 const title=element("div","nova-break-heading");
 title.append(element("strong","","Astral Chains"),element("span","","Escape · 1 action · Attack"));
 banner.append(title,element("b","nova-break-dc","DC "+escapeDC));root.append(banner);
 const views=offers.map(offer=>{
  const row=element("div","nova-break-row");
  root.append(row);
  let snapshot,waiting=false,selected=null,penalty,previous;
  function refresh(){
   const data=read(offer);
   const id=JSON.stringify([data,waiting]);
   if(snapshot===id)return;
   snapshot=id;row.replaceChildren();
   const name=data?.name??offer.name,heading=element("div","nova-break-line");
   heading.append(element("strong","",name));row.append(heading);
   if(!data){
    heading.append(element("span","nova-break-clear","Binding ended"));
    return;
   }
   if(data.last){
    const summary=element("div","nova-break-result",resultLine(data.last));
    row.append(summary);
   }
   if(data.locked||!data.methods.length){
    row.append(element("div","nova-break-notice",data.locked?"No more Escape attempts until the next turn.":"No Escape modifier is available."));
    return;
   }
   const attemptKey=[data.turn,data.revision].join("/");
   if(previous!==attemptKey||penalty==null){penalty=data.penalty;previous=attemptKey;}
   if(!data.methods.some(m=>m.key===selected))selected=data.methods[0].key;
   const need=element("span","nova-break-need");
   heading.append(need);
   const line=element("div","nova-break-picks");
   const choice=picker("Escape check for "+name,data.methods.map(m=>({
    text:skills[m.key]+" "+signed(m.mod),value:m.key,title:m.detail||skills[m.key]})),selected);
   const map=picker("Multiple attack penalty for "+name,penalties.map(p=>({value:p,text:"MAP "+(p?"−"+p:"0")})),penalty);
   map.title="Multiple attack penalty. Include earlier attacks this turn.";
   const button=element("button","nova-break-roll",waiting?"Rolling…":"Roll Escape");
   button.setAttribute("aria-label","Roll Escape for "+name);
   button.type="button";
   button.disabled=choice.disabled=map.disabled=waiting;
   line.append(choice,map);row.append(line,button);
   function update(){
    selected=choice.value;penalty=Number(map.value);
    const mod=data.methods.find(m=>m.key===selected).mod-penalty;
    const goal=threshold(mod);
    need.textContent=goal==null?"Needs a bonus":goal===20?"Natural 20":"Need "+goal+"+ on d20";
    need.title="d20 "+signed(mod)+" against DC "+escapeDC+" before situational adjustments.";
    button.title=skills[selected]+" · "+need.title;
   }
   choice.onchange=map.onchange=update;update();
   button.onclick=async event=>{
    event.preventDefault();event.stopPropagation();
    if(waiting)return;
    const latest=read(offer);
    if(!latest||latest.turn!==data.turn||latest.revision!==data.revision||latest.locked){refresh();return;}
    waiting=true;refresh();
    try{await submit(offer,{skill:selected,penalty,revision:data.revision});}
    finally{waiting=false;refresh();}
   };
  }
  refresh();return refresh;
 });
 mount.append(root);
 return {root,refresh(){for(const refresh of views)refresh();},remove(){root.remove();}};
}
