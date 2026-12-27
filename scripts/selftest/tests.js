// Elouise Toolbox self-test: the tests, in the order they run.
//
// Each test is { id, group, name, needsSandbox, timeout?, run(h) }. `h` is the Harness (harness.js): it answers
// dialogs by itself, so a test clicks a button and then calls h.drive() to carry the spell through.
// Tests that need the sandbox start with no thralls, full HP, full Focus and no targets.

import { MODULE_ID, TAG, sleep } from "./harness.js";
import { ThrallCommandDeck } from "../thralls/ui/command-deck.js";
import { NECRO_EFFECTS, getNecroEffect } from "../thralls/system/effect-catalog.js";
import { amalgamationSet } from "../thralls/system/summon-art.js";
import { fadeOf, gatherMist, setFade, isSpiritActor, spiritState, toggleSpiritForm } from "../thralls/system/spirit-form.js";
import { ghostState } from "../thralls/system/ghost-form.js";
import { SUMMONS_ONLY } from "../thralls/system/canvas-fx.js";

// Everything the deck can offer, by the name it looks for on the necromancer.
const SPELLS = [
    "Necrotic Bomb", "Bony Barrage", "Bone Spear", "Blossoming Gore", "Flesh Tsunami", "Zombie Horde",
    "Calcification", "Temporary Possession", "Deathly Scream", "Life Tap", "Blood Infusion", "Dead Weight",
    "Muscle Barrier", "Song of the Soul", "Bind Heroic Spirit", "Reanimate Foe", "Bone Burst", "Amalgamate",
    "Recurring Nightmare", "Skeletal Lancers", "Perfected Thrall", "Living Graveyard", "Dread Mosquito Storm",
    "Bloody Tendrils", "Conglomerate of Limbs", "Instant Army", "Body Shield"
];
const ABILITIES = ["Hallowed Earth", "Corrupted Ground", "Collateral Reinforcement", "Reclaim Power"];

const has = (actor, name) => {
    const n = name.toLowerCase(), slug = n.replace(/\s+/g, "-");
    return actor.items.some(i => ["spell", "feat", "action"].includes(i.type) && (i.name.toLowerCase().includes(n) || i.system?.slug?.includes(slug)));
};

async function ensureDeck(h) {
    const open = h.deck();
    if (open?.rendered && open.necroId === h.necro.id) return h.deckRoot();
    if (open?.rendered) await open.close();
    new ThrallCommandDeck(h.necro.id).render(true);
    return h.require(() => h.deckRoot(), "the Command Deck to open", { timeout: 10000 });
}

/** Counts that change when a spell does anything at all. */
function snapshot(h) {
    return JSON.stringify({
        tokens: h.scene.tokens.size, regions: h.scene.regions.size, drawings: h.scene.drawings.size,
        focus: h.necro.system?.resources?.focus?.value,
        hp: [...h.enemyTokens, h.allyToken].map(t => t.actor?.system.attributes.hp.value),
        fx: [h.necro, ...h.enemyTokens.map(t => t.actor), h.allyToken.actor].map(a => a?.items.filter(i => ["effect", "condition"].includes(i.type)).length),
        // Thralls too: with narration cards off, an ability that only buffs thralls posts nothing.
        thralls: h.thralls().map(t => `${t.actor?.items.size}/${t.width}`)
    });
}

function summarize(h, msgs) {
    for (const m of msgs) {
        const kind = m.flags?.pf2e?.context?.type ?? (m.flags?.[MODULE_ID]?.targets ? "save card" : "card");
        const text = (m.flavor || m.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 90);
        h.log(`  chat: ${kind} — ${text}`);
    }
}

/** Click a deck control, carry it through, resolve any save cards, and fail if nothing happened at all. */
async function runDeckControl(h, findButton, label, { drive = {}, damage = true, resolve = true } = {}) {
    await ensureDeck(h);
    const btn = await h.waitFor(() => findButton(h.deckRoot()), { timeout: 3000 });
    if (!btn) h.skip(`The deck shows no ${label} button for this necromancer.`);
    const before = snapshot(h);
    const t0 = Date.now();
    h.click(btn, `${label} button`);
    await h.drive(drive);
    const msgs = h.messagesSince(t0);
    summarize(h, msgs);
    if (resolve) {
        for (const card of msgs.filter(m => m.flags?.[MODULE_ID]?.targets)) {
            await h.step(`Resolve the "${card.flags[MODULE_ID].itemName ?? "save"}" card`, () => h.resolveSaveCard(card, { expectDamage: damage }));
        }
    }
    h.assert(msgs.length || snapshot(h) !== before, `Nothing happened after clicking ${label}: no chat card, nothing new on the map, no Focus spent.`);
    return { msgs, before };
}

// ------------------------------------------------------------------------------------------ setup

