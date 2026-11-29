import { expect, test, type Page } from '@playwright/test';

// mw-e04.25: running out of stamina in the combat sandbox (?scene=combat-sandbox) is heard, against
// the production build (Chromium). A click starts the audio context; then the player mashes dodge until
// the stamina bar is empty, which makes the knight gasp and start panting on a loop (published on
// #app[data-audio] with every cue sent to the engine). Recovery and the loop stopping take seconds of
// sim time, so they are covered by the integration tests (src/game/combat/exhaustion-cues.test.ts),
// not here.

// Driver performance notices from the GPU process are not our errors (see e2e/render-boot.spec.ts).
const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;

interface AudioData {
  state: string;
  cues: string[];
}

async function audio(page: Page): Promise<AudioData | null> {
  const json = await page.locator('#app').getAttribute('data-audio');
  return JSON.parse(json ?? 'null') as AudioData | null;
}

async function stamina(page: Page): Promise<number | undefined> {
  const json = await page.locator('#app').getAttribute('data-player');
  return (JSON.parse(json ?? '{}') as { combat?: { stamina?: number } }).combat?.stamina;
}

test('emptying the stamina bar starts the panting loop on the knight, with no console errors', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    if (DRIVER_PERF_NOTICE.test(msg.text())) return;
    problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  // Headless Chromium refuses pointer lock; grant it as a browser does (see knight-combat.spec.ts).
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
  });
  await page.goto('/?scene=combat-sandbox');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'combat-sandbox', { timeout: 5_000 });
  await expect(app).toHaveAttribute('data-player', /"stamina":100/);
  await page.getByTestId('game-canvas').click();
  await expect.poll(async () => (await audio(page))?.state).toBe('running');

  // Mash dodge (R), as a tired player does, until the knight is out of breath. The press is sent on
  // every drawn frame, so the next dodge is always buffered and they chain back to back however fast
  // the runner draws (a fixed wall-clock rhythm lets regen keep up on a slow runner).
  const panting = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const started = performance.now();
        const press = () => {
          const app = document.querySelector<HTMLElement>('#app');
          if (app?.dataset['audio']?.includes('sfx-knight-breath-heavy-loop') === true) {
            resolve(true);
            return;
          }
          if (performance.now() - started > 45_000) {
            resolve(false);
            return;
          }
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR', key: 'r' }));
          requestAnimationFrame(press);
        };
        requestAnimationFrame(press);
      }),
  );
  expect(panting).toBe(true);
  expect(await stamina(page)).toBeLessThan(20);
  expect((await audio(page))?.cues).toContain('sfx-knight-stamina-exhausted');
  expect(problems).toEqual([]);
});
