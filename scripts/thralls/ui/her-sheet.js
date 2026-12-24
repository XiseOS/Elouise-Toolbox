// Elouise's own character sheet: PF2e's sheet and layout, redrawn, with an Overview tab on top.
//
// Only the pinned character (ui/wheel-pin.js) has it, and only on her player's and the GM's screens; every other sheet,
// and hers on any other player's screen, stays PF2e's. It is not a sheet of its own: PF2e's CharacterSheetPF2e gets another
// template (templates/sheet/) for her, so its rolls, editing, drag and drop, and what other modules add to it, keep
// working as they are. A button in the title bar goes back to PF2e's look until the sheet is closed; the client setting
// "herSheet" turns ours off for good.
//
// Ours on top of PF2e: Hurt / Heal / Temp beside her Hit Points, a box that finds anything on the sheet and uses it,
// stars that keep things "At hand", her grave spells ready to cast, her thralls on the scene and raising them,
// and her conditions and effects in the sidebar. Anything used from there presses PF2e's own button for it.

import { breathe, enliven, rest } from "./her-living.js";
import { pinnedActor, isPinnedPlayer } from "./wheel-pin.js";
import { getActorThrallTokens } from "../spells/spell-helpers.js";
import { bindSummonThrallButtons } from "../spells/summon-thrall.js";
import { tokenPortrait } from "../system/thrall-manager.js";
import { raiseLabel } from "../system/puppeteer.js";
import { bindCasting, ownSpell } from "./sheet-casting.js";
import { bindFeatLinks } from "./sheet-feat-links.js";
import { placingNow } from "../system/socket.js";
import { reducedMotion } from "../system/canvas-fx.js";

const MODULE = "elouise-toolbox";
const ROOT = `modules/${MODULE}/templates/sheet/`;
const TEMPLATES = ["sheet", "hero", "rail", "home"].map(n => `${ROOT}${n}.hbs`);
const ART = `modules/${MODULE}/assets/sheet/`;
const artUrl = () => `${foundry.utils.getRoute(ART)}/`; // getRoute takes the last slash off
const DIE = "icons/svg/d20-black.svg";
const STARS = "sheetStars";                  // actor flag: what she keeps at hand
const HOME = "elouise";                      // our tab
const SIZE = { width: 1000, height: 880 }, PLAIN = { width: 750, height: 750 };
const TABS = [["elouise", "Overview", "house"], ["character", "PF2E.TabCharacterLabel", "her"], ["actions", "PF2E.TabActionsLabel", "scythe"],
    ["inventory", "PF2E.TabInventoryLabel", "satchel"], ["spellcasting", "PF2E.TabSpellbookLabel", "book"], ["crafting", "PF2E.TabCraftingLabel", "flask"],
    ["proficiencies", "PF2E.TabSkillsLabel", "palm"], ["feats", "PF2E.Item.Feat.Plural", "lotus"], ["effects", "PF2E.Item.Effect.Plural", "wisp"],
    ["biography", "PF2E.Biography", "quill"], ["pfs", "PF2E.TabPathfinderSociety", "compass"]];
// The ink study at the foot of each of PF2e's pages.
const STUDIES = { character: "petals", actions: "scythe", inventory: "satchel", spellcasting: "book", crafting: "needle", proficiencies: "quill", feats: "raven", effects: "veil", biography: "willow", pfs: "compass" };

let Sheet = null;                            // PF2e's character sheet class
let ready = false;                           // our templates are loaded
const plain = new WeakSet();                 // sheets switched back to PF2e's look until they close
const worn = new WeakMap();                  // sheet -> what we remember between its renders
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const rootOf = (app) => app?.element?.[0] ?? null;
const share = (n, of) => of > 0 ? Math.max(0, Math.min(1, n / of)) : 0;

/** Is this sheet hers, and is this her player's screen (or the GM's)? */
function hers(app) {
    if (!Sheet || app?.constructor !== Sheet || app.actor?.type !== "character") return false;
    const pin = pinnedActor();
    return !!pin && app.actor.id === pin.id && (game.user.isGM || isPinnedPlayer(game.user, pin));
}

/** Does it wear our look right now? */
function dressed(app) {
    return ready && !plain.has(app) && game.settings.get(MODULE, "herSheet") && hers(app) && !(app.actor.limited && !game.user.isGM);
}

const quiet = () => reducedMotion() || game.settings.get(MODULE, "deckQuiet");
const openSheets = () => Object.values(ui.windows).filter(a => a?.constructor === Sheet && rootOf(a));

function memoOf(app) {
    let memo = worn.get(app);
    if (!memo) worn.set(app, memo = { seen: false, home: false });
    return memo;
}

// ---------------------------------------------------------------------------------------------------- what it shows

// Her grave spells have painted pictures here; any other spell keeps its own.
const PAINTED = new Set(["amalgamate", "bind-heroic-spirit", "blood-infusion", "bloody-tendrils", "blossoming-gore", "bone-burst", "bone-spear", "bony-barrage", "calcification",
    "conglomerate-of-limbs", "dead-weight", "deathly-scream", "dread-mosquito-storm", "flesh-tsunami", "life-tap", "living-graveyard", "muscle-barrier", "necrotic-bomb",
    "perfected-thrall", "reanimate-foe", "recurring-nightmare", "skeletal-lancers", "song-of-the-soul", "create-thrall", "temporary-possession", "zombie-horde", "void-warp"]);

