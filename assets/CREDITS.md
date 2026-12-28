# Credits for bundled art

## `thralls/` — the thirty-seven thrall looks

`thralls/thrall-token-01..37.webp`, `thralls/thrall-portrait-01..37.webp` and
`thralls/thrall-full-01..37.webp` are original art made for this module (December 2026): generated
with OpenAI image generation through the Codex CLI, then keyed, colour-graded and cut by
`tools/key_token.py`, `tools/grade_token.py` and `tools/find_ring.py`. Prompts and sources are in
`design/art-src/thralls/`. Each number is one matched set (token, portrait, full body); a summon
picks one set at random.

Sets 01-06 are the first young man in six poses; 07 is the young woman; 08-10 are three more men
(a soldier with a gorget, a red-haired man, a pale-haired man holding a flower) and 11-13 three more
women (curly-haired, auburn with a torn veil, platinum with braids). The portraits and full bodies
of 07-13 were cut by `tools/cut_char.py`.

Sets 14-18 are the young woman of set 07 in five more poses. Sets 19-30 are sets 07-18 again, edited
to carry stronger thrall marks (bone showing through laced windows, grafted limbs, iron grave-staples).
Sets 31-37 are four more men (31-34) and three more women (35-37), made with those marks.

## `summons/` — the other summons

`summons/<summon>-token.webp`, `-portrait.webp` and `-full.webp` for the Skeletal Lancer, Recurring Nightmare, Living Graveyard, Bloody Tendril, Conglomerate of Limbs,
Amalgamation and the Song of the Soul instrument: original art made for this module the same way
(December 2026), cut by `tools/cut_token.py` and `tools/cut_char.py`. Prompts are in
`design/art-src/summons/`.

The Perfected Thrall has five looks, `summons/perfected-token-01.webp` to `-05` (with matching
`-portrait-` and `-full-` files): the thrall made powerful, with a gold-thread greatsword, a needle-sword,
thread-bound fists, the shears of fate, or floating puppet swords. Each new one picks a look at random,
never the same twice in a row.

## `amalgamations/` — Amalgamate by who is fused

`amalgamations/amalgam-token-mm.webp`, `-mf` and `-ff` (with matching `-portrait-` and `-full-` files):
the Amalgamation as two men, a man and a woman, or two women, made from the first young man and the
young woman of the thrall looks. Each thrall look is tagged man or woman (flag `sex`), and Amalgamate
picks the one that fits the two thralls fused; a thrall not in the bundled art gets the default
`summons/amalgamation-*` art. Original art made for this module the same way (December 2026), cut by
`tools/cut_token.py` and `tools/cut_char.py`. Prompts are in `design/art-src/amalgams/p/`.

## `thrall.webp` (legacy)

Earlier fallback art, no longer used by the module but kept so looks saved with its path still load. It was used when a thrall or summon type points at art from a token pack that isn't
installed (for example the Paizo token modules `pf2e-tokens-bestiaries`, `pf2e-tokens-myth-and-magic`
and `pf2e-tokens-monster-core`, or `pf2e-summons-assistant`).

- **Image:** the "soulless" undead portrait from *The Battle for Wesnoth*
  (`data/core/images/portraits/undead/soulless.webp`)
  <https://github.com/wesnoth/wesnoth/blob/master/data/core/images/portraits/undead/soulless.webp>
