import { expect, test } from '@playwright/test';
import { runConsole, stubPointerLock, takeControl } from './helpers/player';

// mw-e33.9: the perception overlay on the stealth course (?scene=stealth-course&debug=1). Designers
// see what a guard sees and hears: its sight cone and alert label (AC-1), and a ring for each noise
// (AC-2). Short on purpose: only the immediate effect, no long waits for the sim.

const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;

test.use({ viewport: { width: 1280, height: 720 } });

interface Readout {
  on: boolean;
  agents: number;
  cones: number;
  labels: number;
  noises: number;
}

test('AC-1, AC-2: a guard shows its cone and alert state, a footstep shows a noise ring', async ({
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

  // Station 7 is the patrol yard: guards on their routes.
  await runConsole(page, 'tp station-7');
  await runConsole(page, 'ai.debug on');

  // AC-1: a guard's cone is drawn and its label names its alert state.
  await expect
    .poll(async () => JSON.parse((await app.getAttribute('data-ai-debug')) ?? '{}') as Readout, {
      timeout: 30_000,
    })
    .toMatchObject({ on: true });
  await expect
    .poll(
      async () => (JSON.parse((await app.getAttribute('data-ai-debug')) ?? '{}') as Readout).cones,
      {
        timeout: 30_000,
      },
    )
    .toBeGreaterThan(0);
  const label = page.locator('[data-testid="ai-debug-label"]:visible').first();
  await expect(label).toContainText(/unaware|suspicious|investigating|searching|alerted|combat/);

  // AC-2: walking makes footsteps; the overlay draws a ring for each while it lasts (1 s). The
  // page watches every frame, so a slow runner cannot miss it between polls.
  const rings = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const el = document.querySelector<HTMLElement>('#app');
        const send = (type: string): void => {
          window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyW', key: 'w' }));
        };
        const read = (): { noises: number } =>
          JSON.parse(el?.dataset['aiDebug'] ?? '{"noises":0}') as { noises: number };
        const tick = (): number =>
          (JSON.parse(el?.dataset['player'] ?? '{"tick":0}') as { tick: number }).tick;
        const start = tick();
        let max = 0;
        send('keydown');
        const watch = (): void => {
          max = Math.max(max, read().noises);
          if (max > 0 || tick() - start > 240) {
            send('keyup');
            resolve(max);
            return;
          }
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      }),
  );
  expect(rings).toBeGreaterThan(0);

  await runConsole(page, 'ai.debug off');
  await expect
    .poll(async () => (JSON.parse((await app.getAttribute('data-ai-debug')) ?? '{}') as Readout).on)
    .toBe(false);
  expect(problems).toEqual([]);
});
