// Elouise Toolbox self-test: the window (Configure Settings → Elouise Toolbox → Run self-test).
// The tests themselves load only when Start is pressed, so they cost nothing in normal play.

const { ApplicationV2 } = foundry.applications.api;
const MODULE_ID = "elouise-toolbox";
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));

export class SelfTestApp extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: "elouise-selftest",
        classes: ["elouise-selftest"],
        window: { title: "Elouise Toolbox self-test", icon: "fas fa-vial", resizable: true },
        position: { width: 560, height: 640 },
        actions: {
            start: SelfTestApp.#start,
            stop: SelfTestApp.#stop,
            copy: SelfTestApp.#copy,
            download: SelfTestApp.#download
        }
    };

    harness = null;
    done = false;

    async _renderHTML() {
        const div = document.createElement("div");
        div.className = "elouise-selftest-body";
        if (!this.harness) div.innerHTML = this.#intro();
        else div.innerHTML = this.#progress();
        return div;
    }

    _replaceHTML(result, content) {
        const keep = content.querySelector(".st-list")?.scrollTop;
        content.replaceChildren(result);
        const list = content.querySelector(".st-list");
        if (list) list.scrollTop = this.done ? 0 : (keep ?? list.scrollHeight) + 9999;
    }

    #intro() {
        const candidates = game.actors.filter(a => a.type === "character" && !a.name.startsWith("[Self-test]"));
        const guess = game.user.character?.id
            ?? candidates.find(a => a.items.some(i => /necromancer/i.test(i.name) && i.type === "class"))?.id
            ?? candidates[0]?.id;
        const options = candidates.map(a => `<option value="${a.id}" ${a.id === guess ? "selected" : ""}>${esc(a.name)}</option>`).join("");
        return `
            <p>Runs every part of Elouise Toolbox the way a GM would and writes a report you can send back.</p>
            <ul class="st-notes">
                <li>It makes a temporary scene, a <b>copy</b> of the necromancer you pick, and a few test creatures. Your real character is never changed.</li>
                <li>It clicks the real Command Deck and chat cards, answers dialogs by itself and clicks the map where a spell asks you to place something.</li>
                <li>It takes a few minutes. Don't click the map or close windows while it runs. Players won't see the scene.</li>
                <li>Afterwards it removes the scene, the copies and the chat cards it made, and goes back to your scene.</li>
            </ul>
            <div class="form-group"><label>Necromancer to copy</label><select name="necro">${options}</select></div>
            <label class="st-check"><input type="checkbox" name="keep"> Keep the test scene and chat cards afterwards, to look at them</label>
            <footer class="st-footer"><button type="button" data-action="start" ${candidates.length ? "" : "disabled"}><i class="fas fa-play"></i> Start</button></footer>`;
    }

    #progress() {
        const h = this.harness;
        const mark = { pass: "fa-circle-check st-pass", warn: "fa-triangle-exclamation st-warn", fail: "fa-circle-xmark st-fail", skip: "fa-forward st-skip", running: "fa-spinner fa-spin st-run" };
        const rows = h.results.map(r => `<li class="st-${r.status}"><i class="fas ${mark[r.status]}"></i> <span>${esc(r.group)} · ${esc(r.name)}</span>${r.reason ? `<small>${esc(r.reason)}</small>` : ""}</li>`).join("");
        const count = (s) => h.results.filter(r => r.status === s).length;
        const summary = `${count("pass")} passed · ${count("warn")} warnings · ${count("fail")} failed · ${count("skip")} skipped`;
        const footer = this.done
            ? `<button type="button" data-action="copy"><i class="fas fa-copy"></i> Copy report</button><button type="button" data-action="download"><i class="fas fa-download"></i> Download report</button>`
            : `<button type="button" data-action="stop"><i class="fas fa-stop"></i> Stop after this test</button>`;
        return `
            <p class="st-summary">${this.done ? "Done. " : "Running… "}${summary}</p>
            <ol class="st-list">${rows}</ol>
            ${this.done ? `<textarea class="st-report" readonly>${esc(h.report())}</textarea>` : ""}
            <footer class="st-footer">${footer}</footer>`;
    }

    static async #start() {
        if (!game.user.isGM) return ui.notifications.warn("Only a GM can run the self-test.");
        const necroSourceId = this.element.querySelector("select[name=necro]")?.value;
        const keep = this.element.querySelector("input[name=keep]")?.checked ?? false;
        const [{ Harness }, { buildTests }] = await Promise.all([import("./harness.js"), import("./tests.js")]);
        let pending = false;
        this.harness = new Harness({
            necroSourceId, keep,
            onProgress: (_h, finished) => {
                if (finished) this.done = true;
                if (pending && !finished) return;
                pending = true;
                requestAnimationFrame(() => { pending = false; if (this.rendered) this.render(); });
            }
        });
        this.render();
        try { await this.harness.run(buildTests()); }
        catch (err) { console.error(`${MODULE_ID} | Self-test stopped:`, err); this.harness.notes.push(`The run stopped: ${err.message}`); }
        this.done = true;
        this.render();
    }

    static #stop() {
        if (this.harness) this.harness.stopped = true;
    }

    static async #copy() {
        const text = this.harness?.report() ?? "";
        await game.clipboard.copyPlainText(text);
        ui.notifications.info("Self-test report copied.");
    }

    static #download() {
        const text = this.harness?.report() ?? "";
        const save = foundry.utils.saveDataToFile ?? globalThis.saveDataToFile;
        save(text, "text/markdown", `elouise-selftest-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`);
    }
}

export function registerSelfTest() {
    game.settings.registerMenu(MODULE_ID, "selfTest", {
        name: "Self-test",
        label: "Run self-test",
        hint: "Tries every part of the module on a temporary scene with a copy of your necromancer, then writes a report. GM only.",
        icon: "fas fa-vial",
        type: SelfTestApp,
        restricted: true
    });
    const api = game.modules.get(MODULE_ID);
    // Also from a macro or the console: game.modules.get("elouise-toolbox").selfTest()
    api.selfTest = () => new SelfTestApp().render(true);
}
