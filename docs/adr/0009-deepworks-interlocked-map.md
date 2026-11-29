# ADR-0009: The Deepworks is an interlocked map around one rest lamp

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decider:** Owner
- **Bead:** `mw-e42.1` (epic `mw-e42`)

## Decision

The Deepworks is built as one interlocked map in the spirit of the Dark Souls games: a single rest lamp in the winch
house, shortcuts opened from their far side that all return to it, and keys that have owners. The layout is
[`docs/design/deepworks.md`](../design/deepworks.md). Finishing the mine this way is the next major body of work
(epic `mw-e42`), ahead of the priory and the Knot, which reuse its mechanics.

The owner accepted the draft and its seven choices on 2026-11-29 ("These are good"):

| # | Question | Decided | Alternative not taken |
| --- | --- | --- | --- |
| 1 | Where you wake after dying in the mine | At the lit lamp; before Kettleback, at a fee, when goblins brought you down and the camp is not at war with you | Always at the goblin camp (the earlier proposal in `dungeon.md`) |
| 2 | What a death costs | Nothing beyond the walk back | Dropping something you must return for |
| 3 | One lamp or two | One, in the winch house | A second lamp by the breach |
| 4 | Who walks the silver galleries | The Forgotten dead miners | The "Hollow patrols" of the earlier plan |
| 5 | Did Vane deepen the cage shaft? | Yes, to haul relics up; its lowest stop is the haulage landing in his sealed gallery | The cage stops at the silver level |
| 6 | Can the sorcerer lift the barred door early? | Yes: anything that can pull the bar from the near side lifts it, which today is Mage Hand | Nobody opens it except from the far side |
| 7 | What the Frozen Channel gives | It drains the Weeping Adit into a walkable route to the river | A cache (contents undecided) |

## Context

The dungeon plan (`dungeon.md`, `mw-e26.1`) gives the mine a mostly linear critical path with shortcuts between
regions. The owner asked for a dungeon "in the spirit of the dark souls games where it's a complex map that has
locked doors and unlockable shortcuts", and chose the Deepworks for it over the Knot, a new dungeon or a canon-free
test dungeon: it is the first dungeon players enter, it already has six ways in, and only a first grey-box exists.
CONSTITUTION §2 asks for one fantastic dungeon, problems with several solutions, and failure that creates stories
instead of a reload.

## Options considered

| Option | Summary | Result |
| --- | --- | --- |
| **Interlock the Deepworks around one lamp** | Keep the canon areas, order and entries; add three far-side shortcuts back to a winch-house lamp; wake at the lamp | **Chosen** |
| Make the Knot the interlocked map | The labyrinth by name | **Rejected**: it is the finale with fixed set pieces and is seen last |
| A new standalone dungeon | Most freedom | **Rejected**: a second dungeon against "one fantastic dungeon", and new canon |
| A grey-box proof dungeon first | Prove keys, one-way doors and lifts in about eight rooms, then apply | **Rejected as the plan, kept as a step**: `mw-e42.7` proves the loop in one room and a corridor |

## Evidence

A read of the story bible, `dungeon.md`, `route-matrix.md`, `connectivity.json`, the `deepworks` scene and the
mechanics in `src/sim` on 2026-11-29 found:

- The mine's canon areas, order, six entries and pacing rule all survive the design unchanged.
- Present: locks with tiers, keys on a keyring, per-level saved doors and containers, facts, weak walls, ladders,
  levers, the rest system and its unsafe veto, creatures returning after a night's rest.
- Missing: a door barred from one side, lamp rest points, waking at a rest point, a moving lift (the cage is a
  staircase), and every mine creature except the Forgotten.
- The bible says the Hollow Sentinels hold Mooring's Watch and never leave it (§8), which contradicted "Hollow
  patrols" in the silver galleries; it describes the Forgotten as monks and miners (§8).
- Only deaths in the Knot and the Briarwood had canon wake points; the mine's was a proposal.

Not done: an independent critique of the layout against the reference games was started and had not reported when
the owner accepted the draft. The layout has not been played. The distances in `deepworks.md` are estimates from
the grey-box.

## Consequences

- New canon: Vane deepened the winch shaft below the Bell Line; a rest lamp stands in the winch-house window; the
  silver galleries hold dead miners. The story bible and `dungeon.md` are updated with this ADR.
- New mechanics that the priory and the Knot will reuse: barred doors, lamps, waking at a lamp, a moving lift.
- Once the cage's silver landing is open, the goblin camp can be bypassed on return trips. The first descent still
  passes through it.
- The mine cannot be populated as designed until goblin fighters, the Tallow Ooze and mimics exist (`mw-e13.6`,
  `mw-e13.10`, `mw-e13.11`); the layout and its shortcuts can be built and played with the Forgotten first.
- `dungeon.md` open questions 6 (for the Deepworks) and 7 are answered; `mw-e42.2` changes the tested data.

## Revisit triggers

- The owner's blind playtest (`mw-e42.22`) ends with a sketch that cannot place two of the three shortcuts.
- The run-back validator (`mw-e42.20`) cannot meet the budgets without moving a canon area.
- The independent critique, when it reports, finds a collision with canon or a missing structural element; record
  the change here as added evidence or supersede this ADR.
- Waking at the lamp with nothing lost makes deaths in the mine free of tension in playtests: reopen decision 2.
