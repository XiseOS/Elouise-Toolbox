// Spirit form: the lasting look of a character who is a spirit (Elouise). Soft mist lies close round her token and
// drifts through its art: her colours go a little towards pale moonlight where it passes, her edge glows, her lower
// part thins into it and gathers again. The mist is computed, not a picture: it billows unevenly and never repeats.
// When she moves, nothing leans or swings; she leaves a faint breath of mist behind that fades. Until switched off.
//
// On or off is a flag on the actor ("spiritForm"), so it holds through reloads and scene changes and everyone
// sees the same. With no flag yet it is on for the pinned character (ui/wheel-pin.js) and off for everyone else.
// Switches: the deck's header, the wheel's Settings, and the "Toggle spirit form" keybinding.
// The mist comes in two colours, lilac (the default) or pearl, almost white: the actor flag "spiritMist", switched
// in the spirit panel (right-click the deck's button) or in the wheel's Settings.
// How see-through she is: by hand (flag "spiritFade", percent) or by itself from her HP ("spiritFadeAuto", the
// default: whole at full HP, 75% see-through at 0). The mist, her trail and the motes fade
// with her, a little less, so a faint trace is always left to find her by.
// The mist answers the game: it gathers when a spent thrall's farewell reaches her (farewell.js), stands thicker
// and stirs a little in combat, and grows thin below 60% HP. All of it eased; nothing flashes.
//
// The art is never bent or resized: the token itself goes faint and the "skin", a copy of its art in exactly the
// same place, is drawn over it with the light and the thinning (so the token still stands there, dimly, beneath).
// Like ghost-form.js, the drawing sits in the canvas's primary group at the token's elevation (fog hides it with
// the token) and takes no pointer events. Off with "Canvas animations" off; a still picture with "Quiet" or reduced motion. It doesn't follow SUMMONS_ONLY
// (canvas-fx.js): the owner asked for this one by name. While it shows, ghost-form.js leaves that token alone.

import { fxKit, switchNow } from "./canvas-fx.js";
import { layer, primaryGroup, tokenObject, still, syncGhostActor, releaseGhost } from "./ghost-form.js";
import { pinnedActor } from "../ui/wheel-pin.js";
import { notify } from "./notify.js";
import { playSpiritSound } from "./spirit-sound.js";
import { isSpiritWalking } from "./spirit-walk.js";
import { comesAlong } from "../../nova/carry.mjs";
import { axiomParalysis } from "../../nova/toll.mjs";

const MODULE = "elouise-toolbox";
export const SPIRIT_FLAG = "spiritForm", MIST_FLAG = "spiritMist", FADE_FLAG = "spiritFade", AUTO_FLAG = "spiritFadeAuto";
export const FADE_MAX = 90;             // percent: the most the slider makes her see-through
const HURT_FADE = 75;                  // percent see-through at 0 HP, when it follows her HP

const IN = 1.8, OUT = 1.4;             // seconds to gather and to thin away
const MIST_LEFT = .12;                 // the share of the mist that her transparency never takes
const ALPHA = .26;                     // the token's own opacity beneath its ghostly skin
const WALK_THIN = .12, WALK_PALE = .05;  // Spirit Walk (spirit-walk.js): how much more see-through her body, how much paler the mist
const TOLL = .38, TOLL_LEAST = .15;      // Paralyzed by the Axiom: the share of her that is left, and what always stays to be seen
const LIFT = 1.5, BOB = 3, PERIOD = 4.6; // px at a 100 px grid
const TAU = Math.PI * 2;
// The quad, in halves of the token's width: the mist fades out well inside it.
const X0 = -1.9, X1 = 1.9, Y0 = -1.9, Y1 = 1.9, MASK = 1.7;

/* ---------------------------------------------------------------- on or off */

/** Is this actor in spirit form? Its own flag, else on for the pinned character only. */
export function isSpiritActor(actor) {
    if (!actor) return false;
    const own = actor.getFlag?.(MODULE, SPIRIT_FLAG);
    if (typeof own === "boolean") return own;
    try { return pinnedActor()?.id === actor.id; } catch { return false; }
}

/** Switch an actor's spirit form. Returns the new state, or null if it couldn't be changed. */
export async function toggleSpiritForm(actor = pinnedActor()) {
    if (!actor) { notify("warn", "No character is pinned as the necromancer."); return null; }
    if (!actor.isOwner) { notify("warn", `You don't control ${actor.name}.`); return null; }
    const on = !isSpiritActor(actor);
    await actor.setFlag(MODULE, SPIRIT_FLAG, on);
    if (on && !allowed()) notify("info", "Spirit form is on, but \"Canvas animations\" is off in your settings, so you won't see it.");
    return on;
}

/** The colour of an actor's mist: "lilac" or "pearl". */
export const mistOf = (actor) => actor?.getFlag?.(MODULE, MIST_FLAG) === "pearl" ? "pearl" : "lilac";

/** Switch an actor's mist to the other colour. Returns the new one, or null if it couldn't be changed. */
export async function switchMist(actor = pinnedActor()) {
    if (!actor) { notify("warn", "No character is pinned as the necromancer."); return null; }
    if (!actor.isOwner) { notify("warn", `You don't control ${actor.name}.`); return null; }
    const mist = mistOf(actor) === "pearl" ? "lilac" : "pearl";
    await actor.setFlag(MODULE, MIST_FLAG, mist);
    return mist;
}

/** Her HP, 0..1 (1 when the actor has none). */
export function hpShare(actor) {
    const hp = actor?.system?.attributes?.hp, max = Number(hp?.max);
    if (!(max > 0)) return 1;
    return Math.max(0, Math.min(1, (Number(hp.value) || 0) / max));
}

/** How see-through an actor's spirit form is, in percent: { auto, byHand, now }. */
export function fadeOf(actor) {
    const auto = actor?.getFlag?.(MODULE, AUTO_FLAG) !== false;
    const byHand = Math.max(0, Math.min(FADE_MAX, Number(actor?.getFlag?.(MODULE, FADE_FLAG)) || 0));
    return { auto, byHand, now: auto ? Math.round((1 - hpShare(actor)) * HURT_FADE) : byHand };
}

/** Set it: { auto } and/or { byHand }. Returns the new state, or null if it couldn't be changed. */
export async function setFade({ auto, byHand } = {}, actor = pinnedActor()) {
    if (!actor) { notify("warn", "No character is pinned as the necromancer."); return null; }
    if (!actor.isOwner) { notify("warn", `You don't control ${actor.name}.`); return null; }
    const flags = {};
    if (typeof auto === "boolean") flags[AUTO_FLAG] = auto;
    if (Number.isFinite(byHand)) flags[FADE_FLAG] = Math.max(0, Math.min(FADE_MAX, Math.round(byHand)));
    await actor.update({ flags: { [MODULE]: flags } });
    return fadeOf(actor);
}

/** actorId → percent, while the slider is being dragged: shown here only, before it is saved. Null: done. */
const trying = new Map();
export function tryFade(actor, percent) {
    if (!actor) return;
    if (percent === null) trying.delete(actor.id); else trying.set(actor.id, percent);
}

function allowed() {
    try { return game.settings.get(MODULE, "canvasAnimations") !== false; } catch { return false; }
}
/** The same, asked on every frame. */
const allowedNow = () => { try { return switchNow("canvasAnimations") !== false; } catch { return false; } };
let suspended = false;
const wanted = (doc) => !suspended && allowed() && (isSpiritActor(doc?.actor) || isSpiritWalking(doc?.actor) || !!axiomParalysis(doc?.actor)); // Spirit Walk and the Axiom's paralysis show it even when switched off

/** Does this token show the spirit form on this screen? (ghost-form.js then stays off it.) */
export const isSpiritToken = (doc) => wanted(doc) || spirits.has(doc?.id);

/* ---------------------------------------------------------------- art */

let art = null, loading = null;
// When a scene is loaded Foundry throws away pictures that were loaded more than a quarter of an hour ago, this one too:
// then it is there still, but empty, and has to be loaded again.
const artReady = () => { const b = art?.puffs[0].baseTexture; return !!b && !b.destroyed; };
function loadArt() {
    if (artReady()) return;
    loading ??= foundry.canvas.loadTexture(`modules/${MODULE}/assets/fx/spirit/puffs.webp`).then(sheet => {
        if (!sheet) throw new Error("art missing");
        const w = sheet.width / 2, h = sheet.height / 2;
        art = { puffs: [0, 1, 2, 3].map(i => new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle((i % 2) * w, (i >> 1) * h, w, h))) };
    }).catch(err => console.warn(`${MODULE} | Spirit form art didn't load:`, err)).finally(() => { if (artReady()) loading = null; });
}

