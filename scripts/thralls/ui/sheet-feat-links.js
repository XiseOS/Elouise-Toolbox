// Her feats, linked the way PF2e links what one item grants to another (flags.pf2e.grantedBy / itemGrants).
//
// On her sheet (either look):
//   - drop a feat on another feat's picture or name, and it sits under that feat, as if that feat had granted it;
//   - while a feat is dragged, a "Heritage" row (Ancestry Feats) and a "Background" row (Skill Feats) appear: drop it
//     there and it belongs to her heritage or background;
//   - feats her heritage or background gave (the ones PF2e leaves in Bonus Feats) are shown in those rows instead;
//   - drag a linked feat anywhere else on the Feats tab and it is unlinked, and PF2e puts it where it was dropped.
// Our links never take the other item with them: deleting either side only lets go of the other.

const MODULE = "elouise-toolbox";
const del = (path) => (globalThis._del !== undefined ? { [path]: globalThis._del } : { [path.replace(/\.([^.]+)$/, ".-=$1")]: null });
const HOLDERS = ["heritage", "background"];
const WORDS = { heritage: "Heritage", background: "Background" };
// PF2e's slot label column is about 20px wide: short labels, as PF2e's own ("BG", "C" for a mythic calling).
const label = (which) => which === "background" ? (game.i18n?.localize?.("PF2E.FeatBackgroundShort") || "BG") : "H";

/** Write a row's slot label; hovering it names where the feat came from. */
function title(el, which, item) {
    if (!el) return;
    el.textContent = label(which);
    el.dataset.tooltip = `${WORDS[which]}: ${item.name}`;
}
const SECTIONS = { heritage: "ancestry", background: "skill" };
let styled = false;

function addStyle() {
    if (styled) return;
    styled = true;
    const css = document.createElement("style");
    css.id = "elo-feat-links";
    css.textContent = `
.tab.feats li.elo-link-here > .item-name { outline: 1px dashed currentColor; outline-offset: -2px; border-radius: 4px; }
.tab.feats li.elo-link-here > .item-name::after { content: "Link under this"; margin-left: auto; padding: 0 .5em; font-size: .8em; opacity: .75; white-space: nowrap; }
.tab.feats li.elo-holder .item-placeholder { opacity: .7; font-style: italic; }
.tab.feats li.elo-holder.elo-link-here .item-placeholder { opacity: 1; }`;
    document.head.append(css);
}

/** What a drag is carrying (read at once: the browser forgets it when the event is over). */
function dragData(event) {
    try { return foundry.applications.ux.TextEditor.implementation.getDragEventData(event); } catch { return null; }
}

/** Would hanging `child` under `parent` make a loop? */
function loops(actor, parent, child) {
    for (let at = parent, n = 0; at && n < 50; n++) {
        if (at.id === child.id) return true;
        at = actor.items.get(at.flags.pf2e?.grantedBy?.id ?? "");
    }
    return false;
}

/** Take a feat out of whatever holds it: both sides of the link go. */
function unlinkUpdates(actor, child) {
    const out = [], from = child.flags.pf2e?.grantedBy?.id;
    const parent = from ? actor.items.get(from) : null;
    if (parent) {
        const keys = Object.entries(parent.flags.pf2e?.itemGrants ?? {}).filter(([, g]) => g?.id === child.id).map(([k]) => k);
        if (keys.length) out.push(Object.assign({ _id: parent.id }, ...keys.map(k => del(`flags.pf2e.itemGrants.${k}`))));
    }
    if (from) out.push({ _id: child.id, ...del("flags.pf2e.grantedBy") });
    return out;
}

async function link(actor, parent, feat) {
    if (!actor.isOwner) return;
    let child = feat.parent === actor ? feat : null;
    if (child && (child.id === parent.id || loops(actor, parent, child))) return ui.notifications.warn(`${child.name} can't go under ${parent.name}: that would make a loop.`);
    if (child?.flags.pf2e?.grantedBy?.id === parent.id) return;
    if (!child) {                                                            // a feat from a compendium or the sidebar
        const source = feat.toObject();
        source.system.location = null;
        [child] = await actor.createEmbeddedDocuments("Item", [source]);
        if (!child) return;
    }
    const grants = parent.flags.pf2e?.itemGrants ?? {}, slug = game.pf2e?.system?.sluggify?.(child.name, { camel: "dromedary" }) || "feat";
    let key = slug;
    for (let n = 2; grants[key] && grants[key].id !== child.id; n++) key = `${slug}${n}`;
    const updates = unlinkUpdates(actor, child).filter(u => u._id !== child.id);
    const before = updates.find(u => u._id === parent.id);
    const parentUpdate = before ?? { _id: parent.id };
    parentUpdate[`flags.pf2e.itemGrants.${key}`] = { id: child.id, onDelete: "detach" };
    if (!before) updates.push(parentUpdate);
    updates.push({ _id: child.id, "system.location": null, "flags.pf2e.grantedBy": { id: parent.id, onDelete: "detach" }, [`flags.${MODULE}.linkedBy`]: parent.id });
    await actor.updateEmbeddedDocuments("Item", updates);
}

