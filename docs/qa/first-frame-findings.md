# First-frame findings (mw-e01.22)

Three things the lead saw in the first `pnpm play` contact sheets (2026-11-29), traced to code. Sheets
are not committed (`play-output/` is gitignored); the runs below are reproducible with the commands
given, and frame numbers are the `#NN` labels on the sheets (`frames/NNNN.png` at full size).

| Run | Command | Build |
| --- | --- | --- |
| A | `pnpm play --script scripts/play/examples/combat-exhaust.json` | main f6696f9b |
| B | `pnpm play --script scripts/play/examples/stealth-alert.json --no-build` | main f6696f9b |
| C | `pnpm play --script scripts/play/examples/first-frame.json --no-build` | main f6696f9b |
| D | `pnpm play --script scripts/play/examples/stealth-alert.json --url <served b914c9ba>` | b914c9ba, the commit before #545 |
| E | `pnpm play --script scripts/play/examples/first-frame.json` | this branch |
| F | `pnpm play --script scripts/play/examples/combat-exhaust.json --no-build` | this branch |

`first-frame.json` (new) is the honest first look: no `?debug=1`, no F3, and `takeControl: false`, so
the harness neither clicks (in the combat sandbox a click is a sword swing: run A's frame #01 has the
`sfx-knight-sword-swing-light` cue from the harness's pointer-lock click) nor teleports.

## 1. Placeholder on the first frame: a real defect, players saw it

**What it is.** The player's body was the grey-box humanoid (boxes from `createGreyboxRig`) until the
knight GLB finished loading. `createPlayerBody(rig, loadKnight())` (src/render/player/body.ts, called
from `startWorld` in src/main.ts) built the boxes at once and swapped the knight in from the
promise's `then`. The world started, `#app[data-scene]` was set and the frame loop began straight
after, so every frame until the model had been fetched, decoded (meshopt) and skinned showed the
boxes. Nothing cached the model across sessions (`readGlbMesh` loads it afresh), so this happened on
every fresh load and on every in-place area swap (`swapArea` starts a new session).

**What the sheets show.**

- Run A frame #00 (sheet-01): the boxes, sword in hand, inside the hit-volume overlay's cyan capsule;
  from #01 the knight. Run B frame #00: the same boxes in the light hall at the player start; from #01
  the knight.
- Run C (no debug, no click), frame #00: the boxes again; the knight from #01 (2 ticks later). So it
  is not a harness artefact. The harness holds the clock after the scene starts, which is why a
  sampled frame lands on it reliably; in a normal run the boxes show for however long the GLB takes
  to arrive and decode after the scene is shown (a few frames on a warm cache, longer on a cold one
  or a slow machine).

**Not the cause.** The cyan capsule and the coloured wireframes are the combat sandbox's hit-volume
overlay (src/render/debug/hit-volumes.ts). It starts shown in the sandbox scene (`visible: true` in
`createSandboxHud`, src/game/combat/sandbox-view.ts) and F3 hides it; combat-exhaust.json presses F3 as
its first step, so frame #00 is the last frame before the key took effect. It is intended, and only in
the sandbox scene or with `?hitboxes`. One thing it does that is not explained yet: while the overlay
is on, the two dummies' solid bodies do not draw (runs A, C, E and F: only their wireframes, their
shadows and the attacker's wooden sword show; F3 off brings them back). Nothing in the overlay or
sandbox code hides them on purpose. It is a debug view in a dev scene, so players do not see it;
left as a follow-up. The different room and camera in run B from #01 on are the
script's own `tp station-6` and `look` steps, not a scene change.

**Fix (this PR).** The knight model is a boot dependency of the session, like physics and content:
`preloadPlayerModel(loadKnight, warn)` (src/game/player/body-model.ts) starts the load when the session
starts, and `startWorld` runs only when content and the model have both settled. `createPlayerBody`
now takes the loaded model (or nothing) and builds the knight synchronously, so the body is whole
before `data-scene` is set and the frame loop starts; it never swaps while the player watches. A
model that fails to load still falls back to the boxes, with the same warning as before. The page
publishes `#app[data-player-model]` (`knight` or `greybox`).

It composes with #588 (light-pool reservation before `data-scene`): that runs inside `startWorld`,
which now simply starts later.

**After.** Run E frame #00 (sheet-01): the knight, from the first frame on; run F frame #00: the
knight inside the overlay's capsule (the overlay is still on, as intended, until F3 lands). AC-2 is
`e2e/first-frame.spec.ts`: on a fresh load of valley-01 and after the in-place swap into valley-02,
the body the page built when the scene was announced is the knight.

**Still open (follow-up).** Other models load the same way and can pop in after the scene is shown:
NPC models (`createNpcModelLoader`, src/render/creatures/npc-model.ts), the Forgotten miner
(`createCreatureProxy`), torches, chests and dock props in src/render/greybox. Each keeps a stand-in
until its model arrives. Gating those too means one readiness wait per session over every model the
scene places (see the proposed design below); this PR does only the player, the one always at the
centre of the screen.

Proposed design for the rest: give the session an `AssetGate` that each async model load registers
with (`gate.track(promise)`); `startWorld` builds as now, but sets `data-scene` and starts the loop only
after `gate.settled()` (with a timeout so a stuck fetch cannot hold the scene forever, falling back to
the stand-ins). The arrival fade, not the first frame, would then hide the remaining wait.

## 2. The yellow cone at the knight's feet: a level-building marker, now debug-only

**What it is.** The grey-box start-point marker. Every spawn tagged `player-start` or `arrival` with
no prop is drawn by the greybox view as a flat yellow cone (#E8C547) lying on the ground and pointing
the spawn's way (`MARKER_CONE_TAGS`, src/render/greybox/index.ts; kept by mw-ju8.42, #332, when sign
markers became boards). It is static scenery, so it stays where the player started when the knight
rolls away (run A, #03 to #11). On frame #00 it reads as a sphere because the cone points along the
camera's view (the start faces away from the camera); from #03 on, seen from the side, it is a cone.

**Did a player see it.** Yes: it was drawn in every build, without any flag, in every scene with a
player start or an arrival (42 scene files tag `player-start`). It is a marker for whoever builds the
level, not something in the world.

**Fix (this PR, AC-3).** `createGreyboxView` takes `spawnMarkers`; src/main.ts passes true only on a
`?debug=1` page. Otherwise the cone is still built (same scene graph, same names) but hidden, so it
neither draws nor casts a shadow. Unit test: `src/render/greybox/markers.test.ts` (AC-3). Run E: no
cone on any frame. The small flat discs for other markers (banners, paths) are unchanged; whether they
should be debug-only too is a follow-up question.

## 3. The dark stealth course: authored lighting, made harder to read by #545

**What it is.** The distraction room (station 6, x 54 to 66) has no ambient zone and no light source:
it takes the scene's base ambient (`light.ambient: 0.35`) with no directional light
(`light.directional: []`, src/content/data/scene/stealth-course.json); the course's only torch is in
the light hall. With no key light the greybox picks the stylized material's `interior` preset. Since
#545 (b3ac7149, the stylized material) the guards' NPC models are stylized too
(`stylizeMaterial` in `readNpcModel`, src/render/creatures/npc-model.ts), and in an unlit room
their shadow side leans toward dusk #3B3A5A, as do the floor and walls. The knight's model was not
converted (player and creatures are mw-kku6), so it keeps its colours and stands out while the guards
sink into the room.

**Evidence.** Run B (after #545) against run D (before #545), same script, same ticks:

- Run D frames #01 to #11: grey floor and walls; both guards read as brown and green figures with
  clear outlines.
- Run B frames #01 to #11: the floor and walls lean blue-purple, and both guards are dark navy
  silhouettes, visible mainly by outline. Compare frame #09 (t120) of each.

The time of day is not a factor (both runs: Day 1 06:00; the room has no directional light either
way), nor is the capture (the harness uses the default High quality and the page's own tone mapping).

**Did a player see it.** Yes, this is what the room looks like in a normal run since #545. Whether it is
intended is a lighting and art-direction call, so the scene is not re-lit here. The authored dark is
by design for a stealth course (the light hall steps from 0.9 to 0.03 on purpose); the loss of the
guards' readability against it is a side effect of #545 worth an owner look under mw-kku6.

**Seen on the way.** In run B the stealth alert icons over the guards' heads (the half-moon and
triangle in run D) are mostly covered by the new bark lines and sound captions (#582), which pile up
over the guard; worth a look by the owner of the bark table.