/** The four puffs of mist, for the farewell (farewell.js); null until they have loaded. */
export function spiritPuffs() { loadArt(); return artReady() ? art.puffs : null; }

/* ---------------------------------------------------------------- the mist */

const VERT = `
precision highp float;
attribute vec2 aVertexPosition;
uniform mat3 projectionMatrix, translationMatrix;
varying vec2 p;
void main() {
    p = aVertexPosition;
    gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.)).xy, 0., 1.);
}`;
// What the mist behind her and the skin share: her outline, and fog that changes in place as time passes.
const MIST = `
precision highp float;
varying vec2 p;
uniform sampler2D uMask;
uniform float uT, uK, uA, uPearl, uThick;   // uPearl: 0 lilac mist, 1 almost white; uThick: thicker (+) or thinner (-) than usual
uniform float uWalk;                         // Spirit Walk (spirit-walk.js), 0..1: she turns to light
uniform vec4 uTurn;   // the art's turn (cos, sin) and mirror (x, y)

float sil(vec2 q) {                      // her silhouette, softly blurred
    q = vec2(uTurn.x * q.x + uTurn.y * q.y, -uTurn.y * q.x + uTurn.x * q.y) * uTurn.zw;
    vec2 u = q / ${(MASK * 2).toFixed(2)} + .5;
    vec2 in01 = step(vec2(0.), u) * step(u, vec2(1.));
    return texture2D(uMask, u).a * in01.x * in01.y;
}
float lean(vec3 c, vec3 f) {             // a random slope at each corner: smooth every way, no boxes
    vec3 h = fract(c * vec3(.1031, .1030, .0973));
    h += dot(h, h.yxz + 33.33);
    return dot(fract((h.xxy + h.yxx) * h.zyx) * 2. - 1., f);
}
float noise(vec3 x) {
    vec3 c = floor(x), f = fract(x), w = f * f * f * (f * (f * 6. - 15.) + 10.);
    vec2 o = vec2(0., 1.);
    float n = mix(mix(mix(lean(c, f), lean(c + o.yxx, f - o.yxx), w.x), mix(lean(c + o.xyx, f - o.xyx), lean(c + o.yyx, f - o.yyx), w.x), w.y),
                  mix(mix(lean(c + o.xxy, f - o.xxy), lean(c + o.yxy, f - o.yxy), w.x), mix(lean(c + o.xyy, f - o.xyy), lean(c + o.yyy, f - o.yyy), w.x), w.y), w.z);
    return clamp(.5 + n * .85, 0., 1.);
}
// Each finer layer is turned and drifts at its own pace, so no shape comes round twice.
float fog(vec2 q, float t) {
    float n = .50 * noise(vec3(q, t));
    q = mat2(.80, .60, -.60, .80) * q * 2.03 + 17.3;
    n += .27 * noise(vec3(q, t * 1.4 + 5.1));
    q = mat2(.80, .60, -.60, .80) * q * 2.01 + 9.7;
    n += .15 * noise(vec3(q, t * 1.9 + 2.7));
    q = mat2(.80, .60, -.60, .80) * q * 2.02 + 4.1;
    return n + .08 * noise(vec3(q, t * 2.5 + 8.3));
}
// How thick the mist is here (x) and how much light it catches (y). Fog carried along by fog: that folds it into thin
// sheer layers, where plain fog would be cotton wool.
vec2 mist(vec2 at) {
    vec2 q = at * 1.45 + vec2(uT * .014, uT * .030);
    // Only the broad shapes carry it (two smooth layers each): finer ones would marble it like oil.
    vec2 flow = vec2(noise(vec3(q * 1.1, uT * .07)) + .5 * noise(vec3(q * 2.1 + 3.1, uT * .10)),
                     noise(vec3(q * 1.1 + 41., uT * .07)) + .5 * noise(vec3(q * 2.1 + 47., uT * .10))) - .75;
    vec2 fold = vec2(noise(vec3(q * 1.3 + flow * 1.3 + 13., uT * .09)), noise(vec3(q * 1.3 + flow * 1.3 + 71., uT * .09))) - .5;
    float n = fog(q + flow * .55 + fold * 1.25, uT * .085);
    return vec2(n + uThick, clamp(.50 + (n - .5) * 1.9 + fold.x * .9 - fold.y * .5 + max(uThick, 0.) * .7, 0., 1.));
}
`;
// The mist is soft and slow, and working it out takes many layers of noise. So that is done in small pictures of its own
// (SPAN across, FIELD_RATE times a second), and what is drawn at full size only reads them. Her art is never in them.
//   0: how thick, how lit, gold, threads   1: how deep, the wave through her, and for Spirit Walk the mist that streams up (thick, lit)
//   2, only in Spirit Walk: the front that climbs her, the wisps inside her, the patches that drift out
const SPAN = 1.9, FIELD_RATE = 30;
const FIELD_VERT = `
precision highp float;
attribute vec2 aVertexPosition;
varying vec2 p;
void main() { p = aVertexPosition * ${SPAN.toFixed(2)}; gl_Position = vec4(aVertexPosition, 0., 1.); }`;
const FIELD = MIST + `
uniform float uPart, uFine;                 // uFine 0: only 8 bits to keep it in, so the steps are scattered
float grain(vec2 c) { return fract(52.9829189 * fract(dot(c, vec2(.06711056, .00583715)))) - .5; }
void main() {
    vec4 o = vec4(0.);
    if (length(p) < 2.16) {                 // the skin reaches into the corners of 1.5
        if (uPart < .5) o = vec4(mist(p), noise(vec3(p * 2.1 + 200., uT * .08)), noise(vec3(p * 1.6 + 260., uT * .08)));
        else if (uPart < 1.5) o = vec4(noise(vec3(p * 1.05 + 80., uT * .07)), noise(vec3(p * 1.1 + 140., uT * .11)), uWalk > .001 ? mist(p + vec2(0., uT * .09)) : vec2(0.));
        else {
            vec2 r = p + (vec2(noise(vec3(p * 1.7 + 610., uT * .12)), noise(vec3(p * 1.7 + 650., uT * .12))) - .5) * .35;
            float f1 = noise(vec3(r * vec2(2.4, 1.3) + vec2(0., uT * .42), uT * .10));
            float f2 = noise(vec3(r * vec2(4.2, 2.2) + vec2(7., uT * .70), uT * .16));
            o = vec4(noise(vec3(p * 2.4 + 520., uT * .3)), f1 * .65 + f2 * .45, noise(vec3(p * 1.25 + 80., uT * .16)), 1.);
        }
    }
    gl_FragColor = o * .5 + .25 + (1. - uFine) * grain(gl_FragCoord.xy) / 255.;
}`;
const SOFT = `
precision highp float;
varying vec2 p;
uniform sampler2D uMask, uF0, uF1, uF2;
uniform float uT, uK, uA, uPearl;
uniform float uWalk;
uniform vec4 uTurn;
vec4 f1;
vec4 field(sampler2D s) { return texture2D(s, p / ${(SPAN * 2).toFixed(2)} + .5) * 2. - .5; }
float sil(vec2 q) {
    q = vec2(uTurn.x * q.x + uTurn.y * q.y, -uTurn.y * q.x + uTurn.x * q.y) * uTurn.zw;
    vec2 u = q / ${(MASK * 2).toFixed(2)} + .5;
    vec2 in01 = step(vec2(0.), u) * step(u, vec2(1.));
    return texture2D(uMask, u).a * in01.x * in01.y;
}
// Lilac through and through, or almost white with lilac only in its shade; in both, here and there a breath of gold.
vec3 mistColour(float lit) {
    vec3 c = mix(mix(vec3(.42, .31, .72), vec3(.62, .52, .82), uPearl), mix(vec3(.70, .57, .96), vec3(.87, .80, .99), uPearl), smoothstep(.05, .50, lit));
    c = mix(c, mix(vec3(.90, .83, 1.), vec3(1., .97, 1.), uPearl), smoothstep(.45, .95, lit));
    // (In the lilac, which would swallow it, also as a few faint threads along the folds. Only a hint: the owner wanted less.)
    float gold = smoothstep(mix(.52, .54, uPearl), .82, f1.z);
    float thread = smoothstep(.10, .0, abs(lit - .60)) * (1. - uPearl) * smoothstep(.44, .68, f1.w);
    c = mix(c, mix(vec3(1., .83, .52), vec3(1., .86, .62), uPearl), gold * mix(.12 + .26 * lit, .12 + .38 * lit, uPearl));
    return mix(c, vec3(1., .88, .60), thread * .32);
}
`;
const FRAG = SOFT + `
void main() {
    f1 = field(uF0);
    vec4 more = field(uF1);
    vec2 m = mix(f1.xy, more.zw, uWalk > .001 ? uWalk : 0.);   // Spirit Walk: it streams up past her
    // It hangs close to her, deeper in some places than others, and those places wander.
    float deep = more.x;
    vec2 at = p * (1. + (.5 - deep) * .26);
    if (dot(p, p) >= 3.5344) { gl_FragColor = vec4(0.); return; }
    float near = sil(at) * .32 + sil(at * .87) * .27 + sil(at * .75) * .23 + sil(at * .64) * .18;
    if (near <= 0.) { gl_FragColor = vec4(0.); return; }   // clear of her: no mist, so none is worked out
    near *= .5 + .5 * uK;
    float thick = smoothstep(.24, .80, m.x + (near - .42) * .50) * smoothstep(0., .62, near);
    float al = (thick * .74 + smoothstep(0., .8, near) * .20) * smoothstep(1.88, 1.5, length(p)) * uA;
    al *= 1. - uWalk * .78 * smoothstep(.55, .95, sil(p));   // Spirit Walk: nothing behind her body, so the floor shows through her
    al *= 1. - .22 * uWalk;   // and less of it all round: there is less of her
    gl_FragColor = vec4(mistColour(m.y * (.55 + .45 * thick) + .14) * mix(vec3(1.), vec3(.82, .92, 1.10), uWalk) * al, al);   // colder while she walks
}`;

