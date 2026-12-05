import { expect, test, type Page } from '@playwright/test';
import {
  playerState,
  runConsole,
  stubPointerLock,
  takeControl,
  turnTo,
  type PlayerState,
} from './helpers/player';
import { PAD } from './helpers/menu-focus';
import { installVirtualPad } from './helpers/ui';

// mw-e42.7: the loop room (?scene=loop-room), against the production build (Chromium). A rest lamp, a
// door beside it barred from its far side, and a long way round to that far side: the three Deepworks
// mechanisms (barred doors mw-e42.3, rest lamps mw-e42.4, waking at the lamp mw-e42.5) in one scene.
//
// The way round is about 170 m, half a minute at a run. The frame loop runs five ticks a frame at
// most, so the specs never walk it: the bot teleports with the debug console to the spawn behind the
// door (`door-far-side`) and to a point over the cut, and asserts each action and its immediate
// effect. The walk is measured on the navmesh in tests/integration/loop-room.test.ts (AC-3) and
// played end to end by scripts/play/examples/loop-room.json.
test.use({ viewport: { width: 1024, height: 576 } });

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

interface Mechanisms {
  doors: Record<string, { status: string; openness: number }>;
}
interface LightReadout {
  spawns: Record<string, { sim: number; rendered: number }>;
}
interface Respawned {
  mode: string;
  rule: string | null;
}

/** The lamp (spawn `loop-lamp`), the door beside it (`loop-door`) and the lamp's wake marker. */
const LAMP = { x: -3, z: 3.5 };
const DOOR = { x: 0, z: 5 };
const WAKE = { x: -1.5, z: 1.5 };

const door = async (page: Page) => (await data<Mechanisms>(page, 'mechanisms'))?.doors['loop-door'];
const lamp = async (page: Page) => (await data<LightReadout>(page, 'lights'))?.spawns['loop-lamp'];

