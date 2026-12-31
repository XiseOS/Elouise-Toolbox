// On-canvas moments for the necromancer: a thrall rising or released, a sacrifice, a thrall's Strike
// landing, Song of the Soul, a grave spell's zone appearing. Procedural PIXI only (her motes and glow,
// the deck's own petals), drawn on the interface layer and gone within about two seconds.
//
// Every client plays its own copy. Thralls appearing and leaving, and Strike results, already reach every
// client as document hooks, so those are watched here. Spell moments that leave no such trace (a heal,
// a zone) are sent with broadcastFx() on the module channel.
//
// Same manners as the Command Deck: slow eased fades and drifts, nothing blinks, no art is bent (whole
// sprites fade, drift, turn and scale evenly). With "Quiet", the system's reduced motion, or "Canvas
// animations" off, nothing plays. No imports, so the preview page (design/canvas-fx.html) loads it as is.

const MODULE = "elouise-toolbox";
const CHANNEL = `module.${MODULE}`;
const ART = `modules/${MODULE}/assets/deck/`;
const MAX_RUNNING = 14; // more at once (Dismiss All on a crowded map) are skipped, not queued
const DOC_ID = /^[A-Za-z0-9]{16}$/;
const AREA_TONES = new Set(["grave", "storm", "gore"]);

