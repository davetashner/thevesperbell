# ADR-0008: Pull requests run the affected e2e specs and merge without being up to date

- **Status:** Proposed
- **Date:** 2026-11-29
- **Decider:** Owner
- **Bead:** `mw-e41.38`

## Decision

Three changes to the per-PR pipeline, approved by the owner on 2026-11-29 ("Do 1-3"):

1. `main` no longer requires a branch to be up to date before merging. The 13 required checks are unchanged.
2. The five content validators run as steps of one `content-validate` job.
3. A pull request runs the e2e specs its change can reach: a core smoke set, plus the specs of every area in
   `e2e/areas.json` that a changed path falls in, in as many shards as they need. A changed path in no area runs
   every spec. Pushes to `main`, manual runs, the nightly tier and pull requests labelled `full-e2e` always run
   every spec in ten shards.

The lead watches the push run on `main` after each merge and fixes or reverts a failure before merging anything
else ([CI gate tiers](../ci-gates.md), CLAUDE.md "Lead and merging").

## Context

Agents open several pull requests at once and the lead merges them one at a time. Measured on 2026-11-29:

- A green PR run took 14 to 22 minutes of wall time while its slowest job took about 10. The rest was waiting for a
  runner: with three PRs in CI, every e2e shard of run 46275670049 waited 10 to 14 minutes before it started.
- A run started about 30 jobs. The waits fit a cap of 20 concurrent jobs on a personal account; the plan was not
  confirmed.
- With the up-to-date requirement on, every merge made every other open PR stale, and each needed `main` merged in
  and another full run.

The backlog contract's definition of done still holds: the full suite is green on `main`. What changes is when a
cross-area break is seen: after the merge, on `main`, instead of before it.

## Options considered

| Option | Summary | Result |
|---|---|---|
| **Drop the up-to-date requirement** | A branch that is behind merges on its own green run; `main`'s push run catches interactions. | **Chosen** |
| Merge queue | GitHub tests each PR on top of the queue. | **Rejected**: believed unavailable on a personal-account repository; not confirmed. |
| **One job for the content validators** | Five jobs of about 20 s of work each become steps of one. | **Chosen** |
| Fewer e2e shards with more Playwright workers | Six shards instead of ten. | **Rejected**: mw-e41.34 raised eight to ten because shards hit the 15-minute limit; software GL on four cores leaves no room for more workers. |
| **Affected specs by a path-to-spec map** | `e2e/areas.json`, unmapped paths run everything. | **Chosen** |
| Affected specs from per-spec code coverage | Record which source files each spec executes. | **Rejected**: every page boots most of the game, so every spec touches most files. |
| Self-hosted runner | The owner's 30-core machine. | **Rejected for now**: a self-hosted runner on a public repository runs fork code unless locked down. |

## Evidence

Job timings: `gh run view <id> --json jobs` over four green PR runs (46273295887, 46219936936, 46218540150,
46216197347) and queue waits from `gh api repos/<owner>/<repo>/actions/runs/46275670049/jobs`.

The map: a research agent derived `e2e/areas.json` from the import graph of the five Vite entry points, a walk of
which content files are referenced only by one scene, and which scenes each spec opens. It lists 12 core specs
(629 of 9,024 spec-seconds, 7%) and 103 areas over 855 paths. Shared code is in no area on purpose: `src/main.ts`,
`src/content/index.ts`, `src/game/save`, `src/sim/core`, physics, elements, the frame loop, `e2e/helpers`, configs.
One derived area (creatures) still selected 84% of the suite on guessed boundaries and was removed: an area must
bring the run to two thirds of the suite or less to be worth its risk.

Back-test of `scripts/e2e-select.ts` over the last 25 commits on `main` (24 app-class):

| | Result |
|---|---|
| Pull requests narrowed | 4 of 24 |
| Narrowed runs | 629 s (tests only), 905 s (one scene), 994 s (a debug tool), 5,574 s (magic) |
| Spec-seconds saved | 27,996 of 216,586 (13%) |
| e2e shard jobs | 212 instead of 240 |
| Most common reason for a full run | `src/main.ts` (5), `src/content/index.ts` and global content files (6), `src/game/save` (2) |

So the selection helps little today: most feature PRs wire something into `src/main.ts` or a global content file.
Dropping the up-to-date requirement is the larger saving (one run per PR instead of one per merge of anything else),
and folding the validators removes four jobs from every run.

Not tested: the map's correctness against real failures (it has caught and missed nothing yet), the concurrent-job
cap, and wall time after the change (to be read off the first runs).

## Consequences

- A break can reach `main` in two new ways: two PRs that are each green but conflict in behaviour, and a spec the
  map wrongly left out. Both show on `main`'s push run within about 20 minutes. The lead must watch it.
- A new spec must be placed in `e2e/areas.json`, and deleting or renaming a mapped file means editing the map; a unit
  test and `pnpm e2e:areas:check` say which entry.
- New files fall outside the map and run everything, so the map decays towards safety and saves less over time.
- Moving feature wiring out of `src/main.ts` would turn most full runs into narrowed ones. That is a code-structure
  change with its own bead, not part of this decision.

## Revisit triggers

- `main`'s push run fails after a merge more than twice in a week from either cause above: turn the up-to-date
  requirement back on, or widen the map.
- A failure on `main` in a spec the PR's selection left out: remove or widen that area in the fix.
- After a month, if fewer than one PR in five is narrowed, delete the map and the selector rather than maintain them.
- The repository moves to an organisation: evaluate the merge queue.
