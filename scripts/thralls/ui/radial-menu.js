// Elouise's command wheel on the map. The player of the pinned character (ui/wheel-pin.js) presses the
// wheel key (Shift+R unless rebound) and her ring opens around her token, selected or not; with one of
// her thralls selected or under the pointer, it opens around that thrall instead. Tapped, the wheel stays;
// held, letting the key go takes what is lit. The token in the middle opens the Command Hub window. Every
// feature of the hub has a place here; what is only switched (Focus, damage, attack penalty) sits under the ring.
//
// Nothing here decides rules. The knots are built from the deck's own context (_prepareContext) and
// every one runs the deck's code: thrall actions through ThrallCommandDeck#_runAction, her summons,
// abilities and zones through the spell modules' own bindings (bindHeaderSpellButtons), the rest through
// the deck's methods (clickFocus, openTool, dismissThrall, selectThrall, releaseAllThralls,
// clearAllEffects). When the deck is open for her, the wheel uses that deck itself, so the attack penalty
// and damage choices stay shared. Otherwise it uses a stand-in deck that keeps those and hands them to
// the deck when it opens. Nova has the right half of her ring: what she can do comes from novaLink (shared/nova-link.js), and nova/ does it.
// The look and motion are in radial-view.js, radial-ring.js and styles/radial.css.

import { ThrallCommandDeck } from "./command-deck.js";
import { RadialWheel } from "./radial-view.js";
import { bindHeaderSpellButtons } from "../spells/index.js";
import { bindLivingGraveyardButtons } from "../spells/living-graveyard.js";
import { showFullBody } from "../system/thrall-manager.js";
import { fadeOf, isSpiritActor, mistOf, setFade, switchMist, toggleSpiritForm } from "../system/spirit-form.js";
import { isSpiritWalking, toggleSpiritWalk } from "../system/spirit-walk.js";
import { notifyForce } from "../system/notify.js";
import { novaLink } from "../../shared/nova-link.js";
import { registerWheelPin, pinnedActor, isPinnedPlayer, describePin } from "./wheel-pin.js";

const MODULE_ID = "elouise-toolbox";
const DECK_ID = "thrall-command-deck";

// Painted emblems (assets/ui/radial/em-<name>.webp) for the deck's ability buttons, by their class.
const ABILITY_EMBLEMS = {
    "hallowed-btn": "hallowed", "corrupted-btn": "corrupted", "collateral-btn": "reinforce",
    "reclaim-btn": "reclaim", "body-shield-btn": "body-shield", "amalgamate-btn": "amalgamate", "spirit-walk-btn": "spirit"
};

let wheel = null;         // the open RadialWheel
let wheelTokenId = null;  // the token it sits on, if any
let opening = false;
let hookIds = [];
const SHADOWS = new Map(); // necromancer id -> stand-in deck

const quiet = () => !!game.settings.get(MODULE_ID, "deckQuiet") || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * The stand-in deck for a necromancer: the deck's own methods (it shares the deck's prototype) over
 * the little state they read, with the window parts switched off.
 */
function shadowFor(necroId) {
    let shadow = SHADOWS.get(necroId);
    if (!shadow) {
        shadow = Object.create(ThrallCommandDeck.prototype, {
            rendered: { value: false },
            element: { value: null },
            render: { value() { return this; } },
            _queueRender: { value() {} }
        });
        Object.assign(shadow, {
            necroId, spiritStates: {}, currentMap: undefined, imageCache: {}, openDrawers: new Set(), _openedAt: performance.now(),
            _releasing: new Map(),
            motion: { quiet: true, command() {}, release() { return Promise.resolve(); } },
            energy: { command() {} }
        });
        SHADOWS.set(necroId, shadow);
    }
    return shadow;
}

/** The deck the wheel works through: the open deck if it shows this necromancer, else the stand-in. */
export function deckFor(necroId) {
    const deck = foundry.applications.instances.get(DECK_ID);
    return deck?.rendered && deck.necroId === necroId ? deck : shadowFor(necroId);
}

/** Open the Command Hub window for a necromancer (or bring it forward). */
function openDeck(necroId) {
    const deck = foundry.applications.instances.get(DECK_ID);
    if (deck?.rendered) {
        if (deck.necroId !== necroId) deck.setNecromancer(necroId);
        deck.bringToFront?.();
        return;
    }
    new ThrallCommandDeck(necroId).render(true);
}

// ---- What the ring holds --------------------------------------------------------

const MAP_TIPS = { 0: "first attack this turn", [-5]: "second attack", [-10]: "third attack or later" };

/** The multiple attack penalty, as the deck's beads: a switch under the wheel. after() says what else now reads differently. */
function mapControl(ctx, deck, after) {
    return {
        id: "map", label: "MAP",
        options: ctx.mapOptions.map(m => ({
            id: String(m.value), text: m.label, label: `Attack penalty ${m.label}`, tip: MAP_TIPS[m.value], pressed: m.pressed,
            run: () => {
                deck.currentMap = m.value;
                deck._queueRender(0);
                return after?.();
            }
        }))
    };
}