// Her light: lavender and silver-violet, gold, white-gold petals, gold and ice-blue motes.
const C = {
    lavender: 0xc8b8ff, silver: 0xe6e0ff, violet: 0x9a82e6, gold: 0xe9c987,
    whiteGold: 0xfff4dc, ice: 0xbfe4ff, rose: 0xd8a0b8, wine: 0x8e3a62
};

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOut = (t) => { t = clamp01(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** 0 → 1 → 0 over a life: up over the first `rise`, down over the last `fall` (fractions of it). */
const swell = (t, rise, fall) => (t < 0 || t > 1 ? 0 : smooth(t / rise) * smooth((1 - t) / fall));
const ADD = () => PIXI.BLEND_MODES?.ADD ?? "add";

/* ---------------------------------------------------------------- gates */

/**
 * Owner, 2026-12-10: "Remove all animations for now except the summon animations." While true, only summons
 * play (their rise films and the summon fade-ins); spells, Strikes, heals, areas, fusions, sacrifices, releases
 * and the ghost form stay off. The code is kept, the films are in elouise-toolbox-extras: to bring them back, copy its
 * assets/fx/clips here (see its README) and set this to false.
 */
export const SUMMONS_ONLY = true;

const REDUCED = window.matchMedia?.("(prefers-reduced-motion: reduce)"); // asked every frame: one query, kept
/** Does the system ask for less motion? */
export const reducedMotion = () => !!REDUCED?.matches;

const switches = new Map(); // key -> { at, value }
/**
 * One of the module's on/off settings, for code that asks on every frame. Foundry builds a whole Setting document for
 * each read, so the answer is kept for a quarter of a second. Throws, like settings.get, when it isn't registered yet.
 */
export function switchNow(key) {
    const now = performance.now(), kept = switches.get(key);
    if (kept && now - kept.at < 250) return kept.value;
    const value = game.settings.get(MODULE, key);
    switches.set(key, { at: now, value });
    return value;
}

/** Run jobs one at a time while the browser has nothing else to do (warming things up before they are needed). */
export function whenIdle(jobs) {
    const list = [...jobs];
    const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 60);
    const next = async () => {
        const job = list.shift();
        if (!job) return;
        try { await job(); } catch (err) { console.debug(`${MODULE} | Warm-up skipped:`, err); }
        idle(next);
    };
    idle(next);
}

/** Draw something once where nobody sees it, so its shaders are compiled and its textures are on the graphics card. */
export function drawUnseen(fill) {
    const renderer = globalThis.canvas?.ready ? canvas.app?.renderer : null;
    if (!renderer) return;
    const box = new PIXI.Container(), into = PIXI.RenderTexture.create({ width: 32, height: 32 });
    try { fill(box); renderer.render(box, { renderTexture: into }); } finally {
        box.destroy({ children: true });
        into.destroy(true);
    }
}

/** True when this client wants canvas animations right now. */
export function fxEnabled() {
    try {
        if (!switchNow("canvasAnimations") || switchNow("deckQuiet")) return false;
    } catch { return false; } // settings not registered yet
    return !reducedMotion();
}

const canvasUp = () => !!(globalThis.canvas?.ready && canvas.app?.ticker && (canvas.interface ?? canvas.stage) && canvas.grid?.size);
const canStart = () => fxEnabled() && canvasUp() && running.size < MAX_RUNNING;
const unit = () => canvas.grid.size / 100; // effect sizes are written for a 100 px grid

/* ---------------------------------------------------------------- textures (made once, kept) */

let TEX = null;
function radialTexture(size, stops) {
    const el = document.createElement("canvas");
    el.width = el.height = size;
    const g = el.getContext("2d"), r = size / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return PIXI.Texture.from(el);
}
function textures() {
    if (TEX) { if (TEX.petals.some(t => !t.baseTexture || t.baseTexture.destroyed)) { TEX.petals = []; loadPetals(); } return TEX; }
    TEX = {
        mote: radialTexture(64, [[0, "rgba(255,255,255,1)"], [.22, "rgba(255,255,255,.65)"], [.55, "rgba(255,255,255,.18)"], [1, "rgba(255,255,255,0)"]]),
        glow: radialTexture(256, [[0, "rgba(255,255,255,.85)"], [.35, "rgba(255,255,255,.35)"], [.7, "rgba(255,255,255,.08)"], [1, "rgba(255,255,255,0)"]]),
        petals: []
    };
    loadPetals();
    return TEX;
}
/** The deck's petals. Until they load (or if they can't), effects use motes only. Loaded again when Foundry has thrown them
 *  away: it does that to pictures older than a quarter of an hour when a scene is loaded. */
function loadPetals() {
    const load = globalThis.foundry?.canvas?.loadTexture ?? globalThis.loadTexture;
    if (load) {
        Promise.all([1, 2, 3, 4].map(n => Promise.resolve(load(`${ART}petal-${n}.webp`)).catch(() => null)))
            .then(list => { TEX.petals = list.filter(t => t?.valid !== false && t?.width > 1); })
            .catch(() => {});
    }
}

/* ---------------------------------------------------------------- the running set and its ticker */

const running = new Set();
let ticker = null;

function onTick() {
    if (!canvasUp()) return endAll();
    const dt = Math.min(ticker.deltaMS || 16, 50) / 1000; // a stalled tab resumes where it was, no jump
    for (const fx of [...running]) {
        fx.age += dt;
        try { fx.step(dt); } catch (err) { console.warn(`${MODULE} | Canvas effect failed:`, err); fx.age = fx.life; }
        if (fx.age >= Math.max(fx.life, fx.minLife ?? 0) && !(fx.hold?.() && fx.age < fx.life + 4)) end(fx);
    }
    if (!running.size) stopTicker();
}
function startTicker() {
    if (ticker) return;
    ticker = canvas.app.ticker;
    ticker.add(onTick);
}
function stopTicker() {
    ticker?.remove(onTick);
    ticker = null;
}
function end(fx) {
    running.delete(fx);
    for (const f of fx.cleanups ?? []) { try { f(); } catch (err) { console.warn(`${MODULE} | Effect clean-up failed:`, err); } }
    const root = fx.root;
    if (root && !root.destroyed) {
        root.parent?.removeChild(root);
        root.destroy({ children: true }); // shared textures stay
    }
    const back = fx._back;
    if (back && !back.destroyed) {
        back.parent?.removeChild(back);
        back.destroy({ children: true });
    }
}
/** Drop everything at once (scene change, canvas torn down). */
export function endAll() {
    for (const fx of [...running]) end(fx);
    stopTicker();
}

/* ---------------------------------------------------------------- one effect: sprites, glows, rings, wisps */

class Fx {
    constructor(life) {
        this.age = 0;
        this.life = life;
        this.root = new PIXI.Container();
        this.root.eventMode = "none";
        this.root.zIndex = 9000;
        this.parts = [];
        this.steps = [];
        this.cleanups = [];
        this.hold = null; // () => true keeps the effect alive past its life (waiting on the board), up to 4 s more
        this.tex = textures();
        this.elevation = 0; // of the ground the back layer lies on (the highest token it sits under)
    }

    /**
     * The part of the effect that lies on the ground behind the tokens (the far half of a circle under a
     * token's feet): a container in the canvas's primary group, sorted just under the tokens at
     * `elevation`, so standing art covers it. Made on first use.
     */
    get back() {
        if (!this._back) {
            this._back = new PIXI.Container();
            this._back.eventMode = "none";
            if (running.has(this)) placeBack(this);
        }
        return this._back;
    }

    /**
     * A drifting sprite (mote or petal). Either moves by velocity (vx, vy, ax, ay, drag per second)
     * or follows `path(t)` for t in 0..1. Fades in and out over `fadeIn` / `fadeOut` of its life.
     */
    particle(o) {
        const tex = o.tex ?? this.tex.mote;
        const s = new PIXI.Sprite(tex);
        s.anchor.set(.5);
        s.tint = o.tint ?? 0xffffff;
        if (o.add !== false) s.blendMode = ADD();
        s.visible = false;
        this.root.addChild(s);
        this.parts.push({
            s, base: (o.size ?? 8) / Math.max(tex.width || 64, tex.height || 64),
            x: o.x ?? 0, y: o.y ?? 0, vx: o.vx ?? 0, vy: o.vy ?? 0, ax: o.ax ?? 0, ay: o.ay ?? 0, drag: o.drag ?? 1,
            life: o.life ?? 1, delay: o.delay ?? 0, fadeIn: o.fadeIn ?? .25, fadeOut: o.fadeOut ?? .4,
            alpha: o.alpha ?? 1, grow: o.grow ?? [1, 1], rot: o.rot ?? rand(0, 6.28), vr: o.vr ?? 0,
            sway: o.sway ?? 0, swayT: rand(0, 6.28), swaySpeed: o.swaySpeed ?? 1.2, path: o.path ?? null, age: 0
        });
    }

    /** A few of the deck's petals (normal blend; they are already white-gold). */
    petals(n, make) {
        if (!this.tex.petals.length) return;
        for (let i = 0; i < n; i++) this.particle({ tex: pick(this.tex.petals), add: false, ...make(i) });
    }

    /** A soft round glow that swells and fades, scaling evenly and drifting by `drift`. */
    glow(x, y, size, tint, { at = 0, dur = 1, peak = .4, grow = [.8, 1], rise = .3, fall = .5, drift = [0, 0] } = {}) {
        const s = new PIXI.Sprite(this.tex.glow);
        s.anchor.set(.5);
        s.tint = tint;
        s.blendMode = ADD();
        s.alpha = 0;
        this.root.addChild(s);
        const base = size / (this.tex.glow.width || 256);
        this.steps.push((age) => {
            const t = (age - at) / dur;
            s.alpha = peak * swell(t, rise, fall);
            const k = easeOut(t);
            s.scale.set(base * (grow[0] + (grow[1] - grow[0]) * k));
            s.position.set(x + drift[0] * k, y + drift[1] * k);
        });
    }

    /** A thin ring of light: a wide faint stroke under a fine bright one. Scales evenly. */
    ring(x, y, radius, tint, { at = 0, dur = 1.2, peak = .5, grow = [.8, 1], rise = .3, fall = .55, width = 1 } = {}) {
        const g = new PIXI.Graphics();
        const w = Math.max(1, width * unit());
        g.lineStyle(w * 6, tint, .18);
        g.drawCircle(0, 0, radius);
        g.lineStyle(w * 1.6, tint, .9);
        g.drawCircle(0, 0, radius);
        g.blendMode = ADD();
        g.position.set(x, y);
        g.alpha = 0;
        this.root.addChild(g);
        this.steps.push((age) => {
            const t = (age - at) / dur;
            g.alpha = peak * swell(t, rise, fall);
            g.scale.set(grow[0] + (grow[1] - grow[0]) * easeOut(t));
        });
    }

    /**
     * A curling wisp drawn out from (x, y) along a bend, then faded: a procedural stroke, redrawn each
     * frame as it lengthens. Used for tendrils.
     */
    wisp(x, y, { angle = -Math.PI / 2, length = 60, bend = .8, tint = C.rose, at = 0, dur = 1.2, width = 2 } = {}) {
        const g = new PIXI.Graphics();
        g.blendMode = ADD();
        this.root.addChild(g);
        const N = 18, w = Math.max(1, width * unit());
        const pts = [];
        for (let i = 0; i <= N; i++) {
            const f = i / N, a = angle + bend * f * f;
            const prev = pts[i - 1] ?? { x, y };
            pts.push(i ? { x: prev.x + Math.cos(a) * length / N, y: prev.y + Math.sin(a) * length / N } : { x, y });
        }
        this.steps.push((age) => {
            const t = (age - at) / dur;
            g.clear();
            if (t <= 0 || t >= 1) return;
            const reach = Math.max(1, Math.round(N * easeOut(t / .55)));
            const a = swell(t, .2, .45);
            for (const [lw, la] of [[w * 4, .15], [w, .8]]) {
                g.lineStyle(lw, tint, la * a);
                g.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i <= reach; i++) g.lineTo(pts[i].x, pts[i].y);
            }
        });
    }

    step(dt) {
        for (const p of this.parts) {
            if (this.age < p.delay) continue;
            p.age += dt;
            const t = p.age / p.life;
            if (t >= 1) { p.s.visible = false; continue; }
            p.swayT += dt * p.swaySpeed;
            let x, y;
            if (p.path) ({ x, y } = p.path(t));
            else {
                const k = Math.pow(p.drag, dt);
                p.vx = (p.vx + p.ax * dt) * k;
                p.vy = (p.vy + p.ay * dt) * k;
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                x = p.x; y = p.y;
            }
            p.rot += p.vr * dt;
            const s = p.s;
            s.visible = true;
            s.position.set(x + Math.cos(p.swayT) * p.sway, y);
            s.rotation = p.rot;
            s.alpha = p.alpha * smooth(t / p.fadeIn) * smooth((1 - t) / p.fadeOut);
            s.scale.set(p.base * (p.grow[0] + (p.grow[1] - p.grow[0]) * easeOut(t)));
        }
        for (const f of this.steps) f(this.age, dt);
    }
}

