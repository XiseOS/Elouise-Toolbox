import { notify, notifyForce } from "./notify.js";
import { getNecroEffect } from "./effect-catalog.js";
import { executeImportBaseThrall } from "./socket.js";

export function setupHooks() {
    console.log("Necromancer Thrall Helper | Thrall management hooks standing by.");


    const refreshDeck = (tokenDocument) => {
        const isThrall = tokenDocument.getFlag("elouise-toolbox", "masterId");
        if (!isThrall) return;

        for (const app of foundry.applications.instances.values()) {
            // The deck queues its own redraw, after a leaving thrall's card has sunk away.
            if (app.id === "thrall-command-deck" && typeof app._queueRender !== "function") {
                app.render(false);
            }
        }
    };

    Hooks.on("createToken", refreshDeck);
    Hooks.on("deleteToken", refreshDeck);

    const resetMap = (combat) => {
        for (const deck of foundry.applications.instances.values()) {
            if (deck.id === "thrall-command-deck" && deck.necroId) {
                if (combat.combatant?.actorId === deck.necroId) {
                    deck.currentMap = 0;
                    deck.render(false);
                }
            }
        }
    };

    Hooks.on("combatTurn", resetMap);
    Hooks.on("combatRound", resetMap);


    const syncHover = (token, hovered) => {
        const isThrall = token.document.getFlag("elouise-toolbox", "masterId");
        if (!isThrall) return;

        for (const app of foundry.applications.instances.values()) {
            if (app.id === "thrall-command-deck" && app.element) {
                const row = app.element.querySelector(`.thrall-row[data-token-id="${token.id}"]`);
                if (row) {
                    if (hovered) {
                        row.classList.add("highlight");
                    } else {
                        row.classList.remove("highlight");
                    }
                }
            }
        }
    };

    Hooks.on("hoverToken", syncHover);
}

const FALLBACK_IMG = "systems/pf2e/icons/default-icons/npc.svg";
const MEDIA_EXT = /\.(webp|png|jpe?g|gif|avif|svg|webm|mp4|m4v)$/i;
const lastWildcardPick = new Map();

/** True if the path is a Foundry-style wildcard pattern, e.g. `art/thrall-*.webp`. */
export function isWildcardPath(path) {
    return typeof path === "string" && path.includes("*");
}
/**
 * List files matching a wildcard pattern (same browse call Foundry uses for a
 * prototype token's "Randomize Wildcard Images").
 */
export async function listWildcardMatches(pattern) {
    if (!isWildcardPath(pattern)) return [];
    // Expected for players without "Use File Browser": the GM resolves the pattern instead.
    if (!canBrowseFiles()) return [];
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    try {
        const result = await FP.browse("data", pattern, { wildcard: true });
        return (result?.files ?? []).filter(f => MEDIA_EXT.test(f));
    } catch (err) {
        console.warn(`Necromancer Thrall Helper | Wildcard lookup failed for "${pattern}":`, err);
        return [];
    }
}
/**
 * Resolve an image path to a concrete file. Plain paths pass through unchanged;
 * wildcard paths pick a random match, avoiding an immediate repeat of the last pick.
 */
export async function resolveImagePath(path) {
    if (!isWildcardPath(path)) return path;
    const matches = await listWildcardMatches(path);
    if (matches.length === 0) {
        notify("warn", `No images match "${path}". Using the default thrall icon.`);
        return FALLBACK_IMG;
    }
    const last = lastWildcardPick.get(path);
    const pool = matches.length > 1 ? matches.filter(m => m !== last) : matches;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    lastWildcardPick.set(path, pick);
    return pick;
}

const VIDEO_EXT = /\.(webm|mp4|m4v|ogv)$/i;

/** True for video paths (including wildcard patterns such as `art/thrall-*.webm`). */
export function isVideoPath(path) {
    if (typeof path !== "string") return false;
    return foundry.helpers?.media?.VideoHelper?.hasVideoExtension?.(path) ?? VIDEO_EXT.test(path);
}

