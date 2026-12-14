import { prepareThrallPayload, tokenPortrait, applyBundledLook } from "../system/thrall-manager.js";
import { executeSpawn, createSpawnBatch, executeDelete } from "../system/socket.js";
import { notify, placementHint } from "../system/notify.js";
import { effectColor, zoneBorderColor } from "../system/effect-colors.js";
import {
    getSpellDC,
    getOrImportActor,
    applyCustomVisuals,
    createRangeIndicator,
    attachGhostHUD,
    createPlacementGhost,
    buildOwnerMap,
    snapTopLeft
} from "./spell-helpers.js";
import { getNecroEffect } from "../system/effect-catalog.js";
import { createNecroCard } from "../system/necro-card.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

export async function executeSheddingMatrix(actor, maxSpawns) {
    globalThis.NecroThrallHelper = globalThis.NecroThrallHelper || {};
    if (globalThis.NecroThrallHelper._isSheddingCorpses) {
        return notify("warn", "You are already shedding corpses! Right-click the canvas to cancel first.");
    }
    globalThis.NecroThrallHelper._isSheddingCorpses = true;

    const basePayload = await prepareThrallPayload(actor, "default");
    if (!basePayload) {
        globalThis.NecroThrallHelper._isSheddingCorpses = false;
        return;
    }

    const batch = createSpawnBatch();
    let currentSpawn = 0;
    placementHint("Click to place a thrall. Right-click undoes, Enter sends.");
    document.body.style.cursor = "crosshair";
    canvas.app.view.style.cursor = "crosshair";

    const gridSize = canvas.grid.size;
    const ghost = createPlacementGhost({ summon: "thrall", name: "Thrall" });
    canvas.tokens.addChild(ghost);

    const updateHUD = attachGhostHUD(ghost, { getCountText: () => `${currentSpawn + 1} of ${maxSpawns}` });
    const updateGhost = (evt) => {
        const pos = evt.data.getLocalPosition(canvas.app.stage);
        const snapped = snapTopLeft(pos);
        ghost.position.set(snapped.x, snapped.y);
        updateHUD(snapped.x, snapped.y);
    };
    canvas.stage.on("pointermove", updateGhost);

    const cleanUpSpawns = () => {
        globalThis.NecroThrallHelper._isSheddingCorpses = false;
        document.body.style.cursor = "";
        canvas.app.view.style.cursor = "";
        canvas.stage.off("pointermove", updateGhost);
        if (ghost && !ghost.destroyed) ghost.destroy();
    };

    const spawnHandler = async (evt) => {
        if (evt.data.button !== 0 && evt.data.button !== 2) {
            canvas.stage.once("pointerdown", spawnHandler);
            return;
        }
        if (evt.data.button === 2) {
            if (batch.undo()) {
                currentSpawn--;
                placementHint("Click to place a thrall. Right-click undoes, Enter sends.");
                canvas.stage.once("pointerdown", spawnHandler);
                return;
            }
            batch.cancel();
            cleanUpSpawns();
            return;
        }

        const pos = evt.data.getLocalPosition(canvas.app.stage);
        const snapped = snapTopLeft(pos);

        const clonedPayload = foundry.utils.deepClone(basePayload);
        const finalPayload = foundry.utils.mergeObject(clonedPayload, {
            actorLink: false,
            name: "Shed Corpse",
            x: snapped.x,
            y: snapped.y,
            elevation: actor?.getActiveTokens()[0]?.document?.elevation || 0,
            width: 1,
            height: 1,
            delta: { ownership: buildOwnerMap(actor) },
            flags: { "elouise-toolbox": { masterId: actor.id } }
        });

        // Shed corpses are ordinary thralls: they wear the thrall look. When that is the bundled art,
        // each corpse draws its own random set (like any new thrall); a custom Shed look still wins.
        if (/^\d+$/.test(String(basePayload.flags?.["elouise-toolbox"]?.bundledSet ?? ""))) applyBundledLook(finalPayload);
        await applyCustomVisuals(finalPayload, actor, "shed");

        currentSpawn++;
        notify("info", `Spawn request ${currentSpawn} queued...`);
        batch.add(finalPayload);

        if (currentSpawn < maxSpawns) {
            canvas.stage.once("pointerdown", spawnHandler);
        } else {
            cleanUpSpawns();
            batch.finish();
            notify("info", "All summons requested.");
        }
    };

    batch.bindKeys({
        onUndo: () => { currentSpawn--; placementHint("Click to place a thrall. Right-click undoes, Enter sends."); },
        onCancel: () => { canvas.stage.off("pointerdown", spawnHandler); cleanUpSpawns(); },
        onFinish: () => { canvas.stage.off("pointerdown", spawnHandler); cleanUpSpawns(); }
    });
    canvas.stage.once("pointerdown", spawnHandler);
}

