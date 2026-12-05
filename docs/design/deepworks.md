# The Deepworks: an interlocked mine

The Deepworks is one folded-up map around a single rest lamp: every hard stretch ends at a door or lift that opens
back to that lamp. This is the layout plan for the mine's interior, accepted by the owner on 2026-11-29
([ADR-0009](../adr/0009-deepworks-interlocked-map.md)) and built by epic `mw-e42`. It refines the mine's part of
[the dungeon network](dungeon.md); area ids, the critical path, the six ways in and the pacing rule there are
unchanged.

The model is the interlocked levels of the Dark Souls games: a hub you return to, shortcuts you open from their far
side, keys that belong to someone, and a map you learn by walking it.

## The rules

Five rules shape the map. Each leans on something the game already has.

1. **One lamp, many ways home.** The mine has a single rest lamp, in the winch house at the top. Every hard stretch
   ends at a door, ladder or lift that opens back to it. Rest points are lamps lit like a bonfire (owner,
   2026-09-27, `mw-e27.13`); this map is built around one.
2. **You see it before you can use it.** Each shortcut is visible from its closed side early: a barred door beside
   the lamp, a cage landing behind bars, a chained stop glimpsed from the cage. The player carries the question
   until they answer it from the other side.
3. **Doors open from the far side.** Shortcuts are bars lifted, latches thrown and a chain undone, never keys.
   Opening one is a small act in the world and it stays open for good.
4. **Keys are objects with owners, and never the only way.** A key is carried by someone or kept somewhere that
   makes sense. Every locked door also has other ways through, so no class is ever stuck (CONSTITUTION: problems
   support multiple solutions).
5. **Down is forward.** The mine is stacked in three levels. Going deeper is progress, and the Bell Line is a place
   you cross: a band of carved stones between the silver level and Vane's diggings.
6. **A web, not a fan.** Not every shortcut is announced at the lamp. Two links join zones sideways, so the map
   also holds a door whose other side the player has already seen and forgotten, and a fall into a place they
   recognise late. A shortcut must close a loop and keep every zone within its run-back budget of the lamp; it need
   not end at the lamp.

## The map

A side view. Solid arrows are the way through; dotted lines are shortcuts, labelled with the side they open from.

```mermaid
flowchart TB
  subgraph top["Top level"]
    gate["mine-gate<br/>six ways in"]
    winch["winch-house<br/>THE LAMP"]
    old["old-galleries<br/>goblin sentries, the powder store, the grille"]
    camp["rootcellar-camp<br/>the cutting hall"]
  end
  subgraph silverlvl["Silver level"]
    silver["silver-galleries<br/>the song-drawn dead, the powder-store key"]
  end
  subgraph below["Below the Bell Line"]
    vane["vane-sealed-gallery<br/>ledger, horn-ring"]
    breach["breach"]
    lower["lower-deepworks<br/>the Frozen Channel"]
  end
  gate --> winch --> old --> camp --> silver
  silver -->|Vane's door| vane --> breach -->|to the Knot| knot(["knot-outer-ring"])
  silver --> lower
  old -.-|grille hatch, opens from the ladder below| silver
  old -.->|ore chute, one way down| lower
  lower -.-|sump ladder, by solving the Frozen Channel| silver
  winch -.-|barred door, opens from the galleries| old
  winch -.-|cage landing gate, opens from the silver galleries| silver
  winch -.-|haulage landing, opens from Vane's gallery| vane
  river(["weeping-adit-mouth"]) -->|the Weeping Adit, a canon way in| lower
  camp -.->|Stone Stair, one way| quay(["briar-glen-quay"])
  supply(["supply-tunnel"]) -.-|cleared from Mooring's Watch| old
```

The cage shaft drops from the lamp past both lower levels, and each of its landings is opened from inside the level
it serves. On the first ride the Bell Line stones and the chained haulage landing are visible below, and the song is
audible, so the far goal is seen before it can be reached.

## Zones

The mine keeps its canon areas and their order; what changes is how they join.

