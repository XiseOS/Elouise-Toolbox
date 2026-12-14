import { REGION_SCRIPT } from "../../shared/region-scripts.js";
import { tokenPortrait } from "../system/thrall-manager.js";
import { executeHazard } from "../system/socket.js";
import { broadcastFx } from "../system/canvas-fx.js";
import { notify, placementHint } from "../system/notify.js";
import { createPlacementGhost } from "./placement-look.js";
import { getSpellDC, buildNecroSpellData } from "./spell-helpers.js";
import { createNecroCard } from "../system/necro-card.js";

export function bindDreadMosquitoButtons(deck, html) {
    const dmsBtn = html.querySelector(".dms-btn");
    if (dmsBtn) {
        dmsBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            const actor = game.actors.get(deck.necroId) || game.user.character;
            if (!actor) return;

            const currentFocus = actor.system?.resources?.focus?.value || 0;
            if (currentFocus === 0) return notify("warn", "You have no Focus Points to cast Dread Mosquito Storm!");

            const exactDC = getSpellDC(actor);
            let dmsSpell = actor.items.find(i => i.type === "spell" && i.name === "Dread Mosquito Storm");
            const spellSystemData = {
                level: { value: 9 },
                traits: { value: ["necromancer", "uncommon", "concentrate", "disease", "focus", "manipulate", "void"] },
                tradition: { value: "divine" },
                area: { type: "burst", value: 60 },
                defense: { save: { statistic: "fortitude", basic: false, dc: { value: exactDC } } },
                damage: { "0": { formula: "1", type: "void" } }
            };

            if (!dmsSpell) {
                const created = await actor.createEmbeddedDocuments("Item", [await buildNecroSpellData("Dread Mosquito Storm", "icons/creatures/invertebrates/fly-wasp-mosquito-green.webp", spellSystemData)]);
                dmsSpell = created[0];
            } else {
                await dmsSpell.update({ system: spellSystemData });
            }

            await dmsSpell.update({ "system.damage": { "0": { formula: "1", type: "void" } } });
            await dmsSpell.setFlag("elouise-toolbox", "rules", [
                { context: "tokenEnter", outcome: "always", promptSave: true, alliance: "all" },
                { context: "tokenTurnStart", outcome: "always", promptSave: true, alliance: "all" }
            ]);
            await dmsSpell.setFlag("elouise-toolbox", "useCustomDamage", false);
            await dmsSpell.setFlag("elouise-toolbox", "useOverride", true);
            await dmsSpell.setFlag("elouise-toolbox", "saveDC", exactDC);
            await dmsSpell.setFlag("elouise-toolbox", "saveType", "fortitude");

            await actor.update({ "system.resources.focus.value": currentFocus - 1 });

            placementHint("Click within 120 ft to release the swarm. Right-click cancels.");
            document.body.style.cursor = "crosshair";
            canvas.app.view.style.cursor = "crosshair";

            const gridSize = canvas.scene.grid.size;
            const gridDist = canvas.scene.grid.distance;
            const radiusPixels = (60 / gridDist) * gridSize;

            const ghost = createPlacementGhost({ circle: { x: 0, y: 0, r: radiusPixels } });
            canvas.tokens.addChild(ghost);

            const updateGhost = (evt) => {
                const pos = evt.data.getLocalPosition(canvas.app.stage);
                const snapped = canvas.grid.getCenterPoint ? canvas.grid.getCenterPoint(pos) : pos;
                ghost.position.set(snapped.x, snapped.y);
            };
            canvas.stage.on("pointermove", updateGhost);

            const cleanUp = () => {
                document.body.style.cursor = "";
                canvas.app.view.style.cursor = "";
                canvas.stage.off("pointermove", updateGhost);
                ghost.destroy();
            };

            const interactionHandler = async (evt) => {
                if (evt.data.button !== 0 && evt.data.button !== 2) {
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
                if (evt.data.button === 2) {
                    await actor.update({ "system.resources.focus.value": currentFocus });
                    notify("info", "Swarm placement cancelled.");
                    cleanUp();
                    return;
                }

                const pos = evt.data.getLocalPosition(canvas.app.stage);
                const snapped = canvas.grid.getCenterPoint ? canvas.grid.getCenterPoint(pos) : pos;
                cleanUp();

                const validTargets = canvas.tokens.placeables.filter(t => {
                    if (!t.actor || (t.actor.system?.attributes?.hp?.value || 0) <= 0) return false;
                    const targetCenter = t.center || { x: t.x, y: t.y };
                    const dist = (Math.max(Math.abs(snapped.x - targetCenter.x), Math.abs(snapped.y - targetCenter.y)) / canvas.grid.size) * gridDist;
                    return dist <= 60;
                });

                const targetsData = {};
                validTargets.forEach(t => {
                    targetsData[t.document.id] = {
                        id: t.document.id,
                        name: t.document.name,
                        img: tokenPortrait(t.document),
                        hasRolled: false,
                        rollTotal: null,
                        degreeOfSuccess: null,
                        isHealing: false,
                        isImmune: false,
                        hasApplied: false
                    };
                });
                // Drawn by the card engine, so it looks and behaves like every other save card.
                const htmlContent = await game.modules.get("elouise-toolbox").api.renderCard({
                    itemUuid: dmsSpell.uuid,
                    targets: targetsData,
                    itemName: "Dread Mosquito Storm",
                    saveType: "Fortitude",
                    saveDC: exactDC,
                    hideRollDamage: true
                });

                const regionId = foundry.utils.randomID();
                const behaviorSource = REGION_SCRIPT; // arming and the saves are handled in shared/region-scripts.js

                const regionData = {
                    name: "Dread Mosquito Storm",
                    color: "#111111",
                    shapes: [{ type: "ellipse", hole: false, x: snapped.x, y: snapped.y, radiusX: radiusPixels, radiusY: radiusPixels, rotation: 0 }],
                    elevation: { bottom: -1000, top: 1000 },
                    behaviors: [{
                        name: "AoE Easy Resolve Controller",
                        type: "executeScript",
                        system: { events: ["tokenTurnStart", "tokenEnter"], source: behaviorSource }
                    }],
                    flags: {
                        "elouise-toolbox": {
                            stormRegionId: regionId,
                            isArmed: false,
                            isAoERegion: true,
                            originItemUuid: dmsSpell.uuid,
                            saveDC: exactDC,
                            persistentRules: [
                                { context: "tokenEnter", outcome: "always", promptSave: true, alliance: "all" },
                                { context: "tokenTurnStart", outcome: "always", promptSave: true, alliance: "all" }
                            ]
                        }
                    }
                };

                const drawingData = {
                    author: game.user.id,
                    shape: { type: "e", width: radiusPixels * 2, height: radiusPixels * 2 },
                    x: snapped.x - radiusPixels,
                    y: snapped.y - radiusPixels,
                    fillType: 1,
                    fillColor: "#111111",
                    fillAlpha: 0.3,
                    strokeWidth: 3,
                    strokeColor: "#990000",
                    strokeAlpha: 0.8,
                    flags: { "elouise-toolbox": { stormRegionId: regionId } }
                };

                const hazardResult = await executeHazard(regionData, drawingData);
                // Canvas: the storm's edge blooms out once the zone exists, on every client.
                if (hazardResult?.regionId) broadcastFx("area", { x: snapped.x, y: snapped.y, radius: radiusPixels, tone: "storm" });

                setTimeout(async () => {
                    if (canvas.scene && hazardResult?.regionId) {
                        const regionDoc = canvas.scene.regions.get(hazardResult.regionId);
                        if (regionDoc) await regionDoc.setFlag("elouise-toolbox", "isArmed", true);
                    }
                }, 2000);

                deck.render({ force: false });

                await createNecroCard({
                    speaker: ChatMessage.getSpeaker({ actor }),
                    flavor: `<strong>Dread Mosquito Storm</strong>`,
                    content: `
                        <div style="background: rgba(0,0,0,0.3); padding: 8px; border-radius: 4px; border-left: 4px solid #990000;">
                            <p style="margin: 0 0 5px 0;"><b>${actor.name}</b> releases a plague of terrible undead mosquitoes in a massive 60-foot burst!</p>
                            <p style="margin: 0; font-size: 0.95em;">Creatures that enter or start their turn in the storm take <b>1 void damage</b> and must attempt a <b>DC ${exactDC} Fortitude save</b> against <b>Necrotic Blood</b>.</p>
                            <hr>${htmlContent}
                        </div>
                    `,
                    flags: {
                        "elouise-toolbox": {
                            templateId: null,
                            documentName: "ManualTarget",
                            itemUuid: dmsSpell.uuid,
                            itemName: "Dread Mosquito Storm",
                            hideRollDamage: true, // its 1 void damage comes from the zone each turn, not from this card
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
            };

            canvas.stage.once("pointerdown", interactionHandler);
        });
    }

    const dismissStormBtn = html.querySelector(".dismiss-storm-btn");
    if (dismissStormBtn) {
        dismissStormBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            if (!canvas.scene) return;
            const rIds = canvas.scene.regions.filter(r => r.getFlag("elouise-toolbox", "stormRegionId")).map(r => r.id);
            const dIds = canvas.scene.drawings.filter(d => d.getFlag("elouise-toolbox", "stormRegionId")).map(d => d.id);
            if (rIds.length || dIds.length) {
                globalThis.NecroThrallHelper.purgeGraphics(canvas.scene.id, { regionIds: rIds, drawingIds: dIds });
            }
            notify("info", "Dread Mosquito Storm dismissed.");
            setTimeout(() => deck.render({ force: false }), 150);
        });
    }
}