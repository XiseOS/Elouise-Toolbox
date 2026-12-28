// The command wheel's two halves, alive: Elouise's arc of golden vine and lotus, Nova's arc of violet starlight and moons, painted once
// (assets/ui/radial/halves.webp) and moved by a shader. The threads stream along each arc, the blossoms and moons sway and swell one by one,
// light runs out from the middle of an arc when it opens and washes over it when its group changes, and it glows beside what is pointed at.
// One WebGL canvas is shared by every wheel; radial-ring.js copies it into its own. Without WebGL the painting is simply laid down, still.

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;

// Where each half's arc lies in the painting (its circle's centre and radius, of 1), and the things that live on it: [x, y, size] from
// that centre, in radii. The first is the half's crown: her great lotus, Nova's moon with the star.
const PIC = 1254;
const HALVES = [
    { x: 528.5, y: 574.2, r: 349.4, on: [[1395, 122, 42], [1343, 196, 27], [1318, 270, 27], [1336, 335, 27], [1376, 389, 26], [1327, 130, 12], [1288, 201, 12], [1356, 292, 10]] },
    { x: 748.9, y: 583.2, r: 319.9, on: [[1607, 117, 36], [1650, 197, 24], [1674, 270, 30], [1651, 351, 24], [1594, 450, 22], [1656, 311, 14], [1618, 386, 13], [1623, 178, 13]] }
].map(h => ({ ...h, on: h.on.map(([x, y, z]) => ({ x: ((x - 1200) * 2.09 - h.x) / h.r, y: (y * 2.09 - h.y) / h.r, z: z * 2.09 / h.r })) }));
/** What lives on a half (0 hers, 1 Nova's): where, and how large, in radii of the arc. */
export const living = (which) => HALVES[which].on;

const VERT = `attribute vec2 q; uniform vec2 size; uniform vec3 at; uniform float R; uniform vec2 span; varying vec2 p;
void main() { p = vec2(mix(span.x, span.y, q.x), q.y); vec2 k = (at.xy + p * R * at.z) / size * 2. - 1.; gl_Position = vec4(k.x, -k.y, 0., 1.); }`;
const FRAG = `
precision highp float; varying vec2 p;
uniform sampler2D pic, silk; uniform float t, alpha, open, which, mirror, wash, bright, near, nearA; uniform vec3 arc; uniform vec4 on[8];
float H(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + 1.), f.x), f.y); }
vec3 paint(vec2 q) { vec2 u = arc.xy + q * arc.z; if ((which < .5 && u.x > .5) || (which > .5 && u.x < .5) || u.x < .004 || u.y < .004 || u.x > .996 || u.y > .996) return vec3(0.); return texture2D(pic, u).rgb; }
float far(float a, float b) { return abs(mod(a - b + 3.14159265, 6.2831853) - 3.14159265); }
void main() {
  vec2 v = vec2(p.x * mirror, p.y); float r = length(v), a = atan(v.x, -v.y), mid = which < .5 ? -1.5707963 : 1.5707963, e = far(a, mid) / 1.72;
  if (e > open * 1.14 || r < .3) discard;
  vec2 along = vec2(-v.y, v.x) / max(r, .001), out_ = v / max(r, .001), q = v; float b = 0., held = 0.;
  for (int i = 0; i < 8; i++) {                         // the blossoms and moons, each swaying on its own
    vec4 l = on[i]; vec2 d = v - l.xy; float k = length(d) / l.z;
    if (k < 1.5) { float f = smoothstep(1.5, .6, k), s = mix(1., l.w * (1. + .03 * sin(t * 1.3 + float(i) * 1.9)), f), w = f * .09 * sin(t * .9 + float(i) * 2.3);
      q = l.xy + mat2(cos(w), sin(w), -sin(w), cos(w)) * d / max(s, .35); b += f * (max(l.w, 1.) - 1.) + f * .12 * sin(t * 2.1 + float(i) * 2.7); held = max(held, f); }
  }
  // the threads stream along the arc, more at the loose ends; what lives on it keeps its shape
  float n1 = N(vec2(a * 5. - t * .5, r * 7.)), n2 = N(vec2(a * 9. + t * .4, r * 11. + t * .25)), loose = (.35 + abs(r - 1.)) * (1. - .85 * held);
  q += along * (n1 - .5) * .05 * loose + out_ * (n2 - .5) * .028 * loose;
  vec3 c = paint(q) * (1. + b); float lum = max(c.r, max(c.g, c.b));
  vec3 s = texture2D(silk, vec2(a * .95493 * (which < .5 ? 1. : -1.) - t * .10, .5 + (r - 1.) * 1.5 + .05 * sin(a * 4. + t))).rgb;
  c *= .90 + .75 * max(s.r, s.b * .8) * smoothstep(.26, .06, abs(r - 1.)) * (1. - held);
  c *= 1. + .35 * pow(.5 + .5 * sin(a * 3. - t * 1.4), 6.); c += vec3(1., .95, 1.) * pow(N(vec2(a * 38., r * 46.) + t * .7), 9.) * lum * 1.4;
  c *= bright * (1. + near * .55 * exp(-pow(far(a, nearA) / .22, 2.)));
  c *= 1. + 1.7 * exp(-pow((wash * 1.25 - .06 - e) / .10, 2.)) * step(wash, .999);
  c *= smoothstep(0., .09, open * 1.14 - e) * (1. + 1.5 * exp(-pow((open * 1.14 - .03 - e) / .06, 2.)) * step(open, .98));
  c = c / (1. + .20 * max(c.r, max(c.g, c.b))) * 1.18;
  gl_FragColor = vec4(min(c, 1.), clamp(max(c.r, max(c.g, c.b)) * 1.1, 0., 1.) * .85) * alpha;
}`;

