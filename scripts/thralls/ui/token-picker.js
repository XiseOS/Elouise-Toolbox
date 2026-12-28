// The chooser for "which thrall / which target": one card per creature with its portrait, HP and
// distance, instead of a dropdown of names. Hovering a card rings that token on the map; clicking a
// token on the map picks it too. Keys: 1-9 pick, arrows move, Enter picks, Escape cancels.
//
//   const tok = await pickToken({ title: "Body Shield", prompt: "Which thrall takes the blow?",
//                                 tokens: eligible, from: necroToken, confirm: "Sacrifice" });
//   if (!tok) return; // cancelled
//
// With one candidate it returns it straight away (autoPick: false to always ask).

import { tokenPortrait } from "../system/thrall-manager.js";
import { getTokenDistance } from "../spells/spell-helpers.js";
import { createSeal } from "../spells/placement-look.js";
import { clearFloor, floorWorks, layFloor } from "../../nova/aim-floor.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = (s) => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** The star seal, drawn on the map around the token whose card is hovered, with four arcs that close on it. */
export class MapRing {
    constructor() { this.g = null; this.seal = null; this.target = null; this.tick = this.tick.bind(this); }
    show(token) {
        const next = token?.object ?? token ?? null;
        if (next !== this.target) this.since = performance.now();
        this.target = next;
        if (!this.target || !canvas.ready) return this.hide();
        if (!this.g) {
            this.g = new PIXI.Graphics();
            this.g.eventMode = "none";
            (canvas.interface ?? canvas.stage).addChild(this.g);
            canvas.app.ticker.add(this.tick);
        }
        if (this.size !== this.target.w) {
            this.seal?.destroy({ children: true });
            this.size = this.target.w;
            this.g.addChild(this.seal = createSeal(Math.max(this.target.w, this.target.h) * 1.34, { heart: 0, big: this.target.w >= canvas.grid.size * 2.5 }));
        }
    }
    tick() {
        if (!this.g || this.g.destroyed) return;
        const t = this.target;
        this.g.clear();
        if (this.seal) this.seal.visible = !!t && !t.destroyed;
        if (!t || t.destroyed) return clearFloor("pick");
        if (floorWorks()) {
            if (this.seal) this.seal.visible = false;
            return layFloor("pick", { shapes: [{ kind: "mark", x: t.center.x, y: t.center.y, r: Math.min(t.w, t.h) / 2, twice: true, colour: "gold" }] });
        }
        const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, px = 1 / (canvas.stage?.scale?.x || 1);
        const k = still ? 1 : 1 - (1 - Math.min(1, (performance.now() - this.since) / 260)) ** 3, s = still ? 0 : performance.now() / 1000;
        const r = Math.max(t.w, t.h) / 2 * (1.5 - .42 * k), c = t.center;
        this.seal.position.set(c.x, c.y);
        this.seal.update(s * 1.8, 0xf2c25a, .9 * k, px);
        for (const [width, color, alpha] of [[9, 0xb98cff, .18], [5.5, 0x0d0820, .7], [2.8, 0xffe0a0, 1]]) {
            this.g.lineStyle({ width: width * px, color, alpha: alpha * k, cap: PIXI.LINE_CAP.ROUND });
            for (let i = 0; i < 4; i++) {
                const a = Math.PI / 4 + i * Math.PI / 2 + (1 - k) * 1.1;
                this.g.moveTo(c.x + Math.cos(a - .4) * r, c.y + Math.sin(a - .4) * r);
                this.g.arc(c.x, c.y, r, a - .4, a + .4);
            }
        }
    }
    hide() {
        this.target = null;
        clearFloor("pick");
        this.g?.clear();
        if (this.seal) this.seal.visible = false;
    }
    destroy() {
        canvas.app?.ticker?.remove(this.tick);
        clearFloor("pick");
        if (this.g && !this.g.destroyed) this.g.destroy({ children: true });
        this.g = this.seal = null;
        this.size = 0;
    }
}