const setupTests = [
    {
        id: "env", group: "Setup", name: "Foundry, PF2e and required modules",
        async run(h) {
            const mod = game.modules.get(MODULE_ID);
            h.log(`Elouise Toolbox ${mod.version}, Foundry ${game.version}, ${game.system.id} ${game.system.version}`);
            h.assert(game.system.id === "pf2e", "The game system isn't PF2e.");
            h.assert(game.modules.get("socketlib")?.active, "socketlib isn't active: players' summons and deletions can't reach the GM.");
            for (const id of ["aoe-easy-resolve", "necromancer-thrall-helper", "nova-axiom"]) {
                h.check(!game.modules.get(id)?.active, `${id} is still active alongside Elouise Toolbox: everything would run twice.`);
            }
            h.assert(mod.api?.registerInterceptor && mod.api?.runInterceptors, "The module API (registerInterceptor / runInterceptors) is missing.");
            h.check(game.users.activeGM?.isSelf, "You aren't the active GM, so GM-side hooks run on another client.");
        }
    },
    {
        id: "settings", group: "Setup", name: "Every setting can be read",
        async run(h) {
            const keys = [...game.settings.settings.values()].filter(s => s.namespace === MODULE_ID);
            for (const s of keys) {
                try { game.settings.get(MODULE_ID, s.key); }
                catch (err) { h.warn(`Setting ${s.key} can't be read: ${err.message}`); }
            }
            h.log(`${keys.length} settings`);
        }
    },
    {
        id: "templates", group: "Setup", name: "Templates load and compile",
        async run(h) {
            const getTpl = foundry.applications.handlebars?.getTemplate ?? globalThis.getTemplate;
            for (const name of ["command-deck", "chat-card", "item-config", "portfolio-editor"]) {
                await h.step(name, () => getTpl(`modules/${MODULE_ID}/templates/${name}.hbs`));
            }
        }
    },
    {
        id: "packs", group: "Setup", name: "Compendium packs open",
        async run(h) {
            for (const id of [`${MODULE_ID}.necro-thralls`, `${MODULE_ID}.necro-effects`]) {
                await h.step(id, async () => {
                    const pack = game.packs.get(id);
                    h.assert(pack, `Pack ${id} isn't there.`);
                    const docs = await pack.getDocuments();
                    h.log(`  ${id}: ${docs.length} documents`);
                    h.assert(docs.length > 0, `Pack ${id} is empty.`);
                });
            }
            const thralls = await game.packs.get(`${MODULE_ID}.necro-thralls`).getIndex();
            h.assert(thralls.some(e => e.name === "Thrall"), "The thralls pack has no actor named Thrall.");
        }
    },
    {
        id: "effects", group: "Setup", name: "Every effect in the catalog builds",
        async run(h) {
            const ctx = { spellRank: 3, dice: 2, chargeDice: 2, isKamikaze: false, level: 5, value: 2, rank: 3, duration: { value: 1, unit: "rounds", expiry: "turn-start", sustained: false } };
            let ok = 0;
            for (const key of Object.keys(NECRO_EFFECTS)) {
                try {
                    const data = await getNecroEffect(key, {}, ctx);
                    if (!data?.name || !data?.type) h.warn(`${key}: built without a name or type.`);
                    else ok++;
                } catch (err) { h.warn(`${key}: ${err.message}`); }
            }
            h.log(`${ok} of ${Object.keys(NECRO_EFFECTS).length} built`);
        }
    },
    {
        id: "assets", group: "Setup", name: "Images the module ships are there",
        async run(h) {
            const files = [...Array.from({ length: 37 }, (_, i) => String(i + 1).padStart(2, "0")).flatMap(n => ["token", "portrait", "full"].map(k => `thralls/thrall-${k}-${n}.webp`)),
                ...["lancer", "nightmare", "graveyard", "tendril", "conglom", "amalgamation", "instrument"].flatMap(n => ["token", "portrait", "full"].map(k => `summons/${n}-${k}.webp`)),
                ...["01", "02", "03", "04", "05"].flatMap(n => ["token", "portrait", "full"].map(k => `summons/perfected-${k}-${n}.webp`)),
                ...["mm", "mf", "ff"].flatMap(n => ["token", "portrait", "full"].map(k => `amalgamations/amalgam-${k}-${n}.webp`)),
                ...["crest", "crossbar", "banner", "backdrop", "frame", "mist", "trail", "vine", "flower-open", "flower-bud", "bloom", "petal-1", "petal-2", "petal-3", "petal-4"].map(n => `deck/${n}.webp`)];
            for (const f of files) {
                const res = await fetch(`modules/${MODULE_ID}/assets/${f}`, { method: "HEAD" }).catch(() => null);
                if (!res?.ok) h.warn(`Missing: assets/${f}`);
            }
        }
    },
    {
        id: "amalgam-art", group: "Setup", name: "Amalgamate picks two men, a man and a woman, or two women",
        async run(h) {
            const tok = (set, sex) => ({ flags: { "elouise-toolbox": { bundledSet: set, ...(sex ? { sex } : {}) } }, texture: { src: `modules/${MODULE_ID}/assets/thralls/thrall-token-${set}.webp` } });
            const cases = [
                ["01 + 08", tok("01"), tok("08"), "mm"],
                ["07 + 01", tok("07"), tok("01"), "mf"],             // either order
                ["37 + 26", tok("37"), tok("26"), "ff"],
                ["02 + 05", tok("02"), tok("05"), "mm"],             // the same person twice
                ["flag wins", tok("01", "f"), tok("11"), "ff"],
                ["old token, no flag or set", { texture: { src: `modules/${MODULE_ID}/assets/thralls/thrall-token-33.webp` } }, tok("35"), "mf"],
                ["not bundled art", tok("08"), { texture: { src: "icons/svg/mystery-man.svg" } }, null]
            ];
            for (const [label, a, b, want] of cases) {
                const got = amalgamationSet(a, b);
                if ((got?.variant ?? null) !== want) h.warn(`${label}: got ${got?.variant ?? "default"}, wanted ${want ?? "default"}`);
            }
        }
    }
];

// ------------------------------------------------------------------------------------------ sandbox

const features = {
    id: "features", group: "Sandbox", name: "Give the copy every necromancer feature", needsSandbox: true, timeout: 90000,
    async run(h) {
        const missing = [...SPELLS, ...ABILITIES].filter(n => !has(h.necro, n));
        h.log(`The copy already had ${SPELLS.length + ABILITIES.length - missing.length} of ${SPELLS.length + ABILITIES.length}.`);
        if (!missing.length) return;
        const index = new Map();
        for (const pack of game.packs.filter(p => p.documentName === "Item" && p.metadata.packageName === "pf2e")) {
            for (const e of await pack.getIndex()) if (!index.has(e.name.toLowerCase())) index.set(e.name.toLowerCase(), { pack, id: e._id });
        }
        const add = [], stubbed = [];
        for (const name of missing) {
            const hit = index.get(name.toLowerCase());
            const doc = hit ? await hit.pack.getDocument(hit.id) : null;
            if (doc && ["spell", "feat", "action"].includes(doc.type)) { add.push(doc.toObject()); continue; }
            stubbed.push(name);
            add.push(ABILITIES.includes(name)
                ? { name, type: "action", img: "icons/svg/aura.svg", system: { actionType: { value: "action" }, actions: { value: 1 } } }
                : { name, type: "spell", img: "icons/svg/book.svg", system: { level: { value: 1 }, traits: { value: ["focus", "necromancer"] } } });
        }
        await h.necro.createEmbeddedDocuments("Item", add);
        h.log(`Added ${add.length - stubbed.length} from the PF2e compendium${stubbed.length ? `; made placeholders for: ${stubbed.join(", ")}` : ""}.`);
        const focus = await h.setFocus(3);
        h.check(focus >= 1, `The copy has no Focus Points to spend (focus ${focus}); spells that cost Focus will be refused.`);
    }
};

