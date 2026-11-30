import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkAreas,
  fileIo,
  main,
  MAX_SHARDS,
  selectSpecs,
  shardCount,
  type E2eAreas,
  type SelectIo,
} from './e2e-select.ts';
import { listShardSpecs } from './e2e-shards.ts';

const ALL = ['boot.spec.ts', 'hud.spec.ts', 'spell.spec.ts', 'book.spec.ts', 'guard.spec.ts'];
const AREAS: E2eAreas = {
  core: ['boot.spec.ts', 'hud.spec.ts'],
  areas: {
    magic: {
      why: 'spells',
      paths: ['src/sim/magic/', 'src/content/types/spell.ts'],
      specs: ['spell.spec.ts', 'book.spec.ts'],
    },
    books: { why: 'books', paths: ['src/sim/magic/books/'], specs: ['book.spec.ts'] },
    stealth: { why: 'guards', paths: ['src/sim/ai/'], specs: ['guard.spec.ts', 'gone.spec.ts'] },
  },
  wideOnly: [],
};

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe('mw-e41.38 affected e2e spec selection', () => {
  it('AC-1: a change under one area selects core and that area; a changed spec selects itself', () => {
    const one = selectSpecs(['src/sim/ai/brain.ts'], AREAS, ALL);
    expect(one.wide).toBe(false);
    // gone.spec.ts is listed by the area but is not on disk, so it is not run.
    expect(one.specs).toEqual(['boot.spec.ts', 'guard.spec.ts', 'hud.spec.ts']);
    expect(one.reason).toBe('3 of 5 specs: core + stealth');

    const spec = selectSpecs(['./e2e/spell.spec.ts', 'e2e/slice-playthrough.spec.ts'], AREAS, ALL);
    expect(spec.specs).toEqual(['boot.spec.ts', 'hud.spec.ts', 'spell.spec.ts']);
    expect(spec.reason).toBe('3 of 5 specs: core only');
  });

  it('AC-1: a path in several areas selects them all, and a file prefix must match exactly', () => {
    const nested = selectSpecs(
      ['src/sim/magic/books/study.ts', 'src/content/types/spell.ts'],
      AREAS,
      ALL,
    );
    expect(nested.specs).toEqual(['book.spec.ts', 'boot.spec.ts', 'hud.spec.ts', 'spell.spec.ts']);
    expect(nested.reason).toBe('4 of 5 specs: core + books, magic');
    expect(selectSpecs(['src/content/types/spell.ts.bak'], AREAS, ALL).wide).toBe(true);
  });

  it('AC-2: an app path in no area runs the full suite and names the path', () => {
    const wide = selectSpecs(['src/sim/ai/brain.ts', 'src/main.ts'], AREAS, ALL);
    expect(wide.wide).toBe(true);
    expect(wide.specs).toEqual([...ALL].sort());
    expect(wide.reason).toBe('full suite: src/main.ts is in no e2e area');
    expect(selectSpecs(['e2e/helpers/player.ts'], AREAS, ALL).wide).toBe(true);
  });

  it('AC-3: light and unit-class paths and the e2e tables never widen the selection', () => {
    const quiet = selectSpecs(
      [
        'docs/ci-gates.md',
        'scripts/x.ts',
        '.beads/issues.jsonl',
        'CHANGELOG.md',
        'changelog.d/mw-e04.25.md',
        'e2e/areas.json',
        'e2e/shards.json',
        'src/main.test.ts',
        'tests/integration/x.bench.ts',
      ],
      AREAS,
      ALL,
    );
    expect(quiet).toEqual({
      wide: false,
      specs: ['boot.spec.ts', 'hud.spec.ts'],
      reason: '2 of 5 specs: core only',
    });
  });

  it('AC-5: the shard count is the selected seconds over 900, from 1 to 10', () => {
    const durations = { 'a.spec.ts': 100, 'b.spec.ts': 900, 'c.spec.ts': 500 };
    expect(shardCount([], durations)).toBe(1);
    expect(shardCount(['a.spec.ts'], durations)).toBe(1);
    expect(shardCount(['a.spec.ts', 'b.spec.ts'], durations)).toBe(2);
    // An unlisted spec weighs the mean of the listed ones (500 s).
    expect(shardCount(['b.spec.ts', 'new.spec.ts', 'c.spec.ts'], durations)).toBe(3);
    expect(
      shardCount(
        Array.from({ length: 40 }, () => 'b.spec.ts'),
        durations,
      ),
    ).toBe(MAX_SHARDS);
    expect(shardCount(['new.spec.ts'], {})).toBe(1);
  });

  it('AC-6: the check names an unknown spec, a missing path and a spec placed nowhere', () => {
    const exists = (path: string): boolean => path !== 'src/sim/ai/';
    expect(checkAreas({ ...AREAS, wideOnly: ['ghost.spec.ts'] }, ALL, exists)).toEqual([
      'wideOnly lists "ghost.spec.ts", which is not a spec in e2e/',
      'area stealth lists "gone.spec.ts", which is not a spec in e2e/',
      'area stealth lists path "src/sim/ai/", which does not exist',
    ]);
    expect(
      checkAreas({ core: [], areas: {}, wideOnly: ['hud.spec.ts'] }, ALL.slice(0, 2), exists),
    ).toEqual(['"boot.spec.ts" is in no area: add it to core, an area or wideOnly']);
  });
});

