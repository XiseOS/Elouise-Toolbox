// Ghost form: while a token's actor carries one of the listed effects (Bind Heroic Spirit by default), its
// token turns spectral until the effect ends: the art at about 70% opacity, a soft lavender haze and a fine
// pale-gold rim around its silhouette, a slow float of a few pixels, faint wisps drifting up off it and a
// calm breathing shimmer. Fades in over 0.8 s when the effect arrives and out over 0.8 s when it leaves.
//
// The token's art is never bent: it only changes opacity and is lifted evenly (the mesh's alpha and
// position). The glow is a separate, recoloured and blurred copy of the art drawn behind it; the wisps are
// soft sprites in front. Both sit in the canvas's primary group at the token's elevation, so fog of war
// hides them with the token, and they take no pointer events (selection, hover and the HUD are untouched).
//
// Every client draws its own copy from the documents it already has: item create/update/delete hooks on
// the actor, the token's draw and refresh, and a full pass on canvasReady (so a reload or a scene change
// puts it back). Off with "Canvas animations" off; still (no float, no wisps, no shimmer) with "Quiet" or
// the system's reduced motion.

import { NECRO_EFFECTS, isNecroEffect } from "./effect-catalog.js";
import { fxKit, reducedMotion, switchNow, SUMMONS_ONLY } from "./canvas-fx.js";
import { comesAlong } from "../../nova/carry.mjs";
import { isSpiritToken } from "./spirit-form.js"; // her lasting spirit form; it takes over a token it shows on

const MODULE = "elouise-toolbox";

/** World setting: which effects make a token ghostly (comma-separated slugs, names or effect-catalog keys). */
export const GHOST_SETTING = "ghostFormEffects";
/**
 * Bind Heroic Spirit (her spell; the catalog key matches the official PF2e effect and our own copy) and
 * Puppeted Corpse (Final Union: her heroic spirit carries her fallen body).
 */
export const DEFAULT_GHOST_EFFECTS = "bindHeroicSpirit, puppeted-corpse";

const FADE = 0.8;          // seconds in and out
const ALPHA = 0.7;         // the art's opacity at full ghost
const LIFT = 1, BOB = 3, PERIOD = 3.2; // px at a 100 px grid: always this high, bobs up this much more, this slowly
const LAVENDER = 0xc8b8ff, SILVER = 0xe6e0ff, PALE_GOLD = 0xead6a0;
const TAU = Math.PI * 2;

const K = () => fxKit; // canvas-fx finishes loading first

/* ---------------------------------------------------------------- which effects */

let listCache = null;
/** The configured list, lower-cased, each entry resolved to an effect-catalog key when it names one. */
function ghostList() {
    let raw = DEFAULT_GHOST_EFFECTS;
    try { raw = game.settings.get(MODULE, GHOST_SETTING) ?? raw; } catch { /* not registered (preview page) */ }
    if (listCache?.raw === raw) return listCache.entries;
    const keys = new Map(Object.keys(NECRO_EFFECTS).map(k => [k.toLowerCase(), k]));
    const entries = String(raw).split(/[,;\n]+/).map(s => s.trim()).filter(Boolean)
        .map(s => ({ text: s.toLowerCase(), key: keys.get(s.toLowerCase()) ?? null }));
    listCache = { raw, entries };
    return entries;
}

const slugify = (s) => String(s ?? "").toLowerCase().replace(/^(spell )?effect:\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Does this item turn its actor ghostly? Effects and conditions only (never the spell itself). */
export function isGhostItem(item) {
    if (!item || !["effect", "condition"].includes(item.type) || item.isExpired === true) return false;
    const slug = String(item.system?.slug ?? item.slug ?? "").toLowerCase();
    const name = String(item.name ?? "").toLowerCase();
    const bare = slugify(name);
    return ghostList().some(e => (e.key && isNecroEffect(item, e.key))
        || e.text === slug || e.text === name || slugify(e.text) === bare || (slug && slugify(e.text) === slug));
}
export const isGhostActor = (actor) => !!actor?.items?.some?.(isGhostItem);

/* ---------------------------------------------------------------- gates */

function allowed() {
    if (SUMMONS_ONLY) return false; // all but the summon animations are off for now (canvas-fx.js)
    try { return game.settings.get(MODULE, "canvasAnimations") !== false; } catch { return false; }
}
export function still() {
    try { if (switchNow("deckQuiet")) return true; } catch { /* default */ }
    return reducedMotion();
}

/* ---------------------------------------------------------------- layers in the primary group */

export function primaryGroup() {
    const P = globalThis.foundry?.canvas?.groups?.PrimaryCanvasGroup;
    const p = canvas.primary;
    return p && P && p instanceof P ? p : null;
}
/** Is an emote (Gambit's Emote Bar, through Sequencer) hiding this token to play a moving copy of it? Those emotes set
 *  the token's own opacity to 0 for their length; we keep our rest values and step aside, instead of fading out. */
export function emoteHides(obj) {
    if (obj?.document?.alpha !== 0) return false;
    try {
        return !!globalThis.Sequencer?.EffectManager?.getEffects?.({ source: obj })?.some?.(e => String(e?.data?.name ?? "").startsWith("emoteBar"));
    } catch { return false; }
}

/** A container at the token's elevation, just under (`offset` -1) or over (+1) the token sort layer. */
export function layer(offset) {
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
    } else if (offset < 0 && canvas.primary) canvas.primary.addChild(c);       // preview page: under the tokens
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
    s.filters = [cm, bf]; // a filtered sprite composites with normal blending: a soft veil that reads on light maps too
    s.alpha = 0;
    return { s, bf, blur, filters: [cm, bf] };
}