const deckTests = [
    {
        id: "deck-open", group: "Command Deck", name: "Opens for the necromancer", needsSandbox: true,
        async run(h) {
            const real = h.deck();
            if (real?.rendered && real.necroId !== h.necro.id) h.log("Your own Command Deck was open; the test closes it (open it again afterwards).");
            const root = await ensureDeck(h);
            for (const [sel, what] of [[".el-flower", "Focus flowers"], [".el-bead", "attack penalty beads"], [".el-roster", "thrall roster"], [".dismiss-all-btn", "Release all"], [".spawn-btn", "Raise tiles"]]) {
                h.check(root.querySelector(sel), `No ${what} (${sel}) on the deck.`);
            }
            const thrall = await h.spawnThrall();
            const card = h.card(thrall.id);
            h.assert(card.querySelector("[data-action-key='strike']"), "The thrall's card has no Strike button.");
            h.check(card.querySelector(".kill-btn"), "The thrall's card has no dismiss (hold) button.");
        }
    },
    {
        id: "deck-focus", group: "Command Deck", name: "Focus flowers spend and restore Focus", needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            await h.setFocus(2);
            await h.require(() => h.deckRoot()?.querySelectorAll(".el-flower.is-open").length === 2, "two open flowers");
            h.click(h.deckRoot().querySelector(".el-flower[data-index='2']"), "second Focus flower");
            await h.require(() => h.necro.system.resources.focus.value === 1, "Focus to drop to 1");
            h.click(h.deckRoot().querySelector(".el-flower[data-index='3']"), "third Focus flower");
            await h.require(() => h.necro.system.resources.focus.value === 3, "Focus to go up to 3");
        }
    },
    {
        id: "deck-beads", group: "Command Deck", name: "Attack penalty beads", needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            h.click(h.deckRoot().querySelector(".el-bead[data-value='-5']"), "−5 bead");
            await h.require(() => h.deck().currentMap === -5, "the deck's attack penalty to be −5");
            h.click(h.deckRoot().querySelector(".el-bead[data-value='0']"), "0 bead");
            await h.require(() => (h.deck().currentMap ?? 0) === 0, "the attack penalty back at 0");
        }
    },
    {
        id: "deck-quiet", group: "Command Deck", name: "Quiet setting redraws the deck", needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            await h.setSetting("deckQuiet", true);
            await h.require(() => h.deckRoot()?.classList.contains("quiet"), "the deck to go quiet");
            await game.settings.set(MODULE_ID, "deckQuiet", false);
            await h.require(() => !h.deckRoot()?.classList.contains("quiet"), "the deck to move again");
        }
    },
    ...[["effect-colors-btn", "Effect colours window"], ["edit-portfolio-btn", "Portfolio editor"], ["set-default-img-btn", "Default look window"]].map(([cls, name]) => ({
        id: `deck-${cls}`, group: "Command Deck", name: `${name} opens`, needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            const btn = h.deckRoot().querySelector(`.${cls}`);
            if (!btn) h.skip(`No ${cls} button (it can be hidden without file-browse permission).`);
            const before = new Set([...foundry.applications.instances.keys(), ...Object.keys(ui.windows)]);
            h.answer({ close: true });   // if it is a dialog, close it without saving
            h.click(btn, name);
            const win = await h.require(() => {
                const v2 = [...foundry.applications.instances.entries()].find(([k, a]) => !before.has(k) && a.rendered);
                const v1 = Object.entries(ui.windows).find(([k, a]) => !before.has(k) && a.rendered);
                return v2?.[1] ?? v1?.[1];
            }, `the ${name} to open`, { timeout: 6000 });
            h.log(`  opened "${win.title}"`);
            await sleep(300);
            if (win.rendered) await win.close();
        }
    }))
];

const abilityTests = [
    ["hallowed-btn", "Hallowed Earth"], ["corrupted-btn", "Corrupted Ground"], ["collateral-btn", "Collateral Reinforcement"],
    ["reclaim-btn", "Reclaim Power"], ["body-shield-btn", "Body Shield"]
].map(([cls, name]) => ({
    id: `ability-${cls}`, group: "Her abilities", name, needsSandbox: true,
    async run(h) {
        await ensureDeck(h);
        // Next to her (Body Shield needs a thrall within 5 feet) and selected (Reclaim Power uses the selected thralls).
        // If something already stands there, any free square touching her still works (5 feet).
        let cell = { x: 11, y: 10 };
        if (h.occupied().has(`${cell.x},${cell.y}`)) {
            const there = h.scene.tokens.find(t => { const c = h.cellOf(t); return c.x === cell.x && c.y === cell.y; });
            h.log(`  square 11,10 is taken${there ? ` by ${there.name}` : ""}; using another square next to her`);
            cell = h.freeCell({ near: h.layout.necro, min: 1, max: 1 });
            h.assert(cell, "No free square next to the necromancer for the thrall.");
        }
        const thrall = await h.spawnThrall(cell);
        h.target([h.enemyTokens[0]]);
        // Reclaim Power asks which thralls to destroy: tick the first one.
        if (cls === "reclaim-btn") h.answer({ title: /Reclaim/, fill: async (el) => { const cb = el.querySelector(".reclaim-checkbox"); if (cb) cb.checked = true; } });
        if (cls === "reclaim-btn") await h.waitFor(() => (thrall.object ?? canvas.tokens.get(thrall.id))?.control({ releaseOthers: true }) ?? false, { timeout: 2000 });
        await runDeckControl(h, root => root.querySelector(`.${cls}`), name, { damage: true });
        // Hallowed Earth and Corrupted Ground are toggles: click again to end them.
        if (/hallowed|corrupted/.test(cls)) {
            const btn = h.deckRoot()?.querySelector(`.${cls}`);
            if (btn) { h.click(btn, `${name} (to end it)`); await h.drive(); }
        }
    }
}));

