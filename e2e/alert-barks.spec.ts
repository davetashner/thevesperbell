import { expect, test, type Page } from '@playwright/test';
import { stubPointerLock } from './helpers/player';

// mw-e09.13: barks in the production build (Chromium), ?scene=briar-glen-lane. The traveller starts
// at the town end of the Miners' Bridge, a few metres from the Bridge Watch's post. The Watch lets a
// traveller who goes openly be (mw-e09.25), so the traveller sneaks: crouched, where they stand
// (walking back from there crosses onto the bridge and swaps the area). A guard notices them and
// says so. The page reports the barks the player heard on #app[data-barks], and the bark layer is in
// the HUD.
//
// When the guard notices depends on the sim tick the crouch goes down on, not on how long the
// traveller has crouched: the day guards walk a beat of about ten sim seconds and face the
// traveller once a beat. Crouched by tick 110, the first bark comes at tick 189 (about 3 sim
// seconds in); crouched any later, not until tick 789 (the headless game world at dawn, minute 364,
// as the page starts, gives the same). CI draws a frame a second or slower with software GL and the
// frame loop runs at most five sim ticks a frame, so Playwright round trips before the key goes down
// (a locator click alone took 14 s there) would cost the early window and leave the spec waiting on
// 13 sim seconds. So one page evaluation, started as the page loads, waits for the scene, takes the
// lock with a click at the game's centre and holds crouch through the game's own window listeners,
// all on the page's frames, and reports the tick it went down on.
//
// The floating line itself runs out on the wall clock, so on a slow runner it may be gone by the
// time it is looked for: the sticky `heard` count is what is asserted; the line's drawing is covered
// by unit tests (src/ui/bark-text.test.ts, src/game/creatures/barks.test.ts).

// Driver performance notices from the GPU process are not our errors (see e2e/render-boot.spec.ts).
const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;
// A starved software-GL frame drops sim steps and says so; that is the runner, not the game.
const FRAME_LOOP_NOTICE = 'frame loop: ';
/**
 * The crouch goes down before this tick, a few frames' margin inside the guard's first look (it has
 * to be down by tick 110; see the header).
 */
const CROUCH_BY_TICK = 100;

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

test('a Bridge Watch guard who notices the traveller sneaking barks, and the player hears it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=briar-glen-lane');
  const crouchedAt = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const started = performance.now();
        const app = document.querySelector<HTMLElement>('#app');
        const tick = () =>
          (JSON.parse(app?.dataset['player'] ?? 'null') as { tick: number } | null)?.tick;
        const step = (): void => {
          if (performance.now() - started > 60_000) {
            reject(new Error('timed out: the scene, or the lock'));
            return;
          }
          const now = tick();
          if (app?.dataset['scene'] !== 'briar-glen-lane' || now === undefined) {
            requestAnimationFrame(step);
          } else if (document.pointerLockElement === null) {
            document
              .elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
              ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            requestAnimationFrame(step);
          } else {
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c' }));
            resolve(now);
          }
        };
        step();
      }),
  );
  expect(crouchedAt, 'the tick the crouch went down on').toBeLessThan(CROUCH_BY_TICK);
  const app = page.locator('#app');
  await expect(page.getByTestId('barks')).toBeAttached();

  await expect
    .poll(
      async () => {
        const json = await app.getAttribute('data-barks');
        return (JSON.parse(json ?? 'null') as { heard: number } | null)?.heard ?? 0;
      },
      { timeout: 90_000 },
    )
    .toBeGreaterThanOrEqual(1);
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', key: 'c' })),
  );

  expect(problems).toEqual([]);
});
