// The original chains of Astral Chains, in 3D, with their light, their sparks and the splinters that hang about the cracks.
//
// They are drawn on a clear picture of their own, only as large as they need, and rift-floor.mjs lays it over the tokens and
// under names and bars. The floor and the cracks are drawn there too. One unit is one grid square; y points up; z points
// out of the map. The camera looks straight down and its picture of the ground matches the map exactly.
import * as THREE from "./vendor/three.mjs";
export const TAU=Math.PI*2,sat=x=>Math.max(0,Math.min(1,x)),lin=(a,b,t)=>sat((t-a)/(b-a)),ph=(a,b,t)=>{const x=lin(a,b,t);return x*x*(3-2*x)},lerp=(a,b,k)=>a+(b-a)*k,out=k=>1-(1-k)**3,bump=(a,b,t)=>Math.sin(Math.PI*lin(a,b,t));
export const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)},back=k=>{k=sat(k);return 1+2.7*(k-1)**3+1.7*(k-1)**2};
export const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const QUALITY={
 high:{scale:1,max:2,samples:4,shadow:2048,link:[32,8],bloom:.5},
 medium:{scale:1,max:1,samples:4,shadow:1024,link:[22,7],bloom:.5},
 low:{scale:.66,max:1,samples:0,shadow:0,link:[16,6],bloom:.4}
};
const FOV=2*Math.atan(4.5/16),ZR=.38;
export {ZR,THREE};

export function createStage({shapes,quality="high"}){
const q=QUALITY[quality]??QUALITY.high;
const el=document.createElement("canvas");
const renderer=new THREE.WebGLRenderer({canvas:el,antialias:false,alpha:true,premultipliedAlpha:true,powerPreference:"high-performance"});
renderer.shadowMap.enabled=q.shadow>0;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.toneMapping=THREE.NoToneMapping;
let broken=false;renderer.debug.onShaderError=(gl,program,v,f)=>{broken=true;console.warn("Astral Chains | shader",gl.getShaderInfoLog(v),gl.getShaderInfoLog(f))};
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(FOV*180/Math.PI,1,.5,100);
const noise=new THREE.DataTexture(shapes.noise,256,256);noise.wrapS=noise.wrapT=THREE.RepeatWrapping;noise.magFilter=THREE.LinearFilter;noise.minFilter=THREE.LinearMipmapLinearFilter;noise.generateMipmaps=true;noise.needsUpdate=true;
const U={uT:{value:0},uN:{value:noise},uCam:{value:V3()}};
const amb=new THREE.AmbientLight(0xffffff,Math.PI*.56),sun=new THREE.DirectionalLight(0xffffff,Math.PI*.44/.879);   // together exactly 1 on flat ground
sun.castShadow=q.shadow>0;sun.shadow.mapSize.set(q.shadow||16,q.shadow||16);sun.shadow.radius=3.5;sun.shadow.bias=-.0006;scene.add(amb,sun,sun.target);
const lamps=[0,1,2,3,4,5,6,7].map(()=>{const l=new THREE.PointLight(0xffffff,0,9,1.7);scene.add(l);return l});let lampN=0;
const lamp=(x,y,z,col,i)=>{if(lampN>7||i<=0)return;const l=lamps[lampN++];l.position.set(x,y,z);l.color.set(col);l.intensity=i};
[amb,sun,sun.target,...lamps].forEach(l=>l.layers.enableAll());
// ---- studio reflections for the metal and crystal
{const e=new THREE.Scene();const p=(x,y,z,w,h,c,i)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:2}));m.position.set(x,y,z);m.lookAt(0,0,0);e.add(m)};e.background=new THREE.Color(.02,.012,.06);p(-5,4,6,4,2.2,'#fff',9);p(6,3,4,1.6,6,'#a070ff',8);p(0,-7,3,8,1.6,'#4aa0ff',6);p(3,7,2,5,1,'#ff9ad8',6);p(-7,-2,1,1.4,7,'#8a5cff',5);p(0,0,8,1.2,1.2,'#fff',14);p(0,0,-8,14,14,'#1a0a4a',1);scene.environment=new THREE.PMREMGenerator(renderer).fromScene(e,.02).texture;scene.environmentIntensity=1}
const S_={};
const VN=5,RS=384,NR=24;
const fl=(d,w,h)=>{const t=new THREE.DataTexture(d,w,h,THREE.RGBAFormat,THREE.HalfFloatType);t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t};
const v4=n=>[...Array(n)].map(()=>new THREE.Vector4());
const RU={rA:{value:fl(shapes.a,RS*VN,RS)},rB:{value:fl(shapes.b,RS*VN,RS)},rP:{value:v4(NR)},rS:{value:v4(NR)},rX:{value:v4(NR)},rN:{value:0}};
const RF=`uniform int rN;uniform sampler2D rA,rB;uniform vec4 rP[${NR}],rS[${NR}],rX[${NR}];
vec2 rl(vec2 p,int i){vec2 d=p-rP[i].xy;return vec2(dot(d,rP[i].zw),dot(d,vec2(-rP[i].w,rP[i].z)))/rS[i].x;}
vec2 ru(vec2 q,int i){return vec2((rS[i].w+clamp(q.x/3.+.5,.003,.997))/${VN}.,clamp(q.y/3.+.5,.003,.997));}
vec2 rot2(vec2 d,vec2 a){return vec2(dot(d,a),dot(d,vec2(-a.y,a.x)));}
bool inRift(vec3 w,vec3 cp,int i){vec3 p=cp+(w-cp)*((${ZR}-cp.z)/(w.z-cp.z));vec2 q=rl(p.xy,i);if(max(abs(q.x),abs(q.y))>1.45||rS[i].y<=.01)return false;return abs(textureLod(rA,ru(q,i),0.).r)<rS[i].y;}
`;
// ---- links
function linkGeo(rad,seg,sides){class S extends THREE.Curve{getPoint(u){const s=.27,r=.25-.02,P=4*s+TAU*r;let d=((u%1)+1)%1*P;if(d<2*s)return V3(-s+d,r*1.12,0);d-=2*s;if(d<Math.PI*r){const a=Math.PI/2-d/r;return V3(s+Math.cos(a)*r,Math.sin(a)*r*1.12,0)}d-=Math.PI*r;if(d<2*s)return V3(s-d,-r*1.12,0);d-=2*s;const a=-Math.PI/2-d/r;return V3(-s+Math.cos(a)*r,Math.sin(a)*r*1.12,0)}}
 const g=new THREE.TubeGeometry(new S(),seg,rad,sides,true);return g}