// ------------------------------------------------------------------------------------------ summons

const summonTile = (cls, name, opts = {}) => ({
    id: `summon-${cls}`, group: "Raising", name, needsSandbox: true, timeout: opts.timeout ?? 90000,
    async run(h) {
        const before = h.thralls().length;
        await runDeckControl(h, root => root.querySelector(opts.selector ?? `.${cls}`), name, { drive: opts.drive ?? {}, damage: opts.damage ?? true });
        const after = h.thralls().length;
        h.log(`  her tokens on the map: ${before} -> ${after}; regions: ${h.scene.regions.size}`);
        if (opts.after) await opts.after(h);
    }
});

/** Click a "On the field" control if the deck shows it, and carry it through. */
async function fieldControl(h, cls, label, drive = {}) {
    await h.step(label, async () => {
        // Let the last step's map updates land first; a player can't click faster than that either.
        await h.settle({ quiet: 600, max: 5000 });
        const btn = await h.waitFor(() => h.deckRoot()?.querySelector(`.${cls}`), { timeout: 3000 });
        if (!btn) { h.warn(`The deck shows no ${label} control after the summon.`); return; }
        const t0 = Date.now();
        h.click(btn, label);
        await h.drive(drive);
        summarize(h, h.messagesSince(t0));
    });
}

const summonTests = [
    summonTile("spawn-btn", "Raise a thrall (Spawn 1, with Thrall Proliferation if she has it)", { selector: ".spawn-btn[data-count='1']",
        after: async (h) => h.assert(h.thralls().length >= 1, "No thrall was raised.") }),
    summonTile("conjure-perfected-btn", "Perfected Thrall"),
    summonTile("conjure-lancers-btn", "Skeletal Lancers"),
    // Its deck controls (Resummon, Let it fade) appear once the Nightmare has been destroyed.
    summonTile("conjure-nightmare-btn", "Recurring Nightmare", { after: async (h) => {
        const nm = h.scene.tokens.find(t => t.getFlag(MODULE_ID, "isRecurringNightmare"));
        h.assert(nm, "No Recurring Nightmare token on the map after the summon.");
        await nm.delete();
        await fieldControl(h, "end-nightmare-btn", "Let it fade");
    } }),
    summonTile("living-graveyard-btn", "Living Graveyard", { drive: { maxPlacements: 3 },
        after: async (h) => { await fieldControl(h, "graveyard-shed-btn", "Shed corpses", { maxPlacements: 2 }); await fieldControl(h, "dismiss-graveyard-btn", "Dismiss the graveyard"); } }),
    summonTile("conjure-conglom-btn", "Conglomerate of Limbs", { drive: { cells: [{ x: 12, y: 11 }], size: 3 },
        after: async (h) => {
            const conglom = h.thralls().find(t => /conglomerate/i.test(t.flags?.[MODULE_ID]?.baseName ?? t.name));
            if (!conglom) { h.warn("No Conglomerate token to test its charge with."); return; }
            await h.step("Conglomerate Charge", async () => {
                h.target([h.enemyTokens[1]]);
                const btn = await h.require(() => h.card(conglom.id)?.querySelector("[data-action-key='conglomerate-charge']"), "the Conglomerate Charge button");
                const t0 = Date.now();
                h.click(btn, "Conglomerate Charge");
                await h.drive();
                const msgs = h.messagesSince(t0);
                summarize(h, msgs);
                const grab = msgs.find(m => m.flags?.[MODULE_ID]?.itemName === "Conglomerate Grab");
                if (grab) {
                    const el = await h.messageElement(grab);
                    h.check(!el?.querySelector(".roll-damage-btn"), "The Conglomerate Grab card still shows Roll Damage.");
                    await h.resolveSaveCard(grab, { expectDamage: false });
                } else h.log("  no Grab card (the Strike missed, or no target was in reach)");
            });
        } }),
    summonTile("conjure-tendrils-btn", "Bloody Tendrils", { drive: { maxPlacements: 4 } }),
    summonTile("dms-btn", "Dread Mosquito Storm", { drive: { cells: [{ x: 15, y: 11 }] }, after: (h) => fieldControl(h, "dismiss-storm-btn", "Dismiss the storm") }),
    summonTile("instant-army-btn", "Instant Army (places 3, then stops)", { drive: { maxPlacements: 3 } })
];

// ------------------------------------------------------------------------------------------ thrall commands

async function strikeFlow(h, actionKey, label, { dmg = null, map = 0 } = {}) {
    await ensureDeck(h);
    const thrall = await h.spawnThrall();
    h.target([h.enemyTokens[0]]);
    if (map) { h.click(h.deckRoot().querySelector(`.el-bead[data-value='${map}']`), `${map} bead`); await h.require(() => h.deck().currentMap === map, "the attack penalty to change"); }
    if (dmg) {
        const b = h.card(thrall.id)?.querySelector(`[data-dmg='${dmg}']`);
        if (!b) h.skip(`No ${dmg} damage choice on the card.`);
        h.click(b, `${dmg} damage choice`);
    }
    const t0 = Date.now();
    h.click(h.card(thrall.id)?.querySelector(`[data-action-key='${actionKey}']`), `${label} button`);
    await h.drive();
    const attack = await h.require(() => h.messagesSince(t0).find(m => m.flags?.pf2e?.context?.type === "attack-roll" && m.speaker?.token === thrall.id), "the attack roll card", { timeout: 15000 });
    h.log(`  attack: ${attack.rolls?.[0]?.formula} = ${attack.rolls?.[0]?.total} (${attack.flags.pf2e.context.outcome ?? "?"})`);
    h.check((attack.flavor ?? "").includes("nth-fx"), "The attack card wasn't given the module's styling (nth-fx).");
    if (map) h.check(/-5|−5/.test(attack.rolls?.[0]?.formula ?? "") || (attack.flags.pf2e.modifiers ?? []).some(m => m.slug === "multiple-attack-penalty"), "The −5 attack penalty doesn't show in the roll.");

    await h.step("Roll the Strike's damage", async () => {
        const el = await h.messageElement(attack);
        const btn = el?.querySelector("button[data-action='strike-damage']") ?? el?.querySelector("button[data-action='strike-critical']");
        h.assert(btn, "The attack card has no Damage button.");
        const t1 = Date.now();
        btn.click();
        const dmgMsg = await h.require(() => h.messagesSince(t1).find(m => m.flags?.pf2e?.context?.type === "damage-roll"), "the damage roll", { timeout: 15000 });
        const type = dmgMsg.rolls?.[0]?.instances?.[0]?.type;
        h.log(`  damage: ${dmgMsg.rolls?.[0]?.formula} = ${dmgMsg.rolls?.[0]?.total} (${type})`);
        if (dmg) h.check(type === dmg, `Chose ${dmg} damage but the roll is ${type}.`);
    });
    await h.drive();
    if (map) { h.click(h.deckRoot().querySelector(".el-bead[data-value='0']"), "0 bead"); }
}

