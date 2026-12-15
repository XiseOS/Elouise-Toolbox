// Physical summon animations. Her thralls are bodies, not light: the ground splits and a thrall is
// hauled up out of it on her gold threads; a Skeletal Lancer is put together from flying bone; a
// Recurring Nightmare climbs out of a pool of shadow; Amalgamate drags two thralls into each other.
//
// The token's own picture is never bent or squashed. A "puppet" is a copy of the token's picture that
// this module moves (slides, tilts a little, scales evenly, fades) while the real picture is held
// invisible; at the end the real one is shown again in its place. The real picture is hidden from
// its very first frame (drawToken), so nothing pops in and then vanishes.
//
// Each kind comes in several ways (RISE_VARIANTS, FUSE_VARIANTS); by default one is picked per token,
// the same on every client (a hash of its id; Amalgamate's is chosen by the sender). Bodies form and
// burn away through dissolve masks (see dissolver) rather than plain fades.
//
// All slow and eased: nothing blinks or shakes. Off when Canvas animations is off, Quiet is on, or
// the system asks for reduced motion (canvas-fx gates every effect).

import { drawUnseen, fxKit, fxEnabled, whenIdle, registerFxType, broadcastFx, skipRelease, setSummonGone } from "./canvas-fx.js";
import { sequenceOf, films, schedule } from "./clip-fx.js";
import { summonGlowHandoff } from "./summon-aura.js";
import { addFarewell, farewellOn } from "./farewell.js";
import { playSpiritSound } from "./spirit-sound.js";
import { spiritPuffs } from "./spirit-form.js";

const K = () => fxKit; // read lazily: canvas-fx finishes loading first

/** How long after the fusion starts the second thrall should leave the board and the first grow (ms). */
export const FUSE_SWAP_MS = 1150;

/* ---------------------------------------------------------------- puppets */

/** tokenId → { reveal } while this module holds the token's real picture hidden (reveal: 0..1). */
const held = new Map();
let enforcing = false;

function applyHold(obj, h) {
    if (!obj || obj.destroyed || !obj.mesh) return;
    obj.mesh.alpha = h.reveal * (obj.alpha ?? 1) * (obj.document?.alpha ?? 1);
    const show = h.reveal >= 1;
    for (const part of ["nameplate", "bars", "effects", "tooltip", "border"]) if (obj[part] && !show) obj[part].visible = false;
}
function enforce() {
    if (!held.size) return stopEnforcing();
    for (const [id, h] of held) applyHold(canvas.scene?.tokens?.get(id)?.object, h);
}
function startEnforcing() {
    if (enforcing || !canvas.app?.ticker) return;
    // NORMAL priority: after Foundry applies its render flags (OBJECTS), before the frame is drawn (LOW).
    canvas.app.ticker.add(enforce, null, PIXI.UPDATE_PRIORITY.NORMAL);
    enforcing = true;
}
function stopEnforcing() {
    if (!enforcing) return;
    canvas.app?.ticker?.remove(enforce);
    enforcing = false;
}
function hold(id) {
    if (!held.has(id)) held.set(id, { reveal: 0 });
    startEnforcing();
    applyHold(canvas.scene?.tokens?.get(id)?.object, held.get(id));
    return held.get(id);
}
/** Is a summoning holding this token hidden, or about to (summon-aura.js waits for it)? */
export function summonHolds(id) {
    return held.has(id) || waiting.has(id);
}

/** Give the token its own picture back, exactly as Foundry would draw it. */
function release(id) {
    if (!held.delete(id)) return;
    const obj = canvas.scene?.tokens?.get(id)?.object;
    if (obj && !obj.destroyed) obj.renderFlags.set({ refreshState: true, refreshMesh: true, refreshVisibility: true });
}

/** A copy of a token's picture in the effect, standing exactly where the real one is drawn. */
function puppet(fx, doc) {
    const obj = doc?.object;
    const m = obj?.mesh;
    if (!m || obj.destroyed || !m.texture) return null;
    const s = new PIXI.Sprite(m.texture);
    s.anchor.set(m.anchor.x, m.anchor.y);
    s.scale.set(m.scale.x, m.scale.y);
    s.position.set(m.position.x, m.position.y);
    s.rotation = m.rotation ?? 0;
    s.tint = m.tint ?? 0xffffff;
    const h = hold(doc.id);
    fx.cleanups.push(() => release(doc.id));
    return { s, h, id: doc.id, home: { x: m.position.x, y: m.position.y, sx: m.scale.x, sy: m.scale.y }, w: Math.abs(m.width), hgt: Math.abs(m.height) };
}

/* ---------------------------------------------------------------- dissolve masks */

// A body that burns away, or forms, along a ragged edge instead of fading evenly: an alpha mask
// driven by a noise texture (and optionally a ramp: bottom-first, or centre-out), with the edge lit.
// One shader, used as a filter on a sprite or container.

let NOISE = null;
/** A tiling 256px cloud texture (a few octaves of smoothed value noise), made once. */
export function noiseTexture() {
    if (NOISE && !NOISE.destroyed) return NOISE;
    const N = 256, el = document.createElement("canvas");
    el.width = el.height = N;
    const g = el.getContext("2d"), img = g.createImageData(N, N), acc = new Float32Array(N * N);
    let amp = 1, total = 0;
    for (const cells of [4, 8, 16, 32, 64]) {
        const grid = Array.from({ length: cells * cells }, () => Math.random());
        const at = (x, y) => grid[((y % cells) * cells) + (x % cells)];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const fx = (x / N) * cells, fy = (y / N) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy);
            let tx = fx - x0, ty = fy - y0;
            tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
            const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
            const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
            acc[y * N + x] += (top + (bot - top) * ty) * amp;
        }
        total += amp;
        amp *= .5;
    }
    for (let i = 0; i < N * N; i++) {
        const v = Math.round((acc[i] / total) * 255);
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    NOISE = PIXI.Texture.from(el);
    NOISE.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;
    return NOISE;
}

const DISSOLVE_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform sampler2D uNoise;
uniform highp vec4 inputSize;   // shared with PIXI's filter vertex shader: same precision or it won't link
uniform highp vec4 outputFrame;
uniform float uProgress;  // 0: all there, 1: all gone
uniform float uEdge;      // width of the lit edge
uniform vec3 uEdgeColor;
uniform float uGlow;
uniform float uScale;     // noise repeats across the area
uniform vec2 uSeed;
uniform float uRamp;      // how much the shape leads over the noise (0..1)
uniform float uMode;      // 0 up, 1 out, 2 down, 3 sweep, 4 shards, 5 rows, 6 rim, 7 ink
uniform vec2 uParam;      // sweep: direction; shards: (cells across, -); rows: (rows, -)
uniform float uWarp;      // domain warp: the noise is pushed around by itself, like ink in water
uniform vec3 uOrigin;     // where "out" (and the other centred modes) spread from, and the distance scale (default .5, .5, 1)
uniform vec3 uShadeColor; // shade: what is built comes up out of this colour (off while uShadeBand is 0)
uniform float uShadeBand; // how far behind the edge (in field units) it takes to come up out of the shade
uniform float uShadeEdge; // how dark it is right behind the edge (0..1)
uniform float uShadeAll;  // how dark all of it still is (0..1)

vec2 hash2(vec2 p) {
    return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}

