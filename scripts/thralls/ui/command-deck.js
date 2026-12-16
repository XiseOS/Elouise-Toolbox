import "../system/necro-hooks.js";
import { getFatalMethodName, tokenPortrait, tokenFullBody, showFullBody } from "../system/thrall-manager.js";
import { PortfolioEditor } from "./portfolio-editor.js";
import { executeDelete, placingNow } from "../system/socket.js";
import { isPuppeteer, raiseLabel } from "../system/puppeteer.js";
import { notify, notifyForce, guardAction } from "../system/notify.js";
import { userOwns } from "../system/necro-resolve.js";
import { isSpiritActor, toggleSpiritForm } from "../system/spirit-form.js";
import { isSpiritWalking, toggleSpiritWalk } from "../system/spirit-walk.js";
import { openSpiritPanel } from "./spirit-panel.js";
import { findNecroEffect } from "../system/effect-catalog.js";
import { openDefaultLookDialog, openNecroSettingsDialog, openSpellcastingCheckDialog } from "./deck-dialogs.js";
import { bindHeaderSpellButtons, THRALL_ACTIONS } from "../spells/index.js";
import { DeckMotion, holdToConfirm } from "./deck-motion.js";
import { DeckEnergy } from "./deck-energy.js";
import { DeckFitter, windowIn, windowOut, bindListFade, revealInList } from "./deck-fit.js";
import {
    actorHasSpiritFascination,
    actorHasMasteryOfLifeAndDeath,
    canThrallDealVitality,
    getFascinations,
    getTokenDistance,
    getActorThrallTokens,
    checkNecroSpellcasting,
    dismissAllThrallsForActor,
    dismissAllEffectsForActor
} from "../spells/spell-helpers.js";

export {
    actorHasSpiritFascination,
    actorHasMasteryOfLifeAndDeath,
    canThrallDealVitality,
    getFascinations
};

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "elouise-toolbox";
const ART = `modules/${MODULE_ID}/assets/deck/`;
const EMBLEMS = `modules/${MODULE_ID}/assets/ui/radial/em-`;   // the command wheel's painted icons

// A render's context -> everything it shows, as one string (the wheel asks for a context too, without a whole deck).
const LOOKS = new WeakMap();

// Thrall tokens with an action in flight. Stops double-clicks from running one action twice.
const BUSY_THRALLS = new Set();

// Damage types a thrall can be told to deal, in the order shown. Muted so the chosen one reads clearly.
const DAMAGE_TYPES = [
    { key: "bludgeoning", label: "B", name: "Bludgeoning", color: "#c9bfae" },
    { key: "piercing", label: "P", name: "Piercing", color: "#d8cfa0" },
    { key: "slashing", label: "S", name: "Slashing", color: "#d9a38f" },
    { key: "spirit", label: "Spirit", name: "Spirit (Spirit Fascination)", color: "#9cc3e6", needs: "fascination" },
    { key: "void", label: "Void", name: "Void (Spirit Fascination)", color: "#b18cff", needs: "fascination" },
    { key: "vitality", label: "Vit", name: "Vitality (Mastery of Life and Death)", color: "#f3d98b", needs: "vitality" }
];

// Per-thrall grave spells: [action key, name, flag in the context, range in feet or 0].
const GRAVE_SPELLS = [
    ["explode", "Necrotic Bomb", "hasNecroticBomb", 0],
    ["bony-barrage", "Bony Barrage", "hasBonyBarrage", 30],
    ["bone-spear", "Bone Spear", "hasBoneSpear", 0],
    ["blossoming-gore", "Blossoming Gore", "hasBlossomingGore", 60],
    ["flesh-tsunami", "Flesh Tsunami", "hasFleshTsunami", 30],
    ["zombie-horde", "Zombie Horde", "hasZombieHorde", 30],
    ["calcification", "Calcification", "hasCalcification", 30],
    ["temporary-possession", "Temporary Possession", "hasTemporaryPossession", 30],
    ["deathly-scream", "Deathly Scream", "hasDeathlyScream", 30],
    ["life-tap", "Life Tap", "hasLifeTap", 0],
    ["blood-infusion", "Blood Infusion", "hasBloodInfusion", 0],
    ["dead-weight", "Dead Weight", "hasDeadWeight", 0],
    ["muscle-barrier", "Muscle Barrier", "hasMuscleBarrier", 30],
    ["song-of-the-soul", "Song of the Soul", "hasSongOfTheSoul", 30],
    ["bind-heroic-spirit", "Bind Heroic Spirit", "hasBindHeroicSpirit", 30],
    ["reanimate-foe", "Reanimate Foe", "hasReanimateFoe", 30]
];
const SACRIFICES = [
    ["bone-burst", "Bone Burst", "hasBoneBurst", 30],
    ["amalgamate", "Amalgamate", "hasAmalgamate", 30]
];