// The skin: her art, made of spirit, with the same mist passing through it.
const SKIN = SOFT + `
uniform sampler2D uArt;
uniform vec4 uFit, uFrame;   // position → place in the art (scale, anchor); the art's frame in its texture
void main() {
    vec2 q = vec2(uTurn.x * p.x + uTurn.y * p.y, -uTurn.y * p.x + uTurn.x * p.y) * uTurn.zw;
    vec2 u = q * uFit.xy + uFit.zw;
    if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) discard;
    vec4 t = texture2D(uArt, uFrame.xy + u * uFrame.zw);
    if (t.a < .004) discard;
    vec3 art = t.rgb / t.a;
    float lum = dot(art, vec3(.30, .55, .15)), here = sil(p);

    f1 = field(uF0);
    vec4 more = field(uF1), walks = uWalk > .001 ? field(uF2) : vec4(.5);
    vec2 m = f1.xy;
    float v = smoothstep(.26, .74, m.x);

    // Spirit Walk comes over her from her feet up (and leaves from her head down): wl is how far it has her here.
    float front = mix(1.45, -1.45, uWalk) + (walks.x - .5) * .35;
    float wl = smoothstep(-.28, .28, p.y - front);

    // Where she thins: her lower part most, her whole edge a little. The mist decides which parts hold.
    float low = smoothstep(.28, 1.10, p.y + (v - .5) * .30);
    float edge = 1. - smoothstep(.45, .95, here);
    float loose = clamp(low * 1.05 + edge * (.55 + .45 * wl), 0., 1.15);
    float hold = smoothstep(loose - .34, loose + .20, v + .18);
    hold = mix(hold, 1., .80 * smoothstep(.72, .98, here));   // inside she stays whole: no holes onto the floor

    // Where the mist passes she goes from flesh to moonlight, and back as it moves on.
    float wave = smoothstep(.20, .80, more.y);
    vec3 moon = mix(mix(vec3(.19, .12, .35), vec3(.24, .18, .36), uPearl), mix(vec3(.60, .51, .89), vec3(.68, .61, .86), uPearl), smoothstep(.04, .52, lum));
    moon = mix(moon, vec3(.98, .96, 1.), smoothstep(.52, .98, lum));
    // What is vivid in her (gold threads, her eyes, the blue fire) keeps its colour.
    float top = max(art.r, max(art.g, art.b)), vivid = smoothstep(.30, .62, (top - min(art.r, min(art.g, art.b))) / max(top, .01)) * smoothstep(.25, .6, top);
    vec3 c = mix(art, moon, (.16 + .40 * wave * (.5 + .5 * v) + loose * .25) * (1. - .80 * vivid));

    // Light inside her: the mist's own soft billows, brightest where the art is pale, and a thin glow along her edge.
    vec3 glow = mix(vec3(.68, .56, .98), vec3(.82, .76, .95), uPearl) * v * m.y * (.16 + .40 * lum) * (.55 + .45 * wave);
    float rim = smoothstep(.36, .60, here) * (1. - smoothstep(.60, .92, here));
    glow += mix(vec3(.80, .70, 1.), vec3(.96, .90, .86), uPearl) * rim * (.12 + .26 * v);
    c = 1. - (1. - c) * (1. - glow);     // light laid on softly: her detail never burns out

    // Spirit Walk: she goes hollow, cold violet glass, the floor showing through her. Mist flows up through her
    // inside in slow wisps, whole patches of her drift out of the world and back (slowly, never a flicker), and her
    // edge breathes with light. Her eyes and gold stay warm and whole, so she is still herself.
    vec3 emit = vec3(0.);
    const float FACE = 0.0;   // how much her face is spared the glass and kept bright (0..1)
    float keep = vivid, wisp = 0., gone = 0., face = 0.;
    if (uWalk > .001) {
        keep = max(vivid, .85 * smoothstep(.03, .16, art.r - art.b) * smoothstep(.30, .70, top));   // her gold, too
        face = FACE * smoothstep(.28, .58, lum) * (1. - vivid) * smoothstep(.30, -.20, p.y);   // her face and pale hair: they stay lit
        vec3 glass = mix(mix(vec3(.11, .13, .34), vec3(.20, .21, .36), uPearl), mix(vec3(.76, .82, 1.), vec3(.88, .90, .98), uPearl), smoothstep(.10, .90, lum));
        c = mix(c, glass, wl * .50 * (1. - keep) * (1. - .55 * smoothstep(.50, .90, lum)) * (1. - .75 * face));
        c = mix(c, min(c * 1.26 + vec3(.06, .06, .08), 1.), wl * face);   // moonlit, not grey
        c = mix(c, art * vec3(1.06, 1., .90), wl * .55 * keep);   // her gold and eyes back to their own warmth
        // mist flowing up inside her: two layers of soft fog, the near one quicker
        wisp = smoothstep(.30, .72, walks.y);
        // patches of her that drift out of the world and back
        gone = smoothstep(.10, .55, walks.z) * (1. - keep) * (1. - .8 * smoothstep(.62, .92, lum));
        float breathe = .72 + .28 * sin(uT * 1.5 + p.y * 1.2);   // slow, and it climbs her
        vec3 shine = mix(vec3(.66, .62, 1.), vec3(.90, .90, 1.), uPearl);
        float ring = smoothstep(.22, .55, here) * (1. - smoothstep(.55, .95, here));
        emit = shine * (wisp * (.24 + .18 * lum) + ring * .78 * breathe + .02 * (.6 + .4 * v))
             + shine * exp(-pow((p.y - front) / .16, 2.)) * 4. * uWalk * (1. - uWalk) * .55;   // the change's own soft edge as it climbs her
        emit *= wl * t.a * uA * mix(1., hold, uK) * (1. - .75 * keep);
    }

    // A veil of it crosses in front of her lower part; her face stays clear.
    float veil = smoothstep(.40, .80, m.x + low * .10) * smoothstep(-.15, .95, p.y) * .62 * uK;
    c = mix(c, mistColour(m.y + .14), veil * (1. - .5 * vivid) * (1. - .6 * wl * keep));

    // She thins: her shadows and middle tones go clear (the floor shows through her), the drifting patches thinner
    // still; only her brightest parts, the wisps and her gold hold.
    float clear = 1. - wl * (1. - keep) * (.55 * (1. - smoothstep(.25, .80, lum)) + .26 * (1. - .5 * smoothstep(.60, .92, lum)) + .60 * gone) * (1. - .40 * wisp);
    clear = mix(clear, 1., wl * face * .85);
    float al = t.a * mix(1., hold, uK) * uA * clamp(clear, .06, 1.);
    gl_FragColor = vec4(min(mix(art, c, uK), 1.) * al + emit, al);
}`;