/** Teleports to `place` and waits until the player is on the wanted side of the door, then faces `face`. */
async function standAt(
  page: Page,
  place: string,
  north: boolean,
  face: { x: number; z: number },
): Promise<void> {
  await runConsole(page, `tp ${place}`);
  await expect
    .poll(
      async () => {
        const json = await page.locator('#app').getAttribute('data-player');
        const at = (JSON.parse(json ?? '{}') as Partial<PlayerState>).position;
        if (at === undefined || Math.abs(at.x) > 4.5) return false;
        return north ? at.z > DOOR.z + 0.5 && at.z < 9 : at.z > 0 && at.z < DOOR.z - 0.5;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await turnTo(page, face);
}

async function open(page: Page): Promise<void> {
  await stubPointerLock(page);
  await page.goto('/?scene=loop-room&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'loop-room', { timeout: 30_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 30_000 });
  await takeControl(page);
}

/** Lights the lamp from beside it; the prompt then offers the rest. */
async function lightLamp(page: Page): Promise<void> {
  const prompt = page.getByTestId('interact-prompt');
  await standAt(page, '-2.25 0 2', false, LAMP);
  await expect(prompt).toContainText('Light the lamp', { timeout: 30_000 });
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('Rest at the lamp', { timeout: 30_000 });
  await expect.poll(async () => (await lamp(page))?.rendered ?? 0).toBeGreaterThan(0);
}

/** Lifts the bar from the passage behind the door and waits for the door to stand open. */
async function liftBar(page: Page): Promise<void> {
  const prompt = page.getByTestId('interact-prompt');
  await standAt(page, 'door-far-side', true, DOOR);
  await expect(prompt).toContainText('Lift bar', { timeout: 30_000 });
  await expect(prompt).toHaveAttribute('data-available', 'true');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await door(page))?.status, { timeout: 30_000 }).toBe('open');
}

test('AC-1, AC-2: the door says it is barred from the lamp’s side, opens from the far side within 10 m of the lamp, and is still open after a save and reload', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const problems = collectProblems(page);
  await open(page);
  const app = page.locator('#app');
  const prompt = page.getByTestId('interact-prompt');
  expect(await door(page)).toEqual({ status: 'barred', openness: 0 });
  // Its beam is on the far face, out of sight from the lamp.
  expect(await data<Record<string, string>>(page, 'door-bars')).toEqual({ 'loop-door': 'north' });
  await lightLamp(page);

  // AC-1: from the lamp's side it says so, and Interact leaves it shut.
  await standAt(page, '0 0 3.7', false, DOOR);
  await expect(prompt).toContainText('Open door', { timeout: 30_000 });
  await expect(prompt).toContainText('Barred from the other side');
  await expect(prompt).toHaveAttribute('data-available', 'false');
  await page.keyboard.press('KeyE');
  expect(await door(page)).toEqual({ status: 'barred', openness: 0 });

  // AC-2: from the passage behind it (the end of the way round) the bar lifts and the door opens,
  // and the lamp is right there.
  await liftBar(page);
  expect(await data<Record<string, string>>(page, 'door-bars')).toEqual({});
  const { position } = await playerState(page);
  expect(Math.hypot(position.x - LAMP.x, position.z - LAMP.z)).toBeLessThan(10);
  expect((await lamp(page))?.rendered).toBeGreaterThan(0);

  // Saved, and loaded through the front door: the door is still open and the lamp still burns.
  await runConsole(page, 'save manual-1');
  await expect(app).toHaveAttribute('data-saved-game', /"slot":"manual-1"/, { timeout: 15_000 });
  await page.goto('/');
  const title = page.locator('[data-screen="title"]');
  await expect(title).toBeVisible({ timeout: 30_000 });
  await expect(title.getByRole('button', { name: 'Continue' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app).toHaveAttribute('data-loaded-save', /"slot":"manual-1"/, { timeout: 30_000 });
  await expect(app).toHaveAttribute('data-scene', 'loop-room', { timeout: 30_000 });
  await expect.poll(async () => (await door(page))?.status, { timeout: 30_000 }).toBe('open');
  expect(await data<Record<string, string>>(page, 'door-bars')).toEqual({});
  await expect.poll(async () => (await lamp(page))?.rendered ?? 0).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test('AC-4: after lighting the lamp and opening the door, a fall into the cut wakes the player at the lamp with the door still open', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const problems = collectProblems(page);
  await open(page);
  const app = page.locator('#app');
  await lightLamp(page);
  await liftBar(page);
  // A mark on the page: it is still there after the wake only if the page never reloaded.
  await page.evaluate(() => {
    (window as unknown as { wakeMark?: number }).wakeMark = 1;
  });

  // Out in the corridor, a step off the crossing: the cut is 16 m deep and the fall kills.
  await runConsole(page, 'tp 30 0.5 55');
  await expect(app).toHaveAttribute(
    'data-player-death',
    /"rule":"loop-room-lamp","mode":"wake-at-lamp"/,
    { timeout: 60_000 },
  );
  const wake = page.locator('[data-screen="death"] button', { hasText: 'Wake' });
  await expect(wake).toBeFocused({ timeout: 60_000 });
  await wake.dispatchEvent('click');

  await expect
    .poll(() => data<Respawned>(page, 'respawned'), { timeout: 60_000 })
    .toMatchObject({ mode: 'wake-at-lamp', rule: 'loop-room-lamp' });
  await expect(page.getByTestId('wake-line')).toContainText('You wake beside the lamp');
  // Beside the lamp, on its wake marker, not at the bottom of the cut. Polled: the readout can
  // still hold the old scene's last frame for a moment after the swap.
  await expect
    .poll(
      async () => {
        const { position, grounded } = await playerState(page);
        return grounded ? Math.hypot(position.x - WAKE.x, position.z - WAKE.z) : Infinity;
      },
      { timeout: 30_000 },
    )
    .toBeLessThan(0.5);
  expect(Math.hypot(WAKE.x - LAMP.x, WAKE.z - LAMP.z)).toBeLessThan(3);
  // The world as it was left: the door open with no bar, the lamp burning, the same page.
  expect((await door(page))?.status).toBe('open');
  expect(await data<Record<string, string>>(page, 'door-bars')).toEqual({});
  await expect.poll(async () => (await lamp(page))?.rendered ?? 0).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { wakeMark?: number }).wakeMark)).toBe(1);
  expect(problems).toEqual([]);
});

