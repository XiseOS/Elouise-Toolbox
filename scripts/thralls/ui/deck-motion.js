// The Command Deck's movement: petals and motes of her light, the strings that tie each thrall to her,
// and the moments (a command, a spent Focus Point, a thrall raised or released).
//
// The deck re-renders often (every token move), and each render replaces its HTML. So the state lives
// here, on the deck, and attach() hands it the new elements after each render: particles keep falling,
// strings keep swaying, a thrall that was being pulled is still pulled. Nothing restarts.
//
// Everything is slow and eased; nothing blinks. "Quiet" (the client setting, or the system's reduced
// motion) stops the loops and particles; the deck still works the same.

const rand = (a, b) => a + Math.random() * (b - a);
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const SVGNS = "http://www.w3.org/2000/svg";
const REDUCED = window.matchMedia?.("(prefers-reduced-motion: reduce)");

// Where her string meets the spine and the card, in a roster column's own pixels (each column has its own spine).
const SPINE_X = 9, TIE_X = 26, TIE_Y = 26, SLACK = 4;
// How long a Hit Point change takes on the bar (and its pale trace, which waits a little first).
const HP_MS = 520, HP_TRACE_MS = 700, HP_TRACE_DELAY = 380;

/** One canvas of particles. Particles keep their state when the canvas element is swapped. */
class ParticleLayer {
    constructor(petals) { this.petals = petals; this.items = []; this.canvas = null; this.g = null; this.w = 0; this.h = 0; }

    bind(canvas, box) {
        this.canvas = canvas;
        this.g = canvas?.getContext("2d") ?? null;
        this.fit(box);
    }

    fit(box) {
        if (!this.canvas || !box) return;
        const d = window.devicePixelRatio || 1;
        this.w = box.clientWidth; this.h = box.clientHeight;
        this.canvas.width = Math.round(this.w * d); this.canvas.height = Math.round(this.h * d);
        this.g.setTransform(d, 0, 0, d, 0, 0);
    }

    add(p) {
        this.items.push(Object.assign({ age: 0, rot: 0, vr: 0, vx: 0, vy: 0, sway: 0, swayT: rand(0, 6.28), fadeIn: .25, fadeOut: .35, alpha: 1 }, p));
    }

    step(dt) {
        const g = this.g;
        if (!this.items.length && this.clean === g) return;   // nothing in the air and the canvas already empty
        this.items = this.items.filter(p => p.age < p.life);
        if (!g) return;
        g.clearRect(0, 0, this.w, this.h);
        this.clean = this.items.length ? null : g;
        for (const p of this.items) {
            p.age += dt; p.swayT += dt * (p.swaySpeed || .9);
            p.vy += (p.gy || 0) * dt;
            p.x += (p.vx + Math.cos(p.swayT) * p.sway) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
            const t = p.age / p.life;
            // In at the start, out at the end: nothing pops.
            const a = p.alpha * Math.min(1, t / p.fadeIn) * Math.min(1, (1 - t) / p.fadeOut);
            if (a <= 0) continue;
            g.save(); g.globalAlpha = a; g.translate(p.x, p.y);
            if (p.kind === "petal") {
                const img = this.petals[p.img];
                if (img?.complete && img.naturalWidth) {
                    g.rotate(p.rot);
                    const s = p.size / Math.max(img.naturalWidth, img.naturalHeight);
                    g.drawImage(img, -img.naturalWidth * s / 2, -img.naturalHeight * s / 2, img.naturalWidth * s, img.naturalHeight * s);
                }
            } else {
                g.globalCompositeOperation = "lighter";
                const grad = g.createRadialGradient(0, 0, 0, 0, 0, p.size);
                grad.addColorStop(0, p.core || "rgba(255,246,220,1)");
                grad.addColorStop(.35, p.mid || "rgba(233,201,135,.55)");
                grad.addColorStop(1, "rgba(233,201,135,0)");
                g.fillStyle = grad; g.beginPath(); g.arc(0, 0, p.size, 0, 6.283); g.fill();
            }
            g.restore();
        }
    }
}

