// Clip player. The spell animations are short films with their own transparency (assets/fx/clips/*.webm,
// drawn and rendered by tools/fxlab). A sequence (clip-data.js, written by the same tool) says which film
// plays where and when: on the caster, the thrall or the target, travelling between them, turned to face
// one of them, over the tokens or on the ground under them. This file places, turns, moves and times them.
//
// Films are plain alpha video: nothing here bends or tints them; a line or cone is scaled evenly to its length. A film whose part name ends in "_g" lies
// on the ground under the tokens; "split" puts its far half behind the tokens and its near half in front.

import { fxKit } from "./canvas-fx.js";
import { CLIPS, SEQUENCES } from "./clip-data.js";

const K = () => fxKit;
const EASE = { in: (t) => t * t, out: (t) => 1 - (1 - t) * (1 - t), io: (t) => t * t * (3 - 2 * t), lin: (t) => t };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export const hasSequence = (id) => Object.hasOwn(SEQUENCES, id);
export const sequenceOf = (id) => SEQUENCES[id] ?? null;

const clipUrl = (name) => `${globalThis.__elouiseAssetBase ?? `modules/${K().MODULE}/`}assets/fx/clips/${name}.webm`;

/* ---------------------------------------------------------------- films */

// Each file is fetched once and kept in memory, so every showing starts at once and can run beside
// another showing of the same film. A showing gets its own <video>; PIXI unloads it with its texture.
const files = new Map(); // name -> Promise<object URL | null>

function fileOf(name) {
    let got = files.get(name);
    if (!got) {
        got = fetch(clipUrl(name)).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null);
        files.set(name, got);
    }
    return got;
}

async function loadVideo(name) {
    const src = await fileOf(name);
    if (!src) throw new Error(`clip is missing: ${name}`);
    return new Promise((resolve, reject) => {
        const v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.preload = "auto";
        v.loop = false;
        const done = (ok) => {
            v.removeEventListener("loadeddata", yes);
            v.removeEventListener("error", no);
            clearTimeout(timer);
            ok ? resolve(v) : reject(new Error(`clip did not load: ${name}`));
        };
        const yes = () => done(true), no = () => done(false);
        const timer = setTimeout(() => done(v.readyState >= 2), 4000);
        v.addEventListener("loadeddata", yes);
        v.addEventListener("error", no);
        v.src = src;
        v.load();
    });
}

// The preview page (globalThis.__fxClipSeek) steps the effect clock by hand to film exact frames: there a film
// does not play by itself, each step seeks it to the effect's time, and settled() waits for those frames.
const seeking = new Set(), showing = new Set();
export function settled() {
    return Promise.all([...seeking].map((v) => new Promise((res) => {
        const done = () => { seeking.delete(v); res(); };
        if (!v.seeking) return done();
        v.addEventListener("seeked", done, { once: true });
        setTimeout(done, 500);
    }))).then(() => { for (const base of showing) base.update(); });
}

/** Fetch films ahead of their first use, one after another: one sequence's, or those of every sequence `only(id)` accepts. */
export async function warm(id = null, only = null) {
    for (const seq of id ? [SEQUENCES[id]] : Object.keys(SEQUENCES).filter((k) => !only || only(k)).map((k) => SEQUENCES[k])) {
        if (!seq) continue;
        for (const name of partsOf(seq)) await fileOf(name);
    }
}

/** Every film a sequence needs: each clip and, where it exists, its ground part. */
function partsOf(seq) {
    const out = new Set();
    for (const ev of seq.events) {
        if (!ev.clip) continue;
        if (CLIPS[ev.clip]) out.add(ev.clip);
        if (ev.ground !== false && CLIPS[ev.clip + "_g"]) out.add(ev.clip + "_g");
    }
    return [...out];
}

/* ---------------------------------------------------------------- where and which way */

/**
 * A playing sequence's geometry: the three places by name, and the size of a square.
 * `scale` enlarges the films that are tied to the spell's reach (its area), `grid` is one square in px.
 */
function placer(spots, grid) {
    const pt = (name) => spots[name] ?? spots.thrall ?? spots.target ?? spots.caster;
    const at = (ev, t, anchor = "center") => {
        let p;
        if (ev.from && ev.to) {
            const a = pt(ev.from), b = pt(ev.to), mv = ev.move ?? {};
            const k = (EASE[mv.ease] ?? EASE.io)(clamp01((t - ev.t) / (mv.dur ?? .5)));
            p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k - (mv.arc ?? 0) * grid * 4 * k * (1 - k) };
        } else p = { ...((anchor !== "center" && (ev.at ?? "thrall") === "thrall" && spots.origin) || pt(ev.at ?? "thrall")) }; // a line or cone starts at the shape's own origin
        if (ev.toward) {
            const o = pt(ev.toward.who), dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1;
            p.x += dx / d * ev.toward.dist * grid;
            p.y += dy / d * ev.toward.dist * grid;
        }
        if (ev.offset) { p.x += ev.offset[0] * grid; p.y += ev.offset[1] * grid; }
        return p;
    };
    const facing = (ev) => {
        if (!ev.face) return (ev.rot ?? 0) * Math.PI / 180;
        const src = (ev.at ?? "thrall") === "thrall" && !ev.from && spots.origin ? spots.origin : pt(ev.from ?? ev.at ?? "thrall"), dst = pt(ev.face);
        return Math.atan2(dst.y - src.y, dst.x - src.x);
    };
    return { at, facing, pt };
}

