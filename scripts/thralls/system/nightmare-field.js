// Recurring Nightmare casting field: while Elouise chooses where the Nightmare comes back, a near-black violet
// gloom creeps out across the floor from her token to the edge of the spell's range, holds there breathing
// faintly, and creeps back into her when the Nightmare is placed (or the casting is called off).
//
// The range is the PF2e one, shared with the placement check and the range line (system/pf2e-range.js): counted
// from her space to the square, diagonals 5/10/5, so on a square grid the in-range squares make a stepped
// octagon (a circle on hex and gridless scenes). The gloom is a disc growing out of her, cut to a soft signed-
// distance mask of exactly those squares: its rim is ragged and frayed so it reads as a creeping zone, never a
// drawn ring, and its furthest reach eases onto the edge of the in-range squares, never into an out-of-range one.
//
// One mesh with its own shader (the shared value-noise texture of summon-fx.js), in the primary group just under
// the token sort layer at her elevation (as ghost-form.js): under every token, hidden by fog like the floor,
// and it takes no pointer events, so the placement clicks pass through.
//
// The caster's client broadcasts "nightmareField" open / close through canvas-fx.js; every client draws its
// own. It belongs to a summoning, so it plays while canvas-fx.js has SUMMONS_ONLY on. Off with "Canvas
// animations" off; a still, faint field (no creeping, no breathing) with "Quiet" or the system's reduced motion.
// A field whose close never arrives (the caster left) goes by itself after MAX_LIFE seconds.

import { broadcastFx, reducedMotion, switchNow, registerSummonFxType } from "./canvas-fx.js";
import { noiseTexture } from "./summon-fx.js";
import { rangeShape, rangeContour } from "./pf2e-range.js";

const MODULE = "elouise-toolbox";
const TYPE = "nightmareField";
const KEY = /^[A-Za-z0-9]{6,24}$/;
const OUT = 1.15;       // seconds to creep out
const IN = 1.0;         // seconds to creep back
const MAX_LIFE = 3600;  // seconds: only a safety net for a close that never arrives (it stays up until the Nightmare is summoned)
const SHADE = 0x140a26, DEEP = 0x07030f, RIM = 0xc9a8f0; // the approved Nightmare summon's shade and edge

function allowed() {
    try { return game.settings.get(MODULE, "canvasAnimations") !== false; } catch { return false; }
}
function still() {
    try { if (switchNow("deckQuiet")) return true; } catch { /* default */ }
    return reducedMotion();
}
const rgb = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/* ---------------------------------------------------------------- the shader */

const VERT = `
attribute vec2 aVertexPosition;
attribute vec2 aTextureCoord;
uniform mat3 projectionMatrix;
uniform mat3 translationMatrix;
varying vec2 vUv;
void main(void) {
    gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
    vUv = aTextureCoord;
}`;

const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uNoise;
uniform sampler2D uMask; // the in-range squares as a signed distance: .5 at their outer edge, up inside
uniform float uMaskRange; // squares between .5 and 1 (or 0) in uMask
uniform float uQuad;     // half the quad's side, in squares
uniform float uFar;      // the front's radius when it is all the way out, in squares (past every in-range square)
uniform float uFoot;     // half her footprint, in squares (where it starts and ends)
uniform float uFront;    // 0: in her, 1: out at the range
uniform float uReach;    // how far the fingers reach ahead of the front, in squares
uniform float uTime;
uniform float uBreath;   // breathing, in squares (0 while it moves or in a still field)
uniform float uAlpha;
uniform float uRimA;
uniform vec2 uSeed;
uniform vec3 uShade;
uniform vec3 uDeep;
uniform vec3 uRim;

float nz(vec2 p) { return texture2D(uNoise, p).r; }
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }

