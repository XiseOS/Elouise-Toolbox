import { executeSpawn } from "../system/socket.js";
import { notify, placementHint } from "../system/notify.js";
import { getOrImportActor, applyCustomVisuals, createRangeIndicator, attachGhostHUD, createPlacementGhost } from "./spell-helpers.js";
import { createNecroCard, createFlavorCard } from "../system/necro-card.js";
import { casterRange } from "../system/pf2e-range.js";
import { chooseReachSource, reachRange } from "../system/reach-of-the-dead.js";

export function bindConglomerateButton(deck, html) {
    const conjureConglomBtn = html.querySelector(".conjure-conglom-btn");
    if (!conjureConglomBtn) return;

    conjureConglomBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        const actor = game.actors.get(deck.necroId) || game.user.character;
        if (!actor) return notify("warn", "No Necromancer found!");
        const conglomActor = await getOrImportActor("Conglomerate of Limbs");
        if (!conglomActor) return;

        const currentFocus = actor.system?.resources?.focus?.value || 0;
        if (currentFocus === 0) return notify("warn", "You have no Focus Points to conjure the Conglomerate!");

        // Reach of the Dead toggled on: first, which thrall it goes through (cancel: no cost). system/reach-of-the-dead.js
        const reach = await chooseReachSource(actor, "Conglomerate of Limbs");
        if (reach === false) return;
        
        await actor.update({ "system.resources.focus.value": currentFocus - 1 });

        const spellRank = Math.max(4, Math.ceil(actor.level / 2));
        const bonusHP = Math.max(0, spellRank - 4) * 10;
        const totalHP = 40 + bonusHP;

        placementHint("Click to place the Conglomerate. Right-click cancels.");
        document.body.style.cursor = "crosshair";
        canvas.app.view.style.cursor = "crosshair";

        // PF2e range from her space, diagonals 5/10/5 (system/pf2e-range.js): the line, the label and the click agree.
        const range = casterRange(actor, 30, 3, { spell: "conglomerate", ...reachRange(actor, reach, "Conglomerate of Limbs") });
        const { necroCenter, rangeIndicator } = createRangeIndicator(actor, 30, { footprint: canvas.grid.size * 3, shape: range });
        const gridSize = canvas.grid.size;
        const ghost = createPlacementGhost({ width: gridSize * 3, height: gridSize * 3, summon: "conglom", name: "Conglomerate of Limbs" });
        canvas.tokens.addChild(ghost);

        const updateHUD = attachGhostHUD(ghost, { width: gridSize * 3, height: gridSize * 3, necroCenter, maxRange: 30, measure: range?.feetTo ?? null, shape: range });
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
                await actor.update({ "system.resources.focus.value": currentFocus });
                notify("info", "Conjuration cancelled.");
                cleanUp();
                return;
            }

            const position = event.data.getLocalPosition(canvas.app.stage);
            const snapped = canvas.grid.getTopLeftPoint ? canvas.grid.getTopLeftPoint(position) : position;

            if (range) {
                if (!range.allows(snapped.x, snapped.y)) {
                    notify("warn", "The Conglomerate must be placed within 30 feet.");
                    canvas.stage.once("pointerdown", interactionHandler);
                    return;
                }
            }
            range?.commit(snapped.x, snapped.y); // Reach of the Dead: this is the thrall it goes through (spent once the summon is there)

            cleanUp();

            const tokenDoc = await conglomActor.getTokenDocument({ x: snapped.x, y: snapped.y });
            const finalPayload = foundry.utils.mergeObject(tokenDoc.toObject(), {
                actorLink: false,
                ownership: { [game.user.id]: 3 },
                flags: { "elouise-toolbox": { masterId: actor.id } },
                elevation: actor?.getActiveTokens()[0]?.document?.elevation || 0,
                delta: {
                    ownership: { [game.user.id]: 3 },
                    system: { attributes: { hp: { value: totalHP, max: totalHP } } }
                }
            });
            await applyCustomVisuals(finalPayload, actor, "conglom");

            executeSpawn(finalPayload, undefined, { summon: "conglom" }).then((made) => {
                if (!made?.length) return; // the GM said no
                range?.spend();
                createFlavorCard({
                    speaker: ChatMessage.getSpeaker({ actor }),
                    flavor: `<strong>Conglomerate of Limbs</strong>`,
                    content: `<p><b>${actor.name}</b> conjures a hulking mass of severed limbs to the battlefield!</p>`
                });
            }).catch(err => console.error("Necromancer Helper | Spawn failed:", err));
        };

        canvas.stage.once("pointerdown", interactionHandler);
    });
}