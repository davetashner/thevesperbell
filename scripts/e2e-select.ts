// Affected-spec selection for pull requests (mw-e41.38, docs/adr/0008-ci-affected-e2e.md). Every PR
// used to run all ~126 chromium specs in ten shards; with a few PRs in CI the shards queued for longer
// than they ran. e2e/areas.json maps code areas (path prefixes) to the specs that cover them, plus a
// core set that always runs. A pull request runs core + the specs of every area a changed path falls
// in + any changed spec file. A changed path that can affect the app and falls in no area runs the
// whole suite, so an unmapped directory is safe by default. Pushes to main, manual runs and PRs
// labelled `full-e2e` always run everything: a wrong mapping shows up on main, not never.
import { existsSync, readFileSync } from 'node:fs';
import { classifyPath, parsePaths } from './ci-changes.ts';
import { listShardSpecs, weightOf, type Durations } from './e2e-shards.ts';

export interface E2eArea {
  /** One sentence: why a change under `paths` can only break `specs` (and what core covers). */
  why: string;
  /** Repo-relative prefixes; a directory ends with `/`, anything else must match a file exactly. */
  paths: string[];
  /** Spec file basenames in e2e/. */
  specs: string[];
}

export interface E2eAreas {
  /** Specs every app-affecting pull request runs. */
  core: string[];
  areas: Record<string, E2eArea>;
  /** Specs deliberately in no area: they run only when the whole suite does. */
  wideOnly: string[];
}

export interface Selection {
  /** True when the whole suite runs. */
  wide: boolean;
  /** The spec basenames to run, sorted. With `wide`, every spec. */
  specs: string[];
  /** One line for the job summary. */
  reason: string;
}

/** The most shards a run uses: the full suite's count (mw-e41.34). */
export const MAX_SHARDS = 10;
/** Spec-seconds one shard should carry: the full suite (about 9000 s) over ten shards. */
export const SHARD_TARGET_SECONDS = 900;
/** The PR label that forces the whole suite. */
export const FULL_LABEL = 'full-e2e';

const SPEC_PATH = /^e2e\/([^/]+\.spec\.ts)$/;
/** Unit tests and benchmarks: vitest runs them, and the built app never loads them. */
const UNIT_ONLY = /\.(test|bench)\.ts$/;
/** e2e files that select nothing by themselves: the tables this selector and the shards read. */
const E2E_TABLES: readonly string[] = ['e2e/areas.json', 'e2e/shards.json'];

function covers(prefix: string, path: string): boolean {
  return prefix.endsWith('/') ? path.startsWith(prefix) : path === prefix;
}

function everything(allSpecs: readonly string[], reason: string): Selection {
  return { wide: true, specs: [...allSpecs].sort(), reason };
}

/**
 * The specs a pull request's changed paths need. Paths the pipeline classifies as light or unit
 * (docs, scripts, backlog) cannot change the app and are ignored here.
 */
