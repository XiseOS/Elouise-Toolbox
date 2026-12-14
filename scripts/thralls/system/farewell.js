// A thrall's farewell: once a spent one has gone to dust, what animated it draws together where the heart was, holds a
// breath, then shoots to the necromancer, who takes it in (her own mist gathers for a moment). A small billowing cloud
// with a gold mote at its heart, strung out by its own speed, and loose shreds falling behind: never a ribbon or a beam
// (the owner dislikes both).
// An option, off by default (the spirit panel), and for everyone at once; without it a spent thrall just turns to dust.
// summon-fx.js adds it to the turning-to-dust ending; it follows her if she moves meanwhile.

import { fxKit } from "./canvas-fx.js";
import { gatherMist, isSpiritActor, mistOf, spiritPuffs } from "./spirit-form.js";
import { playSpiritSound } from "./spirit-sound.js";

const MODULE = "elouise-toolbox";
export const FAREWELL_FLAG = "thrallFarewell";

/** Do this necromancer's spent thralls return to her? Kept on her, so everyone sees the same. Off unless switched on. */
export const farewellOn = (actor) => actor?.getFlag?.(MODULE, FAREWELL_FLAG) === true;

const TINTS = { lilac: [0xa48ae6, 0xcdbbf6, 0xb9a2f0], pearl: [0xd2c6ee, 0xfbf4ea, 0xe6dcf6] };

/**
 * Add the farewell to a running effect. `from` {x, y, size}: the thrall's heart; `master`: her place when it began,
 * with her TokenDocument as `token` (if known); `at`: seconds into the effect. Returns when it ends, in seconds.
 */
