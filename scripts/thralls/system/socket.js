import { sanitizeRegionData } from "../../shared/region-scripts.js";
import { hasThrallFlags } from "../../shared/flag-scope.js";
import { applyArtFallback, applyPartyAlliance, importBaseThrall, resolvePendingWildcard, unlockTokenScale } from "./thrall-manager.js";
import { finalizePendingZone } from "./tendril-zone.js";
import { notify, notifyForce } from "./notify.js";
import { createPlacedMarker } from "../spells/placement-look.js";

let socketlibSocket = undefined;

/**
 * Draw a placement marker on the token layer. `label` (e.g. "2") is centered on the square so
 * several simultaneous requests can be told apart. Returns the Graphics object, or null.
 */
function drawSpawnMarker(payload, label, summon) {
    if (!canvas.ready || !canvas.tokens) return null;
    const marker = createPlacedMarker(payload.x, payload.y, label, { summon, width: (payload.width || 1) * canvas.grid.size, height: (payload.height || 1) * canvas.grid.size });
    canvas.tokens.addChild(marker);
    return marker;
}

function clearSpawnMarker(marker) {
    if (!marker || marker.destroyed) return;
    marker.parent?.removeChild(marker);
    marker.destroy({ children: true });
}
/**
 * Stamp Foundry v14's native `level` ID and matching `elevation` onto a token payload
 * so thralls spawn on the floor the user is actually viewing/targeting.
 */
function applySpawnLevel(payload, scene) {
    if (!scene) return payload;
    const masterId = payload.flags?.["elouise-toolbox"]?.masterId;
    const masterToken = masterId
        ? scene.tokens.find(t => t.actorId === masterId || t.actor?.id === masterId)
        : null;

    if (scene.levels?.size) {
        if (!payload.level) {
            if (canvas.ready && canvas.scene?.id === scene.id && canvas.level?.id) {
                payload.level = canvas.level.id;
            } else if (masterToken?.level) {
                payload.level = masterToken.level;
            }
        }
        if (payload.elevation === undefined || payload.elevation === null) {
            if (masterToken && masterToken.level === payload.level) {
                payload.elevation = masterToken.elevation ?? 0;
            } else {
                const levelDoc = payload.level ? scene.levels.get(payload.level) : null;
                payload.elevation = levelDoc?.elevation?.bottom ?? 0;
            }
        }
    } else if (payload.elevation === undefined || payload.elevation === null) {
        payload.elevation = masterToken?.elevation ?? 0;
    }
    return payload;
}

// Inevitable Return: what happens to the corpse token the new thrall rose from. GM-side only.
let rememberedCorpseFate = null; // "keep" | "hide", for this session once the GM ticks "Remember"

const CORPSE_NOTE = "Hidden corpses can't be looted by players (Lootable NPCs).";

function corpseFateHtml(name, group) {
    const esc = foundry.utils.escapeHTML ?? (t => t);
    return `<fieldset class="thrall-corpse-fate" style="margin:2px 0 6px 28px;padding:4px 8px;">
        <legend><small>Corpse: ${esc(name)}</small></legend>
        <label style="display:block;"><input type="radio" name="${group}" value="keep" checked> Keep corpse on board</label>
        <label style="display:block;"><input type="radio" name="${group}" value="hide"> Hide corpse</label>
    </fieldset>`;
}

/** Hide the corpse token if the GM chose to. Never throws: the token may already be gone. */
async function applyCorpseFate(corpse, fate) {
    if (!game.user.isGM || fate !== "hide" || !corpse) return;
    const scene = game.scenes.get(corpse.sceneId);
    const tokenDoc = scene?.tokens.get(corpse.tokenId);
    if (tokenDoc) await tokenDoc.update({ hidden: true }).catch(() => {});
}