function wildcardCapture(pattern, file) {
    try {
        const re = new RegExp("^" + pattern.split("*").map(p => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("(.*)") + "$");
        return decodeURIComponent(file).match(re)?.[1] ?? null;
    } catch (err) {
        return null;
    }
}

/**
 * Whether a configured art path can use the dynamic token ring: "video" (never), "mixed" (a
 * wildcard whose extension isn't fixed, so it depends on the file picked) or "image".
 */
export function artKind(path) {
    if (isVideoPath(path)) return "video";
    if (isWildcardPath(path) && !/\.(webp|png|jpe?g|gif|avif|svg)$/i.test(path)) return "mixed";
    return "image";
}

/**
 * Resolve token art plus its optional portrait and ring subject (cutout) images. Paired files
 * share the art's `*` text: when the art is a wildcard and the same text exists in another
 * pattern (thrall-03.webm -> portrait-03.webp, subject-03.webp), the matching file is used;
 * otherwise a file is picked at random (and later patterns then pair with that pick).
 */
export async function resolveImageSet(art, extras = {}) {
    const resolvedArt = await resolveImagePath(art);
    const out = { art: resolvedArt, portrait: null, ringSubject: null };
    let pairing = true;
    try { pairing = game.settings.get("elouise-toolbox", "pairWildcardFiles"); } catch (err) { /* not registered */ }
    let key = pairing && isWildcardPath(art) ? wildcardCapture(decodeURIComponent(art), resolvedArt) : null;
    for (const name of ["portrait", "ringSubject"]) {
        const path = extras[name];
        if (!path) continue;
        if (!isWildcardPath(path)) {
            out[name] = path;
            continue;
        }
        if (key !== null) {
            const paired = (await listWildcardMatches(path)).find(f => wildcardCapture(path, f) === key);
            if (paired) {
                out[name] = paired;
                continue;
            }
        }
        const picked = await resolveImagePath(path);
        out[name] = picked === FALLBACK_IMG ? null : picked;
        if (pairing && key === null && out[name]) key = wildcardCapture(path, out[name]);
    }
    return out;
}

/**
 * Point a token's ring at the right art. The dynamic ring draws over a transparent cutout, so
 * an explicit ring subject wins. Without one the (still) token art is used, and video art can't
 * be a subject, so the ring is skipped. Returns true when the ring was blocked for that reason,
 * so a caller that applies a saved ring preference afterwards can re-assert it.
 * `artRef` is the value the subject texture holds when it just mirrors the token art.
 */
export function applyRingArt(data, set, artRef) {
    if (!data.ring?.subject) return false;
    if (set.ringSubject) {
        data.ring.subject.texture = set.ringSubject;
        return false;
    }
    if (isVideoPath(set.art)) {
        // Subject textures are image-only; null falls back to texture.src. Clear it explicitly,
        // because the base Thrall prototype ships with its own subject image.
        data.ring.enabled = false;
        data.ring.subject.texture = null;
        return true;
    }
    if (data.ring.subject.texture === artRef) data.ring.subject.texture = set.art;
    return false;
}

/** The full-body art of a module-spawned token (bundled sets), or null when it has none. */
export function tokenFullBody(tokenDoc) {
    const full = tokenDoc?.flags?.["elouise-toolbox"]?.fullBody;
    return typeof full === "string" && full && !isArtMissing(full) ? full : null;
}

/** Open a token's full-body art in Foundry's image viewer. Returns false when it has none. */
export function showFullBody(tokenDoc) {
    const src = tokenFullBody(tokenDoc);
    if (!src) return false;
    const title = tokenDoc.name || "Thrall";
    const Popout = foundry.applications?.apps?.ImagePopout;
    if (Popout) new Popout({ src, uuid: tokenDoc.uuid, window: { title } }).render({ force: true });
    else new ImagePopout(src, { title, uuid: tokenDoc.uuid }).render(true);
    return true;
}

/**
 * An image that an <img> tag can show for a token: its stored portrait if it has one, else
 * its art when that is an image, else the actor image (animated art can't go in an <img>).
 */
export function tokenPortrait(tokenDoc) {
    if (!tokenDoc) return FALLBACK_IMG;
    const portrait = tokenDoc.flags?.["elouise-toolbox"]?.portrait;
    if (portrait) return portrait;
    const src = tokenDoc.texture?.src;
    if (src && !isVideoPath(src)) return src;
    const actorImg = tokenDoc.actor?.img;
    return actorImg && !isVideoPath(actorImg) ? actorImg : FALLBACK_IMG;
}

/**
 * Bundled thrall art: thirty-seven matched sets (token, portrait, full body) in assets/thralls/, made for
 * this module (see assets/CREDITS.md). The token art has its bone frame painted in, so the
 * dynamic ring stays off, and the figure breaks out past the frame: a texture scale of
 * BUNDLED_THRALL_SCALE puts the painted ring exactly on the token's grid square.
 */
const ASSET_DIR = "modules/elouise-toolbox/assets/";
// 01-06: the first young man in six poses; 07 and 14-18: the young woman in six poses; 08-10 and 11-13:
// three more men and women; 19-30: sets 07-18 again with stronger thrall marks (bone, grafts, staples);
// 31-37: four more men and three more women, made with the stronger marks.
export const BUNDLED_THRALL_SETS = Array.from({ length: 37 }, (_, i) => String(i + 1).padStart(2, "0"));
export const BUNDLED_THRALL_SCALE = 1.502;
export function bundledThrallSet(id) {
    const dir = ASSET_DIR + "thralls/";
    return { id, token: `${dir}thrall-token-${id}.webp`, portrait: `${dir}thrall-portrait-${id}.webp`, full: `${dir}thrall-full-${id}.webp` };
}
/**
 * Whether each bundled thrall set shows a man ("m") or a woman ("f"); new thralls carry it as the
 * `sex` flag (Amalgamate reads it to pick its art). 01-06, 08-10, 20-22, 31-34: men. 07, 11-19, 23-30, 35-37: women.
 */
const BUNDLED_MEN = ["01", "02", "03", "04", "05", "06", "08", "09", "10", "20", "21", "22", "31", "32", "33", "34"];
export function bundledThrallSex(setId) {
    const id = String(setId ?? "");
    if (!BUNDLED_THRALL_SETS.includes(id)) return null;
    return BUNDLED_MEN.includes(id) ? "m" : "f";
}
let lastBundledSet = null;
/** A random set, never the same one twice in a row. Picked in code, so no file-browse permission is needed. */
export function pickBundledThrallSet() {
    const pool = BUNDLED_THRALL_SETS.filter(id => id !== lastBundledSet);
    lastBundledSet = pool[Math.floor(Math.random() * pool.length)];
    return bundledThrallSet(lastBundledSet);
}
/** Set 01, for places that need one fixed image (actor art repair, fallbacks). */
export const BUNDLED_THRALL = { ...bundledThrallSet("01"), subject: null, scale: BUNDLED_THRALL_SCALE };
export const FALLBACK_THRALL_ART = BUNDLED_THRALL.token;

/**
 * The single image the module bundled before the six sets. Older versions wrote these paths onto the
 * world's Thrall actor and into the Default Look fields; they mean "the bundled art", so they are
 * read as such and replaced by a random set.
 */
const LEGACY_BUNDLED = new Set(["thrall.webp", "thrall-token.webp", "thrall-subject.webp", "thrall-portrait.webp"].map(f => ASSET_DIR + f));
export function isLegacyBundledArt(path) {
    return typeof path === "string" && LEGACY_BUNDLED.has(path.split("?")[0]);
}

/**
 * Write a random bundled set into a token payload: token art at the frame scale with the dynamic
 * ring off, and (unless told otherwise) the portrait. The full body goes in flag `fullBody`.
 */
export function applyBundledLook(payload, { portrait = true } = {}) {
    const set = pickBundledThrallSet();
    payload.texture = payload.texture || {};
    payload.texture.src = set.token;
    payload.texture.scaleX = BUNDLED_THRALL_SCALE;
    payload.texture.scaleY = BUNDLED_THRALL_SCALE;
    payload.ring = payload.ring || {};
    payload.ring.enabled = false;
    payload.ring.subject = { ...(payload.ring.subject || {}), texture: null, scale: 1 };
    foundry.utils.setProperty(payload, "flags.pf2e.autoscale", false);
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.fullBody", set.full);
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.bundledSet", set.id);
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.sex", bundledThrallSex(set.id));
    if (portrait) foundry.utils.setProperty(payload, "flags.elouise-toolbox.portrait", set.portrait);
    return payload;
}

/** The module id a path lives in ("modules/<id>/..."), or null for core/system/world paths. */
function artModuleId(path) {
    const m = /^modules\/([^/]+)\//.exec(typeof path === "string" ? path : "");
    return m ? decodeURIComponent(m[1]) : null;
}

/** True if the path lives in another module that isn't active (e.g. a purchased token pack). */
export function isArtMissing(path) {
    if (isWildcardPath(path)) return false; // a pattern, not a file: judged once resolved
    const id = artModuleId(path);
    return !!id && !game.modules.get(id)?.active;
}

/**
 * What the player picked for a PF2e class-feature choice (Fatal Method, Grim Fascination...).
 * The selection lives on the class feature ITEM (flags.pf2e.rulesSelections.<key> = compendium
 * UUID), not on the actor; its GrantItem puts the chosen feature on the actor with
 * flags.pf2e.grantedBy.id pointing back at the feature. Returns [{ name, slug }], so new,
 * custom and homebrew options work without a hard-coded list.
 */
export function getFeatureChoices(actor, featureSlug) {
    if (!actor) return [];
    const out = [];
    for (const feature of actor.items.filter(i => i.slug === featureSlug)) {
        const granted = actor.items.filter(i => i.flags?.pf2e?.grantedBy?.id === feature.id);
        if (granted.length) {
            for (const g of granted) out.push({ name: g.name, slug: g.slug ?? g.system?.slug ?? null });
            continue;
        }
        // Fallback: the stored selection (a UUID, or a plain slug on older data).
        for (const value of Object.values(feature.flags?.pf2e?.rulesSelections ?? {})) {
            if (typeof value !== "string" || !value) continue;
            const doc = value.includes(".") ? fromUuidSync(value, { strict: false }) : null;
            out.push({ name: doc?.name ?? value, slug: doc?.slug ?? doc?.system?.slug ?? value.toLowerCase() });
        }
    }
    return out;
}

/** Slugs granted by a class feature, e.g. getGrantedSlugs(actor, "grim-fascination") -> ["spirit"]. */
export function getGrantedSlugs(actor, featureSlug) {
    return getFeatureChoices(actor, featureSlug).map(c => c.slug).filter(Boolean).map(s => s.toLowerCase());
}

/**
 * Summons spawn with PF2e's size autoscale off, so the Scale (Ratio) field in Token Config is
 * unlocked and the scale set in the Default Look / Portfolio is what the token shows. Compendium
 * actors carry `autoscale: true` on their prototype token, which lands in the payload, so it is
 * always overwritten. Runs on the GM side of every spawn.
 */
export function unlockTokenScale(payload) {
    foundry.utils.setProperty(payload, "flags.pf2e.autoscale", false);
    return payload;
}

/**
 * Reskin name: the token (canvas label, chat speaker) shows `displayName`, while the actor keeps
 * its own name. The sheet's Public Notes start with a line naming the base creature.
 */
export function applyDisplayName(payload, displayName) {
    const name = typeof displayName === "string" ? displayName.trim() : "";
    if (!name) return payload;
    const baseActor = game.actors.get(payload.actorId);
    const baseName = baseActor?.name || payload.name || "";
    payload.name = name;
    if (!baseName || baseName === name) return payload;
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.baseName", baseName);
    if (!baseActor) return payload;
    const baseNotes = baseActor.system?.details?.publicNotes ?? "";
    const line = `<p><em>${foundry.utils.escapeHTML(baseName)}</em>, shown as <strong>${foundry.utils.escapeHTML(name)}</strong>.</p>`;
    // Token data from toObject() can carry `delta: null`, which setProperty cannot walk through.
    payload.delta ??= {};
    foundry.utils.setProperty(payload, "delta.system.details.publicNotes", line + baseNotes);
    return payload;
}

/**
 * Module-spawned allies (anything with a masterId) join the party alliance: PF2e only draws auras
 * for players, and counts flanking and ally/enemy targeting, from `system.details.alliance`.
 * Unlinked tokens carry it on their actor delta. A source actor with a deliberately different
 * alliance (not the NPC default "opposition") keeps it. Runs on the GM side of every spawn.
 */
export function applyPartyAlliance(payload) {
    if (!payload?.flags?.["elouise-toolbox"]?.masterId) return payload;
    const source = payload.actorId ? game.actors.get(payload.actorId) : null;
    const own = source?.system?.details?.alliance;
    if (own && own !== "opposition") return payload;
    if (payload.actorLink) return payload;
    foundry.utils.setProperty(payload, "delta.system.details.alliance", "party");
    return payload;
}

/** Display name of the necromancer's Fatal Method (e.g. "Puppeteer"), or null. */
export function getFatalMethodName(actor) {
    return getFeatureChoices(actor, "fatal-method")[0]?.name ?? null;
}

/** True if this user may browse files (GMs always can), so wildcard patterns can be listed locally. */
export function canBrowseFiles() {
    return !!game.user?.isGM || !!game.user?.can("FILES_BROWSE");
}

/**
 * Resolve a token payload's wildcard art, portrait and ring subject to concrete files, in place.
 * `extras` holds the raw portrait / ring subject patterns.
 */
export async function resolveWildcardArt(tokenData, extras = {}) {
    const wildcardSrc = tokenData.texture?.src;
    const pair = await resolveImageSet(wildcardSrc, extras);
    tokenData.texture.src = pair.art;
    // Decided on the resolved files: a wildcard can pick a webp on one spawn and a webm on the next.
    applyRingArt(tokenData, pair, wildcardSrc);
    if (pair.portrait) {
        foundry.utils.setProperty(tokenData, "flags.elouise-toolbox.portrait", pair.portrait);
    }
    return tokenData;
}

/**
 * GM side of a spawn request: if a player without file-browser permission sent raw wildcard
 * paths, resolve them here, then drop the flag.
 */
export async function resolvePendingWildcard(payload) {
    const flags = payload.flags?.["elouise-toolbox"];
    const pending = flags?.pendingWildcard;
    if (!pending) return payload;
    delete flags.pendingWildcard;
    if (payload.texture && pending.art) payload.texture.src = pending.art;
    await resolveWildcardArt(payload, { portrait: pending.portrait, ringSubject: pending.ringSubject });
    return payload;
}

/**
 * Swap in the bundled thrall art for any token art from modules that aren't installed. Run on
 * every spawn payload, so each thrall/summon type falls back individually.
 */
export function applyArtFallback(payload) {
    const src = payload.texture?.src;
    const subject = payload.ring?.subject?.texture;
    if (isArtMissing(src) || isLegacyBundledArt(src)) {
        const ownPortrait = payload.flags?.["elouise-toolbox"]?.portrait;
        applyBundledLook(payload, { portrait: !ownPortrait || isArtMissing(ownPortrait) || isLegacyBundledArt(ownPortrait) });
    } else if (subject && isArtMissing(subject)) {
        payload.ring.subject.texture = null; // falls back to texture.src
        if (isVideoPath(src)) payload.ring.enabled = false;
    }
    const flags = payload.flags?.["elouise-toolbox"];
    if (isArtMissing(flags?.portrait) || isLegacyBundledArt(flags?.portrait)) flags.portrait = BUNDLED_THRALL.portrait;
    applyDeltaImage(payload);
    return payload;
}

/**
 * Give the spawned token's actor delta a still image so sheets, chat cards and the sidebar don't
 * fall back to the base actor's art (which may be a missing module, or an animated file).
 * Order: portrait, ring subject, still token art, bundled portrait. ActorDelta.img is image-only.
 */
export function applyDeltaImage(payload) {
    const usable = p => typeof p === "string" && p && !isVideoPath(p) && !isWildcardPath(p) && !isArtMissing(p);
    const candidates = [payload.flags?.["elouise-toolbox"]?.portrait, payload.ring?.subject?.texture, payload.texture?.src];
    payload.delta = payload.delta || {};
    payload.delta.img = candidates.find(usable) ?? BUNDLED_THRALL.portrait;
    return payload;
}

/** The three images of a world actor that can point at an optional art module. */
const ACTOR_ART_FIELDS = {
    img: { path: "img", bundled: BUNDLED_THRALL.portrait, read: a => a.img },
    token: { path: "prototypeToken.texture.src", bundled: BUNDLED_THRALL.token, read: a => a.prototypeToken?.texture?.src },
    subject: { path: "prototypeToken.ring.subject.texture", bundled: BUNDLED_THRALL.subject, read: a => a.prototypeToken?.ring?.subject?.texture }
};

function replaceMissingArtEnabled() {
    try { return game.settings.get("elouise-toolbox", "replaceMissingArt") !== false; } catch (err) { return true; }
}

/**
 * Swap the art of a world thrall actor for the bundled art where it points at an inactive module,
 * remembering the originals (flag `originalArt`) once. When the module is active again and the
 * value is still the bundled one (so the user hasn't changed it), the original is restored.
 * Only values pointing at an inactive module are touched; user-set art is never overwritten.
 */
export async function repairActorArt(actor) {
    if (!actor || !replaceMissingArtEnabled()) return;
    const stored = actor.getFlag("elouise-toolbox", "originalArt") || {};
    const updates = {};
    const remembered = { ...stored };
    for (const [name, field] of Object.entries(ACTOR_ART_FIELDS)) {
        const current = field.read(actor);
        if (isLegacyBundledArt(current)) {
            updates[field.path] = field.bundled;
        } else if (isArtMissing(current)) {
            updates[field.path] = field.bundled;
            if (!(name in remembered)) remembered[name] = current;
        } else if (name in remembered && current === field.bundled && !isArtMissing(remembered[name])) {
            updates[field.path] = remembered[name];
            delete remembered[name];
        }
    }
    if (!Object.keys(updates).length) return;
    // The bundled token has its frame painted in: dynamic ring off, image scaled so the frame fills the square.
    if (updates[ACTOR_ART_FIELDS.token.path] === BUNDLED_THRALL.token) {
        updates["prototypeToken.ring.enabled"] = false;
        updates["prototypeToken.texture.scaleX"] = BUNDLED_THRALL_SCALE;
        updates["prototypeToken.texture.scaleY"] = BUNDLED_THRALL_SCALE;
    }
    if (Object.keys(remembered).length) updates["flags.elouise-toolbox.originalArt"] = remembered;
    else updates["flags.elouise-toolbox.originalArt"] = _del;
    await actor.update(updates);
}

/** On ready (active GM only): repair every world actor imported from the Necromancer Thralls pack. */
export async function repairWorldThrallArt() {
    if (!game.user.isActiveGM || !replaceMissingArtEnabled()) return;
    for (const actor of game.actors) {
        const source = actor._stats?.compendiumSource ?? actor.flags?.core?.sourceId;
        if (typeof source === "string" && source.startsWith("Compendium.elouise-toolbox.")) await repairActorArt(actor);
    }
}

const STANDARD_ADJECTIVES = [
    "Angry", "Soggy", "Vengeful", "Festering", "Hollow", 
    "Shivering", "Wrinkled", "Spiteful", "Damp", "Putrid", 
    "Screaming", "Moth-Eaten", "Bitter", "Rancid", "Haunted"
];

export function getThrallPresets(actor = null) {
    if (actor) {
        const customFamily = actor.getFlag("elouise-toolbox", "familyTree");
        if (customFamily && Array.isArray(customFamily) && customFamily.length > 0) {
            return customFamily;
        }
    }

    return [
        { id: "uncle-arthur", name: "Uncle Arthur", img: "icons/magic/death/undead-ghost-scream-teal.webp", adjectives: STANDARD_ADJECTIVES },
        { id: "aunt-martha", name: "Aunt Martha", img: "systems/pf2e/icons/ancestries/skeleton.webp", adjectives: STANDARD_ADJECTIVES }
    ];
}

/** The portfolio entry the necromancer marked as their default thrall, if it still exists. */
export function getDefaultPresetId(actor) {
    const id = actor?.getFlag("elouise-toolbox", "defaultFamilyEntryId");
    return id && getThrallPresets(actor).some(p => p.id === id) ? id : null;
}

/** Label for the "(Default Thrall)" option in summon dialogs, naming the default entry if one is set. */
export function defaultThrallLabel(actor) {
    const id = getDefaultPresetId(actor);
    const name = id ? getThrallPresets(actor).find(p => p.id === id)?.name : null;
    const escaped = name ? String(name).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])) : "";
    return name ? `(Default Thrall: ${escaped})` : "(Default Thrall)";
}

