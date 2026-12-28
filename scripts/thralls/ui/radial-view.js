// Elouise's command wheel: one ring, two natures. On the first ring her own actions hang on the left and Nova's on the right, each always
// in the same place; under the wheel one panel says in plain words what is pointed at, what it costs and why it can't be used, with the
// things that are only switched or watched (Focus, attack penalty, Nova's health and actions) and visible Back, Settings, Hub and Close.
//
// How she moves through it:
//   * One flick picks: the pointer anywhere in a knot's direction, or on its name, lights it; a click takes it.
//   * A group does not open a second ring. The same ring turns into the group's, in the same place, and the group's first knot hangs where
//     the pointer already is (so clicking twice in one spot takes it).
//   * Back is the token itself, the panel's button, a right-click anywhere, Escape, Backspace or the mouse's back button.
//   * The mouse wheel walks round the ring. The number row picks, letters find (in a long group).
//   * Held: keep the wheel's key down, nudge the pointer from wherever it is, let go: that knot is taken. A pause on
//     a group opens it, so one hold can reach anything.
//
// This file is the wheel's behaviour, buttons and layout and knows nothing about Foundry; radial-ring.js paints it on one canvas;
// radial-menu.js builds the items from the Command Deck and from Nova, and keeps the wheel on the token. Every knot is a real button (its
// name is its face), for keys, focus, screen readers and the deck's own click handlers; the pointer is read by direction and handed to them.
// "Quiet" (and the system's reduce-motion) turns every motion off: the wheel is simply there.
//
// An item: { id, label, emblem?, text?, img?, color?, tip?, tone?: "gold"|"lav"|"rose", cls?, data?, dim?, disabled?,
//            why?, pressed?, group?, recent?, count?, bearing?, target?,
//            kind?: "action"|"group"|"choice"|"toggle"|"hold", children?, run?(event, button) }
//   side    "her" or "nova": which half of the first ring it hangs in, and whose ring its group opens (all of the first ring has one, or none)
//   emblem  name of a painted emblem in assets/ui/radial/ (em-<name>.webp); orb: one of Nova's (orb-<name>.webp), frame and all
//   acts    how many actions it takes, shown as diamonds; meta: its range and the like; desc: what it does; art: a wide picture for the panel
//   why     the reason a disabled or dimmed item can't be used now (shown with its name)
//   group   knots of one ring with the same group sit together, a gap between groups
//   count   a number written after the name
//   bearing where the thing is from her token (degrees clockwise from up): the knots then hang in those directions
//   target  () => { x, y, r } on screen: while the knot is lit a thread runs to it
//   toggle  runs and stays; choice too, exclusive within its group; hold must be held to confirm.
//           run may return { items: { id: { pressed, tip, count } }, controls: { id: {...} } } to refresh what is shown.
// A control: { id, label, pips: { value, max }, run(i) } (Focus flowers) or { id, label, options: [{ id, text, label, tip?, color?, pressed, run }] }
//   or { id, label, hp: { value, max }, left: actions left or null, words } (someone's health and actions, only shown)

import { holdToConfirm } from "./deck-motion.js";
import { Ring, TOK, RING, WIDE, SERIF, textW, pictureOf } from "./radial-ring.js";

const DECK_ART = new URL("../../../assets/deck/", import.meta.url).href;

