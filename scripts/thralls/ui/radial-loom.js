// The command wheel's ring, woven live: two endless painted strips (assets/ui/radial/loom-gold, loom-silk) bent round a circle and pulled
// slowly along it, so that her gold thread really runs through the ring and Nova's silk really flows. A light goes round with them.
// One small WebGL canvas, shared by every wheel; radial-ring.js copies it into its own. Without WebGL the same strips are laid in slices.

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;
export const ROUND = { gold: 6, silk: 4 };           // how many times each strip goes round the ring
export const SIDES = { her: 0, nova: 1, both: 2 };
const STRIP = 43;                                   // a strip's height in the wheel's pixels (the band itself is about three quarters of it)

const VS = `#version 300 es
in vec2 q; out vec2 p; uniform float span; void main(){ p = q * span; gl_Position = vec4(q, 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 p; out vec4 o;
uniform sampler2D gold, silk;
uniform float R, W, t, show, base, turning, sleep, lod, litA, litK, head, light, fold;
uniform vec2 sides; uniform vec3 litC;
const float T = 6.2831853;
float gap(float a, float b){ float d = abs(fract(a - b + .5) - .5); return d; }
float hash(vec2 v){ return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  float r = length(p); if (abs(r - R) > W * 1.6) discard;
  float a = fract(atan(p.x, p.y) / T), taper = 1., hot = 0.;
  float far = gap(a, base), side = sides.x;
  if (turning < 1.) {                                  // one ring's cloth running out over the other's
    float e = far - turning * .5; side = e < 0. ? sides.y : sides.x;
    float f = 1. - smoothstep(0., .035, abs(e)); taper *= 1. - .75 * f; hot += f;
  }
  if (show < 1.) {                                     // woven from the crest down both sides
    float e = show * 1.02 - gap(a, 0.) * 2.; if (e < 0.) discard;
    float f = 1. - smoothstep(0., .16, e); taper *= 1. - .85 * f; hot += f * .8;
  }
  float k = side > 1.5 ? smoothstep(-.026, .026, min(a < .75 ? a : a - 1., .5 - a)) : step(.5, side); bool nova = k > .5;    // the two run into each other under the crest and the clasp
  float at = a * T, sway = mix(1.1 * sin(at * 4. - t * .8) + .6 * sin(at * 9. + t * .7), 2.1 * sin(at * 5. - t * 1.1) + 1.2 * sin(at * 11. - t * 1.9), k);
  float near = exp(-pow(gap(a, litA) * 17., 2.)) * litK;
  float w = W * taper * (1. + .26 * near + k * .09 * sin(at * 7. - t * 1.6));
  float v = (r - R - sway * taper) / (2. * w) + .5; if (v < 0. || v > 1.) discard;
  float run = a * (nova ? ${ROUND.silk}. : ${ROUND.gold}.) - t * (nova ? .052 : .042);
  vec4 c = vec4(0.);
  if (k < 1.) c += (1. - k) * textureLod(gold, vec2(a * ${ROUND.gold}. - t * .042, 1. - v), lod);
  if (k > 0.) c += k * textureLod(silk, vec2(a * ${ROUND.silk}. - t * .052, 1. - v), lod);
  float lum = dot(c.rgb, vec3(.3, .55, .15));
  if (nova) {
    c.rgb *= 1. + .28 * sin(at * 6. - t * 2.1 + v * 3.) * sin(at * 3. + t * .7);         // the nebula brightens and dims in it
    vec2 g = vec2(run * 46., v * 6.), id = floor(g), f = fract(g) - .5 - .5 * (vec2(hash(id), hash(id + 7.)) - .5);
    float s = step(.84, hash(id + 3.)) * pow(max(0., sin(t * (1. + 2. * hash(id + 5.)) + 6.3 * hash(id))), 6.);
    c.rgb += c.a * s * vec3(1., .86, 1.) * (exp(-dot(f, f) * 90.) + .5 * exp(-abs(f.x) * 9. - abs(f.y) * 60.) + .5 * exp(-abs(f.y) * 9. - abs(f.x) * 60.));
    if (sides.x > 1.5 && side > 1.5) { c.rgb = mix(c.rgb, vec3(lum) * vec3(.62, .55, .72), .9 * sleep); c *= 1. - .45 * sleep; }
  }
  float b = fract(head - a), L = (exp(-b * 13.) + exp(-(1. - b) * 60.)) * light; if (nova && side > 1.5) L *= 1. - .8 * sleep;
  vec3 tint = nova ? vec3(1., .62, 1.) : vec3(1., .86, .52);
  c.rgb += c.rgb * L * 1.1 + tint * c.a * L * (.10 + .75 * lum * lum);
  c.rgb += c.rgb * near * .55 + litC * c.a * near * .22;
  c.rgb += c.a * hot * mix(tint, vec3(1.), .5) * .75;
  o = c * (1. - fold);
}`;

