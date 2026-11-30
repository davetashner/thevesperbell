import { expect, test, type Page } from '@playwright/test';
import { holdKey, turnTo } from './helpers/player';

// mw-e42.6 AC-7: the grey-box lift room against the production build (Chromium). The knight starts on
// the upper landing with the cage at its edge. The bot steps on, turns to the winch post and works it
// with Interact (E), rides down, steps off, sends the cage away with the send button, calls it back
// with the landing's call button, rides up and steps off onto the upper landing. The page publishes
// the lift on #app[data-mechanisms] and the player on #app[data-player]; the test only reads them.
// The same ride, tick by tick, is tests/integration/lift-room.test.ts.

// Driver performance notices from the GPU process are not our errors (see e2e/render-boot.spec.ts).
const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;

/** The winch post on the cage, the buttons on the bottom landing and the landings, x and z metres. */
const WINCH = { x: -0.85, z: 0 };
const SEND_UP = { x: -1.5, z: 3.75 };
const CALL_BOTTOM = { x: -1.5, z: 1.5 };
const SOUTH = { x: 0, z: 6 };
const NORTH = { x: 0, z: -6 };

interface Mechanisms {
  lifts: Record<string, { stop: string | null; target: string; height: number }>;
}

interface PlayerData {
  position: { x: number; y: number; z: number };
  grounded: boolean;
}

function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    if (DRIVER_PERF_NOTICE.test(msg.text())) return;
    problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

async function data<T>(page: Page, key: string): Promise<T> {
  const json = await page.locator('#app').getAttribute(`data-${key}`);
  return JSON.parse(json ?? 'null') as T;
}

const W = { code: 'KeyW', key: 'w' };

/** Loads the room, grants pointer lock as a browser does, and waits for the cage at the top. */
async function play(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const lock: { element: Element | null } = { element: null };
    const change = () => document.dispatchEvent(new Event('pointerlockchange'));
    Object.defineProperty(Document.prototype, 'pointerLockElement', {
      configurable: true,
      get: () => lock.element,
    });
    Element.prototype.requestPointerLock = function requestPointerLock(this: Element) {
      lock.element = this;
      change();
      return Promise.resolve();
    };
    Document.prototype.exitPointerLock = function exitPointerLock() {
      lock.element = null;
      change();
    };
  });
  await page.goto('/?scene=lift-room');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'lift-room', { timeout: 5_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/);
  await expect(app).toHaveAttribute('data-mechanisms', /"cage":\{"stop":"top"/);
}

/** Waits for the cage to come to rest at `stop`. */
async function cageAt(page: Page, stop: string, height: number): Promise<void> {
  await expect
    .poll(async () => (await data<Mechanisms>(page, 'mechanisms')).lifts['cage'], {
      timeout: 20_000,
    })
    .toEqual({ stop, target: stop, height });
}

/** Presses Interact on what the prompt names. */
async function use(page: Page, label: string): Promise<void> {
  await expect(page.getByTestId('interact-prompt')).toContainText(label, { timeout: 5_000 });
  await page.keyboard.press('KeyE');
}

test('AC-7: the bot rides the cage down, sends it away, calls it back and rides up to the upper landing', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = collectProblems(page);
  await play(page);
  await page.getByTestId('game-canvas').click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  // Onto the cage (the knight starts facing it), turn to the winch post and work it.
  const aboard = await holdKey(page, W, 20, 10);
  expect(Math.abs(aboard.position.z)).toBeLessThan(0.8);
  await turnTo(page, WINCH);
  await use(page, 'Work the winch');
  // The middle landing is closed: the cage goes straight to the bottom, carrying the knight.
  await cageAt(page, 'bottom', 0);
  const down = (await data<PlayerData>(page, 'player')).position;
  expect(down.y).toBeLessThan(0.1);
  expect(Math.abs(down.z)).toBeLessThan(0.8);
  // Off to the south, and send the cage away.
  await turnTo(page, SOUTH);
  const off = await holdKey(page, W, 32, 10);
  expect(off.position.z).toBeGreaterThan(1.5);
  await turnTo(page, SEND_UP);
  await use(page, 'Press button');
  await cageAt(page, 'top', 4);
  expect((await data<PlayerData>(page, 'player')).position.y).toBeLessThan(0.1);
  // The knight is at the bottom and the cage is not: the landing's call button brings it.
  await turnTo(page, CALL_BOTTOM);
  await use(page, 'Press button');
  await cageAt(page, 'bottom', 0);
  // Back on, work the winch, and ride up.
  await turnTo(page, { x: 0, z: 0 });
  const back = await holdKey(page, W, 28, 10);
  expect(Math.abs(back.position.z)).toBeLessThan(0.8);
  await turnTo(page, WINCH);
  await use(page, 'Work the winch');
  await cageAt(page, 'top', 4);
  // And off onto the upper landing.
  await turnTo(page, NORTH);
  const landed = await holdKey(page, W, 26, 10);
  expect(landed.position.z).toBeLessThan(-1.2);
  expect(landed.position.y).toBeGreaterThan(3.9);
  expect(landed.grounded).toBe(true);
  expect(problems).toEqual([]);
});