/** What a thrall's knot says about where it stands: a thread runs to it, and from her own token it hangs in its direction. */
function onTheMap(tokenId, from = null) {
    const token = canvas.tokens?.get(tokenId);
    if (!token) return {};
    const place = { target: () => { const now = canvas.tokens?.get(tokenId); return now ? screenPlace(now) : null; } };
    if (from) {
        const dx = token.center.x - from.center.x, dy = token.center.y - from.center.y;
        place.bearing = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
    }
    return place;
}

/** The deck's spell list for a thrall, which comes in groups ("Recent", "Grave spells", "Sacrifice"). */
function spellGroups(t) {
    let group = null;
    const groups = {};
    for (const s of t.spells) {
        if (s.group) { group = groups[s.group] = []; continue; }
        group?.push(s);
    }
    return groups;
}

/** Her grave spells, from her own ring: choose the spell, then the thrall it goes through (with one thrall, that one). */
function graveFromHer(ctx, deck, token) {
    const spells = new Map();
    for (const t of ctx.activeThralls) {
        const groups = spellGroups(t);
        for (const [name, rose] of [["Recent", false], ["Grave spells", false], ["Sacrifice", true]]) for (const s of groups[name] ?? []) {
            const known = spells.get(s.key) ?? { s, recent: false, rose: false, by: new Map() };
            known.recent ||= name === "Recent"; known.rose ||= rose;
            known.by.set(t.id, { t, s });
            spells.set(s.key, known);
        }
    }
    const order = [...spells.values()];
    return [...order.filter(k => k.recent), ...order.filter(k => !k.recent)].map(({ s, recent, rose, by }) => {
        const through = [...by.values()].map(({ t, s: own }) => ({
            id: `cast-${s.key}-${t.id}`, label: t.name, img: t.img, cls: "el-spell", data: { actionKey: s.key, cost: own.cost },
            // Like the deck: out of range or out of Focus is a warning, only "disabled" blocks.
            dim: !!(own.far || own.short || own.disabled), disabled: !!own.disabled,
            why: [own.tip, own.far ? `Beyond ${own.range} ft: ${t.distToMaster} ft away` : ""].filter(Boolean).join(" · "),
            meta: t.hasMasterDist ? `${t.distToMaster} ft away` : "", desc: `${rose ? "Spend" : "Cast"} ${s.name} ${rose ? "on" : "through"} ${t.name}.${t.hpMax ? ` ${t.hp}/${t.hpMax} HP.` : ""}`,
            ...onTheMap(t.id, token), run: (e, btn) => ThrallCommandDeck.prototype._runAction.call(deck, e, t.id, btn)
        }));
        const meta = [s.cost ? `${s.cost} Focus` : "", s.range ? `${s.range} ft` : ""].filter(Boolean).join(" · ");
        const face = { id: `grave-${s.key}`, label: s.name, emblem: s.key, tone: rose ? "rose" : "lav", meta, group: rose ? "end" : "known" };
        if (through.length === 1) return { ...through[0], ...face, desc: `Through ${through[0].label}, your only thrall here.` };
        const near = through.filter(x => !x.dim).length;
        return { ...face, dim: !near, why: near ? "" : through.every(x => x.why === through[0].why) ? through[0].why : "No thrall is in reach for it", desc: `${recent ? "Used lately. " : ""}Choose which thrall. ${near} of ${through.length} can do it now.`, children: through };
    }).sort((a, b) => (a.group === "end") - (b.group === "end"));
}

// Nova's half. What she can do right now comes from novaLink.state (nova/foundry.mjs); the words live here.
const NOVA_ART = new URL("../../../assets/nova/", import.meta.url).href;
const NOVA_POWERS = [
    ["laser", "Space Laser", "100 × 15 ft", "Crush space into a black hole, then fire it: 12d6 force to everything in the beam. Basic Reflex DC 36."],
    ["heal", "Healing Bubble", "60 ft", "Heal two creatures for 6d8 + 15 each, or pick one twice to double it."],
    ["bind", "Astral Chains", "60 ft · 20 ft circle", "Bind everyone in the circle through their next turn. Escape DC 36."],
    ["passage", "Star Passage", "This map", "Send one or two willing characters to spots you choose."],
    ["unbind", "Release Chains", "", "Choose who she lets go."]
];
const novaFace = (kind, power, held) => ({ disabled: !!power.off, dim: !!(power.off || power.low), why: power.off || power.low, ...(kind === "unbind" ? { count: held || undefined } : {}) });

