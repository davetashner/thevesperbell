# Spell catalogue (E08)

Every spell is one JSON file in `src/content/data/spell/<id>.json` (field reference:
`docs/content/spell-schema.md`), run by the one pipeline in `src/sim/magic` (ADR-0007). A spell never
needs a code change; a missing capability is a new generic op or delivery, never a spell-id branch.
Ember (`mw-e08.2`) is the first shipped spell and sets the pattern below. Numbers were chosen
2026-10-24 under the owner's "make good decisions" and live in the files, not here, when they differ.

## Pattern for a new spell

1. `src/content/data/spell/<id>.json`: school, tier, `cost.mana`, `castTime`, `cooldown`, one delivery,
   effect ops, `vfxCue` / `sfxCue` placeholders (`vfx-spell-<id>-cast`, `sfx-spell-<id>-cast`), `bookId`.
2. The teaching book `src/content/data/item/<id>.json`: item id equals the spell id, so the cover art id
   is `ui-book-cover-<id>`; `book.teaches` names the spell. Icons `icon-item-<id>-01` and
   `icon-spell-<id>` go in `src/ui/icons/icon-manifest.json` as placeholders.
3. The spell's scroll (`scroll-of-<id>`) gets `book.casts: "<id>"`. Reading it is `mw-ju8.17`.
4. `tests/integration/<spell>.test.ts` (or `spell-<id>.test.ts`) loads real content, marks the spell and
   book exercised (`markExercised`), and names each AC. Effects are tested through real world rules
   (fire, heat, light), never by asserting the op list.
5. The capability `spell.<id>` already exists in `capability/spells.json`.

Cue ids: a spell file names one `vfxCue` and one `sfxCue`. The finer cues (`-travel`, `-impact`, the
steam puff) are cue-sheet rules on sim events (`SpellCast`, `SpellHit`, `SpellQuenched`) and are added by
the asset integration beads (`mw-e37.73`, `mw-e38.43`).

## Ember (fire, tier 1)

A cheap, short-range ignition bolt: light a candle, rope or oil, or set a flammable creature alight.

| Field | Value | Why |
|---|---|---|
| Mana | 4 | A sorcerer's 100-point pool pays for 25; the free-to-use verb the fire chain starts from (ADR-0004) |
| Cast time / cooldown | 0.3 s / 0.5 s | Near instant, but a 2 casts/s ceiling so it cannot spam-heat a target dry |
| Delivery | projectile, 14 m/s, 12 m range, radius 0.12 m, straight | "Slow" (a walking player outruns nothing, but a guard can step aside) and "short range"; no arc, so aim is precise |
| Damage | 2 fire | 10 % of the reference Firebolt (20 fire, as the `fixture-bolt`), the AC-5 ceiling; `mw-e08.3` should keep Firebolt at 20 or more |
| Heat | 500 °C, 0.25 m sphere, no falloff | Ignites anything with an ignition point up to 450 °C (wood 300, straw, rope, paper, cloth) at once; the small radius keeps it a single target |
| Light | 25 (a torch is 100), 2.5 m, follows the bolt | A visible spark, not a lantern; it gives the caster away a little |
| Noise | 40 dB at release, 45 dB at impact | Quieter than the fire school default (65 dB): a hiss and a pop |
| Water | `quenchedByWater` | Launched underwater or flown into water, it fizzles with no effect, spends nothing, and emits `SpellQuenched` (steam cue) |

Rules it relies on, all from properties: wet objects (wetness 0.5 or more) do not ignite; each Ember
that lands boils off about 0.2 wetness (heat.evaporate, with steam), so a saturated crate is dried
below the soaked threshold by the third Ember and lit by a later one. A damp flammable material
(ivy, wetness 0.2) needs a second Ember: the first only dries it. A creature burns only if it has
the `flammable` property.

Not too useful: no `tooUseful` flag. Ember is deliberately weak in combat and strong at puzzles.

## Mage Hand (arcane, tier 1)

Telekinesis (`mw-e08.10`): hold a distant object, carry it with the aim point and use it from afar.
The generic `tether` delivery (`src/sim/magic/tether.ts`) does the work; the spell file only sets numbers.