export class DeckMotion {
    /** @param {string} art  folder of the deck art, ending in "/" */
    constructor(art) {
        this.art = art;
        this.petals = [1, 2, 3, 4].map(n => Object.assign(new Image(), { src: `${art}petal-${n}.webp` }));
        this.ambient = new ParticleLayer(this.petals);
        this.fx = new ParticleLayer(this.petals);
        this.threads = new Map();     // token id -> { slack, target, taut, phase, release, path, el, y }
        this.pulled = new Map();      // token id -> { until, color }
        this.hp = new Map();          // token id -> { from, to, t0 } (fractions), so a change animates across redraws
        this.spines = [];             // one spine path per roster column
        this.root = null;
        this.quietSetting = false;
        this._petalClock = 1.5;
        this._moteClock = 0;
        this._raf = null;
        this._last = 0;
        this._resize = new ResizeObserver(() => { this.ambient.fit(this.root); this.fx.fit(this.root); });
    }

    get quiet() {
        return this.quietSetting || !!REDUCED?.matches;
    }

    /**
     * Take over the freshly rendered deck.
     * @param {HTMLElement} root     the .el-deck element
     * @param {Set<string>} arriving token ids that are new since the last render
     */
    attach(root, { arriving = new Set() } = {}) {
        if (this.root) this._resize.unobserve(this.root);
        this.root = root;
        this.roster = root.querySelector(".el-roster");
        this.svg = root.querySelector(".el-strings");
        this.spine = root.querySelector(".el-strings .spine");
        this.spines = this.spine ? [this.spine] : [];
        this.ambient.bind(root.querySelector(".el-ambient"), root);
        this.fx.bind(root.querySelector(".el-fx"), root);
        this._resize.observe(root);

        // One string per thrall card; carry over each one's slack and sway from the last render.
        const seen = new Set();
        for (const el of root.querySelectorAll(".el-thrall")) {
            const id = el.dataset.tokenId;
            seen.add(id);
            const path = document.createElementNS(SVGNS, "path");
            // (The card's range class is is-near/is-mid/is-far: a bare "far" is Font Awesome's own class and would restyle the card.)
            path.setAttribute("class", `string ${[...el.classList].find(c => ["is-near", "is-mid", "is-far"].includes(c))?.slice(3) ?? "near"}`);
            this.svg?.append(path);
            const old = this.threads.get(id);
            const th = old ? Object.assign(old, { path, el, release: 0 }) : { slack: SLACK, target: SLACK, taut: false, phase: Math.random() * 6.28, release: 0, path, el, y: 0 };
            this.threads.set(id, th);

            const pull = this.pulled.get(id);
            if (pull && pull.until > performance.now()) el.classList.add("pulled", ...(pull.color === "lav" ? ["lav"] : []));

            this._animateHp(id, el.querySelector(".el-hp"));

            if (arriving.has(id)) {
                el.classList.add("arriving");
                el.addEventListener("animationend", e => { if (e.animationName === "el-rise") el.classList.remove("arriving"); });
                if (!this.quiet) this._drawIn(path);
            }
        }
        for (const id of this.threads.keys()) if (!seen.has(id)) { this.threads.delete(id); this.hp.delete(id); }
        this._layoutStrings(performance.now() / 1000, 0);
        this.start();
    }

    start() {
        if (this._raf) return;
        this._last = performance.now();
        const frame = now => {
            this._raf = requestAnimationFrame(frame);
            // 60 frames a second are plenty for drifting petals, whatever the screen can do.
            if (document.hidden || !this.root?.isConnected || now - this._last < 14) return;
            const dt = Math.min(.05, (now - this._last) / 1000); this._last = now;
            // Her painted strings (deck-energy.js) stand in for these: nothing to move while they are hidden.
            if (this.root.classList.contains("unpainted")) this._layoutStrings(now / 1000, dt);
            this._ambientTick(dt);
            this.ambient.step(dt); this.fx.step(dt);
        };
        this._raf = requestAnimationFrame(frame);
    }

