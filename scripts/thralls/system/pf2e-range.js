// PF2e range on the canvas, in one place: which squares a spell measured "within N feet" of a creature reaches.
// Used by every summon placement (the click check and the distance label), its range line
// (placement-look.js) and its gloom (nightmare-field.js), so all three agree square for square.
//
// Square grids, the PF2e rule: distance is counted from the creature's space (every square it occupies) to the
// target's space, square by square. Diagonals alternate 5 and 10 feet (1st 5, 2nd 10, 3rd 5 ...), so for gaps of
// dx and dy squares between the two spaces the distance is max(dx, dy) + floor(min(dx, dy) / 2) squares (the
// same count as Foundry's ALTERNATING_1 diagonals, which the PF2e system sets). "Within 60 ft" is that x 5 <= 60.
// On a Medium caster the reachable squares make a stepped octagon, not a square.
//
// Hex grids and gridless scenes: a circle. A target is in range when its centre is within the range of her
// space's edge (her centre, out by the range plus half her size). Close to what Foundry measures there, and it
// needs no per-cell rule.

/** "square", "hex" or "gridless" for the scene on the canvas. */
export function gridKind() {
    const grid = globalThis.canvas?.grid;
    if (!grid) return "square";
    if (grid.isGridless === true) return "gridless";
    if (grid.isHexagonal === true) return "hex";
    if (grid.isSquare === true) return "square";
    const T = globalThis.CONST?.GRID_TYPES;
    const type = grid.type ?? canvas.scene?.grid?.type;
    if (T && type !== undefined) {
        if (type === T.GRIDLESS) return "gridless";
        if (type !== T.SQUARE) return "hex";
    }
    return "square";
}

/** Squares in feet for this scene. */
export const gridFeet = () => globalThis.canvas?.scene?.grid?.distance || canvas?.dimensions?.distance || 5;

/** PF2e squares between two spaces `dx` and `dy` squares apart (diagonals 5/10/5 ...). */
export const pf2eSquares = (dx, dy) => Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2);

/** The squares a top-left point and a size (in squares) cover: { i0, j0, i1, j1 } (columns i, rows j, inclusive). */
export function spaceAt(x, y, w = 1, h = w, grid = canvas.grid.size) {
    const i0 = Math.floor((x + grid * 0.01) / grid), j0 = Math.floor((y + grid * 0.01) / grid);
    return { i0, j0, i1: i0 + Math.max(1, Math.round(w)) - 1, j1: j0 + Math.max(1, Math.round(h)) - 1 };
}
/** A token document's space. */
export const spaceOf = (doc, grid = canvas.grid.size) => spaceAt(doc.x, doc.y, doc.width || 1, doc.height || 1, grid);

/** PF2e distance in feet between two spaces (square grids). */
export function spaceFeet(a, b, feet = gridFeet()) {
    const dx = Math.max(0, b.i0 - a.i1, a.i0 - b.i1);
    const dy = Math.max(0, b.j0 - a.j1, a.j0 - b.j1);
    return pf2eSquares(dx, dy) * feet;
}

/**
 * The range around a token: `doc` (her token document, or { x, y, width, height }), `rangeFeet`, and the
 * footprint (in squares) of what is placed. Returns a shape every caller can use:
 *   kind         "squares" or "circle"
 *   centre       her centre, canvas pixels
 *   feetTo(x, y) the distance in feet to a footprint whose top-left is (x, y), as the rule counts it
 *   allows(x, y) whether a footprint there is within range
 *   cells        squares: a Set of "i,j" for every square some allowed footprint covers (the area)
 *   radius       circle: the reach of a footprint's centre, canvas pixels
 */
export function rangeShape(doc, rangeFeet, { footprint = 1 } = {}) {
    const grid = canvas.grid.size, feet = gridFeet();
    const w = doc.width || 1, h = doc.height || 1;
    const centre = { x: doc.x + (w * grid) / 2, y: doc.y + (h * grid) / 2 };
    const f = Math.max(1, Math.round(footprint));
    if (gridKind() !== "square") {
        const radius = (rangeFeet / feet) * grid + (Math.max(w, h) * grid) / 2;
        const off = (f * grid) / 2;
        const feetTo = (x, y) => Math.max(0, Math.hypot(x + off - centre.x, y + off - centre.y) - (Math.max(w, h) * grid) / 2) / grid * feet;
        return { kind: "circle", centre, radius, feet: rangeFeet, doc, feetTo, allows: (x, y) => feetTo(x, y) <= rangeFeet + 1e-6 };
    }
    const me = spaceOf(doc, grid);
    const feetTo = (x, y) => spaceFeet(me, spaceAt(x, y, f, f, grid), feet);
    const allows = (x, y) => feetTo(x, y) <= rangeFeet + 1e-6;
    // Every footprint top-left within reach, then the squares they cover.
    const R = Math.floor(rangeFeet / feet + 1e-6);
    const cells = new Set();
    for (let j = me.j0 - R - f + 1; j <= me.j1 + R; j++) {
        for (let i = me.i0 - R - f + 1; i <= me.i1 + R; i++) {
            const t = { i0: i, j0: j, i1: i + f - 1, j1: j + f - 1 };
            if (spaceFeet(me, t, feet) > rangeFeet + 1e-6) continue;
            for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) cells.add(`${i + a},${j + b}`);
        }
    }
    return { kind: "squares", centre, me, feet: rangeFeet, doc, feetTo, allows, cells };
}

