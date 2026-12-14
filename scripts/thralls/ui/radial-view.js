// Elouise's command wheel: the Braid (design/wheel-v3e.html, approved Dec 2026). Two strands, Vitality gold and
// Void violet, braid round the token; where they cross hang her actions, each a knot on one of her strings, so
// each is one flick in its direction: the pointer anywhere in that direction, even past the ring, picks it.
// Under the token her inscription says whose wheel it is (name, HP); pointed at, the token itself is the hub
// and opens the Command Hub window. A knot that holds a group lets a finer braid of seeds out on a second
// ring, centred on it. Right-click or Escape backs out a step. This file is the wheel's behaviour, buttons and
// layout and knows nothing about Foundry, so design/radial-menu.html can show it with pretend actions;
// radial-braid.js paints it on one canvas; radial-menu.js builds the items from the Command Deck and keeps
// the wheel on the token.
//
// The buttons are invisible hit targets over the painting (keys, focus, screen readers and the deck's own
// click handlers all use them); what has the focus is what is lit. "Quiet" (and the system's reduce-motion)
// turns every motion off: the wheel is simply there.
//
// An item: { id, label, emblem?, icon?, text?, img?, color?, tip?, tone?: "gold"|"lav"|"rose", cls?, data?,
//            cost?, dim?, disabled?, why?, pressed?, group?, recent?,
//            kind?: "action"|"group"|"choice"|"toggle"|"hold", children?, run?(event, button), describe?(choice) }
//   emblem  name of a painted emblem in assets/ui/radial/ (em-<name>.webp), drawn in light
//   why     the reason a disabled or dimmed item can't be used now (shown under its name)
//   group   seeds of one fan with the same group sit together; choices are exclusive within their group
//   choice  picks one of its group and folds the fan; toggle runs and stays (run may return
//           { seeds: { id: { pressed, tip } }, pips } to refresh the fan); hold must be held to confirm

import { holdToConfirm } from "./deck-motion.js";
import { Braid, TOK, RING, FAN_GAP, CLOSE_MS, F_TIP, mainFont, seedFont, fanStep, textW, wrap } from "./radial-braid.js";

const DECK_ART = new URL("../../../assets/deck/", import.meta.url).href;

const CHOSEN_MS = 220;               // how long a chosen knot or seed shows it was chosen before the wheel folds
const FAN_CLOSE_MS = 320;
const REACH = 110;                   // past the names, a flick still picks the knot in its direction this far out
const SEED = 40;                     // a seed's hit size
const PAGE = 9;                      // a fan longer than PAGE + 2 turns its seeds a page at a time
const MARGIN = 10;                   // kept clear at the screen's edges
const LABEL = 46;                    // from a knot out to its name

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = (deg) => deg * Math.PI / 180;
const el = (tag, cls, attrs = {}) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, attrs);
const kindOf = (item) => item.kind ?? (item.children ? "group" : "action");
const polar = (r, a) => [Math.sin(rad(a)) * r, -Math.cos(rad(a)) * r];
/** An annular wedge from angle a0 to a1 (degrees, clockwise from up), between radii r0 and r1, offset by (ox, oy). */
function wedge(r0, r1, a0, a1, ox = 0, oy = 0) {
    const f = (v) => v.toFixed(2);
    const [x0, y0] = polar(r1, a0), [x1, y1] = polar(r1, a1), [x2, y2] = polar(r0, a1), [x3, y3] = polar(r0, a0);
    const big = a1 - a0 > 180 ? 1 : 0;
    return `M${f(x0 + ox)} ${f(y0 + oy)}A${r1} ${r1} 0 ${big} 1 ${f(x1 + ox)} ${f(y1 + oy)}L${f(x2 + ox)} ${f(y2 + oy)}A${r0} ${r0} 0 ${big} 0 ${f(x3 + ox)} ${f(y3 + oy)}Z`;
}
/** The smallest turn from a to b, in degrees (-180..180). */
const turn = (a, b) => ((b - a) % 360 + 540) % 360 - 180;

export class RadialWheel {
    /**
     * @param {object} o
     * @param {string} o.title        whose wheel it is (under the token)
     * @param {string} [o.subtitle]
     * @param {{value: number, max: number}} [o.pips]  Focus flowers shown in the caption
     * @param {object[]} o.items      the knots (six reads best)
     * @param {{label: string, tip?: string, run: Function}} [o.hub]  what clicking the token does
     * @param {{img?: string, hp?: number, hpMax?: number}} [o.subject]  HP round the token; img when the wheel has slid off it
     * @param {boolean} [o.quiet]     no motion at all
     * @param {(levelEl: HTMLElement) => void} [o.onLevelRender]  called with the knots' element, and with each fan's
     * @param {() => void} [o.onClose]  called once the wheel has gone
     */
    constructor({ title = "", subtitle = "", pips = null, items = [], hub = null, subject = null, quiet = false, onLevelRender = null, onClose = null } = {}) {
        // Quiet, or the system asking for less motion: everything is simply there, and nothing waits on an animation.
        quiet = quiet || !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        Object.assign(this, { title, subtitle, pips, items, hub, subject, quiet, onLevelRender, onClose });
        this.root = null;
        this.petals = [];        // the knots' buttons
        this.fan = null;         // the open fan, if any
        this.closing = null;     // promise while folding away
        this.target = { x: 0, y: 0, tr: 40, detached: false };
        this._listeners = [];
        this._timers = new Set();
        this._prevFocus = null;
        this._find = "";
        this._idle = true;       // nothing is lit until she moves or presses a key (the first knot only holds the focus)
    }