/* ---------------------------------------------------------------- one ghost per token */

/** tokenId → state */
const ghosts = new Map();
comesAlong(id => { const g = ghosts.get(id); return g && [g.haze.s, g.rim.s]; });   // Nova's chains tug at it: its glow goes along
let ticker = null, clock = 0;

/** For tests and debugging: the ghost state of a token on this scene (null when none). */
export function ghostState(tokenId) {
    const g = ghosts.get(tokenId);
    return g ? { on: g.on, fade: g.k, wisps: g.wisps.length } : null;
}

function make(id, shown) {
    const back = layer(-1), front = layer(+1);
    const haze = silhouette(LAVENDER, 14), rim = silhouette(PALE_GOLD, 3.5);
    back.addChild(haze.s, rim.s);
    const g = { id, on: true, k: shown ? 1 : 0, back, front, haze, rim, wisps: [], spawn: 0, mesh: null, home: null, last: null, base: 1, lastAlpha: null, phase: Math.random() * 10 };
    ghosts.set(id, g);
    start();
    return g;
}

export function tokenObject(id) {
    const obj = canvas.tokens?.get?.(id) ?? canvas.scene?.tokens?.get(id)?.object;
    return obj && !obj.destroyed ? obj : null;
}

/** Hand the token back exactly as Foundry draws it, and drop our drawing. */
function finish(g, { restore = true } = {}) {
    ghosts.delete(g.id);
    const m = g.mesh;
    if (restore && m && !m.destroyed) {
        if (g.home && g.last && m.position.x === g.last.x && m.position.y === g.last.y) m.position.set(g.home.x, g.home.y);
        if (g.lastAlpha !== null && m.alpha === g.lastAlpha) m.alpha = g.base;
        const obj = tokenObject(g.id);
        obj?.renderFlags?.set?.({ refreshState: true, refreshMesh: true, refreshPosition: true });
    }
    for (const part of [g.haze, g.rim]) {
        const fl = part.filters;
        if (!part.s.destroyed) part.s.filters = null;
        for (const f of fl) { try { f.destroy(); } catch { /* already gone */ } }
    }
    for (const c of [g.back, g.front]) {
        if (c && !c.destroyed) { c.parent?.removeChild(c); c.destroy({ children: true }); } // shared textures stay
    }
    if (!ghosts.size) stop();
}

/** Let go of a token at once (spirit-form.js is taking it over). */
export function releaseGhost(id) { const g = ghosts.get(id); if (g) finish(g); }

