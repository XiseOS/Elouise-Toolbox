import { ThrallCommandDeck } from "./ui/command-deck.js";
import { registerRadialMenu } from "./ui/radial-menu.js";
import { dedupeSceneThrallStrikes, syncTendrilReach } from "./spells/thrall-strike.js";
import { registerDicerSettings, setupDicerThemes } from "./system/dicer-themes.js";
import { registerNecroChatFx, registerStrikeArtSetting } from "./system/chat-fx.js";
import { setupTransientEffectHooks } from "./system/transient-effects.js";
import { resolveNecromancer, resolveNecromancerOrNotify, setupResolveHooks } from "./system/necro-resolve.js";
import { setupHooks, repairWorldThrallArt } from "./system/thrall-manager.js";
import { setupSocket } from "./system/socket.js";
import { checkBrowsePermissions } from "./system/permissions-notice.js";
import { sweepEmptyRegions } from "./system/region-sweep.js";
import { setupEffectColorHooks } from "./system/effect-colors.js";
import { notifyForce } from "./system/notify.js";
import { checkIcons } from "./system/icon-check.js";
import { setupCanvasFx, endAll as endCanvasFx } from "./system/canvas-fx.js";
import { registerHerSheet, setupHerSheet } from "./ui/her-sheet.js";
import { registerSmoothWalk, setupSmoothWalk } from "./system/smooth-walk.js";
import { warmPlacement } from "./spells/placement-look.js";
import { setupSummonFx } from "./system/summon-fx.js";
import { setupSpellFx } from "./system/spell-fx.js";
import { registerGhostFormSetting, setupGhostForms, syncGhostForms } from "./system/ghost-form.js";
import { registerSpiritSounds } from "./system/spirit-sound.js";
import { registerSpiritForm, setupSpiritForms, syncSpiritForms } from "./system/spirit-form.js";
import { registerSpiritWalk, setupSpiritWalk } from "./system/spirit-walk.js";
import { watchToll } from "../nova/toll.mjs";
import { setupSummonGlows, syncSummonGlows } from "./system/summon-aura.js";
import { setupNightmareField } from "./system/nightmare-field.js";

async function toggleCommandDeck() {
    try {
        const existing = foundry.applications.instances.get("thrall-command-deck");
        if (existing?.rendered) {
            // The same necromancer closes the deck; a different one that the selection points at swaps it.
            const { actor: selected, reason } = await resolveNecromancer({ prompt: false });
            if (selected && reason?.startsWith("controlled") && selected.id !== existing.necroId) {
                return existing.setNecromancer(selected.id);
            }
            return existing.close();
        }

        const actor = await resolveNecromancerOrNotify();
        if (!actor) return;

        if (existing) {
            existing.necroId = actor.id;
            existing.render({ force: true });
            existing.bringToFront?.();
        } else {
            new ThrallCommandDeck(actor.id).render(true);
        }
    } catch (e) {
        console.error("Necromancer Helper | Command Deck failed to open:", e);
        notifyForce("error", `The Command Deck failed to open: ${e?.message ?? e}`);
    }
}

Hooks.once("setup", function () {
    if (!setupSocket()) {
        console.error("Error: Unable to set up socketlib for Necromancer Thrall Helper.");
    }
});

