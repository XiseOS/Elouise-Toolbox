// Both parts of Elouise Toolbox keep their flags under the one "elouise-toolbox" scope.
// The spell-resolution part (formerly AoE Easy Resolve) uses the keys below; any other key on a
// document belongs to the thralls part. Use hasThrallFlags() wherever the old code asked
// "does this document carry any of our flags at all?".
const MODULE_ID = "elouise-toolbox";

export const RESOLVE_KEYS = new Set([
    "allyBaseEffect", "baseDamage", "customColor", "customDamage", "customDamageType", "damageBreakdown",
    "damageFormula", "damageJSON", "damageParts", "damageTooltip", "damageTotal", "dcType", "duration",
    "enableMultiTarget", "enemyBaseEffect", "excludeCaster", "hazardDuration", "hazardDamage", "ignoreAoE", "isAoERegion",
    "isAreaDamage", "isBasicSave", "isMacroLauncher", "macroUuid", "itemName", "itemUuid", "multipliers", "originItemUuid",
    "originRegion", "pendingReview", "persistentRules", "provideTemplate", "rules", "saveDC", "saveType",
    "scaleDamage", "scaleMode", "spawnRound", "spawnTurn", "tacticalBlocks", "tacticalDrawing", "targets",
    "templateDistance", "templateType", "terrainEffect", "useCustomColor", "useCustomDamage", "useOverride",
    "useWizardEffects", "wizardEffects", "wizardMode", "zoneHeight", "templateId", "documentName", "noSave",
    "casterUserId", "isReactive", "originMessageId", "castLevel", "isResolutionSummary", "actionName", "origin",
    "parsedResults", "spellRank", "undo", "cardMessageId", "hideRollDamage", "effectsOnly"
]);

/** Nova's own data (scripts/nova/): her token and actor, her macro, chat requests, and the Astral Chains on a captive. */
export const NOVA_KEYS = new Set([
    "novaSummon", "novaChain", "novaUnbound", "novaEscapeOffers", "novaGateReply", "novaPassage",
    "novaLauncher", "novaEntrance", "novaRequest", "novaScene", "novaTokenId"
]);

/** True when the document carries flags written by the thralls part (not only spell-resolution flags). */
export function hasThrallFlags(doc) {
    const flags = doc?.flags?.[MODULE_ID];
    if (!flags || typeof flags !== "object") return false;
    return Object.keys(flags).some(k => !RESOLVE_KEYS.has(k) && !NOVA_KEYS.has(k));
}
