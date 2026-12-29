// Lasting summon glow: a subtle, living gold light around a summon's token for as long as it stands on the
// board (the Perfected Thrall, her masterwork). A faint fine gold rim and a soft warm glow around its own
// silhouette, breathing slowly (about 3.6 s), and now and then a faint gold mote drifting up off it.
// Much dimmer than the summoning's aura: ambient, never competing with the art or with the selection and
// hover highlights.
//
// The token's art is never touched (no alpha, no position, no filter on it). The glow is two recoloured,
// blurred copies of the art drawn behind it, scaled evenly a touch larger; the motes are soft sprites in front.
// Both sit in the canvas's primary group at the token's elevation (as ghost-form.js), so fog of war hides
// them with the token, and they take no pointer events (selection, hover and the HUD are untouched).
//
// Every client draws its own from the token documents it has: the token's draw and refresh, its deletion,
// and a full pass on canvasReady (a reload or a scene change puts it back). It belongs to the summons, so it
// plays even while canvas-fx.js has SUMMONS_ONLY on. Off with "Canvas animations" off; a still, faint glow
// (no breathing, no motes) with "Quiet" or the system's reduced motion.
//
// Hand-off: while the summoning holds the token hidden, the glow waits. summon-fx.js calls summonGlowHandoff
// when its aura starts to fade, and the lasting glow comes up over that same time (a summoning with no aura:
// it comes up when the token is handed back).

import { fxKit, reducedMotion, switchNow } from "./canvas-fx.js";
import { riseKind, summonHolds } from "./summon-fx.js";
import { comesAlong } from "../../nova/carry.mjs";

const MODULE = "elouise-toolbox";

/**
 * Which summons keep a glow (keys are summon-fx.js riseKind names), and how it looks: `colour` the soft glow,
 * `rim` the fine rim, `haze` / `rimA` their opacity at the top of a breath (the summoning's aura peaks at
 * .5 / .7), `period` s per breath, `motes` per second (0: none).
 */
export const LASTING_GLOWS = {
    perfected: { colour: 0xf4d88a, rim: 0xfbe9bf, haze: .32, rimA: .4, period: 3.6, motes: .35 }
};

const FADE = 0.8;          // seconds in and out (when no summoning hands over)
const WAIT_MAX = 12;       // s: never wait longer than this for a summoning that went quiet
const TAU = Math.PI * 2;
const K = () => fxKit;     // canvas-fx finishes loading first

/** The glow a token should keep, or null. Only the necromancer's own summons. */
export function lastingGlowOf(doc) {
    if (!doc || !K().isThrallToken(doc)) return null;
    return LASTING_GLOWS[riseKind(doc)] ?? null;
}

/* ---------------------------------------------------------------- gates */

function allowed() {
    try { return game.settings.get(MODULE, "canvasAnimations") !== false; } catch { return false; }
}
/** The same, asked on every frame. */
const allowedNow = () => { try { return switchNow("canvasAnimations") !== false; } catch { return false; } };
function still() {
    try { if (switchNow("deckQuiet")) return true; } catch { /* default */ }
    return reducedMotion();
}

/* ---------------------------------------------------------------- layers in the primary group */

function primaryGroup() {
    const P = globalThis.foundry?.canvas?.groups?.PrimaryCanvasGroup;
    const p = canvas.primary;
    return p && P && p instanceof P ? p : null;
}
/** A container at the token's elevation, just under (`offset` -1) or over (+1) the token sort layer. */
function layer(offset) {
    const c = new PIXI.Container();
    c.eventMode = "none";
    c.interactiveChildren = false;
    const primary = primaryGroup();
    if (primary) {
        const TOKENS = globalThis.foundry.canvas.groups.PrimaryCanvasGroup.SORT_LAYERS?.TOKENS ?? 700;
        c.sortLayer = TOKENS + offset;
        c.sort = 0;
        c.zIndex = 0;
        c.elevation = 0;
        primary.addChild(c);
        primary.sortDirty = true;
    } else if (offset < 0 && canvas.primary) canvas.primary.addChildAt(c, 0);   // preview page: under the tokens
    else (canvas.interface ?? canvas.stage).addChild(c);                       // preview page: over them
    return c;
}

/** A recoloured copy of the art (the silhouette in one colour, alpha kept), blurred. */
function silhouette(colour, blur) {
    const s = new PIXI.Sprite(PIXI.Texture.EMPTY);
    const cm = new PIXI.ColorMatrixFilter();
    const r = ((colour >> 16) & 255) / 255, g = ((colour >> 8) & 255) / 255, b = (colour & 255) / 255;
    cm.matrix = [0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, 1, 0];
    const bf = new PIXI.BlurFilter(blur, 3);
    bf.repeatEdgePixels = false;
    s.filters = [cm, bf];
    s.alpha = 0;
    return { s, bf, blur, filters: [cm, bf] };
}

/* ---------------------------------------------------------------- one glow per token */