function novaItems(nova) {
    if (!nova) return [];
    const side = "nova";
    if (!nova.here) return [{ id: "nova-summon", side, big: true, label: "Summon Nova", orb: "nova", disabled: !!nova.why, why: nova.why, meta: "Celestial Axiom", desc: "Call her out of the stars. Choose a tile within 5 ft of Elouise.", run: () => nova.summon() }];
    return [
        ...NOVA_POWERS.map(([kind, label, meta, desc]) => ({
            id: `nova-${kind}`, side, label, orb: kind === "unbind" ? "release" : kind, acts: nova.powers[kind].cost, meta, desc,
            art: kind === "unbind" ? undefined : `${NOVA_ART}${kind}-card.webp`, ...novaFace(kind, nova.powers[kind], nova.held),
            run: () => novaLink.state(pinnedActor()?.id)?.use?.(kind)
        })),
        {
            id: "nova", side, label: "Nova", orb: "nova", desc: "Find her, open her sheet, or send her home.",
            children: [
                { id: "nova-find", label: "Find Nova", emblem: "centre", desc: "Select her and bring her into view.", run: () => nova.find() },
                { id: "nova-sheet", label: "Her sheet", emblem: "portfolio", desc: "Open Nova's character sheet.", run: () => nova.sheet() },
                nova.dismiss && { id: "nova-dismiss", label: "Dismiss Nova", emblem: "dismiss", tone: "rose", desc: "She returns to the stars and Elouise falls unconscious. It asks once more first.", disabled: !!nova.busy, why: nova.busy, run: () => nova.dismiss() }
            ].filter(Boolean)
        }
    ];
}

/** Nova's health and actions, under the wheel. */
function novaControl(nova) {
    if (!nova?.here) return null;
    const left = nova.left == null ? "Out of combat her actions aren't counted" : `${nova.left} of 3 actions left this turn`;
    return { id: "nova", label: "Nova", name: "Nova", hp: { value: nova.hp, max: nova.hpMax }, left: nova.left, words: `${nova.hp} of ${nova.hpMax} HP. ${left}${nova.busy ? `. ${nova.busy}` : ""}.` };
}

function thrallItems(ctx, t, deck, necro) {
    const tokenId = t.id;
    const run = (e, btn) => ThrallCommandDeck.prototype._runAction.call(deck, e, tokenId, btn);
    const action = (key, label, emblem, extra = {}) => ({ id: key, label, emblem, data: { actionKey: key }, run, ...extra });
    // What a Strike does now, from the choices under the wheel.
    let chosen = t.dmgOptions.find(d => d.pressed)?.key ?? "bludgeoning";
    let penalty = ctx.mapOptions.find(m => m.pressed);
    const chargeKey = t.isConglomerate ? "conglomerate-charge" : "charge";
    const attackTip = () => {
        const name = t.dmgOptions.find(d => d.key === chosen)?.name ?? chosen;
        return `${ctx.thrallDamage} ${name.split(" ")[0].toLowerCase()}${penalty?.value ? ` · attack ${penalty.label}` : ""}`;
    };
    const chargeTip = () => `Stride, then Strike · ${attackTip()}`;
    const attacks = () => ({ items: { strike: { tip: attackTip() }, ...(t.isTendril ? {} : { [chargeKey]: { tip: chargeTip() } }) } });
    const controls = [
        {
            id: "damage", label: "Damage",
            options: t.dmgOptions.map(d => ({
                id: d.key, text: d.label, label: d.name.split(" (")[0], tip: d.name.includes("(") ? d.name.slice(d.name.indexOf("(") + 1, -1) : "", color: d.color, pressed: d.pressed,
                run: () => {
                    deck.spiritStates[tokenId] = chosen = d.key;
                    deck._queueRender(0);
                    return attacks();
                }
            }))
        },
        mapControl(ctx, deck, () => { penalty = ctx.mapOptions.find(m => m.value === deck.currentMap); return attacks(); })
    ];

    const groups = spellGroups(t);
    const seed = (s, tone) => {
        const why = [s.tip, s.far ? `beyond ${s.range} ft (${t.distToMaster} ft from ${ctx.actorName})` : ""].filter(Boolean).join(" · ");
        return action(s.key, s.name, s.key, {
            id: `${s.recent ? "recent-" : ""}${s.key}`, tone, cls: "el-spell", cost: s.cost || 0, data: { actionKey: s.key, cost: s.cost },
            group: s.recent ? "recent" : "known", recent: !!s.recent,
            // Like the deck: out of range or out of Focus is a warning, only "disabled" blocks.
            dim: !!(s.far || s.short || s.disabled), disabled: !!s.disabled, why,
            tip: [s.cost ? `${s.cost} Focus` : "", s.range ? `${s.range} ft` : "", s.recent ? "used lately" : ""].filter(Boolean).join(" · ")
        });
    };
    const sacrifice = (groups["Sacrifice"] ?? []).map(s => seed(s, "rose"));
    // Spells used lately come first and are not listed a second time among the rest.
    const lately = (groups["Recent"] ?? []).filter(s => !sacrifice.some(x => x.data.actionKey === s.key));
    const grave = [...lately, ...(groups["Grave spells"] ?? []).filter(s => !lately.some(r => r.key === s.key))].map(s => seed(s, "lav"));

    const herToken = necro.getActiveTokens().find(k => k.document?.parent?.isView) ?? null;
    const items = [
        action("strike", "Strike", "strike", { tip: attackTip() }),
        t.isTendril
            ? { id: "charge", label: "Charge", emblem: "charge", disabled: true, why: "Stationary: a tendril can't Charge" }
            : action(chargeKey, "Charge", "charge", { tip: chargeTip() }),
        grave.length
            ? { id: "grave", label: "Grave spells", emblem: "grave", tone: "lav", tip: `${grave.length} known · Focus ${ctx.currentFP}/${ctx.maxFocus}`, children: grave }
            : { id: "grave", label: "Grave spells", emblem: "grave", tone: "lav", disabled: true, why: "No grave spells known" },
        sacrifice.length
            ? { id: "sacrifice", label: "Sacrifice", emblem: "sacrifice", tone: "rose", tip: "spend this thrall", children: sacrifice }
            : { id: "sacrifice", label: "Sacrifice", emblem: "sacrifice", tone: "rose", disabled: true, why: "No sacrifice known" },
        {
            id: "thrall", label: "This thrall", emblem: "thrall", tip: "view, centre, dismiss",
            children: [
                { id: "centre", label: "Select & centre", emblem: "centre", tip: "select it and pan the view to it", run: (e) => deck.selectThrall(tokenId, { add: e.shiftKey }) },
                t.hasFullBody
                    ? { id: "view", label: "View full art", emblem: "view", run: () => showFullBody(canvas.tokens?.get(tokenId)?.document) }
                    : { id: "view", label: "View full art", emblem: "view", disabled: true, why: "This thrall has no full-body art" },
                { id: "dismiss", label: "Dismiss", emblem: "dismiss", tone: "rose", kind: "hold", group: "end", tip: `release ${t.name}`, run: () => deck.dismissThrall(tokenId) }
            ]
        },
        { id: "hers", label: ctx.actorName, emblem: "focus", tip: "her own wheel", ...(herToken ? onTheMap(herToken.id) : {}), run: () => setTimeout(() => openWheelFor(necro, null), 0) }
    ];
    return { items, controls };
}

