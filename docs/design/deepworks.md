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
| Old galleries (`old-galleries`) | Top | heavy | Square pillared halls of half-cut stone with two ways round the camp: a lit hall watched by goblin sentries with nets and alarm pots, and a dark side working. The locked powder store, a floor grille looking down on the silver level, the head of the ore chute | The first shortcut: the bar on the winch-house door |
| Cutting hall (`rootcellar-camp`) | Top | quiet | Kettleback, Snig, sentries, alarm pots, Duggan's crate, the head of the Stone Stair | Passage down by talk, stealth or force; the way out to the quay |
| Silver galleries (`silver-galleries`) | Middle | heavy | Narrow worked seams in a loop, the song-drawn dead thickening towards the Bell Line, the cage landing behind bars, a ladder up to the grille hatch, the Bell Line stones | The second shortcut: the cage landing gate. The grille hatch. The powder-store key |
| Vane's sealed gallery (`vane-sealed-gallery`) | Below the Line | quiet | Vane's locked door on the Bell Line, his ledger, the horn-ring, an empty strongbox, new timber, the haulage landing | The third shortcut: the haulage landing. The truth about Vane |
| The breach (`breach`) | Below the Line | light | Raw broken rock, older masonry behind it, the song | The way into the Knot; the place you can seal |
| Lower Deepworks (`lower-deepworks`) | Below the Line | light | The flooded gallery, the Frozen Channel, the foot of the ore chute, the arrival from the Weeping Adit | Optional: the sump ladder back up to the far side of the silver seams |

Heavy zones never touch: a quiet one sits between each pair, as the pacing rule in `dungeon.md` requires.

### Who you meet

- **Goblins, above.** The old galleries are a stealth zone, not a brawl. The Rootcellar goblins are wary, not
  murderous (bible §3.4): sentries with nets and very loud alarm pots hold the lit hall, and being caught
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
already has (the Stone Stair, the supply tunnel and the Weeping Adit). The budgets are for `mw-e42.20` to check; tune
them by playing.

| Shortcut (edge) | First seen | Opened from | Joins | Budget once open | Fact |
| --- | --- | --- | --- | --- | --- |
| Barred door (`winch-barred-door`) | Beside the lamp, on arrival | The far end of the old galleries | Winch house and the camp door | About 180 m and two patrols become at most 40 m | `world.deepworks.barred-door-open` |
| Cage landing gate (`cage-silver-landing`) | Riding the cage down and looking through the bars | The silver galleries | The lamp and the middle level | At most 60 m of walking plus one ride | `world.deepworks.silver-landing-open` |
| Haulage landing (`cage-haulage-landing`) | A chained stop below, glimpsed from the cage | Vane's gallery | The lamp and the breach | At most 60 m of walking plus one ride | `world.deepworks.haulage-landing-open` |
| Grille hatch (`grille-hatch`) | Looking down through the grille, early in the old galleries | The ladder below, in the silver seams | The old galleries and the silver galleries, out of sight of the lamp | At most 40 m to the foot of its ladder | `world.deepworks.grille-hatch-open` |
| Ore chute (`ore-chute`) | A dark mouth in the side working | Nothing to open: an optional one-way slide | The old galleries down to the lower Deepworks | | |
| Sump ladder (`sump-ladder`) | A ladder foot under water in the flooded gallery | The lower Deepworks, by solving the Frozen Channel | The lower Deepworks and the far side of the silver seams | | `world.deepworks.sump-drained` |
| Stone Stair (`stone-stair`) | From the quay, looking up | The cutting hall | The camp and the quay, one way down | (built) | `world.stone-stair.lowered` |
| Supply tunnel (`supply-tunnel-collapse`) | From Mooring's Watch | Mooring's Watch | The Watch and the old galleries | (built) | `world.supply-tunnel.cleared` |