/** Steps off the crossing into the cut and waits for the death screen to focus Wake. */
async function fallToWake(page: Page) {
  await runConsole(page, 'tp 30 0.5 55');
  await expect(page.locator('#app')).toHaveAttribute(
    'data-player-death',
    /"rule":"loop-room-lamp","mode":"wake-at-lamp"/,
    { timeout: 60_000 },
  );
  const wake = page.locator('[data-screen="death"] button', { hasText: 'Wake' });
  await expect(wake).toBeFocused({ timeout: 60_000 });
  // The death screen frees the pointer.
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
}

/** Waits until the player stands on the lamp's wake marker after the swap, and returns where. */
async function wokeAtLamp(page: Page): Promise<{ x: number; z: number }> {
  await expect
    .poll(() => data<Respawned>(page, 'respawned'), { timeout: 60_000 })
    .toMatchObject({ mode: 'wake-at-lamp', rule: 'loop-room-lamp' });
  await expect
    .poll(
      async () => {
        const { position, grounded } = await playerState(page);
        return grounded ? Math.hypot(position.x - WAKE.x, position.z - WAKE.z) : Infinity;
      },
      { timeout: 30_000 },
    )
    .toBeLessThan(0.5);
  const { position } = await playerState(page);
  return { x: position.x, z: position.z };
}

/** Polls until the player has moved more than half a metre from `from`. */
async function movesFrom(page: Page, from: { x: number; z: number }): Promise<void> {
  await expect
    .poll(
      async () => {
        const { position } = await playerState(page);
        return Math.hypot(position.x - from.x, position.z - from.z);
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0.5);
}

// mw-e42.30: Wake hands control back. The press asks for the pointer lock (the one gesture that can
// retake it without a click on the canvas), and the lock outlives the in-place swap, so the keys play
// at once. The swap itself is asynchronous; the lock is asked for inside the press, before it.
test('mw-e42.30 AC-1: after Wake (Enter) the player walks on a movement key without a click', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const problems = collectProblems(page);
  await open(page);
  await lightLamp(page);
  await fallToWake(page);
  await page.keyboard.press('Enter');
  const at = await wokeAtLamp(page);
  // No click since the death screen: the lock came back with the Wake press.
  expect(await page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  await page.keyboard.down('KeyW');
  await movesFrom(page, at);
  await page.keyboard.up('KeyW');
  expect(problems).toEqual([]);
});

// A pad press is no user gesture: the browser refuses the lock then. The spec makes the stub refuse
// too, from the death screen on, and the stick still moves the player.
test('mw-e42.30 AC-2: after Wake on the pad (A) the stick moves the player, with no pointer lock', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const problems = collectProblems(page);
  await installVirtualPad(page);
  await open(page);
  await lightLamp(page);
  await fallToWake(page);
  await page.evaluate(() => {
    Element.prototype.requestPointerLock = () =>
      Promise.reject(new DOMException('no user gesture', 'NotAllowedError'));
  });
  // A held until the death screen goes: the wake swaps the scene, which ends the old session's
  // animation frames, so a one-frame tap (tapPad) would never hear its release frame.
  const setA = (value: number) =>
    page.evaluate(
      ([button, v]) => {
        (window as unknown as { __pad: { buttons: number[] } }).__pad.buttons[button] = v;
      },
      [PAD.a, value] as const,
    );
  await setA(1);
  await expect(page.locator('[data-screen="death"]')).toHaveCount(0, { timeout: 60_000 });
  await setA(0);
  const at = await wokeAtLamp(page);
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await page.evaluate(() => {
    (window as unknown as { __pad: { axes: number[] } }).__pad.axes = [0, -1, 0, 0];
  });
  await movesFrom(page, at);
  await page.evaluate(() => {
    (window as unknown as { __pad: { axes: number[] } }).__pad.axes = [0, 0, 0, 0];
  });
  expect(problems).toEqual([]);
});
