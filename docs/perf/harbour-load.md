# Wendmouth Harbour load time (mw-e32.26)

CI's scene-load test for `wendmouth-harbour` took 27-38 s against 18-25 s for the next heaviest scenes.
This note breaks the load into phases for the harbour and for `kestrel-lock` (the comparison), names
what dominates, and records the one fix made so far. Measured 2026-11-29.

## How it was measured

- **Builds.** `vite build` of `origin/main` at eb26ba42 (before) and of this branch (after). Phase
  profiles used unminified builds (`--minify false`) so function names survive; the e2e timings used
  the normal production build. All served by `vite preview`.
- **Software GL.** Playwright's bundled headless Chromium (headless shell), 1280×720. On this machine it
  picks SwiftShader on its own: `UNMASKED_RENDERER_WEBGL` reads
  `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)`. Passing
  `--use-angle=swiftshader --use-gl=angle --enable-unsafe-swiftshader` gave the same renderer and the
  same numbers. CI's runners have no GPU, so the e2e there runs on SwiftShader too.
- **Reference machine, real GPU.** The same browser with `channel: 'chromium'` (new headless). That
  reports `ANGLE Metal Renderer: Apple M5 Ultra`.
- **CPU throttling** (optional): CDP `Emulation.setCPUThrottlingRate` at 4×. It slows only the page's
  main thread, not the GPU process where SwiftShader compiles shaders, so it is a rough stand-in for a
  4-vCPU runner.
- **Phases.** A CDP CPU profile of the page's main thread (200 µs sampling), from navigation until two
  frames after the third frame drawn after `#app[data-scene]` appeared. Each sample is put in the
  first matching bucket by the functions on its stack (`onFirstUse`/`getUniforms` for shader programs,
  `loadContent`, `SceneLoader.load`, `NavMesh`, Rapier, `readGlbMesh`, and so on). Program links and
  their shader sources were counted by wrapping `WebGL2RenderingContext.prototype.linkProgram`.
- **e2e.** The real spec, `e2e/scenes-load-{a,b}.spec.ts -g '"<scene>" loads' --repeat-each=5
  --workers=1`, against the preview server, one scene at a time.

Not existing instrumentation: `#app[data-first-frame-ms]` marks the first frame drawn, which comes
about 80 ms after `data-scene` and before the shader compile finishes, so it misses the slow part.
`perf/perf-budgets.json` budgets steady-state frame times, not load.

## What dominates: shader programs, compiled twice

| Phase (main thread, SwiftShader, ms) | harbour before | harbour after | kestrel before | kestrel after |
| --- | ---: | ---: | ---: | ---: |
| Shader program compile/link (waiting on `getUniforms`) | 2739 | 2057 | 1921 | 1556 |
| Native, not attributed to JS (GPU process sync, compositing) | 786 | 779 | 395 | 426 |
| Content parse and validation (all content, every scene) | 218 | 220 | 215 | 218 |
| Module evaluation | 102 | 145 | 82 | 51 |
| Scene build (world, loader, greybox, dressings) | 99 | 99 | 49 | 48 |
| Texture upload | 89 | 119 | 37 | 34 |
| Sim ticks | 56 | 53 | 51 | 52 |
| Physics and colliders (Rapier) | 44 | 47 | 29 | 35 |
| Other rendering (draw calls, shadow pass) | 29 | 29 | 20 | 21 |
| GLB decode | 17 | 12 | 6 | 6 |
| Navmesh | 4 | 4 | 1 | 1 |
| Profile total | 4359 | 3735 | 2958 | 2603 |

Shader programs are about 63% of the harbour's main-thread time under software GL. Everything that
scales with the scene's contents on the CPU side (scene build, colliders, navmesh, GLB decode) adds
up to under 200 ms, even though the harbour has 358 placements and 166 spawns against kestrel's 40
and 31.

**Why every lit material compiled twice.** The light rig (`src/render/light`) sizes its pool of point
lights from the sim's light field, and grows it the first time more emitters are lit. Adding a light
changes three.js's program key, so every lit material recompiles. The field is only gathered by
its system on a tick, and the first frame is drawn at tick 0, so the field is empty then. The first
frame compiled every `MeshStandardMaterial` variant with no point lights; the field filled on the
next tick, the pool grew, and the second frame compiled them all again. For the harbour that was 15
programs where 10 were needed, and 10 where 7 were needed for kestrel. Any scene with a lit emitter
paid this.

**Why the harbour is heavier than kestrel.** After the fix, the harbour still compiles 7
`MeshStandardMaterial` programs to kestrel's 4, at roughly 200 ms each under local SwiftShader:

- the vertex-coloured, flat-shaded material of props only the harbour has (`deck-grating`,
  `tern-rigging`);