function necroItems(ctx, deck, necro, token, nova) {
    // These carry the deck's own button classes; bindHeaderSpellButtons gives them the deck's handlers.
    const tile = (cls, label, emblem, extra = {}) => ({ id: cls + (extra.data?.count ?? ""), label, emblem, cls, ...extra });
    const raiseOne = tile("spawn-btn", "Raise one", "raise-one", { data: { count: 1 }, side: "her", meta: ctx.raiseOne, desc: "Call one thrall. Alt+click to choose who." });
    const grave = graveFromHer(ctx, deck, token);
    const raise = [
        tile("spawn-btn", "Raise two", "raise-two", { data: { count: 2 }, tip: `${ctx.raiseTwo} · Alt+click: choose who` }),
        ctx.hasConglomerateOfLimbs && tile("conjure-conglom-btn", "Conglomerate of Limbs", "conglomerate"),
        // While the Graveyard walks, the deck turns this button into "dismiss it": that one is on the field.
        ctx.hasLivingGraveyard && !ctx.isGraveyardActive && tile("living-graveyard-btn", "Living Graveyard", "graveyard", { tip: "a walking grave" }),
        ctx.hasSkeletalLancers && tile("conjure-lancers-btn", "Skeletal Lancers", "lancers", { tip: "5 thralls" }),
        ctx.hasBloodyTendrils && tile("conjure-tendrils-btn", "Bloody Tendrils", "tendrils", { tip: `${ctx.tendrilCount} stationary` }),
        ctx.hasPerfectedThrall && tile("conjure-perfected-btn", "Perfected Thrall", "perfected", { tip: "endures sacrifice" }),
        ctx.hasInstantArmy && tile("instant-army-btn", "Instant Army", "army", ctx.instantArmyUsed ? { disabled: true, why: "Already used today" } : { tip: "once a day" }),
        ctx.hasDreadMosquitoStorm && !ctx.activeStormCount && tile("dms-btn", "Dread Mosquito Storm", "storm", { tip: "a dread swarm" }),
        ctx.canConjureNightmare && tile("conjure-nightmare-btn", "Recurring Nightmare", "nightmare", { tip: "it returns" })
    ].filter(Boolean);

    const abilities = ctx.abilities.map(a => tile(a.cls, a.label, ABILITY_EMBLEMS[a.cls] ?? "abilities", {
        tone: "lav", pressed: a.active || undefined, disabled: !!a.disabled,
        why: a.disabled ? a.tip.replace(`${a.label}: `, "") : "",
        tip: a.active ? "active: choose it again to end it" : a.disabled ? "" : a.tip.replace(`${a.label}: `, "").replace(a.label, ""),
        // Spirit Walk is hers, not a spell's: it switches here, and the wheel stays open.
        ...(a.cls === "spirit-walk-btn" ? { kind: "toggle", pressed: !!a.active, run: async () => {
            const on = (await toggleSpiritWalk(necro)) ?? isSpiritWalking(necro);
            return { items: { [a.cls]: { pressed: on, tip: on ? "active: choose it again to end it" : "pass through walls like a spirit" } } };
        } } : {})
    }));

    const thralls = ctx.activeThralls.map(t => ({
        id: `thrall-${t.id}`, label: t.name, img: t.img,
        tip: [t.hpMax ? `${t.hp}/${t.hpMax} HP` : "", t.hasMasterDist ? `${t.distToMaster} ft away` : "", "opens its wheel"].filter(Boolean).join(" · "),
        ...onTheMap(t.id, token),
        run: (e) => {
            const token = deck.selectThrall(t.id, { add: e.shiftKey });
            if (token) setTimeout(() => openWheelFor(necro, token), 0);
        }
    }));

    const end = (cls, label, emblem, extra = {}) => tile(cls, label, emblem, { tone: "rose", kind: "hold", ...extra });
    const field = [
        ctx.activeHordeCount && tile("sustain-horde-btn", "Move the Zombie Horde", "move", { group: "zones" }),
        ctx.activeHordeCount && end("dismiss-horde-btn", "End the Zombie Horde", "zombie-horde", { group: "zones" }),
        ctx.activeGoreCount && end("dismiss-gore-btn", "End the Gore Field", "blossoming-gore", { group: "zones" }),
        ctx.activeStormCount && end("dismiss-storm-btn", "End the Mosquito Storm", "storm", { group: "zones" }),
        ctx.isGraveyardActive && tile("graveyard-shed-btn", "Shed 5 corpses", "shed", { group: "zones", tip: "Living Graveyard" }),
        ctx.isGraveyardActive && {
            id: "dismiss-graveyard", label: "Dismiss the Living Graveyard", emblem: "graveyard", tone: "rose", kind: "hold", group: "zones",
            // The deck swaps its Living Graveyard tile for a "dismiss it" button; borrow that button and press it.
            run: () => {
                const holder = document.createElement("div");
                holder.innerHTML = `<button type="button" class="living-graveyard-btn"></button>`;
                bindLivingGraveyardButtons(deck, holder);
                holder.querySelector(".dismiss-graveyard-btn")?.click();
            }
        },
        ctx.canSustainNightmare && tile("sustain-nightmare-btn", "Resummon the Nightmare", "nightmare", { group: "zones", tip: "destroyed: call it back" }),
        ctx.canSustainNightmare && end("end-nightmare-btn", "Let the Nightmare fade", "dismiss", { group: "zones" }),
        { id: "release-all", label: "Release all thralls", emblem: "release", tone: "rose", kind: "hold", group: "all", run: () => deck.releaseAllThralls() },
        { id: "clear-all", label: "Clear all effects", emblem: "clear", tone: "rose", kind: "hold", group: "all", tip: "grave effects and hazards", run: () => deck.clearAllEffects() }
    ].filter(Boolean);

    // Focus flowers, as on the deck: choose one to spend down to it, or the last open one to close it.
    const pips = () => ({ value: game.actors.get(ctx.necroId)?.system?.resources?.focus?.value || 0, max: ctx.maxFocus });
    const controls = [
        ctx.maxFocus && { id: "focus", label: "Focus", name: "Focus Points", pips: pips(), run: async (i) => { await deck.clickFocus(i); return { controls: { focus: { pips: pips() } } }; } },
        mapControl(ctx, deck),
        novaControl(nova)
    ].filter(Boolean);

    const spiritTip = (on) => on ? "on: mist drifts round her" : "off";
    const spiritOn = isSpiritActor(necro);
    const spirit = {
        id: "spirit", label: "Spirit form", emblem: "spirit", tone: "lav", kind: "toggle", pressed: spiritOn, tip: spiritTip(spiritOn),
        run: async () => {
            const on = (await toggleSpiritForm(necro)) ?? isSpiritActor(necro);
            return { items: { spirit: { pressed: on, tip: spiritTip(on) } } };
        }
    };
    const mistTip = (mist) => mist === "pearl" ? "almost white; press for lilac" : "lilac; press for almost white";
    const mist = {
        id: "mist", label: "Mist colour", emblem: "spirit", kind: "toggle", tip: mistTip(mistOf(necro)),
        run: async () => {
            const now = (await switchMist(necro)) ?? mistOf(necro);
            return { items: { mist: { tip: mistTip(now) } } };
        }
    };
    const fadeTip = () => { const f = fadeOf(necro); return f.auto ? `on: ${f.now}% now; more as she is hurt` : `off: set to ${f.now}%`; };
    const fade = {
        id: "fade", label: "Fade with HP", emblem: "spirit", tone: "lav", kind: "toggle", pressed: fadeOf(necro).auto, tip: fadeTip(),
        run: async () => {
            await setFade({ auto: !fadeOf(necro).auto }, necro);
            return { items: { fade: { pressed: fadeOf(necro).auto, tip: fadeTip() } } };
        }
    };
    const tool = (which, label, emblem) => ({ id: which, label, emblem, run: () => deck.openTool(which) });
    const side = "her";
    const items = [
        raiseOne,
        { id: "raise", side, label: "Raise more", emblem: "raise", desc: `${raise.length} more ways to call the dead.`, children: raise },
        grave.length
            ? { id: "grave", side, label: "Grave spells", emblem: "grave", tone: "lav", meta: `Focus ${ctx.currentFP}/${ctx.maxFocus}`, desc: "Choose a spell, then which thrall it goes through.", children: grave }
            : { id: "grave", side, label: "Grave spells", emblem: "grave", tone: "lav", disabled: true, why: thralls.length ? "No grave spells known" : "Grave spells need a thrall: raise one first" },
        thralls.length
            ? { id: "thralls", side, label: "Thralls", emblem: "thralls", count: thralls.length, desc: "Choose one to Strike, Charge, cast or dismiss.", children: thralls }
            : { id: "thralls", side, label: "Thralls", emblem: "thralls", disabled: true, why: "No thralls on this scene yet: raise one first" },
        abilities.length
            ? { id: "abilities", side, label: "Abilities", emblem: "abilities", tone: "lav", desc: abilities.filter(a => a.pressed).map(a => `${a.label} is active.`).join(" ") || `${abilities.length} known.`, children: abilities }
            : { id: "abilities", side, label: "Abilities", emblem: "abilities", tone: "lav", disabled: true, why: "No abilities known yet" },
        { id: "field", side, label: "On the field", emblem: "field", tone: "rose", desc: ctx.hasField ? "Move or end your zones, or release everything." : "Nothing lingers. Release all thralls or clear effects.", children: field },
        ...novaItems(nova)
    ];
    const settings = { id: "tools", label: "Settings", emblem: "atelier", tip: "Spirit form and its mist, sounds, thrall portfolio, default look",
        children: [spirit, mist, fade, tool("spirit", "Spirit look and sounds", "spirit"), tool("settings", "Necromancer settings", "settings"), tool("portfolio", "Thrall portfolio", "portfolio"), tool("look", "Default thrall look", "look")] };
    return { items: nova ? items : items.map(({ side: _side, ...item }) => item), controls, settings, novaAway: nova ? !nova.here : false };
}