| Field | Value | Why |
|---|---|---|
| Mana | 6 to start, then 2 a second (channel) | Sustained: cheap to grab, a real drain to hold a long time |
| Cast time / cooldown | 0.4 s / 1.5 s | A short reach-out; the cooldown starts when the hold ends, so it cannot be flicked on and off |
| Range | 15 m, line of sight | Beyond a thrown bolt, short enough to need the caster in the room |
| Weight limit | 25 kg (`weight` property) | Lifts crates, jars, keys and stools (1-10 kg); not barrels, statues or people. Above it: `ForceResisted`, the cast fizzles |
| Follow speed | 12 m/s, stopped by solid geometry | The object trails the aim by well under 0.3 m at walking-to-running aim speeds; it never passes through a wall |
| Sight | 0.5 s grace, then it drops | Lets go of what it can no longer see; the object holds still meanwhile |
| Use | `tether-use` command | Performs the held object's primary affordance through `interactRemotely`, the same door as a hand interaction, so levers, switches, doors and pick-ups behave identically. Bound to Interact (E, pad A) while a tether is held (`SpellCaster`, mw-e08.25); that press triggers no nearby interaction, and the reticle says "Use" when it would work |
| Let go | `tether-release` command | Cancel cast (B, pad D-pad down) lets go and ends the channel; releasing the cast key does the same |
| Hold | at most 60 s | A scroll's free cast has no channel to end it |

Too useful, on purpose (`tooUseful`): there are no per-object exceptions. A held object is moved by teleporting its
body each tick, so it carries no speed and cannot be used as a weapon (throwing is `mw-e08.11`). A held crate
set down on a pressure plate weighs on it like any crate.

## Blink (arcane, tier 2)

A short teleport (`mw-e06.12`, CONSTITUTION: "teleport several meters"): the `displace` op in `teleport` mode over a
`summonPoint` delivery. `swap` (trade places with a creature) and `dash` modes share the same placement code
(`src/sim/magic/displace.ts`). These are deliberately conservative first numbers; tune with playtesting.

| Field | Value | Why |
|---|---|---|
| Mana | 20 | A fifth of a sorcerer's pool: a route-opener, not a spammable dodge |
| Cast time / cooldown | 0.3 s / 4 s | Quick to cast, slow to repeat; balance is mana, cast time and cooldown only |
| Range | 8 m, line of sight | Clears a 2.5 m gap with room to spare and reaches a ledge 7 m away and 3 m up (`mw-e08.12`) |
| Placement | Capsule swept 0.5 m above the feet, fits back from the wall in 0.25 m steps, floor within 1 m | Never inside geometry; knee-high clutter (a plank bridge) is flown over |
| No floor within 1 m | Arrives at the point and falls | Failure creates stories (`mw-e06.12` AC-4) |
| Restraints | Any `restraint`-tagged status (rooted…) on the caster ends when Blink lands | Stepping out of a hold is the point (`mw-e08.12` AC-4); no per-status exceptions |
| Seen | A guard that watched the caster leave remembers the origin as the last-known position | Nothing in Blink tells the AI where the destination is; only perception does (`mw-e08.12` AC-5) |
| Cues | `vfx-spell-blink-depart` / `sfx-spell-blink-depart` placeholders | The spell entry holds one cue each; an arrival cue is the asset beads' to add |
| Refused | `no-line-of-sight`, `no-space`, `out-of-reach` | A refusal is a gate failure: nothing is spent |
| Noise / light | 25 dB at each end, a small flash at the arrival | Stealth hears and sees a Blink |

Too useful, on purpose (`tooUseful`): no pairwise exceptions. Taught by the tome `blink` (`item/blink.json`); the
class starts do not include it.

## Thunderclap (storm, tier 2)

