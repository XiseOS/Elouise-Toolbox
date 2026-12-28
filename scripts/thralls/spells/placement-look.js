/**
 * The look of everything drawn while a summon (or a zone) is being placed: the range line around the
 * necromancer, the footprint under the pointer, the small label beside it, and the marker left where a
 * spawn is pending. One place, so every placement flow looks the same: a star seal turning under the footprint,
 * gold and violet light, and dark glass for the words.
 *
 * Nothing here decides anything. Range maths, snapping, counts and what is spawned stay in each flow;
 * these helpers only draw. Line widths and the label are kept at a constant size on screen (they are
 * counter-scaled against the canvas zoom and redrawn when it changes).
 */
import { effectColorNum } from "../system/effect-colors.js";
import { drawUnseen, fxEnabled, whenIdle } from "../system/canvas-fx.js";
import { rangeContour } from "../system/pf2e-range.js";
import { sealArt } from "../../nova/aim-look.mjs";
import { clearFloor, floorWorks, layFloor } from "../../nova/aim-floor.mjs";

/** Elouise's palette. */
export const LOOK = {
    ivory: 0xf4eedf,
    gold: 0xdcc893,
    violet: 0x9a86c8,
    ink: 0x15111d,      // violet-black
    wine: 0xb0607a,     // muted wine: out of range
    wineText: 0xe6b3bf,
    wineCross: 0xcf8a9d,
    fadeMs: 150
};
/** Default of the per-actor "rangeRing" colour (pale gold thread). */
export const RANGE_RING_DEFAULT = "#dcc893";

const SIZE_NAMES = { 2: "Large", 3: "Huge", 4: "Gargantuan" };
const now = () => performance.now();
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return 1 - (1 - t) * (1 - t); };
/** Fades only when the module's canvas animations are wanted (not "Quiet", not reduced motion). */
const motion = () => { try { return fxEnabled(); } catch { return false; } };

/** Screen pixels per world pixel where `obj` is drawn (the canvas zoom). */
function zoomOf(obj) {
    const wt = obj?.parent?.worldTransform;
    let z = wt ? Math.hypot(wt.a, wt.b) : 0;
    if (!(z > 0.01)) z = globalThis.canvas?.stage?.scale?.x ?? 1;
    return z > 0.01 ? z : 1;
}

/**
 * Give a display object a life on the canvas ticker: `step(time, zoom, zoomChanged)` runs every frame,
 * it fades in over 150 ms (from `start()` when `waitForMove`, else at once), and `destroy()` fades it
 * out before really destroying it. Without motion both are immediate.
 */
function enliven(obj, step, { waitForMove = false } = {}) {
    const ticker = globalThis.canvas?.app?.ticker;
    const hard = obj.destroy.bind(obj);
    const x0 = obj.x, y0 = obj.y;
    let born = waitForMove ? 0 : now();
    let dying = 0;
    let zoom = 0;
    const end = () => { ticker?.remove(tick); if (!obj.destroyed) hard({ children: true }); };
    const tick = () => {
        if (obj.destroyed) return ticker?.remove(tick);
        const t = now();
        if (!born && (obj.x !== x0 || obj.y !== y0)) born = t;
        const z = zoomOf(obj);
        const changed = Math.abs(z - zoom) > zoom * 0.01;
        if (changed) zoom = z;
        step(t, zoom, changed);
        let a = !born ? 0 : (motion() ? ease((t - born) / LOOK.fadeMs) : 1);
        if (dying) {
            const k = 1 - (t - dying) / LOOK.fadeMs;
            if (k <= 0) return end();
            a *= ease(k);
        }
        obj.alpha = a;
    };
    obj.alpha = 0;
    obj.destroy = () => {
        if (obj.destroyed || dying) return;
        if (!ticker || !motion() || !born) return end();
        dying = now();
    };
    ticker?.add(tick);
    tick();
}

/* ------------------------------------------------------------------ drawing */

/** A hairline with a soft dark line under it, so it reads on light and dark maps alike. */
function hair(g, px, color, alpha, draw, width = 1.2) {
    g.lineStyle(3 * px, LOOK.ink, 0.28 + 0.24 * alpha);
    draw();
    g.lineStyle(width * px, color, alpha);
    draw();
    g.lineStyle(0);
}

function drawRound(g, c, px, color, far) {
    g.lineStyle(0);
    g.beginFill(far ? LOOK.wine : LOOK.violet, far ? 0.05 : 0.07);
    g.drawCircle(c.x, c.y, c.r);
    g.endFill();
    g.lineStyle(10 * px, color, .10); g.drawCircle(c.x, c.y, c.r);
    hair(g, px, color, 0.95, () => g.drawCircle(c.x, c.y, c.r), 2);
    // Four small ticks across the line at the compass points.
    const t = Math.min(5 * px, c.r * 0.12);
    hair(g, px, color, 1, () => {
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            g.moveTo(c.x + dx * (c.r - t), c.y + dy * (c.r - t)); g.lineTo(c.x + dx * (c.r + t), c.y + dy * (c.r + t));
        }
    }, 1.4);
}

/** The small thin cross of "too far". */
function drawCross(g, x, y, px) {
    const a = 5 * px;
    hair(g, px, LOOK.wineCross, 1, () => {
        g.moveTo(x - a, y - a); g.lineTo(x + a, y + a);
        g.moveTo(x + a, y - a); g.lineTo(x - a, y + a);
    }, 1.2);
}

/** Dashes along a straight run, the gaps shared out so both ends finish on a dash. */
function stitch(g, x1, y1, x2, y2, dash, gap) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len <= dash) { g.moveTo(x1, y1); g.lineTo(x2, y2); return; }
    const n = Math.max(1, Math.round((len + gap) / (dash + gap)));
    const d = (len - (n - 1) * gap) / n;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    for (let i = 0; i < n; i++) {
        const a = i * (d + gap);
        g.moveTo(x1 + ux * a, y1 + uy * a);
        g.lineTo(x1 + ux * (a + d), y1 + uy * (a + d));
    }
}

/* ------------------------------------------------------------------ footprint ghost */

/** The light of the marker, by summon: gold for most, lilac for the Nightmare; and the cold "not here". */
/** Where the graphics card allows it, all of this is light in the map's own floor (nova/aim-floor.mjs); the seals,
 *  brackets and stitched lines below are what is drawn where it does not. Each drawing lays its light under its own name. */
let floorNames = 0;
const floorName = (what) => `${what}#${++floorNames}`;
const FLOOR_TONES = { gold: "grave", violet: "night", blood: "blood" };
const TONES = { gold: 0xf2c25a, violet: 0xb98cff, blood: 0xe0566a };
const VOID = 0x170a2b;     // deep void purple: the gathered dark, the label
const VAPOUR = 0x8f6fd6;   // the violet mist at its feet

/**
 * The one painted look shown while each ability is being placed. Always this one: a summon with several looks
 * picks its own only when it is there, so the preview never gives it away, and it never shows token-pack art.
 * `scale` as in BUNDLED_THRALL_SCALE (thrall-manager.js): it puts the painted frame on the grid square.
 */
const ASSETS = "modules/elouise-toolbox/assets/";
const PLACEMENT_ART = {
    thrall: "thralls/thrall-token-01.webp",
    perfected: "summons/perfected-token-01.webp",
    lancer: "summons/lancer-token.webp",
    nightmare: "summons/nightmare-token.webp",
    graveyard: "summons/graveyard-token.webp",
    conglom: "summons/conglom-token.webp",
    tendril: "summons/tendril-token.webp"
};
const PAINTED_SCALE = 1.502;
export const placementArt = (summon) => (PLACEMENT_ART[summon] ? ASSETS + PLACEMENT_ART[summon] : null);
const COLD = 0x8e6f86;     // desaturated red-violet
const COOL_TEXT = 0x9d9ab4; // the label out of range