| Zone (area id) | Level | Intensity | What is there | What it gives you |
| --- | --- | --- | --- | --- |
| Forecourt and gate (`mine-gate`) | Top | light | The boarded gate, the Bell Line rule carved over it, the four ways through the gate wall | A way in (six in all, with the supply tunnel and the Adit) |
| Winch house (`winch-house`) | Top | quiet | **The lamp**, in the window facing the mine road. The cage shaft, the winch lever, the barred door | Rest, and three closed shortcuts to wonder about |
| Old galleries (`old-galleries`) | Top | heavy | Square pillared halls of half-cut stone with two ways across: a lit central hall watched by goblin sentries with nets and alarm pots, and a dark side working. The locked powder store, a floor grille looking down on the silver level, the head of the ore chute | The first shortcut: the bar on the winch-house door |
| Cutting hall (`rootcellar-camp`) | Top | quiet | Kettleback, Snig, sentries, alarm pots, Duggan's crate, the head of the Stone Stair | Passage down by talk, stealth or force; the way out to the quay |
| Silver galleries (`silver-galleries`) | Middle | heavy | Narrow worked seams in a loop, the song-drawn dead thickening towards the Bell Line, the cage landing behind bars, a ladder up to the grille hatch, the Bell Line stones | The second shortcut: the cage landing gate. The grille hatch. The powder-store key |
| Vane's sealed gallery (`vane-sealed-gallery`) | Below the Line | quiet | Vane's locked door on the Bell Line, his ledger, the horn-ring, an empty strongbox, new timber, the haulage landing | The third shortcut: the haulage landing. The truth about Vane |
| The breach (`breach`) | Below the Line | light | Raw broken rock, older masonry behind it, the song | The way into the Knot; the place you can seal |
| Lower Deepworks (`lower-deepworks`) | Below the Line | light | The flooded gallery, the Frozen Channel, the foot of the ore chute, the arrival from the Weeping Adit | Optional: the sump ladder back up to the far side of the silver seams |

Heavy zones never touch: a quiet one sits between each pair, as the pacing rule in `dungeon.md` requires.

### Who you meet

- **Goblins, above.** The old galleries are a stealth zone, not a brawl. The Rootcellar goblins are wary, not
  murderous (bible §3.4): sentries with nets and very loud alarm pots hold the lit central hall, and being caught
  means being dragged to Kettleback (bible §4.5), not killed. The dark side working is the quiet way round.
- **The song-drawn dead, below.** Forgotten come up through the breach, a few in the silver seams and more towards
  the Bell Line. The player meets the first Forgotten here, not in the Knot (a bible change, ADR-0009).