const escapeHtml = (t) => foundry.utils.escapeHTML?.(String(t)) ?? String(t);

/** Preset ids of this necromancer's tokens on the scene. Names get random adjectives, so match on the flag. */
export function getActivePresetIds(necroActor, scene = canvas.scene) {
    const ids = new Set();
    for (const t of scene?.tokens ?? []) {
        const flags = t.flags?.["elouise-toolbox"];
        if (flags?.masterId === necroActor?.id && flags.presetId) ids.add(flags.presetId);
    }
    return ids;
}

/** The preset id a prepared payload was built from. */
export function payloadPresetId(payload) {
    return payload?.flags?.["elouise-toolbox"]?.presetId;
}

/**
 * Options for a summon dialog's identity select. Unique presets that are already on the scene for
 * this necromancer (or listed in excludeIds) are left out entirely.
 */
export function buildPresetOptions(actor, presets, { excludeIds = new Set(), includeDefaultRandom = true, randomLabel = "(Random Family Member)" } = {}) {
    const active = getActivePresetIds(actor);
    let html = includeDefaultRandom
        ? `<option value="default">${defaultThrallLabel(actor)}</option><option value="random">${randomLabel}</option>`
        : "";
    for (const p of presets) {
        if (p.isUnique && (active.has(p.id) || excludeIds.has(p.id))) continue;
        html += `<option value="${p.id}">${escapeHtml(p.name)}</option>`;
    }
    return html;
}