/** tokenId → state */
const glows = new Map();
comesAlong(id => { const g = glows.get(id); return g && [g.haze.s, g.rim.s]; });   // Nova's chains tug at it: its glow goes along
let ticker = null, clock = 0;

/** For tests and debugging: the glow state of a token on this scene (null when none). */
export function summonGlowState(tokenId) {
    const g = glows.get(tokenId);
    return g ? { on: g.on, fade: g.k, waiting: g.wait > 0, motes: g.motes.length } : null;
}

function make(id, look, { shown = false } = {}) {
    const back = layer(-1), front = layer(+1);
    const haze = silhouette(look.colour, 12), rim = silhouette(look.rim, 2.5);
    back.addChild(haze.s, rim.s);
    // A summoning holds the token hidden: wait for it (or for its hand-off) before coming up.
    const wait = !shown && summonHolds(id) ? WAIT_MAX : 0;
    const g = { id, look, on: true, k: shown ? 1 : 0, fadeIn: FADE, wait, back, front, haze, rim, motes: [], spawn: 1 + Math.random() * 2, phase: Math.random() * 10 };
    glows.set(id, g);
    start();
    return g;
}

function tokenObject(id) {
    const obj = canvas.tokens?.get?.(id) ?? canvas.scene?.tokens?.get(id)?.object;
    return obj && !obj.destroyed ? obj : null;
}

/** Drop our drawing (the token itself was never touched). */
function finish(g) {
    glows.delete(g.id);
    for (const part of [g.haze, g.rim]) {
        if (!part.s.destroyed) part.s.filters = null;
        for (const f of part.filters) { try { f.destroy(); } catch { /* already gone */ } }
    }
    for (const c of [g.back, g.front]) {
        if (c && !c.destroyed) { c.parent?.removeChild(c); c.destroy({ children: true }); } // shared textures stay
    }
    if (!glows.size) stop();
}

/** Put the glow where the token is drawn, at this moment's strength. */
function pose(g, dt) {
    const obj = tokenObject(g.id);
    const m = obj?.mesh;
    const doc = obj?.document ?? canvas.scene?.tokens?.get(g.id);
    if (!m || m.destroyed || !m.texture) { g.back.visible = g.front.visible = false; return; }
    const calm = still();
    const e = K().smooth(g.k);
    const u = (canvas.grid?.size ?? 100) / 100;

    const vis = m.visible !== false && m.renderable !== false && obj.visible !== false && (obj.document?.alpha ?? 1) > 0;
    g.back.visible = g.front.visible = vis && e > 0;
    const elev = doc?.elevation ?? 0;
    for (const c of [g.back, g.front]) {
        if (c.elevation !== undefined && c.elevation !== elev && primaryGroup()) { c.elevation = elev; c.parent.sortDirty = true; }
    }

    const t = clock + g.phase, L = g.look;
    const breathe = calm ? .85 : .7 + .3 * (.5 + .5 * Math.sin(t * TAU / L.period));
    const glint = calm ? .85 : .8 + .2 * Math.sin(t * TAU / (L.period * 1.6) + 1.3);
    const zoom = Math.abs(canvas.stage?.scale?.x ?? 1) || 1;
    const fade = (obj.alpha ?? 1) * (doc?.alpha ?? 1);   // a token Foundry draws faded (hidden, for the GM) keeps it faint too
    for (const [part, grow, peak, wave] of [[g.haze, 1.07, L.haze, breathe], [g.rim, 1.025, L.rimA, glint]]) {
        const s = part.s;
        if (s.texture !== m.texture) s.texture = m.texture;
        s.anchor.set(m.anchor?.x ?? .5, m.anchor?.y ?? .5);
        s.position.copyFrom(m.position);
        s.rotation = m.rotation ?? 0;
        s.scale.set(m.scale.x * grow, m.scale.y * grow);
        s.alpha = peak * e * wave * fade;
        part.bf.blur = part.blur * u * zoom;
    }
    if (dt > 0) motes(g, dt, { x: m.position.x, y: m.position.y, size: Math.max(Math.abs(m.width), Math.abs(m.height)) || 100 * u, e, u, calm, vis });
}

