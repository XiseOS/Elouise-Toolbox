// Every chat card the module posts goes through here, so chat-fx can style it in the module's colors
// (cards without a roll, like Conglomerate Grab or "Bone Armor Activated!", included).

const MODULE = "elouise-toolbox";

/**
 * A card that only narrates what the module already did (the token, deck or sheet shows it too).
 * Posted only when the GM turned "Narration cards in chat" on.
 */
export function createFlavorCard(data, options) {
    let on = false;
    try { on = game.settings.get(MODULE, "chatFlavor"); } catch { /* not registered yet */ }
    return on ? createNecroCard(data, options) : Promise.resolve(null);
}

/** ChatMessage.create, with the module's card flag added. */
export function createNecroCard(data, options) {
    // Shallow on purpose: the data can carry Roll instances, which must not be cloned.
    const tag = (d = {}) => ({ ...d, flags: { ...d.flags, [MODULE]: { ...d.flags?.[MODULE], card: true } } });
    return ChatMessage.create(Array.isArray(data) ? data.map(tag) : tag(data), options);
}