/** Soft textures, drawn once and kept: the gathered dark, the light, a fleck, and the label's gloom. */
let SOFT = null;
function softTextures() {
    if (SOFT && !SOFT.pool.baseTexture?.destroyed) return SOFT;
    const make = (size, paint) => {
        const el = document.createElement("canvas");
        el.width = el.height = size;
        paint(el.getContext("2d"), size);
        return PIXI.Texture.from(el);
    };
    // A feathered, slightly uneven pool: a radial fall-off whose edge wanders a little with the angle.
    const uneven = (g, S, stops, wobble) => {
        const img = g.createImageData(S, S), c = (S - 1) / 2;
        const lobes = [[3, .45, 1.3], [5, .3, .2], [8, .18, 2.1]];
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
            const dx = (x - c) / c, dy = (y - c) / c, a = Math.atan2(dy, dx);
            let w = 1;
            for (const [n, amp, ph] of lobes) w += Math.sin(a * n + ph) * amp * wobble;
            const r = Math.hypot(dx, dy) / w;
            let v = 0;
            for (let i = 0; i < stops.length - 1; i++) {
                const [r0, a0] = stops[i], [r1, a1] = stops[i + 1];
                if (r >= r0 && r <= r1) { const k = (r - r0) / (r1 - r0); v = a0 + (a1 - a0) * (k * k * (3 - 2 * k)); break; }
            }
            const o = (y * S + x) * 4;
            img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
            img.data[o + 3] = Math.round(Math.max(0, Math.min(1, v)) * 255);
        }
        g.putImageData(img, 0, 0);
    };
    const pool = make(128, (g, S) => uneven(g, S, [[0, .5], [.3, .62], [.55, .5], [.8, .16], [1, 0]], .12));
    const light = make(128, (g, S) => uneven(g, S, [[0, .62], [.3, .55], [.6, .25], [.85, .05], [1, 0]], .08));
    const fleck = make(32, (g, S) => {
        const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.35, "rgba(255,255,255,.5)"); gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr; g.fillRect(0, 0, S, S);
    });
    // The label's gloom: a rounded dark shape blurred into feathered edges (stretched as a nine-slice).
    const gloom = make(96, (g, S) => {
        g.filter = "blur(9px)";
        g.fillStyle = "rgba(255,255,255,1)";
        g.beginPath();
        if (g.roundRect) g.roundRect(24, 24, S - 48, S - 48, 14); else g.rect(24, 24, S - 48, S - 48);
        g.fill();
    });
    SOFT = { pool, light, fleck, gloom };
    return SOFT;
}

const mixColour = (a, b, k) => {
    const ch = (s) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * k));
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

const sealTextures = new Map();
function sealTexture(layer, big) {
    const key = layer + (big ? 1 : 0);
    let t = sealTextures.get(key);
    if (!t || t.baseTexture?.destroyed) {
        t = PIXI.Texture.from(sealArt(layer, big, "#ffffff"));
        t.baseTexture.mipmap = PIXI.MIPMAP_MODES.ON;
        sealTextures.set(key, t);
    }
    return t;
}
/**
 * The star seal, the same one Nova's powers use: rim, star signs and a seven-pointed star, each turning at its own
 * pace, with two comets chasing round the rim. `size` is its diameter in map pixels.
 *   update(seconds, colour, strength, px)
 */
export function createSeal(size, { big = false, heart = .5 } = {}) {
    const seal = new PIXI.Container(), T = softTextures();
    const layers = [["rim", .12, 1], ["runes", -.2, .75], ["heart", .09, heart]].filter((l) => l[2] > 0).map(([name, speed, a]) => {
        const s = new PIXI.Sprite(sealTexture(name, big));
        s.anchor.set(.5); s.width = s.height = size; s.blendMode = PIXI.BLEND_MODES.ADD;
        seal.addChild(s);
        return { s, name, speed, a };
    });
    const comets = [];
    for (let k = 0; k < 2; k++) for (let i = 0; i < 9; i++) {
        const f = new PIXI.Sprite(T.fleck);
        f.anchor.set(.5); f.blendMode = PIXI.BLEND_MODES.ADD;
        seal.addChild(f); comets.push({ f, k, i });
    }
    seal.eventMode = "none";
    seal.update = (t, colour, strength, px = 1) => {
        const pale = mixColour(colour, 0xfff4dc, .3), second = mixColour(colour, 0xb98cff, .65);
        for (const { s, name, speed, a } of layers) { s.rotation = t * speed; s.tint = name === "heart" ? second : pale; s.alpha = a * strength; }
        const R = size / 2 * .97, lap = big ? .5 : 1.1;
        for (const { f, k, i } of comets) {
            const a = t * lap + k * Math.PI - i * (big ? .022 : .075), q = 1 - i / 9;
            f.position.set(Math.cos(a) * R, Math.sin(a) * R);
            f.width = f.height = Math.max(3 * px, Math.min(16 * px, size * .07)) * (.35 + .65 * q) * (i ? 1 : 1.5);
            f.tint = i < 2 ? 0xffffff : second;
            f.alpha = q * q * strength;
        }
    };
    return seal;
}