/** Put `fx.back` under the tokens: in the primary group just below the token sort layer (falls back to the bottom of the effect layer). */
function placeBack(fx) {
    const c = fx._back, primary = canvas.primary;
    if (!c || c.parent) return;
    if (primary) {
        const TOKENS = globalThis.foundry?.canvas?.groups?.PrimaryCanvasGroup?.SORT_LAYERS?.TOKENS ?? 700;
        c.elevation = fx.elevation ?? 0;
        c.sortLayer = TOKENS - 1;
        c.sort = 0;
        c.zIndex = 0;
        primary.addChild(c);
        primary.sortDirty = true;
    } else (canvas.interface ?? canvas.stage).addChildAt(c, 0);
}

function mount(fx) {
    const layer = canvas.interface ?? canvas.stage;
    layer.addChild(fx.root);
    placeBack(fx);
    running.add(fx);
    startTicker();
    return fx;
}

/* ---------------------------------------------------------------- where things are */

/** {x, y, size} for a Token, TokenDocument or point ({x, y}, optional size in px). */
function locate(target) {
    if (!target) return null;
    const doc = target.document ?? target;
    const grid = canvas.grid.size;
    if (doc.documentName === "Token") {
        const obj = doc.object && !doc.object.destroyed ? doc.object : null; // gone once deleted
        const center = obj?.center ?? { x: doc.x + (doc.width * grid) / 2, y: doc.y + (doc.height * grid) / 2 };
        return { x: center.x, y: center.y, size: Math.max(doc.width, doc.height) * grid };
    }
    const x = Number(target.x), y = Number(target.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y, size: Number(target.size) || grid };
}

