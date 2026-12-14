import { prepareThrallPayload, getThrallPresets, defaultThrallLabel, buildPresetOptions, bindUniqueSlotFiltering, batchExcludeIds, payloadPresetId } from "../system/thrall-manager.js";
import { createSpawnBatch } from "../system/socket.js";
import { takeExtraThrall } from "../system/puppeteer.js";
import { notify, placementHint } from "../system/notify.js";
import { attachGhostHUD, createRangeIndicator, createPlacementGhost, buildOwnerMap } from "./spell-helpers.js";
import { NecroDialog } from "../ui/necro-dialog.js";
import { createNecroCard, createFlavorCard } from "../system/necro-card.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

// The Create Thrall placement under way, if any: what ends it, and a number that tells a later click from it.
let stopPlacing = null;
let placeRun = 0;

export function bindSummonThrallButtons(deck, html) {
    // 1. Standard Create Thrall Buttons (Spawn 1 / 2 / 3 / 4)
    html.querySelectorAll(".spawn-btn").forEach(btn => {
        btn.addEventListener("click", async (e) => {
            let count = parseInt(e.currentTarget.dataset.count, 10);
            e.currentTarget.blur?.(); // Enter and Space belong to the placement now, not to this button
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return notify("warn", "No Necromancer found! Please assign a character to your user.");

            // The Puppeteer's extra thrall, once per round: used up only when it is really there (system/puppeteer.js).
            const extra = takeExtraThrall(actor), own = count;
            if (extra) count += 1;

            const presets = getThrallPresets(actor);
            /** Straight to placing: one entry of `selections` per thrall ("default", "random" or a portfolio id). */
            const place = async (selections) => {
                stopPlacing?.(); // clicked again while still placing: start over instead of placing twice at once
                const run = ++placeRun;
                let stopped = false;

                // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
                const reach = await chooseReachSource(actor, "Create Thrall");
                if (reach === false || run !== placeRun) return;
                
                const batch = createSpawnBatch({
                    onSpawned: () => range?.spend(),
                    onCount: async (n) => {
                        if (n <= own || !(await extra?.arrived())) return;
                        await createFlavorCard({
                            speaker: ChatMessage.getSpeaker({ actor }),
                            content: `<p><strong>Thrall Proliferation!</strong> <b>${actor.name}</b> twists the magic to spawn an additional thrall this round.</p>`
                        });
                    }
                });
                let currentSpawnIndex = 0;
                const producedIds = new Set();
                // The next thrall is made ready while its place is being chosen, so a click puts it down at once.
                const prepare = (i) => {
                    const made = prepareThrallPayload(actor, selections[i], { excludeIds: batchExcludeIds(presets, selections, i, producedIds) });
                    made.catch(() => {}); // reported by the click that needs it
                    return { i, made };
                };
                let ready = prepare(0);

                placementHint("Click to place a summon. Right-click undoes, Enter sends.");
                document.body.style.cursor = "crosshair";
                canvas.app.view.style.cursor = "crosshair";

                const necroTokens = actor.getActiveTokens();
                // PF2e range from her space, diagonals 5/10/5 (system/pf2e-range.js): the line, the label and the click agree.
                const range = casterRange(actor, 30, 1, { spell: "create-thrall", ...reachRange(actor, reach, "Create Thrall") });
                const { rangeIndicator } = createRangeIndicator(actor, 30, { shape: range });

                const gridSize = canvas.grid.size;
                const ghost = createPlacementGhost({ summon: "thrall", name: "Thrall" });
                canvas.tokens.addChild(ghost);

                const masterCenter = necroTokens.length > 0 ? necroTokens[0].center : null;
                const updateHUD = attachGhostHUD(ghost, { necroCenter: masterCenter, maxRange: 30, measure: range?.feetTo ?? null, shape: range, getCountText: () => (count > 1 ? `${currentSpawnIndex + 1} of ${count}${extra && currentSpawnIndex >= own ? " · extra" : ""}` : "") });
                const updateGhost = (event) => {
                    const position = event.data.getLocalPosition(canvas.app.stage);
                    const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(position) : position;
                    ghost.position.set(snapped.x, snapped.y);
                    updateHUD(snapped.x, snapped.y);
                };

                canvas.stage.on("pointermove", updateGhost);

                const cleanUp = () => {
                    stopped = true;
                    if (run === placeRun) stopPlacing = null;
                    document.body.style.cursor = "";
                    canvas.app.view.style.cursor = "";
                    canvas.stage.off("pointermove", updateGhost);
                    ghost.destroy();
                    if (rangeIndicator) rangeIndicator.destroy();
                };

                const interactionHandler = async (event) => {
                    if (event.data.button !== 0 && event.data.button !== 2) {
                        canvas.stage.once("pointerdown", interactionHandler);
                        return;
                    }
                    if (event.data.button === 2) {
                        if (batch.undo()) {
                            currentSpawnIndex--;
                            placementHint("Click to place a summon. Right-click undoes, Enter sends.");
                            canvas.stage.once("pointerdown", interactionHandler);
                            return;
                        }
                        batch.cancel();
                        notify("info", "Summoning cancelled.");
                        cleanUp();
                        return;
                    }

                    const position = event.data.getLocalPosition(canvas.app.stage);
                    const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(position) : position;

                    if (range && !range.allows(snapped.x, snapped.y)) {
                        notify("warn", "Thralls must be placed within 30 feet.");
                        canvas.stage.once("pointerdown", interactionHandler);
                        return;
                    }
                    range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

                    if (ready?.i !== currentSpawnIndex) ready = prepare(currentSpawnIndex);
                    const basePayload = await ready.made;
                    ready = null;
                    if (stopped) return; // cancelled or started over while the thrall was being prepared
                    if (!basePayload) { batch.finish(); cleanUp(); return; }
                    producedIds.add(payloadPresetId(basePayload));

                    const finalPayload = foundry.utils.mergeObject(basePayload, {
                        x: snapped.x,
                        y: snapped.y,
                        delta: { ownership: buildOwnerMap(actor) }
                    });

                    currentSpawnIndex++;
                    if (currentSpawnIndex > own && game.user.isGM) extra?.placed();
                    notify("info", `Summon ${currentSpawnIndex} placed.`);
                    batch.add(finalPayload);

                    if (currentSpawnIndex < count) {
                        placementHint("Click to place a summon. Right-click undoes, Enter sends.");
                        canvas.stage.once("pointerdown", interactionHandler);
                        ready = prepare(currentSpawnIndex);
                    } else {
                        cleanUp();
                        if (extra) extra.placed();
                        batch.finish();
                        notify("info", "All summons placed.");
                    }
                };

                batch.bindKeys({
                    onUndo: () => { currentSpawnIndex--; placementHint("Click to place a summon. Right-click undoes, Enter sends."); },
                    onCancel: () => { canvas.stage.off("pointerdown", interactionHandler); cleanUp(); },
                    onFinish: () => { if (currentSpawnIndex > own) extra?.placed(); canvas.stage.off("pointerdown", interactionHandler); cleanUp(); }
                });
                canvas.stage.once("pointerdown", interactionHandler);
                stopPlacing = () => { canvas.stage.off("pointerdown", interactionHandler); batch.cancel(); cleanUp(); };
            };

            // Plain click: the default thrall, nothing to confirm. Alt+click: choose who comes first.
            if (!e.altKey) return place(Array(count).fill("default"));

            const optionsHtml = buildPresetOptions(actor, presets);
            let formHtml = `<form><p>Select the identities for your summons:</p>`;
            for (let i = 0; i < count; i++) {
                formHtml += `
                    <div class="form-group">
                        <label>Summon ${i + 1}:</label>
                        <div class="form-fields">
                            <select id="preset-selector-${i}">${optionsHtml}</select>
                        </div>
                    </div>`;
            }
            formHtml += `</form>`;

            new NecroDialog({
                title: "Summoning Ritual",
                content: formHtml,
                buttons: {
                    summon: {
                        icon: '<i class="fas fa-magic"></i>',
                        label: "Summon",
                        callback: (dialogHtml) => {
                            const selections = [];
                            for (let i = 0; i < count; i++) {
                                const val = dialogHtml[0].querySelector(`#preset-selector-${i}`).value;
                                const preset = presets.find(p => p.id === val);
                                if (preset?.isUnique && selections.includes(val)) {
                                    notify("error", `Summoning Ritual Failed: ${preset.name} is unique and cannot be summoned multiple times.`);
                                    return;
                                }
                                selections.push(val);
                            }
                            return place(selections);
                        }
                    },
                    cancel: { icon: '<i class="fas fa-times"></i>', label: "Cancel" }
                },
                default: "summon",
                render: (dialogHtml) => bindUniqueSlotFiltering(dialogHtml[0], presets, "select[id^='preset-selector-']")
            }).render(true);
        });
    });

    // 2. Instant Army Button (Up to 20 Thralls)
    const instantArmyBtn = html.querySelector(".instant-army-btn");
    if (instantArmyBtn) {
        instantArmyBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return;

            if (actor.getFlag("elouise-toolbox", "instantArmyUsed")) {
                return notify("warn", "You have already exhausted your emergency cache today.");
            }

            const presets = typeof getThrallPresets === "function" ? getThrallPresets(actor) : [];
            let optionsHtml = `<option value="default">${defaultThrallLabel(actor)}</option><option value="random">(Random Non-Unique Family Member)</option>`;
            presets.forEach(p => { if (!p.isUnique) optionsHtml += `<option value="${p.id}">${p.name}</option>`; });

            new NecroDialog({
                title: "Instant Army",
                content: `<p>Call upon your reserve cache to spawn up to <b>20 thralls</b>!</p><form><div class="form-group" style="margin-bottom: 8px;"><label>Thrall Type:</label><select id="army-preset" style="width: 100%;">${optionsHtml}</select></div></form>`,
                buttons: {
                    summon: {
                        icon: '<i class="fas fa-skull"></i>',
                        label: "Arise",
                        callback: async (dHtml) => {
                            const presetId = dHtml.find("#army-preset").val();
                            await actor.setFlag("elouise-toolbox", "instantArmyUsed", true);

                            await createFlavorCard({
                                speaker: ChatMessage.getSpeaker({ actor }),
                                flavor: `<strong>Instant Army</strong>`,
                                content: `<div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 4px; border-left: 4px solid #9333ea;"><p style="margin: 0;"><b>${actor.name}</b> tears the veil, calling upon an emergency reserve of the dead!</p><p style="margin: 4px 0 0 0; font-size: 0.9em; color: #d8b4fe;">Up to 20 thralls emerge from the grave.</p></div>`
                            });

                            const batch = createSpawnBatch();
                            let currentSpawnIndex = 0;
                            const maxSpawns = 20;

                            placementHint("Click to place a thrall. Right-click undoes, Enter sends.");
                            document.body.style.cursor = "crosshair";
                            canvas.app.view.style.cursor = "crosshair";

                            const gridSize = canvas.grid.size;
                            const ghost = createPlacementGhost({ summon: "thrall", name: "Thrall" });
                            canvas.tokens.addChild(ghost);

                            const updateHUD = attachGhostHUD(ghost, { getCountText: () => `${currentSpawnIndex + 1} of ${maxSpawns}` });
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
                                if (currentSpawnIndex > 0) notify("info", `Instant Army deployed ${currentSpawnIndex} thrall(s).`);
                                deck.render({ force: false });
                            };

                            const interactionHandler = async (evt) => {
                                if (evt.data.button !== 0 && evt.data.button !== 2) {
                                    canvas.stage.once("pointerdown", interactionHandler);
                                    return;
                                }
                                if (evt.data.button === 2) {
                                    if (batch.undo()) {
                                        currentSpawnIndex--;
                                        placementHint("Click to place a thrall. Right-click undoes, Enter sends.");
                                        canvas.stage.once("pointerdown", interactionHandler);
                                        return;
                                    }
                                    batch.cancel();
                                    cleanUp();
                                    return;
                                }

                                const pos = evt.data.getLocalPosition(canvas.app.stage);
                                const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(pos) : pos;

                                const basePayload = await prepareThrallPayload(actor, presetId);
                                if (!basePayload) { batch.finish(); cleanUp(); return; }

                                const finalPayload = foundry.utils.mergeObject(basePayload, {
                                    x: snapped.x,
                                    y: snapped.y,
                                    delta: { ownership: buildOwnerMap(actor) }
                                });

                                currentSpawnIndex++;
                                batch.add(finalPayload);

                                if (currentSpawnIndex < maxSpawns) {
                                    placementHint("Click to place a thrall. Right-click undoes, Enter sends.");
                                    canvas.stage.once("pointerdown", interactionHandler);
                                } else {
                                    cleanUp();
                                    batch.finish();
                                }
                            };

                            batch.bindKeys({
                                onUndo: () => { currentSpawnIndex--; placementHint("Click to place a thrall. Right-click undoes, Enter sends."); },
                                onCancel: () => { canvas.stage.off("pointerdown", interactionHandler); cleanUp(); },
                                onFinish: () => { canvas.stage.off("pointerdown", interactionHandler); cleanUp(); }
                            });
                            canvas.stage.once("pointerdown", interactionHandler);
                        }
                    },
                    cancel: { icon: '<i class="fas fa-times"></i>', label: "Cancel" }
                },
                default: "summon"
            }).render(true);
        });
    }
}