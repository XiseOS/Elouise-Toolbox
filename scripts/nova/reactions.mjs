// The original menu is the reference coordinate system for all rendering and hit regions.
export const design={w:1475,h:1067};
export const buttons=[
 {id:"stay",label:"Keep Nova Here",left:210,right:737,top:760,bottom:882},
 {id:"end",label:"Dismiss Nova",left:745,right:1268,top:760,bottom:882}
];
const clamp=n=>Math.min(1,Math.max(0,n)),turn=2*Math.PI;
const frac=x=>x-Math.floor(x);
const random=i=>frac(Math.sin(27.5*i+.024)*8539.411);
const ease=n=>{const x=clamp(n);return x*x*(3-2*x);};
// Anchor each frame to the supporting paws, not its center of mass.
// Each row has an independent ground line. Only the drawings change shape.
const acting={
 keep:{floor:[485,486,485,486,486,486],width:[462,462,462,462,462,462],offset:[0,0,0,0,0,0]},
 leave:{floor:[497,497,497,471,471,471],width:[462,462,462,462,462,462],offset:[1,1,1,-1,-1,-1]}
};
export function createPerformance(){
 return {from:0,target:0,changed:0,pose:0,initialized:false};
}
// A switch between buttons unwinds the current pose before the next reaction.
export function samplePerformance(state,choice,seconds,still=false){
 const target=choice==="stay"?1:choice==="end"?-1:0;
 if(state.target!==target||!state.initialized){
  state.from=state.pose;state.changed=seconds;state.target=target;state.initialized=true;
 }
 const back=state.from*target<=0 ? Math.abs(state.from)*(state.from<0 ? .29 : .21) : 0;
 const start=back?0:state.from;
 const duration=(target<0 ? .64 : .43)*Math.abs(target-start);
 const elapsed=Math.max(0,seconds-state.changed);
 const movingBack=elapsed<back,done=still||elapsed>=duration+back;
 if(still)state.pose=target;
 else if(movingBack)state.pose=state.from*(1-elapsed/back);
 else state.pose=duration?start+(target-start)*clamp((elapsed-back)/duration):target;
 const p=state.pose,time=Math.max(0,elapsed-duration-back);
 let sheet="keep",frame=0;
 if(p<0){
  sheet="leave";
  frame=p>-.21?1:p>-.46?2:p>-.73?3:4;
  if(done&&!still){
   const u=time%3.96;
   if((u>.94&&u<1.17)||(u>3.64&&u<3.79))frame=5;
  }
 }else if(p>0){
  frame=p<.28?1:p<.60?2:3;
  if(done&&!still){
   const u=time%3.7;
   frame=u<.37?3:u<.55?4:u<1.87?5:u<2.10?4:3;
  }
 }else if(done&&!target&&!still&&time%5.25>4.99&&time%5.25<5.13)frame=1;
 return {sheet,frame,p,still,choice,elapsed};
}
export function paintBase(c,art){
 c.clearRect(0,0,design.w,design.h);
 c.drawImage(art.original,0,0,design.w,design.h);
 // Only replace the portion of the sky originally occupied by Nova.
 c.save();c.beginPath();
 c.moveTo(461,217);c.lineTo(545,117);c.lineTo(670,88);c.lineTo(702,62);
 c.lineTo(769,62);c.lineTo(816,107);c.lineTo(947,113);c.lineTo(996,121);
 c.lineTo(994,244);c.lineTo(964,453);c.lineTo(923,519);c.lineTo(580,519);
 c.lineTo(432,416);c.lineTo(435,317);c.closePath();c.clip();
 c.drawImage(art.stage,0,0,design.w,design.h);
 c.restore();
}
function light(c,x,y,r,color,strength){
 if(r<.1||strength<=0)return;
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,'rgba('+color+','+strength+')');g.addColorStop(1,'rgba('+color+',0)');
 c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function star(c,x,y,r,col,angle=0){
 if(r<.3)return;
 c.save();c.translate(x,y);c.rotate(angle);
 c.beginPath();c.moveTo(0,-r);
 c.quadraticCurveTo(r*.075,-r*.09,r*.8,0);c.quadraticCurveTo(r*.085,r*.072,0,r);
 c.quadraticCurveTo(-r*.075,r*.09,-r*.8,0);c.quadraticCurveTo(-r*.08,-r*.075,0,-r);
 c.fillStyle=col;c.fill();c.restore();
}
function highlight(c,btn,alpha,t){
 if(alpha<=0)return;
 const x=btn.left,y=btn.top,w=btn.right-x,h=btn.bottom-y,mid=x+w/2;
 const keep=btn.id==="stay";
 const color=keep?"255,157,221":"145,178,255";
 c.save();c.globalAlpha*=alpha;c.globalCompositeOperation="screen";
 light(c,mid,y+h/2,w*.68,color,.14);
 c.beginPath();
 c.moveTo(x,y+h/2);c.lineTo(x+66,y);c.lineTo(x+w-56,y);
 c.lineTo(x+w,y+h/2);c.lineTo(x+w-56,y+h);c.lineTo(x+66,y+h);c.closePath();
 c.lineWidth=3.5;c.strokeStyle=keep?"#ffe1bc":"#b3cffe";c.shadowColor=c.strokeStyle;c.shadowBlur=15;c.stroke();
 c.shadowBlur=0;c.clip();
 const sweep=frac(t*.52)*(w+370)+x-165;
 const streak=c.createLinearGradient(sweep-112,y,sweep+95,y+82);
 streak.addColorStop(0,"#ffffff00");streak.addColorStop(.53,"#ffeff534");streak.addColorStop(1,"#ffffff00");
 c.fillStyle=streak;c.fillRect(x,y,w,h);
 c.restore();
}
function emotion(c,art,state,t){
 const {sheet,frame,p}=state,track=acting[sheet],width=track.width[frame];
 const feet=track.floor[frame],x=739+track.offset[frame],ground=509;
 const glow=Math.abs(p),happy=p>0;
 c.save();c.globalCompositeOperation="screen";
 light(c,757,364,299,happy?"251,100,188":"99,151,248",.09+.18*glow);
 c.restore();
 c.save();c.translate(x+26,ground-4);c.scale(1,.073);
 light(c,0,0,217,"21,4,36",.9);c.restore();
 const x0=frame%3*512,y0=Math.floor(frame/3)*512;
 c.drawImage(art[sheet],x0,y0,512,512,x-width/2,ground-feet*width/512,width,width);
 if(!glow)return;
 // Particles rise as she perks up, then sink as she settles.
 c.save();c.globalCompositeOperation="screen";
 for(let i=0;i<30;i++){
  const q=frac(t*(.29+random(i)*.27)+random(i+20)),side=i%2?1:-1;
  const px=744+side*(170+random(i+31)*85+Math.sin(q*5+i)*19);
  const py=happy?466-q*347:84+q*349;
  const strength=Math.sin(q*Math.PI)*glow;
  const size=(4+random(i+90)*12)*strength;
  light(c,px,py,size*2.7,happy?"255,182,154":"119,176,255",strength*.45);
  star(c,px,py,size,happy?i%3?"#ffdbab":"#fff7fd":"#becfff",.13*Math.sin(t+i));
 }
 if(happy&&p>.6){
  const k=ease((p-.6)/.4);
  for(const [x,y,a] of [[944,154,.06],[966,180,-.21],[914,180,.32]]){
   const r=k*(12+6*Math.cos(4.5*t+x));
   light(c,x,y,32,"255,170,170",k*.26);
   star(c,x,y,r,"#fff1c5",a);
  }
 }
 c.restore();
}
export function paintMenu(c,plate,art,state,t){
 const {w,h}=design;
 if(state.still)t=0;
 c.clearRect(0,0,w,h);c.drawImage(plate,0,0,w,h);
 const happy=ease(state.p),sad=ease(-state.p);
 c.save();c.globalCompositeOperation="screen";
 for(const [x,y,s] of [[741,43,22],[101,534,23],[1375,535,21],[742,957,19],[738,637,10],[740,745,9],[598,344,6],[885,119,7],[1021,245,8],[440,244,10]]){
  const k=.48+.47*Math.sin(2.2*t+x*.033);light(c,x,y,s*2.7,"234,143,255",.36*k);
  star(c,x,y,s*k,"#fff6ff",0);
 }
 for(let i=0;i<47;i++){
  const a=turn*random(i+7)+.035*t,d=Math.sqrt(random(i+234)),px=742+282*d*Math.cos(a),py=293+215*d*Math.sin(a);
  star(c,px,py,(5+3*random(i+10))*(.5+.46*Math.cos(t*2+i)),i%2?"#dfcdff":"#fff9e0");
 }
 c.restore();
 emotion(c,art,state,t);
 highlight(c,buttons[0],happy,t);
 highlight(c,buttons[1],sad,t);
}