/** Put the token and its glow where they belong for this moment (no time passes). */
function pose(g, dt) {
    const obj = tokenObject(g.id);
    const m = obj?.mesh;
    const doc = obj?.document ?? canvas.scene?.tokens?.get(g.id);
    if (!m || m.destroyed || !m.texture) { g.back.visible = g.front.visible = false; return null; }
    const calm = still();
    const e = K().smooth(g.k);
    const u = (canvas.grid?.size ?? 100) / 100;

    // Foundry moved or re-faded the art since our last frame (a refresh, a move, a redraw): take its values as the new rest.
    if (g.mesh !== m || !g.last || m.position.x !== g.last.x || m.position.y !== g.last.y) g.home = { x: m.position.x, y: m.position.y };
    if (g.mesh !== m || g.lastAlpha === null || m.alpha !== g.lastAlpha) {
        g.emote = emoteHides(obj);
        if (!g.emote) g.base = m.alpha;
    }
    g.mesh = m;
    if (g.emote) { g.back.visible = g.front.visible = false; g.lastAlpha = m.alpha; return null; }   // the emote's copy of the token plays; Foundry's opacity stays

    const t = clock + g.phase;
    const lift = e * u * (LIFT + (calm ? 0 : BOB * (1 + Math.sin(t * TAU / PERIOD)) / 2)); // never below its rest
    const y = g.home.y - lift;
    m.position.set(g.home.x, y);
    g.last = { x: g.home.x, y };
    const shimmer = calm ? 0 : .035 * Math.sin(t * TAU / 3.7);
    m.alpha = g.base * (1 - e * (1 - ALPHA - shimmer));
    g.lastAlpha = m.alpha;

    const vis = m.visible !== false && m.renderable !== false && obj.visible !== false && g.base > 0;
    g.back.visible = g.front.visible = vis;
    const elev = doc?.elevation ?? 0;
    for (const c of [g.back, g.front]) {
        if (c.elevation !== undefined && c.elevation !== elev && primaryGroup()) { c.elevation = elev; c.parent.sortDirty = true; }
    }

    // The glow: copies of the art (same picture, anchor, turn and mirror), scaled evenly a touch larger.
    const zoom = Math.abs(canvas.stage?.scale?.x ?? 1) || 1;
    const breathe = calm ? 1 : .85 + .15 * Math.sin(t * TAU / 4.3);
    const glint = calm ? 1 : .8 + .2 * Math.sin(t * TAU / 5.9 + 1.3);
    for (const [part, grow, peak, wave] of [[g.haze, 1.07, .44, breathe], [g.rim, 1.03, .5, glint]]) {
        const s = part.s;
        if (s.texture !== m.texture) s.texture = m.texture;
        s.anchor.set(m.anchor?.x ?? .5, m.anchor?.y ?? .5);
        s.position.set(g.home.x, y);
        s.rotation = m.rotation ?? 0;
        s.scale.set(m.scale.x * grow, m.scale.y * grow);
        s.alpha = peak * e * wave * (g.base || 1);
        part.bf.blur = part.blur * u * zoom;
    }

    if (dt > 0) wisps(g, dt, { x: g.home.x, y, size: Math.max(Math.abs(m.width), Math.abs(m.height)) || 100 * u, e, u, calm, vis });
    return m;
}

/** Faint wisps rising off the token and thinning out; spawned at the token's current place, so a moving ghost trails them. */
function wisps(g, dt, { x, y, size, e, u, calm, vis }) {
    const { textures, rand, pick, swell, ADD } = K();
    const tex = textures();
    if (g.on && !calm && vis) {
        g.spawn -= dt;
        while (g.spawn <= 0) {
            g.spawn += 1 / (1.6 * Math.max(1, size / (100 * u)));
            if (g.wisps.length > 24) break;
            const mote = Math.random() < .3;
            const s = new PIXI.Sprite(mote ? tex.mote : tex.glow);
            s.anchor.set(.5);
            s.blendMode = ADD();
            s.tint = mote ? pick([SILVER, PALE_GOLD]) : pick([LAVENDER, LAVENDER, SILVER, PALE_GOLD]);
            s.alpha = 0;
            g.front.addChild(s);
            const w = mote ? rand(4, 7) * u : size * rand(.14, .22);
            g.wisps.push({
                s, mote, x: x + rand(-.3, .3) * size, y: y + rand(-.28, .12) * size,
                vy: -rand(14, 24) * u, sway: rand(2, 5) * u, ph: rand(0, TAU), age: 0, life: rand(2.2, 3.4),
                w: w / ((mote ? tex.mote : tex.glow).width || 64), stretch: mote ? 1 : rand(1.8, 2.6),
                peak: mote ? rand(.4, .6) : rand(.2, .32)
            });
        }
    }
    for (let i = g.wisps.length - 1; i >= 0; i--) {
        const p = g.wisps[i];
        p.age += dt;
        const t = p.age / p.life;
        if (t >= 1 || p.s.destroyed) {
            if (!p.s.destroyed) { p.s.parent?.removeChild(p.s); p.s.destroy(); }
            g.wisps.splice(i, 1);
            continue;
        }
        p.y += p.vy * dt;
        p.s.position.set(p.x + Math.sin(p.ph + p.age * 1.3) * p.sway, p.y);
        const grow = 1 + .5 * t;
        p.s.scale.set(p.w * grow * (p.mote ? 1 : .8), p.w * grow * p.stretch);
        p.s.alpha = p.peak * swell(t, .3, .5) * e;
    }
}

