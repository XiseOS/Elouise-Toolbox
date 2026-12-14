import { createSpawnBatch } from "../system/socket.js";
import { notify, placementHint } from "../system/notify.js";
import { getOrImportActor, applyCustomVisuals, createRangeIndicator, attachGhostHUD, createPlacementGhost } from "./spell-helpers.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

export function bindSkeletalLancersButton(deck, html) {
    const lancersBtn = html.querySelector(".conjure-lancers-btn");
    if (!lancersBtn) return;

    lancersBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        const actor = game.actors.get(deck.necroId) || game.user.character;
        if (!actor) return;

        const currentFocus = actor.system?.resources?.focus?.value || 0;
        if (currentFocus === 0) return notify("warn", "You have no Focus Points to cast Skeletal Lancers!");

        const lancerActor = await getOrImportActor("Skeletal Lancer");
        if (!lancerActor) return;

        // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
        const reach = await chooseReachSource(actor, "Skeletal Lancers");
        if (reach === false) return;
        
        await actor.update({ "system.resources.focus.value": currentFocus - 1 });

        const batch = createSpawnBatch({ summon: "lancer", onSpawned: () => range?.spend() });
        let currentSpawnIndex = 0;
        const maxSpawns = 5;

        placementHint("Click to place a Lancer. Right-click undoes, Enter sends.");
        document.body.style.cursor = "crosshair";
        canvas.app.view.style.cursor = "crosshair";

        // PF2e range from her space, diagonals 5/10/5 (system/pf2e-range.js): the line, the label and the click agree.
        const range = casterRange(actor, 60, 1, { spell: "skeletal-lancer", ...reachRange(actor, reach, "Skeletal Lancers") });
        const { necroCenter, rangeIndicator } = createRangeIndicator(actor, 60, { shape: range });
        const gridSize = canvas.grid.size;
        const ghost = createPlacementGhost({ summon: "lancer", name: "Skeletal Lancer" });
        canvas.tokens.addChild(ghost);

        const updateHUD = attachGhostHUD(ghost, { necroCenter, maxRange: 60, measure: range?.feetTo ?? null, shape: range, getCountText: () => `${currentSpawnIndex + 1} of ${maxSpawns}` });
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
                if (batch.undo()) {
                    currentSpawnIndex--;
                    placementHint("Click to place a Lancer. Right-click undoes, Enter sends.");
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
                batch.cancel();
                if (currentSpawnIndex === 0) await actor.update({ "system.resources.focus.value": currentFocus });
                cleanUp();
                notify("info", `Finished summoning ${currentSpawnIndex} Skeletal Lancer(s).`);
                return;
            }

            const pos = evt.data.getLocalPosition(canvas.app.stage);
            const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(pos) : pos;

            if (range) {
                if (!range.allows(snapped.x, snapped.y)) {
                    notify("warn", "Skeletal Lancers must be placed within 60 feet.");
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
            }
            range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

            const tokenDoc = await lancerActor.getTokenDocument({ x: snapped.x, y: snapped.y });
            const finalPayload = foundry.utils.mergeObject(tokenDoc.toObject(), {
                actorLink: false,
                ownership: { [game.user.id]: 3 },
                flags: { "elouise-toolbox": { masterId: actor.id, isSkeletalLancer: true } },
                elevation: actor?.getActiveTokens()[0]?.document?.elevation || 0,
                delta: { ownership: { [game.user.id]: 3 } }
            });
            await applyCustomVisuals(finalPayload, actor, "lancer");

            currentSpawnIndex++;
            await batch.add(finalPayload);

            if (currentSpawnIndex < maxSpawns) {
                placementHint("Click to place a Lancer. Right-click undoes, Enter sends.");
                canvas.stage.once("pointerdown", interactionHandler);
            } else {
                cleanUp();
                batch.finish();
                notify("info", "All 5 Skeletal Lancers deployed.");
            }
        };

        batch.bindKeys({
            onUndo: () => { currentSpawnIndex--; placementHint("Click to place a Lancer. Right-click undoes, Enter sends."); },
            onCancel: () => { canvas.stage.off("pointerdown", interactionHandler); if (currentSpawnIndex === 0) actor.update({ "system.resources.focus.value": currentFocus }); cleanUp(); },
            onFinish: () => { canvas.stage.off("pointerdown", interactionHandler); cleanUp(); }
        });
        canvas.stage.once("pointerdown", interactionHandler);
    });
}