// Elouise's command wheel, painted: two halves with the token in the open space between. On the left her arc of golden vine and lotus, on the
// right Nova's arc of violet starlight; each has its own powers hanging outside it, its own name above it, and turns into its own groups.
// A wheel that is only Elouise's (a thrall's, or hers in a world without Nova) has her gold on both sides.
//
// The arcs are moved by a shader (radial-light.js). This file does the rest on one canvas, only as large as the wheel:
// the powers and their frames, the stems that carry them, what opens round the one pointed at, and the lights that go between.
// radial-view.js owns the wheel (buttons, layout, what is lit); this only reads it: wheel.level (its lay says where the knots hang), wheel.lit,
// wheel._centre. It also carries the names along, so a name always moves with its power. One requestAnimationFrame loop while the wheel is
// open; quiet (the deckQuiet setting or the system's reduced motion) draws still frames only when something changes.

import { living, onPaintings, paintHalves, preload, layHalf } from "./radial-light.js";

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;

export const TOK = 50;          // the token radius the wheel is drawn for at scale 1
export const RING = 184;        // where the powers hang, from the middle of their half
export const GAP = 34;          // how far each half stands off the token's middle
export const HEAD = 208;        // the names of the halves, this far above the middle
export const FACE = `"Elouise Marcellus", "Palatino Linotype", Palatino, Georgia, serif`;
const ARC = 142 / RING;         // the arc itself, of the ring
const SMALL = 27.5;             // a knot's radius
const CLOSE_MS = 420, CHOSEN_MS = 1050;
const HOLD_MS = 800;            // deck-motion.js holdToConfirm

const GOLD = "255,206,120", VIO = "160,92,255", ROSE = "255,120,146", COLD = "150,150,176", WHITE = "255,250,255";
const TAU = Math.PI * 2, D = Math.PI / 180;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, mod = (a, m) => ((a % m) + m) % m;
const dA = (a, b) => mod(b - a + 180, 360) - 180, sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const pol = (r, a) => [Math.sin(a * D) * r, -Math.cos(a * D) * r], rnd = (i) => mod(Math.sin(i * 127.1 + 11.7) * 43758.5453, 1);
const spring = (x = 0) => ({ x, v: 0 }), go = (s, to, dt, k, c) => { s.v += ((to - s.x) * k - s.v * c) * dt; s.x += s.v * dt; };
const now = () => performance.now();

// ---- text: measured once
let pen = null;
const widths = new Map(), live = new Set();
export function textW(str, font, track = 0) {
    const key = `${font}|${track}|${str}`;
    let v = widths.get(key);
    if (v === undefined) {
        pen ??= document.createElement("canvas").getContext("2d");
        pen.font = font;
        v = pen.measureText(str).width + track * [...str].length;
        if (widths.size > 3000) widths.clear();
        widths.set(key, v);
    }
    return v;
}
/** Load the wheel's letters and paintings ahead of time; names measured before they came are measured again. */
export function warm() {
    preload(); for (const n of ["answer-her", "answer-nova"]) art(n);
    Promise.all(['16px "Elouise Marcellus"', '15px "Elouise Alegreya"', '500 15px "Elouise Alegreya"'].map(f => document.fonts?.load(f))).then(() => { widths.clear(); for (const r of live) r.w.remeasure?.(); }).catch(() => {});
}

// ---- pictures: loaded once, shared by every wheel
const pictures = new Map(), redraw = () => { for (const r of live) r.invalidate(); };
function picture(src) {
    let p = pictures.get(src);
    if (!p) {
        p = { im: new Image(), ready: false, faces: {} };
        p.im.decoding = "async";
        p.im.onload = () => { p.ready = !!p.im.naturalWidth; redraw(); };
        p.im.src = src;
        pictures.set(src, p);
        if (pictures.size > 140) pictures.delete(pictures.keys().next().value);
    }
    return p.ready ? p : null;
}
const art = (name) => picture(`${ART}${name}.webp`);
const sourceOf = (it) => it.orb ? `${ART}${it.orb === "nova" ? "face-nova" : `orb-${it.orb}`}.webp` : it.sign ? `${ART}sign-${it.sign}.webp` : it.emblem ? `${ART}em-${it.emblem}.webp` : it.img ?? "";
/** What a knot shows, ready to lay in its frame: Nova's painted powers cut to the round, emblems a little brighter, portraits as they are. */
function faceOf(item, off) {
    const src = sourceOf(item), p = src && picture(src); if (!p) return null;
    const kind = `${item.orb ? "orb" : item.sign ? "sign" : item.emblem ? "em" : "img"}${off ? "-" : ""}`;
    if (p.faces[kind]) return p.faces[kind];
    const c = p.faces[kind] = document.createElement("canvas"), x = c.getContext("2d"), dull = off ? "grayscale(.75) brightness(.55) " : ""; c.width = c.height = 192;
    const round = () => { x.beginPath(); x.arc(96, 96, 95, 0, TAU); x.clip(); };
    if (item.orb && item.orb !== "nova") {              // its old frame is cut away
        round(); x.filter = dull || "none"; const w = 192 / .74; x.drawImage(p.im, 96 - w / 2, 96 - w / 2, w, w); x.filter = "none"; x.globalCompositeOperation = "destination-in";
        const g = x.createRadialGradient(96, 96, 66, 96, 96, 95); g.addColorStop(0, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 192, 192);
    } else if (item.sign) { x.filter = dull || "none"; x.shadowColor = "rgba(180,110,255,1)"; x.shadowBlur = 16; x.drawImage(p.im, 42, 42, 108, 108); }
    else if (item.emblem) { x.filter = `${dull}brightness(1.5) contrast(1.04)`; x.drawImage(p.im, 4, 4, 184, 184); }
    else {
        round(); x.filter = dull || "none"; const n = p.im.naturalWidth, h = Math.min(p.im.naturalHeight, n), s = Math.max(192 / n, 192 / h);
        x.drawImage(p.im, 0, 0, n, h, 96 - n * s / 2, 96 - h * s / 2, n * s, h * s);
    }
    return c;
}

