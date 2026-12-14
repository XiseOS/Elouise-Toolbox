import { notify } from "../system/notify.js";
import { getTokenDistance } from "./spell-helpers.js";
import { executeDelete } from "../system/socket.js";    
import { getNecroEffect } from "../system/effect-catalog.js";
import { pickToken } from "../ui/token-picker.js";
import { createNecroCard, createFlavorCard } from "../system/necro-card.js";
import { showsBundledArt, bundledLookUpdate, amalgamationSet } from "../system/summon-art.js";
import { fxEnabled, SUMMONS_ONLY } from "../system/canvas-fx.js";
import { broadcastFuse, FUSE_SWAP_MS } from "../system/summon-fx.js";

/** Thralls of hers within 30 feet of her that are adjacent to `tokenDoc` (Amalgamate's partners). */
function fusePartners(actor, necroToken, tokenDoc) {
    return canvas.tokens.placeables.filter(t => {
        if (t.id === tokenDoc.id || !t.actor) return false;
        const masterId = t.document.getFlag("elouise-toolbox", "masterId") || t.actor.getFlag("elouise-toolbox", "masterId");
        if (masterId !== actor.id) return false;
        if (getTokenDistance(tokenDoc, t) > 5) return false;
        return getTokenDistance(necroToken, t) <= 30;
    });
}

/**
 * The Amalgamate button in her abilities row: uses the selected thrall when it can fuse, or the only
 * one that can, or asks which thrall the other is grafted onto.
 */
export function bindAmalgamateButton(deck, html) {
    const btn = html.querySelector(".amalgamate-btn");
    if (!btn) return;
    btn.addEventListener("click", async (e) => {
        e.preventDefault();
        const actor = game.actors.get(deck.necroId) || game.user.character;
        if (!actor || !canvas.scene) return;
        const necroToken = actor.getActiveTokens()[0];
        if (!necroToken) return notify("warn", "No Necromancer token found on the canvas.");
        const mine = canvas.tokens.placeables.filter(t => t.actor && (t.document.getFlag("elouise-toolbox", "masterId") || t.actor.getFlag("elouise-toolbox", "masterId")) === actor.id);
        const able = mine.filter(t => getTokenDistance(necroToken, t) <= 30 && fusePartners(actor, necroToken, t.document).length > 0);
        if (!able.length) return notify("warn", "Amalgamate needs two of your thralls next to each other, within 30 feet of you.");
        const primary = able.find(t => t.controlled) ?? await pickToken({
            title: "Amalgamate", prompt: "Which thrall takes in the other?", tokens: able, from: necroToken,
            detail: (t) => `${fusePartners(actor, necroToken, t.document).length} next to it`
        });
        if (primary) await executeAmalgamate({ deck, actor, tokenDoc: primary.document });
    });
}

export async function executeAmalgamate({ deck, actor, tokenDoc }) {
    const necroTokens = actor.getActiveTokens();
    if (necroTokens.length === 0) return notify("warn", "No Necromancer token found on the canvas.");
    const necroToken = necroTokens[0];

    if (getTokenDistance(tokenDoc, necroToken) > 30) {
        return notify("warn", `${tokenDoc.name} is too far from you (must be within 30 feet).`);
    }

    const eligibleThralls = fusePartners(actor, necroToken, tokenDoc);

    if (eligibleThralls.length === 0) {
        return notify("warn", `There are no other adjacent thralls within 30 feet of you to fuse with ${tokenDoc.name}.`);
    }

    const secondaryToken = await pickToken({
        title: "Amalgamate", prompt: `Which thrall is torn apart and grafted onto <b>${tokenDoc.name}</b>?`,
        tokens: eligibleThralls, from: necroToken
    });
    if (!secondaryToken) return;
    const secondaryName = secondaryToken.name;
    const masterLevel = actor.level || 1;
    // The two people fused (read before the second leaves the board): their own painted pair, or the default.
    const fusedSet = amalgamationSet(tokenDoc, secondaryToken.document);

    // Canvas: her threads drag the two thralls into each other and the first swells to Large, on
    // every client. The second leaves the board, and the first grows, as they meet.
    broadcastFuse(secondaryToken.document, tokenDoc, 2 * canvas.grid.size);
    if (fxEnabled() && !SUMMONS_ONLY) await new Promise(r => setTimeout(r, FUSE_SWAP_MS));
    await executeDelete(secondaryToken.id);

    // A thrall in the bundled art becomes the painted Amalgamation (its frame fills the 2x2 space).
    const look = showsBundledArt(tokenDoc) ? bundledLookUpdate(tokenDoc, fusedSet, { remember: false })
        : { "texture.scaleX": 1.25, "texture.scaleY": 1.25 };
    await tokenDoc.update({
        name: `Amalgamation (${tokenDoc.name})`,
        width: 2,
        height: 2,
        ...look
    });

    const effectData = await getNecroEffect("amalgamation", {}, { masterLevel });

    if (tokenDoc.actor) {
        await tokenDoc.actor.createEmbeddedDocuments("Item", [effectData]);
    }

    deck.render({ force: false });

    await createFlavorCard({
        speaker: ChatMessage.getSpeaker({ actor }),
        flavor: `<strong>Amalgamate!</strong>`,
        content: `
            <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 4px; border-left: 4px solid #a855f7;">
                <p style="margin: 0 0 5px 0;"><b>${actor.name}</b> tears apart <b>${secondaryName}</b> and grafts its remains onto <b>${tokenDoc.name}</b>!</p>
                <p style="margin: 0; font-size: 0.95em;">The thrall swells into a <b>Large Amalgamation</b> (Speed 25 ft, Reach 10 ft) with <b>+${masterLevel} status bonus to Strike damage</b>.</p>
            </div>
        `
    });
}