/** A curve from a to b that lifts by `lift` of the distance, sideways by `side`. */
function arc(a, b, lift = .2, side = 0) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d; // the left-hand normal
    const c = { x: (a.x + b.x) / 2 + nx * d * side, y: (a.y + b.y) / 2 + ny * d * side - d * lift };
    return (t) => {
        const u = 1 - t;
        return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
    };
}

/**
 * May this user see something happen at `point`? GMs always; players not for hidden tokens or spots
 * their vision doesn't reach, so an effect never gives away a thrall in the dark.
 */
function seen(point, doc = null) {
    if (!point) return false;
    if (doc?.level && canvas.level?.id && doc.level !== canvas.level.id) return false; // another floor
    if (game.user.isGM) return true;
    if (doc?.hidden) return false;
    try { if (doc?.isOwner) return true; } catch { /* a stand-in */ } // her own thrall: she knows where it fell (its own sight is already gone)
    try {
        if (!canvas.visibility?.tokenVision) return true;
        return canvas.visibility.testVisibility(point, { tolerance: canvas.grid.size / 4 });
    } catch { return true; }
}

/* ---------------------------------------------------------------- the effects */

/** A thrall rising: ghost light gathers, motes lift, a few petals. `tone: "tendril"` for Bloody Tendrils. */
export function fxRise(target, { tone = "thrall" } = {}) {
    const at = locate(target);
    if (!at || !canStart()) return;
    const u = unit(), { x, y } = at, r = at.size / 2, big = Math.min(2.2, at.size / (100 * u));
    const tendril = tone === "tendril";
    const fx = new Fx(2.0);
    fx.glow(x, y, at.size * 1.6, tendril ? C.wine : C.lavender, { dur: 1.7, peak: tendril ? .4 : .45, grow: [.55, 1.05], rise: .35, fall: .55 });
    fx.ring(x, y, r * .8, tendril ? C.rose : C.silver, { at: .1, dur: 1.4, peak: .45, grow: [.7, 1.08] });
    if (tendril) {
        // Tendrils: thin curls grow out of the ground around the spot, then fade.
        for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + rand(-.3, .3);
            fx.wisp(x + Math.cos(a) * r * .25, y + Math.sin(a) * r * .25, {
                angle: a, length: r * rand(.7, 1.05), bend: rand(-1.4, 1.4), tint: pick([C.rose, C.wine, C.lavender]),
                at: rand(0, .3), dur: rand(1.1, 1.5), width: rand(1.4, 2.2)
            });
        }
    }
    const colors = tendril ? [C.rose, C.wine, C.gold] : [C.gold, C.ice, C.lavender, C.whiteGold];
    for (let i = 0, n = Math.round((tendril ? 12 : 18) * big); i < n; i++) {
        const a = rand(0, 6.28), d = rand(0, r * .75);
        fx.particle({
            tint: pick(colors), size: rand(7, 14) * u, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d,
            vy: -rand(30, 75) * u, drag: .6, sway: rand(2, 6) * u, life: rand(.9, 1.4), delay: rand(0, .55),
            fadeIn: .3, fadeOut: .45, alpha: rand(.55, .9), grow: [.9, .5]
        });
    }
    if (!tendril) fx.petals(Math.round(3 * big), () => ({
        size: rand(10, 16) * u, x: x + rand(-r, r) * .4, y: y + rand(-r, r) * .2,
        vx: rand(-25, 25) * u, vy: -rand(25, 45) * u, ay: 38 * u, drag: .8, vr: rand(-.9, .9),
        sway: rand(3, 7) * u, life: rand(1.3, 1.6), delay: rand(.25, .45), fadeIn: .3, fadeOut: .4, alpha: .9
    }));
    mount(fx);
}