/** The painted picture of a spell, found by its slug or its name ("Create Thrall (Puppeteer)" counts too). */
function painted(spell) {
    for (const text of [spell?.slug ?? spell?.system?.slug, spell?.name?.replace(/\s*\(.*\)$/, "")]) {
        const slug = String(text ?? "").toLowerCase().replace(/'/g, "").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
        if (PAINTED.has(slug)) return `${artUrl()}spell-${slug}.webp`;
    }
    return null;
}

const GLYPHS = { 1: "1", 2: "2", 3: "3", reaction: "R", free: "F", "1 to 3": "1 - 3", "1 to 2": "1 - 2", "2 to 3": "2 - 3" };

function spellTiles(data) {
    const tiles = [], focus = data.data.resources?.focus?.value ?? 0;
    for (const entry of data.spellCollectionGroups?.["known-spells"] ?? []) {
        for (const group of entry.groups ?? []) {
            const cantrip = group.id === "cantrips";
            for (const [slot, it] of (group.active ?? []).entries()) {
                const spell = it?.spell;
                if (!spell || !(entry.isFocusPool || painted(spell) || ownSpell(spell))) continue; // grave spells only: the Spells tab has the rest
                const rank = it.castRank ?? spell.rank;
                tiles.push({
                    id: spell.id, entry: entry.id, rank, group: group.id, slot, slotted: !!entry.isPrepared,
                    name: spell.name, img: painted(spell) ?? spell.img, painted: !!painted(spell), glyph: GLYPHS[String(spell.system?.time?.value ?? "").trim()] ?? "",
                    note: [cantrip ? "Cantrip" : entry.isFocusPool ? "1 Focus" : `Rank ${rank}`, String(spell.system?.range?.value ?? "").replace(/ feet$/, " ft"), spell.defense?.label].filter(Boolean).join(" · "),
                    spent: !!it.expended || (!!entry.isFocusPool && !cantrip && focus < 1)
                });
            }
        }
    }
    return tiles;
}

const counted = (item) => item.badge?.type === "counter" || (item.type === "condition" && item.value != null);

function upon(actor) {
    return [...(actor.conditions?.active ?? []), ...(actor.itemTypes?.effect ?? [])]
        .filter(i => i.isIdentified !== false || game.user.isGM)
        .map(i => ({
            id: i.id, name: i.name.replace(/ \d+$/, "").replace(/^(Spell )?(Effect|Stance|Aura): /, ""), img: i.img, badge: i.badge?.label ?? i.badge?.value ?? i.value ?? "",
            tip: counted(i) ? "Click for one more, right-click for one less" : "Click to show it in chat, right-click to remove it"
        }));
}

function ourData(app, data) {
    const sys = data.data, hp = sys.attributes.hp, max = Math.max(1, hp.max), part = share(hp.value, max);
    return {
        art: ART, url: artUrl(), quiet: quiet(),
        line: [data.heritage?.name ?? data.ancestry?.name, data.class?.name, data.background?.name].filter(Boolean).join("  ·  "),
        tabs: TABS.map(([id, label, icon]) => ({ id, label, icon, hidden: id !== HOME && data.tabVisibility?.[id] === false })),
        xp: share(sys.details.xp.value, sys.details.xp.max).toFixed(3),
        hp: part.toFixed(4), temp: share(hp.temp ?? 0, max).toFixed(4),
        hpState: hp.value <= 0 ? "fallen" : part <= .3 ? "low" : "",
        spells: spellTiles(data), upon: upon(app.actor)
    };
}

// ------------------------------------------------------------------------------------------------ using PF2e's own

/** Press one of PF2e's own buttons, with the same Shift, Ctrl and so on as the click that asked for it. */
function press(button, event) {
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window,
        shiftKey: !!event?.shiftKey, ctrlKey: !!event?.ctrlKey, altKey: !!event?.altKey, metaKey: !!event?.metaKey }));
}

/** Everything on the sheet that can be used: [{ key, name, icon, verb, tab, row, button }]. Read from PF2e's tabs. */
function usables(form) {
    const out = [], seen = new Set();
    const text = (row, sel) => { const el = row.querySelector(sel); return (el?.value ?? el?.textContent ?? "").trim(); };
    const img = (row) => row.querySelector(".item-image img, img")?.getAttribute("src") ?? "";
    const add = (key, row, tab, name, icon, verb, button) => {
        if (!name || !button || seen.has(key)) return;
        seen.add(key);
        out.push({ key, name, icon, verb, tab, row, button });
    };
    for (const a of form.querySelectorAll(".sidebar [data-action=roll-check][data-statistic]:not([data-secret])"))
        add(`skill:${a.dataset.statistic}`, null, null, a.textContent.trim(), DIE, "Roll", a);
    for (const row of form.querySelectorAll(".tab.proficiencies li[data-statistic]"))
        add(`skill:${row.dataset.statistic}`, row, "proficiencies", text(row, ".name"), DIE, `Roll ${text(row, ".modifier")}`, row.querySelector("[data-action=roll-check]"));
    for (const row of form.querySelectorAll(".strikes-list > li[data-strike]:not([hidden])"))
        add(`strike:${text(row, ".name a")}`, row, "actions", text(row, ".name a"), img(row), "Strike", row.querySelector("button[data-action=strike-attack]:not(:disabled)"));
    for (const row of form.querySelectorAll(".tab.actions li.action[data-item-id]")) {
        const use = row.querySelector("[data-action=use-action]");
        add(`item:${row.dataset.itemId}`, row, "actions", text(row, ".name a"), img(row), use ? "Use" : "Show", use ?? row.querySelector("[data-action=item-to-chat]"));
    }
    for (const row of form.querySelectorAll(".tab.spellcasting li.spell[data-cast-rank]"))
        add(`item:${row.dataset.itemId}`, row, "spellcasting", text(row, ".name a"), img(row), "Cast", row.querySelector("[data-action=cast-spell], [data-action=draw-item]"));
    for (const tab of ["feats", "inventory", "effects"]) for (const row of form.querySelectorAll(`.tab.${tab} li[data-item-id]`))
        add(`item:${row.dataset.itemId}`, row, tab, text(row, ".name a"), img(row), "Show", row.querySelector("[data-action=item-to-chat]"));
    return out;
}

/** Open the tab a thing is on and light its row for a moment. */
function showRow(app, it) {
    if (!it.tab || !it.row) return;
    app._tabs[0].activate(it.tab);
    for (const tabs of app._tabs.slice(1)) {                                // the smaller tabs inside a page (encounter, rituals...)
        const panel = it.row.closest(`.tab[data-group="${tabs._nav?.dataset.group}"]`);
        if (panel) tabs.activate(panel.dataset.tab);
    }
    fitStudy(rootOf(app).querySelector("form.elo"));
    it.row.scrollIntoView({ block: "center" });
    it.row.classList.add("elo-lit");
    setTimeout(() => it.row.classList.remove("elo-lit"), 1600);
}