const glows = new Map();
function glow(X, x, y, r, col, al) {
    if (al < .004 || r <= 0) return;
    let c = glows.get(col);
    if (!c) {
        c = document.createElement("canvas"); c.width = c.height = 64;
        const z = c.getContext("2d"), g = z.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(.25, `rgba(${col},.42)`); g.addColorStop(.6, `rgba(${col},.1)`); g.addColorStop(1, `rgba(${col},0)`);
        z.fillStyle = g; z.fillRect(0, 0, 64, 64); glows.set(col, c);
    }
    X.globalCompositeOperation = "lighter"; X.globalAlpha = cl(al); X.drawImage(c, x - r, y - r, 2 * r, 2 * r); X.globalAlpha = 1; X.globalCompositeOperation = "source-over";
}
/** A four-pointed glint. */
function glint(X, x, y, s, a, turn = 0) {
    if (a < .01 || s <= 0) return;
    X.save(); X.translate(x, y); X.rotate(turn); X.globalAlpha = cl(a); X.fillStyle = "#fffaff"; X.beginPath(); X.moveTo(0, -s);
    for (let i = 1; i <= 4; i++) { const q = i * Math.PI / 2; X.quadraticCurveTo(0, 0, Math.sin(q) * s, -Math.cos(q) * s); }
    X.fill(); X.restore();
}

/** Paints one RadialWheel. Made by the wheel when it mounts; destroy() when it is gone. */
export class Ring {
    constructor(wheel) {
        this.w = wheel;
        this.Q = !!wheel.quiet;
        const cv = this.cv = document.createElement("canvas");
        cv.className = "rw-canvas"; cv.setAttribute("aria-hidden", "true"); cv.width = cv.height = 1;
        this.X = cv.getContext("2d");
        wheel.root.insertBefore(cv, wheel.shift);
        this.on = false;                    // open, or folding away
        this.t = 0; this.last = 0; this.t0 = now(); this.goneAt = 0; this.wait = CLOSE_MS;
        this.V = spring(); this.R = spring(70); this.open_ = 0; this.F = [spring(), spring()]; this.TH = spring(); this.hub = spring();
        this.wash = [9, 9]; this.nearA = [270, 90]; this.sleep = wheel.novaAway ? 1 : 0;
        this.K = []; this.old = []; this.mem = new Map(); this.level = null; this.heads = [null, null];
        this.fly = []; this.rip = []; this.flash = new Map(); this.no = new Map(); this.holds = new Map(); this.lastLit = null; this.giftAt = -9;
        warm();
        this._off = onPaintings(redraw);
        const walk = (list) => { for (const it of list ?? []) { const src = sourceOf(it); if (src) picture(src); walk(it.children); } };
        walk(wheel.items); walk([wheel.settings ?? {}]);
        this.raf = 0;
        this._tick = () => { this.raf = 0; if (!this.dead && this.draw()) this.invalidate(); };
        this._wake = () => this.invalidate();         // quiet draws still frames: on anything the pointer or the keys do
        this._evs = ["focusin", "focusout", "pointerover", "pointerout", "pointerdown", "pointerup", "keydown", "keyup"];
        for (const ev of this._evs) wheel.root.addEventListener(ev, this._wake, true);
        live.add(this);
    }