/** A thrall released or destroyed: its light thins and lifts away; a petal or two falls. */
export function fxRelease(target) {
    const at = locate(target);
    if (!at || !canStart()) return;
    const u = unit(), { x, y } = at, r = at.size / 2;
    const fx = new Fx(2.0);
    fx.glow(x, y, at.size * 1.3, C.silver, { dur: 1.6, peak: .35, grow: [1, .75], rise: .2, fall: .7, drift: [0, -25 * u] });
    for (let i = 0; i < 14; i++) {
        const a = rand(0, 6.28), d = rand(0, r * .7);
        fx.particle({
            tint: pick([C.ice, C.silver, C.lavender]), size: rand(6, 12) * u, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d,
            vy: -rand(22, 50) * u, drag: .8, sway: rand(3, 8) * u, swaySpeed: .9, life: rand(1.2, 1.7), delay: rand(0, .3),
            fadeIn: .2, fadeOut: .6, alpha: rand(.5, .85), grow: [1, .4]
        });
    }
    fx.petals(2, () => ({
        size: rand(10, 14) * u, x: x + rand(-r, r) * .5, y: y + rand(-r, r) * .3,
        vy: rand(8, 18) * u, vr: rand(-.6, .6), sway: rand(4, 8) * u, swaySpeed: .8,
        life: rand(1.5, 1.8), delay: rand(.1, .3), fadeIn: .25, fadeOut: .5, alpha: .85
    }));
    mount(fx);
}

/**
 * A thrall spent by a spell or ability: petals loosen outward and settle, and its light flows to the
 * necromancer (`to`, a token or point) when she is on the map.
 */
export function fxSacrifice(target, { to = null } = {}) {
    const at = locate(target);
    if (!at || !canStart()) return;
    const u = unit(), { x, y } = at, r = at.size / 2;
    const dest = locate(to);
    const fx = new Fx(dest ? 2.3 : 1.9);
    fx.glow(x, y, at.size * 1.4, C.gold, { dur: 1.1, peak: .4, grow: [.7, 1], rise: .3, fall: .6 });
    fx.petals(6, () => {
        const a = rand(0, 6.28), sp = rand(40, 70) * u;
        return {
            size: rand(10, 16) * u, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: 14 * u, drag: .2,
            vr: rand(-1, 1), sway: rand(2, 4) * u, life: rand(1.4, 1.7), fadeIn: .2, fadeOut: .45, alpha: .9
        };
    });
    if (dest) {
        // A thread of gold motes drifting to her, then a soft glow where it reaches her.
        for (let i = 0; i < 12; i++) {
            const path = arc({ x: x + rand(-r, r) * .3, y: y + rand(-r, r) * .3 }, dest, rand(.12, .25), rand(-.12, .12));
            fx.particle({
                tint: pick([C.gold, C.whiteGold, C.gold, C.ice]), size: rand(7, 12) * u,
                path: (t) => path(easeInOut(t)), life: rand(.95, 1.25), delay: .15 + i * .05,
                fadeIn: .2, fadeOut: .3, alpha: rand(.6, .9), grow: [1, .7]
            });
        }
        fx.glow(dest.x, dest.y, dest.size * 1.3, C.gold, { at: 1.05, dur: 1.0, peak: .32, grow: [.7, 1], rise: .3, fall: .6 });
    } else {
        for (let i = 0; i < 10; i++) {
            fx.particle({
                tint: pick([C.gold, C.whiteGold]), size: rand(6, 11) * u, x: x + rand(-r, r) * .5, y: y + rand(-r, r) * .5,
                vy: -rand(25, 50) * u, drag: .7, sway: rand(3, 6) * u, life: rand(1, 1.4), delay: rand(0, .3), alpha: .75, grow: [1, .5]
            });
        }
    }
    mount(fx);
}