// --------------------------------------------------------------------------------------------------- her Hit Points

async function changeHp(actor, how, n) {
    const hp = actor.system.attributes.hp, temp = hp.temp ?? 0, top = Math.max(0, hp.max - (hp.unrecoverable ?? 0));
    if (how === "hurt") {
        const soaked = Math.min(temp, n);
        return actor.update({ "system.attributes.hp.temp": temp - soaked, "system.attributes.hp.value": Math.max(0, hp.value - (n - soaked)) });
    }
    if (how === "heal") return actor.update({ "system.attributes.hp.value": Math.max(hp.value, Math.min(top, hp.value + n)) });
    if (temp < n) return actor.update({ "system.attributes.hp.temp": n });
    ui.notifications.info(`She already has ${temp} temporary Hit Points.`);
}

function bindHitPoints(app, form) {
    const box = form.querySelector(".elo-amount");
    if (!box) return;
    const memo = memoOf(app);
    box.value = memo.amount ?? "";
    box.addEventListener("input", () => { box.value = box.value.replace(/\D/g, "").slice(0, 4); memo.amount = box.value; });
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); } });
    for (const btn of form.querySelectorAll(".elo-quick [data-elo]")) btn.addEventListener("click", () => {
        const n = Number(box.value);
        if (!n) return box.focus();
        memo.amount = box.value = "";
        changeHp(app.actor, btn.dataset.elo, n).catch(err => {
            console.error(`${MODULE} | Hit Points:`, err);
            ui.notifications.error("Her Hit Points could not be changed.");
        });
    });
}

// ------------------------------------------------------------------------------------------------------- the finder

function bindFinder(app, form) {
    const box = form.querySelector(".elo-find-box"), list = form.querySelector(".elo-found");
    if (!box) return;
    let all = null, hits = [], at = 0;
    const close = () => { list.hidden = true; hits = []; };
    const draw = () => {
        list.hidden = !box.value.trim();
        list.innerHTML = hits.length
            ? hits.map((h, i) => `<a class="hit${i === at ? " on" : ""}" data-i="${i}"><img src="${esc(h.icon)}" alt=""><span>${esc(h.name)}</span><em>${esc(h.verb)}</em>${h.tab ? `<i class="go fa-solid fa-arrow-right" data-tooltip="Show it on its tab"></i>` : ""}</a>`).join("")
            : `<p>Nothing on her sheet is called that.</p>`;
    };
    const look = () => {
        const q = box.value.trim().toLowerCase();
        all ??= usables(form).map(h => ({ ...h, low: h.name.toLowerCase() }));
        const rank = (n) => n.startsWith(q) ? 0 : n.includes(` ${q}`) ? 1 : 2;
        hits = q ? all.filter(h => h.low.includes(q)).sort((a, b) => rank(a.low) - rank(b.low) || a.low.localeCompare(b.low)).slice(0, 8) : [];
        at = 0;
        draw();
    };
    const use = (hit, event, go) => {
        if (!hit) return;
        box.value = "";
        close();
        if (go) showRow(app, hit); else press(hit.button, event);
    };
    box.addEventListener("input", look);
    box.addEventListener("focus", () => { if (box.value) look(); });
    box.addEventListener("blur", () => setTimeout(close, 180));
    box.addEventListener("keydown", (e) => {
        if (!["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key) || (e.key === "Escape" && !box.value)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") { box.value = ""; return close(); }
        if (e.key === "Enter") return use(hits[at], e, false);
        if (!hits.length) return;
        at = (at + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
        draw();
    });
    list.addEventListener("pointerdown", (e) => e.preventDefault());        // keep the focus in the box until the click lands
    list.addEventListener("click", (e) => {
        const hit = e.target.closest(".hit");
        if (!hit) return;
        e.stopPropagation();
        use(hits[Number(hit.dataset.i)], e, !!e.target.closest(".go"));
    });
}

// ------------------------------------------------------------------------------------------------- stars and tiles

const starsOf = (actor) => { const s = actor.getFlag(MODULE, STARS); return Array.isArray(s) ? s : []; };

async function toggleStar(actor, key) {
    const now = starsOf(actor);
    await actor.setFlag(MODULE, STARS, now.includes(key) ? now.filter(k => k !== key) : [...now, key]);
}

function bindStars(app, form) {
    const kept = starsOf(app.actor), all = usables(form);
    for (const it of all) {
        const name = it.row?.querySelector(".name");
        if (!name || it.tab === "effects" || it.key.startsWith("strike:")) continue; // her Strikes are at hand anyway
        const on = kept.includes(it.key), star = document.createElement("a");
        star.className = `elo-star${on ? " on" : ""}`;
        star.dataset.tooltip = on ? "Take it off the Overview" : "Keep it at hand on the Overview";
        star.innerHTML = `<i class="fa-${on ? "solid" : "regular"} fa-star" inert></i>`;
        star.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); toggleStar(app.actor, it.key); });
        if (it.key.startsWith("skill:")) name.after(star); else name.append(star);
    }
    const tiles = form.querySelector(".elo-tiles");
    const shown = [...kept.map(k => all.find(h => h.key === k)).filter(Boolean), ...all.filter(h => h.key.startsWith("strike:")).slice(0, 6)];
    for (const [i, it] of shown.entries()) {
        const li = document.createElement("li");
        li.style.setProperty("--i", i);
        li.innerHTML = `<button type="button" class="elo-tile" data-tooltip="Right-click to see it on its tab"><img src="${esc(it.icon)}" alt=""${it.icon.includes(`${ART}spell-`) ? ` class="painted"` : ""}><b>${esc(it.name)}</b><small>${esc(it.verb)}</small></button>`;
        li.firstChild.addEventListener("click", (e) => { e.stopPropagation(); press(it.button, e); });
        li.firstChild.addEventListener("contextmenu", (e) => { e.preventDefault(); showRow(app, it); });
        tiles.append(li);
    }
    form.querySelector(".elo-hand").classList.toggle("bare", !kept.length);
}