void main(void) {
    vec4 c = texture2D(uSampler, vTextureCoord);
    c *= step(.03, c.a);  // drop near-clear fringe: a keyed picture can hide stray green there
    vec2 uv = vTextureCoord * inputSize.xy / outputFrame.zw;
    vec2 q = uv;
    if (uWarp > 0.) {
        vec2 w = vec2(texture2D(uNoise, uv * 1.3 + uSeed).r, texture2D(uNoise, uv * 1.3 + uSeed + .37).r) - .5;
        q += w * uWarp;
    }
    float n = texture2D(uNoise, q * uScale + uSeed).r;
    n = clamp((n - .5) * 1.8 + .5, 0., 1.);
    float base = n;
    float radial = clamp(length((uv - uOrigin.xy) * 2.) * uOrigin.z, 0., 1.);
    float ramp;
    if (uMode < .5) ramp = uv.y;                                   // the bottom stays longest / forms first
    else if (uMode < 1.5) ramp = 1. - radial;                      // the centre
    else if (uMode < 2.5) ramp = 1. - uv.y;                        // the top
    else if (uMode < 3.5) ramp = clamp(dot(uv - .5, uParam) + .5, 0., 1.); // one side
    else if (uMode < 4.5) {                                        // shards: whole cells at a time
        vec2 g = q * uParam.x, id = floor(g), f = fract(g), best = vec2(0.);
        float d = 8.;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 o = vec2(float(i), float(j));
            vec2 r = o + hash2(id + o) - f;
            float e = dot(r, r);
            if (e < d) { d = e; best = id + o; }
        }
        base = hash2(best + uSeed * 17.).x * .94 + n * .06;
        ramp = 1. - radial;
    }
    else if (uMode < 5.5) {                                        // rows, top first, ragged along each
        float rows = max(1., uParam.x);
        ramp = 1. - (floor(uv.y * rows) + .5) / rows;
    }
    else if (uMode < 6.5) ramp = radial;                           // the rim
    else ramp = 1. - radial;                                       // ink: warped noise from the centre
    float field = mix(base, ramp, uRamp);
    float p = mix(-uEdge - .02, 1.02, uProgress);
    float soft = uShadeBand > 0. ? .03 : .012;                     // shaded: a smokier front
    float keep = smoothstep(p - soft, p + soft, field);
    float band = keep * (1. - smoothstep(p, p + uEdge, field));
    vec4 o = c * keep;
    if (uShadeBand > 0.) {                                         // it comes up out of the shade behind the edge
        float light = (1. - uShadeEdge * (1. - smoothstep(0., uShadeBand, field - p))) * (1. - uShadeAll);
        o.rgb = mix(uShadeColor * o.a, o.rgb, light);
    }
    // The edge leans toward its colour (and a little past, for heat) without ever exceeding the
    // pixel's own alpha, so the result stays valid premultiplied colour on any pipeline.
    float lit = clamp(band * uGlow, 0., 1.);
    o.rgb = min(mix(o.rgb, uEdgeColor * o.a, lit) + uEdgeColor * o.a * lit * .5, vec3(o.a));
    gl_FragColor = o;
}`;

const MASK_MODES = { up: 0, out: 1, down: 2, sweep: 3, shards: 4, rows: 5, rim: 6, ink: 7 };

/**
 * A dissolve filter. `set(progress)` moves the edge: 0 shows everything, 1 nothing. To make a body
 * form, run it from 1 to 0. Which part stays longest (and so forms first):
 *   up: the bottom (builds from the ground up)   down: the top (lowered or stitched from above)
 *   out: the centre (spreads from the middle)    rim: the outline (shadow closing inward)
 *   sweep: the side `angle` points to            rows: row by row from the top, ragged (stitched)
 *   shards: whole Voronoi cells, centre first     ink: warped, smoky noise from the centre
 * `cells` (shards) and `rows` set how many; `warp` pushes the noise around itself. `origin` ([u, v] in the
 * picture, 0..1 from its top left) moves the centre the centred modes spread from (out: a face, say); the
 * distance is then scaled so the farthest corner is the edge (or, with `reach`, that distance in picture widths:
 * a smaller reach spends more of the time on the figure). Without it the middle, as before.
 * `shade` (a colour): what is built comes up out of that colour behind the edge (`shadeBand` field units behind it);
 * `f.shadeSet(edge, all)` sets how dark it is just behind the edge and everywhere (both 0..1). Without it, as before.
 */
function dissolver({ edge = .08, colour = 0x9a82e6, glow = 1.4, scale = 2.2, ramp = .55, mode = "up", angle = 0, cells = 7, rows = 7, warp = 0, origin = null, reach = null, shade = null, shadeBand = .3 } = {}) {
    const [ox, oy] = Array.isArray(origin) && origin.length === 2 ? origin.map(Number) : [.5, .5];
    const far = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => Math.hypot(x - ox, y - oy)));
    const oz = origin ? 1 / (2 * (Number(reach) > 0 ? Number(reach) : far)) : 1;
    const rgb = (v) => (PIXI.Color ? new PIXI.Color(v).toRgbArray() : PIXI.utils.hex2rgb(v)).slice(0, 3);
    const c = rgb(colour);
    const f = new PIXI.Filter(undefined, DISSOLVE_FRAG, {
        uNoise: noiseTexture(), uProgress: 0, uEdge: edge, uEdgeColor: Float32Array.from(c.slice(0, 3)), uGlow: glow,
        uScale: scale, uSeed: Float32Array.from([Math.random(), Math.random()]), uRamp: ramp, uMode: MASK_MODES[mode] ?? 0,
        uParam: Float32Array.from(mode === "sweep" ? [Math.cos(angle), Math.sin(angle)] : [mode === "rows" ? rows : cells, 0]),
        uWarp: mode === "ink" && !warp ? .35 : warp, uOrigin: Float32Array.from([ox, oy, oz]),
        uShadeColor: Float32Array.from(shade == null ? [0, 0, 0] : rgb(shade)), uShadeBand: shade == null ? 0 : shadeBand,
        uShadeEdge: 0, uShadeAll: 0
    });
    f.padding = 0;
    f.resolution = canvas.app?.renderer?.resolution ?? 1;
    f.set = (t) => { f.uniforms.uProgress = Math.max(0, Math.min(1, t)); };
    f.shadeSet = (edgeK, allK) => { f.uniforms.uShadeEdge = edgeK; f.uniforms.uShadeAll = allK; };
    return f;
}

/* ---------------------------------------------------------------- textures: earth, bone, flesh */

let CHUNKS = null;
function chunkTexture(points, size = 40) {
    const el = document.createElement("canvas");
    el.width = el.height = size;
    const g = el.getContext("2d");
    g.fillStyle = "#fff";
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x * size, y * size) : g.moveTo(x * size, y * size)));
    g.closePath();
    g.fill();
    // A darker lower edge so a clod reads as a solid lump, not a flat shape.
    g.globalCompositeOperation = "source-atop";
    const grad = g.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(1, "rgba(0,0,0,.45)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return PIXI.Texture.from(el);
}
function chunks() {
    if (CHUNKS) return CHUNKS;
    const blob = (n, jitter) => Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2, r = .32 + Math.random() * jitter;
        return [.5 + Math.cos(a) * r, .5 + Math.sin(a) * r];
    });
    CHUNKS = {
        clods: [blob(6, .14), blob(7, .12), blob(5, .16)].map(p => chunkTexture(p)),
        shards: [
            [[.1, .52], [.55, .38], [.92, .46], [.6, .6]],
            [[.08, .5], [.4, .42], [.95, .5], [.42, .58]],
            [[.15, .45], [.7, .35], [.88, .55], [.3, .62]]
        ].map(p => chunkTexture(p))
    };
    return CHUNKS;
}

const EARTH = [0x3b3129, 0x4a3d31, 0x2c2420, 0x5a4a3c];
const BONE = [0xdcd2c0, 0xc9bda8, 0xe8e0d0];
const FLESH = [0x6e4a52, 0x8e3a62, 0x5a3a40, 0xb08a8a];
const STONE = [0x8a8278, 0x6e675e, 0x9a928a]; // carved grave stone

// Painted pieces (assets/fx, cut from Codex sheets by tools/cut_sprites.py): earth clods, carved grave
// stone, bone (some tied with her gold thread) and stitched dead limbs. Loaded once; until they are in, the drawn shapes stand in.
const PAINTED = { earth: [], stone: [], bone: [], flesh: [], fissure: null };
let paintedLoad = null;
function loadPainted() {
    if (paintedLoad) return paintedLoad;
    const base = `modules/${K().MODULE}/assets/fx/`;
    const get = (name, nums) => Promise.all(nums.map(n => PIXI.Assets.load(`${base}${name}-${String(n).padStart(2, "0")}.webp`).catch(() => null)))
        .then(list => list.filter(t => t && t.valid !== false && t.width > 1));
    paintedLoad = Promise.all([get("clod", [1, 2, 4, 5, 7, 8]), get("clod", [3, 6, 9]), get("bone", [1, 2, 3, 4, 5, 6, 7, 8, 9]), get("limb", [1, 2, 3, 5, 7, 8, 9])])
        .then(([earth, stone, bone, flesh]) => Object.assign(PAINTED, { earth, stone, bone, flesh }));
    PIXI.Assets.load(`${base}fissure.webp`).then(t => { if (t?.width > 1) PAINTED.fissure = t; }).catch(() => null);
    return paintedLoad;
}
const LIT = [0xffffff, 0xece4da, 0xd8cec2]; // painted pieces keep their colour; a little shade varies them

/**
 * The texture and tint for one thrown or gathered piece. `colours` says the material (EARTH, BONE,
 * FLESH, or a list with grave colours in it); `shards` asks for bone. `k` scales `size`, since a painted
 * piece fills its picture where a drawn one fills two thirds.
 */
function chip(colours, shards = false) {
    const { pick } = K();
    const bone = shards || colours === BONE;
    const flesh = colours === FLESH;
    if (bone && PAINTED.bone.length) return { tex: pick(PAINTED.bone), tint: pick(LIT), k: 1.15 };
    if (flesh && PAINTED.flesh.length) return { tex: pick(PAINTED.flesh), tint: pick(LIT), k: 1.3 };
    if (colours === STONE && PAINTED.stone.length) return { tex: pick(PAINTED.stone), tint: pick(LIT), k: 1.1 };
    if (!bone && !flesh && PAINTED.earth.length) {
        const grave = colours !== EARTH && PAINTED.stone.length && Math.random() < .35;
        return { tex: pick(grave ? PAINTED.stone : PAINTED.earth), tint: pick(LIT), k: .95 };
    }
    const tex = chunks();
    return { tex: pick(bone ? tex.shards : tex.clods), tint: pick(colours), k: 1 };
}

/* ---------------------------------------------------------------- pieces of a summoning */

/** Where the feet are: a little above the bottom of the token's square. */
function groundOf(doc) {
    const g = canvas.grid.size, w = doc.width * g, h = doc.height * g;
    return { x: doc.x + w / 2, y: doc.y + h * .82, w, h };
}

/**
 * The painted split: the fissures of a cracked-earth painting, laid flat on the floor and opened
 * from the centre out through a dissolve mask whose moving edge glows with her magic.
 */
function fissure(fx, x, y, { radius, at = 0, grow = .55, stay = 1.2, fade = .6, tint = 0xffffff, seep }) {
    const { rand, smooth, easeOut } = K();
    const flat = new PIXI.Container();             // flattened like a floor seen at an angle
    flat.position.set(x, y);
    flat.scale.set(1, .55);
    const s = new PIXI.Sprite(PAINTED.fissure);
    s.anchor.set(.5);
    s.rotation = rand(0, 6.28);
    s.tint = tint;
    const k = (radius * 2.25) / PAINTED.fissure.width;
    s.scale.set(k * (Math.random() < .5 ? -1 : 1), k);
    // Her magic glowing up through the split: the same fissures again, added on in violet, so the
    // split reads on a dark map as well as a light one.
    const lit = new PIXI.Sprite(PAINTED.fissure);
    lit.anchor.set(.5);
    lit.rotation = s.rotation;
    lit.scale.copyFrom(s.scale);
    lit.tint = seep;
    lit.blendMode = K().ADD();
    flat.addChild(s, lit);
    const mask = dissolver({ mode: "out", ramp: .72, edge: .07, colour: seep, glow: 2.2, scale: 3 });
    flat.filters = [mask];
    flat.visible = false;
    fx.root.addChildAt(flat, 0); // on the ground: always under the bodies
    fx.steps.push((age) => {
        const t = age - at;
        flat.visible = t > 0;
        if (t <= 0) return;
        mask.set(1 - easeOut(t / grow));                     // opens outward
        const dim = 1 - smooth((t - grow) / (stay * .8)); // the seep dims once open
        mask.uniforms.uGlow = 2.2 * dim + .05;
        lit.alpha = .25 + .75 * dim;
        flat.alpha = 1 - smooth((t - grow - stay) / fade);
    });
}

/** Jagged cracks spreading over the ground from (x, y), flattened like a floor seen at an angle. */
function cracks(fx, x, y, { radius, branches = 6, at = 0, grow = .55, stay = 1.2, fade = .6, tint = 0x241a15, seep = null } = {}) {
    const { rand, unit, smooth, clamp01, easeOut, ADD, C } = K();
    seep = seep ?? C.violet; // her magic glowing up through the split ground
    if (PAINTED.fissure) return fissure(fx, x, y, { radius, at, grow, stay, fade, seep, tint: tint === 0x241a15 ? 0xffffff : 0xffb0c0 });
    const u = unit();
    const paths = [];
    for (let b = 0; b < branches; b++) {
        const base = (b / branches) * Math.PI * 2 + rand(-.35, .35);
        const len = radius * rand(.6, 1);
        const pts = [{ x: 0, y: 0 }];
        let a = base;
        for (let i = 1; i <= 6; i++) {
            a += rand(-.45, .45);
            const d = (len / 6) * i;
            pts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * .5 });
        }
        paths.push({ pts, width: rand(2.6, 4) * u });
        if (Math.random() < .6) { // a smaller fork off the middle
            const from = pts[3], fa = a + rand(.5, 1.1) * (Math.random() < .5 ? -1 : 1), fl = len * rand(.25, .4);
            paths.push({ pts: [from, { x: from.x + Math.cos(fa) * fl * .5, y: from.y + Math.sin(fa) * fl * .25 }, { x: from.x + Math.cos(fa) * fl, y: from.y + Math.sin(fa) * fl * .5 }], width: rand(1.2, 2) * u, late: .35 });
        }
    }
    const lit = new PIXI.Graphics();
    lit.blendMode = ADD();
    lit.position.set(x, y);
    const g = new PIXI.Graphics();
    g.position.set(x, y);
    fx.root.addChildAt(g, 0); // on the ground: always under the bodies
    fx.root.addChildAt(lit, 0);
    fx.steps.push((age) => {
        const t = age - at;
        g.clear();
        lit.clear();
        if (t <= 0) return;
        const alpha = 1 - smooth((t - grow - stay) / fade);
        if (alpha <= 0) return;
        for (const p of paths) {
            const k = easeOut(clamp01((t / grow - (p.late ?? 0)) / (1 - (p.late ?? 0))));
            if (k <= 0) continue;
            const n = p.pts.length - 1, reach = k * n;
            // Drawn segment by segment so it tapers: wide at the centre, fine at the tips.
            const draw = (w, colour, a, dy = 0, on = g) => {
                for (let i = 1; i <= Math.ceil(reach); i++) {
                    const f = Math.min(1, reach - (i - 1)), q0 = p.pts[i - 1], q1 = p.pts[i];
                    const taper = 1 - ((i - 1) / n) * .75;
                    on.lineStyle(Math.max(.6, w * taper), colour, a * alpha);
                    on.moveTo(q0.x, q0.y + dy);
                    on.lineTo(q0.x + (q1.x - q0.x) * f, q0.y + (q1.y - q0.y) * f + dy);
                }
            };
            const glowA = .5 * (1 - smooth((t - grow) / (stay + fade))); // brightest as it splits, then dims
            draw(p.width * 3, seep, .14 * glowA / .5, 0, lit);
            draw(p.width * .8, seep, glowA, 0, lit);
            draw(p.width * 2.2, 0x000000, .14);          // a soft shadow round the crack
            draw(p.width, tint, .78);                    // the crack
            draw(Math.max(1, p.width * .25), 0x9a8a74, .3, p.width * .5); // the lit lip below it
        }
    });
}

/** The dark opening in the ground the body comes out of. */
function hole(fx, x, y, w, { at = 0, dur = 2, peak = .85, tint = 0x0a0608 } = {}) {
    const { swell, easeOut } = K();
    const s = new PIXI.Sprite(K().textures().glow);
    s.anchor.set(.5);
    s.tint = tint;
    s.alpha = 0;
    fx.root.addChildAt(s, 0); // on the ground, under the bodies and the cracks
    const base = (w * 1.15) / (s.texture.width || 256);
    fx.steps.push((age) => {
        const t = (age - at) / dur;
        s.alpha = peak * swell(t, .2, .35);
        const k = .55 + .45 * easeOut(t / .4);
        s.scale.set(base * k, base * k * .38);
        s.position.set(x, y);
    });
}

/** Clods of earth (or bone, or flesh) thrown up and falling back. */
function debris(fx, x, y, { n = 16, spread = 60, up = [90, 170], colours = EARTH, shards = false, at = 0, size = [10, 18], life = [.9, 1.3] } = {}) {
    const { rand, pick, unit } = K();
    const z = fx.zoom ?? 1, u = unit() * z; // bigger summons throw bigger pieces further
    for (let i = 0; i < n; i++) {
        const a = rand(-Math.PI, 0), side = Math.cos(a), c = chip(colours, shards);
        fx.particle({
            tex: c.tex, add: false, tint: c.tint, size: rand(size[0], size[1]) * u * c.k,
            x: x + side * rand(0, spread * .4) * u, y: y + rand(-4, 4) * u,
            vx: side * rand(20, spread) * u, vy: -rand(up[0], up[1]) * u / Math.sqrt(z), ay: 330 * u / z, drag: .85, vr: rand(-6, 6),
            life: rand(life[0], life[1]), delay: at + rand(0, .18), fadeIn: .05, fadeOut: .3, alpha: .95, grow: [1, .9]
        });
    }
}

/** A low ring of dust rolling outward over the ground. */
function dust(fx, x, y, { n = 10, radius = 60, at = 0, tint = 0x6b625a, peak = .3 } = {}) {
    const { rand, unit } = K();
    const u = unit() * (fx.zoom ?? 1), tex = K().textures().glow;
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-.2, .2), sp = rand(30, 55) * u;
        fx.particle({
            tex, add: false, tint, size: rand(radius * .5, radius * .8) * u, x: x + Math.cos(a) * 6 * u, y: y + Math.sin(a) * 3 * u,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * .45 - 6 * u, drag: .35,
            life: rand(1.1, 1.5), delay: at + rand(0, .1), fadeIn: .15, fadeOut: .6, alpha: rand(peak * .7, peak), grow: [.5, 1.3]
        });
    }
}

/**
 * Her gold threads coming down from above and pulling taut on a body: a few curves from high over
 * `target()` (which gives the attach points each frame), slack at first, then tight, then let go.
 */
function threads(fx, target, { count = 3, at = 0, taut = .6, until = 1.6, fade = .45, height = 2.6 } = {}) {
    const { rand, unit, easeOut, smooth, C, ADD } = K();
    const u = unit();
    const g = new PIXI.Graphics();
    g.blendMode = ADD();
    fx.root.addChild(g);
    const seeds = Array.from({ length: count }, (_, i) => ({ off: (i - (count - 1) / 2) / Math.max(1, count - 1), sway: rand(-1, 1) }));
    fx.steps.push((age) => {
        g.clear();
        const t = age - at;
        if (t <= 0) return;
        const pts = target();
        if (!pts) return;
        const alpha = smooth(t / .25) * (1 - smooth((t - until) / fade));
        if (alpha <= 0) return;
        const tight = easeOut(t / taut);
        for (const sd of seeds) {
            const end = { x: pts.x + sd.off * pts.w * .5, y: pts.y };
            const top = { x: pts.x + sd.off * pts.w * 1.4 + sd.sway * 10 * u, y: pts.y - pts.h * height };
            const reach = Math.min(1, t / .3); // the thread comes down first
            const ex = top.x + (end.x - top.x) * reach, ey = top.y + (end.y - top.y) * reach;
            const sag = (1 - tight) * pts.h * .35;
            const cx = (top.x + ex) / 2 + sd.sway * (1 - tight) * 14 * u, cy = (top.y + ey) / 2 + sag;
            for (const [w, a] of [[4 * u, .14], [1.3 * u, .85]]) {
                g.lineStyle(w, C.gold, a * alpha);
                g.moveTo(top.x, top.y);
                g.quadraticCurveTo(cx, cy, ex, ey);
            }
        }
    });
}

/** A soft glow (her colours, or a dark one with a normal blend). */
function glow(fx, x, y, size, tint, o = {}) {
    fx.glow(x, y, size, tint, o);
}

/* ---------------------------------------------------------------- the summonings */

/**
 * The body comes up out of the ground: it starts a full height below the ground line, hidden under it
 * by a mask, and rises (eased, no bounce) to where the token stands.
 */
function riseFromGround(fx, p, groundY, { at = .3, dur = 1.2, tilt = 0 } = {}) {
    const { easeOut, smooth } = K();
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff);
    mask.drawRect(p.home.x - p.w * 3, groundY - p.hgt * 6, p.w * 6, p.hgt * 6);
    mask.endFill();
    fx.root.addChild(mask);
    fx.root.addChild(p.s);
    p.s.mask = mask;
    const drop = p.hgt * 1.05;
    fx.steps.push((age) => {
        const t = (age - at) / dur;
        const k = t <= 0 ? 0 : easeOut(Math.min(1, t));
        p.s.position.set(p.home.x, p.home.y + drop * (1 - k));
        p.s.rotation = tilt * (1 - smooth(t));
        p.s.alpha = smooth(t / .15);
    });
}

// Out of a pit: a soft mask along the pit's near lip, so the body is only ever seen inside the hole and above it. The
// lip is the lower half of an ellipse, uneven and smoky; near it the art sinks into the pit's own darkness. Once the
// body is nearly up the mask slides away beneath it. Positions are in squares from the pit's middle.
const PIT_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform sampler2D uNoise;
uniform highp vec4 inputSize;
uniform highp vec4 outputFrame;
uniform vec2 uAt;       // the pit's middle on the screen
uniform float uUnit;    // one square on the screen
uniform vec2 uHalf;     // the ellipse: half its width, half its height
uniform float uOpen;    // how far the mask has slid down
uniform float uSoft;    // how smoky the line is
uniform float uShade;   // how dark the depth still is (0..1)
uniform float uDeep;    // where the dark begins, above (-) or below (+) the middle
uniform float uDrift;
void main(void) {
    vec4 c = texture2D(uSampler, vTextureCoord);
    vec2 d = (vTextureCoord * inputSize.xy + outputFrame.xy - uAt) / uUnit;
    float n = texture2D(uNoise, d * .23 + vec2(uDrift, uDrift * .6)).r * .65 + texture2D(uNoise, d * .61 - vec2(uDrift * .8, uDrift)).r * .35 - .5;
    float x = d.x / uHalf.x;
    float lip = uHalf.y * sqrt(max(0., 1. - x * x));
    float keep = 1. - smoothstep(-uSoft, uSoft * .35, d.y - lip - uOpen + n * uSoft * 1.6);
    float dark = smoothstep(uDeep - .75, uDeep + .65, d.y + n * .7) * uShade;
    vec3 col = mix(c.rgb, vec3(.045, .026, .085) * c.a, dark);
    col += vec3(.30, .20, .52) * c.a * dark * (1. - dark) * .55;      // a cold violet light on it where the dark lets go
    gl_FragColor = vec4(min(col, vec3(c.a)), c.a) * keep;
}`;

