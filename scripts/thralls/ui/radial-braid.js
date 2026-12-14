// Elouise's command wheel, drawn: the Braid (design/wheel-v3e.html, approved Dec 2026). Two strands, Vitality
// gold and Void violet, braid round the token; where they cross are her actions, each a knot on one of her
// strings, its emblem drawn in light. A group opens a finer braid further out. Everything is painted on one
// small canvas over the board, sized to the wheel (not the screen): crisp light strokes on a light layer,
// bloomed onto the visible canvas from small blurred copies, then the void's dark core and the words.
//
// radial-view.js owns the wheel: its buttons (invisible hit targets, kept for keys, focus, screen readers and
// the deck's own handlers), layout and fitting. This file only reads that state every frame and draws it:
// what is lit is what has focus, the fan is wheel.fan, the centre and scale are wheel._centre.
// Motion runs on one requestAnimationFrame loop while the wheel is open; quiet (the deckQuiet setting or the
// system's reduced motion) draws still frames only when something changes.
// The strands, the nests round the knots, the veil behind and the bloom are painted (radial-energy.js); without
// WebGL the strands fall back to drawn strokes.

import { ribbons, sprite, onSprites, preload } from "./radial-energy.js";

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;

export const TOK = 50;          // the token radius the wheel is drawn for at scale 1
export const RING = 120;        // where her knots sit (further out round a large token)
export const FAN_GAP = 180;     // from the knots out to a group's finer braid
export const SERIF = `"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
export const F_TIP = `italic 400 14.5px ${SERIF}`;
export const TIP_W = 250;       // a tip or reason wraps at this width, two lines at most
export const mainFont = (h = 0) => `600 ${(14 + h * .6).toFixed(2)}px ${SERIF}`;
export const seedFont = (h = 0) => `600 ${(12.5 + h * .5).toFixed(2)}px ${SERIF}`;
export const fanStep = (n) => n > 6 ? 26 : n > 4 ? 30 : 32;
export const CLOSE_MS = 380;    // the reel-in, start to gone
const HOLD_MS = 800;            // deck-motion.js holdToConfirm

// Her palette: champagne gold, a violet that sheens lavender, pearl glints.
const GOLD = [242, 206, 124], GOLD_HI = [255, 246, 226], VIO = [112, 60, 182], VIO_HI = [172, 132, 232], VCORE = [20, 6, 32], COLD = [150, 160, 178];
const RIM = [186, 146, 240], GLINT = [238, 228, 255], PEARL = [248, 242, 252], ROSE = [246, 180, 192], INK = [8, 2, 14];
const LAV_TXT = [216, 203, 232], TIP_TXT = [242, 230, 204], WHY_TXT = [236, 166, 138], WARN_TXT = [241, 220, 170], COLD_TXT = [127, 139, 158];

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

// ---- text: measured once, wrapped to two lines --------------------------------------------------------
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
export function wrap(str, font, track = 0, max = TIP_W, most = 2) {
    if (!str) return [];
    const lines = [];
    let cur = "";
    for (const word of String(str).split(/\s+/)) {
        const next = cur ? `${cur} ${word}` : word;
        if (cur && textW(next, font, track) > max) { lines.push(cur); cur = word; } else cur = next;
    }
    if (cur) lines.push(cur);
    if (lines.length <= most) return lines;
    const keep = lines.slice(0, most);
    let last = `${keep[most - 1]} ${lines[most]}`;
    while (last.length > 1 && textW(`${last}…`, font, track) > max) last = last.slice(0, -1).trimEnd();
    keep[most - 1] = `${last}…`;
    return keep;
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
        const out = new Uint8ClampedArray(p.length), edg = new Uint8ClampedArray(p.length);
        for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
            const k = (j * s + i) * 4, a = p[k + 3] / 255;
            const lum = (.3 * p[k] + .59 * p[k + 1] + .11 * p[k + 2]) / 255;
            const edge = cl(a - Math.min(A(i - 2, j), A(i + 2, j), A(i, j - 2), A(i, j + 2)));
            out[k] = out[k + 1] = out[k + 2] = 255; out[k + 3] = cl(a * (.22 + .78 * lum ** 1.15) + edge * .9) * 255;
            edg[k] = edg[k + 1] = edg[k + 2] = 255; edg[k + 3] = cl(edge * 1.2 + a * lum ** 3 * .5) * 255;
        }
        x.putImageData(new ImageData(out, s, s), 0, 0);
        const ec = document.createElement("canvas"); ec.width = ec.height = s; ec.getContext("2d").putImageData(new ImageData(edg, s, s), 0, 0);
        const tint = (col, m = c) => {
            const t = document.createElement("canvas"); t.width = t.height = s; const y = t.getContext("2d");
            y.fillStyle = rgba(col, 1); y.fillRect(0, 0, s, s); y.globalCompositeOperation = "destination-in"; y.drawImage(m, 0, 0); return t;
        };
        rec.coreDim = tint([233, 224, 255], ec); rec.coreGold = tint([255, 241, 200], ec);
        rec.dim = tint([143, 108, 200]); rec.gold = tint(GOLD); rec.cold = tint([127, 139, 158]);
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
/** Level text at (x, y), for the sides where text on the arc would stand on end. align: left, right or center. */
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
function flatText(c, lines, r, a) {
    const [x, y] = P(r, a);
    flatAt(c, lines, x, y - (lines.length - 1) * 8 + (Math.cos(rad(a)) < 0 ? 4 : -4), Math.sin(rad(a)) > 0 ? "left" : "right");
}
/** A label and its lines under it: on the arc at top and bottom, level at the sides. */
function label(c, lines, r, a, lvl) {
    if (lvl) return flatText(c, lines, r - 2, a);
    lines.forEach(([txt, font, fill, track, glow], k) => arcText(c, txt, r + k * 16, a, font, fill, track, glow));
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
        c.globalAlpha = o * (cold ? .35 : .5 + .45 * lit);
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
        const n = wheel.items.length;
        this.S = {
            phase: "idle", t0: 0, t: 0, last: now(), hover: -1, hot: new Array(n).fill(0), hub: 0, thr: null,
            fan: null, old: null, fanSrc: null, fanItems: null, burst: null, flash: null, deny: new Map(), holds: new Map(),
            K: wheel.items.map(() => ({ r: 0, vr: 0, s: 0, vs: 0 })), cc: null, box: null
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

    /** A petal, seed or the hub was chosen. final: the wheel folds after it (an action), else a choice or a toggle. */
    chosen(btn, final = true) {
        const S = this.S, w = this.w, T = now(), sp = 360 / w.items.length;
        const i = w.petals.indexOf(btn), F = S.fan, j = F ? F.buttons.indexOf(btn) : -1;
        if (!final) {
            S.flash = { btn, t0: T };
            if (F && !this.Q) S.K[F.i].vr -= 45;
        } else {
            const ki = i >= 0 ? i : j >= 0 ? F.i : null;
            S.burst = { a: ki != null ? ki * sp : 180, t0: T, i: ki };
            if (ki != null && !this.Q) S.K[ki].vr -= 110;   // she tugs the string: the knot jerks gently in
            if (j >= 0) F.gone = T;
        }
        this.invalidate();
    }

    /** Pressed something that can't be done: it shakes, and its threads flash cold. */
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
        this.S.fan = this.S.old = this.S.fanSrc = this.S.fanItems = this.S.flash = this.S.burst = null;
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
        if (!root || !w._centre || S.phase === "idle") { this._blank(); return false; }
        const el = Q ? 1e5 : T - S.t0;
        if (S.phase === "close" && (Q || el > CLOSE_MS)) { this._blank(); return false; }
        this.PC = new Map(); this.fid = new WeakMap(); this.nid = 0;

        // ---- where: the wheel's centre (gliding with the buttons when a fan makes it move), its size
        const c0 = w._centre;
        if (!S.cc || Q || !w._glideFit) S.cc = { ...c0 };
        else { const f = 1 - Math.exp(-dt / .08); for (const k of ["x", "y", "scale"]) S.cc[k] += (c0[k] - S.cc[k]) * f; }
        const { x: cx, y: cy, scale: sc } = S.cc;
        const gm = w._geom(), TK = gm.tok, R = gm.R;
        const items = w.items, N = items.length, SP = 360 / N;

        // ---- the fan: follow wheel.fan; a new one (or a turned page) blooms, the one before fades
        const wf = w.fan?.points ? w.fan : null;
        if (wf !== S.fanSrc || (wf && wf.items !== S.fanItems)) {
            if (S.fan) S.old = { ...S.fan, closing: T };
            S.fanSrc = wf; S.fanItems = wf?.items ?? null;
            S.fan = wf ? { src: wf, i: w.petals.indexOf(wf.parentBtn), kids: wf.items.slice(), buttons: wf.buttons.slice(), at: [], step: wf.step, r: wf.radius, t0: T, hot: new Array(wf.items.length).fill(0), hover: -1, gone: 0 } : null;
        }
        if (S.fan) { S.fan.at = wf.points.map(p => p.a); S.fan.r = wf.radius; S.fan.step = wf.step; }
        const F = S.fan, O = S.old && (Q ? false : T - S.old.closing < 320) ? S.old : null;
        if (!O) S.old = null;

        // ---- the canvas: only round the wheel, cut to the screen
        DPR = Math.min(2, globalThis.devicePixelRatio || 1);
        {
            const ext = w._ext ?? { l: R + 70, r: R + 70, t: R + 70, b: R + 70 };
            const vr = (F || O) ? Math.max(F?.r ?? 0, O?.r ?? 0) + 130 : R + 90, pad = 24;
            const vw = innerWidth, vh = innerHeight;
            const x0 = Math.max(0, Math.floor(cx - Math.max(ext.l, vr) * sc - pad)), y0 = Math.max(0, Math.floor(cy - Math.max(ext.t, vr) * sc - pad));
            const x1 = Math.min(vw, Math.ceil(cx + Math.max(ext.r, vr) * sc + pad)), y1 = Math.min(vh, Math.ceil(cy + Math.max(ext.b, vr) * sc + pad));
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
        let grow, reveal, tail = 0, ign, cast, reel = 0;
        const opening = S.phase === "open";
        if (opening) {
            grow = ease.out(cl(el / 420)); reveal = ease.out(cl(el / 480));
            cast = (i) => castE((el - i * 30) / 420);                         // each knot is thrown out on its string, overshoots a touch, settles
            ign = (i) => ease.out(cl((el - 240 - i * 45) / 260));             // then they kindle in a soft wave
        } else {
            const c = cl(el / 340);
            grow = 1 - ease.in(c); reveal = 1; tail = ease.inOut(c); ign = () => cl(1 - c * 3);
            cast = () => 1; reel = ease.in(cl(el / 260));                    // close: she reels them in
        }
        const k = 1 - Math.exp(-dt / .085), kd = 1 - Math.exp(-dt / .04);

        // ---- what is lit: what has the focus (the pointer takes it along), once she has moved or pressed a key
        const ae = document.activeElement, lit = opening && !w._idle && root.contains(ae) ? ae : null;
        const hov = lit ? w.petals.indexOf(lit) : -1;
        if (hov !== S.hover) { S.hover = hov; if (hov >= 0) S.thr = { i: hov, t0: T }; }
        S.hot.forEach((h, i) => { const tg = i === S.hover ? 1 : 0; S.hot[i] = h + (tg - h) * (Q ? 1 : tg > h ? k : kd); });
        const hubOn = opening && !!w.hub && !!w.hubBtn && (lit === w.hubBtn || w.hubBtn.matches(":hover"));
        S.hub += ((hubOn ? 1 : 0) - S.hub) * (Q ? 1 : k);
        if (F) {
            const j = lit ? F.buttons.indexOf(lit) : -1;
            if (j !== F.hover) { F.hover = j; if (j >= 0) F.thr = { j, t0: T }; }
            F.hot.forEach((h, j2) => { const tg = j2 === F.hover ? 1 : 0; F.hot[j2] = h + (tg - h) * (Q ? 1 : tg > h ? k : kd); });
        }
        const fanP = F ? ease.out(cl((Q ? 1e5 : T - F.t0) / 440)) * (F.gone ? 1 - cl((T - F.gone) / 260) : 1) : 0;
        const anyHot = Math.max(0, ...S.hot);
        const dis = (b) => b?.getAttribute("aria-disabled") === "true";
        let busy = false;   // something is still moving that quiet must also see through (a hold)

        // a breath that passes between gold and void: one swells while the other ebbs
        const bph = Q ? 0 : Math.sin(t * 2 * Math.PI / 5.5), gW = 1 + .18 * bph, vW = 1 - .18 * bph;
        // her knots hang on springs: a very small sway, a lift toward her when she takes one up, a tug on select
        for (let i = 0; i < N; i++) {
            const K = S.K[i], tr = (Q ? 0 : .45 * Math.sin(t * .47 + i * 2.3)) - 4 * S.hot[i], ts = Q ? 0 : .6 * Math.sin(t * .61 + i * 1.7) + .25 * Math.sin(t * 1.13 + i * 2.9);
            if (Q) { K.r = tr; K.s = ts; K.vr = K.vs = 0; continue; }
            for (let n = 0; n < 2; n++) { const h = dt / 2; K.vr += (150 * (tr - K.r) - 18 * K.vr) * h; K.r += K.vr * h; K.vs += (150 * (ts - K.s) - 18 * K.vs) * h; K.s += K.vs * h; }
        }
        const thr = S.thr, thrE = thr ? (Q ? 1e5 : T - thr.t0) : 1e5;
        if (thr && !thr.plucked && thrE > 200 && S.hover === thr.i && !Q) { S.K[thr.i].vs += 40; thr.plucked = true; }   // the pluck as her glint arrives
        const kr = [], ka = [];
        for (let i = 0; i < N; i++) {
            const base = TK + 6 + (R - TK - 6) * (opening ? cast(i) : grow);
            kr[i] = base - (base - TK - 4) * reel + S.K[i].r * (1 - reel);
            const dn = S.deny.get(w.petals[i]), shk = !Q && dn && T - dn < 180 ? 3 * Math.sin((T - dn) / 18) : 0;
            ka[i] = i * SP + (S.K[i].s + shk) / R * 57.3;
        }
        const pos = (i) => P(kr[i], ka[i]);
        const rc = (a) => { const u = mod(a, 360) / SP, i = Math.floor(u) % N, s = sst(u - Math.floor(u)); return kr[i] * (1 - s) + kr[(i + 1) % N] * s; };
        const slack = (a) => Q ? 0 : .5 * Math.sin(rad(3 * a) + t * .35) + .3 * Math.sin(rad(5 * a) - t * .27);
        const amp = 9 * grow;
        const par = F ? F.i * SP : 0;
        const dimAt = (a) => (F ? 1 - .62 * fanP * (1 - g(dA(a, par), 26)) : 1) * (1 - .3 * anyHot * (1 - g(dA(a, S.hover * SP), 26)));
        const tight = (a) => 1 - .62 * S.hot.reduce((s, h, i) => s + h * g(dA(a, i * SP), 24), 0);
        const knot = (a) => 1 - .9 * (ign(Math.round(mod(a, 360) / SP) % N) * g(dA(a, Math.round(a / SP) * SP), 9.5));
        const hotAt = (a) => S.hot.reduce((s, h, i) => s + h * g(dA(a, i * SP), 20), 0);
        // the two strands of the braid; where they cross between actions, gold and void take turns on top
        const strand = (sgn) => (a) => rc(a) + sgn * amp * tight(a) * Math.sin(rad(N * a)) + slack(a);
        const fiber = (sgn) => (a) => strand(sgn)(a) + 1.8 * Math.sin(rad(11 * a) + (sgn > 0 ? t * 1.3 : -t * 1.1));
        const sG = strand(1), sV = strand(-1), fG = fiber(1), fV = fiber(-1);
        const mids = Array.from({ length: N }, (_, q) => (q + .5) * SP), GO = mids.filter((_, q) => q % 2 === 0), VO = mids.filter((_, q) => q % 2 === 1);
        // light slides along the strands as a few smooth glints
        const glint = (a, sp, off) => g(dA(a, t * sp + off), 12);
        const gGl = (a) => glint(a, 26, 0) + glint(a, 26, 180), vGl = (a) => glint(a, -19, 90) + glint(a, -19, 270);
        const goldB = (a) => gW * (.62 + .1 * Math.sin(rad(3 * a) + t * .5) + .35 * gGl(a)) * dimAt(a) * knot(a) + 1.1 * hotAt(a) * knot(a);
        const voidB = (a) => vW * (.64 + .1 * Math.sin(rad(2 * a) - t * .4) + .3 * vGl(a)) * dimAt(a) * knot(a) + .22 * hotAt(a) * knot(a);
        // gold starts at the top and runs clockwise; void starts at the bottom; on close both unwind toward her
        const span = (start) => [start + 360 * tail, start + 360 * reveal];
        const pathFor = (a0, a1, rf, step) => this._pathFor(a0, a1, rf, step);

        // ---- a soft vignette that follows the ring, only enough to lift the light off the map (never over the token)
        toWheel(X);
        {
            const fr2 = F?.r ?? O?.r ?? R + FAN_GAP;
            const fp = Math.max(fanP, O ? 1 - cl((T - O.closing) / 300) : 0), outer = R + 90 + (fr2 - R + 40) * fp;
            const gr = X.createRadialGradient(0, 0, 0, 0, 0, outer), at = (r) => cl(r / outer);
            gr.addColorStop(at(TK), "rgba(8,3,14,0)"); gr.addColorStop(at(R - 40), rgba([8, 3, 14], .2 * grow)); gr.addColorStop(at(R + 10), rgba([8, 3, 14], .28 * grow));
            if (fp > 0) gr.addColorStop(Math.min(at(fr2), .82), rgba([8, 3, 14], .3 * fp * grow));
            gr.addColorStop(1, "rgba(8,3,14,0)");
            X.fillStyle = gr; X.beginPath(); X.arc(0, 0, outer, 0, Math.PI * 2); X.arc(0, 0, TK, 0, Math.PI * 2, true); X.fill();
            // a dark eye under each knot, so its glyph sits clean inside the thread
            for (let i = 0; i < N; i++) {
                const [x, y] = pos(i), o2 = ign(i) * dimAt(i * SP);
                if (o2 <= .01) continue;
                const e = X.createRadialGradient(x, y, 0, x, y, 26); e.addColorStop(0, rgba(INK, .62 * o2)); e.addColorStop(.6, rgba(INK, .42 * o2)); e.addColorStop(1, "rgba(8,2,14,0)");
                X.fillStyle = e; X.beginPath(); X.arc(x, y, 26, 0, Math.PI * 2); X.fill();
            }
        }

        // ---- the painted strands, laid on the board under the light. Void first, gold over it, then the void once
        // more where it is its turn to pass on top: a woven braid.
        const near = (a, list, wd) => list.reduce((m, c0) => Math.max(m, g(dA(a, c0), wd)), 0);
        const E = ribbons(G.width, G.height, DPR * sc, DPR * (cx - S.box.x), DPR * (cy - S.box.y));
        if (E) {
            const veil = sprite("aura"), vs = 370 * R / RING, va = grow * (F ? 1 - .35 * fanP : 1);
            spin(X, veil, 0, 0, vs * (.92 + .08 * grow), t * .05, .75 * va * vW); spin(X, veil, 0, 0, vs * 1.04, 2.1 - t * .035, .45 * va);
            const gone = cl((1 - tail) * 2.5);   // on closing they thin away before they reach her
            const tiles = 4, flat = (a) => 1 - knot(a);
            // inside a nest the strands sink out of sight, so nothing runs behind the icon
            const clear = (a) => { const d = Math.abs(dA(a, Math.round(a / SP) * SP)); return 1 - ign(Math.round(mod(a, 360) / SP) % N) * (1 - sst(cl((d - 7.5) / 7))); };
            // a strand: wider and brighter where she points, thinning to nothing at its growing end and into each nest
            const lay = (kind, a0, a1, rf, w, light, body, sp) => {
                const pts = [], tip = 10;
                for (let a = a0; ; a = Math.min(a1, a + 2)) {
                    const [x, y] = P(rf(a), a), e = reveal < 1 || tail > 0 ? cl(Math.min(a - a0, a1 - a) / tip) : 1;
                    pts.push([x, y, a / 360 * tiles, w(a) * (.35 + .65 * e), light(a) * e * gone, body(a) * e * gone]);
                    if (a >= a1) break;
                }
                E.draw(kind, pts, t * sp);
            };
            const wG = (a) => (8.2 + 2.2 * hotAt(a)) * (1 - .35 * flat(a)), wV = (a) => (10 + 1.2 * hotAt(a)) * (1 - .35 * flat(a));
            const lG = (a) => clear(a) * (goldB(a) / Math.max(.1, knot(a))) * 1.18, lV = (a) => clear(a) * (voidB(a) / Math.max(.1, knot(a))) * 1.6;
            const bG = (a) => .85 * grow * clear(a) * (.4 + .6 * dimAt(a)), bV = (a) => grow * clear(a) * (.4 + .6 * dimAt(a));
            const [a0, a1] = [360 * tail, 360 * reveal], top = (a) => sst(cl(near(a, VO, 11) * 1.5));
            if (a1 - a0 > 2) {
                lay("void", a0 + 180, a1 + 180, sV, wV, lV, bV, .07);
                lay("gold", a0, a1, sG, wG, lG, bG, .11);
                lay("void", a0 + 180, a1 + 180, sV, wV, (a) => lV(a) * top(a), (a) => bV(a) * top(a), .07);
            }
            // the strand she takes up: gold silk from her token to the knot
            for (let i = 0; i < N; i++) {
                const h = S.hot[i]; if (h < .02 || !opening) continue;
                const pts = [], len = cl(h * 1.4), r0 = TK + 5, r1 = kr[i] - 25;
                for (let s = 0; s <= 1.0001; s += .05) {
                    const r = r0 + (r1 - r0) * s * len, off = 2.6 * Math.sin(s * Math.PI) * Math.sin(s * Math.PI * 2 - t * 2.4), [x, y] = P(r, ka[i] + off * 57.3 / r);
                    pts.push([x, y, s * .4, 3.6 * (.5 + .5 * Math.sin(s * Math.PI)), 1.25 * h * Math.min(1, s * 6, (1 - s) * 8 + .2), .5 * h]);
                }
                E.draw("gold", pts, t * .22);
            }
        }

        // ---- light layer (Y): crisp strokes, bloomed onto the canvas afterwards
        toWheel(Y); Y.lineCap = "round"; Y.lineJoin = "round";
        const [g0, g1] = span(0), [v0, v1] = span(180);
        if (!E) {
        Y.lineWidth = 7; Y.strokeStyle = conic(Y, a => voidB(a) * .14, VIO); Y.stroke(pathFor(v0, v1, sV));
        Y.lineWidth = 10; Y.strokeStyle = conic(Y, a => goldB(a) * .3, GOLD); Y.stroke(pathFor(g0, g1, sG));
        Y.lineWidth = 5.6; Y.strokeStyle = conic(Y, a => voidB(a) * .7, RIM); Y.stroke(pathFor(v0, v1, sV));
        Y.lineWidth = .7; Y.strokeStyle = conic(Y, a => voidB(a) * .4, RIM); Y.stroke(pathFor(v0, v1, fV));
        // gold: body, then white-hot core, then a loose fibre that twists round it
        Y.lineWidth = 2.6; Y.strokeStyle = conic(Y, a => goldB(a) * .8, GOLD); Y.stroke(pathFor(g0, g1, sG));
        Y.lineWidth = 1.1; Y.strokeStyle = conic(Y, a => goldB(a) * 1.25, GOLD_HI); Y.stroke(pathFor(g0, g1, sG));
        Y.lineWidth = .7; Y.strokeStyle = conic(Y, a => goldB(a) * .5, GOLD_HI); Y.stroke(pathFor(g0, g1, fG));
        }
        Y.lineWidth = 1.2; Y.strokeStyle = conic(Y, a => (E ? .5 : .75) * gGl(a) * dimAt(a) * knot(a) * gW, GLINT); Y.stroke(pathFor(g0, g1, sG));
        // the free crossings between actions: a pinpoint where the strings cross
        for (const c of mids) {
            if (c < g0 || c > g1) continue;
            const [x, y] = P(rc(c), c);
            bead(Y, x, y, .22 * gW * grow * dimAt(c), .42);
        }
        // her strings: from her token to each knot, faint and fine; the one she takes up draws taut, and select flashes it
        {
            const Be = S.burst ? (Q ? 1e5 : T - S.burst.t0) : 1e9;
            for (let i = 0; i < N; i++) {
                const [x1, y1] = P(kr[i] - 22, ka[i]), [x0, y0] = P(TK + 3, ka[i]);
                if (kr[i] - 22 <= TK + 4) continue;
                const h = S.hot[i], nb = Math.max(S.hot[(i + 1) % N], S.hot[(i + N - 1) % N]), tug = S.burst && S.burst.i === i ? Math.exp(-Be / 300) : 0;
                const vib = thr && thr.i === i && thrE > 200 && !Q ? 2 * Math.sin(2 * Math.PI * (thrE - 200) / 62) * Math.exp(-(thrE - 200) / 140) : 0;
                const castGlow = opening ? .35 * (1 - cl((el - i * 30 - 380) / 300)) : 0;
                const al = (.26 + castGlow) * (opening ? cl((el - i * 30) / 60) : 1 - reel) * (F && F.i !== i ? 1 - .5 * fanP : 1) + .5 * h + .8 * tug;
                const cut = dis(w.petals[i]);
                string(Y, x0, y0, x1, y1, 2.2 * (1 + .8 * nb) * (1 - h) * (1 - tug), vib, .75 + .7 * Math.max(h, tug), cut ? COLD : mix(GOLD, GOLD_HI, Math.max(h, tug) * .7), cl(al) * (cut ? .6 : 1));
            }
        }
        // knots: a nest of her silk round each action, its painted glyph inside. They go on top of the bloom (late), so they stay crisp
        const late = [], nestV = sprite("nest-void"), nestG = sprite("nest-gold");
        const nest = (x, y, size, seed, o, lt, off) => {
            if (!nestV || !nestG) return;
            const turn = seed * 1.7 + t * .16;
            spin(X, nestV, x, y, size, turn, o * (1 - .8 * lt) * (off ? .3 : .68));
            if (!off) spin(X, nestG, x, y, size * (.9 + .14 * lt), turn * 1.3 + lt * .6, o * lt);
        };
        for (let i = 0; i < N; i++) {
            const a = i * SP, [x, y] = pos(i), h = S.hot[i], o = ign(i), dm = dimAt(a), cur = F && F.i === i ? fanP : 0, btn = w.petals[i];
            if (o <= 0) continue;
            const off = dis(btn), lt = Math.max(h, cur * .7);
            if (lt > .02 && (off || !nestG)) { Y.lineWidth = 1; Y.strokeStyle = rgba(off ? COLD : GOLD_HI, lt * .5); Y.beginPath(); Y.arc(x, y, 25 + 2 * ease.back(h) * h, 0, Math.PI * 2); Y.stroke(); }
            if (o > 0 && o < 1 && opening) { Y.lineWidth = 1; Y.strokeStyle = rgba(GOLD_HI, (1 - o) * .7); Y.beginPath(); Y.arc(x, y, 12 + 14 * o, 0, Math.PI * 2); Y.stroke(); }
            const dn = S.deny.get(btn), dd = dn && T - dn < 700 ? 1 - (T - dn) / 700 : 0;
            if (dd > 0) { Y.lineWidth = 1; Y.setLineDash([4, 4]); Y.strokeStyle = rgba(COLD, .7 * dd); Y.beginPath(); Y.arc(x, y, 24, 0, Math.PI * 2); Y.stroke(); Y.setLineDash([]); }
            const pop = .8 + .2 * ease.back(o), s = 47 * pop * (1 + .12 * h), oo = o * dm * (btn?.classList.contains("is-dim") && !off ? .7 : 1);
            // each nest kindles gold as it arrives, then cools to violet
            const kin = opening && !Q ? Math.sin(cl((el - 200 - i * 45) / 620) * Math.PI) * .85 : 0;
            late.push(() => { nest(x, y, 78 * pop * (1 + .06 * h), i, oo, Math.max(lt, kin), off); drawArt(X, items[i], x, y, s, oo, off ? h : lt, { cold: off, round: 19 }); });
        }
        // hover: a twisted thread runs from her to the knot, a gold bead along it
        for (let i = 0; i < N; i++) {
            const h = S.hot[i]; if (h < .02 || !opening) continue;
            const a = ka[i], len = cl(h * 1.4), Rk = kr[i];
            Y.beginPath();
            for (let s = 0; s <= len + 1e-6; s += .04) {
                const r = TK + 4 + (Rk - 25 - TK - 4) * s, off = -4.5 * Math.sin(s * Math.PI) * Math.cos(s * Math.PI * 2 + t * 3);
                const [x, y] = P(r, a + off * 60 / r); s ? Y.lineTo(x, y) : Y.moveTo(x, y);
            }
            Y.lineWidth = E ? .8 : 1.2; Y.strokeStyle = rgba(RIM, h * .6); Y.stroke();
            if (S.thr?.i === i) {
                const s = cl((Q ? 1e5 : T - S.thr.t0) / 200);
                if (s < 1) for (let q = 0; q < 7; q++) { const u = ease.inOut(s) - q * .045; if (u < 0) break; const [x, y] = P(TK + 4 + (Rk - 25 - TK - 4) * u, a); bead(Y, x, y, (1 - q / 7) * .95, 1.5 - q * .15); }
            }
        }

        // ---- a group's finer braid, blooming out from its knot
        for (const fan of [O, F]) {
            if (!fan || !fan.at.length) continue;
            const closing = fan === O, R2 = fan.r;
            const p = (closing ? 1 - ease.in(cl((T - O.closing) / 300)) : fanP) * (closing && fan.gone ? 1 - cl((T - fan.gone) / 220) : 1);
            const a0 = fan.i * SP, first = fan.at[0], lastA = fan.at[fan.at.length - 1], st = fan.step || 30;
            const lo = first - st * .7, hi = lastA + st * .7, half = Math.max(a0 - lo, hi - a0) * p;
            const from = Math.max(lo, a0 - half), to = Math.min(hi, a0 + half);
            const nearest = (a) => { let best = 0, bd = Infinity; fan.at.forEach((b, j) => { const d = Math.abs(a - b); if (d < bd) { bd = d; best = j; } }); return best; };
            const fr = (a) => { const j = nearest(a); return fan.kids[j]?.disabled && Math.abs(a - fan.at[j]) < st * .6 ? g(a - fan.at[j], 5) : 0; };
            const den = (a) => { const j = nearest(a), d = S.deny.get(fan.buttons[j]); return d && T - d < 700 ? g(a - fan.at[j], 6) * (1 - (T - d) / 700) : 0; };
            const ftight = (a) => 1 - .6 * fan.hot.reduce((s, h, j) => s + h * g(a - fan.at[j], st * .6), 0);
            const end = (a) => cl(Math.min(a - lo, hi - a) / (st * .7));
            // the strands cross at every seed: half a turn from one seed to the next, however far apart they sit
            const phase = (a) => {
                const at = fan.at, n = at.length;
                if (a <= at[0]) return Math.PI * (a - at[0]) / st;
                for (let j = 0; j < n - 1; j++) if (a <= at[j + 1]) return Math.PI * (j + (a - at[j]) / (at[j + 1] - at[j] || st));
                return Math.PI * (n - 1 + (a - at[n - 1]) / st);
            };
            const sr = (sgn) => (a) => R2 + sgn * 6.5 * p * end(a) * ftight(a) * Math.sin(phase(a)) + fr(a) * 8 * sgn;
            const fknot = (a) => 1 - .9 * g(a - fan.at[nearest(a)], 4.2);
            const fhot = (a) => fan.hot.reduce((s, h, j) => s + h * g(a - fan.at[j], st * .55), 0);
            const srG = sr(1), srV = sr(-1);
            const fbv = (a, base) => base * (.5 * (gW + vW)) * p * end(a) * (1 - .75 * fr(a)) * fknot(a);
            const fb = (a, base) => (base * (.5 * (gW + vW)) * p * end(a) * (1 - .75 * fr(a)) + 1.1 * fhot(a) * p) * fknot(a);
            if (E && to - from > 1) {
                const strip = (kind, rf, w, light, body, sp) => {
                    const pts = [];
                    for (let a = from; ; a = Math.min(to, a + 1)) { const [x, y] = P(rf(a), a); pts.push([x, y, a / 360 * 16, w * (.4 + .6 * end(a)) * (1 + .25 * fhot(a)), light(a), body(a)]); if (a >= to) break; }
                    E.draw(kind, pts, t * sp);
                };
                const fclear = (a) => sst(cl((Math.abs(a - fan.at[nearest(a)]) * R2 / 57.3 - 13) / 12)), lift = (a) => fclear(a) / Math.max(.1, fknot(a));
                const bd = (a) => p * end(a) * fclear(a) * (1 - .7 * fr(a));
                strip("void", srV, 7.5, (a) => fbv(a, 1.05) * lift(a), bd, .09); strip("gold", srG, 6, (a) => Math.min(1.5, fb(a, .85) * lift(a)), (a) => .8 * bd(a), .13);
                for (const [kind, sgn] of [["void", -1], ["gold", 1]]) {
                    const pts = [], len = cl(p * 1.6), r0 = R + 30, r1 = R2 - 10;
                    for (let s = 0; s <= 1.0001; s += .04) {
                        const r = r0 + (r1 - r0) * s * len, off = sgn * 5 * Math.sin(s * Math.PI * 2 + t * .5) * Math.sin(s * Math.PI), [x, y] = P(r, a0 + off * 57.3 / r);
                        pts.push([x, y, s * 1.2, 5 * (.4 + .6 * Math.sin(s * Math.PI)), (kind === "gold" ? .95 : 1.2) * p * Math.min(1, s * 5, (1 - s) * 5), .7 * p * Math.min(1, s * 5, (1 - s) * 5)]);
                    }
                    E.draw(kind, pts, t * .2);
                }
            }
            if (!E) {
            Y.lineWidth = 6; Y.strokeStyle = conic(Y, a => fbv(a, .1), VIO, a0); Y.stroke(pathFor(from, to, srV, .8));
            Y.lineWidth = 4.4; Y.strokeStyle = conic(Y, a => fbv(a, .34) + .12 * fhot(a) * fknot(a) * p, RIM, a0); Y.stroke(pathFor(from, to, srV, .8));
            }
            fan._sr = srV; fan._from = from; fan._to = to; fan._core = (a) => .95 * p * end(a) * fknot(a); fan._a0 = a0;
            if (!E) {
            Y.lineWidth = 1.8; Y.strokeStyle = conic(Y, a => fb(a, .5), GOLD, a0); Y.stroke(pathFor(from, to, srG, .8));
            Y.lineWidth = .9; Y.strokeStyle = conic(Y, a => fb(a, .95), GOLD_HI, a0); Y.stroke(pathFor(from, to, srG, .8));
            }
            // cold, frayed threads where a thing can't be done
            const frl = (a) => R2 + fr(a) * 10 * Math.sin(rad(a * 7) + t * .6);
            Y.setLineDash([6, 5]); Y.lineWidth = 1; Y.strokeStyle = conic(Y, a => fr(a) * .35 * p + den(a) * .7, [127, 139, 158], a0); Y.stroke(pathFor(from, to, frl, .6)); Y.setLineDash([]);
            // twin tendrils from the group's knot out to the braid
            if (!E) for (const sgn of [1, -1]) {
                Y.beginPath();
                for (let s = 0; s <= cl(p * 1.6) + 1e-6; s += .05) {
                    const r = R + 26 + (R2 - 8 - R - 26) * s, off = sgn * 4 * Math.sin(s * Math.PI * 2);
                    const [x, y] = P(r, a0 + off * 57 / r); s ? Y.lineTo(x, y) : Y.moveTo(x, y);
                }
                Y.lineWidth = .9; Y.strokeStyle = sgn > 0 ? rgba(GOLD_HI, .5 * p) : rgba(VIO_HI, .5 * p); Y.stroke();
            }
            fan._o = [];
            fan.kids.forEach((kid, j) => {
                const a = fan.at[j], b = fan.buttons[j], dn0 = S.deny.get(b), shk = !closing && !Q && dn0 && T - dn0 < 180 ? 3 * Math.sin((T - dn0) / 18) : 0;
                const [x0, y0] = P(R2, a), x = x0 + shk * Math.cos(rad(a)), y = y0 + shk * Math.sin(rad(a));
                const hid = b?.classList.contains("is-hidden") ? .16 : 1;
                const o = cl((half - Math.abs(a - a0)) / 10) * (closing ? p : 1) * hid, h = fan.hot[j], off = !!kid.disabled;
                fan._o[j] = o;
                if (o <= 0) return;
                const dd = !closing && dn0 && T - dn0 < 700 ? 1 - (T - dn0) / 700 : 0;
                X.save(); toWheel(X);
                const e = X.createRadialGradient(x, y, 0, x, y, 22); e.addColorStop(0, rgba(INK, .55 * o)); e.addColorStop(.6, rgba(INK, .36 * o)); e.addColorStop(1, "rgba(8,2,14,0)");
                X.fillStyle = e; X.beginPath(); X.arc(x, y, 22, 0, Math.PI * 2); X.fill(); X.restore();
                Y.lineWidth = .9; Y.strokeStyle = off ? rgba(COLD, o * (.25 * h + .6 * dd * Math.abs(Math.sin(T / 40)))) : rgba(mix(VIO_HI, GOLD_HI, h), o * .6 * h);
                Y.beginPath(); Y.arc(x, y, 17 + 1.5 * h, 0, Math.PI * 2); Y.stroke();
                if (b?.getAttribute("aria-pressed") === "true" && !off) { Y.lineWidth = 1.2; Y.strokeStyle = rgba(GOLD, .55 * o); Y.beginPath(); Y.arc(x, y, 17, rad(-90 - 50), rad(-90 + 50)); Y.stroke(); }
                if (kid.recent) bead(Y, x - 13, y - 13, .55 * o, .45);
                late.push(() => { const oo = o * (kid.dim && !off ? .6 : 1); nest(x, y, 66 * (1 + .06 * h), j + fan.i, oo * .85, h, off); drawArt(X, kid, x, y, 40 * (1 + .12 * h), oo, h, { cold: off }); });
                if (o > .99 && !closing && fan.thr?.j === j) {
                    const s2 = cl((T - fan.thr.t0) / 300);
                    if (s2 < 1) { Y.lineWidth = 1.2; Y.strokeStyle = rgba(GOLD_HI, (1 - s2) * .8); Y.beginPath(); Y.arc(x, y, 17 + 12 * s2, 0, Math.PI * 2); Y.stroke(); }
                }
                // a choice or a toggle taken: a ring of her light opens from it
                if (S.flash?.btn === b) {
                    const s3 = cl((Q ? 1e5 : T - S.flash.t0) / 420);
                    if (s3 < 1) { Y.lineWidth = 2; Y.strokeStyle = rgba(GOLD_HI, (1 - s3) * .9); Y.beginPath(); Y.arc(x, y, 17 + 20 * ease.out(s3), 0, Math.PI * 2); Y.stroke(); }
                }
            });
        }

        // ---- a hold: a rose ring sweeps round what is held; full means done
        {
            const held = new Set(root.querySelectorAll(".holding"));
            for (const b of S.holds.keys()) if (!held.has(b)) S.holds.delete(b);
            for (const b of held) {
                if (!S.holds.has(b)) S.holds.set(b, T);
                busy = true;
                const p = cl((T - S.holds.get(b)) / HOLD_MS);
                let x = 0, y = 0, r = TK + 8;
                const i = w.petals.indexOf(b), j = F ? F.buttons.indexOf(b) : -1;
                if (i >= 0) { [x, y] = pos(i); r = 28; } else if (j >= 0) { [x, y] = P(F.r, F.at[j]); r = 22; }
                Y.lineWidth = 1; Y.strokeStyle = rgba(ROSE, .25); Y.beginPath(); Y.arc(x, y, r, 0, Math.PI * 2); Y.stroke();
                Y.lineWidth = 2.2; Y.strokeStyle = rgba(ROSE, .95); Y.beginPath(); Y.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); Y.stroke();
            }
        }

        // ---- select: six comets each run a sixth of the braid and dive into her, then a soft gold bloom, then her flower
        if (S.burst) {
            const e = Q ? 1e5 : T - S.burst.t0, s = cl(e / 245), s2 = cl((e - 210) / 155), s3 = cl((e - 300) / 180);
            if (s2 < 1 && e < 400) for (let c = 0; c < 6; c++) {
                const a = S.burst.a + c * 60 + 60 * ease.inOut(s), rIn = s2 > 0 ? R - (R - TK) * ease.in(s2) : null;
                for (let q = 0; q < 12; q++) {
                    const aa = a - (s2 > 0 ? 0 : q * 1.5), r = rIn != null ? rIn + q * 3.5 : sG(aa), [x, y] = P(r, aa);
                    bead(Y, x, y, (1 - q / 12) * (1 - s2 * .5) * .8, 1.3 - q / 12);
                }
            }
            if (E && s3 > 0 && e < 1000) {
                const u3 = cl((e - 300) / 620);   // the painted bloom opens from her like a skirt of light, and thins away
                late.push(() => { X.globalCompositeOperation = "lighter"; spin(X, sprite("bloom"), 0, 0, TK / .27 * 2 * (.96 + .2 * ease.out(u3)), .9 * ease.out(u3), Math.min(1, u3 * 6) * (1 - u3) ** 1.5 * .78); X.globalCompositeOperation = "source-over"; });
            } else if (s3 > 0 && s3 < 1) { const gr = Y.createRadialGradient(0, 0, TK, 0, 0, TK + 34); gr.addColorStop(0, rgba(GOLD, .55 * (1 - s3))); gr.addColorStop(1, rgba(GOLD, 0)); Y.fillStyle = gr; Y.beginPath(); Y.arc(0, 0, TK + 34, 0, Math.PI * 2); Y.arc(0, 0, TK, 0, Math.PI * 2, true); Y.fill(); }
            const u = cl((e - 280) / 250), fo = 1 - cl((e - 520) / 300);
            if (u > 0 && !Q) flower(Y, 0, -TK - 10, 7.5 * ease.back(u), .85 * fo);
            if (e > 1000) S.burst = null;
        }
        // her: a thin HP thread hugging the token, warmer when the hub is pointed at
        const sub = w.subject ?? {};
        if (sub.hpMax) {
            const f = cl((sub.hp ?? 0) / sub.hpMax), fl = S.burst ? Math.sin(cl(((Q ? 1e5 : T - S.burst.t0) - 300) / 210) * Math.PI) : 0;
            Y.lineWidth = 1.4 + .6 * fl; Y.strokeStyle = rgba(f <= .34 ? [236, 140, 140] : GOLD, (.45 + .4 * S.hub + .3 * fl) * grow); Y.beginPath(); Y.arc(0, 0, TK + 4, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); Y.stroke();
            Y.lineWidth = 1; Y.strokeStyle = rgba(VIO_HI, .22 * grow); Y.beginPath(); Y.arc(0, 0, TK + 4, -Math.PI / 2 + f * Math.PI * 2, Math.PI * 1.5); Y.stroke();
        } else if (S.hub > .01) {
            Y.lineWidth = 1.2; Y.strokeStyle = rgba(GOLD, .6 * S.hub * grow); Y.beginPath(); Y.arc(0, 0, TK + 4, 0, Math.PI * 2); Y.stroke();
        }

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

        // ---- the void strand's dark core, and gold laid back over it at alternate crossings: a woven braid
        toWheel(X); X.lineCap = "round";
        if (!E) {
        X.lineWidth = 10; X.strokeStyle = conic(X, a => .3 * grow * near(a, VO, 6.5), INK); X.stroke(pathFor(v0, v1, sV));
        X.lineWidth = 6.5; X.strokeStyle = conic(X, a => .7 * grow * near(a, VO, 4.5), INK); X.stroke(pathFor(v0, v1, sV));
        X.lineWidth = 3.8; X.strokeStyle = conic(X, a => .92 * grow * knot(a), [42, 13, 69]); X.stroke(pathFor(v0, v1, sV));
        X.lineWidth = 2.6; X.strokeStyle = conic(X, a => .95 * grow * knot(a) * dimAt(a), VCORE); X.stroke(pathFor(v0, v1, sV));
        X.lineWidth = 8.5; X.strokeStyle = conic(X, q => .3 * grow * near(q, GO, 5.5), INK); X.stroke(pathFor(g0, g1, sG));
        X.lineWidth = 5.5; X.strokeStyle = conic(X, q => .75 * grow * near(q, GO, 4), INK); X.stroke(pathFor(g0, g1, sG));
        X.globalCompositeOperation = "lighter";
        const m = (q) => sst(cl(near(q, GO, 8) * 1.4));
        X.lineWidth = 2.6; X.strokeStyle = conic(X, q => goldB(q) * .8 * m(q), GOLD); X.stroke(pathFor(g0, g1, sG));
        X.lineWidth = 1.2; X.strokeStyle = conic(X, q => goldB(q) * 1.2 * m(q), GOLD_HI); X.stroke(pathFor(g0, g1, sG));
        // the void's lavender sheen, caught on the outer curve of each twist
        X.lineWidth = .8; X.strokeStyle = conic(X, a => .5 * voidB(a) * Math.max(0, -Math.sin(rad(N * a))) ** 2 * (1 - near(a, GO, 6)), [206, 180, 246]); X.stroke(pathFor(v0, v1, (a) => sV(a) + 1));
        X.globalCompositeOperation = "source-over";
        for (const fan of [O, F]) {
            if (!fan?._sr) continue;
            X.lineWidth = 2.8; X.strokeStyle = conic(X, fan._core, [30, 9, 50], fan._a0); X.stroke(pathFor(fan._from, fan._to, fan._sr, .8));
        }

        }
        for (const f of late) f();

        // ---- words: set on the arc outside the braid, level at the sides
        const tipLines = (item, h, font) => {
            const [note, tone] = w._note(item);
            if (!note) return [];
            const col = tone === "why" ? WHY_TXT : tone === "warn" ? WARN_TXT : TIP_TXT;
            return wrap(note, font, .3).map(s => [s, font, rgba(col, h * h * .95), .3, 0]);
        };
        for (let i = 0; i < N; i++) {
            const it = items[i], o = ign(i), h = S.hot[i], cur = F && F.i === i, btn = w.petals[i], off = dis(btn);
            if (o <= 0) continue;
            const lt = Math.max(h, cur ? fanP : 0);
            // with a group open, its own name moves under her token, and the rest step back
            X.globalAlpha = o * (F ? (cur ? 1 - fanP : 1 - .45 * fanP) : 1 - .4 * anyHot * (1 - h));
            if (X.globalAlpha <= .005) continue;
            const col = off ? rgba(COLD_TXT, .95) : rgba(mix(btn?.classList.contains("is-dim") ? [184, 176, 198] : LAV_TXT, GOLD_HI, lt), .92 + .08 * lt);
            const lines = [[caps(it.label), mainFont(h), col, 1.6, off ? 0 : lt]];
            if (h > .02 && !F) lines.push(...tipLines(it, h, F_TIP));
            label(X, lines, kr[i] + 46, ka[i], Math.abs(Math.sin(rad(i * SP))) > .62);
            X.globalAlpha = 1;
        }
        // her inscription under her token: whose wheel and her HP, the hub when pointed at, or the open group
        {
            X.globalAlpha = grow;
            const hub = S.hub > .5, grp = F ? items[F.i] : null;
            const hp = sub.hpMax ? ` · ${sub.hp ?? 0}/${sub.hpMax}` : "";
            const txt = hub ? caps(w.hub.label) : grp ? caps(grp.label) : `${caps(w.title)}${hp}`;
            const font = `600 12px ${SERIF}`, fill = hub || grp ? rgba(GOLD_HI, 1) : "rgba(236,226,244,.95)", glow = hub ? S.hub : grp ? fanP * .6 : 0;
            if (textW(txt, font, 1.4) < 2.1 * (TK + 16)) arcText(X, txt, TK + 16, 180, font, fill, 1.4, glow);
            else if (!hub && !grp && hp) {   // a long name: her HP goes under it, so neither reaches the nests at the sides
                let size = 12; while (size > 9 && textW(caps(w.title), `600 ${size}px ${SERIF}`, .8) > 2 * TK + 22) size -= .5;
                flatAt(X, [[caps(w.title), `600 ${size}px ${SERIF}`, fill, .8, 0], [`${sub.hp ?? 0}/${sub.hpMax}`, `600 11px ${SERIF}`, fill, .8, 0]], 0, TK + 13, "center");
            } else flatAt(X, [[txt, font, fill, 1.4, glow]], 0, TK + 17, "center");
            // and under it, while the token is pointed at, what the hub does (what the wheel is about is in the caption)
            const line = hub ? [w.hub.tip, "0"].filter(Boolean).join(" · ") : "";
            const la = S.hub;
            if (line && la > .01) {
                const lf = `italic 400 12px ${SERIF}`;
                const ls = wrap(line, lf, .2, 2.6 * TK + 60, 2);
                flatAt(X, ls.map(s => [s, lf, rgba(hub ? WARN_TXT : [210, 200, 226], .85 * la), .2, 0]), 0, TK + 33, "center");
            }
            X.globalAlpha = 1;
        }
        for (const fan of [O, F]) {
            if (!fan?._o) continue;
            const mh = Math.max(0, ...fan.hot);
            fan.kids.forEach((kid, j) => {
                const o = fan._o[j] ?? 0; if (o <= .005) return;
                const h = fan.hot[j], off = !!kid.disabled;
                // alternate outside and inside rows, so every name has room on its arc
                const a = fan.at[j], lvl = Math.abs(Math.sin(rad(a))) > .5, row = lvl ? 0 : j % 2;
                // the neighbours of the one she points at step back, so its lines have room
                const nb = fan.hover >= 0 && Math.abs(fan.hover - j) === 1 ? .3 : 1;
                X.globalAlpha = o * (fan === O ? .6 : 1) * (1 - (1 - nb) * mh);
                const lines = [[caps(kid.label), seedFont(h), off ? rgba(COLD_TXT, .95) : rgba(mix(kid.dim ? [184, 176, 198] : LAV_TXT, GOLD_HI, h), .92 + .08 * h), 1.1, off ? 0 : h]];
                // a short reason stays in sight; a long one, and every tip, when she points at it
                const [note] = w._note(kid);
                if (off && note && note.length <= 30 && h <= .05) lines.push([note, F_TIP, rgba(WHY_TXT, .9), .2, 0]);
                else if (h > .05) lines.push(...tipLines(kid, h, F_TIP));
                label(X, lines, fan.r + 34 + row * 22, a, lvl);
                X.globalAlpha = 1;
            });
        }
        return !Q || busy || (S.phase === "close");
    }
}