// ---- Open, follow, close ------------------------------------------------------

/** Where a token is on screen, following its movement animation. */
function screenPlace(token) {
    const c = { x: token.x + token.w / 2, y: token.y + token.h / 2 };
    const p = canvas.clientCoordinatesFromCanvas ? canvas.clientCoordinatesFromCanvas(c) : canvas.stage.worldTransform.apply(c);
    const box = canvas.app?.view?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    return { x: p.x + box.left, y: p.y + box.top, r: (token.w / 2) * (canvas.stage.scale.x || 1) };
}

// Where the pointer last was on screen: a wheel with no token to sit on opens there.
let lastPointer = null;
if (typeof window !== "undefined") window.addEventListener("pointermove", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });

function placeWheel() {
    const token = wheelTokenId ? canvas.tokens?.get(wheelTokenId) : null;
    if (!wheel?.isOpen) return;
    // No token of hers on this scene: the wheel opens at the pointer (or mid-screen), kept on screen.
    if (!token) return wheel.place(0, 0, 40, { detached: true, at: lastPointer });
    const { x, y, r } = screenPlace(token);
    // Other tokens in view, so the caption can keep off them.
    const avoid = (canvas.tokens?.placeables ?? []).filter(o => o !== token && o.visible).map(screenPlace);
    // A token off screen is not panned to: the wheel opens mid-screen with a thread running toward her.
    wheel.place(x, y, r, { avoid });
}

