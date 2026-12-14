// The Command Deck's painted energy: her braid across the top, her strings to each thrall, and what she sends along
// them. The same ribbons as the command wheel (radial-energy.js), on a canvas of its own.
//
// Like deck-motion.js, it lives on the deck and is handed the new elements after every render, so nothing restarts.
// Looks: the "painted" part of styles/deck.css. Without WebGL the deck gets the class "unpainted" and shows
// deck-motion.js's drawn strings and the painted crossbar instead.
import { ribbons, preload, canPaint, restRibbons } from "./radial-energy.js";

const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sst = (x) => x * x * (3 - 2 * x);
const g = (d, w) => Math.exp(-((d / w) ** 2));
const bez = (p, u) => { const v = 1 - u; return [0, 1].map(k => v * v * v * p[0][k] + 3 * v * v * u * p[1][k] + 3 * v * u * u * p[2][k] + u * u * u * p[3][k]); };
const TIE = 26;

const OPENING = 2300, RISING = 2500;   // ms: how long the CSS for an opening deck and a risen thrall runs

export class DeckEnergy {
    /** @param {() => boolean} quiet  no motion at all */
    constructor(quiet) {
        this.quiet = quiet; this.t = 0; this.last = 0; this.born = performance.now(); this.pad = 24;
        this.surges = []; this.arcs = [];
        this.taut = new Map(); this.seen = new Map(); this.gone = new Map(); this.places = new Map();   // by token id
        this.blur = document.createElement("canvas");
        preload();
    }

    /** The deck opens (or turns to another necromancer): the braid weaves out again. Call before attach(). */
    opening() { this.born = performance.now(); for (const m of [this.taut, this.seen, this.gone, this.places]) m.clear(); }

    /**
     * Take over the freshly rendered deck.
     * @param {HTMLElement} root     the .el-deck element
     * @param {Set<string>} arriving token ids that are new since the last render
     */
    attach(root, { arriving = new Set() } = {}) {
        this.root = root; this.under = root.querySelector(".dk-under"); this.over = root.querySelector(".dk-over");
        const now = performance.now(), here = new Set();
        // A redraw in the middle of an entrance carries on from where it was (--since).
        const run = (el, name, t0, ms) => {
            const age = now - t0;
            if (this.quiet() || !el || age >= ms) return;
            el.style.setProperty("--since", `${-Math.round(age)}ms`); el.classList.add(name);
            setTimeout(() => el.classList.remove(name), ms - age);
        };
        run(root, "kindling", this.born, OPENING);
        run(root.closest("#thrall-command-deck"), "kindling", this.born, OPENING);
        for (const c of root.querySelectorAll(".el-thrall")) {
            const id = c.dataset.tokenId;
            here.add(id);
            if (!this.seen.has(id)) this.seen.set(id, { t0: now + 350, rises: arriving.has(id) ? now : -Infinity });
            run(c, "risen", this.seen.get(id).rises, RISING);
        }
        for (const m of [this.taut, this.seen, this.gone]) for (const id of m.keys()) if (!here.has(id)) m.delete(id);
        this.draw(now);   // at once: a redraw must not show an empty frame
        if (this.raf) return;
        const f = (n) => {
            this.raf = requestAnimationFrame(f);
            // Her slow drift needs no more than 30 frames a second; anything she does gets 60, however fast the screen is.
            if (document.hidden || !this.root?.isConnected || n - this.last < (n <= this.busy ? 14 : this.quiet() ? 120 : 30)) return;
            this.draw(n);
        };
        this.raf = requestAnimationFrame(f);
    }

    stop() { cancelAnimationFrame(this.raf); this.raf = 0; restRibbons("deck"); }

    /** An element's box in the deck's own pixels. */
    box(el) {
        const r = this.root.getBoundingClientRect(), s = r.width / this.root.offsetWidth || 1, b = el.getBoundingClientRect();
        return { x: (b.left - r.left) / s, y: (b.top - r.top) / s, w: b.width / s, h: b.height / s };
    }

