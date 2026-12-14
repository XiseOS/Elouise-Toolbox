// Moves what AoE Easy Resolve and Necromancer Thrall Helper left in a world over to Elouise Toolbox.
//
// What it changes, on every world document and everything embedded in it:
//   - flags under either old scope are merged into flags["elouise-toolbox"] (values already there win)
//     and the old scopes are removed;
//   - text that points at the old modules is repointed: compendium UUIDs, file paths (modules/<old>/...),
//     quoted module ids in macros and scripts, "module.<old>" socket names and "flags.<old>" paths;
//   - region script behaviours that belong to the module are replaced by the one shared REGION_SCRIPT;
//   - world settings saved under the old ids are copied to the new id when the new one has never been set.
// Client settings (stored per browser) are copied by migrateClientSettings, which every client runs.
//
// Not covered: world compendiums, and user-scoped settings of other users.

import { REGION_SCRIPT } from "./shared/region-scripts.js";

const MODULE_ID = "elouise-toolbox";
const OLD_IDS = ["aoe-easy-resolve", "necromancer-thrall-helper"];
const MIGRATION_VERSION = 1;
const BATCH = 100;

// Passed with every write so the module's own update hooks can tell a migration from play.
const WRITE_OPTIONS = { elouiseMigration: true, necroHelperProcessed: true, render: false, diff: true };

const OLD = OLD_IDS.map(id => id.replace(/[-]/g, "\\-")).join("|");
const REWRITES = [
    [new RegExp(`Compendium\\.(${OLD})\\.`, "g"), `Compendium.${MODULE_ID}.`],
    [new RegExp(`modules/(${OLD})/`, "g"), `modules/${MODULE_ID}/`],
    [new RegExp(`(['"\`])(${OLD})\\1`, "g"), `$1${MODULE_ID}$1`],
    [new RegExp(`\\bmodule\\.(${OLD})\\b`, "g"), `module.${MODULE_ID}`],
    [new RegExp(`\\bflags\\.(${OLD})\\b`, "g"), `flags.${MODULE_ID}`],
    [new RegExp(`\\[(['"])(${OLD})\\1\\]`, "g"), `[$1${MODULE_ID}$1]`]
];
const MENTIONS_OLD = new RegExp(`${OLD}|NecroThrallHelper`);

function rewriteString(s) {
    let out = s;
    for (const [rx, to] of REWRITES) out = out.replace(rx, to);
    return out;
}

function deepRewrite(value) {
    if (typeof value === "string") return rewriteString(value);
    if (Array.isArray(value)) return value.map(deepRewrite);
    if (value && typeof value === "object") {
        const out = {};
        for (const [k, v] of Object.entries(value)) out[k] = deepRewrite(v);
        return out;
    }
    return value;
}

/** An update path that removes `key` from the object at `parentPath`. */
function deletionEntry(parentPath, key) {
    const ForcedDeletion = foundry.data?.operators?.ForcedDeletion;
    if (typeof ForcedDeletion?.create === "function") return [`${parentPath}.${key}`, ForcedDeletion.create()];
    return [`${parentPath}.-=${key}`, null];
}

function embeddedFields(doc) {
    return Object.values(doc.constructor?.metadata?.embedded ?? {});
}

/**
 * The changes one document needs, as a flat update with paths relative to the document
 * (prefix them for an ActorDelta written through its token). Null when there is nothing to do.
 */
function planChanges(doc) {
    const source = doc._source ?? doc.toObject(false);
    const skip = new Set(["_id", ...embeddedFields(doc)]);
    const update = {};

    // Everything except the old flag scopes: repoint text that names the old modules.
    const plain = {};
    for (const [k, v] of Object.entries(source)) {
        if (skip.has(k)) continue;
        if (k === "flags") {
            plain.flags = Object.fromEntries(Object.entries(v ?? {}).filter(([scope]) => !OLD_IDS.includes(scope)));
        } else plain[k] = v;
    }
    if (MENTIONS_OLD.test(JSON.stringify(plain))) {
        const before = foundry.utils.flattenObject(plain);
        const after = foundry.utils.flattenObject(deepRewrite(plain));
        for (const [path, value] of Object.entries(after)) {
            if (JSON.stringify(value) !== JSON.stringify(before[path])) update[path] = value;
        }
    }

    // The old flag scopes: merge into the new one, then remove them.
    const flags = source.flags ?? {};
    const present = OLD_IDS.filter(id => flags[id] && typeof flags[id] === "object");
    if (present.length) {
        const merged = deepRewrite(flags[MODULE_ID] ?? {});
        for (const id of present) {
            foundry.utils.mergeObject(merged, deepRewrite(flags[id]), { overwrite: false, insertKeys: true, insertValues: true, inplace: true });
        }
        // Flatten so this sits beside any rewrites above instead of replacing them.
        for (const [path, value] of Object.entries(foundry.utils.flattenObject({ [MODULE_ID]: merged }))) {
            update[`flags.${path}`] = value;
        }
        for (const id of present) {
            const [path, value] = deletionEntry("flags", id);
            update[path] = value;
        }
    }

    // Region script behaviours made by either old module: one shared script now, dispatching by region flags.
    if (doc.documentName === "RegionBehavior" && source.type === "executeScript") {
        const regionFlags = doc.parent?._source?.flags ?? {};
        const isOurs = [MODULE_ID, ...OLD_IDS].some(scope => regionFlags[scope] && Object.keys(regionFlags[scope]).length);
        const src = source.system?.source ?? "";
        if (isOurs && src !== REGION_SCRIPT && MENTIONS_OLD.test(src)) update["system.source"] = REGION_SCRIPT;
    }

    return Object.keys(update).length ? update : null;
}

