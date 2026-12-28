// Elouise's command wheel, drawn: one ring, two natures. Her half is gold thread, bone and pale lilies; Nova's is nebula silk, moons and
// stars. On the first ring both show; a group opened from either half turns the whole ring into that one's.
//
// The ring and the knots' frames are painted (assets/ui/radial/: ring-both, ring-her, ring-nova, hub, orb-*). This file lays them on one
// canvas, only as large as the wheel, and adds what lives: glints that run along her gold, petals that let go, stars that twinkle in Nova's
// silk, the thread to what is lit, a hold, a choice. radial-view.js owns the wheel (buttons, layout, what is lit); this only reads it:
// wheel.level (its lay says where the knots hang), wheel.lit, wheel._centre. One requestAnimationFrame loop while the wheel is open; quiet
// (the deckQuiet setting or the system's reduced motion) draws still frames only when something changes.

const ART = new URL("../../../assets/ui/radial/", import.meta.url).href;

export const TOK = 50;          // the token radius the wheel is drawn for at scale 1
export const RING = 122;        // where the knots of a group sit (further out round a large token)
export const WIDE = 150;        // and those of the first ring, which holds both halves
export const SERIF = `"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
export const CLOSE_MS = 260;
const TURN_MS = 340;            // one ring turning into the next
const HOLD_MS = 800;            // deck-motion.js holdToConfirm
const BAND = 430 / 1000;        // the painted band's radius, as a part of the picture's width

const GOLD = [244, 208, 128], GOLD_HI = [255, 246, 226], PINK = [240, 130, 255], PINK_HI = [255, 226, 255], ROSE = [255, 138, 158], COLD = [150, 160, 178], INK = [10, 4, 26];

const rad = (d) => d * Math.PI / 180;
const P = (r, a) => [Math.sin(rad(a)) * r, -Math.cos(rad(a)) * r];
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const out3 = (x) => 1 - (1 - x) ** 3, inOut = (x) => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2, back = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${cl(a).toFixed(3)})`;
const dA = (a, b) => ((b - a) % 360 + 540) % 360 - 180;
const mod = (a, m) => ((a % m) + m) % m;
const rnd = (i) => mod(Math.sin(i * 127.1 + 11.7) * 43758.5453, 1);
const now = () => performance.now();
const caps = (s) => String(s ?? "").toUpperCase();

// ---- text: measured once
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

// ---- pictures: loaded once, shared by every wheel; each also in a dimmed copy for what cannot be used
const pictures = new Map(), live = new Set();
const redraw = () => { for (const r of live) r.invalidate(); };
function picture(src) {
    let p = pictures.get(src);
    if (!p) {
        p = { im: new Image(), ready: false, dim: null };
        p.im.decoding = "async";
        p.im.onload = () => { p.ready = !!p.im.naturalWidth; redraw(); };
        p.im.src = src;
        pictures.set(src, p);
        if (pictures.size > 120) pictures.delete(pictures.keys().next().value);
    }
    return p.ready ? p : null;
}
function dimmed(p) {
    if (!p.dim) {
        const c = p.dim = document.createElement("canvas"); c.width = p.im.naturalWidth; c.height = p.im.naturalHeight;
        const x = c.getContext("2d"); x.filter = "grayscale(.75) brightness(.55)"; x.drawImage(p.im, 0, 0);
    }
    return p.dim;
}
const art = (name) => picture(`${ART}${name}.webp`);
/** The picture that stands for an item, for the panel: its orb, its painted emblem, or its portrait. */
export const pictureOf = (item) => item.art ?? (item.orb ? `${ART}orb-${item.orb}.webp` : item.emblem ? `${ART}em-${item.emblem}.webp` : item.img ?? "");