/** GM-initiated spawn: ask what to do with the corpse once the thrall has risen. */
async function promptCorpseFate(corpse) {
    if (rememberedCorpseFate) return applyCorpseFate(corpse, rememberedCorpseFate);
    const { DialogV2 } = foundry.applications.api;
    const result = await DialogV2.wait({
        classes: ["necro-thrall", "necro-dark"],
        window: { title: "Inevitable Return", icon: "fas fa-skull" },
        content: `<p>The thrall has risen. What should happen to the corpse?</p>
            ${corpseFateHtml(corpse.name ?? "corpse", "corpse-fate")}
            <label style="display:block;margin-top:6px;"><input type="checkbox" name="remember"> Remember for this session</label>
            <p><small>${CORPSE_NOTE}</small></p>`,
        rejectClose: false,
        buttons: [{
            action: "ok",
            label: "Confirm",
            icon: "fas fa-check",
            default: true,
            callback: (event, button, dialog) => ({
                fate: dialog.element.querySelector("input[name=corpse-fate]:checked")?.value ?? "keep",
                remember: dialog.element.querySelector("input[name=remember]")?.checked ?? false
            })
        }]
    });
    if (!result) return; // closed: leave the corpse as it is
    if (result.remember) rememberedCorpseFate = result.fate;
    await applyCorpseFate(corpse, result.fate);
}

const openBatches = new Set();
/** Is this user in the middle of placing summons? (The deck waits with its redraw until they are down.) */
export const placingNow = () => openBatches.size > 0;

/**
 * A group of placements sent to the GM's client as ONE request; it summons them at once, without asking. Players queue each placement
 * (numbered markers on their own map) and call finish(); a GM's placements spawn immediately,
 * as before. Keys while a batch is open: Esc undoes the last placement (cancels when none are
 * left), Enter sends what is placed so far. `summon` is the
 * ability's key in placement-look.js (the look its markers show, never the rolled one). `onSpawned` runs once, when the first of them is on the board;
 * `onCount(n)` each time more are, with how many there are by now.
 */
export function createSpawnBatch({ sceneId = canvas.scene?.id, onSpawned = null, onCount = null, summon = "thrall", single = false } = {}) {
    const isGM = game.user.isGM;
    const items = [];
    let keyHandler = null, told = false, there = 0;
    const spawned = (n) => {
        there += n;
        try { onCount?.(there); } catch (err) { console.error(err); }
        if (told) return;
        told = true;
        try { onSpawned?.(); } catch (err) { console.error(err); }
    };

    const unbind = () => {
        openBatches.delete(batch);
        if (!keyHandler) return;
        window.removeEventListener("keydown", keyHandler, true);
        keyHandler = null;
    };
    const clearAll = () => {
        for (const it of items) clearSpawnMarker(it.marker);
        items.length = 0;
    };

    const batch = {
        get size() { return items.length; },

        /** Queue a placement (players) or spawn it right away (GM). */
        add(payload, extras = {}) {
            const scene = game.scenes.get(sceneId) || canvas.scene;
            applySpawnLevel(payload, scene);
            if (isGM) return executeSpawn(payload, sceneId, extras).then(made => { if (made?.length) spawned(made.length); return made; }).catch(err => console.error(err));
            const marker = canvas.scene?.id === sceneId
                ? drawSpawnMarker(payload, single ? null : items.length + 1, summon)
                : null;
            items.push({ payload, marker, corpse: extras.corpse ?? null, region: extras.region ?? null });
            return items.length;
        },

        /** Remove the last queued placement. False if there was nothing to undo. */
        undo() {
            const last = items.pop();
            if (!last) return false;
            clearSpawnMarker(last.marker);
            return true;
        },

        /** Drop everything without sending. */
        cancel() {
            unbind();
            clearAll();
        },

        /** Send everything queued as one request. Resolves with { tokens: [{ id }] }, or null. */
        async finish() {
            unbind();
            if (isGM || !items.length) {
                clearAll();
                return null;
            }
            if (!socketlibSocket) {
                clearAll();
                notifyForce("error", "Socketlib connection not established.");
                return null;
            }
            if (!game.users.activeGM) {
                clearAll();
                notifyForce("warn", "A GM must be connected to summon.");
                return null;
            }
            const total = items.length;
            const request = { sceneId, items: items.map(it => ({ payload: it.payload, corpse: it.corpse, region: it.region })) };
            try {
                const result = await socketlibSocket.executeAsGM("requestSpawnBatch", request);
                const made = result?.tokens?.length ?? 0;
                if (made) spawned(made);
                if (!made) notify("warn", "Nothing was summoned: you don't control that necromancer.");
                else if (made < total) notify("info", `${made} of ${total} were summoned.`);
                return result;
            } catch (err) {
                console.error("Necromancer Thrall Helper | Spawn request failed:", err);
                notifyForce("error", "The summon request failed.");
                return null;
            } finally {
                clearAll();
            }
        },

        /**
         * Hook Esc / Enter for the placement loop. `onUndo` runs after a placement was undone;
         * `onCancel` when Esc is pressed with nothing left; `onFinish` on Enter (after the batch
         * was sent). The caller stops its own placement listeners in the last two.
         */
        bindKeys({ onUndo, onCancel, onFinish } = {}) {
            unbind();
            openBatches.add(batch);
            keyHandler = (ev) => {
                if (ev.key === "Escape") {
                    ev.preventDefault();
                    ev.stopPropagation();
                    if (batch.undo()) onUndo?.();
                    else { batch.cancel(); onCancel?.(); }
                } else if (ev.key === "Enter" && items.length) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    onFinish?.();
                    batch.finish();
                }
            };
            window.addEventListener("keydown", keyHandler, true);
        }
    };
    return batch;
}