A point-blank shockwave (`mw-e08.8`, CONSTITUTION: "short-range shockwave with substantial environmental
effects") and the first spell on the `aoe` delivery. It reshapes a room in one cast: foes drop, glass
shatters, what hangs comes loose, and everyone nearby hears it. Every part is a generic op or property; nothing
names Thunderclap. Conservative first numbers; tune with playtesting.

| Field | Value | Why |
|---|---|---|
| Mana | 40 | Two fifths of a sorcerer's pool: a room-changer, not a spammable nudge |
| Cast time / cooldown | 0.8 s / 10 s | A visible wind-up (the caster is exposed while it builds), then a long rest |
| Delivery | `aoe` sphere, 8 m, centred on the caster, linear falloff, line of sight | Every effect scales by `1 - d / 8`; the caster is never inside their own area, so there is no self-shove. Fully covered targets (behind a wall) are spared |
| Shove | `force` push, 900 N·s at the centre | A creature loses 0.1 poise per N·s, so a 40-poise creature falls within about 4.4 m (AC-4); at the rim it only flinches. A creature with poise is never "anchored" to this shove |
| Break and shake | `stimulus` blunt, 400 J at the centre, on each thing reached | Glass (5 J) breaks out to about 7.9 m; ice (40 J) to 7.2 m; a thing that is `unstable` at 60 J (a chandelier) is reached out to 6.8 m. Fragile breaks and `unstable` shakes through one stimulus, no pairwise rule |
| Deafened | `status` `deafened`, 5 s | `hearing` x0.25 (see below) |
| Noise | 100 dB at release, none at impact | One boom at the caster, heard through walls and doors by propagation (`mw-e09.3`); the per-target impact would repeat it |

**Deafened** is an ordinary status with a `hearing` modifier (`status.modifiers[].stat`). Perception reads it
each tick (`hearingScale` in `src/sim/perception/system.ts`, wired in `src/game/creatures/ai.ts`) and keeps the
creature's noise listener in step: its range is multiplied by the scale and its threshold rises by
`(1 - scale) * 60` dB. At x0.25 a creature with 20 m and 45 dB hears out to 5 m and from 90 dB, so it hears a
shout beside it but not the guards across the room, until the 5 s are up. The boom itself is heard first (noise
propagates the tick the spell is cast, before the status lands).

**Unstable** (`src/sim/mechanisms/unstable.ts`) is the existing `unstable` property made to do something: the
joules of one push, blast or quake that topple the thing. A blunt stimulus counts as its joules; a force stimulus
as the kinetic energy it gives the thing, `I^2 / 2m`. At or above the threshold a suspended thing is released (its
`suspended` property turns false, blamed on whoever sent the shock, and it falls under physics; the rope is not
cut) and `unstableToppled` is emitted. Nothing is unstable until a material or a placement says so (the default is
1e9 J): the chaos room's and chandelier room's chandeliers still hang through a Thunderclap until their spawns
set `unstable` (a follow-up: setting it moves those scenes' state hashes).

Taught by the tome `thunderclap` (`item/thunderclap.json`); the class starts do not include it. Not `tooUseful`.

## Animate Bones (necromancy, tier 2)

The first necromancy spell and the first summon a player can cast (`mw-e08.21`). Remains within reach are raised as
a temporary skeletal servant that fights for the caster; when it expires it crumbles back into remains. It is
forbidden magic: a lawful witness who sees the cast emits `ContrabandWitnessed` (`src/sim/magic/legality.ts`).
Nothing in `src/sim` names it; it is data over the generic `summon` op. Conservative first numbers.

| Field | Value | Why |
|---|---|---|
| Mana | 35 | A little over a third of a sorcerer's pool, less than Thunderclap's 40 because it needs scarce material |
| Cast time / cooldown | 1.2 s / 15 s | A slow, visible rite; the long rest keeps it from becoming an army |
| Delivery | `summonPoint`, 2 m, no line of sight | The point is at the caster's feet; the material search does the reaching |
| Material | `consumes` `remains`, 6 m, 1 | No remains within 6 m of the point: refused by the `summon` gate as `no-material` (a `SpellFizzled`, no mana taken) |
| Servant | `forgotten-skeleton-servant`: 60 hp, 30 poise, the miner's chop and slash | A lighter, frailer Forgotten than the miner (100 hp); it joins the caster's faction |
| Duration / cap | 45 s / `maxActive` 2 | A third servant dismisses the oldest, which leaves its bones behind |
| Leaves | `leaves` `remains` | On expiry or replacement an inert `remains` object stands where it fell, so the bones can be raised again. A servant that is killed leaves its corpse to the creature rules |
| Noise | 25 dB at release | Quiet but not silent |

**Only inert remains qualify.** The material scan skips any entity with a creature body and health left, even one
that carries the `remains` property (the servant itself does, so a dead one can be raised again). A hostile living
skeleton is never converted; one at zero health is raisable.

Taught by the forbidden tome `animate-bones` (`item/animate-bones.json`; `legality: forbidden`, `noSell`); the class
starts do not include it. Necromancy's miscast table is `miscast-table/necromancy.json` (a chill, a loud rattle, a
slowing weight). Remains in the world: nothing in the shipped scenes carries the property yet; a defeated Forgotten
leaves a corpse, which the creature rules own. Placing remains and the tome is E24-E26.

## Wellspring (conjuration, tier 1)

A burst of conjured water at an aimed point (`mw-e08.6`): the connective tissue for combinations. It douses fire,
soaks things so storm and frost spells bite harder, and fills basins and scale pans. Every consequence is a
property or the one stimulus API; nothing in `src/sim` names Wellspring. Conservative first numbers; tune with
playtesting.

| Field | Value | Why |
|---|---|---|
| Mana | 12 | A first-step utility: cheaper than Ember's firebolt-class peers, so it is used on puzzles and fires, not saved |
| Cast time / cooldown | 0.6 s / 6 s | A short wind-up; the cooldown keeps it from being a hose |
| Delivery | `aoe` sphere, 3 m, `origin: aim`, range 12 m, `settle` 10 m, line of sight, no falloff | Full soak anywhere in the 3 m; walls shelter what they cover |
| Splash | `stimulus` water, 1.0 wetness, contact, on each thing reached | Raises `wetness` (capped by `absorbency`). At 0.5 or more a thing is soaked: it will not ignite and conducts charge; burning things are extinguished by the fire rules. Wet lasts as long as the drying rules say (120 s default), not a spell timer |
| Puddle | `spawnVolume` decal 3 m, water 0.1 per second, 15 s, tick 0.5 s | Keeps soaking whatever stands in it, so a creature that steps in after the splash is wetted; it is a stimulus volume, not a `waterSurface` entity, and is gone at 15 s |
| Noise | 30 dB at release, 40 dB at the splash | Quiet: a splash, not a boom |

**Settling onto the floor.** The `aoe` delivery's `settle` (metres, default 0) lets an aimed centre fall straight
down onto the first solid collider under the aim point, within that distance, and sit 0.1 m above it so its own
line of sight does not start inside the floor. With no floor in reach the cast fizzles (`no-floor`) and nothing
is spent: the water fell out of the world. It needs the area's sight world; without one the centre stays where
it was aimed.

**Vessels** (`src/sim/mechanisms/vessels.ts`). An entity given a `WaterVesselComponent` (a capacity in kg, and the
`container` property by the scene author) takes `wetness x 20 kg` from every water stimulus that reaches it, up to
its capacity, and its `weight` property rises by what it took, so a pressure plate under it reads the water. One
splash is 20 kg; the puddle tops it up, 1 kg per tick-interval at full overlap. Nothing is a vessel until a scene
makes it one, so no existing scene or save changes.

**Miscast** (`miscast-table/conjuration.json`, the school's first table): `stray-splash` (low, a cupful wets the
caster's boots), `soaking-gush` (low and mid, the water forms around the caster: soaked, and so conductive),
`burst-pipe` (mid and high, a 3 m soak and a small push).

Taught by the tome `wellspring` (`item/wellspring.json`, restricted as the story bible's Conjuration is, uncommon);
the class starts do not include it. Not `tooUseful`. Placeholder cues: `vfx-spell-wellspring-burst`,
`sfx-spell-wellspring-splash`, icons `icon-spell-wellspring` and `icon-item-wellspring-01`.