/** The outer border of a set of squares as merged straight runs: [{ x1, y1, x2, y2, nx, ny }] in squares, n pointing in. */
export function cellOutline(cells) {
    const has = (i, j) => cells.has(`${i},${j}`);
    const runs = { top: new Map(), bottom: new Map(), left: new Map(), right: new Map() };
    const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    for (const key of cells) {
        const [i, j] = key.split(",").map(Number);
        if (!has(i, j - 1)) push(runs.top, j, i);
        if (!has(i, j + 1)) push(runs.bottom, j + 1, i);
        if (!has(i - 1, j)) push(runs.left, i, j);
        if (!has(i + 1, j)) push(runs.right, i + 1, j);
    }
    const out = [];
    const merge = (m, make) => {
        for (const [k, list] of m) {
            list.sort((a, b) => a - b);
            let s = list[0], e = list[0];
            for (let n = 1; n <= list.length; n++) {
                if (n < list.length && list[n] === e + 1) { e = list[n]; continue; }
                out.push(make(k, s, e + 1));
                if (n < list.length) s = e = list[n];
            }
        }
    };
    merge(runs.top, (y, a, b) => ({ x1: a, y1: y, x2: b, y2: y, nx: 0, ny: 1 }));
    merge(runs.bottom, (y, a, b) => ({ x1: a, y1: y, x2: b, y2: y, nx: 0, ny: -1 }));
    merge(runs.left, (x, a, b) => ({ x1: x, y1: a, x2: x, y2: b, nx: 1, ny: 0 }));
    merge(runs.right, (x, a, b) => ({ x1: x, y1: a, x2: x, y2: b, nx: -1, ny: 0 }));
    return out;
}

/**
 * A smooth, slightly wavering closed curve for drawing a range (the line and the gloom), so neither reads as
 * steps. It is a radius per angle around the shape's centre (the in-range area is star-shaped from there):
 * the stepped edge, smoothed so it runs between the inner and outer corners of each step, with a little
 * low-frequency waviness; then corrected until every in-range square's centre is inside it and every
 * out-of-range square's centre outside, by at least `margin` squares. Clicks never use it: they stay per square.
 * Returns { cx, cy, N, R, radiusAt(angle), inside(x, y), points } (squares; points in canvas pixels).
 */
