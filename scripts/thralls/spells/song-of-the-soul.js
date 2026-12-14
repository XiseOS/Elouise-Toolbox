import { notify } from "../system/notify.js";
import { createItemsOnActor, healActor } from "../system/gm-write.js";
import { getTokenDistance } from "./spell-helpers.js";
import { getNecroEffect } from "../system/effect-catalog.js";
import { NecroDialog } from "../ui/necro-dialog.js";
import { pickToken } from "../ui/token-picker.js";
import { broadcastFx } from "../system/canvas-fx.js";
import { castOrigin, reachCast } from "../system/reach-of-the-dead.js";

export async function executeSongOfTheSoul({ actor, tokenDoc }) {
    const currentFocus = actor.system?.resources?.focus?.value || 0;
    if (currentFocus === 0) return notify("warn", "You have no Focus Points to cast Song of the Soul!");

    const necroTokens = actor.getActiveTokens();
    if (necroTokens.length > 0 && getTokenDistance(tokenDoc, castOrigin(necroTokens[0])) > 30) {
        return notify("warn", "You must be within 30 feet of the thrall to cast Song of the Soul.");
    }

    let finalTarget = null;
    const explicitTargets = Array.from(game.user.targets).filter(t => getTokenDistance(tokenDoc, t) <= 15);

    if (explicitTargets.length === 1) {
        finalTarget = explicitTargets[0];
    } else {
        const eligibleAllies = canvas.tokens.placeables.filter(t => {
            if (!t.actor || t.id === tokenDoc.id) return false;
            const alliance = t.actor.system?.details?.alliance;
            const isFriendly = alliance === "party" || t.document.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY || t.actor.id === actor.id;
            if (!isFriendly) return false;
            return getTokenDistance(tokenDoc, t) <= 15;
        });

        if (eligibleAllies.length === 0) {
            return notify("warn", "Song of the Soul Failed: No valid allies (or yourself) within 15 feet of the thrall.");
        }
        // The most hurt first: that is usually who the song is for.
        const hurt = (t) => { const hp = t.actor?.system?.attributes?.hp; return hp?.max ? hp.value / hp.max : 1; };
        finalTarget = await pickToken({
            title: "Song of the Soul",
            prompt: "Who hears the song?",
            tokens: eligibleAllies.sort((a, b) => hurt(a) - hurt(b)), from: tokenDoc
        });
        if (!finalTarget) return;
    }

    if (!finalTarget || !finalTarget.actor) return;

    const targetDoc = finalTarget.document || finalTarget;
    const targetActor = finalTarget.actor;

    const traits = targetActor.system?.traits?.value || [];
    const isUndead = traits.includes("undead") || traits.some(tr => typeof tr === "string" && tr.toLowerCase() === "undead");
    const isConstruct = traits.includes("construct");

    if (isConstruct && !isUndead) {
        return notify("error", "Song of the Soul Failed: Target must be a living or undead creature.");
    }

    const spellRank = Math.max(1, Math.ceil((actor.level || 1) / 2));
    const spellTrait = isUndead ? "Void" : "Vitality";

    new NecroDialog({
        title: "Song of the Soul",
        content: `<p>Shape <b>${tokenDoc.name}</b> into a macabre instrument, restoring <b>${spellRank}d8 Hit Points</b> to <b>${targetDoc.name}</b> and granting Fast Healing ${spellRank} while in range?</p>`,
        buttons: {
            cast: {
                icon: '<i class="fas fa-music"></i>',
                label: "Play Song",
                callback: async () => {
                    const focusToSpend = actor.system?.resources?.focus?.value || 0;
                    if (focusToSpend > 0) await actor.update({ "system.resources.focus.value": focusToSpend - 1 });

                    reachCast(tokenDoc); // the cast is certain now (Reach of the Dead)
                    const DamageRoll = CONFIG.Dice.rolls.find(r => r.name === "DamageRoll");
                    if (DamageRoll) {
                        const roll = await new DamageRoll(`${spellRank}d8[healing]`).evaluate();
                        const actualHeal = roll.total;

                        await roll.toMessage({
                            speaker: ChatMessage.getSpeaker({ actor }),
                            flavor: `<strong>Song of the Soul</strong> <span class="tag" style="background: #222; color: #fff; padding: 2px 4px; font-size: 10px; border-radius: 2px;">${spellTrait}</span><br><b>${actor.name}</b> shapes ${tokenDoc.name} into an instrument, restoring <b>${actualHeal} HP</b> to ${targetDoc.name}!`
                        });

                        await healActor(targetActor, actualHeal);
                        // Canvas: the song drifts from the instrument to the one it heals, on every client.
                        broadcastFx("heal", { from: tokenDoc.id, to: targetDoc.id });
                    }

                    const thrallEffect = await getNecroEffect("songInstrument", {}, { targetName: targetDoc.name });
                    await createItemsOnActor(tokenDoc.actor, [thrallEffect]);

                    const recipientEffect = await getNecroEffect("songRecipient", {
                        flags: { "elouise-toolbox": { instrumentId: tokenDoc.id, spellRank: spellRank, isUndead: isUndead } }
                    }, { spellRank });
                    await createItemsOnActor(targetActor, [recipientEffect]);
                }
            },
            cancel: { icon: '<i class="fas fa-times"></i>', label: "Cancel" }
        },
        default: "cast"
    }).render(true);
}