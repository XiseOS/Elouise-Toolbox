// The Command Deck's size: fitted to what it holds and to the screen it is on, so nothing is cut off and
// nothing ever scrolls. Knows nothing about Foundry: command-deck.js hands it the window element and a way to
// apply a position (setPosition), and design/command-deck.html does the same with a stand-in window.
//
// How it fits, every render, on a window resize and when a spell drawer opens or closes:
//   1. Measure the deck's natural height at a layout: a density (roomy, compact, dense: set by a class on
//      .el-deck, the CSS does the rest) and a number of roster columns (--cols). A drawer that is still
//      opening or closing is counted at the height it is heading for, so the window never lags behind it.
//   2. Take the first layout, in the order below, that fits the screen (less the margins) at full size.
//      Roomy first; then tighter; then more columns side by side where the screen is wide enough.
//   3. If none fits, take the one that needs the least shrinking and draw the whole window smaller with a
//      uniform scale (Foundry's own position.scale), never below MIN_SCALE.
//      Every try lays the whole deck out anew, so a redraw starts from the layout that fitted last time and only
//      looks further when that one no longer does (or when there is less to show, for a roomier one).
//   4. Keep the window where it was (or where it was last left), moved just enough to be fully on screen.

const MARGIN = 10;
const MIN_SCALE = .55;
const SLACK = 6;
const MIN_LIST = 240;      // a scrolling thrall list is never shorter than this (about two cards)
// With "scroll" chosen, the cards keep their roomy size; only the window's width may change.
// (the cards themselves stay roomy in a scrolling list: see .list-scroll in deck.css).
const SCROLL_LAYOUTS = [["roomy", 1], ["roomy", 2], ["compact", 1], ["compact", 2], ["dense", 2], ["dense", 3]];
// Tried in order: the first that fits wins.
const LAYOUTS = [["roomy", 1], ["compact", 1], ["roomy", 2], ["compact", 2], ["compact", 3], ["dense", 3], ["dense", 4], ["dense", 5], ["dense", 6]];
const DENSITIES = ["roomy", "compact", "dense"];
// What makes the deck longer, counted to tell whether it holds more or less than last time.
const HOLDS = [".el-roster > .el-slot:not(.leaving)", ".el-drawer.open", ".el-zone", ".el-tile", ".el-pill", ".el-flower"];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const px = (el, prop) => parseFloat(getComputedStyle(el).getPropertyValue(prop)) || 0;

/** The room on screen, less the margins. */
export function screenRoom(margin = MARGIN) {
    const de = document.documentElement;
    return { w: (de.clientWidth || innerWidth) - 2 * margin, h: (de.clientHeight || innerHeight) - 2 * margin, vw: de.clientWidth || innerWidth, vh: de.clientHeight || innerHeight, margin };
}

/** Set a layout on the deck: its density class and its roster columns. */
export function setLayout(root, density, cols) {
    for (const d of DENSITIES) root.classList.toggle(`d-${d}`, d === density);
    root.style.setProperty("--cols", String(cols));
    root.classList.toggle("is-wide", cols > 1);
    root.dataset.density = density;
}

/** How much taller (or shorter) the deck will be once every drawer has finished opening or closing. */
function drawerDelta(root) {
    const rows = new Map();
    for (const slot of root.querySelectorAll(".el-roster > .el-slot:not(.leaving)")) {
        const drawer = slot.querySelector(".el-drawer");
        const cur = slot.offsetHeight;
        const goal = drawer ? cur - drawer.offsetHeight + (drawer.classList.contains("open") ? (drawer.firstElementChild?.scrollHeight ?? 0) : 0) : cur;
        const r = rows.get(slot.offsetTop) ?? { cur: 0, goal: 0 };
        r.cur = Math.max(r.cur, cur); r.goal = Math.max(r.goal, goal);
        rows.set(slot.offsetTop, r);
    }
    let d = 0;
    for (const r of rows.values()) d += r.goal - r.cur;
    return d;
}

/**
 * Find the layout and size that show everything.
 * @param {HTMLElement} app   the window (header and content); its inline width/height are changed while measuring
 * @param {HTMLElement} root  the .el-deck
 * @param {object} [o]
 * @param {number} [o.preferWidth]  the width she last gave the one-column deck by hand
 * @param {object} [o.last]  { index, grown }: the layout that fitted at full size last time on this same screen, and
 *                           whether the deck holds at least as much now (then nothing roomier can fit)
 * @returns {{width: number, height: number, scale: number, density: string, cols: number}}
 */