describe('mw-e41.38 e2e-select CLI', () => {
  const fakeIo = (files: Record<string, string>): SelectIo & { out: string[]; err: string[] } => {
    const out: string[] = [];
    const err: string[] = [];
    const dir = mkdtempSync(join(tmpdir(), 'select-cli-'));
    dirs.push(dir);
    for (const name of ALL) writeFileSync(join(dir, name), '');
    return {
      e2eDir: dir,
      areasFile: 'areas.json',
      shardsFile: 'shards.json',
      readText: (path) => {
        const text = files[path];
        if (text === undefined) throw new Error(`no ${path}`);
        return text;
      },
      exists: () => true,
      log: (line) => out.push(line),
      error: (line) => err.push(line),
      out,
      err,
    };
  };
  const tables = (changed: string): Record<string, string> => ({
    'areas.json': JSON.stringify(AREAS),
    'shards.json': JSON.stringify({ durations: { 'guard.spec.ts': 1000, 'boot.spec.ts': 50 } }),
    'changed.txt': changed,
  });
  const FULL_SHARDS = 'e2e_shards=[1,2,3,4,5,6,7,8,9,10]';

  it('AC-1: a narrowed pull request prints its specs, a matching shard matrix and the reason', () => {
    const io = fakeIo(tables('src/sim/ai/brain.ts\n'));
    expect(main(['plan', 'changed.txt'], { GITHUB_EVENT_NAME: 'pull_request' }, io)).toBe(0);
    expect(io.out).toEqual([
      'e2e_only=["boot.spec.ts","guard.spec.ts","hud.spec.ts"]',
      'e2e_count=2',
      'e2e_shards=[1,2]',
      'e2e_reason=3 of 5 specs: core + stealth',
    ]);
  });

  it('AC-2: a wide pull request prints no list and ten shards', () => {
    const io = fakeIo(tables('src/main.ts\n'));
    expect(main(['plan', 'changed.txt'], { GITHUB_EVENT_NAME: 'pull_request' }, io)).toBe(0);
    expect(io.out).toEqual([
      'e2e_only=',
      'e2e_count=10',
      FULL_SHARDS,
      'e2e_reason=full suite: src/main.ts is in no e2e area',
    ]);
  });

  it('AC-4: pushes, manual runs and the full-e2e label run the full suite in ten shards', () => {
    const push = fakeIo(tables('src/sim/ai/brain.ts\n'));
    expect(main(['plan', 'changed.txt'], { GITHUB_EVENT_NAME: 'push' }, push)).toBe(0);
    expect(push.out).toEqual([
      'e2e_only=',
      'e2e_count=10',
      FULL_SHARDS,
      'e2e_reason=full suite: not a pull request',
    ]);
    const labelled = fakeIo(tables('src/sim/ai/brain.ts\n'));
    const env = { GITHUB_EVENT_NAME: 'pull_request', E2E_FULL: 'true' };
    expect(main(['plan', 'changed.txt'], env, labelled)).toBe(0);
    expect(labelled.out.at(-1)).toBe('e2e_reason=full suite: the PR has the full-e2e label');
    expect(labelled.out).toContain(FULL_SHARDS);
  });

  it('AC-4: an unreadable change list or table runs the full suite with a warning', () => {
    const io = fakeIo(tables(''));
    expect(main(['plan'], { GITHUB_EVENT_NAME: 'pull_request' }, io)).toBe(0);
    expect(io.err).toEqual([
      '::warning title=e2e-select::could not read the change list or the e2e tables.',
    ]);
    expect(io.out).toContain('e2e_only=');
    expect(io.out).toContain(FULL_SHARDS);
  });

  it('AC-6: check passes a complete table and fails with an annotation per problem', () => {
    const good = fakeIo({
      'areas.json': JSON.stringify({ ...AREAS, wideOnly: [] }),
    });
    // gone.spec.ts is listed but missing: one problem.
    expect(main(['check'], {}, good)).toBe(1);
    expect(good.err).toEqual([
      '::error file=areas.json::area stealth lists "gone.spec.ts", which is not a spec in e2e/',
    ]);
    const fixed: E2eAreas = {
      ...AREAS,
      areas: { ...AREAS.areas, stealth: { why: 'guards', paths: [], specs: ['guard.spec.ts'] } },
    };
    const ok = fakeIo({ 'areas.json': JSON.stringify(fixed) });
    expect(main(['check'], {}, ok)).toBe(0);
    expect(ok.out).toEqual(['areas.json places every e2e spec.']);
  });

  it('prints usage for an unknown command', () => {
    const io = fakeIo({});
    expect(main(['nope'], {}, io)).toBe(2);
    expect(io.err).toEqual(['usage: e2e-select-cli.ts plan <changed-files.txt> | check']);
  });

  it('AC-6: the committed e2e/areas.json places every spec and names only real paths', () => {
    const areas = JSON.parse(fileIo.readText(fileIo.areasFile)) as E2eAreas;
    expect(checkAreas(areas, listShardSpecs(fileIo.e2eDir), (path) => fileIo.exists(path))).toEqual(
      [],
    );
    // Core must stay a small smoke set, or narrowing saves nothing.
    expect(areas.core.length).toBeLessThanOrEqual(15);
  });

  it('the real file system and the entry point: check runs and sets the exit code', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(main(['check'], {})).toBe(0);
    expect(log).toHaveBeenLastCalledWith('e2e/areas.json places every e2e spec.');
    process.argv = ['node', 'e2e-select-cli.ts'];
    await import('./e2e-select-cli.ts');
    expect(process.exitCode).toBe(2);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('usage:'));
  });
});