function tick() {
    if (!canvas?.ready) return;
    const dt = Math.min(ticker?.deltaMS || 16, 50) / 1000; // a stalled tab resumes where it was
    clock += dt;
    const on = allowed();
    for (const g of [...ghosts.values()]) {
        const want = g.on && on;
        g.k = Math.max(0, Math.min(1, g.k + (want ? dt : -dt) / FADE));
        try { pose(g, dt); } catch (err) { console.warn(`${MODULE} | Ghost form failed:`, err); finish(g); continue; }
        if (!want && g.k <= 0) finish(g);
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

/* ---------------------------------------------------------------- following the documents */

/** Turn the ghost on or off for one token on this scene. `shown`: appear at full strength (a reload, a scene change). */
export function syncGhostToken(doc, { shown = false } = {}) {
    if (!doc || !canvas?.ready || doc.parent?.id !== canvas.scene?.id) return;
    const want = allowed() && isGhostActor(doc.actor) && !isSpiritToken(doc);
    const g = ghosts.get(doc.id);
    if (g) g.on = want;
    else if (want) make(doc.id, shown);
}

/** Every token of this actor on this scene. */
export function syncGhostActor(actor) {
    if (!actor || !canvas?.ready) return;
    const docs = actor.isToken && actor.token ? [actor.token]
        : (canvas.scene?.tokens?.filter?.(t => t.actorLink && t.actorId === actor.id) ?? []);
    for (const doc of docs) syncGhostToken(doc);
}

/** The whole scene, from the effects as they are now. */
export function syncGhostForms({ shown = false } = {}) {
    if (!canvas?.ready || !canvas.scene) return;
    for (const id of ghosts.keys()) if (!canvas.scene.tokens.get(id)) finish(ghosts.get(id), { restore: false });
    for (const doc of canvas.scene.tokens) syncGhostToken(doc, { shown });
}

/** Drop every ghost at once without fading (canvas torn down). */
export function endGhostForms({ restore = false } = {}) {
    for (const g of [...ghosts.values()]) finish(g, { restore });
    stop();
}

let resyncTimer = null;
const resyncSoon = () => { clearTimeout(resyncTimer); resyncTimer = setTimeout(() => syncGhostForms(), 150); };

export function registerGhostFormSetting() {
    game.settings.register(MODULE, GHOST_SETTING, {
        name: "Ghost form effects",
        hint: `While a creature has one of these effects, its token turns spectral (see-through, a soft lavender and gold glow, a slow float, rising wisps) until the effect ends. Comma-separated effect slugs or names, e.g. "puppeted-corpse, Effect: Bind Heroic Spirit". Default: ${DEFAULT_GHOST_EFFECTS}.`,
        scope: "world",
        config: true,
        type: String,
        default: DEFAULT_GHOST_EFFECTS,
        onChange: () => { listCache = null; syncGhostForms(); }
    });
}

export function setupGhostForms() {
    const onItem = (item) => {
        const actor = item?.parent;
        if (actor?.documentName !== "Actor") return;
        setTimeout(() => syncGhostActor(actor), 0); // after the actor's items are up to date
    };
    // Bind Heroic Spirit's cast ends with the warlord diving into her about 2.5 s in; the ghost look waits for that.
    const castLead = (item) => /bind[- ]heroic[- ]spirit/i.test(`${item?.system?.slug ?? ""} ${item?.name ?? ""}`) ? 2400 : 0;
    Hooks.on("createItem", (item) => { const wait = castLead(item); if (wait) setTimeout(() => onItem(item), wait); else onItem(item); });
    Hooks.on("updateItem", onItem);
    Hooks.on("deleteItem", onItem);
    Hooks.on("updateToken", (doc, changes) => {
        if (["delta", "actorId", "actorLink"].some(k => k in (changes ?? {}))) setTimeout(() => syncGhostToken(doc), 0);
    });
    Hooks.on("drawToken", (token) => setTimeout(() => syncGhostToken(token.document, { shown: true }), 0));
    Hooks.on("refreshToken", (token) => {
        const g = ghosts.get(token.document?.id);
        if (g) { try { pose(g, 0); } catch { /* the next frame tries again */ } }
    });
    Hooks.on("deleteToken", (doc) => { const g = ghosts.get(doc.id); if (g) finish(g, { restore: false }); });
    // Effects that run out with time (PF2e marks them expired when it doesn't delete them).
    Hooks.on("updateWorldTime", resyncSoon);
    Hooks.on("updateCombat", resyncSoon);
    Hooks.on("canvasTearDown", () => endGhostForms());
    Hooks.on("canvasReady", () => syncGhostForms({ shown: true }));
    if (canvas?.ready) syncGhostForms({ shown: true });
}