/* The hands of "The Climb": three poses in one picture (assets/fx/climb-hands.webp: open, gripping, bent), each in a 256 px
 * wide cell with its knuckles at (128, 120); wrist and forearm are painted sinking into the dark. */
let climbHands = null, climbLoad = null;
function loadClimbHands() {
    climbLoad ??= PIXI.Assets.load(`${globalThis.__elouiseAssetBase ?? `modules/${K().MODULE}/`}assets/fx/climb-hands.webp`).then((t) => {
        if (t?.width > 1) climbHands = [0, 1, 2].map((i) => new PIXI.Texture(t.baseTexture, new PIXI.Rectangle(i * 256, 0, 256, t.height)));
    }).catch(() => { climbLoad = null; }); // try again next time; meanwhile it climbs out without them
    return climbLoad;
}

const REACH_ORDER = [7, 2, 9, 4, 0, 6, 3, 8, 1, 5];       // which hand comes when, so they never go round like a clock
const REACH_LATE = [0, .03, -.02, .04, 0, .05, -.01, .03, .06, .02];
const HAND_LEAN = [.10, -.14, .05, .15, -.08, .12, -.05, -.13, .08, -.10];

/**
 * Ten pale hands take hold of the pit's rim one after another, all the way round; they strain together as the body starts
 * up (`pull`), then let go and slip back into the dark. Those on the far rim lie behind the body (`far`), the near ones in front.
 */
function handsOnRim(fx, far, near, mid, sq, [a, b], { first, pull }) {
    if (!climbHands) return;
    const { smooth } = K(), clamp = (t) => Math.max(0, Math.min(1, t)), span = (x, p, q) => smooth((x - p) / (q - p));
    const gentle = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
    const hands = REACH_ORDER.map((order, i) => {
        const ang = (i + .02) / 10 * Math.PI * 2, cos = Math.cos(ang), sin = Math.sin(ang), d = Math.hypot(cos * a, sin * b) || 1;
        const ux = cos * a / d, uy = sin * b / d * 1.35, ul = Math.hypot(ux, uy) || 1, flip = i % 3 === 1 ? -1 : 1, k = 1.75 * sq / 560;
        const g = new PIXI.Container();
        const add = (pose) => { const s = new PIXI.Sprite(climbHands[pose]); s.anchor.set(.5, 120 / climbHands[pose].height); s.scale.set(k * flip, k); g.addChild(s); return s; };
        const pose = i % 2 ? 2 : 1, shade = add(0), shade2 = add(pose), open = add(0), grip = add(pose);
        shade.tint = shade2.tint = 0;
        g.rotation = Math.atan2(uy, ux) + Math.PI / 2 + HAND_LEAN[i];
        g.alpha = 0;
        (sin < 0 ? far : near).addChild(g);
        return { g, shade, shade2, open, grip, at: first + order * .105 + REACH_LATE[i], x: mid.x + cos * a * sq, y: mid.y + sin * b * sq, ux: ux / ul, uy: uy / ul, sway: i * 1.7 };
    });
    fx.steps.push((age) => {
        const strain = span(age, pull - .15, pull + .35), gone = gentle((age - pull - .58) / .62);
        for (const h of hands) {
            const t = age - h.at;
            h.g.visible = t > 0 && gone < 1;
            if (!h.g.visible) continue;
            const reach = 1 - Math.pow(1 - clamp(t / .6), 3), land = span(t, .28, .52);
            const work = Math.sin(age * 5.2 + h.sway) * .012 * strain;                 // the knuckles work while they haul
            const past = -.62 + .75 * reach - .07 * strain + work - .34 * gone;         // how far past the rim it lies, in squares
            h.g.position.set(h.x + h.ux * past * sq, h.y + h.uy * past * sq);
            const lift = .10 * Math.sin(Math.PI * clamp(t / .55));                      // over the rim, then down on it
            h.g.scale.set(1 + lift);
            h.g.alpha = span(t, 0, .28) * (1 - span(gone, .15, .9));
            h.grip.alpha = span(land, 0, .6);
            h.open.alpha = 1 - span(land, .35, 1);
            h.shade.alpha = .35 * reach * (1 - land);
            h.shade2.alpha = .35 * land;
            for (const q of [h.shade, h.shade2]) q.position.set((.03 + lift * .4) * sq, (.05 + lift * .8) * sq);
            const l = (.28 + .72 * span(t, .05, .5)) * (1 - .5 * gone), c = (v) => Math.min(255, Math.round(255 * l * v));   // out of violet dark, and back into it
            h.open.tint = h.grip.tint = (c(1) << 16) | (c(.86 + .14 * l) << 8) | c(1.4 - .4 * l);
        }
    });
}

/**
 * The body climbs up out of a pit painted by the summoning's film (a "rise" event with "pit": [x, y, half width, half
 * height] in squares from the token's middle, as the film was painted). `sq`: one of those squares in px. It starts down in
 * the dark, comes up slowly, and cold mist spills over the rim, over the mask's line, and settles. `hands`: when the first hand
 * reaches over the rim (handsOnRim); without it, none do.
 */
function riseFromPit(fx, p, pit, sq, { at = 1.2, dur = 1.5, hands = null } = {}) {
    const { smooth, rand, pick } = K();
    const [px, py, a, b] = pit.map(Number);
    const mid = { x: p.home.x + px * sq, y: p.home.y + py * sq };
    const f = new PIXI.Filter(undefined, PIT_FRAG, {
        uNoise: noiseTexture(), uAt: new Float32Array(2), uUnit: sq, uHalf: Float32Array.from([a, b]), uOpen: 0, uSoft: .16,
        uShade: 1, uDeep: 0, uDrift: Math.random()
    });
    f.padding = 0;
    f.resolution = canvas.app?.renderer?.resolution ?? 1;
    const far = new PIXI.Container(), near = new PIXI.Container();
    fx.root.addChild(far, p.s, near);
    if (hands !== null) handsOnRim(fx, far, near, mid, sq, [a, b], { first: hands, pull: at });
    p.s.filters = [f];
    p.s.alpha = 0;
    fx.cleanups.push(() => { if (!p.s.destroyed) p.s.filters = null; try { f.destroy(); } catch { /* gone */ } });
    const drop = 2.5 * sq, seed = Math.random(), clamp = (t) => Math.max(0, Math.min(1, t));
    const pace = (t) => { t = 1 - Math.pow(1 - clamp(t), 1.35); return t * t * t * (t * (t * 6 - 15) + 10); };   // no jolt at either end; it takes longest to settle
    const o = new PIXI.Point(), q = new PIXI.Point();
    fx.steps.push((age) => {
        const t = (age - at) / dur;
        p.s.position.set(p.home.x, p.home.y + drop * (1 - pace(t)));
        p.s.alpha = smooth(t / .12);
        if (!p.s.filters) return;
        if (t >= 1) { p.s.filters = null; return; }
        fx.root.toGlobal({ x: mid.x, y: mid.y }, o);
        fx.root.toGlobal({ x: mid.x + sq, y: mid.y }, q);
        const n = f.uniforms, late = smooth((t - .62) / .38);
        n.uAt[0] = o.x; n.uAt[1] = o.y;
        n.uUnit = Math.max(1, Math.hypot(q.x - o.x, q.y - o.y));
        n.uOpen = 1.1 * late;
        n.uSoft = .16 + .22 * late;
        n.uShade = 1 - smooth((t - .45) / .55);
        n.uDeep = -.35 + .9 * smooth((t - .1) / .8);
        n.uDrift = seed + age * .035;
    });
    // The mist: slow painted puffs along the near rim (in front) and the far one (behind), spilling outward.
    const puffs = spiritPuffs();
    const puff = (ang, delay, k, alpha) => fx.particle({
        tex: puffs ? pick(puffs) : K().textures().glow, add: false, tint: pick([0x4a3b78, 0x6d5aa4, 0xa592d6, 0xcabcf0]),
        x: mid.x + Math.cos(ang) * a * rand(.78, 1) * sq, y: mid.y + Math.sin(ang) * b * rand(.8, 1.05) * sq,
        vx: Math.cos(ang) * rand(.10, .26) * sq, vy: (Math.sin(ang) * rand(.02, .12) - rand(.03, .10)) * sq, drag: .6,
        size: rand(.8, 1.6) * k * sq, grow: [.6, 1.5], alpha, life: rand(1.7, 2.3), delay, vr: rand(-.14, .14), fadeIn: .35, fadeOut: .6
    });
    const N = 11;
    for (let i = 0; i < N; i++) puff(Math.PI * (.04 + .92 * (i + rand(.2, .8)) / N), at + rand(-.1, dur * .45), 1, rand(.22, .42));
    for (let i = 0; i < 5; i++) puff(-Math.PI * (.08 + .84 * (i + rand(.2, .8)) / 5), at + rand(-.15, .1), .9, rand(.22, .34));
    for (let i = 0; i < 8; i++) puff(Math.PI * (.02 + .96 * (i + rand(.2, .8)) / 8), at + dur * rand(.72, .95), 1.1, rand(.14, .26));   // over the pit as it closes
}

/** Hand the token back: the real picture fades up under the copy, then the copy goes. */
function handBack(fx, p, { at, dur = .35 } = {}) {
    const { smooth } = K();
    fx.steps.push((age) => {
        const t = (age - at) / dur;
        if (t <= 0) return;
        p.h.reveal = smooth(t);
        if (t >= 1) p.s.visible = false; // its mask stays on: a mask taken off would be drawn as a white block
    });
}

/**
 * The body forms where it stands through a dissolve mask (run from gone to whole), optionally coming
 * in from an offset (`from`: {x, y} in token heights) or settling down a little. The mask is taken
 * off once whole.
 */
function formInPlace(fx, p, { at = .3, dur = 1.2, mask, from = null, ease = null, lift = 0, aura = null } = {}) {
    const { smooth, easeOut } = K();
    const f = dissolver(mask);
    const shaded = mask?.shade != null;                 // it comes up out of shadow, fully lit `lift` s after it is whole
    f.set(1);
    const glow = aura ? formAura(fx, p, f, mask, { at, dur, ease: ease ?? smooth, ...aura }) : null;
    fx.root.addChild(p.s);
    p.s.filters = [f];
    p.s.alpha = 1;
    const e = ease ?? smooth;
    fx.steps.push((age) => {
        const t = (age - at) / dur;
        f.set(1 - e(t));
        if (shaded) { const k = 1 - smooth(lift > 0 ? (age - at - dur) / lift : (t >= 1 ? 1 : 0)); f.shadeSet(k, SHADE_ALL * k); }
        if (from) {
            const k = easeOut(Math.max(0, t));
            p.s.position.set(p.home.x + from.x * p.hgt * (1 - k), p.home.y + from.y * p.hgt * (1 - k));
        }
        if (t >= 1 && p.s.filters && (!shaded || age - at - dur >= lift)) p.s.filters = null;
        glow?.(age);
    });
    return f;
}
const SHADE_ALL = .55;

/**
 * A light around the body while it forms (the "aura" key of a form event): two tinted, blurred copies of the token
 * art behind it, scaled evenly a touch larger (a wide soft glow at 1.07, a fine bright rim at 1.025; the art itself
 * is never bent), each under its own copy of the form's dissolve so it only surrounds what has formed. It grows with
 * the build, flares at `peak` s into the form (default: when it is whole), breathes with a slow lub-dub heartbeat
 * (as the Perfected film's heart) and fades over `fade` s after the peak. Returns the per-frame step.
 */
