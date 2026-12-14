// The Puppeteer's Thrall Proliferation: once per round, when she casts Create Thrall, one more thrall comes
// (one becomes two, two become three). One place decides who is a Puppeteer and whether this round's extra is
// still there, for the placement, the Command Deck and the command wheel alike.
//
// The extra counts as used once it is really on the board: a cancelled or undone placement costs nothing.
// Rounds are those of a combat that has started; outside one, every casting brings the extra.

import { getFatalMethodName } from "./thrall-manager.js";

const MODULE = "elouise-toolbox", FLAG = "proliferationRound";

/** Is this necromancer a Puppeteer? Only by what is on the sheet: the feature itself, or the Fatal Method chosen. */
export function isPuppeteer(actor) {
    if (!actor) return false;
    const marked = actor.items.some((i) => {
        const slug = i.slug ?? i.system?.slug ?? "";
        return i.name?.toLowerCase().includes("puppeteer") || slug.includes("puppeteer") || slug.includes("thrall-proliferation");
    });
    return marked || !!getFatalMethodName(actor)?.toLowerCase().includes("puppeteer");
}

const roundKey = () => (game.combat?.started ? `${game.combat.id}-${game.combat.round}` : null);

// This round's extra is placed and on its way, though the sheet doesn't say so yet: "actor|round" -> when.
const onItsWay = new Map();
const ARRIVES = 10000; // ms: one that never arrived is given back after this

/** May Create Thrall bring one more thrall now? */
export function extraThrallReady(actor) {
    if (!isPuppeteer(actor)) return false;
    const round = roundKey();
    if (!round) return true;
    return actor.getFlag(MODULE, FLAG) !== round && Date.now() - (onItsWay.get(`${actor.id}|${round}`) ?? -Infinity) > ARRIVES;
}

/**
 * This casting's extra thrall, or null when there is none. `placed()`: it has been set down; `arrived()`: it is on the
 * board, so this round's is used (written on her sheet once; resolves true the first time).
 */
export function takeExtraThrall(actor) {
    if (!extraThrallReady(actor)) return null;
    const round = roundKey(), key = `${actor.id}|${round}`;
    let used = false;
    return {
        placed() { if (round) onItsWay.set(key, Date.now()); },
        async arrived() {
            if (used) return false;
            used = true;
            if (round) await actor.setFlag(MODULE, FLAG, round);
            onItsWay.delete(key);
            return true;
        }
    };
}

/** What a Raise tile says under its name: "1 thrall", or "1 + 1 extra" while this round's extra is there. */
export function raiseLabel(actor, n) {
    return extraThrallReady(actor) ? `${n} + 1 extra` : `${n} thrall${n === 1 ? "" : "s"}`;
}
