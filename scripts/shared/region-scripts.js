// Every map zone this module makes runs the same one-line Execute Script:
//     REGION_SCRIPT (below)
// which hands the event to runRegionScript() here. What the zone does is decided from its flags, in this
// module's own code, not from code stored in the zone. That keeps spell details out of scripts, and lets the
// GM accept a zone from a player's client by checking that its script is exactly this line
// (sanitizeRegionData), instead of running whatever a request carried.

const MODULE_ID = "elouise-toolbox";

export const REGION_SCRIPT = `game.modules.get('${MODULE_ID}')?.api?.runRegionScript?.(event);`;

const flag = (doc, key) => doc?.getFlag?.(MODULE_ID, key);

function resolveApi() {
    return game.modules.get(MODULE_ID)?.api;
}

/** True when the actor counts as an enemy of the party for zone effects. */
function isEnemyActor(actor, tokenDoc) {
    const alliance = actor.system?.details?.alliance || actor.alliance;
    return alliance === "opposition" || tokenDoc?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE;
}

/** Blossoming Gore: enemies entering or starting a turn in it bleed; at turn end the zone asks its save. */
async function blossomingGore(event, region, originItemUuid) {
    if (!flag(region, "isArmed")) return;
    const tokenDoc = event.data?.token;
    const actor = tokenDoc?.actor;
    if (!actor || !isEnemyActor(actor, tokenDoc)) return;

    if (event.name === "tokenEnter" || event.name === "tokenTurnStart") {
        // Every client sees the event; only the active GM adds the bleed, so it is added once.
        if (!game.users.activeGM?.isSelf) return;
        const spell = originItemUuid ? await fromUuid(originItemUuid) : null;
        const bleedDmg = flag(region, "bleedDmg") ?? flag(spell, "bleedDmg") ?? "1d6";
        await actor.createEmbeddedDocuments("Item", [{
            type: "condition",
            name: "Persistent Damage",
            system: { slug: "persistent-damage", persistent: { formula: String(bleedDmg), damageType: "bleed", dc: 15 } }
        }]).catch(() => {});
    }

    if (event.name === "tokenTurnEnd" && originItemUuid) {
        const proxyEvent = { name: "tokenTurnStart", data: event.data, region: event.region, user: event.user };
        await resolveApi()?.handleRegionEvent?.(proxyEvent, originItemUuid);
    }
}

/**
 * Runs the zone's effect for one region event. Called by REGION_SCRIPT on every client that sees the event;
 * the handlers below decide which client acts (the GM for saves and damage, the mover for Blood Pool).
 */
export async function runRegionScript(event) {
    const region = event?.region;
    if (!region) return;
    const originItemUuid = flag(region, "originItemUuid");

    try {
        if (flag(region, "isBloodPool")) {
            // The player who stepped in decides whether to absorb it.
            if (event.user && !event.user.isSelf) return;
            const token = event.data?.token;
            if (token?.actor) await globalThis.NecroThrallHelper?.handleBloodPoolTrigger?.(region, token.object ?? token);
            return;
        }

        if (flag(region, "goreRegionId")) return await blossomingGore(event, region, originItemUuid);

        // Dread Mosquito Storm (and any zone with an arming delay) does nothing until armed.
        if (flag(region, "stormRegionId") && !flag(region, "isArmed")) return;

        if (originItemUuid) await resolveApi()?.handleRegionEvent?.(event, originItemUuid);
    } catch (err) {
        console.error(`${MODULE_ID} | Zone script failed for "${region.name}":`, err);
    }
}

/**
 * GM side: makes zone data sent from a player's client safe to create. Any Execute Script behaviour must
 * carry exactly REGION_SCRIPT; anything else is dropped. Returns the cleaned data (a copy).
 */
export function sanitizeRegionData(regionData) {
    if (!regionData || typeof regionData !== "object") return null;
    const clean = foundry.utils.deepClone(regionData);
    if (Array.isArray(clean.behaviors)) {
        clean.behaviors = clean.behaviors.filter(b => {
            if (b?.type !== "executeScript") return true;
            const ok = (b.system?.source ?? "").trim() === REGION_SCRIPT;
            if (!ok) console.warn(`${MODULE_ID} | Dropped a zone script that was not this module's own.`, b);
            return ok;
        });
    }
    return clean;
}