class TokenPicker extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
        classes: ["elouise-picker", "necro-thrall"],
        window: { resizable: false, minimizable: false },
        position: { width: 440, height: "auto" }
    };

    constructor({ title, prompt, tokens, from, confirm, detail, resolve }) {
        super({ window: { title } });
        this.prompt = prompt;
        this.tokens = tokens;
        this.from = from;
        this.confirm = confirm;
        this.detail = detail;
        this.resolveFn = resolve;
        this.focus = 0;
        this.ring = new MapRing();
        this.onMapDown = this.onMapDown.bind(this);
        this.onKey = this.onKey.bind(this);
    }

    card(t, i) {
        const doc = t.document ?? t;
        const hp = t.actor?.system?.attributes?.hp;
        const pct = hp?.max ? Math.max(0, Math.min(100, Math.round((hp.value / hp.max) * 100))) : null;
        const dist = this.from ? Math.round(getTokenDistance(this.from, t)) : null;
        const disp = doc.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE ? "enemy" : doc.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY ? "ally" : "neutral";
        const extra = this.detail?.(t);
        return `
            <button type="button" class="ep-card ${disp}" data-index="${i}" style="--k:${i}">
                <span class="ep-key">${i < 9 ? i + 1 : ""}</span>
                <img src="${esc(tokenPortrait(doc))}" alt="">
                <span class="ep-body">
                    <span class="ep-name">${esc(doc.name)}</span>
                    ${pct !== null ? `<span class="ep-hp" title="${hp.value} / ${hp.max} HP"><i style="width:${pct}%"></i></span><span class="ep-hp-text">${hp.value} / ${hp.max} HP</span>` : ""}
                    ${extra ? `<span class="ep-extra">${esc(extra)}</span>` : ""}
                </span>
                ${dist !== null ? `<span class="ep-dist">${dist} ft</span>` : ""}
            </button>`;
    }

    async _renderHTML() {
        const el = document.createElement("div");
        el.className = "ep-root";
        el.innerHTML = `
            ${this.prompt ? `<p class="ep-prompt">${this.prompt}</p>` : ""}
            <div class="ep-list">${this.tokens.map((t, i) => this.card(t, i)).join("")}</div>
            <p class="ep-hint"><i class="fas fa-mouse-pointer"></i> or click one on the map · <kbd>1</kbd>–<kbd>${Math.min(9, this.tokens.length)}</kbd> · <kbd>Esc</kbd> cancels</p>`;
        return el;
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result);
        for (const btn of content.querySelectorAll(".ep-card")) {
            const i = Number(btn.dataset.index);
            btn.addEventListener("click", () => this.choose(i));
            btn.addEventListener("mouseenter", () => this.setFocus(i, false));
            btn.addEventListener("focus", () => this.setFocus(i, false));
        }
        this.setFocus(0, false);
    }

    _onFirstRender() {
        canvas.stage?.on("pointerdown", this.onMapDown);
        document.addEventListener("keydown", this.onKey, true);
        requestAnimationFrame(() => this.element?.querySelector(".ep-card")?.focus({ preventScroll: true }));
    }

    setFocus(i, move = true) {
        this.focus = (i + this.tokens.length) % this.tokens.length;
        const cards = [...(this.element?.querySelectorAll(".ep-card") ?? [])];
        cards.forEach((c, n) => c.classList.toggle("focus", n === this.focus));
        if (move) cards[this.focus]?.focus({ preventScroll: true });
        this.ring.show(this.tokens[this.focus]);
    }

    onKey(e) {
        if (!this.rendered) return;
        const typing = e.target?.closest?.("input, textarea, [contenteditable]");
        if (typing && !this.element?.contains(e.target)) return;
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return this.close(); }
        if (/^[1-9]$/.test(e.key) && Number(e.key) <= this.tokens.length) { e.preventDefault(); e.stopPropagation(); return this.choose(Number(e.key) - 1); }
        if (!this.element?.contains(document.activeElement)) return;
        if (["ArrowDown", "ArrowRight"].includes(e.key)) { e.preventDefault(); this.setFocus(this.focus + 1); }
        else if (["ArrowUp", "ArrowLeft"].includes(e.key)) { e.preventDefault(); this.setFocus(this.focus - 1); }
        else if (e.key === "Enter") { e.preventDefault(); this.choose(this.focus); }
    }

    /** A click on the map lands on one of the candidates: pick it. */
    onMapDown(event) {
        if (event.button !== 0 && event.data?.button !== 0) return;
        const p = event.getLocalPosition?.(canvas.stage) ?? event.data?.getLocalPosition?.(canvas.stage);
        if (!p) return;
        const i = this.tokens.findIndex(t => (t.object ?? t)?.bounds?.contains(p.x, p.y));
        if (i >= 0) this.choose(i);
    }

    choose(i) {
        const t = this.tokens[i];
        if (!t) return;
        const fn = this.resolveFn;
        this.resolveFn = null;
        fn?.(t);
        this.close();
    }

    async close(options) {
        canvas.stage?.off("pointerdown", this.onMapDown);
        document.removeEventListener("keydown", this.onKey, true);
        this.ring.destroy();
        const fn = this.resolveFn;
        this.resolveFn = null;
        fn?.(null);
        return super.close(options);
    }
}

/**
 * Ask which of `tokens` (Tokens or TokenDocuments). Resolves to the one picked (same kind as given),
 * or null when cancelled. `from`: a token to measure distance from. `detail(t)`: an extra line per card.
 */
export function pickToken({ title = "Choose", prompt = "", tokens = [], from = null, confirm = null, detail = null, autoPick = true } = {}) {
    const list = tokens.filter(Boolean);
    if (!list.length) return Promise.resolve(null);
    if (list.length === 1 && autoPick) return Promise.resolve(list[0]);
    return new Promise(resolve => new TokenPicker({ title, prompt, tokens: list, from, confirm, detail, resolve }).render({ force: true }));
}