const glows = new Map();
function glowOf(col) {
    const key = col.join();
    let c = glows.get(key);
    if (!c) {
        c = document.createElement("canvas"); c.width = c.height = 64;
        const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, rgba(col, 1)); g.addColorStop(.35, rgba(col, .38)); g.addColorStop(1, rgba(col, 0));
        x.fillStyle = g; x.fillRect(0, 0, 64, 64); glows.set(key, c);
    }
    return c;
}
function glow(c, x, y, r, col, al) {
    if (al <= .004 || r <= 0) return;
    c.globalAlpha = cl(al); c.drawImage(glowOf(col), x - r, y - r, 2 * r, 2 * r); c.globalAlpha = 1;
}
function star(c, x, y, r, col, al, turn = 0) {
    if (al <= .01 || r <= .2) return;
    c.beginPath();
    for (let i = 0; i < 8; i++) { const q = i % 2 ? r * .2 : r, a = i * Math.PI / 4 + turn; c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); }
    c.closePath(); c.fillStyle = rgba(col, al); c.fill();
}

/** Paints one RadialWheel. Made by the wheel when it mounts; destroy() when it is gone. */
export class Ring {
    constructor(wheel) {
        this.w = wheel;
        this.Q = !!wheel.quiet;
        const cv = this.cv = document.createElement("canvas");
        cv.className = "rw-canvas"; cv.setAttribute("aria-hidden", "true"); cv.width = cv.height = 1;
        this.X = cv.getContext("2d");
        wheel.root.prepend(cv);
        this.S = { phase: "idle", t0: 0, t: 0, last: now(), hub: 0, ring: null, old: null, burst: null, flash: null, deny: new Map(), holds: new Map(), box: null };
        for (const n of ["ring-both", "ring-her", "ring-nova", "hub", "orb-blank"]) art(n);
        const walk = (list) => { for (const it of list ?? []) { const src = pictureOf({ ...it, art: undefined }); if (src) picture(src); walk(it.children); } };
        walk(wheel.items);
        this.raf = 0;
        this._tick = () => { this.raf = 0; if (!this.dead && this.draw()) this.invalidate(); };
        this._wake = () => this.invalidate();         // quiet draws still frames: on anything the pointer or the keys do
        this._evs = ["focusin", "focusout", "pointerover", "pointerout", "pointerdown", "pointerup", "keydown", "keyup"];
        for (const ev of this._evs) wheel.root.addEventListener(ev, this._wake, true);
        live.add(this);
    }