const commandTests = [
    { id: "cmd-strike", group: "Thrall commands", name: "Strike, then roll its damage", needsSandbox: true, run: (h) => strikeFlow(h, "strike", "Strike") },
    { id: "cmd-charge", group: "Thrall commands", name: "Charge, then roll its damage", needsSandbox: true, run: (h) => strikeFlow(h, "charge", "Charge") },
    { id: "cmd-dmgtype", group: "Thrall commands", name: "Strike with piercing chosen on the card", needsSandbox: true, run: (h) => strikeFlow(h, "strike", "Strike", { dmg: "piercing" }) },
    { id: "cmd-map", group: "Thrall commands", name: "Strike at −5", needsSandbox: true, run: (h) => strikeFlow(h, "strike", "Strike", { map: -5 }) }
];

// key, name, how to set it up
const ALLY = (h) => [h.allyToken];
const spellTests = [
    ["bony-barrage", "Bony Barrage"],
    ["bone-spear", "Bone Spear"],
    ["blossoming-gore", "Blossoming Gore", { after: (h) => fieldControl(h, "dismiss-gore-btn", "Dismiss the Gore Field") }],
    ["flesh-tsunami", "Flesh Tsunami"],
    ["zombie-horde", "Zombie Horde", { after: async (h) => { await fieldControl(h, "sustain-horde-btn", "Sustain/move the horde", { maxPlacements: 1 }); await fieldControl(h, "dismiss-horde-btn", "Dismiss the horde"); } }],
    ["calcification", "Calcification"],
    ["temporary-possession", "Temporary Possession"],
    ["deathly-scream", "Deathly Scream"],
    ["life-tap", "Life Tap"],
    ["blood-infusion", "Blood Infusion", { targets: ALLY }],
    ["dead-weight", "Dead Weight"],
    ["muscle-barrier", "Muscle Barrier", { targets: ALLY }],
    ["song-of-the-soul", "Song of the Soul", { targets: ALLY }],
    ["bind-heroic-spirit", "Bind Heroic Spirit"],
    ["reanimate-foe", "Reanimate Foe (on a dead enemy)", {
        setup: async (h) => { const c = h.enemyTokens[2]; await c.actor.update({ "system.attributes.hp.value": 0 }); return [c]; }
    }],
    ["bone-burst", "Bone Burst (sacrifice)"],
    ["amalgamate", "Amalgamate (sacrifice)", { extra: 1 }],
    ["consume-thrall", "Consume Thrall (at 0 Focus)", { focus: 0 }]
].map(([key, name, o = {}]) => ({
    id: `spell-${key}`, group: "Grave spells and sacrifices", name, needsSandbox: true, timeout: 90000,
    async run(h) {
        await ensureDeck(h);
        if (o.focus !== undefined) await h.setFocus(o.focus);
        const thrall = await h.spawnThrall();
        for (let i = 0; i < (o.extra ?? 0); i++) await h.spawnThrall(h.layout.thrall2);
        const targets = (await o.setup?.(h)) ?? o.targets?.(h) ?? [h.enemyTokens[0]];
        h.target(targets);
        await h.require(() => h.card(thrall.id)?.querySelector(`[data-action-key='${key}']`), `the ${name} button`, { timeout: 3000 }).catch(() => null);
        await runDeckControl(h, () => h.card(thrall.id)?.querySelector(`[data-action-key='${key}']`), name);
        if (o.after) await o.after(h);
    }
}));

// Necrotic Bomb resolves by itself: no template to place, no marker left on the map, one save card
// listing everyone within 10 feet of the thrall, posted as the necromancer.
const bombTest = {
    id: "spell-explode", group: "Grave spells and sacrifices", name: "Necrotic Bomb finds its own targets", needsSandbox: true, timeout: 90000,
    async run(h) {
        await ensureDeck(h);
        const thrall = await h.spawnThrall();
        const drawingsBefore = canvas.scene.drawings.size;
        const t0 = Date.now();
        await runDeckControl(h, () => h.card(thrall.id)?.querySelector("[data-action-key='explode']"), "Necrotic Bomb", { resolve: false });
        // The card comes a moment after the blast; wait for it rather than for the map to go quiet.
        const card = await h.waitFor(() => h.messagesSince(t0).find(m => m.flags?.[MODULE_ID]?.itemName === "Necrotic Bomb"), { timeout: 10000 });
        if (!card) {
            const note = h.messagesSince(t0).find(m => /Necrotic Bomb/.test(m.content ?? ""));
            h.fail(note ? `No save card: the Bomb said "${note.content.replace(/<[^>]+>/g, "").trim().slice(0, 120)}"` : "No Necrotic Bomb save card was posted.");
        }
        await h.step("Resolve the Necrotic Bomb card", () => h.resolveSaveCard(card));
        h.check(!canvas.scene.tokens.get(thrall.id), "The thrall is still on the map after detonating.");
        h.check(canvas.scene.drawings.size === drawingsBefore, "A drawing was left on the map (the old Bomb marker?).");
        h.check(card.speaker?.actor === h.necro.id, `The card is spoken by ${card.speaker?.alias ?? "no one"}, not the necromancer.`);
        const ids = Object.keys(card.flags[MODULE_ID].targets ?? {});
        h.log(`  caught: ${ids.map(id => canvas.scene.tokens.get(id)?.name ?? id).join(", ")}`);
        h.check(ids.includes(h.enemyTokens[0].id), "The enemy next to the thrall isn't on the card.");
        h.check(!ids.includes(h.necroToken.id), "The necromancer, 20 feet away, is on the card.");
    }
};