globalThis.NecroThrallHelper = globalThis.NecroThrallHelper || {};
globalThis.NecroThrallHelper.executeSheddingMatrix = executeSheddingMatrix;

export function bindLivingGraveyardButtons(deck, html) {
    const activeGraveyard = canvas.scene
        ? canvas.scene.tokens.find(t => t.flags?.["elouise-toolbox"]?.masterId === deck.necroId && t.flags?.["elouise-toolbox"]?.isLivingGraveyard)
        : null;
    const $graveyardBtn =$(html).find(".living-graveyard-btn, .titan-drop-btn");

    if ($graveyardBtn.length > 0) {
        if (activeGraveyard) {
            $graveyardBtn.replaceWith(`
                <button type="button" class="el-tile dismiss-graveyard-btn" data-token-id="${activeGraveyard.id}">
                    <span class="t">Living Graveyard</span><span class="s">dismiss it</span>
                </button>
            `);

            $(html).find(".dismiss-graveyard-btn").on("click", async (e) => {
                e.preventDefault();
                await executeDelete(activeGraveyard.id, undefined, { dismiss: true });
                notify("info", "Living Graveyard dismissed.");
                deck.render(false);
            });
        } else {
            $graveyardBtn.off("click").on("click", async (e) => {
                e.preventDefault();
                e.stopPropagation();

                if (deck._isPlacingGraveyard) {
                    return notify("warn", "You are already placing a Graveyard! Right-click the canvas to cancel first.");
                }
                deck._isPlacingGraveyard = true;

                const actor = game.actors.get(deck.necroId) || game.user.character;
                if (!actor) { deck._isPlacingGraveyard = false; return; }

                const spell = actor.items.find(i => i.name === "Living Graveyard");
                if (!spell) { deck._isPlacingGraveyard = false; return notify("warn", "Living Graveyard spell not found on your sheet."); }

                const currentFocus = actor.system?.resources?.focus?.value || 0;
                if (currentFocus === 0) { deck._isPlacingGraveyard = false; return notify("warn", "You have no Focus Points to cast Living Graveyard!"); }

                const graveyardActor = await getOrImportActor("Living Graveyard");
                if (!graveyardActor) { deck._isPlacingGraveyard = false; return; }

                // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
                const reach = await chooseReachSource(actor, "Living Graveyard");
                if (reach === false) { deck._isPlacingGraveyard = false; return; }
                
                await actor.update({ "system.resources.focus.value": currentFocus - 1 });

                placementHint("Click to place the Living Graveyard. Right-click cancels.");
                document.body.style.cursor = "crosshair";
                canvas.app.view.style.cursor = "crosshair";

                // PF2e range from her space, diagonals 5/10/5 (system/pf2e-range.js): the line, the label and the click agree.
                const range = casterRange(actor, 120, 4, { spell: "living-graveyard", ...reachRange(actor, reach, "Living Graveyard") });
                const { necroCenter, rangeIndicator } = createRangeIndicator(actor, 120, { footprint: canvas.grid.size * 4, shape: range });
                const gridSize = canvas.grid.size;
                const ghost = createPlacementGhost({ width: gridSize * 4, height: gridSize * 4, summon: "graveyard", name: "Living Graveyard" });
                canvas.tokens.addChild(ghost);

                const updateHUD = attachGhostHUD(ghost, { width: gridSize * 4, height: gridSize * 4, necroCenter, maxRange: 120, measure: range?.feetTo ?? null, shape: range });
                const updateGhost = (evt) => {
                    const pos = evt.data.getLocalPosition(canvas.app.stage);
                    const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(pos) : pos;
                    ghost.position.set(snapped.x, snapped.y);
                    updateHUD(snapped.x, snapped.y);
                };

                canvas.stage.on("pointermove", updateGhost);

                const cleanUp = () => {
                    deck._isPlacingGraveyard = false;
                    document.body.style.cursor = "";
                    canvas.app.view.style.cursor = "";
                    canvas.stage.off("pointermove", updateGhost);
                    if (ghost && !ghost.destroyed) ghost.destroy();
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
                            notify("warn", "The Living Graveyard must be placed within 120 feet.");
                            canvas.stage.once("pointerdown", interactionHandler);
                            return;
                        }
                    }
                    range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

                    cleanUp();

                    let payload = (await graveyardActor.getTokenDocument()).toObject();
                    payload.x = snapped.x;
                    payload.y = snapped.y;
                    payload.name = "Living Graveyard";
                    payload.delta = { ownership: { [game.user.id]: 3 } };
                    payload.flags = { "elouise-toolbox": { masterId: actor.id, isLivingGraveyard: true } };
                    payload = await applyCustomVisuals(payload, actor, "graveyard");

                    const spawned = await executeSpawn(payload, undefined, { summon: "graveyard" });
                    if (spawned?.length) range?.spend();
                    const spawnedId = spawned?.[0]?.id || spawned?.[0]?._id;
                    let newTokenDoc = null;
                    for (let i = 0; i < 20; i++) {
                        newTokenDoc = canvas.scene?.tokens?.get(spawnedId);
                        if (newTokenDoc?.actor) break;
                        await new Promise(r => setTimeout(r, 100));
                    }

                    if (newTokenDoc && newTokenDoc.actor) {
                        await newTokenDoc.actor.createEmbeddedDocuments("Item", [await getNecroEffect("livingGraveyardLogic", {
                            flags: { "elouise-toolbox": { isLivingGraveyard: true } }
                        })]);

                        const [templateDoc] = await canvas.scene.createEmbeddedDocuments("MeasuredTemplate", [{
                            t: "circle",
                            user: game.user.id,
                            x: snapped.x + (gridSize * 2),
                            y: snapped.y + (gridSize * 2),
                            distance: 20,
                            fillColor: effectColor(actor, "graveyard", game.user.color?.css ?? game.user.color ?? "#4b5563"),
                            borderColor: zoneBorderColor(actor),
                            fillAlpha: 0.15,
                            flags: {}
                        }]);

                        const templateId = templateDoc ? templateDoc.id : null;
                        if (templateId) {
                            await newTokenDoc.update({ "flags.elouise-toolbox.graveyardTemplateId": templateId });
                        }

                        const exactDC = getSpellDC(actor);
                        await spell.update({
                            "system.defense.save.statistic": "fortitude",
                            "system.defense.save.basic": false,
                            "system.defense.save.dc.value": exactDC
                        });

                        const targetsData = {};
                        const validTargets = canvas.tokens.placeables.filter(t => {
                            if (!t.actor || t.id === newTokenDoc.id) return false;
                            const dist = Math.hypot(t.center.x - (snapped.x + (gridSize * 2)), t.center.y - (snapped.y + (gridSize * 2)));
                            return dist <= ((20 / canvas.scene.grid.distance) * gridSize);
                        });
                        validTargets.forEach(t => {
                            targetsData[t.id] = { id: t.id, name: t.name, img: tokenPortrait(t.document), hasRolled: false, isHealing: false, isImmune: false, hasApplied: false };
                        });
                        // Drawn by the card engine, so it looks and behaves like every other save card.
                        const aoeHtmlContent = await game.modules.get("elouise-toolbox").api.renderCard({
                            itemUuid: spell.uuid,
                            targets: targetsData,
                            itemName: "Living Graveyard",
                            saveType: "Fortitude",
                            saveDC: exactDC
                        });

                        await createNecroCard({
                            speaker: ChatMessage.getSpeaker({ actor }),
                            flavor: `<strong>Living Graveyard Spawned!</strong>`,
                            content: `
                                <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 4px; border-left: 4px solid #4b5563;">
                                    <p style="margin: 0 0 5px 0;">The ground violently erupts as a Gargantuan mass of earth and tombstones rises!</p>
                                    <p style="margin: 0 0 5px 0;"><b>Violent Shake:</b> All creatures in a 10-foot emanation must succeed at a Fortitude save or fall prone.</p>
                                    <hr>${aoeHtmlContent}
                                </div>
                            `,
                            flags: {
                                "elouise-toolbox": {
                                    templateId,
                                    documentName: "ManualTarget",
                                    itemUuid: spell.uuid,
                                    itemName: "Living Graveyard",
                                    saveType: "fortitude",
                                    saveDC: exactDC,
                                    isBasicSave: false,
                                    targets: targetsData,
                                    hazardDamage: null,
                                    isReactive: false,
                                    originMessageId: null
                                }
                            }
                        });
                    }
                };
                canvas.stage.once("pointerdown", interactionHandler);
            });
        }
    }

    const shedBtn = html.querySelector(".graveyard-shed-btn");
    if (shedBtn) {
        shedBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return;
            await executeSheddingMatrix(actor, 5);
        });
    }
}