// The colours of Astral Chains and the kind of crack they come out of. Whoever changes them changes them for the whole table:
// the choice is kept on that user, where every other screen can read it, and the latest one counts.
let ID="",quiet=false,waiting=null;
const COLOUR="chainColour",CRACKS="chainCracks",STYLE="chainStyle",FLAG="chainLook";
const hex=s=>s.split(" ").flatMap(h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255));
// the dark inside, the cold edge, the body, the heart, the core, the light, and the shade the floor takes
export const COLOURS=Object.freeze({
 teleport:{name:"Teleport (violet, pink and gold)",pal:hex("04020d 4054ff 8f29fa ff45a8 ffc775 fff2db 8066db")},
 amethyst:{name:"Amethyst (purple and lilac)",pal:hex("05020e 3d1fb8 6b2bdb 9e5cff d1a8ff f5e8ff 856be6")},
 champagne:{name:"Champagne Gold",pal:hex("080409 662b94 a8613d e09e52 f7d18c fff5db ad8fa8")},
 starlight:{name:"Starlight (white and blue)",pal:hex("01030d 2433c7 1f6bfa 42b8ff a8ebff f0fcff 6185eb")},
 aurora:{name:"Aurora (green and teal)",pal:hex("01050b 6633e6 1a85b8 29dbb3 a3ffc2 f0ffeb 6199c7")},
 rose:{name:"Rose Nebula (pink and magenta)",pal:hex("090109 851a9e e0299e ff6bb8 ffb8d1 fff2f2 b86bb8")},
 bloodmoon:{name:"Blood Moon (red and ember)",pal:hex("090104 660d42 c7122b ff402b ff9952 ffedcc bd617a")},
 moonlight:{name:"Moonlight (silver)",pal:hex("030308 424780 7078b3 a8b0e0 dbe0fa ffffff 8f94c7")},
 galaxy:{name:"Galaxy (blue, violet and cyan)",pal:hex("02010d db2edb 6638fa 3385ff 6bebff f2fcff 756beb")}
});
export const CRACK_KINDS=Object.freeze({sharp:{name:"Sharp tears",kind:0},shattered:{name:"Shattered floor",kind:1},both:{name:"Both together",kind:2}});
export const CHAIN_STYLES=Object.freeze({space:{name:"Space (see-through)",style:0},light:{name:"Solid light",style:1},classic:{name:"Classic metal, shattered floor",style:2}});
const START={colour:"teleport",cracks:"both",chains:"space"};
const known=l=>({colour:Object.hasOwn(COLOURS,l?.colour)?l.colour:START.colour,cracks:Object.hasOwn(CRACK_KINDS,l?.cracks)?l.cracks:START.cracks,chains:Object.hasOwn(CHAIN_STYLES,l?.chains)?l.chains:START.chains});
function shared(){
 let best=null;for(const u of game.users??[]){const f=u.flags?.[ID]?.[FLAG];if(f&&Number.isFinite(f.at)&&(!best||f.at>best.at))best=f;}
 return best;
}
const mine=()=>known({colour:game.settings.get(ID,COLOUR),cracks:game.settings.get(ID,CRACKS),chains:game.settings.get(ID,STYLE)});
let now={...START};
/** The look in use: {colour, cracks, chains, pal, kind, style}. The classic chains keep the floor they always broke. */
export const chainLook=()=>({...now,pal:COLOURS[now.colour].pal,kind:now.chains==="classic"?1:CRACK_KINDS[now.cracks].kind,style:CHAIN_STYLES[now.chains].style});
function changed(){
 if(quiet)return;
 now=mine();told?.();clearTimeout(waiting);                      // several settings may be saved in one go
 waiting=setTimeout(()=>{waiting=null;const l=mine();Promise.resolve(game.user.setFlag?.(ID,FLAG,{...l,at:game.time?.serverTime??Date.now()})).catch(e=>console.warn("Astral Chains | the look could not be shared.",e));},250);
}
/** Take over what somebody chose, and show it in this screen's own settings too. */
export async function followLook(){
 const l=shared();if(!l||waiting)return;
 const to=known(l);if(to.colour!==now.colour||to.cracks!==now.cracks||to.chains!==now.chains){now=to;told?.();}
 const m=mine();quiet=true;
 try{if(m.colour!==to.colour)await game.settings.set(ID,COLOUR,to.colour);if(m.cracks!==to.cracks)await game.settings.set(ID,CRACKS,to.cracks);if(m.chains!==to.chains)await game.settings.set(ID,STYLE,to.chains);}
 catch(e){console.warn("Astral Chains |",e);}finally{quiet=false;}
}
let told=null;
export function initLook(moduleId,onChange){
 ID=moduleId;told=onChange;
 const names=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,v.name]));
 game.settings.register(ID,STYLE,{name:"Astral Chains style",hint:"Chains you can see space through, chains of solid light, or the classic metal chains with their shattered floor. Everyone at the table sees the last choice made.",scope:"client",config:true,type:String,default:START.chains,choices:names(CHAIN_STYLES),onChange:changed});
 game.settings.register(ID,COLOUR,{name:"Astral Chains colour",hint:"The colour of Nova's chains and the cracks they come from. Everyone at the table sees the last choice made. The Simple animation keeps its own violet.",scope:"client",config:true,type:String,default:START.colour,choices:names(COLOURS),onChange:changed});
 game.settings.register(ID,CRACKS,{name:"Astral Chains cracks",hint:"Sharp tears full of streaming light, a shattered floor with a nebula beneath it, or both together. The classic chains always use the shattered floor. Everyone at the table sees the last choice made.",scope:"client",config:true,type:String,default:START.cracks,choices:names(CRACK_KINDS),onChange:changed});
 Hooks.once("ready",()=>{now=mine();void followLook();});
 Hooks.on("updateUser",(u,c)=>{if(c?.flags?.[ID]?.[FLAG])void followLook();});
}