- **Not in the mine:** the Tallow Ooze (the priory's candle-wax, bible §8), mimics (the scriptorium and the Knot)
  and the Hollow Sentinels, who never leave Mooring's Watch. The earlier plan's "Hollow patrols" and ooze are gone.

## Locks and keys

Four keyed locks and three shortcut doors with no key at all. Only two locks sit on the main path, and each of
those has at least four ways through.

| Lock | Where | Opens with | Who or what holds it | Other ways through |
| --- | --- | --- | --- | --- |
| Gate padlock | Forecourt | Vane's key ring | Harrow Vane, in town | Knight breaks the side boarding. Archer shoots the winch pulley. Sorcerer lifts the inner bar with Mage Hand. Thief picks it or takes the ventilation chimney. Anyone: the supply tunnel or the Adit. (Canon, bible beat 5.) |
| The camp passage | Cutting hall | Kettleback's leave | Mother Kettleback | A living lock. Talk (the default), sneak, or force; the archer and sorcerer routes are proposals in the route matrix. |
| Vane's door | The Bell Line | Vane's key ring | Harrow Vane; his foreman Duggan Marl, alive in Kettleback's crate, has the spare | Thief picks it. Knight smashes it. Sorcerer burns the hinge timbers (proposal). Archer shoots the inner latch through the transom (proposal). Anyone gets the spare by freeing or searching Duggan (Framed in Brass). |
| Powder store (optional) | Old galleries | Rusted gallery key | A Forgotten shift-boss, still wearing it, down by the Bell Line | Knight breaks the weak back wall. Thief picks it. |
| Barred door | Winch house | Nothing: a bar on the gallery side | | Anything that can pull the bar from the near side, which today means the sorcerer's Mage Hand. Everyone else walks round. |
| Cage landing gate | Silver galleries | Nothing: a latch on the gallery side | | None. You open it when you get there. |
| Haulage landing | Below the Line | Nothing: Vane's chain, inside his gallery | | None. |
| Grille hatch | Old galleries floor | Nothing: a bar on its underside | | None. You open it from the ladder below. |

The powder-store key is found two zones past its door, so using it means going back up, which the shortcuts make
cheap. Inside is lamp oil and blasting powder: one of the three canon ways to seal the breach is to collapse Vane's
tunnel (bible §4.2), and this is where the means comes from.

Vane's door is on the main path, so it is a mandatory obstacle in the route matrix and needs routes for at least
three classes plus an any-class route: key ring and Duggan's spare (any class), pick (thief), smash (knight), and
the sorcerer and archer proposals above.

## Shortcuts

Nine links: three shortcuts that return to the lamp, three sideways links inside the mine, and three the wider map
already has. The
distances are estimates from the grey-box and are budgets for `mw-e42.20` to check; tune them by playing.

| Shortcut (edge) | First seen | Opened from | Joins | Budget once open | Fact |
| --- | --- | --- | --- | --- | --- |
| Barred door (`winch-barred-door`) | Beside the lamp, on arrival | The far end of the old galleries | Winch house and the camp door | About 180 m and two patrols become at most 40 m | `world.deepworks.barred-door-open` |
| Cage landing gate (`cage-silver-landing`) | Riding the cage down and looking through the bars | The silver galleries | The lamp and the middle level | At most 60 m of walking plus one ride | `world.deepworks.silver-landing-open` |
| Haulage landing (`cage-haulage-landing`) | A chained stop below, glimpsed from the cage | Vane's gallery | The lamp and the breach | At most 60 m of walking plus one ride | `world.deepworks.haulage-landing-open` |
| Grille hatch (`grille-hatch`) | Looking down through the grille, early in the old galleries | The ladder below, in the silver seams | The old galleries and the silver galleries, away from the lamp | | `world.deepworks.grille-hatch-open` |
| Ore chute (`ore-chute`) | A dark mouth in the side working | Nothing to open: an optional one-way slide | The old galleries down to the lower Deepworks | | |
| Sump ladder (`sump-ladder`) | A ladder foot under water in the flooded gallery | The lower Deepworks, by solving the Frozen Channel | The lower Deepworks and the far side of the silver seams | | `world.deepworks.sump-drained` |
| Stone Stair (`stone-stair`) | From the quay, looking up | The cutting hall | The camp and the quay, one way down | (built) | `world.stone-stair.lowered` |
| Supply tunnel (`supply-tunnel-collapse`) | From Mooring's Watch | Mooring's Watch | The Watch and the old galleries | (built) | `world.supply-tunnel.cleared` |

**As built (`mw-e42.8`, measured on the navmesh).** The winch house is a room 24 by 14 m behind the front gate
(x 86 to 110, z 80 to 94): the lamp in a barred window of the gate wall beside the gate, the cage shaft in the west
wall, the barred door in the north wall on the rails. Behind the door a walled haulage way runs 90 m straight up the
rails to the camp door, and the old galleries, which it divides, are entered from the two wings of the gate hall.
From the lamp to the camp door is 158 m with the door barred and 105 m through it. The 40 m budget above cannot be
met in this grey-box: the gate wall, where the lamp's window is, and the camp door are 110 m apart in a straight
line, so no corridor is shorter. Closing the gap means moving a canon area (the second revisit trigger of ADR-0009):
either the cutting hall comes south until its door is within 30 m of the barred door, with the galleries wrapping
round the haulage way instead of lying between, or the budget becomes about 105 m of safe straight walking against a
longer and patrolled way round. The same stretch applies to the cage: the silver landing and Vane's gallery are 180
to 220 m north of the shaft, so a vertical shaft from the lamp cannot reach them where they are.

The cage is the spine. From the top anyone can drop it and ride down, which keeps the archer's canon way in (the
shot at the winch pulley), but the landing gates are fastened from inside the galleries. The first ride is a tour
of doors you cannot open yet.