Hooks.once("init", () => {
    console.log("Necromancer Thrall Helper | Initializing the dark arts...");
    registerStrikeArtSetting();
    registerDicerSettings();
    setupDicerThemes();

    game.keybindings.register("elouise-toolbox", "toggleCommandDeck", {
        name: "Toggle Thrall Command Deck",
        hint: "Opens or closes the Necromancer Thrall Command Deck.",
        editable: [],
        onDown: () => {
            toggleCommandDeck();
            return true;
        },
        restricted: false,
        precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
    });
    registerRadialMenu(); // the command wheel: Shift+R, for the pinned character's player only (ui/wheel-pin.js)

    game.settings.register("elouise-toolbox", "deckQuiet", {
        name: "Quiet Command Deck",
        hint: "Stops the Command Deck's drifting petals, swaying strings and other slow loops. Its moments (commands, spent Focus, thralls raised and released) become plain fades, and the canvas animations don't play. Your system's reduce-motion setting does the same.",
        scope: "client",
        config: true,
        type: Boolean,
        default: false,
        onChange: () => foundry.applications.instances.get("thrall-command-deck")?.render({ force: false })
    });

    // The Command Deck's thrall list: "fit" sizes the whole deck so everything shows without scrolling
    // (ui/deck-fit.js); "scroll" keeps the cards at full size in a list that scrolls. Per player.
    game.settings.register("elouise-toolbox", "deckThrallList", {
        name: "Command Deck thrall list",
        hint: "Fit everything: the deck resizes (tighter, wider, or a little smaller) so every thrall and button shows without scrolling. Scroll: thrall cards keep their full size and the thrall list scrolls; the rest of the deck still always fits. Also switched with the button beside \"her thralls\" in the deck.",
        scope: "user",
        config: true,
        type: String,
        choices: { fit: "Fit everything (no scrolling)", scroll: "Scroll the thrall list" },
        default: "fit",
        onChange: () => foundry.applications.instances.get("thrall-command-deck")?.render({ force: false })
    });

    // On-canvas moments (system/canvas-fx.js): thralls rising and released, sacrifices, Strikes landing, heals, zones.
    game.settings.register("elouise-toolbox", "canvasAnimations", {
        name: "Canvas animations",
        hint: "Slow, soft effects on the map when a thrall rises or is released, a thrall is sacrificed, a thrall's Strike hits, Song of the Soul heals, or a grave spell's zone appears. Only for you. Quiet Command Deck and your system's reduce-motion setting also turn them off.",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        onChange: (on) => { if (!on) endCanvasFx(); else { syncSpiritForms(); syncGhostForms(); syncSummonGlows(); } } // ghost forms and summon glows fade out by themselves when off
    });
    registerHerSheet(); // her own character sheet, for the pinned character's player only (ui/her-sheet.js)
    registerSmoothWalk(); // sight 30 times a second while a token walks (system/smooth-walk.js)
    registerSpiritForm(); // the keybinding for her lasting spirit form (system/spirit-form.js)
    registerSpiritWalk(); // walking through walls: a movement action walls don't stop, and its keybinding (system/spirit-walk.js)
    registerSpiritSounds(); // on or off, and the volume (system/spirit-sound.js)
    registerGhostFormSetting(); // which effects make a token ghostly (system/ghost-form.js)
    // A summon reduced to 0 HP is destroyed and leaves the board (turning to dust; system/necro-hooks.js updateActor).
    game.settings.register("elouise-toolbox", "summonsCrumbleAtZero", {
        name: "Summons are destroyed at 0 HP",
        hint: "When one of the necromancer's thralls or summons drops to 0 HP, its token is removed from the board and turns to dust. Off: it stays where it fell, for the GM to remove.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true
    });

    // Each summoning and Amalgamate has several ways of playing (system/summon-fx.js).
    game.settings.register("elouise-toolbox", "summonAnimationStyle", {
        name: "Summon animation style",
        hint: "Painted plays the painted film for each summoning and for Amalgamate. The two earlier styles are the drawn ones: Mixed picks one of several for each new summon (everyone sees the same one), Original always plays the first.",
        scope: "client",
        config: true,
        type: String,
        choices: { painted: "Painted", random: "Earlier: mixed (a different one each time)", classic: "Earlier: original only" },
        default: "painted"
    });

    game.settings.register("elouise-toolbox", "requireNecromancer", {
        name: "Require Necromancer Features",
        hint: "If disabled, any character can open the Command Deck regardless of their class, archetype, or items.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true
    });

    game.settings.register("elouise-toolbox", "followSelection", {
        name: "Command Deck Follows Selection",
        hint: "If enabled, an open Command Deck switches to another necromancer when you select that necromancer or one of their thralls (you must own them).",
        scope: "world",
        config: true,
        type: Boolean,
        default: false
    });

    game.settings.register("elouise-toolbox", "pairWildcardFiles", {
        name: "Pair Wildcard Art by Filename",
        hint: "If enabled, when a thrall's token art, portrait and ring subject are all wildcards, files that share the same text in place of the * are used together (thrall-03.webm with portrait-03.webp). If disabled, each image is picked at random on its own.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true
    });

    game.settings.register("elouise-toolbox", "replaceMissingArt", {
        name: "Replace missing thrall art with bundled art",
        hint: "If a thrall actor's images point at a token pack that isn't active, use the module's bundled art instead. The original paths are remembered and restored when the pack is active again.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true
    });

    game.settings.register("elouise-toolbox", "allowThrallVitality", {
        name: "Allow Vitality Thrall Strikes",
        hint: "If enabled, a necromancer with the spirit Grim Fascination (Thrall Enhancement) and Mastery of Life and Death can set thrall Strikes to deal vitality damage. Disable to hide the vitality option if your table does not allow this reading of the rules.",
        scope: "world",
        config: true,
        type: Boolean,
        default: true
    });

    game.settings.register("elouise-toolbox", "tendrilReach", {
        name: "Bloody Tendril Strikes Have Reach",
        hint: "Bloody Tendrils gives the tendril's Strike a reach of 10 feet, so its Strike gets the reach trait, which PF2e also uses for flanking. Disable to give tendrils a 5-foot Strike instead (house rule).",
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        onChange: () => syncTendrilReach()
    });

    game.settings.register("elouise-toolbox", "suppressBrowseWarning", {
        name: "Hide the file-browser permission notice",
        hint: "Stops the GM notice about necromancer players who lack the Use File Browser permission.",
        scope: "world",
        config: true,
        type: Boolean,
        default: false
    });

    game.settings.register("elouise-toolbox", "promptEndCombatCleanup", {
        name: "Prompt Cleanup After Combat",
        hint: "If enabled, asks you when an encounter ends if you want to dismiss your active thralls and/or grave effects.",
        scope: "client",
        config: true,
        type: Boolean,
        default: false
    });

    game.settings.register("elouise-toolbox", "notificationLevel", {
        name: "Notification Level",
        hint: "Which pop-up messages to show you. Placement instructions and permission problems always show. Suppressed messages are still written to the console.",
        scope: "client",
        config: true,
        type: String,
        choices: {
            all: "All",
            important: "Warnings & errors",
            errors: "Errors only",
            none: "Off"
        },
        default: "important"
    });
});