function formAura(fx, p, f, mask, { at, dur, ease, colour, peak = null, fade = .8 }) {
    const { smooth } = K();
    const pk = Number(peak) > 0 ? Number(peak) : dur, fd = Number(fade) > 0 ? Number(fade) : .8;
    const rgb = (v) => [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
    const toward = (c, w) => c.map((x) => x + (1 - x) * w);
    const parts = [[1.07, 9, .5, rgb(colour)], [1.025, 2.2, .7, toward(rgb(colour), .55)]].map(([grow, blur, peakA, [r, g, b]]) => {
        const s = new PIXI.Sprite(p.s.texture);
        const m = dissolver({ ...mask, shade: null });
        m.uniforms.uSeed = f.uniforms.uSeed;            // the very same front as the body's
        m.set(1);
        const cm = new PIXI.ColorMatrixFilter();
        cm.matrix = [0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, 1, 0];
        const bf = new PIXI.BlurFilter(blur, 3);
        bf.repeatEdgePixels = false;
        s.filters = [m, cm, bf];
        s.alpha = 0;
        fx.back.addChild(s);                            // under the tokens: behind the body, and behind him once handed back
        return { s, m, grow, blur, peakA, filters: [m, cm, bf] };
    });
    fx.cleanups.push(() => {
        for (const q of parts) {
            if (!q.s.destroyed) q.s.filters = null;
            for (const x of q.filters) { try { x.destroy(); } catch { /* already gone */ } }
        }
    });
    let handed = false;                                 // a summon that keeps a glow: it comes up as this fades (summon-aura.js)
    const lub = (t) => { const b = (t * 1.1) % 1; return Math.exp(-(((b - .08) / .05) ** 2)) + .6 * Math.exp(-(((b - .24) / .05) ** 2)); };
    return (age) => {
        const a = age - at;
        const amp = a <= 0 ? 0 : (.5 + .5 * smooth(a / pk) + .6 * Math.exp(-(((a - pk) / .14) ** 2))) * (1 - smooth((a - pk) / fd));
        if (!handed && a >= pk && p.id) { handed = true; summonGlowHandoff(p.id, fd); }
        const u = (canvas.grid?.size ?? 100) / 100, zoom = Math.abs(canvas.stage?.scale?.x ?? 1) || 1;
        for (const q of parts) {
            const s = q.s;
            s.visible = amp > .003;
            if (!s.visible) continue;
            q.m.set(1 - ease((a) / dur));
            if (p.s.texture && s.texture !== p.s.texture) s.texture = p.s.texture;
            s.anchor.set(p.s.anchor?.x ?? .5, p.s.anchor?.y ?? .5);
            s.position.copyFrom(p.s.position);
            s.rotation = p.s.rotation ?? 0;
            s.scale.set(p.s.scale.x * q.grow, p.s.scale.y * q.grow);
            s.alpha = Math.min(1, q.peakA * amp * (.85 + .15 * lub(age)));
            q.filters[2].blur = q.blur * u * zoom;
        }
    };
}  // a shaded form: how dark all of it stays until it lifts (seq.py form_out uses the same)

/** A tear in the air: a dark slit that opens along a smoky edge, then closes the same way. */
function rift(fx, x, y, w, h, { at = 0, open = .5, stay = 1, close = .5, colour, tint = 0x07040c } = {}) {
    const { smooth, C } = K();
    const s = new PIXI.Sprite(K().textures().glow);
    s.anchor.set(.5);
    s.tint = tint;
    const tw = s.texture.width || 256;
    s.scale.set(w / tw * 1.6, h / tw * 1.6);
    s.position.set(x, y);
    const f = dissolver({ mode: "ink", ramp: .65, edge: .14, colour: colour ?? C.violet, glow: 1.1, scale: 2, warp: .45 });
    f.set(1);
    s.filters = [f];
    s.visible = false;
    fx.root.addChild(s);
    fx.steps.push((age) => {
        const t = age - at;
        s.visible = t > 0;
        if (t <= 0) return;
        // Never quite fully open, so its ragged lit edge stays in sight; it breathes a little while open.
        const held = .42 + .05 * Math.sin(t * 2.4);
        f.set(1 - (1 - held) * smooth(t / open) + (1 - held) * smooth((t - open - stay) / close));
    });
    return s;
}

/** Pieces arriving along arcs from a ring around (x, y) to near it. */
function converge(fx, x, y, { n = 20, R, colours = BONE, shards = true, at = 0, spread = .4, size = [14, 24], ry = .55, gather = [.7, .95], lift = 0 } = {}) {
    const { rand, unit, easeInOut } = K(), u = unit() * (fx.zoom ?? 1);
    for (let i = 0; i < n; i++) {
        const a = rand(0, 6.28), from = { x: x + Math.cos(a) * R * rand(.8, 1.2), y: y + Math.sin(a) * R * ry * rand(.8, 1.2) - lift * rand(.5, 1) };
        const to = { x: x + rand(-spread, spread) * R * .4, y: y + rand(-spread, spread) * R * .3 };
        const path = K().arc(from, to, rand(.15, .4), rand(-.3, .3));
        const c = chip(colours, shards);
        fx.particle({ tex: c.tex, add: false, tint: c.tint, size: rand(size[0], size[1]) * u * c.k,
            path: (t) => path(easeInOut(t)), vr: rand(-5, 5), life: rand(gather[0], gather[1]), delay: at + rand(0, .45), fadeIn: .15, fadeOut: .12, alpha: .95 });
    }
}

/** Pieces dropping from above and landing around (x, y) (a pile building). */
function rainDown(fx, x, y, { n = 18, w, colours = FLESH, shards = false, at = 0, over = .7, size = [16, 26], height = 2.2 } = {}) {
    const { rand, unit } = K(), u = unit() * (fx.zoom ?? 1);
    for (let i = 0; i < n; i++) {
        const tx = x + rand(-.45, .45) * w, ty = y + rand(-.15, .1) * w;
        const fall = w * height * rand(.8, 1.1);
        const c = chip(colours, shards);
        const life = rand(.55, .75), drift = rand(-6, 6) * u;
        // Falls with gravity onto the pile and comes to rest (the fade covers the stop).
        fx.particle({ tex: c.tex, add: false, tint: c.tint, size: rand(size[0], size[1]) * u * c.k,
            // lands at 60% of its life and lies there; the fade comes after it has landed
            path: (t) => { const k = Math.min(1, t / .6); return { x: tx + (1 - k) * drift, y: ty - fall * (1 - k * k) }; },
            vr: 0, rot: rand(0, 6.28), life: life * 1.6, delay: at + rand(0, over), fadeIn: .08, fadeOut: .25, alpha: .95 });
    }
}

const RISES = {
    /** A plain thrall (and Shed Corpses, Reanimated Foes): the ground splits and her threads haul him up. */
    thrall_classic(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        cracks(fx, g.x, g.y, { radius: g.w * .75, branches: 6, grow: .45, stay: 1.3 });
        hole(fx, g.x, g.y, g.w, { dur: 2.1 });
        dust(fx, g.x, g.y, { n: 8, radius: 50, at: .05, peak: .22 });
        debris(fx, g.x, g.y, { n: 18, spread: 80, at: .35 });
        threads(fx, () => ({ x: p.s.x, y: p.s.y - p.hgt * .32, w: p.w, h: p.hgt }), { at: .1, taut: .55, until: 1.55 });
        riseFromGround(fx, p, g.y, { at: .35, dur: 1.15 });
        glow(fx, g.x, g.y - g.h * .3, g.w * 1.4, C.gold, { at: 1.2, dur: .9, peak: .18, grow: [.8, 1.05] });
        dust(fx, g.x, g.y, { n: 6, radius: 40, at: 1.35, peak: .16 });
        handBack(fx, p, { at: 1.75 });
        fx.life = 2.4;
    },

    /** Perfected Thrall: a heavier rupture, bone shards thrown out, and a gold flare as he stands. */
    perfected_classic(fx, doc, p) {
        const g = groundOf(doc), { C, rand, unit } = K(), u = unit();
        cracks(fx, g.x, g.y, { radius: g.w * 1.15, branches: 9, grow: .6, stay: 1.6 });
        hole(fx, g.x, g.y, g.w * 1.2, { dur: 2.6 });
        dust(fx, g.x, g.y, { n: 12, radius: 70, at: .1, peak: .28 });
        debris(fx, g.x, g.y, { n: 18, spread: 95, up: [120, 220], at: .45 });
        debris(fx, g.x, g.y, { n: 10, spread: 110, up: [140, 230], colours: BONE, shards: true, at: .5, size: [9, 16] });
        threads(fx, () => ({ x: p.s.x, y: p.s.y - p.hgt * .32, w: p.w, h: p.hgt }), { count: 5, at: .15, taut: .7, until: 1.9 });
        riseFromGround(fx, p, g.y, { at: .5, dur: 1.4 });
        glow(fx, g.x, g.y - g.h * .35, g.w * 2, C.gold, { at: 1.6, dur: 1.1, peak: .32, grow: [.6, 1.1] });
        fx.ring(g.x, g.y - g.h * .35, g.w * .62, C.whiteGold, { at: 1.65, dur: 1.0, peak: .45, grow: [.5, 1.05] });
        for (let i = 0; i < 14; i++) {
            const a = rand(0, 6.28), sp = rand(40, 75) * u;
            fx.particle({ tint: K().pick([C.gold, C.whiteGold]), size: rand(6, 11) * u, x: g.x, y: g.y - g.h * .35,
                vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: .3, life: rand(.8, 1.1), delay: 1.65 + rand(0, .1), alpha: .8, grow: [1, .5] });
        }
        dust(fx, g.x, g.y, { n: 10, radius: 60, at: 1.75, peak: .2 });
        handBack(fx, p, { at: 2.2 });
        fx.life = 2.9;
    },

    /** Skeletal Lancer: bones fly in from all around, lock together, and he stands. */
    lancer_classic(fx, doc, p) {
        const g = groundOf(doc), { rand, unit, easeInOut, smooth, C } = K(), u = unit() * (fx.zoom ?? 1);
        const cx = p.home.x, cy = p.home.y, R = g.w * 1.8;
        for (let i = 0; i < 30; i++) {
            const a = rand(0, 6.28), from = { x: cx + Math.cos(a) * R * rand(.8, 1.2), y: cy + Math.sin(a) * R * rand(.5, .8) };
            const to = { x: cx + rand(-.25, .25) * g.w, y: cy + rand(-.35, .3) * g.h };
            const path = K().arc(from, to, rand(.15, .35), rand(-.25, .25));
            const c = chip(BONE, true);
            fx.particle({ tex: c.tex, add: false, tint: c.tint, size: rand(16, 26) * u * c.k,
                path: (t) => path(easeInOut(t)), vr: rand(-5, 5), life: rand(.75, 1.0), delay: rand(0, .45), fadeIn: .15, fadeOut: .12, alpha: .95 });
        }
        dust(fx, g.x, g.y, { n: 8, radius: 45, at: .05, peak: .18 });
        fx.root.addChild(p.s);
        fx.steps.push((age) => {
            const t = (age - .95) / .55; // the bones lock into the body
            p.s.alpha = smooth(t);
            p.s.scale.set(p.home.sx * (1.04 - .04 * smooth(t)), p.home.sy * (1.04 - .04 * smooth(t)));
        });
        glow(fx, cx, cy, g.w * 1.3, C.ice, { at: 1.0, dur: .8, peak: .2, grow: [.7, 1] });
        debris(fx, g.x, g.y, { n: 6, spread: 50, up: [60, 110], colours: BONE, shards: true, at: 1.1, size: [6, 10] });
        handBack(fx, p, { at: 1.7 });
        fx.life = 2.2;
    },

    /** Recurring Nightmare: a pool of shadow spreads, and it climbs out of it trailing dark wisps. */
    nightmare_classic(fx, doc, p) {
        const g = groundOf(doc), { rand, unit, C, ADD, swell, easeOut } = K(), u = unit();
        hole(fx, g.x, g.y, g.w * 1.7, { dur: 2.7, peak: .92, tint: 0x07040c });
        // A thin violet edge to the pool, so it reads on a dark map too.
        const edge = new PIXI.Graphics();
        edge.blendMode = ADD();
        fx.root.addChild(edge);
        fx.steps.push((age) => {
            const t = age / 2.5, k = .5 + .5 * easeOut(t / .35), a = swell(t, .2, .4);
            edge.clear();
            if (a <= 0) return;
            for (const [w, al] of [[6 * u, .12], [1.6 * u, .55]]) {
                edge.lineStyle(w, C.violet, al * a);
                edge.drawEllipse(g.x, g.y, g.w * .62 * k, g.w * .22 * k);
            }
        });
        // Dark smoke welling up out of it and curling away.
        const tex = K().textures().glow;
        for (let i = 0; i < 22; i++) {
            const x = g.x + rand(-.5, .5) * g.w;
            fx.particle({ tex, add: false, tint: K().pick([0x0b0710, 0x140a1c, 0x1c1026]), size: rand(45, 80) * u, x, y: g.y - rand(0, 8) * u,
                vx: rand(-12, 12) * u, vy: -rand(28, 55) * u, drag: .7, sway: rand(6, 14) * u, swaySpeed: .8,
                life: rand(1.3, 1.8), delay: rand(.1, 1.0), fadeIn: .25, fadeOut: .5, alpha: rand(.45, .7), grow: [.5, 1.4] });
        }
        for (let i = 0; i < 10; i++) { // a few violet sparks caught in it
            fx.particle({ tint: K().pick([C.violet, C.lavender]), size: rand(5, 9) * u, x: g.x + rand(-.4, .4) * g.w, y: g.y,
                vy: -rand(30, 60) * u, drag: .7, sway: rand(4, 9) * u, life: rand(1, 1.4), delay: rand(.3, 1.2), alpha: .7, grow: [1, .4] });
        }
        // It forms out of the shadow from the pool upward, along a ragged edge that burns violet, and
        // straightens up a little as it does.
        fx.root.addChild(p.s);
        const form = dissolver({ mode: "up", ramp: .62, edge: .07, colour: C.violet, glow: 1.0, scale: 2.4 });
        p.s.filters = [form];
        form.set(1);
        fx.steps.push((age) => {
            const t = (age - .5) / 1.6;
            form.set(1 - K().smooth(t));
            p.s.position.set(p.home.x, p.home.y + p.hgt * .08 * (1 - easeOut(t)));
            if (t >= 1 && p.s.filters) p.s.filters = null;
        });
        glow(fx, g.x, g.y - g.h * .3, g.w * 1.5, C.violet, { at: 1.0, dur: 1.3, peak: .18, grow: [.7, 1.05] });
        handBack(fx, p, { at: 2.1 });
        fx.life = 2.8;
    },

    /** Living Graveyard: the earth heaves up over a wide area before the mound rises. */
    graveyard_classic(fx, doc, p) {
        const g = groundOf(doc);
        cracks(fx, g.x, g.y, { radius: g.w * 1.0, branches: 10, grow: .8, stay: 1.8 });
        hole(fx, g.x, g.y, g.w * 1.1, { dur: 3.0 });
        dust(fx, g.x, g.y, { n: 14, radius: 90, at: .1, peak: .3 });
        debris(fx, g.x, g.y, { n: 26, spread: 130, up: [120, 230], at: .5, size: [9, 17] });
        debris(fx, g.x, g.y, { n: 8, spread: 120, up: [100, 200], colours: BONE, shards: true, at: .7 });
        riseFromGround(fx, p, g.y, { at: .6, dur: 1.8 });
        dust(fx, g.x, g.y, { n: 12, radius: 80, at: 2.1, peak: .22 });
        handBack(fx, p, { at: 2.6 });
        fx.life = 3.2;
    },

    /** Bloody Tendril: it bursts up out of a split in the ground, rose-dark curls lashing round it. */
    tendril_classic(fx, doc, p) {
        const g = groundOf(doc), { rand, pick, C } = K();
        cracks(fx, g.x, g.y, { radius: g.w * .6, branches: 5, grow: .3, stay: 1.0, tint: 0x1a0710 });
        hole(fx, g.x, g.y, g.w * .9, { dur: 1.8, tint: 0x14050c });
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + rand(-.3, .3);
            fx.wisp(g.x + Math.cos(a) * g.w * .15, g.y - g.h * .2, { angle: a - Math.PI / 2, length: g.w * rand(.55, .9), bend: rand(-1.6, 1.6), tint: pick([C.rose, C.wine]), at: rand(.25, .55), dur: rand(1.0, 1.3), width: rand(1.6, 2.4) });
        }
        debris(fx, g.x, g.y, { n: 10, spread: 70, at: .3, colours: [...EARTH, 0x5a1a30] });
        riseFromGround(fx, p, g.y, { at: .3, dur: .8 });
        handBack(fx, p, { at: 1.35 });
        fx.life = 1.9;
    },

    /** Conglomerate of Limbs: flesh and bone drag in from all sides into one heap, which heaves up. */
    conglom_classic(fx, doc, p) {
        const g = groundOf(doc), { rand, unit, easeInOut, C } = K(), u = unit() * (fx.zoom ?? 1);
        const R = g.w * 1.1;
        for (let i = 0; i < 30; i++) {
            const a = rand(0, 6.28), from = { x: g.x + Math.cos(a) * R * rand(.8, 1.2), y: g.y + Math.sin(a) * R * rand(.35, .55) };
            const path = K().arc(from, { x: g.x + rand(-.15, .15) * g.w, y: g.y - rand(0, .1) * g.h }, rand(.05, .18), rand(-.2, .2));
            const shard = Math.random() < .4;
            const c = chip(shard ? BONE : FLESH, shard);
            fx.particle({ tex: c.tex, add: false, tint: c.tint, size: rand(16, 28) * u * c.k,
                path: (t) => path(easeInOut(t)), vr: rand(-3, 3), life: rand(.8, 1.1), delay: rand(0, .5), fadeIn: .15, fadeOut: .1, alpha: .95 });
        }
        cracks(fx, g.x, g.y, { radius: g.w * .7, branches: 8, at: .9, grow: .5, stay: 1.2 });
        hole(fx, g.x, g.y, g.w * .9, { at: .8, dur: 2.0 });
        riseFromGround(fx, p, g.y, { at: 1.0, dur: 1.4 });
        glow(fx, g.x, g.y - g.h * .3, g.w * 1.4, C.wine, { at: 1.2, dur: 1.4, peak: .2, grow: [.7, 1.05] });
        dust(fx, g.x, g.y, { n: 14, radius: 90, at: 2.2, peak: .26 });
        handBack(fx, p, { at: 2.6 });
        fx.life = 3.1;
    },
    /* -------- second and third ways for each (picked at random; see pickVariant) -------- */

    /** Thrall, stitched: her threads come down and sew him into being, row by row from the head. */
    thrall_stitched(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        threads(fx, () => ({ x: p.home.x, y: p.home.y - p.hgt * .38, w: p.w * 1.1, h: p.hgt }), { count: 4, at: 0, taut: .5, until: 1.7 });
        formInPlace(fx, p, { at: .35, dur: 1.35, from: { x: 0, y: -.06 }, mask: { mode: "rows", rows: 9, ramp: .78, edge: .05, colour: C.gold, glow: 1.4, scale: 3.2 } });
        glow(fx, p.home.x, p.home.y, g.w * 1.3, C.gold, { at: .4, dur: 1.5, peak: .12, grow: [.9, 1] });
        cracks(fx, g.x, g.y, { radius: g.w * .45, at: 1.45, grow: .3, stay: .7 });
        dust(fx, g.x, g.y, { n: 7, radius: 40, at: 1.55, peak: .2 });
        handBack(fx, p, { at: 1.9 });
        fx.life = 2.5;
    },

    /** Thrall, clawed out: the ground bursts, and he drags himself up out of it, earth falling away. */
    thrall_clawed(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        cracks(fx, g.x, g.y, { radius: g.w * .8, grow: .35, stay: 1.4 });
        hole(fx, g.x, g.y, g.w * 1.05, { dur: 2.2 });
        debris(fx, g.x, g.y, { n: 26, spread: 110, up: [150, 260], at: .2, size: [11, 20] });
        dust(fx, g.x, g.y, { n: 12, radius: 70, at: .2, peak: .3 });
        formInPlace(fx, p, { at: .45, dur: 1.2, from: { x: 0, y: .3 }, mask: { mode: "up", ramp: .7, edge: .09, colour: 0x7a5a3e, glow: .9, scale: 3 } });
        debris(fx, g.x, g.y - g.h * .45, { n: 10, spread: 40, up: [10, 40], at: .9, size: [7, 12] }); // dirt sliding off him
        glow(fx, g.x, g.y - g.h * .3, g.w * 1.2, C.gold, { at: 1.4, dur: .8, peak: .14 });
        handBack(fx, p, { at: 1.85 });
        fx.life = 2.5;
    },

    /** Perfected, gilded: assembled from gold-edged shards, centre first, as bone flies in. */
    perfected_gilded(fx, doc, p) {
        const g = groundOf(doc), { C, rand, unit } = K(), u = unit();
        converge(fx, p.home.x, p.home.y, { n: 18, R: g.w * 1.6, at: 0, gather: [.7, .9] });
        threads(fx, () => ({ x: p.home.x, y: p.home.y - p.hgt * .35, w: p.w, h: p.hgt }), { count: 5, at: .1, taut: .6, until: 1.9 });
        formInPlace(fx, p, { at: .55, dur: 1.3, mask: { mode: "shards", cells: 8, ramp: .55, edge: .07, colour: C.gold, glow: 1.5 } });
        glow(fx, p.home.x, p.home.y, g.w * 2, C.gold, { at: 1.5, dur: 1.0, peak: .3, grow: [.6, 1.1] });
        fx.ring(p.home.x, p.home.y, g.w * .62, C.whiteGold, { at: 1.55, dur: 1.0, peak: .45, grow: [.5, 1.05] });
        for (let i = 0; i < 12; i++) {
            const a = rand(0, 6.28), sp = rand(40, 70) * u;
            fx.particle({ tint: K().pick([C.gold, C.whiteGold]), size: rand(6, 10) * u, x: p.home.x, y: p.home.y,
                vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: .3, life: rand(.8, 1.1), delay: 1.55 + rand(0, .1), alpha: .8, grow: [1, .5] });
        }
        handBack(fx, p, { at: 2.2 });
        fx.life = 2.9;
    },

    /** Perfected, lowered: five threads let him down from above, forming as he comes; he lands hard. */
    perfected_lowered(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        threads(fx, () => ({ x: p.s.x, y: p.s.y - p.hgt * .38, w: p.w, h: p.hgt }), { count: 5, at: 0, taut: .3, until: 1.6, height: 2 });
        formInPlace(fx, p, { at: .1, dur: 1.2, from: { x: 0, y: -1.1 },
            mask: { mode: "down", ramp: .5, edge: .07, colour: C.gold, glow: 1.2, scale: 2.8 } });
        cracks(fx, g.x, g.y, { radius: g.w * 1.1, at: 1.25, grow: .35, stay: 1.2 });
        dust(fx, g.x, g.y, { n: 14, radius: 80, at: 1.25, peak: .3 });
        debris(fx, g.x, g.y, { n: 16, spread: 100, up: [90, 170], at: 1.25 });
        debris(fx, g.x, g.y, { n: 8, spread: 100, up: [100, 180], colours: BONE, shards: true, at: 1.3 });
        glow(fx, g.x, g.y - g.h * .35, g.w * 1.8, C.gold, { at: 1.3, dur: 1.0, peak: .26 });
        fx.ring(g.x, g.y, g.w * .7, C.whiteGold, { at: 1.3, dur: .9, peak: .35, grow: [.4, 1.1] });
        handBack(fx, p, { at: 2.05 });
        fx.life = 2.7;
    },

    /** Lancer, bone spire: bone erupts from a split in a column, and he shatters together out of it. */
    lancer_spire(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        cracks(fx, g.x, g.y, { radius: g.w * .7, grow: .3, stay: 1.2, seep: C.ice });
        debris(fx, g.x, g.y, { n: 22, spread: 35, up: [220, 330], colours: BONE, shards: true, at: .15, size: [12, 20], life: [1.0, 1.3] });
        formInPlace(fx, p, { at: .55, dur: 1.0, mask: { mode: "shards", cells: 10, ramp: .35, edge: .045, colour: 0x7fa6c8, glow: .9 } });
        glow(fx, p.home.x, p.home.y, g.w * 1.3, C.ice, { at: .9, dur: .8, peak: .2 });
        handBack(fx, p, { at: 1.75 });
        fx.life = 2.3;
    },

    /** Lancer, frost sweep: a cold edge sweeps across him and leaves him standing, bone dust behind. */
    lancer_sweep(fx, doc, p) {
        const g = groundOf(doc), { C, rand, unit } = K(), u = unit() * (fx.zoom ?? 1);
        const side = Math.random() < .5 ? 0 : Math.PI;
        formInPlace(fx, p, { at: .2, dur: 1.1, mask: { mode: "sweep", angle: side, ramp: .8, edge: .06, colour: 0x7fa6c8, glow: .9, scale: 3 } });
        for (let i = 0; i < 16; i++) { // bone grit swept off the line
            const k = i / 15, x = p.home.x + (side ? 1 : -1) * (k - .5) * p.w;
            const c = chip(BONE, true);
            fx.particle({ tex: c.tex, add: false, tint: c.tint, size: rand(7, 12) * u * c.k, x, y: p.home.y + rand(-.4, .4) * p.hgt,
                vx: (side ? -1 : 1) * rand(20, 50) * u, vy: rand(10, 40) * u, ay: 120 * u, drag: .8, vr: rand(-4, 4),
                life: rand(.6, .9), delay: .25 + k * .95, fadeIn: .05, fadeOut: .3, alpha: .9 });
        }
        dust(fx, g.x, g.y, { n: 8, radius: 50, at: 1.1, peak: .18, tint: 0x8aa0b0 });
        handBack(fx, p, { at: 1.5 });
        fx.life = 2.1;
    },

    /** Nightmare, rift: a slit tears open in the air, smoke is pulled into it, and it steps out. */
    nightmare_rift(fx, doc, p) {
        const g = groundOf(doc), { C, rand, unit } = K(), u = unit();
        rift(fx, p.home.x, p.home.y, p.w * .5, p.hgt * 1.1, { at: 0, open: .55, stay: 1.1, close: .5 });
        const tex = K().textures().glow;
        for (let i = 0; i < 18; i++) { // smoke drawn in toward the tear
            const a = rand(0, 6.28), R = p.w * rand(.9, 1.4);
            const from = { x: p.home.x + Math.cos(a) * R, y: p.home.y + Math.sin(a) * R * .6 };
            fx.particle({ tex, add: false, tint: K().pick([0x0b0710, 0x140a1c]), size: rand(40, 70) * u,
                path: (t) => ({ x: from.x + (p.home.x - from.x) * t, y: from.y + (p.home.y - from.y) * t }),
                life: rand(.9, 1.2), delay: rand(0, .6), fadeIn: .3, fadeOut: .3, alpha: rand(.4, .6), grow: [1.2, .4] });
        }
        formInPlace(fx, p, { at: .7, dur: 1.2, mask: { mode: "ink", ramp: .6, edge: .08, colour: C.violet, glow: 1.0, scale: 2.2 } });
        glow(fx, p.home.x, p.home.y, p.w * 1.4, C.violet, { at: .6, dur: 1.4, peak: .16 });
        handBack(fx, p, { at: 2.0 });
        fx.life = 2.7;
    },

    /** Nightmare, congealing: shadow closes in from all round and sets into its outline, then fills. */
    nightmare_congeal(fx, doc, p) {
        const g = groundOf(doc), { C, rand, unit } = K(), u = unit();
        hole(fx, g.x, g.y, g.w * 1.5, { dur: 2.4, peak: .8, tint: 0x07040c });
        const tex = K().textures().glow;
        for (let i = 0; i < 20; i++) {
            const a = (i / 20) * 6.28, R = p.w * 1.3;
            const from = { x: p.home.x + Math.cos(a) * R, y: p.home.y + Math.sin(a) * R * .7 };
            const to = { x: p.home.x + Math.cos(a) * p.w * .35, y: p.home.y + Math.sin(a) * p.hgt * .35 };
            const path = (t) => ({ x: from.x + (to.x - from.x) * K().easeOut(t), y: from.y + (to.y - from.y) * K().easeOut(t) });
            fx.particle({ tex, add: false, tint: K().pick([0x1c1026, 0x2a1838, 0x140a1c]), size: rand(45, 75) * u,
                path, life: rand(1.0, 1.3), delay: rand(0, .3), fadeIn: .25, fadeOut: .45, alpha: rand(.5, .7), grow: [1, .6] });
            if (i % 2) fx.particle({ tint: K().pick([C.violet, C.lavender]), size: rand(5, 9) * u, path, // a mote riding in with it
                life: rand(1.0, 1.2), delay: rand(.05, .35), fadeIn: .2, fadeOut: .35, alpha: .75, grow: [1, .5] });
        }
        formInPlace(fx, p, { at: .6, dur: 1.4, mask: { mode: "rim", ramp: .7, edge: .09, colour: C.violet, glow: 1.0, scale: 2.6, warp: .2 } });
        handBack(fx, p, { at: 2.1 });
        fx.life = 2.8;
    },

    /** Living Graveyard, headstones: broken grave stones lift out of the earth and close in; it rises among them. */
    graveyard_stones(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        cracks(fx, g.x, g.y, { radius: g.w * 1.1, grow: .7, stay: 1.8 });
        converge(fx, g.x, g.y - g.h * .2, { n: 10, R: g.w * 1.2, colours: STONE, shards: false, at: .2, size: [18, 28], lift: g.h * .4, gather: [.9, 1.2] });
        converge(fx, g.x, g.y - g.h * .2, { n: 8, R: g.w * 1.1, colours: EARTH, shards: false, at: .25, size: [14, 22], lift: g.h * .3, gather: [.9, 1.2] });
        dust(fx, g.x, g.y, { n: 14, radius: 90, at: .2, peak: .26 });
        formInPlace(fx, p, { at: .9, dur: 1.5, from: { x: 0, y: .12 }, mask: { mode: "up", ramp: .65, edge: .08, colour: 0x6b5a48, glow: .8, scale: 2.4 } });
        debris(fx, g.x, g.y, { n: 18, spread: 120, up: [100, 190], at: 1.0 });
        dust(fx, g.x, g.y, { n: 12, radius: 80, at: 2.0, peak: .22 });
        glow(fx, g.x, g.y - g.h * .3, g.w * 1.6, C.violet, { at: 1.6, dur: 1.0, peak: .12 });
        handBack(fx, p, { at: 2.5 });
        fx.life = 3.1;
    },

    /** Bloody Tendril, lash: curls whip out first, and it is drawn across in one stroke, blood flicking off. */
    tendril_lash(fx, doc, p) {
        const g = groundOf(doc), { rand, pick, unit, C } = K(), u = unit();
        for (let i = 0; i < 7; i++) {
            const a = rand(0, 6.28);
            fx.wisp(p.home.x, p.home.y, { angle: a, length: g.w * rand(.7, 1.1), bend: rand(-1.8, 1.8), tint: pick([C.rose, C.wine]), at: rand(0, .25), dur: rand(.9, 1.2), width: rand(1.8, 2.6) });
        }
        const angle = rand(0, 6.28);
        formInPlace(fx, p, { at: .3, dur: .8, mask: { mode: "sweep", angle, ramp: .75, edge: .08, colour: C.wine, glow: 1.2, scale: 2.6 } });
        for (let i = 0; i < 12; i++) {
            const a = angle + Math.PI + rand(-.7, .7), sp = rand(50, 110) * u;
            fx.particle({ tint: pick([0x5a1020, 0x7a1830]), add: false, size: rand(4, 8) * u, x: p.home.x, y: p.home.y,
                vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: 200 * u, drag: .7, life: rand(.5, .8), delay: .45 + rand(0, .4), alpha: .85, grow: [1, .6] });
        }
        cracks(fx, g.x, g.y, { radius: g.w * .5, at: .2, grow: .3, stay: .9, tint: 0x1a0710, seep: C.wine });
        handBack(fx, p, { at: 1.25 });
        fx.life = 1.8;
    },

    /** Conglomerate, rain of limbs: limbs fall onto a heap and it knits together, shard by shard. */
    conglom_rain(fx, doc, p) {
        const g = groundOf(doc), { C } = K();
        rainDown(fx, p.home.x, g.y - g.h * .2, { n: 26, w: g.w, at: 0, over: .8, size: [16, 26] });
        rainDown(fx, p.home.x, g.y - g.h * .2, { n: 8, w: g.w, colours: BONE, shards: true, at: .1, over: .8, size: [12, 20] });
        dust(fx, g.x, g.y, { n: 12, radius: 70, at: .5, peak: .26 });
        formInPlace(fx, p, { at: .8, dur: 1.3, mask: { mode: "shards", cells: 6, ramp: .3, edge: .06, colour: 0x5a1a30, glow: .9 } });
        glow(fx, p.home.x, p.home.y, g.w * 1.6, C.wine, { at: 1.2, dur: 1.1, peak: .2 });
        handBack(fx, p, { at: 2.2 });
        fx.life = 2.8;
    },
};

