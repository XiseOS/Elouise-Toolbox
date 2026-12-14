// Smoother token movement. While a token walks, Foundry works out its sight and light again on every single frame, and
// then asks of every token and door on the map whether it can be seen now; modules add their own checks to each. On a map
// with many walls that takes longer than all the drawing (the FPS test on the owner's map: 165 frames a second standing,
// 94 walking, 165 again with only this left out). The token moves a few pixels between two frames, so nothing new is seen.
//
// So during a walk this is done at most RATE times a second, and always once more, in full, where the walk ends. The
// token itself still moves on every frame. Nothing but this screen's drawing changes: rules, positions and the final
// sight are Foundry's own. Client setting "smoothWalk".

const MODULE = "elouise-toolbox";
const RATE = 30;                 // times a second
const GAP = 1000 / RATE - 2;     // ms; a little less, so a frame that comes a hair early still counts

let on = true;
/** Switch it on or off at once (the setting, and the FPS test's comparison). */
export function smoothWalk(value) { on = !!value; }
export const isSmoothWalk = () => on;

let frame = null;                // the token and animation whose frame is being applied right now
const walks = new WeakMap();     // animation context -> { last, owed }

/** Foundry applies one frame of a token's animation. */
function onFrame(token, context, proceed) {
    const outer = frame;
    frame = { token, context };
    try { return proceed(); } finally { frame = outer; }
}

/** Foundry wants a token's sight and light worked out again. False: not now, this frame can do without. */
function dueNow(token, options) {
    const context = frame?.token === token ? frame.context : null;
    if (!on || !context || options?.deleted) return true;
    if (!Array.isArray(context.postAnimate)) return true;
    const now = performance.now();
    let walk = walks.get(context);
    if (!(context.time < context.duration) && !context.chain?.length) {                 // the last frame: always
        if (walk) walk.owed = false;
        return true;
    }
    if (!walk) {
        walks.set(context, walk = { last: -Infinity, owed: false });
        // A walk that is cut short, or goes over into the next leg, still owes the sight from where it stopped.
        context.postAnimate.push(() => { if (walk.owed && !token.destroyed) { walk.owed = false; token.initializeSources(); } });
    }
    walk.owed = now - walk.last < GAP;
    if (walk.owed) return false;
    walk.last = now;
    return true;
}

export function registerSmoothWalk() {
    game.settings.register(MODULE, "smoothWalk", {
        name: "Smoother token movement",
        hint: "While a token walks, its sight is updated 30 times a second instead of on every frame, and once more when it stops. Raises the frame rate a lot on maps with many walls. Only for you.",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        onChange: smoothWalk
    });
}

export function setupSmoothWalk() {
    smoothWalk(game.settings.get(MODULE, "smoothWalk"));
    const proto = CONFIG.Token.objectClass.prototype, path = "CONFIG.Token.objectClass.prototype.";
    if (game.modules.get("lib-wrapper")?.active && globalThis.libWrapper) {
        libWrapper.register(MODULE, `${path}_onAnimationUpdate`, function (wrapped, changed, context, ...rest) {
            return onFrame(this, context, () => wrapped(changed, context, ...rest));
        }, "WRAPPER");
        libWrapper.register(MODULE, `${path}initializeSources`, function (wrapped, ...args) {
            if (dueNow(this, args[0])) return wrapped(...args);
        }, "MIXED");
        return;
    }
    const update = proto._onAnimationUpdate, sources = proto.initializeSources;
    proto._onAnimationUpdate = function (changed, context, ...rest) { return onFrame(this, context, () => update.call(this, changed, context, ...rest)); };
    proto.initializeSources = function (...args) { if (dueNow(this, args[0])) return sources.apply(this, args); };
}
