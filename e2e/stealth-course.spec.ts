import { expect, test } from '@playwright/test';
import { runConsole, stubPointerLock, takeControl } from './helpers/player';

// mw-e09.15: the stealth grey-box course (?scene=stealth-course) boots clean and its eight stations
// are there: the debug console's `tp station-<n>` puts the player at each one. Which input each
// station tests, the guards' routes and the navmesh are covered by
// tests/integration/stealth-course.test.ts; this only checks the course in the browser.

const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;

test.use({ viewport: { width: 1280, height: 720 } });

test('AC-1: the course loads and all eight stations can be reached with no console errors', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    if (DRIVER_PERF_NOTICE.test(msg.text())) return;
    problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));

  await stubPointerLock(page);
  await page.goto('/?scene=stealth-course&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'stealth-course', { timeout: 30_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 30_000 });
  await takeControl(page);

  // Station n stands at x = 12 (n - 1) - 4.5.
  for (let n = 1; n <= 8; n++) {
    await runConsole(page, `tp station-${String(n)}`);
    await expect
      .poll(
        async () =>
          (
            JSON.parse((await app.getAttribute('data-player')) ?? '{}') as {
              position?: { x: number };
            }
          ).position?.x,
        { message: `station ${String(n)}`, timeout: 15_000 },
      )
      .toBeCloseTo(12 * (n - 1) - 4.5, 0);
  }
  expect(problems).toEqual([]);
});
