// One window for all of Elouise Toolbox's settings.
//
// Foundry's Configure Settings keeps a single button ("Elouise Toolbox: Open settings"); everything else the module
// registers with config: true is taken out of that list at "setup" (after every part has registered its settings)
// and shown here instead, grouped by what it is for. The window reads each setting's own name, hint, type, choices
// and range from Foundry, so a setting is still described in one place: where it is registered. A setting not
// listed in GROUPS still shows, under "Other", so nothing is ever lost.
//
// The module's other buttons (the pinned character, the self-test, the FPS test) move here too, under "Tools".
// World settings are the GM's: a player sees them, marked GM, but can't change them.

const MODULE = "elouise-toolbox";
const { ApplicationV2 } = foundry.applications.api;

const GROUPS = [
    { id: "look", label: "Animation & sound", icon: "wisp",
        keys: ["canvasAnimations", "deckQuiet", "summonAnimationStyle", "spiritSounds", "spiritSoundVolume", "spiritWalkWall", "starPassageQuality", "chainStyle", "chainColour", "chainEffect", "chainCracks", "chainVolume", "astralChainsQuality", "smoothWalk"] },
    { id: "deck", label: "Deck & sheet", icon: "book",
        keys: ["herSheet", "deckThrallList", "followSelection", "requireNecromancer", "promptEndCombatCleanup", "notificationLevel"] },
    { id: "chat", label: "Chat", icon: "quill",
        keys: ["chatCardColors", "chatFlavor", "strikeHeaderArt", "dicerDefaults"] },
    { id: "rules", label: "Table rules", icon: "compass",
        keys: ["summonsCrumbleAtZero", "allowThrallVitality", "tendrilReach", "ghostFormEffects", "pairWildcardFiles", "replaceMissingArt", "suppressBrowseWarning"] },
    { id: "areas", label: "Area spells", icon: "moon",
        keys: ["disableAutomation", "defaultToWizard", "blockAoEWithWalls", "gmReviewMode"] }
];
const TOOL_MENUS = ["wheelOwnerMenu", "selfTest", "fpsTest"];   // buttons that move from Configure Settings to "Tools"

const moved = new Map();   // key → setting config, for every setting taken out of Configure Settings
const tools = [];          // { key, name, label, hint, icon, type, restricted }

const esc = (s) => foundry.utils.escapeHTML?.(String(s ?? "")) ?? String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const t = (s) => (s ? game.i18n.localize(s) : "");
const canEdit = (cfg) => cfg.scope !== "world" || game.user.isGM;

function field(key, cfg) {
    const id = `elo-set-${key}`, value = game.settings.get(MODULE, key), off = canEdit(cfg) ? "" : "disabled";
    const type = cfg.type?.name ?? typeof cfg.type;
    let input;
    if (cfg.type === Boolean || type === "Boolean") {
        input = `<input type="checkbox" id="${id}" name="${key}" ${value ? "checked" : ""} ${off}>`;
    } else if (cfg.choices) {
        input = `<select id="${id}" name="${key}" ${off}>${Object.entries(cfg.choices).map(([v, l]) =>
            `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(t(l))}</option>`).join("")}</select>`;
    } else if ((cfg.type === Number || type === "Number") && cfg.range) {
        const { min, max, step } = cfg.range;
        input = `<input type="range" id="${id}" name="${key}" min="${min}" max="${max}" step="${step}" value="${Number(value)}" ${off}>
            <output class="elo-set-num" for="${id}">${Math.round(Number(value) * 100)}%</output>`;
    } else if (cfg.type === Number || type === "Number") {
        input = `<input type="number" id="${id}" name="${key}" value="${Number(value)}" ${off}>`;
    } else {
        input = `<input type="text" id="${id}" name="${key}" value="${esc(value)}" ${off}>`;
    }
    const gm = cfg.scope === "world" ? `<span class="elo-set-gm" data-tooltip="${game.user.isGM ? "For everyone in the game" : "Only the GM can change this"}">GM</span>` : "";
    return `<div class="form-group">
        <label for="${id}">${esc(t(cfg.name) || key)} ${gm}</label>
        <div class="form-fields">${input}</div>
        ${cfg.hint ? `<p class="hint">${esc(t(cfg.hint))}</p>` : ""}
    </div>`;
}

