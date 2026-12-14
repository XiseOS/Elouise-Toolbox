// Casting her grave spells from her character sheet. PF2e's own Cast only spends the Focus Point and posts a card, so
// for the spells this module plays itself the click goes to the command deck's version instead: summons are placed on
// the map, spells that go through a thrall ask which one. Every other spell stays PF2e's.

import { notifyForce as notify } from "../system/notify.js";      // a Cast that does nothing always says why
import { placingNow } from "../system/socket.js";

const MODULE = "elouise-toolbox";

// The deck's button for each spell that stands on its own.
const SUMMONS = {
    "create-thrall": "spawn-btn", "conglomerate-of-limbs": "conjure-conglom-btn", "living-graveyard": "living-graveyard-btn",
    "skeletal-lancers": "conjure-lancers-btn", "bloody-tendrils": "conjure-tendrils-btn", "perfected-thrall": "conjure-perfected-btn",
    "dread-mosquito-storm": "dms-btn", "dread-mosquito-swarm": "dms-btn", "recurring-nightmare": "conjure-nightmare-btn",
    "body-shield": "body-shield-btn", "amalgamate": "amalgamate-btn"
};
// The deck's action for each spell cast through one of her thralls.
const THROUGH = {
    "necrotic-bomb": "explode", ...Object.fromEntries(["bony-barrage", "bone-spear", "blossoming-gore", "flesh-tsunami", "zombie-horde", "calcification",
        "temporary-possession", "deathly-scream", "life-tap", "blood-infusion", "dead-weight", "muscle-barrier", "song-of-the-soul", "bind-heroic-spirit",
        "reanimate-foe", "bone-burst", "consume-thrall"].map(k => [k, k]))
};

const slugOf = (text) => String(text ?? "").replace(/\s*\(.*\)$/, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");

/** The module's own spell behind an item, or null: by its name, or its slug where the name is translated or changed. */
export function ownSpell(item) {
    if (item?.type !== "spell") return null;
    return [slugOf(item.name), slugOf(item.slug ?? item.system?.slug)].find(s => Object.hasOwn(SUMMONS, s) || Object.hasOwn(THROUGH, s)) ?? null;
}

let busy = false;

/** Cast one of the module's own spells for `actor`, the way the command deck does. */
export async function castOwn(actor, spell, event) {
    const key = ownSpell(spell);
    if (!key || busy) return;
    if (!canvas?.ready || !canvas.scene) return notify("warn", `${spell.name} needs an open scene.`);
    if (placingNow() || document.body.style.cursor === "crosshair") return notify("warn", "Finish placing the last one first, or right-click to cancel it.");
    busy = true;
    let go = null;
    try {
        const [{ deckFor }, { bindHeaderSpellButtons }] = await Promise.all([import("./radial-menu.js"), import("../spells/index.js")]);
        const deck = deckFor(actor.id), now = await deck.constructor.prototype._prepareContext.call(deck, {});
        go = Object.hasOwn(SUMMONS, key) ? summon(key, deck, now, bindHeaderSpellButtons, event) : await through(THROUGH[key], spell, actor, deck, now, event);
    } finally {
        busy = false;
    }
    return go?.();
}

function summon(key, deck, now, bind, event) {
    let cls = SUMMONS[key];
    if (key === "living-graveyard" && now.isGraveyardActive) return void notify("info", "The Living Graveyard already walks. The command deck can dismiss it.");
    if (cls === "dms-btn" && now.activeStormCount) return void notify("info", "The Mosquito Storm is already on the field. The command deck can end it.");
    if (key === "recurring-nightmare") {
        if (now.canSustainNightmare) cls = "sustain-nightmare-btn";
        else if (!now.canConjureNightmare) return void notify("info", "The Recurring Nightmare is already here.");
    }
    const blocked = now.abilities?.find(a => a.cls === cls && a.disabled);
    if (blocked) return void notify("warn", blocked.tip);
    const holder = document.createElement("div"), button = document.createElement("button");
    button.type = "button";
    button.className = cls;
    if (cls === "spawn-btn") button.dataset.count = "1";
    holder.append(button);
    bind(deck, holder);
    return () => { button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: !!event?.altKey, shiftKey: !!event?.shiftKey })); };
}

async function through(action, spell, actor, deck, now, event) {
    const able = now.activeThralls.map(t => ({ ...t, spell: t.spells.find(s => s.key === action), token: canvas.tokens.get(t.id) })).filter(t => t.spell && t.token);
    if (!able.length) return void notify("warn", `${spell.name} goes through one of your thralls. Raise one first.`);
    if (able.every(t => t.spell.short || t.spell.disabled)) return void notify("warn", able[0].spell.tip);
    const chosen = able.filter(t => t.token.controlled), ids = new Map(able.map(t => [t.id, t]));
    let token = chosen.length === 1 ? chosen[0].token : null;
    if (!token) {
        const { pickToken } = await import("./token-picker.js");
        token = await pickToken({
            title: spell.name, prompt: "Which thrall do you cast it through?", tokens: able.map(t => t.token), from: actor.getActiveTokens()[0] ?? null, confirm: "Cast",
            detail: (t) => { const s = ids.get((t.document ?? t).id)?.spell; return s?.far ? `Beyond ${s.range} ft` : ""; }
        });
    }
    if (!token) return null;
    const button = document.createElement("button");
    button.className = "el-spell";
    button.dataset.actionKey = action;
    return () => deck._runAction(event, token.id, button);
}

/** On her sheet, in either look: a click on Cast for one of those spells is ours. `casting` hears about it. */
export function bindCasting(app, form, casting) {
    form?.addEventListener("click", (e) => {
        const on = e.target.closest?.("[data-action=cast-spell]"), id = on?.closest("[data-item-id]")?.dataset.itemId;
        const spell = id ? app.actor.items.get(id) : null;
        if (!ownSpell(spell)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        casting?.();
        castOwn(app.actor, spell, e).catch(err => {
            console.error(`${MODULE} | ${spell.name} could not be cast from the sheet:`, err);
            notify("error", `${spell.name} could not be cast: ${err?.message ?? err}`);
        });
    }, { capture: true });
}