The grey-box these estimates came from was too large for them: the first build of the hub measured 105 m through
the open barred door. The mine is therefore compacted around the winch house; the plan, its coordinates and the
planned length of every link are in [Compacted layout](#compacted-layout) below.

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

## Compacted layout

Decided by the owner on 2026-12-05 (`mw-e42.33`, ADR-0009 "Revisited"): the mine is compacted around the winch house.
The first build of the hub (`mw-e42.8`, PR #611) measured, on the navmesh, 158 m from the lamp to the camp door with
the barred door shut and 105 m through it, against a budget of 40 m. The grey-box was a linear descent 220 by 335 m:
the gate wall and the camp door were 110 m apart in a straight line, and the silver landing and Vane's gallery lay 180
to 220 m north of the cage shaft, so no corridor and no vertical shaft could fold them back to the lamp.

This section is the plan the scene beads build to. The winch house as built is the fixed point: the room x 86 to 110,
z 80 to 94, the lamp in the gate wall's barred window at x 97.5, the barred door in the north wall on the rails, the
cage gate at (86, 88) in the west wall. Everything outside the gate wall (the mine road, the forecourt, the miners'
track and the four ways in) stays where it is.

**The lengths below are planned, not measured.** They come from a script that takes the coordinate table as a plan at
0.5 m, walks it with an agent 0.4 m in radius and pulls each path taut; they should be within a few metres of the
navmesh. Each scene bead measures its own lengths on the baked navmesh again and corrects this table.

### What moves

- **The cutting hall and the camp come south.** The camp door is 20 m up the rails from the barred door, at (100, 120),
  where the old galleries used to begin. The 90 m haulage way becomes 20 m and ends in a door yard in front of the camp
  door.
- **The old galleries wrap round the camp.** A dark working on the west and a lit hall on the east, joined across the
  north, with a back cut down each side of the cutting hall to the door yard. The long way round is up a hall, across
  and down a back cut.
- **The lower levels stack under the gate hall.** The silver level is a ring of seams under the camp and the wings.
  Vane's gallery lies directly under the winch house, with the breach under the haulage way. The flooded gallery lies
  under the west wing, on the far side of the shaft from Vane's gallery.
- **The cage shaft is one vertical line** at (84.5, 88) with three stops: the winch house, the silver landing and the
  haulage landing.

Footprint: the scene was 220 by 335 m, with the interior (north of the gate wall) 196 by 252 m. Compacted, the scene is
134 by 176 m and the interior 134 by 96 m (x 26 to 160, z 80 to 176), about a quarter of the old interior's area. The
levels stay at y 0, -6 and -12.

### Plans

North is up, x runs east and z north, one character is 2 m. `.` is floor, `#` a stair run, `|` and `-` walls that
stand inside floor; rock is blank.

**Top level (y 0).** `L` lamp, `B` barred door, `C` cage shaft, `F` front gate, `c` cage bay, `i` inner bar, `s` side
boarding, `Y` door yard, `K` camp door, `S` head of the camp stair, `Q` head of the Stone Stair, `G` grille hatch,
`O` ore chute mouth, `T` supply tunnel collapse, `P` powder store.

```text
   z x:
     24        34        44        54        64        74        84        94        104       114       124       134       144       154
 174         ............................................................
 172         ............................................................
 170         ............................................................
 168         ............................................................
 166         ............................................................
 164         ............................................................
 162         .................|..                    ...|................
 160         .................|..                    ...|................
 158         .................|..                    ...|................
 156         .................|..--------------------...|................
 154  .......T................|..|...................|..|................
 152  ........................|..|...................|..|................
 150         .................|..|...#S.......#Q####.|..|................
 148         .................|..|...##.......######.|..|................
 146         .................|..|...##..............|..|................
 144         .................|..|...##..............|..|   .............
 142         .................|..|...##..............|..|   .............
 140         .................|..|...##..............|..| P .............
 138         .................|..|...................|..|   .............
 136         .................|..|...................|..|   .............
 134         .................|..|...................|..|................
 132         .................|..|...................|..|................
 130         .................|..|...................|..|................
 128         .................|..|...................|..|................
 126         .................|..|...................|..|................
 124         .................|..|...................|..|................
 122         .................|..|...................|..|................
 120         ----..-----------|..|---------K---------|..|----------..----
 118         .................|.........................|................
 116         .................|......Y..................|................
 114         .................|-----------..------------|................
 112         ........O....................|.|............................
 110         .............................|.|............................
 108         .............................|.|............................
 106         .............................|.|............................
 104         .............................|.|............................
 102         .............................|.|............................
 100         .............................|.|.........G..................
  98         .............................|.|............................
  96         .............................|.|............................
  94         .......................------|B|---.........................
  92         ...................................|........................
  90         ...................................|........................
  88         ......................C|...........|........................
  86         .....................  |....................................
  84         .......................|...........|........................
  82         .......................|....L......|........................
  80         ------------c----------|------F----|---i--------s-----------
  78         ............................................................
```

**Silver level (y -6).** `C` cage shaft (the landing is on its west face), `S` foot of the camp stair, `G` hatch
ladder, `V` Bell Line stones at the head of the stair down, `M` head of the sump ladder, `W` head of the lower stair,
`Q` the Stone Stair's landing and quay gate (not joined to the silver level).

```text
   z x:
     24        34        44        54        64        74        84        94        104       114       124       134       144       154
 154
 152                                                ....
 150                                          ######..Q.
 148                                          ######....
 146                                                ....
 144
 142
 140
 138                     .............S.......
 136                     .....................
 134                     ..W#####           ..
 132                     ..######           ..
 130                     ..                 ..
 128                     ..                 ..
 126                     ..                 ..
 124                     ..                 ..
 122                     ..                 ..
 120                     ..                 ..
 118                     ..                 ..
 116                     ..                 ..
 114                     ..                 ..
 112                     ..                 ..
 110                     ..                 ..
 108                     ..                 ..
 106                     ..                 ..
 104                     ..                 ..
 102                     ..                 ..          ......
 100                     .............................G.......
  98                     .....................................
  96                          ..                        ......
  94                          ..                        ......
  92                          ..                        ......
  90                        ......                      ......
  88                        ...... C              #####V......
  86             M................                ######......
  84             .................                      ......
```

**Below the Bell Line (y -12).** `C` cage shaft, `H` haulage landing, `D` Vane's door, `V` foot of the Bell Line
stair, `X` breach threshold, `~` the flooded channel (bed at y -16), `O` ore chute landing, `M` foot of the sump
ladder, `A` Adit arrival, `n` and `f` the Frozen Channel's near and far pads, `W` foot of the lower stair.

```text
   z x:
     24        34        44        54        64        74        84        94        104       114       124       134       144       154
 134                             W.
 132                             ..
 130                             ..
 128                             ..
 126                             ..
 124                             ..
 122                             ..
 120                             ..
 118                             ..
 116                             ..
 114                             ..
 112                             ..
 110      ......~~~................   ....X...
 108      ......~~~................   ........
 106      ......~~~................   ........
 104      ......~~~................   ........
 102      ......~~~................   ........
 100      .....f~~~.n..............   ........
  98      ......~~~................   ........
  96      ......~~~................ ---....-----
  94      ......~~~...............  ............
  92      ......~~~...............  ............
  90      ......~~~..O............  ............
  88      ......~~~............... CH...........D.V
  86      ...A..~~~...............  ............|.
  84      ......~~~...............  ............
  82      ......~M~...............  ............
  80
```

### Coordinates

Bounds are floor edges in metres. Positions are (x, y, z).

| Zone | Area id | x | z | y | Notes |
| --- | --- | --- | --- | --- | --- |
| Mine road, forecourt, miners' track, gate wall | `mine-road`, `mine-gate` | 31 to 160 | 0 to 80 | 0 | Unchanged. Entries in the gate wall at x 64 (cage bay), 100 (front gate), 118 (inner bar), 136 (side boarding); chimney foot at (150, 0, 78) |
| Winch house | `winch-house` | 86 to 110 | 80 to 94 | 0 | As built. Gaps to the wings at x 86, z 90 to 94 and x 110, z 85 to 89 |
| West wing | `old-galleries` | 40 to 86 | 80 to 120 | 0 | As built, less the door yard. Opening north at x 48 to 52. Dark; holds the ore chute mouth |
| East wing | `old-galleries` | 110 to 160 | 80 to 120 | 0 | As built, less the door yard. Opening north at x 148 to 152. Holds the grille |
| Haulage way | `old-galleries` | 98 to 102 | 94 to 114 | 0 | 20 m, walled, on the rails |
| Door yard | `old-galleries` | 74 to 126 | 114 to 120 | 0 | Walled from the wings on z 114. The bar's side of the barred door, the camp door and both back cuts meet here |
| Cutting hall | `rootcellar-camp` | 80 to 120 | 120 to 156 | 0 | 40 by 36 m. Two stairwells in its floor |
| Back cuts | `old-galleries` | 74 to 80 and 120 to 126 | 120 to 164 | 0 | 6 m wide, each walled from its hall, open at both ends |
| Dark working | `old-galleries` | 40 to 74 | 120 to 176 | 0 | The quiet way round. Supply tunnel collapse in its west wall |
| North hall | `old-galleries` | 74 to 126 | 164 to 176 | 0 | Joins the two sides behind the camp |
| Lit hall | `old-galleries` | 126 to 160 | 120 to 176 | 0 | Sentry posts, alarm pots, the powder store door |
| Powder store | `old-galleries` | 126 to 134 | 136 to 146 | 0 | Door in its east face at (134, 0, 141); weak back wall on the east back cut at (126, 0, 141) |
| Supply tunnel stub | `old-galleries` | 26 to 40 | 153.25 to 156.75 | 0 | Unchanged: collapse at (40, 0, 155), gate at (27, 0, 155) |
| Silver landing | `silver-galleries` | 70 to 83.3 | 84 to 92 | -6 | West of the shaft |
| Landing passage | `silver-galleries` | 74 to 78 | 92 to 98 | -6 | From the landing to the ring |
| Sump seam | `silver-galleries` | 48 to 70 | 84 to 88 | -6 | A spur west from the landing to the head of the sump ladder |
| Seam ring | `silver-galleries` | 64 to 106 | 98 to 140 | -6 | Four seams 4 m wide round a core of rock (x 68 to 102, z 102 to 136) |
| East seam | `silver-galleries` | 106 to 126 | 98 to 102 | -6 | Under the grille |
| Bell hall | `silver-galleries` | 126 to 138 | 84 to 104 | -6 | The shift-boss; the Bell Line stones at the stair head |
| Stone Stair landing | `rootcellar-camp` | 118 to 126 | 146 to 154 | -6 | Quay gate at (125, -6, 150). Touches nothing else on this level |
| Vane's gallery | `vane-sealed-gallery` | 86 to 110 | 82 to 96 | -12 | Directly under the winch house |
| Breach | `breach` | 90 to 106 | 96 to 112 | -12 | Opening from the gallery at x 92 to 100. Under the haulage way |
| Bell landing | `silver-galleries` | 110 to 114 | 86 to 90 | -12 | Foot of the Bell Line stair, outside Vane's door |
| Flooded gallery, east bank | `lower-deepworks` | 52 to 82 (to 84 north of z 96) | 82 to 112 | -12 | Chute landing, shaft bars, near pad |
| Flooded channel | `lower-deepworks` | 46 to 52 | 82 to 112 | -16 | Water to y -12.5 until drained |
| Flooded gallery, west bank | `lower-deepworks` | 34 to 46 | 82 to 112 | -12 | Adit arrival, far pad, cache |
| Drain arm | `lower-deepworks` | 80 to 84 | 112 to 136 | -12 | From the east bank north to the lower stair |

| Door, stop, stair, ladder or chute | Position | Notes |
| --- | --- | --- |
| Lamp (`winch-lamp`); where you wake (`winch-lamp-wake`) | (97.5, 1.25, 81.25); (97.5, 0, 83.5) | As built |
| Barred door (`winch-barred-door`) | (100, 0, 94) | As built; bar on its north face |
| Cage shaft | Centre (84.5, 88), a cell 2.4 m square | The same x and z at every stop |
| Cage stop: winch house | y 0, gate on the east face at (86, 0, 88) | As built (`cage-gate`) |
| Cage stop: silver landing | y -6, gate on the west face at (83.3, -6, 88) | Barred from the landing room's side |
| Cage stop: haulage landing | y -12, gate on the east face at (85.7, -12, 88) | Vane's chain, inside his gallery. Bars, not a gate, on the west face: the flooded gallery looks in |
| Camp door (`camp-door`) | (100, 0, 120) | In the cutting hall's south wall |
| Camp stair | Head (90, 0, 152), foot (90, -6, 140) | Stairwell x 88 to 92, z 140 to 152, descending south onto the ring's north seam |
| Stone Stair | Head (106, 0, 150), foot (118, -6, 150) | Stairwell x 106 to 118, z 148 to 152, descending east |
| Grille hatch (`grille-hatch`) | (122, 0, 100); ladder foot (122, -6, 100) | Barred on its underside; a 6 m ladder |
| Ore chute | Mouth (56, 0, 112); landing (56, -12, 90) | Slides south under the west wing, x 55 to 57, 10 m down over 20 m, then a 2 m drop |
| Bell Line stair | Head (126, -6, 88), foot (114, -12, 88) | x 114 to 126, z 86 to 90, descending west. The stones cross its head |
| Vane's door | (110, -12, 88) | In the gallery's east wall |
| Lower stair | Head (68, -6, 134), foot (80, -12, 134) | x 68 to 80, z 132 to 136, rising west onto the ring's west seam |
| Sump ladder | (49, 85): foot at y -16, head at y -6 | 10 m, in a raise from the channel bed through the end of the sump seam |
| Breach threshold (`breach-door`) | (98, -12, 111) | Leads north, as today |
| Adit arrival (`adit-arrival`) | (40, -12, 86) | From the south-west |
| Frozen Channel pads | Near (54, -12, 100), far (44, -12, 100) | Either side of the channel |

Checks on the plan:

- **Width and height.** No room or passage is under 4 m wide. Walls are the kit's 3 m wall at scale 1.5, so 4.5 m high;
  the gate wall is 6 m.
- **Levels do not clip.** Levels are 6 m apart, as today. A level's walls top out 1.5 m under the floor above and the
  floor slab is 0.2 m thick, so 1.3 m of rock is left; a ceiling at wall height (`mw-e42.19`) fits. The two stairs
  down from the top level are open wells in the cutting hall's floor. The channel bed is 4 m below its banks.
- **No drop over 2 m on a required route.** Every level change on the way from the gate to the breach is a stair
  rising 1 m in 2 m. The chute's last drop is 2 m. The channel bed needs steps from each bank (`mw-e42.13`).
- **Nothing shares space.** The chute passes west of the ring and stops north of the sump seam; the lower stair and
  the drain arm lie under the ring's core, not its seams; the Stone Stair's landing is 12 m from the nearest seam.
- **The lamp's quiet.** The nearest place a sentry may stand is the lit hall, more than 45 m from the lamp in a
  straight line. The wings hold no hostile spawn or patrol point.

### Links and path lengths

Walked metres from where you wake at the lamp, planned. A cage ride is not counted; a ladder counts its height and a
stair its slope. "On foot" means without the cage and without the chute.

The budget rule: with a link open, the walk from the lamp to the place the link serves is at most 40 m; or, for a
link that does not start at the hub, its near end is within 40 m of the far end of a link that does. The ore chute is
a drop with nothing to open and is held to neither.

| Link | From the lamp to | Link shut | Link open | Budget | Met |
| --- | --- | --- | --- | --- | --- |
| Barred door | The camp door | 177 m (178 by the dark working, 183 by the lit hall) | 36 m | At least 150 m shut, at most 40 m open | Yes |
| Cage, silver landing | The silver landing | 167 m on foot through the barred door and the camp; 308 m with the barred door shut too | 12 m and a ride | At most 40 m and a ride | Yes |
| Cage, haulage landing | The breach threshold | 130 m and a ride by the silver landing and Vane's door; 211 m on foot | 38 m and a ride (the breach 32 m, Vane's door from inside 34 m) | At most 40 m and a ride | Yes |
| Grille hatch | The foot of the hatch ladder | 151 m on foot; 70 m and a ride by the silver landing | 37 m: 31 m to the grille and 6 m of ladder | At most 40 m | Yes |
| Ore chute (one way) | The chute landing | 180 m on foot; 135 m and a ride by the silver landing | 75 m: 50 m to the mouth and the slide | None | n/a |
| Sump ladder | The silver landing, from the chute landing | 124 m by the drain arm and the lower stair | 52 m; the ladder's head is 33 m from the silver landing | Head within 40 m of the silver landing | Yes |
| Stone Stair (one way out) | The stair head | | 67 m through the barred door | Built; unchanged | n/a |
| Supply tunnel | The lamp, from the tunnel arrival | | 106 m to the lamp; 113 m to the bar's side of the barred door | Built; unchanged | n/a |
| Weeping Adit | The lamp, from the Adit arrival | No way on foot until the channel is crossed or drained | 64 m and a ride, once the sump is drained and the landing gate opened on the way | Built; unchanged | n/a |

Other lengths the beads use:

- From the lamp to the cage gate is 12 m and to the barred door 11 m.
- The two ways round to the camp door share only their first 5 m.
- From the foot of the camp stair it is 80 m to the silver landing and 80 m to the Bell Line stones, in opposite
  directions round the ring.
- From the Bell Line stones to the powder store door is 80 m with the hatch open and 172 m and a ride without it.
- From the chute landing the shaft's bars are 25 m away and in sight. On foot, with nothing open, it is 69 m to the
  head of the lower stair and 94 m to the foot of the camp stair. There is no way back up the chute.
- From the gate marker in the forecourt to the middle of the winch house is 18 m by the front gate, 40 m by the inner
  bar, 74 m by the side boarding and 77 m by the cage bay.
- A walker with every door open and no cage goes from the gate to the breach in 218 m, on floors and stairs only.

### What the folding does to play

- **The barred door** is as designed: the galleries are the long way, and the bar is found at the end of a back cut
  beside the camp door. From the yard the lit lamp shows down 20 m of rails.
- **The wings are the first halls of the old galleries**, and each shows a link early (rule 2). The east wing has the
  grille, with the silver level under it; the west wing has the dark mouth of the chute.
- **The grille hatch is now near the hub**: 31 m from the lamp, out of its sight. It still opens only from the ladder
  below, at the east end of the silver seams by the Bell hall, so it is found late and from the far side. It makes
  the powder store errand short: key at the Bell Line, up the ladder, 80 m in all to the store door.
- **The silver level is a ring**, entered at the north by the camp stair. West round the ring leads to the cage
  landing; east leads to the Bell hall, the dead thickening that way. Either way is about 80 m.
- **The first ride** passes the silver landing's gate, barred from the other side, and stops there; below, through the
  cage floor, is the chained haulage stop. From the flooded gallery the cage's foot shows through bars.
- **Vane's gallery is under the lamp.** The descent across the Bell Line is at the east end of the silver level, and
  his door opens west into a gallery that ends at the shaft. Undoing the chain puts the breach 38 m from the lamp.
- **The sump ladder comes up beside the silver landing**, on the gallery side of its gate. A player who came in by
  the Adit and drains the sump climbs it, opens the landing gate from inside and rides up to a lamp they have never
  seen: the reversed discovery, staged.

### Canon the compaction touches

Story bible section numbers. No statement in the bible needs to change; four are worth the owner's eye.

| Canon | Where | After the compaction | Bible edit |
| --- | --- | --- | --- |
| The Deepworks lies north, into the hill; the mine road arrives from the town and the gate faces it | §3.1, §3.5 | Kept. Everything south of the gate wall is untouched; the mine still runs north from the gate | None |
| The boarded gate with the Bell Line rule over it; the four ways through the gate wall, the supply tunnel and the Adit | §3.5, §4.1 beat 5 | Kept. The gate wall, its four entries and their signal graph do not move | None |
| The winch house and the keeper's lamp in the window facing the mine road | §3.5 | Kept: the fixed point | None |
| The sleepers' walk ends at the gate, where Horn lifts Tansy and goes inside | §4.1 beat 2 | Kept. The forecourt, the quest's gate area and the way through the gate to the breach on floors and stairs are unchanged in kind; the way is shorter | None |
| The oldest galleries "follow the best bed of glenstone deep into the hill" | §3.1 | Touched. The galleries now reach 96 m in from the gate, not 250 m. The sentence still reads true of a mine drawn at game scale | None; owner to confirm |
| The old glenstone galleries: square pillared halls, half-cut blocks in the walls | §3.5 | Kept, smaller, and bent round the camp | None |
| The Rootcellar camp in the old cutting hall; the Stone Stair is a slipway from the cutting hall to the quay | §3.2, §3.5 | Kept. The hall is 40 by 36 m, not 120 by 60 m, and sits just behind the winch house. The stair still leaves it eastward | None; owner to confirm the hall's size |
| The supply tunnel from Mooring's Watch joins the upper mine | §3.1, §3.5 | Kept, at the same coordinates in the west wall. It now opens into the dark working | None |
| Silver was struck "at the heart of the mine"; the newest galleries follow the silver | §3.1 | Kept, and closer to the words: the silver level is under the camp and the gate hall | None |
| The Bell Line is a depth | §3.2, glossary | Kept: the stones cross the one stair from y -6 to y -12 | None |
| Vane dug below the Line, broke into the Knot, sealed the lower mine, and sank the winch shaft past the Line to a haulage landing in his own gallery, chained from inside | §3.2 "The Breach" | Kept, and now literal: his gallery is at the foot of the shaft, under the winch house | None |
| Vane's sealed gallery holds the ledger, the horn-ring and the breach | §4.1 beat 6 | Kept. The breach is one room north of the gallery and still leads north into the Outer Ring | None |
| The Weeping Adit is a flooded drainage tunnel into the lower Deepworks, where the Wend springs from the hill | §3.1, §3.5 | Touched. The flooded gallery moves from the north-east corner to under the west wing, and the Adit arrives from the south-west, the valley side, instead of the east. The bible gives no direction | None; owner to confirm |
| Horn crosses the mine every night and carries the fallen to the lamp | §4.5 | Kept. The shaft now runs from his way in, the breach, straight up to the lamp, which fits the open question in ADR-0009 | None |
| A few Forgotten have come up through the breach into the mine | §4.1 beat 7 | Kept. The silver level is one stair from Vane's door | None |
| Captain Hale "turns back at the Bell Line stones" when he sleepwalks toward the mine | §6.1, The Captain's Boots | Not touched by the compaction, but it reads as if the stones were outside the mine, and this design puts them on the silver level | Proposed: "turns back at the mine gate, under the Bell Line rule" |

`world-map.md` and `dungeon.md` describe areas and edges, not distances; no area, edge or route changes. The built
notes of the Deepworks nodes in `connectivity.json` change as each bead moves its zone.

### What survives from today's scene

The scene on `main` after PR #611 has 248 placements and 79 spawns. By zone:

| Zone today | Placements | Fate | Bead |
| --- | --- | --- | --- |
| Mine road, forecourt, miners' track, gate wall (z 0 to 80) | 37 | Stay | |
| Winch house hub | 16 | Stay | |
| Gate hall wings (z 80 to 120) | 17 | Stay. The north wall between x 74 and 126 moves from z 120 to z 114 for the door yard | `mw-e42.34` |
| Old galleries (x 40 to 160, z 120 to 190), with the haulage way's two walls and two rails | 42 | Cut down to the ring: the floor shrinks to z 176, and 24 pillars and 6 half-cut blocks are placed again in the halls. The haulage way's walls and rails shorten from 90 m to 20 m. The supply tunnel doorway and collapse stay at (40, 0, 155) | `mw-e42.34` |
| Supply tunnel stub | 4 | Stay | |
| Cutting hall (x 40 to 160, z 190 to 250) | 28 | Move to x 80 to 120, z 120 to 156; rebuilt smaller | `mw-e42.34` |
| Stone Stair and quay landing (x 160 to 190, z 212 to 228) | 13 | Move into the cutting hall's north-east; the landing to x 118 to 126, z 146 to 154 | `mw-e42.34` |
| Camp stair and silver hall (z 250 to 278) | 17 | Deleted. The camp stair is rebuilt in the hall, down to the ring | `mw-e42.34` (stair), `mw-e42.36` (hall) |
| Cage stair run (x 73 to 86, z 87 to 89) | 10 | Deleted: the lift replaces it | `mw-e42.10` |
| Silver corridors west (x 4 to 80, y -6) | 29 | Deleted; the ring replaces them | `mw-e42.36` |
| Stairs from the silver hall to Vane's gallery and to the lower gallery | 16 | Deleted; rebuilt as the Bell Line stair and the lower stair | `mw-e42.35`, `mw-e42.36` |
| Vane's gallery and the breach (z 290 to 332) | 11 | Move under the winch house | `mw-e42.35` |
| Lower Deepworks (x 132 to 200, z 250 to 290) | 8 | Move under the west wing | `mw-e42.36` |

Spawns keep their ids and move with their zones. The ones other files name:

| Spawn or data | Named by | Moves in |
| --- | --- | --- |
| `camp-door`, `cutting-hall-view`, `rootcellar-camp`, `camp-fire`, `kettleback`, `snig`, `goblin-sentry-a/b`, `minecart-b`, `stone-stair-head`, `quay-gate`, `arrive-from-briar-glen-river` | `tests/integration/deepworks.test.ts`, `winch-house.test.ts`, `briar-glen-river.test.ts`; `e2e/deepworks.spec.ts` (teleports to 92 0 194); `e2e/perf/reference.perf.ts` and `perf/perf-budgets.json` (`cutting-hall-view`; the budget notes give the old size); `scripts/play/examples/winch-house.json` (teleports to 100 0 186 and 100 0 108) | `mw-e42.34` |
| Region `rootcellar-camp`; transition `quay-gate` | `tests/integration/deepworks.test.ts` (regions); `briar-glen-river.test.ts` | `mw-e42.34` |
| `old-galleries`, `goblin-patrol-a/b`, `tallow-ooze-spawn`, `half-cut-block-a` to `-f`, `minecart-a` | `tests/integration/deepworks.test.ts` | `mw-e42.34`; renamed by `mw-e42.17` |
| `cage-car-top`, `cage-car-bottom`, `cage-landing`, `winch-lever`, `cage-gate`; signal graph nodes `cage-called`, `cage-down`, `cage-gate`, `cage-bay` | `tests/integration/deepworks.test.ts` (the cage lift block: the 100 m and 300 m bounds, the six-metre ride); `src/content/data/signal-graph/deepworks.json` | `mw-e42.10` |
| `silver-galleries`, `silver-landing`, `silver-mimic-a/b`, `hollow-patrol-a/b`, `silver-lower-stair` | `tests/integration/deepworks.test.ts`; `e2e/deepworks.spec.ts` (teleports to 100 -6 270) | `mw-e42.11` |
| `vane-sealed-gallery`, `ledger`, `horn-ring`, `breach`, `breach-threshold`, `arrive-from-knot-outer`; transition `breach-door` | `tests/integration/deepworks.test.ts`, `knot-outer.test.ts`; `e2e/knot-outer.spec.ts` (teleports to 100 -12 322; expects z 320 to 328 on return) | `mw-e42.35` |
| `lower-deepworks`, `frozen-channel-near-pad`, `frozen-channel-far-pad`, `channel-cache`, `adit-arrival`; regions `lower-deepworks`, `flooded-channel`; signal graph volume `weeping-adit` (centre 188, -11, 278) | `tests/integration/deepworks.test.ts`, `rumour-volumes.test.ts`, `arrival-volumes.test.ts` | `mw-e42.36` |

Not affected: the main quest's `mine-gate` volume and the six `deepworks-entered-*` events, the gate note, the
respawn rules (they name spawns, not places), `connectivity.json`'s edges, the route matrix, and the supply tunnel,
miners' bridge and winch house e2e specs (their coordinates are the hub's, the forecourt's and the tunnel stub's).