/** A thrall's Strike landing: a thread of ghost light travels to the target and blooms softly there. */
export function fxStrike(from, to, { crit = false } = {}) {
    const a = locate(from), b = locate(to);
    if (!a || !b || !canStart()) return;
    const u = unit();
    const fx = new Fx(1.6);
    const colors = crit ? [C.gold, C.whiteGold, C.gold, C.ice] : [C.lavender, C.ice, C.silver];
    const far = Math.hypot(b.x - a.x, b.y - a.y) > canvas.grid.size * 30; // too far for a thread to read
    const arrive = far ? 0 : .5;
    if (!far) {
        const path = arc(a, b, .12, rand(-.08, .08));
        for (let i = 0; i < 10; i++) {
            fx.particle({
                tint: pick(colors), size: (13 - i * .7) * u, path: (t) => path(easeInOut(t)),
                life: .5, delay: i * .03, fadeIn: .25, fadeOut: .3, alpha: .85 - i * .04, grow: [1, .8]
            });
        }
    }
    fx.glow(b.x, b.y, b.size * (crit ? 1.5 : 1.2), crit ? C.gold : C.lavender, { at: arrive, dur: .9, peak: crit ? .5 : .42, grow: [.6, 1], rise: .3, fall: .6 });
    for (let i = 0, n = crit ? 12 : 8; i < n; i++) {
        const ang = rand(0, 6.28), sp = rand(30, 60) * u;
        fx.particle({
            tint: pick(colors), size: rand(6, 11) * u, x: b.x, y: b.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            drag: .25, life: rand(.7, .95), delay: arrive + rand(0, .1), fadeIn: .2, fadeOut: .5, alpha: .8, grow: [1, .5]
        });
    }
    if (crit) fx.petals(3, () => {
        const ang = rand(0, 6.28), sp = rand(25, 45) * u;
        return { size: rand(10, 14) * u, x: b.x, y: b.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ay: 12 * u, drag: .3,
            vr: rand(-1, 1), life: rand(1, 1.2), delay: arrive + .05, fadeIn: .2, fadeOut: .5, alpha: .9 };
    });
    mount(fx);
}

/** Song of the Soul: motes and petals drift from the instrument to the one who hears it, and warm light rises around them. */
export function fxHeal(from, to) {
    const a = locate(from), b = locate(to);
    if (!b || !canStart()) return;
    const u = unit(), r = b.size / 2;
    const fx = new Fx(2.4);
    const travel = a && (a.x !== b.x || a.y !== b.y);
    const arrive = travel ? .9 : 0;
    if (travel) {
        for (let i = 0; i < 10; i++) {
            const path = arc(a, b, rand(.15, .3), rand(-.15, .15));
            fx.particle({
                tint: pick([C.gold, C.whiteGold, C.ice]), size: rand(7, 12) * u, path: (t) => path(easeInOut(t)),
                life: rand(.85, 1.05), delay: i * .05, fadeIn: .25, fadeOut: .3, alpha: rand(.6, .9), grow: [1, .8]
            });
        }
        fx.petals(3, (i) => {
            const path = arc(a, b, rand(.2, .35), rand(-.2, .2));
            return { size: rand(10, 14) * u, path: (t) => path(easeInOut(t)), vr: rand(-1, 1), life: 1.05, delay: .1 + i * .1, fadeIn: .25, fadeOut: .3, alpha: .9 };
        });
    }
    fx.glow(b.x, b.y, b.size * 1.6, C.gold, { at: arrive, dur: 1.3, peak: .38, grow: [.6, 1.05], rise: .3, fall: .55 });
    // Motes rising around them in a slow spiral.
    for (let i = 0; i < 14; i++) {
        const a0 = (i / 14) * Math.PI * 2, rad = r * rand(.75, 1), lift = rand(35, 60) * u, turn = rand(1.6, 2.4);
        fx.particle({
            tint: pick([C.gold, C.whiteGold, C.ice]), size: rand(6, 11) * u,
            path: (t) => {
                const k = easeOut(t), ang = a0 + turn * k, rr = rad * (1 - .35 * k);
                return { x: b.x + Math.cos(ang) * rr, y: b.y + Math.sin(ang) * rr * .6 - lift * k };
            },
            life: rand(1.1, 1.4), delay: arrive + rand(0, .3), fadeIn: .3, fadeOut: .45, alpha: rand(.55, .85), grow: [1, .6]
        });
    }
    mount(fx);
}

/**
 * A grave spell's zone appearing at (x, y) with `radius` px: a ring blooms out to the edge and fades,
 * motes settle along it. Tones: "grave" (default), "storm" (Dread Mosquito Storm), "gore" (Blossoming Gore).
 */
