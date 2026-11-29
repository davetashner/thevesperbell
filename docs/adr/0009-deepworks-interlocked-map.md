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

The owner accepted the draft and its seven choices on 2026-11-29 ("These are good"), then revised four of them the
same day after an independent critique (see Evidence):

| # | Question | Decided | Alternative not taken |
| --- | --- | --- | --- |
| 1 | Where you wake after dying in the mine | At the lit lamp, carried there by Horn (a bandage you did not tie; counts towards `horn.rescues`); before Kettleback, at a fee, when goblins brought you down and the camp is not at war with you | A plain lamp wake (the bible rules out a bonfire reload, §4.5); always at the goblin camp |
| 2 | What a death costs | Nothing beyond the walk back | Dropping something you must return for |
| 3 | One lamp or two | One, in the winch house | A second lamp by the breach |
| 4 | Who you meet in the mine | Goblin sentries above, as a stealth zone with nets, alarms and capture; the song-drawn Forgotten below, thickening towards the Bell Line. No ooze, mimics or Hollow | The first draft's goblin patrols, Tallow Ooze, dead miners and mimics (four bible edits); goblins only |
| 5 | Did Vane deepen the cage shaft? | Yes, to haul relics up; its lowest stop is the haulage landing in his sealed gallery | The cage stops at the silver level |
| 6 | Can the sorcerer lift the barred door early? | Yes: anything that can pull the bar from the near side lifts it, which today is Mage Hand | Nobody opens it except from the far side |
| 7 | What the Frozen Channel gives | It lowers the flooded gallery to reach a sump ladder up to the far side of the silver seams | Draining the Weeping Adit (breaks the bible's barge entry); a cache |
| 8 | Sideways links | Add both: the old-galleries grille as a hatch barred from below with a ladder up from the silver seams, and an optional one-way ore chute from the side working to the lower Deepworks | The hatch only; neither until after a playtest |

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

An independent critique of the first draft (a second model, asked to be unkind and to check canon; its citations
were verified against the bible) found:

- The three shortcuts made a fan, not a web: all ended at the lamp and were announced there, so no door's other
  side came as a surprise. Hence decision 8 and rule 6 in `deepworks.md`.
- The draft's enemies broke canon: the Tallow Ooze is the priory's candle-wax and mimics belong to the scriptorium
  and the Knot (§8); beat 7 had the first Forgotten in the Knot's Outer Ring; the goblins are wary, not murderous.
- Vane's foreman is Duggan Marl, alive in Kettleback's crate (§5.10), so the draft's "dead foreman" did not exist.
- A lamp wake is the bonfire reload §4.5 rules out for the Knot; draining the Adit broke the barge entry of beat 5.
- Vane's door had routes for only two classes, short of the route matrix's three plus an any-class route.
- The first playtest sat about twenty beads away, behind creatures that are not built.

Not done: the layout has not been played. The distances in `deepworks.md` are estimates from the grey-box. The
reviewer also disagreed with decision 6 (it hands one class the moment the loop exists to create); the owner's
choice stands.

Open: how Horn passes Vane's locked door each night carrying sleepers (beat 2). One answer that fits decision 5 is
that he climbs the deepened shaft, which would put his marks on its walls where the cage's first ride can show them.

## Consequences

- New canon: Vane deepened the winch shaft below the Bell Line; a rest lamp stands in the winch-house window; the
  first Forgotten are met in the mine, come up through the breach; Horn carries the fallen to the lit lamp. The
  story bible and `dungeon.md` are updated with this ADR.
- New mechanics that the priory and the Knot will reuse: barred doors, lamps, waking at a lamp, a moving lift.
- Once the cage's silver landing is open, the goblin camp can be bypassed on return trips. The first descent still
  passes through it.
- The old galleries need goblin sentries (`mw-e13.6`); the layout, its shortcuts and the silver level can be built
  and played with the Forgotten, which exist.
- `dungeon.md` open questions 6 (for the Deepworks) and 7 are answered; `mw-e42.2` changes the tested data.
- The Weeping Adit is unchanged.

## Revisit triggers

- The owner's blind playtest (`mw-e42.22`) ends with a sketch that cannot place two of the three shortcuts.
- The run-back validator (`mw-e42.20`) cannot meet the budgets without moving a canon area.
- Waking at the lamp with nothing lost makes deaths in the mine free of tension in playtests: reopen decision 2.