Once the silver landing is open the cage bypasses the goblin camp. That is intended for return trips, and it means
a soured parley is not a dead end. The first descent still goes through the camp, because the landing opens only
from the galleries.

Players who come in by the supply tunnel or the Adit meet these from the far side first: they open a door and find
a lamp they have never seen. That reversed discovery is the second approach to the hub and should be staged, not
left to chance.

The Weeping Adit stays as the bible has it: the river's source, with empty barges winched up it as the any-class way
in. Solving the Frozen Channel does not drain it; it lowers the flooded gallery to reach the sump ladder.

The haulage landing matters most later. The Knot is the rest of the game, and this makes the lamp the place you
come back to from it.

## The lamp, death and the walk back

- **Lighting the lamp** claims the mine: once lit (`world.deepworks.lamp-lit`), it is where you wake. It needs
  fire, like a campfire.
- **Dying in the mine** wakes you at the lit lamp with the mine as you left it, and you did not get there alone:
  a bandage you did not tie, hoofprints in the dust. Horn crosses the mine every night and carries the fallen to
  the light. It counts towards `horn.rescues`, as waking in the Fold does, and plants the later reveal. This keeps
  the bible's rule that a death is a place and not a reload to a bonfire (§4.5). With no lamp lit, the last save
  loads, as today.
- **If goblins bring you down** and the camp is not at war with you, you wake at the camp before Kettleback
  instead, and pay her carrying fee (bible §4.5: goblins drag the beaten to her).
- **A death costs nothing else.** The walk back is the price.
- **Resting until dawn brings the mine's creatures back.** A shorter rest heals you and leaves the mine as it is.
  This is the existing repopulation rule, not a new one.
- **Shortcuts, opened doors and looted containers stay as they are** through death and rest.
- **You cannot rest with enemies near**: nothing hostile within 20 m, nothing searching for you. No hostile spawn
  or patrol point sits within 20 m of the lamp.

The endings already put Horn's lantern in the winch-house window (`dungeon.md`, ending level states). The rest lamp
stands in that window from the start, so the ending image is the lamp the player has been coming home to.

## What it needs

| Piece | State on 2026-11-29 | Bead |
| --- | --- | --- |
| Locked doors, lock tiers, keys on a keyring; per-level saved doors, switches and containers; facts; weak walls; ladders; levers | Exist | |
| A door barred from one side | Missing | `mw-e42.3` |
| Lamp rest points | Missing (campfire, inn and shrine exist; one test room) | `mw-e42.4` |
| Waking at the last lit lamp | Exists since `mw-e42.5` (respawn mode `wake-at-lamp`; proved in the rest room). The mine's rule waits for its lamp to be placed | `mw-e42.5` |
| A cage that moves | Missing (the cage is a staircase; the controller can ride platforms) | `mw-e42.6` |
| A small room proving the loop | Missing | `mw-e42.7` |
| The mine's creatures | The Forgotten exist; goblin sentries do not | goblins `mw-e13.6` |
| Ceilings and darkness in the mine | Missing | `mw-e42.19` |
| A map screen | Not planned: the map is learnt by walking it | |

Build order: the mechanics and the loop room first, then the scene zone by zone (winch house, old galleries, cage,
silver galleries, haulage landing), then keys, routes, encounters and darkness, then proof: the run-back validator,
a replay per class, playtest-harness sheets of each shortcut, and a blind owner playtest.
