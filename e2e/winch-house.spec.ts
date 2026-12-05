import { expect, test, type Page } from '@playwright/test';
import {
  playerState,
  runConsole,
  stubPointerLock,
  takeControl,
  turnTo,
  type PlayerState,
} from './helpers/player';

// mw-e42.8: the winch house, the hub of the Deepworks (?scene=deepworks), against the production
// build (Chromium). Inside the front gate the player finds three closed promises: an unlit rest lamp
// in the window beside the gate, the cage shaft, and a door barred from its far side.
//
// The front gate is padlocked (the gate puzzle is another bead's), so the bot starts just inside it
// by teleport, and teleports again to the far side of the barred door: the way round is 158 m, and
// the frame loop runs five ticks a frame at most, so the spec never walks it. Each step asserts the
// player's action and its immediate effect. The sightlines from the lamp are measured against the
// scene's colliders in tests/integration/winch-house.test.ts (the page has no sightline probe), which
// also measures both walks on the navmesh; scripts/play/examples/winch-house.json plays it by hand.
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

/** Scene spawns: the lamp, its wake marker, the barred door, the cage gate, the front gate. */
const LAMP = { x: 97.5, z: 81.25 };
const WAKE = { x: 97.5, z: 83.5 };
const DOOR = { x: 100, z: 94 };
const CAGE = { x: 86, z: 88 };
const GATE = { x: 100, z: 80 };

const doors = async (page: Page) => (await data<Mechanisms>(page, 'mechanisms'))?.doors ?? {};
const door = async (page: Page) => (await doors(page))['winch-barred-door'];
const lamp = async (page: Page) => (await data<LightReadout>(page, 'lights'))?.spawns['winch-lamp'];

/** Teleports to `place` and waits until the player stands within `within` metres of `near`, then faces `face`. */
async function standAt(
  page: Page,
  place: string,
  near: { x: number; z: number },
  face: { x: number; z: number },
  within = 1,
): Promise<void> {
  await runConsole(page, `tp ${place}`);
  await expect
    .poll(
      async () => {
        const json = await page.locator('#app').getAttribute('data-player');
        const state = JSON.parse(json ?? '{}') as Partial<PlayerState>;
        if (state.position === undefined || state.grounded !== true) return Infinity;
        return Math.hypot(state.position.x - near.x, state.position.z - near.z);
      },
      { timeout: 30_000 },
    )
    .toBeLessThan(within);
  await expect
    .poll(async () => Math.abs((await turnTo(page, face)).error), { timeout: 30_000 })
    .toBeLessThan(0.1);
}

test('AC-1: inside the front gate the lamp lights, the barred door and the cage shaft are within 15 m of it, and the door is barred from the other side until its bar is lifted from the haulage way', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=deepworks&class=knight&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'deepworks', { timeout: 60_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 60_000 });
  await takeControl(page);
  const prompt = page.getByTestId('interact-prompt');

  // A fresh mine: the door is barred with its beam on the far (north) face, the cage gate is shut.
  expect(await door(page)).toEqual({ status: 'barred', openness: 0 });
  expect(await data<Record<string, string>>(page, 'door-bars')).toEqual({
    'winch-barred-door': 'north',
  });
  expect((await doors(page))['cage-gate']?.status).toBe('closed');
  expect((await lamp(page))?.rendered ?? 0).toBe(0);

  // Through the front gate (by teleport: it is padlocked), two steps inside, and to the lamp.
  await standAt(page, '100 0 82', { x: 100, z: 82 }, DOOR);
  const inside = await playerState(page);
  expect(Math.hypot(inside.position.x - GATE.x, inside.position.z - GATE.z)).toBeLessThan(3);
  await standAt(page, 'winch-lamp-wake', WAKE, LAMP);
  await expect(prompt).toContainText('Light the lamp', { timeout: 30_000 });
  await page.keyboard.press('KeyE');
  await expect(prompt).toContainText('Rest at the lamp', { timeout: 30_000 });
  await expect.poll(async () => (await lamp(page))?.rendered ?? 0).toBeGreaterThan(0);

  // AC-1: standing at the lamp, the barred door and the cage shaft are each within 15 m.
  const { position } = await playerState(page);
  expect(Math.hypot(position.x - LAMP.x, position.z - LAMP.z)).toBeLessThan(3);
  expect(Math.hypot(position.x - DOOR.x, position.z - DOOR.z)).toBeLessThanOrEqual(15);
  expect(Math.hypot(position.x - CAGE.x, position.z - CAGE.z)).toBeLessThanOrEqual(15);

  // From the lamp's side the door says so, and Interact leaves it shut.
  await standAt(page, '100 0 92.75', { x: 100, z: 92.75 }, DOOR);
  await expect(prompt).toContainText('Open door', { timeout: 30_000 });
  await expect(prompt).toContainText('Barred from the other side');
  await expect(prompt).toHaveAttribute('data-available', 'false');
  await page.keyboard.press('KeyE');
  expect(await door(page)).toEqual({ status: 'barred', openness: 0 });

  // From the haulage way behind it the bar lifts, the door opens, and the lit lamp is right there.
  await standAt(page, 'barred-door-far-side', { x: 100, z: 95.5 }, DOOR);
  await expect(prompt).toContainText('Lift bar', { timeout: 30_000 });
  await expect(prompt).toHaveAttribute('data-available', 'true');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await door(page))?.status, { timeout: 30_000 }).toBe('open');
  expect(await data<Record<string, string>>(page, 'door-bars')).toEqual({});
  const far = await playerState(page);
  expect(Math.hypot(far.position.x - LAMP.x, far.position.z - LAMP.z)).toBeLessThanOrEqual(15);
  expect((await lamp(page))?.rendered).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});