let rafPending = false;
function follow() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
        rafPending = false;
        placeWheel();
    });
}

function unhook() {
    for (const [name, id] of hookIds) Hooks.off(name, id);
    hookIds = [];
}

/** Nova moved on (her actions, her health, who she holds) while the wheel is open: say so on it. If she came or went, it opens anew. */
let novaTimer = 0;
function freshNova() {
    clearTimeout(novaTimer);
    novaTimer = setTimeout(() => {
        const necro = pinnedActor(), w = wheel;
        if (!w?.isOpen || !necro) return;
        const nova = novaLink.state(necro.id), had = w.items.some(i => i.id === "nova-laser");
        if (!!nova?.here !== had) { if (nova || had) openWheelFor(necro, null, { focus: false }); return; }
        if (!had) return;
        w.refresh({ items: Object.fromEntries(Object.entries(nova.powers).map(([k, p]) => [`nova-${k}`, novaFace(k, p, nova.held)])), controls: { nova: novaControl(nova) } });
    }, 80);
}

/** Close the wheel if it's open. */
export function closeRadialMenu() {
    unhook();
    const w = wheel;
    wheel = null;
    wheelTokenId = null;
    return w?.close() ?? Promise.resolve();
}

/**
 * Open the wheel for a necromancer: around one of her thralls if `thrallToken` is given and is hers,
 * else around her own token on this scene (or mid-screen if she has none here).
 */