    invalidate() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this._tick); }
    open() { this.on = true; this.last = now(); this.invalidate(); }
    /** Fold away; returns how long it takes: longer when something was chosen, for its light to reach her. */
    close() {
        if (this.on) { this.on = false; this.goneAt = now(); }
        this.invalidate();
        return this.Q ? 0 : Math.max(0, this.wait - (now() - this.goneAt));
    }
    /** A knot was chosen. final: the wheel folds after it (an action), else a choice or a toggle. */
    chosen(btn, final = true) {
        const k = this.K.find(q => q.btn === btn);
        if (k && final) { this.wait = CHOSEN_MS; this.fly.push({ t: this.t, k }); this.rip.push({ t: this.t + .30, k }); }
        this.flash.set(btn, this.t); this.invalidate();
    }
    /** Light runs from a knot into her: its group opens. */
    sent(btn) { const k = this.K.find(q => q.btn === btn); if (k) this.fly.push({ t: this.t, k }); }
    /** Pressed something that can't be done: it shakes. */
    deny(btn) { this.no.set(btn, this.t); this.invalidate(); }

    destroy() {
        if (this.dead) return;
        this.dead = true; live.delete(this); this._off();
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = 0;
        for (const ev of this._evs) this.w.root?.removeEventListener(ev, this._wake, true);
        this.cv.remove(); this.cv.width = this.cv.height = 0;
        this.K = this.old = []; this.mem.clear(); this.level = this.lastLit = null;
    }

    _blank() { if (this.cv.width > 1) { this.X.setTransform(1, 0, 0, 1, 0, 0); this.X.clearRect(0, 0, this.cv.width, this.cv.height); } }

    // ---- what hangs where ----------------------------------------------------------

    /** The view shows other knots: the ones that stay keep their motion, the new ones come one after another, the old ones fade. */
    _take(level) {
        const first = !this.level, had = this.mem; this.mem = new Map();
        const swapped = [false, false];
        this.K = level.items.map((item, i) => {
            const btn = level.buttons[i], at = level.lay.knots[i], was = had.get(btn);
            if (was) { had.delete(btn); Object.assign(was, { i, a: at.a, s: at.s, z: at.z }); this.mem.set(btn, was); return was; }
            swapped[at.s] = true;
            const k = { i, item, btn, nova: level.lay.nova[at.s], s: at.s, a: at.a, z: at.z, al: spring(), h: spring(), dm: 0, lit: 0, seed: rnd(i * 7 + at.s * 3 + level.items.length) * 9, soft: !first, born: this.t + (first ? 0 : .13 + .03 * at.i) };
            this.mem.set(btn, k); return k;
        });
        for (const k of had.values()) { swapped[k.s] = true; this.old.push(Object.assign(k, { gone: true, box: this.level?.lay })); }
        if (!first) for (const s of [0, 1]) if (swapped[s]) { this.wash[s] = 0; this.swell[s].forEach((l, i) => { l.v -= 5 + 2 * rnd(i); }); }
        this.swell ??= [0, 1].map(s => living(level.lay.nova[s] ? 1 : 0).map(() => spring()));
        level.heads.forEach((text, i) => { const h = this.heads[i]; if (h?.text !== text) this.heads[i] = { text, was: h?.text ?? "", t: first ? -9 : this.t }; });
        this.level = level;
    }

    /** How far the light has run along a side: 0 dark, 1 there. */
    _reach(s, a) { return this.Q ? 1 : cl((this.open_ * 1.14 - Math.abs(dA(s ? 90 : 270, a)) / 98.5) / .08); }
    _ox(s) { const lay = this.level.lay; return (s ? 1 : -1) * (lay.gap * mix(.2, 1, cl(this.V.x, 0, 1.1)) + (this.Q ? 0 : 7 * this.F[s].x)); }
    /** The others make room for the one that is pointed at. */
    _room(k) {
        if (k.gone) return 0;
        let d = 0;
        for (const j of this.K) if (j !== k && j.s === k.s && j.h.x > .01 && !this._isOff(j)) { const e = dA(j.a, k.a); if (Math.abs(e) < 70) d += Math.sign(e) * cl(j.h.x, 0, 1.1) * 4.9 * Math.exp(-((Math.abs(e) / 34) ** 2)); }
        return d;
    }
    _place(k, r = 0) {
        const no = this.no.get(k.btn), shake = no === undefined || this.Q ? 0 : 3 * Math.sin((this.t - no) * 42) * Math.exp(-(this.t - no) * 8);
        const [x, y] = pol(this.R.x / RING * this.level.lay.R + r + 3 * cl(k.h.x, -.3, 1.3), k.a + shake + this._room(k)); return [x + this._ox(k.s), y];
    }
    _isOff(k) { return !!k.item.disabled || k.btn.getAttribute("aria-disabled") === "true"; }
    _col(k) { return k.item.tone === "rose" ? ROSE : k.nova ? VIO : GOLD; }

    // ---- time ------------------------------------------------------------------------

    _step(dt) {
        const w = this.w, on = this.on, Q = this.Q, lay = this.level.lay, L = on && w.lit ? this.mem.get(w.lit) ?? null : null, lit = L && !this._isOff(L) ? L : null;
        const hub = on && w.lit === w.hubBtn ? 1 : 0;
        if (Q) {                                        // everything where it belongs, at once
            const v = on ? 1 : 0; this.V.x = v; this.R.x = RING; this.open_ = 1; this.TH.x = lit ? 1 : 0; this.hub.x = hub; this.wash = [9, 9]; this.old = []; this.fly = []; this.rip = [];
            for (const s of [0, 1]) { this.F[s].x = lit ? (lit.s === s ? 1 : -1) : 0; this.swell[s].forEach(l => { l.x = 1; }); }
            for (const k of this.K) { k.al.x = v; k.h.x = k === L ? (lit ? 1 : .25) : 0; k.dm = L && k !== L ? (L.s === k.s ? .75 : 1) : 0; }
            for (const h of this.heads) if (h) h.t = -9;
            this.sleep = w.novaAway ? 1 : 0;
        } else {
            this.t += dt;
            const n = Math.max(1, Math.ceil(dt / .009)), q = dt / n, t = this.t;
            for (let z = 0; z < n; z++) {
                go(this.V, on ? 1 : 0, q, on ? 110 : 150, on ? 21 : 25); go(this.R, on ? RING : 54, q, on ? 95 : 150, on ? 15.5 : 23);
                if (on) this.open_ = Math.min(1, this.open_ + q / .60);
                go(this.TH, lit ? 1 : 0, q, 170, 24); go(this.hub, hub, q, 170, 24);
                for (const s of [0, 1]) {
                    go(this.F[s], lit ? (lit.s === s ? 1 : -1) : 0, q, 95, 18); this.wash[s] = Math.min(9, this.wash[s] + q / .55);
                    const own = lay.nova[s] === !!s;
                    living(lay.nova[s] ? 1 : 0).forEach((o, i) => {
                        const a = mod(Math.atan2(own ? o.x : -o.x, -o.y) / D, 360), up = on && this._reach(s, a) > .6;
                        go(this.swell[s][i], up ? (lit?.s === s && Math.abs(dA(lit.a, a)) < 12 ? 1.26 : 1) : 0, q, up ? 115 : 220, up ? 11.5 : 30);
                    });
                }
                for (const k of this.K) {
                    const here = on && (k.soft ? t > k.born : this._reach(k.s, k.a) > .5), me = on && k === L;
                    if (here && !k.lit) k.lit = t;
                    go(k.al, here ? 1 : 0, q, on ? 170 : 240, on ? 17 : 30); go(k.h, me ? (lit ? 1 : .25) : 0, q, me ? 210 : 150, me ? 20 : 24);
                    k.dm = mix(k.dm, on && L && k !== L ? (L.s === k.s ? .75 : 1) : 0, 1 - Math.exp(-q * 11));
                }
                for (const k of this.old) { go(k.al, 0, q, 260, 32); go(k.h, 0, q, 260, 32); }
            }
            this.old = this.old.filter(k => k.al.x > .01); this.fly = this.fly.filter(f => t - f.t < .5); this.rip = this.rip.filter(r => t - r.t < .85);
            this.sleep = mix(this.sleep, w.novaAway ? 1 - .8 * cl(this.F[1].x) : 0, 1 - Math.exp(-dt * 7));
        }
        if (lit) { this.lastLit = lit; this.nearA[lit.s] = lit.a; }
    }

    // ---- one frame -------------------------------------------------------------------

    /** Returns whether another is wanted. */
    draw() {
        const w = this.w, Q = this.Q, T = now(), X = this.X, cv = this.cv;
        if (!w.root || !w._centre || !w.level?.lay || !this.last) { this._blank(); return false; }
        if (!this.on && (Q || T - this.goneAt > this.wait)) { this._blank(); return false; }
        const dt = Math.min(.05, (T - this.last) / 1000); this.last = T;
        if (w.level !== this.level || w.level.lay !== this.lay) {
            if (w.level === this.level) this.K.forEach((k, i) => Object.assign(k, { a: w.level.lay.knots[i].a, z: w.level.lay.knots[i].z })); else this._take(w.level);
            this.lay = w.level.lay;
        }
        this._step(dt);
        this.head = Q || !this.head ? this.lay.head : mix(this.head, this.lay.head, 1 - Math.exp(-dt * 9));
        const t = this.t, lay = this.lay, { x: cx, y: cy, scale: sc } = w._centre, TK = w._geom().tok, k = cl(this.V.x), ring = this.R.x / RING * lay.R, arc = ring * ARC;

        // the canvas: only as large as the wheel, cut to the screen
        const DPR = Math.min(2, globalThis.devicePixelRatio || 1), half = (lay.R + lay.gap + 96) * sc;
        const x0 = Math.max(0, Math.floor(cx - half)), y0 = Math.max(0, Math.floor(cy - (this.head + 34) * sc)), x1 = Math.min(innerWidth, Math.ceil(cx + half)), y1 = Math.min(innerHeight, Math.ceil(cy + (lay.R + 40) * sc));
        if (x1 - x0 < 2 || y1 - y0 < 2) { this._blank(); return !Q; }
        const bw = Math.ceil((x1 - x0) / 32) * 32, bh = Math.ceil((y1 - y0) / 32) * 32, W = Math.round(bw * DPR), H = Math.round(bh * DPR);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = `${bw}px`; cv.style.height = `${bh}px`; }
        cv.style.transform = `translate3d(${x0}px, ${y0}px, 0)`;
        X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, W, H); X.imageSmoothingQuality = "high";
        const home = () => X.setTransform(DPR * sc, 0, 0, DPR * sc, DPR * (cx - x0), DPR * (cy - y0));
        home();
        const awake = (s) => lay.nova[s] ? 1 - this.sleep : 1;

        // ---- a breath of each one's colour behind her half (the dusk behind both is the page's: .rw-dusk)
        for (const s of [0, 1]) glow(X, this._ox(s) + (s ? 1 : -1) * ring * .72, 0, 172, lay.nova[s] ? VIO : GOLD, (lay.nova[s] ? .26 : .15) * k * (1 + .5 * this.F[s].x) * (.25 + .75 * awake(s)));

        // ---- the two arcs
        const halves = [0, 1].map(s => {
            const lit = this.lastLit?.s === s, f = this.F[s].x;
            return { which: lay.nova[s] ? 1 : 0, side: s, x: (cx - x0 + this._ox(s) * sc) * DPR, y: (cy - y0) * DPR, scale: sc * DPR, R: arc, t: t % 3600, alpha: cl(k * 1.15), open: Q ? 1 : this.open_, wash: cl(this.wash[s]),
                bright: (1 + (f > 0 ? .14 : .48) * f) * (.34 + .66 * awake(s)), near: lit ? cl(f) * cl(this.TH.x) : 0, nearA: this.nearA[s] * D, swell: this.swell[s].map(l => l.x) };
        });
        const light = k > .004 ? paintHalves(W, H, halves) : null;
        if (light) { X.setTransform(1, 0, 0, 1, 0, 0); X.drawImage(light, 0, 0); home(); }
        else if (light === false) for (const h of halves) { X.save(); X.translate(this._ox(h.side), 0); layHalf(X, h); X.restore(); }

        // ---- the token lies open in the middle, untouched
        X.save(); X.globalCompositeOperation = "destination-out"; { const g = X.createRadialGradient(0, 0, Math.max(1, TK - 1), 0, 0, TK + 9); g.addColorStop(0, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); X.fillStyle = g; X.beginPath(); X.arc(0, 0, TK + 9, 0, TAU); X.fill(); } X.restore();

        if (!Q) {
            // each half's light leaves the token and runs out along its own arc
            if (this.on && this.open_ < .9) for (const s of [0, 1]) for (const q of [-1, 1]) {
                const e = 1 - sm(.72, .9, this.open_), [x, y] = pol(arc, (s ? 90 : 270) + q * Math.min(this.open_ * 112, 84)), X0 = x + this._ox(s);
                glow(X, X0, y, 34, lay.nova[s] ? VIO : GOLD, .9 * e); glow(X, X0, y, 12, WHITE, e); glint(X, X0, y, 12 * e, e, t * 3);
            }
            for (let i = 0; i < 18; i++) {              // motes drifting off
                const v = mod(t * (.04 + .03 * rnd(i)) + rnd(i + 4), 1), s = i % 2, al = Math.sin(Math.PI * v) * .8 * k * cl(this.open_ * 1.5 - .5) * awake(s); if (al < .02) continue;
                const [x, y] = pol(ring + 24 + 60 * v, (s ? 90 : 270) + 110 * (rnd(i + 17) - .5) + 10 * Math.sin(t * .4 + i)); glow(X, x + this._ox(s), y, 7, lay.nova[s] ? VIO : GOLD, al); glint(X, x + this._ox(s), y, 1.8 + 2.4 * rnd(i + 2), al);
            }
            this._gift(X, arc, k);
        }

        // ---- the thread from the token to what is lit
        const th = this.lastLit;
        if (th && this.TH.x > .01 && this.on && this.mem.get(th.btn) === th) {
            const c = this._col(th), e = cl(this.TH.x), [ex, ey] = this._place(th, -SMALL * th.z), l = Math.hypot(ex, ey), ux = ex / l, uy = ey / l, r0 = TK + 4, r1 = mix(r0, l, e);
            for (const [wd, al, cc] of [[7, .20, c], [2.4, .75, c], [1, .95, "255,250,240"]]) {
                X.strokeStyle = `rgba(${cc},${al * e})`; X.lineWidth = wd; X.lineCap = "round"; X.beginPath();
                for (let i = 0; i <= 18; i++) { const v = i / 18, rr = mix(r0, r1, v), d = 3.2 * Math.sin(v * 7 - t * 5) * Math.sin(Math.PI * v); X.lineTo(ux * rr - uy * d, uy * rr + ux * d); }
                X.stroke();
            }
            if (!Q) { const v = mod(t * 1.5, 1), rr = mix(r0, r1, v); glow(X, ux * rr, uy * rr, 10, "255,248,240", Math.sin(Math.PI * v) * e); }
        }

        for (const q of [...this.old, ...this.K]) this._stem(X, q, arc, ring);
        for (const q of this.old) this._knot(X, q);
        let busy = false;
        for (const q of [...this.K].sort((a, b) => a.h.x - b.h.x)) { this._knot(X, q); this._carry(q); busy ||= this._hold(X, q); }
        this._headings(X, k, DPR * sc, awake);

        // ---- what was chosen: its light runs home, and the token answers with petals or stars
        for (const f of this.fly) {
            const e = cl((t - f.t) / .34), [px, py] = pol(lay.R, f.k.a), sx = px + (f.k.s ? 1 : -1) * lay.gap, c = this._col(f.k);
            for (let i = 8; i >= 0; i--) { const p = 1 - cl(e - i * .035) ** 2 * .86; glow(X, sx * p, py * p, i ? 13 - i : 38 * (1 - .4 * e), c, (i ? .7 - .08 * i : 1) * (1 - e ** 4)); if (!i) glow(X, sx * p, py * p, 14, WHITE, 1 - e ** 4); }
        }
        for (const r of this.rip) {
            const e = (t - r.t) / .75; if (e < 0 || e > 1) continue;
            const q = 1 - (1 - e) ** 3, c = this._col(r.k); glow(X, 0, 0, TK + 10 + 60 * q, c, .5 * (1 - e) ** 2);
            for (let i = 0; i < 14; i++) {
                const a = i / 14 * TAU + .3 * rnd(i), d = TK + 4 + (46 + 50 * rnd(i + 3)) * q, z = (1 - e) * (1 + .5 * rnd(i)), x = Math.sin(a) * d, y = -Math.cos(a) * d;
                if (r.k.nova) { glow(X, x, y, 9 * z, c, .8); glint(X, x, y, 7 * z, 1 - e, i + e * 2); continue; }
                glow(X, x, y, 10 * z, "255,190,170", .6 * (1 - e)); X.save(); X.translate(x, y); X.rotate(a + e * 2.2); X.globalAlpha = 1 - e; X.fillStyle = i % 2 ? "#ffd9ea" : "#ffe6b4";
                X.beginPath(); X.moveTo(0, -7 * z); X.quadraticCurveTo(5 * z, -z, 0, 5 * z); X.quadraticCurveTo(-5 * z, -z, 0, -7 * z); X.fill(); X.restore();
            }
        }

        this._token(X, TK, k);
        return !Q || busy || !this.on;
    }

    /** Now and then a light goes over from one of them to the other, and changes colour on the way. */
    _gift(X, m, k) {
        const lay = this.level.lay, v = mod(this.t - 1.5, 7) / 1.7, back = Math.floor((this.t - 1.5) / 7) % 2, from = back ? 1 : 0;
        if (v > 1 || !this.on || this.open_ < 1 || this.sleep > .1 || !lay.nova[1]) return;
        const a = living(from)[0], b = living(1 - from)[0], ax = a.x * m + this._ox(from), ay = a.y * m, bx = b.x * m + this._ox(1 - from), by = b.y * m, e = sm(0, 1, v), al = Math.sin(Math.PI * cl(v, .02, .98)) * k;
        for (let i = 9; i >= 0; i--) { const q = cl(e - i * .028), x = mix(ax, bx, q), y = mix(ay, by, q) - 34 * Math.sin(Math.PI * q); glow(X, x, y, i ? 10 - i * .7 : 20, (q > .5) !== !!back ? VIO : GOLD, (i ? .55 - .05 * i : .9) * al); if (!i) glint(X, x, y, 8, al, this.t * 2); }
        if (v > .93 && this.t - this.giftAt > 2) { this.giftAt = this.t; this.swell[1 - from][0].v += 4.5; }
    }

    /** A stem of light from the arc to a power. */
    _stem(X, k, R0, ring) {
        const al = cl(k.al.x) * (this._isOff(k) ? .3 : 1); if (al < .02) return;
        const c = k.item.tone === "rose" ? ROSE : k.nova ? "176,112,255" : "255,210,130", h = cl(k.h.x), R1 = ring - SMALL * k.z, m = k.a + this._room(k), t = this.t;
        X.save(); X.translate(this._ox(k.s), 0); X.globalCompositeOperation = "lighter"; X.lineCap = "round";
        for (const [q, w, a] of [[-1, 1.2, .8], [1, 1.2, .8], [-2, .7, .45], [2, .7, .45]]) {
            const b = q * (5 + .6 * Math.sin(t * 1.3 + k.seed + q)), p0 = pol(R0, k.a + b * 1.5), p1 = pol(mix(R0, R1, .5), mix(k.a, m, .5) + b * .5), p2 = pol(mix(R0, R1 + 2, al), m + b * .22);
            for (const [ww, aa] of [[5, .15], [1, 1]]) { X.strokeStyle = `rgba(${c},${(aa * a * (.6 + .6 * h) * al * (1 - .4 * k.dm)).toFixed(3)})`; X.lineWidth = w * ww * (1 + .5 * h); X.beginPath(); X.moveTo(...p0); X.quadraticCurveTo(...p1, ...p2); X.stroke(); }
        }
        X.restore();
    }

    /** A power in its frame: two fine strands of its owner's light, turning about each other. */
    _knot(X, k) {
        const al = cl(k.al.x); if (al < .01) return;
        const item = k.item, off = this._isOff(k), h = cl(k.h.x, 0, 1.15), t = this.t, Q = this.Q, [x, y] = this._place(k), z = k.z * (item.big ? 1.45 : 1) * mix(.4, 1, cl(k.al.x, 0, 1.15)) * (1 + .12 * h), col = this._col(k), rose = item.tone === "rose", on = item.pressed && !off;
        X.save(); X.translate(x, y); glow(X, 0, 0, (44 + 16 * h) * z, col, (off ? .08 : (on ? .5 : .24) + .36 * h) * al * (1 - .4 * k.dm));
        if (h > .01 && !off) {                          // hers opens a flower, Nova's grows a fox's ears and tail
            const p = art(k.nova ? "answer-nova" : "answer-her"), w = (k.nova ? 116 : 110) * mix(.55, 1, h) * (1 + .018 * Math.sin(t * 2.4)) * z * .94;
            if (p) for (const [md, a, turn] of [["source-over", .95, 0], ["lighter", k.nova ? .30 : .22, k.nova ? .05 * Math.sin(t * 2.2) : .12]]) { X.save(); X.globalCompositeOperation = md; X.globalAlpha = a * cl(h) * al; X.rotate(k.nova ? .03 * Math.sin(t * 1.8) + turn : t * .12 + turn - (1 - h) * .9); X.drawImage(p.im, -w / 2, -w / 2 - (k.nova ? 3 : 0), w, w); X.restore(); }
        }
        X.scale(z, z); X.globalAlpha = al; X.fillStyle = "#0a041c"; X.beginPath(); X.arc(0, 0, SMALL, 0, TAU); X.fill();
        { const g = X.createRadialGradient(0, 5, 2, 0, 0, 27); g.addColorStop(0, rose ? "rgba(140,44,74,.75)" : k.nova ? "rgba(96,46,190,.80)" : "rgba(120,76,92,.72)"); g.addColorStop(1, "rgba(12,4,32,0)"); X.fillStyle = g; X.beginPath(); X.arc(0, 0, SMALL, 0, TAU); X.fill(); }
        X.globalAlpha = al * (1 - .22 * k.dm) * (item.dim && !off ? .72 : 1);
        const face = faceOf(item, off), q = item.orb ? 52 : 50;
        if (face) X.drawImage(face, -q / 2, -q / 2, q, q);
        else if (!sourceOf(item)) { X.font = `400 19px ${FACE}`; X.textAlign = "center"; X.textBaseline = "middle"; X.fillStyle = off ? "#9a94ac" : "#fff1cc"; X.fillText(item.text ?? [...String(item.label || "·")][0], 0, 1); }
        X.globalAlpha = 1;
        const cs = rose ? ["255,206,214", "238,92,126"] : k.nova ? ["214,176,255", "150,84,255"] : ["255,240,200", "246,180,84"], fa = al * (1 - .30 * k.dm) * (off ? .28 : 1);
        X.globalCompositeOperation = "lighter"; X.lineJoin = "round";
        for (const s of [0, 1]) {
            X.beginPath(); for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, r = 27.6 + (1.25 + .7 * h) * Math.sin(a * 5 + s * Math.PI + t * (k.nova ? -1.5 : 1.5) + k.seed) + .5 * Math.sin(a * 2 + t + k.seed); X.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } X.closePath();
            for (const [w, b] of [[6, .16], [2.6, .34], [1.15, 1]]) { X.strokeStyle = `rgba(${cs[s ? 0 : 1]},${b * fa})`; X.lineWidth = w * (on ? 1.6 : 1); X.stroke(); }
        }
        X.globalCompositeOperation = "source-over";
        if (!off && !Q) { const a = t * (k.nova ? -.7 : .7) + k.seed, gx = Math.sin(a) * 28, gy = -Math.cos(a) * 28; glow(X, gx, gy, 8, k.nova ? "220,190,255" : "255,236,190", .8 * al); glint(X, gx, gy, 3.6, al); }
        const fl = this.flash.get(k.btn); if (!Q) glow(X, 0, 0, 60, "255,244,255", (.7 * (k.lit ? Math.exp(-(t - k.lit) * 7) : 0) + (fl === undefined ? 0 : .8 * Math.exp(-(t - fl) * 6))) * al);
        X.restore();
    }

    /** A hold: a rose ring sweeps round what is held; full means done. */
    _hold(X, k) {
        if (!k.btn.classList.contains("holding")) { this.holds.delete(k.btn); return false; }
        if (!this.holds.has(k.btn)) this.holds.set(k.btn, now());
        const p = cl((now() - this.holds.get(k.btn)) / HOLD_MS), [x, y] = this._place(k), r = 36 * k.z;
        X.lineCap = "round"; X.lineWidth = 5; X.strokeStyle = "rgba(10,4,26,.85)"; X.beginPath(); X.arc(x, y, r, 0, TAU); X.stroke(); X.lineWidth = 4; X.strokeStyle = `rgba(${ROSE},1)`; X.beginPath(); X.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + p * TAU); X.stroke();
        return true;
    }

    /** Its name (the knot's button) goes with it. */
    _carry(k) {
        const lay = this.level.lay, h = cl(k.h.x, 0, 1.15), [x, y] = this._place(k), [bx, by] = pol(lay.R, k.a), s = k.s ? 1 : -1;
        const dx = x - bx - s * lay.gap + s * (this._isOff(k) ? 0 : 15) * h, dy = y - by, al = sm(.55, 1, k.al.x) * (1 - .28 * k.dm), key = `${dx.toFixed(1)} ${dy.toFixed(1)} ${al.toFixed(2)}`;
        if (k.key === key) return;
        k.key = key; k.btn.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`; k.btn.style.opacity = al.toFixed(2);
    }

    /** Whose each half is, or the group it shows. */
    _headings(X, k, px, awake) {
        const lay = this.level.lay, one = this.level.heads.length === 1;
        X.textBaseline = "middle"; X.shadowColor = "#05020d"; X.letterSpacing = "1.2px"; X.font = `400 23px ${FACE}`;
        this.level.heads.forEach((_, s) => {
            const hd = this.heads[s], e = cl((this.t - hd.t) / .38), show = k * (this.Q ? 1 : sm(.75, 1, this.open_)) * (one ? 1 : 1 + .35 * Math.min(0, this.F[s].x)) * (.5 + .5 * awake(s));
            X.textAlign = one ? "center" : s ? "left" : "right"; X.fillStyle = lay.nova[s] ? "#dcbcff" : "#ffe2a6";
            for (const [text, a, dy] of [[hd.was, 1 - e * 1.8, -7 * e], [hd.text, sm(.3, 1, e), 7 * (1 - e)]]) if (text && a > .01) { X.globalAlpha = a * show; for (const b of [14, 6, 2]) { X.shadowBlur = b * px; X.fillText(text, one ? 0 : this._ox(s) + (s ? 7 : -7), -this.head + dy); } }
        });
        X.globalAlpha = 1; X.shadowBlur = 0; X.shadowColor = "transparent"; X.letterSpacing = "0px";
    }

    /** Round the token: half gold, half violet, as long as her health; and what a click on it does. */
    _token(X, TK, k) {
        const sub = this.w.subject ?? {}, lay = this.level.lay, f = sub.hpMax ? cl((sub.hp ?? 0) / sub.hpMax) : 1, r = TK + 3, g = X.createLinearGradient(-r, 0, r, 0), right = lay.nova[1] ? "#b483ff" : "#ffdc94", low = f <= .34;
        g.addColorStop(0, "#ffdc94"); g.addColorStop(.42, "#ffdc94"); g.addColorStop(.58, right); g.addColorStop(1, right);
        X.globalAlpha = k; X.lineCap = "round"; X.lineWidth = 4.5; X.strokeStyle = "rgba(10,4,26,.7)"; X.beginPath(); X.arc(0, 0, r, 0, TAU); X.stroke();
        if (f > 0) { X.lineWidth = 2.4 + this.hub.x; X.strokeStyle = low ? `rgb(${ROSE})` : g; X.beginPath(); X.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + f * TAU); X.stroke(); }
        const back = this.w.hubBtn._rwItem.id === "back", al = k * (back ? 1 : cl(this.hub.x));
        if (al > .02) {
            X.globalAlpha = al; X.beginPath(); X.arc(0, 0, TK - .5, .40, Math.PI - .40); X.fillStyle = "rgba(8,3,22,.74)"; X.fill();
            X.font = `400 ${(TK * .29).toFixed(1)}px ${FACE}`; X.textAlign = "center"; X.textBaseline = "middle"; X.fillStyle = this.hub.x > .5 ? "#ffe7b3" : "#fff"; X.fillText(back ? "Back" : "Close", 0, TK * .66);
        }
        X.globalAlpha = 1;
    }
}