export function fxArea(center, radius, { tone = "grave" } = {}) {
    const at = locate(center);
    const R = Number(radius);
    if (!at || !Number.isFinite(R) || R <= 0 || !canStart()) return;
    const u = unit(), { x, y } = at;
    const ringTint = tone === "storm" ? C.violet : tone === "gore" ? C.rose : C.lavender;
    const fx = new Fx(2.4);
    fx.glow(x, y, R * 2.2, tone === "gore" ? C.wine : C.violet, { dur: 1.8, peak: .16, grow: [.6, 1], rise: .35, fall: .5 });
    fx.ring(x, y, R, ringTint, { dur: 1.6, peak: .55, grow: [.86, 1], rise: .35, fall: .5 });
    fx.ring(x, y, R * .97, C.silver, { at: .25, dur: 1.5, peak: .25, grow: [.8, .98], rise: .35, fall: .5 });
    const n = Math.max(16, Math.min(48, Math.round(R / (9 * u))));
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-.1, .1), d = R * rand(.9, 1.02);
        const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d;
        // Storm: the motes circle slowly along the edge. Otherwise they settle a little inward.
        const sp = rand(14, 28) * u;
        const v = tone === "storm" ? [-Math.sin(a) * sp * 1.6, Math.cos(a) * sp * 1.6] : [-Math.cos(a) * sp, -Math.sin(a) * sp];
        fx.particle({
            tint: pick(tone === "storm" ? [C.violet, C.ice, C.lavender] : tone === "gore" ? [C.rose, C.gold, C.whiteGold] : [C.gold, C.ice, C.lavender]),
            size: rand(6, 11) * u, x: cx, y: cy, vx: v[0], vy: v[1], drag: .5, sway: rand(1, 3) * u,
            life: rand(1.1, 1.6), delay: rand(.1, .6), fadeIn: .3, fadeOut: .5, alpha: rand(.5, .85), grow: [1, .6]
        });
    }
    if (tone === "gore") fx.petals(Math.min(12, Math.round(R / (25 * u)) + 4), () => {
        const a = rand(0, 6.28), sp = rand(.6, 1.1) * R; // opens outward from the middle and settles
        return { size: rand(11, 16) * u, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: .08, vr: rand(-.8, .8),
            life: rand(1.5, 1.9), delay: rand(0, .3), fadeIn: .25, fadeOut: .45, alpha: .9, tint: pick([0xffffff, 0xffe6ee]) };
    });
    mount(fx);
}

/* ---------------------------------------------------------------- telling every client */

/**
 * Play a spell moment here and on every other client viewing the scene. `type` is "heal"
 * ({ from, to }: token ids), "area" ({ x, y, radius, tone }), or one added with registerFxType.
 */
export function broadcastFx(type, data = {}) {
    if (!globalThis.canvas?.scene) return;
    const msg = { ...data, action: "canvasFx", type, sceneId: canvas.scene.id };
    playMessage(msg);
    try { game.socket?.emit(CHANNEL, msg); } catch (err) { console.warn(`${MODULE} | Could not send a canvas effect:`, err); }
}

/** Play one canvasFx message, sent by any client. Only a picture, but checked like any other payload. */
function playMessage(data) {
    if (SUMMONS_ONLY && !SUMMON_TYPES.has(data?.type)) return; // the rest are spells, Strikes, heals, areas or fusions
    if (data?.action !== "canvasFx" || !canvasUp() || typeof data.sceneId !== "string" || data.sceneId !== canvas.scene?.id) return;
    const token = (id) => (typeof id === "string" && DOC_ID.test(id) ? canvas.scene.tokens.get(id) ?? null : null);
    const dims = canvas.dimensions ?? { width: 1e5, height: 1e5 };
    const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
    if (data.type === "heal") {
        const to = token(data.to), from = token(data.from);
        if (!to) return;
        const b = locate(to);
        if (seen(b, to)) fxHeal(from && seen(locate(from), from) ? from : null, to);
    } else if (EXTRA_TYPES.has(data.type)) {
        EXTRA_TYPES.get(data.type)(data, { token, num, dims });
    } else if (data.type === "area") {
        const x = num(data.x, -dims.width, dims.width * 2), y = num(data.y, -dims.height, dims.height * 2);
        const radius = num(data.radius, 5, Math.max(dims.width, dims.height));
        if (x === null || y === null || radius === null) return;
        fxArea({ x, y }, radius, { tone: AREA_TONES.has(data.tone) ? data.tone : "grave" });
    }
}

/* ---------------------------------------------------------------- for summon-fx.js */