/**
 * Keep several summon slots from picking the same unique preset: whatever one slot has chosen is
 * removed from the others, and put back when that slot changes. A slot always keeps its own choice.
 */
export function bindUniqueSlotFiltering(formEl, presets, slotSelector) {
    const uniqueIds = new Set(presets.filter(p => p.isUnique).map(p => p.id));
    const slots = [...formEl.querySelectorAll(slotSelector)];
    if (slots.length < 2 || !uniqueIds.size) return;
    const full = new Map(slots.map(s => [s, [...s.options].map(o => o.cloneNode(true))]));
    const refresh = () => {
        for (const slot of slots) {
            const taken = new Set(slots.filter(o => o !== slot).map(o => o.value).filter(v => uniqueIds.has(v)));
            const keep = slot.value;
            slot.replaceChildren(...full.get(slot).filter(o => o.value === keep || !taken.has(o.value)).map(o => o.cloneNode(true)));
            slot.value = keep;
        }
    };
    slots.forEach(s => s.addEventListener("change", refresh));
}

/**
 * Unique presets a slot must not produce: those picked explicitly in the other slots plus those
 * already produced by earlier slots of the batch (e.g. a rolled "Random").
 */
export function batchExcludeIds(presets, selections, index, produced = new Set()) {
    const uniqueIds = new Set(presets.filter(p => p.isUnique).map(p => p.id));
    const ids = new Set(produced);
    selections.forEach((v, j) => { if (j !== index && uniqueIds.has(v)) ids.add(v); });
    return ids;
}

