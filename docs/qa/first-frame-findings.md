# First-frame findings (mw-e01.22)

Three things the lead saw in the first `pnpm play` contact sheets (2026-11-29), traced to code and
checked against new runs. Sheets are not committed (`play-output/` is gitignored); every run below can
be reproduced with the command given. Frame numbers are the `#NN` labels on the sheets
(`frames/NNNN.png` at full size).

| Run | Command | Build |
| --- | --- | --- |
| A | `pnpm play --script scripts/play/examples/first-frame.json` | main 04374e3f (before this PR) |
| B | `pnpm play --script scripts/play/examples/combat-exhaust.json --no-build` | main 04374e3f |
| C | `pnpm play --script scripts/play/examples/stealth-alert.json --no-build` | main 04374e3f |
| D | `pnpm play --script scripts/play/examples/stealth-alert.json --url <vite preview of b914c9ba>` | b914c9ba, the commit before #545 |
| E | `pnpm play --script scripts/play/examples/first-frame.json --no-build` | this branch |
| F | `pnpm play --script scripts/play/examples/combat-exhaust.json --no-build` | this branch |
| G | `pnpm play --script scripts/play/examples/stealth-alert.json` | this branch |

`first-frame.json` (new) is the closest the harness gets to a player's first look. It has no
`?debug=1`, no F3, and `takeControl: false`, so the harness neither clicks nor teleports. A click
matters here: in the combat sandbox, the harness's pointer-lock click is also a sword swing.

## 1. A placeholder on the first frame: a real defect, and players saw it

**What it is.** Until the knight GLB finished loading, the player's body was the grey-box humanoid
(boxes from `createGreyboxRig`, in parchment colour). `startWorld` in src/main.ts called
`createPlayerBody(rig, loadKnight())` (src/render/player/body.ts). That built the boxes at once and
swapped the knight in from the promise's `then`. The world started straight after: `#app[data-scene]`
was set and the frame loop began. So every frame until the model had been fetched, meshopt-decoded
and skinned showed the boxes.

**Did a player see it.** Yes. This was established by tracing the code, and the frames confirm it.
Nothing covered those frames:

- A fresh load has no loading screen over the scene once it starts.
- On an area crossing, the arrival overlay (`Arrival` in src/game/transit/controller.ts) is taken down
  by `arrival.playable()` on the first playable frame. That frame came before the model.
- `readGlbMesh` loads afresh every time, so every in-place swap (`swapArea`, a new session) loaded the
  model again and showed the boxes again.

How long the boxes showed depended on the fetch and decode: a few frames on a warm cache, and longer
on a cold cache or a slow machine.

**What the sheets show (before).**

- Run A, frame #00: the parchment grey-box figure, with the sword, inside the sandbox's cyan capsule.
  From #01 (2 ticks later) it is the knight. Run A uses no debug flag and no input, so the harness did
  not cause it. The harness holds the clock once the scene starts, which is why a sample lands on the
  stand-in every time. A player sees the same frames in real time.
- Run C, frame #00: the same boxes in the stealth course's lit hall at the player start. From #01 it
  is the knight, in the dark distraction room the script teleports to (`tp station-6`).

**Not the cause.** The cyan capsule and the coloured wireframes are the combat sandbox's hit-volume
overlay (src/render/debug/hit-volumes.ts). It starts shown in that dev scene (`createSandboxHud`,
src/game/combat/sandbox-view.ts), and F3 hides it. combat-exhaust.json presses F3 as its first step,
so frame #00 is the last frame before the key took effect. The overlay is intended, and it shows only
in the sandbox scene or with `?hitboxes`.

