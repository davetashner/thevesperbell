import { expect, test, type Page } from '@playwright/test';
import { playerState, runConsole, stubPointerLock, takeControl, turnTo } from './helpers/player';

// mw-e27.13: resting at the greybox rest room's unlit campfire (?scene=rest-room) against the production build (Chromium).
// The player lights it with Interact (the `light` verb is heat on its fuel, so the fire rules burn it),
// opens the rest menu with Interact again (the verb is greyed "The fire is out" until it burns), and
// rests 8 hours: the HUD clock moves on 8 h, health is full, the game writes its `rest` autosave, and
// nothing logs an error. The long rests (interrupts, dawn and dusk, vetoes) are in the sim's tests;
// the frame loop runs five ticks a frame at most, so the spec asserts the action and its immediate
// effect and never waits out sim time.
//
// Built for a slow runner like e2e/sleeping-ox.spec.ts: every Playwright round trip costs seconds, so
// the spec starts beside the fire with a teleport and keeps its action count low.

// Driver performance notices from the GPU process are not our errors (see e2e/render-boot.spec.ts).
const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;
// A starved software-GL frame drops sim steps and says so; that is the runner, not the game.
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

async function data<T>(page: Page, key: string): Promise<T | null> {
  const json = await page.locator('#app').getAttribute(`data-${key}`);
  return JSON.parse(json ?? 'null') as T | null;
}

interface Clock {
  day: number;
  minute: number;
  text: string;
}

test('AC-7: the player lights the campfire and rests 8 h: the clock reads +8 h, health is full, no errors', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=rest-room&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'rest-room', { timeout: 10_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 10_000 });
  await takeControl(page);

  // South of the campfire (0, 1), facing it. It starts unlit: the prompt offers to light it, and the
  // game clock reads its start, day 1 06:00.
  await runConsole(page, 'tp 0 0 -0.5');
  await turnTo(page, { x: 0, z: 1 });
  await expect(page.getByTestId('interact-prompt')).toContainText('Light the campfire');
  const start = await data<Clock>(page, 'clock');
  expect(start).toMatchObject({ day: 1, minute: 360 });
  await expect(page.getByTestId('clock-hud')).toHaveText(start?.text ?? '');

  // Lighting it is heat on its fuel; once it burns the prompt offers rest.
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('interact-prompt')).toContainText('Rest by the fire');
  await page.keyboard.press('KeyE');
  await expect(app).toHaveAttribute('data-rest-ui', /"open":true.*"kind":"campfire"/);
  await expect(page.locator('[data-screen="rest"] [data-action^="rest:"]')).toHaveCount(4);

  // Rest 8 hours. Frame-paced click checks never settle at a frame a second: dispatch the click.
  await page.locator('[data-screen="rest"] [data-action="rest:hours-8"]').dispatchEvent('click');
  await expect(app).toHaveAttribute('data-rest-ui', /"open":false.*"ok":true,"hours":8/);
  await expect(app).toHaveAttribute('data-rest', /"kind":"campfire".*"point":"rest-campfire"/);
  const woke = await data<Clock>(page, 'clock');
  // The rest moved the clock 8 h; a slow runner can let a minute or two of ordinary play pass
  // before this read (CI read 841 once), so the minute is 8 h on, plus at most a few.
  expect(woke?.day).toBe(1);
  expect(woke?.minute).toBeGreaterThanOrEqual(360 + 8 * 60);
  expect(woke?.minute).toBeLessThanOrEqual(360 + 8 * 60 + 5);
  await expect(page.getByTestId('clock-hud')).toHaveText(woke?.text ?? '');
  // Health is full.
  const health = page.locator('[role="meter"][aria-label="Health"]');
  await expect(health).toHaveAttribute(
    'aria-valuenow',
    (await health.getAttribute('aria-valuemax')) ?? '',
  );
  // One `rest` autosave, written once it is safe.
  await expect
    .poll(() => data<{ type: string; kind: string }>(page, 'autosave'), { timeout: 30_000 })
    .toMatchObject({ type: 'saved', kind: 'rest' });
  expect(problems).toEqual([]);
});

interface LightReadout {
  tick: number;
  spawns: Record<string, { sim: number; rendered: number }>;
}

