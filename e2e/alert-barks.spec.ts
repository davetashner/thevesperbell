import { expect, test, type Page } from '@playwright/test';
import { stubPointerLock } from './helpers/player';

// mw-e09.13: barks in the production build (Chromium), ?scene=briar-glen-lane. The traveller starts
// at the town end of the Miners' Bridge, a few metres from the Bridge Watch's post; a guard notices
// them within a couple of seconds of sim time and says so. The page reports the barks the player
// heard on #app[data-barks], and the bark layer is in the HUD.
//
// One short test with no input and no long wait on sim time (the first bark comes ~2.5 sim seconds
// in). The floating line itself runs out on the wall clock, so on a slow runner it may be gone by
// the time it is looked for: the sticky `heard` count is what is asserted; the line's drawing is
// covered by unit tests (src/ui/bark-text.test.ts, src/game/creatures/barks.test.ts).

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

test('a Bridge Watch guard who notices the traveller barks, and the player hears it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = collectProblems(page);
  await stubPointerLock(page);
  await page.goto('/?scene=briar-glen-lane');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'briar-glen-lane', { timeout: 10_000 });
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

  expect(problems).toEqual([]);
});