While the overlay is on, the dummies' solid bodies do not draw: only their wireframes and shadows
show, and turning it off with F3 brings them back (run B and run F, #00 against #01). Nothing in the
overlay or sandbox code hides them on purpose. Players do not see this debug view; it is left as a
follow-up.

**Fix.**

- The knight model is now a boot dependency of the session, like physics and content.
  `playerModelCache(loadKnight, warn)` (src/game/player/body-model.ts) loads it once per page.
  `startWorld` runs only when content and the model have both settled.
- `createPlayerBody` takes the loaded model and builds the knight synchronously. The body is whole
  before `data-scene` is set and the loop starts, and it never swaps while the player watches.
- A model that fails to load still falls back to the boxes, with the same warning. The next session
  tries again.
- `#app[data-player-model]` says which body was built.

Two details matter on an area swap:

- **The model is kept for the page.** At first it was reloaded per session, as before. Every crossing
  then waited for a fetch and decode before its scene could start, which made crossings measurably
  slower. On CI, `briar-glen-river.spec.ts` showed it: its crossing poll ran out of time and walked the
  knight 120 more ticks into the new scene. The arrival is at x 4, and 5 m/s for 2 s minus the
  acceleration lands at x 13.875, the exact value CI reported three times.
- **Each body clones its materials.** The occlusion fade (src/render/player/occlusion-fade.ts) writes
  opacity into them. A knight that crossed while faded would otherwise arrive faded. The GPU side is
  released by the swap as usual, and three.js uploads again on the next draw.

This composes with #588 (light pools reserved just before `data-scene` is set): that code runs inside
`startWorld`, which now starts once the model is in.

**After.**

- Run E, frame #00: the knight, inside the overlay's capsule.
- Run F, frame #00: the knight in the capsule; from #01, the knight with the overlay off.
- Run G, frame #00: the knight in the lit hall.

AC-2 is covered by `e2e/first-frame.spec.ts`. On a fresh load of valley-01, and after the in-place
swap into valley-02, the body the page had built when the scene was announced is the knight. The knight
GLB is fetched once across both.

**Still open (follow-up).** Other models load the same way and can pop in after the scene is shown:

- NPC models (`createNpcModelLoader`, src/render/creatures/npc-model.ts)
- the Forgotten miner (`createCreatureProxy`)
- torches, chests and dock props in src/render/greybox

Each keeps a stand-in until its model arrives. A per-session gate would fix them all: every async model
load registers with it, and `data-scene` waits for it to settle, with a timeout so that a stuck fetch
cannot hold the scene forever.

## 2. The yellow cone at the knight's feet: a level-building marker, now off unless asked for

**What it is.** The grey-box start-point marker. The greybox view draws every spawn tagged
`player-start` or `arrival` that has no prop as a flat yellow cone (#E8C547). The cone lies on the
ground and points the way the spawn faces (`MARKER_CONE_TAGS`, src/render/greybox/index.ts; kept as a
cone by mw-ju8.42).

It is static scenery, so it stays where the player started when the knight rolls away (run B, #03 on).
On frame #00 it reads as a sphere because it points along the camera's view.

**Did a player see it.** Yes. It was drawn in every build, with no flag, in every scene with a start
or an arrival (run A frame #00, without debug; run C frame #00). It marks a spot for whoever builds the
level. It is not part of the world.

**Fix (AC-3).** `createGreyboxView` now takes a `spawnMarkers` option. src/main.ts passes true only
when the URL has `?markers` (README, URL parameters). Otherwise the cone is still built, with the same
scene graph and names, but hidden, so it neither draws nor casts a shadow. Unit test:
`src/render/greybox/markers.test.ts` (AC-3).

The flag is separate from `?debug=1` on purpose. The e2e specs and the stealth-alert playtest script
need `?debug=1` for the console. Tied to debug, the cone would still appear in their frames, so the
sheets would show something no player sees. Runs E, F and G (stealth-alert, with `?debug=1`) show no
cone on any frame.

The small flat discs for other markers (banners, paths) are unchanged. Whether they should be off by
default too is a follow-up question.

## 3. The dark stealth course: authored lighting, made harder to read by #545

**What it is.** The distraction room (station 6, x 54 to 66) is outside every ambient zone. It takes
the scene's base ambient (`light.ambient: 0.35`) and has no directional light (`light.directional:
[]`, src/content/data/scene/stealth-course.json). The course's only torch is in the light hall.

With no key light, the greybox uses the stylized material's `interior` preset. Since #545 (b3ac7149),
the guards' NPC models use the stylized material too (`stylizeMaterial` in `readNpcModel`,
src/render/creatures/npc-model.ts). In an unlit room their shadow side leans toward dusk (#3B3A5A),
and so do the floor and walls. The knight's model has not been converted yet (player and creatures
are mw-kku6), so it keeps its colours and stands out while the guards sink into the room.

**Evidence.** Run C (main, after #545) against run D (b914c9ba, the commit before #545): same script,
same ticks.

- Run D, frame #09 (t120): grey floor and walls. Both guards read as brown and green figures with clear
  faces and belts.
- Run C and run G, frame #09: the floor and walls lean blue-purple. Both guards are dark navy
  silhouettes, visible mainly by outline.

Neither the time of day nor the capture explains it:

- Both runs are at Day 1 06:00, and the room has no directional light either way.
- The harness uses the default High quality and the page's own tone mapping.
- The same capture of the pre-#545 build is readable.

**Did a player see it.** Yes. This is how the room looks in a normal run since #545. Whether it is
intended is a lighting and art-direction call, so the scene is not re-lit here. The dark is by design
for a stealth course: the light hall steps from 0.9 down to 0.03 on purpose. The guards losing
readability against it is a side effect of #545 and is worth an owner look under mw-kku6.

**Seen on the way.** In runs C and G, the bark lines and sound captions (#582) pile up over the guard
and mostly cover the stealth alert icons over the guards' heads (the triangle and half-moon in run D).
Worth a look by the owner of the bark table.