    stop() {
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = null;
        this._resize.disconnect();
    }

    // ---------------------------------------------------------------- strings

    _stringPath(x, y, slack, swing, release) {
        // From the spine a little above the tie, curving out to the knot on the card.
        const sx = x + SPINE_X, sy = y - 13;
        const ex = x + TIE_X - release * 14, ey = y - release * 10;
        return `M ${sx} ${sy} C ${sx + 1} ${sy + 6 + slack}, ${ex - 7 + swing} ${ey + slack * .8}, ${ex} ${ey}`;
    }

    _layoutStrings(t, dt) {
        if (!this.roster || !this.svg) return;
        // Read every position first, then write: one layout per frame at most.
        const cols = new Map();   // column x -> its lowest tie
        for (const th of this.threads.values()) {
            const card = th.el;
            if (!card.isConnected) continue;
            const slot = card.parentElement;
            th.x = slot.offsetLeft;
            th.y = slot.offsetTop + TIE_Y;
            cols.set(th.x, Math.max(cols.get(th.x) ?? 0, slot.offsetTop + slot.offsetHeight));
        }
        // As tall as the cards reach (a scrolling list included), never the roster's own scrollHeight: the strings'
        // svg is in it and would keep it as tall as it once was.
        const h = Math.max(this.roster.clientHeight, ...cols.values());
        if (!cols.size) cols.set(0, h);
        this.svg.setAttribute("height", h); this.svg.style.height = `${h}px`;
        // One spine per column, each running down to just past its last card.
        const xs = [...cols.keys()].sort((a, b) => a - b);
        while (this.spines.length < xs.length && this.spine) {
            const extra = this.spine.cloneNode(false);
            this.svg.insertBefore(extra, this.spine.nextSibling);
            this.spines.push(extra);
        }
        const sw = this.quiet ? 0 : Math.sin(t * .7) * .8;
        this.spines.forEach((sp, i) => {
            const x = xs[i];
            if (x === undefined) { sp.setAttribute("d", ""); return; }
            const bottom = Math.max(0, Math.min(h, cols.get(x)) - 4);
            const sx = x + SPINE_X;
            sp.setAttribute("d", `M ${sx} 0 C ${sx + sw} ${bottom * .33}, ${sx - sw} ${bottom * .66}, ${sx} ${bottom}`);
        });
        for (const th of this.threads.values()) {
            if (!th.el.isConnected) continue;
            // Slack eases toward its target: quickly when pulled taut, slowly when let back down.
            th.slack += (th.target - th.slack) * Math.min(1, (th.taut ? 9 : 2) * dt);
            const swing = this.quiet ? 0 : Math.sin(t * .9 + th.phase) * 1.4;
            th.path.setAttribute("d", this._stringPath(th.x ?? 0, th.y, th.slack, swing, th.release));
        }
    }

    /** A thrall's Hit Points changed since the last redraw: the bar slides to the new value, a pale trace following. */
    _animateHp(id, bar) {
        if (!bar) return;
        const to = parseFloat(bar.style.getPropertyValue("--hp"));
        if (!Number.isFinite(to)) return;
        const now = performance.now();
        let st = this.hp.get(id);
        if (!st) { this.hp.set(id, { from: to, to, t0: 0 }); return; }
        if (st.to !== to) { st = { from: st.to, to, t0: now }; this.hp.set(id, st); }
        const age = now - st.t0;
        if (this.quiet || st.from === st.to || age > HP_TRACE_DELAY + HP_TRACE_MS) return;
        // Redrawn mid-change (the deck redraws as tokens move): carry on from where it was.
        const run = (el, ms, delay) => {
            if (!el) return;
            const a = el.animate([{ transform: `scaleX(${st.from})` }, { transform: `scaleX(${st.to})` }],
                { duration: ms, delay, easing: "cubic-bezier(.16, .8, .3, 1)", fill: "backwards" });
            a.currentTime = age;
        };
        run(bar.querySelector("i"), HP_MS, 0);
        run(bar.querySelector("b"), HP_TRACE_MS, st.to < st.from ? HP_TRACE_DELAY : 0);
    }