export function addFarewell(fx, from, master, at) {
    const { rand, pick, smooth, ADD, textures } = fxKit;
    const u = (canvas.grid?.size ?? 100) / 100, doc = master.token ?? null;
    const far = Math.hypot(master.x - from.x, master.y - from.y);
    const draw = .36, fly = Math.max(.36, Math.min(.68, .3 + far / (2200 * u)));   // seconds: drawing together, then the shot
    const tail = .10, all = draw + fly + tail;                         // the last of the cloud comes in that much later
    const wind = Math.min(.12, 13 * u / Math.max(far, 1));             // it leans back a little before it goes
    const tints = TINTS[mistOf(doc?.actor)], puffs = spiritPuffs(), tex = textures();
    const size = Math.min(1.5, Math.max(.8, from.size / (110 * u)));
    const bend = rand(.05, .11) * (Math.random() < .5 ? -1 : 1);       // a slight curve, never twice the same
    let goal = { x: master.x, y: master.y };
    const spot = (t) => {                                              // where the front is, t 0..1
        const dx = goal.x - from.x, dy = goal.y - from.y, s = 4 * t * (1 - t) * bend;
        return { x: from.x + dx * t - dy * s, y: from.y + dy * t + dx * s - 10 * u * Math.sin(Math.PI * t) };
    };
    /** How far along it is, `s` seconds after it began: back a little, then faster and faster, straight into her. */
    const along = (s) => {
        if (s <= draw) return -wind * smooth(s / draw);
        const t = Math.min(1, (s - draw) / fly);
        return -wind + (1 + wind) * Math.pow(t, 2.1);
    };
    const light = (texture, tint) => {
        const s = new PIXI.Sprite(texture);
        s.anchor.set(.5);
        s.tint = tint;
        s.blendMode = ADD();
        s.alpha = 0;
        fx.root.addChild(s);
        return s;
    };
    const halo = light(tex.glow, tints[1]), mote = light(tex.mote, 0xf2c873);
    // The cloud: a handful of puffs, each a little behind or beside the heart, turning and breathing at its own pace.
    const cloud = Array.from({ length: 9 }, (_, i) => {
        const s = new PIXI.Sprite(puffs ? pick(puffs) : tex.glow);
        s.anchor.set(.5);
        s.tint = tints[i % tints.length];
        s.alpha = 0;
        fx.root.addChildAt(s, fx.root.getChildIndex(halo));
        return { s, late: tail * (i / 8) ** 2.4, a: rand(0, 6.28), turn: rand(.5, 1.1) * (i % 2 ? -1 : 1), off: rand(7, 21) * u * size, w: rand(38, 64) * u * size / (s.texture.width || 64), peak: rand(.32, .48), spin: rand(-.5, .5), beat: rand(0, 6.28) };
    });
    let was = null, owed = 0, began = false, arrived = false, goldIn = .1;
    fx.steps.push((age, dt = 0) => {
        const s = age - at, t = (s - draw) / fly;                      // t: the shot itself, 0..1
        if (s <= 0) return;
        if (!began) { began = true; playSpiritSound("farewell"); }
        if (t >= 1 && !arrived) {
            arrived = true;
            halo.visible = mote.visible = false;
            if (doc && isSpiritActor(doc.actor) && gatherMist(doc.id)) playSpiritSound("gather");
        }
        if (s >= all) { for (const c of cloud) c.s.visible = false; return; }
        const live = doc && !doc.hidden && canvas.scene?.tokens?.get(doc.id) ? fxKit.locate(doc) : null;
        if (live) { const k = 1 - Math.exp(-dt * 16); goal = { x: goal.x + (live.x - goal.x) * k, y: goal.y + (live.y - goal.y) * k }; }
        const p = spot(along(s)), drawn = smooth(s / draw);
        const dx = goal.x - from.x, dy = goal.y - from.y, d = Math.hypot(dx, dy) || 1;
        const there = smooth(s / (draw * .7)) * (1 - smooth((t - .88) / .12));
        mote.position.set(p.x, p.y);
        halo.position.set(p.x, p.y);
        mote.scale.set((7 + 4 * drawn) * u * size / (tex.mote.width || 64));
        halo.scale.set((84 - 26 * drawn) * u * size / (tex.glow.width || 256));
        mote.alpha = .75 * there;
        halo.alpha = .17 * there;
        for (const c of cloud) {
            const own = s <= draw ? s : draw + Math.max(0, s - draw - c.late);   // most keep to the front, the last few string out behind
            const q = spot(along(own)), turn = c.a + age * c.turn, end = (own - draw) / fly;
            const wide = 2.3 - 1.55 * drawn, home = 1 - .6 * smooth((end - .7) / .3);   // in from all round; folded up as she takes it in
            c.s.position.set(q.x + Math.cos(turn) * c.off * wide * home, q.y + Math.sin(turn * 1.2) * c.off * .85 * wide * home);
            c.s.rotation = c.a + age * c.spin;
            c.s.scale.set(c.w * (1.15 - .25 * drawn) * (1 + .1 * Math.sin(age * 2.1 + c.beat)) * (.6 + .4 * home));
            c.s.alpha = c.peak * smooth(s / (draw * .8)) * (1 - smooth((end - .85) / .15));
        }
        if (t > 0 && t < 1) {                                          // shreds left hanging in its wake, drawn after it
            const step = was ? Math.hypot(p.x - was.x, p.y - was.y) : 0, every = Math.max(14 * u, far / 42);
            owed += step;
            for (; owed >= every; owed -= every) {
                const back = step ? Math.min(1, owed / step) : 0;      // evenly along the way, whatever the frame rate
                const x = p.x + (was.x - p.x) * back, y = p.y + (was.y - p.y) * back, pull = rand(40, 150) * u;
                fx.particle({
                    tex: puffs ? pick(puffs) : tex.glow, add: false, tint: pick(tints),
                    x: x + rand(-12, 12) * u * size, y: y + rand(-12, 12) * u * size, // strewn, so they never line up
                    vx: dx / d * pull + rand(-14, 14) * u, vy: dy / d * pull + rand(-16, 8) * u, drag: .2, vr: rand(-.4, .4),
                    size: rand(20, 44) * u * size, grow: [.9, 1.5], alpha: rand(.10, .24),
                    life: rand(.3, .6), fadeIn: .12, fadeOut: .7
                });
            }
            if ((goldIn -= dt) <= 0) {                                 // a hint of gold, now and then
                goldIn = rand(.07, .14);
                fx.particle({
                    tint: 0xf0d79a, x: p.x + rand(-9, 9) * u, y: p.y + rand(-9, 9) * u, vx: dx / d * 60 * u, vy: dy / d * 60 * u,
                    drag: .3, size: rand(3, 5.5) * u, alpha: rand(.4, .7), life: rand(.45, .8), fadeIn: .12, fadeOut: .6
                });
            }
        }
        was = p;
    });
    return at + all + .8;                                              // the last shreds need that long to go
}
