import { executeSpawn } from "../system/socket.js";
import { notify, placementHint } from "../system/notify.js";
import { getOrImportActor, applyCustomVisuals, createRangeIndicator, attachGhostHUD, createPlacementGhost } from "./spell-helpers.js";
import { createNecroCard, createFlavorCard } from "../system/necro-card.js";
import { openNightmareField, closeNightmareField } from "../system/nightmare-field.js";
import { sequenceOf } from "../system/clip-fx.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

export function bindRecurringNightmareButtons(deck, html) {
    const nightmareBtn = html.querySelector(".conjure-nightmare-btn, .sustain-nightmare-btn");
    if (nightmareBtn) {
        nightmareBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            const isSustain = e.currentTarget.classList.contains("sustain-nightmare-btn");
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return;

            const currentCombat = game.combat;
            const currentRound = currentCombat ? `${currentCombat.id}-${currentCombat.round}` : "out-of-combat";

            const nightmareActor = await getOrImportActor("Recurring Nightmare");
            if (!nightmareActor) return;

            // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
            let reach = null;
            if (isSustain) {
                const lastSustained = actor.getFlag("elouise-toolbox", "nightmareSustainRound");
                if (currentCombat && lastSustained === currentRound) {
                    return notify("warn", "You can only resummon the Recurring Nightmare once per round.");
                }
                reach = await chooseReachSource(actor, "Recurring Nightmare");
                if (reach === false) return;
            } else {
                const currentFocus = actor.system?.resources?.focus?.value || 0;
                if (currentFocus === 0) return notify("warn", "You have no Focus Points to cast Recurring Nightmare!");
                reach = await chooseReachSource(actor, "Recurring Nightmare");
                if (reach === false) return;
                await actor.update({ "system.resources.focus.value": currentFocus - 1 });
            }

            placementHint("Click to manifest the Nightmare, occupied spaces allowed. Right-click cancels.");
            document.body.style.cursor = "crosshair";
            canvas.app.view.style.cursor = "crosshair";

            // One PF2e range for all three: the line, the gloom and the click (from her space, diagonals 5/10/5;
            // system/pf2e-range.js). Without a token of hers on the scene there is no range to keep.
            // A range modifier (registerRangeModifier, e.g. a Reach of the Dead toggle) may lengthen it or move its source.
            const range = casterRange(actor, 60, 1, { spell: "recurring-nightmare", ...reachRange(actor, reach, "Recurring Nightmare") });
            const necroDoc = range?.doc ?? null;
            const { necroCenter, rangeIndicator } = createRangeIndicator(actor, 60, { shape: range, field: false, tone: "violet" });
            // The gloom creeps out to the same range line while she chooses (system/nightmare-field.js).
            let fieldKey = necroDoc ? openNightmareField(necroDoc, range.feet, { footprint: 1 }) : null;
            const closeField = (delay = 0) => { if (fieldKey) closeNightmareField(fieldKey, { delay }); fieldKey = null; };
            const gridSize = canvas.scene.grid.size;
            const ghost = createPlacementGhost({ width: gridSize, height: gridSize, summon: "nightmare", tone: "violet", name: "Recurring Nightmare" });
            canvas.tokens.addChild(ghost);

            const updateHUD = attachGhostHUD(ghost, { necroCenter, maxRange: 60, measure: range?.feetTo ?? null, shape: range });
            const updateGhost = (evt) => {
                const pos = evt.data.getLocalPosition(canvas.app.stage);
                const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(pos) : pos;
                ghost.position.set(snapped.x, snapped.y);
                updateHUD(snapped.x, snapped.y);
            };

            canvas.stage.on("pointermove", updateGhost);

            const cleanUp = () => {
                document.body.style.cursor = "";
                canvas.app.view.style.cursor = "";
                canvas.stage.off("pointermove", updateGhost);
                ghost.destroy();
                if (rangeIndicator) rangeIndicator.destroy();
            };

            const interactionHandler = async (evt) => {
                if (evt.data.button !== 0 && evt.data.button !== 2) {
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
                if (evt.data.button === 2) {
                    if (!isSustain) {
                        const currentFocus = actor.system?.resources?.focus?.value || 0;
                        await actor.update({ "system.resources.focus.value": currentFocus + 1 });
                    }
                    cleanUp();
                    closeField();
                    return;
                }

                const pos = evt.data.getLocalPosition(canvas.app.stage);
                const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(pos) : pos;

                if (range) {
                    if (!range.allows(snapped.x, snapped.y)) {
                        notify("warn", "The Recurring Nightmare must be placed within 60 feet.");
                        canvas.stage.once("pointerdown", interactionHandler);
                        return;
                    }
                }
                range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

                cleanUp();

                let spawned = null;
                try {
                    const tokenDoc = await nightmareActor.getTokenDocument({ x: snapped.x, y: snapped.y });
                    const finalPayload = foundry.utils.mergeObject(tokenDoc.toObject(), {
                        actorLink: false,
                        ownership: { [game.user.id]: 3 },
                        flags: { "elouise-toolbox": { masterId: actor.id, isRecurringNightmare: true } },
                        elevation: actor?.getActiveTokens()[0]?.document?.elevation || 0,
                        delta: { ownership: { [game.user.id]: 3 } }
                    });
                    await applyCustomVisuals(finalPayload, actor, "nightmare");
                    spawned = await executeSpawn(finalPayload, undefined, { summon: "nightmare" });
                    if (spawned?.length) range?.spend();
                }
                // The gloom stays until the Nightmare has finished rising at the chosen spot, then creeps back
                // (at once when nothing rose: the GM said no, or it failed).
                finally { closeField(spawned?.length ? Math.min(9, (sequenceOf("riseNightmare")?.dur ?? 4) + .15) : 0); }
                const createdTokenId = spawned?.[0]?.id || spawned?.[0]?._id;

                if (isSustain && currentCombat) {
                    await actor.setFlag("elouise-toolbox", "nightmareSustainRound", currentRound);
                }
                await actor.unsetFlag("elouise-toolbox", "nightmareDestroyed");

                let attempts = 0;
                const triggerHaunt = async () => {
                    const liveTokenDoc = canvas.scene?.tokens?.get(createdTokenId);
                    if (liveTokenDoc) {
                        globalThis.NecroThrallHelper?.checkNightmareHaunt(liveTokenDoc);
                    } else if (attempts < 20) {
                        attempts++;
                        setTimeout(triggerHaunt, 100);
                    }
                };
                triggerHaunt();

                deck.render({ force: false });

                await createFlavorCard({
                    speaker: ChatMessage.getSpeaker({ actor }),
                    flavor: `<strong>Recurring Nightmare</strong>`,
                    content: `<p><b>${actor.name}</b> ${isSustain ? "Sustains the nightmare, resummoning" : "conjures"} the <b>Recurring Nightmare</b> into reality!</p>`
                });
            };

            canvas.stage.once("pointerdown", interactionHandler);
        });
    }

    const endNightmareBtn = html.querySelector(".end-nightmare-btn");
    if (endNightmareBtn) {
        endNightmareBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return;
            await actor.unsetFlag("elouise-toolbox", "nightmareDestroyed");
            notify("info", "The Recurring Nightmare fades completely into the ether.");
        });
    }
}