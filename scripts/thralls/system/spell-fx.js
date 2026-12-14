// Spell animations: what each of her spells does to the thrall it spends and to whoever it lands on.
// The thrall is a body, so it is never just switched off: a copy of its picture (a puppet, see
// summon-fx) stands in while the spell's films (clip-fx.js) take it apart and carry it to its target, and
// the real token leaves the board. Area spells (Bone Spear, Bony Barrage, Flesh Tsunami, Deathly Scream,
// Necrotic Bomb) also play along the shape that was placed.
//
//   castFx("calcification", thrallDoc, targetDoc)   before executeDelete(thrallDoc.id)
//   castFx("deathlyScream", thrallDoc, null, { radius })
//   areaHint("boneSpear", { x, y })                  where a line or cone will start, before it is drawn
//
// Same manners as the rest: slow and eased, nothing blinks or shakes, no art is bent (puppets move,
// tilt a little, scale evenly and burn away through dissolve masks). Off with Canvas animations off,
// Quiet, or the system's reduced motion (canvas-fx gates every effect).

import { fxKit, fxEnabled, registerFxType, broadcastFx, skipRelease, SUMMONS_ONLY } from "./canvas-fx.js";
import { summonKit } from "./summon-fx.js";
import { sequenceOf, films, schedule, warm, settled } from "./clip-fx.js";

const K = () => fxKit;
const S = () => summonKit;

/** The spells with their own animation, and what each needs. */
export const SPELL_FX = {
    calcification: "target", deadWeight: "target", lifeTap: "target", lifeTapMend: "target", possession: "target", bloodInfusion: "target",
    muscleBarrier: "target", boneBurst: "target", reanimateFoe: "target", bindHeroicSpirit: "master", bodyShield: "master",
    consumeThrall: "master", boneSpear: "shatter", bonyBarrage: "shatter", fleshTsunami: "shatter",
    deathlyScream: "radius", necroticBomb: "radius"
};
/** Area spells drawn on the map after the thrall is spent, by the name the card engine knows them by. */
const AREA_BY_NAME = { "Bone Spear": "boneSpear", "Bony Barrage": "bonyBarrage", "Flesh Tsunami": "fleshTsunami" };

/* ---------------------------------------------------------------- playing and sending */

// A spell is a sequence of films (clip-fx.js, clip-data.js): her casting cue, what the thrall becomes, what
// lands on the target. The thrall's puppet stands in for its token throughout, and the sequence hides it.
// A line or cone is not aimed yet when its thrall is spent, so those spells play in two parts: the cue at
// once, and the events marked "phase": "area" when the shape is drawn, the thrall standing ready between.

/** Sequences are named as the film tool names them. */
const SEQ_ID = { possession: "temporaryPossession" };
const seqOf = (kind) => sequenceOf(SEQ_ID[kind] ?? kind);
const AREA_KINDS = new Set(Object.values(AREA_BY_NAME));
const WAIT = 25; // seconds a thrall stands ready for its line or cone before it is let go
const ready = new Map(); // kind -> { fx, spots, puppet, tokens, over(), keep() }

/** The thrall's puppet fades and the effect ends `after` seconds from now (a shape that was never drawn, films that never came). */
function letGo(fx, puppet, after = 0) {
    const from = fx.age + after;
    let on = true;
    if (puppet) fx.steps.push((age) => { if (on && age > from) puppet.s.alpha = Math.min(puppet.s.alpha, 1 - K().smooth((age - from) / .4)); });
    fx.life = from + .45;
    return () => { on = false; }; // call it to keep the thrall after all
}

function playFilm(kind, seq, { from = null, to = null, master = null, radius = 0 } = {}) {
    const { Fx, mount, canStart, locate } = K();
    if (!canStart()) return false;
    const thrallAt = locate(from) ?? locate(to);
    if (!thrallAt) return false;
    const fx = new Fx(8); // set properly once the films are in
    const lows = [from, to, master].map((d) => Number((d?.document ?? d)?.elevation)).filter(Number.isFinite);
    fx.elevation = lows.length ? Math.min(...lows) : 0;
    const puppet = from?.object ? S().puppet(fx, from) : null;
    if (puppet) fx.root.addChild(puppet.s); // films over the tokens are added after it, so they cover it too
    const spots = { caster: locate(master), thrall: thrallAt, target: locate(to) };
    const tokens = { caster: master?.object ?? null, target: to?.object ?? null };
    let over = false;
    fx.cleanups.push(() => { over = true; if (ready.get(kind)?.fx === fx) ready.delete(kind); });
    mount(fx);
    const area = AREA_KINDS.has(kind) && seq.events.some((ev) => ev.phase === "area");
    const now = area ? (ev) => ev.phase !== "area" : null;
    if (area) ready.set(kind, { fx, spots, puppet, tokens, over: () => over });
    films(seq, now).then((videos) => {
        if (over) return;
        const t0 = fx.age;
        const end = schedule(fx, seq, videos, { t0, spots, puppet, tokens, only: now, fit: { radius: seq.radius && radius ? radius / (seq.radius * canvas.grid.size) : 1 } });
        if (area) { const held = ready.get(kind); if (held?.fx === fx) held.keep = letGo(fx, puppet, WAIT); return; } // unless its shape is drawn first
        fx.life = Math.max(end, t0 + .3) + .1;
        const hides = seq.events.some((ev) => ev.token === "thrall" && ev.do === "hide");
        if (puppet && !hides) letGo(fx, puppet, Math.max(0, end - t0 - .45)); // a sequence that forgot the thrall still lets it go softly
    }).catch((err) => { console.warn(`${K().MODULE} | Spell films failed:`, err); if (!over) letGo(fx, puppet); });
    return true;
}