// Spirit Walk, where she passes through a wall: the wall ripples like a disturbed veil. Where her body meets it a
// thin seam of light opens along the wall and closes again; from there three soft waves run out along the wall
// both ways, each fainter than the last, no further than her own length, and thin wisps of her cold mist lift off
// its faces where the waves pass (the side she came from first, the far side a moment later). About a second in
// all. Drawn in the wall's own frame (p.x along it, p.y across it), over her, and only on the wall itself (it stops
// where the wall ends). Light only (alpha 0), so it adds and never darkens.
const RIPPLE = MIST + `
uniform float uAge, uSeed, uSide;   // uSide: which face of the wall (sign of p.y) she came from
uniform vec2 uEnds;                 // where the wall ends along it, in p.x: nothing beyond
void main() {
    float u = p.x, v = p.y, au = abs(u), av = abs(v);
    float a = uAge, near = v * uSide >= 0. ? 1. : 0.;
    float n = .5 + .5 * noise(vec3(u * 3.0 + uSeed, av * 2.2 - uT * .55, uT * .35));
    float n2 = .5 + .5 * noise(vec3(u * 6.0 + uSeed + 31., av * 4.0 - uT * .90, uT * .60));
    // the waves: three crests running out along the wall, slowing as they go
    float go = 1. - (1. - a) * (1. - a) * (1. - a);
    float waves = 0., lift = 0.;
    for (int i = 0; i < 3; i++) {
        float r = go * 1.05 - float(i) * .20;
        if (r <= 0.) continue;
        float d = au - r;
        waves += exp(-d * d / .008) * (1. - smoothstep(.55, 1., r)) * (1. - float(i) * .30);
        lift = max(lift, exp(-d * d / .060) * (1. - smoothstep(.55, 1., r)) * (1. - float(i) * .30));   // broader: where the mist lifts
    }
    // the seam where she meets it: opens along the wall, then closes
    float open = smoothstep(0., .08, a) * (1. - smoothstep(.10, .55, a));
    float seam = exp(-u * u / (.02 + .10 * open)) * open;
    // across the wall: a thin line on the wall itself, and wisps that lift off its faces where the waves pass
    float line = exp(-v * v / .0025);
    float delay = near > .5 ? 0. : .12;
    float side = smoothstep(delay, delay + .10, a);
    // wisps curl as they lift: the noise they come from slides along the wall the further off it they are
    float cn = .5 + .5 * noise(vec3((u + sign(u) * av * .8) * 3.2 + uSeed + 77., av * 2.4 - uT * .5, uT * .4));
    float reach = (.12 + .40 * lift + .20 * a) * (.40 + .90 * cn);
    float wisps = smoothstep(reach, 0., av) * smoothstep(.35, .85, cn) * side * (lift * .8 + .15);
    float glow = exp(-v * v / .02) * .35;                           // a breath of light just off the wall
    float ends = smoothstep(uEnds.x - .02, uEnds.x + .08, u) * smoothstep(uEnds.y + .02, uEnds.y - .08, u);
    float k = (waves * .60 * (line * .8 + glow) + seam * .38 * exp(-v * v / .012) * (.5 + .8 * n2) + wisps * .85) * (.75 + .5 * n) * pow(1. - a, .9) * ends * uA * smoothstep(1., .8, av);
    vec3 col = mix(vec3(.56, .62, 1.), vec3(.86, .90, 1.), uPearl);  // her cold Spirit Walk mist
    gl_FragColor = vec4(col * k, 0.);
}`;

// Spirit Walk's wall ripple, the bending kind: the wall itself (the map's own picture there) ripples like water
// where she passes through, a packet of small waves running out along it both ways and settling, with only a thin
// cold sheen on their crests. Drawn in the wall's frame (p.x along it, p.y across it) from a copy of the scene's
// background, shown only where the waves move it, so nothing else is covered for more than a moment.
const BEND = MIST + `
uniform sampler2D uBg;
uniform vec4 uScene;               // the background's rectangle in the world: x, y, width, height
uniform vec2 uAt, uSize, uSpin;    // the ripple's place, its half size (along, across) and turn (cos, sin) in the world
uniform float uAge, uSeed;
uniform vec2 uEnds;
vec2 world(vec2 q) { vec2 l = q * uSize; return uAt + vec2(uSpin.x * l.x - uSpin.y * l.y, uSpin.y * l.x + uSpin.x * l.y); }
void main() {
    float u = p.x, v = p.y, au = abs(u), a = uAge;
    float go = (1. - (1. - a) * (1. - a)) * .95;
    float x = au - go;
    float jitter = (noise(vec3(u * 3. + uSeed, v * 3., uT * .5)) - .5) * .25;
    float packet = exp(-pow((x + .14) / .26, 2.));                  // the waves ride just behind the front
    float centre = exp(-u * u / .03) * exp(-a * 9.);                 // and a first push right where she went in
    float phase = (x + jitter * .15) * 19.;
    float wave = sin(phase) * packet * (1. - smoothstep(.55, .95, go)) + sin(au * 22. - a * 24.) * centre;
    float across = exp(-v * v / .09);
    float ends = smoothstep(uEnds.x - .02, uEnds.x + .08, u) * smoothstep(uEnds.y + .02, uEnds.y - .08, u);
    float amp = wave * across * pow(1. - a, 1.2) * ends * uA;
    vec2 q = p + vec2(sign(u) * amp * .10, amp * .035);             // pushed along the wall, a little across
    vec2 uv = (world(q) - uScene.xy) / uScene.zw;
    vec4 bg = texture2D(uBg, uv);
    float show = clamp(abs(amp) * 8., 0., 1.) * step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
    float sheen = max(0., cos(phase)) * packet * across * exp(-v * v / .01) * pow(1. - a, 1.2) * ends * uA;
    vec3 col = mix(vec3(.56, .62, 1.), vec3(.86, .90, 1.), uPearl);
    gl_FragColor = vec4(bg.rgb * show + col * sheen * .55, bg.a * show);
}`;

/** Which wall effects Spirit Walk uses (veil: RIPPLE's waves of light; bend: the wall itself ripples; pour: her mist
 *  spills out of the far side). Her owner picks in the module settings ("Spirit Walk: wall effect"); the choice is
 *  kept on her actor (flag spiritWalkWall), so everyone sees the same. */
export const WALL_FLAG = "spiritWalkWall";
const WALL_CHOICES = {
    both: "The wall ripples and her mist pours through",
    bend: "The wall ripples like water",
    pour: "Her mist pours through",
    veil: "Light runs along the wall",
    none: "Nothing"
};
function wallFx(actor) {
    const pick = actor?.getFlag?.(MODULE, WALL_FLAG) ?? "both";
    return { veil: pick === "veil", bend: pick === "both" || pick === "bend", pour: pick === "both" || pick === "pour" };
}
let program = null, skinProgram = null, rippleProgram = null, bendProgram = null;
function skinQuad() {
    skinProgram ??= PIXI.Program.from(VERT, SKIN);
    const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", [-1.5, -1.5, 1.5, -1.5, 1.5, 1.5, -1.5, 1.5], 2).addIndex([0, 1, 2, 0, 2, 3]);
    const mesh = new PIXI.Mesh(geometry, new PIXI.Shader(skinProgram, {
        uMask: PIXI.Texture.EMPTY, uArt: PIXI.Texture.EMPTY, uF0: PIXI.Texture.EMPTY, uF1: PIXI.Texture.EMPTY, uF2: PIXI.Texture.EMPTY, uT: 0, uK: 0, uA: 0, uPearl: 0, uWalk: 0,
        uFit: new Float32Array(4), uFrame: new Float32Array([0, 0, 1, 1]), uTurn: new Float32Array([1, 0, 1, 1])
    }));
    mesh.eventMode = "none";
    mesh.visible = false;
    return mesh;
}
function mistQuad() {
    program ??= PIXI.Program.from(VERT, FRAG);
    const geometry = new PIXI.Geometry()
        .addAttribute("aVertexPosition", [X0, Y0, X1, Y0, X1, Y1, X0, Y1], 2)
        .addIndex([0, 1, 2, 0, 2, 3]);
    const shader = new PIXI.Shader(program, {
        uMask: PIXI.Texture.EMPTY, uF0: PIXI.Texture.EMPTY, uF1: PIXI.Texture.EMPTY, uT: 0, uK: 0, uA: 1, uPearl: 0, uWalk: 0,
        uTurn: new Float32Array([1, 0, 1, 1])
    });
    const mesh = new PIXI.Mesh(geometry, shader);
    mesh.eventMode = "none";
    mesh.visible = false;
    return mesh;
}

/** Spirit Walk: where her step from a to b takes her through a wall that stops movement (not an open door), her
 *  mist seeps along it. Tested at her leading edge, so it starts as she touches the wall; one ripple per spot
 *  (walls are often chains of short pieces); only the walls near her are looked at. */