const findBaseThrall = () => game.actors.find(a => a.name === "Thrall" && a.getFlag("elouise-toolbox", "isBaseThrall"));

/**
 * The world copy of the compendium Thrall, imported if there is none. This creates or updates a
 * world actor, which players can't do, so it runs on the GM side (players ask over the socket).
 */
export async function importBaseThrall() {
    let protoActor = findBaseThrall();
    if (protoActor) return protoActor;

    const pack = game.packs.get("elouise-toolbox.necro-thralls");
    if (!pack) {
        notifyForce("error", "Could not find the Necromancer Thralls compendium pack.");
        return null;
    }

    const index = await pack.getIndex();
    const thrallEntry = index.find(a => a.name === "Thrall");
    if (!thrallEntry) {
        notify("error", "Could not find the 'Thrall' actor in the compendium.");
        return null;
    }

    // A copy imported some other way (by hand, or under the compendium id) gets the flag instead of
    // a second import over it.
    const sourceUuid = `Compendium.${pack.collection}.Actor.${thrallEntry._id}`;
    const existing = game.actors.get(thrallEntry._id) ?? game.actors.find(a => a._stats?.compendiumSource === sourceUuid);
    if (existing) {
        await existing.setFlag("elouise-toolbox", "isBaseThrall", true);
        return existing;
    }

    let folder = game.folders.find(f => f.name === "Necromancer Thralls" && f.type === "Actor");
    if (!folder) {
        folder = await Folder.create({
            name: "Necromancer Thralls",
            type: "Actor",
            color: "#4b5563"
        });
    }

    protoActor = await game.actors.importFromCompendium(pack, thrallEntry._id, {
        "flags.elouise-toolbox.isBaseThrall": true,
        folder: folder.id
    });
    await repairActorArt(protoActor);
    console.log("Necromancer Thrall Helper | Base Thrall safely imported into its own folder.");
    return protoActor;
}

