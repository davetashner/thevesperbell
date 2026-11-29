import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { main, type PlayDeps } from '../scripts/play/play';
import type { Timeline } from '../scripts/play/timeline';

// mw-e33.18: the agent playtest harness (`pnpm play`, scripts/play) against the production build.
// Each test runs the harness's own command line with this suite's page and server in place of the
// ones it would start itself (`--url`), so everything from the script file to the files on disk is
// the real thing.
//
// The short failing run is always on: it boots a scene, steps the sim under the harness clock,
// captures frames and writes every output, so a change that breaks the harness shows up here. The
// full combat example (about 400 sim ticks, some 40 screenshots) is opt-in, to keep the per-PR
// suite short:
//
//   PLAY_EXAMPLES=1 E2E_PORT=4321 pnpm e2e e2e/play-harness.spec.ts

function deps(page: Page): { deps: PlayDeps; errors: string[] } {
  const errors: string[] = [];
  return {
    errors,
    deps: {
      build: () => Promise.reject(new Error('the suite serves the build')),
      serve: () => Promise.reject(new Error('the suite serves the build')),
      browse: () => Promise.resolve({ page, close: () => Promise.resolve() }),
      log: () => undefined,
      error: (line) => errors.push(line),
    },
  };
}

test('AC-5: a probe condition that never holds stops at the step timeout, keeps the frames so far and exits non-zero naming the step', async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000);
  const out = testInfo.outputPath('never');
  const { deps: d, errors } = deps(page);
  const code = await main(
    ['--script', 'e2e/fixtures/play-never.json', '--url', String(baseURL), '--out', out],
    d,
  );
  expect(code).toBe(1);
  expect(errors.join('\n')).toContain(
    'FAILED at step 1: waitFor: timed out after 24 ticks waiting for tick < 0',
  );
  for (const file of ['sheet-01.png', 'run.gif', 'timeline.json', 'summary.md']) {
    expect(existsSync(join(out, file)), file).toBe(true);
  }
  const timeline = JSON.parse(readFileSync(join(out, 'timeline.json'), 'utf8')) as Timeline;
  // Frames at 0, 12, 24 and 36 sim ticks: sampling follows the sim, not the wall clock.
  expect(timeline.samples.map((sample) => sample.tick)).toEqual([0, 12, 24, 36]);
  expect(timeline.samples.at(-1)?.label).toBe('failed');
  expect(timeline.failure?.step).toBe('1');
  expect(readdirSync(join(out, 'frames'))).toHaveLength(4);
  expect(timeline.errors).toBe(0);
});

test('AC-4: the combat-sandbox example writes contact sheets, a GIF, timeline.json and summary.md, and exits 0 with no console errors', async ({
  page,
  baseURL,
}, testInfo) => {
  test.skip(process.env['PLAY_EXAMPLES'] !== '1', 'set PLAY_EXAMPLES=1 to run the example scripts');
  test.setTimeout(300_000);
  const out = testInfo.outputPath('combat');
  const { deps: d, errors } = deps(page);
  const code = await main(
    [
      '--script',
      'scripts/play/examples/combat-exhaust.json',
      '--url',
      String(baseURL),
      '--out',
      out,
    ],
    d,
  );
  expect(errors).toEqual([]);
  expect(code).toBe(0);
  const files = readdirSync(out);
  expect(files.filter((file) => /^sheet-\d\d\.png$/.test(file)).length).toBeGreaterThan(0);
  expect(files).toEqual(expect.arrayContaining(['run.gif', 'timeline.json', 'summary.md']));
  const timeline = JSON.parse(readFileSync(join(out, 'timeline.json'), 'utf8')) as Timeline;
  expect(timeline.errors).toBe(0);
  expect(timeline.failure).toBeNull();
  // The run shows what it is for: stamina reached zero and the exhaustion cue played.
  expect(timeline.samples.some((sample) => sample.probes['stamina'] === 0)).toBe(true);
  expect(timeline.samples.flatMap((sample) => sample.cues)).toContain('sfx-combat-exhausted');
});