Every scene PR bakes the navmesh again (`pnpm nav:bake`, `pnpm nav:check`, `pnpm world:validate`), updates the
scene's description and the built notes of its nodes, and replays `scripts/play/examples/winch-house.json` or its own
script.

### Build order

One bead and one pull request per step. After each, `main` holds a mine that a walker can cross from the gate to the
breach on floors and stairs, so the tests that walk it stay true. The old north workings stay joined, by one
temporary seam, until their replacements exist.

| Step | Bead | What it builds | What it deletes or leaves joined | Tests and data it must change |
| --- | --- | --- | --- | --- |
| 1 | `mw-e42.34` (new) | The top level folded: 20 m haulage way, door yard, cutting hall and camp at z 120 to 156, back cuts, the ring of halls as bare pillared floor, the Stone Stair in the hall, the camp stair down to the ring's north seam (x 64 to 106, z 136 to 140, y -6) | Deletes the top level north of z 176. Leaves the old silver corridors, silver hall, Vane's gallery, breach and lower gallery where they are, joined by a temporary seam from the north seam's west end (x 20 to 64, z 136 to 140) to the old west corridor at x 16 to 20 | `winch-house.test.ts` AC-3 (at most 40 m open, at least 150 m shut: `mw-e42.8` AC-3); `e2e/deepworks.spec.ts` cutting hall teleport; `cutting-hall-view` and the perf budget notes; the play script's teleports; region `rootcellar-camp`; transition `quay-gate` |
| 2 | `mw-e42.9` | The galleries' content: the grille hatch at (122, 0, 100), barred below; the powder store; the chute's mouth; sentry posts, alarm pots and net positions in the lit hall | Nothing | Its own acceptance tests |
| 3 | `mw-e42.10` | The lift on the shaft line with three stops; the silver landing room and its gate; the haulage stop closed | Deletes the cage stair run. The landing room opens on the old cage passage (x 21 to 73, z 86 to 90), which still leads round to the temporary seam | The cage lift block of `deepworks.test.ts`; the signal graph's notes |
| 4 | `mw-e42.11` | The rest of the ring, the landing passage, the east seam, the Bell hall with the stones and the shift-boss, the hatch ladder | Deletes the old cage passage and landing room. The old west corridor and the temporary seam still carry the way to the old silver hall, Vane's gallery and the breach | `e2e/deepworks.spec.ts` silver teleport; silver spawns |
| 5 | `mw-e42.35` (new) | The Bell Line stair, Vane's door, Vane's gallery under the winch house and the breach room, as bare rooms with today's markers | Deletes the old Vane's gallery, breach and the stair to them | `e2e/knot-outer.spec.ts` teleport and return bounds; transition `breach-door` |
| 6 | `mw-e42.36` (new) | The flooded gallery under the west wing with its channel, the drain arm and the lower stair; the Adit arrival | Deletes the old lower gallery, its stair, the old silver hall and camp stair, the old west corridor and the temporary seam. Nothing of the old layout is left | Regions `lower-deepworks` and `flooded-channel`; signal graph volume `weeping-adit`; the scene region's bounds and camera |
| 7 | `mw-e26.4`, then `mw-e42.12` | Vane's gallery's content; the haulage landing and its chain | | |
| 8 | `mw-e42.23` | The chute from the west wing to the east bank | | |
| 9 | `mw-e26.15`, then `mw-e42.13` | The Frozen Channel; the sump ladder and the raise | | |
| 10 | `mw-e42.20` | The validator, with the budgets of the link table | | |

Steps 2 and 3 do not touch the same placements and may run side by side; so may 5 and 6. `mw-e42.24`, the early
blind playtest, follows step 7. The rest of the epic (`mw-e42.17`, `.19`, `.21`, `.22`, `.25`) is unchanged.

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
