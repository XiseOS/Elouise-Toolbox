// The spirit panel: everything about the spirit form in one small window. On or off, the mist's colour, how see-through
// she is (by hand, or following her HP), the thralls' farewell, and the spirit sounds. Every change shows at once; there is nothing to save.
// Opened with a right-click on the deck's ghost button, or from the command wheel's Settings.

import { NecroDialog } from "./necro-dialog.js";
import { FADE_MAX, MIST_FLAG, SPIRIT_FLAG, fadeOf, hpShare, isSpiritActor, mistOf, setFade, switchMist, toggleSpiritForm, tryFade } from "../system/spirit-form.js";
import { FAREWELL_FLAG, farewellOn } from "../system/farewell.js";
import { SOUND_SETTING, VOLUME_SETTING, playSpiritSound } from "../system/spirit-sound.js";
import { notify } from "../system/notify.js";

const MODULE = "elouise-toolbox";
let open = null; // one panel at a time

const content = () => `
    <form autocomplete="off" class="spirit-panel">
        <div class="sp-row">
            <label for="sp-on">Spirit form</label>
            <input type="checkbox" id="sp-on">
        </div>
        <div class="sp-row">
            <span class="sp-name">Mist</span>
            <span class="sp-mists" role="group" aria-label="Mist colour">
                <button type="button" class="sp-mist lilac" data-mist="lilac">Lilac</button>
                <button type="button" class="sp-mist pearl" data-mist="pearl">Pearl</button>
            </span>
        </div>
        <hr>
        <div class="sp-row">
            <label for="sp-auto">Transparency follows her HP</label>
            <input type="checkbox" id="sp-auto">
        </div>
        <div class="sp-row">
            <label for="sp-fade">Transparency</label>
            <input type="range" id="sp-fade" min="0" max="${FADE_MAX}" step="5">
            <output class="sp-num" for="sp-fade"></output>
        </div>
        <small class="sp-hint"></small>
        <hr>
        <div class="sp-row">
            <label for="sp-farewell">Spent thralls return to her</label>
            <input type="checkbox" id="sp-farewell">
        </div>
        <div class="sp-row">
            <label for="sp-sound">Spirit sounds (only for you)</label>
            <input type="checkbox" id="sp-sound">
        </div>
        <div class="sp-row">
            <label for="sp-volume">Volume</label>
            <input type="range" id="sp-volume" min="0" max="1" step="0.05">
            <output class="sp-num" for="sp-volume"></output>
        </div>
    </form>`;

/** Connect the panel's controls to `actor`. Returns a function that brings them up to date. */
export function bindSpiritPanel(root, actor) {
    const el = (sel) => root.querySelector(sel);
    const on = el("#sp-on"), auto = el("#sp-auto"), fade = el("#sp-fade"), farewell = el("#sp-farewell"), sound = el("#sp-sound"), volume = el("#sp-volume");
    const mists = [...root.querySelectorAll(".sp-mist")];
    let dragging = false;
    const number = (input, percent) => { root.querySelector(`output[for="${input.id}"]`).textContent = `${percent}%`; };
    const sync = () => {
        if (!root.isConnected) return;
        const f = fadeOf(actor);
        on.checked = isSpiritActor(actor);
        for (const b of mists) b.setAttribute("aria-pressed", String(b.dataset.mist === mistOf(actor)));
        auto.checked = f.auto;
        if (!dragging) { fade.value = f.now; number(fade, f.now); }
        el(".sp-hint").textContent = f.auto
            ? `At ${Math.round(hpShare(actor) * 100)}% HP. She grows see-through as she is hurt; move the slider to set it yourself.`
            : "Set by hand. Tick the box above to let it follow her HP again.";
        for (const x of [on, auto, fade, farewell, ...mists]) x.disabled = !actor.isOwner;
        farewell.checked = farewellOn(actor);
        sound.checked = !!game.settings.get(MODULE, SOUND_SETTING);
        volume.value = game.settings.get(MODULE, VOLUME_SETTING);
        volume.disabled = !sound.checked;
        number(volume, Math.round(volume.value * 100));
    };
    const doing = (run) => async () => {
        try { await run(); } catch (err) { console.error(`${MODULE} | Spirit panel:`, err); notify("error", "That change couldn't be saved. See the console."); }
        sync();
    };
    on.addEventListener("change", doing(async () => { if (on.checked !== isSpiritActor(actor)) await toggleSpiritForm(actor); }));
    for (const b of mists) b.addEventListener("click", doing(async () => { if (b.dataset.mist !== mistOf(actor)) await switchMist(actor); }));
    // Ticked off, she stays just as see-through as she was: the slider takes over from there.
    auto.addEventListener("change", doing(() => setFade(auto.checked ? { auto: true } : { auto: false, byHand: fadeOf(actor).now }, actor)));
    fade.addEventListener("input", () => {
        dragging = true;
        auto.checked = false;
        number(fade, fade.value);
        tryFade(actor, Number(fade.value));
    });
    fade.addEventListener("change", doing(async () => {
        dragging = false;
        try { await setFade({ auto: false, byHand: Number(fade.value) }, actor); } finally { tryFade(actor, null); }
    }));
    farewell.addEventListener("change", doing(() => actor.setFlag(MODULE, FAREWELL_FLAG, farewell.checked)));
    sound.addEventListener("change", doing(async () => {
        await game.settings.set(MODULE, SOUND_SETTING, sound.checked);
        if (sound.checked) playSpiritSound("gather", { sample: true });
    }));
    volume.addEventListener("input", () => number(volume, Math.round(volume.value * 100)));
    volume.addEventListener("change", doing(async () => {
        await game.settings.set(MODULE, VOLUME_SETTING, Number(volume.value));
        playSpiritSound("gather", { sample: true });
    }));
    sync();
    return sync;
}

/** Open the panel for an actor (or bring it to the front). */
export function openSpiritPanel(actor) {
    if (!actor) return notify("warn", "No necromancer found.");
    if (open?.actor === actor && open.app.rendered) return open.app.bringToTop?.();
    open?.app.close();
    let hook = null;
    const app = new NecroDialog({
        title: `Spirit form: ${actor.name}`,
        content: content(),
        buttons: {},
        render: (html) => {
            const box = html.closest?.(".app, .window-app");
            box?.removeClass?.("theme-light").addClass("theme-dark");
            const form = (html[0] ?? html).querySelector?.(".spirit-panel") ?? html.find(".spirit-panel")[0];
            const sync = bindSpiritPanel(form, actor);
            if (hook !== null) Hooks.off("updateActor", hook);
            hook = Hooks.on("updateActor", (changed, changes) => {
                if (changed.id !== actor.id) return;
                const flags = changes?.flags?.[MODULE];
                if (changes?.system?.attributes?.hp || (flags && [SPIRIT_FLAG, MIST_FLAG, "spiritFade", "spiritFadeAuto", FAREWELL_FLAG].some(k => k in flags))) sync();
            });
        },
        close: () => {
            if (hook !== null) Hooks.off("updateActor", hook);
            hook = null;
            tryFade(actor, null);
            if (open?.app === app) open = null;
        }
    }, { classes: ["necro-spirit"], width: 360 });
    open = { actor, app };
    app.render(true);
}