// ---------------------------------------------------------------------------------------------------- her thralls

function drawThralls(app) {
    const form = rootOf(app)?.querySelector("form.elo"), list = form?.querySelector(".elo-company");
    if (!list) return;
    for (const n of [1, 2]) form.querySelector(`[data-raise="${n}"]`).textContent = raiseLabel(app.actor, n);
    const look = (canvas?.ready ? getActorThrallTokens(app.actor, { includeReanimated: true }) : []).map(t => {
        const hp = t.actor?.system?.attributes?.hp;
        return { id: t.id, name: t.name, img: tokenPortrait(t) || "icons/svg/mystery-man.svg", hp: hp?.value ?? 0, max: hp?.max ?? 0 };
    });
    const key = JSON.stringify(look);
    if (list.dataset.look === key) return;
    const before = list.dataset.look ? new Set([...list.children].map(li => li.dataset.token)) : null;
    list.dataset.look = key;
    list.innerHTML = look.map((t, i) => `<li data-token="${t.id}" class="${before && !before.has(t.id) ? "new" : ""}" style="--i:${i}"><a data-tooltip="Click to select it and look there. Shift+click adds it to the selection."><img src="${esc(t.img)}" alt=""><span><b>${esc(t.name)}</b><i class="bar" style="--hp:${share(t.hp, t.max).toFixed(3)}"></i></span><small>${t.hp}/${t.max}</small></a></li>`).join("");
    form.querySelector(".elo-thralls .count").textContent = look.length || "";
    form.querySelector(".elo-thralls").classList.toggle("none", !look.length);
}

let thrallTimer = 0;
/** Thralls came, went or were hurt: redraw only that list, a moment later. */
function thrallsChanged() {
    thrallTimer ||= setTimeout(() => {
        thrallTimer = 0;
        for (const app of openSheets()) if (dressed(app)) drawThralls(app);
    }, 200);
}

/** While thralls are being placed the sheet folds away, so the map is free; it comes back afterwards. */
let folding = null;
function foldWhilePlacing(app) {
    clearInterval(folding);
    if (app._minimized) return;
    const start = performance.now();
    let folded = false;
    folding = setInterval(() => {
        const busy = placingNow() || document.body.style.cursor === "crosshair";
        if (busy && !folded) { folded = true; app.minimize(); }
        else if (folded && !busy) { clearInterval(folding); if (rootOf(app)) app.maximize(); }
        else if (!folded && performance.now() - start > 20000) clearInterval(folding);
    }, 150);
}

function bindThralls(app, form) {
    bindSummonThrallButtons({ necroId: app.actor.id }, form);
    for (const b of form.querySelectorAll(".spawn-btn")) b.addEventListener("click", () => foldWhilePlacing(app));
    form.querySelector("[data-elo=deck]").addEventListener("click", async () => {
        const open = foundry.applications.instances.get("thrall-command-deck");
        if (open?.rendered) return open.bringToFront();
        const { ThrallCommandDeck } = await import("./command-deck.js");
        new ThrallCommandDeck(app.actor.id).render(true);
    });
    const list = form.querySelector(".elo-company");
    const rowOf = (e) => e.target.closest?.("[data-token]"), tokenOf = (e) => canvas?.tokens?.get(rowOf(e)?.dataset.token);
    list.addEventListener("click", (e) => {
        const token = tokenOf(e);
        if (!token) return;
        token.control({ releaseOthers: !e.shiftKey });
        canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 400 });
    });
    for (const [type, fn] of [["pointerover", "_onHoverIn"], ["pointerout", "_onHoverOut"]]) list.addEventListener(type, (e) => {
        const token = tokenOf(e);
        if (token?.isVisible && !token.controlled && !rowOf(e).contains(e.relatedTarget)) token[fn](e);
    });
    drawThralls(app);
}

// --------------------------------------------------------------------------------------------- conditions, effects

function bindUpon(app, form) {
    const act = async (e, less) => {
        const id = e.target.closest("[data-elo=upon]")?.dataset.item;
        const item = id && (app.actor.items.get(id) ?? app.actor.conditions?.active?.find(c => c.id === id));
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        if (item.type === "condition" && (less || counted(item))) return less ? app.actor.decreaseCondition(item.slug) : app.actor.increaseCondition(item.slug);
        if (counted(item)) return less ? item.decrease() : item.increase();
        return less ? app.deleteItem(item, e) : item.toMessage(e);
    };
    const list = form.querySelector(".elo-upon");
    list?.addEventListener("click", (e) => act(e, false));
    list?.addEventListener("contextmenu", (e) => act(e, true));
}

// ------------------------------------------------------------------------------------------------------- movement

const night = () => !!game.settings.get(MODULE, "herSheetNight");

/** One page: its paper, her emblem in it like a watermark, and the drawing of her moving on it. */
function makePage(dark, still) {
    const page = document.createElement("div"), name = `${artUrl()}her-${dark ? "dark" : "light"}`;
    page.className = `page ${dark ? "night" : "day"}`;
    const her = document.createElement(still ? "img" : "video");
    if (still) her.src = `${name}.webp`;
    else {
        Object.assign(her, { muted: true, loop: true, autoplay: true, preload: "auto", playsInline: true, disablePictureInPicture: true, poster: `${name}.webp`, src: `${name}.webm` });
        const go = () => { if (her.isConnected && her.paused) her.play().catch(() => {}); };   // where it can't play, the still drawing shows
        for (const event of ["canplay", "seeked", "pause"]) her.addEventListener(event, () => setTimeout(go));
        setTimeout(go);                                                    // a film that isn't on the page yet won't start
    }
    const place = document.createElement("div");
    place.className = "her";
    place.append(her);
    const emblem = document.createElement("i");
    emblem.className = "emblem";
    page.append(emblem);                                                       // under the mist and under her
    if (!still) for (const way of ["near", "away"]) {                          // two sheets of mist drift past each other
        const mist = document.createElement("i");
        mist.className = `mist ${way}`;
        page.append(mist);
    }
    page.append(place);
    return page;
}