/**
 * GM side: put a player's summons on the board at once, nobody is asked. Runs on the GM's client because players may not
 * create tokens themselves. Only for a necromancer the asking player controls.
 */
async function requestSpawnBatch({ sceneId, items = [] } = {}) {
    const scene = game.scenes.get(sceneId) || canvas.scene || game.scenes.active;
    if (!scene) {
        notify("warn", "No valid scene found to spawn the Thrall.");
        return { tokens: [] };
    }
    const user = game.users.get(this?.socketdata?.userId);
    const wanted = items.filter(it => {
        const master = game.actors.get(it?.payload?.flags?.["elouise-toolbox"]?.masterId);
        return !!user && !!master && master.testUserPermission(user, "OWNER");
    });
    if (wanted.length < items.length) console.warn(`elouise-toolbox | Refused ${items.length - wanted.length} summon(s): ${user?.name ?? "that user"} doesn't control their necromancer.`);
    if (!wanted.length) return { tokens: [] };

    const maxSort = Math.max(0, ...scene.tokens.map(t => t.sort || 0));
    const spawnData = [];
    for (const [n, it] of wanted.entries()) {
        const data = foundry.utils.mergeObject(it.payload, {
            x: it.payload.x,
            y: it.payload.y,
            sort: maxSort + 100 * (n + 1),
            hidden: false
        });
        applySpawnLevel(data, scene);
        await resolvePendingWildcard(data);
        await finalizePendingZone(data);
        applyPartyAlliance(data);
        applyArtFallback(data);
        unlockTokenScale(data);
        spawnData.push(data);
    }
    const created = await scene.createEmbeddedDocuments("Token", spawnData);

    // Hazard regions (tendril saves) exist only for spawns that were created.
    if (created?.length) {
        const regions = wanted.map((it, idx) => {
            const region = sanitizeRegionData(it.region);
            if (!region) return null;
            const levelId = spawnData[idx]?.level;
            return levelId ? foundry.utils.mergeObject(region, { levels: [levelId] }) : region;
        }).filter(Boolean);
        if (regions.length) await scene.createEmbeddedDocuments("Region", regions);
    }

    // Corpses stay on the board unless the GM chose, this session, to hide them.
    if (created?.length) {
        for (const it of wanted) {
            if (it.corpse) await applyCorpseFate(it.corpse, rememberedCorpseFate ?? "keep");
        }
    }

    if (created?.length && canvas.ready && canvas.scene?.id === scene.id) {
        setTimeout(() => {
            for (const doc of created) {
                const tokenObj = canvas.tokens?.get(doc.id);
                if (tokenObj?.parent) tokenObj.parent.addChild(tokenObj);
            }
        }, 100);
    }
    return { tokens: (created ?? []).map(t => ({ id: t.id })) };
}

