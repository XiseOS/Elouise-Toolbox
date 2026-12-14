// The wheel's painted energy: her two strands as painted silk (assets/ui/radial/braid-gold|void.webp) laid along any
// line, sliding in two layers at different speeds, plus the painted sprites (nests round the knots, the void veil,
// the bloom). One small WebGL canvas is shared by every wheel and kept; radial-braid.js draws it into its own canvas. The
// Command Deck (deck-energy.js) uses the same ribbons on a canvas of its own.
// Without WebGL, ribbons() returns null and the wheel falls back to its drawn strokes.

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;

const VERT = `
attribute vec2 p; attribute vec2 uv; attribute vec2 k; uniform vec2 size; varying vec2 q; varying vec2 l;
void main() { q = uv; l = k; vec2 c = p / size * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); }`;
// l.x is how brightly the strand burns here, l.y how solid its body is (it hides what lies under it).
const FRAG = `
precision highp float; varying vec2 q; varying vec2 l; uniform sampler2D tex; uniform float t; uniform float body; uniform vec3 ink;
void main() {
  float e = abs(q.y * 2.0 - 1.0), w = 6.2831853;
  vec2 a = vec2(q.x - t, q.y + .035 * sin(w * (q.x * 2.0) + t * 9.0) * (1.0 - e));
  vec2 b = vec2(q.x * 2.0 + .37 - t * 2.6, .5 + (q.y - .5) * 1.25);
  vec3 c = texture2D(tex, a).rgb, d = texture2D(tex, b).rgb;
  c = 1.0 - (1.0 - c) * (1.0 - d * .38);
  float m = max(c.r, max(c.g, c.b));
  float cover = clamp((smoothstep(1.0, .35, e) * body + m * .8) * l.y, 0.0, 1.0);
  vec3 col = c * l.x;
  float over = max(0.0, max(col.r, max(col.g, col.b)) - 1.0);
  gl_FragColor = vec4(min(col + over * .5 + ink * cover, 1.0), min(1.0, max(cover, m * min(l.x, 1.0))));
}`;

const rigs = new Map();   // who draws ("wheel", "deck") -> its canvas
let broken = false;
function makeRig(who) {
    const cv = document.createElement("canvas");
    const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: "high-performance" });
    if (!gl) return null;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn("Elouise Toolbox | wheel ribbons:", gl.getProgramInfoLog(prog)); return null; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    ["p", "uv", "k"].forEach((n, i) => { const at = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 24, i * 8); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const U = Object.fromEntries(["size", "t", "body", "ink"].map(n => [n, gl.getUniformLocation(prog, n)]));
    const r = { cv, gl, U, tex: {} };
    cv.addEventListener("webglcontextlost", () => { if (rigs.get(who) === r) rigs.delete(who); });   // the next frame makes a new one
    return r;
}

const imgs = new Map(), waiting = new Set();
/** A painted sprite, or null until it has loaded. */
export function sprite(name) {
    let i = imgs.get(name);
    if (!i) { i = new Image(); i.onload = () => { for (const f of waiting) f(); }; i.src = `${ART}${name}.webp`; imgs.set(name, i); }
    return i.complete && i.naturalWidth ? i : null;
}
/** Calls back whenever a sprite arrives; returns how to stop. */
export function onSprites(fn) { waiting.add(fn); return () => waiting.delete(fn); }
export function preload() { for (const n of ["braid-gold", "braid-void", "nest-gold", "nest-void", "aura", "bloom"]) sprite(n); }

const KINDS = { gold: { img: "braid-gold", body: .25, ink: [.05, .02, .0] }, void: { img: "braid-void", body: .95, ink: [.045, .012, .085] } };

/** False once WebGL has turned out to be missing: whoever draws should use its plain look. */
export function canPaint() { return !broken; }
/** Give back the memory of a large canvas that is no longer shown. */
export function restRibbons(who) { const r = rigs.get(who); if (r) r.cv.width = r.cv.height = 1; }

/**
 * Starts a frame of ribbons at this size, or returns null if they can't be drawn. draw() lays one ribbon:
 * pts is a list of [x, y, u, half width, light, body], in the caller's units; u counts repeats of the painting.
 * who names the canvas: each user has its own, so two can draw in the same frame.
 */
export function ribbons(width, height, scale, ox, oy, who = "wheel") {
    if (broken || !sprite("braid-gold") || !sprite("braid-void")) return null;
    let rig = rigs.get(who);
    if (!rig) { rig = makeRig(who); if (!rig) { broken = true; return null; } rigs.set(who, rig); }
    const { cv, gl, U, tex } = rig;
    if (gl.isContextLost()) { rigs.delete(who); return null; }
    if (cv.width !== width || cv.height !== height) { cv.width = width; cv.height = height; }
    gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(U.size, width, height);
    return {
        canvas: cv,
        draw(kind, pts, t) {
            const n = pts.length; if (n < 2) return;
            const K = KINDS[kind];
            if (!tex[kind]) {
                gl.bindTexture(gl.TEXTURE_2D, tex[kind] = gl.createTexture());
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, sprite(K.img));
                gl.generateMipmap(gl.TEXTURE_2D);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            }
            gl.bindTexture(gl.TEXTURE_2D, tex[kind]);
            const v = new Float32Array(n * 12);
            for (let i = 0; i < n; i++) {
                const [x, y, u, w, light, body] = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
                const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
                v.set([(x + nx) * scale + ox, (y + ny) * scale + oy, u, 0, light, body, (x - nx) * scale + ox, (y - ny) * scale + oy, u, 1, light, body], i * 12);
            }
            gl.uniform1f(U.t, t % 1000); gl.uniform1f(U.body, K.body); gl.uniform3f(U.ink, ...K.ink);
            gl.bufferData(gl.ARRAY_BUFFER, v, gl.STREAM_DRAW);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
        }
    };
}