/** The second part of a line or cone: the events marked "area", along the shape that was drawn. */
function playAreaFilm(kind, seq, geo) {
    const { Fx, mount, canStart } = K();
    const only = (ev) => ev.phase === "area";
    const part = seq.events.filter(only);
    if (!part.length) return false;
    const held = ready.get(kind);
    ready.delete(kind);
    const live = held && !held.over() ? held : null;
    if (!live && !canStart()) return false;
    const fx = live?.fx ?? mount(new Fx(8));
    let over = false;
    fx.cleanups.push(() => { over = true; });
    const origin = { x: geo.x, y: geo.y };
    const far = { x: geo.x + Math.cos(geo.angle) * geo.length, y: geo.y + Math.sin(geo.angle) * geo.length };
    const spots = { caster: live?.spots.caster ?? null, thrall: live?.spots.thrall ?? origin, target: far, origin };
    live?.keep?.();
    fx.life = fx.age + 8; // holds the thrall while the films load
    const puppet = live?.puppet ?? null;
    films(seq, only).then((videos) => {
        if (over) return;
        const t0 = fx.age, first = Math.min(...part.map((ev) => ev.t));
        const end = schedule(fx, seq, videos, { t0, shift: first, spots, puppet, tokens: live?.tokens ?? {}, only, fit: { length: geo.length } });
        fx.life = Math.max(end, t0 + .3) + .1;
        if (puppet && !part.some((ev) => ev.token === "thrall" && ev.do === "hide")) letGo(fx, puppet, Math.max(0, end - t0 - .45));
    }).catch((err) => { console.warn(`${K().MODULE} | Spell films failed:`, err); if (!over) letGo(fx, puppet); });
    return true;
}

/** Play one spell moment here. Thrall-spending ones need the thrall's token still on the board. */
function play(kind, { from = null, to = null, master = null, radius = 0 } = {}) {
    const seq = seqOf(kind);
    return seq ? playFilm(kind, seq, { from, to, master, radius }) : false;
}

function playArea(kind, geo) {
    const seq = seqOf(kind);
    return seq ? playAreaFilm(kind, seq, geo) : false;
}

/**
 * A spell spending `thrall` (a TokenDocument), on every client viewing the scene. Call it right before
 * the thrall is deleted: the usual sacrifice effect is skipped for it, since this one shows its end.
 * `target`: the creature it lands on. `radius` (px): for Deathly Scream and Necrotic Bomb.
 */
export function castFx(kind, thrall, target = null, { radius = 0 } = {}) {
    if (!SPELL_FX[kind] || !globalThis.canvas?.scene) return;
    const masterId = thrall?.flags?.["elouise-toolbox"]?.masterId ?? thrall?.actor?.getFlag?.("elouise-toolbox", "masterId");
    const masterTok = masterId ? game.actors?.get(masterId)?.getActiveTokens?.(false, true)?.find(t => t.parent?.id === canvas.scene.id) : null;
    const id = (d) => (d?.document ?? d)?.id ?? null;
    broadcastFx("spell", { kind, from: id(thrall), to: id(target), master: id(masterTok), radius: Number(radius) || 0 });
}

/** Where the next line or cone of `kind` starts (the spent thrall's spot), so its shape plays from there. */
const hints = new Map();
export function areaHint(kind, point) {
    if (AREA_KINDS.has(kind) && point) hints.set(kind, { x: Number(point.x), y: Number(point.y), time: Date.now() });
}

/** The points of a placed Region or MeasuredTemplate's shape, flat [x, y, x, y, ...] in scene px. */
function shapePoints(doc) {
    try {
        if (doc.documentName === "Region") {
            const polys = doc.polygons ?? doc.object?.polygons ?? [];
            const out = [];
            for (const poly of polys) out.push(...(poly.points ?? []));
            if (out.length) return out;
            for (const s of doc.shapes ?? []) if (s.points?.length) out.push(...s.points);
            return out;
        }
        const shape = doc.object?.shape;
        if (shape?.points?.length) return shape.points.map((v, i) => v + (i % 2 ? doc.y : doc.x));
    } catch { /* fall through */ }
    return [];
}