/** The paper lies under the whole window, outside what PF2e redraws, so her drawing never starts over. */
function layPaper(app, root) {
    const still = quiet(), dark = night(), kind = `${still}`, hp = app.actor.system.attributes.hp;
    let pages = root.querySelector(":scope > .elo-pages");
    if (pages?.dataset.kind !== kind) { pages?.remove(); pages = null; }
    if (!pages) {
        pages = document.createElement("div");
        pages.className = "elo-pages";
        pages.dataset.kind = kind;
        pages.append(makePage(dark, still));
        root.prepend(pages);
    }
    pages.dataset.state = hp.value <= 0 ? "fallen" : share(hp.value, Math.max(1, hp.max)) <= .3 ? "low" : "";
    root.classList.toggle("elo-night", dark);
}

/** A copy of the window as it looks now, in the other ink, for the stain to uncover. It can't be used, only seen. */
function otherInk(root, dark) {
    const copy = root.cloneNode(true), from = root.querySelectorAll("input, select, textarea"), rolled = [...root.querySelectorAll("*")].filter(n => n.scrollTop);
    const path = (n) => { const way = []; for (; n !== root; n = n.parentElement) way.unshift([...n.parentElement.children].indexOf(n)); return way; };
    copy.querySelectorAll("input, select, textarea").forEach((n, i) => { n.value = from[i].value; });
    copy.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
    copy.removeAttribute("id");
    copy.removeAttribute("data-appid");
    copy.inert = true;
    for (const n of copy.querySelectorAll(".elo-ink.living")) { n.classList.remove("living"); n.replaceChildren(); delete n.dataset.kind; }
    copy.classList.add("elo-copy");
    for (const moving of ["elo-arrive", "elo-turn", "opening", "new"]) [copy, ...copy.querySelectorAll(`.${moving}`)].forEach(n => n.classList.remove(moving));
    copy.classList.toggle("elo-night", dark);
    copy.querySelector(":scope > .elo-pages").replaceChildren();
    copy.settle = () => { for (const n of rolled) { const twin = path(n).reduce((at, i) => at?.children[i], copy); if (twin) twin.scrollTop = n.scrollTop; } };
    return copy;
}

/** Day to night, or back: ink soaks out from the button, and paper, drawings and writing change together where it has been. */
async function turnPage(app, event) {
    const root = rootOf(app), pages = root?.querySelector(":scope > .elo-pages"), dark = !night();
    if (!pages || pages.dataset.turning) return;
    pages.dataset.turning = "1";
    try {
        await game.settings.set(MODULE, "herSheetNight", dark);
        relabel(root, true);
        const old = [...pages.querySelectorAll(".page")], before = old[0]?.querySelector("video");
        const inStep = (page) => {                                                        // both films stand at the same moment
            const her = page.querySelector("video");
            if (her && before) her.addEventListener("loadedmetadata", () => { her.currentTime = before.currentTime; }, { once: true });
            return her;
        };
        const next = makePage(dark, quiet());
        inStep(next);
        pages.prepend(next);                                                              // ready underneath, for when the ink is through
        const done = () => { old.forEach(p => p.remove()); root.classList.toggle("elo-night", dark); };
        if (quiet()) return done();
        const box = root.getBoundingClientRect(), x = (event?.clientX || box.right - 120) - box.left, y = (event?.clientY || box.top + 15) - box.top;
        const far = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
        const copy = otherInk(root, dark), page = makePage(dark, false), her = inStep(page), stain = `url("${artUrl()}spread.webp")`;
        copy.querySelector(":scope > .elo-pages").append(page);
        // One large stain, and three small ones that the wet paper lets through just ahead of it.
        const spots = [[x, y, far * 3.7, 0], ...[[.34, .95], [.5, .55], [.62, 1.25]].map(([away, turn]) => {
            const angle = Math.atan2(box.height / 2 - y, box.width / 2 - x) + (turn - .9) * 1.3;
            return [x + Math.cos(angle) * far * away, y + Math.sin(angle) * far * away, far * 1.25, away * .45];
        })];
        const at = (t) => {
            const size = spots.map(([, , full, late]) => full * Math.max(0, (t - late) / (1 - late)));
            return { maskSize: size.map(s => `${s}px ${s}px`).join(), maskPosition: spots.map(([sx, sy], i) => `${sx - size[i] / 2}px ${sy - size[i] / 2}px`).join() };
        };
        Object.assign(copy.style, { maskImage: spots.map(() => stain).join(), maskRepeat: "no-repeat", zIndex: Number(getComputedStyle(root).zIndex) + 1 || 101 }, at(0));
        root.after(copy);
        copy.settle();
        await Promise.race([her ? new Promise(r => her.addEventListener("seeked", r, { once: true })) : null, new Promise(r => setTimeout(r, 350))]);
        const steps = Array.from({ length: 25 }, (_, i) => at(i / 24));
        await copy.animate(steps, { duration: 1700, easing: "cubic-bezier(.36, .02, .5, 1)", fill: "both" }).finished.catch(() => {});
        done();
        copy.remove();
    } finally { delete pages.dataset.turning; }
}

// ------------------------------------------------------------------------------------------------ ink that soaks in
let drops = null;

/** The three ways a drop runs (design/sheet-ink.py): for every spot, when the ink gets there. */
function loadDrops() {
    drops ??= Promise.all([1, 2, 3].map(async (n) => {
        const img = new Image();
        img.src = `${artUrl()}drop-${n}.webp`;
        await img.decode();
        const g = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        const { data } = g.getImageData(0, 0, img.width, img.height), when = new Float32Array(img.width * img.height);
        for (let i = 0; i < when.length; i++) when[i] = data[i * 4] / 212;               // 255 was written for 1.2
        return { side: img.width, when };
    })).catch(() => []);
    return drops;
}