export class ThrallCommandDeck extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "thrall-command-deck",
        classes: ["elouise-deck-app"],
        title: "Command Deck",
        tag: "form",
        position: { width: 390, height: "auto" },
        window: { icon: "fas fa-hand-sparkles", resizable: true }
    };

    static PARTS = {
        main: { template: `modules/${MODULE_ID}/templates/command-deck.hbs`, scrollable: [".el-roster"] }
    };

    constructor(necroId, options = {}) {
        if (typeof necroId === "object") {
            options = necroId;
            necroId = null;
        }

        // The caller resolves and authorizes the necromancer (see resolveNecromancer).
        if (!necroId || !game.actors.get(necroId)) {
            throw new Error("Command Deck aborted: no necromancer was resolved.");
        }

        // Where she last left the deck, and the width she gave it by hand. Its height and layout are never
        // restored: the deck fits itself to its content and the screen on every render (deck-fit.js).
        let saved = null;
        const savedPos = localStorage.getItem(`necro-deck-bounds-${game.user?.id}`);
        if (savedPos) {
            try {
                const { left, top, width } = JSON.parse(savedPos);
                if (Number.isFinite(left) && Number.isFinite(top)) {
                    saved = { left, top, width: Number.isFinite(width) ? width : 0 };
                    options.position = foundry.utils.mergeObject(options.position || {}, { left, top });
                }
            } catch (e) {
                console.error(`${MODULE_ID} | Failed to parse saved Command Deck position.`);
            }
        }
        super(options);
        this._saved = saved;

        this.necroId = necroId;
        this.spiritStates = {};          // token id -> chosen damage type (read by resolveThrallDamageType)
        this.openDrawers = new Set();    // token ids whose spell drawer is open
        this.imageCache = {};
        this.motion = new DeckMotion(ART);
        this.energy = new DeckEnergy(() => this.motion.quiet);
        this._openedAt = performance.now();
        this._seen = null;               // token ids shown last render; null before the first
        this._lastFocus = undefined;
        this._shown = null;              // ... of what is on screen now
        this._releasing = new Map();     // token id -> promise of its leaving animation

        this._hooks = [
            ["createToken", () => this._queueRender(200)],
            ["updateToken", (_doc, changes) => {
                if ("delta" in changes) this._queueRender(150);
                else if ("x" in changes || "y" in changes || "elevation" in changes) this._queueMoved();
            }],
            ["deleteToken", (doc) => this._onThrallGone(doc.id)],
            ["updateActor", (doc) => {
                if (doc.id === this.necroId) this._queueRender(0);
                else if (doc.isToken && this.motion.threads.has(doc.token?.id)) this._queueRender(100);
            }],
            // A new round (or a combat begun or over) gives her extra thrall back: the Raise tiles say so.
            ["updateCombat", (_combat, changes) => { if ("round" in changes) this._queueRender(50); }],
            ["deleteCombat", () => this._queueRender(50)]
            // Hovering a thrall on the map lights its card: necro-hooks.js does that for every .thrall-row.
        ].map(([name, fn]) => [name, Hooks.on(name, fn)]);
    }

    /** @override */
    async close(options = {}) {
        for (const [name, id] of this._hooks) Hooks.off(name, id);
        this._hooks = [];
        clearTimeout(this._renderTimer);
        clearTimeout(this._movedTimer);
        // Our own fade instead of Foundry's roll-up; quiet or reduced motion simply closes.
        const quiet = this.motion.quiet;
        if (this.rendered && options.animate !== false && !quiet) {
            await windowOut(this.element, false);
            options = { ...options, animate: false };
        }
        this.motion.stop();
        this.energy.stop();
        this._fitter?.destroy();
        this._fitter = null;
        return super.close(quiet ? { ...options, animate: false } : options);
    }

    /**
     * Re-render after a short pause, once, however many changes arrive meanwhile. While summons are being placed
     * the redraw waits for the last of them (at most 6 s), so it never lands between two clicks.
     */
    _queueRender(delay = 0) {
        if (!this.rendered) return;
        clearTimeout(this._renderTimer);
        this._renderTimer = setTimeout(() => {
            if (!this.rendered) return;
            this._heldSince ??= performance.now();
            if (placingNow() && performance.now() - this._heldSince < 6000) return this._queueRender(250);
            this._heldSince = undefined;
            this.render({ force: false });
        }, delay);
    }

    /**
     * A token was moved. Distances and neighbours may have changed, but only once it stands still: the deck waits for
     * every walk on the map to end (at most 8 s), then redraws only if something it shows is really different.
     */
    _queueMoved() {
        if (!this.rendered) return;
        this._movedSince ??= performance.now();
        clearTimeout(this._movedTimer);
        this._movedTimer = setTimeout(async () => {
            if (!this.rendered) return;
            const walking = canvas.tokens?.placeables.some(t => t.movementAnimationPromise);
            if (walking && performance.now() - this._movedSince < 8000) return this._queueMoved();
            this._movedSince = undefined;
            const shown = this._shown;
            const now = LOOKS.get(await this._prepareContext({}));
            if (this.rendered && now !== shown) this._queueRender(0);
        }, 150);
    }

    /** A thrall's token is gone: let its card go gently before the deck redraws without it. */
    async _onThrallGone(tokenId) {
        if (!this.rendered) return;
        const leaving = this._releasing.get(tokenId) ?? this.motion.release(tokenId);
        this._releasing.set(tokenId, leaving);
        await leaving;
        this._releasing.delete(tokenId);
        this._queueRender(0);
    }

    async _prepareContext(options) {
        await super._prepareContext(options);
        const actor = game.actors.get(this.necroId);
        const necroLevel = actor?.level || 1;
        const dice = Math.max(1, Math.floor((necroLevel - 1) / 4) + 1);
        const mapPenalty = this.currentMap ?? 0;

        const necroToken = actor?.getActiveTokens()?.[0] || canvas.tokens?.placeables?.find(t => t.actor?.id === this.necroId);
        const thrallDocs = getActorThrallTokens(actor, { includeReanimated: false });
        const tendrilReachFt = game.settings.get(MODULE_ID, "tendrilReach") ? 10 : 5;

        const hasSpell = (spellName) => {
            const searchStr = spellName.toLowerCase().trim();
            const searchSlug = searchStr.replace(/\s+/g, "-");
            return actor?.items.some(i =>
                ["spell", "feat", "action"].includes(i.type) &&
                (i.name.toLowerCase().trim() === searchStr || i.system?.slug === searchSlug)
            ) || false;
        };
        const hasItemSubstring = (sub) => {
            const slugSub = sub.replace(/\s+/g, "-");
            return actor?.items.some(i =>
                ["spell", "feat", "action"].includes(i.type) &&
                (i.name.toLowerCase().includes(sub) || i.system?.slug?.includes(slugSub))
            ) || false;
        };

        const consumeUsed = actor?.getFlag(MODULE_ID, "consumeThrallUsed") || false;
        const currentFP = actor?.system?.resources?.focus?.value || 0;
        const maxFocus = Math.min(3, actor?.system?.resources?.focus?.max || 0);
        const focusPips = Array.from({ length: maxFocus }, (_, idx) => ({ index: idx + 1, filled: idx + 1 <= currentFP }));

        const hasPuppeteer = isPuppeteer(actor);
        let consumeTip = "";
        if (consumeUsed) consumeTip = "Already used today";
        else if (currentFP > 0) consumeTip = "Only with 0 Focus Points";

        const flags = {
            hasDeathlyScream: hasSpell("Deathly Scream"),
            hasBindHeroicSpirit: hasSpell("Bind Heroic Spirit"),
            hasReanimateFoe: hasSpell("Reanimate Foe"),
            hasAmalgamate: hasSpell("Amalgamate"),
            hasFleshTsunami: hasSpell("Flesh Tsunami"),
            hasTemporaryPossession: hasSpell("Temporary Possession"),
            hasSongOfTheSoul: hasSpell("Song of the Soul"),
            hasBonyBarrage: hasSpell("Bony Barrage"),
            hasCalcification: hasSpell("Calcification"),
            hasNecroticBomb: hasSpell("Necrotic Bomb"),
            hasLifeTap: hasSpell("Life Tap"),
            hasBloodInfusion: hasSpell("Blood Infusion"),
            hasBoneSpear: hasSpell("Bone Spear"),
            hasDeadWeight: hasSpell("Dead Weight"),
            hasMuscleBarrier: hasSpell("Muscle Barrier"),
            hasBlossomingGore: hasSpell("Blossoming Gore"),
            hasBoneBurst: hasItemSubstring("bone burst"),
            hasZombieHorde: hasItemSubstring("zombie horde")
        };

        const hasFascination = actorHasSpiritFascination(actor);
        const hasVitality = canThrallDealVitality(actor);
        const damageTypes = DAMAGE_TYPES.filter(d => !d.needs || (d.needs === "fascination" ? hasFascination : hasVitality));

        // What can be done right now, so a button that would only answer "you can't" says so up front.
        const onBoard = thrallDocs.map(t => t.object).filter(o => o && !o.destroyed);
        const measured = new Map();      // the same pairs are asked about several times over
        const distance = (a, b) => {
            const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
            if (!measured.has(key)) measured.set(key, getTokenDistance(a, b));
            return measured.get(key);
        };
        const near = (a, b, ft) => distance(a, b) <= ft;
        const inHerReach = (o) => !necroToken || near(necroToken, o, 30);
        const fusePartnerCount = (o) => inHerReach(o) ? onBoard.filter(x => x !== o && inHerReach(x) && near(o, x, 5)).length : 0;
        const recent = this._recentFor(this.necroId);

        const activeThralls = thrallDocs.map(t => {
            const tokenObj = t.object;
            // A reskinned summon keeps its base creature name in a flag; kind checks use that.
            const kindName = t.flags?.[MODULE_ID]?.baseName ?? t.name;
            let nearbyEnemies = 0;
            let nearbyFriendlies = 0;
            if (tokenObj && canvas.tokens?.placeables) {
                for (const other of canvas.tokens.placeables) {
                    if (other.id === tokenObj.id || !other.actor) continue;
                    if ((other.actor.system?.attributes?.hp?.value || 0) <= 0) continue;
                    if (near(tokenObj, other, 10)) {
                        const alliance = other.actor.system?.details?.alliance;
                        const disp = other.document.disposition;
                        if (alliance === "opposition" || disp === CONST.TOKEN_DISPOSITIONS.HOSTILE) nearbyEnemies++;
                        else if (alliance === "party" || disp === CONST.TOKEN_DISPOSITIONS.FRIENDLY) nearbyFriendlies++;
                    }
                }
            }

            let imgPath = tokenPortrait(t) || "icons/svg/mystery-man.svg";
            if (!imgPath.includes("mystery-man") && !imgPath.startsWith("data:") && !imgPath.startsWith("blob:")) this.imageCache[t.id] = imgPath;
            else if (this.imageCache[t.id]) imgPath = this.imageCache[t.id];

            const distToMaster = (necroToken && tokenObj) ? Math.round(distance(tokenObj, necroToken)) : null;
            const hasMasterDist = distToMaster !== null;
            const beyond = (ft) => hasMasterDist && distToMaster > ft;

            const hp = t.actor?.system?.attributes?.hp;
            const chosen = this.spiritStates[t.id] || "bludgeoning";

            const spells = [];
            const grave = GRAVE_SPELLS.filter(([, , flag]) => flags[flag]).map(([key, name, , range]) => ({
                key, name, cost: 1, range, far: range > 0 && beyond(range),
                short: currentFP < 1, tip: currentFP < 1 ? "No Focus Points left" : ""
            }));
            if (grave.length) spells.push({ group: "Grave spells" }, ...grave);
            const sacrifice = SACRIFICES.filter(([, , flag]) => flags[flag]).map(([key, name, , range]) => {
                const lonely = key === "amalgamate" && tokenObj && fusePartnerCount(tokenObj) === 0;
                return { key, name, cost: 0, range, far: beyond(range), disabled: lonely, tip: lonely ? "Needs another of your thralls right next to it, both within 30 ft of you" : "" };
            });
            if (hasPuppeteer) sacrifice.push({ key: "consume-thrall", name: "Consume Thrall", cost: 0, range: 30, far: beyond(30), disabled: !!consumeTip, tip: consumeTip });
            if (sacrifice.length) spells.push({ group: "Sacrifice" }, ...sacrifice);
            // The last few she used on any thrall come first, so the usual one is never hunted for.
            const known = spells.filter(x => x.key);
            const recentSpells = recent.map(k => known.find(x => x.key === k)).filter(Boolean).map(x => ({ ...x, recent: true }));
            if (recentSpells.length && known.length > 4) spells.unshift({ group: "Recent" }, ...recentSpells);
            if (!spells.length) spells.push({ group: "No grave spells known" });
            const filterable = known.length > 8;

            return {
                id: t.id,
                name: t.name,
                img: imgPath,
                hasFullBody: !!tokenFullBody(t),
                nearbyEnemies,
                nearbyFriendlies,
                distToMaster,
                hasMasterDist,
                range: !hasMasterDist ? "near" : (distToMaster > 60 ? "far" : (distToMaster > 30 ? "mid" : "near")),
                hp: hp?.value ?? 0,
                hpMax: hp?.max ?? 0,
                hpPct: hp?.max ? Math.max(0, Math.min(100, Math.round(100 * hp.value / hp.max))) : 0,
                hpFrac: hp?.max ? Math.max(0, Math.min(1, hp.value / hp.max)).toFixed(3) : 0,
                kindName,
                isTendril: !!t.flags?.[MODULE_ID]?.tendrilTetherId,
                tendrilReachFt,
                isConglomerate: kindName.toLowerCase().includes("conglomerate"),
                isLivingGraveyard: kindName.includes("Living Graveyard"),
                dmgOptions: damageTypes.map(d => ({ ...d, pressed: d.key === chosen })),
                spells,
                filterable,
                drawerOpen: this.openDrawers.has(t.id)
            };
        });

        const hasBloodyTendrils = hasItemSubstring("bloody tendrils");
        const spellRank = Math.ceil(necroLevel / 2);
        const tendrilCount = hasBloodyTendrils ? (3 + Math.floor(Math.max(0, spellRank - 3) / 3)) : 0;

        const hasRecurringNightmare = hasSpell("Recurring Nightmare");
        const nightmareDestroyed = actor?.getFlag(MODULE_ID, "nightmareDestroyed") || false;
        const activeNightmare = activeThralls.some(t => t.kindName.includes("Recurring Nightmare"));
        const activeStormCount = canvas.scene?.regions?.filter(r => r.getFlag(MODULE_ID, "stormRegionId")).length || 0;
        const activeGoreCount = canvas.scene?.regions?.filter(r => r.getFlag(MODULE_ID, "goreRegionId")).length || 0;
        const activeHordeCount = canvas.scene?.tokens?.filter(t =>
            t.getFlag(MODULE_ID, "masterId") === this.necroId && t.getFlag(MODULE_ID, "isHordeAnchor")
        ).length || 0;
        const isGraveyardActive = activeThralls.some(t => t.isLivingGraveyard);
        const canSustainNightmare = hasRecurringNightmare && nightmareDestroyed && !activeNightmare;

        const abilities = [
            actor && { cls: "spirit-walk-btn", em: "spirit", label: "Spirit Walk", active: isSpiritWalking(actor), tip: isSpiritWalking(actor) ? "Spirit Walk: walls don't stop her. Click again to end it" : "Spirit Walk: pass through walls like a spirit" },
            hasItemSubstring("hallowed earth") && { cls: "hallowed-btn", em: "hallowed", label: "Hallowed Earth", active: !!findNecroEffect(actor, "hallowedEarth"), tip: "Hallowed Earth: click again to end it" },
            hasItemSubstring("corrupted ground") && { cls: "corrupted-btn", em: "corrupted", label: "Corrupted Ground", active: !!findNecroEffect(actor, "corruptedGround"), tip: "Corrupted Ground: click again to end it" },
            hasItemSubstring("collateral reinforcement") && { cls: "collateral-btn", em: "reinforce", label: "Reinforce", active: false, tip: "Collateral Reinforcement" },
            hasItemSubstring("reclaim power") && { cls: "reclaim-btn", em: "reclaim", label: "Reclaim Power", active: false, tip: "Reclaim Power", why: onBoard.length ? "" : "No thralls on the scene to reclaim" },
            hasSpell("Body Shield") && { cls: "body-shield-btn", em: "body-shield", label: "Body Shield", active: false, tip: "Body Shield",
                why: !necroToken ? "Her token isn't on the scene" : onBoard.some(o => near(necroToken, o, 5)) ? "" : "Needs a thrall within 5 ft of her" },
            flags.hasAmalgamate && { cls: "amalgamate-btn", em: "amalgamate", label: "Amalgamate", active: false, tip: "Amalgamate: fuse two adjacent thralls into one Large thrall",
                why: onBoard.some(o => fusePartnerCount(o) > 0) ? "" : "Needs two of her thralls side by side, within 30 ft of her" }
        ].filter(Boolean).map(a => a.why ? { ...a, disabled: true, tip: `${a.label}: ${a.why}` } : a);

        const shows = {
            art: ART,
            em: EMBLEMS,
            herImg: this._herPortrait(necroToken, actor),
            clock: (-(performance.now() - this._openedAt) / 1000).toFixed(2),
            quiet: game.settings.get(MODULE_ID, "deckQuiet"),
            listScroll: this._listMode() === "scroll",
            canBrowse: game.user.hasPermission("FILES_BROWSE"),
            actorName: actor?.name || "Necromancer",
            actorLevel: necroLevel,
            fatalMethod: getFatalMethodName(actor),
            maxFocus,
            focusPips,
            currentFP,
            thrallDamage: `${dice}d6`,
            raiseOne: raiseLabel(actor, 1),
            raiseTwo: raiseLabel(actor, 2),
            activeThralls,
            mapOptions: [0, -5, -10].map(v => ({ value: v, label: v === 0 ? "0" : `−${-v}`, pressed: v === mapPenalty })),
            abilities,
            spiritForm: isSpiritActor(actor),
            hasRecurringNightmare,
            canSustainNightmare,
            canConjureNightmare: hasRecurringNightmare && !activeNightmare && !nightmareDestroyed,
            hasSkeletalLancers: hasSpell("Skeletal Lancers"),
            hasPerfectedThrall: hasSpell("Perfected Thrall"),
            hasLivingGraveyard: hasSpell("Living Graveyard"),
            isGraveyardActive,
            hasDreadMosquitoStorm: hasSpell("Dread Mosquito Storm") || hasSpell("Dread Mosquito Swarm"),
            activeStormCount,
            hasBloodyTendrils,
            tendrilCount,
            hasConglomerateOfLimbs: hasSpell("Conglomerate of Limbs"),
            activeHordeCount,
            activeGoreCount,
            hasField: !!(activeHordeCount || activeGoreCount || activeStormCount || isGraveyardActive || canSustainNightmare),
            hasInstantArmy: hasSpell("Instant Army"),
            instantArmyUsed: actor?.getFlag(MODULE_ID, "instantArmyUsed") || false
        };
        LOOKS.set(shows, JSON.stringify({ ...shows, clock: 0 }));
        return shows;
    }

    /** Her picture for the ring: her token's, or her portrait where the token has none. */
    _herPortrait(necroToken, actor) {
        const isPicture = (src) => src && !/\.(webm|mp4|m4v|ogv)$/i.test(src.split("?")[0]) && !src.includes("mystery-man");
        return [necroToken?.document?.texture?.src, actor?.prototypeToken?.texture?.src, actor?.img].find(isPicture) ?? `${EMBLEMS}centre.webp`;
    }

    /** "fit" (everything resizes to fit, no scrolling) or "scroll" (the thrall list scrolls): the player's choice. */
    _listMode() {
        try { return game.settings.get(MODULE_ID, "deckThrallList") === "scroll" ? "scroll" : "fit"; }
        catch { return "fit"; }
    }

    /** Point the open deck at another necromancer and run the setup check for them. */
    setNecromancer(necroId) {
        if (!game.actors.get(necroId)) return;
        this.necroId = necroId;
        this.spiritStates = {};
        this.openDrawers.clear();
        this._seen = null;
        this._lastFocus = undefined;
        this._spellcastingChecked = false;
        return this.render({ force: true });
    }

    /** Show the setup reminder if the user owns this Necromancer and hasn't suppressed it. */
    _checkSpellcasting() {
        const actor = game.actors.get(this.necroId);
        if (!actor || actor.getFlag(MODULE_ID, "suppressSpellcastingCheck")) return;
        // GMs implicitly own everything; only prompt them for characters they own explicitly.
        if (!userOwns(actor, { explicit: true })) return;
        openSpellcastingCheckDialog(actor, checkNecroSpellcasting(actor));
    }

    /** @override */
    _onRender(context, options) {
        super._onRender(context, options);
        this._shown = LOOKS.get(context) ?? null;
        const html = this.element;
        const root = html.querySelector(".el-deck");
        if (!root) return;

        if (!this._spellcastingChecked) {
            this._spellcastingChecked = true;
            this._checkSpellcasting();
        }

        // Fit the window to everything it holds and to the screen: no cut-off rows, no scrolling (deck-fit.js).
        // Without a saved place, the first fit centres it.
        this._fitter ??= new DeckFitter({
            app: () => this.element,
            apply: (pos) => this.setPosition(pos),
            where: () => (this._placed ? { left: this.position.left, top: this.position.top } : {}),
            preferWidth: () => this._saved?.width ?? 0,
            mode: () => this._listMode(),
            fitted: (root) => DeckMotion.settleLights(root)
        });
        this.motion.quietSetting = !!context.quiet;
        this._fitter.fit();
        this._placed = true;
        if (options.isFirstRender) windowIn(html, this.motion.quiet);

        // Persist window position (and a width set by hand on the one-column deck) once per instance.
        if (!this._boundsListenerBound) {
            this._boundsListenerBound = true;
            html.addEventListener("pointerup", () => {
                if (!this.position) return;
                const fit = this._fitter?.last;
                // A width chosen by dragging the edge counts only where the deck had one roomy column.
                const width = fit?.cols === 1 && fit?.density === "roomy" && Math.abs(this.position.width - fit.width) > 2 ? this.position.width : (this._saved?.width ?? 0);
                this._saved = { left: this.position.left, top: this.position.top, width };
                localStorage.setItem(`necro-deck-bounds-${game.user.id}`, JSON.stringify(this._saved));
                if (width !== fit?.width) this._fitter?.schedule();
            });
        }

        // ---- Motion: hand the new elements over; new thralls rise in, the first render settles in.
        const ids = new Set(context.activeThralls.map(t => t.id));
        const firstRender = this._seen === null;
        const arriving = firstRender ? new Set() : new Set([...ids].filter(id => !this._seen.has(id)));
        this._seen = ids;
        this.motion.attach(root, { arriving });
        if (firstRender) this.energy.opening();
        this.energy.attach(root, { arriving });
        if (arriving.size) {
            const tile = this._raisedWith && root.querySelector(`.el-tile.${this._raisedWith}`);
            this.energy.raised(tile || root.querySelector(".el-tile"), arriving);
        }
        if (firstRender) {
            root.classList.add("opening");
            this.motion.opening();
            setTimeout(() => root.classList.remove("opening"), 1600);
        }
        if (this._lastFocus !== undefined && this._lastFocus !== context.currentFP) {
            this.motion.focusChanged(this._lastFocus, context.currentFP);
            if (context.currentFP < this._lastFocus) this.energy.focusSpent(this._lastFocus);
        }
        this._lastFocus = context.currentFP;

        // ---- The thrall list: fit or scroll (the setting re-renders the deck when it changes)
        bindListFade(root.querySelector(".el-roster"));
        html.querySelector(".list-mode-btn")?.addEventListener("click", (e) => {
            e.preventDefault();
            game.settings.set(MODULE_ID, "deckThrallList", this._listMode() === "scroll" ? "fit" : "scroll");
        });

        // ---- Header
        html.querySelector(".spirit-form-btn")?.addEventListener("click", async (e) => {
            e.preventDefault();
            const btn = e.currentTarget, on = await toggleSpiritForm(game.actors.get(this.necroId) || game.user.character);
            if (on === null) return;
            btn.setAttribute("aria-pressed", String(on));
            btn.dataset.tooltip = `Spirit form: ${on ? "on" : "off"}. Right-click: look and sounds`;
        });
        html.querySelector(".spirit-form-btn")?.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            this.openTool("spirit");
        });
        html.querySelector(".set-default-img-btn")?.addEventListener("click", (e) => { e.preventDefault(); this.openTool("look"); });
        html.querySelector(".effect-colors-btn")?.addEventListener("click", (e) => { e.preventDefault(); this.openTool("settings"); });
        html.querySelector(".edit-portfolio-btn")?.addEventListener("click", (e) => { e.preventDefault(); this.openTool("portfolio"); });

        // Focus flowers: click a flower to spend down to it, or the last open one to close it.
        html.querySelectorAll(".el-flower").forEach(pip => {
            pip.addEventListener("click", (e) => {
                e.preventDefault();
                return this.clickFocus(parseInt(e.currentTarget.dataset.index, 10));
            });
        });

        // Attack penalty: the light slides; no redraw needed.
        const beadLight = html.querySelector(".el-bead-light");
        DeckMotion.slideTo(beadLight, html.querySelector(".el-bead[aria-pressed='true']"), { instant: true });
        html.querySelectorAll(".el-bead").forEach(bead => {
            bead.addEventListener("click", (e) => {
                e.preventDefault();
                this.currentMap = parseInt(bead.dataset.value, 10);
                html.querySelectorAll(".el-bead").forEach(b => b.setAttribute("aria-pressed", String(b === bead)));
                DeckMotion.slideTo(beadLight, bead);
            });
        });

        // A dimmed ability says why instead of running (caught before the spell module's own listener).
        html.querySelector(".el-abilities")?.addEventListener("click", (e) => {
            const pill = e.target.closest(".el-pill[aria-disabled='true']");
            if (!pill) return;
            e.preventDefault();
            e.stopPropagation();
            notify("info", pill.dataset.tooltip || "Not available right now.");
        }, true);

        // Spirit Walk is hers, not a spell's.
        html.querySelector(".spirit-walk-btn")?.addEventListener("click", async (e) => {
            e.preventDefault();
            const btn = e.currentTarget, on = await toggleSpiritWalk(game.actors.get(this.necroId) || game.user.character);
            if (on === null) return;
            btn.setAttribute("aria-pressed", String(on));
            btn.dataset.tooltip = on ? "Spirit Walk: walls don't stop her. Click again to end it" : "Spirit Walk: pass through walls like a spirit";
        });

        // Abilities, summons and zones are bound by the spell modules.
        bindHeaderSpellButtons(this, html);
        html.querySelectorAll(".el-pill").forEach(p => p.addEventListener("click", () => this.motion.motesAt(p.querySelector(".dk-em"), { n: 4, spread: 4, rise: 10 })));
        html.querySelectorAll(".el-tile").forEach(t => t.addEventListener("click", () => {
            if (t.disabled) return;
            this._raisedWith = [...t.classList].find(c => c.endsWith("-btn"));   // where the new thralls' threads start
            t.classList.remove("called"); void t.offsetWidth; t.classList.add("called");
            this.motion.motesAt(t, { n: 5, spread: 20, rise: 14 });
        }));

        // ---- Each thrall
        for (const card of html.querySelectorAll(".el-thrall")) this._bindThrall(card);

        // ---- Release all / clear all
        holdToConfirm(html.querySelector(".dismiss-all-btn"), () => this.releaseAllThralls());
        holdToConfirm(html.querySelector(".dismiss-effects-btn"), () => this.clearAllEffects());
    }

    // ---- What the header, the roster and the release row do. The command wheel (radial-menu.js) calls
    //      these same methods, on the open deck or on its stand-in, so nothing is decided twice.

    /** The header's three tools: "look", "settings" or "portfolio". */
    openTool(which) {
        if (which === "look") return openDefaultLookDialog(game.actors.get(this.necroId) || game.user.character);
        if (which === "spirit") return openSpiritPanel(game.actors.get(this.necroId) || game.user.character);
        if (which === "settings") return openNecroSettingsDialog(game.actors.get(this.necroId) || game.user.character);
        const actor = game.actors.get(this.necroId);
        if (!actor) return notify("warn", "No Necromancer found!");
        new PortfolioEditor(actor).render(true);
    }

    /** A Focus flower was clicked: spend down to it, or close the last open one. */
    async clickFocus(clickedIndex) {
        const actor = game.actors.get(this.necroId) || game.user.character;
        if (!actor) return;
        const currentFP = actor.system?.resources?.focus?.value || 0;
        const newFP = (clickedIndex === currentFP) ? currentFP - 1 : clickedIndex;
        await actor.update({ "system.resources.focus.value": Math.max(0, newFP) });
    }

    async releaseAllThralls() {
        const actor = game.actors.get(this.necroId) || game.user.character;
        try {
            const count = await dismissAllThrallsForActor(actor);
            notify("info", count > 0 ? `Released ${count} thrall(s).` : "No matching thralls to release.");
        } catch (err) {
            console.error(err);
            notify("error", `Release all thralls failed: ${err?.message ?? err}`);
        }
    }

    async clearAllEffects() {
        const actor = game.actors.get(this.necroId) || game.user.character;
        try {
            if (this.rendered) this.element.querySelectorAll(".el-zone").forEach((z, i) => setTimeout(() => z.classList.add("gone"), i * 150));
            await dismissAllEffectsForActor(actor);
            notify("info", "All grave effects and hazards cleared.");
        } catch (err) {
            console.error(err);
            notify("error", `Clear all effects failed: ${err?.message ?? err}`);
        } finally {
            this._queueRender(900);
        }
    }

    /** Dismiss one thrall. Its card starts leaving at once; the token follows. */
    async dismissThrall(tokenId) {
        const tokenDoc = canvas.scene?.tokens?.get(tokenId);
        if (!tokenDoc) return;
        const leaving = this.motion.release(tokenId);
        this._releasing.set(tokenId, leaving);
        try {
            await executeDelete(tokenDoc.id, undefined, { dismiss: true });
            notify("info", `Dismissed ${tokenDoc.name}.`);
        } catch (err) {
            console.error(err);
            this._releasing.delete(tokenId);
            this._queueRender(0);
        }
    }

    /** Select a thrall's token and pan to it. Returns the token, or null if it has gone. */
    selectThrall(tokenId, { add = false } = {}) {
        const token = canvas.tokens?.get(tokenId);
        if (!token) return null;
        token.control({ releaseOthers: !add });
        canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 400 });
        return token;
    }

    _bindThrall(card) {
        const tokenId = card.dataset.tokenId;

        // Damage type: the light slides to the choice; Strikes and Charges read it from spiritStates.
        const light = card.querySelector(".el-dmg-light");
        DeckMotion.slideTo(light, card.querySelector("[data-dmg][aria-pressed='true']"), { instant: true });
        card.querySelectorAll("[data-dmg]").forEach(btn => {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                this.spiritStates[tokenId] = btn.dataset.dmg;
                card.querySelectorAll("[data-dmg]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
                DeckMotion.slideTo(light, btn);
            });
        });

        // Spell drawer: remembered across redraws.
        const toggle = card.querySelector(".el-cmd.spells");
        const drawer = card.querySelector(".el-drawer");
        toggle?.addEventListener("click", (e) => {
            e.preventDefault();
            const open = !drawer.classList.contains("open");
            drawer.classList.toggle("open", open);
            toggle.setAttribute("aria-expanded", String(open));
            if (open) this.openDrawers.add(tokenId); else this.openDrawers.delete(tokenId);
            // The window makes room as it opens, and gives it back once it has folded.
            this._fitter?.drawer(drawer, open, this.motion.quiet);
            // A scrolling list brings the opened spells into view.
            if (open) setTimeout(() => drawer.isConnected && revealInList(drawer.closest(".el-roster"), card.parentElement, this.motion.quiet), this.motion.quiet ? 0 : 360);
        });

        // A long spell list gets a filter: type a few letters, Enter casts the only match.
        const filter = card.querySelector(".el-filter input");
        // The deck redraws as tokens move; what she typed survives it.
        this._filters ??= new Map();
        filter?.addEventListener("input", () => {
            const q = filter.value.trim().toLowerCase();
            if (q) this._filters.set(tokenId, filter.value); else this._filters.delete(tokenId);
            for (const li of card.querySelectorAll(".el-spells li")) {
                const btn = li.querySelector(".el-spell");
                li.hidden = q ? (!btn || !btn.textContent.toLowerCase().includes(q) || btn.classList.contains("recent")) : false;
            }
        });
        if (filter && this._filters.has(tokenId)) {
            const had = this._filterFocus === tokenId;
            filter.value = this._filters.get(tokenId);
            filter.dispatchEvent(new Event("input"));
            if (had) filter.focus({ preventScroll: true });
        }
        filter?.addEventListener("focus", () => { this._filterFocus = tokenId; });
        // A redraw removes the box without the user leaving it; only a real blur forgets the focus.
        filter?.addEventListener("blur", () => setTimeout(() => { if (filter.isConnected && this._filterFocus === tokenId) this._filterFocus = null; }));
        filter?.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && filter.value) { e.preventDefault(); e.stopPropagation(); filter.value = ""; filter.dispatchEvent(new Event("input")); }
            if (e.key !== "Enter") return;
            e.preventDefault();
            const shown = [...card.querySelectorAll(".el-spells li:not([hidden]) .el-spell:not([aria-disabled='true'])")];
            if (shown.length === 1) shown[0].click();
        });

        // Strike, Charge and every grave spell: one click runs it.
        card.querySelectorAll("[data-action-key]").forEach(btn => {
            btn.addEventListener("click", (e) => this._runAction(e, tokenId, btn));
        });

        // Dismiss: hold the ✕. The card starts leaving at once; the token follows.
        holdToConfirm(card.querySelector(".kill-btn"), () => this.dismissThrall(tokenId));

        // The eye on the portrait opens the full-body art.
        card.querySelector(".el-view")?.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            showFullBody(canvas.tokens?.get(tokenId)?.document);
        });

        // Click the thrall to select and pan to it; hovering the card lights its token.
        card.querySelector(".el-who")?.addEventListener("click", (e) => {
            if (e.target.closest(".kill-btn, .el-view")) return;
            e.preventDefault();
            this.selectThrall(tokenId, { add: e.shiftKey });
        });
        card.addEventListener("mouseenter", (e) => {
            const token = canvas.tokens?.get(tokenId);
            if (token?.isVisible && !token.controlled) token._onHoverIn(e);
        });
        card.addEventListener("mouseleave", (e) => {
            const token = canvas.tokens?.get(tokenId);
            if (token?.isVisible && !token.controlled) token._onHoverOut(e);
        });
    }

    /** Spell keys she used last (newest first), kept per necromancer in this browser. */
    _recentFor(necroId) {
        try { return JSON.parse(localStorage.getItem(`${MODULE_ID}.recentSpells.${necroId}`) || "[]").slice(0, 3); }
        catch { return []; }
    }

    _noteRecent(necroId, key) {
        if (!key) return;
        const list = [key, ...this._recentFor(necroId).filter(k => k !== key)].slice(0, 3);
        try { localStorage.setItem(`${MODULE_ID}.recentSpells.${necroId}`, JSON.stringify(list)); } catch { /* storage full or blocked */ }
    }

    async _runAction(e, tokenId, button) {
        e.preventDefault();
        if (button.getAttribute("aria-disabled") === "true") {
            if (button.dataset.tooltip) notify("info", button.dataset.tooltip);
            return;
        }
        if (BUSY_THRALLS.has(tokenId)) return;
        const action = button.dataset.actionKey;
        const handler = THRALL_ACTIONS[action];
        if (!handler) return;
        if (button.classList.contains("el-spell")) this._noteRecent(this.necroId, action);
        const actor = game.actors.get(this.necroId) || game.user.character;
        if (!actor || !canvas.scene) return notify("error", "Necromancer or scene not found.");
        const tokenDoc = canvas.scene.tokens.get(tokenId);
        if (!tokenDoc) return notify("error", "That thrall is no longer on the scene.");
        if (!tokenDoc.actor?.isOwner) return notifyForce("warn", "You don't own this thrall. Ask the GM to give you ownership.");

        BUSY_THRALLS.add(tokenId);
        button.disabled = true;
        // Her light runs to the thrall beside the action itself; it never holds the roll up.
        const spell = button.classList.contains("el-spell");
        this.motion.command(tokenId, spell ? "lav" : "gold");
        this.energy.command(tokenId, spell ? "void" : "gold");
        try {
            await guardAction(() => handler({ deck: this, actor, tokenDoc, tokenId, event: e }));
        } finally {
            BUSY_THRALLS.delete(tokenId);
            if (button.isConnected) button.disabled = false;
        }
    }
}
