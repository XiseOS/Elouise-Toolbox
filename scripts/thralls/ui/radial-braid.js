// Elouise's command wheel, drawn: the Braid (design/wheel-v3e.html, approved Dec 2026). Two strands, Vitality
// gold and Void violet, braid round the token; where they cross are her actions, each a knot on one of her
// strings, its emblem drawn in light. Opening a group re-braids the same ring into the group's knots: the twist
// changes, the new knots run out along it from the one she took. Everything is painted on one small canvas over the
// board, sized to the wheel (not the screen): crisp light strokes on a light layer, bloomed onto the visible canvas
// from small blurred copies, then the void's dark core and her inscription. The knots' names are real text
// (styles/radial.css).
//
// radial-view.js owns the wheel: its buttons, layout, fitting and what is lit. This file only reads that every frame
// and draws it: the ring is wheel.level (its lay says where the knots hang), the lit one is wheel.lit, the centre and
// scale are wheel._centre. Motion runs on one requestAnimationFrame loop while the wheel is open; quiet (the deckQuiet
// setting or the system's reduced motion) draws still frames only when something changes.
// The strands, the nests round the knots, the veil behind and the bloom are painted (radial-energy.js); without
// WebGL the strands fall back to drawn strokes.

import { ribbons, sprite, onSprites, preload } from "./radial-energy.js";

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;

