import { writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { attachFrame, captureFrame } from './helpers/canvas';
import {
  runConsole,
  stubPointerLock,
  takeControl,
  turnTo,
  type PlayerState,
} from './helpers/player';

// mw-e37.444: rendered lamp light respects walls, against the production build (Chromium). In the
// loop room (?scene=loop-room) the rest lamp stands in front of a grille in the lamp room's north
// wall; behind that wall runs the corridor to the barred door. Each drawn light is masked to where
// the sim's light field lets it reach, so from the corridor the lamp lights the floor behind the
// grille and none of the floor behind the solid wall. ?lightprobe=… publishes the sim level at the
// corridor's visible floor points with their screen positions; the test reads the rendered luma there
// with the lamp out and then lit.
test.use({ viewport: { width: 1024, height: 576 } });

const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;
const FRAME_LOOP_NOTICE = 'frame loop: ';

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

interface ProbeSample {
  at: { x: number; y: number; z: number };
  level: number;
  ndc: { x: number; y: number };
}

async function data<T>(page: Page, key: string): Promise<T | null> {
  const json = await page.locator('#app').getAttribute(`data-${key}`);
  return JSON.parse(json ?? 'null') as T | null;
}

const LAMP = { x: -3, y: 1.25, z: 3.5 };
/** The lamp's reach (the rest lamp prefab, src/sim/light/sources.ts). */
const REACH = 9;
const key = (s: ProbeSample) => `${String(s.at.x)},${String(s.at.z)}`;

const lampRendered = async (page: Page) =>
  (await data<{ spawns: Record<string, { rendered: number }> }>(page, 'lights'))?.spawns[
    'loop-lamp'
  ]?.rendered ?? 0;

/** Teleports to the east end of the corridor behind the lamp room, by its north wall, and looks west along that wall: the knight then stands clear of the floor behind the grille. */
async function lookDownCorridor(page: Page): Promise<void> {
  await runConsole(page, 'tp 5 0 8.3');
  await expect
    .poll(
      async () => {
        const at = (
          JSON.parse(
            (await page.locator('#app').getAttribute('data-player')) ?? '{}',
          ) as Partial<PlayerState>
        ).position;
        return at !== undefined && at.z > 5.5 && at.z < 9 && at.x > 3;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await turnTo(page, { x: -10, z: 8.6 });
}

/** The corridor's visible floor points, by where they are. */
async function probe(page: Page): Promise<Map<string, ProbeSample>> {
  await expect
    .poll(async () => ((await data<ProbeSample[]>(page, 'light-probe')) ?? []).length, {
      timeout: 30_000,
    })
    .toBeGreaterThan(10);
  const samples = (await data<ProbeSample[]>(page, 'light-probe')) ?? [];
  return new Map(samples.map((s) => [key(s), s]));
}

async function lumaAt(
  page: Page,
  samples: readonly ProbeSample[],
  name: string,
  info: Parameters<typeof attachFrame>[0],
) {
  const frame = await captureFrame(page, {
    afterMs: 300,
    png: true,
    points: samples.map((s) => s.ndc),
  });
  await attachFrame(info, name, frame);
  return frame.luma ?? [];
}

test('AC-1, AC-2: a lit lamp lights the corridor floor behind its grille and none of the floor behind the solid wall', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=loop-room&debug=1&lightprobe=-11,5,6,9');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'loop-room', { timeout: 30_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 30_000 });
  await takeControl(page);
  expect(await lampRendered(page)).toBe(0);

  // The lamp out: the corridor at the scene's ambient, every visible floor point read once.
  await lookDownCorridor(page);
  const dark = await probe(page);
  const darkPoints = [...dark.values()];
  const unlitLuma = await lumaAt(page, darkPoints, 'lamp-out', testInfo);
  const before = new Map(darkPoints.map((s, i) => [key(s), unlitLuma[i] ?? 0]));

  // Lit from where the knight stands (the console sets it burning), so the view does not move.
  // Hot as well as burning, or the fire rules put a cold wick out again (e2e/lighting.spec.ts).
  const lamp = String(await lampEntity(page));
  await runConsole(page, `prop ${lamp} temperature 600`);
  await runConsole(page, `prop ${lamp} burning true`);
  await expect.poll(() => lampRendered(page), { timeout: 30_000 }).toBeGreaterThan(0);
  const lit = await probe(page);

  // Points seen both times. Behind the wall: the sim level did not move, though the lamp is near
  // enough that unmasked light would show (sim curve ≥ 0.1). Behind the grille: the sim level rose.
  const both = [...lit.values()].filter((s) => dark.has(key(s)));
  const unmasked = (s: ProbeSample) => {
    const d = Math.hypot(s.at.x - LAMP.x, s.at.y - LAMP.y, s.at.z - LAMP.z);
    return 1.1 * Math.max(0, 1 - d / REACH) ** 2;
  };
  const rise = (s: ProbeSample) => s.level - (dark.get(key(s))?.level ?? 0);
  // Where the line from the flame crosses the wall line (z = 5): the grille's opening is x −4…−2,
  // solid wall (and the shut door) either side. The mask's cells are 0.28 m and filtered, so a
  // shadow's edge is soft; points within half a metre of an edge, and points in the narrow shadow of
  // one grille bar, are left out.
  const crossing = (s: ProbeSample) =>
    LAMP.x + ((s.at.x - LAMP.x) * (5 - LAMP.z)) / (s.at.z - LAMP.z);
  // Points the knight stands in front of read his colours, not the floor's: kept only where the unlit
  // frame shows floor (within 15 % of the median floor luma).
  const floorLuma = [...before.values()].sort((a, b) => a - b)[Math.floor(before.size / 2)] ?? 0;
  const floorSeen = (s: ProbeSample) =>
    Math.abs((before.get(key(s)) ?? 0) - floorLuma) <= 0.15 * floorLuma;
  const walled = both.filter((s) => {
    const x = crossing(s);
    return (
      (x < -4.5 || x > -1.5) && Math.abs(rise(s)) < 0.005 && unmasked(s) >= 0.1 && floorSeen(s)
    );
  });
  const opened = both.filter((s) => {
    const x = crossing(s);
    return x > -3.6 && x < -2.4 && rise(s) > 0.1 && floorSeen(s);
  });
  expect(walled.length).toBeGreaterThanOrEqual(3);
  expect(opened.length).toBeGreaterThanOrEqual(2);

  const points = [...walled, ...opened];
  const litLuma = await lumaAt(page, points, 'lamp-lit', testInfo);
  const was = points.map((s) => before.get(key(s)) ?? 0);
  const report = points.map((s, i) => ({
    at: s.at,
    rise: rise(s),
    unmasked: unmasked(s),
    before: was[i],
    after: litLuma[i],
  }));
  const body = JSON.stringify(report, null, 2);
  await writeFile(testInfo.outputPath('occlusion.json'), body);
  await testInfo.attach('occlusion', { body, contentType: 'application/json' });

  // AC-1: behind the solid wall the floor stays within 10 % of its unlit brightness.
  walled.forEach((_, i) => {
    const unlit = was[i] ?? 0;
    expect(Math.abs((litLuma[i] ?? 0) - unlit)).toBeLessThanOrEqual(Math.max(0.1 * unlit, 2));
  });
  // AC-2: behind the grille the lamp's light reaches the floor.
  opened.forEach((_, j) => {
    const i = walled.length + j;
    expect(litLuma[i] ?? 0).toBeGreaterThan((was[i] ?? 0) * 1.15);
  });
  expect(problems).toEqual([]);
});

async function lampEntity(page: Page): Promise<number> {
  const readout = await data<{ spawns: Record<string, { entity: number }> }>(page, 'lights');
  const entity = readout?.spawns['loop-lamp']?.entity;
  if (entity === undefined) throw new Error('no loop-lamp in the light readout');
  return entity;
}