export function measureFit(app, root, { preferWidth = 0, room = screenRoom(), mode = "fit", last = null } = {}) {
    const roster = root.querySelector(".el-roster");
    app.style.height = "";
    // Measured at its full length; a scrolling list gets its cap back below.
    root.style.removeProperty("--list-max");
    if (mode === "scroll") return measureScroll(app, root, roster, { preferWidth, room });

    const measure = (density, cols) => measureAt(app, root, roster, density, cols, preferWidth);

    let best = null;
    const tried = [], known = new Map();
    const at = (i) => {
        if (known.has(i)) return known.get(i);
        const [density, cols] = LAYOUTS[i];
        const m = measure(density, cols);
        m.index = i;
        tried.push(`${density}x${cols} ${m.width}x${m.height}`);
        // A few pixels of slack, so a rounding or a late font never tips the last row out.
        m.scale = m.width > room.w ? 0 : Math.min(1, (room.h - SLACK) / m.height, room.w / m.width);
        known.set(i, m);
        return m;
    };
    if (last && LAYOUTS[last.index]) {
        for (let i = last.index; i < LAYOUTS.length && !best; i++) if (at(i).scale >= 1) best = at(i);
        // Less to show than last time: step back to the roomiest that fits now (past any too wide for the screen).
        if (best?.index === last.index && !last.grown) for (let i = last.index - 1; i >= 0; i--) {
            const m = at(i);
            if (m.scale >= 1) best = m; else if (m.scale > 0) break;
        }
    }
    if (!best) for (let i = 0; i < LAYOUTS.length; i++) {
        // Wider is tried even with few thralls: her raise tiles and abilities then sit on fewer rows.
        const m = at(i);
        if (!m.scale) continue;
        if (m.scale >= 1) { best = m; break; }
        if (!best || m.scale > best.scale + .01) best = m;
    }
    // A screen too narrow for even one roomy column: the densest single column, drawn smaller.
    if (!best) { best = measure("dense", 1); best.scale = Math.min(1, (room.h - SLACK) / best.height, room.w / best.width); }
    setLayout(root, best.density, best.cols);
    app.style.width = `${best.width}px`;
    // Past the smallest it should ever be drawn, the content may scroll: a last resort for tiny screens.
    root.classList.toggle("is-overfull", best.scale < MIN_SCALE);
    best.scale = Math.max(MIN_SCALE, best.scale);
    if (best.scale < MIN_SCALE + 1e-3) best.height = Math.floor(room.h / best.scale);
    best.scale = Math.round(best.scale * 1000) / 1000;
    best.tried = tried;
    return best;
}

/** The deck's natural size at one layout. */
function measureAt(app, root, roster, density, cols, preferWidth) {
    setLayout(root, density, cols);
    // The window's width for this many columns: what lies around the roster, plus the columns and their gaps.
    // Read on the list itself: a scrolling list keeps roomy columns whatever the rest of the deck does.
    const colW = px(roster ?? root, "--col-w") || 330, gap = px(roster ?? root, "--col-gap") || 12;
    const around = app.offsetWidth - (roster?.clientWidth ?? 0) + px(roster, "padding-left") + px(roster, "padding-right");
    let width = Math.ceil(around + cols * colW + (cols - 1) * gap);
    if (cols === 1 && preferWidth) width = clamp(preferWidth, width, Math.max(width, Math.round(width * 1.5)));
    app.style.width = `${width}px`;
    const delta = drawerDelta(root);
    const height = Math.ceil(app.offsetHeight + delta);
    return { density, cols, width, height, list: (roster?.offsetHeight ?? 0) + delta };
}

/**
 * The "scroll" choice: her thrall cards keep their roomy size and the list scrolls inside a capped height,
 * while everything else (her header, the controls, raise, release) still always fits. The list is never
 * capped below MIN_LIST (or its own length); if even that can't fit, the whole window is drawn smaller.
 */