/**
 * Where a placed line or cone starts and which way it points: the hinted origin (else the shape's own
 * origin field, else its nearest edge), toward the shape's middle; length to its farthest point.
 */
function geometry(kind, doc) {
    const pts = shapePoints(doc);
    if (pts.length < 6) return null;
    let cx = 0, cy = 0;
    const n = pts.length / 2;
    for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cy += pts[i + 1]; }
    cx /= n; cy /= n;
    const hint = hints.get(kind);
    hints.delete(kind);
    const s0 = doc.shapes?.[0];
    let origin = hint && Date.now() - hint.time < 600000 ? hint
        : doc.documentName !== "Region" ? { x: doc.x, y: doc.y }
        : Number.isFinite(s0?.x) && Number.isFinite(s0?.y) && s0.type !== "polygon" ? { x: s0.x, y: s0.y } : null;
    if (!origin) {
        // The shape's vertex nearest its own middle's far side: good enough for a drawn polygon.
        let best = null, bd = -1;
        for (let i = 0; i < pts.length; i += 2) { const d = Math.hypot(pts[i] - cx, pts[i + 1] - cy); if (d > bd) { bd = d; best = { x: pts[i], y: pts[i + 1] }; } }
        origin = best;
    }
    // A hinted origin is the thrall's square; start from the shape's point nearest to it.
    let near = origin, nd = Infinity;
    for (let i = 0; i < pts.length; i += 2) { const d = Math.hypot(pts[i] - origin.x, pts[i + 1] - origin.y); if (d < nd) { nd = d; near = { x: pts[i], y: pts[i + 1] }; } }
    if (nd < canvas.grid.size * 1.5) origin = near;
    const angle = Math.atan2(cy - origin.y, cx - origin.x);
    let length = 0, spread = 0, width = 0;
    for (let i = 0; i < pts.length; i += 2) {
        const dx = pts[i] - origin.x, dy = pts[i + 1] - origin.y, d = Math.hypot(dx, dy);
        const along = dx * Math.cos(angle) + dy * Math.sin(angle), across = -dx * Math.sin(angle) + dy * Math.cos(angle);
        length = Math.max(length, along);
        width = Math.max(width, Math.abs(across) * 2);
        if (d > canvas.grid.size * .5) spread = Math.max(spread, Math.abs(Math.atan2(across, along)));
    }
    if (!(length > 0)) return null;
    return { x: origin.x, y: origin.y, angle, length, spread, width };
}

/**
 * The card engine calls this (Hooks "elouiseToolbox.spellArea") when an area spell's shape is placed.
 * Returns false when this module plays the shape itself, so the engine skips its generic burst.
 */
function onSpellArea({ name, doc } = {}) {
    const kind = AREA_BY_NAME[name];
    if (!kind || !doc) return true;
    const geo = geometry(kind, doc);
    if (!geo) return true;
    broadcastFx("spellArea", { kind, ...geo });
    return false;
}

export function setupSpellFx() {
    // The films that can play, fetched quietly once the world is up (the others wait for their first use).
    setTimeout(() => { if (fxEnabled()) warm(null, SUMMONS_ONLY ? (id) => id.startsWith("rise") : null).catch(() => {}); }, 4000);
    Hooks.on("elouiseToolbox.spellArea", onSpellArea);
    registerFxType("spell", (data, { token, num }) => {
        if (!Object.hasOwn(SPELL_FX, data.kind)) return;
        const from = token(data.from), to = token(data.to), master = token(data.master);
        if (from) {
            skipRelease.add(from.id);
            setTimeout(() => skipRelease.delete(from.id), 10000);
        }
        const { seen, locate } = K();
        const visible = (d) => d && seen(locate(d), d);
        if (!visible(from) && !visible(to)) return;
        play(data.kind, { from: visible(from) ? from : null, to: visible(to) ? to : null, master: visible(master) ? master : null, radius: num(data.radius, 0, 5000) ?? 0 });
    });
    registerFxType("spellArea", (data, { num, dims }) => {
        if (!AREA_KINDS.has(data.kind)) return;
        const big = Math.max(dims.width, dims.height);
        const geo = {
            x: num(data.x, -dims.width, dims.width * 2), y: num(data.y, -dims.height, dims.height * 2), angle: num(data.angle, -7, 7),
            length: num(data.length, 1, big), spread: num(data.spread, 0, 3.2) ?? 0, width: num(data.width, 0, big) ?? 0
        };
        if (geo.x === null || geo.y === null || geo.angle === null || geo.length === null) return;
        const { seen } = K();
        if (!seen({ x: geo.x + Math.cos(geo.angle) * geo.length / 2, y: geo.y + Math.sin(geo.angle) * geo.length / 2 })) return;
        playArea(data.kind, geo);
    });
}

/** For the preview page: play here without sending. */
export const previewSpellFx = { play, playArea, warm, settled };