let GL = null, dead = false;
const strips = {};
let told = () => {};
/** Tell me when the painted strips have arrived. */
export const onStrips = (fn) => { told = fn; };
function strip(name) {
    if (!strips[name]) {
        const im = strips[name] = new Image(); im.decoding = "async";
        im.onload = () => told(); im.src = `${ART}loom-${name}.webp`;
    }
    return strips[name].complete && strips[name].naturalWidth ? strips[name] : null;
}
export const preload = () => { strip("gold"); strip("silk"); };

function engine() {
    if (GL || dead) return GL;
    try {
        const cv = document.createElement("canvas"), gl = cv.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
        if (!gl) throw 0;
        const pr = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
            const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) ?? "shader");
            gl.attachShader(pr, s);
        }
        gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error("link");
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const q = gl.getAttribLocation(pr, "q"); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
        const at = new Map(), u = (n) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(pr, n)); return at.get(n); };
        const texture = (unit, im) => {
            gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        };
        texture(0, strips.gold); texture(1, strips.silk); gl.uniform1i(u("gold"), 0); gl.uniform1i(u("silk"), 1);
        cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); GL = null; });      // the next frame makes a new one
        GL = { cv, gl, u };
    } catch (err) { dead = true; if (err) console.warn("elouise-toolbox | the wheel's ring is laid without WebGL:", err); }
    return GL;
}

/**
 * Lay the ring into `X` (its origin at the ring's middle, `px` real pixels to one of the wheel's).
 * o: R; from, to: whose ring it was and is ("her", "nova", "both"); base (degrees) and turning (0..1): where the new one spreads from and how far;
 * show 0..1: how much of it is woven; t seconds; sleep 0..1; lit { a, k, col }; head 0..1 and light: the light that goes round; fold 0..1: fading.
 */
export function weave(X, px, o) {
    if (!strip("gold") || !strip("silk") || o.show <= 0) return false;
    const E = engine();
    if (!E || E.gl.isContextLost()) return slices(X, o);
    const { cv, gl, u } = E, span = o.R + STRIP * .8, size = Math.min(2048, Math.ceil(2 * span * px / 16) * 16);
    if (cv.width !== size) cv.width = cv.height = size;
    gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
    const F = { span, R: o.R, W: STRIP / 2, t: o.t % 3600, show: o.show, base: ((o.base / 360) % 1 + 1) % 1, turning: o.turning, sleep: o.sleep, lod: Math.max(0, Math.log2(128 / (STRIP * size / (2 * span)))), litA: o.lit.a / 360, litK: o.lit.k, head: o.head, light: o.light, fold: o.fold };
    for (const k in F) gl.uniform1f(u(k), F[k]);
    gl.uniform2f(u("sides"), SIDES[o.from], SIDES[o.to]); gl.uniform3f(u("litC"), ...o.lit.col.map(v => v / 255));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    X.drawImage(cv, -span, -span, 2 * span, 2 * span);
    return true;
}

/** The same without WebGL: the strips in 120 short pieces. They run and spread, but do not sway or shine. */
function slices(X, o) {
    const n = 120, w = 2 * Math.PI * o.R / n;
    X.save(); X.globalAlpha = 1 - o.fold;
    for (let i = 0; i < n; i++) {
        const a = (i + .5) / n, gap = (b) => Math.abs((((a - b + .5) % 1) + 1) % 1 - .5);
        if (gap(0) * 2 > o.show) continue;
        const side = gap(o.base / 360) < o.turning * .5 ? o.to : o.from, nova = side === "both" ? a < .5 : side === "nova", im = nova ? strips.silk : strips.gold, k = nova ? ROUND.silk : ROUND.gold;
        const W = im.naturalWidth, sw = W * k / n, sx = ((((i / n * k - o.t * (nova ? .052 : .042)) % 1) + 1) % 1) * W;
        X.save(); X.rotate(a * Math.PI * 2); X.translate(-w / 2, -o.R - STRIP / 2);
        if (nova && side === "both") X.globalAlpha *= 1 - .7 * o.sleep;
        const first = Math.min(sw, W - sx), f = first / sw;
        X.drawImage(im, sx, 0, first, im.naturalHeight, 0, 0, w * f + .7, STRIP); if (f < 1) X.drawImage(im, 0, 0, sw - first, im.naturalHeight, w * f, 0, w * (1 - f) + .7, STRIP);
        X.restore();
    }
    X.restore();
    return true;
}