    get isOpen() { return !!this.root && !this.closing; }

    // ---- open and close ------------------------------------------------------

    /** Build the wheel and let it bloom. Call place() right after so it sits on the token. */
    mount(parent = document.body, { focus = true } = {}) {
        this._prevFocus = document.activeElement;
        const root = this.root = el("div", `elouise-radial${this.quiet ? " rw-quiet" : ""}`, { role: "group" });
        root.setAttribute("aria-label", this.title ? `Command wheel for ${this.title}` : "Command wheel");
        const shift = this.shift = el("div", "rw-shift");
        root.append(shift);

        this.tether = el("div", "rw-tether");
        shift.append(this.tether);

        const n = this.items.length;
        this.angles = this.items.map((_, i) => i * 360 / n);
        this.span = 360 / n;
        const wheel = this.wheel = el("div", "rw-wheel");
        wheel.style.setProperty("--n", n);
        this.items.forEach((item, i) => {
            const btn = this._buildPetal(item, i);
            wheel.append(btn);
            this.petals.push(btn);
        });
        shift.append(wheel);

        this.fanHost = el("div", "rw-fans");
        shift.append(this.fanHost);

        // The hub: the token itself. Clicked, it opens the Command Hub; its words are for screen readers.
        const hub = this.hubBtn = el(this.hub ? "button" : "div", "rw-hub", this.hub ? { type: "button" } : {});
        if (this.hub) {
            hub.setAttribute("aria-label", this.hub.tip ? `${this.hub.label}: ${this.hub.tip}` : this.hub.label);
            hub.setAttribute("aria-keyshortcuts", "0");
            hub._rwItem = { id: "hub", kind: "action", ...this.hub };
        }
        const sub = this.subject ?? {};
        // Her face shows only when the wheel had to slide off her token.
        if (sub.img) hub.append(el("img", "rw-hub-face", { src: sub.img, alt: "", draggable: false }));
        const words = this.words = el("span", "rw-words");
        words.setAttribute("aria-live", "polite");
        words.append(el("span", "rw-cap on"), el("span", "rw-cap"));
        hub.append(words);
        shift.append(hub);

        // Her Focus flowers (and the find line while typing) under the wheel.
        const cap = this.caption = el("div", "rw-caption");
        this.subEl = el("div", "rw-sub", { ariaHidden: "true" });
        this.pipsEl = el("div", "rw-pips", { ariaHidden: "true" });
        this.hintEl = el("div", "rw-hint", { ariaHidden: "true" });
        cap.append(this.subEl, this.pipsEl, this.hintEl);
        shift.append(cap);
        this._drawPips();
        this._hint();
        this._say(this.title, this.subtitle);

        parent.append(root);
        this.braid = new Braid(this);
        this.braid.open();
        this.onLevelRender?.(wheel);
        this._bindEvents();

        this._later(() => {
            void root.offsetWidth;
            root.classList.add("is-open");
            if (focus) this.petals[0]?.focus({ preventScroll: true });
        }, this.quiet ? 0 : 2);
        this._later(() => this.root?.classList.add("is-settled"), this.quiet ? 0 : 760);
        return this;
    }

    /**
     * Say where the token is on screen.
     * @param {number} x, y          client pixels of the token's centre
     * @param {number} tokenRadius   the token's half-width on screen
     * @param {object} [o]
     * @param {boolean} [o.detached] there is no token to sit on: the wheel opens at `at` or mid-screen
     */
    place(x, y, tokenRadius = 40, { detached = false, avoid = [], at = null } = {}) {
        if (!this.root) return;
        // avoid: other tokens on screen as { x, y, r }; the caption goes above the wheel when it would cover one below.
        // at: where a detached wheel opens (the pointer), as { x, y } on screen.
        this.target = { x, y, tr: tokenRadius, detached, avoid, at };
        this._shrink = this._full();
        this._applyGeom();
        this._fit();
    }

    /** The wheel's full scale: it follows the token's size on screen, within bounds. */
    _full() {
        return this.target.detached ? 1 : clamp(this.target.tr / TOK, .75, 1.3);
    }

    _applyGeom() {
        const g = this._geom();
        const s = this.root.style;
        s.setProperty("--hole", `${g.tok.toFixed(1)}px`);
        s.setProperty("--tip", `${g.tip.toFixed(1)}px`);
        // Each knot's button is its whole wedge, from the token out past its name.
        const half = this.span / 2, S = g.tip + 2;
        this.petals.forEach((btn, i) => {
            const a = this.angles[i];
            btn.style.clipPath = `path("${wedge(g.tok + 2, g.tip, a - half, a + half, S, S)}")`;
        });
        if (this.fan) this._layoutFan(this.fan);
    }