const CHOSEN_MS = 150;               // how long a chosen knot shows it was chosen before the wheel folds
const LEAVE_MS = 150;                // names of the ring she left fade this long
const LOCK_MS = 170;                 // a bounced click must not also take something on the ring that just came
const REACH = 60;                    // past the names, the pointer still picks the knot in its direction this far out
const MOST = 16;                     // knots on one ring; a longer group turns pages
const SLOTS = 6;                     // a short group keeps this spacing instead of spreading round the ring
const MARGIN = 10;                   // kept clear at the screen's edges
const HELD_MS = 340;                 // the key held at least this long: letting go takes what is lit
const FLICK = 30;                    // how far a held flick must go to mean a direction
const DWELL_MS = 330;                // held, a pause on a group opens it
const KEYS = "1234567890-=";         // the number row, one key a knot
const SPREAD = 26.4;                 // the first ring: the angle from one knot to the next in a half
const ICONS = {                      // the panel's own small signs
    back: '<path d="M10 3 5 8l5 5M5.5 8H14"/>', close: '<path d="m4 4 8 8m0-8-8 8"/>',
    settings: '<circle cx="8" cy="8" r="2.3"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4"/>',
    hub: '<path d="M8 4c-1.4-1-3.2-1.3-5.5-1.2v9.4C4.800 12.100 6.600 12.400 8 13.400c1.400-1 3.200-1.300 5.500-1.200V2.800C11.200 2.700 9.400 3 8 4Zm0 0v9.400"/>'
};
const icon = (name) => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[name]}</svg>`;
const acts = (n) => "<i></i>".repeat(n);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = (deg) => deg * Math.PI / 180;
const mod = (a, m) => ((a % m) + m) % m;
const el = (tag, cls, attrs = {}) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, attrs);
const kindOf = (item) => item.kind ?? (item.children ? "group" : "action");
const isOff = (btn) => btn.getAttribute("aria-disabled") === "true";
/** The smallest turn from a to b, in degrees (-180..180). */
const turn = (a, b) => ((b - a) % 360 + 540) % 360 - 180;
const angleOf = (dx, dy) => mod(Math.atan2(dx, -dy) * 180 / Math.PI, 360);
const nameFont = (dense) => `600 ${dense ? 12.5 : 13.5}px ${SERIF}`;
const TRACK = { false: 1, true: .7 };

export class RadialWheel {
    /**
     * @param {object} o
     * @param {string} o.title        whose wheel it is (under the token)
     * @param {string} [o.subtitle]   a line under the wheel
     * @param {object[]} o.items      the first ring's knots
     * @param {object[]} [o.controls] switches under the wheel (see above)
     * @param {{label: string, tip?: string, run: Function}} [o.hub]  what clicking the token does on the first ring
     * @param {{img?: string, hp?: number, hpMax?: number}} [o.subject]  HP round the token; img when the wheel has slid off it
     * @param {{codes: string[], at?: {x: number, y: number}, plain?: boolean}} [o.held]  the key still held down since it opened the wheel; plain: bound without a modifier
     * @param {"her"|"nova"} [o.side]  whose ring it is, when its knots don't say
     * @param {boolean} [o.novaAway]  Nova isn't here: her half of the first ring sleeps
     * @param {object} [o.settings]   a group the panel's Settings button opens
     * @param {boolean} [o.quiet]     no motion at all
     * @param {(levelEl: HTMLElement) => void} [o.onLevelRender]  called with each ring's element as it is made
     * @param {() => void} [o.onClose]  called once the wheel has gone
     */
    constructor({ title = "", subtitle = "", items = [], controls = [], hub = null, subject = null, held = null, side = "her", novaAway = false, settings = null, quiet = false, onLevelRender = null, onClose = null } = {}) {
        // Quiet, or the system asking for less motion: everything is simply there, and nothing waits on an animation.
        quiet = quiet || !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        Object.assign(this, { title, subtitle, items, controls: controls.filter(Boolean), hub, subject, side, novaAway, settings, quiet, onLevelRender, onClose });
        this.root = null;
        this.level = null;       // the ring that is showing: { title, all, items, buttons, el, base, parent, lay, dir, ... }
        this.lit = null;         // the lit button: a knot's, or the hub's
        this.closing = null;     // promise while folding away
        this.target = { x: 0, y: 0, tr: 40, detached: false };
        this.held = held ? { codes: held.codes, at: held.at ?? null, t0: performance.now(), inside: false, flicked: false } : null;
        this._pointer = held?.at ?? null;
        this._own = held?.plain ? held.codes : [];   // that key closes the wheel, so it is not a letter to find by
        this._listeners = [];
        this._timers = new Set();
        this._prevFocus = null;
        this._find = "";
        this._lock = 0;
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
        this.thread = el("div", "rw-thread");
        this.catcher = el("div", "rw-catch");       // takes the pointer over the ring, so the map under it doesn't
        this.host = el("div", "rw-levels");
        shift.append(this.catcher, this.tether, this.thread, this.host);

        // The hub: the token itself. On the first ring it opens the Command Hub; in a group it is the way back.
        const hub = this.hubBtn = el("button", "rw-hub", { type: "button" });
                const sub = this.subject ?? {};
        if (sub.img) hub.append(el("img", "rw-hub-face", { src: sub.img, alt: "", draggable: false }));   // seen only when the wheel slid off her token
        const words = this.words = el("span", "rw-words");
        words.setAttribute("aria-live", "polite");
        hub.append(words);
        shift.append(hub);

        this._buildCaption();
        parent.append(root);
        this.paint = new Ring(this);
        this._enter({ title: this.title, all: this.items, base: 0, parent: null, side: this.items.length && this.items.every(i => i.side) ? "both" : this.side }, { focus: null });
        this.paint.open();
        this._bindEvents();

        this._later(() => {
            void root.offsetWidth;
            root.classList.add("is-open");
            if (focus) this.level.buttons[0]?.focus({ preventScroll: true, focusVisible: false });
        }, this.quiet ? 0 : 2);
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

    /** Fold everything back in, then remove it. Resolves once it's gone. */
    close() {
        if (!this.root) return Promise.resolve();
        if (this.closing) return this.closing;
        for (const [target, type, fn, opts] of this._listeners) target.removeEventListener(type, fn, opts);
        this._listeners = [];
        for (const t of this._timers) clearTimeout(t);
        this._timers.clear();
        this.held = null;

        const root = this.root;
        if (root.contains(document.activeElement)) {
            if (this._prevFocus?.isConnected && this._prevFocus !== document.body) this._prevFocus.focus?.({ preventScroll: true });
            else document.activeElement.blur?.();
        }
        root.classList.add("is-closing");
        root.classList.remove("is-open");
        // She reels the knots in; the painting says how long that takes.
        const wait = this.quiet ? 0 : (this.paint?.close() ?? 0) + 20;
        this.closing = new Promise(resolve => setTimeout(() => {
            this.paint?.destroy();
            this.paint = null;
            root.remove();
            this.root = this.level = this.lit = null;
            this.onClose?.();
            resolve();
        }, wait));
        return this.closing;
    }

    /** Something changed while the wheel is open: new tips, pressed states and counts by item id, new control values. */
    refresh({ items, controls, subtitle } = {}) {
        const walk = (list) => {
            for (const item of list ?? []) {
                if (items?.[item.id]) Object.assign(item, items[item.id]);
                walk(item.children);
            }
        };
        if (items) {
            walk(this.items);
            this.level?.buttons.forEach((b, i) => { if (items[this.level.items[i].id]) this._face(b, this.level.items[i]); });
        }
        if (controls) for (const c of this.controls) if (controls[c.id]) Object.assign(c, controls[c.id]);
        if (subtitle !== undefined) this.subtitle = subtitle;
        this._drawControls();
        this.paint?.invalidate();
    }

    // ---- a ring ----------------------------------------------------------------

    /** Show this ring in place of the one before. dir: 1 into a group, -1 back out, 0 the same one with other knots. */
    _enter(level, { dir = 0, focus = "first" } = {}) {
        const old = this.level;
        if (old) {
            const gone = old.el;
            gone.classList.remove("is-open");
            gone.inert = true;
            setTimeout(() => gone.remove(), this.quiet ? 0 : LEAVE_MS);
        }
        level.page ??= 0;
        level.pages = level.all.length > MOST ? Math.ceil(level.all.length / (MOST - 1)) : 1;
        level.items = level.found ?? this._pageItems(level);
        level.dir = dir;
        level.lay = null;
        this.level = level;
        this.lit = null;
        this._lock = performance.now() + (dir ? LOCK_MS : 0);
        this._dwell(null);

        const box = level.el = el("div", "rw-level", { role: "group" });
        box.setAttribute("aria-label", level.title);
        box.classList.toggle("is-nova", level.side === "nova");
        level.buttons = level.items.map((item, i) => this._buildKnot(item, i));
        box.append(...level.buttons);
        this.host.append(box);
        this.root.classList.toggle("in-group", !!level.parent);
        const back = !!level.parent;
        this.hubBtn._rwItem = back ? { id: "back", kind: "back", label: "Back", tip: `to ${level.parent.title}` } : { id: "hub", kind: "action", label: this.title, ...this.hub };
        this.hubBtn.setAttribute("aria-label", back ? `Back to ${level.parent.title}` : [this.hub?.label, this.hub?.tip].filter(Boolean).join(": "));
        this._applyGeom();
        this.onLevelRender?.(box);
        this._chipWords(null);
        this._say(level.title, back ? "" : this.subtitle);
        const show = () => { void box.offsetWidth; box.classList.add("is-open"); };
        if (this.quiet || !old) show(); else this._later(show, 40);
        this.paint?.invalidate();

        // What is lit now: with the keys, the first (or the group she came back from); else what the pointer is on.
        if (focus !== null) {
            const btn = typeof focus === "number" ? level.buttons[focus] : level.buttons[0];
            if (this._keys) this._light(btn, { shown: true });
            else {
                btn?.focus({ preventScroll: true, focusVisible: false });
                if (this.held && !this.held.inside) this.held.at = this._pointer;   // the next flick starts from here
                else if (this._pointer) this._light(this._aim(this._pointer.x, this._pointer.y));
            }
        }
    }

    /** The knots of the page a very long group is turned to, with a last knot that turns to the next. */
    _pageItems(level) {
        if (level.pages < 2) return level.all;
        const per = MOST - 1, from = level.page * per, next = (level.page + 1) % level.pages;
        return [...level.all.slice(from, from + per), {
            id: "__more", kind: "page", text: "···", label: next ? `${level.all.length - from - per} more` : "First ones",
            tip: `page ${level.page + 1} of ${level.pages} · or type a name`
        }];
    }

    _openGroup(btn) {
        const item = btn._rwItem, level = this.level, i = level.buttons.indexOf(btn);
        this._find = "";
        this._enter({ title: item.label, all: item.children ?? [], base: level.lay.angles[i] ?? 0, parent: level, from: i, item, side: item.side ?? (level.side === "both" ? "her" : level.side) }, { dir: 1 });
    }

    /** The panel's Settings: a group that hangs on no knot. */
    _openSettings() {
        if (!this.settings || this.level.item === this.settings) return;
        let root = this.level; while (root.parent) root = root.parent;
        this._find = "";
        this._enter({ title: this.settings.label, all: this.settings.children, base: 0, parent: root, from: null, item: this.settings, side: "her" }, { dir: 1, focus: this._keys ? "first" : null });
    }

    /** One step back: clear a search, return to the ring before, or close the wheel. */
    _back() {
        const level = this.level;
        if (this._find) { this._find = ""; this._applyFind(); }
        else if (level?.parent) this._enter({ ...level.parent, found: null }, { dir: -1, focus: level.from ?? (this._keys ? 0 : null) });
        else this.close();
    }

    _buildKnot(item, i) {
        const kind = kindOf(item);
        const btn = el("button", `rw-knot kind-${kind} tone-${item.tone ?? "gold"}`, { type: "button" });
        if (item.cls) btn.classList.add(...item.cls.split(" "));
        for (const [k, v] of Object.entries(item.data ?? {})) btn.dataset[k] = v;
        btn._rwItem = item;
        if (item.side === "nova") btn.classList.add("of-nova");
        btn.style.setProperty("--i", i);
        if (KEYS[i]) btn.setAttribute("aria-keyshortcuts", KEYS[i]);
        const name = el("span", "rw-name");
        if (KEYS[i]) name.append(el("kbd", "rw-num", { textContent: KEYS[i] }));
        name.append(el("span", "rw-t", { textContent: item.label }), el("span", "rw-acts", { innerHTML: acts(item.acts ?? 0) }), el("span", "rw-count"), el("span", "rw-on", { textContent: "on" }));
        if (kind === "group") name.append(el("span", "rw-open", { textContent: "›" }));
        btn.append(name, el("span", "rw-tip"));
        if (kind === "group") btn.setAttribute("aria-haspopup", "true");
        this._face(btn, item);
        if (kind === "hold") {
            holdToConfirm(btn, () => {
                if (!this.isOpen) return;
                btn._rwHeld = true;
                btn.click();
                btn._rwHeld = false;
            });
        }
        return btn;
    }

    /** What a knot's button says and shows right now. */
    _face(btn, item) {
        const [note, tone] = this._note(item);
        btn.classList.toggle("is-dim", !!(item.dim || item.disabled));
        btn.setAttribute("aria-label", [item.label, item.acts ? `${item.acts} action${item.acts > 1 ? "s" : ""}` : "", item.meta, note, item.disabled ? "" : item.desc].filter(Boolean).join(". "));
        if (item.disabled) btn.setAttribute("aria-disabled", "true"); else btn.removeAttribute("aria-disabled");
        if (item.pressed !== undefined) btn.setAttribute("aria-pressed", String(!!item.pressed));
        btn.querySelector(".rw-count").textContent = item.count ? String(item.count) : "";
        const tip = btn.querySelector(".rw-tip");
        tip.textContent = note;
        tip.className = `rw-tip${tone ? ` ${tone}` : ""}`;
    }

    /** What a knot says with its name when lit: its tip, why it can't be used, or how to hold it. [text, tone] */
    _note(item) {
        if (item.disabled) return [item.why || item.tip || "Not available right now", "why"];
        if (item.dim && item.why) return [item.why, "warn"];
        if (kindOf(item) === "hold") return [item.tip && !/hold/i.test(item.tip) ? `${item.tip} · hold to confirm` : (item.tip || "hold to confirm"), ""];
        return [item.tip || "", ""];
    }

    // ---- geometry --------------------------------------------------------------

    /** The token's (the hub's) radius and the ring's, in the wheel's own pixels. Drawn smaller than the token asks for, the token takes more of the wheel. */
    _geom() {
        const tok = clamp((this.target.detached ? TOK : this.target.tr) / (this._shrink || 1), 24, 200);
        return { tok, R: Math.max(RING, tok + 66) };
    }

    /**
     * Where the knots of a ring hang and where their names stand: { angles, step, slots, filled, R, size, dense, names, out }.
     * Clockwise from `base`, evenly; groups a gap apart; things with a bearing in their own directions. The names stand level
     * in the ring's round, pushed apart where they would touch.
     */
    _layout(items, base) {
        const g = this._geom(), n = items.length;
        let slot = [], used = 0;
        const parts = new Set(items.map(i => i.group ?? "")).size;
        items.forEach((item, i) => {
            if (i && parts > 1 && (item.group ?? "") !== (items[i - 1].group ?? "")) used++;
            slot.push(used++);
        });
        if (parts > 1) used++;
        const placed = n && items.every(i => Number.isFinite(i.bearing));
        let slots = Math.max(placed ? 12 : SLOTS, used);   // things on the map: finer places, so each hangs truly in its direction
        if (slots > 8 && slots % 2) slots++;             // past eight knots the strands cross once a knot, so they need an even number to meet
        const step = 360 / slots;
        if (placed) { slot = this._byBearing(items.map(i => i.bearing), slots); base = 0; }
        let angles = slot.map(s => mod(base + s * step, 360));
        // The first ring: her half on the left, Nova's on the right, each from the top down.
        const split = n && items.every(i => i.side);
        if (split) {
            const all = { her: items.filter(i => i.side === "her"), nova: items.filter(i => i.side === "nova") };
            angles = items.map(i => { const k = all[i.side].indexOf(i) - (all[i.side].length - 1) / 2; return i.side === "her" ? 270 - k * SPREAD : 90 + k * SPREAD; });
            slot = angles.slice(); slots = 12;       // walked clockwise
        }
        const R = split ? Math.max(WIDE, g.tok + 88) : g.R + clamp((slots - 10) * 4, 0, 24);
        const size = split ? 48 : clamp(2 * Math.PI * R / slots * .62, 34, 52), dense = !split && used > 10;
        const ro = R + size * .5 + 16, high = dense ? 23 : 29;
        const names = items.map((item, i) => {
            const a = rad(angles[i]), sx = Math.sin(a), y = -Math.cos(a) * ro;
            const text = String(item.label).toUpperCase() + (item.count ? ` ${item.count}` : "") + (item.pressed ? "  ON" : "") + (kindOf(item) === "group" ? " ›" : "");
            const w = textW(text, nameFont(dense), TRACK[dense]) + 22 + (item.acts ?? 0) * 10 + (kindOf(item) === "group" ? 5 : 0);
            // straight above or below the ring a name stands in the middle; else it runs outward from its side
            const side = split ? (item.side === "her" ? -1 : 1) : slots <= 8 && Math.abs(sx) < .05 ? 0 : Math.abs(sx) < .02 ? (y < 0 ? 1 : -1) : Math.sign(sx);
            return { side, y, want: y, w, x: 0, h: high };
        });
        for (const side of [1, -1]) {
            const row = names.filter(q => q.side === side).sort((a, b) => a.y - b.y);
            // push apart from the middle outwards, a few rounds until nothing touches
            for (let k = 0; k < 40; k++) {
                let moved = false;
                for (let i = 1; i < row.length; i++) {
                    const gap = row[i].y - row[i - 1].y;
                    if (gap >= high - .1) continue;
                    const d = (high - gap) / 2;
                    row[i - 1].y -= d; row[i].y += d;
                    moved = true;
                }
                if (!moved) break;
            }
        }
        const out = { l: R + 44, r: R + 44, t: R + 44, b: R + 44 };
        for (const q of names) {
            if (q.side) q.x = q.side * (Math.sqrt(Math.max(0, ro * ro - q.y * q.y)) + 7);
            else q.y += Math.sign(q.y) * 3;
            q.box = [q.side > 0 ? q.x - 5 : q.side < 0 ? q.x - q.w : -q.w / 2, q.y - high / 2, 0, q.y + high / 2];
            q.box[2] = q.box[0] + q.w + 5;
            out.l = Math.max(out.l, -q.box[0]); out.r = Math.max(out.r, q.box[2]);
            out.t = Math.max(out.t, -q.box[1] + (q.side ? 0 : 16)); out.b = Math.max(out.b, q.box[3] + (q.side ? 0 : 16));
        }
        return { angles, step: split ? SPREAD : step, slots, base, slot, R, ro, size, dense, names, out };
    }

    /** Give each thing the free place nearest its direction, keeping their order round the ring. */
    _byBearing(bearings, slots) {
        const n = bearings.length, step = 360 / slots;
        const order = bearings.map((b, i) => i).sort((a, b) => mod(bearings[a], 360) - mod(bearings[b], 360));
        let best = null;
        for (let r = 0; r < n; r++) {
            const place = [], first = Math.round(mod(bearings[order[r]], 360) / step);
            let cost = 0, last = first - 1;
            for (let k = 0; k < n; k++) {
                const b = bearings[order[(r + k) % n]], from = first + mod(b - first * step, 360) / step;
                last = Math.max(last + 1, Math.min(Math.round(from), first + slots - (n - k)));
                place[order[(r + k) % n]] = last;
                cost += Math.abs(turn(last * step, b)) ** 2;
            }
            if (last - first < slots && (!best || cost < best.cost)) best = { place, cost };
        }
        return best.place;
    }

    /** How far the wheel reaches with any of its rings showing, so it stays in one place whichever is open. */
    _reachOf() {
        const key = this._geom().tok.toFixed(1);
        if (this._most?.key === key) return this._most.ext;
        const ext = { l: 0, r: 0, t: 0, b: 0 }, root = this._layout(this.items, 0);
        const grow = (o) => { for (const k in ext) ext[k] = Math.max(ext[k], o[k]); };
        grow(root.out);
        this.items.forEach((item, i) => { if (item.children?.length) grow(this._layout(item.children.slice(0, MOST), root.angles[i]).out); });
        if (this.settings) grow(this._layout(this.settings.children.slice(0, MOST), 0).out);
        this._most = { key, ext };
        return ext;
    }

    _applyGeom() {
        const g = this._geom(), level = this.level;
        if (!level || !this.root) return;
        const key = `${g.tok.toFixed(1)}`;
        this.root.style.setProperty("--hole", `${g.tok.toFixed(1)}px`);
        if (level.lay?.key === key) return;
        const lay = level.lay = this._layout(level.items, level.base);
        lay.key = key;
        level.el.classList.toggle("is-dense", lay.dense);
        this.root.style.setProperty("--reach", `${(lay.ro + REACH).toFixed(0)}px`);
        level.buttons.forEach((btn, i) => {
            const q = lay.names[i];
            btn.classList.remove("side-r", "side-l", "side-t", "side-b");
            btn.classList.add(q.side > 0 ? "side-r" : q.side < 0 ? "side-l" : q.y < 0 ? "side-t" : "side-b");
            btn.style.setProperty("--x", `${q.x.toFixed(1)}px`);
            btn.style.setProperty("--y", `${q.y.toFixed(1)}px`);
            btn.style.setProperty("--row", `${q.h}px`);
            const way = Math.abs(turn(level.dir ? level.base : 0, lay.angles[i])) / 180;
            btn.style.setProperty("--when", (level.dir ? 60 + 280 * way : 110 + 520 * way).toFixed(0));
        });
        this._thread();
    }

    /** Keep the whole wheel on screen: slide it off the token if it must (a thread then ties it to her), shrink it if it can't fit. */
    _fit(pass = 0) {
        if (!this.root) return;
        const vw = window.innerWidth, vh = window.innerHeight;
        const ext = this._reachOf();
        const capH = (this.caption.offsetHeight || 24) + 10, capW = (this.caption.offsetWidth || 120) / 2 + 4;
        const full = this._full();
        // The caption sits under the wheel, or over it when another token is under there and none is above, or when only above has room.
        const covers = (dy) => (this.target.avoid ?? []).some(o => Math.abs(o.x - this.target.x) < capW + o.r && Math.abs(o.y - (this.target.y + dy)) < capH / 2 + o.r);
        const low = this.target.y + (ext.b + capH) * full > vh - MARGIN, high = this.target.y - (ext.t + capH) * full < MARGIN;
        const above = !this.target.detached && !high && (low || (covers(ext.b + 6 + capH / 2) && !covers(-(ext.t + 6 + capH / 2))));
        this.root.style.setProperty("--cap-y", `${Math.round(above ? -(ext.t + capH - 6) : ext.b + 6)}px`);
        const need = { l: Math.max(ext.l, capW), r: Math.max(ext.r, capW), t: ext.t + (above ? capH : 0), b: ext.b + (above ? 0 : capH) };
        let scale = clamp(Math.min((vw - 2 * MARGIN) / (need.l + need.r), (vh - 2 * MARGIN) / (need.t + need.b)), .5, full);

        let { x, y } = this.target;
        const off = this.target.detached || x < 0 || y < 0 || x > vw || y > vh;
        let cx, cy;
        // Drawn smaller, the ring would close in on the token: the token takes more of the wheel, so measure again.
        const again = () => {
            if (pass >= 8 || Math.abs((this._shrink || 1) - scale) <= .008) return false;
            this._shrink = scale;
            this._applyGeom();
            this._fit(pass + 1);
            return true;
        };
        // A little short of room: stay on the token and draw the wheel a little smaller.
        const inPlace = off ? 0 : Math.min((x - MARGIN) / need.l, (vw - MARGIN - x) / need.r, (y - MARGIN) / need.t, (vh - MARGIN - y) / need.b);
        if (inPlace >= .86 * full) {
            scale = Math.min(full, inPlace); cx = x; cy = y;
            if (again()) return;
        } else {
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
                // It would still lie over her. Rather stay on her, drawn smaller with the token taking more of it, while the
                // names can still be read; only a token near the screen's edge sends the wheel fully clear of it.
                if (inPlace >= Math.max(.62 * full, .7)) {
                    scale = Math.min(full, inPlace); cx = x; cy = y;
                    if (again()) return;
                } else if (d0 > 6) {
                    const fits = (lo, hi, size) => MARGIN + lo * scale <= size - MARGIN - hi * scale;
                    if (fits(need.l, need.r, vw)) cx = clamp(x + dx0 / d0 * clear, MARGIN + need.l * scale, vw - MARGIN - need.r * scale);
                    if (fits(need.t, need.b, vh)) cy = clamp(y + dy0 / d0 * clear, MARGIN + need.t * scale, vh - MARGIN - need.b * scale);
                }
            }
        }

        this.shift.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        this._centre = { x: cx, y: cy, scale };

        // Off the token: the heart shows her face, and a gold thread runs back to her.
        const dx = (this.target.x - cx) / scale, dy = (this.target.y - cy) / scale, dist = Math.hypot(dx, dy);
        this.root.classList.toggle("is-adrift", this.target.detached || dist > 6);
        this.root.classList.toggle("is-tethered", !this.target.detached && dist > 6);
        this.tether.style.setProperty("--len", `${dist.toFixed(1)}px`);
        this.tether.style.setProperty("--rot", `${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2)}deg`);
        this._thread();
        this.paint?.invalidate();
    }

    /** While a knot that stands for something on the map is lit, her thread runs from it to that thing. */
    _thread() {
        const level = this.level, i = this.lit ? level?.buttons.indexOf(this.lit) ?? -1 : -1;
        const at = i >= 0 ? level.items[i].target?.() : null, c = this._centre;
        this.root.classList.toggle("has-thread", !!(at && c));
        if (!at || !c) return;
        const a = rad(level.lay.angles[i]), r = level.lay.R + level.lay.size * .55;
        const x0 = Math.sin(a) * r, y0 = -Math.cos(a) * r, x1 = (at.x - c.x) / c.scale, y1 = (at.y - c.y) / c.scale, tr = at.r / c.scale;
        const s = this.thread.style;
        s.setProperty("--x0", `${x0.toFixed(1)}px`); s.setProperty("--y0", `${y0.toFixed(1)}px`);
        s.setProperty("--len", `${Math.max(0, Math.hypot(x1 - x0, y1 - y0) - tr).toFixed(1)}px`);
        s.setProperty("--rot", `${(Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI).toFixed(2)}deg`);
        s.setProperty("--tr", `${tr.toFixed(1)}px`);
    }

    // ---- under the wheel ----------------------------------------------------------

    _buildCaption() {
        const cap = this.caption = el("div", "rw-caption");
        const tool = (id, label, words) => { const b = el("button", "rw-tool", { type: "button", innerHTML: icon(id) }); b.dataset.tool = id; b.dataset.words = words; b.dataset.name = label; b.setAttribute("aria-label", label); return b; };
        const bar = el("div", "rw-bar");
        this.backBtn = tool("back", "Back", "One step back. A right-click anywhere does the same");
        this.subEl = el("div", "rw-sub");
        bar.append(this.backBtn, this.subEl);
        if (this.settings) bar.append(tool("settings", this.settings.label, this.settings.tip ?? ""));
        if (this.hub) bar.append(tool("hub", this.hub.label, this.hub.tip ?? ""));
        bar.append(tool("close", "Close", "Fold the wheel away. Escape, or a click beside it, does the same"));
        this.detailEl = el("div", "rw-detail");
        this.picEl = el("img", "rw-pic", { alt: "", draggable: false });
        const words = el("div", "rw-about");
        this.nameEl = el("div", "rw-about-name"); this.textEl = el("div", "rw-about-text");
        words.append(this.nameEl, this.textEl);
        this.detailEl.append(this.picEl, words);
        this.rowEl = el("div", "rw-controls");
        cap.append(bar, this.detailEl, this.rowEl);
        this.shift.append(cap);
        this._drawControls();
        cap.addEventListener("click", async (e) => {
            const act = e.target.closest?.(".rw-tool")?.dataset.tool;
            if (act && this.isOpen && !this._busy) {
                if (act === "back") return this._back();
                if (act === "settings") return this._openSettings();
                this.close();
                return act === "hub" ? this.hub.run?.(e) : undefined;
            }
            const btn = e.target.closest?.(".rw-chip");
            if (!btn || !this.isOpen) return;
            const c = this.controls.find(k => k.id === btn.dataset.control);
            const o = c?.options?.find(k => k.id === btn.dataset.option);
            if (o) for (const k of c.options) k.pressed = k === o;
            const out = await (o ? o.run?.(e) : c?.run?.(Number(btn.dataset.pip)));
            if (!this.isOpen) return;
            this.refresh(out ?? {});
            this._chipWords(this.rowEl.querySelector(":hover.rw-chip, .rw-chip:focus"));
        });
        const over = (e) => this._chipWords(e.target.closest?.(".rw-chip, .rw-tool, .rw-status"));
        cap.addEventListener("pointerover", over);
        cap.addEventListener("focusin", over);
        cap.addEventListener("pointerleave", () => this._chipWords(null));
    }

    /** The panel: what the pointed switch does, else what is lit, else where she is and how to go on. Its size never changes, so the wheel never shifts. */
    _chipWords(chip) {
        if (!this.subEl) return;
        const level = this.level, root = !level?.parent, safe = (x) => String(x ?? "").replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
        this.root?.classList.toggle("is-finding", !!this._find);
        this.backBtn.disabled = root;
        this.subEl.innerHTML = this._find ? `Find <b>${safe(this._find)}</b>` : root ? `<b>${safe(this.title)}</b>` : `<span>${safe(level.parent.title)}</span> › <b>${safe(level.title)}</b>`;
        const say = (name, text, { pic = "", wide = false, cost = 0, meta = "", tone = "" } = {}) => {
            if (this._said !== name && !this.quiet) this.detailEl.animate?.([{ opacity: .25, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], { duration: 170, easing: "ease-out" });
            this._said = name;
            this.nameEl.innerHTML = `<b>${safe(name)}</b>${cost ? `<span class="rw-acts">${acts(cost)}</span>` : ""}${meta ? `<em>${safe(meta)}</em>` : ""}`;
            this.textEl.textContent = text;
            this.textEl.className = `rw-about-text${tone ? ` ${tone}` : ""}`;
            this.detailEl.classList.toggle("has-pic", !!pic); this.detailEl.classList.toggle("is-wide", wide);
            if (pic && this.picEl.getAttribute("src") !== pic) this.picEl.src = pic;
        };
        const item = this.lit?._rwItem;
        if (chip) return say(chip.dataset.name || "", chip.dataset.words || "");
        if (this.lit === this.hubBtn && item) return say(item.label, item.tip ?? "");
        if (item) {
            const [note, tone] = this._note(item), blocked = tone === "why" || tone === "warn", more = kindOf(item) === "group" ? "Click to open" : "";
            const text = blocked ? note : item.desc ? [item.desc, kindOf(item) === "hold" ? "Hold to confirm" : ""].filter(Boolean).join(" ") : note || more;
            return say(item.label, text.charAt(0).toUpperCase() + text.slice(1), { pic: pictureOf(item), wide: !!item.art, cost: item.acts, meta: item.meta, tone });
        }
        if (this._find) return say("Enter uses the lit one", "Esc clears the search");
        if (!root) return say(level.title, `Click to use · right-click goes back${level.all.length > 8 ? " · type a name to find it" : ""}`, { pic: level.item ? pictureOf({ ...level.item, art: "" }) || "" : "" });
        say(this.subtitle || this.title, "Point anywhere toward a button, then click");
    }

    /** Focus flowers and the small switches. The buttons are kept (and with them the focus), only their state changes. */
    _drawControls() {
        for (const c of this.controls) {
            let box = this.rowEl.querySelector(`[data-box="${c.id}"]`);
            if (c.hp) {
                const p = clamp(c.hp.value / (c.hp.max || 1), 0, 1);
                if (!box) { box = el("div", "rw-control rw-status"); box.dataset.box = c.id; this.rowEl.append(box); }
                box.dataset.name = c.name ?? c.label; box.dataset.words = c.words ?? "";
                box.innerHTML = `<span class="rw-label">${c.label}</span><span class="rw-life"><span style="width:${(p * 100).toFixed(1)}%"></span><b>${c.hp.value}/${c.hp.max}</b></span><span class="rw-left">${[1, 2, 3].map(k => `<i class="${c.left == null || k <= c.left ? "on" : ""}"></i>`).join("")}</span>`;
                box.setAttribute("aria-label", c.words ?? "");
                continue;
            }
            const wanted = c.pips ? c.pips.max : c.options.length;
            if (!box || box.querySelectorAll(".rw-chip").length !== wanted) {
                const fresh = el("div", `rw-control${c.pips ? " is-pips" : ""}`, { role: "group" });
                fresh.dataset.box = c.id;
                fresh.setAttribute("aria-label", c.label);
                fresh.append(el("span", "rw-label", { textContent: c.label }));
                for (let i = 1; i <= wanted; i++) {
                    const chip = el("button", "rw-chip", { type: "button" });
                    chip.dataset.control = c.id;
                    if (c.pips) { chip.dataset.pip = i; chip.append(el("img", "", { alt: "", draggable: false })); }
                    else {
                        const o = c.options[i - 1];
                        chip.dataset.option = o.id; chip.textContent = o.text;
                        if (o.color) chip.style.setProperty("--chip", o.color);
                    }
                    chip.dataset.name = c.label; fresh.append(chip);
                }
                if (box) box.replaceWith(fresh); else this.rowEl.append(fresh);
                box = fresh;
            }
            box.querySelectorAll(".rw-chip").forEach((chip, k) => {
                const on = c.pips ? k < c.pips.value : !!c.options[k].pressed;
                chip.setAttribute("aria-pressed", String(on));
                if (c.pips) {
                    const src = `${DECK_ART}${on ? "flower-open" : "flower-bud"}.webp`;
                    if (chip.firstChild.src !== src) chip.firstChild.src = src;
                    chip.dataset.words = on ? "Spend a Focus Point" : "Restore a Focus Point";
                } else chip.dataset.words = [c.options[k].label, c.options[k].tip].filter(Boolean).join(" · ");
                chip.setAttribute("aria-label", c.pips ? `Focus Point ${k + 1}: ${chip.dataset.words}` : chip.dataset.words);
            });
        }
        this.rowEl.hidden = !this.controls.length;
                if (!this.rowEl.querySelector(":hover.rw-chip, .rw-chip:focus")) this._chipWords(null);
    }

    /** For screen readers: what this is about now. */
    _say(title, sub = "") {
        const text = [title, sub].filter(Boolean).join(". ");
        if (this.words && this.words.textContent !== text) this.words.textContent = text;
    }

    // ---- what is lit -----------------------------------------------------------------

    /** Light a knot (or the hub), or nothing. The focus follows, so Enter and the pointer always mean the same one. */
    _light(btn, { shown = false } = {}) {
        if (!this.root) return;
        if (btn && this.root.contains(document.activeElement) && document.activeElement !== btn) btn.focus({ preventScroll: true, focusVisible: shown });
        if (this.lit === btn) return;
        this.lit?.classList.remove("is-lit");
        this.lit = btn ?? null;
        this._dwell(null);
        this.root.classList.toggle("has-lit", !!btn && btn !== this.hubBtn);
        if (btn) {
            btn.classList.add("is-lit");
            const [note] = this._note(btn._rwItem);
            this._say(btn._rwItem.label, note);
            if (this.held && kindOf(btn._rwItem) === "group" && !isOff(btn)) this._dwell(btn);
        }
        this._chipWords(null);
        this._thread();
        this.paint?.invalidate();
    }

    /** Held: a pause on a group opens it. */
    _dwell(btn) {
        if (this._dwelling) { clearTimeout(this._dwelling); this._timers.delete(this._dwelling); }
        this._dwelling = null;
        if (btn) this._dwelling = this._later(() => { if (this.held && this.lit === btn && this.isOpen) this._openGroup(btn); }, DWELL_MS);
    }

    /** The knot nearest a direction, if one hangs near enough. The one already lit holds on a little past its edge. */
    _toward(angle) {
        const { lay, buttons } = this.level;
        let best = null, off = Infinity;
        lay.angles.forEach((a, i) => {
            const t = Math.abs(turn(angle, a)) - (buttons[i] === this.lit ? Math.min(3, lay.step * .1) : 0);
            if (t < off) { off = t; best = buttons[i]; }
        });
        return off <= Math.max(lay.step * .5 + .01, 58) ? best : null;
    }

    /** The spot she last pressed: it stays part of the wheel whatever opened there. */
    _pressedAt(x, y) {
        return !!this._spot && Math.hypot(x - this._spot.x, y - this._spot.y) < FLICK;
    }

    /** Is this screen point on the wheel at all? */
    _on_(x, y) {
        const c = this._centre;
        if (!c) return false;
        const dx = (x - c.x) / c.scale, dy = (y - c.y) / c.scale;
        return Math.hypot(dx, dy) <= this.level.lay.ro + REACH || !!this._named(dx, dy) || this._pressedAt(x, y);
    }

    _named(dx, dy) {
        const i = this.level.lay.names.findIndex(({ box: [x0, y0, x1, y1] }) => dx >= x0 && dx <= x1 && dy >= y0 && dy < y1);
        return i >= 0 ? this.level.buttons[i] : null;
    }

    /** What a screen point means: the token, the name under it, or the knot in its direction, out to REACH past the names (held: any distance). */
    _aim(x, y, far = false) {
        const c = this._centre;
        if (!c || !this.level?.lay) return null;
        const g = this._geom(), dx = (x - c.x) / c.scale, dy = (y - c.y) / c.scale, d = Math.hypot(dx, dy);
        if (d < g.tok) return this.hubBtn;
        const named = this._named(dx, dy);
        if (named) return named;
        return d > this.level.lay.ro + REACH && !far && !this._pressedAt(x, y) ? null : this._toward(angleOf(dx, dy));
    }

    // ---- taking one ----------------------------------------------------------------------

    /** Hand the pointer's press to the button it means, keys and all (Alt and Shift matter to the deck's handlers). */
    _press(btn, e) {
        btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, clientX: e?.clientX ?? 0, clientY: e?.clientY ?? 0, altKey: !!e?.altKey, shiftKey: !!e?.shiftKey, ctrlKey: !!e?.ctrlKey, metaKey: !!e?.metaKey }));
    }

    async _activate(e, btn) {
        const item = btn._rwItem, kind = kindOf(item);
        if (isOff(btn)) {
            e.preventDefault(); e.stopPropagation();
            this.paint?.deny(btn);
            return this._say(item.label, this._note(item)[0]);
        }
        if (kind === "hold" && !btn._rwHeld) { e.preventDefault(); e.stopPropagation(); return; }
        if (kind === "back") { e.preventDefault(); return this._back(); }
        if (kind === "group") { e.preventDefault(); return this._openGroup(btn); }
        if (kind === "page") {
            e.preventDefault(); e.stopPropagation();
            const level = this.level;
            return this._enter({ ...level, page: (level.page + 1) % level.pages }, { dir: 0 });
        }
        if (kind === "choice" || kind === "toggle") {
            this.paint?.chosen(btn, false);
            if (kind === "choice") {
                for (const [i, it] of this.level.items.entries()) if (kindOf(it) === "choice" && (it.group ?? "") === (item.group ?? "")) { it.pressed = it === item; this._face(this.level.buttons[i], it); }
            }
            const out = await item.run?.(e, btn);
            if (this.isOpen && out) this.refresh(out);
            return;
        }
        // An action. Buttons bound by the deck's own handlers run after this; the knot answers first, then the wheel folds.
        this._busy = true;
        this.paint?.chosen(btn, true);
        btn.classList.add("is-chosen");
        this.root.classList.add("has-chosen");
        item.run?.(e, btn);
        setTimeout(() => this.close(), this.quiet ? 0 : CHOSEN_MS);
    }

    /** Type a few letters in a long group to find a knot; Enter takes the first. */
    _applyFind() {
        const q = this._find.trim().toLowerCase(), level = this.level;
        const found = q ? level.all.filter(c => c.label.toLowerCase().includes(q)).slice(0, MOST) : null;
        if (q && !found.length) return false;
        this._enter({ ...level, found }, { dir: 0 });
        return true;
    }

    // ---- events ----------------------------------------------------------------------

    _on(target, type, fn, opts) {
        target.addEventListener(type, fn, opts);
        this._listeners.push([target, type, fn, opts]);
    }

    _later(fn, ms) {
        if (!ms) { fn(); return null; }
        const t = setTimeout(() => { this._timers.delete(t); fn(); }, ms);
        this._timers.add(t);
        return t;
    }

    _usingKeys(on) {
        this._keys = on;
        this.root.classList.toggle("is-keys", on);
    }

    _bindEvents() {
        const root = this.root;
        const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
        const inCaption = (e) => this.caption.contains(e.target);

        // Every click on a knot or the hub ends here first: the pointer's (handed over by _press), Enter's and Space's.
        // Capture, so the deck's own handlers on a knot still run after this, and never on a blocked one.
        this._on(root, "click", (e) => {
            const btn = e.target?.closest?.(".rw-knot, .rw-hub");
            if (!btn || this.closing) return;
            if (this._busy || (btn !== this.hubBtn && !this.level.buttons.includes(btn))) return eat(e);   // one thing was just chosen; the wheel is folding
            this._activate(e, btn);
        }, true);
        this._on(root, "focusin", (e) => { if (this._keys && this.level.buttons.includes(e.target)) this._light(e.target, { shown: true }); });

        // ---- the pointer: by direction, over the names, or (held) by how it moved from where it was
        const mean = (e) => {
            const h = this.held;
            if (h?.inside) return this._aim(e.clientX, e.clientY, true);
            if (h) {
                if (this._on_(e.clientX, e.clientY)) { h.inside = h.flicked = true; return this._aim(e.clientX, e.clientY); }
                h.at ??= { x: e.clientX, y: e.clientY };
                const dx = e.clientX - h.at.x, dy = e.clientY - h.at.y;
                if (Math.hypot(dx, dy) < FLICK) return this.lit;
                h.flicked = true;
                return this._toward(angleOf(dx, dy));
            }
            return inCaption(e) ? null : this._aim(e.clientX, e.clientY);
        };
        this._on(window, "pointermove", (e) => {
            if (!this.isOpen || this._busy || !e.isTrusted) return;
            const was = this._pointer;
            // Nothing lights until she really moves: a wheel that opens under a still pointer waits.
            if (!this._moved && was && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 4) return;
            this._moved = true;
            this._pointer = { x: e.clientX, y: e.clientY };
            if (this._keys) this._usingKeys(false);
            if (this._holding) return;                       // mid-hold, what is held stays
            this._light(mean(e));
        }, { passive: true, capture: true });

        this._on(window, "pointerdown", (e) => {
            if (this.closing || !e.isTrusted) return;
            this._usingKeys(false);
            this._pointer = { x: e.clientX, y: e.clientY };
            if (inCaption(e)) return;
            const free = this.held && !this.held.inside && !this._on_(e.clientX, e.clientY);   // held, a click counts wherever the pointer is
            const over = free || this._on_(e.clientX, e.clientY);
            if (e.button === 2 || e.button === 3) {
                if (!over && !this.level.parent) return void this.close();
                eat(e);
                return this._back();
            }
            if (!over) return void this.close();             // a press elsewhere closes the wheel, and still does what it does there
            if (e.button !== 0) return;
            eat(e);
            if (this._busy || performance.now() < this._lock) return;
            const pick = free ? this.lit : this._aim(e.clientX, e.clientY, !!this.held);
            this._light(pick);
            this._down = true;
            if (pick && kindOf(pick._rwItem) === "hold" && !isOff(pick)) {
                this._holding = pick;
                pick.dispatchEvent(new PointerEvent("pointerdown", { button: 0, cancelable: true }));
            }
        }, true);
        this._on(window, "pointerup", (e) => {
            if (!this._down || !e.isTrusted) return;
            eat(e);
            this._down = false;
            const held = this._holding;
            if (held) { this._holding = null; held.dispatchEvent(new PointerEvent("pointerup", { button: 0 })); return; }
            const free = this.held && !this.held.inside && !this._on_(e.clientX, e.clientY);
            const pick = free ? this.lit : this._aim(e.clientX, e.clientY, !!this.held);
            if (pick && this.isOpen && !this._busy && kindOf(pick._rwItem) !== "hold") {
                // The end of a long name can lie outside the ring that opens from it: that spot stays part of the wheel.
                this._spot = { x: e.clientX, y: e.clientY };
                this._press(pick, e);
            }
        }, true);
        // The browser's own click after that press is not another one. (Enter, Space and assistive clicks have detail 0.)
        this._on(window, "click", (e) => { if (e.isTrusted && e.detail > 0 && !inCaption(e) && (root.contains(e.target) || this._on_(e.clientX, e.clientY))) eat(e); }, true);
        this._on(window, "contextmenu", (e) => { if (this.isOpen && (root.contains(e.target) || this._on_(e.clientX, e.clientY))) e.preventDefault(); }, true);
        this._on(window, "auxclick", (e) => { if (e.button === 3 && this.isOpen) eat(e); }, true);
        this._on(window, "mouseup", (e) => { if (e.button === 3 && this.isOpen) e.preventDefault(); }, true);

        // The mouse wheel walks round the ring.
        this._on(window, "wheel", (e) => {
            if (!this.isOpen || this._busy || !(this.held || this._on_(e.clientX, e.clientY))) return;
            eat(e);
            const t = performance.now(), dir = Math.sign(e.deltaY || e.deltaX);
            if (!dir || t < (this._ticked ?? 0) + 45) return;
            this._ticked = t;
            this._step(dir);
            if (this.held) this.held.flicked = true;
        }, { passive: false, capture: true });

        // ---- letting go of the wheel's key takes what is lit, if she held it and moved
        this._on(window, "keyup", (e) => {
            const h = this.held;
            if (!h || !h.codes.includes(e.code)) return;
            this.held = null;
            this._dwell(null);
            const btn = this.lit;
            if (performance.now() - h.t0 >= HELD_MS && h.flicked && btn && btn !== this.hubBtn && kindOf(btn._rwItem) !== "hold" && !this._busy) return this._press(btn, null);
            if (!h.inside) this._light(null);                // only a tap: the wheel stays, and answers to where the pointer is
        }, true);
        this._on(window, "blur", () => { this.held = null; this._dwell(null); });

        // ---- keys that work wherever the focus is. Captured so nothing else also acts on them.
        this._on(window, "keydown", (e) => {
            if (this.closing || e.ctrlKey || e.metaKey || e.altKey) return;
            if (this.held?.codes.includes(e.code)) return;   // the wheel's own key, repeating
            const typing = e.target?.closest?.("input, textarea, select, [contenteditable='true']");
            if (typing) return;
            if (e.key === "Escape") { eat(e); this._usingKeys(true); return this._back(); }
            if (e.key === "Backspace") {
                eat(e); this._usingKeys(true);
                if (!this._find) return this.level.parent ? this._back() : undefined;
                this._find = this._find.slice(0, -1);
                return this._applyFind();
            }
            const chip = this.caption.contains(document.activeElement);
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (step && root.contains(document.activeElement)) {
                eat(e); this._usingKeys(true);
                if (!chip) return this._step(step);
                const chips = [...this.rowEl.querySelectorAll(".rw-chip")], i = chips.indexOf(document.activeElement);
                return chips[mod(i + step, chips.length)]?.focus({ preventScroll: true });
            }
            if (e.key === "Tab") return this._usingKeys(true);
            if ((e.key === "Enter" || e.key === " ") && !chip) {
                if (e.key === " " && this._find) { eat(e); this._find += " "; if (!this._applyFind()) this._find = this._find.slice(0, -1); return; }
                // The lit one has the focus, so the browser presses it; but Enter with nothing lit only wakes the ring.
                if (!this.lit && root.contains(document.activeElement)) { eat(e); this._usingKeys(true); this._light(this.level.buttons[0], { shown: true }); }
                return;
            }
            if (e.key.length === 1 && KEYS.includes(e.key) && !e.shiftKey) {
                const btn = this.level.buttons[KEYS.indexOf(e.key)];
                if (!btn) return;
                eat(e); this._usingKeys(true);
                this._light(btn, { shown: true });
                btn.focus({ preventScroll: true, focusVisible: true });
                if (kindOf(btn._rwItem) !== "hold" && !this._busy) btn.click();
                return;
            }
            if (this.level.parent && this.level.all.length > 8 && /^[a-z]$/.test(e.key) && !this._own.includes(e.code)) {
                eat(e); this._usingKeys(true);
                this._find += e.key.toLowerCase();
                if (!this._applyFind()) this._find = this._find.slice(0, -1);
            }
        }, true);

        this._on(window, "resize", () => { this._most = null; this._shrink = this._full(); this._applyGeom(); this._fit(); });
    }

    /** One knot on, or back, round the ring. */
    _step(dir) {
        const { buttons, lay } = this.level;
        if (!buttons.length) return;
        // In the order they hang, which is not the list's when they hang by bearing.
        const round = buttons.map((b, i) => i).sort((a, b) => lay.slot[a] - lay.slot[b]);
        const at = round.indexOf(buttons.indexOf(this.lit));
        this._light(buttons[round[at < 0 ? (dir > 0 ? 0 : round.length - 1) : mod(at + dir, round.length)]], { shown: this._keys });
    }
}
