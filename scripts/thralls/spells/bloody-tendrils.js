import { REGION_SCRIPT } from "../../shared/region-scripts.js";
import { createSpawnBatch } from "../system/socket.js";
import { notify, placementHint } from "../system/notify.js";
import { buildTendrilEffect, noteZoneVisibility } from "../system/tendril-zone.js";
import { getSpellDC, getOrImportActor, applyCustomVisuals, createRangeIndicator, attachGhostHUD, createPlacementGhost, buildNecroSpellData } from "./spell-helpers.js";
import { buildThrallStrikeData } from "./thrall-strike.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

export function bindBloodyTendrilsButton(deck, html) {
    const conjureBtn = html.querySelector(".conjure-tendrils-btn");
    if (!conjureBtn) return;

    conjureBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        const actor = game.actors.get(deck.necroId) || game.user.character;
        if (!actor) return notify("warn", "No Necromancer found!");

        const sRank = Math.max(1, Math.ceil(actor.level / 2));
        const count = 3 + Math.floor(Math.max(0, sRank - 3) / 3);

        const tendrilActor = await getOrImportActor("Bloody Tendril");
        if (!tendrilActor) return;

        const currentFocus = actor.system?.resources?.focus?.value || 0;
        if (currentFocus === 0) return notify("warn", "You have no Focus Points to conjure tendrils!");

        // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
        const reach = await chooseReachSource(actor, "Bloody Tendrils");
        if (reach === false) return;
        
        await actor.update({ "system.resources.focus.value": currentFocus - 1 });

        const spellRank = Math.ceil(actor.level / 2);
        const diceCount = 1 + Math.floor(Math.max(0, spellRank - 3) / 3);
        const exactDC = getSpellDC(actor);

        let tendrilsSpell = actor.items.find(i => ["spell", "feat", "action"].includes(i.type) && (i.name.toLowerCase().includes("bloody tendrils") || i.system?.slug?.includes("bloody-tendrils")));
        const spellSystemData = {
            level: { value: spellRank },
            traits: { value: ["necromancer", "manipulate", "concentrate", "focus", "uncommon"] },
            tradition: { value: "divine" },
            defense: { save: { statistic: "reflex", basic: true, dc: { value: exactDC } } },
            damage: { "0": { formula: `${diceCount}d12`, type: "bludgeoning" } }
        };

        if (!tendrilsSpell) {
            const created = await actor.createEmbeddedDocuments("Item", [await buildNecroSpellData("Bloody Tendrils", "icons/skills/wounds/blood-spurt-spray-red.webp", spellSystemData)]);
            tendrilsSpell = created[0];
        } else {
            await tendrilsSpell.update({ system: spellSystemData });
        }

        await tendrilsSpell.setFlag("elouise-toolbox", "ignoreAoE", true);
        await tendrilsSpell.setFlag("elouise-toolbox", "rules", [
            { context: "tokenTurnEnd", outcome: "always", promptSave: true, alliance: "enemy" },
            { context: "turnEnd", outcome: "always", promptSave: true, alliance: "enemy" }
        ]);
        await tendrilsSpell.setFlag("elouise-toolbox", "useCustomDamage", true);
        await tendrilsSpell.setFlag("elouise-toolbox", "customDamage", `${diceCount}d12`);
        await tendrilsSpell.setFlag("elouise-toolbox", "customDamageType", "bludgeoning");
        await tendrilsSpell.setFlag("elouise-toolbox", "useOverride", true);
        await tendrilsSpell.setFlag("elouise-toolbox", "saveDC", exactDC);
        await tendrilsSpell.setFlag("elouise-toolbox", "saveType", "reflex");

        const batch = createSpawnBatch({ summon: "tendril", onSpawned: () => range?.spend() });
        let currentSpawnIndex = 0;
        placementHint("Click to place a tendril. Right-click undoes, Enter sends.");
        document.body.style.cursor = "crosshair";
        canvas.app.view.style.cursor = "crosshair";

        // PF2e range from her space, diagonals 5/10/5 (system/pf2e-range.js): the line, the label and the click agree.
        const range = casterRange(actor, 30, 1, { spell: "bloody-tendril", ...reachRange(actor, reach, "Bloody Tendrils") });
        const { necroCenter, rangeIndicator } = createRangeIndicator(actor, 30, { shape: range });
        const gridSize = canvas.grid.size;
        const ghost = createPlacementGhost({ width: gridSize, height: gridSize, circle: { x: gridSize / 2, y: gridSize / 2, r: gridSize * 2.5 }, summon: "tendril", name: "Bloody Tendril" });
        canvas.tokens.addChild(ghost);

        const updateHUD = attachGhostHUD(ghost, { necroCenter, maxRange: 30, measure: range?.feetTo ?? null, shape: range, getCountText: () => (count > 1 ? `${currentSpawnIndex + 1} of ${count}` : "") });
        const updateGhost = (event) => {
            const position = event.data.getLocalPosition(canvas.app.stage);
            const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(position) : position;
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

        const interactionHandler = async (event) => {
            if (event.data.button !== 0 && event.data.button !== 2) {
                canvas.stage.once("pointerdown", interactionHandler);
                return;
            }
            if (event.data.button === 2) {
                if (batch.undo()) {
                    currentSpawnIndex--;
                    placementHint("Click to place a tendril. Right-click undoes, Enter sends.");
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
                batch.cancel();
                if (currentSpawnIndex === 0) {
                    await actor.update({ "system.resources.focus.value": currentFocus });
                    notify("info", "Conjuration cancelled.");
                } else {
                    notify("info", `Placed ${currentSpawnIndex} tendril(s).`);
                }
                cleanUp();
                return;
            }

            const position = event.data.getLocalPosition(canvas.app.stage);
            const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(position) : position;

            if (range) {
                if (!range.allows(snapped.x, snapped.y)) {
                    notify("warn", "Bloody Tendrils must be placed within 30 feet.");
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
            }
            range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

            const tetherId = foundry.utils.randomID();
            const tokenDoc = await tendrilActor.getTokenDocument({ x: snapped.x, y: snapped.y });
            const finalPayload = foundry.utils.mergeObject(tokenDoc.toObject(), {
                actorLink: false,
                ownership: { [game.user.id]: 3 },
                flags: { "elouise-toolbox": { masterId: actor.id, tendrilTetherId: tetherId } },
                elevation: actor?.getActiveTokens()[0]?.document?.elevation || 0,
                delta: { ownership: { [game.user.id]: 3 } }
            });
            await applyCustomVisuals(finalPayload, actor, "tendril");

            const auraFeet = 2 * canvas.scene.grid.distance;
            finalPayload.delta = finalPayload.delta || {};
            const { effect: zoneEffect, pending: zonePending } = await buildTendrilEffect(actor, auraFeet);
            // The Strike comes with the tendril, so it threatens (and flanks) before its first command.
            finalPayload.delta.items = [...(finalPayload.delta.items || []), zoneEffect, buildThrallStrikeData(actor, { isTendril: true })];
            if (zonePending) foundry.utils.setProperty(finalPayload, "flags.elouise-toolbox.pendingZone", zonePending);

            currentSpawnIndex++;

            const regionData = {
                name: "Bloody Tendril Hazard",
                color: "#880000",
                shapes: [{
                    type: "ellipse",
                    hole: false,
                    x: snapped.x + (gridSize / 2),
                    y: snapped.y + (gridSize / 2),
                    radiusX: gridSize * 2.5,
                    radiusY: gridSize * 2.5,
                    rotation: 0
                }],
                elevation: { bottom: -1000, top: 1000 },
                behaviors: [{
                    name: "AoE Easy Resolve Controller",
                    type: "executeScript",
                    system: {
                        events: ["tokenTurnEnd"],
                        source: REGION_SCRIPT
                    }
                }],
                flags: {
                    "elouise-toolbox": {
                        tendrilTetherId: tetherId,
                        isAoERegion: true,
                        originItemUuid: tendrilsSpell.uuid,
                        persistentRules: [
                            { context: "tokenTurnEnd", outcome: "always", promptSave: true, alliance: "enemy" },
                            { context: "turnEnd", outcome: "always", promptSave: true, alliance: "enemy" }
                        ],
                        saveDC: exactDC
                    }
                }
            };

            await batch.add(finalPayload, { region: regionData });

            if (currentSpawnIndex < count) {
                placementHint("Click to place a tendril. Right-click undoes, Enter sends.");
                canvas.stage.once("pointerdown", interactionHandler);
            } else {
                cleanUp();
                batch.finish();
                notify("info", "All tendrils placed.");
            }
        };

        batch.bindKeys({
            onUndo: () => { currentSpawnIndex--; placementHint("Click to place a tendril. Right-click undoes, Enter sends."); },
            onCancel: () => { canvas.stage.off("pointerdown", interactionHandler); if (currentSpawnIndex === 0) actor.update({ "system.resources.focus.value": currentFocus }); cleanUp(); },
            onFinish: () => { canvas.stage.off("pointerdown", interactionHandler); cleanUp(); }
        });
        noteZoneVisibility();
        canvas.stage.once("pointerdown", interactionHandler);
    });
}