# Elouise Toolbox

A Foundry VTT module for our Pathfinder 2e game. Elouise can summon and command thralls, cast grave spells, summon her companion Nova and resolve saving throws and damage for area effects.

## Installation

Use Foundry VTT **14** with **Pathfinder 2e** and **socketlib**. Dicer 1.4 or newer is optional for custom dice themes.

1. In Foundry Setup, open **Add-on Modules → Install Module**.
2. Paste the following into **Manifest URL** and select **Install**.

   ```text
   https://github.com/XiseOS/Elouise-Toolbox/releases/latest/download/module.json
   ```

3. In the world, enable socketlib and Elouise Toolbox. Disable the standalone **AoE Easy Resolve**, **Necromancer Thrall Helper** and **Elouise’s Axiom · Nova** modules before enabling the toolbox. All three are built in.

For future versions, use **Update** in Foundry's Add-on Modules tab.

If you installed the original ZIP manually, it has no update URL. With Foundry stopped, back up the world and move the old `elouise-toolbox` folder outside `Data/modules`. Restart Foundry and install from the manifest above once. The module ID stays the same.

## Nova

Select Elouise and run the **Summon Nova** macro, or send `/nova-axiom` in chat. The GM's client creates the macro on first load. Hover over Nova for her powers. Her full guide is in [`scripts/nova/README.txt`](scripts/nova/README.txt).

If the world used the standalone **Elouise’s Axiom · Nova** module, turn it off and reload. The toolbox then takes over its macro, a Nova who is still summoned and any Astral Chains. While the standalone module is on, the toolbox's copy stays off.

## Migrating from the standalone modules

Back up the world first. The first time the active GM loads the toolbox with both standalone modules disabled, the toolbox moves their flags to `elouise-toolbox`, updates compendium links, paths, macro references and region scripts, and copies world settings. Each browser copies its own client settings. World compendiums and other users' individual settings are excluded from the migration.

## Publishing updates

Commit the updated module files to `main` and increase `version` in `module.json` in the same commit or as the last step. Use three numbers, such as `0.2.1`. GitHub Actions validates the module and publishes a release with the manifest and ZIP. The install link stays the same. The published manifest downloads the ZIP for that exact version.

To check a build locally, run `python3 tools/package.py` from the repository root. The two release files appear in `dist/`.
