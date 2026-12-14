// Writes to an actor the current user may not own (an ally's sheet). Done directly when allowed,
// otherwise handed to the active GM over the module socket (handled in necro-hooks.js).

const SOCKET = "module.elouise-toolbox";

function askGM(payload) {
    if (!game.users.activeGM) {
        ui.notifications.warn("No GM is connected to apply this to another character.");
        return false;
    }
    game.socket.emit(SOCKET, payload);
    return true;
}

/** Add effect or condition items to an actor. */
export async function createItemsOnActor(actor, items) {
    if (!actor) return;
    if (actor.isOwner) return actor.createEmbeddedDocuments("Item", items);
    for (const itemData of items) askGM({ action: "addCondition", actorUuid: actor.uuid, itemData });
}

/** Restore Hit Points, capped at the actor's maximum. */
export async function healActor(actor, amount) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (!actor || !n) return;
    if (actor.isOwner) {
        const hp = actor.system?.attributes?.hp;
        if (!hp) return;
        return actor.update({ "system.attributes.hp.value": Math.min(hp.max, hp.value + n) });
    }
    askGM({ action: "healActor", actorUuid: actor.uuid, amount: n });
}
