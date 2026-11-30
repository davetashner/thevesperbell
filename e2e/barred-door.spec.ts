import { expect, test, type Page } from '@playwright/test';
import {
  runConsole,
  stubPointerLock,
  takeControl,
  turnTo,
  type PlayerState,
} from './helpers/player';

// mw-e42.3: a door barred from one side, against the production build (Chromium). The mechanism
// room's corridor ends in a wooden door barred on its north face. From the corridor (south) the
// prompt reads "Open door", greyed, "Barred from the other side", and Interact does nothing. From
// the nook behind it (spawn `bar-side`, north) the prompt reads "Lift bar": Interact lifts the bar
// and the door opens. Back in the corridor it is then an ordinary door. The bot teleports between
// the two sides with the debug console (the only way round is through the door); the page publishes
// the doors on #app[data-mechanisms] and the beams of barred doors on #app[data-door-bars]
// (mw-e42.26), and the test only reads them and the prompt.
test.use({ viewport: { width: 1024, height: 576 } });

interface Mechanisms {
  doors: Record<string, { status: string; openness: number }>;
}

const DOOR = { x: 0, z: 11 };

async function barredDoor(page: Page): Promise<{ status: string; openness: number } | undefined> {
  const json = await page.locator('#app').getAttribute('data-mechanisms');
  return (JSON.parse(json ?? 'null') as Mechanisms | null)?.doors['barred-door'];
}

/** The beams on screen (mw-e42.26): the barred face of each door that shows one, by spawn id. */
async function beams(page: Page): Promise<Record<string, string> | null> {
  const json = await page.locator('#app').getAttribute('data-door-bars');
  return JSON.parse(json ?? 'null') as Record<string, string> | null;
}

/** Teleports to `place` and waits until the player is past `z` on the wanted side, then faces the door. */
async function standAt(page: Page, place: string, north: boolean): Promise<void> {
  await runConsole(page, `tp ${place}`);
  await expect
    .poll(
      async () => {
        const json = await page.locator('#app').getAttribute('data-player');
        const z = (JSON.parse(json ?? '{}') as Partial<PlayerState>).position?.z ?? 0;
        return north ? z > DOOR.z + 0.5 : z > 8 && z < DOOR.z - 0.5;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await turnTo(page, DOOR);
}

test('AC-1, AC-2: the door says it is barred from the corridor, and opens for good from the other side', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const problems: string[] = [];
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  await stubPointerLock(page);
  await page.goto('/?scene=mechanism-room&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'mechanism-room', { timeout: 30_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 30_000 });
  expect(await barredDoor(page)).toEqual({ status: 'barred', openness: 0 });
  // mw-e42.26 AC-1: its beam is drawn on the barred face, and no other door has one.
  expect(await beams(page)).toEqual({ 'barred-door': 'north' });
  await takeControl(page);
  const prompt = page.getByTestId('interact-prompt');

  // South of it, in the corridor: it says so and does not open.
  await standAt(page, '0 0 9.6', false);
  await expect(prompt).toContainText('Open door', { timeout: 30_000 });
  await expect(prompt).toContainText('Barred from the other side');
  await expect(prompt).toHaveAttribute('data-available', 'false');
  await page.keyboard.press('KeyE');
  expect(await beams(page)).toEqual({ 'barred-door': 'north' });

  // North of it, in the nook: the bar lifts and the door opens.
  await standAt(page, 'bar-side', true);
  expect(await barredDoor(page)).toEqual({ status: 'barred', openness: 0 });
  await expect(prompt).toContainText('Lift bar', { timeout: 30_000 });
  await expect(prompt).toHaveAttribute('data-available', 'true');
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await barredDoor(page))?.status, { timeout: 30_000 })
    .toMatch(/^(opening|open)$/);
  // mw-e42.26 AC-1: the beam went with the bar.
  expect(await beams(page)).toEqual({});
  await expect.poll(async () => (await barredDoor(page))?.status, { timeout: 30_000 }).toBe('open');

  // Back in the corridor it is an ordinary door: no bar, and its prompt is usable from this side.
  await standAt(page, '0 0 9.2', false);
  await expect(prompt).toContainText('Close door', { timeout: 30_000 });
  await expect(prompt).toHaveAttribute('data-available', 'true');
  expect(problems).toEqual([]);
});