    /** Fold everything back in, then remove it. Resolves once it's gone. */
    close() {
        if (!this.root) return Promise.resolve();
        if (this.closing) return this.closing;
        for (const [target, type, fn, opts] of this._listeners) target.removeEventListener(type, fn, opts);
        this._listeners = [];
        for (const t of this._timers) clearTimeout(t);
        this._timers.clear();

        const root = this.root;
        if (root.contains(document.activeElement)) {
            if (this._prevFocus?.isConnected && this._prevFocus !== document.body) this._prevFocus.focus?.({ preventScroll: true });
            else document.activeElement.blur?.();
        }
        root.classList.add("is-closing");
        root.classList.remove("is-open", "is-settled", "has-fan");
        this.fan?.el.classList.remove("is-open", "is-settled");
        // She reels the knots in; the painting says how long that takes.
        const wait = this.quiet ? 0 : (this.braid?.close() ?? 0) + 20;
        this.closing = new Promise(resolve => setTimeout(() => {
            this.braid?.destroy();
            this.braid = null;
            root.remove();
            this.root = this.fan = null;
            this.onClose?.();
            resolve();
        }, wait));
        return this.closing;
    }

    /** New words and Focus flowers (after something changed while the wheel is open). */
    setStatus({ subtitle, pips } = {}) {
        if (subtitle !== undefined) this.subtitle = subtitle;
        if (pips !== undefined) { this.pips = pips; }
        this._drawPips();
        if (!this._hovering) this._say(this.title, this.subtitle);
        this.braid?.invalidate();
    }

    // ---- building ------------------------------------------------------------