export function rangeContour(shape, { samples = 360, wave = .1, margin = .3, seed = 0 } = {}) {
    const grid = canvas.grid.size, cx = shape.centre.x / grid, cy = shape.centre.y / grid, N = samples;
    const R = new Float64Array(N), TAU = Math.PI * 2;
    const radiusAt = (a) => {
        let u = ((a % TAU) + TAU) % TAU / TAU * N;
        const i = Math.floor(u) % N, k = u - Math.floor(u);
        return R[i] * (1 - k) + R[(i + 1) % N] * k;
    };
    if (shape.kind !== "squares") {
        R.fill(shape.radius / grid);
    } else {
        const has = (x, y) => shape.cells.has(`${Math.floor(x)},${Math.floor(y)}`);
        // The stepped edge along each ray (the area only grows outward along a ray from her space).
        const edge = new Float64Array(N);
        let mean = 0;
        for (let k = 0; k < N; k++) {
            const a = (k / N) * TAU, dx = Math.cos(a), dy = Math.sin(a);
            let r = 0;
            while (r < 400 && has(cx + dx * (r + .5), cy + dy * (r + .5))) r += .5;   // near it in big steps (the area has no gaps along a ray)
            while (r < 400 && has(cx + dx * (r + .02), cy + dy * (r + .02))) r += .02;
            edge[k] = r; mean += r;
        }
        mean /= N;
        // Smooth over about a square and a half of arc.
        const sigma = Math.max(1, (1.5 / Math.max(1, mean)) / TAU * N), half = Math.ceil(sigma * 3);
        const wts = [];
        for (let j = -half; j <= half; j++) wts.push(Math.exp(-(j * j) / (2 * sigma * sigma)));
        const sum = wts.reduce((a, b) => a + b, 0);
        for (let k = 0; k < N; k++) {
            let v = 0;
            for (let j = -half; j <= half; j++) v += edge[(k + j + N) % N] * wts[j + half];
            R[k] = v / sum;
        }
        // A little hand-drawn waviness, the same on every client for the same shape.
        const ph = (seed + cx * 1.7 + cy * 2.3) % TAU;
        for (let k = 0; k < N; k++) {
            const a = (k / N) * TAU;
            R[k] += wave * (Math.sin(a * 3 + ph) * .6 + Math.sin(a * 5 + ph * 2.1) * .4);
        }
        // Every square centre near the edge on its own side of the curve.
        const near = [];
        for (const key of shape.cells) {
            const [i, j] = key.split(",").map(Number);
            for (const [a, b] of [[i, j], [i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1], [i + 1, j + 1], [i - 1, j - 1], [i + 1, j - 1], [i - 1, j + 1]]) {
                const inn = shape.cells.has(`${a},${b}`);
                const nb = [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]].some(([p, q]) => shape.cells.has(`${p},${q}`) !== inn);
                if (nb) near.push([a + .5 - cx, b + .5 - cy, inn]);
            }
        }
        const bump = (a, h) => {
            const c = ((a % TAU) + TAU) % TAU / TAU * N, w = Math.max(1.2, sigma * .5);
            for (let j = Math.floor(c - 3 * w); j <= Math.ceil(c + 3 * w); j++) {
                const d = j - c;
                R[(j % N + N) % N] += h * Math.exp(-(d * d) / (2 * w * w));
            }
        };
        for (let pass = 0; pass < 60; pass++) {
            let bad = 0;
            for (const [x, y, inn] of near) {
                const a = Math.atan2(y, x), r = Math.hypot(x, y), at = radiusAt(a);
                if (inn && at < r + margin) { bump(a, (r + margin - at) * 1.15 + .01); bad++; }
                else if (!inn && at > r - margin) { bump(a, -((at - r + margin) * 1.15 + .01)); bad++; }
            }
            if (!bad) break;
        }
    }
    const points = [];
    for (let k = 0; k < N; k++) {
        const a = (k / N) * TAU;
        points.push((cx + Math.cos(a) * R[k]) * grid, (cy + Math.sin(a) * R[k]) * grid);
    }
    const inside = (x, y) => { const dx = x - cx, dy = y - cy; return Math.hypot(dx, dy) < radiusAt(Math.atan2(dy, dx)); };
    return { cx, cy, N, R, radiusAt, inside, points };
}

/** How well a contour keeps the rule: square centres on the wrong side of it (0 and 0 is right). */
export function contourCheck(shape, contour, pad = 3) {
    let inBad = 0, outBad = 0, inCount = 0, minIn = Infinity, minOut = Infinity;
    const keys = [...shape.cells].map(k => k.split(",").map(Number));
    const xs = keys.map(k => k[0]), ys = keys.map(k => k[1]);
    for (let j = Math.min(...ys) - pad; j <= Math.max(...ys) + pad; j++) for (let i = Math.min(...xs) - pad; i <= Math.max(...xs) + pad; i++) {
        const x = i + .5 - contour.cx, y = j + .5 - contour.cy, gap = contour.radiusAt(Math.atan2(y, x)) - Math.hypot(x, y);
        if (shape.cells.has(`${i},${j}`)) { inCount++; minIn = Math.min(minIn, gap); if (gap <= 0) inBad++; }
        else { minOut = Math.min(minOut, -gap); if (gap >= 0) outBad++; }
    }
    return { inCount, inBad, outBad, minIn, minOut };
}

/* ------------------------------------------------------------------ range modifiers */

// Toggles that change a summon's range (Reach of the Dead, a feat, an item...) hook in here, so every summon's
// line, field, label, click check and (for the Nightmare) gloom pick the change up together, with no edit to
// the spells. system/reach-of-the-dead.js is one.
const MODIFIERS = [];

/**
 * Register `fn(ctx)`, called for every summon range casterRange() builds, in the order registered.
 *   ctx: { actor, spell, baseFeet, feet, footprint, source }
 *        spell     the summon's id ("create-thrall", "perfected-thrall", "skeletal-lancer", "conglomerate",
 *                  "living-graveyard", "bloody-tendril", "recurring-nightmare")
 *        feet      the range so far (after earlier modifiers); baseFeet the spell's own range
 *        source    the token document measured from (her token, or what an earlier modifier chose)
 * Return nothing to leave it, or any of:
 *   { bonusFeet }          add to the range (e.g. +30)
 *   { feet }               replace the range
 *   { source }             measure from another token document instead (its space and size count, as hers would)
 *   { sources: [doc...] }  several possible sources (a square is in range when any of them reaches it; the one
 *                          used is the nearest that reaches it, ties to the earliest in the list)
 *   { via, onCommit(doc) } a name for the label ("from <doc.name>") and what to do with the source used once a
 *                          summon is on the board (shape.spend)
 * Returns a function that unregisters it.
 */
