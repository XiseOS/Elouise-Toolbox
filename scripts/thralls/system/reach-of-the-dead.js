// Reach of the Dead (necromancer feat, spellshape): "If the next action you use is to Cast a Spell that has
// range, you cast that spell from one of your thralls within 60 feet. That thrall becomes the point of origin
// for your spell; calculate range and cover from its space instead of yours. The thrall is then destroyed."
//
// In PF2e it is a toggle (RollOption "spellshape", suboption "reach-of-the-dead"): while it is on, the actor has
// the roll option "spellshape:reach-of-the-dead". While it is on, a ranged spell or summon of ours first asks
// which thrall it goes through (the styled token picker; only her thralls within 60 ft of her space by the PF2e
// rule, not the Horde). Cancelling that cancels the cast: no cost, toggle still on. Then the spell's range is
// measured from that thrall's space. Once the cast resolves the thrall is spent (the sacrifice path: it crumbles
// and its heart drifts to her), the toggle is turned off (next spell only) and one chat line says which thrall
// it went through, and whether it also paid the spell's own thrall cost (the "double dip": a spell cast on one
// of her thralls can go through that same thrall, which then pays both and is destroyed once).
// With the toggle on and no thrall in reach she casts as usual, told so once.
//
//   summons:        const reach = await chooseReachSource(actor, "Perfected Thrall"); if (reach === false) return;
//                   const range = casterRange(actor, 60, 1, { spell: "...", ...reachRange(actor, reach, "Perfected Thrall") });
//                   range.commit(x, y) on the accepted click, range.spend() once the summon is on the board
//   thrall actions: THRALL_ACTIONS wraps the ranged ones with withReachOfTheDead (spells/index.js); their range
//                   checks measure from castOrigin(herToken), and they call reachCast(thrall) once their cost is paid.
import { spaceOf, spaceFeet, gridFeet, gridKind } from "./pf2e-range.js";
import { executeDelete } from "./socket.js";
import { notify } from "./notify.js";

const MOD = "elouise-toolbox";
export const REACH_OPTION = "spellshape:reach-of-the-dead";
const REACH_FEET = 60;

/** Whether Reach of the Dead is toggled on for `actor`. */
export function reachOfTheDeadActive(actor) {
    if (!actor) return false;
    try { if (actor.rollOptions?.all?.[REACH_OPTION]) return true; } catch { /* not prepared */ }
    if (actor.flags?.pf2e?.rollOptions?.all?.[REACH_OPTION]) return true;
    try { return !!actor.getRollOptions?.(["all"])?.includes?.(REACH_OPTION); } catch { return false; }
}

const herDocOf = (actor) => actor?.getActiveTokens?.()[0]?.document ?? null;

/** Feet between two token documents' spaces (PF2e on square grids; edge to edge elsewhere). */
function feetBetween(a, b) {
    if (gridKind() === "square") return spaceFeet(spaceOf(a), spaceOf(b), gridFeet());
    const grid = canvas.grid.size, c = (d) => [d.x + ((d.width || 1) * grid) / 2, d.y + ((d.height || 1) * grid) / 2];
    const [ax, ay] = c(a), [bx, by] = c(b);
    const edge = ((Math.max(a.width || 1, a.height || 1) + Math.max(b.width || 1, b.height || 1)) * grid) / 2;
    return Math.max(0, Math.hypot(bx - ax, by - ay) - edge) / grid * gridFeet();
}

/** Her thralls a spell can go through: hers, not the Horde, within 60 ft of her space; nearest her first. */
export function reachThralls(actor, herDoc = herDocOf(actor)) {
    if (!actor || !herDoc || !globalThis.canvas?.tokens) return [];
    const out = [];
    for (const t of canvas.tokens.placeables) {
        const d = t.document;
        if (!t.actor || d.id === herDoc.id) continue;
        const master = d.getFlag?.(MOD, "masterId") || t.actor.getFlag?.(MOD, "masterId");
        if (master !== actor.id) continue;
        if (d.getFlag?.(MOD, "isHordeAnchor")) continue;
        if (d.hidden && !game.user?.isGM) continue;
        const ft = feetBetween(herDoc, d);
        if (ft <= REACH_FEET + 1e-6) out.push({ d, ft });
    }
    return out.sort((a, b) => a.ft - b.ft).map((o) => o.d);
}

// The picker: the module's token picker (ui/token-picker.js), loaded when first needed. Replaceable for tests.
let picker = null;
export function setReachPicker(fn) { picker = typeof fn === "function" ? fn : null; }
async function pick(opts) {
    if (picker) return picker(opts);
    const { pickToken } = await import("../ui/token-picker.js");
    return pickToken(opts);
}

/**
 * Before a ranged cast: when the toggle is on, ask which thrall it goes through. Resolves to its token
 * document, null when the toggle is off or no thrall is in reach (cast from her as usual; she is told once),
 * or false when she cancels (cancel the cast, no cost).
 *   cost  the thrall the spell itself is cast on / spends (a thrall action): first in the list, marked as the
 *         double dip ("also pays the spell's cost").
 *   not   a thrall it can't go through (one the spell turns into something that stays).
 */
