// Elouise Toolbox self-test: the machinery the tests run on.
//
// It runs the module's real code, the way a GM would: it clicks the real Command Deck and chat card buttons,
// answers the dialogs that come up, and clicks the map where a spell asks for a placement. Everything happens
// on a temporary scene with copies of the chosen necromancer and some test creatures, and is removed afterwards.
//
// While a test runs it records every console error and warning, uncaught error, pop-up notification and dialog,
// so the report says not only what failed but what was on screen at the time.
//
// Only the GM path is covered: a player's requests go through the GM over the socket, and one client can't be both.

import { prepareThrallPayload } from "../thralls/system/thrall-manager.js";
import { executeSpawn } from "../thralls/system/socket.js";
import { buildOwnerMap } from "../thralls/spells/spell-helpers.js";

export const MODULE_ID = "elouise-toolbox";
export const TAG = "[Self-test]";
const GRID = 100;
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class SkipSignal extends Error {}
class FailSignal extends Error {}

/** Short, readable text for anything that reached the console or a notification. */
function describe(value) {
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (typeof value === "string") return value;
    try { return JSON.stringify(value)?.slice(0, 300) ?? String(value); } catch { return String(value); }
}
function stackOf(args) {
    const err = args.find(a => a instanceof Error);
    const stack = err?.stack ?? new Error().stack ?? "";
    return stack.split("\n").slice(1).map(l => l.trim().replace(/^at\s+/, "")).filter(l => !/selftest\/harness\.js/.test(l)).slice(0, 5).join("\n");
}
// Whose error it is: the first module file in the stack decides (Foundry's "Detected packages" line
// names every module on the stack, ours included, so it says nothing). With no module file in the
// stack, the message text decides.
const isOurs = (text, stack) => {
    const owner = String(stack ?? "").match(/\/modules\/([\w-]+)\//)?.[1];
    if (owner) return owner === MODULE_ID;
    const own = String(text ?? "").replace(/\[Detected \d+ packages?:[^\]]*\]/g, "");
    return /Elouise|Necromancer Thrall Helper|AoE Easy Resolve/i.test(own);
};

const CANCEL_KEY = /^(cancel|no|close|abort|back)$/i;
const CANCEL_TEXT = /^\s*(cancel|no|close|back)\b/i;

/** The world documents the module can create while it works, watched to tell when things have settled. */
const ACTIVITY_HOOKS = [
    "createToken", "updateToken", "deleteToken", "createActor", "updateActor", "deleteActor",
    "createItem", "updateItem", "deleteItem", "createActiveEffect", "deleteActiveEffect",
    "createChatMessage", "updateChatMessage", "deleteChatMessage", "renderChatMessageHTML",
    "createRegion", "updateRegion", "deleteRegion", "createDrawing", "deleteDrawing",
    "createCombat", "updateCombat", "deleteCombat", "renderApplication", "renderApplicationV2"
];

export class Harness {
    constructor({ necroSourceId, keep = false, onProgress = () => {} }) {
        this.necroSourceId = necroSourceId;
        this.keep = keep;
        this.onProgress = onProgress;
        this.results = [];
        this.globalEvents = [];
        this.current = null;
        this.lastActivity = performance.now();
        this.plan = [];
        this.answered = new WeakSet();
        this.created = { messages: new Map(), actors: new Set(), combats: new Set(), items: [] };
        this.restore = [];          // undo steps for settings changed during the run
        this.notes = [];            // facts for the report header
        this.stopped = false;
    }

    // ---------------------------------------------------------------- capture

    _record(kind, args) {
        const text = args.map(describe).join(" ");
        const stack = stackOf(args);
        const ev = { kind: /deprecat/i.test(text) ? "deprecation" : kind, text: text.slice(0, 600), stack, ours: isOurs(text, stack), at: Date.now() };
        (this.current?.events ?? this.globalEvents).push(ev);
    }