/* ---------------------------------------------------------------- one film on the board */

function showPart(fx, name, ev, video, geo, fit) {
    const meta = CLIPS[name], ground = name.endsWith("_g");
    const layer = (!ground && ev.layer) || meta.layer || (ground ? "under" : "over");
    const base = PIXI.BaseTexture.from(video, { resourceOptions: { autoPlay: false, autoLoad: true } });
    const w = video.videoWidth || meta.size, h = video.videoHeight || meta.size;
    const anchor = meta.anchor ?? "center";
    // its size: the squares its canvas covers, the event's own scale, and the spell's real reach where the event asks to be fitted to it
    const between = () => { // a film drawn for a set gap between two tokens ("gap" squares), stretched evenly to the real one
        const a = geo.place.pt(ev.at ?? "thrall"), c = geo.place.pt(ev.face);
        return Math.min(2.5, Math.max(.35, Math.hypot(c.x - a.x, c.y - a.y) / ((ev.gap ?? 3.6) * geo.grid)));
    };
    const fitK = ev.fit === "radius" ? fit.radius : ev.fit === "between" && ev.face ? between() : ev.fit === "length" && fit.length ? Math.min(3, Math.max(.4, fit.length / ((meta.span ?? 4) * (meta.reach ?? .9) * geo.grid))) : 1;
    const px = (meta.span ?? 4) * geo.grid * (ev.scale ?? 1) * fitK / w;
    const turn = anchor === "corner" ? Math.PI / 4 : 0;
    const ox = meta.ox ?? .5; // where a centred film's origin sits across its width (a travelling film keeps more room ahead)
    const sprites = [];
    const add = (parent, frame, ax, ay) => {
        const s = new PIXI.Sprite(new PIXI.Texture(base, frame));
        s.anchor.set(ax, ay);
        s.scale.set(px, ev.flip ? -px : px);
        s.eventMode = "none";
        parent.addChild(s);
        sprites.push(s);
    };
    const split = layer === "split" && anchor === "center";
    if (split) {
        add(fx.back, new PIXI.Rectangle(0, 0, w, h / 2), ox, 1);     // the far half, behind the tokens
        add(fx.root, new PIXI.Rectangle(0, h / 2, w, h / 2), ox, 0); // the near half, in front
    } else add(layer === "over" ? fx.root : fx.back, new PIXI.Rectangle(0, 0, w, h), anchor === "center" ? ox : 0, anchor === "corner" ? 1 : .5);
    const rot = split ? 0 : geo.place.facing(ev) + turn; // a split circle lies flat: it is never turned
    const place = (t) => {
        const p = geo.place.at(ev, t, anchor);
        for (const s of sprites) { s.position.set(p.x, p.y); s.rotation = rot; }
    };
    showing.add(base);
    const end = () => {
        showing.delete(base);
        seeking.delete(video);
        for (const s of sprites) { s.parent?.removeChild(s); s.texture.destroy(false); s.destroy(); }
        base.destroy(); // unloads the <video> with it
    };
    return { place, end };
}

/* ---------------------------------------------------------------- a sequence on an effect */

/**
 * Schedule a sequence's events on `fx`, starting `t0` seconds into it.
 *   spots: { caster, thrall, target } as {x, y} (any may be missing)
 *   puppet: the thrall's stand-in from summon-fx (moved and hidden by the "thrall" token events)
 *   tokens: { caster, target } Token objects, shaken by token events (never moved for real)
 *   fit: { radius: k, length: px } for events that ask to be fitted to the spell's real reach ("fit": "radius" | "length")
 *   only(ev): leave out the events it rejects; shift: seconds of the sequence to skip (its first event then starts at once)
 * Returns when the sequence will be over (seconds on fx's clock). Films must be loaded first (see `films`).
 */