async function openWheelFor(necro, thrallToken, { focus = true, held = null, atNova = false } = {}) {
    if (opening || !necro || !canvas.ready) return;
    opening = true;
    try {
        const deck = deckFor(necro.id);
        const ctx = await ThrallCommandDeck.prototype._prepareContext.call(deck, {});
        ctx.necroId = necro.id;

        const t = thrallToken ? ctx.activeThralls.find(a => a.id === thrallToken.id) : null;
        const nova = t ? null : novaLink.state(necro.id);
        const her = necro.getActiveTokens().find(k => k.document?.parent?.isView) ?? null;
        const onNova = !!(atNova && nova?.here && nova.token);
        const token = t ? thrallToken : onNova ? nova.token : her;
        let shown, title, subtitle, subject;
        if (t) {
            shown = thrallItems(ctx, t, deck, necro);
            title = t.name;
            subject = { img: t.img, hp: t.hp, hpMax: t.hpMax };
            subtitle = [
                // HP shows in the hub's ring
                t.hasMasterDist ? `${t.distToMaster} ft from ${ctx.actorName}` : "",
                t.isTendril ? `stationary · ${t.tendrilReachFt} ft reach` : "",
                t.nearbyEnemies ? `${t.nearbyEnemies} ${t.nearbyEnemies === 1 ? "enemy" : "enemies"} within 10 ft` : "",
                t.nearbyFriendlies ? `${t.nearbyFriendlies} ${t.nearbyFriendlies === 1 ? "ally" : "allies"} within 10 ft` : ""
            ].filter(Boolean).join(" · ");
        } else {
            shown = necroItems(ctx, deck, necro, token, nova);
            title = nova?.here ? `${ctx.actorName} & Nova` : ctx.actorName;
            const hp = necro.system?.attributes?.hp;
            subject = { img: token?.document?.texture?.src || necro.img, hp: hp?.value, hpMax: hp?.max };
            if (onNova) subject = { img: nova.img, hp: nova.hp, hpMax: nova.hpMax, nova: true };
            subtitle = [`Level ${ctx.actorLevel}`, ctx.fatalMethod, `thralls ${ctx.thrallDamage}`, token ? "" : "not on this scene"].filter(Boolean).join(" · ");
        }
        if (!canvas.ready) return;

        closeRadialMenu();       // from one wheel to another: the old one folds while the new one opens
        wheelTokenId = token?.id ?? null;
        const mine = wheel = new RadialWheel({
            title, subtitle, subject, ...shown, held: held && game.keyboard.downKeys.has(held.codes[0]) ? held : null, quiet: quiet(),
            hub: { label: "Command Hub", tip: "Open the full window", run: () => openDeck(necro.id) },
            // Her summons, abilities and zones keep the deck's own handlers.
            onLevelRender: (levelEl) => { if (!t) bindHeaderSpellButtons(deck, levelEl); },
            onClose: () => { if (wheel === mine) closeRadialMenu(); }
        }).mount(document.body, { focus });
        placeWheel();

        hookIds = [
            ["canvasPan", follow],
            ["refreshToken", (tok) => { if (tok.id === wheelTokenId) follow(); }],
            ["deleteToken", (doc) => { if (doc.id === wheelTokenId) closeRadialMenu(); }],
            ["updateToken", (doc, changes) => { if (doc.id === wheelTokenId && changes.hidden && !game.user.isGM) closeRadialMenu(); }],
            ["canvasTearDown", () => closeRadialMenu()],
            ...(t ? [] : [["updateToken", freshNova], ["updateActor", freshNova], ["updateCombat", freshNova], ["createItem", freshNova], ["deleteItem", freshNova]])
        ].map(([name, fn]) => [name, Hooks.on(name, fn)]);
    } catch (err) {
        console.error(`${MODULE_ID} | The command wheel failed to open:`, err);
        notifyForce("error", `The command wheel failed to open: ${err?.message ?? err}`);
    } finally {
        opening = false;
    }
}

/**
 * The wheel key. Only the pinned character's player gets a wheel; for other players the key does nothing,
 * quietly, and a GM is told who holds it. Pressed again, it closes the wheel, or moves it to another of her
 * tokens under the pointer. `context` is Foundry's key event: while that key stays down, letting it go takes
 * what is lit. Returns whether the key press was used.
 */