Hooks.once("ready", () => {
    console.log("Necromancer Thrall Helper | Binding hooks.");
    setupHooks();
    setupResolveHooks();
    setupTransientEffectHooks();
    registerNecroChatFx();
    try { setupSmoothWalk(); } catch (err) { console.error("Elouise Toolbox | Smoother token movement could not start:", err); }
    setupCanvasFx();
    setupSummonFx();
    setupSpellFx();
    if (game.user.isGM || game.user.character) warmPlacement(); // so the first Raise opens without a hitch
    setupSpiritForms(); // before the ghost forms: they leave a token in spirit form alone
    setupSpiritWalk(() => syncSpiritForms());
    watchToll(() => syncSpiritForms());
    setupGhostForms();
    setupSummonGlows(); // the Perfected Thrall's lasting gold glow (system/summon-aura.js)
    setupHerSheet().catch(err => console.error("Elouise Toolbox | Her character sheet could not start:", err));
    setupNightmareField(); // Recurring Nightmare: the gloom out to its range while she places it (system/nightmare-field.js)
    globalThis.NecroThrallHelper = globalThis.NecroThrallHelper || {};
    globalThis.NecroThrallHelper.checkIcons = checkIcons; // dev check: await NecroThrallHelper.checkIcons()
    setupEffectColorHooks();
    const dedupe = () => dedupeSceneThrallStrikes().catch(err => console.warn("Necromancer Thrall Helper | Strike dedupe failed:", err));
    Hooks.on("canvasReady", dedupe);
    if (canvas.ready) dedupe();
    repairWorldThrallArt().catch(err => console.warn("Necromancer Thrall Helper | Could not repair thrall art:", err));
    sweepEmptyRegions().catch(err => console.warn("Necromancer Thrall Helper | Region sweep failed:", err));
    checkBrowsePermissions().catch(err => console.warn("Necromancer Thrall Helper | Permission check failed:", err));
});

// The Command Hub has no button in the scene controls any more: it opens from the heart of the command wheel
// (ui/radial-menu.js), or from the "Toggle Thrall Command Deck" keybinding above if the user gives it a key.