export function schedule(fx, seq, videos, { t0 = 0, spots, puppet = null, tokens = {}, fit = {}, only = null, shift = 0 } = {}) {
    const grid = canvas.grid.size;
    const geo = { grid, place: placer(spots, grid) };
    fit = { radius: Math.min(3, Math.max(.5, fit.radius || 1)), length: fit.length || 0 };
    let last = t0;
    const live = new Set();
    fx.cleanups.push(() => { for (const l of live) l.stop(); live.clear(); });
    for (const ev of seq.events) {
        if (only && !only(ev)) continue;
        const start = t0 + ev.t - shift;
        if (ev.clip) {
            for (const name of [ev.ground !== false ? ev.clip + "_g" : null, ev.clip]) {
                const meta = name && CLIPS[name], pair = meta && videos.get(name)?.pop();
                if (!meta || !pair) continue;
                const rate = ev.rate ?? 1, dur = meta.dur / rate;
                last = Math.max(last, start + dur);
                let part = null, done = false;
                const stop = () => {
                    if (done) return;
                    done = true;
                    if (part) part.end();
                    else { pair.video.removeAttribute("src"); pair.video.load(); } // never shown: let it go
                };
                const item = { stop };
                live.add(item);
                fx.steps.push((age) => {
                    if (done || age < start) return;
                    const t = age - start;
                    if (!part) {
                        part = showPart(fx, name, ev, pair.video, geo, fit);
                        if (!globalThis.__fxClipSeek) try { pair.video.currentTime = 0; pair.video.playbackRate = rate; pair.video.play()?.catch?.(() => {}); } catch { /* shows its first frame */ }
                    }
                    if (t >= dur || pair.video.ended) { stop(); live.delete(item); return; }
                    if (globalThis.__fxClipSeek) { seeking.add(pair.video); pair.video.currentTime = Math.min(meta.dur - .02, t * rate); }
                    part.place(age - t0 + shift);
                });
            }
        } else if (ev.token) { tokenEvent(fx, ev, start, geo, puppet, tokens); last = Math.max(last, start + (ev.dur ?? .25)); }
        else if (ev.map === "shake") { mapShake(fx, start, ev.amp ?? .06, ev.dur ?? .4, grid); last = Math.max(last, start + (ev.dur ?? .4)); }
    }
    return last;
}

/**
 * The whole map trembles and dies away (a Gargantuan summon landing). Only an offset added to the view and
 * taken off again each frame, so panning during it still works; amp is in squares.
 */
function mapShake(fx, start, amp, dur, grid) {
    const stage = canvas.stage;
    if (!stage) return;
    let dx = 0, dy = 0;
    const off = () => { if (!stage.destroyed) { stage.position.x -= dx; stage.position.y -= dy; } dx = dy = 0; };
    fx.cleanups.push(off);
    fx.steps.push((age) => {
        if (age < start) return;
        const k = (age - start) / dur;
        off();
        if (k >= 1) return;
        const a = amp * grid * (stage.scale?.x ?? 1) * (1 - k) * (1 - k);
        dx = Math.cos(age * 61) * a; dy = Math.sin(age * 74) * a;
        stage.position.x += dx; stage.position.y += dy;
    });
}

/** Hide, move or shake a token's picture. The thrall's is its puppet; others are only ever nudged and put back. */
function tokenEvent(fx, ev, start, geo, puppet, tokens) {
    const dur = Math.max(ev.dur ?? .25, .001);
    if (ev.token === "thrall") {
        if (!puppet) return;
        const s = puppet.s;
        let from = null;
        fx.steps.push((age) => {
            if (age < start) return;
            const k = clamp01((age - start) / dur);
            if (ev.do === "hide") s.alpha = 1 - k;
            else if (ev.do === "show") s.alpha = k;
            else if (ev.do === "move") {
                from ??= { x: s.position.x, y: s.position.y };
                const to = geo.place.at({ at: ev.to, toward: ev.toward }, 0), kk = (EASE[ev.ease] ?? EASE.io)(k);
                s.position.set(from.x + (to.x - from.x) * kk, from.y + (to.y - from.y) * kk - (ev.arc ?? 0) * geo.grid * 4 * kk * (1 - kk));
            } else if (ev.do === "shake" && k < 1) {
                from ??= { x: s.position.x, y: s.position.y };
                const a = (ev.amp ?? .06) * geo.grid * (1 - k);
                s.position.set(from.x + Math.sin(age * 90) * a, from.y + Math.cos(age * 70) * a);
            }
        });
        return;
    }
    if (ev.do !== "shake") return;
    const mesh = tokens[ev.token]?.mesh;
    if (!mesh) return;
    let home = null, over = false;
    const back = () => { if (home && !mesh.destroyed) mesh.position.set(home.x, home.y); over = true; };
    fx.cleanups.push(back);
    fx.steps.push((age) => {
        if (over || age < start || mesh.destroyed) return;
        const k = (age - start) / dur;
        home ??= { x: mesh.position.x, y: mesh.position.y };
        if (k >= 1) return back();
        const a = (ev.amp ?? .06) * geo.grid * (1 - k);
        mesh.position.set(home.x + Math.sin(age * 90) * a, home.y + Math.cos(age * 70) * a);
    });
}

/**
 * Load every film the chosen events of a sequence need, one element per showing (the same film may run
 * twice at once). Resolves to Map(name -> [{ url, video }]).
 */
export async function films(seq, only = null) {
    const want = [];
    for (const ev of seq.events) {
        if (!ev.clip || (only && !only(ev))) continue;
        for (const name of [ev.ground !== false ? ev.clip + "_g" : null, ev.clip]) if (name && CLIPS[name]) want.push(name);
    }
    const out = new Map();
    await Promise.all(want.map(async (name) => {
        try {
            const video = await loadVideo(name).catch(() => loadVideo(name)); // one hiccup of the network is no reason for the drawn way
            if (!out.has(name)) out.set(name, []);
            out.get(name).push({ video });
        } catch (err) { console.warn(`${K().MODULE} |`, err.message); }
    }));
    return out;
}
