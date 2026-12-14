// Who holds the command wheel. The GM pins one character (Elouise) in the module settings; only that
// character's player can open the wheel. While no player has the character, whoever runs it as GM is its
// player (a solo game). Left on "automatic", the pin falls on the world's only
// necromancer character, if there is exactly one.

import { isNecromancer } from "../system/necro-resolve.js";

const MODULE_ID = "elouise-toolbox";
const { ApplicationV2 } = foundry.applications.api;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/** The necromancer player characters of this world. */
function necromancers() {
    return game.actors.filter(a => a.type === "character" && isNecromancer(a));
}

/** The pinned character: the GM's choice, else the only necromancer character. Null if there is none. */
export function pinnedActor() {
    const id = game.settings.get(MODULE_ID, "wheelOwner");
    const chosen = id ? game.actors.get(id) : null;
    if (chosen) return chosen;
    const found = necromancers();
    return found.length === 1 ? found[0] : null;
}

/**
 * The players the pin names: whoever has the character assigned, and any other player who owns it. A GM
 * counts by ownership alone only while no one else has the character: then the GM is the one playing it.
 */
export function pinnedPlayers(actor = pinnedActor()) {
    if (!actor) return [];
    const players = game.users.filter(u => u.character?.id === actor.id || (!u.isGM && actor.testUserPermission(u, "OWNER")));
    return players.length ? players : game.users.filter(u => u.isGM);
}

/** Only the pinned character's player may open the wheel; the GM may not while a player has the character. */
export function isPinnedPlayer(user = game.user, actor = pinnedActor()) {
    return !!actor && pinnedPlayers(actor).some(u => u.id === user.id);
}

/** "Elouise (player: Xise)" for the settings window and the console. */
export function describePin() {
    const actor = pinnedActor();
    if (!actor) return "No one is pinned: there isn't exactly one necromancer character, so choose one.";
    const auto = !game.actors.get(game.settings.get(MODULE_ID, "wheelOwner"));
    const players = pinnedPlayers(actor).map(u => `${u.name}${u.active ? "" : " (offline)"}`);
    return `${actor.name}${auto ? " (automatic: the only necromancer)" : ""}, played by ${players.length ? players.join(", ") : "no one yet: give a player ownership of this character"}`;
}

/** The GM's picker, opened from the module settings. */
class WheelPinConfig extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: "elouise-wheel-pin",
        tag: "form",
        classes: ["standard-form"],
        window: { title: "Command wheel: pinned character", icon: "fas fa-thumbtack", contentClasses: ["standard-form"] },
        position: { width: 440, height: "auto" },
        form: { handler: WheelPinConfig.save, closeOnSubmit: true }
    };

    static async save(_event, _form, formData) {
        await game.settings.set(MODULE_ID, "wheelOwner", formData.object.actorId || "");
        ui.notifications.info(`Command wheel: ${describePin()}.`);
    }

    async _renderHTML() {
        const current = game.settings.get(MODULE_ID, "wheelOwner");
        const necros = necromancers();
        const others = game.actors.filter(a => a.type === "character" && !necros.includes(a));
        const option = (a) => `<option value="${a.id}" ${a.id === current ? "selected" : ""}>${esc(a.name)}</option>`;
        const auto = necros.length === 1 ? `Automatic: ${esc(necros[0].name)} (the only necromancer)` : "Automatic (works when there is exactly one necromancer)";
        const div = document.createElement("div");
        div.innerHTML = `
            <p><b>Pinned now:</b> ${esc(describePin())}</p>
            <div class="form-group">
                <label for="elouise-wheel-pin-actor">Pinned character</label>
                <div class="form-fields">
                    <select id="elouise-wheel-pin-actor" name="actorId">
                        <option value="" ${current && game.actors.get(current) ? "" : "selected"}>${auto}</option>
                        ${necros.length ? `<optgroup label="Necromancers">${necros.map(option).join("")}</optgroup>` : ""}
                        ${others.length ? `<optgroup label="Other characters">${others.map(option).join("")}</optgroup>` : ""}
                    </select>
                </div>
                <p class="hint">Only this character's player can open the command wheel (Shift+R unless they changed it in Configure Controls).
                It opens on the character's token, selected or not, and on one of their thralls when that thrall is selected or under the pointer.
                Nobody else can open it, the GM included, unless no player has this character: then the GM can.</p>
            </div>
            <footer class="form-footer"><button type="submit"><i class="fas fa-thumbtack"></i> Pin</button></footer>`;
        return div;
    }

    _replaceHTML(result, content) {
        content.replaceChildren(...result.childNodes);
    }
}

/** Register the pin (call at init). */
export function registerWheelPin() {
    game.settings.register(MODULE_ID, "wheelOwner", { scope: "world", config: false, type: String, default: "" });
    game.settings.registerMenu(MODULE_ID, "wheelOwnerMenu", {
        name: "Command wheel: pinned character",
        label: "Choose who holds the wheel",
        hint: "Pin one character (Elouise). Only that character's player can open the command wheel; the window shows who is pinned now.",
        icon: "fas fa-thumbtack",
        type: WheelPinConfig,
        restricted: true
    });
}