function measureScroll(app, root, roster, { preferWidth, room }) {
    let best = null;
    const tried = [];
    for (const [density, cols] of SCROLL_LAYOUTS) {
        const m = measureAt(app, root, roster, density, cols, preferWidth);
        tried.push(`${density}x${cols} ${m.width}x${m.height} list ${Math.round(m.list)}`);
        if (m.width > room.w) continue;
        const rest = m.height - m.list, minList = Math.min(m.list, MIN_LIST), roomH = room.h - SLACK;
        m.listMax = Math.max(minList, Math.min(m.list, roomH - rest));
        m.height = Math.ceil(rest + m.listMax);
        m.scale = Math.min(1, roomH / m.height, room.w / m.width);
        m.shown = m.list ? m.listMax / m.list : 1;   // how much of her list shows without scrolling
        // At full size, the layout that shows most of the list wins (a clearly better share, else the earlier,
        // roomier one); short of full size, the one drawn largest.
        const better = !best ? true
            : m.scale >= 1 ? best.scale < 1 || m.shown > best.shown + .08
            : best.scale < 1 && m.scale > best.scale + .01;
        if (better) best = m;
        if (best.scale >= 1 && best.shown >= .999) break;
    }
    if (!best) {
        best = measureAt(app, root, roster, "roomy", 1, 0);
        const rest = best.height - best.list;
        best.listMax = Math.min(best.list, MIN_LIST);
        best.height = Math.ceil(rest + best.listMax);
        best.scale = Math.min(1, (room.h - SLACK) / best.height, room.w / best.width);
    }
    setLayout(root, best.density, best.cols);
    app.style.width = `${best.width}px`;
    if (best.listMax < best.list - .5) root.style.setProperty("--list-max", `${Math.floor(best.listMax)}px`);
    root.classList.toggle("is-overfull", best.scale < MIN_SCALE);
    best.scale = Math.round(Math.max(MIN_SCALE, best.scale) * 1000) / 1000;
    best.tried = tried;
    best.mode = "scroll";
    return best;
}

/** Keep a window of this size and scale fully on screen, near where it was. Without a place yet, centre it a little high. */
export function placeOnScreen({ left, top, width, height, scale = 1 }, room = screenRoom()) {
    const w = width * scale, h = height * scale, m = room.margin;
    if (!Number.isFinite(left)) left = (room.vw - w) / 2;
    if (!Number.isFinite(top)) top = Math.max(m, (room.vh - h) / 2 - room.vh * .04);
    return {
        left: Math.round(clamp(left, m, Math.max(m, room.vw - m - w))),
        top: Math.round(clamp(top, m, Math.max(m, room.vh - m - h)))
    };
}

/**
 * Keeps one deck window fitted. Each render calls fit(); it also follows window resizes and drawers.
 * @param {object} o
 * @param {() => HTMLElement|null} o.app        the window element
 * @param {(pos: object) => void} o.apply       apply { width, height, left, top, scale } (Foundry: setPosition)
 * @param {() => object} [o.where]              the window's current { left, top }
 * @param {() => number} [o.preferWidth]        a width she chose by hand for the one-column deck
 * @param {() => string} [o.mode]               "fit" (everything resizes to fit) or "scroll" (the thrall list scrolls)
 * @param {(root: HTMLElement) => void} [o.fitted]  called after each fit, once the new sizes are in place
 */
export class DeckFitter {
    constructor({ app, apply, where = () => ({}), preferWidth = () => 0, mode = () => "fit", fitted = () => {} }) {
        Object.assign(this, { app, apply, where, preferWidth, mode, fitted });
        this.last = null;
        this._frame = 0;
        this._timer = 0;
        this._onResize = () => this.schedule();
        window.addEventListener("resize", this._onResize);
        // Text measured before a font arrives would be measured wrong: fit again once fonts have loaded.
        this._onFonts = () => this.schedule();
        document.fonts?.ready?.then(this._onFonts);
        document.fonts?.addEventListener?.("loadingdone", this._onFonts);
    }

