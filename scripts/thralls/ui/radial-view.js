// Elouise's command wheel: two halves with her token in the open space between. On the left her own powers, on the right Nova's, each half
// under its own name and read from the top down. Under it, in plain words, what is pointed at, and what is only switched or watched:
// Focus and the attack penalty on her side, Nova's actions and health on Nova's.
//
// How she moves through it:
//   * One flick picks: the pointer anywhere toward a power, or on its name, lights it; a click takes it.
//   * A group opens in its own half and nowhere else: while Elouise chooses a grave spell, Nova's powers stay where they are, and the other way about.
//   * Back is the token itself, a right-click anywhere, Escape, Backspace or the mouse's back button. It closes what was opened last
//     (a right-click: what is open on that side). On the first page the token closes the wheel.
//   * The mouse wheel and the arrows walk through the powers. The number row picks, letters find (in a long group).
//   * Held: keep the wheel's key down, nudge the pointer from wherever it is, let go: that power is taken. A pause on
//     a group opens it, so one hold can reach anything.
// A wheel whose items name no side (a thrall's, or hers in a world without Nova) is one ring laid over both halves, and its groups take all of it.
//
// This file is the wheel's behaviour, buttons and layout and knows nothing about Foundry; radial-ring.js paints it on one canvas and carries the names along;
// radial-menu.js builds the items from the Command Deck and from Nova, and keeps the wheel on the token. Every power is a real button (its
// name is its face), for keys, focus, screen readers and the deck's own click handlers; the pointer is read by direction and handed to them.
// "Quiet" (and the system's reduce-motion) turns every motion off: the wheel is simply there.
//
// An item: { id, label, emblem?, orb?, sign?, text?, img?, tip?, tone?: "gold"|"lav"|"rose", cls?, data?, dim?, disabled?, big?,
//            why?, pressed?, group?, recent?, count?, target?, kind?: "action"|"group"|"choice"|"toggle"|"hold", children?, run?(event, button) }
//   side    "her" or "nova": which half it hangs in (all of the first page has one, or none)
//   emblem  name of a painted emblem in assets/ui/radial/ (em-<name>.webp); orb: one of Nova's (orb-<name>.webp, or her face); sign: sign-<name>.webp
//   acts    how many actions it takes, shown as diamonds; meta: its range and the like; desc: what it does
//   why     the reason a disabled or dimmed item can't be used now
//   group   choices of one group exclude each other
//   count   a number written after the name
//   target  () => { x, y, r } on screen: while the item is lit a thread runs to it
//   toggle  runs and stays; choice too, exclusive within its group; hold must be held to confirm.
//           run may return { items: { id: { pressed, tip, count } }, controls: { id: {...} } } to refresh what is shown.
// A control: { id, label, pips: { value, max }, run(i) } (Focus) or { id, label, options: [{ id, text, label, tip?, color?, pressed, run }] }
//   or { id, label, hp: { value, max }, left: actions left or null, words } (someone's health and actions, only shown)

import { holdToConfirm } from "./deck-motion.js";
import { Ring, TOK, RING, GAP, HEAD, FACE, textW } from "./radial-ring.js";