    _card(id) { return this.root?.querySelector(`.el-thrall[data-token-id="${CSS.escape(id)}"]`) ?? null; }

    /** Her command: a wave of light runs down the thrall's string. */
    command(id, kind) {
        const now = performance.now();
        if (kind === "void") this.cast = { id, at: now };
        if (!this.quiet()) { this.surges.push({ id, kind, t0: now }); this.busy = now; }
    }

    /** A Focus Point was spent: its light flies to the thrall she last cast through (if that was just now). */
    focusSpent(index) {
        if (!this.cast || performance.now() - this.cast.at > 60000) return;
        const { id } = this.cast;
        this.cast = null;
        // The spell may have used the thrall up by now: then the light goes to where its card was.
        this.throwTo(this.root?.querySelector(`.el-flower[data-index="${index}"]`), () => this._card(id) ?? this.places.get(id));
    }

    /** New thralls: a thread leaves the tile that raised them and draws each one up into its card. */
    raised(tile, ids) {
        for (const id of [...ids].slice(0, 5)) this.throwTo(tile, () => this._card(id) ?? this.places.get(id), 1150);
    }

    /** A thread of both energies, thrown from one thing to another (a Focus flower to a card, a Raise tile to the list). */
    throwTo(from, to, ms = 900) {
        if (this.quiet() || !from) return;
        const now = performance.now();
        this.arcs.push({ a: this.box(from), to, ms, t0: now }); this.busy = now;
    }

    draw(now) {
        if (!this.root?.offsetWidth || !this.under) return;
        const Q = this.quiet(), dt = Math.min(.05, (now - this.last) / 1000);
        this.last = now;
        if (!Q) this.t += dt;
        const t = this.t, W = this.root.offsetWidth, H = this.root.offsetHeight, D = Math.min(2, devicePixelRatio || 1), pw = Math.round(W * D), ph = Math.round(H * D);
        for (const c of [this.under, this.over]) if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; c.style.width = `${W}px`; c.style.height = `${H}px`; }
        const X = this.under.getContext("2d");
        X.clearRect(0, 0, pw, ph);
        const E = ribbons(pw, ph, D, 0, 0, "deck");
        this.root.classList.toggle("unpainted", !canPaint());
        if (!E) { this.busy = 0; return; }
        const open = Q ? 1 : sst(cl((now - this.born - 150) / 1200));
        if (!Q && (open < 1 || this.surges.length || this.arcs.length)) this.busy = now + 50;
        this._braid(E, t, open);
        this._strings(E, t, dt, now, open, Q);
        X.drawImage(E.canvas, 0, 0);
        this._glow(X, E.canvas, pw, ph, D, .75);