export async function prepareThrallPayload(necroActor, presetId = "default", { excludeIds = new Set() } = {}) {

    let protoActor = findBaseThrall();

    if (!protoActor) {
        protoActor = game.user.isGM ? await importBaseThrall() : game.actors.get(await executeImportBaseThrall());
        if (!protoActor) return null;
    }

    const necroLevel = necroActor.level || 1;
    const damageDice = Math.max(1, Math.floor((necroLevel - 1) / 4) + 1);
    
    const tokenDocument = await protoActor.getTokenDocument();
    const tokenData = tokenDocument.toObject();
    // The compendium Thrall's own art (from an optional token pack), before any preset overrides it.
    const compendiumLook = { src: tokenData.texture?.src, subject: tokenData.ring?.subject?.texture };

    const customPresets = getThrallPresets(necroActor);
    const defaultPreset = { 
        id: "default", 
        name: "Thrall", 
        img: "systems/pf2e/icons/default-icons/npc.svg", 
        adjectives: STANDARD_ADJECTIVES, 
        isUnique: false 
    };
    
    let preset;
    let portraitPath = null;
    let ringSubjectPath = null;
    if (presetId === "random" && customPresets.length > 0) {
        const activePresetIds = getActivePresetIds(necroActor);
        const availablePresets = customPresets.filter(p => !p.isUnique || !(activePresetIds.has(p.id) || excludeIds.has(p.id)));

        if (availablePresets.length === 0) {
            preset = defaultPreset;
        } else {
            const randomIndex = Math.floor(Math.random() * availablePresets.length);
            preset = availablePresets[randomIndex];
        }
    } else if (presetId === "default") {
        // A portfolio entry marked as the default replaces the plain thrall, unless it is unique
        // and already on the field.
        const defaultId = getDefaultPresetId(necroActor);
        const defaultEntry = defaultId ? customPresets.find(p => p.id === defaultId) : null;
        const activeIds = getActivePresetIds(necroActor);
        preset = defaultEntry && !(defaultEntry.isUnique && (activeIds.has(defaultEntry.id) || excludeIds.has(defaultEntry.id))) ? defaultEntry : defaultPreset;
    } else {
        preset = customPresets.find(p => p.id === presetId) || defaultPreset;
    }


    let finalName = preset.name;
    if (preset.adjectives && preset.adjectives.length > 0) {
        const randomAdjective = preset.adjectives[Math.floor(Math.random() * preset.adjectives.length)];
        finalName = `${randomAdjective} ${preset.name}`;
    }

    const defaultName = (necroActor.getFlag("elouise-toolbox", "defaultThrallName") || "").trim();
    if (preset?.id === "default" && defaultName) {
        finalName = finalName.endsWith(preset.name) ? finalName.slice(0, -preset.name.length) + defaultName : defaultName;
    }

    if (preset) {
        if (preset.id === "default" && defaultName) applyDisplayName(tokenData, finalName);
        else tokenData.name = finalName;
        tokenData.texture.src = preset.img;
        
        if (preset.scale !== undefined) {
            tokenData.texture.scaleX = preset.scale;
            tokenData.texture.scaleY = preset.scale;
        }
        // Ring subject scale follows the image scale unless set separately.
        const presetRingScale = preset.ringScale ?? preset.scale;
        if (presetRingScale !== undefined && tokenData.ring?.subject) {
            tokenData.ring.subject.scale = presetRingScale;
        }
        
        if (tokenData.ring) {
            if (preset.ring !== undefined) {
                tokenData.ring.enabled = preset.ring;
            } else {
                const isDefaultLook = preset.id === "default" || tokenData.texture.src.includes("default-icons/npc.svg");
                tokenData.ring.enabled = isDefaultLook;
            }
            if (preset.img) tokenData.ring.subject.texture = preset.img;
        }
    }

    portraitPath = preset?.portrait || null;
    ringSubjectPath = preset?.ringSubject || null;
    tokenData.disposition = 1;


    tokenData.flags = foundry.utils.mergeObject(tokenData.flags || {}, {
        "elouise-toolbox": {
            masterId: necroActor.id,
            damageScale: `${damageDice}d6`,
            presetId: preset?.id || "default"
        },
        pf2e: {
            master: {
                id: necroActor.id
            }
        }
    });


    const existingTraits = protoActor.system?.traits?.value || [];
    const newTraits = [...new Set([...existingTraits, "summoned", "minion"])];

    tokenData.delta = foundry.utils.mergeObject(tokenData.delta || {}, {
        flags: {
            pf2e: {
                master: {
                    id: necroActor.id
                }
            }
        },
        system: {
            traits: {
                value: newTraits
            }
        }
    });
   if (preset.id === "default") {
    const customImg = necroActor.getFlag("elouise-toolbox", "defaultThrallImg");
    portraitPath = necroActor.getFlag("elouise-toolbox", "defaultThrallPortrait") || null;
    ringSubjectPath = necroActor.getFlag("elouise-toolbox", "defaultThrallRingSubject") || null;
    const legacyLook = isLegacyBundledArt(customImg);
    if (isLegacyBundledArt(portraitPath)) portraitPath = null;
    if (isLegacyBundledArt(ringSubjectPath)) ringSubjectPath = null;
    const ringScaleFlag = necroActor.getFlag("elouise-toolbox", "defaultThrallRingScale");
    const useRing = necroActor.getFlag("elouise-toolbox", "defaultRingEnabled");
    const imgScale = necroActor.getFlag("elouise-toolbox", "defaultThrallScale");
    const usePackArt = necroActor.getFlag("elouise-toolbox", "summonTokenPackArt") === true
        && necroActor.getFlag("elouise-toolbox", "useBundledDefault") !== true;
    // Art the GM put on the world's Thrall actor by hand (not from a module, the system or core) is a chosen look.
    const ownActorArt = !!compendiumLook.src && !/^(modules|systems|icons)\//.test(compendiumLook.src);
    let usedBundled = false;

    // Look precedence for the plain Thrall (highest first):
    //   1. a custom look: the user's default art (a chosen portfolio profile never reaches here)
    //   2. art set by hand on the world's Thrall actor
    //   3. the compendium Thrall's art, only if "use installed token art" is ticked and its token pack is active
    //   4. the bundled painted art (the normal case, also with Paizo token packs installed)
    if (customImg && !legacyLook) {
        tokenData.texture.src = customImg;
        if (tokenData.ring) {
            tokenData.ring.subject = tokenData.ring.subject || {};
            tokenData.ring.subject.texture = customImg;
        }
    } else if (legacyLook || !(usePackArt || ownActorArt) || isArtMissing(compendiumLook.src) || isLegacyBundledArt(compendiumLook.src)) {
        applyBundledLook(tokenData, { portrait: !portraitPath });
        usedBundled = true;
    } else if (compendiumLook.src) {
        tokenData.texture.src = compendiumLook.src;
        if (tokenData.ring?.subject && compendiumLook.subject) tokenData.ring.subject.texture = compendiumLook.subject;
    }

    // The ring and scale settings belong to a custom look; the bundled art carries its own frame and scale.
    if (useRing !== undefined && !usedBundled) {
        tokenData.ring = tokenData.ring || {};
        tokenData.ring.enabled = useRing;
    }

    if (imgScale !== undefined && !usedBundled) {
        tokenData.texture.scaleX = imgScale;
        tokenData.texture.scaleY = imgScale;
    }
    const defaultRingScale = ringScaleFlag ?? imgScale;
    if (defaultRingScale !== undefined && tokenData.ring?.subject && !usedBundled) {
        tokenData.ring.subject.scale = defaultRingScale;
    }
}
// --- WILDCARD IMAGES: resolve `thrall-*.webp` to one concrete file per spawn ---
if (canBrowseFiles()) {
    await resolveWildcardArt(tokenData, { portrait: portraitPath, ringSubject: ringSubjectPath });
} else if ([tokenData.texture?.src, portraitPath, ringSubjectPath].some(isWildcardPath)) {
    // No file-browser permission: the GM resolves the wildcards when approving the spawn.
    foundry.utils.setProperty(tokenData, "flags.elouise-toolbox.pendingWildcard", {
        art: tokenData.texture?.src ?? null,
        portrait: portraitPath ?? null,
        ringSubject: ringSubjectPath ?? null
    });
}

// --- BONE FASCINATION: NIMBLE THRALLS ---
const hasBoneFascination = necroActor.items.some(i => i.slug === "bone" || i.name === "Bone") || getGrantedSlugs(necroActor, "grim-fascination").includes("bone");
    
if (hasBoneFascination) {
    tokenData.delta = tokenData.delta || {};
    tokenData.delta.items = tokenData.delta.items || [];
    
    tokenData.delta.items.push(await getNecroEffect("boneFascination"));
}
return tokenData;
}