/** A lit bracket on each corner of the footprint, a lit bead at its elbow. Constant width on screen. */
function drawBrackets(g, w, h, px, color, alpha = 1) {
    g.clear();
    const t = Math.min(24 * px, Math.min(w, h) * .24), o = 3 * px, b = 3 * px;
    for (const [cx, cy, sx, sy] of [[-o, -o, 1, 1], [w + o, -o, -1, 1], [w + o, h + o, -1, -1], [-o, h + o, 1, -1]]) {
        const arm = () => { g.moveTo(cx + sx * t, cy); g.quadraticCurveTo(cx + sx * t * .3, cy, cx, cy); g.quadraticCurveTo(cx, cy + sy * t * .3, cx, cy + sy * t); };
        g.lineStyle({ width: 10 * px, color, alpha: .17 * alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); arm();
        g.lineStyle({ width: 5 * px, color: VOID, alpha: .5 * alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); arm();
        g.lineStyle({ width: 2.2 * px, color, alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); arm();
        g.lineStyle(0);
        g.beginFill(VOID, .7 * alpha); g.drawPolygon([cx, cy - b * 1.6, cx + b * 1.6, cy, cx, cy + b * 1.6, cx - b * 1.6, cy]); g.endFill();
        g.beginFill(mixColour(color, 0xfff4dc, .55), alpha); g.drawPolygon([cx, cy - b, cx + b, cy, cx, cy + b, cx - b, cy]); g.endFill();
    }
}

/**
 * The footprint that follows the pointer. Returns a PIXI.Container the flow positions (top-left of the
 * snapped square, as before), adds to canvas.tokens and destroys.
 *   width, height  the summon's footprint in canvas pixels (omit both and pass `circle` for a pure zone)
 *   circle         { x, y, r } in the ghost's own coordinates: a zone drawn as a thin ring
 *   summon         which ability is placed (a key of PLACEMENT_ART): its one painted look, never the rolled one
 *   art            an image instead, for the one thing that has a look of its own already (Reanimate Foe's corpse)
 *   tone           "gold" (default), "violet" (the Nightmare) or "blood": the colour of the light
 *   name           the summon's name, for the label (attachGhostHUD)
 * The painted token stands there as an apparition, at the size and place it will have: a little see-through and
 * moonlit, its edge lit, its foot lost in slow violet mist over gathered dark, a few motes rising, and a gold
 * bracket on each corner of the square that is meant. It glides between squares and settles on each, and blooms
 * briefly when a click there is accepted. `ghost.setFar(true)` drains it of colour and light
 * (attachGhostHUD calls it).
 */
export function createPlacementGhost({ width = null, height = null, circle = null, summon = null, art = null, tone = "gold", name = null } = {}) {
    const grid = canvas.grid?.size || 100;
    const square = width !== null || height !== null || !circle;
    const w = width ?? height ?? grid, h = height ?? width ?? grid;
    const warm = TONES[tone] ?? TONES.gold;
    const span = Math.max(w, h);

    const ghost = new PIXI.Container();
    const body = new PIXI.Container();          // what is seen: glides after the snapped position, settles
    body.pivot.set(w / 2, h / 2);
    body.position.set(w / 2, h / 2);
    ghost.addChild(body);
    ghost.body = body;
    ghost.summonName = typeof name === "string" && name ? name : null;
    ghost.tone = warm;
    ghost.zIndex = 1000;
    ghost.position.set(-100000, -100000); // off the map until the pointer first moves
    ghost.eventMode = "none";
    ghost.interactiveChildren = false;

    const src = placementArt(summon) ?? art;
    let shadow = null, light = null, marks = null, seal = null, figure = null, artAt = 0;
    const mist = [], motes = [];
    if (square) {
        const T = softTextures();
        shadow = new PIXI.Sprite(T.pool);
        shadow.anchor.set(.5); shadow.position.set(w / 2, h / 2 + span * .04);
        shadow.width = w * 2; shadow.height = h * 2;
        shadow.tint = VOID;
        light = new PIXI.Sprite(T.light);
        light.anchor.set(.5); light.position.set(w / 2, h / 2);
        light.blendMode = PIXI.BLEND_MODES.ADD;
        figure = new PIXI.Container();
        seal = createSeal(Math.min(w, h) * 1.42, { heart: src ? .35 : .7, big: Math.min(w, h) >= grid * 2.5 });
        seal.position.set(w / 2, h / 2);
        body.addChild(shadow, light, seal, figure);
        // The mist at its feet: soft uneven lobes sliding past each other.
        for (const [x, y, sw, sh, v, ph] of [[.34, .95, .8, .26, .37, 0], [.66, .96, .8, .24, -.31, 2.1], [.5, 1, 1.1, .24, .23, 4.2]]) {
            const m = new PIXI.Sprite(T.light);
            m.anchor.set(.5); m.width = w * sw; m.height = h * sh;
            mist.push({ m, x, y, v, ph });
            body.addChild(m);
        }
        const rnd = (i) => { const r = Math.sin(i * 91.7 + 3.1) * 4375.5; return r - Math.floor(r); };
        for (let i = 0; i < 5; i++) {
            const f = new PIXI.Sprite(T.fleck);
            f.anchor.set(.5);
            f.blendMode = PIXI.BLEND_MODES.ADD;
            motes.push({ f, x: .1 + .8 * rnd(i), ph: i / 5 + rnd(i + 9) * .1, dur: 4.5 + 2 * rnd(i + 20), sway: rnd(i + 30) * 6.28 });
            body.addChild(f);
        }
        marks = new PIXI.Graphics();
        body.addChild(marks);
    }
    const ring = new PIXI.Graphics(), ringFar = new PIXI.Graphics();
    let area = null;
    if (circle) {
        ringFar.alpha = 0; body.addChildAt(ring, 0); body.addChildAt(ringFar, 1);
        area = createSeal(circle.r * 1.94, { big: true, heart: square ? 0 : .5 });
        area.position.set(circle.x, circle.y);
        body.addChildAt(area, 1);
    }

    if (src && square) apparition(src).then((A) => {
        if (!A || ghost.destroyed) return;
        const put = (tex) => {
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(.5);
            sp.position.set(w / 2, h / 2);
            sp.scale.set(Math.min(w, h) * (placementArt(summon) ? PAINTED_SCALE : 1) / tex.width);
            figure.addChild(sp);
            return sp;
        };
        figure.glow = put(A.glow); figure.glow.blendMode = PIXI.BLEND_MODES.ADD;
        figure.warm = put(A.warm); figure.cold = put(A.cold);
        artAt = now();
    }).catch(() => {});

    const floor = floorWorks() ? floorName("place") : null;
    ghost.floor = floor;
    if (floor) for (const o of [shadow, light, seal, marks, area, ring, ringFar, ...mist.map((q) => q.m), ...motes.map((q) => q.f)]) if (o) o.renderable = false;
    let leaving = false;
    const lay = () => {
        if (leaving || ghost.x < -50000) return;
        const x = ghost.x + body.x - w / 2, y = ghost.y + body.y - h / 2, colour = isFar ? "bad" : FLOOR_TONES[tone] ?? "grave";
        layFloor(floor, { shapes: [
            ...(circle ? [{ kind: "circle", x: x + circle.x, y: y + circle.y, r: circle.r, colour }] : []),
            ...(square ? [{ kind: "tile", x: x + w / 2, y: y + h / 2, w, h, state: "chosen", colour }] : [])
        ] });
    };

    let isFar = false, mix = 0, mixFrom = 0, mixAt = 0;
    ghost.setFar = (v) => {
        v = !!v;
        if (v === isFar) return;
        isFar = v; mixFrom = mix; mixAt = now();
    };
    ghost.isFar = () => isFar;
    const drawRing = (px) => {
        ring.clear(); ringFar.clear();
        drawRound(ring, circle, px, LOOK.gold, false);
        drawRound(ringFar, circle, px, LOOK.wine, true);
        if (!square) drawCross(ringFar, circle.x, circle.y, px);
    };
    const drawMarks = () => { if (marks) drawBrackets(marks, w, h, px, mixColour(warm, COLD, mix), 1 - .45 * mix); };
    let lastX = null, lastY = null, offX = 0, offY = 0, lastT = 0, px = 1, settleAt = 0, kick = 0;
    let shownMix = -1;

    // A short confirm pulse where a click is accepted (left button, in range): a soft bloom of the light that
    // opens and fades into the summon's own start. Lives on its own, so the ghost can go at once.
    const pulse = () => {
        if (!square || !motion() || ghost.destroyed || ghost.x < -50000 || isFar) return;
        const T = softTextures(), parent = canvas.tokens ?? ghost.parent;
        if (!parent) return;
        const fx = new PIXI.Container();
        fx.position.set(ghost.x + w / 2, ghost.y + h / 2);
        fx.zIndex = 1001;
        fx.eventMode = "none";
        const bloom = new PIXI.Sprite(T.light), hot = new PIXI.Sprite(T.light), dark = new PIXI.Sprite(T.pool);
        for (const s of [dark, bloom, hot]) { s.anchor.set(.5); fx.addChild(s); }
        bloom.blendMode = hot.blendMode = PIXI.BLEND_MODES.ADD;
        bloom.tint = warm; hot.tint = 0xfff4dc; dark.tint = LOOK.ink;
        parent.addChild(fx);
        const t0 = now(), ticker = canvas.app?.ticker;
        const step = () => {
            const k = (now() - t0) / 560;
            if (k >= 1 || fx.destroyed) { ticker?.remove(step); if (!fx.destroyed) fx.destroy({ children: true }); return; }
            const e = ease(k), fade = Math.pow(1 - k, 1.6);
            bloom.width = w * (1.3 + 1.5 * e); bloom.height = h * (1.3 + 1.5 * e); bloom.alpha = .5 * fade;
            hot.width = w * (.7 + .5 * e); hot.height = h * (.7 + .5 * e); hot.alpha = .32 * Math.pow(1 - k, 2.4);
            dark.width = w * (2 + 1.2 * e); dark.height = h * (2 + 1.2 * e); dark.alpha = .3 * fade;
        };
        ticker?.add(step);
        step();
        kick = now();
    };
    const onDown = (ev) => { if ((ev?.data?.button ?? ev?.button ?? 0) === 0) pulse(); };
    canvas.stage?.on?.("pointerdown", onDown);

    // Glide: when the flow moves the ghost to a new square, what is seen eases after it (about 70 ms) and
    // settles there.
    enliven(ghost, (t, zoom, changed) => {
        px = 1 / zoom;
        if (changed && circle) drawRing(px);
        if (changed) drawMarks();
        const dt = lastT ? Math.min(.05, (t - lastT) / 1000) : 0;
        lastT = t;
        if (ghost.x > -50000) {
            if (lastX !== null && (ghost.x !== lastX || ghost.y !== lastY)) {
                if (motion()) { offX += lastX - ghost.x; offY += lastY - ghost.y; }
                settleAt = t;
            } else if (lastX === null) settleAt = t;
            lastX = ghost.x; lastY = ghost.y;
        }
        const k = Math.exp(-dt / .045);
        offX *= k; offY *= k;
        if (Math.abs(offX) < .05) offX = 0;
        if (Math.abs(offY) < .05) offY = 0;
        const m = motion();
        const settle = m && settleAt ? 1 - ease((t - settleAt) / 260) : 0;
        const confirm = m && kick ? 1 - ease((t - kick) / 300) : 0;
        body.position.set(w / 2 + offX, h / 2 + offY);
        body.scale.set(1 - .03 * confirm);

        const target = isFar ? 1 : 0;
        if (mix !== target) mix = m ? mixFrom + (target - mixFrom) * ease((t - mixAt) / (LOOK.fadeMs * 1.6)) : target;
        const secs = m ? t / 1000 : 0, born = m && settleAt ? ease((t - settleAt) / 320) : 1;
        if (floor) lay();
        if (circle) { ring.alpha = 1 - mix; ringFar.alpha = mix; area.update(secs, mixColour(square ? warm : LOOK.gold, COLD, mix), .8 - .5 * mix, px); }
        if (!square) return;
        seal.update(secs * 2.2, mixColour(warm, COLD, mix), (.95 - .6 * mix) * (.6 + .4 * born), px);
        seal.scale.set(1.1 - .1 * born + .12 * confirm);
        // A slow, uneven breath (about 4 s), never a pulse.
        const s = m ? t / 1000 : 0, b = m ? Math.sin(s * 1.55) * .6 + Math.sin(s * .71 + 1.1) * .4 : 0;
        const c = mixColour(warm, COLD, mix);
        if (mix !== shownMix) {
            shownMix = mix;
            light.tint = c;
            for (const { f } of motes) f.tint = mixColour(c, 0xfff4dc, .35 * (1 - mix));
            for (const { m: v } of mist) v.tint = mixColour(VAPOUR, 0x5d5470, mix);
            drawMarks();
        }
        const lift = .15 * settle + .3 * confirm;
        shadow.alpha = .95 - .35 * mix;
        light.alpha = (.5 - .4 * mix) * (1 + .08 * b + lift);
        light.width = w * 1.95; light.height = h * 1.95;
        if (figure.warm) {
            const a = m ? ease((t - artAt) / 220) : 1;
            figure.glow.tint = c;
            figure.glow.alpha = a * (.85 - .7 * mix) * (1 + .14 * b + lift);
            figure.warm.alpha = a * (.9 - .06 * b * (1 - mix)) * (1 - mix);
            figure.cold.alpha = a * .5 * mix;
        }
        for (const { m: v, x, y, v: sp, ph } of mist) {
            v.position.set(w * (x + .07 * Math.sin(s * sp + ph)), h * (y + .012 * Math.sin(s * sp * 1.7 + ph)));
            v.alpha = (.5 - .2 * mix) * (1 + .25 * Math.sin(s * .6 + ph * 1.7));
        }
        for (const { f, x, ph, dur, sway } of motes) {
            const k = (s / dur + ph) % 1, z = Math.max(5 * px, Math.min(w, h) * .05);
            f.position.set(w * (x + .035 * Math.sin(s * .9 + sway)), h * (1.02 - .95 * k));
            f.width = f.height = z;
            f.alpha = m ? .85 * (1 - mix) * Math.sin(Math.PI * k) ** 1.4 : 0;
        }
    }, { waitForMove: true });
    const soft = ghost.destroy;
    ghost.destroy = (...a) => { canvas.stage?.off?.("pointerdown", onDown); leaving = true; if (floor) { clearFloor(floor); clearFloor(floor + "via"); } return soft(...a); };
    return ghost;
}

/** The apparition of a token image, drawn once and kept: `warm` (moonlit, its foot dissolving), `cold`
 *  (out of range: drained) and `glow` (its soft outline, white, tinted by the light). */
const APPARITIONS = new Map();
function apparition(src) {
    if (typeof src !== "string" || !/\.(webp|png|jpe?g|avif|svg)(\?.*)?$/i.test(src)) return Promise.resolve(null);
    const had = APPARITIONS.get(src);
    if (had) return had.then((A) => (A && !A.warm.baseTexture?.destroyed ? A : (APPARITIONS.delete(src), apparition(src))));
    const made = (async () => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = src;
        await img.decode();
        const S = 512, k = S / Math.max(img.naturalWidth || S, img.naturalHeight || S);
        const iw = (img.naturalWidth || S) * k, ih = (img.naturalHeight || S) * k;
        const make = (paint) => {
            const el = document.createElement("canvas");
            el.width = el.height = S;
            paint(el.getContext("2d"));
            return PIXI.Texture.from(el);
        };
        const draw = (g) => g.drawImage(img, (S - iw) / 2, (S - ih) / 2, iw, ih);
        const wash = (g, filter, colour, foot) => {
            g.filter = filter; draw(g); g.filter = "none";
            g.globalCompositeOperation = "source-atop";
            g.fillStyle = colour; g.fillRect(0, 0, S, S);
            // The painted frame's foot lies at about 5/6 of the image: it thins into the mist there.
            g.globalCompositeOperation = "destination-in";
            const gr = g.createLinearGradient(0, S * .6, 0, S * .86);
            gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, `rgba(0,0,0,${foot})`);
            g.fillStyle = gr; g.fillRect(0, 0, S, S);
        };
        const warm = make((g) => wash(g, "brightness(1.12) saturate(1.2)", "rgba(150,110,235,.09)", .42));
        const cold = make((g) => wash(g, "grayscale(.85) brightness(.75)", "rgba(96,70,104,.4)", .35));
        const glow = make((g) => {
            for (const [blur, a] of [[16, .55], [6, .5]]) { g.filter = `blur(${blur}px)`; g.globalAlpha = a; draw(g); }
            g.filter = "none"; g.globalAlpha = 1;
            g.globalCompositeOperation = "source-in"; g.fillStyle = "#fff"; g.fillRect(0, 0, S, S);
            // Only outside the figure, so it lights the edge and never washes over the painting.
            g.globalCompositeOperation = "destination-out"; g.globalAlpha = .8; draw(g);
        });
        for (const t of [warm, cold, glow]) t.baseTexture.mipmap = PIXI.MIPMAP_MODES.ON;
        return { warm, cold, glow };
    })().catch(() => { APPARITIONS.delete(src); return null; });
    APPARITIONS.set(src, made);
    return made;
}

const SANS = "Signika, 'Segoe UI', system-ui, sans-serif", SERIF = "'Cormorant Garamond', Cormorant, 'Iowan Old Style', Georgia, serif";

/**
 * Make what the first placement needs while nothing is going on, piece by piece, so it opens without a hitch:
 * the soft textures, the thrall's painted apparition and the measures of the label's letters.
 */
export function warmPlacement(summons = Object.keys(PLACEMENT_ART)) {
    const jobs = [
        () => softTextures(), () => { discTexture(); gleamTexture(); },
        ...summons.map((s) => () => apparition(placementArt(s))),
        ...[{ fontFamily: SERIF, fontSize: 18, fontWeight: "700", fontVariant: "small-caps" }, { fontFamily: SANS, fontSize: 11.5, fontStyle: "italic" }, { fontFamily: SANS, fontSize: 15, fontWeight: "700" }, { fontFamily: SANS, fontSize: 13.5 }]
            .map((o) => () => PIXI.TextMetrics.measureFont(new PIXI.TextStyle(o).toFontString())),
        () => drawUnseen((box) => {
            // The running light and the opening field use two more programs of the graphics card: have them compiled.
            const rope = new PIXI.SimpleRope(gleamTexture(), [new PIXI.Point(2, 2), new PIXI.Point(20, 20)]);
            const field = new PIXI.Sprite(softTextures().light), mask = new PIXI.Sprite(discTexture()), g = new PIXI.Graphics();
            field.mask = mask;
            drawBrackets(g, 24, 24, 1, TONES.gold);
            box.addChild(field, mask, rope, g);
        })
    ];
    whenIdle(jobs);
}

/* ------------------------------------------------------------------ label */

/**
 * Attach the small label to a placement ghost and return the function the flow calls with the snapped
 * top-left on every pointer move. By default it measures exactly as before: the larger of the horizontal
 * and the vertical distance between the necromancer's centre and the footprint's centre, in feet; pass
 * `measure(x, y)` (feet to a footprint at that top-left) for another rule, or `shape` (a casterRange /
 * rangeShape of system/pf2e-range.js): then its own rule, its final range (a modifier may lengthen it) and
 * its source. When the source is not her (Reach of the Dead: a thrall) the label says "from <name>", a faint
 * thread of light runs from that source to the spot, and a little of the spot's light lies under the source.
 *   getCountText  e.g. () => "2 of 3" (optional)
 * The label is a small plate of deep void purple with a gold hairline under the footprint (never over it): the
 * summon's name (with the count and "Huge 3×3" for bigger footprints) and "35 / 60 ft". Out of range it turns a
 * muted cool tone, "65 / 60 ft · too far", and the ghost goes cold. Same size on screen at any zoom.
 */
export function attachGhostHUD(ghost, { width = canvas.grid.size, height = canvas.grid.size, necroCenter = null, maxRange = null, getCountText = null, measure = null, shape = null } = {}) {
    const grid = canvas.grid?.size || 100;
    const cols = Math.round(width / grid), rows = Math.round(height / grid);
    const sizeStr = Math.max(cols, rows) >= 2 ? `${SIZE_NAMES[Math.max(cols, rows)] ?? ""} ${cols}×${rows}`.trim() : "";
    const res = Math.max(2, Math.ceil(globalThis.devicePixelRatio || 1));
    if (shape) { measure = shape.feetTo; if (Number.isFinite(shape.feet)) maxRange = shape.feet; }
    const warm = ghost.tone ?? TONES.gold;

    const pill = new PIXI.Container();
    const gloom = new PIXI.NineSlicePlane(softTextures().gloom, 34, 34, 34, 34);
    gloom.tint = VOID;
    const plate = new PIXI.Graphics();
    const textStyle = (o) => ({ fontFamily: SANS, fontSize: 13.5, fill: LOOK.ivory, letterSpacing: .3, stroke: LOOK.ink, strokeThickness: 2.2, lineJoin: "round", ...o });
    const title = new PIXI.Text("", textStyle({
        fontFamily: SERIF,
        fontSize: 18, fontWeight: "700", fontVariant: "small-caps", fill: 0xf6d27c, letterSpacing: 1, strokeThickness: 2
    }));
    const pre = new PIXI.Text("", textStyle({ fontSize: 11.5, fill: 0xbfb8cc, fontStyle: "italic", letterSpacing: .2 }));
    const num = new PIXI.Text("", textStyle({ fontSize: 15, fontWeight: "700", fill: 0xfff0cf, letterSpacing: .4 }));
    const rest = new PIXI.Text("", textStyle({ fill: 0xc4bdd0 }));
    const rule = new PIXI.Graphics();
    for (const t of [title, pre, num, rest]) { t.resolution = res; t.anchor.set(0, 0); }
    pill.addChild(gloom, plate, rule, title, pre, num, rest);
    pill.visible = false;
    (ghost.body ?? ghost).addChild(pill);
    const name = ghost.summonName || "";

    let shown = null;
    const write = (head, from, n, tail, far) => {
        const key = `${far ? 1 : 0}|${head}|${from}|${n}|${tail}`;
        if (key === shown) return;
        shown = key;
        pill.visible = !!(head || n || tail);
        if (!pill.visible) return;
        title.text = head; pre.text = from; num.text = n; rest.text = tail;
        title.visible = !!head; pre.visible = !!from;
        title.style.fill = far ? COOL_TEXT : 0xf6d27c;
        pre.style.fill = far ? COOL_TEXT : 0xbfb8cc;
        num.style.fill = far ? COOL_TEXT : 0xf8ead0;
        rest.style.fill = far ? COOL_TEXT : 0xc4bdd0;
        const line2 = (from ? pre.width : 0) + num.width + rest.width, wTxt = Math.max(head ? title.width : 0, line2);
        const padX = 18, padY = 8, gap = head && line2 ? 4 : 0;
        const h2 = Math.max(num.height, rest.height, from ? pre.height : 0);
        const hTxt = (head ? title.height + gap : 0) + (line2 ? h2 : 0);
        const W = Math.ceil(wTxt + padX * 2), H = Math.ceil(hTxt + padY * 2);
        // The gloom is wider than the text box by its feather, so the words sit in its dark middle.
        gloom.width = W + 38; gloom.height = H + 30;
        gloom.position.set(-gloom.width / 2, -15);
        gloom.alpha = .6;
        const edge = far ? COLD : mixColour(warm, LOOK.gold, .35);
        plate.clear(); plate.renderable = rule.renderable = !ghost.floor;   // on the floor's own light a few words need no plate
        const round = Math.min(H / 2, 16), second = far ? COLD : mixColour(warm, 0xb98cff, .7);
        if (!far) for (const [wd, a] of [[9, .07], [5, .12]]) { plate.lineStyle(wd, second, a); plate.drawRoundedRect(-W / 2, 0, W, H, round); }
        plate.lineStyle(0);
        plate.beginFill(0x0d0820, .95); plate.drawRoundedRect(-W / 2, 0, W, H, round); plate.endFill();
        // the glass catches the light at the top, and a few stars show through it
        plate.beginFill(second, far ? .06 : .16); plate.drawRoundedRect(-W / 2 + 2, 2, W - 4, H * .46, round - 2); plate.endFill();
        for (let i = 0; i < 9; i++) { const q = (n) => { const v = Math.sin(i * 57.3 + n) * 4375.5; return v - Math.floor(v); }; plate.beginFill(0xffffff, .25 + .4 * q(3)); plate.drawCircle(-W / 2 + 10 + (W - 20) * q(1), 5 + (H - 10) * q(2), .5 + .5 * q(4)); plate.endFill(); }
        plate.lineStyle(1.5, edge, far ? .5 : 1); plate.drawRoundedRect(-W / 2, 0, W, H, round);
        plate.lineStyle(.8, 0xffffff, far ? .08 : .16); plate.drawRoundedRect(-W / 2 + 2.5, 2.5, W - 5, H - 5, round - 2.5);
        plate.lineStyle(0);
        for (const x of [-W / 2, W / 2]) { plate.beginFill(far ? COLD : mixColour(edge, 0xfff4dc, .6)); plate.drawPolygon([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => { const a = i * Math.PI / 4, q = i & 1 ? 1.7 : 7; return [x + Math.cos(a) * q, H / 2 + Math.sin(a) * q]; })); plate.endFill(); }
        let y = padY - 1;
        rule.clear();
        if (head) {
            title.position.set(-title.width / 2, y); y += title.height + gap;
            if (line2) {
                // A hair of gold between the name and the distance, fading at both ends.
                const half = Math.min(wTxt, Math.max(title.width, line2)) * .42, ry = y - gap / 2 - 1;
                for (let i = 0; i < 12; i++) {
                    const u0 = i / 12, u1 = (i + 1) / 12, k = Math.sin(Math.PI * (u0 + u1) / 2);
                    rule.lineStyle(.8, far ? COOL_TEXT : 0xe9c987, .38 * k);
                    rule.moveTo(-half + 2 * half * u0, ry); rule.lineTo(-half + 2 * half * u1, ry);
                }
            }
        }
        let x = -line2 / 2;
        if (from) { pre.position.set(x, y + (h2 - pre.height) / 2); x += pre.width; }
        num.position.set(x, y + (h2 - num.height) / 2); x += num.width;
        rest.position.set(x, y + (h2 - rest.height) / 2);
    };

    // Reach of the Dead (or any source that is not her): a thread of light from the source to the spot, and a
    // little of the spot's light under the source.
    const viaSource = !!(shape?.via);
    let link = null, under = null;
    if (viaSource && !ghost.floor) {
        link = new PIXI.Graphics();
        link.blendMode = PIXI.BLEND_MODES.ADD;
        link.zIndex = 999;
        link.eventMode = "none";
        under = new PIXI.Sprite(softTextures().light);
        under.anchor.set(.5);
        under.blendMode = PIXI.BLEND_MODES.ADD;
        under.tint = warm;
        under.alpha = 0;
        under.zIndex = 997;
        under.eventMode = "none";
        canvas.tokens.addChild(under, link);
    }
    let linkFrom = null, linkTo = null, linkFar = false;
    const drawLink = (zoom) => {
        if (!link || link.destroyed) return;
        link.clear();
        if (!linkFrom || !linkTo) { under.alpha = 0; return; }
        const px = 1 / zoom;
        const [ax, ay] = linkFrom, [bx, by] = linkTo;
        const len = Math.hypot(bx - ax, by - ay);
        if (len < grid * .6) return;
        // A gentle bow, the same way for the same pair, so the thread hangs rather than shoots.
        const nx = -(by - ay) / len, ny = (bx - ax) / len, bow = Math.min(len * .12, grid * 1.4);
        const cx = (ax + bx) / 2 + nx * bow, cy = (ay + by) / 2 + ny * bow;
        const col = linkFar ? COLD : mixColour(warm, 0xfff4dc, .2), A = linkFar ? .16 : .34;
        const n = Math.max(12, Math.min(80, Math.round(len / (grid * .25))));
        const q = (u) => [(1 - u) * (1 - u) * ax + 2 * (1 - u) * u * cx + u * u * bx, (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * cy + u * u * by];
        for (const [wd, k] of [[9, .16], [4, .3], [1.6, 1.5]]) {
            let [x0, y0] = q(0);
            for (let i = 1; i <= n; i++) {
                const u = i / n, [x, y] = q(u);
                // Leaves the source softly and fades before the spot (the spot has its own light).
                const taper = Math.min(1, u / .12) * Math.min(1, (1 - u) / .2);
                link.lineStyle(wd * px, col, A * k * taper);
                link.moveTo(x0, y0); link.lineTo(x, y);
                x0 = x; y0 = y;
            }
        }
        under.position.set(ax, ay);
        under.alpha = linkFar ? .1 : .26;
    };

    // Under the footprint, centred, clear of the light's edge; the same size on screen at any zoom.
    let zoomNow = 1;
    const place = (zoom) => { pill.scale.set(1 / zoom); pill.position.set(width / 2, height + 12 / zoom + Math.min(width, height) * .04); drawLink(zoom); };
    if (typeof ghost.setFar === "function") {
        const ticker = canvas.app?.ticker;
        let zoom = 0;
        const follow = () => {
            if (ghost.destroyed || pill.destroyed) {
                ticker?.remove(follow);
                if (link && !link.destroyed) link.destroy();
                if (under && !under.destroyed) under.destroy();
                if (ghost.floor) clearFloor(ghost.floor + "via");
                return;
            }
            const z = zoomOf(ghost);
            if (z !== zoom) place(zoomNow = zoom = z);
            if (under && !under.destroyed && linkFrom) under.width = under.height = grid * 1.5 * (1 + .03 * Math.sin(now() / 640));
        };
        ticker?.add(follow);
        follow();
    } else {
        // A ghost not made by createPlacementGhost: keep the old contract (destroy takes the label too).
        place(zoomOf(ghost));
        const origDestroy = ghost.destroy.bind(ghost);
        ghost.destroy = (opts) => { link?.destroy(); under?.destroy(); return origDestroy(opts ?? { children: true }); };
    }

    return (snappedX, snappedY) => {
        let dist = 0;
        let inRange = true;
        if (shape && maxRange) {
            dist = Math.round(shape.feetTo(snappedX, snappedY));
            inRange = shape.allows(snappedX, snappedY);
        } else if (measure && maxRange) {
            dist = Math.round(measure(snappedX, snappedY));
            inRange = dist <= maxRange;
        } else if (necroCenter && maxRange && canvas.scene) {
            const targetCenter = { x: snappedX + (width * 0.5), y: snappedY + (height * 0.5) };
            const dx = Math.abs(necroCenter.x - targetCenter.x);
            const dy = Math.abs(necroCenter.y - targetCenter.y);
            dist = Math.round((Math.max(dx, dy) / canvas.grid.size) * (canvas.scene.grid.distance || 5));
            inRange = dist <= maxRange;
        }
        ghost.setFar?.(!inRange);
        const countStr = getCountText ? getCountText() : "";
        const head = [name, countStr, sizeStr].filter(Boolean).join(" · ");
        let from = "";
        if (viaSource) {
            const src = shape.sourceFor?.(snappedX, snappedY) ?? shape;
            const d = src.doc;
            from = d?.name ? `from ${d.name} · ` : "";
            linkFrom = src.centre ? [src.centre.x, src.centre.y] : null;
            linkTo = [snappedX + width / 2, snappedY + height / 2];
            linkFar = !inRange;
            drawLink(zoomNow);
            if (ghost.floor && linkFrom) layFloor(ghost.floor + "via", { shapes: [{ kind: "vein", x: linkFrom[0], y: linkFrom[1], x2: linkTo[0], y2: linkTo[1], colour: inRange ? "grave" : "bad" }] });
        }
        const measured = (necroCenter || measure || shape) && maxRange;
        if (ghost.floor) return write("", "", measured ? (inRange ? `${dist} ft` : `${dist} / ${maxRange} ft`) : "", countStr ? (measured ? " · " : "") + countStr : "", measured && !inRange);
        if (!measured) return write(head, "", "", "", false);
        write(head, from, `${dist}`, inRange ? ` / ${maxRange} ft` : ` / ${maxRange} ft · too far`, !inRange);
    };
}

/* ------------------------------------------------------------------ range line */

/** A soft texture of the in-range area (the union of `contours`), for the faint field inside the line. */
function rangeFieldTexture(contours, grid) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of contours) for (let k = 0; k < c.N; k++) {
        const a = (k / c.N) * Math.PI * 2, x = c.cx + Math.cos(a) * c.R[k], y = c.cy + Math.sin(a) * c.R[k];
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    const pad = .6;
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const k = Math.max(4, Math.min(16, 900 / Math.max(x1 - x0, y1 - y0)));   // texels per square
    const W = Math.ceil((x1 - x0) * k), H = Math.ceil((y1 - y0) * k);
    const mk = () => { const el = document.createElement("canvas"); el.width = W; el.height = H; return el; };
    const read = { willReadFrequently: true };   // kept off the graphics card: both are read back
    const A = mk(), ga = A.getContext("2d", read);
    ga.fillStyle = "#fff";
    for (const c of contours) {
        ga.beginPath();
        for (let j = 0; j < c.N; j++) {
            const a = (j / c.N) * Math.PI * 2, x = (c.cx + Math.cos(a) * c.R[j] - x0) * k, y = (c.cy + Math.sin(a) * c.R[j] - y0) * k;
            if (j) ga.lineTo(x, y); else ga.moveTo(x, y);
        }
        ga.closePath();
        ga.fill();
    }
    // How deep inside: the union blurred; near the edge it is about half, deep inside whole.
    const B = mk(), gb = B.getContext("2d", read);
    gb.filter = `blur(${Math.max(2, k * .55)}px)`;
    gb.drawImage(A, 0, 0);
    const a = ga.getImageData(0, 0, W, H), b = gb.getImageData(0, 0, W, H);
    const out = ga.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
        const inside = a.data[i * 4 + 3] / 255, deep = b.data[i * 4 + 3] / 255;
        const rim = Math.max(0, Math.min(1, (1 - deep) * 2.2));
        const v = inside * (.34 + .66 * rim * rim);
        out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = 255;
        out.data[i * 4 + 3] = Math.round(v * 255);
    }
    // A last soft pass so the field's own edge is feathered, a hair inside the line.
    const C = mk(), gc = C.getContext("2d");
    ga.putImageData(out, 0, 0);
    gc.filter = `blur(${Math.max(1, k * .14)}px)`;
    gc.drawImage(A, 0, 0);
    return { texture: PIXI.Texture.from(C), x: x0 * grid, y: y0 * grid, scale: grid / k, cx: (x0 + x1) / 2 * grid, cy: (y0 + y1) / 2 * grid, reach: Math.hypot(x1 - x0, y1 - y0) / 2 * grid };
}