function wallRipples(g, a, b, half) {
    const step = Math.hypot(b.x - a.x, b.y - a.y);
    if (!step || !canvas.walls) return;
    const lead = half * .5 / step, A = { x: a.x + (b.x - a.x) * lead, y: a.y + (b.y - a.y) * lead }, B = { x: b.x + (b.x - a.x) * lead, y: b.y + (b.y - a.y) * lead };
    const x0 = Math.min(A.x, B.x), x1 = Math.max(A.x, B.x), y0 = Math.min(A.y, B.y), y1 = Math.max(A.y, B.y), now = clock;
    const near = canvas.walls.quadtree?.getObjects?.(new PIXI.Rectangle(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2)) ?? canvas.walls.placeables;
    g.ripples = (g.ripples ?? []).filter(r => now - r.t < 1);
    const WALL_FX = wallFx(canvas.tokens?.get(g.id)?.actor);
    if (!WALL_FX.veil && !WALL_FX.bend && !WALL_FX.pour) return;
    for (const w of near) {
        const d = w.document, c = d?.c;
        if (!c || !d.move || (d.door && d.ds === CONST.WALL_DOOR_STATES.OPEN)) continue;
        if (Math.max(c[0], c[2]) < x0 || Math.min(c[0], c[2]) > x1 || Math.max(c[1], c[3]) < y0 || Math.min(c[1], c[3]) > y1) continue;
        const hit = foundry.utils.lineSegmentIntersection(A, B, { x: c[0], y: c[1] }, { x: c[2], y: c[3] });
        if (!hit || g.ripples.some(r => Math.hypot(r.x - hit.x, r.y - hit.y) < half * .9)) continue;
        g.ripples.push({ x: hit.x, y: hit.y, t: now });
        const turn = Math.atan2(c[3] - c[1], c[2] - c[0]), cos = Math.cos(turn), sin = Math.sin(turn), sx = half * 1.1, sy = half * 1.0;   // her own length along the wall
        const ends = [(c[0] - hit.x) * cos + (c[1] - hit.y) * sin, (c[2] - hit.x) * cos + (c[3] - hit.y) * sin].map(e => e / sx).sort((p, q) => p - q);
        const side = Math.sign((a.x - hit.x) * -sin + (a.y - hit.y) * cos) || 1;   // her face of the wall, in the ripple's own frame
        const quad = () => new PIXI.Geometry().addAttribute("aVertexPosition", [-1, -1, 1, -1, 1, 1, -1, 1], 2).addIndex([0, 1, 2, 0, 2, 3]);
        const common = { uMask: PIXI.Texture.EMPTY, uT: g.phase + g.time, uK: 1, uA: 0, uPearl: g.skin.shader.uniforms.uPearl, uThick: 0, uWalk: 0,
            uTurn: new Float32Array([1, 0, 1, 1]), uAge: 0, uSeed: Math.random() * 100, uEnds: new Float32Array(ends) };
        const place = (s, into, life, peak) => {
            s.eventMode = "none";
            s.position.set(hit.x, hit.y);
            s.rotation = turn;
            s.scale.set(sx, sy);                                     // along the wall, across it
            into.addChild(s);
            g.bits.push({ s, x: hit.x, y: hit.y, vx: 0, vy: 0, turn: 0, age: 0, life, peak, ripple: true });
        };
        if (WALL_FX.veil) {
            rippleProgram ??= PIXI.Program.from(VERT, RIPPLE);
            place(new PIXI.Mesh(quad(), new PIXI.Shader(rippleProgram, { ...common, uSide: side })), g.front, 1.2, 1.2 * g.walk);
        }
        const bg = WALL_FX.bend && canvas.primary?.background, tex = bg?.texture;
        if (tex?.baseTexture?.valid && bg.width && bg.height) {
            bendProgram ??= PIXI.Program.from(VERT, BEND);
            const ax = bg.anchor?.x ?? 0, ay = bg.anchor?.y ?? 0;
            place(new PIXI.Mesh(quad(), new PIXI.Shader(bendProgram, { ...common, uBg: tex,
                uScene: new Float32Array([bg.x - ax * bg.width, bg.y - ay * bg.height, bg.width, bg.height]),
                uAt: new Float32Array([hit.x, hit.y]), uSize: new Float32Array([sx, sy]), uSpin: new Float32Array([cos, sin]) })), g.trail, 1.3, g.walk);
        }
        if (WALL_FX.pour && artReady()) {                            // her mist spills out of the far side as she comes through
            const fx = (b.x - a.x) / step, fy = (b.y - a.y) / step, { rand } = fxKit;
            for (let k = 0; k < 7; k++) {
                const along = rand(-.55, .55) * half, out = rand(.05, .35) * half, sp = rand(.35, .85) * half;
                const p = bit(g, g.trail, art.puffs[(g.which = (g.which + 1) % 4)], half * rand(.7, 1.1), {
                    x: hit.x + cos * along + fx * out, y: hit.y + sin * along + fy * out,
                    vx: fx * sp + cos * along * .6, vy: fy * sp + sin * along * .6 - .05 * half,
                    turn: rand(-.3, .3), grow: .9, life: rand(.9, 1.4), peak: rand(.28, .42) * g.walk
                });
                p.rotation = rand(0, Math.PI * 2);
                p.tint = g.pearl > .5 ? 0xd6dcf6 : 0xa8b4f2;
            }
        }
    }
}