async function writeInBatches(write, updates) {
    let n = 0;
    for (let i = 0; i < updates.length; i += BATCH) {
        const chunk = updates.slice(i, i + BATCH);
        try {
            await write(chunk);
            n += chunk.length;
        } catch (err) {
            console.error(`${MODULE_ID} | Migration: a batch of ${chunk.length} failed.`, err, chunk);
        }
    }
    return n;
}

/** Migrate the documents embedded in `parent`, then theirs. Returns how many were changed. */
async function migrateEmbedded(parent) {
    let count = 0;
    for (const [name, field] of Object.entries(parent.constructor?.metadata?.embedded ?? {})) {
        const child = parent[field];
        if (!child) continue;

        // A token's ActorDelta is a single embedded document: write its own fields through the token,
        // and its items and effects through the token's synthetic actor.
        if (name === "ActorDelta") {
            const deltaUpdate = planChanges(child);
            if (deltaUpdate) {
                const prefixed = Object.fromEntries(Object.entries(deltaUpdate).map(([p, v]) => [`delta.${p}`, v]));
                try {
                    await parent.update(prefixed, WRITE_OPTIONS);
                    count++;
                } catch (err) {
                    console.error(`${MODULE_ID} | Migration: token ${parent.uuid} delta failed.`, err);
                }
            }
            const actor = parent.actor;
            if (actor && !parent.actorLink) {
                for (const [subName, subField] of Object.entries(child.constructor?.metadata?.embedded ?? {})) {
                    const own = new Set((child._source?.[subField] ?? []).map(d => d._id));
                    const docs = (actor[subField]?.contents ?? []).filter(d => own.has(d.id));
                    const updates = docs.map(d => { const u = planChanges(d); return u ? { _id: d.id, ...u } : null; }).filter(Boolean);
                    if (updates.length) count += await writeInBatches(c => actor.updateEmbeddedDocuments(subName, c, WRITE_OPTIONS), updates);
                    for (const d of docs) count += await migrateEmbedded(d);
                }
            }
            continue;
        }

        const docs = child.contents ?? [];
        const updates = docs.map(d => { const u = planChanges(d); return u ? { _id: d.id, ...u } : null; }).filter(Boolean);
        if (updates.length) count += await writeInBatches(c => parent.updateEmbeddedDocuments(name, c, WRITE_OPTIONS), updates);
        for (const d of docs) count += await migrateEmbedded(d);
    }
    return count;
}

async function migrateWorldSettings() {
    let n = 0;
    const stored = game.settings.storage.get("world");
    for (const setting of stored ?? []) {
        if (setting.user) continue;
        const [scope, ...rest] = String(setting.key).split(".");
        if (!OLD_IDS.includes(scope)) continue;
        const key = rest.join(".");
        const newKey = `${MODULE_ID}.${key}`;
        const config = game.settings.settings.get(newKey);
        if (!config || config.scope !== "world") continue;
        if (stored.find(s => s.key === newKey && !s.user)) continue;
        try {
            let value = setting._source?.value ?? setting.value;
            if (typeof value === "string") {
                try { value = JSON.parse(value); } catch { /* stored as a bare string */ }
            }
            await game.settings.set(MODULE_ID, key, deepRewrite(value));
            n++;
        } catch (err) {
            console.warn(`${MODULE_ID} | Migration: could not copy setting ${setting.key}.`, err);
        }
    }
    return n;
}

/** Copy this browser's settings saved under the old ids. Runs on every client, before settings are read. */
export function migrateClientSettings() {
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            const [scope, ...rest] = String(key).split(".");
            if (!OLD_IDS.includes(scope) || !rest.length) continue;
            const newKey = `${MODULE_ID}.${rest.join(".")}`;
            if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, localStorage.getItem(key));
        }
    } catch (err) {
        console.warn(`${MODULE_ID} | Migration: client settings could not be copied.`, err);
    }
}

/** Run once per world, on the active GM, after both old modules are off. */
export async function migrateOldModuleData() {
    if (!game.users.activeGM?.isSelf) return;
    if ((game.settings.get(MODULE_ID, "migratedFromOldModules") ?? 0) >= MIGRATION_VERSION) return;
    if (OLD_IDS.some(id => game.modules.get(id)?.active)) return;

    const collections = [
        ["Actor", game.actors], ["Item", game.items], ["Macro", game.macros], ["Scene", game.scenes],
        ["JournalEntry", game.journal], ["RollTable", game.tables], ["Combat", game.combats],
        ["User", game.users], ["ChatMessage", game.messages]
    ];

    let changed = 0;
    for (const [name, collection] of collections) {
        if (!collection) continue;
        const cls = getDocumentClass(name);
        const docs = collection.contents;
        const updates = docs.map(d => { const u = planChanges(d); return u ? { _id: d.id, ...u } : null; }).filter(Boolean);
        if (updates.length) changed += await writeInBatches(c => cls.updateDocuments(c, WRITE_OPTIONS), updates);
        // Chat messages have nothing embedded; skip the walk over what can be thousands of them.
        if (name !== "ChatMessage") for (const d of docs) changed += await migrateEmbedded(d);
    }
    const settings = await migrateWorldSettings();

    await game.settings.set(MODULE_ID, "migratedFromOldModules", MIGRATION_VERSION);
    if (changed || settings) {
        console.log(`${MODULE_ID} | Moved data from the old modules: ${changed} documents, ${settings} settings.`);
        ui.notifications.info(`Elouise Toolbox moved data from the old modules (${changed} documents, ${settings} settings).`);
    }
}