/** One gleam of the light that runs along the range thread: brightest just behind its head, soft on both sides. */
let GLEAM = null;
const GLEAM_PX = 9;        // how wide it is drawn on screen
function gleamTexture() {
    if (GLEAM && !GLEAM.baseTexture?.destroyed) return GLEAM;
    const W = 64, H = 16, el = document.createElement("canvas");
    el.width = W; el.height = H;
    const g = el.getContext("2d"), img = g.createImageData(W, H);
    const band = (d, half) => Math.max(0, Math.min(1, half - d + .5));   // a stroke with a soft edge, in screen pixels
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
        const u = (x + .5) / W, d = Math.abs((y + .5) / H - .5) * GLEAM_PX, o = (y * W + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
        img.data[o + 3] = Math.round(255 * Math.sin(Math.PI * u) * u * (.32 * band(d, 1.3) + .07 * band(d, 3.5)));
    }
    g.putImageData(img, 0, 0);
    return (GLEAM = PIXI.Texture.from(el));
}

/** A disc of soft light, solid in the middle: the creeping edge of the range field as it opens. */
let DISC = null;
function discTexture() {
    if (DISC && !DISC.baseTexture?.destroyed) return DISC;
    const el = document.createElement("canvas");
    el.width = el.height = 128;
    const g = el.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.72, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (DISC = PIXI.Texture.from(el));
}