    invalidate() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this._tick); }

    open() { Object.assign(this.S, { phase: "open", t0: now() }); this.invalidate(); }

    /** Fold away; returns how long it takes. */
    close() {
        if (this.S.phase === "close") return Math.max(0, CLOSE_MS - (now() - this.S.t0));
        Object.assign(this.S, { phase: "close", t0: now() });
        this.invalidate();
        return this.Q ? 0 : CLOSE_MS;
    }

    /** A knot or the hub was chosen. final: the wheel folds after it (an action), else a choice or a toggle. */
    chosen(btn, final = true) { this.S[final ? "burst" : "flash"] = { btn, t0: now() }; this.invalidate(); }

    /** Pressed something that can't be done: it shakes. */
    deny(btn) { this.S.deny.set(btn, now()); this.invalidate(); }

    destroy() {
        if (this.dead) return;
        this.dead = true;
        live.delete(this);
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = 0;
        for (const ev of this._evs) this.w.root?.removeEventListener(ev, this._wake, true);
        this.cv.remove();
        this.cv.width = this.cv.height = 0;
        this.S.deny.clear(); this.S.holds.clear();
        this.S.ring = this.S.old = this.S.flash = this.S.burst = null;
    }

    _blank() { if (this.cv.width > 1) { this.X.setTransform(1, 0, 0, 1, 0, 0); this.X.clearRect(0, 0, this.cv.width, this.cv.height); } }

    /** The painted ring, from `mid` out to `half` degrees on either side. */
    _band(X, name, R, mid, half, al, dim = false) {
        const p = art(name);
        if (!p || half <= .5 || al <= .004) return;
        const s = R / BAND;
        X.save();
        if (half < 179.5) { X.beginPath(); X.moveTo(0, 0); X.arc(0, 0, s, rad(mid - half - 90), rad(mid + half - 90)); X.closePath(); X.clip(); }
        X.globalAlpha = al; X.drawImage(dim ? dimmed(p) : p.im, -s / 2, -s / 2, s, s);
        X.restore();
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

        if (w.level !== S.ring?.level) {
            if (S.ring) S.old = S.ring;
            S.ring = { level: w.level, items: w.level.items, buttons: w.level.buttons, t0: T, hot: new Array(w.level.items.length).fill(0) };
        }
        const C = S.ring, lay = C.level.lay, since = Q ? 1e5 : T - C.t0;
        if (S.old && (Q || since > TURN_MS)) S.old = null;
        const O = S.old, u = O ? inOut(cl(since / TURN_MS)) : 1;
        const { x: cx, y: cy, scale: sc } = w._centre, TK = w._geom().tok;
        const R = O ? O.level.lay.R + (lay.R - O.level.lay.R) * u : lay.R;

        // ---- the canvas: only round the ring, cut to the screen
        const DPR = Math.min(2, globalThis.devicePixelRatio || 1), X = this.X, cv = this.cv;
        {
            const vr = Math.max(lay.R, O?.level.lay.R ?? 0) + 76, x0 = Math.max(0, Math.floor(cx - vr * sc)), y0 = Math.max(0, Math.floor(cy - vr * sc));
            const x1 = Math.min(innerWidth, Math.ceil(cx + vr * sc)), y1 = Math.min(innerHeight, Math.ceil(cy + vr * sc));
            if (x1 - x0 < 2 || y1 - y0 < 2) { this._blank(); return !Q; }
            const bw = Math.ceil((x1 - x0) / 32) * 32, bh = Math.ceil((y1 - y0) / 32) * 32, W = Math.round(bw * DPR), H = Math.round(bh * DPR);
            if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = `${bw}px`; cv.style.height = `${bh}px`; }
            cv.style.transform = `translate3d(${x0}px, ${y0}px, 0)`;
            S.box = { x: x0, y: y0 };
        }
        X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, cv.width, cv.height);
        X.imageSmoothingQuality = "high";
        const opening = S.phase === "open", first = opening && !O && !C.level.parent && el < 1100;
        const fold = opening ? 0 : cl(el / CLOSE_MS), gone = 1 - fold ** 1.5, shrink = 1 - .16 * fold ** 2;
        const show = first ? out3(cl(el / 460)) : 1;
        X.setTransform(DPR * sc * shrink, 0, 0, DPR * sc * shrink, DPR * (cx - S.box.x), DPR * (cy - S.box.y));
        X.lineCap = X.lineJoin = "round";

        // ---- what is lit
        const lit = opening ? w.lit : null, k = Q ? 1 : 1 - Math.exp(-dt / .055);
        C.hot.forEach((h, i) => { C.hot[i] = h + ((C.buttons[i] === lit ? 1 : 0) - h) * k; });
        S.hub += ((lit && lit === w.hubBtn ? 1 : 0) - S.hub) * k;
        const off = (item, b) => !!item.disabled || b?.getAttribute("aria-disabled") === "true";
        let busy = false;

        // ---- whose is it: the side of a knot, and its light
        const sideOf = (ring, item) => ring.level.side === "both" ? item.side : ring.level.side;
        const lightOf = (ring, item) => item.tone === "rose" ? ROSE : sideOf(ring, item) === "nova" ? PINK : GOLD;

        // ---- a dusk between the token and the ring, so that it reads on any map
        {
            const outer = R + 70, g = X.createRadialGradient(0, 0, TK, 0, 0, outer), at = (r) => cl((r - TK) / (outer - TK));
            g.addColorStop(0, rgba(INK, .10 * show * gone)); g.addColorStop(at(R - 26), rgba(INK, .56 * show * gone)); g.addColorStop(at(R + 16), rgba(INK, .50 * show * gone)); g.addColorStop(1, rgba(INK, 0));
            X.fillStyle = g; X.beginPath(); X.arc(0, 0, outer, 0, Math.PI * 2); X.moveTo(TK, 0); X.arc(0, 0, TK, 0, Math.PI * 2, true); X.fill();
        }

        // ---- the ring. It grows from the crest down both sides; into a group, its half spreads round from the knot she took
        const bandOf = (level, mid, half, al) => {
            if (level.side !== "both") return this._band(X, `ring-${level.side}`, R, mid, half, al);
            if (!w.novaAway) return this._band(X, "ring-both", R, mid, half, al);
            // Nova is among the stars: her half sleeps
            X.save(); X.beginPath(); X.rect(-400, -400, 400, 800); X.clip(); this._band(X, "ring-both", R, mid, half, al); X.restore();
            X.save(); X.beginPath(); X.rect(0, -400, 400, 800); X.clip(); this._band(X, "ring-both", R, mid, half, al * (.5 + .4 * Math.max(0, ...C.items.map((it, i) => it.side === "nova" ? C.hot[i] : 0))), true); X.restore();
        };
        const base = C.level.dir < 0 ? O?.level.base ?? 0 : C.level.base ?? 0;
        if (O && O.level.side !== C.level.side) {
            bandOf(O.level, base + 180, 180 * (1 - u), gone);
            bandOf(C.level, base, 180 * u, gone);
            X.globalCompositeOperation = "lighter";
            for (const s of [-1, 1]) { const [x, y] = P(R, base + s * 180 * u); glow(X, x, y, 34, C.level.side === "her" ? GOLD : PINK, .9 * Math.sin(Math.PI * u)); star(X, x, y, 13 * Math.sin(Math.PI * u), GOLD_HI, .9); }
            X.globalCompositeOperation = "source-over";
        } else {
            bandOf(C.level, 0, 180 * show, gone);
            if (show < 1) { X.globalCompositeOperation = "lighter"; for (const s of [-1, 1]) { const [x, y] = P(R, s * 180 * show); glow(X, x, y, 36, s < 0 ? GOLD : PINK, .9); star(X, x, y, 14, GOLD_HI, 1); } X.globalCompositeOperation = "source-over"; }
            if (first && el > 380) { const v = cl((el - 380) / 420), [x, y] = P(R, 180); X.globalCompositeOperation = "lighter"; glow(X, x, y, 60, GOLD_HI, .8 * (1 - v)); star(X, x, y, 30 * Math.sin(Math.PI * v), GOLD_HI, 1 - v); X.globalCompositeOperation = "source-over"; }
        }

        // ---- what lives in it
        const life = (Q ? .6 : 1) * show * gone * u, both = C.level.side === "both";
        X.globalCompositeOperation = "lighter";
        if (C.level.side !== "nova") {
            for (let i = 0; i < 3; i++) {      // glints gliding along her gold
                const v = mod(t * .055 + i / 3, 1), a = both ? 352 - 164 * v : 360 * v, [x, y] = P(R - 2 + 4 * Math.sin(v * 40), a), q = both ? Math.sin(Math.PI * v) ** .5 : 1;
                glow(X, x, y, 15, GOLD, .55 * life * q); glow(X, x, y, 5, GOLD_HI, .9 * life * q);
            }
        }
        if (C.level.side !== "her" && !(both && w.novaAway)) {
            for (let i = 0; i < 20; i++) {     // stars in Nova's silk
                const a = both ? 8 + 164 * rnd(i) : 360 * rnd(i), [x, y] = P(R + (rnd(i + 40) - .5) * 26, a), tw = Math.max(0, Math.sin(t * (.9 + rnd(i + 9)) + i * 2.4)) ** 3;
                star(X, x, y, (3 + 5 * rnd(i + 20)) * (.5 + .5 * tw), i % 4 ? PINK_HI : GOLD_HI, (Q ? .5 : tw) * life);
            }
            const v = mod(t * .09, 1), a0 = both ? 6 + 168 * v : 360 * v, q = both ? Math.sin(Math.PI * v) ** .6 : 1;
            for (let i = 0; i < 9; i++) { const [x, y] = P(R + 5, a0 - i * 2.2); glow(X, x, y, 10 - i * .8, i ? PINK : PINK_HI, (.7 - i * .07) * life * q); }
        }
        X.globalCompositeOperation = "source-over";
        if (C.level.side !== "nova" && !Q) for (let i = 0; i < 4; i++) {      // a petal lets go of a lily now and then
            const v = mod(t * .06 + i * .25 + .1, 1), a = both ? [308, 236, 300, 244][i] : [45, 135, 225, 315][i], [x0, y0] = P(R + 6, a), x = x0 + (x0 < 0 ? -1 : 1) * 10 * v + 9 * Math.sin(v * 9 + i), y = y0 + 58 * v, o = Math.sin(Math.PI * v) * .8 * life;
            X.save(); X.translate(x, y); X.rotate(v * 5 + i * 2); X.scale(1, .45 + .4 * Math.abs(Math.sin(v * 7 + i))); X.fillStyle = `rgba(226,196,246,${o.toFixed(3)})`; X.beginPath(); X.moveTo(0, -5); X.quadraticCurveTo(5, 0, 0, 5); X.quadraticCurveTo(-4, 0, 0, -5); X.fill(); X.restore();
        }

        // ---- where every knot is this frame
        const place = C.items.map((item, i) => {
            const at = lay.angles[i], h = C.hot[i], btn = C.buttons[i];
            let a = at, r = lay.R, o = 1, z = 1;
            if (first) {                       // they spring out from her, one after another down each side
                const e = cl((el - 70 - Math.abs(dA(0, at)) * 1.5) / 330);
                r = TK + (lay.R - TK) * back(e); o = cl(e * 3); z = .5 + .5 * back(e);
            } else if (O) {
                const e = cl((since - Math.abs(dA(base, at)) * .9) / 210);
                if (C.level.dir > 0) a = base + dA(base, at) * out3(cl(e * 1.1));
                o = cl(e * 2.2); z = .6 + .4 * back(e);
            }
            const dn = S.deny.get(btn), shake = !Q && dn && T - dn < 260 ? 4 * Math.sin((T - dn) / 17) * (1 - (T - dn) / 260) : 0;
            r = r - (r - TK) * .5 * fold ** 2 + 5 * h;
            return { a: a + shake / R * 57.3, r, o: o * gone, h, z };
        });

        // ---- the thread to what is lit: gold silk on her side, a stream of stars on Nova's
        place.forEach(({ a, r, h }, i) => {
            if (h < .02 || !opening) return;
            const item = C.items[i], col = off(item, C.buttons[i]) ? COLD : lightOf(C, item), r0 = TK + 5, r1 = r - lay.size * .5, L = [], M = [];
            for (let s = 0; s <= 1.001; s += .05) {
                const q = r0 + (r1 - r0) * s * cl(h * 1.3), sway = 3.2 * Math.sin(Math.PI * s) * Math.sin(s * 6.3 - t * 3), [x, y] = P(q, a), nx = Math.cos(rad(a)), ny = Math.sin(rad(a)), wd = 1.1 + 2.6 * Math.sin(Math.PI * s);
                L.push([x + nx * (sway + wd), y + ny * (sway + wd)]); M.unshift([x + nx * (sway - wd), y + ny * (sway - wd)]);
            }
            X.globalCompositeOperation = "lighter";
            X.beginPath(); for (const q of [...L, ...M]) X.lineTo(...q); X.closePath(); X.fillStyle = rgba(col, .85 * h); X.shadowColor = rgba(col, h); X.shadowBlur = 9 * DPR; X.fill(); X.shadowBlur = 0;
            for (let n = 0; n < 4; n++) { const v = mod(t * .9 + n / 4, 1), [x, y] = P(r0 + (r1 - r0) * v, a + 1.5 * Math.sin(n * 3 + t)); star(X, x, y, 6 * Math.sin(Math.PI * v), GOLD_HI, h, t); }
            X.globalCompositeOperation = "source-over";
        });

        // ---- the knots, the lit one last. Frames: a wreath of her vine, or one of Nova's star-pointed orbs
        const knot = (ring, i, { a, r, o, h, z }) => {
            if (o <= .01) return;
            const item = ring.items[i], btn = ring.buttons[i], nova = sideOf(ring, item) === "nova", cold = off(item, btn), col = cold ? COLD : lightOf(ring, item);
            const s = ring.level.lay.size * (item.big ? 1.6 : 1) * z * (1 + (item.big ? .08 : .17) * h), [x, y] = P(r, a), al = o * (cold ? .8 : item.dim ? .72 : 1);
            const lay1 = (p, size, dim = cold) => { if (p) { X.globalAlpha = al; X.drawImage(dim ? dimmed(p) : p.im, x - size / 2, y - size / 2, size, size); X.globalAlpha = 1; } };
            X.globalCompositeOperation = "lighter"; glow(X, x, y, s * 1.1, col, (.9 * h + (item.pressed && !cold ? .45 : 0)) * o); X.globalCompositeOperation = "source-over";
            X.fillStyle = `rgba(6,2,16,${(.55 * o).toFixed(3)})`; X.beginPath(); X.arc(x, y + 2, s * .55, 0, 7); X.fill();
            if (item.orb) lay1(art(`orb-${item.orb}`), s * (item.orb === "nova" ? 1.32 : 1.2));
            else {
                if (nova) lay1(art("orb-blank"), s * 1.2);
                else { const g = X.createRadialGradient(x, y - s * .12, 0, x, y, s * .5); g.addColorStop(0, `rgba(66,40,112,${al})`); g.addColorStop(1, `rgba(20,9,42,${al})`); X.fillStyle = g; X.beginPath(); X.arc(x, y, s * .48, 0, 7); X.fill(); }
                if (item.emblem) lay1(art(`em-${item.emblem}`), s * .80);
                else if (item.img) {
                    const p = picture(item.img);
                    if (p) { const n = p.im.naturalWidth, q = Math.min(p.im.naturalHeight, n), f = s * .45; X.save(); X.beginPath(); X.arc(x, y, f, 0, 7); X.clip(); X.globalAlpha = al; X.drawImage(cold ? dimmed(p) : p.im, 0, 0, n, q, x - f, y - f, 2 * f, 2 * f * q / n); X.restore(); }
                } else {
                    const txt = item.text ?? [...String(item.label || "·")][0];
                    X.font = `600 ${(s * .36).toFixed(1)}px ${SERIF}`; X.textAlign = "center"; X.textBaseline = "middle"; X.fillStyle = rgba(cold ? COLD : GOLD_HI, al); X.fillText(txt, x, y + 1);
                }
                if (!nova) lay1(art("hub"), s * 1.34);
            }
            if (item.pressed && !cold) { X.strokeStyle = rgba(GOLD_HI, .95 * o); X.lineWidth = 2; X.beginPath(); X.arc(x, y, s * .54, 0, 7); X.stroke(); }
            const fl = S.flash?.btn === btn ? cl((Q ? 1e5 : T - S.flash.t0) / 420) : 1;
            if (fl < 1) { X.strokeStyle = rgba(GOLD_HI, 1 - fl); X.lineWidth = 3 * (1 - fl) + .5; X.beginPath(); X.arc(x, y, s * (.5 + .45 * out3(fl)), 0, 7); X.stroke(); }
        };
        if (O?.place && opening) O.place.forEach((q, i) => knot(O, i, { ...q, a: C.level.dir < 0 ? base + dA(base, q.a) * (1 - u) : q.a, o: q.o * (1 - cl(since / 150)), h: q.h * (1 - cl(since / 150)) }));
        C.place = place;
        place.map((q, i) => [q, i]).sort((a, b) => a[0].h - b[0].h).forEach(([q, i]) => knot(C, i, q));

        // ---- a hold: a rose ring sweeps round what is held; full means done
        {
            const held = new Set(C.buttons.filter(b => b.classList.contains("holding")));
            for (const b of S.holds.keys()) if (!held.has(b)) S.holds.delete(b);
            for (const b of held) {
                if (!S.holds.has(b)) S.holds.set(b, T);
                busy = true;
                const p = cl((T - S.holds.get(b)) / HOLD_MS), q = place[C.buttons.indexOf(b)], [x, y] = P(q.r, q.a), r = lay.size * .68;
                X.lineWidth = 4; X.strokeStyle = rgba(INK, .8); X.beginPath(); X.arc(x, y, r, 0, 7); X.stroke();
                X.strokeStyle = rgba(ROSE, 1); X.beginPath(); X.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); X.stroke();
            }
        }

        // ---- chosen: petals or stars burst from the knot, and its light runs home to her
        if (S.burst) {
            const e = Q ? 1e5 : T - S.burst.t0, v = cl(e / 380), i = C.buttons.indexOf(S.burst.btn);
            if (i >= 0 && v < 1) {
                const item = C.items[i], [x, y] = P(lay.R, lay.angles[i]), col = lightOf(C, item);
                X.globalCompositeOperation = "lighter"; glow(X, x, y, lay.size * (1 + 1.1 * out3(v)), col, 1 - v); glow(X, x, y, lay.size * .8, GOLD_HI, (1 - v) ** 2);
                for (let n = 0; n < 12; n++) { const a = n / 12 * 6.283 + .2, q = lay.size * (.5 + (.55 + .4 * rnd(n)) * out3(v)); star(X, x + Math.cos(a) * q, y + Math.sin(a) * q, (6 + 5 * rnd(n + 5)) * (1 - v), n % 3 ? GOLD_HI : col, 1 - v * .5, a); }
                X.globalCompositeOperation = "source-over";
            }
            if (e > 500) S.burst = null;
        }

        // ---- her, or whoever the wheel is on: a thread of health round the token; what a click on it does
        const sub = w.subject ?? {}, ringed = (r, col, lw, from = 0, to = Math.PI * 2) => { X.lineWidth = lw; X.strokeStyle = col; X.beginPath(); X.arc(0, 0, r, from, to); X.stroke(); };
        if (sub.hpMax) {
            const f = cl((sub.hp ?? 0) / sub.hpMax), top = -Math.PI / 2;
            ringed(TK + 5, rgba(INK, .75 * show * gone), 5); if (f > 0) ringed(TK + 5, rgba(f <= .34 ? ROSE : sub.nova ? PINK : GOLD, .95 * show * gone), 2.6 + S.hub, top, top + f * Math.PI * 2);
        } else ringed(TK + 5, rgba(GOLD, (.4 + .6 * S.hub) * show * gone), 1.6);
        const isBack = !!C.level.parent;
        if (isBack || S.hub > .05) {
            const txt = caps(isBack ? "‹ Back" : w.hubBtn._rwItem.label), font = `600 12.5px ${SERIF}`, al = (isBack ? .8 + .2 * S.hub : S.hub) * gone * u, wd = textW(txt, font, 1.2) + 20, y = TK + 4;
            X.globalAlpha = al; X.fillStyle = "rgba(18,8,38,.94)"; X.strokeStyle = rgba(S.hub > .4 ? GOLD_HI : GOLD, .45 + .55 * S.hub); X.lineWidth = 1.2;
            X.beginPath(); X.roundRect(-wd / 2, y - 11, wd, 22, 11); X.fill(); X.stroke();
            X.font = font; X.letterSpacing = "1.2px"; X.textAlign = "center"; X.textBaseline = "middle"; X.fillStyle = rgba(GOLD_HI, 1); X.fillText(txt, .6, y + 1); X.letterSpacing = "0px"; X.globalAlpha = 1;
        }
        return !Q || busy || S.phase === "close";
    }
}