- **Artist:** doofus-01 (the artist credit stored in the image's EXIF data)
- **License:** GNU General Public License v2 or later (as stated in the image's EXIF data). The
  Battle for Wesnoth lists its art as GPL v2 or later / CC BY-SA 4.0:
  <https://wiki.wesnoth.org/Wesnoth:Copyrights>

This image and its derivatives keep their own license. See [GNU GPL v2](../licenses/GPL-2.0.txt).
If you redistribute or modify the image, keep this credit and follow the license above.

### Derived images

`thrall-portrait.webp`, `thrall-subject.webp` and `thrall-token.webp` are made from `thrall.webp` by
`tools/make_thrall_subject.py`: the portrait is the image as-is,
the ring subject has its lower half clipped to a circle so it sits inside the token ring, and the
plain token has its bottom edge faded out. They carry the same credit and license as the source.

## `fx/` — pieces thrown and gathered by the summon animations

`fx/bone-01..09.webp`, `fx/clod-01..09.webp`, `fx/limb-*.webp` and `fx/fissure.webp` are original art made for this
module (December 2026): generated as green-screen sheets with OpenAI image generation through the
Codex CLI, then keyed and cut by
`tools/cut_sprites.py` (the fissure decal by
`tools/extract_fissure.py`, which keeps only the dark splits of a crack painting). Same terms as the other original art here.

## `fx/clips/` — outside art inside some spell films

Most spell films are built from original paintings made for this module. A few also use free art found online,
recoloured, cut and retimed. Both sources are CC0 (public domain), so no credit is required; they are listed here so
the source of every frame can be traced.

- **Necrotic Bomb** (`bomb`, `bomb_g`): `3_92.png` and `11_12.png` from jellyfish0's *Sprite Effects* on OpenGameArt
  (CC0) and `Glass.png` from the Effekseer "Pierre01" pack (CC0).
- **Bone Burst** (`boneburst`): frames from *2D Explosion Animations*
  frame-by-frame packs by Sinestesia, CC0, <https://opengameart.org/users/sinestesia>.
- **Consume Thrall** (`consume_*`): `star_06` and `star_07` from the Brackeys VFX Bundle, CC0,
  <https://brackeysgames.itch.io/brackeys-vfx-bundle>.

- **Dead Weight** (`weight`): dust shapes from `Smoke.png` in the Effekseer contributed pack "Pierre02" by Pierre,
  CC0 (credit to "Effekseer and Pierre" requested), <https://effekseer.github.io/>.
- **Blood Infusion** (`infusion_orb`): ribbon art `9_18.png` and `5_56.png` from *Sprite Effects* by jellyfish0, CC0,
  <https://opengameart.org/users/jellyfish0>.

- **Bony Barrage** (`barrage`): strike sparks from Sinestesia's *Hit Animation #2* (CC0, as above) and
  `Burst_2.png` / `Smoke.png` from the Effekseer "Pierre02" pack (CC0, as above).

- **Summon thrall** (`rise_thrall`, `rise_thrall_b`): plate, lid and dust shapes from `Glass.png`, `Smoke.png` and
  `Smoke_Lighting.png` in the Effekseer "Pierre02" pack (CC0, as above).

- **Body Shield** (`shield`): the impact streak fan from `Splash01.png` in the Effekseer "Effekseer01" pack
  (CC0, as above).

- **Skeletal Lancer summon** (`rise_lancer`): smoke curls from `5_54.png` and `6_34.png` in *Sprite Effects* by
  jellyfish0 (CC0, as above). The crack shape is masked from the "Cracked glass" icon: **Icon made by Lorc from
  game-icons.net**, licensed CC BY 3.0 (<https://creativecommons.org/licenses/by/3.0/>),
  <https://game-icons.net/1x1/lorc/cracked-glass.html>. This credit is required; the shape was redrawn as glowing
  ground cracks.

The downloaded packs themselves stay in the git-ignored `fx/found/` folder, each with its licence.

`deck/banner|backdrop|frame|mist|trail|vine.webp` (the Command Deck's painted silk, portrait ring, mist and threads) are original art made
for this module (December 2026) with OpenAI image generation through the Codex CLI, then cut and colour-graded.

`ui/radial/braid-gold|braid-void|nest-gold|nest-void|aura|bloom.webp` (the command wheel's painted energy) are original art made for
this module (December 2026) with OpenAI image generation through the Codex CLI, then cut, tiled and colour-graded.

`ui/radial/halves|wheel-sign|answer-*|face-nova|sign-*.webp` (the command wheel's two halves, what opens round a power, and its small signs) are original art
made for this module (December 2026) with OpenAI image generation through the Codex CLI, then cut and shaped. `ui/radial/orb-*.webp` are cut from Nova's own art in `nova/`.
`ui/radial/marcellus.woff2` and `ui/radial/alegreya-sans*.woff2` are the Latin letters of Marcellus and Alegreya Sans (SIL Open Font License,
`licenses/marcellus-OFL.txt`, `licenses/alegreyasans-OFL.txt`).

`fx/spirit/puffs.webp` and `ui/radial/em-spirit.webp` (her spirit form and its switch) are original art made for this
module (December 2026) with OpenAI image generation through the Codex CLI, then cut by `tools/make_spirit.py`.

## `sounds/spirit/` — the spirit sounds

Three takes each of five soft sounds (a thrall rising, its farewell, her mist gathering, the spirit form coming and
going), made for this module from noise and sine waves by `tools/make_spirit_sounds.py`. No recordings were used.

## `sheet/` — her character sheet

`sheet/*.webp` and `sheet/*.webm` are original art made for this module (December 2026) with OpenAI image generation through the Codex CLI,
then cut by [`design/sheet-art.py`](../design/sheet-art.py). The ink stains (`drop-*`, `spread`, `dry`) are made from noise by
[`design/sheet-ink.py`](../design/sheet-ink.py).

## `nova/` — Nova

`nova/*.webp` and `nova/sounds/*.ogg` came with the standalone “Elouise’s Axiom · Nova” module (author listed there as
Path of the Heroes). `star-leave.ogg` and `star-arrive.ogg` are the two halves of that
module's `star-passage.ogg`; `star-stop-1.ogg` to `star-stop-3.ogg` were synthesized for this module. Her teleport animation, `scripts/nova/star-passage.mjs`, is drawn in code and uses no image files.

`rift-open.ogg`, `rift-close.ogg`, `chain-lock.ogg`, `chain-strain.ogg`, `chain-yank.ogg`, `chain-snap.ogg` and
`chain-burst.ogg` are made by `tools/make_chain_sounds.py`. Their metal is cut from the standalone module's `chain-links.ogg`
and `chain-release.ogg`; the rest is synthesized. The cracks and chains of Astral Chains are drawn in code and use no
image files. The original style uses three.js (`scripts/nova/vendor/three.mjs`, MIT, © three.js authors; `licenses/three-MIT.txt`).

The invitation to travel (`scripts/nova/invitation.mjs`) is drawn in code around her existing poses. `nova/choice-yes.webp` and
`nova/choice-no.webp` are the buttons of `nova/dismiss.webp`, lettered anew. `nova/sounds/invite.ogg` and `chain-boom.ogg` are made by
`tools/make_chain_sounds.py`. `nova/fonts/cormorant.woff2` and
`nova/fonts/libertinus.woff2` are parts of Cormorant SC and Libertinus Serif (SIL Open Font License, `licenses/cormorantsc-OFL.txt`,
`licenses/libertinusserif-OFL.txt`).