/**
 * Draw the range around the necromancer's active token: a stitched line with a very faint fade inside it.
 * Without a shape, every placement flow accepted a square when the larger of the horizontal and vertical
 * distance between her centre and the footprint's centre was within range, so the line is that square,
 * pushed out by half the footprint.
 *   options.footprint  the footprint's side in canvas pixels (default one grid square)
 *   options.shape      a PF2e range from system/pf2e-range.js (casterRange / rangeShape; every summon passes
 *                      one): the line is then a soft curve of gold thread round that shape's source(s), with
 *                      every in-range square's centre inside it and every other square's outside
 *                      (rangeContour); a circle on hex and gridless scenes. With several sources (a range
 *                      modifier) it follows the outside of them all. It redraws when shape.version changes.
 *   options.field      a very faint light over the in-range area that creeps out from the source (default on
 *                      with a shape; the Nightmare passes false, it has its own gloom)
 *   options.tone       "gold" (default) or "violet": the field's light
 * The thread: a soft glow under it, an ink shadow, short stitches of gold with a lit highlight, and now and
 * then a faint light running slowly along it.
 * Returns { necroCenter, rangeIndicator } as before; destroy the indicator to remove it.
 */
export function createRangeIndicator(actor, rangeFeet, options = {}) {
    const opts = (typeof options === "object" && options) || {};
    const shape = opts.shape || null;
    const necroTokens = actor?.getActiveTokens() || [];
    if ((!shape && necroTokens.length === 0) || !canvas.scene) return { necroCenter: null, rangeIndicator: null };

    const grid = canvas.grid.size;
    const necroCenter = necroTokens[0]?.center ?? null;
    const footprint = opts.footprint || grid;
    const half = (rangeFeet / (canvas.scene.grid.distance || 5)) * grid + footprint / 2;
    const color = effectColorNum(actor, "rangeRing", RANGE_RING_DEFAULT);
    const tone = TONES[opts.tone] ?? TONES.gold;
    const wantField = shape && opts.field !== false;

    const rangeIndicator = new PIXI.Container();
    const fade = new PIXI.Graphics(), glow = new PIXI.Graphics(), line = new PIXI.Graphics(), run = new PIXI.Container();
    glow.blendMode = PIXI.BLEND_MODES.ADD;
    rangeIndicator.addChild(fade, glow, line, run);
    rangeIndicator.position.set(shape ? 0 : necroCenter.x, shape ? 0 : necroCenter.y);
    rangeIndicator.zIndex = 998;
    rangeIndicator.eventMode = "none";

    // A PF2e range: the outline of the union of each source's smooth curve (rangeContour), as runs of points in
    // canvas pixels; a point inside another source's curve is not on the outline.
    const floor = floorWorks() ? floorName("range") : null, inFloor = () => !!floor && (!shape || rings.length > 0);
    const floorColour = color === Number.parseInt(RANGE_RING_DEFAULT.slice(1), 16) ? FLOOR_TONES[opts.tone] ?? "grave"
        : [color, mixColour(color, 0xb98cff, .5)].map((c) => [c >> 16 & 255, c >> 8 & 255, c & 255].map((v) => v / 255));
    let rings = [], leaving = false;
    /** What the floor needs to know: how far it is from each source in every direction. Too many sources: none, the line is drawn instead. */
    const measureRings = () => {
        const all = (shape.sources ?? [shape]).map((s) => rangeContour(s)), out = [];
        const point = (c, i) => { const a = i / c.N * Math.PI * 2; return [c.cx + Math.cos(a) * c.R[i], c.cy + Math.sin(a) * c.R[i]]; };
        let kept = all;
        for (const c of all) {                                    // one that lies wholly inside the others adds nothing
            const others = kept.filter((o) => o !== c);
            if (others.length && Array.from({ length: c.N }, (_, i) => point(c, i)).every((p) => others.some((o) => o.inside(...p)))) kept = others;
        }
        if (kept.length <= 6) for (const c of kept) out.push({ kind: "range", x: c.cx * grid, y: c.cy * grid, radii: Array.from(c.R, (v) => v * grid), strength: .8 });
        rings = out;
    };
    if (floor && !shape) rings = [{ kind: "range", x: necroCenter.x, y: necroCenter.y, strength: .8, radii: Array.from({ length: 360 }, (_, i) => { const a = i / 180 * Math.PI; return half / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); }) }];
    let runs = [], total = 0, field = null, mask = null, fieldBorn = 0, version = -1;
    const build = () => {
        version = shape.version ?? 0;
        if (floor) measureRings();
        for (const o of [glow, fade, line, run]) o.renderable = !inFloor();
        if (inFloor()) { if (field) field.renderable = false; return; }
        clearFloor(floor);
        if (field) field.renderable = true;
        const contours = (shape.sources ?? [shape]).map((s) => rangeContour(s));
        runs = [];
        for (const c of contours) {
            const others = contours.filter((o) => o !== c);
            const on = [];
            for (let i = 0; i < c.N; i++) {
                const a = (i / c.N) * Math.PI * 2;
                on.push(!others.some((o) => o.inside(c.cx + Math.cos(a) * c.R[i], c.cy + Math.sin(a) * c.R[i])));
            }
            const pt = (i) => { i %= c.N; const a = (i / c.N) * Math.PI * 2; return { x: (c.cx + Math.cos(a) * c.R[i]) * grid, y: (c.cy + Math.sin(a) * c.R[i]) * grid }; };
            const off = on.indexOf(false);
            if (off < 0) { const r = []; for (let j = 0; j <= c.N; j++) r.push(pt(j)); runs.push(r); continue; }
            // Start where the curve is hidden, so no run wraps past the end.
            let cur = null;
            for (let j = 1; j <= c.N; j++) {
                const i = (off + j) % c.N;
                if (on[i]) { if (!cur) runs.push(cur = []); cur.push(pt(i)); } else cur = null;
            }
        }
        // Lengths along the runs, for the stitches and the running light.
        total = 0;
        for (const r of runs) { r.len = [0]; for (let i = 1; i < r.length; i++) r.len.push(r.len[i - 1] + Math.hypot(r[i].x - r[i - 1].x, r[i].y - r[i - 1].y)); r.start = total; total += r.len[r.len.length - 1]; }
        if (wantField) {
            if (field) { field.texture.destroy(true); field.destroy(); }
            const F = rangeFieldTexture(contours, grid);
            field = new PIXI.Sprite(F.texture);
            field.position.set(F.x, F.y);
            field.scale.set(F.scale);
            field.tint = tone;
            field.blendMode = PIXI.BLEND_MODES.ADD;
            field.alpha = .13;
            rangeIndicator.addChildAt(field, 0);
            // It creeps out from the source as the line appears (a soft disc mask growing), then the mask goes.
            if (motion() && !mask) {
                mask = new PIXI.Sprite(discTexture());
                mask.anchor.set(.5);
                const o = shape.sources?.[0]?.centre ?? shape.centre;
                mask.position.set(o.x, o.y);
                mask.width = mask.height = 1;
                mask.reach = (Math.hypot(Math.max(Math.abs(F.x - o.x), Math.abs(F.x + F.texture.width * F.scale - o.x)), Math.max(Math.abs(F.y - o.y), Math.abs(F.y + F.texture.height * F.scale - o.y)))) * 2 / .72 + grid;
                rangeIndicator.addChild(mask);
                field.mask = mask;
                fieldBorn = now();
            }
        }
    };
    const pointAt = (s) => {
        for (const r of runs) {
            const L = r.len[r.len.length - 1];
            if (s < r.start || s > r.start + L) continue;
            const d = s - r.start;
            let lo = 0, hi = r.len.length - 1;
            while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.len[m] < d) lo = m; else hi = m; }
            const seg = r.len[hi] - r.len[lo] || 1, k = (d - r.len[lo]) / seg;
            return { x: r[lo].x + (r[hi].x - r[lo].x) * k, y: r[lo].y + (r[hi].y - r[lo].y) * k, r };
        }
        return null;
    };
    const path = (g) => { for (const r of runs) { g.moveTo(r[0].x, r[0].y); for (let i = 1; i < r.length; i++) g.lineTo(r[i].x, r[i].y); } };
    const drawShape = (px) => {
        fade.clear(); glow.clear(); line.clear();
        if (!wantField) {
            // No field (the Nightmare has its gloom): the old faint fade a third of a square inside the line.
            const depth = grid * 0.34, steps = Math.max(8, Math.min(32, Math.round(depth / (1.5 * px)))), w = depth / steps;
            const cs = (shape.sources ?? [shape]).map((s) => rangeContour(s));
            for (const c of cs) for (let i = 0; i < steps; i++) {
                const k = 1 - i / steps, o = (i + 0.5) * w / grid;
                fade.lineStyle(w, color, 0.085 * k * k, 0.5);
                for (let j = 0; j <= c.N; j++) {
                    const ii = j % c.N, a = (ii / c.N) * Math.PI * 2, r = (c.R[ii] - o) * grid;
                    const x = c.cx * grid + Math.cos(a) * r, y = c.cy * grid + Math.sin(a) * r;
                    if (j) fade.lineTo(x, y); else fade.moveTo(x, y);
                }
            }
        }
        // The glow under the thread, then its ink shadow.
        glow.lineStyle({ width: 16 * px, color: mixColour(color, 0xb98cff, .6), alpha: .06, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); path(glow);
        glow.lineStyle({ width: 9 * px, color, alpha: .09, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); path(glow);
        glow.lineStyle({ width: 4 * px, color, alpha: .14, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND }); path(glow);
        line.lineStyle({ width: 4 * px, color: VOID, alpha: .55, join: PIXI.LINE_JOIN.ROUND }); path(line);
        // Stitches: 9 px of gold thread, 5 px apart, with a lit highlight along the middle of each.
        const dash = 9 * px, gap = 5 * px, hi = mixColour(color, 0xfff8e6, .65);
        const stitches = [];
        for (const r of runs) {
            const L = r.len[r.len.length - 1], n = Math.max(1, Math.round(L / (dash + gap))), step = L / n;
            for (let i = 0; i < n; i++) {
                const a = pointAt(r.start + i * step + gap / 2), b = pointAt(r.start + i * step + gap / 2 + Math.min(dash, step - gap));
                if (a && b) stitches.push([a, b]);
            }
        }
        line.lineStyle({ width: 1.7 * px, color, alpha: .92, cap: PIXI.LINE_CAP.ROUND });
        for (const [a, b] of stitches) { line.moveTo(a.x, a.y); line.lineTo(b.x, b.y); }
        line.lineStyle({ width: .65 * px, color: hi, alpha: .8, cap: PIXI.LINE_CAP.ROUND });
        for (const [a, b] of stitches) {
            line.moveTo(a.x + (b.x - a.x) * .25, a.y + (b.y - a.y) * .25);
            line.lineTo(a.x + (b.x - a.x) * .7, a.y + (b.y - a.y) * .7);
        }
        // a small star every so often along it
        line.lineStyle(0);
        const every = Math.max(1, Math.round(total / Math.max(110 * px, total / 40)));
        for (let i = 0; i < every && total > 0; i++) {
            const p = pointAt((i + .5) / every * total);
            if (!p) continue;
            const star = (q, col, a) => { line.beginFill(col, a); line.drawPolygon([0, 1, 2, 3, 4, 5, 6, 7].flatMap((j) => { const w = j * Math.PI / 4, d = (j & 1 ? .24 : 1) * q * px; return [p.x + Math.cos(w) * d, p.y + Math.sin(w) * d]; })); line.endFill(); };
            star(i % 3 ? 7.5 : 11, VOID, .8); star(i % 3 ? 5.5 : 8.5, hi, 1);
        }
    };
    // The running light: two soft gleams travelling slowly round the thread (about 20 s a lap), never a blink.
    // Each is one strip of a ready-made texture laid along the thread: only its points move from frame to frame.
    const GLEAM_N = 16;
    let gleams = null;
    const drawRun = (t, px) => {
        run.visible = motion() && total > 0;
        if (!run.visible) return;
        gleams ??= [0, .5].map((off) => {
            const pts = Array.from({ length: GLEAM_N + 1 }, () => new PIXI.Point());
            const rope = new PIXI.SimpleRope(gleamTexture(), pts);
            rope.blendMode = PIXI.BLEND_MODES.ADD;
            rope.tint = mixColour(color, 0xfff8e6, .45);
            const star = new PIXI.Sprite(softTextures().fleck);
            star.anchor.set(.5); star.blendMode = PIXI.BLEND_MODES.ADD;
            run.addChild(rope, star);
            return { off, pts, rope, star };
        });
        const speed = Math.max(grid * .9, total / 20), tail = Math.min(grid * 2.2, total * .08);
        for (const { off, pts, rope, star } of gleams) {
            const head = ((t / 1000) * speed + off * total) % total;
            const p0 = pointAt(head);
            rope.visible = star.visible = !!p0;
            if (!p0) continue;
            // From the head back along the thread; where the thread breaks off, the rest of the tail waits there.
            let at = p0, cut = false;
            for (let i = GLEAM_N; i >= 0; i--) {
                const s = head - tail * (1 - i / GLEAM_N), p = cut ? null : pointAt(s < 0 ? s + total : s);
                if (p && p.r === p0.r) at = p; else cut = true;
                pts[i].set(at.x, at.y);
            }
            star.position.set(p0.x, p0.y); star.width = star.height = 22 * px;
            rope.geometry._width = GLEAM_PX * px;
        }
    };
    const draw = (px) => {
        if (shape) return drawShape(px);
        // The inner fade lives in map space: a third of a square deep, strongest at the line, in bands
        // about a pixel and a half wide on screen so no step shows.
        fade.clear();
        const depth = grid * 0.34, steps = Math.max(8, Math.min(48, Math.round(depth / (1.5 * px)))), w = depth / steps;
        for (let i = 0; i < steps; i++) {
            const k = 1 - i / steps, s = half - (i + 0.5) * w;
            fade.lineStyle(w, color, 0.085 * k * k, 0.5);
            fade.drawRect(-s, -s, s * 2, s * 2);
        }
        line.clear();
        const r = Math.min(grid * 0.1, half * 0.2);
        const corners = [[half - r, -half + r, -Math.PI / 2], [half - r, half - r, 0], [-half + r, half - r, Math.PI / 2], [-half + r, -half + r, Math.PI]];
        const square = (dash, gap) => {
            stitch(line, -half + r, -half, half - r, -half, dash, gap);
            stitch(line, half, -half + r, half, half - r, dash, gap);
            stitch(line, half - r, half, -half + r, half, dash, gap);
            stitch(line, -half, half - r, -half, -half + r, dash, gap);
            for (const [cx, cy, a] of corners) { line.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); line.arc(cx, cy, r, a, a + Math.PI / 2); }
        };
        line.lineStyle(3 * px, LOOK.ink, 0.4);
        square(Infinity, 0);
        line.lineStyle(1.25 * px, color, 0.9);
        square(11 * px, 4 * px);
    };
    if (shape) build();
    let px = 1;
    enliven(rangeIndicator, (t, zoom, changed) => {
        if (shape && (shape.version ?? 0) !== version) { build(); changed = true; }
        if (inFloor()) return leaving || layFloor(floor, { shapes: rings, colour: floorColour });
        if (changed) draw(px = 1 / zoom);
        if (shape) drawRun(t, px);
        if (mask && !mask.destroyed) {
            const k = ease((t - fieldBorn) / 1100);
            mask.width = mask.height = Math.max(1, mask.reach * k);
            if (k >= 1) { if (field) field.mask = null; mask.destroy(); mask = null; }
        }
    });
    const soft = rangeIndicator.destroy;
    rangeIndicator.destroy = (...a) => {
        const tex = field?.texture;
        leaving = true;
        if (floor) clearFloor(floor);
        const r = soft(...a);
        // The field's texture is its own; let it go with the indicator (after the fade-out).
        if (tex) { const free = () => { if (rangeIndicator.destroyed) { tex.destroy(true); } else setTimeout(free, 250); }; setTimeout(free, 250); }
        return r;
    };
    canvas.tokens.addChild(rangeIndicator);

    return { necroCenter, rangeIndicator };
}