/** The small pictures the mist is worked out in: as large as she is shown, within reason. */
let fieldProgram = null, fieldMesh = null, fine = null;
const SIZES = [96, 128, 160, 192, 256];
function drawField(g, half) {
    const r = canvas.app.renderer, shown = SPAN * 2 * half * (Math.abs(canvas.stage?.scale?.x ?? 1) || 1) * (r.resolution || 1);
    const walking = g.walk > .001, now = clock, at = g.phase + g.time, thick = .07 * g.stir + .20 * g.gather - .13 * g.hurt + .04 * g.walk;
    // A little slack, so that zooming to and fro does not make them anew each time.
    let N = SIZES.find(n => n >= shown * .5) ?? SIZES.at(-1);
    if (g.fieldN && N < g.fieldN && shown * .5 > SIZES[SIZES.indexOf(g.fieldN) - 1] * .85) N = g.fieldN;
    const parts = walking ? 3 : 2, have = g.field?.length ?? 0;
    if (g.fieldN === N && have >= parts && g.fieldOn === r && (now - g.fieldAt < 1 / FIELD_RATE - .003 || g.fieldT === at && g.fieldThick === thick && g.fieldWalk === g.walk)) return;
    if (fine === null) {
        const gl = r.gl, two = r.context?.webGLVersion === 2;
        fine = !!(two && (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")));
    }
    if (g.fieldN !== N || g.fieldOn !== r) { for (const f of g.field ?? []) f.destroy(true); g.field = []; g.fieldN = N; g.fieldOn = r; }
    while (g.field.length < parts) g.field.push(PIXI.RenderTexture.create({ width: N, height: N, resolution: 1, scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, ...(fine ? { type: PIXI.TYPES.HALF_FLOAT, format: PIXI.FORMATS.RGBA } : {}) }));
    if (!fieldMesh || fieldMesh.destroyed) {
        fieldProgram ??= PIXI.Program.from(FIELD_VERT, FIELD);
        const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", [-1, -1, 1, -1, 1, 1, -1, 1], 2).addIndex([0, 1, 2, 0, 2, 3]);
        fieldMesh = new PIXI.Mesh(geometry, new PIXI.Shader(fieldProgram, { uT: 0, uThick: 0, uWalk: 0, uPart: 0, uFine: 1 }));
        fieldMesh.state.blend = false;
        fieldMesh.state.culling = false;
    }
    const u = fieldMesh.shader.uniforms;
    u.uT = at; u.uThick = thick; u.uWalk = g.walk; u.uFine = fine ? 1 : 0;
    for (let i = 0; i < parts; i++) { u.uPart = i; r.render(fieldMesh, { renderTexture: g.field[i], clear: true }); }
    g.fieldAt = now; g.fieldT = at; g.fieldThick = thick; g.fieldWalk = g.walk;
}

/** Is any of her on the screen? */
function inSight(x, y, reach) {
    const s = canvas.stage, k = Math.abs(s?.scale?.x ?? 1) || 1, r = canvas.app?.renderer?.screen;
    if (!s?.worldTransform || !r) return true;
    const at = s.worldTransform.apply({ x, y }), d = reach * k;
    return at.x + d > 0 && at.y + d > 0 && at.x - d < r.width && at.y - d < r.height;
}

/** The art's silhouette, softened, in a small texture of its own (redrawn only when the art changes). */
function drawMask(g, m) {
    const N = 192, unit = N / (MASK * 2);
    g.mask ??= PIXI.RenderTexture.create({ width: N, height: N });
    const s = new PIXI.Sprite(m.texture);
    s.anchor.set(m.anchor?.x ?? .5, m.anchor?.y ?? .5);
    s.position.set(N / 2);
    s.scale.set(2 * unit / Math.max(m.texture.width, m.texture.height));
    const blur = new PIXI.BlurFilter(9, 4);
    blur.repeatEdgePixels = false;
    const box = new PIXI.Container();
    box.filterArea = new PIXI.Rectangle(0, 0, N, N);
    box.filters = [blur];
    box.addChild(s);
    canvas.app.renderer.render(box, { renderTexture: g.mask, clear: true });
    box.filters = null;
    blur.destroy?.();
    box.destroy({ children: true }); // the art's texture stays
    g.maskOf = m.texture;
}

/* ---------------------------------------------------------------- one spirit per token */

/** tokenId → state */
const spirits = new Map();
let ticker = null, clock = 0;
// Nova's chains tug at her: her skin, her mist and her motes go with her. The trail she left stays where it is.
comesAlong(id => { const g = spirits.get(id); return g && [g.backQuad, g.body, g.skin, g.motes]; });

/** For tests and debugging: the spirit form of a token on this scene (null when none). */
export function spiritState(tokenId) {
    const g = spirits.get(tokenId);
    return g ? { on: g.on, fade: g.k, drawn: g.backQuad.visible, bits: g.bits.length, pearl: g.pearl, see: g.see, stir: g.stir, gather: g.gather, hurt: g.hurt, walk: g.walk } : null;
}

/** Something of hers has come back to her: her mist gathers for a moment. False when she shows none here. */
export function gatherMist(tokenId) {
    const g = spirits.get(tokenId);
    if (!g?.on) return false;
    g.pull = Math.min(1, g.pull + .9); // several at once add up, but only so far
    return g.back.visible;
}

/** She has just come out of Nova's teleport as herself: her spirit form gathers over her again. */
export function regatherSpirit(tokenId) {
    const g = spirits.get(tokenId), m = tokenObject(tokenId)?.mesh;
    if (!g?.on || !m) return;
    g.k = 0;
    g.lastAlpha = null; // take the token's opacity as Foundry has it now
    g.seen = null;      // and leave no trail from where she was
}

const ease = (from, to, dt, seconds) => from + (to - from) * (1 - Math.exp(-dt / seconds));

/** Is this token fighting in an encounter that has begun? */
function fighting(id) {
    for (const c of game.combats ?? []) {
        if (c.started && c.combatants?.some?.(x => x.tokenId === id)) return true;
    }
    return false;
}

/** What the game does to her, followed slowly: how see-through (see), combat (stir), a farewell (gather), wounds (hurt). */
function feel(g, actor, dt, calm) {
    if ((g.ask -= dt) <= 0 || calm) { g.ask = .1; g.walks = isSpiritWalking(actor); g.toll = !!axiomParalysis(actor); }   // it goes through all she carries: not on every frame
    let see = 1 - (trying.get(actor?.id) ?? fadeOf(actor).now) / 100;
    if (g.toll) see = Math.max(Math.min(see, TOLL_LEAST), see * TOLL);
    const hurt = fxKit.smooth((.6 - hpShare(actor)) / .6);
    if ((g.look -= dt) <= 0) { g.look = .5; g.fights = fighting(g.id); }
    if (g.see === null || calm) {
        Object.assign(g, { see, hurt, stir: calm || !g.fights ? 0 : 1, gather: 0, pull: 0, walk: g.walks ? 1 : 0 });
        return;
    }
    g.walk += Math.max(-dt / 1.3, Math.min(dt / 1.3, (g.walks ? 1 : 0) - g.walk));   // Spirit Walk: climbs her evenly in 1.3 s
    g.see = ease(g.see, see, dt, trying.has(actor?.id) ? .12 : .7);
    g.hurt = ease(g.hurt, hurt, dt, .9);
    g.stir = ease(g.stir, g.fights ? 1 : 0, dt, 1.6);
    g.gather = ease(g.gather, g.pull, dt, .25);
    g.pull *= Math.exp(-dt / 1.1);
    g.time += dt * (1 + .35 * g.stir + .5 * g.gather + .25 * g.walk);
}

function make(id, shown) {
    releaseGhost(id);
    loadArt();
    const back = layer(-1), front = layer(+1);
    const backQuad = mistQuad();
    const over = layer(0), skin = skinQuad(); // among the tokens, just above her own
    const body = new PIXI.Sprite(PIXI.Texture.EMPTY);
    body.visible = false;
    over.addChild(body, skin);
    const trail = new PIXI.Container(), motes = new PIXI.Container();
    back.addChild(trail, backQuad);
    front.addChild(motes);
    spirits.set(id, {
        id, on: true, pearl: null, k: shown ? 1 : 0, back, front, backQuad, trail, motes, bits: [], nextMote: 1.5, which: 0, gone: 0, seen: null,
        mask: null, maskOf: null, mesh: null, home: null, last: null, base: 1, lastAlpha: null,
        phase: Math.random() * 40, over, skin, body, rest: 1, lit: 1, linger: 0, clear: null, hid: null, emote: false,
        time: 0, see: null, hurt: 0, stir: 0, gather: 0, pull: 0, look: 0, ask: 0, walks: false, toll: false, fights: false, walk: 0
    });
    start();
}

/** Hand the token back exactly as Foundry draws it, and drop our drawing. */
function finish(g, { restore = true } = {}) {
    spirits.delete(g.id);
    uncover(g);
    const m = g.mesh;
    if (restore && m && !m.destroyed) {
        if (g.home && g.last && m.position.x === g.last.x && m.position.y === g.last.y) m.position.set(g.home.x, g.home.y);
        if (g.lastAlpha !== null && m.alpha === g.lastAlpha) m.alpha = g.rest;
        tokenObject(g.id)?.renderFlags?.set?.({ refreshState: true, refreshMesh: true, refreshPosition: true });
    }
    for (const c of [g.back, g.over, g.front]) {
        if (c && !c.destroyed) { c.parent?.removeChild(c); c.destroy({ children: true }); } // shared textures stay
    }
    g.mask?.destroy(true);
    for (const f of g.field ?? []) f.destroy(true);
    g.field = null;
    if (!spirits.size) stop();
}

/* Emotes (Gambit's Emote Bar, through Sequencer) play a moving copy of the token's plain art, right over it; some also set
 * the token's opacity to 0 meanwhile. Her skin is drawn over her, so she would stand still in front of her own emote.
 * Instead she plays it herself: her skin, her mist and the art beneath them follow the copy, and the copy isn't seen.
 * An emote that changes the copy's colours keeps its copy, and her skin steps aside. Copies with any other name (a Mirror
 * Image, say) are none of our business. */
const LINGER = .6;                         // seconds: an emote's copy comes a moment after her opacity goes, and leaves a moment before it returns
function emoteCopy(obj) {
    try {
        const uuid = obj.document.uuid;
        for (const e of globalThis.Sequencer?.EffectManager?.effects ?? []) {
            if (e?.data?.copySprite?.uuid !== uuid || !String(e.data.name ?? "").startsWith("emoteBar")) continue;
            const s = e.sprite?.managedSprite;
            if (e.destroyed || !e.parent || e.renderable === false || !s || s.destroyed || !s.texture?.valid) continue;
            return { e, s, own: Object.keys(e.effectFilters ?? {}).length > 0 };
        }
    } catch { /* another version of Sequencer: then there is no copy we know of */ }
    return null;
}
/** Where the copy has the art now: its middle, its turn, and how large one pixel of her own art is (mirrored: below 0). */
function copyPose({ e, s }, m) {
    const M = new PIXI.Matrix();
    for (let o = s; o; o = o.parent) {
        o.transform.updateLocalTransform();
        M.prepend(o.transform.localTransform);
        if (o === e) break;
    }
    const w = s.texture.width, h = s.texture.height, at = M.apply({ x: (.5 - (s.anchor?.x ?? .5)) * w, y: (.5 - (s.anchor?.y ?? .5)) * h });
    const flip = M.a * M.d - M.b * M.c < 0 ? -1 : 1;
    const sx = flip * Math.hypot(M.a, M.b) * w / m.texture.width, sy = Math.hypot(M.c, M.d) * h / m.texture.height;
    return [at.x, at.y, sx, sy].every(Number.isFinite) && sx && sy ? { x: at.x, y: at.y, sx, sy, r: Math.atan2(flip * M.b, flip * M.a), ax: .5, ay: .5 } : null;
}
/** The copy is hers no longer: it shows again as Sequencer has it. */
function uncover(g) {
    if (g.hid && !g.hid.s.destroyed && g.hid.s.alpha === 0) g.hid.s.alpha = g.hid.alpha;
    g.hid = null;
}

/** Put the token and its mist where they belong for this moment. */
function pose(g, dt) {
    const obj = tokenObject(g.id), m = obj?.mesh;
    if (!m || m.destroyed || !m.texture?.baseTexture) { g.back.visible = g.over.visible = g.front.visible = false; return; }
    const { smooth } = fxKit;
    const calm = still(), e = smooth(g.k), u = (canvas.grid?.size ?? 100) / 100;

    // Foundry moved or re-faded the art since our last frame: take its values as the new rest.
    if (g.mesh !== m || !g.last || m.position.x !== g.last.x || m.position.y !== g.last.y) g.home = { x: m.position.x, y: m.position.y };
    if (g.mesh !== m || g.lastAlpha === null || m.alpha !== g.lastAlpha) {
        g.rest = m.alpha;
    }
    g.mesh = m;

    // An emote plays a copy of her: she follows it, or steps aside for it.
    const copy = g.on ? emoteCopy(obj) : null, clear = obj.document?.alpha === 0;
    const ride = copy && !copy.own && g.skin.visible ? copyPose(copy, m) : null;
    if (copy || clear && g.clear === false) g.linger = LINGER; else g.linger = Math.max(0, g.linger - dt);
    g.clear = clear;
    if (!clear && !g.linger) g.lit = g.rest;             // her opacity before the emote took it
    g.base = g.linger ? g.lit : g.rest;
    g.emote = !!copy && !ride;
    if (!ride || g.hid?.s !== copy.s) uncover(g);
    if (ride) { g.hid ??= { s: copy.s, alpha: copy.s.alpha }; copy.s.alpha = 0; }

    feel(g, obj.document?.actor, dt, calm);
    const t = clock + g.phase;
    const x0 = g.home.x, y0 = g.home.y - e * u * (LIFT + (calm ? 0 : BOB * (1 + Math.sin(t * TAU / PERIOD)) / 2));
    if (!g.emote) m.position.set(x0, y0);
    // Where she is drawn: where her token is, or where the emote has her.
    const v = ride ?? { x: x0, y: y0, sx: m.scale.x, sy: m.scale.y, r: m.rotation ?? 0, ax: m.anchor?.x ?? .5, ay: m.anchor?.y ?? .5 };
    if (ride) v.y += y0 - g.home.y;
    const { x, y } = v;
    g.last = { x: m.position.x, y: m.position.y };
    const ghost = 1 - WALK_THIN * g.walk;                                // Spirit Walk thins her body, not her mist
    const under = g.skin.visible ? 1 - .85 * g.walk : ghost;             // ...and the token beneath her skin nearly goes
    const body = g.base * (1 - e * (1 - (g.skin.visible ? ALPHA : .86) * g.see * under));
    m.alpha = ride ? 0 : g.emote ? g.rest : body;
    g.lastAlpha = m.alpha;
    g.body.visible = !!ride;                             // stands in for the token itself while she plays an emote
    if (ride) {
        g.body.texture = m.texture; g.body.anchor.set(v.ax, v.ay); g.body.position.set(x, y);
        g.body.rotation = v.r; g.body.scale.set(v.sx, v.sy); g.body.alpha = body;
    }

    const vis = m.visible !== false && m.renderable !== false && obj.visible !== false && g.base > 0;
    g.back.visible = g.front.visible = vis;
    g.over.visible = vis && !g.emote;                    // her drawn skin steps aside; the emote's copy of her shows, her mist stays
    const elev = obj.document?.elevation ?? 0;
    if (primaryGroup() && (g.over.sort !== m.sort || g.over.zIndex !== (m.zIndex ?? 0) + .5)) {
        g.over.sort = m.sort ?? 0; g.over.zIndex = (m.zIndex ?? 0) + .5; g.over.parent.sortDirty = true;
    }
    for (const c of [g.back, g.over, g.front]) {
        if (c.elevation !== undefined && c.elevation !== elev && primaryGroup()) { c.elevation = elev; c.parent.sortDirty = true; }
    }

    const half = Math.max(Math.abs(v.sx) * m.texture.width, Math.abs(v.sy) * m.texture.height) / 2 || 50 * u;
    if (!artReady()) loadArt();                          // only for the mist she trails: she herself doesn't wait for it
    g.backQuad.visible = g.skin.visible = true;
    if (g.maskOf !== m.texture) drawMask(g, m);
    if (vis && (inSight(x, y, half * 2) || !g.field)) drawField(g, half);
    if (!g.field) { g.backQuad.visible = g.skin.visible = false; return; }
    const pearl = mistOf(obj.document?.actor) === "pearl" ? 1 : 0; // one colour melts into the other
    g.pearl = g.pearl === null || calm ? pearl : g.pearl + Math.max(-dt / 1.2, Math.min(dt / 1.2, pearl - g.pearl));
    {
        const n = g.skin.shader.uniforms, tex = m.texture, f = tex.frame, bt = tex.baseTexture;
        n.uArt = tex;
        n.uFit[0] = half / (Math.abs(v.sx) * tex.width); n.uFit[1] = half / (Math.abs(v.sy) * tex.height);
        n.uFit[2] = v.ax; n.uFit[3] = v.ay;
        n.uFrame[0] = f.x / bt.width; n.uFrame[1] = f.y / bt.height; n.uFrame[2] = f.width / bt.width; n.uFrame[3] = f.height / bt.height;
    }
    for (const q of [g.backQuad, g.skin]) {
        q.position.set(x, y);
        q.scale.set(half);
        const n = q.shader.uniforms;
        n.uMask = g.mask;
        n.uT = g.phase + g.time;
        n.uF0 = g.field[0]; n.uF1 = g.field[1];
        if (q === g.skin) n.uF2 = g.field[2] ?? g.field[1];
        n.uK = e;
        n.uPearl = smooth(g.pearl) + (1 - smooth(g.pearl)) * WALK_PALE * g.walk;
        n.uWalk = smooth(g.walk);
        n.uA = g.base * Math.min(1, g.k * 3);
        const r = v.r;
        n.uTurn[0] = Math.cos(r); n.uTurn[1] = Math.sin(r);
        n.uTurn[2] = Math.sign(v.sx) || 1; n.uTurn[3] = Math.sign(v.sy) || 1;
    }
    g.skin.shader.uniforms.uA = g.base * e * g.see * ghost;
    const mistSee = MIST_LEFT + (1 - MIST_LEFT) * g.see; // the mist goes see-through with her
    g.backQuad.shader.uniforms.uA *= mistSee;
    g.trail.alpha = g.motes.alpha = mistSee;
    if (dt > 0) drift(g, dt, { x, y, half, e, calm, vis });
}

/** A soft sprite that lives for a while: a puff of mist she left behind (it stays where it is) or a gold mote (it goes with her). */
function bit(g, into, texture, size, more) {
    const s = new PIXI.Sprite(texture);
    s.anchor.set(.5);
    s.alpha = 0;
    into.addChild(s);
    g.bits.push({ s, size: size / (texture.width || 64), age: 0, ...more });
    return s;
}

/** The breath of mist she leaves on her way, and the rare gold mote beside her. */
function drift(g, dt, { x, y, half, e, calm, vis }) {
    const { textures, rand, swell, ADD } = fxKit;
    const at = g.home, dx = g.seen ? at.x - g.seen.x : 0, dy = g.seen ? at.y - g.seen.y : 0, step = Math.hypot(dx, dy);
    if (g.on && !calm && vis && g.k > .6) {
        if (step > 0 && step < half * 3 && artReady()) { // a jump across the map leaves nothing
            const every = half * .20;
            for (g.gone += step; g.gone >= every; g.gone -= every) {
                const back = Math.min(1, (g.gone - every) / step), side = rand(-.55, .55) * half; // spread across her path, evenly along it
                const s = bit(g, g.trail, art.puffs[g.which = (g.which + 1 + Math.floor(rand(0, 3))) % 4], half * rand(1.2, 1.9), {
                    x: at.x - dx * back - dy / step * side, y: at.y - dy * back + dx / step * side,
                    vx: rand(-.05, .05) * half, vy: rand(-.09, .01) * half, turn: rand(-.12, .12), grow: .55, life: rand(1.5, 2.5), peak: rand(.20, .34)
                });
                s.rotation = rand(0, TAU);
                s.tint = g.pearl > .5 ? (Math.random() < .5 ? 0xd2c6ee : 0xfbf4ea) : Math.random() < .5 ? 0xa48ae6 : 0xcdbbf6;
            }
        }
        if (g.walk > .3 && step > 0 && step < half * 3 && g.seen && !wallsBroken) {
            try { wallRipples(g, g.seen, at, half); }
            catch (err) { wallsBroken = true; console.warn(`${MODULE} | Spirit Walk's wall effect failed; it is off until reload, her mist goes on:`, err); }
        }
        if ((g.nextMote -= dt) <= 0) {
            g.nextMote = rand(1.6, 3.4);
            const s = bit(g, g.motes, textures().mote, half * rand(.06, .10), { a: rand(0, TAU), r: rand(.95, 1.12), va: rand(-.05, .05), vr: rand(.03, .06), life: rand(2.8, 4.2), peak: .6 });
            s.blendMode = ADD();
            s.tint = 0xf0d79a;
        }
    }
    g.seen = { ...at };
    for (let i = g.bits.length - 1; i >= 0; i--) {
        const b = g.bits[i];
        b.age += dt;
        const t = b.age / b.life;
        if (t >= 1 || b.s.destroyed) {
            if (!b.s.destroyed) { b.s.parent?.removeChild(b.s); b.s.destroy(); }
            g.bits.splice(i, 1);
            continue;
        }
        if (b.r) { // a mote: kept by its place round her
            b.a += b.va * dt; b.r += b.vr * dt;
            b.s.position.set(x + Math.sin(b.a) * b.r * half, y - Math.cos(b.a) * b.r * half);
        } else {
            b.x += b.vx * dt; b.y += b.vy * dt;
            b.s.position.set(b.x, b.y);
            b.s.rotation += b.turn * dt;
        }
        if (b.ripple) { const u = b.s.shader.uniforms; u.uAge = t; u.uT = g.phase + g.time; u.uA = b.peak * (g.base || 0); continue; }
        b.s.scale.set(b.size * (1 + (b.grow ?? 0) * t));
        b.s.alpha = b.peak * swell(t, .18, .75) * Math.min(1, e * 1.5) * (g.base || 0);
    }
}

function tick() {
    if (!canvas?.ready) return;
    const dt = Math.min(ticker?.deltaMS || 16, 50) / 1000;
    clock += dt;
    const on = allowedNow();
    for (const g of [...spirits.values()]) {
        const want = g.on && on;
        g.k = Math.max(0, Math.min(1, g.k + (want ? dt / IN : -dt / OUT)));
        try { pose(g, dt); } catch (err) {
            console.warn(`${MODULE} | Spirit form failed:`, err);
            try { finish(g); } catch { /* half gone already */ }
            const b = broken.get(g.id) ?? { n: 0, at: 0 }, id = g.id;
            broken.set(id, { n: b.n + 1, at: performance.now() / 1000 });
            if (b.n + 1 < 3) setTimeout(() => { const doc = canvas?.scene?.tokens?.get(id); if (doc) syncSpiritToken(doc, { shown: true }); }, (RETRY * (b.n + 1) + .1) * 1000);
            continue;
        }
        if (!want && g.k <= 0) {
            const actor = canvas.scene?.tokens?.get(g.id)?.actor;
            finish(g);
            if (actor) syncGhostActor(actor); // Bind Heroic Spirit may take over again
        }
    }
}
// A token whose drawing failed is tried again after a pause (once more each time, three tries), until the next scene load.
const broken = new Map(), RETRY = 8;
let wallsBroken = false;
const mayTry = (id) => { const b = broken.get(id); return !b || (b.n < 3 && performance.now() / 1000 - b.at >= RETRY * b.n); };
function start() {
    if (!canvas?.app?.ticker) return;
    ticker?.remove(tick);                                // added anew each time: whatever became of the old one, she moves
    ticker = canvas.app.ticker;
    // NORMAL priority: after Foundry applies its render flags (OBJECTS), before the frame is drawn (LOW).
    ticker.add(tick, null, PIXI.UPDATE_PRIORITY?.NORMAL ?? 0);
}
function stop() {
    ticker?.remove(tick);
    ticker = null;
}

/* ---------------------------------------------------------------- following the documents */

/** `shown`: appear at full strength (a reload, a scene change) instead of gathering. */
export function syncSpiritToken(doc, { shown = false } = {}) {
    if (!doc || !canvas?.ready || doc.parent?.id !== canvas.scene?.id) return;
    const want = wanted(doc), g = spirits.get(doc.id);
    const before = !!g?.on;
    if (g) g.on = want;
    else if (want && mayTry(doc.id)) make(doc.id, shown);
    if (!shown && before !== !!spirits.get(doc.id)?.on && doc.object?.visible) playSpiritSound(want ? "form" : "fade");
}

/** The whole scene. */
export function syncSpiritForms({ shown = false } = {}) {
    if (!canvas?.ready || !canvas.scene) return;
    for (const doc of canvas.scene.tokens.values()) syncSpiritToken(doc, { shown });
}

/** For the FPS test: take every spirit form off this screen for a moment, then put them back as they were. */
export function suspendSpirits(on) {
    if (suspended === !!on) return;
    suspended = !!on;
    if (suspended) for (const g of [...spirits.values()]) finish(g);
    else syncSpiritForms({ shown: true });
}

export function registerSpiritForm() {
    game.settings.register(MODULE, "spiritWalkWall", {
        name: "Spirit Walk: wall effect",
        hint: "What shows when the pinned character passes through a wall in Spirit Walk. Only her owner can change it; everyone in the game sees her choice.",
        scope: "client", config: true, type: String, choices: WALL_CHOICES, default: "both",
        onChange: (value) => {
            const actor = pinnedActor();
            if (actor?.isOwner) actor.setFlag(MODULE, WALL_FLAG, value);
            else ui.notifications?.warn("Only her owner can change Spirit Walk's wall effect.");
        }
    });
    game.keybindings.register(MODULE, "toggleSpiritForm", {
        name: "Toggle spirit form",
        hint: "Turns the pinned character's spirit form (the mist round her token) on or off. Also in the Command Deck's header and the command wheel's Settings.",
        editable: [],
        onDown: () => { toggleSpiritForm(); return true; },
        restricted: false,
        precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
    });
}

export function setupSpiritForms() {
    try {   // the settings list shows what her actor really uses (the choice may have been made on another computer)
        const her = pinnedActor(), kept = her?.isOwner && her.getFlag?.(MODULE, WALL_FLAG);
        if (kept && kept in WALL_CHOICES && kept !== game.settings.get(MODULE, "spiritWalkWall")) game.settings.set(MODULE, "spiritWalkWall", kept);
    } catch { /* not pinned yet */ }
    Hooks.on("updateActor", (actor, changes) => {
        if (!changes?.flags?.[MODULE]) return;
        for (const doc of canvas?.scene?.tokens?.values?.() ?? []) if (doc.actorId === actor.id) syncSpiritToken(doc);
    });
    Hooks.on("updateSetting", (setting) => { if (setting?.key === `${MODULE}.wheelOwner`) setTimeout(() => syncSpiritForms(), 0); });
    Hooks.on("updateToken", (doc, changes) => {
        if (["delta", "actorId", "actorLink"].some(k => k in (changes ?? {}))) setTimeout(() => syncSpiritToken(doc), 0);
    });
    Hooks.on("drawToken", (token) => setTimeout(() => syncSpiritToken(token.document, { shown: true }), 0));
    Hooks.on("refreshToken", (token) => {
        const g = spirits.get(token.document?.id);
        if (g) { try { pose(g, 0); } catch { /* the next frame tries again */ } }
    });
    Hooks.on("deleteToken", (doc) => { const g = spirits.get(doc.id); if (g) finish(g, { restore: false }); });
    const clear = () => {
        for (const g of [...spirits.values()]) try { finish(g, { restore: false }); } catch { /* the canvas has taken it down */ }
        spirits.clear(); broken.clear(); wallsBroken = false; stop();
        if (!artReady()) loading = null;                 // a load that failed gets another chance
    };
    Hooks.on("canvasTearDown", clear);
    Hooks.on("canvasReady", () => {
        // Anything still here was made for the scene before.
        if ([...spirits.values()].some(g => !g.back || g.back.destroyed || g.over.destroyed || g.front.destroyed)) clear();
        syncSpiritForms({ shown: true });
        if (spirits.size) start();
        setTimeout(() => syncSpiritForms({ shown: true }), 1500);   // and whoever wasn't ready yet
    });
    if (canvas?.ready) syncSpiritForms({ shown: true });
}