/** Message types other modules of this module add (summon-fx: "fuse"). handler(data, { token, num, dims }). */
const EXTRA_TYPES = new Map();
export function registerFxType(type, handler) { EXTRA_TYPES.set(type, handler); }
/** Types that belong to a summoning (nightmare-field.js): they play even while SUMMONS_ONLY is on. */
const SUMMON_TYPES = new Set();
export function registerSummonFxType(type, handler) { EXTRA_TYPES.set(type, handler); SUMMON_TYPES.add(type); }
/** Token ids whose deletion should play no release or sacrifice (their own effect covers it). */
export const skipRelease = new Set();
/**
 * How a summon's end is drawn (summon-fx.js sets it: the turning-to-dust ending). handler(doc, { spent, at, master }).
 * Part of the summon look, so it plays even while SUMMONS_ONLY is on; without it, the older release and sacrifice.
 */
let goneHandler = null;
export function setSummonGone(fn) { goneHandler = typeof fn === "function" ? fn : null; }
/** The building blocks, for the summon and fusion animations in summon-fx.js. */
export const fxKit = { Fx, mount, locate, arc, seen, unit, canStart, canvasUp, isThrallToken, C, rand, pick, clamp01, smooth, easeOut, easeInOut, swell, ADD, textures, MODULE };

/* ---------------------------------------------------------------- watching the board */

/** One of the necromancer's thralls or summons (not the Zombie Horde's marker). */
function isThrallToken(doc) {
    const f = doc?.flags?.[MODULE];
    if (!f?.masterId && !doc?.actor?.getFlag?.(MODULE, "masterId")) return false;
    return !(f?.isHordeAnchor || (doc.name ?? "").toLowerCase() === "zombie horde");
}
const isTendril = (doc) => !!doc.flags?.[MODULE]?.tendrilTetherId || /tendril/i.test(doc.name ?? "");

/** Where the thrall's necromancer stands on this scene (with her `token`), if this user can see her. */
function masterPoint(doc) {
    const id = doc.flags?.[MODULE]?.masterId ?? doc.actor?.getFlag?.(MODULE, "masterId");
    const master = id ? game.actors?.get(id) : null;
    const tok = master?.getActiveTokens?.(false, true)?.find(t => t.parent?.id === canvas.scene?.id);
    const at = tok ? locate(tok) : null;
    return at && seen(at, tok) ? { ...at, token: tok } : null;
}

const onThisScene = (doc) => canvasUp() && doc?.parent?.id === canvas.scene?.id;

export function setupCanvasFx() {
    game.socket?.on(CHANNEL, playMessage);
    Hooks.on("canvasTearDown", endAll);
    Hooks.on("canvasReady", () => { if (fxEnabled()) textures(); });
    if (canvasUp() && fxEnabled()) textures();

    // A thrall leaves the board. Spent by a spell or ability (executeDelete marks it, a kamikaze Strike
    // flags it): a sacrifice. Dismissed, destroyed (0 HP) or deleted by hand: a release. With summon-fx.js loaded,
    // both are its turning-to-dust ending (it plays even with SUMMONS_ONLY on: it belongs to the summons).
    Hooks.on("deleteToken", (doc, options) => {
        if (!fxEnabled() || !onThisScene(doc) || !isThrallToken(doc)) return;
        if (skipRelease.delete(doc.id)) return; // its own effect is already playing (pulled into another thrall, a spell's film)
        if (!goneHandler && SUMMONS_ONLY) return;
        const at = locate(doc);
        if (!seen(at, doc)) return;
        const spent = !!(options?.elouiseSacrifice || doc.flags?.[MODULE]?.pendingDestroy);
        if (goneHandler) {
            try { goneHandler(doc, { spent, at, master: masterPoint(doc) }); } catch (err) { console.warn(`${MODULE} | Dust ending failed:`, err); }
        } else if (spent) fxSacrifice(at, { to: masterPoint(doc) });
        else fxRelease(at);
    });

    // A thrall's Strike hits. PF2e writes the outcome and the target into the attack roll's flags.
    Hooks.on("createChatMessage", (msg) => {
        const ctx = msg.flags?.pf2e?.context;
        if (ctx?.type !== "attack-roll" || !["success", "criticalSuccess"].includes(ctx.outcome)) return;
        if (SUMMONS_ONLY || !fxEnabled() || !canvasUp() || msg.speaker?.scene !== canvas.scene?.id) return;
        if (!msg.visible || (msg.blind && !game.user.isGM)) return; // a hidden roll stays hidden
        const attacker = canvas.scene.tokens.get(msg.speaker?.token);
        if (!attacker || !isThrallToken(attacker)) return;
        const targetUuid = typeof ctx.target?.token === "string" ? ctx.target.token : null;
        const target = targetUuid ? fromUuidSync(targetUuid, { strict: false }) : null;
        if (target?.documentName !== "Token" || target.parent?.id !== canvas.scene.id) return;
        const a = locate(attacker), b = locate(target);
        if (seen(a, attacker) && seen(b, target)) fxStrike(attacker, target, { crit: ctx.outcome === "criticalSuccess" });
    });
}