/** Every way each kind can come in; the first is the original. */
const RISE_VARIANTS = {
    thrall: ["classic", "stitched", "clawed"],
    perfected: ["classic", "gilded", "lowered"],
    lancer: ["classic", "spire", "sweep"],
    nightmare: ["classic", "rift", "congeal"],
    graveyard: ["classic", "stones"],
    tendril: ["classic", "lash"],
    conglom: ["classic", "rain"]
};

/** A small stable hash, so every client picks the same way for the same token. */
function hashOf(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
}

/** Which way to play: the first always, or (default) one chosen per token (the same on every client). */
function pickVariant(list, key) {
    let style = "random";
    try { style = game.settings.get(K().MODULE, "summonAnimationStyle") ?? "random"; } catch { /* not registered (preview) */ }
    if (style === "classic" || list.length < 2) return list[0];
    if (list.includes(style)) return style;
    return list[hashOf(key) % list.length];
}

/** Which summoning a token gets. */
export function riseKind(doc) {
    const f = doc?.flags?.[K().MODULE] ?? {};
    const n = String(f.baseName ?? doc?.name ?? "").toLowerCase();
    if (f.isPerfectedThrall || n.includes("perfected")) return "perfected";
    if (f.isLivingGraveyard || n.includes("living graveyard")) return "graveyard";
    if (f.isRecurringNightmare || n.includes("recurring nightmare")) return "nightmare";
    if (f.isSkeletalLancer || n.includes("lancer")) return "lancer";
    if (f.tendrilTetherId || n.includes("tendril")) return "tendril";
    if (n.includes("conglomerate")) return "conglom";
    return "thrall";
}