function heated(m,hot,rim,rimP=2.4){m.customProgramCacheKey=()=>m.uuid;m.onBeforeCompile=s=>{s.uniforms.uHot={value:new THREE.Color(...hot)};s.uniforms.uRim={value:new THREE.Color(...rim)};s.uniforms.uN={value:noise};s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float heat;varying float vH;varying vec3 vL;').replace('#include <begin_vertex>','#include <begin_vertex>\nvH=heat;vL=position;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vH;varying vec3 vL;uniform vec3 uHot,uRim;uniform sampler2D uN;').replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
   float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),${rimP.toFixed(1)});float vein=texture2D(uN,vL.xy*.9+vL.z*.7).a;vein=smoothstep(.13,.0,abs(vein-.5));totalEmissiveRadiance+=uRim*fr+uHot*(vH*(.3+vein*2.2)+vein*.12);`)};return m}
const P=o=>new THREE.MeshPhysicalMaterial(o);const pools=[];
function pool(geo,mat,n,shadow=true){const m=new THREE.InstancedMesh(geo,mat,n);m.frustumCulled=false;m.castShadow=shadow;m.receiveShadow=shadow;m.n=0;m.max=n;geo.setAttribute('heat',m.heat=new THREE.InstancedBufferAttribute(new Float32Array(n),1));scene.add(m);pools.push(m);return m}
const linkM=P({color:'#b4b0cf',roughness:.34,metalness:1,clearcoat:.5,clearcoatRoughness:.15});const MAT={};{const g=linkGeo(.112,q.link[0],q.link[1]);const p=g.attributes.position;for(let i=0;i<p.count;i++){const z=p.getZ(i);p.setZ(i,z*.92)}g.computeVertexNormals();heated(linkM,[1.9,1.05,4.4],[.16,.09,.62],3.);const h=linkM.onBeforeCompile;linkM.onBeforeCompile=s=>{h(s);Object.assign(s.uniforms,RU,{uCam:U.uCam,uT:U.uT});s.vertexShader=s.vertexShader.replace('attribute float heat;','attribute float heat;attribute float rid;varying float vR;varying vec3 vWp;').replace('vH=heat;','vH=heat;vR=rid;').replace('#include <project_vertex>','#include <project_vertex>\nvWp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
 s.fragmentShader=s.fragmentShader.replace('varying float vH;','varying float vH;varying float vR;varying vec3 vWp;uniform vec3 uCam;'+RF).replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(vR>-.5&&vWp.z<'+ZR+'&&!inRift(vWp,uCam,int(vR+.5)))discard;').replace('#include <opaque_fragment>','if(vR>-.5){float k=smoothstep('+ZR+',-1.1,vWp.z);outgoingLight=mix(outgoingLight*(1.+.5*smoothstep(-.5,.3,vWp.z)*step(vWp.z,'+ZR+')),vec3(.16,.07,.6),k*.93);}\n#include <opaque_fragment>')};
 const m=pool(g,linkM,4200);g.setAttribute('rid',m.rid=new THREE.InstancedBufferAttribute(new Float32Array(4200),1));MAT.link=m;
 const b=new THREE.OctahedronGeometry(1).toNonIndexed().scale(1.5,.42,.34);b.translate(.55,0,0);b.computeVertexNormals();MAT.barb=pool(b,heated(P({color:'#b9aef0',roughness:.16,metalness:1,flatShading:true}),[1.9,1.05,4.4],[.5,.3,1.4]),40)}
const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_s=V3(),_o=V3();
function put(p,pos,q,s,heat=0,rid=-1){if(p.n>=p.max)return;_s.set(...(Array.isArray(s)?s:[s,s,s]));_m.compose(pos,q,_s);p.setMatrixAt(p.n,_m);p.heat.array[p.n]=heat;if(p.rid)p.rid.array[p.n]=rid;p.n++}
// links ride a path: the chain is paid out from its start, so every link travels. tip = how much of the path is reached
function chain(path,{tip=1,size=.3,heat=0,rid=-1,inside=0,from=0,burst=0,seed=0,spread=1,barb=0}={}){const N=path.length-1;const L=[0];for(let i=1;i<=N;i++)L.push(L[i-1]+path[i].distanceTo(path[i-1]));const all=L[N],end=all*tip,pitch=size*.765,deep=inside*all;let j=N;const T=V3(),A=V3(),B=V3(),M=new THREE.Matrix4();
 const at=d=>{while(j>1&&L[j-1]>d)j--;while(j<N&&L[j]<d)j++;const k=(d-L[j-1])/Math.max(1e-6,L[j]-L[j-1]);T.subVectors(path[j],path[j-1]).normalize();return path[j-1].clone().lerp(path[j],k)};
 const basis=()=>{const u=Math.abs(T.z)>.9?V3(0,1,0):V3(0,0,1);A.crossVectors(u,T).normalize();B.crossVectors(T,A);return new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(T,A,B))};
 for(let i=0,d=end-.62*pitch,far=1;d>=0&&d>=from*all;d-=pitch*far,i++){far=d<deep?.42+.58*d/deep:1;   // the further away in the crack, the smaller
  const pos=at(d),q=basis();q.multiply(spin(V3(1,0,0),.4+(i&1)*Math.PI/2+.16*Math.sin(i*1.3+seed)));let s=size*far;const u=d/all;let h=typeof heat==='function'?heat(u,d):heat;
  if(burst>0){const e=out(burst),r=rnd(i*3.1+seed*17);r.x+=(pos.x-spread.x)*1.1;r.y+=(pos.y-spread.y)*1.1;pos.addScaledVector(r,e*spread.k*(.45+hash(i+seed)));pos.z=Math.max(.06,pos.z+spread.k*(2*burst-2.7*burst*burst)*(.4+hash(i*7+seed)));q.premultiply(spin(rnd(i+seed*5),burst*(5+10*hash(i+3))));s*=1-burst**4;h+=(1-burst)**2*.22}
  put(MAT.link,pos,q,s,h,u<inside?rid:-1)}
 const p=at(Math.max(0,end-.02));if(barb&&!burst&&end>.02)put(MAT.barb,p,basis(),size*.62*barb,.35,-1);return{p,all}}
// ---- light sprites, smoke
function quads(n,frag,blend){const g=new THREE.InstancedBufferGeometry();const b=new THREE.PlaneGeometry(2,2);g.index=b.index;g.setAttribute('position',b.attributes.position);const A=k=>new THREE.InstancedBufferAttribute(new Float32Array(n*k),k);g.setAttribute('ip',A(4));g.setAttribute('ic',A(4));g.setAttribute('ix',A(4));
 const m=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:{uN:{value:noise},uT:U.uT},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:blend?THREE.OneMinusSrcAlphaFactor:THREE.OneFactor,vertexShader:'attribute vec4 ip,ic,ix;varying vec2 v;varying vec4 c,x;void main(){v=position.xy;c=ic;x=ix;float a=ix.x,s=sin(a),k=cos(a);vec2 q=position.xy*vec2(1.,ix.z>0.?ix.z:1.);q=mat2(k,s,-s,k)*q;gl_Position=projectionMatrix*viewMatrix*vec4(ip.xyz+vec3(q*ip.w,0.),1.);}',fragmentShader:'varying vec2 v;varying vec4 c,x;uniform sampler2D uN;uniform float uT;void main(){'+frag+'}'}));m.frustumCulled=false;m.n=0;m.max=n;scene.add(m);quadL.push(m);return m}
const quadL=[];
const smokeQ=quads(500,'float r=length(v);vec2 q=v*.16+x.y;vec2 w=texture2D(uN,q*.8+uT*.01).rg-.5;float n=texture2D(uN,q+w*.3).r;float a=smoothstep(1.,.1,r+ (1.-n)*.75)*c.a;vec3 k=c.rgb*(.12+1.2*n*n*n);gl_FragColor=vec4(k*a,a*x.w);',true);smokeQ.renderOrder=5;
const glowQ=quads(3000,'float r=length(v);float a=exp(-r*r*7.)*smoothstep(1.,.6,r)+.9*exp(-r*r*70.);gl_FragColor=vec4(c.rgb*a*c.a,0.);');glowQ.renderOrder=8;
const flareQ=quads(500,'float r=length(v);vec2 q=abs(v);float f=exp(-q.y*42.)*pow(max(0.,1.-q.x),3.)+exp(-q.x*42.)*pow(max(0.,1.-q.y),3.);vec2 d=abs(mat2(.707,.707,-.707,.707)*v);f+=.4*(exp(-d.y*50.)*pow(max(0.,1.-d.x*1.9),3.)+exp(-d.x*50.)*pow(max(0.,1.-d.y*1.9),3.));f+=exp(-r*r*60.)*1.2+.14*exp(-r*r*9.);gl_FragColor=vec4(c.rgb*f*c.a*smoothstep(1.,.8,r),0.);');flareQ.renderOrder=9;
const q_=(m,x,y,z,s,col,a,rot=0,ex=0,asp=0,w=0)=>{if(m.n>=m.max||a<=0||s<=0)return;const i=m.n++,g=m.geometry.attributes;g.ip.setXYZW(i,x,y,z,s);g.ic.setXYZW(i,col[0],col[1],col[2],a);g.ix.setXYZW(i,rot,ex,asp,w)};
const glow=(p,s,col,a=1,rot=0,asp=0)=>q_(glowQ,p.x,p.y,p.z,s,col,a,rot,0,asp),flare=(p,s,col,a=1,rot=0)=>q_(flareQ,p.x,p.y,p.z,s,col,a,rot),smoke=(p,s,col,a,seed,rot=0,op=.75)=>q_(smokeQ,p.x,p.y,p.z,s,col,a,rot,seed,0,op);
// a beam between two points in the air
function beam(a,b,w,col,al){const d=b.clone().sub(a),n=Math.max(2,Math.ceil(d.length()/(w*5)));const rot=Math.atan2(d.y,d.x),l=Math.hypot(d.x,d.y);for(let i=0;i<n;i++){const k=(i+.5)/n;glow(a.clone().addScaledVector(d,k),l/n*1.15,col,al,rot,w/(l/n))}}
function sparks(p,k,n,r,seed,cols,s=.05){if(k<=0||k>=1)return;for(let i=0;i<n;i++){const d=rnd(i*1.9+seed);d.z=Math.abs(d.z)*1.2;const v=.4+1.6*hash(i+seed*3),e=out(k)*r*v,q=p.clone().addScaledVector(d,e);q.z=Math.max(.03,q.z-k*k*r*.6);const tw=.6+.4*Math.sin(i*9+k*40);(i%6?glow:flare)(q,(i%6?s*(.35+1.1*hash(i+5)**3):s*5)*(1-k*.7)*(.5+hash(i+2)),cols[i%cols.length],(1-k)**1.4*Math.min(1,.12+k*7)*1.7*tw,d.x*3)}}


const floM=new THREE.ShaderMaterial({uniforms:{...RU,cp:U.uCam},colorWrite:false,vertexShader:'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',fragmentShader:'varying vec3 w;uniform vec3 cp;'+RF+`void main(){for(int i=0;i<${NR};i++){if(i>=rN)break;if(inRift(w,cp,i))discard;}gl_FragColor=vec4(0.);}`});const flo=new THREE.Mesh(new THREE.PlaneGeometry(400,400),floM);flo.renderOrder=-9;scene.add(flo);
// loose splinters: they show the room behind them, bent
{const g=new THREE.CylinderGeometry(1,1,.09,5,1).toNonIndexed();const p=g.attributes.position;for(let i=0;i<p.count;i++){const a=Math.atan2(p.getZ(i),p.getX(i)),k=.55+.75*hash(Math.round(a*3)+3);p.setXYZ(i,p.getX(i)*k*1.25,p.getZ(i)*k*.62,p.getY(i))}g.computeVertexNormals();
 const m=new THREE.ShaderMaterial({side:2,transparent:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,vertexShader:'attribute float heat;varying vec3 n;varying float h;void main(){h=heat;mat4 q=modelMatrix*instanceMatrix;n=normalize(mat3(q)*normal);gl_Position=projectionMatrix*viewMatrix*q*vec4(position,1.);}',fragmentShader:'varying vec3 n;varying float h;void main(){vec3 N=normalize(n);if(N.z<0.)N=-N;float f=pow(1.-N.z,1.5),s=pow(max(0.,dot(N,normalize(vec3(-.35,.5,.8)))),40.);gl_FragColor=vec4(vec3(.030,.024,.050)*(.5+N.y*.5+N.z)+vec3(.55,.3,1.5)*(f*.8+.05)+vec3(1.6,1.4,2.2)*s*.5+vec3(1.2,.8,2.4)*h,.82);}'});S_.glass=pool(g,m,520,false)}

// ---- the shadows they lay on the floor and on whoever stands there
const ground=new THREE.Mesh(new THREE.PlaneGeometry(400,400),new THREE.ShadowMaterial({opacity:.38,depthWrite:false}));ground.receiveShadow=true;ground.position.z=.002;ground.renderOrder=-8;ground.visible=q.shadow>0;scene.add(ground);
// ---- the last step: recoloured, and light turned into a veil that never burns out what lies beneath it
const mat=new THREE.Matrix3(),mat2=new THREE.Matrix3(),place={value:new THREE.Vector4()},last=new THREE.ShaderPass(new THREE.ShaderMaterial({depthTest:false,depthWrite:false,blending:THREE.NoBlending,uniforms:{tDiffuse:{value:null},uM:{value:mat},uM2:{value:mat2},uT:U.uT,at:place},vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
 fragmentShader:`varying vec2 v;uniform sampler2D tDiffuse;uniform mat3 uM,uM2;uniform float uT;uniform vec4 at;
 vec3 dye(vec3 c,vec2 g){float s=smoothstep(.22,.78,.5+.5*sin(g.x*1.15+uT*.55+1.4*sin(g.y*.95-uT*.4)));return max(mix(uM*c,uM2*c,s),0.);}
 void main(){vec4 t=texture2D(tDiffuse,v);float a=clamp(t.a,0.,1.);vec3 c=dye(max(t.rgb,0.),at.xy+v*at.zw),f=pow(c+.03,vec3(1./2.2))-.2031,s=pow(c,vec3(1./2.2));vec2 e=min(v,1.-v);c=min(mix(f,s,a),1.)*smoothstep(0.,.02,min(e.x,e.y));gl_FragColor=vec4(c,max(a,max(c.r,max(c.g,c.b))));}`}));
const rtO={type:THREE.HalfFloatType,samples:q.samples};
const comp=new THREE.EffectComposer(renderer,new THREE.WebGLRenderTarget(4,4,rtO));comp.addPass(new THREE.RenderPass(scene,cam));const bloom=new THREE.UnrealBloomPass(new THREE.Vector2(4,4),.3,.6,1.1);const add=bloom.blendMaterial;add.blending=THREE.CustomBlending;add.blendSrc=THREE.OneFactor;add.blendDst=THREE.OneFactor;add.blendSrcAlpha=THREE.ZeroFactor;add.blendDstAlpha=THREE.OneFactor;comp.addPass(bloom);comp.addPass(last);last.renderToScreen=true;
const NM=24,waves=[],bent=[],pull=(x,y,r,a)=>{if(Math.abs(a)>.002&&bent.length<12)bent.push([x,y,r,a])},wave=(x,y,r,a)=>{if(Math.abs(a)>.001&&waves.length<16)waves.push([x,y,r,a])};
let pane_=[0,0,0,0,1],masks=[],box=null,size={w:0,h:0,k:0};
/** The map is opaque inside this circle. Anything outside it can only add light. */
const mask=(x,y,r)=>{if(masks.length<NM)masks.push([x,y,r]);reach(x,y,r+.4)};
/** Keep this circle inside the canvas. */
const reach=(x,y,r)=>{box??=[1e9,1e9,-1e9,-1e9];box[0]=Math.min(box[0],x-r);box[1]=Math.min(box[1],y-r);box[2]=Math.max(box[2],x+r);box[3]=Math.max(box[3],y+r)};
/** view: {w, h: the screen, x, y: the scene's own corner in it, unit: pixels to a square, dpr, colour: a matrix for its light}
 *  draw(stage): puts this frame's things in place. Returns what the floor needs to know, or null when there is nothing to show. */
function frame(t,view,draw,scale=1){
 for(const p of pools)p.n=0;for(const p of quadL)p.n=0;lampN=0;for(const l of lamps)l.intensity=0;bent.length=waves.length=masks.length=0;box=null;pane_[2]=0;mat.fromArray(view.colour.a);mat2.fromArray(view.colour.b);RU.rN.value=0;
 const {w,h,unit}=view,H=h/unit,cx=(w/2-view.x)/unit,cy=-(h/2-view.y)/unit,cz=H/2/Math.tan(FOV/2);
 cam.aspect=w/h;cam.position.set(cx,cy,cz);cam.near=Math.max(.05,cz*.05);cam.far=cz+8;cam.lookAt(cx,cy,0);U.uT.value=t;U.uCam.value.copy(cam.position);
 draw();
 if(!box)return null;
 // Bands that only hold have no crack open and nothing in the air: then there is no picture to make.
 if(!RU.rN.value&&!bent.length&&!waves.length&&!lampN&&!pane_[2]&&!pools.some(p=>p.n)&&!quadL.some(p=>p.n))return {empty:true,box,cam:cam.position};
 // the part of the window it needs, in steps, so that the pictures behind it are not made anew at every zoom
 const X0=Math.max(0,box[0]*unit+view.x),X1=Math.min(w,box[2]*unit+view.x),Y0=Math.max(0,view.y-box[3]*unit),Y1=Math.min(h,view.y-box[1]*unit);
 if(X1-X0<2||Y1-Y0<2)return null;
 const step=n=>Math.ceil(n/128)*128,nw=Math.min(step(X1-X0),step(w)),nh=Math.min(step(Y1-Y0),step(h)),k=Math.min(q.max,view.dpr||1)*q.scale*scale;
 if(nw>size.w||nh>size.h||k!==size.k||nw*nh<size.w*size.h*.45){size={w:nw,h:nh,k};renderer.setPixelRatio(1);const a=Math.max(2,Math.round(nw*k)),b=Math.max(2,Math.round(nh*k));renderer.setSize(a,b,false);comp.setPixelRatio(1);comp.setSize(a,b);bloom.setSize(a*q.bloom,b*q.bloom)}
 const x=Math.round((X0+X1-size.w)/2),y=Math.round((Y0+Y1-size.h)/2);
 cam.setViewOffset(w,h,x,y,size.w,size.h);cam.updateMatrixWorld();
 for(const p of pools){p.count=p.n;p.visible=p.n>0;for(const a of [p.instanceMatrix,p.heat,p.rid])if(a&&p.n){a.clearUpdateRanges();a.addUpdateRange(0,p.n*a.itemSize);a.needsUpdate=true}}
 for(const p of quadL){p.geometry.instanceCount=p.n;p.visible=p.n>0;if(p.n)for(const n of ["ip","ic","ix"]){const a=p.geometry.attributes[n];a.clearUpdateRanges();a.addUpdateRange(0,p.n*4);a.needsUpdate=true}}
 if(q.shadow){const mx=(box[0]+box[2])/2,my=(box[1]+box[3])/2,e=Math.min(9,Math.max(box[2]-box[0],box[3]-box[1])/2+.5),s=sun.shadow.camera;sun.target.position.set(mx,my,0);sun.position.set(mx-3.4,my+4.6,9);sun.target.updateMatrixWorld();s.left=s.bottom=-e;s.right=s.top=e;s.near=1;s.far=22;s.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true}
 place.value.set((x-view.x)/unit,-(y+size.h-view.y)/unit,size.w/unit,size.h/unit);
 renderer.setClearColor(0,0);comp.render();
 return {rect:[(x-view.x)/unit,(y-view.y)/unit,size.w/unit,size.h/unit],box,cam:cam.position,rifts:RU,bent,waves,masks,pane:pane_,lamps:lamps.slice(0,lampN)};
}
/** Builds every shader without holding up the page. */
async function warm(){for(const p of [...pools,...quadL])p.visible=true;await renderer.compileAsync(scene,cam)}
function dispose(){comp.dispose();renderer.dispose();renderer.forceContextLoss()}
/** One crack: where, how long, which way, which shape. Returns its number, which its chain needs, or -1 when there is no room. */
/** The middle line of crack v and its two lips, read from its picture: at x (-1 to 1 along it), how far to the side (in lengths). */
const spines=new Map(),unhalf=h=>{const e=h>>10&31,m=h&1023;return (h&0x8000?-1:1)*(e?2**(e-15)*(1+m/1024):m*2**-24)};
function crack(v,x,side=0){
 let T=spines.get(v);
 if(!T){T=[];for(let i=0;i<=40;i++){const col=v*RS+Math.min(RS-1,Math.floor(((i/20-1)*.96/3+.5)*RS)),row=[0,0,0];let last=-9;for(let j=0;j<RS;j++){const d=unhalf(shapes.a[(j*RS*VN+col)*4]);[-.9,0,.9].forEach((q,k)=>{if(last<q&&d>=q)row[k]=((j+.5)/RS-.5)*3});last=d}T.push(row)}spines.set(v,T)}
 const f=Math.max(0,Math.min(39.999,(x/.96+1)*20)),i=Math.floor(f),k=f-i,at=c=>T[i][c]+(T[i+1][c]-T[i][c])*k;return side>0?at(1)+(at(2)-at(1))*side:at(1)+(at(1)-at(0))*side;
}
function rift(x,y,rot,len,v,open,grow,reachOut,stress,flash){const i=RU.rN.value;if(i>=NR)return -1;RU.rN.value++;RU.rP.value[i].set(x,y,Math.cos(rot),Math.sin(rot));RU.rS.value[i].set(len,open,grow,v);RU.rX.value[i].set(reachOut,stress,flash,0);return i}
function pane(x,y,r,z,fade){pane_=[x,y,z,fade,r/4]}
return {el,cam,put,glow,flare,smoke,sparks,beam,lamp,pull,wave,chain,mask,reach,rift,crack,pane,glass:S_.glass,frame,warm,dispose,get lost(){return broken||renderer.getContext().isContextLost()},links:()=>MAT.link.n};
}
export const rnd=s=>V3(hash(s)-.5,hash(s+11.3)-.5,hash(s+23.7)-.5).normalize(),spin=(ax,a)=>new THREE.Quaternion().setFromAxisAngle(ax,a);
