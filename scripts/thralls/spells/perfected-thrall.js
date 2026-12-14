import { executeSpawn } from "../system/socket.js";
import { notify, placementHint } from "../system/notify.js";
import { getOrImportActor, createRangeIndicator, attachGhostHUD, createPlacementGhost } from "./spell-helpers.js";
import { wantsBundledSummonArt, applyBundledSummonLook } from "../system/summon-art.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

export function bindPerfectedThrallButton(deck, html) {
    $(html).off("click", "button:contains('Perfected'), .conjure-perfected-btn")
        .on("click", "button:contains('Perfected'), .conjure-perfected-btn", async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return notify("warn", "No Necromancer found!");

            const currentFocus = actor.system?.resources?.focus?.value || 0;
            if (currentFocus === 0) return notify("warn", "You have no Focus Points to conjure a Perfected Thrall!");

            const perfActor = await getOrImportActor("Perfected Thrall");
            if (!perfActor) return;

            // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
            const reach = await chooseReachSource(actor, "Perfected Thrall");
            if (reach === false) return;
            
            await actor.update({ "system.resources.focus.value": currentFocus - 1 });

            placementHint("Click to place the Perfected Thrall. Right-click cancels.");
            document.body.style.cursor = "crosshair";
            canvas.app.view.style.cursor = "crosshair";

            // PF2e range from her space, diagonals 5/10/5 (system/pf2e-range.js): the line, the label and the click agree.
            const range = casterRange(actor, 60, 1, { spell: "perfected-thrall", ...reachRange(actor, reach, "Perfected Thrall") });
            const { necroCenter, rangeIndicator } = createRangeIndicator(actor, 60, { shape: range });
            const gridSize = canvas.grid.size;
            const ghost = createPlacementGhost({ summon: "perfected", name: "Perfected Thrall" });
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
                    await actor.update({ "system.resources.focus.value": currentFocus });
                    cleanUp();
                    return;
                }

                const pos = evt.data.getLocalPosition(canvas.app.stage);
                const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(pos) : pos;

                if (range) {
                    if (!range.allows(snapped.x, snapped.y)) {
                        notify("warn", "The Perfected Thrall must be placed within 60 feet.");
                        canvas.stage.once("pointerdown", interactionHandler);
                        return;
                    }
                }
                range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

                cleanUp();
                const tokenDoc = await perfActor.getTokenDocument({ x: snapped.x, y: snapped.y });
                const finalPayload = foundry.utils.mergeObject(tokenDoc.toObject(), {
                    actorLink: false,
                    ownership: { [game.user.id]: 3 },
                    flags: { "elouise-toolbox": { masterId: actor.id, isPerfectedThrall: true } },
                    elevation: actor?.getActiveTokens()[0]?.document?.elevation || 0,
                    delta: { ownership: { [game.user.id]: 3 } }
                });

                if (wantsBundledSummonArt(actor, finalPayload)) applyBundledSummonLook(finalPayload, "perfected");
                const made = await executeSpawn(finalPayload, undefined, { summon: "perfected" }).catch(err => console.error(err));
                if (made?.length) range?.spend();
            };

            canvas.stage.once("pointerdown", interactionHandler);
        });
}