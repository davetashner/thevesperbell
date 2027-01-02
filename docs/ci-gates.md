# CI gate tiers

Every CI job and Playwright project belongs to one tier (mw-e41.5). The tiers keep the pull-request
wall clock short without losing the slow signals: those run every night on `main` and again on a
release candidate.

| Tier | Runs | Failure means |
|---|---|---|
| **per-PR** | every pull request (and, for the baseline artifacts, pushes to `main`) | the PR cannot merge |
| **nightly** | `nightly.yml`, 03:43 UTC on `main` and on `workflow_dispatch` | one GitHub issue labelled `nightly-failure` is opened, or commented on if already open; a green run closes it |
| **release** | the whole nightly set against a release candidate (mw-e41.12), via the reusable `slow-gates.yml` | the release does not ship |

Nightly gates are release gates too: `slow-gates.yml` is a `workflow_call` workflow with `bench`, `audio`,
`perf` and `matrix` switches and an optional `ref`, so nightly, the main-push baseline and the release gate share
one definition.

## Jobs

| Job (workflow) | Tier | Reason |
|---|---|---|
| `changes` (ci.yml) | per-PR | Classifies the diff with `scripts/ci-changes.ts` (mw-e41.4) and outputs `unit` and `app`; then picks the e2e specs the change needs with `scripts/e2e-select.ts` (mw-e41.38, see Affected e2e specs) and outputs the spec list and shard matrix; not a required check. |
| `lint` (ci.yml) | per-PR | Fast; includes the sim determinism and layer-import rules; required. |
| `typecheck` (ci.yml) | per-PR | Fast; required. |
| `unit` (ci.yml) | per-PR | Required context name. A no-op that points at `coverage-gate`; vitest bench left it for the nightly tier. |
| `coverage-shard` 1 to 6 (ci.yml) | per-PR | The only unit and integration test run, split into 6 parallel `vitest --shard=i/6` jobs that each upload a blob report and enforce no thresholds (`VESPER_COVERAGE_SHARD=1`); a failing test fails its shard (mw-txg). Not a required context itself; `coverage-gate` fails when any shard does. |
| `coverage-gate` (ci.yml) | per-PR | Required aggregate: fails unless every shard passed, then `pnpm test:coverage:merge` (`vitest --merge-reports --coverage`) merges the blobs into one run, so the per-layer thresholds of contract §3 are enforced once on the merged coverage and `coverage/content-coverage.json` holds the union of every shard's exercised content; then `coverage:exclusions`, `content:coverage`, `content:loot` and the `coverage-summary` artifact the ratchet reads. |
| `coverage-ratchet` (ci.yml) | per-PR | Coverage must not decrease versus `main`; seconds; required. |
| `e2e-shard` 1 to 10 (ci.yml) | per-PR | Chromium e2e smoke in duration-weighted shards (`e2e/shards.json`): every spec in ten shards on `main`, the affected specs in as many shards as they need on a pull request (see Affected e2e specs); the behaviour gate for gameplay changes. Playwright stops itself at 15 min (`E2E_GLOBAL_TIMEOUT_MS`) so an overrunning shard still uploads its report and traces. |
| `e2e-playthrough` (ci.yml) | per-PR | The slice playthrough replays a whole run; skipped with the other app jobs when the change class is not `full` (see Change classes). |
| `e2e-smoke` (ci.yml) | per-PR | Aggregates the e2e jobs under the required check name. |
| `perf-budget` (ci.yml) | per-PR tier skipped; runs on push to `main` | Publishes the `perf-report` baseline artifact. Warn-only on GPU-less runners, ~510 s, so it is off every PR's critical path. |
| `content-validate` (ci.yml), step interaction-matrix | per-PR | 500 generated worlds x 300 ticks from a fixed seed keep every invariant (about 20 s), and the interaction matrix is regenerated, checked against the committed file and diffed into the job summary (mw-e03.26). |
| `content-validate` (ci.yml), step puzzle-validate | per-PR | `pnpm puzzle:validate`: every declared puzzle solution is proven reachable by a bounded abstract search (10 s per puzzle) and its step list runs in the headless sim; fails when an `mvp` puzzle has an unreachable or diverging solution (mw-e15.6). It also runs `pnpm puzzle:coverage --check` (mw-e15.8): `docs/design/puzzle-coverage.md` must be current, every `mvp` puzzle needs 2 distinct validated solutions and 3 of 4 classes able to solve it at MVP capability levels, and the step summary shows how the PR changes the coverage. |
| `content-validate` (ci.yml), step world-validate | per-PR | `pnpm world:validate`: `src/content/data/world/connectivity.json` (docs/design/world-map.md) must have every node reachable from the town spawn with the base classes' capabilities, the story bible's loops, an ability-gated shortcut per class, and a main quest that never needs Wendmouth or the barge; shortcut unlock facts no placed content writes yet are warnings (mw-e24.1). |
| `content-validate` (ci.yml), step dialogue-validate | per-PR | `pnpm dialogue:validate`: every dialogue in `src/content/data/dialogue/` (docs/design/dialogue-format.md) must pass the schema, the logic DSL and content-reference checks (`validateDialogueLogic`, the persuasion table's conditions) and the graph checks of `validateDialogueGraph`: every node reachable from an entry, every step continues or ends, no choice whose options are all provably unsatisfiable, no loop with no way out (the cycle path is printed). Errors exit 1; lines or options over `DIALOGUE_MAX_TEXT_LENGTH` (240, `--max-length` overrides), single unsatisfiable options and one-class option sets are warnings that print and exit 0 (mw-e22.8). |
| `content-validate` (ci.yml), step narrative-lint | per-PR | `pnpm narrative:lint`: story content (dialogue, quests, rumours, notes, inscriptions, descriptions, facts, NPC entries) against `src/content/narrative/glossary.json` (story bible 11.3). Errors: near-miss names ("Mirella" for "Mirela"), canon numbers that contradict the bible, dangling fact, NPC, item, quest, scene or place ids. Warnings: `-<class>` option or entry ids without the matching `playerClass` condition, `variants` maps with no `all` fallback, modern slang and fourth-wall phrases, American spelling. `emit` event names are hooks and never checked. Errors exit 1 (mw-e39.24). |
| `assets-validate` (ci.yml) | per-PR | `pnpm assets:validate` (job display name `assets:validate`, mw-e37.2 + mw-e37.3): checks asset-id naming, source/runtime mirroring, `assets/CREDITS.md` licences and fields, glTF §13.2 budgets (`src/tools/assets/validate/budgets.json`), runtime texture power-of-two + KTX2, filled prompt verbatim preambles, placeholder reporting, and owner approval gates; always uploads the `asset-validation-report` Markdown + JSON artifact. |
| `size-budget` (ci.yml) | per-PR | `pnpm build:release` then `pnpm size:check` (mw-e32.3, `perf/size-budgets.json`): initial JS <= 1.5 MB gzipped, initial payload <= 50 MB, textures <= 4 MB, audio loops <= 3 MB, no `src/tools/` module in any chunk, no scene navmesh (`lazySourceDirs`, mw-e32.29) in initial JS; about 30 s. The job summary shows the delta against `main`'s `size-report` artifact. Not yet a required check: adding it to branch protection is an owner-approved step (`docs/repo-settings.md`). |
| `build` (ci.yml) | per-PR | The production build must work; required. |
| `beads-validate` (ci.yml) | per-PR | Seconds; validates the backlog export; required. |
| `element-matrix` (slow-gates.yml) | nightly, release | The same property run over 8000 worlds from a daily seed: finds the rare combinations the fixed seed misses (mw-e03.26). |
| `bench` (slow-gates.yml) | nightly, release | Vitest benchmark budgets (sim `step()` mean, mw-e00.15 AC-6); timing-sensitive and slow-moving. |
| `e2e-audio` (slow-gates.yml) | nightly, release | Firefox and WebKit Web Audio testbed with PulseAudio; engine differences change with browser releases, not with our PRs. |
| `perf-budget` (slow-gates.yml) | nightly, release | The perf budget suite including the wall-clock load budgets (mw-e41.8); noisy on shared runners. |
| `gates` (nightly.yml) | nightly | Calls `slow-gates.yml`. |
| `report` (nightly.yml) | nightly | Opens or updates the single `nightly-failure` issue; closes it when green. |
| `secrets` (security.yml) | per-PR | Secret scanning; required. Also runs nightly on its own schedule. |
| `audit` (security.yml) | per-PR | Dependency audit; required. New advisories also land on an unchanged `main`, so it runs on its own nightly schedule too. |
| `dependency-review` (security.yml) | per-PR | Flags risky dependency changes in the PR; required. |
| `pr-lint` (pr-lint.yml) | per-PR | Closes lines in the PR body; required. |
| `changelog` (pr-lint.yml) | per-PR | User-facing changes carry a changelog fragment (`changelog.d/`), which must be well-formed; required. |
| `dco` (pr-lint.yml) | per-PR | Every commit in the PR has a `Signed-off-by` line (`git commit -s`); seconds. Not yet a required check: adding it to branch protection is an owner-approved step (`docs/repo-settings.md`). |
| `validate` (plan-check.yml) | per-PR | Backlog checks, path-filtered to `plan/`, `.beads/` and `scripts/`; seconds. |
| `publish` (publish-site.yml) | per-PR | Republishes the backlog site on PR events and `main` pushes; no test signal. |

## Change classes (mw-e41.4)

Every merge to `main` makes the other open PRs merge it and re-run CI, so PRs that cannot affect the app should
not pay for the whole pipeline. The `changes` job (`scripts/ci-changes.ts`) classifies the PR's changed paths
(`git diff HEAD^1 HEAD` on the merge commit) and outputs two flags; heavy jobs carry a job-level
`if: needs.changes.outputs.<flag> == 'true'`.

| Class | Paths | `unit` | `app` |
|---|---|---|---|
| light | `.beads/**`, `plan/**`, `site/**`, `CHANGELOG.md`, `changelog.d/**` | no | no |
| unit | `docs/**`, `scripts/**`, root `*.md` | yes | no |
| full | everything else: `src/**`, `e2e/**`, `tests/**`, `package.json`, `pnpm-lock.yaml`, configs, `.github/**`, `public/**`, `assets/**`, unknown paths | yes | yes |

A PR takes the highest class of any path; an empty diff is full. Pushes to `main` and `workflow_dispatch` are always
full. `unit` gates `lint`, `typecheck`, `coverage-shard`, the coverage gate's merge steps, `coverage-ratchet`,
`content-validate` (one job whose steps are the interaction-matrix, puzzle, world-map, dialogue and narrative-lint validators; every step runs even when an earlier one failed). `app` gates
`e2e-shard`, `e2e-playthrough`, `build` and `size-budget`. Docs sit in the unit class because unit tests read them
(generated docs, link checks, economy tables). Scripts-only PRs keep the coverage gate, so scripts' 100% threshold
still applies. Always running: `unit` (a no-op), `beads-validate`, `secrets`, `audit`, `dependency-review`,
`pr-lint`, `changelog`.

Required checks never depend on a workflow path filter (a check that is never created blocks merging). A required job
skipped by `if:` reports success; the two aggregates read their inputs explicitly: `coverage-gate` and `e2e-smoke`
pass when their shards passed, or when all were skipped by design, and fail when a shard failed or was cancelled or
when `changes` itself failed. If `changes` fails, `lint` and the others are skipped, but these two aggregates fail, so
the PR cannot merge. Adding a path to a class is a change to `scripts/ci-changes.ts` and its test; when in doubt, leave
it `full`.

## Affected e2e specs

A pull request runs only the e2e specs its change can reach (mw-e41.38, [ADR-0008](adr/0008-ci-affected-e2e.md)).
Pushes to `main`, manual runs and the nightly tier run every spec, so a wrong mapping shows up on `main`.

`e2e/areas.json` holds the map, and `scripts/e2e-select.ts` reads it in the `changes` job:

- `core`: a small smoke set that every app-affecting pull request runs.
- `areas`: each names path prefixes and the specs that cover them. A changed path selects every area it falls in.
- `wideOnly`: specs in no area, which run only with the whole suite.
- A changed spec file runs itself. Docs, scripts and backlog paths select nothing (they are not `full` class).
- **A changed path that falls in no area runs the whole suite.** Shared code (`src/sim/core`, the frame loop, the
  renderer bootstrap, `e2e/helpers`, configs) is left out of every area on purpose.
- The `full-e2e` label on a pull request runs the whole suite. Add it, then push or re-run, when a change is riskier
  than its paths suggest.

The shard matrix is sized to the selection: the selected specs' seconds over 900 per shard, from 1 to 10. The `changes`
job's summary says what was selected and why.

Rules for the map:

- Put a directory in an area only when a change inside it can break nothing but that area's specs and what `core`
  covers. When in doubt leave it out: the cost is a full run, not a missed failure.
- A new spec must be placed in `core`, an area or `wideOnly`; `pnpm e2e:areas:check` and a unit test fail otherwise.
- A failure on `main` in a spec the pull request did not run means the map was wrong: fix the breakage, then widen or
  remove the area's path in the same PR.

## Playwright and Vitest projects

| Project | Tier | Reason |
|---|---|---|
| `chromium` (playwright.config.ts) | per-PR | The e2e smoke suite, run by `e2e-shard`. |
| `playthrough` (playwright.config.ts) | per-PR | Run by `e2e-playthrough`, alone on a runner. |
| `firefox` (playwright.config.ts) | nightly, release | Audio testbed only; run by `e2e-audio`. |
| `webkit` (playwright.config.ts) | nightly, release | Audio testbed only; run by `e2e-audio`. |
| `ci` (playwright.perf.config.ts) | nightly, release (and `main` pushes for the baseline) | Perf budget suite in CI mode, including the wall-clock load budgets. |
| `leak` (playwright.perf.config.ts) | nightly, release (and `main` pushes, with `ci`) | Area-swap leak check (`e2e/perf/leak.perf.ts`, mw-e32.12): 20 save and area-swap cycles; heap and renderer resource counts return to a post-warm-up baseline. Several minutes on software GL, so not in the per-PR e2e shards (mw-e32.24). |
| `reference` (playwright.perf.config.ts) | manual | Absolute frame-time budgets on the reference machine; not runnable on CI hardware. |
| `latency` (playwright.perf.config.ts) | manual (`pnpm perf:ref`, `pnpm perf:latency`) | Input-to-motion latency (≤ 100 ms p95 High, ≤ 133 ms Low at 30 fps) and controller (≤ 0.3 ms/tick) and camera (≤ 0.2 ms/frame) cost on the reference machine, headed Chrome with vsync on (mw-e02.8); not runnable on CI hardware. |
| vitest unit and integration (`vite.config.ts`) | per-PR | Run once, sharded across `coverage-shard`, merged in `coverage-gate`. Locally `pnpm test:coverage` is still the whole run in one process. |
| vitest bench (`pnpm bench`) | nightly, release | See `bench` above. |

## Rules for changing tiers

- A job that is a required branch-protection context stays per-PR under the same name, even if its body
  becomes a no-op (as `unit` did). Changing branch protection is a separate, owner-approved step.
- A gate moves to nightly only if it is slow or noisy and catches slowly-changing problems. Correctness
  gates for code a PR touches stay per-PR.
- A nightly failure is triaged from the `nightly-failure` issue; fixing it is a normal bead.

## e2e shard margin

`e2e-shard` runs under Playwright's 900 s global timeout (`E2E_GLOBAL_TIMEOUT_MS` in ci.yml). **Target: every shard's
Playwright wall time (`stats.duration` in its `e2e-report-<n>` artifact) stays at or under 675 s, a 25% margin.**
Software GL frame time moves a few percent with a heavier material or a slow runner, and a shard at 14m43s of 15
min failed four shards at once (mw-e41.34).

Measured on the green main runs of PRs #544 and #546: the shard weights in `e2e/shards.json` sum about 1,100 s per
shard on 8 shards, and wall time ran at 0.50 to 0.58 of that (specs overlap inside a shard), 495 to 822 s. At 10
shards the planned load is about 860 to 920 weighted seconds, so a shard lands near 550 s at the worst ratio (0.60):
a margin of about 39%, enough for the next few specs. Ten rather than nine keeps headroom as specs are added.

To rebalance after adding specs or when a shard creeps past 600 s:

1. Download the `e2e-report-1..N` artifacts of one or two recent green `main` runs (`gh run download <id> -p 'e2e-report-*'`).
2. `pnpm e2e:shards:regenerate <every e2e-report.json>`, then commit `e2e/shards.json`.
3. If the heaviest planned shard times about 0.6 still exceeds 675 s, raise `MAX_SHARDS` in
   `scripts/e2e-select.ts` (the `e2e-shard` matrix and the `files <shard> <count>` argument both come from it) and
   the table above. Don't raise
   the global or per-test timeouts.
4. A single spec that dominates a shard (`scenes.spec.ts` and `wendmouth-harbour-loop.spec.ts` at the time of
   writing) can't be balanced away: split it into several spec files.