// ------------------------------------------------------------------------------------------ area spells (resolve part)

// The test spells sit in a spellcasting entry of their own, like a real spell; PF2e won't roll
// damage for a spell with no entry ("orphaned spell").
async function testCastingEntry(h) {
    const existing = h.necro.items.find(i => i.type === "spellcastingEntry" && i.name === `${TAG} Spells`);
    if (existing) return existing;
    const [entry] = await h.necro.createEmbeddedDocuments("Item", [{
        name: `${TAG} Spells`, type: "spellcastingEntry",
        system: { tradition: { value: "occult" }, prepared: { value: "innate" }, ability: { value: "int" }, proficiency: { value: 1 } }
    }]);
    return entry;
}

async function testSpell(h, { flags = null, name = "Test Burst" } = {}) {
    const entry = await testCastingEntry(h);
    const [spell] = await h.necro.createEmbeddedDocuments("Item", [{
        name: `${TAG} ${name}`, type: "spell", img: "icons/magic/fire/explosion-fireball-large-red-orange.webp",
        system: {
            location: { value: entry.id },
            level: { value: 3 }, traits: { value: ["fire"] },
            area: { type: "burst", value: 10 },
            defense: { save: { statistic: "reflex", basic: true } },
            damage: { "0": { formula: "4d6", type: "fire", kinds: ["damage"] } }
        },
        flags: flags ? { [MODULE_ID]: flags } : {}
    }]);
    return spell;
}

async function castOverEnemies(h, spell) {
    const t0 = Date.now();
    const msg = await spell.toMessage(null, { create: true });
    await h.regionOverEnemies({ origin: spell, messageId: msg?.id ?? null });
    const card = await h.require(() => h.messagesSince(t0).find(m => m.flags?.[MODULE_ID]?.targets), "the save card after the area is drawn", { timeout: 12000 });
    h.log(`  card: ${card.flags[MODULE_ID].itemName}, ${card.flags[MODULE_ID].saveType} DC ${card.flags[MODULE_ID].saveDC}`);
    h.check(card.flags[MODULE_ID].saveDC, "The card has no save DC.");
    return card;
}