/* ------------------------------------------------------------------ pending-spawn marker */

/**
 * The mark left on a square while its spawn is on the way: the ability's one painted look again, paler than
 * the ghost, its corners marked, and the optional label (e.g. "2") on a bead at the top. Static: the caller
 * removes and destroys it.
 */
export function createPlacedMarker(x, y, label = null, { width = canvas.grid.size, height = canvas.grid.size, summon = null } = {}) {
    const marker = new PIXI.Container(), src0 = placementArt(summon);
    const zoom = globalThis.canvas?.stage?.scale?.x || 1, px = 1 / zoom;
    const shadow = new PIXI.Sprite(softTextures().pool);
    shadow.anchor.set(.5); shadow.position.set(width / 2, height / 2);
    shadow.width = width * 1.8; shadow.height = height * 1.8;
    shadow.tint = VOID; shadow.alpha = .7;
    const g = new PIXI.Graphics();
    drawBrackets(g, width, height, px, TONES.gold, .75);
    const seal = createSeal(Math.min(width, height) * 1.3, { heart: src0 ? .3 : .7, big: Math.min(width, height) >= canvas.grid.size * 2.5 });
    seal.position.set(width / 2, height / 2);
    marker.addChild(shadow, seal, g);
    const floor = floorWorks() ? floorName("placed") : null;
    if (floor) for (const o of [shadow, seal, g]) o.renderable = false;
    const turn = () => {
        if (marker.destroyed) { if (floor) clearFloor(floor); return void canvas.app?.ticker?.remove(turn); }
        if (floor) return marker.parent ? layFloor(floor, { shapes: [{ kind: "tile", x: marker.x + width / 2, y: marker.y + height / 2, w: width, h: height, state: "open", colour: "grave" }] }) : clearFloor(floor);
        seal.update(motion() ? now() / 700 : 0, TONES.gold, .6, px); };
    canvas.app?.ticker?.add(turn);
    if (src0) apparition(src0).then((A) => {
        if (!A || marker.destroyed) return;
        const sp = new PIXI.Sprite(A.warm);
        sp.anchor.set(.5); sp.position.set(width / 2, height / 2);
        sp.scale.set(Math.min(width, height) * PAINTED_SCALE / A.warm.width);
        sp.alpha = .55;
        marker.addChildAt(sp, 2);
    }).catch(() => {});
    marker.position.set(x, y);
    marker.zIndex = 2000;
    marker.eventMode = "none";
    if (label !== undefined && label !== null) {
        const text = new PIXI.Text(String(label), {
            fontFamily: "Signika, 'Segoe UI', system-ui, sans-serif",
            fontSize: 13,
            fontWeight: "700",
            fill: 0xf8ead0,
            dropShadow: true,
            dropShadowColor: LOOK.ink,
            dropShadowAlpha: 0.9,
            dropShadowBlur: 3,
            dropShadowDistance: 0
        });
        text.resolution = Math.max(2, Math.ceil(globalThis.devicePixelRatio || 1));
        text.anchor.set(0.5);
        text.scale.set(1 / zoom);
        text.position.set(width / 2, 0);
        const bead = new PIXI.Graphics();
        bead.lineStyle(1.3 * px, TONES.gold, .95);
        bead.beginFill(VOID, .94);
        bead.drawPolygon([width / 2, -14 * px, width / 2 + 14 * px, 0, width / 2, 14 * px, width / 2 - 14 * px, 0]);
        bead.endFill();
        bead.renderable = !floor;
        marker.addChild(bead, text);
    }
    return marker;
}
