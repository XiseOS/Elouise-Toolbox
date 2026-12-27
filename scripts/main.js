// Elouise Toolbox entry point.
//
// The module has three parts, loaded in this order:
//   resolve/  saves and damage for area spells (formerly AoE Easy Resolve). Sets up the module API at "setup".
//   thralls/  the necromancer's thralls, grave spells and Command Deck (formerly Necromancer Thrall Helper).
//             Registers its interceptors with the resolve part's API at "ready".
//   nova/     Nova, her summoned companion: her powers, Star Passage and the teleport animation (formerly the
//             "nova-axiom" module). nova/adopt.mjs takes over what that module left in the world.
// All keep their data under the one flag scope "elouise-toolbox"; scripts/shared/flag-scope.js says
// which keys belong to which part. migrate.js moves data left by the two old modules.

import "./resolve/main.js";
import "./thralls/main.js";
import "./nova/foundry.mjs";
import { migrateOldModuleData, migrateClientSettings } from "./migrate.js";
import { registerSelfTest } from "./selftest/app.js";
import { registerFpsTest } from "./selftest/fps.js";
import { registerToolboxSettings } from "./thralls/ui/toolbox-settings.js";

const MODULE_ID = "elouise-toolbox";
const OLD_MODULES = { "aoe-easy-resolve": "AoE Easy Resolve", "necromancer-thrall-helper": "Necromancer Thrall Helper", "nova-axiom": "Elouise’s Axiom · Nova" };

Hooks.once("init", () => {
    migrateClientSettings();
    registerSelfTest();
    registerFpsTest();
    registerToolboxSettings(); // all of the module's settings in one window; Configure Settings keeps one button
    game.settings.register(MODULE_ID, "migratedFromOldModules", {
        scope: "world", config: false, type: Number, default: 0
    });
});

Hooks.once("ready", async () => {
    // Both old modules hook the same events; running either alongside this one would do everything twice.
    const stillOn = Object.entries(OLD_MODULES).filter(([id]) => game.modules.get(id)?.active).map(([, name]) => name);
    if (stillOn.length) {
        ui.notifications.error(`Elouise Toolbox already contains ${stillOn.join(" and ")}. Turn ${stillOn.length > 1 ? "them" : "it"} off in Manage Modules, then reload.`, { permanent: true });
    }

    // Wait until both are off: while either runs it keeps writing under its own id.
    if (game.users.activeGM?.isSelf && !stillOn.length) {
        try {
            await migrateOldModuleData();
        } catch (err) {
            console.error(`${MODULE_ID} | Moving data from the old modules failed:`, err);
            ui.notifications.error("Elouise Toolbox could not move all data from the old modules. The console has the details.", { permanent: true });
        }
    }
});