/**
 * Tokens a player may have the GM remove: this module's thralls and summons, and corpses (a creature at 0 HP)
 * that a grave spell consumes. Anything else is refused.
 */
function isRemovableByRequest(tokenDoc) {
    if (!tokenDoc) return false;
    if (hasThrallFlags(tokenDoc) || hasThrallFlags(tokenDoc.actor)) return true;
    const hp = tokenDoc.actor?.system?.attributes?.hp;
    return !!hp && hp.value <= 0;
}

async function deleteTokenAsGM(tokenId, sceneId, sacrifice = false) {
    const scene = game.scenes.get(sceneId) || canvas.scene || game.scenes.active;
    if (!scene) return;
    const tokenDoc = scene.tokens.get(tokenId);
    if (!isRemovableByRequest(tokenDoc)) return console.warn(`elouise-toolbox | Refused to remove token ${tokenId}: not a thrall or corpse.`);
    await tokenDoc.delete(sacrifice === true ? { elouiseSacrifice: true } : {});
}

/**
 * GM side: delete several tokens in one batch and drop their combatants from combats on that scene.
 * Never touches combats on other scenes.
 */
async function deleteTokensAsGM(tokenIds, sceneId) {
    const scene = game.scenes.get(sceneId) || canvas.scene || game.scenes.active;
    if (!scene) return 0;
    const ids = (Array.isArray(tokenIds) ? tokenIds : []).filter(id => isRemovableByRequest(scene.tokens.get(id)));
    if (!ids.length) return 0;
    for (const combat of game.combats) {
        if (combat.scene?.id !== scene.id) continue;
        const combatantIds = combat.combatants.filter(c => ids.includes(c.tokenId)).map(c => c.id);
        if (combatantIds.length) await combat.deleteEmbeddedDocuments("Combatant", combatantIds);
    }
    await scene.deleteEmbeddedDocuments("Token", ids);
    return ids.length;
}

async function createHazardAsGM(regionData, drawingData, sceneId) {
    const scene = game.scenes.get(sceneId) || canvas.scene || game.scenes.active;
    if (!scene) return;
    
    const cleanRegion = sanitizeRegionData(regionData);
    if (!cleanRegion) return;
    const [region] = await scene.createEmbeddedDocuments("Region", [cleanRegion]);
    let drawing = null;
    
    if (drawingData) {
        const [createdDrawing] = await scene.createEmbeddedDocuments("Drawing", [drawingData]);
        drawing = createdDrawing;
    }
    
    return { regionId: region?.id, drawingId: drawing?.id };
}

export const setupSocket = () => {
    if (globalThis.socketlib) {
        socketlibSocket = globalThis.socketlib.registerModule("elouise-toolbox");
        if (socketlibSocket) {
            socketlibSocket.register("requestSpawnBatch", requestSpawnBatch);
            socketlibSocket.register("deleteTokenAsGM", deleteTokenAsGM);
            socketlibSocket.register("deleteTokensAsGM", deleteTokensAsGM);
            socketlibSocket.register("summonFellAsGM", (tokenId, sceneId) => globalThis.NecroThrallHelper?.summonFell?.(tokenId, sceneId));
            socketlibSocket.register("createHazardAsGM", createHazardAsGM);
            socketlibSocket.register("importBaseThrallAsGM", async () => (await importBaseThrall())?.id ?? null);
        }
    }
    return !!socketlibSocket;
};

