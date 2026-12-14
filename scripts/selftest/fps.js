// The FPS test (Configure Settings → Elouise Toolbox → Run FPS test): finds what costs frames while her token moves.
// It walks her token back and forth on this screen only (nothing is saved, no one else sees it), each time with one
// suspect switched off, and times every hook and ticker function of every module meanwhile. Everything it swaps in is
// put back afterwards. The report goes to fps-reports/ in this module's folder (or to a download if that fails).

import { pinnedActor } from "../thralls/ui/wheel-pin.js";
import { isSmoothWalk, smoothWalk } from "../thralls/system/smooth-walk.js";
import { suspendSpirits } from "../thralls/system/spirit-form.js";

const MODULE = "elouise-toolbox";
const WALK = 3500;   // ms per round
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(r));
const q = (list, p) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) * p)] : 0; };
const r2 = (n) => Math.round(n * 100) / 100;

/** Puts functions in the place of others and, at the end, puts every one of them back. */
class Swaps {
    list = [];
    swap(obj, key, make) {
        const had = Object.hasOwn(obj, key), old = obj[key];
        if (typeof old !== "function") return;
        const mine = make(old);
        try { obj[key] = mine; } catch { return; }
        if (obj[key] !== mine) return;
        this.list.push(() => { if (obj[key] !== mine) return; if (had) obj[key] = old; else delete obj[key]; });
    }
    restore() { while (this.list.length) { try { this.list.pop()(); } catch (err) { console.warn(`${MODULE} | FPS test:`, err); } } }
}

/** What a function is, as far as can be told from here: its name and the start of its code. */
const label = (fn) => `${fn.name || "(no name)"} :: ${Function.prototype.toString.call(fn).replace(/\s+/g, " ").slice(0, 220)}`;

/** Times for everything that runs while a round is on: name -> { ms, calls }. */
class Meter {
    times = new Map();
    on = false;
    wrap(name, fn) {
        const meter = this;
        return function (...args) {
            if (!meter.on) return fn.apply(this, args);
            const t = performance.now();
            try { return fn.apply(this, args); } finally {
                const e = meter.times.get(name) ?? { ms: 0, calls: 0 };
                e.ms += performance.now() - t; e.calls++;
                meter.times.set(name, e);
            }
        };
    }
    take() { const t = this.times; this.times = new Map(); return t; }
}

/** The graphics card's own time for each frame, where the browser gives it. */
class GpuClock {
    constructor(gl) { this.gl = gl; this.ext = gl.getExtension?.("EXT_disjoint_timer_query_webgl2") ?? null; this.open = []; this.total = 0; this.deep = 0; this.on = false; }
    wrap(fn) {
        const me = this;
        return function (...args) {
            if (!me.on || !me.ext || me.deep) return fn.apply(this, args);
            const query = me.gl.createQuery();
            me.deep++;
            me.gl.beginQuery(me.ext.TIME_ELAPSED_EXT, query);
            try { return fn.apply(this, args); } finally { me.gl.endQuery(me.ext.TIME_ELAPSED_EXT); me.deep--; me.open.push(query); }
        };
    }
    async read() {
        if (!this.ext) return null;
        const { gl } = this;
        for (let i = 0; i < 40 && this.open.length; i++) {
            this.open = this.open.filter(query => {
                if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return true;
                this.total += gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
                gl.deleteQuery(query);
                return false;
            });
            await nextFrame();
        }
        const total = this.total;
        this.total = 0;
        return total;
    }
}

/** A stretch she can walk without crossing a wall, at most four squares: the spot at its far end. */
function walkTo(token) {
    const size = canvas.grid.size, { x, y } = token.document, c = token.center;
    for (const n of [4, 3, 2, 1]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const to = { x: c.x + dx * n * size, y: c.y + dy * n * size };
        if (!canvas.dimensions.sceneRect.contains(to.x, to.y)) continue;
        try { if (token.checkCollision(to)) continue; } catch { continue; }
        return { x: x + dx * n * size, y: y + dy * n * size };
    }
    return null;
}