export function toggleRadialMenu(context = null) {
    const necro = pinnedActor();
    if (!necro || !isPinnedPlayer(game.user, necro)) {
        if (game.user.isGM) notifyForce("warn", `The command wheel isn't yours to open. Pinned now: ${describePin()}`);
        return false;
    }
    if (!canvas.ready) {
        notifyForce("warn", "The command wheel needs an open scene.");
        return false;
    }
    // One of her thralls under the pointer or selected: its wheel. Otherwise the key always means hers.
    const hers = (tok) => tok?.document?.getFlag(MODULE_ID, "masterId") === necro.id;
    const novaToken = novaLink.state(necro.id)?.token ?? null, isNova = (tok) => !!novaToken && tok?.id === novaToken.id;
    const hovered = canvas.tokens?.hover ?? null, herself = hovered?.actor?.id === necro.id;
    if (wheel?.isOpen && !wheel._busy && (!(hers(hovered) || herself || isNova(hovered)) || hovered.id === wheelTokenId)) { closeRadialMenu(); return true; }
    const thrall = hers(hovered) ? hovered : herself || isNova(hovered) ? null : (canvas.tokens?.controlled ?? []).find(hers) ?? null;
    const held = context?.key ? { codes: [context.key], at: lastPointer, plain: !context.hasModifier } : null;
    const atNova = !thrall && (isNova(hovered) || (!herself && (canvas.tokens?.controlled ?? []).some(isNova)));
    openWheelFor(necro, thrall, { held, atNova });
    return true;
}

/** Register the pin, the keybinding (call at init) and the hooks the wheel needs between openings. */
export function registerRadialMenu() {
    registerWheelPin();
    game.keybindings.register(MODULE_ID, "toggleRadialMenu", {
        name: "Command wheel",
        hint: "Opens or closes the command wheel around the pinned character's token (or around Nova or one of her thralls, if it is selected or under the pointer). Hold it, move the pointer toward a knot and let go to take that knot at once. Only the pinned character's player can use it (the GM, while no player has the character); the GM pins the character in the module settings. (Plain R is Foundry's ruler.)",
        editable: [{ key: "KeyR", modifiers: ["Shift"] }],
        onDown: (context) => toggleRadialMenu(context),
        restricted: false,
        precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
    });

    novaLink.steers = (actorId) => { const necro = pinnedActor(); return !!necro && necro.id === actorId && isPinnedPlayer(game.user, necro); };

    // A right-click on Elouise, Nova or a thrall shows Foundry's small buttons round the token: one of them opens the wheel.
    Hooks.on("renderTokenHUD", (hud, html) => {
        const necro = pinnedActor(), token = hud.object, root = html?.querySelector ? html : html?.[0];
        if (!necro || !token || !root || !isPinnedPlayer(game.user, necro)) return;
        const thrall = token.document?.getFlag(MODULE_ID, "masterId") === necro.id, atNova = novaLink.state(necro.id)?.token?.id === token.id;
        if (!thrall && !atNova && token.actor?.id !== necro.id) return;
        root.querySelector(".elouise-wheel-open")?.remove();
        const btn = document.createElement("button");
        btn.type = "button"; btn.className = "control-icon elouise-wheel-open"; btn.dataset.tooltip = "Command wheel (Shift+R)"; btn.setAttribute("aria-label", "Command wheel");
        btn.innerHTML = `<img src="${new URL("../../../assets/ui/radial/ring-both.webp", import.meta.url).href}" alt="">`;
        btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); hud.close?.(); closeRadialMenu(); openWheelFor(necro, thrall ? token : null, { atNova }); });
        (root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root).append(btn);
    });

    // The stand-in decks follow the deck's rules: the attack penalty resets on the necromancer's turn.
    const resetMap = (combat) => {
        const shadow = SHADOWS.get(combat.combatant?.actorId);
        if (shadow) shadow.currentMap = 0;
    };
    Hooks.on("combatTurn", resetMap);
    Hooks.on("combatRound", resetMap);

    // Hand the stand-in's choices to the deck when it opens, and take them back when it closes.
    Hooks.on("renderThrallCommandDeck", (deck, _el, _ctx, options) => {
        if (!options?.isFirstRender) return;
        const shadow = SHADOWS.get(deck.necroId);
        if (!shadow) return;
        const changed = Object.keys(shadow.spiritStates).length || (shadow.currentMap ?? 0) !== (deck.currentMap ?? 0);
        Object.assign(deck.spiritStates, shadow.spiritStates);
        if (shadow.currentMap !== undefined) deck.currentMap = shadow.currentMap;
        if (changed) deck._queueRender?.(0);
    });
    Hooks.on("closeThrallCommandDeck", (deck) => {
        if (!deck.necroId) return;
        const shadow = shadowFor(deck.necroId);
        Object.assign(shadow.spiritStates, deck.spiritStates);
        shadow.currentMap = deck.currentMap;
    });
}