/* ---------------------------------------------------------------- painted summonings (films) */

// The painted look: each summoning is a short film (tools/fxlab, assets/fx/clips/rise_<kind>.webm) and a
// sequence that says when the token comes up ("rise") or builds ("form"). The earlier drawn ways above stay
// as the fallback (a film that will not load) and behind the "Summon animation style" setting.

const SEQ_SQUARES = { graveyard: 4, conglom: 3 }; // the token size each film was painted for (others: 1 square)
const clipsOnly = (ev) => !ev.token;
let lastRise = { at: -1e9, n: 0, base: 0 };
const seqName = (kind) => `rise${kind[0].toUpperCase()}${kind.slice(1)}`;
function paintedStyle() {
    try { return (game.settings.get(K().MODULE, "summonAnimationStyle") ?? "painted") === "painted"; } catch { return true; /* not registered (preview) */ }
}
/** The same sequence with its films enlarged evenly by k (a token bigger or smaller than the film was painted for). */
const sized = (seq, k) => (Math.abs(k - 1) < .01 ? seq : { ...seq, events: seq.events.map((ev) => (ev.clip ? { ...ev, scale: (ev.scale ?? 1) * k } : ev)) });

/**
 * The dissolve for a sequence's "form" event. Default: built from the ground up through a ragged, unlit edge.
 * Optional keys: "mask" (a MASK_MODES name, e.g. "out"), "origin" ([u, v] in the token picture: where "out" spreads
 * from), "reach" (how far from it the spread runs, in picture widths; default the farthest corner), "edge"
 * ("#rrggbb": a lit edge in that colour), "ease" (see formEase), "shade" ("#rrggbb": what is built comes up out of
 * that colour behind the edge, under a thin rim in the edge colour) and "lift" (s: how long after it is whole it
 * takes to come fully out of the shade). Create Thrall uses all but the last two; Recurring Nightmare all of them.
 * "aura" ("#rrggbb"), with "auraPeak" and "auraFade", adds a light around the body as it forms (formAura; Perfected).
 */
function formMask(ev) {
    const lit = typeof ev.edge === "string" && /^#?[0-9a-f]{6}$/i.test(ev.edge);
    const out = { mode: ev.mask && ev.mask in MASK_MODES ? ev.mask : (ev.origin ? "out" : "up"), edge: .05, colour: 0x2a2430, glow: .2, ramp: .75 };
    if (Array.isArray(ev.origin)) out.origin = ev.origin;
    if (typeof ev.reach === "number" && ev.reach > 0) out.reach = ev.reach;
    if (lit) Object.assign(out, { colour: parseInt(ev.edge.replace("#", ""), 16), glow: .6, edge: .05, ramp: .7 });
    if (typeof ev.shade === "string" && /^#?[0-9a-f]{6}$/i.test(ev.shade)) {   // it comes up out of shadow: a thin rim, a smoky front
        out.shade = parseInt(ev.shade.replace("#", ""), 16);
        Object.assign(out, { edge: .025, glow: .5 });
    }
    return out;
}

/** A "form" event's "aura" ("#rrggbb"), "auraPeak" (s into the form; default when it is whole), "auraFade" (s). */
function formAuraOf(ev) {
    if (typeof ev.aura !== "string" || !/^#?[0-9a-f]{6}$/i.test(ev.aura)) return null;
    return { colour: parseInt(ev.aura.replace("#", ""), 16), peak: ev.auraPeak, fade: ev.auraFade };
}

/**
 * A "form" event's pace: "gentle" (half linear, half smoothstep: it starts and ends softly but keeps going at a
 * steady rate, for a slow build) or "lin"; anything else, the default smoothstep.
 */
function formEase(ev) {
    const c = (t) => Math.max(0, Math.min(1, t));
    if (ev.ease === "lin") return c;
    if (ev.ease === "gentle") return (t) => { t = c(t); return (t + t * t * (3 - 2 * t)) / 2; };
    return null;
}

/** Summonings that play their own sound (begin leaves the usual one out). */
const voiced = new Set();

/** Play a summoning's film. False when there is none; `fallback` runs if its films cannot be loaded. */
function clipRise(doc, kind, fallback) {
    const base = sequenceOf(seqName(kind));
    if (!base) return false;
    if (base.events.some((ev) => ev.pit)) spiritPuffs(); // its mist, loading while the film does
    const climb = base.events.some((ev) => ev.hands);
    if (climb) voiced.add(doc.id);                       // it brings its own sound, in step with the picture
    const { Fx, mount, canStart } = K();
    hold(doc.id);
    let seq = sized(base, Math.max(doc.width ?? 1, doc.height ?? 1) / (SEQ_SQUARES[kind] ?? 1));
    // Thralls are raised two or three at a time on neighbouring squares: each gets one of the two breaks, every
    // other one mirrored left to right, and they go off one after another instead of all at once.
    const now = performance.now();
    const nth = now - lastRise.at < 400 ? lastRise.n + 1 : 0;
    lastRise = { at: now, n: nth, base: nth ? lastRise.base : hashOf(doc.id) };
    const wait = nth * .12;
    if (kind === "thrall") {
        const b0 = lastRise.base, alt = (b0 + nth) % 2 === 1 && sequenceOf("riseThrall3"), mirror = ((b0 >> 1) + (nth >> 1)) % 2 === 1;
        seq = { ...seq, events: seq.events.map((ev) => (ev.clip ? { ...ev, clip: alt ? `${ev.clip}_b` : ev.clip, ...(mirror ? { flip: true, rot: 180 } : {}) } : ev)) };
    }
    if (wait) seq = { ...seq, dur: seq.dur + wait, events: seq.events.map((ev) => ({ ...ev, t: ev.t + wait })) };
    Promise.all([films(seq, clipsOnly), climb ? Promise.race([loadClimbHands(), new Promise((res) => setTimeout(res, 3000))]) : null]).then(([videos]) => {
        const obj = doc.object;
        if (!obj || obj.destroyed || !canStart()) return release(doc.id);
        if (!videos.size) return fallback();
        const fx = new Fx(seq.dur);
        const p = puppet(fx, doc);
        if (!p) return release(doc.id);
        const g = canvas.grid.size, w = doc.width * g, h = doc.height * g;
        schedule(fx, seq, videos, { spots: { thrall: { x: doc.x + w / 2, y: doc.y + h / 2 } }, only: clipsOnly });
        if (climb) { let heard = false; fx.steps.push(() => { if (!heard) { heard = true; playSpiritSound("climb"); } }); }
        let whole = null;
        for (const ev of seq.events) {
            if (ev.token !== "thrall") continue;
            const dur = Math.max(ev.dur ?? .8, .05);
            // rise: up from under its own bottom edge, or with "pit" out of the hole the film paints; form: built from the ground up through a ragged, unlit edge
            if (ev.do === "rise" && Array.isArray(ev.pit) && ev.pit.length === 4) riseFromPit(fx, p, ev.pit, g * Math.max(doc.width ?? 1, doc.height ?? 1) / (SEQ_SQUARES[kind] ?? 1), { at: ev.t, dur, hands: typeof ev.hands === "number" ? ev.hands + wait : null });
            else if (ev.do === "rise") riseFromGround(fx, p, Math.max(doc.y + h, p.home.y + p.hgt * (1 - (p.s.anchor?.y ?? .5))), { at: ev.t, dur }); // under the picture's own lower edge (art may overhang its square)
            else if (ev.do === "form") formInPlace(fx, p, { at: ev.t, dur, mask: formMask(ev), ease: formEase(ev), lift: Number(ev.lift) > 0 ? Number(ev.lift) : 0, aura: formAuraOf(ev) });
            else continue;
            whole = Math.max(whole ?? 0, ev.t + dur);
        }
        if (whole === null) { fx.root.addChild(p.s); whole = .1; }
        handBack(fx, p, { at: whole + .05, dur: .25 });
        fx.life = Math.max(seq.dur, whole + .4);
        mount(fx);
    }).catch((err) => { console.warn(`${K().MODULE} | summoning film failed`, err); release(doc.id); fallback(); });
    return true;
}

/* ---------------------------------------------------------------- the end: turning to dust */

// When one of her summons leaves the board (dismissed, destroyed, or spent by an ability), a copy of its picture
// crumbles to dust from the outer edges in toward its heart (the summoning's "out" mask, run backwards, its
// crumbling edge lit in the summon's colour); dust and ash peel off that edge and drift away and down on a light
// wind; last, the heart shows for a moment where the chest was and goes out (spent: it shoots home to her as a
// breath of mist, farewell.js).
// The art is never bent: only eroded, tinted and faded. canvas-fx.js calls dustEnding from its deleteToken hook.

/**
 * How each summon crumbles (riseKind names; "default" for the rest). origin/reach: the mask, as its summoning;
 * edge: the lit crumbling edge; dust: [colour, ...] of the ash (normal blend); spark: the brighter flecks (add);
 * heart: the last mote; dur: the crumble; drift: how far and how long the dust goes (x1); grand: Perfected's
 * extras (the lasting glow flares, her strings slacken and fall); dark: Recurring Nightmare's returning shadow.
 */
export const DUST_LOOKS = {
    thrall: { origin: [.48, .37], reach: .45, edge: 0xe9cf8a, dust: [0xe8dcc4, 0xd9c7a2, 0xcbb58e], spark: 0xf3d892, heart: 0xffe7a8, dur: 1.1, drift: 1 },
    perfected: { origin: [.5, .47], reach: .5, edge: 0xf0d890, dust: [0xf1dca4, 0xe6c477, 0xd9b45e], spark: 0xffe6a0, heart: 0xfff1c8, dur: 1.25, drift: 1.5, grand: true },
    nightmare: { origin: [.52, .38], reach: .5, edge: 0xc9a8f0, dust: [0x8a74b8, 0x6c5a96, 0x4a3d6e], spark: 0xd7c0ff, heart: 0xd9c4ff, dur: 1.1, drift: 1, dark: 0x140a26 },
    default: { origin: [.5, .5], reach: .5, edge: 0xc9bea8, dust: [0xcfc8bc, 0xb9b1a4, 0xa39b8f], spark: 0xece4d6, heart: 0xf2ece0, dur: 1.0, drift: .9 }
};

/** The last drawn state of each summon's token on this scene: its picture is gone by the time deleteToken runs. */
const lastDrawn = new Map();
function remember(token) {
    const doc = token?.document, m = token?.mesh;
    if (!doc || !m || m.destroyed || !m.texture || !K().isThrallToken(doc)) return;
    lastDrawn.set(doc.id, { tex: m.texture, ax: m.anchor?.x ?? .5, ay: m.anchor?.y ?? .5, sx: m.scale.x, sy: m.scale.y, x: m.position.x, y: m.position.y,
        rot: m.rotation ?? 0, tint: m.tint ?? 0xffffff, w: Math.abs(m.width), h: Math.abs(m.height) });
}

/**
 * The token's art placed as Foundry draws it (fitted in its squares, centred), from the texture cache: for when its
 * last drawn picture is missing (never drawn here since a change, or another module swapped or freed it).
 */
function fromArt(doc) {
    try {
        const src = doc?.texture?.src, get = globalThis.foundry?.canvas?.getTexture ?? globalThis.getTexture;
        const tex = src && get ? get(src) : null;
        if (!tex || tex.destroyed || !(tex.width > 1) || !canvas?.grid?.size) return null;
        const g = canvas.grid.size, bw = (doc.width || 1) * g, bh = (doc.height || 1) * g;
        const fit = Math.min(bw / tex.width, bh / tex.height), sx = fit * (doc.texture.scaleX ?? 1), sy = fit * (doc.texture.scaleY ?? 1);
        const tint = Number(doc.texture.tint ?? 0xffffff);
        return { tex, ax: doc.texture.anchorX ?? .5, ay: doc.texture.anchorY ?? .5, sx, sy, x: doc.x + bw / 2, y: doc.y + bh / 2,
            rot: Math.toRadians?.(doc.rotation || 0) ?? 0, tint: Number.isFinite(tint) ? tint : 0xffffff, w: Math.abs(tex.width * sx), h: Math.abs(tex.height * sy) };
    } catch { return null; }
}

/** A copy of the token's picture as it was last drawn (or as it is now, on the preview page). */
function lastPuppet(doc) {
    const m = doc?.object?.mesh;
    let snap = m && !m.destroyed && m.texture ? { tex: m.texture, ax: m.anchor.x, ay: m.anchor.y, sx: m.scale.x, sy: m.scale.y, x: m.position.x, y: m.position.y,
        rot: m.rotation ?? 0, tint: m.tint ?? 0xffffff, w: Math.abs(m.width), h: Math.abs(m.height) } : lastDrawn.get(doc?.id);
    lastDrawn.delete(doc?.id);
    if (!snap?.tex || snap.tex.destroyed || !(snap.tex.width > 1)) snap = fromArt(doc);    // its last picture is gone: its art, as drawn
    if (!snap?.tex || snap.tex.destroyed || !(snap.tex.width > 1)) return null;
    const s = new PIXI.Sprite(snap.tex);
    s.anchor.set(snap.ax, snap.ay);
    s.scale.set(snap.sx, snap.sy);
    s.position.set(snap.x, snap.y);
    s.rotation = snap.rot;
    s.tint = snap.tint;
    return { s, snap };
}

/** Which look a token crumbles with. */
export function dustKind(doc) {
    const k = riseKind(doc);
    return DUST_LOOKS[k] ? k : "default";
}

/**
 * Play the turning-to-dust ending for `doc` (already deleted, or about to be). `spent`: used by an ability (the
 * heart goes home to her, `master` {x, y, token}); otherwise it goes out where it is. Returns the effect or null.
 */
export function playDust(doc, { spent = false, master = null, kind = dustKind(doc) } = {}) {
    const { Fx, mount, canStart, smooth, easeOut, rand, pick, swell, ADD, textures } = K();
    if (!canStart()) return null;
    const look = DUST_LOOKS[kind] ?? DUST_LOOKS.default;
    const p = lastPuppet(doc);
    if (!p) return null;
    const { s, snap } = p;
    const u = (canvas.grid?.size ?? 100) / 100;
    const W = snap.w, H = snap.h;
    const left = snap.x - snap.ax * W, top = snap.y - snap.ay * H;            // the picture's top left (no turn: tokens rarely turn)
    const hx = left + look.origin[0] * W, hy = top + look.origin[1] * H;        // the heart: face or chest
    const pre = look.dark ? .3 : look.grand ? .28 : .12;                        // the beat before it crumbles
    const dur = look.dur, end = pre + dur;
    const fx = new Fx(end + (look.grand ? 1.1 : .8) * look.drift + .4);
    const mask = { mode: "out", origin: look.origin, reach: look.reach, colour: look.edge, glow: kind === "default" ? .6 : .9, edge: .07, ramp: .7,
        ...(look.dark ? { shade: look.dark } : {}) };
    const f = dissolver(mask);
    f.set(0);
    // The glow it keeps (Perfected): a tinted, blurred copy round what is left, at the lasting glow's strength;
    // it flares once and fades as he crumbles.
    const halo = [];
    if (look.grand) {
        for (const [grow, blur, a, col] of [[1.07, 12, .32, 0xf4d88a], [1.025, 2.5, .4, 0xfbe9bf]]) {
            const h = new PIXI.Sprite(snap.tex);
            h.anchor.set(snap.ax, snap.ay); h.position.set(snap.x, snap.y); h.rotation = snap.rot;
            h.scale.set(snap.sx * grow, snap.sy * grow);
            const m = dissolver({ ...mask, shade: null });
            m.uniforms.uSeed = f.uniforms.uSeed;
            m.set(0);
            const cm = new PIXI.ColorMatrixFilter();
            cm.matrix = [0, 0, 0, 0, ((col >> 16) & 255) / 255, 0, 0, 0, 0, ((col >> 8) & 255) / 255, 0, 0, 0, 0, (col & 255) / 255, 0, 0, 0, 1, 0];
            const bf = new PIXI.BlurFilter(blur * u, 3);
            bf.repeatEdgePixels = false;
            h.filters = [m, cm, bf];
            h.alpha = a;
            fx.back.addChild(h);
            halo.push({ h, m, a, filters: [m, cm, bf] });
        }
    }
    // Recurring Nightmare: the darkness snaps in round her again, small and brief, and lifts once she is ash.
    let gloom = null;
    if (look.dark) {
        gloom = new PIXI.Sprite(textures().glow);
        gloom.anchor.set(.5);
        gloom.tint = look.dark;
        gloom.position.set(snap.x, snap.y + H * .05);
        gloom.alpha = 0;
        fx.back.addChild(gloom);
    }
    fx.root.addChild(s);
    s.filters = [f];
    fx.cleanups.push(() => {
        if (!s.destroyed) s.filters = null;
        try { f.destroy(); } catch { /* gone */ }
        for (const q of halo) { if (!q.h.destroyed) q.h.filters = null; for (const x of q.filters) { try { x.destroy(); } catch { /* gone */ } } }
    });
    // Her strings (Perfected): three, from far above, slacken and fall away as he goes.
    let strings = null;
    if (look.grand) {
        strings = new PIXI.Graphics();
        strings.blendMode = ADD();
        fx.root.addChild(strings);
    }
    const ties = [[-.26, -.2], [0, -.36], [.27, -.18]];

    let sown = 0;
    const rate = (look.grand ? 95 : 70) * Math.max(.6, Math.min(2.5, W / (100 * u)));   // flecks per second over the crumble
    const tex = textures();
    fx.steps.push((age) => {
        const k = smooth((age - pre) / dur), lin = Math.max(0, Math.min(1, (age - pre) / dur));
        f.set(k * .5 + lin * .5);                                              // steady, softening at both ends
        if (look.dark) {
            const dk = smooth(age / (pre * .8));                                // she goes dark first: back into shadow
            f.shadeSet(dk, .62 * dk);
            const g = swell(age / (end + .45), .12, .35);
            gloom.alpha = .58 * g;
            gloom.scale.set((W * 2.3 / (tex.glow.width || 256)) * (1 + .08 * age));
        }
        for (const q of halo) {
            const fl = 1 + 1.3 * Math.exp(-(((age - pre * .7) / .16) ** 2));      // the flare
            q.m.set(f.uniforms.uProgress);
            q.h.alpha = q.a * fl * (1 - smooth((age - pre) / (dur * .85)));
        }
        if (strings) {
            strings.clear();
            const fall = smooth((age - pre * .5) / (dur * 1.1));
            const a = .38 * smooth(age / .2) * (1 - smooth((age - pre - dur * .35) / (dur * .7)));
            if (a > .01) {
                ties.forEach(([tx, ty], i) => {
                    const x1 = hx + tx * W, y1 = hy + ty * H + fall * H * .5 * (1 + i * .2);
                    const x0 = x1 - W * (.9 - i * .25), y0 = hy - H * 1.5 + fall * H * (1.1 + .3 * i);
                    const sag = H * (.1 + .9 * fall);
                    strings.lineStyle(Math.max(1, 1.4 * u), 0xf0d890, a * (1 - .25 * i));
                    strings.moveTo(x0, y0);
                    strings.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag, x1, y1);
                });
            }
        }
        // Dust and ash peel off the crumbling edge: where the front is now (picture widths from the heart).
        if (lin > 0 && lin < 1) {
            const want = Math.floor(rate * Math.min(age - pre, dur));
            const front = look.reach * Math.max(.02, 1 - (f.uniforms.uProgress - .15) / .7);
            for (; sown < want; sown++) {
                const a = rand(0, 6.28);
                const r = Math.min(front, .47) * W * rand(.9, 1.06);
                const x = hx + Math.cos(a) * r, y = hy + Math.sin(a) * r * (H / W);
                if (x < left || x > left + W || y < top || y > top + H) continue;
                const out = [Math.cos(a), Math.sin(a)];
                const spark = Math.random() < (look.grand ? .3 : .2);
                const d = look.drift, life = rand(.7, 1.25) * (look.grand ? 1.3 : 1) * Math.min(1.25, d);
                fx.particle({
                    tex: tex.mote, add: spark, tint: spark ? look.spark : pick(look.dust), x, y,
                    vx: (out[0] * rand(8, 22) + rand(14, 30)) * u * d,            // outward, and away on a light wind
                    vy: (out[1] * rand(6, 16) - rand(10, 22)) * u * d,            // a little lift first...
                    ay: rand(26, 40) * u, ax: -rand(2, 6) * u, drag: .55,         // ...then it settles down
                    size: (spark ? rand(3, 5) : rand(4, 9)) * u, grow: spark ? [1, .5] : [.8, 1.6],
                    alpha: spark ? rand(.55, .85) : rand(.4, .7), life, fadeIn: .08, fadeOut: .6,
                    sway: rand(2, 5) * u, swaySpeed: rand(1.5, 2.6)
                });
                if (Math.random() < .14) fx.particle({                          // now and then a soft puff of ash, carried off
                    tex: tex.glow, add: false, tint: look.dust[look.dust.length - 1], x, y,
                    vx: (out[0] * rand(4, 10) + rand(12, 22)) * u * d, vy: (out[1] * rand(3, 8) - rand(4, 10)) * u * d,
                    ay: rand(8, 14) * u, drag: .5, size: rand(18, 30) * u, grow: [.6, 1.7], alpha: rand(.1, .17),
                    life: life * 1.3, fadeIn: .15, fadeOut: .6
                });
            }
        }
    });
    // The heart: it shows where the chest was as the last of him goes, then goes out (spent: its light passes into the farewell).
    const heart = new PIXI.Sprite(tex.mote);
    heart.anchor.set(.5);
    heart.tint = look.heart;
    heart.blendMode = ADD();
    heart.alpha = 0;
    fx.root.addChild(heart);
    const halo2 = new PIXI.Sprite(tex.glow);
    halo2.anchor.set(.5);
    halo2.tint = look.edge;
    halo2.blendMode = ADD();
    halo2.alpha = 0;
    fx.root.addChild(halo2);
    const h0 = end - dur * .3, hl = (look.grand ? .85 : .65);
    const to = spent && master ? { x: hx, y: hy } : { x: hx + 4 * u, y: hy - 14 * u };
    if (spent && master) fx.life = Math.max(fx.life, addFarewell(fx, { x: hx, y: hy, size: Math.max(W, H) / 1.5 }, master, end - .06));   // once he is gone
    fx.steps.push((age) => {
        const t = (age - h0) / hl;
        if (t <= 0 || t >= 1) { heart.visible = halo2.visible = false; return; }
        heart.visible = halo2.visible = true;
        const go = easeOut(Math.max(0, (t - .35) / .65));
        const x = hx + (to.x - hx) * go, y = hy + (to.y - hy) * go - Math.sin(go * Math.PI) * 10 * u;
        const beat = 1 + .18 * Math.exp(-(((((t * hl * 1.1) % 1) - .1) / .06) ** 2));
        const sz = (look.grand ? 30 : 22) * u * beat * (1 - .5 * go);
        heart.position.set(x, y); halo2.position.set(x, y);
        heart.scale.set(sz / (tex.mote.width || 64));
        halo2.scale.set(sz * 3 / (tex.glow.width || 256));
        const a = swell(t, .18, .5);
        heart.alpha = (look.grand ? 1 : .85) * a;
        halo2.alpha = (look.grand ? .45 : .3) * a;
    });
    mount(fx);
    return fx;
}
/** canvas-fx.js deleteToken: a summon has left the board. */
function dustEnding(doc, { spent, master }) {
    playDust(doc, { spent, master: farewellOn(master?.token?.actor) ? master : null });   // no farewell: the heart goes out where it is
}