// mw-e42.4: the rest room's lamp. It starts dark (no rendered light for it in #app[data-lights], the
// lighting readout), Interact lights it (the same heat on its fuel as the campfire), its light comes on
// in sim and render, and resting at it goes through. Its lit fact, the current lamp and the save
// round trip are in tests/integration/rest.test.ts.
test('AC-5: the player lights the rest lamp and rests: its light is on in the lighting readout, no errors', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=rest-room&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'rest-room', { timeout: 10_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 10_000 });
  await takeControl(page);
  const lamp = async () => (await data<LightReadout>(page, 'lights'))?.spawns['rest-lamp'];

  // South of the lamp (3, 1.25, 1), facing it: unlit, so no light is drawn for it.
  await runConsole(page, 'tp 3 0 -0.5');
  await turnTo(page, { x: 3, z: 1 });
  await expect(page.getByTestId('interact-prompt')).toContainText('Light the lamp');
  expect((await lamp())?.rendered).toBe(0);

  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('interact-prompt')).toContainText('Rest at the lamp');
  await expect.poll(async () => (await lamp())?.rendered ?? 0).toBeGreaterThan(0);
  expect((await lamp())?.sim).toBeGreaterThan(0);

  await page.keyboard.press('KeyE');
  await expect(app).toHaveAttribute('data-rest-ui', /"open":true.*"kind":"lamp"/);
  await page.locator('[data-screen="rest"] [data-action="rest:hours-1"]').dispatchEvent('click');
  await expect(app).toHaveAttribute('data-rest-ui', /"open":false.*"ok":true,"hours":1/);
  await expect(app).toHaveAttribute('data-rest', /"kind":"lamp".*"point":"rest-lamp"/);
  // Still burning after the rest.
  expect((await lamp())?.rendered).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

interface Respawned {
  mode: string;
  rule: string | null;
  slot: string | null;
  text?: string;
}

// mw-e42.5: waking at the lit lamp after a death. With the lamp lit, a death in the room (a 20 m
// fall, the environment's hazard) is answered by the room's wake rule: the death screen offers Wake
// first under the wake line, and Wake swaps the scene in place. The player stands beside the lamp at
// full health with the line on the HUD, the lamp still burns, the page never reloaded, and one
// autosave follows. What is kept (doors, chests, the dead, facts) and the counters are in
// src/game/transit/transit.integration.test.ts and src/sim/respawn/wake.test.ts. The fall and the
// death beat are about 170 sim ticks together.
test('mw-e42.5 AC-6: with the lamp lit, a death to a hazard wakes the player within 2 m of the lamp, the HUD shows the wake, no errors', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=rest-room&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'rest-room', { timeout: 10_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 10_000 });
  await takeControl(page);
  const lamp = async () => (await data<LightReadout>(page, 'lights'))?.spawns['rest-lamp'];

  await runConsole(page, 'tp 3 0 -0.5');
  await turnTo(page, { x: 3, z: 1 });
  await expect(page.getByTestId('interact-prompt')).toContainText('Light the lamp');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('interact-prompt')).toContainText('Rest at the lamp');
  // A mark on the page: it is still there after the wake only if the page never reloaded.
  await page.evaluate(() => {
    (window as unknown as { wakeMark?: number }).wakeMark = 1;
  });

  // Across the room and 20 m up: the fall kills (lethal from 14 m).
  await runConsole(page, 'tp -1 20 -3');
  await expect(app).toHaveAttribute(
    'data-player-death',
    /"rule":"rest-room-lamp","mode":"wake-at-lamp"/,
    { timeout: 60_000 },
  );
  await expect(page.getByTestId('death-wake-text')).toContainText('hoofprints in the dust', {
    timeout: 60_000,
  });
  const wake = page.locator('[data-screen="death"] button', { hasText: 'Wake' });
  await expect(wake).toBeFocused();
  await wake.dispatchEvent('click');

  await expect
    .poll(() => data<Respawned>(page, 'respawned'), { timeout: 60_000 })
    .toMatchObject({ mode: 'wake-at-lamp', rule: 'rest-room-lamp', slot: null });
  await expect(page.getByTestId('wake-line')).toContainText('You wake beside the lamp');
  await expect(page.locator('[data-screen="death"]')).toHaveCount(0);
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 30_000 });
  // Beside the lamp (3, 1), not across the room where the fall ended.
  const { position } = await playerState(page);
  expect(Math.hypot(position.x - 3, position.z - 1)).toBeLessThan(2);
  const health = page.locator('[role="meter"][aria-label="Health"]');
  await expect(health).toHaveAttribute(
    'aria-valuenow',
    (await health.getAttribute('aria-valuemax')) ?? '',
  );
  // The world as it was left: the lamp still burns, and the page is the same page.
  await expect.poll(async () => (await lamp())?.rendered ?? 0).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { wakeMark?: number }).wakeMark)).toBe(1);
  // One autosave after waking.
  await expect
    .poll(() => data<{ type: string; kind: string }>(page, 'autosave'), { timeout: 30_000 })
    .toMatchObject({ type: 'saved', kind: 'area-transition' });
  expect(problems).toEqual([]);
});