export function registerRangeModifier(fn) {
    if (typeof fn !== "function") return () => {};
    MODIFIERS.push(fn);
    return () => { const i = MODIFIERS.indexOf(fn); if (i >= 0) MODIFIERS.splice(i, 1); };
}

const isDoc = (d) => d && Number.isFinite(d.x) && Number.isFinite(d.y);

/**
 * The range a summon placed by `actor` uses: from her first token on the scene, `rangeFeet` for a footprint
 * `footprint` squares across (or from `from`, another token document, e.g. the thrall Reach of the Dead goes
 * through; `via` names why and `onCommit(doc)` runs once a summon is on the board), after the registered modifiers. Null without a source. Besides rangeShape's
 * fields the shape has
 *   feet, baseFeet, spell, doc  the final range, the spell's own, its id, the (first) source document
 *   sources                     one rangeShape per source (one, unless a modifier gave several)
 *   sourceFor(x, y)             the source shape a footprint there is measured from
 *   via                         set when a modifier moved the source (the label then says "from <name>")
 *   commit(x, y)                call once a click there is accepted: narrows the shape to the source used;
 *                               returns its document. Costs nothing yet
 *   spend()                     call once a summon is really on the board: runs the modifier's onCommit with the
 *                               source used (once)
 *   version                     bumped when commit narrows it (the range line redraws)
 */
export function casterRange(actor, rangeFeet, footprint = 1, { spell = null, from = null, via = null, onCommit = null } = {}) {
    let sources = [isDoc(from) ? from : (actor?.getActiveTokens?.()[0]?.document ?? null)].filter(isDoc), feet = rangeFeet;
    for (const fn of MODIFIERS) {
        try {
            const m = fn({ actor, spell, baseFeet: rangeFeet, feet, footprint, source: sources[0] ?? null });
            if (!m || typeof m !== "object") continue;
            if (isDoc(m.source)) sources = [m.source];
            if (Array.isArray(m.sources) && m.sources.some(isDoc)) sources = m.sources.filter(isDoc);
            if (Number.isFinite(m.feet)) feet = Math.max(0, m.feet);
            if (Number.isFinite(m.bonusFeet)) feet = Math.max(0, feet + m.bonusFeet);
            if (m.via) via = String(m.via);
            if (typeof m.onCommit === "function") onCommit = m.onCommit;
        } catch (err) { console.warn("elouise-toolbox | range modifier failed", err); }
    }
    if (!sources.length) return null;
    const shapes = sources.map((d) => rangeShape(d, feet, { footprint }));
    const pick = (x, y) => {
        let best = null, bf = Infinity, near = shapes[0], nf = Infinity;
        for (const s of shapes) {
            const f = s.feetTo(x, y);
            if (f < nf - 1e-6) { near = s; nf = f; }
            if (s.allows(x, y) && f < bf - 1e-6) { best = s; bf = f; }
        }
        return best ?? near;
    };
    const shape = shapes.length === 1 ? Object.assign({}, shapes[0]) : {
        kind: shapes[0].kind, centre: shapes[0].centre, me: shapes[0].me, radius: shapes[0].radius,
        feetTo: (x, y) => pick(x, y).feetTo(x, y),
        allows: (x, y) => shapes.some((s) => s.allows(x, y)),
        cells: shapes[0].cells ? new Set(shapes.flatMap((s) => [...s.cells])) : undefined
    };
    let committed = null, spent = false;
    Object.assign(shape, {
        feet, baseFeet: rangeFeet, spell, via, version: 0, sources: shapes,
        doc: shapes[0].doc,
        sourceFor: (x, y) => pick(x, y),
        commit(x, y) {
            if (committed) return committed.doc;
            committed = pick(x, y);
            if (shapes.length > 1) {
                shapes.splice(0, shapes.length, committed);
                Object.assign(shape, { centre: committed.centre, me: committed.me, radius: committed.radius, cells: committed.cells, doc: committed.doc });
                shape.version++;
            }
            return committed.doc;
        },
        spend() {
            if (spent || !committed) return;
            spent = true;
            if (onCommit) { try { onCommit(committed.doc); } catch (err) { console.warn("elouise-toolbox | range source not spent", err); } }
        }
    });
    return shape;
}