/** Amalgamate's film: the shroud over both thralls; the board swaps them under it. False when there is none. */
function clipFuse(fromDoc, toDoc, size, fallback) {
    const base = sequenceOf("fuse");
    if (!base) return false;
    const { Fx, mount, canStart, smooth } = K();
    const grid = canvas.grid.size, big = Number(size) || 2 * grid, k = big / (2 * grid);
    const target = { x: toDoc.x + big / 2, y: toDoc.y + big / 2 }; // the fused thrall's centre
    const seq = sized(base, k);
    films(seq, clipsOnly).then((videos) => {
        if (!canStart()) return;
        if (!videos.size) return fallback();
        const fx = new Fx(seq.dur);
        const a = puppet(fx, fromDoc), b = puppet(fx, toDoc); // a: taken, b: kept
        if (!a || !b) { release(fromDoc.id); release(toDoc.id); return fallback(); }
        fx.root.addChild(b.s);
        fx.root.addChild(a.s);
        schedule(fx, seq, videos, { spots: { amalgam: target, thrall: { x: b.home.x, y: b.home.y }, thrall2: { x: a.home.x, y: a.home.y } }, only: clipsOnly });
        const who = { thrall: b, thrall2: a };
        const grow = big / Math.max(1, toDoc.width * grid), FORM = .75;
        let showAt = 1.15, showDur = .1;
        for (const ev of seq.events) {
            if (!ev.token) continue;
            const p = who[ev.token], dur = Math.max(ev.dur ?? .25, .01);
            if (ev.token === "amalgam") { if (ev.do === "show") showAt = ev.t; continue; }
            if (!p) continue;
            if (ev.do === "move") {
                // drawn toward the middle, stopping a little short of it on its own side
                const dx = p.home.x - target.x, dy = p.home.y - target.y, d = Math.hypot(dx, dy) || 1, stop = Math.min(d, (ev.toward?.dist ?? 0) * grid * k);
                const to = { x: target.x + dx / d * stop, y: target.y + dy / d * stop };
                const ease = ev.ease === "in" ? (t) => t * t : smooth;
                fx.steps.push((age) => {
                    if (age < ev.t) return;
                    const e = ease(Math.min(1, (age - ev.t) / dur));
                    p.s.position.set(p.home.x + (to.x - p.home.x) * e, p.home.y + (to.y - p.home.y) * e);
                });
            } else if (ev.do === "shake") {
                const amp = (ev.amp ?? .03) * grid;
                fx.steps.push((age) => {
                    const t = (age - ev.t) / dur;
                    if (t < 0 || t > 1.2) return;
                    const f = Math.max(0, 1 - t);
                    p.s.position.set(p.home.x + Math.sin(age * 90) * amp * f, p.home.y + Math.cos(age * 70) * amp * f);
                });
            } else if (ev.do === "hide") {
                // not a fade: the body is eaten away through a ragged, inky edge while it swells evenly toward the new size
                const eat = dissolver({ mode: "ink", ramp: .55, edge: .2, colour: 0x3a2a55, glow: .35, scale: 1.1 });
                p.s.filters = [eat];
                fx.steps.push((age) => {
                    const e = smooth((age - ev.t) / dur);
                    eat.set(e);
                    p.s.scale.set(p.home.sx * (1 + (grow - 1) * .55 * e), p.home.sy * (1 + (grow - 1) * .55 * e));
                    if (e >= 1) p.s.visible = false;
                });
                showDur = Math.max(showDur, dur);
            }
        }
        // The fused thrall forms through the same kind of edge, from the middle out, once the board has it at its
        // new size and picture (the update may land late); then the real token is shown in its place.
        const grown = () => (canvas.scene?.tokens?.get(toDoc.id)?.width ?? 0) * grid >= big - 1;
        let backAt = null, body = null, form = null;
        fx.steps.push((age) => {
            if (age < showAt) return;
            if (backAt === null && (grown() || age > 4.5)) {
                const m = canvas.scene?.tokens?.get(toDoc.id)?.object?.mesh;
                if (!m || m.destroyed || !m.texture?.valid) { if (age <= 4.5) return; } else {
                    body = new PIXI.Sprite(m.texture);
                    body.anchor.set(m.anchor.x, m.anchor.y);
                    body.scale.set(m.scale.x, m.scale.y);
                    body.position.set(m.position.x, m.position.y);
                    form = dissolver({ mode: "ink", ramp: .55, edge: .2, colour: 0x3a2a55, glow: .35, scale: 1.1 });
                    form.set(1);
                    body.filters = [form];
                    fx.root.addChildAt(body, 0);
                    fx.cleanups.push(() => { body.filters = null; body.destroy(); });
                }
                backAt = age;
            }
            if (backAt === null) return;
            const e = smooth((age - backAt) / FORM);
            if (form) form.set(1 - e);
            if (e >= 1) { b.h.reveal = 1; if (body) body.visible = false; }
        });
        fx.hold = () => backAt === null || fx.age < backAt + FORM + .1;
        mount(fx);
    }).catch((err) => { console.warn(`${K().MODULE} | fusion film failed`, err); release(fromDoc.id); release(toDoc.id); fallback(); });
    return true;
}

/** Play the summoning for a token that is on the board (its picture drawn). Naming a `variant` plays that earlier drawn way. */
export function playRise(doc, kind = riseKind(doc), variant = null) {
    const { Fx, mount, canStart } = K();
    const list = RISE_VARIANTS[kind];
    if (canStart() && !variant && paintedStyle() && clipRise(doc, kind, () => playRise(doc, kind, (list && pickVariant(list, `${doc.id}:${kind}`)) ?? "classic"))) return true;
    const way = variant ?? (list && pickVariant(list, `${doc.id}:${kind}`));
    const run = RISES[`${kind}_${way}`];
    if (!canStart() || !run) { release(doc.id); return false; }
    const fx = new Fx(3);
    fx.zoom = Math.max(1, Math.max(doc.width ?? 1, doc.height ?? 1) * .8); // a Huge summon throws more than a thrall
    const p = puppet(fx, doc);
    if (!p) { release(doc.id); return false; }
    run(fx, doc, p);
    mount(fx);
    return true;
}