export class ToolboxSettings extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: "elouise-toolbox-settings",
        tag: "form",
        classes: ["standard-form", "elo-book"],   // dressed like her sheet: styles/toolbox-settings.css
        window: { title: "Elouise Toolbox settings", icon: "fas fa-spa", resizable: true, contentClasses: ["standard-form"] },
        position: { width: 640, height: 680 },
        form: { handler: ToolboxSettings.save, closeOnSubmit: true }
    };

    tab = "look";

    /** Every group with something in it, in order, plus "Other" for any setting GROUPS doesn't name. */
    static groups() {
        const named = new Set(GROUPS.flatMap(g => g.keys));
        const list = GROUPS.map(g => ({ ...g, keys: g.keys.filter(k => moved.has(k)) })).filter(g => g.keys.length);
        const other = [...moved.keys()].filter(k => !named.has(k));
        if (other.length) list.push({ id: "other", label: "Other", icon: "lotus", keys: other });
        if (tools.some(m => !m.restricted || game.user.isGM)) list.push({ id: "tools", label: "Tools", icon: "satchel", keys: [] });
        return list;
    }

    static async save(_event, form) {
        const world = [], tasks = [];
        let reload = false;
        for (const [key, cfg] of moved) {
            if (!canEdit(cfg)) continue;
            const el = form.elements.namedItem(key);
            if (!el) continue;
            const type = cfg.type?.name ?? typeof cfg.type;
            let value = el.type === "checkbox" ? el.checked
                : (cfg.type === Number || type === "Number") ? Number(el.value) : el.value;
            if (value === game.settings.get(MODULE, key)) continue;
            if (cfg.requiresReload) { reload = true; if (cfg.scope === "world") world.push(key); }
            tasks.push(game.settings.set(MODULE, key, value));
        }
        await Promise.all(tasks);
        if (reload) {
            const confirm = foundry.applications.settings?.SettingsConfig?.reloadConfirm;
            if (confirm) await confirm({ world: world.length > 0 });
            else ui.notifications.info("Reload Foundry for some of these changes to take effect.");
        }
    }

    async _renderHTML() {
        const groups = ToolboxSettings.groups();
        if (!groups.some(g => g.id === this.tab)) this.tab = groups[0]?.id ?? "look";
        const page = (g) => g.id === "tools"
            ? tools.filter(m => !m.restricted || game.user.isGM).map(m => `<div class="form-group">
                <label>${esc(t(m.name))} ${m.restricted ? `<span class="elo-set-gm">GM</span>` : ""}</label>
                <div class="form-fields"><button type="button" data-tool="${m.key}"><i class="${esc(m.icon)}"></i> ${esc(t(m.label))}</button></div>
                ${m.hint ? `<p class="hint">${esc(t(m.hint))}</p>` : ""}
            </div>`).join("")
            : g.keys.map(k => field(k, moved.get(k))).join("");
        const div = document.createElement("div");
        div.innerHTML = `
            <div class="elo-set-body">
                <nav class="elo-set-tabs">${groups.map(g =>
                    `<button type="button" data-tab="${g.id}" class="${g.id === this.tab ? "active" : ""}"><i class="icon" data-icon="${g.icon}"></i> ${esc(g.label)}</button>`).join("")}<i class="elo-set-emblem" inert></i></nav>
                <div class="elo-set-pages">
                    ${groups.map(g => `<section class="elo-set-page ${g.id === this.tab ? "active" : ""}" data-page="${g.id}"><h2>${esc(g.label)}</h2>${page(g)}</section>`).join("")}
                    <footer class="form-footer"><button type="submit">Save changes</button></footer>
                </div>
            </div>`;
        return div;
    }

    _replaceHTML(result, content) {
        content.replaceChildren(...result.childNodes);
    }

    _onRender(context, options) {
        super._onRender?.(context, options);
        const root = this.element;
        let night = true;
        try { night = game.settings.get(MODULE, "herSheetNight") !== false; } catch { /* her sheet's choice, night or day */ }
        root.classList.toggle("elo-night", night);
        root.querySelectorAll("nav.elo-set-tabs [data-tab]").forEach(b => b.addEventListener("click", () => {
            this.tab = b.dataset.tab;
            root.querySelectorAll("nav [data-tab]").forEach(x => x.classList.toggle("active", x === b));
            root.querySelectorAll("[data-page]").forEach(p => p.classList.toggle("active", p.dataset.page === this.tab));
        }));
        root.querySelectorAll("input[type=range]").forEach(r => r.addEventListener("input", () => {
            const out = r.parentElement.querySelector("output");
            if (out) out.textContent = `${Math.round(Number(r.value) * 100)}%`;
        }));
        root.querySelectorAll("[data-tool]").forEach(b => b.addEventListener("click", () => {
            const m = tools.find(x => x.key === b.dataset.tool);
            if (m?.type) new m.type().render(true);
        }));
    }
}

/** Open the window (also from a macro: game.modules.get("elouise-toolbox").openSettings()). */
export const openToolboxSettings = () => new ToolboxSettings().render(true);

/** At "setup": move the module's settings and buttons out of Configure Settings and into this window. */
function gather() {
    for (const [id, cfg] of game.settings.settings) {
        if (!id.startsWith(`${MODULE}.`) || !cfg.config) continue;
        cfg.config = false;
        moved.set(id.slice(MODULE.length + 1), cfg);
    }
    for (const key of TOOL_MENUS) {
        const id = `${MODULE}.${key}`, menu = game.settings.menus.get(id);
        if (!menu) continue;
        tools.push({ key, ...menu });
        game.settings.menus.delete(id);
    }
    game.settings.registerMenu(MODULE, "toolboxSettings", {
        name: "Elouise Toolbox",
        label: "Open settings",
        hint: "All of the module's settings, grouped: animation and sound, deck and sheet, chat, table rules, area spells, and its tools.",
        icon: "fas fa-spa",
        type: ToolboxSettings,
        restricted: false
    });
    const api = game.modules.get(MODULE);
    if (api) api.openSettings = openToolboxSettings;
}

export function registerToolboxSettings() {
    Hooks.once("setup", gather);
}
