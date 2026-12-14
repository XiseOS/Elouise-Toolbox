// Soft sounds for the spirit side of things: a thrall rising, a thrall's farewell going to her, the mist taking it in,
// and her spirit form gathering or thinning away. Each player hears their own copy, with the picture it belongs to, so
// nothing is heard that isn't seen, and nothing plays with "Canvas animations" off, "Quiet" on or reduced motion.
// Per player: on or off, and how loud. The files are the module's own (tools/make_spirit_sounds.py).

import { fxEnabled } from "./canvas-fx.js";

const MODULE = "elouise-toolbox";
export const SOUND_SETTING = "spiritSounds", VOLUME_SETTING = "spiritSoundVolume";
const TAKES = 3; // of each sound, so the same one isn't heard twice running
const GAP = { rise: 350, climb: 900, farewell: 350, gather: 900, form: 500, fade: 500 }; // ms; a batch of thralls sounds once or twice, not ten times

const last = {};

/** Play one of: rise, climb (the Conglomerate, made to its film), farewell, gather, form, fade. `sample`: the panel's "hear it", which ignores the switch. */
export function playSpiritSound(kind, { sample = false } = {}) {
    try {
        if (!(kind in GAP)) return false;
        if (!sample && (!fxEnabled() || !game.settings.get(MODULE, SOUND_SETTING))) return false;
        const volume = Number(game.settings.get(MODULE, VOLUME_SETTING));
        if (!(volume > 0) || game.audio?.locked) return false; // locked: the browser would save it up and play it late
        const now = performance.now(), was = last[kind];
        if (!sample && was && now - was.at < GAP[kind]) return false;
        const take = was ? (was.take + 1 + Math.floor(Math.random() * (TAKES - 1))) % TAKES : Math.floor(Math.random() * TAKES);
        last[kind] = { at: now, take };
        const src = `modules/${MODULE}/assets/sounds/spirit/${kind}-${take + 1}.webm`;
        const played = foundry.audio.AudioHelper.play({ src, volume: Math.min(1, volume), autoplay: true, loop: false, channel: "interface" }, false);
        Promise.resolve(played).catch(err => console.warn(`${MODULE} | Sound didn't play:`, err));
        return true;
    } catch (err) {
        console.warn(`${MODULE} | Sound didn't play:`, err);
        return false;
    }
}

export function registerSpiritSounds() {
    game.settings.register(MODULE, SOUND_SETTING, {
        name: "Spirit sounds",
        hint: "Soft sounds when a thrall rises or is spent, and when the spirit form gathers or thins away. Only for you. They belong to the canvas animations, so they are silent when those are off.",
        scope: "client", config: true, type: Boolean, default: true
    });
    game.settings.register(MODULE, VOLUME_SETTING, {
        name: "Spirit sounds: volume",
        hint: "How loud they are, on top of Foundry's own Interface volume.",
        scope: "client", config: true, type: Number, range: { min: 0, max: 1, step: .05 }, default: .5
    });
}