export async function chooseReachSource(actor, spellName = "the spell", { cost = null, not = null } = {}) {
    if (!reachOfTheDeadActive(actor)) return null;
    const her = herDocOf(actor);
    let list = reachThralls(actor, her).filter((d) => d.id !== not?.id);
    if (!list.length) {
        notify("warn", `Reach of the Dead: no ${not ? "other " : ""}thrall within ${REACH_FEET} ft, so ${spellName} is cast from ${actor.name || "her"}.`);
        return null;
    }
    const costId = cost?.id ?? null;
    const targeted = [...(game.user?.targets ?? [])].map((t) => t.document?.id).filter((id) => list.some((d) => d.id === id));
    const first = list.find((d) => d.id === costId) ?? (targeted.length === 1 ? list.find((d) => d.id === targeted[0]) : null);
    if (first) list = [first, ...list.filter((d) => d !== first)];
    const tokens = list.map((d) => d.object ?? d);
    const chosen = await pick({
        title: "Reach of the Dead",
        prompt: `Which thrall does ${spellName} go through? Its range is measured from there, and the thrall is spent.`,
        tokens, from: her?.object ?? her, confirm: "Cast through",
        detail: (t) => {
            const id = (t.document ?? t).id;
            if (id === costId) return "Also pays the spell's cost: one thrall for both";
            return targeted.includes(id) ? "Targeted" : "";
        },
        autoPick: false
    });
    if (!chosen) return false;
    return chosen.document ?? chosen;
}

/** The casterRange options for a source chosen by chooseReachSource (none when it is null). */
export function reachRange(actor, reach, spellName) {
    if (!reach) return {};
    return { from: reach, via: "Reach of the Dead", onCommit: (doc) => { finishReach(actor, doc, { spellName }); } };
}

/**
 * The cast resolved through `doc`: turn the toggle off, say so in one chat line, and spend the thrall (unless the
 * spell already destroyed it, when it paid both). `paidCost`: it was also the spell's own thrall cost.
 */
export async function finishReach(actor, doc, { spellName = "the spell", paidCost = false } = {}) {
    const name = doc?.name || "a thrall";
    await clearReachOfTheDead(actor);
    const line = paidCost
        ? `${spellName} went through ${name} by Reach of the Dead; ${name} also paid the spell's cost.`
        : `${spellName} went through ${name} by Reach of the Dead; ${name} is spent.`;
    try {
        await ChatMessage.create({
            content: `<p class="elouise-reach-line"><i class="fas fa-hand-sparkles"></i> ${globalThis.foundry?.utils?.escapeHTML?.(line) ?? line}</p>`,
            speaker: ChatMessage.getSpeaker({ actor }),
            flags: { [MOD]: { reachOfTheDead: true } }
        });
    } catch { notify("warn", line); }
    // A moment later, so the spell's own start (or its own sacrifice of the same thrall) reads first.
    setTimeout(() => {
        const scene = doc?.parent ?? canvas.scene;
        if (!doc?.id || !scene?.tokens?.get?.(doc.id)) return; // already gone: it paid both
        Promise.resolve(executeDelete(doc.id, scene.id)).catch((err) => console.warn(`${MOD} | Reach of the Dead`, err));
    }, paidCost ? 1800 : 400);
}

/** Turn the toggle off (the feat shapes the next spell only). */
export async function clearReachOfTheDead(actor) {
    if (!actor?.toggleRollOption) return;
    const feat = actor.items?.find?.((i) => i.type === "feat" && (i.slug ?? i.system?.slug) === "reach-of-the-dead");
    try { await actor.toggleRollOption("all", "spellshape", feat?.id ?? null, false); } catch (err) { console.warn(`${MOD} | Reach of the Dead toggle`, err); }
    if (reachOfTheDeadActive(actor)) { try { await actor.toggleRollOption("all", "spellshape", false); } catch { /* left as is */ } }
}

/* ------------------------------------------------------------------ thrall actions */

// The thrall a spell is being cast through right now (set by withReachOfTheDead while its handler runs).
let current = null;
// Casts whose dialog is open: the action's own thrall id -> what to finish once it is confirmed (reachCast).
const pending = new Map();

/** Where a ranged thrall action measures from: the Reach of the Dead thrall while one is in use, else `fallback`. */
export function castOrigin(fallback) {
    return current ? (current.object ?? current) : fallback;
}

/**
 * A ranged thrall action was confirmed and its cost paid: if it went through a thrall by Reach of the Dead,
 * finish that (spend it, toggle off, chat line). Every action in REACH_SPELLS (spells/index.js) calls this.
 */
export function reachCast(tokenDoc) {
    const p = pending.get(tokenDoc?.id);
    if (!p) return;
    pending.delete(tokenDoc.id);
    finishReach(p.actor, p.reach, { spellName: p.spellName, paidCost: p.reach.id === tokenDoc.id });
}

/**
 * Wrap a thrall action `{ actor, tokenDoc, ... }` that has a range. With the toggle on: ask the source first
 * (the action's own thrall listed first, as the double dip) and run the action measuring from it. The action
 * calls reachCast once it is really cast; cancelled, nothing is spent and the toggle stays on.
 *   keeps  the spell turns its thrall into something that stays: that one can't also be the one it goes through.
 */
export function withReachOfTheDead(handler, spellName, { keeps = false } = {}) {
    return async (ctx) => {
        const actor = ctx?.actor, own = ctx?.tokenDoc;
        pending.delete(own?.id); // an earlier try with this thrall, cancelled
        if (!reachOfTheDeadActive(actor)) return handler(ctx);
        const reach = await chooseReachSource(actor, spellName, keeps ? { not: own } : { cost: own });
        if (reach === false) return;
        if (!reach) return handler(ctx);
        pending.set(own.id, { actor, reach, spellName });
        current = reach;
        try { return await handler(ctx); }
        finally { if (current === reach) current = null; } // its range checks are done; the dialog may stay open
    };
}