export const TOK = 50;          // the token radius the wheel is drawn for at scale 1
export const RING = 120;        // where her knots sit (further out round a large token)
export const SERIF = `"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
export const CLOSE_MS = 320;    // the reel-in, start to gone
const TURN_MS = 300;            // one ring re-braiding into the next
const HOLD_MS = 800;            // deck-motion.js holdToConfirm

// Her palette: champagne gold, a violet that sheens lavender, pearl glints.
const GOLD = [242, 206, 124], GOLD_HI = [255, 246, 226], VIO = [112, 60, 182], VIO_HI = [172, 132, 232], COLD = [150, 160, 178];
const RIM = [186, 146, 240], GLINT = [238, 228, 255], PEARL = [248, 242, 252], ROSE = [246, 180, 192], INK = [8, 2, 14];
const WARN_TXT = [241, 220, 170];

const rad = (d) => d * Math.PI / 180;
const P = (r, a) => [Math.sin(rad(a)) * r, -Math.cos(rad(a)) * r];
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = { out: (x) => 1 - (1 - x) ** 3, inOut: (x) => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2, in: (x) => x * x * x, back: (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2 };
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${cl(a).toFixed(3)})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const dA = (a, b) => ((b - a) % 360 + 540) % 360 - 180;
const g = (d, w) => Math.exp(-((d / w) ** 2));
const sst = (x) => x * x * (3 - 2 * x);
const mod = (a, m) => ((a % m) + m) % m;
const now = () => performance.now();
const caps = (s) => String(s ?? "").toUpperCase();
const hex = (s) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(s ?? "").trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const castE = (u) => u <= 0 ? 0 : u >= 1.5 ? 1 : 1 - Math.exp(-7.5 * u) * Math.cos(8.5 * u);   // a thrown thread: a small overshoot, then rest

// ---- text: measured once -----------------------------------------------------------------------------
let MEAS = null;
const widths = new Map();
export function textW(str, font, track = 0) {
    const key = `${font}|${track}|${str}`;
    let v = widths.get(key);
    if (v === undefined) {
        MEAS ??= document.createElement("canvas").getContext("2d");
        MEAS.font = font;
        v = MEAS.measureText(str).width + track * [...str].length;
        if (widths.size > 3000) widths.clear();
        widths.set(key, v);
    }
    return v;
}
// ---- glyphs: each painted emblem turned into light (luminance and an edge mask), tinted void, gold and cold ----
const glyphs = new Map(), portraits = new Map(), live = new Set();
const redraw = () => { for (const b of live) b.invalidate(); };
function glyph(name) {
    let rec = glyphs.get(name);
    if (rec) return rec;
    rec = { ready: false };
    glyphs.set(name, rec);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
        const s = 96, c = document.createElement("canvas"); c.width = c.height = s;
        const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 4, 4, s - 8, s - 8);
        const d = x.getImageData(0, 0, s, s), p = d.data, A = (i, j) => (i < 0 || j < 0 || i >= s || j >= s) ? 0 : p[(j * s + i) * 4 + 3] / 255;
        const out = new Uint8ClampedArray(p.length);
        for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
            const k = (j * s + i) * 4, a = p[k + 3] / 255;
            const lum = (.3 * p[k] + .59 * p[k + 1] + .11 * p[k + 2]) / 255;
            const edge = cl(a - Math.min(A(i - 2, j), A(i + 2, j), A(i, j - 2), A(i, j + 2)));
            out[k] = out[k + 1] = out[k + 2] = 255; out[k + 3] = cl(a * (.22 + .78 * lum ** 1.15) + edge * .9) * 255;
        }
        x.putImageData(new ImageData(out, s, s), 0, 0);
        const tint = (col) => {
            const t = document.createElement("canvas"); t.width = t.height = s; const y = t.getContext("2d");
            y.fillStyle = rgba(col, 1); y.fillRect(0, 0, s, s); y.globalCompositeOperation = "destination-in"; y.drawImage(c, 0, 0); return t;
        };
        rec.gold = tint(GOLD); rec.cold = tint([127, 139, 158]);
        const gw = document.createElement("canvas"); gw.width = gw.height = s;
        const gx = gw.getContext("2d"); gx.filter = "blur(4px)"; gx.drawImage(rec.gold, 0, 0); rec.glow = gw;
        // the painting itself, graded into her light: violet at rest, gold when lit, with its own detail and colour kept
        {
            const S2 = img.naturalWidth || 132, pc = document.createElement("canvas"); pc.width = pc.height = S2 + 8;
            const px = pc.getContext("2d", { willReadFrequently: true }); px.drawImage(img, 4, 4);
            const src = px.getImageData(0, 0, S2 + 8, S2 + 8), q = src.data, ls = [];
            for (let k = 0; k < q.length; k += 4) if (q[k + 3] > 128) ls.push((.3 * q[k] + .59 * q[k + 1] + .11 * q[k + 2]) / 255);
            ls.sort((a, b) => a - b);
            const lo = ls[Math.floor(ls.length * .04)] ?? 0, hi = Math.max(lo + .2, ls[Math.floor(ls.length * .96)] ?? 1);
            const grade = (ramp, keep) => {
                const im = new ImageData(new Uint8ClampedArray(q.length), S2 + 8, S2 + 8), o = im.data;
                for (let k = 0; k < q.length; k += 4) {
                    if (!q[k + 3]) continue;
                    const v = cl(((.3 * q[k] + .59 * q[k + 1] + .11 * q[k + 2]) / 255 - lo) / (hi - lo)) ** .85 * (ramp.length - 1), n = Math.min(ramp.length - 2, Math.floor(v));
                    const c2 = mix(ramp[n], ramp[n + 1], v - n), gain = .55 / Math.max(.3, hi);
                    for (let m = 0; m < 3; m++) o[k + m] = c2[m] * (1 - keep) + Math.min(255, q[k + m] * (1 + gain)) * keep;
                    o[k + 3] = q[k + 3];
                }
                const t = document.createElement("canvas"); t.width = t.height = S2 + 8; t.getContext("2d").putImageData(im, 0, 0); return t;
            };
            rec.rest = grade([[22, 9, 40], [84, 50, 150], [170, 138, 232], [246, 238, 255]], .62);
            rec.hot = grade([[44, 20, 10], [170, 104, 34], [247, 206, 118], [255, 253, 242]], .3);
        }
        rec.ready = true;
        redraw();
    };
    img.onerror = () => { rec.failed = true; };
    img.src = name.includes("/") ? name : `${ART}em-${name}.webp`;
    return rec;
}
function portrait(src) {
    let i = portraits.get(src);
    if (!i) { i = new Image(); i.decoding = "async"; i.onload = redraw; i.src = src; portraits.set(src, i); if (portraits.size > 40) portraits.delete(portraits.keys().next().value); }
    return i;
}

// ---- drawing helpers ------------------------------------------------------------------------------------
let DPR = 1;
/** A conic brightness ramp, so one stroke can vary in light along the ring. */
function conic(c, fn, col, ctr = null) {
    const gr = c.createConicGradient(-Math.PI / 2, 0, 0);
    for (let d = 0; d <= 360; d += 3) gr.addColorStop(d / 360, rgba(col, fn(ctr == null ? d : ctr + dA(ctr, d))));
    return gr;
}
const alphaOf = (fill) => +(fill.match(/,\s*([\d.]+)\)$/)?.[1] ?? 1);
/** Text set along an arc; the lower half is turned so it reads left to right. */
function arcText(c, str, r, a, font, fill, track = 0, glow = 0) {
    c.font = font; c.textAlign = "center"; c.textBaseline = "middle";
    const ch = [...str], ws = ch.map(s => c.measureText(s).width + track), tot = ws.reduce((s, v) => s + v, 0) - track;
    const low = Math.cos(rad(a)) < -.2, dir = low ? -1 : 1, fa = alphaOf(fill);
    const pass = (style, blur) => {
        let cum = 0;
        c.fillStyle = style; c.shadowColor = blur ? style : `rgba(4,1,8,${.95 * fa})`; c.shadowBlur = blur || 4 * DPR;
        c.lineWidth = 2.6; c.strokeStyle = `rgba(4,1,8,${.72 * fa})`; c.lineJoin = "round";
        ch.forEach((s, k) => {
            const ang = rad(a) + dir * ((cum + ws[k] / 2 - tot / 2) / r);
            cum += ws[k];
            c.save(); c.rotate(low ? ang + Math.PI : ang);
            if (!blur) c.strokeText(s, 0, low ? r : -r);
            c.fillText(s, 0, low ? r : -r); c.restore();
        });
    };
    pass(fill, 0);
    if (glow > .02) { c.globalCompositeOperation = "lighter"; pass(rgba(GOLD, glow * .5), 8 * DPR); c.globalCompositeOperation = "source-over"; }
    c.shadowBlur = 0;
}
/** Level text at (x, y). align: left, right or center. */
function flatAt(c, lines, x, y, align) {
    c.textAlign = align; c.textBaseline = "middle";
    lines.forEach(([txt, font, fill, track, glow], k) => {
        const fa = alphaOf(fill), yy = y + k * 16;
        c.font = font; c.letterSpacing = `${track}px`;
        c.shadowColor = `rgba(4,1,8,${.95 * fa})`; c.shadowBlur = 4 * DPR; c.lineWidth = 2.6; c.strokeStyle = `rgba(4,1,8,${.72 * fa})`; c.lineJoin = "round";
        c.strokeText(txt, x, yy); c.fillStyle = fill; c.fillText(txt, x, yy);
        if (glow > .02) { c.globalCompositeOperation = "lighter"; c.shadowColor = rgba(GOLD, glow * .5); c.shadowBlur = 8 * DPR; c.fillStyle = rgba(GOLD, glow * .5); c.fillText(txt, x, yy); c.globalCompositeOperation = "source-over"; }
        c.letterSpacing = "0px";
    });
    c.shadowBlur = 0;
}
/** One of her strings: it sags a little when slack and trembles when plucked. */
function string(c, x0, y0, x1, y1, sag, vib, width, col, al, halo = .25) {
    if (al <= .004) return;
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    c.beginPath();
    for (let s = 0; s <= 1.0001; s += .05) { const b = Math.sin(Math.PI * s), x = x0 + dx * s + nx * vib * b, y = y0 + dy * s + sag * b + ny * vib * b; s ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.lineWidth = width * 3.2; c.strokeStyle = rgba(col, al * halo); c.stroke();
    c.lineWidth = width; c.strokeStyle = rgba(col, al); c.stroke();
}
/** Her flower: six fine petals, once, small. */
function flower(c, x, y, r, a) {
    if (a <= .005) return;
    c.lineWidth = .8; c.strokeStyle = rgba(PEARL, a);
    for (let k = 0; k < 6; k++) { c.save(); c.translate(x, y); c.rotate(k * Math.PI / 3); c.beginPath(); c.ellipse(0, -r * .55, r * .22, r * .5, 0, 0, Math.PI * 2); c.stroke(); c.restore(); }
    c.fillStyle = rgba(GOLD, a); c.beginPath(); c.arc(x, y, r * .13, 0, Math.PI * 2); c.fill();
}
/** A painted icon in her light: violet at rest, gold with a soft halo when lit, on a thin dark edge so it reads on any map. */
function glyphDraw(c, gl, x, y, s, o, lit) {
    const d = (im, al, k = 1) => { if (al > .005) { c.globalAlpha = al; c.drawImage(im, x - s * k / 2, y - s * k / 2, s * k, s * k); } };
    c.shadowColor = `rgba(6,2,12,${(.9 * o).toFixed(3)})`; c.shadowBlur = 5 * DPR;
    d(gl.rest, o);
    c.shadowBlur = 0;
    d(gl.hot, o * lit);
    c.globalCompositeOperation = "lighter"; d(gl.glow, o * lit * .3, 1.2); c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
}
/** A painted sprite, turned and faded. */
function spin(c, im, x, y, size, ang, al) {
    if (!im || al <= .004) return;
    c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = cl(al); c.drawImage(im, -size / 2, -size / 2, size, size); c.restore();
}
function bead(c, x, y, a, sz = 1) {
    if (a <= .005) return;
    const gr = c.createRadialGradient(x, y, 0, x, y, 7 * sz);
    gr.addColorStop(0, rgba(PEARL, a)); gr.addColorStop(.3, rgba(mix(GOLD_HI, GLINT, .5), a * .7)); gr.addColorStop(1, rgba(GOLD, 0));
    c.fillStyle = gr; c.beginPath(); c.arc(x, y, 7 * sz, 0, Math.PI * 2); c.fill();
}
/** An item's picture, whatever it has: a painted emblem in light, a portrait, a word, or its initial. */
function drawArt(c, item, x, y, s, o, lit, { cold = false, round = 15 } = {}) {
    if (o <= .005) return;
    if (item.emblem) {
        const gl = glyph(item.emblem);
        if (!gl.ready) return;
        if (cold) { c.globalAlpha = o * (.7 + .2 * lit); c.drawImage(gl.cold, x - s / 2, y - s / 2, s, s); c.globalAlpha = 1; }
        else glyphDraw(c, gl, x, y, s, o, lit);
        return;
    }
    if (item.img) {
        const im = portrait(item.img);
        if (!im.complete || !im.naturalWidth) return;
        c.save(); c.beginPath(); c.arc(x, y, round, 0, Math.PI * 2); c.clip();
        c.globalAlpha = o * (cold ? .35 : .86 + .14 * lit);
        const sw = im.naturalWidth, sh = Math.min(im.naturalHeight, sw);
        c.drawImage(im, 0, 0, sw, sh, x - round, y - round, round * 2, round * 2);
        c.restore();
        return;
    }
    const txt = item.text ?? (item.label ? [...item.label][0] : "·");
    const base = cold ? COLD : (hex(item.color) ? mix(hex(item.color), [196, 168, 236], .35) : [196, 168, 236]);
    c.font = `600 ${txt.length > 3 ? 11 : 13}px ${SERIF}`; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillStyle = rgba(mix(base, GOLD_HI, cold ? 0 : lit), o); c.fillText(txt, x, y + 1);
}

/** A curve round the ring, sampled once a frame and read at any angle. */
const SAMPLES = 240;
const table = (fn) => { const v = new Float32Array(SAMPLES); for (let i = 0; i < SAMPLES; i++) v[i] = fn(i * 360 / SAMPLES); return v; };
const read = (v) => (a) => { const u = mod(a, 360) / 360 * SAMPLES, i = Math.floor(u) % SAMPLES, f = u - Math.floor(u); return v[i] * (1 - f) + v[(i + 1) % SAMPLES] * f; };

/** Paints one RadialWheel. Made by the wheel when it mounts; destroy() when it is gone. */
export class Braid {
    constructor(wheel) {
        this.w = wheel;
        this.Q = !!wheel.quiet;
        const cv = this.cv = document.createElement("canvas");
        cv.className = "rw-canvas";
        cv.setAttribute("aria-hidden", "true");
        cv.width = cv.height = 1;
        this.X = cv.getContext("2d");
        this.G = document.createElement("canvas"); this.Y = this.G.getContext("2d");
        this.B4 = document.createElement("canvas"); this.B2 = document.createElement("canvas");
        wheel.root.prepend(cv);
        this.S = {
            phase: "idle", t0: 0, t: 0, last: now(), hub: 0, thr: null, ring: null, old: null, from: null, shape: null,
            burst: null, flash: null, deny: new Map(), holds: new Map(), box: null
        };
        const walk = (list) => { for (const it of list ?? []) { if (it.emblem) glyph(it.emblem); else if (it.img) portrait(it.img); walk(it.children); } };
        walk(wheel.items);
        this.raf = 0;
        this._tick = () => { this.raf = 0; if (!this.dead && this.draw()) this.invalidate(); };
        // Quiet draws still frames: on anything the pointer or the keys do.
        this._wake = () => this.invalidate();
        this._evs = ["focusin", "focusout", "pointerover", "pointerout", "pointerdown", "pointerup", "keydown", "keyup"];
        for (const ev of this._evs) wheel.root.addEventListener(ev, this._wake, true);
        live.add(this);
        preload();
        this._unwatch = onSprites(this._wake);
    }

    invalidate() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this._tick); }

    open() { Object.assign(this.S, { phase: "open", t0: now() }); this.invalidate(); }

    /** The reel-in; returns how long it takes. */
    close() {
        if (this.S.phase === "close") return Math.max(0, CLOSE_MS - (now() - this.S.t0));
        Object.assign(this.S, { phase: "close", t0: now() });
        this.invalidate();
        return this.Q ? 0 : CLOSE_MS;
    }

    /** A knot or the hub was chosen. final: the wheel folds after it (an action), else a choice or a toggle. */
    chosen(btn, final = true) {
        const S = this.S, r = S.ring, i = r?.buttons.indexOf(btn) ?? -1;
        if (!final) S.flash = { btn, t0: now() };
        else S.burst = { a: i >= 0 ? r.level.lay.angles[i] : 180, t0: now(), i };
        if (i >= 0 && !this.Q) r.K[i].vr -= final ? 110 : 45;   // she tugs the string: the knot jerks gently in
        this.invalidate();
    }

    /** Pressed something that can't be done: it shakes, and flashes cold. */
    deny(btn) { this.S.deny.set(btn, now()); this.invalidate(); }

    destroy() {
        if (this.dead) return;
        this.dead = true;
        live.delete(this);
        this._unwatch?.();
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = 0;
        for (const ev of this._evs) this.w.root?.removeEventListener(ev, this._wake, true);
        this.cv.remove();
        for (const c of [this.cv, this.G, this.B4, this.B2]) { c.width = c.height = 0; }
        this.S.deny.clear(); this.S.holds.clear();
        this.S.ring = this.S.old = this.S.from = this.S.shape = this.S.flash = this.S.burst = this.S.thr = null;
    }

    _pathFor(a0, a1, rf, step = 1.5) {
        let id = this.fid.get(rf);
        if (!id) this.fid.set(rf, id = ++this.nid);
        const key = `${id}|${a0.toFixed(2)}|${a1.toFixed(2)}|${step}`;
        let p = this.PC.get(key);
        if (!p) { p = new Path2D(); for (let a = a0, f = true; a <= a1 + 1e-6; a += step) { const [x, y] = P(rf(a), a); f ? p.moveTo(x, y) : p.lineTo(x, y); f = false; } this.PC.set(key, p); }
        return p;
    }

    _blank() {
        if (this.cv.width > 1) { this.X.setTransform(1, 0, 0, 1, 0, 0); this.X.clearRect(0, 0, this.cv.width, this.cv.height); }
    }

    /** One frame. Returns whether another is wanted. */
    draw() {
        const w = this.w, S = this.S, Q = this.Q, T = now(), root = w.root;
        const dt = Math.min(.05, (T - S.last) / 1000); S.last = T;
        if (!Q) S.t += dt;
        const t = S.t;
        if (!root || !w._centre || !w.level?.lay || S.phase === "idle") { this._blank(); return false; }
        const el = Q ? 1e5 : T - S.t0;
        if (S.phase === "close" && (Q || el > CLOSE_MS)) { this._blank(); return false; }
        this.PC = new Map(); this.fid = new WeakMap(); this.nid = 0;

        // ---- the ring: follow wheel.level. A new one re-braids out of the shape the last frame had
        if (w.level !== S.ring?.level) {
            const n = w.level.items.length;
            if (S.ring) { S.old = S.ring; S.from = S.shape; }
            S.ring = { level: w.level, items: w.level.items, buttons: w.level.buttons, t0: T, hot: new Array(n).fill(0), hover: -1, K: w.level.items.map(() => ({ r: 0, vr: 0, s: 0, vs: 0 })) };
            S.thr = null;
        }
        const C = S.ring, lay = C.level.lay, since = Q ? 1e5 : T - C.t0;
        if (S.old && (Q || since > TURN_MS)) S.old = S.from = null;
        const O = S.old, turned = O ? ease.inOut(cl(since / TURN_MS)) : 1;   // how far the ring has become the new one
        const { x: cx, y: cy, scale: sc } = w._centre;
        const TK = w._geom().tok, R = lay.R, N = C.items.length, SP = lay.step, big = lay.size / 47;   // 47: a knot's art on the first ring

        // ---- the canvas: only round the ring, cut to the screen
        DPR = Math.min(2, globalThis.devicePixelRatio || 1);
        {
            const vr = Math.max(R, S.from?.R ?? 0) + 92, pad = 16, vw = innerWidth, vh = innerHeight;
            const x0 = Math.max(0, Math.floor(cx - vr * sc - pad)), y0 = Math.max(0, Math.floor(cy - vr * sc - pad));
            const x1 = Math.min(vw, Math.ceil(cx + vr * sc + pad)), y1 = Math.min(vh, Math.ceil(cy + vr * sc + pad));
            if (x1 - x0 < 2 || y1 - y0 < 2) { this._blank(); return !Q; }
            const bw = Math.ceil((x1 - x0) / 32) * 32, bh = Math.ceil((y1 - y0) / 32) * 32;
            const W = Math.round(bw * DPR), H = Math.round(bh * DPR);
            if (this.cv.width !== W || this.cv.height !== H) {
                for (const c of [this.cv, this.G]) { c.width = W; c.height = H; }
                this.cv.style.width = `${bw}px`; this.cv.style.height = `${bh}px`;
            }
            if (!S.box || S.box.x !== x0 || S.box.y !== y0) this.cv.style.transform = `translate3d(${x0}px, ${y0}px, 0)`;
            S.box = { x: x0, y: y0 };
        }
        const X = this.X, Y = this.Y, G = this.G, cv = this.cv;
        const toWheel = (c) => c.setTransform(DPR * sc, 0, 0, DPR * sc, DPR * (cx - S.box.x), DPR * (cy - S.box.y));
        X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, cv.width, cv.height);
        Y.setTransform(1, 0, 0, 1, 0, 0); Y.clearRect(0, 0, G.width, G.height);

        // ---- timelines
        const opening = S.phase === "open", blooming = opening && el < 900 && !C.level.parent;
        let grow = 1, reveal = 1, tail = 0, reel = 0, fade = 1;
        if (opening) { grow = ease.out(cl(el / 360)); reveal = ease.out(cl(el / 420)); }
        else {
            const c = cl(el / 300);
            grow = 1 - ease.in(c); tail = ease.inOut(c); fade = cl(1 - c * 2.6); reel = ease.in(cl(el / 240));   // close: she reels them in
        }
        const k = 1 - Math.exp(-dt / .06), kd = 1 - Math.exp(-dt / .04);

        // ---- what is lit
        const lit = opening ? w.lit : null, hov = lit ? C.buttons.indexOf(lit) : -1;
        if (hov !== C.hover) { C.hover = hov; if (hov >= 0) S.thr = { i: hov, t0: T }; }
        C.hot.forEach((h, i) => { const tg = i === C.hover ? 1 : 0; C.hot[i] = h + (tg - h) * (Q ? 1 : tg > h ? k : kd); });
        S.hub += ((lit && lit === w.hubBtn ? 1 : 0) - S.hub) * (Q ? 1 : k);
        const anyHot = Math.max(0, ...C.hot), hotNow = C.hot.map((h, i) => [i, h]).filter(([, h]) => h > .01);
        const dis = (b) => b?.getAttribute("aria-disabled") === "true";
        let busy = false;   // something is still moving that quiet must also see through (a hold)

        // a breath that passes between gold and void: one swells while the other ebbs
        const bph = Q ? 0 : Math.sin(t * 2 * Math.PI / 5.5), gW = 1 + .18 * bph, vW = 1 - .18 * bph;
        // her knots hang on springs: a very small sway, a lift toward her when she takes one up, a tug on select
        for (let i = 0; i < N; i++) {
            const K = C.K[i], tr = (Q ? 0 : .45 * Math.sin(t * .47 + i * 2.3)) - 4 * C.hot[i], ts = Q ? 0 : .6 * Math.sin(t * .61 + i * 1.7) + .25 * Math.sin(t * 1.13 + i * 2.9);
            if (Q) { K.r = tr; K.s = ts; K.vr = K.vs = 0; continue; }
            for (let n = 0; n < 2; n++) { const h = dt / 2; K.vr += (150 * (tr - K.r) - 18 * K.vr) * h; K.r += K.vr * h; K.vs += (150 * (ts - K.s) - 18 * K.vs) * h; K.s += K.vs * h; }
        }
        const thr = S.thr, thrE = thr ? (Q ? 1e5 : T - thr.t0) : 1e5;
        if (thr && !thr.plucked && thrE > 160 && C.hover === thr.i && !Q) { C.K[thr.i].vs += 40; thr.plucked = true; }   // the pluck as her glint arrives

        // ---- where every knot is this frame, and how far it has kindled: { a, r, o, h, kin }
        const knots = C.items.map((_, i) => {
            const at = lay.angles[i], K = C.K[i], n = lay.slot[i], btn = C.buttons[i];
            let a = at, r = R, o = fade, kin = 0;
            if (blooming) {   // the first ring: each knot is thrown out on its string, then they kindle in a soft wave
                r = TK + 6 + (R - TK - 6) * castE((el - n * 22) / 380);
                o *= ease.out(cl((el - 150 - n * 30) / 220));
                kin = Math.sin(cl((el - 130 - n * 30) / 560) * Math.PI) * .85;
            } else if (O) {
                const off = dA(C.level.base, at), wait = C.level.dir > 0 ? Math.abs(off) / 180 * 70 : 40;
                if (C.level.dir > 0) a = C.level.base + off * ease.out(cl((since - 10) / (TURN_MS - 40)));   // into a group: they run out along the ring from the one she took
                o *= ease.out(cl((since - wait) / 170));
            }
            if (!opening) r = TK + 6 + (R - TK - 6) * grow;
            r = r - (r - TK - 4) * reel + K.r * (1 - reel);
            const dn = S.deny.get(btn), shk = !Q && dn && T - dn < 180 ? 3 * Math.sin((T - dn) / 18) : 0;
            return { a: a + (K.s + shk) / R * 57.3, r, o, h: C.hot[i], kin };
        });
        C.knots = knots;
        // the ring she left: its knots fade where they hung, or run back into the one they came from
        const ghosts = O?.knots && opening ? O.knots.map((q) => {
            const home = O.level.base, u = cl(since / 170);
            return { ...q, a: C.level.dir < 0 ? home + dA(home, q.a) * (1 - ease.inOut(cl(since / 220))) : q.a, o: q.o * (1 - ease.inOut(u)), h: q.h * (1 - u) };
        }) : [];

        // ---- the ring's shape, sampled round it: how the strands wind, how far out they run, where knots cover them
        const twist = Math.PI / SP * (lay.slots <= 8 ? 2 : 1), wide = cl(SP / 4.4, 5, 9), bell = Math.min(24, SP * .5);
        const hotA = hotNow.map(([i, h]) => [lay.angles[i], h]);
        const shape = S.shape = {
            R: O ? S.from.R + (R - S.from.R) * turned : R,
            wind: table((a) => {
                const v = wide * Math.sin(twist * dA(lay.base, a)) * (1 - .62 * hotA.reduce((s, [b, h]) => s + h * g(dA(a, b), bell), 0));
                return O ? read(S.from.wind)(a) * (1 - turned) + v * turned : v;
            })
        };
        const covers = [...knots, ...ghosts].filter(q => q.o > .01), kw = 20 * big / R * 57.3, c0 = 15.5 * big / R * 57.3, c1 = 14 * big / R * 57.3;
        const mask = read(table((a) => 1 - .9 * covers.reduce((m, q) => Math.max(m, q.o * g(dA(a, q.a), kw)), 0)));
        // inside a nest the strands sink out of sight, so nothing runs behind the icon
        const clear = read(table((a) => covers.reduce((m, q) => Math.min(m, 1 - q.o * (1 - sst(cl((Math.abs(dA(a, q.a)) - c0) / c1)))), 1)));
        const hotAt = read(table((a) => hotA.reduce((s, [b, h]) => s + h * g(dA(a, b), Math.min(20, SP * .45)), 0)));
        const dimAt = read(table((a) => 1 - .3 * anyHot * (1 - hotA.reduce((m, [b, h]) => Math.max(m, h * g(dA(a, b), Math.min(26, SP * .8))), 0))));
        // the knots pull the strands along with them as they are thrown out and reeled in
        const base = blooming || !opening ? TK + 6 + (R - TK - 6) * (opening ? castE((el - 40) / 380) : grow * (1 - reel * .6)) : shape.R;
        const wind = read(shape.wind);
        const slack = (a) => Q ? 0 : .5 * Math.sin(rad(3 * a) + t * .35) + .3 * Math.sin(rad(5 * a) - t * .27);
        // the two strands of the braid; where they cross between actions, gold and void take turns on top
        const strand = (sgn) => (a) => base + sgn * grow * wind(a) + slack(a);
        const sG = strand(1), sV = strand(-1);
        // light slides along the strands as a few smooth glints
        const glint = (a, sp, off) => g(dA(a, t * sp + off), 12);
        const gGl = (a) => glint(a, 26, 0) + glint(a, 26, 180), vGl = (a) => glint(a, -19, 90) + glint(a, -19, 270);
        // a glow runs once round from the knot she took as the ring turns
        const wash = O && opening ? (a) => .5 * Math.sin(Math.PI * cl(since / TURN_MS)) * g(Math.abs(dA(C.level.dir < 0 ? O.level.base : C.level.base, a)) - 180 * ease.out(cl(since / TURN_MS)), 26) : () => 0;
        const goldL = (a) => gW * (.62 + .1 * Math.sin(rad(3 * a) + t * .5) + .35 * gGl(a)) * dimAt(a) + 1.1 * hotAt(a) + wash(a);
        const voidL = (a) => vW * (.64 + .1 * Math.sin(rad(2 * a) - t * .4) + .3 * vGl(a)) * dimAt(a) + .22 * hotAt(a) + .4 * wash(a);
        const pathFor = (a0, a1, rf, step) => this._pathFor(a0, a1, rf, step);

        // ---- a soft vignette that follows the ring, only enough to lift the light off the map (never over the token)
        toWheel(X);
        {
            const outer = R + 88, gr = X.createRadialGradient(0, 0, 0, 0, 0, outer), at = (r) => cl(r / outer);
            gr.addColorStop(at(TK), "rgba(8,3,14,0)"); gr.addColorStop(at(R - 40), rgba([8, 3, 14], .2 * grow)); gr.addColorStop(at(R + 10), rgba([8, 3, 14], .28 * grow)); gr.addColorStop(1, "rgba(8,3,14,0)");
            X.fillStyle = gr; X.beginPath(); X.arc(0, 0, outer, 0, Math.PI * 2); X.arc(0, 0, TK, 0, Math.PI * 2, true); X.fill();
            // a dark eye under each knot, so its glyph sits clean inside the thread
            for (const q of covers) {
                const [x, y] = P(q.r, q.a), er = 26 * big, e = X.createRadialGradient(x, y, 0, x, y, er);
                e.addColorStop(0, rgba(INK, .62 * q.o)); e.addColorStop(.6, rgba(INK, .42 * q.o)); e.addColorStop(1, "rgba(8,2,14,0)");
                X.fillStyle = e; X.beginPath(); X.arc(x, y, er, 0, Math.PI * 2); X.fill();
            }
        }

        // ---- the painted strands, laid on the board under the light. Void first, gold over it, then the void once
        // more where it is its turn to pass on top: a woven braid.
        const E = ribbons(G.width, G.height, DPR * sc, DPR * (cx - S.box.x), DPR * (cy - S.box.y));
        const [a0, a1] = [360 * tail, 360 * reveal];
        if (E) {
            const veil = sprite("aura"), vs = 370 * R / RING;
            spin(X, veil, 0, 0, vs * (.92 + .08 * grow), t * .05, .75 * grow * vW); spin(X, veil, 0, 0, vs * 1.04, 2.1 - t * .035, .45 * grow);
            const gone = cl((1 - tail) * 2.5), tiles = 4, slim = .8 + .2 * cl(big * 1.4 - .4);   // on closing they thin away before they reach her
            // a strand: wider and brighter where she points, thinning to nothing at its growing end and into each nest
            const ribbon = (kind, b0, b1, rf, wd, light, body, sp) => {
                const pts = [], tip = 10;
                for (let a = b0; ; a = Math.min(b1, a + 2)) {
                    const [x, y] = P(rf(a), a), e = reveal < 1 || tail > 0 ? cl(Math.min(a - b0, b1 - a) / tip) : 1;
                    pts.push([x, y, a / 360 * tiles, wd(a) * (.35 + .65 * e), light(a) * e * gone, body(a) * e * gone]);
                    if (a >= b1) break;
                }
                E.draw(kind, pts, t * sp);
            };
            const thin = (a) => 1 - .35 * (1 - mask(a));
            const wG = (a) => (8.2 + 2.2 * hotAt(a)) * thin(a) * slim, wV = (a) => (10 + 1.2 * hotAt(a)) * thin(a) * slim;
            const lG = (a) => clear(a) * goldL(a) * 1.18, lV = (a) => clear(a) * voidL(a) * 1.6;
            const bG = (a) => .85 * grow * clear(a) * (.4 + .6 * dimAt(a)), bV = (a) => grow * clear(a) * (.4 + .6 * dimAt(a));
            // the void's turn on top: every other crossing between two knots
            const top = lay.slots > 8 ? null : (a) => { const u = mod(a - lay.base, 360) / SP, q = Math.floor(u); return q % 2 ? sst(cl(g((u - q - .5) * SP, 11) * 1.5)) * turned : 0; };
            if (a1 - a0 > 2) {
                ribbon("void", a0 + 180, a1 + 180, sV, wV, lV, bV, .07);
                ribbon("gold", a0, a1, sG, wG, lG, bG, .11);
                if (top) ribbon("void", a0 + 180, a1 + 180, sV, wV, (a) => lV(a) * top(a), (a) => bV(a) * top(a), .07);
            }
            // the strand she takes up: gold silk from her token to the knot
            for (const { a, r, h } of knots) {
                if (h < .02 || !opening) continue;
                const pts = [], len = cl(h * 1.4), r0 = TK + 5, r1 = r - 25 * big;
                for (let s = 0; s <= 1.0001; s += .05) {
                    const q = r0 + (r1 - r0) * s * len, off = 2.6 * Math.sin(s * Math.PI) * Math.sin(s * Math.PI * 2 - t * 2.4), [x, y] = P(q, a + off * 57.3 / q);
                    pts.push([x, y, s * .4, 3.6 * (.5 + .5 * Math.sin(s * Math.PI)), 1.25 * h * Math.min(1, s * 6, (1 - s) * 8 + .2), .5 * h]);
                }
                E.draw("gold", pts, t * .22);
            }
        }

        // ---- light layer (Y): crisp strokes, bloomed onto the canvas afterwards
        toWheel(Y); Y.lineCap = "round"; Y.lineJoin = "round";
        if (!E) {
            const v = (a) => voidL(a) * mask(a), d = (a) => goldL(a) * mask(a);
            Y.lineWidth = 7; Y.strokeStyle = conic(Y, a => v(a) * .14, VIO); Y.stroke(pathFor(a0 + 180, a1 + 180, sV));
            Y.lineWidth = 10; Y.strokeStyle = conic(Y, a => d(a) * .3, GOLD); Y.stroke(pathFor(a0, a1, sG));
            Y.lineWidth = 5.6; Y.strokeStyle = conic(Y, a => v(a) * .7, RIM); Y.stroke(pathFor(a0 + 180, a1 + 180, sV));
            Y.lineWidth = 2.6; Y.strokeStyle = conic(Y, a => d(a) * .8, GOLD); Y.stroke(pathFor(a0, a1, sG));
            Y.lineWidth = 1.1; Y.strokeStyle = conic(Y, a => d(a) * 1.25, GOLD_HI); Y.stroke(pathFor(a0, a1, sG));
        }
        Y.lineWidth = 1.2; Y.strokeStyle = conic(Y, a => (E ? .5 : .75) * gGl(a) * dimAt(a) * mask(a) * gW, GLINT); Y.stroke(pathFor(a0, a1, sG));
        // her strings: from her token to each knot, faint and fine; the one she takes up draws taut, and select flashes it
        {
            const Be = S.burst ? (Q ? 1e5 : T - S.burst.t0) : 1e9, faint = lay.dense ? .16 : .26;
            knots.forEach((q, i) => {
                const end = q.r - 22 * big;
                if (end <= TK + 4) return;
                const [x1, y1] = P(end, q.a), [x0, y0] = P(TK + 3, q.a), h = q.h, tug = S.burst && S.burst.i === i ? Math.exp(-Be / 300) : 0;
                const vib = thr && thr.i === i && thrE > 160 && !Q ? 2 * Math.sin(2 * Math.PI * (thrE - 160) / 62) * Math.exp(-(thrE - 160) / 140) : 0;
                const flung = blooming ? .35 * (1 - cl((el - i * 22 - 340) / 300)) : 0;
                const al = (faint + flung) * (blooming ? cl((el - i * 22) / 60) : O ? q.o : 1 - reel) + .5 * h + .8 * tug, cut = dis(C.buttons[i]);
                string(Y, x0, y0, x1, y1, 2.2 * (1 - h) * (1 - tug), vib, .75 + .7 * Math.max(h, tug), cut ? COLD : mix(GOLD, GOLD_HI, Math.max(h, tug) * .7), cl(al) * (cut ? .6 : 1));
            });
        }
        // knots: a nest of her silk round each action, its painted glyph inside. They go on top of the bloom (late), so they stay crisp
        const late = [], nestV = sprite("nest-void"), nestG = sprite("nest-gold");
        const nest = (x, y, size, seed, o, lt, off) => {
            if (!nestV || !nestG) return;
            const turn = seed * 1.7 + t * .16;
            spin(X, nestV, x, y, size, turn, o * (1 - .8 * lt) * (off ? .3 : .68));
            if (!off) spin(X, nestG, x, y, size * (.9 + .14 * lt), turn * 1.3 + lt * .6, o * lt);
        };
        const ringed = (x, y, r, col, lw = 1, from = 0, to = Math.PI * 2) => { Y.lineWidth = lw; Y.strokeStyle = col; Y.beginPath(); Y.arc(x, y, r, from, to); Y.stroke(); };
        for (const [ring, list, scale] of [[O, ghosts, (O?.level.lay.size ?? 47) / 47], [C, knots, big]]) list.forEach((q, i) => {
            if (q.o <= .005) return;
            const item = ring.items[i], btn = ring.buttons[i], [x, y] = P(q.r, q.a), off = !!item.disabled || dis(btn), { o, h } = q, rim = 25 * scale;
            if (ring === C) {
                if (h > .02 && (off || !nestG)) ringed(x, y, rim + 2 * h, rgba(off ? COLD : GOLD_HI, h * .5));
                if (o < 1 && opening) ringed(x, y, (12 + 14 * o) * scale, rgba(GOLD_HI, (1 - o) * .7));
                const dn = S.deny.get(btn), dd = dn && T - dn < 700 ? 1 - (T - dn) / 700 : 0;
                if (dd > 0) { Y.setLineDash([4, 4]); ringed(x, y, 24 * scale, rgba(COLD, .7 * dd)); Y.setLineDash([]); }
                // a choice or a toggle taken: a ring of her light opens from it
                const fl = S.flash?.btn === btn ? cl((Q ? 1e5 : T - S.flash.t0) / 420) : 1;
                if (fl < 1) ringed(x, y, rim + 18 * ease.out(fl), rgba(GOLD_HI, (1 - fl) * .9), 2);
            }
            // switched on: a gold clasp stays round it
            if (item.pressed && !off) ringed(x, y, 23 * scale, rgba(GOLD, .8 * o), 1.6);
            if (item.recent) bead(Y, x - 17 * scale, y - 17 * scale, .6 * o, .5);
            const pop = .8 + .2 * ease.back(o), s = 47 * scale * pop * (1 + .12 * h), oo = o * (item.dim && !off ? .6 : 1) * (1 - .18 * anyHot * (1 - h));
            // each nest kindles gold as it arrives, then cools to violet
            late.push(() => { nest(x, y, 78 * scale * pop * (1 + .06 * h), i, oo, Math.max(h, q.kin ?? 0), off); drawArt(X, item, x, y, s, oo, h, { cold: off, round: 19 * scale * (1 + .1 * h) }); });
        });
        // hover: a twisted thread runs from her to the knot, a gold bead along it
        knots.forEach(({ a, r, h }, i) => {
            if (h < .02 || !opening) return;
            const len = cl(h * 1.4), run = r - 25 * big - TK - 4;
            Y.beginPath();
            for (let s = 0; s <= len + 1e-6; s += .04) {
                const q = TK + 4 + run * s, off = -4.5 * Math.sin(s * Math.PI) * Math.cos(s * Math.PI * 2 + t * 3);
                const [x, y] = P(q, a + off * 60 / q); s ? Y.lineTo(x, y) : Y.moveTo(x, y);
            }
            Y.lineWidth = E ? .8 : 1.2; Y.strokeStyle = rgba(RIM, h * .6); Y.stroke();
            if (S.thr?.i === i) {
                const s = cl((Q ? 1e5 : T - S.thr.t0) / 160);
                if (s < 1) for (let q = 0; q < 7; q++) { const u = ease.inOut(s) - q * .045; if (u < 0) break; const [x, y] = P(TK + 4 + run * u, a); bead(Y, x, y, (1 - q / 7) * .95, 1.5 - q * .15); }
            }
        });

        // ---- a hold: a rose ring sweeps round what is held; full means done
        {
            const held = new Set(C.buttons.filter(b => b.classList.contains("holding")));
            for (const b of S.holds.keys()) if (!held.has(b)) S.holds.delete(b);
            for (const b of held) {
                if (!S.holds.has(b)) S.holds.set(b, T);
                busy = true;
                const p = cl((T - S.holds.get(b)) / HOLD_MS), q = knots[C.buttons.indexOf(b)], [x, y] = P(q.r, q.a), r = 28 * big;
                ringed(x, y, r, rgba(ROSE, .25)); ringed(x, y, r, rgba(ROSE, .95), 2.4, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
            }
        }

        // ---- select: six comets each run a sixth of the braid and dive into her, then a soft gold bloom, then her flower
        if (S.burst) {
            const e = Q ? 1e5 : T - S.burst.t0, s = cl(e / 200), s2 = cl((e - 170) / 130), s3 = cl((e - 240) / 160);
            if (s2 < 1 && e < 330) for (let c = 0; c < 6; c++) {
                const a = S.burst.a + c * 60 + 60 * ease.inOut(s), rIn = s2 > 0 ? base - (base - TK) * ease.in(s2) : null;
                for (let q = 0; q < 12; q++) {
                    const aa = a - (s2 > 0 ? 0 : q * 1.5), r = rIn != null ? rIn + q * 3.5 : sG(aa), [x, y] = P(r, aa);
                    bead(Y, x, y, (1 - q / 12) * (1 - s2 * .5) * .8, 1.3 - q / 12);
                }
            }
            if (E && s3 > 0 && e < 1000) {
                const u3 = cl((e - 240) / 420);   // the painted bloom opens from her like a skirt of light, and thins away
                late.push(() => { X.globalCompositeOperation = "lighter"; spin(X, sprite("bloom"), 0, 0, TK / .27 * 2 * (.96 + .2 * ease.out(u3)), .9 * ease.out(u3), Math.min(1, u3 * 6) * (1 - u3) ** 1.5 * .78); X.globalCompositeOperation = "source-over"; });
            } else if (s3 > 0 && s3 < 1) { const gr = Y.createRadialGradient(0, 0, TK, 0, 0, TK + 34); gr.addColorStop(0, rgba(GOLD, .55 * (1 - s3))); gr.addColorStop(1, rgba(GOLD, 0)); Y.fillStyle = gr; Y.beginPath(); Y.arc(0, 0, TK + 34, 0, Math.PI * 2); Y.arc(0, 0, TK, 0, Math.PI * 2, true); Y.fill(); }
            const u = cl((e - 220) / 180), fo = 1 - cl((e - 400) / 200);
            if (u > 0 && !Q) flower(Y, 0, -TK - 10, 7.5 * ease.back(u), .85 * fo);
            if (e > 1000) S.burst = null;
        }
        // her: a thin HP thread hugging the token, warmer when the hub is pointed at
        const sub = w.subject ?? {};
        if (sub.hpMax) {
            const f = cl((sub.hp ?? 0) / sub.hpMax), fl = S.burst ? Math.sin(cl(((Q ? 1e5 : T - S.burst.t0) - 240) / 210) * Math.PI) : 0;
            ringed(0, 0, TK + 4, rgba(f <= .34 ? [236, 140, 140] : GOLD, (.45 + .4 * S.hub + .3 * fl) * grow), 1.4 + .6 * fl + .6 * S.hub, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
            ringed(0, 0, TK + 4, rgba(VIO_HI, .22 * grow), 1, -Math.PI / 2 + f * Math.PI * 2, Math.PI * 1.5);
        } else if (S.hub > .01) ringed(0, 0, TK + 4, rgba(GOLD, .6 * S.hub * grow), 1.2);

        // ---- bloom: a wide soft halo and a tighter one from small blurred copies of the light layer, then the crisp light
        X.setTransform(1, 0, 0, 1, 0, 0);
        if (E) X.drawImage(E.canvas, 0, 0);
        X.globalCompositeOperation = "lighter";
        for (const [cvs, div, blur, al] of [[this.B4, 4, 8, .36], [this.B2, 2, 3.5, .6]]) {
            const sw = Math.ceil(G.width / div), sh = Math.ceil(G.height / div);
            if (cvs.width !== sw || cvs.height !== sh) { cvs.width = sw; cvs.height = sh; }
            const bc = cvs.getContext("2d"); bc.clearRect(0, 0, sw, sh); bc.filter = `blur(${(blur * DPR * sc / div).toFixed(2)}px)`; bc.drawImage(G, 0, 0, sw, sh); if (E) { bc.globalAlpha = .6; bc.drawImage(E.canvas, 0, 0, sw, sh); bc.globalAlpha = 1; } bc.filter = "none";
            X.globalAlpha = al; X.drawImage(cvs, 0, 0, sw, sh, 0, 0, G.width, G.height);
        }
        X.globalAlpha = 1; X.drawImage(G, 0, 0);
        X.globalCompositeOperation = "source-over";
        toWheel(X); X.lineCap = "round";
        for (const f of late) f();

        // ---- her inscription under her token: whose wheel and her HP, the open group, or what a click on her does
        {
            X.globalAlpha = grow;
            const hub = S.hub > .5, group = C.level.parent, item = w.hubBtn._rwItem;
            const hp = sub.hpMax ? ` · ${sub.hp ?? 0}/${sub.hpMax}` : "";
            const txt = hub ? caps(item.label) : group ? caps(C.level.title) : `${caps(w.title)}${hp}`;
            const font = `600 12px ${SERIF}`, fill = hub || group ? rgba(GOLD_HI, 1) : "rgba(236,226,244,.95)", glow = hub ? S.hub : group ? turned * .6 : 0;
            if (textW(txt, font, 1.4) < 2.1 * (TK + 16)) arcText(X, txt, TK + 16, 180, font, fill, 1.4, glow);
            else if (!hub && !group && hp) {   // a long name: her HP goes under it, so neither reaches the nests at the sides
                let size = 12; while (size > 9 && textW(caps(w.title), `600 ${size}px ${SERIF}`, .8) > 2 * TK + 22) size -= .5;
                flatAt(X, [[caps(w.title), `600 ${size}px ${SERIF}`, fill, .8, 0], [`${sub.hp ?? 0}/${sub.hpMax}`, `600 11px ${SERIF}`, fill, .8, 0]], 0, TK + 13, "center");
            } else flatAt(X, [[txt, font, fill, 1.4, glow]], 0, TK + 17, "center");
            if (item.tip && S.hub > .01) flatAt(X, [[item.tip, `italic 400 12px ${SERIF}`, rgba(WARN_TXT, .85 * S.hub), .2, 0]], 0, TK + 33, "center");
            X.globalAlpha = 1;
        }
        return !Q || busy || S.phase === "close";
    }
}