export async function executeSpawn(payload, sceneId = canvas.scene?.id, extras = {}) {
    if (game.user.isGM) {
        const scene = game.scenes.get(sceneId) || canvas.scene || game.scenes.active;
        if (!scene) return;
        const maxSort = Math.max(0, ...scene.tokens.map(t => t.sort || 0));
        const spawnData = foundry.utils.mergeObject(payload, { 
            x: payload.x, 
            y: payload.y, 
            sort: maxSort + 100, 
            hidden: false 
        });
        applySpawnLevel(spawnData, scene);
        await resolvePendingWildcard(spawnData);
        await finalizePendingZone(spawnData);
        applyPartyAlliance(spawnData);
        applyArtFallback(spawnData);
        unlockTokenScale(spawnData);
        const createdTokens = await scene.createEmbeddedDocuments("Token", [spawnData]);
        
        if (createdTokens && createdTokens.length > 0 && canvas.scene?.id === scene.id) {
            setTimeout(() => {
                const tokenObj = canvas.tokens?.get(createdTokens[0].id);
                if (tokenObj && tokenObj.parent) {
                    tokenObj.parent.addChild(tokenObj);
                }
            }, 100);
        }
        if (createdTokens?.length && extras.region) {
            const regionPayload = spawnData.level
                ? foundry.utils.mergeObject(extras.region, { levels: [spawnData.level] })
                : extras.region;
            await scene.createEmbeddedDocuments("Region", [regionPayload]);
        }
        if (createdTokens?.length && extras.corpse) promptCorpseFate(extras.corpse).catch(err => console.error(err));
        return createdTokens;
    } else {
        if (!socketlibSocket) {
            notifyForce("error", "Socketlib connection not established.");
            return;
        }
        // A single request is a batch of one: same markers.
        const batch = createSpawnBatch({ sceneId, single: true, summon: extras.summon === undefined ? "thrall" : extras.summon });
        batch.add(payload, extras);
        const result = await batch.finish();
        return result?.tokens ?? [];
    }
}

/**
 * Remove a thrall. By default this counts as spending it (a Perfected Thrall then loses 20 HP instead);
 * pass { dismiss: true } when the player is simply sending it away.
 */
export async function executeDelete(tokenId, sceneId = canvas.scene?.id, { dismiss = false } = {}) {
    if (game.user.isGM) {
        const scene = game.scenes.get(sceneId) || canvas.scene || game.scenes.active;
        const tokenDoc = scene?.tokens.get(tokenId);
        if (tokenDoc) await tokenDoc.delete(dismiss ? {} : { elouiseSacrifice: true });
    } else {
        if (!socketlibSocket) {
            notifyForce("error", "Socketlib connection not established.");
            return;
        }
        await socketlibSocket.executeAsGM("deleteTokenAsGM", tokenId, sceneId, !dismiss);
    }
}

/** One of her summons dropped to 0 HP: the GM runs its death triggers and takes it off the board (necro-hooks.js). */
export async function executeSummonFell(tokenId, sceneId) {
    if (game.user.isGM) return globalThis.NecroThrallHelper?.summonFell?.(tokenId, sceneId);
    if (!socketlibSocket) {
        notifyForce("error", "Socketlib connection not established.");
        return;
    }
    return socketlibSocket.executeAsGM("summonFellAsGM", tokenId, sceneId);
}

export async function executeDeleteBatch(tokenIds, sceneId = canvas.scene?.id) {
    if (!tokenIds?.length) return 0;
    if (game.user.isGM) return await deleteTokensAsGM(tokenIds, sceneId);
    if (!socketlibSocket) {
        notifyForce("error", "Socketlib connection not established.");
        return 0;
    }
    return await socketlibSocket.executeAsGM("deleteTokensAsGM", tokenIds, sceneId);
}

export async function executeHazard(regionData, drawingData, sceneId = canvas.scene?.id) {
    if (game.user.isGM) {
        return await createHazardAsGM(regionData, drawingData, sceneId);
    } else {
        if (!socketlibSocket) {
            notifyForce("error", "Socketlib connection not established.");
            return;
        }
        return await socketlibSocket.executeAsGM("createHazardAsGM", regionData, drawingData, sceneId);
    }
}

/** A player's client asks the GM to import the base Thrall; resolves with its actor id, or null. */
export async function executeImportBaseThrall() {
    if (!socketlibSocket) {
        notifyForce("error", "Socketlib connection not established.");
        return null;
    }
    try {
        return await socketlibSocket.executeAsGM("importBaseThrallAsGM");
    } catch (err) {
        console.error(err);
        notifyForce("warn", "A GM must be connected to set up the base Thrall.");
        return null;
    }
}
