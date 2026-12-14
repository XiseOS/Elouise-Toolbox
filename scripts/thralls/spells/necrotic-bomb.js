import { castFx } from "../system/spell-fx.js";
import { executeDelete } from "../system/socket.js";
import { notify } from "../system/notify.js";
import { getSpellDC, ensureNecroSpell, getTokenDistance } from "./spell-helpers.js";
import { NecroDialog } from "../ui/necro-dialog.js";

const MODULE_ID = "elouise-toolbox";
const RADIUS_FT = 10;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/**
 * Everyone within 10 feet of the thrall, picked the way a placed area picks them: no loot or party
 * sheets, same level only, and (when the GM turned it on) not behind a wall. Hidden tokens are left
 * out so their names never reach the players' card; the GM can add them with Add Targets.
 */
function creaturesInBlast(thrallToken) {
    const origin = thrallToken.center;
    const checkWalls = game.settings.get(MODULE_ID, "blockAoEWithWalls") && !!CONFIG.Canvas?.polygonBackends?.move?.testCollision;
    const level = thrallToken.document.level;
    return canvas.tokens.placeables.filter(t => {
        if (t === thrallToken || !t.actor || t.document.hidden) return false;
        if (["loot", "party"].includes(t.actor.type)) return false;
        if (level && t.document.level && t.document.level !== level) return false;
        if (getTokenDistance(thrallToken, t) > RADIUS_FT) return false;
        if (checkWalls) {
            try {
                if (CONFIG.Canvas.polygonBackends.move.testCollision(origin, t.center, { type: "move", mode: "any" })) return false;
            } catch (e) { /* no wall data: count it */ }
        }
        return true;
    });
}

export async function executeNecroticBomb({ actor, tokenDoc }) {
    const necroLevel = actor.level || 1;
    const bombRank = Math.ceil(necroLevel / 2);
    const exactDC = getSpellDC(actor);

    const bombSpell = await ensureNecroSpell(actor, {
        name: "Necrotic Bomb",
        img: "icons/magic/death/projectile-skull-flaming-green.webp",
        systemData: {
            level: { value: bombRank },
            traits: { value: ["necromancer", "manipulate", "concentrate", "focus", "void"] },
            tradition: { value: "divine" },
            area: { type: "emanation", value: RADIUS_FT },
            target: { value: "creatures" },
            defense: { save: { statistic: "fortitude", basic: true, dc: { value: exactDC } } },
            damage: { "0": { formula: `${bombRank}d12`, type: "void" } }
        },
        aoeFlags: {
            customDamage: `${bombRank}d12`,
            customDamageType: "void",
            useOverride: true,
            saveDC: exactDC,
            saveType: "fortitude",
            allyBaseEffect: "standard",
            enemyBaseEffect: "standard",
            useCustomDamage: true,
            provideTemplate: false
        }
    });

    const thrallToken = tokenDoc.object;
    if (!thrallToken) return notify("warn", "That thrall isn't on this scene.");

    // Shown in the confirm, so nobody detonates next to an ally by accident.
    const caught = creaturesInBlast(thrallToken);
    const allies = caught.filter(t => t.actor.alliance === actor.alliance);
    const list = caught.length
        ? caught.map(t => `<li>${esc(t.name)}${allies.includes(t) ? ' <em class="necro-bomb-ally">(ally)</em>' : ""}</li>`).join("")
        : "<li><em>No one</em></li>";
    const focus = actor.system?.resources?.focus?.value || 0;

    new NecroDialog({
        title: "Necrotic Bomb",
        content: `
            <p>Detonate <b>${esc(tokenDoc.name)}</b>: <b>${bombRank}d12</b> void, basic Fortitude DC <b>${exactDC}</b>, everyone within ${RADIUS_FT} feet.</p>
            <p>Caught in the blast:</p>
            <ul class="necro-bomb-list">${list}</ul>
            <p class="hint">Costs 1 Focus Point (${focus} left). The thrall is destroyed.</p>`,
        buttons: {
            explode: {
                icon: '<i class="fas fa-radiation"></i>',
                label: "Detonate",
                callback: () => detonate({ actor, tokenDoc, thrallToken, bombSpell, bombRank, exactDC })
            },
            cancel: { icon: '<i class="fas fa-times"></i>', label: "Cancel" }
        },
        default: "explode"
    }).render(true);
}

async function detonate({ actor, tokenDoc, thrallToken, bombSpell, bombRank, exactDC }) {
    const currentFocus = actor.system?.resources?.focus?.value || 0;
    if (currentFocus <= 0) return notify("warn", "You have no Focus Points remaining!");

    // Measured again now: someone may have moved while the dialog was open.
    const targets = creaturesInBlast(thrallToken);
    const grid = canvas.scene.grid;
    const radius = Math.max(thrallToken.w, thrallToken.h) / 2 + (RADIUS_FT / (grid.distance || 5)) * grid.size;

    await actor.update({ "system.resources.focus.value": currentFocus - 1 });
    castFx("necroticBomb", tokenDoc, null, { radius }); // its own burst, on every client
    await executeDelete(tokenDoc.id);

    const api = game.modules.get(MODULE_ID).api;

    if (!targets.length) {
        await ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor }),
            content: `<p><b>Necrotic Bomb</b>: ${esc(tokenDoc.name)} burst, but no one was within ${RADIUS_FT} feet.</p>`
        });
        return;
    }

    await api.createSaveCard({
        preselectedTargets: targets.map(t => t.document),
        itemName: "Necrotic Bomb",
        saveType: "fortitude",
        saveDC: exactDC,
        isBasicSave: true,
        originItem: bombSpell,
        castLevel: bombRank,
        originMessageId: null,
        speaker: ChatMessage.getSpeaker({ actor }),
        noBurst: true
    });
}
