import { expect, test, type Page } from '@playwright/test';
import { attachFrame, captureFrame, distinct } from './helpers/canvas';

// mw-e29.14 AC-3: ambient environment effects against the production build (Chromium).
// `?vfx=ambient` puts every ambient effect (dust, embers, fireflies, leaves, fog, drips) on a ring in
// the greybox testbed, spawned as ambient; the Sleeping Ox shows the scene-placed kind (dust in the
// window light, and since mw-e29.20 a faint light shaft over the west table) and the derived kind (embers over its burning hearth and lanterns). The page
// publishes the VFX stats on #app[data-vfx] and the scene's ambient counters on #app[data-ambient-vfx]
// (with `?vfx`). Long sim processes are the integration test's (tests/integration/ambient-vfx.test.ts).

// Driver performance notices from the GPU process are not our errors (see e2e/render-boot.spec.ts).
const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;
// A starved software-GL frame drops sim steps and says so; that is the runner, not the game.
const FRAME_LOOP_NOTICE = 'frame loop: ';

interface VfxStats {
  particles: number;
  reserved: number;
  ambient: number;
  cap: number;
  missing: number;
}

function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    if (DRIVER_PERF_NOTICE.test(msg.text()) || msg.text().startsWith(FRAME_LOOP_NOTICE)) return;
    problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

async function json<T>(page: Page, attribute: string): Promise<T | null> {
  const value = await page.locator('#app').getAttribute(attribute);
  return JSON.parse(value ?? 'null') as T | null;
}

// Software WebGL renders every pixel on the CPU, so a small viewport keeps frames fast under load.
test.use({ viewport: { width: 640, height: 360 } });

test('AC-3: every ambient effect renders in the testbed with no console errors', async ({
  page,
}, testInfo) => {
  const problems = collectProblems(page);
  await page.goto('/?scene=testbed&vfx=ambient');
  await expect(page.locator('#app')).toHaveAttribute('data-scene', 'testbed');
  await expect
    .poll(async () => (await json<VfxStats>(page, 'data-vfx'))?.particles ?? 0, {
      timeout: 30_000,
    })
    .toBeGreaterThan(10);
  const stats = await json<VfxStats>(page, 'data-vfx');
  expect(stats?.missing).toBe(0);
  expect(stats?.ambient).toBe(stats?.reserved);
  expect(stats?.ambient).toBeLessThanOrEqual((stats?.cap ?? 0) / 4);
  const frame = await captureFrame(page, { png: true });
  await attachFrame(testInfo, 'ambient-demo', frame);
  expect(distinct(frame)).toBeGreaterThan(8); // not blank
  expect(problems).toEqual([]);
});

test('the Sleeping Ox runs its dust and the embers of its fires with no console errors', async ({
  page,
}, testInfo) => {
  const problems = collectProblems(page);
  await page.goto('/?scene=sleeping-ox&vfx');
  await expect(page.locator('#app')).toHaveAttribute('data-scene', 'sleeping-ox');
  await expect
    .poll(async () => await json<{ running: number }>(page, 'data-ambient-vfx'), {
      timeout: 30_000,
    })
    .toEqual({ placements: 8, running: 8, embers: 4 });
  await expect
    .poll(async () => (await json<VfxStats>(page, 'data-vfx'))?.ambient ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(0);
  await attachFrame(testInfo, 'sleeping-ox', await captureFrame(page, { png: true }));
  expect(problems).toEqual([]);
});