const CHOSEN_MS = 150;               // how long a chosen power shows it was chosen before the wheel folds
const LEAVE_MS = 150;                // names of the group she left fade this long
const LOCK_MS = 170;                 // a bounced click must not also take something in the group that just came
const REACH = 112;                   // past the powers, the pointer still picks the one in its direction this far out
const MOST = 9;                      // powers in one half; a longer group turns pages
const MARGIN = 10;                   // kept clear at the screen's edges
const HELD_MS = 340;                 // the key held at least this long: letting go takes what is lit
const FLICK = 30;                    // how far a held flick must go to mean a direction
const DWELL_MS = 330;                // held, a pause on a group opens it
const KEYS = "1234567890-=";         // the number row, one key a power
const NAME = `400 16.5px ${FACE}`, LONG = 206;     // a name's letters, and how wide it may get
const CAP_W = 660, CAP_NARROW = 400;               // the words under the wheel; on a narrow screen
// how far from level a half's first and last power hang, and how large they are, by how many there are
const FAN = [[0, 1], [0, 1], [17, 1], [32, 1], [36, 1], [50, 1], [52, 1], [56, .9], [60, .86], [62, .8]];
const ICONS = {                      // the two small signs between the numbers
    settings: '<circle cx="8" cy="8" r="2.3"/><path d="M8 1.8v2M8 12.2v2M1.800 8h2M12.200 8h2M3.600 3.600l1.400 1.400M11 11l1.400 1.400M12.400 3.600 11 5M5 11l-1.400 1.400"/>',
    hub: '<path d="M8 4c-1.4-1-3.2-1.3-5.5-1.2v9.4C4.800 12.100 6.600 12.400 8 13.400c1.400-1 3.200-1.300 5.500-1.200V2.800C11.200 2.700 9.400 3 8 4Zm0 0v9.400"/>'
};
const icon = (name) => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[name]}</svg>`;
const acts = (n) => "<i></i>".repeat(n);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mod = (a, m) => ((a % m) + m) % m;
const el = (tag, cls, attrs = {}) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, attrs);
const kindOf = (item) => item.kind ?? (item.children ? "group" : "action");
const isOff = (btn) => btn.getAttribute("aria-disabled") === "true";
/** The smallest turn from a to b, in degrees (-180..180). */
const turn = (a, b) => ((b - a) % 360 + 540) % 360 - 180;
const angleOf = (dx, dy) => mod(Math.atan2(dx, -dy) * 180 / Math.PI, 360);
const at = (r, a, s) => [Math.sin(a * Math.PI / 180) * r + (s ? 1 : -1) * GAP, -Math.cos(a * Math.PI / 180) * r];
const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export class RadialWheel {
    /**
     * @param {object} o
     * @param {string} o.title        whose wheel it is
     * @param {string} [o.subtitle]   a line about it, for a wheel that is one ring
     * @param {object[]} o.items      the first page
     * @param {object[]} [o.controls] switches under the wheel (see above)
     * @param {string[]} [o.names]    the names above the two halves
     * @param {{label: string, tip?: string, run: Function}} [o.hub]  the small book under the wheel
     * @param {{img?: string, hp?: number, hpMax?: number}} [o.subject]  HP round the token; img when the wheel has slid off it
     * @param {{codes: string[], at?: {x: number, y: number}, plain?: boolean}} [o.held]  the key still held down since it opened the wheel; plain: bound without a modifier
     * @param {boolean} [o.novaAway]  Nova isn't here: her half sleeps
     * @param {object} [o.settings]   a group the small sun under the wheel opens
     * @param {boolean} [o.quiet]     no motion at all
     * @param {(levelEl: HTMLElement) => void} [o.onLevelRender]  called with each group's element as it is made
     * @param {() => void} [o.onClose]  called once the wheel has gone
     */
    constructor({ title = "", subtitle = "", items = [], controls = [], names = ["Elouise", "Nova"], hub = null, subject = null, held = null, novaAway = false, settings = null, quiet = false, onLevelRender = null, onClose = null } = {}) {
        // Quiet, or the system asking for less motion: everything is simply there, and nothing waits on an animation.
        quiet = quiet || !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        Object.assign(this, { title, subtitle, items, controls: controls.filter(Boolean), names, hub, subject, novaAway, settings, quiet, onLevelRender, onClose });
        this.split = !!items.length && items.every(i => i.side);
        this.root = null;
        this.halves = [];        // what each half shows (one entry when the wheel is one ring): { title, all, items, buttons, el, parent, from, item, page, pages, found }
        this.trail = [];         // which halves opened a group, in order: Back undoes the last
        this.level = null;       // all of it together, as the painting reads it: { items, buttons, heads, lay, parent }
        this.lit = null;         // the lit button: a power's, or the token's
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
        const under = this.under = el("div", "rw-shift");      // beneath the painting
        under.append(el("div", "rw-dusk"));
        root.append(under, shift);

        this.tether = el("div", "rw-tether");
        this.thread = el("div", "rw-thread");
        this.catcher = el("div", "rw-catch");       // takes the pointer over the wheel, so the map under it doesn't
        this.host = el("div", "rw-levels");
        shift.append(this.catcher, this.tether, this.thread, this.host);

        // The token itself: the way back, and on the first page the way out.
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
        if (this.split) ["her", "nova"].forEach((side, s) => this._fill(s, { title: this.names[s], all: this.items.filter(i => i.side === side), parent: null }));
        else this._fill(0, { title: this.title, all: this.items, parent: null });
        this._gather();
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
        // avoid: other tokens on screen as { x, y, r }; the words go above the wheel when they would cover one below.
        // at: where a detached wheel opens (the pointer), as { x, y } on screen.
        this.target = { x, y, tr: tokenRadius, detached, avoid, at };
        this._shrink = this._full();
        this._applyGeom();
        this._fit();
    }

    /** The wheel's full scale: it follows the token's size on screen, within bounds. */
    _full() {
        return this.target.detached ? 1 : clamp(this.target.tr / TOK, .85, 1.3);
    }

    /** The letters have loaded: what was measured before was another face. */
    remeasure() {
        if (!this.level || this.closing) return;
        this._most = null; this.level.lay = null; this._applyGeom();
        if (this._centre) this._fit();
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
        // The painting says how long that takes.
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
            walk(this.items); walk(this.settings?.children);
            this.level?.buttons.forEach((b, i) => { if (items[this.level.items[i].id]) this._face(b, this.level.items[i]); });
            if (this.level) { this.level.lay = null; this._applyGeom(); }          // a name may have grown
        }
        if (controls) for (const c of this.controls) if (controls[c.id]) Object.assign(c, controls[c.id]);
        if (subtitle !== undefined) this.subtitle = subtitle;
        this._drawControls();
        this.paint?.invalidate();
    }

    // ---- what the halves show ---------------------------------------------------

    /** Put a group (or a first page) in a half: its buttons, in an element of their own. */
    _fill(s, level) {
        const gone = this.halves[s]?.el;
        if (gone) {
            gone.classList.remove("is-open"); gone.inert = true;
            setTimeout(() => gone.remove(), this.quiet ? 0 : LEAVE_MS);
        }
        const most = this.split ? MOST : 2 * MOST;
        level.s = s;
        level.page ??= 0;
        level.pages = level.all.length > most ? Math.ceil(level.all.length / (most - 1)) : 1;
        level.items = level.found ?? this._pageItems(level, most);
        const box = level.el = el("div", "rw-level is-open", { role: "group" });
        box.setAttribute("aria-label", level.title);
        level.buttons = level.items.map(item => this._buildKnot(item, level));
        box.append(...level.buttons);
        this.host.insertBefore(box, s ? null : this.halves[1]?.el ?? null);      // hers before Nova's, as Tab goes
        this.halves[s] = level;
        this.onLevelRender?.(box);
    }

    /** Both halves as one list: her powers first, then Nova's, as the keys count them. */
    _gather() {
        const H = this.halves, back = this.trail.length ? H[this.trail.at(-1)] : null;
        this.level = { items: H.flatMap(h => h.items), buttons: H.flatMap(h => h.buttons), heads: H.map(h => h.title), parent: !!back, lay: null };
        this.level.buttons.forEach((b, i) => {
            b.querySelector(".rw-num").textContent = KEYS[i] ?? "";
            if (KEYS[i]) b.setAttribute("aria-keyshortcuts", KEYS[i]); else b.removeAttribute("aria-keyshortcuts");
        });
        this.root.classList.toggle("in-group", !!back);
        const home = back?.parent?.parent ? back.parent.title : this.split ? `${H[back?.s ?? 0].s ? this.names[1] : this.names[0]}'s powers` : this.title;
        this.hubBtn._rwItem = back ? { id: "back", kind: "back", label: "Back", tip: `Return to ${home}` } : { id: "close", kind: "back", label: "Close", tip: "" };
        this.hubBtn.setAttribute("aria-label", back ? `Back to ${home}` : "Close the wheel");
        this._applyGeom();
        this.paint?.invalidate();
    }

    /** Show something else in one half. dir: 1 into a group, -1 back out, 0 the same one with other powers. */
    _enter(s, level, { dir = 0, focus = "first" } = {}) {
        this.lit = null;
        this._lock = performance.now() + (dir ? LOCK_MS : 0);
        this._dwell(null);
        this._fill(s, level);
        this._gather();
        this._chipWords(null);
        this._say(level.title, "");

        // What is lit now: with the keys, the first (or the group she came back from); else what the pointer is on.
        const btn = typeof focus === "number" ? level.buttons[focus] : level.buttons[0];
        if (this._keys) return this._light(btn, { shown: true });
        btn?.focus({ preventScroll: true, focusVisible: false });
        if (this.held && !this.held.inside) { this.held.at = this._pointer; this.held.flicked = false; }     // the next flick starts from here
        else if (this._pointer && this._moved) this._light(this._aim(this._pointer.x, this._pointer.y));
    }

    /** The page a very long group is turned to, with a last one that turns to the next. */
    _pageItems(level, most) {
        if (level.pages < 2) return level.all;
        const per = most - 1, from = level.page * per, next = (level.page + 1) % level.pages;
        return [...level.all.slice(from, from + per), {
            id: "__more", kind: "page", text: "···", label: next ? `${level.all.length - from - per} more` : "First ones",
            tip: `Page ${level.page + 1} of ${level.pages}. Or type a name.`
        }];
    }

    _openGroup(btn) {
        const item = btn._rwItem, level = btn._rwLevel;
        this._find = "";
        this.paint?.sent(btn);
        this.trail.push(level.s);
        this._enter(level.s, { title: item.label, all: item.children ?? [], parent: level, from: level.buttons.indexOf(btn), item }, { dir: 1 });
    }

    /** Settings: a group that hangs on no power. It opens in her half. */
    _openSettings() {
        if (!this.settings || this.halves[0].item === this.settings) return;
        let root = this.halves[0]; while (root.parent) root = root.parent;
        this._find = "";
        this.trail = [...this.trail.filter(s => s !== 0), 0];
        this._enter(0, { title: this.settings.label, all: this.settings.children, parent: root, from: null, item: this.settings }, { dir: 1 });
    }

    /** One step back: clear a search, close the group opened last (or the one on side s), or close the wheel. */
    _back(s = null) {
        if (this._find) { this._find = ""; return void this._applyFind(); }
        if (!this.trail.length) return void this.close();
        const i = s !== null && this.trail.includes(s) ? this.trail.lastIndexOf(s) : this.trail.length - 1, [side] = this.trail.splice(i, 1), level = this.halves[side];
        this._enter(side, { ...level.parent, found: null }, { dir: -1, focus: level.from ?? 0 });
    }

    _buildKnot(item, level) {
        const kind = kindOf(item);
        const btn = el("button", `rw-knot kind-${kind} tone-${item.tone ?? "gold"}`, { type: "button" });
        if (item.cls) btn.classList.add(...item.cls.split(" "));
        for (const [k, v] of Object.entries(item.data ?? {})) btn.dataset[k] = v;
        btn._rwItem = item; btn._rwLevel = level;
        btn.classList.toggle("of-nova", this.split && level.s === 1);
        btn.style.opacity = "0";                     // the painting brings it in with its power
        const name = el("span", "rw-name");
        name.append(el("kbd", "rw-num"), el("span", "rw-t", { textContent: item.label }), el("span", "rw-count"), el("span", "rw-acts", { innerHTML: acts(item.acts ?? 0) }), el("span", "rw-on", { textContent: "on" }));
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

    /** The token's radius and the ring's, in the wheel's own pixels. Drawn smaller than the token asks for, the token takes more of the wheel. */
    _geom() {
        const tok = clamp((this.target.detached ? TOK : this.target.tr) / (this._shrink || 1), 24, 220);
        return { tok, R: Math.max(RING, (tok - 24) * 1.8) };           // a large token pushes the arcs, and what grows on their inside, outward
    }

    /** One half: where its powers hang and where their names stand. */
    _half(items, s) {
        const { R } = this._geom(), n = items.length, [fan, z] = FAN[Math.min(n, FAN.length - 1)];
        return items.map((item, i) => {
            const q = n > 1 ? fan * (2 * i / (n - 1) - 1) : 0, a = s ? 90 + q : 270 - q, zz = z * (item.big ? 1.45 : 1);
            const [x, y] = at(R + 40 * zz, a, s), num = item.count ? ` ${item.count}` : "";
            const w = Math.min(LONG, textW(String(item.label), NAME)) + textW(num, NAME) + (num ? 3 : 0) + (item.acts ? 8 + item.acts * 12 : 0) + (item.pressed ? 32 : 0) + 4;
            return { a, s, i, z, x, y, w, box: s ? [x - 4, y - 14, x + w + 4, y + 14] : [x - w - 4, y - 14, x + 4, y + 14] };
        });
    }

    /** The whole wheel as it stands: { knots, R, gap, head, cap, nova }. knots: { a: angle, s: half, i: place in it, z: size, x, y, w, box: name's } */
    _layout() {
        const { R } = this._geom(), H = this.halves, n = H[0].items.length, l = Math.ceil(n / 2);
        const [a, b] = this.split ? H.map(h => h.items) : [H[0].items.slice(0, l), H[0].items.slice(l)], knots = [...this._half(a, 0), ...this._half(b, 1)];
        const far = Math.max(0, ...knots.map(k => Math.abs(k.y)));
        return { knots, R, gap: GAP, nova: [false, this.split], head: Math.max(HEAD + (R - RING), far + 30) };
    }

    /** How far the wheel reaches whatever is open in it, so it stays in one place. */
    _reachOf() {
        const { tok, R } = this._geom(), key = `${tok.toFixed(1)}${this.compact}`;
        if (this._most?.key === key) return this._most.ext;
        const side = R + GAP + 32, ext = { l: side, r: side, t: HEAD + (R - RING) + 20, b: this._capTop() };
        if (!this.compact) {
            const grow = (items, s) => {
                const l = Math.ceil(items.length / 2);
                for (const [list, h] of this.split ? [[items, s]] : [[items.slice(0, l), 0], [items.slice(l), 1]]) for (const k of this._half(list.slice(0, MOST), h)) { const e = h ? "r" : "l"; ext[e] = Math.max(ext[e], Math.abs(k.x) + k.w + 8); }
                for (const item of items) if (item.children?.length) grow(item.children, s);
            };
            if (this.split) { grow(this.items.filter(i => i.side === "her"), 0); grow(this.items.filter(i => i.side === "nova"), 1); } else grow(this.items, 0);
            if (this.settings) grow(this.settings.children, 0);
        }
        this._most = { key, ext };
        return ext;
    }

    _capTop() { return 202 + this._geom().R - RING; }

    _applyGeom() {
        const g = this._geom(), level = this.level;
        if (!level || !this.root) return;
        const key = g.tok.toFixed(1);
        this.root.style.setProperty("--hole", `${key}px`);
        if (level.lay?.key === key) return;
        const lay = level.lay = this._layout();
        lay.key = key;
        this.root.style.setProperty("--grow", (lay.R / RING).toFixed(3));
        this.root.style.setProperty("--reach", `${(lay.R + GAP + REACH).toFixed(0)}px`);
        level.buttons.forEach((btn, i) => {
            const k = lay.knots[i];
            btn.classList.toggle("side-l", !k.s); btn.classList.toggle("side-r", !!k.s);
            btn.style.setProperty("--x", `${k.x.toFixed(1)}px`);
            btn.style.setProperty("--y", `${k.y.toFixed(1)}px`);
        });
        this._thread();
    }

    /** On a narrow screen the names would make everything tiny: only the powers hang there, and the words under them say the lit one's name. */
    _narrow() {
        const was = this.compact; this.compact = false;
        const e = this._reachOf(); this.compact = (window.innerWidth - 2 * MARGIN) / (e.l + e.r) < .66;
        if (was !== this.compact) { this._most = null; this.root.classList.toggle("is-compact", this.compact); }
    }

    /** Keep the whole wheel on screen: slide it off the token if it must (a thread then ties it to her), shrink it if it can't fit. */
    _fit(pass = 0) {
        if (!this.root) return;
        const vw = window.innerWidth, vh = window.innerHeight;
        if (!pass) this._narrow();
        const ext = this._reachOf();
        const capH = (this.caption.offsetHeight || 90) + 4, capW = (this.compact ? CAP_NARROW : CAP_W) / 2 - 20;
        const full = this._full();
        // The words stand under the wheel, or over it when another token is under there and none is above, or when only above has room.
        const covers = (dy) => (this.target.avoid ?? []).some(o => Math.abs(o.x - this.target.x) < capW + o.r && Math.abs(o.y - (this.target.y + dy)) < capH / 2 + o.r);
        const low = this.target.y + (ext.b + capH) * full > vh - MARGIN, high = this.target.y - (ext.t + capH) * full < MARGIN;
        const above = !this.target.detached && !high && (low || (covers(ext.b + capH / 2) && !covers(-(ext.t + capH / 2))));
        this.root.style.setProperty("--cap-y", `${Math.round(above ? -(ext.t + capH) : ext.b)}px`);
        const need = { l: Math.max(ext.l, capW), r: Math.max(ext.r, capW), t: ext.t + (above ? capH : 0), b: ext.b + (above ? 6 : capH) };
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
            // Slid off her token, the wheel goes clear of it where the screen allows, so no power lies over her.
            const dx0 = cx - x, dy0 = cy - y, d0 = Math.hypot(dx0, dy0);
            const clear = (this._geom().R + GAP + 34) * scale + this.target.tr;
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

        this.shift.style.transform = this.under.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        this._centre = { x: cx, y: cy, scale };

        // Off the token: the middle shows her face, and a gold thread runs back to her.
        const dx = (this.target.x - cx) / scale, dy = (this.target.y - cy) / scale, dist = Math.hypot(dx, dy);
        this.root.classList.toggle("is-adrift", this.target.detached || dist > 6);
        this.root.classList.toggle("is-tethered", !this.target.detached && dist > 6);
        this.tether.style.setProperty("--len", `${dist.toFixed(1)}px`);
        this.tether.style.setProperty("--rot", `${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(2)}deg`);
        this._thread();
        this.paint?.invalidate();
    }

    /** While something that stands for a thing on the map is lit, a thread runs from it to that thing. */
    _thread() {
        const level = this.level, i = this.lit ? level?.buttons.indexOf(this.lit) ?? -1 : -1;
        const to = i >= 0 ? level.items[i].target?.() : null, c = this._centre;
        this.root.classList.toggle("has-thread", !!(to && c && level.lay));
        if (!to || !c || !level.lay) return;
        const k = level.lay.knots[i], [kx, ky] = at(level.lay.R, k.a, k.s), x1 = (to.x - c.x) / c.scale, y1 = (to.y - c.y) / c.scale, tr = to.r / c.scale;
        const d = Math.hypot(x1 - kx, y1 - ky) || 1, x0 = kx + (x1 - kx) / d * 34, y0 = ky + (y1 - ky) / d * 34;
        const s = this.thread.style;
        s.setProperty("--x0", `${x0.toFixed(1)}px`); s.setProperty("--y0", `${y0.toFixed(1)}px`);
        s.setProperty("--len", `${Math.max(0, d - 34 - tr).toFixed(1)}px`);
        s.setProperty("--rot", `${(Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI).toFixed(2)}deg`);
        s.setProperty("--tr", `${tr.toFixed(1)}px`);
    }

    // ---- under the wheel ----------------------------------------------------------

    _buildCaption() {
        const cap = this.caption = el("div", "rw-caption");
        this.nameEl = el("div", "rw-about-name"); this.textEl = el("div", "rw-about-text");
        // her numbers, two small signs, Nova's numbers
        this.rowEl = el("div", "rw-controls");
        this.left = el("div", "rw-hers"); this.tools = el("div", "rw-tools"); this.right = el("div", "rw-novas");
        const tool = (id, label, words) => { const b = el("button", "rw-tool", { type: "button", innerHTML: icon(id) }); b.dataset.tool = id; b.dataset.words = words; b.dataset.name = label; b.setAttribute("aria-label", label); this.tools.append(b); };
        if (this.settings) tool("settings", this.settings.label, this.settings.tip ?? "");
        if (this.hub) tool("hub", this.hub.label, this.hub.tip ?? "");
        this.rowEl.append(this.left, this.tools, this.right);
        this.rowEl.classList.toggle("is-one", !this.controls.some(c => c.hp));
        cap.append(this.nameEl, this.textEl, this.rowEl);
        this.shift.append(cap);
        this._drawControls();
        cap.addEventListener("click", async (e) => {
            const act = e.target.closest?.(".rw-tool")?.dataset.tool;
            if (act && this.isOpen && !this._busy) {
                if (act === "settings") return this._openSettings();
                this.close();
                return this.hub.run?.(e);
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

    /** The words: what the pointed switch does, else what is lit, else how to go on. Their place never changes, so nothing shifts. */
    _chipWords(chip) {
        if (!this.textEl) return;
        const say = (name, text, { meta = "", tone = "" } = {}) => {
            const key = [name, text, meta, tone].join("|");
            if (this._said === key) return;
            this._said = key;
            this.nameEl.replaceChildren(el("b", "", { textContent: name || "\u00a0" }), ...(meta ? [el("em", "", { textContent: meta })] : []));
            this.textEl.textContent = text;
            this.textEl.className = `rw-about-text${tone ? ` ${tone}` : ""}${textW(text, `400 17px "Elouise Alegreya", sans-serif`) > (this.compact ? CAP_NARROW : CAP_W) - 20 ? " is-long" : ""}`;
        };
        const item = this.lit?._rwItem;
        if (chip) return say(chip.dataset.name || "", chip.dataset.words || "");
        if (item) {
            const [note, tone] = this._note(item), blocked = tone === "why" || tone === "warn";
            const text = blocked ? note : item.desc ? [item.desc, kindOf(item) === "hold" ? "Hold to confirm." : ""].filter(Boolean).join(" ") : note || (kindOf(item) === "group" ? "Click to open." : "");
            return say(item.label, upper(text), { meta: item.meta, tone });
        }
        if (this._find) return say(`Find “${this._find}”`, "Enter uses the lit one, Escape clears the search");
        const top = this.trail.length ? this.halves[this.trail.at(-1)] : null;
        if (top) return say("", `Click the middle to go back${top.all.length > 8 ? ", or type a name to find it" : ""}`);
        say("", this.split ? "Point toward anything" : this.subtitle || "Point toward anything");
    }

    /** Focus and the small switches. The buttons are kept (and with them the focus), only their state changes. */
    _drawControls() {
        for (const c of this.controls) {
            let box = this.rowEl.querySelector(`[data-box="${c.id}"]`);
            if (c.hp) {
                if (!box) { box = el("div", "rw-control rw-status"); box.dataset.box = c.id; this.right.append(box); }
                box.dataset.name = c.name ?? c.label; box.dataset.words = c.words ?? "";
                box.classList.toggle("is-low", c.hp.value <= c.hp.max * .34);
                box.innerHTML = `<span class="rw-label">Actions</span><span class="rw-left">${[1, 2, 3].map(k => `<i class="${c.left == null || k <= c.left ? "on" : ""}"></i>`).join("")}</span><span class="rw-label">Health</span><span class="rw-life">${Number(c.hp.value)} / ${Number(c.hp.max)}</span>`;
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
                    if (c.pips) { chip.dataset.pip = i; chip.append(el("i")); }
                    else {
                        const o = c.options[i - 1];
                        chip.dataset.option = o.id; chip.textContent = o.text;
                        if (o.color) chip.style.setProperty("--chip", o.color);
                    }
                    chip.dataset.name = c.name ?? c.label; fresh.append(chip);
                }
                if (box) box.replaceWith(fresh); else this.left.append(fresh);
                box = fresh;
            }
            box.querySelectorAll(".rw-chip").forEach((chip, k) => {
                const on = c.pips ? k < c.pips.value : !!c.options[k].pressed;
                chip.setAttribute("aria-pressed", String(on));
                chip.dataset.words = c.pips ? (on ? "Spend a Focus Point" : "Restore a Focus Point") : [c.options[k].label, c.options[k].tip].filter(Boolean).join(" · ");
                chip.setAttribute("aria-label", c.pips ? `Focus Point ${k + 1}: ${chip.dataset.words}` : chip.dataset.words);
            });
        }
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

    /** Which half a screen point is on. */
    _sideAt(x) { return this.split && this._centre && x >= this._centre.x ? 1 : 0; }

    /** The power nearest a direction seen from its half's middle, if one hangs near enough. The one already lit holds on a little past its edge. */
    _toward(dx, dy, reach) {
        const s = dx < 0 ? 0 : 1, a = angleOf(dx, dy), { lay, buttons } = this.level, n = lay.knots.filter(k => k.s === s).length;
        let best = null, off = Infinity;
        lay.knots.forEach((k, i) => {
            if (k.s !== s) return;
            const t = Math.abs(turn(a, k.a)) - (buttons[i] === this.lit ? 1.5 : 0);
            if (t < off) { off = t; best = buttons[i]; }
        });
        return off <= (reach ?? (n < 3 ? 60 : 30)) ? best : null;
    }

    /** The spot she last pressed: it stays part of the wheel whatever opened there. */
    _pressedAt(x, y) {
        return !!this._spot && Math.hypot(x - this._spot.x, y - this._spot.y) < FLICK;
    }

    /** Is this screen point on the wheel at all? */
    _on_(x, y) {
        const c = this._centre;
        if (!c || !this.level?.lay) return false;
        const dx = (x - c.x) / c.scale, dy = (y - c.y) / c.scale;
        return Math.hypot(dx, dy) <= this.level.lay.R + GAP + REACH || !!this._named(dx, dy) || this._pressedAt(x, y);
    }

    _named(dx, dy) {
        if (this.compact) return null;
        const i = this.level.lay.knots.findIndex(({ box: [x0, y0, x1, y1] }) => dx >= x0 && dx <= x1 && dy >= y0 && dy < y1);
        return i >= 0 ? this.level.buttons[i] : null;
    }

    /** What a screen point means: the token, a name, or the power in its direction on its side, out to REACH past them (held: any distance). */
    _aim(x, y, far = false) {
        const c = this._centre;
        if (!c || !this.level?.lay) return null;
        const g = this._geom(), dx = (x - c.x) / c.scale, dy = (y - c.y) / c.scale, d = Math.hypot(dx, dy);
        if (d < g.tok + 6) return this.hubBtn;
        const named = this._named(dx, dy);
        if (named) return named;
        return d > this.level.lay.R + GAP + REACH && !far && !this._pressedAt(x, y) ? null : this._toward(dx - (dx < 0 ? -GAP : GAP) * Math.min(1, d / RING), dy, far ? 90 : undefined);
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
            const level = btn._rwLevel;
            return this._enter(level.s, { ...level, page: (level.page + 1) % level.pages }, { dir: 0 });
        }
        if (kind === "choice" || kind === "toggle") {
            this.paint?.chosen(btn, false);
            if (kind === "choice") {
                for (const b of btn._rwLevel.buttons) { const it = b._rwItem; if (kindOf(it) === "choice" && (it.group ?? "") === (item.group ?? "")) { it.pressed = it === item; this._face(b, it); } }
            }
            const out = await item.run?.(e, btn);
            if (this.isOpen && out) this.refresh(out);
            return;
        }
        // An action. Buttons bound by the deck's own handlers run after this; the power answers first, then the wheel folds.
        this._busy = true;
        this.paint?.chosen(btn, true);
        btn.classList.add("is-chosen");
        item.run?.(e, btn);
        setTimeout(() => this.close(), this.quiet ? 0 : CHOSEN_MS);
    }

    /** The group that letters look through: the one opened last, if it is long. */
    _findIn() { const level = this.trail.length ? this.halves[this.trail.at(-1)] : null; return level && level.all.length > 8 ? level : null; }

    /** Type a few letters in a long group to find something; Enter takes the first. */
    _applyFind() {
        const q = this._find.trim().toLowerCase(), level = this._findIn();
        const found = q ? level?.all.filter(c => c.label.toLowerCase().includes(q)).slice(0, MOST) : null;
        if (!level || (q && !found.length)) return false;
        this._enter(level.s, { ...level, found }, { dir: 0 });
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
                return this._toward(dx, dy, 90);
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
                return this._back(e.button === 2 ? this._sideAt(e.clientX) : null);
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

        // The mouse wheel walks through the powers.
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
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], across = /Left|Right/.test(e.key);
            if (step && root.contains(document.activeElement)) {
                eat(e); this._usingKeys(true);
                if (!chip) return across ? this._cross(step > 0 ? 1 : 0) : this._step(step);
                const chips = [...this.rowEl.querySelectorAll(".rw-chip")], i = chips.indexOf(document.activeElement);
                return chips[mod(i + step, chips.length)]?.focus({ preventScroll: true });
            }
            if (e.key === "Tab") return this._usingKeys(true);
            if ((e.key === "Enter" || e.key === " ") && !chip) {
                if (e.key === " " && this._find) { eat(e); this._find += " "; if (!this._applyFind()) this._find = this._find.slice(0, -1); return; }
                // The lit one has the focus, so the browser presses it; but Enter with nothing lit only wakes the wheel.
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
            if (this._findIn() && /^[a-z]$/.test(e.key) && !this._own.includes(e.code)) {
                eat(e); this._usingKeys(true);
                this._find += e.key.toLowerCase();
                if (!this._applyFind()) this._find = this._find.slice(0, -1);
            }
        }, true);

        this._on(window, "resize", () => { this._most = null; this._shrink = this._full(); this._applyGeom(); this._fit(); });
    }

    /** One power on, or back: down her side, then down Nova's. */
    _step(dir) {
        const { buttons } = this.level, i = buttons.indexOf(this.lit);
        if (buttons.length) this._light(buttons[i < 0 ? (dir > 0 ? 0 : buttons.length - 1) : mod(i + dir, buttons.length)], { shown: this._keys });
    }

    /** Over to the other side, to what hangs level with the lit one. */
    _cross(s) {
        const { buttons, lay } = this.level, y = lay.knots[buttons.indexOf(this.lit)]?.y ?? -999;
        const i = lay.knots.map((k, i) => [k.s === s ? Math.abs(k.y - y) : Infinity, i]).sort((a, b) => a[0] - b[0])[0];
        if (i && i[0] < Infinity) this._light(buttons[i[1]], { shown: this._keys });
    }
}