/** A drop of ink falls on the paper and soaks in under the writing: dark where it lands, then thin, with a darker wet rim. */
async function inkDrop(root, x, y, { size = 110, gold = false } = {}) {
    const pages = root.querySelector(":scope > .elo-pages");
    if (!pages || quiet()) return;
    const box = root.getBoundingClientRect(), run = (await loadDrops())[Math.floor(Math.random() * 3)];
    if (!run) return;
    const { side, when } = run, cv = Object.assign(document.createElement("canvas"), { width: side, height: side, className: "drop" }), g = cv.getContext("2d");
    const [r, b, l] = getComputedStyle(root).getPropertyValue(gold ? "--drop-gold" : "--drop").split(",").map(Number), img = g.createImageData(side, side), px = img.data;
    for (let i = 0; i < px.length; i += 4) { px[i] = r; px[i + 1] = b; px[i + 2] = l; }
    cv.style.cssText = `left: ${x - box.left}px; top: ${y - box.top}px; width: ${size}px; height: ${size}px; rotate: ${Math.floor(Math.random() * 4) * 90 + Math.random() * 30}deg`;
    pages.append(cv);
    const life = 1500 + size * 5, start = performance.now();
    const draw = (now) => {
        const t = Math.min(1, Math.max(0, now - start) / life);
        if (t >= 1 || !cv.isConnected) return cv.remove();
        const front = .07 + .86 * (1 - (1 - t) ** 3), gone = t < .3 ? 1 : (1 - (t - .3) / .7) ** 1.6;
        const core = .62 * Math.exp(-t * 7), thin = .17 * gone, rim = .4 * gone * (1 - .45 * t), wide = .05 + .07 * t;
        for (let i = 0; i < when.length; i++) {
            const d = front - when[i];
            if (d <= 0) { px[i * 4 + 3] = 0; continue; }
            px[i * 4 + 3] = 255 * Math.min(1, d / .035) * Math.min(.85, thin + core + rim * Math.exp(-d / wide));
        }
        g.putImageData(img, 0, 0);
        requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
}

/** Her own pictures in PF2e's spell list and wherever else a spell of hers is shown. */
function paintSpells(app, form) {
    for (const img of form.querySelectorAll(".tab.spellcasting li[data-item-id] img")) {
        const row = img.closest("[data-item-id]"), own = row && painted(app.actor.items?.get?.(row.dataset.itemId) ?? { name: row.querySelector(".item-name h4, .name")?.textContent.trim() });
        if (own) { img.src = own; img.classList.add("painted"); }
    }
}

/** A lotus comes loose from the row and sinks: a Focus or Hero Point was spent. */
function petalFalls(root, lotus) {
    const pages = root.querySelector(":scope > .elo-pages");
    if (!pages || !lotus || quiet()) return;
    const box = root.getBoundingClientRect(), from = lotus.getBoundingClientRect(), one = document.createElement("i");
    one.className = "fallen-lotus";
    one.style.cssText = `left: ${from.left - box.left}px; top: ${from.top - box.top}px`;
    pages.append(one);
    setTimeout(() => one.remove(), 2300);
}

/** Give each page the study that belongs to it, as large as the room it leaves. */
function drawStudies(form) {
    const url = artUrl();
    for (const tab of form.querySelectorAll(".sheet-content > .tab")) {
        const name = STUDIES[tab.dataset.tab];
        if (!name) continue;
        const study = document.createElement("span");
        study.className = "elo-ink elo-study";
        study.inert = true;
        study.dataset.ink = name;
        study.dataset.art = url;
        study.style.cssText = `--day: url("${url}${name}-light.webp"); --night: url("${url}${name}-dark.webp")`;
        tab.append(study);
    }
    for (const tab of form.querySelectorAll(".sheet-content > .tab")) [...tab.querySelectorAll("header")].forEach((h, i) => h.style.setProperty("--n", Math.min(i, 8)));
    for (const row of form.querySelectorAll("nav.sheet-navigation, aside .sidebar")) [...row.children].filter(c => !c.matches(".hidden, template")).forEach((c, i) => c.style.setProperty("--n", Math.min(i, 14)));
}

function fitStudy(form) {
    const tab = form.querySelector(".sheet-content > .tab.active"), study = tab?.querySelector(":scope > .elo-study");
    if (!study) return;
    const ends = [...tab.querySelectorAll("li, header, a, button, input, select, p, img, .editor, .encumbrance")].filter(c => c.offsetParent).map(c => c.getBoundingClientRect().bottom);
    const room = tab.getBoundingClientRect().bottom - Math.max(...ends) - 24;
    study.classList.toggle("faint", room < 130);
    if (room < 130) study.style.removeProperty("--room");
    else study.style.setProperty("--room", `${Math.min(room, 270)}px`);
}

/** Numbers that changed since the last render move from where they were. */
function flowFrom(app, form) {
    const memo = memoOf(app), sys = app.actor.system, hp = sys.attributes.hp, part = share(hp.value, Math.max(1, hp.max));
    const now = { part, focus: sys.resources?.focus?.value ?? 0, "hero-points": sys.resources?.heroPoints?.value ?? 0 }, was = memo.was;
    memo.was = now;
    if (!was || form.classList.contains("elo-quiet")) return;
    if (Math.abs(was.part - part) > .0005) {
        const vessel = form.querySelector(".elo-vessel");
        if (part < was.part) for (const i of [0, 1, 2]) setTimeout(() => { const r = vessel.getBoundingClientRect(); inkDrop(rootOf(app), r.left + r.width * (was.part - (was.part - part) * i * .4), r.top + 12 + i * 9, { size: 34 + i * 12 }); }, 120 + i * 230);
        else { const r = vessel.getBoundingClientRect(); inkDrop(rootOf(app), r.left + r.width * part, r.top + 9, { size: 84, gold: true }); }
        form.querySelector(".elo-trio .now")?.classList.add("wrote");
        breathe(part < was.part ? -2.4 : 1.2);
        vessel.style.setProperty("--hp", was.part);
        void vessel.offsetWidth;                                            // start from the old level
        vessel.classList.add("flow", part < was.part ? "hurt" : "heal");
        vessel.style.setProperty("--hp", part.toFixed(4));
        setTimeout(() => vessel.classList.remove("flow", "hurt", "heal"), 2900);
    }
    for (const name of ["focus", "hero-points"]) if (now[name] < was[name])
        for (const box of [...form.querySelectorAll(`.elo-lotuses[data-resource="${name}"]`)].filter(b => b.offsetParent)) petalFalls(rootOf(app), box.children[was[name] - 1]);
    for (const name of ["focus", "hero-points"]) if (now[name] > was[name])
        for (const box of form.querySelectorAll(`.elo-lotuses[data-resource="${name}"]`)) [...box.children].slice(was[name], now[name]).forEach(l => l.classList.add("opening"));
}

const DROPS = ".elo-roll, .elo-skill, .elo-tile, .elo-cast, .cast-spell, .use-action, .variant-strike, [data-action=strike-damage], [data-action=strike-critical]";

function bindMotion(app, form) {
    const root = rootOf(app), nav = form.querySelector("nav.sheet-navigation"), quietly = form.classList.contains("elo-quiet");
    drawStudies(form);
    new ResizeObserver(() => { form.classList.toggle("elo-narrow", form.offsetWidth < 900); fitStudy(form); }).observe(form);
    nav.addEventListener("click", (e) => {
        const tab = e.target.closest("a[data-tab]"), page = tab && form.querySelector(`.sheet-content > .tab[data-tab="${tab.dataset.tab}"]`);
        if (!page) return;
        fitStudy(form);
        if (quietly) return;
        page.classList.remove("elo-turn");
        void page.offsetWidth;
        page.classList.add("elo-turn");
        breathe(1.6);
        setTimeout(() => page.classList.remove("elo-turn"), 2400);
    });
    form.addEventListener("click", (e) => { if (e.target.closest(".sub-nav a")) setTimeout(() => fitStudy(form)); });
    if (quietly) return rest();
    enliven(root);
    let before = null;
    form.addEventListener("pointermove", (e) => {                                          // passing over a drawing stirs the air
        const near = [...form.querySelectorAll(".sheet-content > .tab.active .elo-ink:not(.faint)")].some(n => {
            const b = n.getBoundingClientRect(), left = n.classList.contains("elo-study") ? b.right - b.height * 1.3 : b.left;
            return e.clientX > left - 10 && e.clientX < b.right + 10 && e.clientY > b.top - 10 && e.clientY < b.bottom + 10;
        });
        if (near && before != null) breathe(Math.max(-.5, Math.min(.5, (e.clientX - before) / 40)));
        before = near ? e.clientX : null;
    }, { passive: true });
    // Whatever she rolls, casts or uses lets a drop of ink fall there.
    form.addEventListener("click", (e) => {
        const on = e.target.closest(DROPS);
        if (!on) return;
        const box = on.getBoundingClientRect(), x = e.clientX || box.left + box.width / 2, y = e.clientY || box.top + box.height / 2;
        const cast = on.matches(".elo-cast, .cast-spell");
        inkDrop(root, x, y, { size: cast ? 156 : 92 });
        breathe(cast ? 3 : 1);
        const pic = cast && on.closest("li")?.querySelector(".pic, .item-image");
        if (!pic) return;                                                                 // the spell runs out of its picture, and is drawn again
        pic.classList.remove("cast");
        void pic.offsetWidth;
        pic.classList.add("cast");
    }, { capture: true, passive: true });
}

// ------------------------------------------------------------------------------------------------ putting it on

/** After every render of PF2e's sheet. */
function onRender(app) {
    const root = app?.constructor === Sheet ? rootOf(app) : null;
    if (!root) return;
    const form = root.querySelector("form"), on = !!form?.classList.contains("elo");
    root.classList.toggle("elouise-sheet", on);
    relabel(root, on);
    if (!on && hers(app)) bindCasting(app, form, () => foldWhilePlacing(app));       // PF2e's look of her sheet casts the same way
    if (hers(app)) try { bindFeatLinks(app, form); } catch (err) { console.error(`${MODULE} | Her sheet, feat links:`, err); }
    if (!on) { root.classList.remove("elo-night"); root.querySelector(":scope > .elo-pages")?.remove(); return; }
    layPaper(app, root);
    // Our own boxes have nothing to save: their changes must not reach PF2e's form.
    for (const box of form.querySelectorAll(".elo-find-box, .elo-amount")) box.addEventListener("change", (e) => e.stopPropagation());
    for (const bind of [paintSpells, bindHitPoints, bindFinder, bindUpon, bindStars, bindThralls, bindMotion]) {
        try { bind(app, form); } catch (err) { console.error(`${MODULE} | Her sheet, ${bind.name}:`, err); }
    }
    bindCasting(app, form, () => foldWhilePlacing(app));                              // last, so the ink has fallen by then
    flowFrom(app, form);
    const memo = memoOf(app);
    if (memo.seen) return;
    memo.seen = true;
    if (form.classList.contains("elo-quiet")) return;
    loadDrops();
    const pages = root.querySelector(":scope > .elo-pages");
    root.classList.add("elo-arrive");
    pages?.classList.add("arriving");
    setTimeout(() => { root.classList.remove("elo-arrive"); pages?.classList.remove("arriving"); }, 2800);
}

/** The title bar's two buttons, named for where they lead. */
function relabel(root, on) {
    const swap = root.querySelector(":scope > .window-header .elo-swap"), page = root.querySelector(":scope > .window-header .elo-page");
    if (swap) {
        swap.innerHTML = on ? `<i class="fa-solid fa-table-list"></i>Standard` : `<i class="fa-solid fa-spa"></i>Elouise`;
        swap.dataset.tooltip = on ? "Show PF2e's own sheet until this one is closed" : "Show her own sheet";
    }
    if (page) {
        page.hidden = !on;
        page.style.display = on ? "" : "none";
        page.innerHTML = night() ? `<i class="fa-solid fa-sun"></i>Light` : `<i class="fa-solid fa-moon"></i>Dark`;
        page.dataset.tooltip = night() ? "Violet ink on ivory paper" : "Pearl ink on night paper";
    }
}

function keepSize(app) {
    const { width, height } = app.position ?? {};
    if (!app._minimized && width > 500 && height > 350) game.settings.set(MODULE, "herSheetBox", { width: Math.round(width), height: Math.round(height) });
}

async function swapLook(app) {
    if (plain.has(app)) plain.delete(app); else { keepSize(app); plain.add(app); }
    memoOf(app).home = false;
    app.render(true);
}

/** Before a render: the window's size and the tab it opens on, once per look. */
function prepareLook(app, on) {
    const memo = memoOf(app), look = on ? "hers" : "plain", tabs = app._tabs?.[0];
    if (memo.look !== look) {
        const size = on ? { ...SIZE, ...game.settings.get(MODULE, "herSheetBox") } : PLAIN, pos = app.position;
        const width = Math.min(size.width, window.innerWidth - 40), height = Math.min(size.height, window.innerHeight - 30);
        Object.assign(pos, { width, height });
        if (pos.left != null) pos.left = Math.max(0, Math.min(pos.left, window.innerWidth - width));
        if (pos.top != null) pos.top = Math.max(0, Math.min(pos.top, window.innerHeight - height));
        memo.look = look;
    }
    if (on && !memo.home) { memo.home = true; if (tabs?.active === "character") tabs.active = HOME; }
    if (!on && tabs?.active === HOME) tabs.active = "character";             // PF2e's own sheet has no such tab
}

async function withOurs(app, proceed) {
    const data = await proceed();
    try {
        const on = dressed(app);
        if (on) data.elo = ourData(app, data);
        if (on || worn.has(app)) prepareLook(app, on);
    } catch (err) {
        console.error(`${MODULE} | Her sheet could not be prepared, so PF2e's own is shown:`, err);
        plain.add(app);
        if (app._tabs?.[0]?.active === HOME) app._tabs[0].active = "character";
    }
    return data;
}

export function registerHerSheet() {
    game.settings.register(MODULE, "herSheet", {
        name: "Elouise's character sheet",
        hint: "Turns the pinned character's sheet into a page of her grimoire, light or dark, with her grave spells, her thralls and things kept at hand. Shown to that character's player and the GM. A button in the sheet's title bar shows PF2e's own sheet for a moment.",
        scope: "client",
        config: true,
        type: Boolean,
        default: true,
        onChange: () => { for (const app of openSheets()) if (hers(app)) app.render(true); }
    });
    game.settings.register(MODULE, "herSheetNight", { scope: "client", config: false, type: Boolean, default: true });
    game.settings.register(MODULE, "herSheetBox", { scope: "client", config: false, type: Object, default: {} });
}

/** Foundry reads a module's list of stylesheets only when it starts, so a Foundry that was already running lacks this one. */
function ensureStyle() {
    const path = `modules/${MODULE}/styles/sheet.css`;
    const has = [...document.styleSheets].some(sheet => {
        if (sheet.href?.includes(path)) return true;
        try { return [...sheet.cssRules].some(r => r.href?.includes(path)); } catch { return false; }
    });
    if (has) return;
    const style = document.createElement("style");
    style.textContent = `@import url("${foundry.utils.getRoute(path)}") layer(modules);`;
    document.head.append(style);
}

export async function setupHerSheet() {
    ensureStyle();
    Sheet = CONFIG.Actor.sheetClasses.character?.["pf2e.CharacterSheetPF2e"]?.cls ?? null;
    const theirs = Sheet && Object.getOwnPropertyDescriptor(Sheet.prototype, "template")?.get;
    if (!theirs || typeof Sheet.prototype.getData !== "function") {
        Sheet = null;
        return console.warn(`${MODULE} | PF2e's character sheet isn't where it was, so her own sheet stays off.`);
    }
    Object.defineProperty(Sheet.prototype, "template", { configurable: true, get() { return dressed(this) ? TEMPLATES[0] : theirs.call(this); } });
    if (game.modules.get("lib-wrapper")?.active && globalThis.libWrapper) {
        libWrapper.register(MODULE, "CONFIG.Actor.sheetClasses.character['pf2e.CharacterSheetPF2e'].cls.prototype.getData",
            function (wrapped, ...args) { return withOurs(this, () => wrapped(...args)); }, "WRAPPER");
    } else {
        const own = Sheet.prototype.getData;
        Sheet.prototype.getData = function (...args) { return withOurs(this, () => own.apply(this, args)); };
    }

    Hooks.on("renderCharacterSheetPF2e", onRender);
    Hooks.on("getCharacterSheetPF2eHeaderButtons", (app, buttons) => {
        if (hers(app) && game.settings.get(MODULE, "herSheet")) buttons.unshift(
            { label: "Dark", class: "elo-page", icon: "fa-solid fa-moon", onclick: (e) => turnPage(app, e?.originalEvent ?? e) },
            { label: "Standard", class: "elo-swap", icon: "fa-solid fa-table-list", onclick: () => swapLook(app) });
    });
    Hooks.on("closeCharacterSheetPF2e", (app) => {
        if (!worn.has(app)) return;
        if (dressed(app)) keepSize(app);
        worn.delete(app);
        plain.delete(app);
        if (app._tabs?.[0]?.active === HOME) app._tabs[0].active = "character";
    });
    for (const hook of ["createToken", "deleteToken", "canvasReady", "updateCombat"]) Hooks.on(hook, thrallsChanged);
    Hooks.on("updateToken", (_doc, change) => { if (["name", "delta", "texture", "hidden"].some(k => k in change)) thrallsChanged(); });
    Hooks.on("updateActor", (actor) => { if (actor.isToken) thrallsChanged(); });

    await foundry.applications.handlebars.loadTemplates(TEMPLATES);
    ready = true;
    for (const app of openSheets()) if (dressed(app)) app.render(true);
}