export async function runFpsTest({ progress = () => {} } = {}) {
    if (!canvas?.ready) throw new Error("Open a scene first.");
    const actor = pinnedActor();
    const token = canvas.tokens.placeables.find(t => t.actor && t.actor.id === actor?.id) ?? canvas.tokens.controlled[0];
    if (!token) throw new Error("Her token isn't on this scene.");
    if (token.movementAnimationPromise) throw new Error("Wait until she stands still.");
    const far = walkTo(token);
    if (!far) throw new Error("She needs a free square next to her to walk.");
    const before = canvas.tokens.controlled.map(t => t.id);
    if (!token.controlled) token.control({ releaseOthers: true });
    await sleep(600);

    const swaps = new Swaps(), meter = new Meter(), gpu = new GpuClock(canvas.app.renderer.gl), off = { others: false, sight: false };
    const smooth = isSmoothWalk(), rounds = [], longScripts = new Map();
    const watcher = (() => {
        try {
            const o = new PerformanceObserver(l => l.getEntries().forEach(e => e.scripts?.forEach(s => {
                const key = `${s.sourceURL || "?"} ${s.sourceFunctionName || ""} [${s.invoker}]`, v = longScripts.get(key) ?? { ms: 0, calls: 0, layout: 0 };
                v.ms += s.duration; v.calls++; v.layout += s.forcedStyleAndLayoutDuration;
                longScripts.set(key, v);
            })));
            o.observe({ type: "long-animation-frame" });
            return o;
        } catch { return null; }
    })();

    const deck = foundry.applications.instances.get("thrall-command-deck");
    try {
        // Every hooked function that isn't waiting for a one-time event.
        for (const [hook, entries] of Object.entries(Hooks.events)) for (const entry of entries) {
            if (entry.once) continue;
            const name = `hook ${hook} :: ${label(entry.fn)}`;
            swaps.swap(entry, "fn", (fn) => {
                const timed = meter.wrap(name, fn);
                return hook === "refreshToken" ? function (...args) { if (!off.others) return timed.apply(this, args); } : timed;
            });
        }
        // Every function on the frame's ticker.
        for (let l = canvas.app.ticker._head?.next; l; l = l.next) if (l.fn) {
            const name = `ticker ${l.priority} ${l.context?.constructor?.name ?? ""} :: ${label(l.fn)}`;
            swaps.swap(l, "emit", (fn) => meter.wrap(name, fn));   // not its fn: ticker.remove looks for that
        }
        // Foundry's own big steps (each includes what it calls).
        const steps = [[token, "initializeSources"], [token, "initializeVisionSource"], [token, "initializeLightSource"], [token, "applyRenderFlags"], [token, "_onAnimationUpdate"],
            [canvas.perception, "applyRenderFlags"], [canvas.visibility, "refresh"], [canvas.visibility, "refreshVisibility"], [canvas.visibility, "testVisibility"], [canvas.visibility, "restrictVisibility"], [canvas.visibility, "commitFog"],
            [canvas.effects, "refreshLighting"], [canvas.effects, "refreshVisionSources"], [canvas.effects, "refreshLightSources"], [canvas.effects, "initializeVisionSources"],
            [canvas.primary, "update"], [canvas.primary, "render"], [canvas.effects, "render"], [canvas.environment, "render"], [canvas.interface, "render"], [canvas.tokens, "render"], [canvas.visibility, "render"], [canvas.overlay, "render"], [canvas.rendered, "render"],
            [canvas.fog, "commit"], [canvas.fog, "save"], [canvas.masks?.occlusion, "render"], [canvas.masks?.vision, "render"], [canvas.masks?.depth, "render"]];
        for (const [obj, key] of steps) if (obj) swaps.swap(obj, key, (fn) => meter.wrap(`core ${obj.constructor.name}.${key}`, fn));
        swaps.swap(token, "initializeSources", (fn) => function (...args) { if (!off.sight) return fn.apply(this, args); });
        swaps.swap(canvas.app.renderer, "render", (fn) => gpu.wrap(meter.wrap("core renderer.render", fn)));

        const round = async (name, who, to) => {
            progress(name, rounds.length);
            await sleep(400);
            const home = { x: who.document.x, y: who.document.y }, frames = [];
            meter.take();
            let last = performance.now(), going = true;
            const loop = () => { if (!going) return; const n = performance.now(); frames.push(n - last); last = n; requestAnimationFrame(loop); };
            requestAnimationFrame(loop);
            let work = 0, t0 = 0;
            const start = () => { t0 = performance.now(); }, stop = () => { work += performance.now() - t0; };
            canvas.app.ticker.add(start, null, 1e6); canvas.app.ticker.add(stop, null, -1e6);
            meter.on = gpu.on = true;
            const end = performance.now() + WALK;
            try {
                if (to) for (let out = true; performance.now() < end; out = !out) await who.animate(out ? to : home, { duration: 700, movementSpeed: undefined });
                else await sleep(WALK);
            } finally {
                meter.on = gpu.on = going = false;
                canvas.app.ticker.remove(start); canvas.app.ticker.remove(stop);
                if (to) await who.animate(home, { duration: 0 });
            }
            const n = frames.length || 1, card = await gpu.read();
            rounds.push({
                name, frames: n, fps: r2(1000 * n / frames.reduce((a, b) => a + b, 0)), msMedian: r2(q(frames, .5)), ms95: r2(q(frames, .95)), msMax: r2(q(frames, 1)),
                tickerMsPerFrame: r2(work / n), gpuMsPerFrame: card === null ? null : r2(card / n),
                top: [...meter.take()].map(([what, e]) => ({ what, msPerFrame: r2(e.ms / n), calls: e.calls })).filter(e => e.msPerFrame >= .02).sort((a, b) => b.msPerFrame - a.msPerFrame).slice(0, 45)
            });
        };

        await round("Standing still", token, null);
        await round("Walking, everything on", token, far);
        smoothWalk(false);
        await round("Walking, with \"Smoother token movement\" off", token, far);
        smoothWalk(smooth);
        suspendSpirits(true);
        await round("Walking, without her spirit form", token, far);
        if (deck?.rendered) {
            deck.element.style.display = "none"; deck.motion.stop(); deck.energy.stop();
            await round("Walking, without spirit form and Command Deck", token, far);
            deck.element.style.display = "";
        }
        suspendSpirits(false);
        off.sight = true;
        await round("Walking, without recalculating her sight", token, far);
        off.sight = false; off.others = true;
        await round("Walking, without any module's token-refresh code", token, far);
        off.others = false;
        const other = canvas.tokens.placeables.find(t => t !== token && t.isOwner && t.visible && t.hasSight && !t.document.hidden && walkTo(t));
        if (other) {
            other.control({ releaseOthers: true });
            await sleep(600);
            await round("Another token walking", other, walkTo(other));
            token.control({ releaseOthers: true });
            await sleep(600);
        }
        await round("Walking, everything on (again)", token, far);
    } finally {
        meter.on = gpu.on = off.sight = off.others = false;
        swaps.restore();
        watcher?.disconnect();
        smoothWalk(smooth);
        suspendSpirits(false);
        if (deck?.rendered) { deck.element.style.display = ""; deck.render({ force: false }); }
        token.document.reset();
        token.renderFlags.set({ refresh: true });
        token.initializeSources();
        canvas.tokens.releaseAll();
        for (const id of before) canvas.tokens.get(id)?.control({ releaseOthers: false });
    }

    const { renderer } = canvas.app, dbg = renderer.gl.getExtension("WEBGL_debug_renderer_info");
    const core = (k) => { try { return game.settings.get("core", k); } catch { return undefined; } };
    return {
        at: new Date().toISOString(), foundry: game.version, system: game.system.version, gm: game.user.isGM,
        card: dbg ? renderer.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "unknown", browser: navigator.userAgent.replace(/^.*?(Chrome|Firefox|Version)\//, "$1/"),
        picture: { width: renderer.width, height: renderer.height, resolution: renderer.resolution, zoom: r2(canvas.stage.scale.x), performanceMode: canvas.performance?.mode, msaa: canvas.performance?.msaa, smaa: canvas.performance?.smaa, maxFPS: core("maxFPS"), visionAnimation: core("visionAnimation"), lightAnimation: core("lightAnimation") },
        scene: { grid: canvas.grid.size, walls: canvas.walls?.placeables.length, lights: canvas.lighting?.placeables.length, tokens: canvas.tokens.placeables.length, tiles: canvas.tiles?.placeables.length, visionSources: canvas.effects.visionSources.size, primaryObjects: canvas.primary.children.length, tokenArt: [token.texture?.width, token.texture?.height] },
        deckOpen: !!deck?.rendered, smoothWalk: smooth, rounds,
        longFrames: [...longScripts].map(([what, e]) => ({ what, ms: Math.round(e.ms), calls: e.calls, layoutMs: Math.round(e.layout) })).sort((a, b) => b.ms - a.ms).slice(0, 30)
    };
}

/** Into the module's folder, where the one who mends it can read it; else as a download. Returns where it went. */
async function save(report) {
    const name = `fps-${report.at.replace(/[:.]/g, "-")}.json`, text = JSON.stringify(report, null, 1);
    try {
        const picker = foundry.applications.apps.FilePicker.implementation;
        const done = await picker.upload("data", `modules/${MODULE}/fps-reports`, new File([text], name, { type: "application/json" }), {}, { notify: false });
        if (done?.path) return done.path;
    } catch (err) { console.warn(`${MODULE} | FPS report not saved in the module folder:`, err); }
    foundry.utils.saveDataToFile(text, "application/json", name);
    return `your downloads, as ${name}`;
}

const { ApplicationV2 } = foundry.applications.api;
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

export class FpsTestApp extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: "elouise-fps-test",
        classes: ["elouise-selftest"],
        window: { title: "Elouise Toolbox FPS test", icon: "fas fa-gauge-high" },
        position: { width: 520, height: "auto", top: 60, left: 120 },
        actions: { start: FpsTestApp.#start }
    };

    state = { say: null, report: null, where: "", running: false };

    async _renderHTML() {
        const { say, report, where, running } = this.state, div = document.createElement("div");
        div.className = "elouise-selftest-body";
        const rows = report?.rounds.map(r => `<tr><td>${esc(r.name)}</td><td>${Math.round(r.fps)}</td><td>${r.tickerMsPerFrame}</td><td>${r.gpuMsPerFrame ?? "?"}</td></tr>`).join("");
        div.innerHTML = `${report ? `<p><b>Done.</b> Report saved to ${esc(where)}</p>
            <table><thead><tr><th>Round</th><th>FPS</th><th>Computer ms</th><th>Graphics ms</th></tr></thead><tbody>${rows}</tbody></table>`
            : `<p>Walks Elouise back and forth for about 40 seconds, with one suspect switched off each time, to find what costs FPS.</p>
            <ul class="st-notes"><li>Only you see it. Nothing is saved and she ends where she started.</li>
            <li>Set things up as when it lags: same scene, same zoom, and the Command Deck open if it was open then.</li>
            <li>Don't click or move the map while it runs, and keep Foundry in front.</li></ul>`}
            ${say ? `<p class="st-summary">${esc(say)}</p>` : ""}
            <footer class="st-footer"><button type="button" data-action="start" ${running ? "disabled" : ""}><i class="fas fa-play"></i> ${report ? "Run again" : "Start"}</button></footer>`;
        return div;
    }
    _replaceHTML(result, content) { content.replaceChildren(result); }

    static async #start() {
        if (this.state.running) return;
        foundry.applications.instances.get("settings-config")?.close();
        this.state = { say: "Starting…", report: null, where: "", running: true };
        await this.render();
        try {
            const report = await runFpsTest({ progress: (name, i) => { const p = this.element?.querySelector(".st-summary"); if (p) p.textContent = `${i + 1}. ${name}…`; } });
            this.state = { say: null, report, where: await save(report), running: false };
        } catch (err) {
            console.error(`${MODULE} | FPS test failed:`, err);
            this.state = { say: `It stopped: ${err.message}`, report: null, where: "", running: false };
        }
        if (this.rendered) this.render();
    }
}

export function registerFpsTest() {
    game.settings.registerMenu(MODULE, "fpsTest", {
        name: "FPS test",
        label: "Run FPS test",
        hint: "Finds what lowers the frame rate while Elouise moves. Takes about 35 seconds; only you see it, and nothing is changed.",
        icon: "fas fa-gauge-high",
        type: FpsTestApp,
        restricted: false
    });
}