/** Now and then a faint gold mote drifts up off the token and thins out. */
function motes(g, dt, { x, y, size, e, u, calm, vis }) {
    const { textures, rand, swell, ADD } = K();
    if (g.on && !calm && vis && g.look.motes > 0 && e > .5) {
        g.spawn -= dt;
        if (g.spawn <= 0 && g.motes.length < 4) {
            g.spawn = rand(.6, 1.4) / g.look.motes;
            const tex = textures().mote;
            const s = new PIXI.Sprite(tex);
            s.anchor.set(.5);
            s.blendMode = ADD();
            s.tint = g.look.rim;
            s.alpha = 0;
            g.front.addChild(s);
            const a = rand(0, TAU), r = size * rand(.3, .46);
            g.motes.push({ s, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * .9, vy: -rand(9, 15) * u, sway: rand(2, 4) * u, ph: rand(0, TAU),
                age: 0, life: rand(1.8, 2.6), w: rand(3, 4.5) * u / (tex.width || 64), peak: rand(.3, .45) });
        }
    }
    for (let i = g.motes.length - 1; i >= 0; i--) {
        const p = g.motes[i];
        p.age += dt;
        const t = p.age / p.life;
        if (t >= 1 || p.s.destroyed) {
            if (!p.s.destroyed) { p.s.parent?.removeChild(p.s); p.s.destroy(); }
            g.motes.splice(i, 1);
            continue;
        }
        p.y += p.vy * dt;
        p.s.position.set(p.x + Math.sin(p.ph + p.age * 1.4) * p.sway, p.y);
        p.s.scale.set(p.w * (1 - .3 * t));
        p.s.alpha = p.peak * swell(t, .25, .5) * e;
    }
}

function tick() {
    if (!canvas?.ready) return;
    const dt = Math.min(ticker?.deltaMS || 16, 50) / 1000; // a stalled tab resumes where it was
    clock += dt;
    const on = allowedNow();
    for (const g of [...glows.values()]) {
        if (g.wait > 0) {
            g.wait -= dt;
            if (!summonHolds(g.id)) { g.wait = 0; g.fadeIn = FADE; }  // handed back without a hand-off (no aura)
        }
        const want = g.on && on && g.wait <= 0;
        g.k = Math.max(0, Math.min(1, g.k + (want ? dt / g.fadeIn : -dt / FADE)));
        try { pose(g, dt); } catch (err) { console.warn(`${MODULE} | Summon glow failed:`, err); finish(g); continue; }
        if (!want && g.wait <= 0 && g.k <= 0) finish(g);   // gone, or animations off (main.js syncs them back on)
    }
}
function start() {
    if (ticker || !canvas?.app?.ticker) return;
    ticker = canvas.app.ticker;
    // NORMAL priority: after Foundry applies its render flags (OBJECTS), before the frame is drawn (LOW).
    ticker.add(tick, null, PIXI.UPDATE_PRIORITY?.NORMAL ?? 0);
}
function stop() {
    ticker?.remove(tick);
    ticker = null;
}

/* ---------------------------------------------------------------- the summoning hands over */

/**
 * The summoning's aura starts to fade now, over `seconds`: the lasting glow comes up over the same time.
 * Called by summon-fx.js (formAura); does nothing for a token that keeps no glow.
 */
export function summonGlowHandoff(tokenId, seconds = FADE) {
    const doc = canvas.scene?.tokens?.get(tokenId);
    const look = lastingGlowOf(doc);
    if (!look || !allowed()) return;
    const g = glows.get(tokenId) ?? make(tokenId, look);
    g.on = true;
    g.wait = 0;
    g.fadeIn = Math.max(.1, Number(seconds) || FADE);
}

/* ---------------------------------------------------------------- following the documents */

/** Turn the glow on or off for one token on this scene. `shown`: appear at full strength (a reload, a scene change). */
export function syncSummonGlowToken(doc, { shown = false } = {}) {
    if (!doc || !canvas?.ready || doc.parent?.id !== canvas.scene?.id) return;
    const look = allowed() ? lastingGlowOf(doc) : null;
    const g = glows.get(doc.id);
    if (g) { g.on = !!look; if (look) g.look = look; }
    else if (look) make(doc.id, look, { shown: shown && !summonHolds(doc.id) });
}

/** The whole scene. */
export function syncSummonGlows({ shown = false } = {}) {
    if (!canvas?.ready || !canvas.scene) return;
    for (const id of glows.keys()) if (!canvas.scene.tokens.get(id)) finish(glows.get(id));
    for (const doc of canvas.scene.tokens) syncSummonGlowToken(doc, { shown });
}

/** Drop every glow at once without fading (canvas torn down). */
export function endSummonGlows() {
    for (const g of [...glows.values()]) finish(g);
    stop();
}

export function setupSummonGlows() {
    Hooks.on("drawToken", (token) => setTimeout(() => syncSummonGlowToken(token.document, { shown: true }), 0));
    Hooks.on("refreshToken", (token) => {
        const g = glows.get(token.document?.id);
        if (g) { try { pose(g, 0); } catch { /* the next frame tries again */ } }
    });
    Hooks.on("updateToken", (doc, changes) => {
        if (["name", "flags", "actorId"].some(k => k in (changes ?? {}))) setTimeout(() => syncSummonGlowToken(doc), 0);
    });
    Hooks.on("deleteToken", (doc) => { const g = glows.get(doc.id); if (g) finish(g); });
    Hooks.on("canvasTearDown", () => endSummonGlows());
    Hooks.on("canvasReady", () => syncSummonGlows({ shown: true }));
    if (canvas?.ready) syncSummonGlows({ shown: true });
}