        const O = this.over.getContext("2d");
        O.clearRect(0, 0, pw, ph);
        this.arcs = this.arcs.filter(a => now - a.t0 < a.ms + 260);
        if (!this.arcs.length) return;
        const F = ribbons(pw, ph, D, 0, 0, "deck");
        if (!F) return;
        for (const a of this.arcs) this._arc(F, a, t, now);
        O.drawImage(F.canvas, 0, 0);
        this._glow(O, F.canvas, pw, ph, D, .9);
    }

    /** The crossbar she holds, woven outward from its middle. */
    _braid(E, t, open) {
        const bar = this.root.querySelector(".el-crossbar");
        if (!bar) return;
        const b = this.box(bar), cx = b.x + b.w / 2, half = b.w / 2 * open, cy = b.y + b.h / 2, k = Math.PI / 46, amp = Math.min(8, b.h * .3);
        const end = (x) => sst(cl((half - Math.abs(x - cx)) / 70));
        const st = (s, x) => cy + s * amp * end(x) * Math.cos((x - cx) * k) + .7 * Math.sin(x * .02 + t * .8);
        const glint = (x, v) => g(((((x - b.x) / b.w - t * v) % 1) + 1.5) % 1 - .5, .07);
        const lay = (kind, s, w, light, body, sp) => {
            const p = [];
            for (let x = cx - half; ; x = Math.min(cx + half, x + 4)) {
                const e = end(x);
                p.push([x, st(s, x), x / 190, w * (.25 + .75 * e), light(x) * e, body(x) * e]);
                if (x >= cx + half) break;
            }
            if (p.length > 2) E.draw(kind, p, t * sp);
        };
        const turn = (x) => sst(cl(.5 + 1.6 * Math.sin((x - cx) * k)));   // over at one crossing, under at the next
        lay("void", -1, 8.5, (x) => 1.15 + .5 * glint(x, -.06), () => 1, .07);
        lay("gold", 1, 6.6, (x) => .95 + .7 * glint(x, .085), () => .85, .11);
        lay("void", -1, 8.5, (x) => (1.15 + .5 * glint(x, -.06)) * turn(x), turn, .07);
    }

    /** Her strings: one down each column of cards, with a tie to every thrall. */
    _strings(E, t, dt, now, open, Q) {
        const rb = this.box(this.root.querySelector(".el-roster"));
        const clip = (y) => sst(cl((y - rb.y + 6) / 12)) * sst(cl((rb.y + rb.h + 2 - y) / 14));
        this.surges = this.surges.filter(s => now - s.t0 < 1500);
        const cols = new Map(), slot = this.root.querySelector(".el-slot");
        if (slot) this.pad = parseFloat(getComputedStyle(slot).paddingLeft) || 0;
        for (const el of this.root.querySelectorAll(".el-thrall")) {
            const b = this.box(el.parentElement), x = Math.round(b.x + this.pad), id = el.dataset.tokenId;
            this.places.set(id, { x, y: b.y, w: b.w - this.pad, h: b.h });
            if (!cols.has(x)) cols.set(x, []);
            cols.get(x).push({ el, id, x, y: b.y + TIE });
        }
        for (const [kx, list] of cols) {
            const sx = kx - 15, top = rb.y - 4, low = Math.max(...list.map(c => c.y)), drop = top + (low - top) * open;
            const sway = (y) => sx + (Q ? 0 : 1.1 * Math.sin(y * .012 + t * .7));
            const hits = this.surges.map(s => ({ s, c: list.find(c => c.id === s.id) })).filter(h => h.c)
                .map(({ s, c }) => ({ kind: s.kind, y: top + (c.y - top) * sst(cl((now - s.t0) / 620)), f: 1 - cl((now - s.t0 - 520) / 200) }));
            const bright = (y, kind) => hits.reduce((m, h) => m + (h.kind === kind ? 2.2 * h.f * g(y - h.y, 26) : 0), 0);
            for (const kind of ["void", "gold"]) {
                const gold = kind === "gold", p = [];
                for (let y = top; ; y = Math.min(drop, y + 6)) {
                    const e = clip(y) * cl((drop - y) / 14 + .1), tw = (gold ? 1 : -1) * 1.5 * Math.sin(y * .085 + t * .4), b2 = bright(y, kind);
                    p.push([sway(y) + tw, y, y / 130, (gold ? 2.5 : 3.1) + 2.2 * Math.min(1, b2), ((gold ? .62 : .95) + b2) * e, .8 * e]);
                    if (y >= drop) break;
                }
                if (p.length > 2) E.draw(kind, p, t * .14);
            }
            for (const c of list) this._tie(E, c, sx, sway, clip, t, dt, now, Q);
        }
    }

    _tie(E, c, sx, sway, clip, t, dt, now, Q) {
        const on = Q ? 1 : sst(cl((now - (this.seen.get(c.id)?.t0 ?? 0)) / 800));
        if (on <= 0) return;
        const hov = c.el.matches(":hover") ? 1 : 0, h0 = this.taut.get(c.id) ?? 0, h = Q ? 0 : h0 + (hov - h0) * (1 - Math.exp(-dt / .12));
        this.taut.set(c.id, h);
        if (!Q && (on < 1 || Math.abs(h - hov) > .02)) this.busy = now + 50;
        const s = this.surges.find(q => q.id === c.id), u0 = s ? (now - s.t0 - 560) / 260 : -1, kind = s?.kind ?? "gold";
        const far = c.el.classList.contains("is-far") ? .4 : c.el.classList.contains("is-mid") ? .7 : 1;
        const y = c.y;
        // Let go: the tie fades as the card sinks away.
        let held = 1;
        if (c.el.parentElement.classList.contains("leaving")) {
            if (!this.gone.has(c.id)) this.gone.set(c.id, now);
            held = Q ? 0 : 1 - cl((now - this.gone.get(c.id)) / 500);
            if (held > 0) this.busy = now + 50;
        }
        const q = [[sway(y - 16), y - 16], [sx + 1, y - 6 + 7 * (1 - h)], [c.x - 7, y + 5 * (1 - h) + (Q ? 0 : Math.sin(t * .9 + y) * (1 - h))], [c.x + 2, y]];
        for (const kd of kind === "void" ? ["gold", "void"] : ["void", "gold"]) {
            const gold = kd === "gold", p = [];
            for (let u = 0; u <= on + 1e-6; u += .1) {
                const [x, yy] = bez(q, u), e = clip(yy) * held, b2 = s && kd === kind ? 2.4 * g(u - u0, .5) : 0;
                p.push([x, yy, u * .35, (gold ? 2.3 : 2.7) + 1.2 * h + 1.5 * Math.min(1, b2), (far * (gold ? .72 : .85) + .5 * h + b2) * e, .8 * e * far]);
            }
            if (p.length > 2) E.draw(kd, p, t * .2);
        }
    }

    /** A thrown thread, over everything, gone in about a second. */
    _arc(F, a, t, now) {
        const to = a.to();   // its card, or where the card was
        if (to) a.b = to instanceof Element ? this.box(to) : to;
        if (!a.b) return;
        const A = [a.a.x + a.a.w / 2, a.a.y + a.a.h / 2], B = [a.b.x + Math.min(60, a.b.w / 2), a.b.y + Math.min(26, a.b.h / 2)];
        // A lazy S, never a straight line: it leaves to one side and comes in from the other.
        const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy) || 1, bow = Math.max(46, len * .3), nx = -dy / len * bow, ny = dx / len * bow;
        const q = [A, [A[0] + dx * .25 + nx, A[1] + dy * .25 + ny], [A[0] + dx * .72 - nx * .55, A[1] + dy * .72 - ny * .55], B];
        const hd = sst(cl((now - a.t0) / a.ms)) * 1.5, tl = hd - .5, L = Math.hypot(A[0] - B[0], A[1] - B[1]), lo = cl(tl), hi = cl(hd);
        if (hi - lo < .01) return;
        for (const [kind, sg] of [["void", -1], ["gold", 1]]) {
            const p = [];
            for (let i = 0; i <= 40; i++) {
                const u = lo + (hi - lo) * i / 40, [x, y] = bez(q, u), e = sst(cl((u - tl) / .4)) * (hd > 1 ? 1 : cl((hd - u) / .16)), w = sg * 6 * Math.sin(u * L * .045 - t * 2.4) * Math.sin(Math.PI * u);
                p.push([x + nx / bow * w, y + ny / bow * w, u * L / 190, (kind === "gold" ? 3.6 : 5) * (.3 + .7 * e), (kind === "gold" ? .85 : 1.15) * e, .8 * e]);
            }
            F.draw(kind, p, t * .3);
        }
    }

    _glow(X, src, w, h, D, al) {
        const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), B = this.blur;
        if (B.width !== bw || B.height !== bh) { B.width = bw; B.height = bh; }
        const b = B.getContext("2d");
        b.clearRect(0, 0, bw, bh); b.filter = `blur(${1.6 * D}px)`; b.drawImage(src, 0, 0, bw, bh); b.filter = "none";
        X.globalCompositeOperation = "lighter"; X.globalAlpha = al;
        X.drawImage(B, 0, 0, bw, bh, 0, 0, w, h);
        X.globalAlpha = 1; X.globalCompositeOperation = "source-over";
    }
}