const resolveTests = [
    {
        id: "aoe-reroll", group: "Area spells", name: "Right-click a rolled save: reroll without a Hero Point", needsSandbox: true,
        async run(h) {
            const spell = await testSpell(h, { name: "Reroll Burst", flags: { useOverride: true, saveDC: 20, saveType: "fortitude", isBasicSave: true } });
            const card = await castOverEnemies(h, spell);
            const flags = () => game.messages.get(card.id).flags[MODULE_ID];
            const el = async () => h.messageElement(game.messages.get(card.id));
            if (flags().pendingReview) { h.click((await el()).querySelector(".confirm-broadcast-btn"), "Show to players"); await h.require(() => !flags().pendingReview, "the broadcast"); }
            h.click((await el()).querySelector(".roll-all-npcs-btn"), "Roll NPCs");
            const id = h.enemyTokens[0].id;
            await h.require(() => flags().targets?.[id]?.hasRolled, "the saves", { timeout: 12000 });
            const before = flags().targets[id].rollTotal;
            const row = (await el()).querySelector(`.target-row[data-token-id='${id}']`);
            if (!row?.isConnected) h.skip("The card isn't in the chat log, so there is nothing to right-click.");
            row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 50, clientY: 50, button: 2 }));
            const item = await h.waitFor(() => [...document.querySelectorAll("#context-menu li, .context-menu li")].find(li => /use the new result/i.test(li.textContent)), { timeout: 3000 });
            h.assert(item, "The right-click menu has no 'Reroll save' entry for a rolled row.");
            h.click(item, "Reroll save (use the new result)");
            // The note comes after the card is updated, so seeing it means the card has the new roll.
            await h.require(() => h.current.events.some(e => e.kind === "notify.info" && /rerolls their fortitude save/i.test(e.text)), "the reroll", { timeout: 12000 });
            h.log(`  reroll: ${before} → ${flags().targets[id].rollTotal}`);
            h.check(!flags().targets[id].hasUsedHeroPoint, "The reroll was counted as a Hero Point.");
        }
    },
    {
        id: "aoe-undo", group: "Area spells", name: "Undo damage from the resolution summary", needsSandbox: true,
        async run(h) {
            const spell = await testSpell(h, { name: "Undo Burst" });
            const t0 = Date.now();
            const card = await castOverEnemies(h, spell);
            await h.resolveSaveCard(card);
            const summary = await h.require(() => h.messagesSince(t0).find(m => m.flags?.[MODULE_ID]?.isResolutionSummary), "the resolution summary", { timeout: 12000 });
            const undo = summary.flags[MODULE_ID].undo ?? {};
            const tokenId = Object.keys(undo).find(k => !undo[k].isHealing);
            if (!tokenId) h.skip("Nobody took damage, so there is nothing to undo.");
            const actor = canvas.tokens.get(tokenId).actor;
            const hpBefore = actor.hitPoints.value;
            const btn = (await h.messageElement(summary)).querySelector(`.aer-undo-damage-btn[data-token-id='${tokenId}']`);
            h.assert(btn, "The summary row has no Undo button.");
            h.click(btn, "Undo");
            await h.require(() => actor.hitPoints.value > hpBefore, "the HP to come back", { timeout: 8000 });
            h.log(`  ${actor.name}: ${hpBefore} → ${actor.hitPoints.value} HP`);
            await h.require(() => game.messages.get(summary.id).flags[MODULE_ID].undo[tokenId].isReverted, "the row to be marked undone");
            h.check(!game.messages.get(card.id).flags[MODULE_ID].targets[tokenId].hasApplied, "The save card still shows that target as applied.");
            h.check(!document.querySelector(`li.chat-message[data-message-id="${summary.id}"] button[data-action=revertDamage]`), "PF2e's own (non-working) Undo button is still on the summary.");
        }
    },
    {
        id: "aoe-native", group: "Area spells", name: "A plain PF2e spell's area makes a save card; roll, damage, apply", needsSandbox: true,
        async run(h) {
            const spell = await testSpell(h);
            const card = await castOverEnemies(h, spell);
            await h.resolveSaveCard(card);
        }
    },
    {
        id: "aoe-configured", group: "Area spells", name: "A spell set up in the AoE window (custom DC and damage)", needsSandbox: true,
        async run(h) {
            const spell = await testSpell(h, { name: "Configured Burst", flags: { useOverride: true, saveDC: 21, saveType: "fortitude", isBasicSave: true, useCustomDamage: true, baseDamage: "3d6", customDamageType: "cold" } });
            const card = await castOverEnemies(h, spell);
            h.check(card.flags[MODULE_ID].saveType === "fortitude" && Number(card.flags[MODULE_ID].saveDC) === 21, "The card didn't use the configured Fortitude DC 21.");
            await h.resolveSaveCard(card);
        }
    },
    {
        id: "aoe-card-buttons", group: "Area spells", name: "Save card controls: single save, step result, remove, add selected", needsSandbox: true,
        async run(h) {
            const spell = await testSpell(h, { name: "Button Burst", flags: { useOverride: true, saveDC: 20, saveType: "reflex", isBasicSave: true } });
            const card = await castOverEnemies(h, spell);
            const flags = () => game.messages.get(card.id).flags[MODULE_ID];
            const el = async () => h.messageElement(game.messages.get(card.id));
            if (flags().pendingReview) { h.click((await el()).querySelector(".confirm-broadcast-btn"), "Confirm & Broadcast"); await h.require(() => !flags().pendingReview, "the broadcast"); }
            const first = h.enemyTokens[0].id;
            await h.step("Roll one target's save", async () => {
                h.click((await el()).querySelector(`.roll-save-btn[data-token-id='${first}']`), "a target's Roll Save button");
                await h.require(() => flags().targets?.[first]?.hasRolled, "that save to be rolled", { timeout: 12000 });
            });
            await h.step("Step its result up (down from a Crit Success)", async () => {
                const before = flags().targets[first].degreeOfSuccess;
                const dir = before === "criticalSuccess" ? "down" : "up";
                const btn = (await el()).querySelector(`.step-dos-btn[data-token-id='${first}'][data-direction='${dir}']`);
                h.assert(btn, `No step-${dir} button on the rolled row (result: ${before}).`);
                h.click(btn, `step-${dir} button`);
                await h.require(() => flags().targets[first].degreeOfSuccess !== before, "the result to change", { timeout: 4000 });
                h.log(`  ${before} -> ${flags().targets[first].degreeOfSuccess}`);
            });
            await h.step("Remove a target", async () => {
                const n = Object.keys(flags().targets).length;
                h.click((await el()).querySelector(`.remove-target-btn[data-token-id='${h.enemyTokens[2].id}']`), "Remove Target button");
                await h.require(() => Object.keys(flags().targets).length === n - 1, "the target to be removed");
            });
            await h.step("Add the selected token", async () => {
                const n = Object.keys(flags().targets).length;
                // The creature just removed is the one token surely not on the card now.
                h.enemyTokens[2].object.control({ releaseOthers: true });
                h.click((await el()).querySelector(".add-targets-btn"), "Add Selected button");
                await h.require(() => Object.keys(flags().targets).length === n + 1, "the selected token to be added");
                canvas.tokens.releaseAll();
            });
        }
    },
    {
        id: "aoe-item-config", group: "Area spells", name: "The AoE button on a spell's sheet opens its settings", needsSandbox: true,
        async run(h) {
            const spell = await testSpell(h, { name: "Sheet Burst" });
            await spell.sheet.render(true);
            const sheet = await h.require(() => spell.sheet.rendered && spell.sheet, "the spell sheet to open");
            const el = sheet.element?.[0] ?? sheet.element;
            const btn = await h.waitFor(() => el?.querySelector(".aoe-config-header-btn, [data-action*='aoe' i], .header-control[aria-label='AoE']"), { timeout: 3000 });
            if (!btn) {
                await sheet.close();
                h.fail(`The spell sheet (${sheet.constructor.name}) has no AoE button: the module adds it through getItemSheetHeaderButtons, which only older (v1) sheets call.`);
            }
            h.log(`  sheet ${sheet.constructor.name}; button: ${btn.outerHTML.slice(0, 160)}`);
            const configWin = () => foundry.applications.instances.get(`aoe-config-${spell.id}`);
            btn.click();
            let win = await h.waitFor(() => configWin()?.rendered && configWin(), { timeout: 5000 });
            if (!win) {
                // Tell a dead button from a broken window: open it the way the button should.
                await game.modules.get(MODULE_ID).api.openItemConfig(spell);
                win = await h.waitFor(() => configWin()?.rendered && configWin(), { timeout: 5000 });
                await win?.close();
                await sheet.close();
                h.fail(win
                    ? "Clicking the AoE button did nothing, but the AoE window opens fine on its own: the button's click isn't reaching the module."
                    : "The AoE window doesn't open even when asked directly: the window itself fails to render.");
            }
            h.log(`  opened "${win.title}"`);
            await win.close();
            await sheet.close();
        }
    }
];

// ------------------------------------------------------------------------------------------ release, combat