export function selectSpecs(
  changed: readonly string[],
  areas: E2eAreas,
  allSpecs: readonly string[],
): Selection {
  const known = new Set(allSpecs);
  const picked = new Set(areas.core);
  const matched = new Set<string>();
  for (const raw of changed) {
    const path = raw.replace(/^\.\//, '');
    if (classifyPath(path) !== 'full' || E2E_TABLES.includes(path) || UNIT_ONLY.test(path))
      continue;
    const spec = SPEC_PATH.exec(path)?.[1];
    if (spec !== undefined) {
      // A changed spec runs itself; a deleted one, or the playthrough (its own job), adds nothing.
      picked.add(spec);
      continue;
    }
    const hits = Object.entries(areas.areas).filter(([, area]) =>
      area.paths.some((prefix) => covers(prefix, path)),
    );
    if (hits.length === 0) return everything(allSpecs, `full suite: ${path} is in no e2e area`);
    for (const [name, area] of hits) {
      matched.add(name);
      for (const s of area.specs) picked.add(s);
    }
  }
  const specs = [...picked].filter((s) => known.has(s)).sort();
  const names = [...matched].sort();
  const where = names.length === 0 ? 'core only' : `core + ${names.join(', ')}`;
  return {
    wide: false,
    specs,
    reason: `${String(specs.length)} of ${String(allSpecs.length)} specs: ${where}`,
  };
}

/** How many shards a set of specs needs: its seconds over the per-shard target, from 1 to the cap. */
export function shardCount(specs: readonly string[], durations: Durations): number {
  const recorded = Object.values(durations);
  // Unlisted specs get the mean here; the shard planner's median only matters for balancing.
  const fallback = recorded.reduce((sum, s) => sum + s, 0) / Math.max(recorded.length, 1);
  const total = specs.reduce((sum, spec) => sum + weightOf(spec, durations, fallback), 0);
  return Math.min(MAX_SHARDS, Math.max(1, Math.ceil(total / SHARD_TARGET_SECONDS)));
}

/**
 * Problems in e2e/areas.json: a spec that does not exist, a path that does not exist, and a spec
 * placed nowhere (it must be in core, an area or wideOnly, so leaving one out is a decision).
 */
export function checkAreas(
  areas: E2eAreas,
  allSpecs: readonly string[],
  exists: (path: string) => boolean,
): string[] {
  const problems: string[] = [];
  const known = new Set(allSpecs);
  const placed = new Set<string>();
  const place = (where: string, specs: readonly string[]): void => {
    for (const spec of specs) {
      placed.add(spec);
      if (!known.has(spec)) problems.push(`${where} lists "${spec}", which is not a spec in e2e/`);
    }
  };
  place('core', areas.core);
  place('wideOnly', areas.wideOnly);
  for (const [name, area] of Object.entries(areas.areas)) {
    place(`area ${name}`, area.specs);
    for (const path of area.paths) {
      if (!exists(path)) problems.push(`area ${name} lists path "${path}", which does not exist`);
    }
  }
  for (const spec of allSpecs) {
    if (!placed.has(spec))
      problems.push(`"${spec}" is in no area: add it to core, an area or wideOnly`);
  }
  return problems;
}

export interface SelectIo {
  e2eDir: string;
  areasFile: string;
  shardsFile: string;
  readText(path: string): string;
  exists(path: string): boolean;
  log(line: string): void;
  error(line: string): void;
}

/** The real file system and console; tests point it at a temporary directory. */
export const fileIo: SelectIo = {
  e2eDir: 'e2e',
  areasFile: 'e2e/areas.json',
  shardsFile: 'e2e/shards.json',
  readText: (path) => readFileSync(path, 'utf8'),
  exists: (path) => existsSync(path),
  log: (line) => {
    console.log(line);
  },
  error: (line) => {
    console.error(line);
  },
};

const USAGE = 'usage: e2e-select-cli.ts plan <changed-files.txt> | check';

/**
 * CLI logic (see e2e-select-cli.ts). `plan <changed-files.txt>` prints the GitHub outputs
 * `e2e_only` (a JSON array of spec basenames; empty when the whole suite runs), `e2e_count` and
 * `e2e_shards` (the matrix, a JSON array 1..count) and `e2e_reason`. Only pull requests without the
 * `full-e2e` label are narrowed, and an unreadable list or table runs everything. `check` validates
 * e2e/areas.json. Returns the process exit code.
 */
export function main(
  args: readonly string[],
  env: Record<string, string | undefined>,
  io: SelectIo = fileIo,
): number {
  const [command, file] = args;
  if (command === 'check') {
    const areas = JSON.parse(io.readText(io.areasFile)) as E2eAreas;
    const problems = checkAreas(areas, listShardSpecs(io.e2eDir), (path) => io.exists(path));
    for (const problem of problems) io.error(`::error file=${io.areasFile}::${problem}`);
    if (problems.length > 0) return 1;
    io.log(`${io.areasFile} places every e2e spec.`);
    return 0;
  }
  if (command !== 'plan') {
    io.error(USAGE);
    return 2;
  }
  const allSpecs = listShardSpecs(io.e2eDir);
  let selection = everything(allSpecs, 'full suite: not a pull request');
  let count = MAX_SHARDS;
  if (env['GITHUB_EVENT_NAME'] === 'pull_request') {
    if (env['E2E_FULL'] === 'true') {
      selection = everything(allSpecs, `full suite: the PR has the ${FULL_LABEL} label`);
    } else {
      try {
        const areas = JSON.parse(io.readText(io.areasFile)) as E2eAreas;
        const stored = JSON.parse(io.readText(io.shardsFile)) as { durations: Durations };
        selection = selectSpecs(parsePaths(io.readText(file ?? '')), areas, allSpecs);
        if (!selection.wide) count = shardCount(selection.specs, stored.durations);
      } catch {
        io.error('::warning title=e2e-select::could not read the change list or the e2e tables.');
        selection = everything(
          allSpecs,
          'full suite: the change list or e2e tables were unreadable',
        );
      }
    }
  }
  const shards = Array.from({ length: count }, (_, i) => i + 1);
  io.log(`e2e_only=${selection.wide ? '' : JSON.stringify(selection.specs)}`);
  io.log(`e2e_count=${String(count)}`);
  io.log(`e2e_shards=${JSON.stringify(shards)}`);
  io.log(`e2e_reason=${selection.reason}`);
  return 0;
}
