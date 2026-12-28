/**
 * Toast notifications filtered by the per-user "notificationLevel" client setting:
 *   all        every message
 *   important  warnings and errors (default)
 *   errors     errors only
 *   none       nothing (suppressed messages are still logged to the console)
 * Pass { force: true } (or use notifyForce) for messages the user must see to act, such as
 * placement instructions and permission denials.
 */
const RANK = { info: 0, warn: 1, error: 2 };
const MIN = { all: 0, important: 1, errors: 2, none: 3 };
const DEDUPE_MS = 1500;
const recent = new Map();

function currentLevel() {
    try {
        return game.settings.get("elouise-toolbox", "notificationLevel") || "important";
    } catch (err) {
        return "important"; // setting not registered yet
    }
}

export function notify(level, msg, opts = {}) {
    // The same toast fired repeatedly (e.g. from a loop) shows once.
    const key = `${level}|${msg}`;
    const now = Date.now();
    if (now - (recent.get(key) ?? 0) < DEDUPE_MS) return;
    recent.set(key, now);
    if (recent.size > 50) for (const [k, t] of recent) if (now - t > DEDUPE_MS) recent.delete(k);

    if (opts.force || RANK[level] >= (MIN[currentLevel()] ?? 1)) return ui.notifications[level](msg, opts);
    console.debug(`elouise-toolbox | ${level}: ${msg}`);
}

export const notifyForce = (level, msg, opts = {}) => notify(level, msg, { ...opts, force: true });

/**
 * Run a Command Deck action and turn a failure into a toast. A player who can't update a thrall's
 * items (they don't own it) gets a plain explanation instead of a silent console error.
 */
export async function guardAction(fn) {
    try {
        return await fn();
    } catch (err) {
        console.error("Necromancer Thrall Helper | action failed:", err);
        const denied = /lacks permission|permission/i.test(err?.message ?? "");
        notifyForce("error", denied
            ? "You don't own this thrall. Ask the GM to give you ownership."
            : `That action failed: ${err?.message ?? err}`);
    }
}


// --- Placement hints: a small label that follows the cursor instead of a toast ---
const HINT_TIMEOUT_MS = 20000;
let hintEl = null;
let hintText = null;
let hintTimer = null;
let hintObserver = null;
let pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

// Above the pointer and a little to the right. The placement label on the canvas sits under the
// footprint, which starts at or above the pointer's square, so the two never share a place. Only when
// there is no room above does the hint drop below, well to the right.
function positionHint() {
    if (!hintEl) return;
    const w = hintEl.offsetWidth, h = hintEl.offsetHeight;
    const above = pointer.y - h - 14 >= 4;
    const x = Math.min(pointer.x + (above ? 14 : 30), window.innerWidth - w - 4);
    const y = above ? pointer.y - h - 14 : Math.min(pointer.y + 26, window.innerHeight - h - 4);
    hintEl.style.transform = `translate(${Math.round(Math.max(4, x))}px, ${Math.round(Math.max(4, y))}px)`;
}

/** Fades are skipped with the system's reduced motion or the deck's "Quiet". */
function hintMotion() {
    try { if (game.settings.get("elouise-toolbox", "deckQuiet")) return false; } catch (err) { /* not registered yet */ }
    return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

document.addEventListener("pointermove", (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    positionHint();
}, { passive: true, capture: true });

const onHintKey = (e) => { if (e.key === "Escape") clearPlacementHint(); };
const onHintPointer = (e) => { if (e.button === 2) clearPlacementHint(); };

/**
 * Show placement instructions next to the cursor. It is cleared when the placement code resets the
 * body cursor (every placement flow does when it finishes or is cancelled), on Escape, on
 * right-click, or after 20 seconds. Calling it again updates the text for the next step.
 * At the "all" notification level the message is also shown as a toast.
 */
export function placementHint(msg) {
    if (currentLevel() === "all") notify("info", msg);
    else console.debug(`elouise-toolbox | hint: ${msg}`);
    if (!hintEl) {
        hintEl = document.createElement("div");
        hintEl.className = "necro-placement-hint";
        // Dark glass with a star, the same look as the label on the canvas.
        hintEl.style.cssText = "position: fixed; left: 0; top: 0; z-index: 10000; pointer-events: none; max-width: 260px; "
            + "padding: 6px 14px 7px 31px; border-radius: 17px; border: 1.5px solid transparent; "
            + "background: radial-gradient(1px 1px at 72% 26%, #fff, transparent) padding-box, radial-gradient(1px 1px at 88% 68%, #ffd6f5, transparent) padding-box, "
            + "radial-gradient(1.2px 1.2px at 48% 80%, #cfe8ff, transparent) padding-box, linear-gradient(120deg, #241345f5, #0d0820f7 65%) padding-box, "
            + "linear-gradient(110deg, #ffd98a, #b98cff 55%, #ff9de0) border-box; "
            + "box-shadow: 0 5px 18px #04010fa8, 0 0 18px #9a5cff52; "
            + "color: #f7f1ff; font: 500 13px/1.35 var(--font-primary, Signika, sans-serif); letter-spacing: .2px; "
            + "text-shadow: 0 1px 2px #0d0820; opacity: 0; transition: opacity 150ms ease-out;";
        hintText = document.createElement("span");
        const star = document.createElement("span");
        star.textContent = "\u2726";
        star.style.cssText = "position: absolute; left: 12px; top: 5px; color: #ffe0a0; text-shadow: 0 0 9px #ffc96a;";
        hintEl.append(star, hintText);
        document.body.appendChild(hintEl);
        if (hintMotion()) requestAnimationFrame(() => { if (hintEl) hintEl.style.opacity = "1"; });
        else { hintEl.style.transition = "none"; hintEl.style.opacity = "1"; }
        document.addEventListener("keydown", onHintKey, true);
        document.addEventListener("pointerdown", onHintPointer, true);
        hintObserver = new MutationObserver(() => { if (document.body.style.cursor !== "crosshair") clearPlacementHint(); });
        hintObserver.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    }
    hintText.textContent = msg;
    positionHint();
    clearTimeout(hintTimer);
    hintTimer = setTimeout(clearPlacementHint, HINT_TIMEOUT_MS);
}

export function clearPlacementHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    hintObserver?.disconnect();
    hintObserver = null;
    const el = hintEl;
    hintEl = null;
    if (el && hintMotion()) {
        el.style.opacity = "0";
        setTimeout(() => el.remove(), 170);
    } else el?.remove();
    document.removeEventListener("keydown", onHintKey, true);
    document.removeEventListener("pointerdown", onHintPointer, true);
}