const releaseTests = [
    {
        id: "rel-kill", group: "Releasing", name: "Hold ✕ on a card dismisses that thrall", needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            const thrall = await h.spawnThrall();
            await h.hold(h.card(thrall.id)?.querySelector(".kill-btn"), "dismiss button on the card");
            await h.require(() => !h.scene.tokens.get(thrall.id), "the thrall's token to be removed", { timeout: 6000 });
            await h.require(() => !h.card(thrall.id), "its card to leave the deck", { timeout: 4000 });
        }
    },
    {
        id: "rel-all", group: "Releasing", name: "Hold Release all", needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            await h.spawnThrall();
            await h.spawnThrall(h.layout.thrall2);
            await h.hold(h.deckRoot().querySelector(".dismiss-all-btn"), "Release all");
            await h.drive();
            await h.require(() => h.thralls().length === 0, "all her thralls to be gone", { timeout: 10000 });
        }
    },
    {
        id: "rel-zero-hp", group: "Releasing", name: "A thrall at 0 HP leaves the board by itself (and turns to dust)", needsSandbox: true,
        async run(h) {
            if (game.settings.get(MODULE_ID, "summonsCrumbleAtZero") === false) h.skip("\"Summons are destroyed at 0 HP\" is off in this world.");
            await ensureDeck(h);
            const thrall = await h.spawnThrall();
            await h.require(() => h.scene.tokens.get(thrall.id)?.actor, "the thrall's actor to be ready", { timeout: 4000 });
            await h.scene.tokens.get(thrall.id).actor.update({ "system.attributes.hp.value": 0 });
            await h.require(() => !h.scene.tokens.get(thrall.id), "the fallen thrall's token to be removed", { timeout: 6000 });
            await h.require(() => !h.card(thrall.id), "its card to leave the deck", { timeout: 4000 });
        }
    },
    {
        id: "rel-effects", group: "Releasing", name: "Hold Clear all effects", needsSandbox: true,
        async run(h) {
            await ensureDeck(h);
            await h.hold(h.deckRoot().querySelector(".dismiss-effects-btn"), "Clear all effects");
            await h.drive();
        }
    },
    {
        id: "combat", group: "Combat", name: "Start a fight, go two rounds, end it", needsSandbox: true, timeout: 60000,
        async run(h) {
            await ensureDeck(h);
            const thrall = await h.spawnThrall();
            await h.setSetting("promptEndCombatCleanup", true);
            const combat = await Combat.implementation.create({ scene: h.scene.id, active: true });
            const toks = [h.necroToken, h.enemyTokens[0], thrall];
            await combat.createEmbeddedDocuments("Combatant", toks.map(t => ({ tokenId: t.id, sceneId: h.scene.id, actorId: t.actorId })));
            await combat.startCombat();
            await h.settle();
            for (let i = 0; i < 2; i++) { await combat.nextRound(); await h.settle(); }
            h.log(`  round ${combat.round}`);
            await combat.delete();
            await h.drive();
        }
    }
];

// ------------------------------------------------------------------------------------------ ghost form

// Bind Heroic Spirit turns the caster's token ghostly until the effect ends (system/ghost-form.js).
const ghostFormTest = {
    id: "ghost-form", group: "Canvas animations", name: "Bind Heroic Spirit makes her token ghostly, and it clears when the effect ends", needsSandbox: true, timeout: 30000,
    async run(h) {
        if (!game.settings.get(MODULE_ID, "canvasAnimations")) h.skip("Canvas animations are off for this user.");
        if (SUMMONS_ONLY) h.skip("Only summon animations are on for now (SUMMONS_ONLY in canvas-fx.js).");
        const id = h.necroToken.id;
        const data = await getNecroEffect("bindHeroicSpirit", {}, { spellRank: 1, buffValue: 1 });
        const [effect] = await h.necro.createEmbeddedDocuments("Item", [data]);
        try {
            await h.require(() => ghostState(id)?.on, "the ghost form to start on her token", { timeout: 3000 });
            await h.require(() => ghostState(id)?.fade >= 1, "the ghost form to fade in", { timeout: 3000 });
            const mesh = h.necroToken.object?.mesh;
            h.log(`  mesh alpha ${mesh?.alpha?.toFixed(2)}, wisps ${ghostState(id)?.wisps}`);
            h.check(mesh && mesh.alpha < .85, `Her token isn't see-through (alpha ${mesh?.alpha}).`);
        } finally {
            await effect?.delete();
        }
        await h.require(() => !ghostState(id), "the ghost form to fade out and clean up", { timeout: 4000 });
        const mesh = h.necroToken.object?.mesh;
        await h.require(() => !mesh || mesh.alpha > .9 || h.necroToken.hidden, "her token's own opacity to come back", { timeout: 2000 });
    }
};

// The lasting spirit form (system/spirit-form.js): on, off, and her token handed back as it was.
const spiritFormTest = {
    id: "spirit-form", group: "Canvas animations", name: "Spirit form turns on and off, and gives her token back", needsSandbox: true, timeout: 30000,
    async run(h) {
        if (!game.settings.get(MODULE_ID, "canvasAnimations")) h.skip("Canvas animations are off for this user.");
        const id = h.necroToken.id, before = isSpiritActor(h.necro);
        try {
            if (!before) await toggleSpiritForm(h.necro);
            await h.require(() => spiritState(id)?.fade >= 1 && spiritState(id)?.drawn, "the spirit form to gather round her token", { timeout: 6000 });
            const fade = fadeOf(h.necro);
            try {
                await setFade({ auto: false, byHand: 60 }, h.necro);
                await h.require(() => Math.abs((spiritState(id)?.see ?? 1) - .4) < .03, "her to turn 60% see-through", { timeout: 6000 });
                h.check(gatherMist(id), "Her mist didn't take in a farewell.");
                await h.require(() => (spiritState(id)?.gather ?? 0) > .1, "her mist to gather", { timeout: 2000 });
            } finally {
                await setFade({ auto: fade.auto, byHand: fade.byHand }, h.necro);
            }
            await toggleSpiritForm(h.necro);
            await h.require(() => !spiritState(id), "the spirit form to thin away", { timeout: 4000 });
            const mesh = h.necroToken.object?.mesh;
            await h.require(() => !mesh || mesh.alpha > .9 || h.necroToken.hidden, "her token's own opacity to come back", { timeout: 2000 });
        } finally {
            if (isSpiritActor(h.necro) !== before) await toggleSpiritForm(h.necro);
        }
    }
};

export function buildTests() {
    return [
        ...setupTests,
        features,
        ...deckTests,
        ...abilityTests,
        ...commandTests,
        ...summonTests,
        bombTest,
        ...spellTests,
        ghostFormTest,
        spiritFormTest,
        ...resolveTests,
        ...releaseTests
    ];
}
