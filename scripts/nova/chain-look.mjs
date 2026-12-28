// The colours of Astral Chains and the kind of crack they come out of. Whoever changes them changes them for the whole table:
// the choice is kept on that user, where every other screen can read it, and the latest one counts.
let ID="",quiet=false,waiting=null;
const KEYS={chains:"chainStyle",colour:"chainColour",effect:"chainEffect",cracks:"chainCracks"},FLAG="chainLook";
const hex=s=>s.split(" ").flatMap(h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255));
// the dark inside, the cold edge, the body, the heart, the core, the light, and the shade the floor takes
export const COLOURS=Object.freeze({
 original:{name:"Original violet",pal:hex("03020d 0d59ff 7a3cff ff5ac8 ffb070 f2e8ff 7d68e0")},
 teleport:{name:"Teleport (violet, pink and gold)",pal:hex("04020d 4054ff 8f29fa ff45a8 ffc775 fff2db 8066db")},
 amethyst:{second:4,name:"Amethyst (purple and lilac)",pal:hex("05020e 3d1fb8 6b2bdb 9e5cff d1a8ff f5e8ff 856be6")},
 champagne:{name:"Champagne Gold",pal:hex("080409 7a4a24 d19a3c f2c155 ffe08f fff7dc b8a07c")},
 starlight:{name:"Starlight (white and blue)",pal:hex("01030d 2433c7 1f6bfa 42b8ff a8ebff f0fcff 6185eb")},
 aurora:{name:"Aurora (green and teal)",pal:hex("01050b 6633e6 1a85b8 29dbb3 a3ffc2 f0ffeb 6199c7")},
 rose:{name:"Rose Nebula (pink and magenta)",pal:hex("090109 851a9e e0299e ff6bb8 ffb8d1 fff2f2 b86bb8")},
 bloodmoon:{name:"Blood Moon (red and ember)",pal:hex("090104 660d42 c7122b ff402b ff9952 ffedcc bd617a")},
 sunfire:{name:"Sunfire (orange and gold)",pal:hex("0a0301 b3261e ff5a14 ff9a1f ffd84a fff6d6 d98a52")},
 ember:{second:1,name:"Ember and Ice (orange against blue)",pal:hex("03040d 1a6bff ff5a1f ff8f3d ffd27a eaf6ff 9a86a8")},
 emerald:{name:"Emerald (deep green and gold)",pal:hex("010805 0a7a5c 12b85a 5ce66b e8e86b f6ffe8 5ca884")},
 frost:{name:"Frost (ice blue and white)",pal:hex("02060d 2a6bd1 58b4f2 9ae2ff d2f6ff ffffff 8ab8e0")},
 sapphire:{name:"Sapphire (deep blue)",pal:hex("010210 1a1fae 1f3dff 4a7dff 8fc4ff eaf2ff 5a72e0")},
 candy:{second:4,name:"Cotton Candy (pink and sky blue)",pal:hex("0a0612 3da8ff ff6bc6 ff9ed8 9ee6ff fff4fb c08ad8")},
 toxic:{second:1,name:"Toxic Star (lime and violet)",pal:hex("050209 7a1fe0 7ae01f b4ff3d f0ff8a fbffe6 94b85c")},
 dusk:{name:"Dusk (violet into orange)",pal:hex("060210 4a24c7 b03de0 ff6a5c ffb84a fff0dc a874c0")},
 moonlight:{name:"Moonlight (silver)",pal:hex("030308 424780 7078b3 a8b0e0 dbe0fa ffffff 8f94c7")},
 galaxy:{second:4,name:"Galaxy (blue, violet and cyan)",pal:hex("02010d db2edb 6638fa 3385ff 6bebff f2fcff 756beb")},
 prism:{name:"Prism (slowly drifts through every colour)",through:["rose","dusk","sunfire","emerald","aurora","frost","sapphire","amethyst"]}
});
export const CRACK_KINDS=Object.freeze({sharp:{name:"Sharp tears",kind:0},shattered:{name:"Shattered floor",kind:1},both:{name:"Both together",kind:2}});
export const CHAIN_STYLES=Object.freeze({original:{name:"Original (crystal chains, shattered space)",style:-1},bands:{name:"Starlight bands (held by a black hole)",style:-1},rising:{name:"Starlight bands from below (the ground opens, then closes)",style:-1},space:{name:"Space (see-through)",style:0},light:{name:"Solid light",style:1}});
/** What else goes on round a creature while the original chains hold it. */
export const EFFECTS=Object.freeze({none:{name:"None"},stardust:{name:"Stardust (streams along the chains)"},comets:{name:"Comets (circle the creature)"},lightning:{name:"Lightning (jumps from chain to chain)"},gravity:{name:"Gravity (space falls in, stones float)"},constellation:{name:"Constellation (turning stars, joined)"},nebula:{name:"Nebula (mist curls round it)"}});
const START={colour:"original",cracks:"both",chains:"original",effect:"none"},CHOICES={colour:COLOURS,cracks:CRACK_KINDS,chains:CHAIN_STYLES,effect:EFFECTS};
const known=l=>Object.fromEntries(Object.keys(START).map(k=>[k,Object.hasOwn(CHOICES[k],l?.[k])?l[k]:START[k]]));
/** The seven colours at this moment. */
function palette(id){
 const c=COLOURS[id];if(c.pal)return c.pal;
 const n=c.through.length,t=performance.now()/4500%n,i=Math.floor(t),k=(t-i)**2*(3-2*(t-i)),a=COLOURS[c.through[i]].pal,b=COLOURS[c.through[(i+1)%n]].pal;
 return a.map((x,j)=>x+(b[j]-x)*k);
}
function shared(){
 let best=null;for(const u of game.users??[]){const f=u.flags?.[ID]?.[FLAG];if(f&&Number.isFinite(f.at)&&(!best||f.at>best.at))best=f;}
 return best;
}
const mine=()=>known(Object.fromEntries(Object.entries(KEYS).map(([k,key])=>[k,game.settings.get(ID,key)])));
let now={...START};
/** The look in use: {colour, cracks, chains, effect, pal, kind, style}. */
export const chainLook=()=>({...now,pal:palette(now.colour),kind:CRACK_KINDS[now.cracks].kind,style:CHAIN_STYLES[now.chains].style});
function changed(){
 if(quiet)return;
 now=mine();told?.();clearTimeout(waiting);                      // several settings may be saved in one go
 waiting=setTimeout(()=>{waiting=null;const l=mine();Promise.resolve(game.user.setFlag?.(ID,FLAG,{...l,at:game.time?.serverTime??Date.now()})).catch(e=>console.warn("Astral Chains | the look could not be shared.",e));},250);
}
/** Take over what somebody chose, and show it in this screen's own settings too. */
export async function followLook(){
 const l=shared();if(!l||waiting)return;
 const to=known(l),same=(a,b)=>Object.keys(START).every(k=>a[k]===b[k]);if(!same(to,now)){now=to;told?.();}
 const m=mine();quiet=true;
 try{for(const [k,key] of Object.entries(KEYS))if(m[k]!==to[k])await game.settings.set(ID,key,to[k]);}
 catch(e){console.warn("Astral Chains |",e);}finally{quiet=false;}
}
let told=null;
export function initLook(moduleId,onChange){
 ID=moduleId;told=onChange;
 const names=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,v.name]));
 const all=" Everyone at the table sees the last choice made.",add=(k,name,hint)=>game.settings.register(ID,KEYS[k],{name,hint:hint+all,scope:"client",config:true,type:String,default:START[k],choices:names(CHOICES[k]),onChange:changed});
 add("chains","Astral Chains style","The original crystal chains out of shattered space, three bands of night sky fastened by a small black hole, the same bands out of a hole that opens beneath the creature and closes again, chains you can see space through, or chains of solid light.");
 add("colour","Astral Chains colour","The colour of Nova's chains and the cracks they come from. The Simple animation keeps its own violet.");
 add("effect","Astral Chains extra effect","Something more round a creature while the original chains hold it. The other styles do not use this.");
 add("cracks","Astral Chains cracks","For the space and light styles: sharp tears full of streaming light, a shattered floor with a nebula beneath it, or both. The original keeps its own cracks.");
 Hooks.once("ready",()=>{now=mine();told?.();void followLook();});    // the map may have been drawn before this
 Hooks.on("updateUser",(u,c)=>{if(c?.flags?.[ID]?.[FLAG])void followLook();});
}
/* ---- the original drawing was made in violet: this turns its light into any of the colours ---- */
const FROM=[[.83,.75,1,2],[.38,.21,1,1.6],[.30,.06,.95,.8],[1,.30,.85,1.2],[.10,.35,1,1],[1,.55,.28,.5]],TO=[5,2,2,3,1,4];
/** Two 3x3 matrices, column by column, for linear light: its two shades, which drift through the chains and the cracks. */
export function recolour(look){
 const same=[1,0,0,0,1,0,0,0,1];if(look.colour==="original")return {a:same,b:same};
 return {a:matrix(look.pal,2),b:matrix(look.pal,COLOURS[look.colour].second??3)};
}
function matrix(pal,main){
 const lin=x=>x**2.2,A=[[.02,0,0],[0,.02,0],[0,0,.02]],B=[[.02,0,0],[0,.02,0],[0,0,.02]];
 FROM.forEach(([r,g,b,w],n)=>{
  const s=[r,g,b],to=TO[n]===2?main:TO[n],c=pal.slice(to*3,to*3+3).map(lin),m=Math.max(...c,1e-4),d=c.map(x=>x/m);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){A[i][j]+=w*s[i]*s[j];B[i][j]+=w*d[i]*s[j];}
 });
 const [[a,b,c],[d,e,f],[g,h,i]]=A,q=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
 const I=[[e*i-f*h,c*h-b*i,b*f-c*e],[f*g-d*i,a*i-c*g,c*d-a*f],[d*h-e*g,b*g-a*h,a*e-b*d]].map(r=>r.map(x=>x/q)),out=[];
 for(let col=0;col<3;col++)for(let row=0;row<3;row++)out.push(B[row][0]*I[0][col]+B[row][1]*I[1][col]+B[row][2]*I[2][col]);
 return out;
}