const pics = {}, heard = new Set();
for (const n of ["halves", "braid-gold", "braid-void"]) pics[n] = null;
/** Start loading the paintings. */
export function preload() {
    for (const n in pics) if (!pics[n]) { const i = pics[n] = new Image(); i.onload = () => { for (const f of heard) f(); }; i.src = `${ART}${n}.webp`; }
}
/** Calls back when a painting arrives; returns how to stop. */
export function onPaintings(fn) { heard.add(fn); return () => heard.delete(fn); }
const ready = (n) => pics[n]?.complete && pics[n].naturalWidth ? pics[n] : null;

let rig = null, broken = false;
function make() {
    const cv = document.createElement("canvas"), gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.warn("Elouise Toolbox | the wheel's light:", gl.getProgramInfoLog(prog)); return null; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1.42, 1, -1.42, 0, 1.42, 1, 1.42]), gl.STATIC_DRAW);
    const q = gl.getAttribLocation(prog, "q"); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const U = Object.fromEntries(["pic", "silk", "span", "size", "at", "R", "t", "alpha", "open", "which", "mirror", "wash", "bright", "near", "nearA", "arc", "on"].map(n => [n, gl.getUniformLocation(prog, n)]));
    const load = (n, wrap) => {
        const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pics[n]); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return x;
    };
    const r = { cv, gl, U, pic: load("halves", gl.CLAMP_TO_EDGE), silk: [load("braid-gold", gl.REPEAT), load("braid-void", gl.REPEAT)] };
    gl.uniform1i(U.pic, 0); gl.uniform1i(U.silk, 1);
    cv.addEventListener("webglcontextlost", () => { if (rig === r) rig = null; });     // the next frame makes a new one
    return r;
}

/**
 * Paint the halves of one frame. Returns the shared canvas (copy it at once), null while the painting loads, or false without WebGL.
 * halves: [{ which: 0|1, side: 0|1, x, y, scale (all in canvas pixels), R, t, alpha, open, wash, bright, near, nearA (radians), swell: [8] }]
 */
export function paintHalves(width, height, halves) {
    if (broken) return false;
    if (!ready("halves") || !ready("braid-gold") || !ready("braid-void")) return null;
    if (rig?.gl.isContextLost()) rig = null;
    rig ??= make();
    if (!rig) { broken = true; return false; }
    const { cv, gl, U, pic, silk } = rig;
    if (cv.width !== width || cv.height !== height) { cv.width = width; cv.height = height; }
    gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(U.size, width, height);
    for (const h of halves) {
        const H = HALVES[h.which], own = h.which === h.side;
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, silk[h.which]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pic);
        gl.uniform3f(U.at, h.x, h.y, h.scale); gl.uniform3f(U.arc, H.x / PIC, H.y / PIC, H.r / PIC);
        const left = !h.side, inner = h.which ? .40 : .30; gl.uniform2f(U.span, left ? -1.42 : -inner, left ? inner : 1.42);      // only where there is something to paint
        gl.uniform1f(U.mirror, own ? 1 : -1); gl.uniform1f(U.nearA, own ? h.nearA : -h.nearA);
        for (const k of ["which", "R", "t", "alpha", "open", "wash", "bright", "near"]) gl.uniform1f(U[k], h[k]);
        const v = []; H.on.forEach((o, i) => v.push(o.x, o.y, o.z, Math.max(.2, h.swell[i])));
        gl.uniform4fv(U.on, v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return cv;
}

/** Without WebGL: the painting itself, laid on a 2D canvas whose origin is the arc's centre, already scaled. */
export function layHalf(X, { which, side, R, alpha, open, bright }) {
    const p = ready("halves"), H = HALVES[which]; if (!p) return;
    const k = R / H.r, own = which === side, half = PIC / 2, px = p.naturalWidth / PIC, sx = which ? half : 0;
    X.save(); if (!own) X.scale(-1, 1);
    X.beginPath(); X.rect(-R * 1.5, -R * 1.5 * open, R * 3, R * 3 * open); X.clip();
    X.globalAlpha = Math.max(0, Math.min(1, alpha * Math.min(1, bright)));
    X.drawImage(p, sx * px, 0, half * px, PIC * px, (sx - H.x) * k, -H.y * k, half * k, PIC * k); X.restore();
}
