import { expect, test, type Page } from '@playwright/test';
import {
  runConsole,
  stubPointerLock,
  takeControl,
  turnTo,
  type PlayerState,
} from './helpers/player';

// mw-e02.40: in tight spaces the camera does not sit in the knight's shoulder. The mechanism room's
// barred door (mw-e42.3) has a nook behind it, 2 m deep: standing in it facing the door, the wall
// behind holds the camera's boom well under 1 m. The camera then rises and slides over the shoulder,
// so the knight covers little of the view and the door's centre is in sight. The page measures that
// itself (?debug=1's window.mwPlayerScreen draws the knight alone from the view camera and counts
// its pixels); the test only teleports, turns and reads. No long sim waits: the camera places itself
// on the frame the player arrives.
test.use({ viewport: { width: 1024, height: 576 } });

/** The barred door's centre: its hinge line at z = 11, half its 2.2 m height up. */
const DOOR = { x: 0, y: 1.1, z: 11 };

interface PlayerScreen {
  coverage: number;
  hides: boolean;
}

interface OrbitCameraReadout {
  frames: number;
  clipped: number;
  boom: number;
  zoom: number;
}

async function orbitCamera(page: Page): Promise<OrbitCameraReadout | undefined> {
  const json = await page.locator('#app').getAttribute('data-orbit-camera');
  return (JSON.parse(json ?? 'null') as OrbitCameraReadout | null) ?? undefined;
}

async function playerScreen(page: Page): Promise<PlayerScreen> {
  return page.evaluate(
    (point) =>
      (window as unknown as { mwPlayerScreen: (p: typeof point) => PlayerScreen }).mwPlayerScreen(
        point,
      ),
    DOOR,
  );
}

test('AC-1, AC-2: facing the barred door from the nook, the knight covers under 15% of the view and the door centre is in sight', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  await stubPointerLock(page);
  await page.goto('/?scene=mechanism-room&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'mechanism-room', { timeout: 30_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 30_000 });
  await takeControl(page);

  // In the open room first: the knight is in view and small.
  await expect
    .poll(async () => (await orbitCamera(page))?.frames ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(0);
  const open = await playerScreen(page);
  expect(open.coverage).toBeGreaterThan(0);
  expect(open.coverage).toBeLessThan(0.15);

  // Into the nook behind the door, 1.25 m from it, facing it.
  await runConsole(page, 'tp bar-side');
  await expect
    .poll(
      async () => {
        const json = await app.getAttribute('data-player');
        return (JSON.parse(json ?? '{}') as Partial<PlayerState>).position?.z ?? 0;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(DOOR.z + 0.5);
  await turnTo(page, DOOR);
  // The wall behind holds the boom under 1 m (pulling in is instant, so this holds at once).
  await expect
    .poll(async () => (await orbitCamera(page))?.boom ?? 99, { timeout: 30_000 })
    .toBeLessThan(1);

  // AC-1: the knight covers under 15% of the view; AC-2: the door's centre is not behind it. Polled,
  // as the probe draws whatever pose the camera last took (the turn may still be settling).
  await expect
    .poll(async () => (await playerScreen(page)).coverage, { timeout: 30_000 })
    .toBeLessThan(0.15);
  const screen = await playerScreen(page);
  expect(screen.hides).toBe(false);
  // The knight is still in the picture.
  expect(screen.coverage).toBeGreaterThan(0);
  // And the camera never clipped into the nook's walls.
  expect((await orbitCamera(page))?.clipped).toBe(0);
  expect(problems).toEqual([]);
});