    /** Measure and apply now. */
    fit() {
        const app = this.app(), root = app?.querySelector(".el-deck");
        if (!app || !root || !app.isConnected) return null;
        // Dress the new deck in its last layout before anything is measured: usually that is already the answer.
        if (this.last) setLayout(root, this.last.density, this.last.cols);
        const room = screenRoom(), mode = this.mode(), preferWidth = this.preferWidth();
        const key = `${mode}|${room.w}x${room.h}|${preferWidth}`;
        const holds = HOLDS.map(q => root.querySelectorAll(q).length);
        const last = mode === "fit" && this.last?.key === key && this.last.fitted
            ? { index: this.last.index, grown: holds.every((n, i) => n >= this.last.holds[i]) } : null;
        const fit = measureFit(app, root, { preferWidth, room, mode, last });
        Object.assign(fit, { key, holds, fitted: fit.scale >= 1 && Number.isInteger(fit.index) });
        const at = this.where() ?? {};
        const pos = { width: fit.width, height: fit.height, scale: fit.scale, ...placeOnScreen({ ...at, ...fit }, room) };
        this.last = fit;
        this.apply(pos);
        this.fitted(root);
        const fade = root.querySelector(".el-roster")?._elFade;
        if (fade) { fade(); requestAnimationFrame(fade); }
        return pos;
    }

    /** Fit at the next frame (several asks in one frame fit once), or after a delay. */
    schedule(delay = 0) {
        clearTimeout(this._timer);
        if (delay) { this._timer = setTimeout(() => this.schedule(0), delay); return; }
        if (this._frame) return;
        this._frame = requestAnimationFrame(() => { this._frame = 0; this.fit(); });
    }

    /** A drawer opened (fit now: the window makes room as it unfolds) or closed (fit once it has folded). */
    drawer(drawer, open, quiet = false) {
        if (open || quiet || !drawer) return this.fit();
        let done = false;
        const finish = () => { if (done) return; done = true; drawer.removeEventListener("transitionend", onEnd); this.fit(); };
        const onEnd = (e) => { if (e.target === drawer && e.propertyName === "grid-template-rows") finish(); };
        drawer.addEventListener("transitionend", onEnd);
        setTimeout(finish, 700);
    }

    destroy() {
        window.removeEventListener("resize", this._onResize);
        document.fonts?.removeEventListener?.("loadingdone", this._onFonts);
        cancelAnimationFrame(this._frame);
        clearTimeout(this._timer);
    }
}

/** The window comes in: a fade with a slight rise and settle. Only opacity and transforms (individual properties, so Foundry's scale is kept). */
export function windowIn(app, quiet) {
    if (quiet || !app?.animate) return;
    app.animate([
        { opacity: 0, translate: "0 10px", scale: ".985" },
        { opacity: 1, translate: "0 0", scale: "1" }
    ], { duration: 240, easing: "cubic-bezier(.16, .8, .3, 1)" });
}

/** The window goes: a quick fade, sinking a little. Resolves when done. */
export function windowOut(app, quiet) {
    if (quiet || !app?.animate) return Promise.resolve();
    const a = app.animate([
        { opacity: 1, translate: "0 0", scale: "1" },
        { opacity: 0, translate: "0 6px", scale: ".985" }
    ], { duration: 190, easing: "cubic-bezier(.5, 0, .75, .5)", fill: "forwards" });
    return a.finished.catch(() => {});
}

/**
 * A scrolling thrall list fades softly at an edge that has more beyond it. Call after each render; the
 * listener lives on the list element, which each render replaces.
 */
export function bindListFade(roster) {
    if (!roster) return;
    const update = () => {
        const more = roster.scrollHeight - roster.clientHeight;
        roster.classList.toggle("fade-top", more > 4 && roster.scrollTop > 2);
        roster.classList.toggle("fade-bottom", more > 4 && roster.scrollTop < more - 2);
    };
    roster.addEventListener("scroll", update, { passive: true });
    roster._elFade = update;
    update();
    requestAnimationFrame(update);
    return update;
}

/** Scroll a capped thrall list just enough to show this element (an opened drawer's card). */
export function revealInList(roster, el, quiet = false) {
    if (!roster || !el || roster.scrollHeight <= roster.clientHeight + 1) return;
    const top = el.offsetTop, bottom = top + el.offsetHeight;
    let to = roster.scrollTop;
    if (bottom > to + roster.clientHeight) to = bottom - roster.clientHeight + 4;
    if (top < to) to = Math.max(0, top - 4);
    if (to !== roster.scrollTop) roster.scrollTo({ top: to, behavior: quiet ? "auto" : "smooth" });
}