void main(void) {
    vec2 s = (vUv - .5) * 2. * uQuad;                     // squares from her centre
    float rad = length(s);
    float ang = atan(s.y, s.x);

    // The front: a disc growing out of her, cut to the in-range squares (the PF2e range, pf2e-range.js).
    float r = mix(uFoot * .6, uFar, uFront);
    float inside = (texture2D(uMask, vUv).r - .5) * 2. * uMaskRange; // + inside the in-range squares

    // Ragged edge: broad lobes, fine fraying, and long thin fingers reaching ahead along the radius.
    vec2 drift = uSeed + vec2(uTime * .006, uTime * -.004);
    float lobe = nz(s * .06 + drift);
    float fray = nz(s * .2 + drift * 2.3 + .31);
    float fing = nz(vec2(ang / 6.2831853 * 6., rad * .035 - uTime * .045) + uSeed * 1.7);
    fing = pow(clamp((fing - .4) / .6, 0., 1.), 1.5);
    float bay = clamp((lobe - .5) * 2.2 + .5, 0., 1.);       // broad bays the gloom has not filled
    float off = 1.1 - bay * 2.6 - fray * .6 + fing * uReach;
    // At the range (the smooth curve of rangeContour, which keeps every in-range square centre at least .3 of
    // a square inside it and every other centre .3 outside): shallow lobes and frayed fingers, the body thinning
    // over its last stretch, and only faint wisps reaching a little past the curve, never to a square outside.
    float offM = smin(.16 + fing * .18 - bay * .06 - fray * .1, .2, .08);
    float soft = 1.2 + uReach * .3;
    float x = max((rad - r - off) / soft, (-inside - offM) / .3) - uBreath / soft; // < 0: in the gloom

    float a = 1. - smoothstep(-1., 0., x);
    // The tips of the fingers thin out instead of ending blunt.
    a *= 1. - smoothstep(r - .3, r + uReach, rad) * (1. - fing) * .8;
    if (a <= .002) { gl_FragColor = vec4(0.); return; }

    // Inside: slow drifting murk, denser behind the edge than around her.
    float cloud = nz(s * .09 + drift * 1.6 + .53) * .6 + nz(s * .23 - drift * 2. + .17) * .4;
    float band = smoothstep(-2.6, -.6, x) * (1. - smoothstep(-.6, 0., x));
    float dens = a * (.7 + (cloud - .5) * .9 + band * .15);
    dens *= mix(.72, 1., smoothstep(uFoot * .5, uFoot * 2.4, rad));  // a little thinner under her feet
    vec3 col = mix(uDeep, uShade, clamp(cloud * 1.4 - .2, 0., 1.));

    // A faint lilac rim at the leading edge, broken into wisps, never a line.
    float lip = a * (1. - a) * 4.;
    float wisp = smoothstep(.5, .78, nz(s * .3 + vec2(uTime * .03, uTime * -.02) + uSeed * .7));
    float rim = lip * (.25 + wisp * .75) * uRimA;

    float alpha = clamp(dens * uAlpha + rim * .6, 0., 1.);
    vec3 c = mix(col, uRim, clamp(rim / max(alpha, .001), 0., 1.));
    gl_FragColor = vec4(c * alpha, alpha);
}`;

let PROGRAM = null;
const program = () => (PROGRAM ??= PIXI.Program.from(VERT, FRAG, "elouise-nightmare-field"));

/* ---------------------------------------------------------------- layer */

function primaryGroup() {
    const P = globalThis.foundry?.canvas?.groups?.PrimaryCanvasGroup;
    const p = canvas.primary;
    return p && P && p instanceof P ? p : null;
}
/** A container at her elevation, just under the token sort layer (preview page: the ground). */
function layer(elevation) {
    const c = new PIXI.Container();
    c.eventMode = "none";
    c.interactiveChildren = false;
    const primary = primaryGroup();
    if (primary) {
        const TOKENS = globalThis.foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS?.TOKENS ?? 700;
        c.sortLayer = TOKENS - 2;
        c.sort = 0;
        c.zIndex = 0;
        c.elevation = elevation;
        primary.addChild(c);
        primary.sortDirty = true;
    } else (canvas.primary ?? canvas.stage).addChildAt?.(c, 0) ?? canvas.stage.addChild(c);
    return c;
}

/* ---------------------------------------------------------------- fields */

const fields = new Map(); // key -> field
let ticker = null;

/**
 * The in-range area as a texture over the quad (2 * quad squares a side, centred on her): how far inside the
 * smooth range curve (rangeContour) each point is, along the ray from her, in squares, stored as
 * .5 + d / (2 * MASK_RANGE). Every client builds the same one from the same token, range and grid.
 */
const MASK_RANGE = 4;
function rangeMask(shape, contour, quad, grid) {
    const side = 2 * quad, per = Math.max(2, Math.min(6, Math.floor(220 / side)));
    const N = Math.ceil(side * per);
    const cx = shape.centre.x / grid, cy = shape.centre.y / grid;
    const at = (a) => (a + .5) / per - quad;                                   // texel centre, squares from her centre
    // How far inside the curve, measured along the ray from her (the way rangeContour keeps its margins).
    const el = document.createElement("canvas");
    el.width = el.height = N;
    const g = el.getContext("2d"), img = g.createImageData(N, N);
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
        const x = cx + at(a) - contour.cx, y = cy + at(b) - contour.cy;
        const d = contour.radiusAt(Math.atan2(y, x)) - Math.hypot(x, y);
        const o = (b * N + a) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(Math.min(1, Math.max(0, .5 + d / (2 * MASK_RANGE))) * 255);
        img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const tex = PIXI.Texture.from(el);
    tex.baseTexture.scaleMode = PIXI.SCALE_MODES.LINEAR;
    return tex;
}

function start(key, doc, rangeFeet, footprint) {
    if (!allowed() || !canvas?.app?.ticker) return null;
    end(key, true);
    const grid = canvas.grid.size;
    const shape = rangeShape(doc, rangeFeet, { footprint });
    const foot = Math.max(doc.width || 1, doc.height || 1) / 2;           // her half footprint, squares
    // How far the in-range area reaches from her centre, in squares: across (the quad) and around (the front's full radius).
    const contour = rangeContour(shape);
    let far = 0;
    for (let k = 0; k < contour.N; k++) far = Math.max(far, contour.R[k]);
    const reach = far;
    const quad = reach + 1.2;
    const quiet = still();

    const p = quad * grid;
    const geom = new PIXI.Geometry()
        .addAttribute("aVertexPosition", [-p, -p, p, -p, p, p, -p, p], 2)
        .addAttribute("aTextureCoord", [0, 0, 1, 0, 1, 1, 0, 1], 2)
        .addIndex([0, 1, 2, 0, 2, 3]);
    const uniforms = {
        uNoise: noiseTexture(), uMask: rangeMask(shape, contour, quad, grid), uMaskRange: MASK_RANGE, uQuad: quad, uFar: far + 3, uFoot: foot, uFront: quiet ? 1 : 0, uReach: 0,
        uTime: Math.random() * 100, uBreath: 0, uAlpha: quiet ? .5 : .78, uRimA: quiet ? .1 : .3,
        uSeed: new Float32Array([Math.random(), Math.random()]),
        uShade: new Float32Array(rgb(SHADE)), uDeep: new Float32Array(rgb(DEEP)), uRim: new Float32Array(rgb(RIM))
    };
    const mesh = new PIXI.Mesh(geom, new PIXI.Shader(program(), uniforms));
    mesh.eventMode = "none";
    const root = layer(doc.elevation || 0);
    mesh.position.set(shape.centre.x, shape.centre.y);
    root.addChild(mesh);

    const f = { key, root, mesh, u: uniforms, quiet, age: 0, phase: quiet ? "hold" : "out", t: 0, closeIn: null, from: 1 };
    fields.set(key, f);
    if (!quiet) startTicker();
    else f.timeout = setTimeout(() => end(key), MAX_LIFE * 1000);
    return f;
}

/** Start creeping back now, or after `delay` seconds. */
function close(key, delay = 0) {
    const f = fields.get(key);
    if (!f) return;
    if (f.quiet) return delay > 0 ? setTimeout(() => end(key), delay * 1000) : end(key);
    if (f.phase === "in") return;
    f.closeIn = Math.max(0, delay);
}

function end(key, now = true) {
    const f = fields.get(key);
    if (!f) return;
    fields.delete(key);
    clearTimeout(f.timeout);
    if (now && !f.root.destroyed) f.root.destroy({ children: true });
    f.u.uMask?.destroy?.(true);
    if (!fields.size) stopTicker();
}

const easeOut = (k) => 1 - Math.pow(1 - k, 1.7);
const easeInOut = (k) => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function tick() {
    const dt = Math.min(ticker?.deltaMS || 16, 50) / 1000;
    for (const f of [...fields.values()]) {
        if (f.root.destroyed) { end(f.key, false); continue; }
        const u = f.u;
        f.age += dt;
        f.t += dt;
        u.uTime += dt;
        if (f.closeIn !== null && f.phase !== "in") {
            f.closeIn -= dt;
            if (f.closeIn <= 0) { f.closeIn = null; f.from = u.uFront; f.phase = "in"; f.t = 0; }
        }
        if (f.age > MAX_LIFE && f.phase !== "in") { f.from = u.uFront; f.phase = "in"; f.t = 0; }

        if (f.phase === "out") {
            const k = Math.min(1, f.t / OUT);
            u.uFront = easeOut(k);
            u.uReach = 2.6 * Math.sin(Math.PI * Math.min(1, k * 1.15)) * (1 - k * .55); // fingers lead, then settle in
            u.uRimA = .3 + .15 * (1 - k);
            u.uBreath = 0;
            if (k >= 1) { f.phase = "hold"; f.t = 0; }
        } else if (f.phase === "hold") {
            const w = Math.min(1, f.t / .6);
            u.uFront = 1;
            u.uReach = .35 * w;
            // Slow, uneven breathing: never past the line (the shader clamps it), just a stir at the rim.
            u.uBreath = -.22 * w * (.5 + .5 * Math.sin(f.t * 1.7)) - .08 * w * (.5 + .5 * Math.sin(f.t * .63 + 1.3));
            u.uRimA = .3 - .08 * w + .04 * Math.sin(f.t * 2.3);
            u.uAlpha = .78 + .03 * Math.sin(f.t * 1.7 + .4);
        } else {
            const k = Math.min(1, f.t / IN);
            const e = easeInOut(k);
            u.uFront = f.from * (1 - e);
            u.uReach = 1.1 * Math.sin(Math.PI * k) * (1 - k * .4);   // trailing fingers on the way back
            u.uBreath = 0;
            u.uRimA = .22 * (1 - k);
            u.uAlpha = .78 * (1 - Math.max(0, (k - .6) / .4) ** 1.5);
            if (k >= 1) end(f.key);
        }
    }
}
function startTicker() {
    if (ticker || !canvas?.app?.ticker) return;
    ticker = canvas.app.ticker;
    ticker.add(tick, null, PIXI.UPDATE_PRIORITY?.NORMAL ?? 0);
}
function stopTicker() {
    ticker?.remove(tick);
    ticker = null;
}

/* ---------------------------------------------------------------- public */

/**
 * Open the field around `tokenDoc` (her token document) out to `rangeFeet`, for a summon `footprint` squares
 * across (the placement's rule). Plays here and on every client viewing the scene. Returns the key to close it.
 */
export function openNightmareField(tokenDoc, rangeFeet, { footprint = 1 } = {}) {
    if (!tokenDoc?.id || !globalThis.canvas?.scene) return null;
    const key = globalThis.foundry?.utils?.randomID?.(16) ?? Math.random().toString(36).slice(2, 14).padEnd(12, "x");
    broadcastFx(TYPE, { op: "open", key, token: tokenDoc.id, range: rangeFeet, footprint });
    return key;
}

/** Creep back in, here and everywhere, now or after `delay` seconds (e.g. as the summon's darkness snaps in). */
export function closeNightmareField(key, { delay = 0 } = {}) {
    if (!key) return;
    broadcastFx(TYPE, { op: "close", key, delay });
}

/** Remove every field at once, no creeping (scene change). */
export function endNightmareFields() { for (const key of [...fields.keys()]) end(key); }

export function nightmareFieldState() {
    return [...fields.values()].map(f => ({ key: f.key, phase: f.phase, front: f.u.uFront, quiet: f.quiet }));
}

export function setupNightmareField() {
    registerSummonFxType(TYPE, (data, { token, num }) => {
        if (typeof data.key !== "string" || !KEY.test(data.key)) return;
        if (data.op === "open") {
            const doc = token(data.token);
            const range = num(data.range, 5, 1000), footprint = num(data.footprint ?? 1, .5, 10);
            if (!doc || range === null || footprint === null) return;
            start(data.key, doc, range, footprint);
        } else if (data.op === "close") {
            close(data.key, num(data.delay ?? 0, 0, 10) ?? 0);
        }
    });
    Hooks.on("canvasTearDown", endNightmareFields);
}