    _dress(btn, item) {
        const kind = kindOf(item);
        btn.classList.add(`kind-${kind}`, `tone-${item.tone ?? "gold"}`);
        if (item.cls) btn.classList.add(...item.cls.split(" "));
        if (item.dim || item.disabled) btn.classList.add("is-dim");
        for (const [k, v] of Object.entries(item.data ?? {})) btn.dataset[k] = v;
        const note = item.disabled ? (item.why || item.tip) : (item.tip || item.why);
        btn.setAttribute("aria-label", note ? `${item.label}: ${note}` : item.label);
        if (item.disabled) btn.setAttribute("aria-disabled", "true");
        if (item.pressed !== undefined) btn.setAttribute("aria-pressed", String(!!item.pressed));
        if (kind === "group") { btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-haspopup", "true"); }
        btn._rwItem = item;
        if (kind === "hold") {
            const holding = () => { if (btn.getAttribute("aria-disabled") !== "true") this._say(item.label, "keep holding · let go to cancel", "warn"); };
            btn.addEventListener("pointerdown", holding);
            btn.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) holding(); });
            holdToConfirm(btn, () => {
                if (!this.isOpen) return;
                btn._rwHeld = true;
                btn.click();
                btn._rwHeld = false;
            });
        }
    }

    _buildPetal(item, i) {
        // The button is the whole wedge: a square over the wheel, clipped to its wedge (its box's centre is the wheel's).
        const btn = el("button", "rw-petal", { type: "button" });
        this._dress(btn, item);
        btn.setAttribute("aria-keyshortcuts", String(i + 1));
        btn.style.setProperty("--i", i);
        return btn;
    }

    _buildSeed(item, i) {
        const btn = el("button", "rw-seed", { type: "button" });
        this._dress(btn, item);
        if (item.recent) btn.classList.add("is-recent");
        if (i < 10) btn.setAttribute("aria-keyshortcuts", String((i + 1) % 10));   // the tenth answers to 0
        btn.style.setProperty("--i", i);
        return btn;
    }

    // ---- geometry --------------------------------------------------------------

    /**
     * The wheel's radii in its own pixels: the token (the hub), the knots' ring, how far a knot's wedge reaches,
     * and a fan's ring. Drawn smaller than the token asks for, the token takes more of the wheel.
     */
    _geom() {
        const s = this._shrink || 1;
        const tok = clamp((this.target.detached ? TOK : this.target.tr) / s, 24, 150);
        const R = Math.max(RING, tok + 66);
        return { tok, R, R2: R + FAN_GAP, tip: R + LABEL + 22 };
    }

    /** What a knot or seed says under its name when lit: its tip, why it can't be used, or how to hold it. [text, tone] */
    _note(item) {
        if (!item) return ["", ""];
        const w = this._words;
        if (w && w.title === item.label && w.sub && w.at > performance.now() - 2500) return [w.sub, w.tone];
        const kind = kindOf(item);
        if (item.disabled) return [item.why || item.tip || "Not available right now", "why"];
        if (item.dim && item.why) return [item.why, "warn"];
        if (kind === "hold") return [item.tip && !/hold/i.test(item.tip) ? `${item.tip} · hold to confirm` : (item.tip || "hold to confirm"), ""];
        return [item.tip || "", ""];
    }

    /** Where each seed of a fan sits: on a ring outside the knots, centred on its knot, groups a little apart. */
    _layoutFan(fan) {
        const g = this._geom();
        const items = fan.items;
        const at = [];
        let u = 0;
        items.forEach((item, i) => {
            if (i && (item.group ?? "") !== (items[i - 1].group ?? "")) u += .55;
            at.push(u);
            u += 1;
        });
        const span = u - 1;
        // Never so wide it closes the ring.
        const step = span ? Math.min(fanStep(items.length), 300 / span) : fanStep(1);
        const start = fan.angle - span * step / 2;
        fan.radius = g.R2;
        fan.step = step;
        fan.end = start + span * step;
        fan.el.style.setProperty("--r", `${g.R2.toFixed(1)}px`);
        fan.points = items.map((_, i) => {
            const a = start + at[i] * step;
            const sx = Math.sin(rad(a)), cy = -Math.cos(rad(a));
            return { a, x: sx * g.R2, y: cy * g.R2, sx, cy };
        });
        fan.points.forEach((p, i) => fan.buttons[i].style.setProperty("--a", `${p.a.toFixed(2)}deg`));
    }

    /** How far the wheel reaches from its centre, in its own pixels: { l, r, t, b }, its names and their lines included. */
    _extents() {
        const g = this._geom();
        const ext = { l: g.R + 70, r: g.R + 70, t: g.R + 70, b: g.R + 70 };
        const grow = (x, y) => { ext.l = Math.max(ext.l, -x); ext.r = Math.max(ext.r, x); ext.t = Math.max(ext.t, -y); ext.b = Math.max(ext.b, y); };
        // A name level at the side runs out sideways from its place; on the arc it stands out from the ring.
        const reach = (a, r, lvl, lines) => {
            const wMax = Math.max(...lines.map(([s, font, track]) => textW(s, font, track)));
            const n = lines.length;
            if (lvl) {
                const [x, y] = polar(r - 2, a), dir = Math.sin(rad(a)) > 0 ? 1 : -1;
                grow(x + dir * (wMax + 6), y - 12); grow(x + dir * (wMax + 6), y + n * 16);
            } else {
                const ro = r + (n - 1) * 16 + 10, da = (wMax / 2) / r * 180 / Math.PI;
                for (const d of [-da, 0, da]) { const [x, y] = polar(ro, a + d); grow(x, y); }
            }
        };
        const noteLines = (item) => wrap(this._note(item)[0], F_TIP, .3).map(s => [s, F_TIP, .3]);
        this.items.forEach((item, i) => {
            const a = this.angles[i];
            reach(a, g.R + LABEL, Math.abs(Math.sin(rad(a))) > .62, [[String(item.label).toUpperCase(), mainFont(1), 1.6], ...noteLines(item)]);
        });
        if (this.fan?.points) {
            this.fan.points.forEach((p, j) => {
                const item = this.fan.items[j], lvl = Math.abs(p.sx) > .5, row = lvl ? 0 : j % 2;
                reach(p.a, g.R2 + 34 + row * 22, lvl, [[String(item.label).toUpperCase(), seedFont(1), 1.1], ...noteLines(item)]);
            });
        }
        return ext;
    }

    /** Keep the whole wheel on screen: slide it off the token if it must (a thread then ties it to her), shrink it if it can't fit. */
    _fit({ glide = false, pass = 0 } = {}) {
        if (!this.root) return;
        const vw = window.innerWidth, vh = window.innerHeight;
        const ext = this._ext = this._extents();
        const capH = this.caption?.classList.contains("is-empty") ? 0 : (this.caption?.offsetHeight || 24) + 10, capW = (this.caption?.offsetWidth || 120) / 2 + 4;
        // The caption sits under the wheel, or over it when another token is under there and none is above.
        const covers = (dy) => (this.target.avoid ?? []).some(o => Math.abs(o.x - this.target.x) < capW + o.r && Math.abs(o.y - (this.target.y + dy)) < capH / 2 + o.r);
        const above = !this.target.detached && covers(ext.b + 8 + capH / 2) && !covers(-(ext.t + 8 + capH / 2));
        this.root.style.setProperty("--cap-y", `${Math.round(above ? -(ext.t + capH - 6) : ext.b + 8)}px`);
        const need = { l: Math.max(ext.l, capW), r: Math.max(ext.r, capW), t: ext.t + (above ? capH : 0), b: ext.b + (above ? 0 : capH) };
        const full = this._full();
        let scale = clamp(Math.min((vw - 2 * MARGIN) / (need.l + need.r), (vh - 2 * MARGIN) / (need.t + need.b)), .5, full);

        let { x, y } = this.target;
        const off = this.target.detached || x < 0 || y < 0 || x > vw || y > vh;
        let cx, cy;
        // A little short of room: stay on the token and draw the wheel a little smaller.
        const inPlace = off ? 0 : Math.min((x - MARGIN) / need.l, (vw - MARGIN - x) / need.r, (y - MARGIN) / need.t, (vh - MARGIN - y) / need.b);
        if (inPlace >= .86 * full) { scale = Math.min(full, inPlace); cx = x; cy = y; }
        // Drawn smaller, the ring would close in on the token: the token takes more of the wheel, so measure again.
        if (inPlace >= .86 * full && pass < 8 && Math.abs((this._shrink || 1) - scale) > .008) {
            this._shrink = scale;
            this._applyGeom();
            return this._fit({ glide, pass: pass + 1 });
        }
        else if (!(inPlace >= .86 * full)) {
            // With no token, it opens where she last pointed (nudged in from the edges), else mid-screen.
            if (off) {
                const at = this.target.detached ? this.target.at : null;
                if (at) { x = at.x; y = at.y; }
                else { x = vw / 2; y = (vh - (need.b - need.t) * scale) / 2; }
            }
            const fitAxis = (v, lo, hi, size) => (lo + hi) * scale >= size - 2 * MARGIN ? MARGIN + lo * scale + (size - 2 * MARGIN - (lo + hi) * scale) / 2
                : clamp(v, MARGIN + lo * scale, size - MARGIN - hi * scale);
            cx = fitAxis(x, need.l, need.r, vw); cy = fitAxis(y, need.t, need.b, vh);
            // Slid off her token, the wheel goes clear of it where the screen allows, so no knot lies over her.
            const dx0 = cx - x, dy0 = cy - y, d0 = Math.hypot(dx0, dy0);
            const clear = (this._geom().R + 30) * scale + this.target.tr;
            if (!off && d0 < clear) {
                // It would still lie over her. Rather stay on her, drawn smaller with the token taking more of it;
                // only a token right at the screen's edge sends the wheel fully clear of it.
                if (inPlace >= .62 * full) {
                    scale = Math.min(full, inPlace); cx = x; cy = y;
                    if (pass < 8 && Math.abs((this._shrink || 1) - scale) > .008) { this._shrink = scale; this._applyGeom(); return this._fit({ glide, pass: pass + 1 }); }
                } else if (d0 > 6) {
                    const fits = (lo, hi, size) => MARGIN + lo * scale <= size - MARGIN - hi * scale;
                    if (fits(need.l, need.r, vw)) cx = clamp(x + dx0 / d0 * clear, MARGIN + need.l * scale, vw - MARGIN - need.r * scale);
                    if (fits(need.t, need.b, vh)) cy = clamp(y + dy0 / d0 * clear, MARGIN + need.t * scale, vh - MARGIN - need.b * scale);
                }
            }
        }

        this.shift.style.transition = glide && !this.quiet ? "transform 300ms cubic-bezier(.16, .84, .3, 1)" : "none";
        this.shift.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        this._centre = { x: cx, y: cy, scale };
        this._glideFit = glide;

        // Off the token: the heart shows her face, and a gold thread runs back to her.
        const dx = (this.target.x - cx) / scale, dy = (this.target.y - cy) / scale;
        const dist = Math.hypot(dx, dy);
        this.root.classList.toggle("is-adrift", this.target.detached || dist > 6);
        this.root.classList.toggle("is-tethered", !this.target.detached && dist > 6);
        this.tether.style.setProperty("--len", `${dist.toFixed(1)}px`);
        this.tether.style.setProperty("--rot", `${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2)}deg`);
        this.braid?.invalidate();
    }

    // ---- a knot's fan -------------------------------------------------------------

    _openFan(btn) {
        const item = btn._rwItem;
        if (this.fan?.parentBtn === btn) return this._closeFan({ refocus: true });
        if (this.fan) this._closeFan();
        const all = item.children ?? [];
        const fanEl = el("div", "rw-fan", { role: "group" });
        fanEl.setAttribute("aria-label", item.label);
        const fan = this.fan = { el: fanEl, parentBtn: btn, parent: item, all, items: [], buttons: [], page: 0, angle: this.angles[this.petals.indexOf(btn)] ?? 0 };
        // A long fan turns a page at a time, so no ring ever holds more than about ten seeds.
        fan.pages = all.length > PAGE + 2 ? Math.ceil(all.length / PAGE) : 1;
        fan.per = Math.ceil(all.length / fan.pages);
        this.fanHost.append(fanEl);
        btn.setAttribute("aria-expanded", "true");
        btn.classList.add("is-current");
        this.root.classList.add("has-fan");
        this._find = "";
        this._fillFan(fan, this._pageItems(fan));
    }

    /** The seeds of the page a long fan is turned to, with a last seed that turns to the next. */
    _pageItems(fan) {
        if (fan.pages < 2) return fan.all;
        const from = fan.page * fan.per, next = (fan.page + 1) % fan.pages;
        const rest = fan.all.length - Math.min(fan.all.length, from + fan.per);
        return [...fan.all.slice(from, from + fan.per), {
            id: "__more", kind: "page", text: "···", cls: "rw-more",
            label: `${next ? `${rest} more` : "First page"} · ${fan.page + 1}/${fan.pages}`,
            tip: `${next ? "turn to the next page" : "back to the first page"} · or type a name to find it`
        }];
    }

    /** Put these seeds in the fan (its first, a turned page, or what a search found). The painting blooms them. */
    _fillFan(fan, items) {
        const fanEl = fan.el;
        for (const b of fan.buttons) b.remove();
        fan.items = items; fan.buttons = [];
        fanEl.classList.remove("is-open", "is-settled");
        fanEl.style.setProperty("--n", items.length);
        items.forEach((child, i) => {
            const seed = this._buildSeed(child, i);
            fan.buttons.push(seed);
            fanEl.append(seed);
        });
        this._layoutFan(fan);
        this.onLevelRender?.(fanEl);
        this._hint();
        this._fit({ glide: true });
        const open = () => {
            fanEl.classList.add("is-open");
            const first = fan.buttons.find(b => b.getAttribute("aria-pressed") === "true") ?? fan.buttons[0];
            first?.focus({ preventScroll: true, focusVisible: this._keyboard });
        };
        if (this.quiet) { open(); fanEl.classList.add("is-settled"); return; }
        this._later(open, 2);
        this._later(() => { if (fan.items === items) fanEl.classList.add("is-settled"); }, 480);
    }

    _closeFan({ refocus = false } = {}) {
        const fan = this.fan;
        if (!fan) return;
        this.fan = null;
        fan.parentBtn.setAttribute("aria-expanded", "false");
        fan.parentBtn.classList.remove("is-current");
        this.root.classList.remove("has-fan");
        if (refocus || fan.el.contains(document.activeElement)) fan.parentBtn.focus({ preventScroll: true, focusVisible: this._keyboard });
        fan.el.classList.remove("is-open", "is-settled");
        fan.el.classList.add("is-closing");
        this._find = "";
        this._hint();
        this._fit({ glide: true });
        setTimeout(() => fan.el.remove(), this.quiet ? 0 : FAN_CLOSE_MS);
    }

    /** Type a few letters in a long fan to find a seed; Enter runs the only match. */
    _applyFind() {
        const q = this._find.trim().toLowerCase();
        let shown = [];
        const fan = this.fan;
        if (fan?.pages > 1) {
            // A paged fan shows what was found from every page, or its page again once the search is cleared.
            const found = q ? fan.all.filter(c => c.label.toLowerCase().includes(q)).slice(0, PAGE + 2) : this._pageItems(fan);
            if (q && !found.length) return [];
            this._fillFan(fan, found);
            if (q) fan.buttons[0]?.focus({ preventScroll: true, focusVisible: true });
            return fan.buttons;
        }
        for (const b of this.fan?.buttons ?? []) {
            const hit = !q || b._rwItem.label.toLowerCase().includes(q);
            b.classList.toggle("is-hidden", !hit);
            b.tabIndex = hit ? 0 : -1;
            if (hit) shown.push(b);
        }
        this._hint();
        if (q && shown.length && !shown.includes(document.activeElement)) shown[0].focus({ preventScroll: true, focusVisible: true });
        return shown;
    }

    // ---- caption ---------------------------------------------------------------------

    _drawPips() {
        const p = this.pips;
        this.pipsEl.replaceChildren();
        this.pipsEl.hidden = !p?.max;
        this.subEl.textContent = this.subtitle ?? "";
        this.subEl.hidden = !this.subtitle;
        this.caption?.classList.toggle("is-empty", !p?.max && !this.subtitle && !this._find);
        if (!p?.max) return;
        this.pipsEl.append(el("span", "", { textContent: "Focus" }));
        for (let i = 1; i <= p.max; i++) this.pipsEl.append(el("img", i <= p.value ? "on" : "", { src: `${DECK_ART}${i <= p.value ? "flower-open" : "flower-bud"}.webp`, alt: "" }));
    }

    _hint() {
        if (!this.hintEl) return;
        const key = (k, what) => `<kbd>${k}</kbd>${what}`;
        this.root?.classList.toggle("is-finding", !!this._find);
        this.caption?.classList.toggle("is-empty", !this.pips?.max && !this.subtitle && !this._find);
        if (this._find) this.hintEl.innerHTML = `find: <b>${this._find.replace(/[<>&]/g, "")}</b> · ${key("Enter", "use")} · ${key("Esc", "clear")}`;
        else if (this.fan) this.hintEl.innerHTML = `${key("←→", "move")} · ${key("Enter", "use")} · ${key("Esc", "back")}${this.fan.all.length > 8 ? " · type to find" : ""}`;   // right-click backs out too
        else this.hintEl.innerHTML = `${key(`1–${this.items.length}`, "knot")} · ${this.hub ? key("0", "hub") + " · " : ""}${key("Esc", "close")}`;
        this.braid?.invalidate();
    }

    /** New words: for screen readers, and for the painting when they are about the lit knot or seed. */
    _say(title, sub = "", tone = "") {
        this._words = { title, sub, tone, at: performance.now() };
        this.braid?.invalidate();
        if (!this.words) return;
        const [a, b] = this.words.querySelectorAll(".rw-cap");
        const next = a.classList.contains("on") ? b : a;
        const cur = next === a ? b : a;
        const key = `${title}|${sub}|${tone}`;
        if (cur.dataset.key === key) return;
        next.dataset.key = key;
        next.replaceChildren(el("span", "t", { textContent: title }), ...(sub ? [el("span", `s${tone ? ` ${tone}` : ""}`, { textContent: ` ${sub}` })] : []));
        cur.classList.remove("on");
        next.classList.add("on");
    }

    _describe(btn) {
        const item = btn._rwItem;
        if (!item || btn.classList.contains("holding")) return;   // mid-hold, the words keep saying so
        const [note, tone] = this._note({ ...item, label: null });
        this._say(item.label, note, tone);
    }

    // ---- events ----------------------------------------------------------------------

    _on(target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        this._listeners.push([target, type, fn, opts]);
    }

    _later(fn, ms) {
        if (!ms) return fn();
        const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
        this._timers.add(t);
    }

    /** The buttons the arrow keys walk: the open fan's, or the knots'. */
    _level(btn) {
        if (this.fan?.buttons.includes(btn)) return this.fan.buttons.filter(b => !b.classList.contains("is-hidden"));
        return this.petals;
    }

    async _activate(e, btn) {
        const item = btn._rwItem;
        const kind = kindOf(item);
        if (btn.getAttribute("aria-disabled") === "true") {
            e.preventDefault(); e.stopPropagation();
            this.braid?.deny(btn);
            return this._say(item.label, item.why || item.tip || "Not available right now", "why");
        }
        if (kind === "hold" && !btn._rwHeld) {
            e.preventDefault(); e.stopPropagation();
            return this._say(item.label, "hold to confirm", "warn");
        }
        if (kind === "group") { e.preventDefault(); return this._openFan(btn); }
        if (kind === "page") {
            e.preventDefault(); e.stopPropagation();
            const fan = this.fan;
            if (!fan) return;
            fan.page = (fan.page + 1) % fan.pages;
            return this._fillFan(fan, this._pageItems(fan));
        }
        if (kind === "choice") {
            item.run?.(e, btn);
            this._chosen(btn, { hold: false });
            for (const b of this.fan?.buttons ?? []) {
                if ((b._rwItem.group ?? "") === (item.group ?? "") && kindOf(b._rwItem) === "choice") b.setAttribute("aria-pressed", String(b === btn));
            }
            const label = this.fan?.parent?.describe?.(item);
            if (label) this._say(label, "");
            // Let the choice be seen, then fold the fan back.
            return this._later(() => this._closeFan({ refocus: true }), this.quiet ? 0 : 380);
        }
        if (kind === "toggle") {
            this._chosen(btn, { hold: false });
            const out = await item.run?.(e, btn);
            if (!this.isOpen || !out) return;
            for (const b of this.fan?.buttons ?? []) {
                const st = out.seeds?.[b._rwItem.id];
                if (!st) continue;
                Object.assign(b._rwItem, st);
                if (st.pressed !== undefined) b.setAttribute("aria-pressed", String(!!st.pressed));
            }
            this.setStatus(out);
            if (btn.matches(":hover, :focus")) this._describe(btn);
            return;
        }
        item.run?.(e, btn);
        // Buttons bound by the deck's own handlers run after this. The chosen one answers first, then the wheel folds.
        this._chosen(btn);
        this._say(item.label, item.tip && !/hold/i.test(item.tip) ? item.tip : "");
        this._busy = true;
        setTimeout(() => this.close(), this.quiet ? 0 : CHOSEN_MS);
    }

    /** Show that this knot or seed was the one picked: she tugs its string (hold: the wheel folds after it). */
    _chosen(btn, { hold = true } = {}) {
        if (!this.root) return;
        this.braid?.chosen(btn, hold);
        if (!hold) return;
        btn.classList.add("is-chosen");
        this.root.classList.add("has-chosen");
    }

    /** One step back: clear a search, fold the fan, or close the wheel. */
    _back() {
        if (this._find) { this._find = ""; this._applyFind(); }
        else if (this.fan) this._closeFan({ refocus: true });
        else this.close();
    }

    /**
     * What lies in the direction of this screen point: a knot (between the token and REACH past the names), or with
     * a fan out, the seed nearest that direction once the point is past the knots. null on the token or far away.
     * any: also say yes for the token itself (for right-click).
     */
    _aim(x, y, { any = false } = {}) {
        const c = this._centre;
        if (!c || !this.petals.length) return null;
        const g = this._geom();
        const dx = (x - c.x) / c.scale, dy = (y - c.y) / c.scale, d = Math.hypot(dx, dy);
        const ang = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
        const fan = this.fan;
        const outer = g.R + LABEL;
        if (d < g.tok) return any ? this.hubBtn : null;
        if (fan?.points && d > (g.R + g.R2) / 2) {
            if (d > fan.radius + 110) return null;
            let best = null, bestTurn = Infinity;
            fan.points.forEach((p, i) => {
                const b = fan.buttons[i];
                if (b.classList.contains("is-hidden")) return;
                const t = Math.abs(turn(ang, p.a));
                if (t < bestTurn) { bestTurn = t; best = b; }
            });
            // Within the fan's own span (and a little either side) only; elsewhere the knots still answer.
            const tol = Math.max(8, (fan.step ?? 30) * .55);
            if (best && bestTurn <= tol) return best;
            if (d > outer + REACH) return null;
        } else if (d > outer + REACH) return null;
        const i = Math.round(ang / this.span) % this.petals.length;
        return this.petals[i];
    }

    _bindEvents() {
        const root = this.root;
        const button = (e) => e.target?.closest?.(".rw-petal, .rw-seed, .rw-hub");
        const wake = () => { if (this._idle) { this._idle = false; this.braid?.invalidate(); } };

        // Capture, so the deck's own handlers on a seed still run after this, and never on a blocked one.
        this._on(root, "click", (e) => {
            const btn = button(e);
            if (!btn || !root.contains(btn) || this.closing) return;
            if (this._busy) { e.preventDefault(); e.stopPropagation(); return; }   // one thing was just chosen; the wheel is folding
            wake();
            this._activate(e, btn);
        }, true);

        // Words follow the pointer or the keyboard.
        const describe = (e) => {
            const btn = button(e);
            if (!btn) return;
            // The pointer takes the focus along, so only one knot is ever lit.
            if (e.type === "pointerover") {
                wake();
                if (e.pointerType === "mouse" && document.activeElement !== btn && root.contains(document.activeElement)) btn.focus({ preventScroll: true, focusVisible: false });
            }
            this._hovering = true;
            this._describe(btn);
        };
        const restore = (e) => {
            if (button({ target: e.relatedTarget }) && root.contains(e.relatedTarget)) return;
            this._hovering = false;
            if (this.fan) this._say(this.fan.parent.label, this.fan.parent.tip ?? "");
            else this._say(this.title, this.subtitle);
        };
        this._on(root, "pointerover", describe);
        this._on(root, "focusin", describe);
        this._on(root, "pointerout", restore);
        this._on(root, "focusout", restore);
        this._on(root, "pointerdown", () => { this._keyboard = false; wake(); }, true);

        this._on(root, "keydown", (e) => {
            const btn = button(e);
            if (!btn) return;
            this._keyboard = true;
            const level = this._level(btn);
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (step && level.length) {
                e.preventDefault(); e.stopPropagation();
                const i = level.indexOf(btn);
                return level[(i + step + level.length) % level.length].focus({ preventScroll: true });
            }
            if (e.key === "Home" || e.key === "End") {
                e.preventDefault(); e.stopPropagation();
                return level[e.key === "Home" ? 0 : level.length - 1]?.focus({ preventScroll: true });
            }
        });

        // Keys that work wherever the focus is: digits pick a knot (or a seed of the open fan), 0 the hub,
        // letters search a fan, Escape steps back. Captured so nothing else also acts on them.
        this._on(window, "keydown", (e) => {
            if (this.closing || e.ctrlKey || e.metaKey || e.altKey) return;
            const typing = e.target?.closest?.("input, textarea, select, [contenteditable='true']");
            if (typing && !root.contains(typing)) return;
            const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
            this._keyboard = true;
            if (e.key !== "Shift") wake();
            if (e.key === "Escape") { eat(); return this._back(); }
            if (this.fan && this._find && e.key === "Backspace") { eat(); this._find = this._find.slice(0, -1); this._applyFind(); return; }
            if (this.fan && this._find && e.key === "Enter") {
                eat();
                const shown = this._applyFind().filter(b => b.getAttribute("aria-disabled") !== "true");
                if (shown.length === 1 && kindOf(shown[0]._rwItem) !== "hold") shown[0].click();
                return;
            }
            if (/^[0-9]$/.test(e.key) && !e.shiftKey) {
                const n = Number(e.key);
                const list = this.fan ? this.fan.buttons.filter(b => !b.classList.contains("is-hidden")) : this.petals;
                const btn = n === 0 ? (this.fan ? list[9] : this.hubBtn) : list[n - 1];
                if (!btn) return;
                eat();
                btn.focus({ preventScroll: true, focusVisible: true });
                if (kindOf(btn._rwItem) !== "hold") btn.click();
                return;
            }
            if (this.fan && this.fan.all.length > 8 && /^[a-z ]$/i.test(e.key) && !(e.key === " " && !this._find)) {
                eat();
                this._find += e.key.toLowerCase();
                if (!this._applyFind().length) { this._find = this._find.slice(0, -1); if (!(this.fan.pages > 1)) this._applyFind(); }
            }
        }, true);

        // Direction picks: the pointer anywhere in a knot's direction, past the token and out beyond its name,
        // lights that knot (or, with a fan out, the seed nearest its direction on the outer ring).
        this._on(window, "pointermove", (e) => {
            if (e.pointerType !== "mouse" || !this.isOpen || this._busy) return;
            const pick = this._aim(e.clientX, e.clientY);
            if (pick && pick !== document.activeElement && !root.contains(e.target?.closest?.(".rw-petal, .rw-seed, .rw-hub"))) {
                wake();
                pick.focus({ preventScroll: true, focusVisible: false });
                // Said here too, not only on focus: a window without focus sends no focus events.
                this._hovering = true;
                this._describe(pick);
            } else if (pick) wake();
        }, { passive: true });

        // A press: right button backs out a step; a left press in a lit direction (off the buttons) picks it;
        // anywhere else closes the wheel (and still does whatever it does there).
        let aimed = null;
        this._on(window, "contextmenu", (e) => { if (this.isOpen && (root.contains(e.target) || this._aim(e.clientX, e.clientY, { any: true }))) e.preventDefault(); }, true);
        this._on(window, "pointerdown", (e) => {
            if (this.closing) return;
            if (e.button === 2) {
                if (!root.contains(e.target) && !this._aim(e.clientX, e.clientY, { any: true })) return this.close();
                e.preventDefault(); e.stopPropagation();
                return this._back();
            }
            if (root.contains(e.target)) return;
            const pick = e.button === 0 && this._aim(e.clientX, e.clientY);
            if (pick) { e.preventDefault(); e.stopPropagation(); aimed = pick; return; }
            this.close();
        }, true);
        this._on(window, "pointerup", (e) => {
            if (!aimed) return;
            const pick = aimed;
            aimed = null;
            e.preventDefault(); e.stopPropagation();
            if (pick.isConnected && this.isOpen) { pick.focus({ preventScroll: true, focusVisible: false }); pick.click(); }
        }, true);
        this._on(window, "click", (e) => { if (!root.contains(e.target) && this._aim(e.clientX, e.clientY)) { e.preventDefault(); e.stopPropagation(); } }, true);
        this._on(window, "resize", () => this._fit());
    }
}