    _drawIn(path) {
        path.style.opacity = "0";
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (!path.isConnected) return;
            const L = path.getTotalLength() || 30;
            path.style.opacity = "";
            path.animate([{ strokeDasharray: `0 ${L}` }, { strokeDasharray: `${L} 0` }], { duration: 700, easing: "cubic-bezier(.33,0,.2,1)" });
        }));
    }

    /** The deck's first render: strings fade in as their cards rise one after another. */
    opening() {
        if (this.quiet) return;
        [...this.threads.values()].forEach((th, i) => {
            const delay = 260 + Math.min(i, 14) * 35;
            th.path.animate([{ opacity: 0 }, { opacity: 0, offset: delay / 900 }, { opacity: 1 }], { duration: 900, easing: "ease-out" });
        });
    }

    // --------------------------------------------------------------- moments

    /** Centre of an element, in the deck's own pixels. */
    _at(el) {
        const d = this.root.getBoundingClientRect(), r = el.getBoundingClientRect();
        const s = d.width / this.root.offsetWidth || 1;   // the window may be drawn smaller (deck-fit.js)
        return { x: (r.left - d.left + r.width / 2) / s, y: (r.top - d.top + r.height / 2) / s };
    }

    petalFall(x, y, n = 3) {
        if (this.quiet) return;
        for (let i = 0; i < n; i++) this.fx.add({ kind: "petal", img: (Math.random() * 4) | 0, x: x + rand(-4, 4), y: y + rand(-3, 3), vx: rand(-14, 14), vy: rand(6, 14), gy: 10, size: rand(8, 12), rot: rand(0, 6.28), vr: rand(-1.2, 1.2), sway: rand(6, 12), life: rand(2.2, 3), alpha: .9, fadeIn: .1, fadeOut: .5 });
    }

    motes(x, y, n = 6, { color = "gold", spread = 10, rise = 16 } = {}) {
        if (this.quiet) return;
        const lav = color === "lav";
        for (let i = 0; i < n; i++) this.fx.add({ kind: "mote", x: x + rand(-spread, spread), y: y + rand(-spread / 2, spread / 2), vx: rand(-6, 6), vy: -rand(rise * .5, rise), size: rand(2.5, 5), sway: rand(3, 7), life: rand(1.2, 2), alpha: .9, fadeIn: .2, fadeOut: .6,
            core: lav ? "rgba(246,240,255,1)" : undefined, mid: lav ? "rgba(201,180,255,.55)" : undefined });
    }

    motesAt(el, opts) { if (el && this.root) { const p = this._at(el); this.motes(p.x, p.y, opts?.n ?? 6, opts); } }

    _ambientTick(dt) {
        if (this.quiet) { this.ambient.items.length = 0; return; }
        this._petalClock -= dt; this._moteClock -= dt;
        const petals = this.ambient.items.filter(p => p.kind === "petal").length;
        if (this._petalClock <= 0 && petals < 5) {
            this._petalClock = rand(2.5, 4.5);
            this.ambient.add({ kind: "petal", img: (Math.random() * 4) | 0, x: rand(0, this.ambient.w), y: -12, vx: rand(4, 10), vy: rand(9, 14), size: rand(8, 13), rot: rand(0, 6.28), vr: rand(-.5, .5), sway: rand(8, 14), swaySpeed: rand(.4, .7), life: rand(18, 26), alpha: rand(.35, .55), fadeIn: .1, fadeOut: .25 });
        }
        if (this._moteClock <= 0 && this.ambient.items.length < 16) {
            this._moteClock = rand(.7, 1.3);
            this.ambient.add({ kind: "mote", x: rand(10, Math.max(20, this.ambient.w - 10)), y: rand(40, 220), vx: rand(-2, 2), vy: -rand(3, 7), size: rand(1.5, 3), sway: rand(2, 5), swaySpeed: rand(.3, .6), life: rand(6, 10), alpha: rand(.3, .6), fadeIn: .35, fadeOut: .45 });
        }
    }

    /** A mote of her light runs down the spine and along the string to the card, with a short trail. */
    _runMote(th, color) {
        return new Promise(resolve => {
            if (this.quiet || !th?.path?.isConnected) return resolve();
            const top = this.roster.scrollTop;
            const guide = document.createElementNS(SVGNS, "path");
            const sx = (th.x ?? 0) + SPINE_X;
            const d = th.path.getAttribute("d").replace(/^M\s*[\d.-]+\s+([\d.-]+)/, (m, y) => `M ${sx} ${top} L ${sx} ${y}`);
            guide.setAttribute("d", d); guide.setAttribute("fill", "none");
            this.svg.append(guide);
            const L = guide.getTotalLength();
            const dots = [0, 1, 2, 3].map(i => {
                const c = document.createElementNS(SVGNS, "circle");
                c.setAttribute("class", `mote${color === "lav" ? " lav" : ""}`); c.setAttribute("r", 2.6 - i * .5);
                c.style.opacity = "0";
                this.svg.append(c); return c;
            });
            const dur = 650 + Math.min(500, Math.max(0, th.y - top) * 1.2);
            const t0 = performance.now();
            const tick = now => {
                const t = Math.min(1, (now - t0) / dur);
                if (guide.isConnected) dots.forEach((c, i) => {
                    const p = guide.getPointAtLength(Math.max(0, easeInOut(t) - i * .035) * L);
                    c.setAttribute("cx", p.x); c.setAttribute("cy", p.y);
                    c.style.opacity = String((1 - i * .25) * Math.min(1, t * 6) * (t > .9 ? (1 - t) / .1 : 1));
                });
                if (t < 1 && guide.isConnected) requestAnimationFrame(tick);
                else { dots.forEach(c => c.remove()); guide.remove(); resolve(); }
            };
            requestAnimationFrame(tick);
        });
    }

    /**
     * Her command reaching a thrall: the string pulls taut, her light runs down it, the card lifts a little
     * with a warm edge, then is let back down. Runs beside the game action; never holds it up.
     * @param {"gold"|"lav"} color  gold for Strikes and Charges, lavender for grave spells
     */
    async command(tokenId, color = "gold") {
        const th = this.threads.get(tokenId);
        if (th) { th.taut = true; th.target = -1; }
        await this._runMote(th, color);
        this.pulled.set(tokenId, { until: performance.now() + 650, color });
        const el = this._card(tokenId);
        if (el) {
            el.classList.toggle("lav", color === "lav");
            el.classList.add("pulled");
            const knot = el.querySelector(".el-knot");
            if (knot && !this.quiet) {
                const k = this._at(knot);
                if (color === "lav") { this.motes(k.x + 6, k.y, 7, { color: "lav", spread: 8, rise: 18 }); this.petalFall(k.x + 10, k.y - 4, 2); }
                else this.motes(k.x + 6, k.y, 6, { spread: 8, rise: 16 });
            }
        }
        await new Promise(r => setTimeout(r, 650));
        this._card(tokenId)?.classList.remove("pulled");
        const now = this.threads.get(tokenId);
        if (now) { now.taut = false; now.target = SLACK; }
    }

    /**
     * Release a thrall whose token is gone: the string lets go and drifts back to the spine, the knot drops
     * petals, the body sinks into the dark and the gap closes. Resolves when it is safe to re-render.
     */
    release(tokenId) {
        const el = this._card(tokenId);
        const slot = el?.parentElement;
        if (!slot || slot.classList.contains("leaving")) return Promise.resolve();
        const th = this.threads.get(tokenId);
        const knot = el.querySelector(".el-knot");
        if (knot && !this.quiet) { const k = this._at(knot); this.petalFall(k.x, k.y, 2); }
        if (th && !this.quiet) {
            const t0 = performance.now();
            const tick = now => {
                const p = Math.min(1, (now - t0) / 520);
                th.release = easeInOut(p); th.path.style.opacity = String(1 - p);
                if (p < 1 && th.path.isConnected) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        }
        slot.classList.add("leaving");
        return new Promise(r => setTimeout(r, this.quiet ? 0 : 700));
    }

    /** Focus Points changed: a spent flower closes and drops petals; a restored one opens with a ring of light. */
    focusChanged(before, after) {
        if (!this.root || before === after) return;
        this.root.querySelectorAll(".el-flower").forEach(b => {
            const i = Number(b.dataset.index);
            const wasOpen = i <= before, isOpen = i <= after;
            if (wasOpen === isOpen) return;
            // Show the old state for one frame so the change is seen, then let the CSS carry it across.
            b.classList.toggle("is-open", wasOpen); b.classList.toggle("is-closed", !wasOpen);
            void b.offsetWidth;
            b.classList.toggle("is-open", isOpen); b.classList.toggle("is-closed", !isOpen);
            if (this.quiet) return;
            const p = this._at(b);
            if (!isOpen) this.petalFall(p.x, p.y, 3);
            else { b.classList.remove("blooming"); void b.offsetWidth; b.classList.add("blooming"); this.motes(p.x, p.y, 5, { spread: 6, rise: 12 }); }
        });
    }

    /** Slide a light (the attack bead, the damage type) under the chosen button. */
    static slideTo(light, btn, { instant = false } = {}) {
        if (!light || !btn) return;
        if (instant) light.style.transition = "none";
        light.style.left = `${btn.offsetLeft}px`; light.style.width = `${btn.offsetWidth}px`;
        const c = btn.style.getPropertyValue("--c");
        if (c) light.style.setProperty("--c", c);
        if (instant) { void light.offsetWidth; light.style.transition = ""; }
    }

    /** After the deck has changed size or density: put every light back under its button. */
    static settleLights(root) {
        const put = (light, btn) => { if (light && btn && (light.style.left !== `${btn.offsetLeft}px` || light.style.width !== `${btn.offsetWidth}px`)) DeckMotion.slideTo(light, btn, { instant: true }); };
        put(root.querySelector(".el-bead-light"), root.querySelector(".el-bead[aria-pressed='true']"));
        for (const row of root.querySelectorAll(".el-dmg")) put(row.querySelector(".el-dmg-light"), row.querySelector("[data-dmg][aria-pressed='true']"));
    }

    _card(tokenId) {
        return this.root?.querySelector(`.el-thrall[data-token-id="${CSS.escape(tokenId)}"]`) ?? null;
    }
}

/** Hold a button down until it confirms; let go early and it drains back. */
export function holdToConfirm(btn, onConfirm, ms = 800) {
    if (!btn) return;
    let timer = null;
    const start = e => {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault?.();
        btn.classList.add("holding");
        timer = setTimeout(() => { timer = null; btn.classList.remove("holding"); onConfirm(); }, ms);
    };
    const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } btn.classList.remove("holding"); };
    btn.addEventListener("pointerdown", start);
    for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) btn.addEventListener(ev, cancel);
    btn.addEventListener("keydown", e => { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(e); });
    btn.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") cancel(); });
    // A plain click (without holding) does nothing, so say what to do.
    btn.addEventListener("click", e => e.preventDefault());
}