- that program, the plain stylized program and the textured (`USE_MAP`) program each appear twice,
  differing only by `#define OPAQUE`. So some materials in the harbour are drawn transparent, which
  costs three extra programs. Which materials those are, and whether they need to be transparent,
  has not been checked.

Those come from what the scene contains, so they are left alone here (see Options).

## The fix

Before the first frame, the game gathers the scene's starting emitters into a scratch light field
(`pendingLights` in `src/game/light`; the sim's own field and the world are not touched), picks the
same lights the first sync will, and grows the rig's pools to hold them (`LightRig.reserve`). The
reserved lights sit at intensity 0 until the first sync. The first frame looks the same as before
(no point lights lit yet), but materials compile once, with the right light count.

### Before and after

e2e scene-load test, this machine, Playwright headless shell (SwiftShader), 5 runs each:

| Scene | before (s) | after (s) | change |
| --- | ---: | ---: | ---: |
| wendmouth-harbour | 5.65-5.73 | 4.97-5.08 | -0.67 (-12%) |
| kestrel-lock | 4.08-4.11 | 3.70-3.78 | -0.37 (-9%) |
| marsh-store | 2.95-2.98 | 2.72-2.74 | -0.24 (-8%) |

Milestones from navigation, median of 3 runs (ms; frame 1 is the first frame after `data-scene`):

| Renderer | Scene | data-scene | frame 1 done | frame 3 starts | programs linked by frame 3 |
| --- | --- | ---: | ---: | ---: | ---: |
| SwiftShader | harbour before | 454 | 2110 | 3006 | 15 |
| SwiftShader | harbour after | 455 | 2166 | 2368 | 10 |
| SwiftShader | kestrel before | 411 | 1707 | 2298 | 10 |
| SwiftShader | kestrel after | 415 | 1869 | 1947 | 7 |
| Metal (M5 Ultra) | harbour before | 462 | 729 | 774 | 14-18 |
| Metal (M5 Ultra) | harbour after | 459 | 564 | 689 | 10 |
| Metal (M5 Ultra) | kestrel before | 418 | 514 | 549 | 10-15 |
| Metal (M5 Ultra) | kestrel after | 415 | 512 | 520 | 7-12 |

On a real GPU the whole load is under a second, and the fix is worth 30-90 ms. The first frame now
takes a little longer, because it compiles the lit programs, which are bigger than unlit ones; the
second frame no longer compiles anything.

With 4× CPU throttling on SwiftShader, kestrel settles (no frame over 150 ms afterwards) at 4.0 s
instead of 5.1 s. The harbour settles at about 6.1 s either way, because its last programs, for the
GLB characters (`tripo_material_*`, skinned depth), arrive with their asynchronous model loads at
about the same time in both builds. The frames the fix saves are spent waiting for those models.
The scene-load test does not wait for the characters, so it gains as measured above.

## Not tested

- The CI runner itself. AC-2 (under 25 s on five consecutive main runs, and the 90 s exception in
  `e2e/helpers/scenes.ts` removed) can only be shown on main after merge and stays open.
- Linux SwiftShader. The local runs use SwiftShader on macOS; per-program costs on the runner's
  CPUs will differ.
- The GPU process. The CPU profile covers only the page's main thread. Time the GPU process spends
  compiling shows up as waiting in `getUniforms` or as unattributed native time, not as its own phase.
- Firefox and WebKit, and the in-place area swap (the rig is made fresh per area, so `reserve` runs
  on each arrival, but a swap into the harbour was not timed).

## Options for the rest

Estimates are for local SwiftShader. Scale by about 5-6× for CI, going by the ratio of the
harbour's CI time to its local one.

1. **Find the transparent twin.** Three program pairs differ only by `OPAQUE`. If the transparent
   material does not need to be transparent, three programs go: about 0.5 s locally. Changes no
   visuals if it is a material marked transparent at opacity 1. Needs checking first.
2. **The flat-shaded props.** The two vertex-coloured, flat-shaded programs are also an opaque and
   transparent pair, so `deck-grating` and `tern-rigging` probably share one program already
   (inferred from the shader sources, not checked per object). Item 1 covers them.
3. **Warm the character materials.** The GLB characters' programs compile 2-4 s into the scene,
   when their models arrive. Compiling those materials while the models load
   (`renderer.compileAsync` on a stand-in mesh) would take them off the settled time. That does not
   help the scene-load test.
4. **Parallel compile.** `renderer.compileAsync(scene, camera)` before the first frame uses
   `KHR_parallel_shader_compile`. That keeps the main thread responsive on real GPUs, but on
   SwiftShader the total compile time stays about the same.