/** A row for her heritage or background, shown while a feat is dragged (and holding what they gave her). */
function holderRow(form, which, item) {
    const list = form.querySelector(`.tab.feats .feat-section[data-group-id="${SECTIONS[which]}"] ol.feats-list`);
    if (!list || !item) return null;
    let row = list.querySelector(`:scope > li.elo-holder[data-holder="${which}"]`);
    if (row) return row;
    row = document.createElement("li");
    row.className = "slot elo-holder";
    row.dataset.holder = which;
    row.dataset.holderId = item.id;
    row.innerHTML = `<div class="item-name"><div class="feat-slot-title"></div><div class="item-placeholder"></div></div>`;
    title(row.querySelector(".feat-slot-title"), which, item);
    row.querySelector(".item-placeholder").textContent = `Drop a feat here to tie it to ${item.name}`;
    list.prepend(row);
    return row;
}

/** Feats her heritage or background gave her leave Bonus Feats for a row of their own. */
function gatherGiven(app, form) {
    const actor = app.actor;
    for (const which of HOLDERS) {
        const holder = actor[which];
        if (!holder) continue;
        const given = actor.itemTypes.feat.filter(f => f.flags.pf2e?.grantedBy?.id === holder.id && !f.system.location);
        for (const feat of given) {
            const row = form.querySelector(`.tab.feats .feat-section[data-group-id="bonus"] ol.feats-list > li[data-item-id="${feat.id}"]`);
            if (!row) continue;
            const list = form.querySelector(`.tab.feats .feat-section[data-group-id="${SECTIONS[which]}"] ol.feats-list`);
            if (!list) continue;
            title(row.querySelector(":scope > .item-name > .feat-slot-title"), which, holder);
            row.classList.add("elo-given");
            row.dataset.holder = which;
            row.dataset.holderId = holder.id;
            const last = [...list.querySelectorAll(":scope > li.elo-given")].pop();
            if (last) last.after(row); else list.prepend(row);
        }
    }
}

/** Where a drop lands: a feat to hang under, her heritage/background, or nothing of ours. */
function targetOf(event, actor) {
    const row = event.target.closest?.(".tab.feats li[data-item-id], .tab.feats li.elo-holder");
    if (!row) return null;
    if (row.classList.contains("elo-holder")) return { row, parent: actor.items.get(row.dataset.holderId) };
    const onName = event.target.closest(".item-image, .name, .item-placeholder");
    if (!onName || onName.closest("li") !== row) return null;
    const parent = actor.items.get(row.dataset.itemId);
    return parent?.type === "feat" ? { row, parent } : null;
}

export function bindFeatLinks(app, form) {
    const actor = app.actor, tab = form?.querySelector(".tab.feats");
    if (!actor || !tab || !app.isEditable) return;
    addStyle();
    gatherGiven(app, form);
    let lit = null;
    const light = (row) => { if (lit === row) return; lit?.classList.remove("elo-link-here"); lit = row; lit?.classList.add("elo-link-here"); };
    const showHolders = (on) => {
        for (const which of HOLDERS) {
            const row = on ? holderRow(form, which, actor[which]) : form.querySelector(`li.elo-holder[data-holder="${which}"]`);
            if (!on) row?.remove();
        }
    };

    // Feats under other feats can be dragged too (PF2e only lets the top ones move).
    for (const name of tab.querySelectorAll("ol.nested-items li[data-item-id] > .item-name")) {
        if (name.hasAttribute("draggable")) continue;
        name.setAttribute("draggable", "true");
        name.addEventListener("dragstart", (e) => {
            const item = actor.items.get(name.closest("li").dataset.itemId);
            if (!item) return;
            e.stopPropagation();
            e.dataTransfer.setData("text/plain", JSON.stringify(item.toDragData()));
            setTimeout(() => showHolders(true));
        });
    }
    tab.addEventListener("dragstart", () => setTimeout(() => showHolders(true)));
    form.addEventListener("dragend", () => { showHolders(false); light(null); });
    // Feats dragged in from a compendium or the sidebar start outside the sheet.
    tab.addEventListener("dragenter", (e) => { if (e.dataTransfer?.types?.includes("text/plain")) showHolders(true); });

    tab.addEventListener("dragover", (e) => {
        const at = targetOf(e, actor);
        light(at?.row ?? null);
        if (at) e.preventDefault();
    });
    tab.addEventListener("dragleave", (e) => { if (!tab.contains(e.relatedTarget)) { light(null); showHolders(false); } });

    tab.addEventListener("drop", async (e) => {
        const at = targetOf(e, actor), data = dragData(e);
        light(null);
        showHolders(false);
        if (data?.type !== "Item") return;
        const known = data.uuid ? fromUuidSync(data.uuid) : null;
        if (at && known?.type === "feat") {                                   // ours: PF2e's own drop must not run
            e.preventDefault();
            e.stopPropagation();
        }
        const feat = await Item.implementation.fromDropData(data).catch(() => null);
        if (feat?.type !== "feat") return;
        if (at && known?.type === "feat") {
            try { await link(actor, at.parent, feat); }
            catch (err) { console.error(`${MODULE} | Linking ${feat.name} under ${at.parent.name}:`, err); }
            return;
        }
        // Dropped somewhere else on the tab: a linked feat lets go, and PF2e's own drop puts it there.
        if (feat.parent !== actor || ["classfeature", "ancestryfeature"].includes(feat.category)) return;
        const updates = unlinkUpdates(actor, feat);
        if (updates.length) actor.updateEmbeddedDocuments("Item", updates).catch(err => console.error(`${MODULE} | Unlinking ${feat.name}:`, err));
    }, { capture: true });
}