    _install() {
        const h = this;
        this._console = { error: console.error, warn: console.warn };
        console.error = function (...a) { h._record("console.error", a); return h._console.error.apply(console, a); };
        console.warn = function (...a) { h._record("console.warn", a); return h._console.warn.apply(console, a); };
        this._onError = (e) => h._record("uncaught", [e.error ?? e.message]);
        this._onRejection = (e) => h._record("uncaught", [e.reason ?? "Unhandled promise rejection"]);
        window.addEventListener("error", this._onError);
        window.addEventListener("unhandledrejection", this._onRejection);

        const n = ui.notifications;
        this._notify = n.notify;
        n.notify = function (message, type = "info", options) {
            const text = typeof message === "string" ? message : describe(message);
            // Raised by another module's code (Sequencer missing a file, say): that module's. Raised with no
            // module on the stack (the server refusing an update): counted as ours, to be safe.
            const stack = stackOf([]);
            const owner = stack.match(/\/(?:modules|systems)\/([\w-]+)\//)?.[1];
            const ours = owner ? owner === MODULE_ID : isOurs(text, "") || !/^\s*[\w .-]+ \|/.test(text);
            (h.current?.events ?? h.globalEvents).push({ kind: `notify.${type}`, text: text.slice(0, 400), stack, ours, at: Date.now() });
            return h._notify.call(this, message, type, options);
        };

        const bump = () => { h.lastActivity = performance.now(); };
        this._hooks = ACTIVITY_HOOKS.map(name => [name, Hooks.on(name, bump)]);
        // Local arrival time per message: the server's timestamps and this computer's clock can differ.
        this._hooks.push(["createChatMessage", Hooks.on("createChatMessage", (m) => { h.created.messages.set(m.id, Date.now()); })]);
        this._hooks.push(["createActor", Hooks.on("createActor", (a) => { h.created.actors.add(a.id); })]);
        // What each id was, so "id [x] does not exist" in the report can say what x had been.
        this.idInfo = new Map();
        const note = (doc, what) => {
            const prev = h.idInfo.get(doc.id);
            const ourFlag = !!doc.flags?.[MODULE_ID];
            h.idInfo.set(doc.id, { type: doc.documentName, name: doc.name ?? prev?.name ?? "", ours: ourFlag || prev?.ours, created: what === "created" ? Date.now() : prev?.created, deleted: what === "deleted" ? Date.now() : prev?.deleted });
        };
        for (const type of ["Token", "Region", "Drawing", "Item", "ActiveEffect", "RegionBehavior", "MeasuredTemplate"]) {
            this._hooks.push([`create${type}`, Hooks.on(`create${type}`, (d) => note(d, "created"))]);
            this._hooks.push([`delete${type}`, Hooks.on(`delete${type}`, (d) => note(d, "deleted"))]);
        }
        this._hooks.push(["createCombat", Hooks.on("createCombat", (c) => { h.created.combats.add(c.id); })]);
        this._hooks.push(["renderDialog", Hooks.on("renderDialog", (app, html) => h._onDialog(app, html?.[0] ?? html, "v1"))]);
        this._hooks.push(["renderDialogV2", Hooks.on("renderDialogV2", (app, el) => h._onDialog(app, el, "v2"))]);
        // PF2e's roll dialogs, in case its "skip dialogs" settings don't cover one.
        this._hooks.push(["renderApplication", Hooks.on("renderApplication", (app, html) => h._onRollDialog(app, html?.[0] ?? html))]);
        this._hooks.push(["renderApplicationV2", Hooks.on("renderApplicationV2", (app, el) => h._onRollDialog(app, el))]);
    }

    _uninstall() {
        if (this._console) Object.assign(console, this._console);
        window.removeEventListener("error", this._onError);
        window.removeEventListener("unhandledrejection", this._onRejection);
        if (this._notify) ui.notifications.notify = this._notify;
        for (const [name, id] of this._hooks ?? []) Hooks.off(name, id);
    }

    // ---------------------------------------------------------------- dialogs

    /** Queue answers for the next dialogs: { title?: RegExp, button?: key|RegExp, close?: true, fill?: async (el, app) => {} } */
    answer(...steps) { this.plan.push(...steps); }

    _takePlan(title) {
        const i = this.plan.findIndex(p => !p.title || p.title.test(title));
        return i < 0 ? null : this.plan.splice(i, 1)[0];
    }

    _onDialog(app, el, ver) {
        if (!this.running || !el || this.answered.has(app)) return;
        this.answered.add(app);
        setTimeout(() => this._answerDialog(app, el, ver).catch(err => this._record("harness", [err])), 150);
    }

    async _answerDialog(app, el, ver) {
        const title = String(app.title ?? app.options?.window?.title ?? app.data?.title ?? "");
        // Only the dialog's own choices: never the window's title-bar buttons (close, controls).
        const buttons = [...el.querySelectorAll(ver === "v1"
            ? ".dialog-buttons button, button.dialog-button"
            : "footer button, .form-footer button, button[data-action]")].filter(b => !b.closest(".window-header, header.window-header"));
        const keyOf = (b) => b.dataset.button ?? b.dataset.action ?? "";
        const plan = this._takePlan(title);
        const entry = { title, buttons: buttons.map(b => `${keyOf(b)}${b.textContent.trim() ? ` "${b.textContent.trim()}"` : ""}`), chosen: null };
        (this.current?.dialogs ?? []).push(entry);

        if (plan?.fill) await plan.fill(el, app);
        if (plan?.close) { entry.chosen = "(closed)"; await app.close(); return; }

        let chosen = null;
        if (plan?.button) chosen = buttons.find(b => plan.button instanceof RegExp ? plan.button.test(b.textContent) || plan.button.test(keyOf(b)) : keyOf(b) === plan.button);
        if (!chosen && ver === "v1" && app.data?.default) chosen = buttons.find(b => keyOf(b) === app.data.default);
        if (!chosen && ver === "v2") chosen = buttons.find(b => b.classList.contains("default") || b.hasAttribute("autofocus"));
        // The test is about the feature, so a dialog whose default is "Cancel" gets its first real choice.
        if (!chosen || CANCEL_KEY.test(keyOf(chosen)) || CANCEL_TEXT.test(chosen.textContent)) {
            chosen = buttons.find(b => !CANCEL_KEY.test(keyOf(b)) && !CANCEL_TEXT.test(b.textContent)) ?? chosen;
        }
        if (!chosen) { entry.chosen = "(no button: closed)"; await app.close(); return; }
        entry.chosen = keyOf(chosen) || chosen.textContent.trim();
        chosen.click();
    }

    _onRollDialog(app, el) {
        if (!this.running || !el || this.answered.has(app)) return;
        if (el.classList?.contains("elouise-picker")) return this._onPicker(app, el);
        const name = app.constructor?.name ?? "";
        if (!/(Check|Damage)Modifiers?Dialog|RollDialog|RollOptionsDialog/i.test(name)) return;
        this.answered.add(app);
        setTimeout(() => {
            const btn = el.querySelector?.("button.roll, button[data-action='roll'], button[type='submit']");
            (this.current?.dialogs ?? []).push({ title: name, buttons: [], chosen: btn ? "roll" : "(closed)" });
            btn ? btn.click() : app.close();
        }, 150);
    }

    /** The module's thrall/target chooser: a plan's `pick` (index, or a function of the cards) or the first card. */
    _onPicker(app, el) {
        this.answered.add(app);
        setTimeout(() => {
            const title = String(app.title ?? app.options?.window?.title ?? "");
            const plan = this._takePlan(title);
            const cards = [...el.querySelectorAll(".ep-card")];
            const names = cards.map(c => c.querySelector(".ep-name")?.textContent?.trim() ?? "?");
            const pick = typeof plan?.pick === "function" ? plan.pick(cards, names) : cards[plan?.pick ?? 0];
            (this.current?.dialogs ?? []).push({ title: `${title} (picker)`, buttons: names, chosen: pick ? pick.querySelector(".ep-name")?.textContent?.trim() : "(closed)" });
            if (plan?.close || !pick) app.close(); else pick.click();
        }, 150);
    }

    // ---------------------------------------------------------------- waiting

    async waitFor(fn, { timeout = 8000, interval = 100, label = "condition" } = {}) {
        const end = performance.now() + timeout;
        while (performance.now() < end) {
            if (this.stopped) throw new FailSignal("Stopped by the user.");
            try { const v = await fn(); if (v) return v; } catch { /* not ready */ }
            await sleep(interval);
        }
        return null;
    }

    async require(fn, label, opts) {
        const v = await this.waitFor(fn, opts);
        if (!v) this.fail(`Timed out waiting for: ${label}`);
        return v;
    }

    /** Wait until nothing has changed in the world or on screen for `quiet` ms (at most `max`). */
    async settle({ quiet = 700, max = 15000 } = {}) {
        const end = performance.now() + max;
        await sleep(120);
        while (performance.now() < end) {
            if (performance.now() - this.lastActivity >= quiet) return true;
            await sleep(100);
        }
        return false;
    }

    // ---------------------------------------------------------------- test-facing helpers

    fail(msg) { throw new FailSignal(msg); }
    skip(msg) { throw new SkipSignal(msg); }
    log(msg) { this.current?.log.push(String(msg)); }
    warn(msg) { this.current?.events.push({ kind: "check", text: String(msg), ours: true, at: Date.now() }); }
    assert(cond, msg) { if (!cond) this.fail(msg); }
    check(cond, msg) { if (!cond) this.warn(msg); return !!cond; }

    async step(name, fn) {
        this.log(`· ${name}`);
        try { return await fn(); }
        catch (err) {
            if (err instanceof SkipSignal || err instanceof FailSignal) { err.message = `${name}: ${err.message}`; throw err; }
            throw new FailSignal(`${name}: ${describe(err)}`, { cause: err });
        }
    }

    /** Click an element the way a person would (its own click handlers run). */
    click(el, what = "button") {
        if (!el) this.fail(`Couldn't find the ${what} to click.`);
        if (el.getAttribute?.("aria-disabled") === "true" || el.disabled) this.fail(`The ${what} is disabled${el.dataset?.tooltip ? ` (${el.dataset.tooltip})` : ""}.`);
        el.click();
    }

    /** Press and hold a hold-to-confirm button until it fires. */
    async hold(el, what = "hold button", ms = 1000) {
        if (!el) this.fail(`Couldn't find the ${what}.`);
        el.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true, cancelable: true }));
        await sleep(ms);
        el.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
    }

    // ---------------------------------------------------------------- map clicks

    _stageListeners() {
        const e = canvas.stage?._events?.pointerdown;
        return !e ? [] : Array.isArray(e) ? [...e] : [e];
    }

    /** Placement listeners the module has waiting on the canvas (anything not there when the run started). */
    pendingPlacements() {
        if (!this.baseListeners || !canvas.stage) return [];   // the sandbox scene isn't up yet
        return this._stageListeners().filter(l => !this.baseListeners.has(l.fn));
    }

    /** Click the canvas at a grid cell (its centre), for whatever placement is waiting. */
    async clickCanvas(cell, { button = 0 } = {}) {
        const listeners = this.pendingPlacements();
        if (!listeners.length) return false;
        const point = { x: cell.x * GRID + GRID / 2, y: cell.y * GRID + GRID / 2 };
        const pos = new PIXI.Point(point.x, point.y);
        const native = { button, clientX: 0, clientY: 0, shiftKey: false, ctrlKey: false, altKey: false, preventDefault() {}, stopPropagation() {} };
        const ev = {
            button, global: pos, target: canvas.stage, nativeEvent: native, originalEvent: native,
            data: { button, global: pos, originalEvent: native, getLocalPosition: () => new PIXI.Point(point.x, point.y) },
            getLocalPosition: () => new PIXI.Point(point.x, point.y),
            preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
        };
        for (const l of listeners) {
            if (l.once) canvas.stage.removeListener("pointerdown", l.fn, l.context, true);
            await l.fn.call(l.context ?? canvas.stage, ev);
        }
        this.current?.log.push(`  map ${button === 2 ? "right-click" : "click"} at (${cell.x}, ${cell.y})`);
        return true;
    }

    /** Remove placement listeners that are still waiting (after a test, so a stray one can't catch a real click later). */
    clearPlacements() {
        const left = this.pendingPlacements();
        for (const l of left) canvas.stage.removeListener("pointerdown", l.fn, l.context, l.once);
        return left.length;
    }

    // ---------------------------------------------------------------- sandbox

    cellOf(doc) { return { x: Math.round(doc.x / GRID), y: Math.round(doc.y / GRID) }; }

    occupied() {
        const set = new Set();
        for (const t of this.scene.tokens) {
            const { x, y } = this.cellOf(t);
            for (let dx = 0; dx < Math.max(1, Math.ceil(t.width)); dx++)
                for (let dy = 0; dy < Math.max(1, Math.ceil(t.height)); dy++) set.add(`${x + dx},${y + dy}`);
        }
        return set;
    }

    /** A free cell (or size x size block) as close to `near` as possible, at least `min` cells away. */
    freeCell({ near = this.layout.necro, size = 1, min = 1, max = 5, avoid = [] } = {}) {
        const occ = this.occupied();
        for (const a of avoid) occ.add(`${a.x},${a.y}`);
        const cells = [];
        for (let x = near.x - max; x <= near.x + max; x++)
            for (let y = near.y - max; y <= near.y + max; y++) {
                const d = Math.max(Math.abs(x - near.x), Math.abs(y - near.y));
                if (d < min || x < 1 || y < 1 || x + size > 28 || y + size > 18) continue;
                let free = true;
                for (let dx = 0; dx < size && free; dx++) for (let dy = 0; dy < size && free; dy++) if (occ.has(`${x + dx},${y + dy}`)) free = false;
                if (free) cells.push({ x, y, d });
            }
        cells.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
        return cells[0] ?? null;
    }

    async build() {
        const source = game.actors.get(this.necroSourceId);
        if (!source) throw new Error("The chosen necromancer no longer exists.");
        this.prevSceneId = canvas.scene?.id ?? null;

        this.folder = await Folder.implementation.create({ name: `${TAG} Elouise Toolbox`, type: "Actor", color: "#7c3aed" });

        // A copy of the necromancer, so her real Focus, flags and once-a-day uses are never touched.
        const data = source.toObject();
        delete data._id;
        data.name = `${TAG} ${source.name}`;
        data.folder = this.folder.id;
        data.ownership = { default: 0, [game.user.id]: 3 };
        data.prototypeToken = { ...(data.prototypeToken ?? {}), actorLink: true, name: data.name, disposition: 1 };
        foundry.utils.setProperty(data, `flags.${MODULE_ID}.instantArmyUsed`, false);
        foundry.utils.setProperty(data, `flags.${MODULE_ID}.consumeThrallUsed`, false);
        foundry.utils.setProperty(data, `flags.${MODULE_ID}.nightmareDestroyed`, false);
        this.necro = await Actor.implementation.create(data, { renderSheet: false });

        const npc = (name, disposition, hp = 90) => ({
            name: `${TAG} ${name}`, type: "npc", folder: this.folder.id, img: "icons/svg/mystery-man.svg",
            ownership: { default: 0 },
            system: {
                details: { level: { value: 3 } },
                attributes: { hp: { value: hp, max: hp }, ac: { value: 18 } },
                saves: { fortitude: { value: 9 }, reflex: { value: 9 }, will: { value: 9 } },
                traits: { value: ["humanoid"], size: { value: "med" } }
            },
            prototypeToken: { name: `${TAG} ${name}`, disposition, actorLink: false }
        });
        const [brute, ally] = await Actor.implementation.create([npc("Brute", -1), npc("Friend", 1, 60)], { renderSheet: false });
        this.enemyActor = brute;
        this.allyActor = ally;

        // A plain square-grid scene, viewed (not activated) so players are never pulled onto it.
        this.scene = await Scene.implementation.create({
            name: `${TAG} Elouise Toolbox sandbox`, width: 30 * GRID, height: 20 * GRID, padding: 0,
            grid: { type: CONST.GRID_TYPES.SQUARE, size: GRID, distance: 5, units: "ft" },
            navigation: false, ownership: { default: 0 }
        });
        await this.scene.view();
        await this.require(() => canvas.ready && canvas.scene?.id === this.scene.id, "the sandbox scene to load", { timeout: 20000 });
        await sleep(300);
        // Foundry's own canvas listeners for this scene; anything added later is a placement the module is waiting on.
        this.baseListeners = new Set(this._stageListeners().map(l => l.fn));

        this.layout = {
            necro: { x: 10, y: 10 },
            ally: { x: 13, y: 9 },
            enemies: [{ x: 15, y: 10 }, { x: 15, y: 12 }, { x: 16, y: 11 }],
            thrall: { x: 14, y: 10 },      // next to the first enemy and the friend
            thrall2: { x: 14, y: 11 }
        };
        const tok = async (actor, cell) => (await actor.getTokenDocument({ x: cell.x * GRID, y: cell.y * GRID })).toObject();
        const created = await this.scene.createEmbeddedDocuments("Token", [
            await tok(this.necro, this.layout.necro),
            await tok(this.allyActor, this.layout.ally),
            ...(await Promise.all(this.layout.enemies.map(c => tok(this.enemyActor, c))))
        ]);
        [this.necroToken, this.allyToken, ...this.enemyTokens] = created;
        await this.require(() => this.necroToken.object && this.enemyTokens.every(t => t.object), "the sandbox tokens to draw");
    }

    async teardown() {
        const steps = [];
        const attempt = async (label, fn) => { try { await fn(); } catch (err) { steps.push(`${label}: ${describe(err)}`); } };
        await attempt("close the Command Deck", () => foundry.applications.instances.get("thrall-command-deck")?.close());
        await attempt("remove waiting map clicks", () => this.clearPlacements());
        if (!this.keep) {
            await attempt("delete combats", async () => {
                for (const id of this.created.combats) await game.combats.get(id)?.delete();
            });
            await attempt("go back to your scene", async () => {
                const prev = game.scenes.get(this.prevSceneId) ?? game.scenes.active;
                if (prev && prev.id !== this.scene?.id) await prev.view();
            });
            await attempt("delete the sandbox scene", () => this.scene?.delete());
            await attempt("delete test actors", async () => {
                // Keep world copies the module imports from its own compendium (the base Thrall and friends): normal play reuses them.
                const ids = [...this.created.actors].filter(id => {
                    const a = game.actors.get(id);
                    return a && !(a._stats?.compendiumSource ?? "").startsWith(`Compendium.${MODULE_ID}.`);
                });
                if (ids.length) await Actor.implementation.deleteDocuments(ids);
            });
            await attempt("delete the test folder", () => this.folder?.delete({ deleteSubfolders: true, deleteContents: true }));
            await attempt("delete chat cards", async () => {
                // Only cards from the test copies or the sandbox scene: a player's message during the run stays.
                const ours = new Set([this.necro?.id, this.enemyActor?.id, this.allyActor?.id].filter(Boolean));
                const ids = [...this.created.messages.keys()].filter(id => {
                    const m = game.messages.get(id);
                    return m && (m.speaker?.scene === this.scene?.id || ours.has(m.speaker?.actor) || !!m.flags?.[MODULE_ID]?.targets && m.author?.isSelf);
                });
                if (ids.length) await ChatMessage.implementation.deleteDocuments(ids);
            });
        }
        for (const undo of this.restore.reverse()) await attempt("restore a setting", undo);
        return steps;
    }

    /** Change a setting for the run and put it back afterwards. */
    async setSetting(key, value, namespace = MODULE_ID) {
        const before = game.settings.get(namespace, key);
        if (before === value) return;
        await game.settings.set(namespace, key, value);
        this.restore.push(() => game.settings.set(namespace, key, before));
    }

    async setUserFlag(path, value) {
        const before = foundry.utils.getProperty(game.user, path);
        await game.user.update({ [path]: value });
        this.restore.push(() => game.user.update({ [path]: before ?? null }));
    }

    // ---------------------------------------------------------------- world helpers for tests

    deck() { return foundry.applications.instances.get("thrall-command-deck"); }
    deckRoot() { return this.deck()?.element?.querySelector(".el-deck") ?? null; }
    card(tokenId) { return this.deckRoot()?.querySelector(`.el-thrall[data-token-id="${tokenId}"]`) ?? null; }

    thralls() {
        return this.scene.tokens.filter(t => t.getFlag(MODULE_ID, "masterId") === this.necro.id);
    }

    async spawnThrall(cell = this.layout.thrall) {
        const occ = this.occupied();
        if (occ.has(`${cell.x},${cell.y}`)) cell = this.freeCell({ near: cell, min: 0, max: 3 });
        const payload = await prepareThrallPayload(this.necro, "default");
        if (!payload) this.fail("prepareThrallPayload returned nothing for the default thrall.");
        foundry.utils.mergeObject(payload, { x: cell.x * GRID, y: cell.y * GRID, delta: { ownership: buildOwnerMap(this.necro) } });
        await executeSpawn(payload, this.scene.id);
        const doc = await this.require(() => this.thralls().find(t => t.x === cell.x * GRID && t.y === cell.y * GRID), "the thrall token to appear");
        await this.require(() => this.card(doc.id), "the thrall's card on the Command Deck");
        return doc;
    }

    /**
     * Delete sandbox documents that may already be on their way out: the module removes a zone's region
     * or a horde's tokens by itself, so anything gone by the time we get there is skipped, not an error.
     */
    async _sweep(type, ids, options = {}) {
        const coll = this.scene.getEmbeddedCollection(type);
        const live = ids.filter(id => coll.has(id));
        if (!live.length) return;
        try { await this.scene.deleteEmbeddedDocuments(type, live, options); }
        catch {
            for (const id of live) {
                if (!coll.has(id)) continue;
                try { await this.scene.deleteEmbeddedDocuments(type, [id], options); } catch { /* removed meanwhile */ }
            }
        }
    }

    async clearThralls() {
        await this.settle({ quiet: 300, max: 3000 });   // let the last test's own clean-up finish first
        await this._sweep("Token", this.thralls().map(t => t.id), { necroSafeDeleteFinished: true });
        // Summons that aren't flagged as hers (corpses, reanimated foes) but aren't part of the sandbox either.
        const keep = new Set([this.necroToken.id, this.allyToken.id, ...this.enemyTokens.map(t => t.id)]);
        await this._sweep("Token", this.scene.tokens.filter(t => !keep.has(t.id)).map(t => t.id), { necroSafeDeleteFinished: true });
        // Deleting a tendril or horde token makes the module remove its own area; let that land first,
        // or we'd delete the same region at the same moment and Foundry reports it missing.
        await this.settle({ quiet: 300, max: 3000 });
        await this._sweep("Region", this.scene.regions.map(r => r.id));
        await this._sweep("Drawing", this.scene.drawings.map(d => d.id));
        this.clearPlacements();
        await this.settle({ quiet: 400, max: 4000 });
    }

    /** Full HP and no effects or conditions on the test creatures; the necromancer at full Focus. */
    async reset({ focus = 3 } = {}) {
        for (const t of [...this.enemyTokens, this.allyToken]) {
            const a = t.actor;
            if (!a) continue;
            const ids = a.items.filter(i => ["effect", "condition"].includes(i.type)).map(i => i.id);
            if (ids.length) await a.deleteEmbeddedDocuments("Item", ids);
            await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max });
        }
        // Put everyone back where the layout has them: charges, shoves and hordes move tokens, and the
        // next test's distances (Bomb's 10 feet, Bone Burst's adjacent target) count on the layout.
        const home = [[this.necroToken, this.layout.necro], [this.allyToken, this.layout.ally], ...this.enemyTokens.map((t, i) => [t, this.layout.enemies[i]])];
        const moves = home.filter(([t, c]) => this.scene.tokens.has(t.id) && (t.x !== c.x * GRID || t.y !== c.y * GRID))
            .map(([t, c]) => ({ _id: t.id, x: c.x * GRID, y: c.y * GRID }));
        if (moves.length) await this.scene.updateEmbeddedDocuments("Token", moves, { animate: false });
        const necroFx = this.necro.items.filter(i => ["effect", "condition"].includes(i.type)).map(i => i.id);
        if (necroFx.length) await this.necro.deleteEmbeddedDocuments("Item", necroFx);
        await this.setFocus(focus);
        this.target([]);
        canvas.tokens.releaseAll();
    }

    async setFocus(n) {
        await this.necro.update({ "system.resources.focus.value": n });
        return this.necro.system?.resources?.focus?.value ?? 0;
    }

    target(tokenDocs) {
        const ids = tokenDocs.map(t => t.id);
        if (canvas.tokens.setTargets) canvas.tokens.setTargets(ids);
        else {
            for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
            for (const d of tokenDocs) d.object?.setTarget(true, { releaseOthers: false, groupSelection: true });
        }
    }

    /** A rectangle region over the enemies (what a drawn template would be), optionally carrying a spell's PF2e origin. */
    async regionOverEnemies({ origin = null, messageId = null } = {}) {
        const xs = this.enemyTokens.map(t => t.x), ys = this.enemyTokens.map(t => t.y);
        const x = Math.min(...xs), y = Math.min(...ys);
        const data = {
            name: `${TAG} area`,
            shapes: [{ type: "rectangle", x, y, width: Math.max(...xs) - x + GRID, height: Math.max(...ys) - y + GRID }],
            elevation: { bottom: -1000, top: 1000 },
            levels: canvas.level?.id ? [canvas.level.id] : []
        };
        if (origin) data.flags = { pf2e: { origin: { uuid: origin.uuid, castLevel: origin.system?.level?.value ?? 1 }, messageId } };
        const [region] = await this.scene.createEmbeddedDocuments("Region", [data]);
        return region;
    }

    messagesSince(t0) {
        return [...this.created.messages].filter(([, at]) => at >= t0).map(([id]) => game.messages.get(id)).filter(Boolean);
    }

    /** The message's element in the chat log, or a freshly rendered copy with the same handlers bound. */
    async messageElement(message) {
        const inLog = document.querySelector(`#chat li.chat-message[data-message-id="${message.id}"], #sidebar li.chat-message[data-message-id="${message.id}"]`)
            ?? document.querySelector(`li.chat-message[data-message-id="${message.id}"]`);
        if (inLog) return inLog;
        const html = await message.renderHTML?.();
        return html instanceof HTMLElement ? html : html?.[0] ?? null;
    }

    /**
     * Carry a spell through to the end: answer its dialogs (automatic), click the map wherever it waits for a
     * placement, draw the area when it waits for a template, then stop any placement still waiting.
     */
    async drive({ cells = null, maxPlacements = 6, near, size = 1 } = {}) {
        let placed = 0, area = false, rounds = 0;
        while (rounds++ < 40) {
            await this.settle({ quiet: 600, max: 12000 });
            if (this.pendingPlacements().length && placed < maxPlacements) {
                const cell = cells?.[placed] ?? this.freeCell({ near: near ?? this.layout.necro, size, min: size > 1 ? 2 : 1, max: 5 });
                if (!cell) { this.warn("No free square left to click."); break; }
                await this.clickCanvas(cell);
                placed++;
                continue;
            }
            if (this.pendingPlacements().length) {
                // Right-click ends a placement loop (for a GM it can't undo anything, so it stops).
                for (let i = 0; i < 3 && this.pendingPlacements().length; i++) { await this.clickCanvas(this.layout.necro, { button: 2 }); await this.settle({ quiet: 400, max: 4000 }); }
                const stuck = this.clearPlacements();
                if (stuck) this.warn(`A placement was still waiting after three right-clicks (${stuck} listener(s) removed by the test).`);
                continue;
            }
            if (window.aoeEasyResolveCache && !area) {
                this.log("  the spell waits for its area: drawing it over the enemies");
                await this.regionOverEnemies();
                area = true;
                continue;
            }
            break;
        }
        await this.settle({ quiet: 700, max: 8000 });
        return { placed, area };
    }

    /** Press through a save card: broadcast if it waits for review, roll the NPCs' saves, roll damage, apply. */
    async resolveSaveCard(message, { expectDamage = true } = {}) {
        const flags = () => game.messages.get(message.id)?.flags?.[MODULE_ID] ?? {};
        const button = async (sel) => (await this.messageElement(game.messages.get(message.id)))?.querySelector(sel);

        if (flags().pendingReview) {
            await this.step("Confirm & broadcast", async () => {
                this.click(await button(".confirm-broadcast-btn"), "Confirm & Broadcast button");
                await this.require(() => !flags().pendingReview, "the card to be broadcast");
            });
        }
        const targets = () => Object.values(flags().targets ?? {});
        this.assert(targets().length > 0, "The save card lists no targets.");
        this.log(`  card targets: ${targets().map(t => t.name ?? t.id).join(", ")}`);

        const needsSave = !flags().noSave && targets().some(t => !t.isImmune && !t.hasRolled);
        if (needsSave) {
            await this.step("Roll NPCs", async () => {
                const btn = await button(".roll-all-npcs-btn");
                this.click(btn, "Roll NPCs button");
                await this.require(() => targets().filter(t => !t.isImmune).every(t => t.hasRolled), "every NPC save to be rolled", { timeout: 15000 });
            });
        }
        const rollBtn = await button(".roll-damage-btn");
        if (rollBtn && expectDamage) {
            await this.step("Roll Damage", async () => {
                this.click(rollBtn, "Roll Damage button");
                await this.require(() => flags().damageTotal !== undefined && flags().damageTotal !== null, "the damage to be rolled", { timeout: 30000 });
                this.log(`  damage ${flags().damageFormula ?? ""} = ${flags().damageTotal}`);
            });
        }
        await this.step("Apply", async () => {
            const hpBefore = this.enemyTokens.map(t => t.actor?.system.attributes.hp.value);
            this.click(await button(".apply-damage-btn"), "Apply button");
            await this.require(() => targets().filter(t => !t.isImmune).every(t => t.hasApplied), "every target to be marked applied", { timeout: 15000 });
            const hpAfter = this.enemyTokens.map(t => t.actor?.system.attributes.hp.value);
            this.log(`  enemy HP ${hpBefore.join("/")} -> ${hpAfter.join("/")}`);
        });
    }

    // ---------------------------------------------------------------- running

    async run(tests) {
        this.running = true;
        this._install();
        const started = Date.now();
        let built = false;
        try {
            for (const test of tests) {
                if (this.stopped) break;
                if (test.needsSandbox && !built) {
                    const ok = await this._runOne({ id: "sandbox", group: "Setup", name: "Build the test sandbox", run: () => this.build() });
                    built = ok.status !== "fail";
                    if (!built) { this.notes.push("The sandbox could not be built, so the tests that need it were skipped."); }
                }
                if (test.needsSandbox && !built) {
                    this.results.push({ ...test, status: "skip", reason: "the sandbox wasn't built", events: [], dialogs: [], log: [], ms: 0 });
                    this.onProgress(this);
                    continue;
                }
                await this._runOne(test);
            }
        } finally {
            const problems = await this.teardown();
            this.running = false;
            this._uninstall();
            this.cleanupProblems = problems;
            this.totalMs = Date.now() - started;
            this.onProgress(this, true);
        }
        return this.results;
    }

    async _runOne(test) {
        const r = { id: test.id, group: test.group, name: test.name, status: "running", events: [], dialogs: [], log: [], reason: "", ms: 0 };
        this.results.push(r);
        this.current = r;
        this.plan = [];
        this.onProgress(this);
        const t0 = performance.now();
        try {
            if (test.needsSandbox && test.before !== false) await this.clearThralls().then(() => this.reset());
            const timeout = test.timeout ?? 60000;
            await Promise.race([
                test.run(this, r),
                sleep(timeout).then(() => { throw new FailSignal(`Took longer than ${timeout / 1000} s.`); })
            ]);
            await this.settle({ quiet: 500, max: 5000 });
            r.status = "pass";
        } catch (err) {
            if (err instanceof SkipSignal) { r.status = "skip"; r.reason = err.message; }
            else { r.status = "fail"; r.reason = err instanceof FailSignal ? err.message : describe(err); if (!(err instanceof FailSignal)) r.events.push({ kind: "thrown", text: describe(err), stack: stackOf([err]), ours: true }); }
        }
        const stray = this.clearPlacements();
        if (stray) r.events.push({ kind: "check", text: `${stray} placement listener(s) were still waiting when the test ended.`, ours: true });
        r.ms = Math.round(performance.now() - t0);

        if (r.status === "pass") {
            // Another module's crash is that module's bug: it neither fails nor warns our test. The report
            // lists those once, in their own section, with the tests they happened in.
            const bad = r.events.filter(e => e.ours && (e.kind === "uncaught" || e.kind === "notify.error" || e.kind === "console.error"));
            const soft = r.events.filter(e => e.kind === "check" || (e.ours && (e.kind === "notify.warning" || e.kind === "notify.warn" || e.kind === "console.warn")));
            if (bad.length) { r.status = "fail"; r.reason = `Error during the test: ${bad[0].text.slice(0, 200)}`; }
            else if (soft.length) { r.status = "warn"; r.reason = `${soft[0].ours ? "" : "(other module) "}${soft[0].text.replace(/\s+/g, " ").slice(0, 200)}`; }
        }
        this.current = null;
        this.onProgress(this);
        return r;
    }

    // ---------------------------------------------------------------- report

    report() {
        const mod = game.modules.get(MODULE_ID);
        const icon = { pass: "PASS", warn: "WARN", fail: "FAIL", skip: "SKIP", running: "...." };
        const count = (s) => this.results.filter(r => r.status === s).length;
        const relevant = ["socketlib", "lib-wrapper", "dicer", "pf2e-dorako-ui", "sleek-chat", "dchat", "crlngn-ui", "pf2e-toolbelt", "pf2e-workbench", "aoe-easy-resolve", "necromancer-thrall-helper", "pf2e-tokens-bestiaries"]
            .filter(id => game.modules.get(id)?.active).join(", ") || "none";
        const L = [];
        L.push(`# Elouise Toolbox self-test`);
        L.push(`${new Date().toISOString().slice(0, 16).replace("T", " ")} · module ${mod?.version} · Foundry ${game.version} · ${game.system.id} ${game.system.version}`);
        L.push(`Necromancer copied: ${game.actors.get(this.necroSourceId)?.name ?? this.necroSourceId} · run time ${Math.round((this.totalMs ?? 0) / 1000)} s`);
        L.push(`Other modules that matter here: ${relevant}`);
        L.push(``);
        L.push(`**${count("pass")} passed · ${count("warn")} with warnings · ${count("fail")} failed · ${count("skip")} skipped**`);
        for (const n of this.notes) L.push(`- ${n}`);
        if (this.cleanupProblems?.length) L.push(`- Cleanup problems: ${this.cleanupProblems.join("; ")}`);
        L.push(``);

        // Other modules' errors and warnings: shown once each, below, not under every test.
        const isOthers = (e) => !e.ours && (["uncaught", "console.error", "console.warn", "deprecation"].includes(e.kind) || e.kind.startsWith("notify."));
        // "id [x] does not exist" / Region "x" does not exist: say what x was and when it went.
        const whatWas = (text) => {
            const id = String(text).match(/(?:\[|")([A-Za-z0-9]{16})(?:\]|")[^]*?does not exist/)?.[1];
            const info = id && this.idInfo?.get(id);
            if (!id) return "";
            if (!info) return `
      (id ${id} was not made or removed during the run)`;
            const when = info.deleted ? `removed ${Math.max(0, Math.round((info.deleted - (info.created ?? info.deleted)) / 100) / 10)} s after it was made` : "still there when last seen";
            return `
      (id ${id} was ${info.type} "${info.name}"${info.ours ? ", made by this module" : ""}; ${when})`;
        };
        const eventLine = (e) => `    - ${e.kind}${e.ours ? "" : " (other module)"}: ${e.text.replace(/\s+/g, " ").slice(0, 300)}${e.stack && (e.kind === "uncaught" || e.kind === "thrown" || e.kind === "console.error") ? `\n      at ${e.stack.split("\n").slice(0, 3).join("\n      at ")}` : ""}` + whatWas(e.text);
        let group = null;
        for (const r of this.results) {
            if (r.group !== group) { group = r.group; L.push(`## ${group}`); }
            L.push(`- ${icon[r.status]} ${r.name}${r.ms ? ` (${(r.ms / 1000).toFixed(1)} s)` : ""}${r.reason ? ` — ${r.reason}` : ""}`);
            if (r.status === "pass") continue;
            for (const line of r.log) L.push(`    ${line}`);
            for (const d of r.dialogs) L.push(`    - dialog "${d.title}" [${d.buttons.join(", ")}] → ${d.chosen}`);
            const seen = new Set();
            for (const e of r.events) {
                if (e.kind === "notify.info" || isOthers(e)) continue;
                const key = e.kind + e.text;
                if (seen.has(key)) continue;
                seen.add(key);
                L.push(eventLine(e));
            }
        }
        const others = new Map();
        for (const r of this.results) for (const e of r.events) {
            if (!isOthers(e) || e.kind === "deprecation") continue;
            const key = e.kind + e.text.replace(/\s+/g, " ").slice(0, 300);
            if (!others.has(key)) others.set(key, { e, tests: [] });
            const o = others.get(key);
            if (!o.tests.includes(r.name)) o.tests.push(r.name);
        }
        if (others.size) {
            L.push(`## Other modules' errors and warnings (${others.size})`);
            L.push(`These don't change any result above.`);
            for (const { e, tests } of others.values()) {
                L.push(eventLine(e));
                L.push(`      in ${tests.length} test${tests.length === 1 ? "" : "s"}: ${tests.slice(0, 6).join(", ")}${tests.length > 6 ? ", …" : ""}`);
            }
        }
        const dep = [...this.globalEvents, ...this.results.flatMap(r => r.events)].filter(e => e.kind === "deprecation");
        if (dep.length) {
            L.push(`## Deprecation warnings (${dep.length})`);
            for (const text of [...new Set(dep.map(e => e.text.replace(/\s+/g, " ").slice(0, 220)))].slice(0, 15)) L.push(`- ${text}`);
        }
        const outside = this.globalEvents.filter(e => e.kind !== "deprecation" && e.kind !== "notify.info");
        if (outside.length) {
            L.push(`## Between tests`);
            for (const e of outside.slice(0, 20)) L.push(eventLine(e));
        }
        return L.join("\n");
    }
}