/* ---------------------------------------------------------------- Amalgamate: two thralls dragged together */

/**
 * The ways two thralls are forced into one. Each moves the two puppets (a: taken, b: kept) and
 * returns where they meet; the burst there, the new body's ring and the hand-back are shared.
 */
/**
 * The ways two thralls are forced into one. Each moves the two puppets (a: taken, b: kept) and
 * returns where they meet; the burst there, the new body's ring and the hand-back are shared.
 */
const FUSES = {
    /** Dragged at each other from both sides, tilting into the pull; torn into the first. */
    classic(fx, a, b, c) {
        const { smooth, easeOut, C } = K(), { u, dir, MEET, PULL, target, grow } = c;
        const meet = { x: b.home.x + (a.home.x - b.home.x) * .45, y: b.home.y + (a.home.y - b.home.y) * .45 };
        for (const p of [a, b]) threads(fx, () => ({ x: p.s.x, y: p.s.y - p.hgt * .3, w: p.w * .7, h: p.hgt }), { count: 2, at: 0, taut: .5, until: 1.2, fade: .35, height: 2.2 });
        const tear = dissolver({ mode: "out", ramp: .35, edge: .06, colour: C.wine, glow: 1.3, scale: 2.6 });
        a.s.filters = [tear];
        fx.steps.push((age) => {
            // A short pull back (anticipation), then dragged together, accelerating.
            const back = smooth(age / PULL) * (1 - smooth((age - PULL) / .2));
            const drag = age < PULL ? 0 : Math.pow(Math.min(1, (age - PULL) / (MEET - PULL)), 2.2);
            a.s.position.set(a.home.x + (meet.x - a.home.x) * drag + dir * 8 * u * back, a.home.y + (meet.y - a.home.y) * drag);
            a.s.rotation = -dir * .07 * Math.min(1, drag * 1.6) * (1 - smooth((age - MEET) / .2));
            tear.set(smooth((age - MEET + .3) / .5));  // torn apart into the other, edges burning
            a.s.alpha = 1 - smooth((age - MEET - .15) / .1);
            // The first is dragged the other way to meet it, then settles into its new size and place.
            const g = smooth((age - MEET) / .75);
            const mx = b.home.x + (meet.x - b.home.x) * drag - dir * 8 * u * back, my = b.home.y + (meet.y - b.home.y) * drag;
            b.s.position.set(mx + (target.x - mx) * g, my + (target.y - my) * g);
            b.s.rotation = dir * .05 * Math.min(1, drag * 1.6) * (1 - g);
            const sc = 1 + (grow - 1) * easeOut(g);
            b.s.scale.set(b.home.sx * sc, b.home.sy * sc);
        });
        return meet;
    },

    /** Spun round each other on her threads, closer and faster, until one breaks apart into the other. */
    spiral(fx, a, b, c) {
        const { smooth, easeOut, easeInOut, C } = K(), { MEET, target, grow } = c;
        const mid = { x: (a.home.x + b.home.x) / 2, y: (a.home.y + b.home.y) / 2 };
        const r0 = Math.hypot(a.home.x - mid.x, a.home.y - mid.y), th0 = Math.atan2(a.home.y - mid.y, a.home.x - mid.x);
        const turn = Math.random() < .5 ? 1 : -1;
        threads(fx, () => ({ x: mid.x, y: mid.y - a.hgt * .3, w: a.w * .9, h: a.hgt }), { count: 3, at: 0, taut: .5, until: 1.25, fade: .35, height: 2.2 });
        const shatter = dissolver({ mode: "shards", cells: 7, ramp: .2, edge: .05, colour: 0x6a2040, glow: 1.0 });
        a.s.filters = [shatter];
        const END = MEET + .1;
        fx.steps.push((age) => {
            const k = easeInOut(Math.min(1, age / END));
            const r = r0 * (1 - k), th = th0 + turn * (k * k) * Math.PI * 1.6; // closer, and faster as it closes
            a.s.position.set(mid.x + Math.cos(th) * r, mid.y + Math.sin(th) * r * .6);
            shatter.set(smooth((age - MEET + .35) / .55));
            a.s.alpha = 1 - smooth((age - MEET - .2) / .1);
            const g = smooth((age - MEET) / .75);
            const bx = mid.x - Math.cos(th) * r, by = mid.y - Math.sin(th) * r * .6;
            b.s.position.set(bx + (target.x - bx) * g, by + (target.y - by) * g);
            b.s.rotation = turn * .06 * Math.sin(k * Math.PI) * (1 - g);
            a.s.rotation = -b.s.rotation;
            const sc = 1 + (grow - 1) * easeOut(g);
            b.s.scale.set(b.home.sx * sc, b.home.sy * sc);
        });
        return mid;
    },

    /** The first stands; the second is dragged into it and eaten from the near side, and it swells. */
    devour(fx, a, b, c) {
        const { smooth, easeOut, C } = K(), { MEET, target, grow, u } = c;
        threads(fx, () => ({ x: a.s.x, y: a.s.y - a.hgt * .3, w: a.w * .7, h: a.hgt }), { count: 3, at: 0, taut: .45, until: 1.15, fade: .3, height: 2.2 });
        // The side of the taken thrall that faces the other goes first.
        const away = Math.atan2(a.home.y - b.home.y, a.home.x - b.home.x);
        const eat = dissolver({ mode: "sweep", angle: away, ramp: .7, edge: .06, colour: 0x6a2040, glow: 1.0, scale: 2.8 });
        a.s.filters = [eat];
        fx.steps.push((age) => {
            const drag = Math.pow(Math.min(1, Math.max(0, (age - .2) / (MEET - .2))), 1.8);
            const into = { x: b.home.x + (a.home.x - b.home.x) * .1, y: b.home.y + (a.home.y - b.home.y) * .1 };
            a.s.position.set(a.home.x + (into.x - a.home.x) * drag, a.home.y + (into.y - a.home.y) * drag);
            eat.set(smooth((age - .45) / (MEET - .3)));
            a.s.alpha = 1 - smooth((age - MEET - .1) / .1);
            // A slow gulp as it takes the other in (even scale only), then it grows into its new size.
            const gulp = .05 * Math.sin(Math.PI * Math.min(1, Math.max(0, (age - .5) / .7)));
            const g = smooth((age - MEET) / .75);
            b.s.position.set(b.home.x + (target.x - b.home.x) * g, b.home.y + (target.y - b.home.y) * g);
            const sc = 1 + gulp + (grow - 1) * easeOut(g);
            b.s.scale.set(b.home.sx * sc, b.home.sy * sc);
        });
        return { x: b.home.x + (a.home.x - b.home.x) * .3, y: b.home.y + (a.home.y - b.home.y) * .3 };
    }
};
export const FUSE_VARIANTS = Object.keys(FUSES);

/**
 * Her threads force two thralls into one (`variant`: one of FUSE_VARIANTS); where they meet, bone and
 * flesh burst out and the first swells to its Large size while the second is gone into it. `size`:
 * the fused token's size in px. Both tokens are held for the whole effect and handed back once the
 * board shows the result.
 */
export function playFuse(fromDoc, toDoc, { size, variant = "classic", painted = paintedStyle() } = {}) {
    const { Fx, mount, canStart, unit, rand, pick, smooth, C } = K();
    if (!canStart()) return false;
    if (painted && clipFuse(fromDoc, toDoc, size, () => playFuse(fromDoc, toDoc, { size, variant, painted: false }))) return true;
    const fx = new Fx(2.6);
    const a = puppet(fx, fromDoc), b = puppet(fx, toDoc);
    if (!a || !b) return false;
    fx.root.addChild(b.s);
    fx.root.addChild(a.s); // the one being taken is dragged over the other
    const u = unit(), grid = canvas.grid.size;
    const big = Number(size) || 2 * grid;
    const grow = big / (toDoc.width * grid);
    const target = { x: toDoc.x + big / 2, y: toDoc.y + big / 2 };      // the fused thrall's centre
    const dir = Math.sign(a.home.x - b.home.x) || 1;
    const PULL = .35, MEET = 1.05;
    const meet = (FUSES[variant] ?? FUSES.classic)(fx, a, b, { u, big, grow, target, dir, PULL, MEET });

    // Where they meet: bone and flesh burst out, a dark swell, then the new body's edge rings out.
    debris(fx, meet.x, meet.y + b.hgt * .2, { n: 16, spread: 90, up: [80, 160], colours: FLESH, at: MEET - .05, size: [8, 15] });
    debris(fx, meet.x, meet.y + b.hgt * .2, { n: 10, spread: 100, up: [90, 170], colours: BONE, shards: true, at: MEET, size: [9, 15] });
    glow(fx, meet.x, meet.y, b.w * 1.8, C.wine, { at: MEET - .1, dur: 1.1, peak: .32, grow: [.5, 1.05] });
    fx.ring(target.x, target.y, big * .46, C.rose, { at: MEET + .45, dur: 1.0, peak: .45, grow: [.55, 1.02] });
    for (let i = 0; i < 8; i++) {
        // Gold stitches knitting the seam: short curls around the new body.
        const ang = (i / 8) * Math.PI * 2;
        fx.wisp(target.x + Math.cos(ang) * big * .3, target.y + Math.sin(ang) * big * .3, { angle: ang + Math.PI / 2, length: big * .22, bend: 1.4, tint: C.gold, at: MEET + .35 + i * .04, dur: .9, width: 1.4 });
    }
    dust(fx, target.x, target.y + big * .32, { n: 10, radius: 70, at: MEET + .1, peak: .22 });
    for (let i = 0; i < 10; i++) {
        const ang = rand(0, 6.28), sp = rand(30, 55) * u;
        fx.particle({ tint: pick([C.rose, C.gold]), size: rand(6, 10) * u, x: meet.x, y: meet.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            drag: .3, life: rand(.8, 1.0), delay: MEET + rand(0, .1), alpha: .75, grow: [1, .5] });
    }

    // Hand the fused thrall back once the board shows it at its new size (the update may land late).
    const grown = () => (canvas.scene?.tokens?.get(toDoc.id)?.width ?? 0) * grid >= big - 1;
    let backAt = null;
    fx.steps.push((age) => {
        if (age < 1.95) return;
        if (backAt === null && (grown() || age > 4.5)) backAt = age;
        if (backAt === null) return;
        const t = (age - backAt) / .4;
        b.h.reveal = smooth(t);
        b.s.alpha = 1 - smooth(t);
    });
    fx.hold = () => backAt === null || fx.age < backAt + .45;
    mount(fx);
    return true;
}

/** The physical pieces, for the spell animations in spell-fx.js. */
export const summonKit = {
    puppet, dissolver, chip, loadPainted, debris, dust, threads, hole, cracks, converge, rainDown, rift, groundOf,
    BONE, FLESH, EARTH, STONE
};

/* ---------------------------------------------------------------- wiring */

/** Token ids waiting for their first draw, so their picture can be hidden before it shows. */
const waiting = new Map();

export function setupSummonFx() {
    setSummonGone(dustEnding);                       // a summon leaving the board turns to dust (canvas-fx.js deleteToken)
    Hooks.on("drawToken", remember);
    Hooks.on("refreshToken", remember);
    Hooks.on("canvasTearDown", () => lastDrawn.clear());
    Hooks.on("deleteToken", (doc) => setTimeout(() => lastDrawn.delete(doc.id), 0)); // after canvas-fx.js has used it
    Hooks.on("canvasReady", () => { if (fxEnabled()) { loadPainted(); warmRise(); } });
    if (canvas?.ready && fxEnabled()) { loadPainted(); warmRise(); }
    // Every client: a thrall or summon was created on this scene; hide it from its first frame.
    Hooks.on("createToken", (doc) => {
        const { canvasUp, isThrallToken } = K();
        if (!fxEnabled() || !canvasUp() || doc.parent?.id !== canvas.scene?.id || !isThrallToken(doc)) return;
        waiting.set(doc.id, Date.now());
        if (doc.object?.mesh) begin(doc);
        setTimeout(() => { if (waiting.delete(doc.id)) release(doc.id); }, 2000); // never drawn here
    });
    Hooks.on("drawToken", (token) => {
        if (!waiting.has(token.document?.id)) return;
        hold(token.document.id);
        begin(token.document);
    });
    Hooks.on("refreshToken", (token) => {
        const h = held.get(token.document?.id);
        if (h) applyHold(token, h);
    });
    Hooks.on("canvasTearDown", () => { held.clear(); stopEnforcing(); waiting.clear(); });

    registerFxType("fuse", (data, { token, num }) => {
        const from = token(data.from), to = token(data.to);
        if (!from || !to) return;
        skipRelease.add(from.id);
        setTimeout(() => skipRelease.delete(from.id), 10000);
        const { seen, locate } = K();
        if (!seen(locate(from), from) && !seen(locate(to), to)) return;
        // The sender picks the way (so every client plays the same one); "classic" style overrides it.
        const style = (() => { try { return game.settings.get(K().MODULE, "summonAnimationStyle"); } catch { return "random"; } })();
        const variant = style === "classic" || !FUSES[data.v] ? "classic" : data.v;
        playFuse(from, to, { size: num(data.size, 1, 5000), variant });
    });
}

/**
 * What the first summoning would otherwise make in the middle of its film: the noise its edge follows, and the
 * dissolve, tint and blur programs on the graphics card (compiled by drawing one tiny, unseen picture with them).
 */
let warmFor = null;
function warmRise() {
    const renderer = canvas.app?.renderer;
    if (!renderer || warmFor === renderer) return;
    warmFor = renderer;
    whenIdle([() => noiseTexture(), () => K().textures(), () => loadClimbHands(), () => drawUnseen((box) => {
        const s = new PIXI.Sprite(PIXI.Texture.WHITE);
        s.width = s.height = 32;
        s.filters = [dissolver({ mode: "out", origin: [.5, .5] }), new PIXI.ColorMatrixFilter(), new PIXI.BlurFilter(2, 3)];
        box.addChild(s);
    })]);
}

/** Start the summoning once vision has caught up (a player may not be able to see that spot). */
function begin(doc) {
    hold(doc.id);
    setTimeout(() => {
        if (!waiting.delete(doc.id)) return;
        const obj = doc.object;
        const { seen, locate } = K();
        if (!obj || obj.destroyed || (!game.user.isGM && !obj.visible) || !seen(locate(doc), doc)) return release(doc.id);
        const rose = playRise(doc);
        if (!voiced.delete(doc.id) && rose) playSpiritSound("rise");
    }, 60);
}

/** Amalgamate, on every client: drag `fromToken` into `toToken`, which becomes `size` px wide. */
export function broadcastFuse(fromToken, toToken, size) {
    const v = FUSE_VARIANTS[Math.floor(Math.random() * FUSE_VARIANTS.length)];
    broadcastFx("fuse", { from: fromToken.id, to: toToken.id, size, v });
}
