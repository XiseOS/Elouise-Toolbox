// Spirit Walk: Elouise passes through walls like the spirit she is, until she ends it.
//
// It is an effect on her actor (PF2e effect "Spirit Walk", flag elouise-toolbox.spiritWalk), so everyone sees it,
// it shows on her token and sheet, and removing the effect ends it too. While it lasts her tokens move with the
// "Spirit Walk" movement action, which walls don't stop (Foundry: walls: null); it is selectable only while the
// effect is on. Her spirit look (spirit-form.js) grows paler, thinner and mistier while she walks.
// Switches: the Command Deck's abilities (and so the wheel's), the "Toggle Spirit Walk" keybinding, or the effect.

import { pinnedActor } from "../ui/wheel-pin.js";
import { notify } from "./notify.js";

const MODULE = "elouise-toolbox";
export const WALK = "spiritWalk";                     // the movement action, and the effect's flag
const IMG = "icons/magic/death/undead-ghost-strike-white.webp";

/** Her Spirit Walk effect, if it is on. */
export function walkEffect(actor) {
    return actor?.items?.find?.(i => i.type === "effect" && i.getFlag?.(MODULE, WALK)) ?? null;
}
export const isSpiritWalking = (actor) => !!walkEffect(actor);

function effectSource() {
    return {
        name: "Spirit Walk", type: "effect", img: IMG,
        system: {
            slug: "elouise-spirit-walk",
            description: { value: "<p>She slips through walls and solid things like the spirit she is. While this lasts, her token moves with <strong>Spirit Walk</strong>, which walls don't stop.</p><p>Remove this effect, or choose Spirit Walk again, to end it.</p>" },
            duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
            tokenIcon: { show: true },
            rules: [{ key: "RollOption", domain: "all", option: "self:spirit-walk" }]
        },
        flags: { [MODULE]: { [WALK]: true } }
    };
}

/** Switch Spirit Walk. Returns the new state, or null if it couldn't be changed. */
export async function toggleSpiritWalk(actor = pinnedActor()) {
    if (!actor) { notify("warn", "No character is pinned as the necromancer."); return null; }
    if (!actor.isOwner) { notify("warn", `You don't control ${actor.name}.`); return null; }
    const now = walkEffect(actor);
    if (now) { await now.delete(); return false; }
    await actor.createEmbeddedDocuments("Item", [effectSource()]);
    return true;
}

/** Every token of hers, on every scene. */
function tokensOf(actor) {
    if (actor.isToken) return actor.token ? [actor.token] : [];
    return game.scenes.contents.flatMap(s => s.tokens.filter(t => t.actorLink && t.actorId === actor.id));
}

/** Put her tokens on Spirit Walk, or back to their usual movement. */
async function moveAs(actor, on) {
    for (const doc of tokensOf(actor)) {
        if (!doc.isOwner) continue;
        const want = on ? WALK : null;
        if (on ? doc.movementAction === WALK : doc.movementAction !== WALK) continue;
        await doc.update({ movementAction: want }).catch(err => console.warn(`${MODULE} | Spirit Walk: couldn't set ${doc.name}'s movement`, err));
    }
}

/** At init: the movement action, and the keybinding. */
export function registerSpiritWalk() {
    CONFIG.Token.movement.actions[WALK] = {
        label: "Spirit Walk",
        icon: "fa-solid fa-ghost",
        order: 9,
        walls: null,                   // walls don't stop her
        terrainAction: "walk",
        canSelect: (token) => isSpiritWalking(token?.actor)
    };
    game.keybindings.register(MODULE, "toggleSpiritWalk", {
        name: "Toggle Spirit Walk",
        hint: "The pinned character passes through walls like a spirit, and looks more spectral, until it is toggled off. Also among the Command Deck's abilities.",
        editable: [],
        onDown: () => { toggleSpiritWalk(); return true; },
        restricted: false,
        precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
    });
}

/** At ready: follow the effect. `looks` redraws her spirit look (spirit-form.js) on every screen. */
export function setupSpiritWalk(looks) {
    const ours = (item) => item?.type === "effect" && item.getFlag?.(MODULE, WALK) && item.parent;
    Hooks.on("createItem", (item, _o, userId) => {
        if (!ours(item)) return;
        looks?.();
        if (userId === game.user.id) moveAs(item.parent, true);
    });
    Hooks.on("deleteItem", (item, _o, userId) => {
        if (!ours(item)) return;
        looks?.();
        if (userId === game.user.id) moveAs(item.parent, isSpiritWalking(item.parent));
    });
    // A token of hers put down while she walks walks too.
    Hooks.on("preCreateToken", (doc) => {
        if (isSpiritWalking(doc.actor)) doc.updateSource({ movementAction: WALK });
    });
}
