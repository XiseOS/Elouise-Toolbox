// Bundled art for the summons other than the plain Thrall: one painted set (token with its bone frame,
// portrait, full body) per summon, in assets/summons/. Same layout as the thrall sets: the frame is
// painted into the token art, so the dynamic ring stays off and BUNDLED_THRALL_SCALE puts the frame on
// the grid square. Used under the same rule as the thrall art: when the necromancer didn't tick "use
// installed token art", or the summon's own art is missing (a token pack that isn't installed) or a placeholder icon.

import { BUNDLED_THRALL_SCALE, isArtMissing, isLegacyBundledArt, bundledThrallSex } from "./thrall-manager.js";

const DIR = "modules/elouise-toolbox/assets/summons/";
export const SUMMON_ART_KEYS = ["perfected", "lancer", "nightmare", "graveyard", "tendril", "conglom", "amalgamation", "instrument"];

/** Summons with several looks: each new one picks one at random, never the same twice in a row (like the thralls). */
export const SUMMON_ART_VARIANTS = { perfected: ["01", "02", "03", "04", "05"] };
const lastVariant = {};
function pickVariant(key) {
    const all = SUMMON_ART_VARIANTS[key];
    if (!all) return null;
    const pool = all.length > 1 ? all.filter(v => v !== lastVariant[key]) : all;
    return (lastVariant[key] = pool[Math.floor(Math.random() * pool.length)]);
}

/** The files of one bundled look. For a summon with several looks, pass a variant or get a random one. */
export function bundledSummonSet(key, variant = pickVariant(key)) {
    if (!SUMMON_ART_KEYS.includes(key)) return null;
    const v = variant ? `-${variant}` : "";
    return { key, variant: variant ?? null, token: `${DIR}${key}-token${v}.webp`, portrait: `${DIR}${key}-portrait${v}.webp`, full: `${DIR}${key}-full${v}.webp` };
}

const AMALGAM_DIR = "modules/elouise-toolbox/assets/amalgamations/";

/** "m" or "f" for a thrall token: its `sex` flag, else its bundled set or token image; null when unknown. */
export function thrallSex(tokenDoc) {
    const f = tokenDoc?.flags?.["elouise-toolbox"] ?? {};
    if (f.sex === "m" || f.sex === "f") return f.sex;
    const flag = String(f.bundledSet ?? "");
    return bundledThrallSex(/^\d\d$/.test(flag) ? flag : /thrall-token-(\d\d)\.webp/.exec(tokenDoc?.texture?.src || "")?.[1]);
}

/**
 * The painted Amalgamation of two thralls: two men, a man and a woman, or two women. When either
 * thrall is not tagged (not in the bundled art), the default Amalgamation.
 */
export function amalgamationSet(tokenA, tokenB) {
    const a = thrallSex(tokenA), b = thrallSex(tokenB);
    if (!a || !b) return bundledSummonSet("amalgamation");
    const n = a === b ? a + b : "mf";
    return { key: "amalgamation", variant: n, token: `${AMALGAM_DIR}amalgam-token-${n}.webp`, portrait: `${AMALGAM_DIR}amalgam-portrait-${n}.webp`, full: `${AMALGAM_DIR}amalgam-full-${n}.webp` };
}

/** True for art that should give way to the bundled set: missing, the old bundled image, or a placeholder. */
export function isReplaceableArt(src) {
    if (!src || typeof src !== "string") return true;
    return isArtMissing(src) || isLegacyBundledArt(src) || src.includes("default-icons/") || src.startsWith("icons/svg/");
}

/**
 * Whether a summon of this necromancer should get the bundled look, given the payload's own art.
 * The painted sets win by default, even over installed Paizo token art; "Use installed token
 * art" in Default Look turns that off, and then the bundled set only fills in for missing art.
 */
export function wantsBundledSummonArt(necroActor, payload) {
    const flag = (key) => necroActor?.getFlag?.("elouise-toolbox", key);
    if (flag("useBundledDefault") === true) return true;
    if (flag("summonTokenPackArt") !== true) return true;
    return isReplaceableArt(payload?.texture?.src);
}

/** Write a bundled summon set into a token payload (or an update object for an existing token). */
export function applyBundledSummonLook(payload, key) {
    const set = bundledSummonSet(key);
    if (!set) return payload;
    payload.texture = payload.texture || {};
    payload.texture.src = set.token;
    payload.texture.scaleX = BUNDLED_THRALL_SCALE;
    payload.texture.scaleY = BUNDLED_THRALL_SCALE;
    payload.ring = { ...(payload.ring || {}), enabled: false, subject: { ...(payload.ring?.subject || {}), texture: null, scale: 1 } };
    foundry.utils.setProperty(payload, "flags.pf2e.autoscale", false);
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.portrait", set.portrait);
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.fullBody", set.full);
    foundry.utils.setProperty(payload, "flags.elouise-toolbox.bundledSet", key);
    return payload;
}

/** True when a token shows one of the module's bundled looks (so a transformation may swap it). */
export function showsBundledArt(tokenDoc) {
    const src = tokenDoc?.texture?.src || "";
    return src.startsWith("modules/elouise-toolbox/assets/thralls/") || src.startsWith(DIR) || src.startsWith(AMALGAM_DIR) || isReplaceableArt(src);
}

/** The token fields a transformation changes, so they can be put back afterwards. */
export function lookSnapshot(tokenDoc) {
    const f = tokenDoc.flags?.["elouise-toolbox"] ?? {};
    return {
        src: tokenDoc.texture?.src ?? null, scaleX: tokenDoc.texture?.scaleX ?? 1, scaleY: tokenDoc.texture?.scaleY ?? 1,
        ring: tokenDoc.ring?.enabled ?? false, portrait: f.portrait ?? null, fullBody: f.fullBody ?? null, bundledSet: f.bundledSet ?? null
    };
}

/** An update that puts a snapshot back. */
export function lookRestoreUpdate(snap) {
    return {
        "texture.src": snap.src, "texture.scaleX": snap.scaleX, "texture.scaleY": snap.scaleY, "ring.enabled": snap.ring,
        "flags.elouise-toolbox.portrait": snap.portrait, "flags.elouise-toolbox.fullBody": snap.fullBody,
        "flags.elouise-toolbox.bundledSet": snap.bundledSet, "flags.elouise-toolbox.lookBefore": _del
    };
}

/** A flat update that gives an existing token a bundled summon look (a key, or a set such as amalgamationSet's), remembering its old look. */
export function bundledLookUpdate(tokenDoc, keyOrSet, { remember = true, scale = BUNDLED_THRALL_SCALE } = {}) {
    const set = typeof keyOrSet === "string" ? bundledSummonSet(keyOrSet) : keyOrSet;
    if (!set) return {};
    const key = set.key;
    const upd = {
        "texture.src": set.token, "texture.scaleX": scale, "texture.scaleY": scale, "ring.enabled": false,
        "flags.pf2e.autoscale": false,
        "flags.elouise-toolbox.portrait": set.portrait, "flags.elouise-toolbox.fullBody": set.full, "flags.elouise-toolbox.bundledSet": key
    };
    if (remember && !tokenDoc.getFlag("elouise-toolbox", "lookBefore")) upd["flags.elouise-toolbox.lookBefore"] = lookSnapshot(tokenDoc);
    return upd;
}
