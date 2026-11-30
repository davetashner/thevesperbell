import { expect, test, type Page } from '@playwright/test';
import { runConsole, stubPointerLock } from './helpers/player';

// mw-e01.22: the first frame of a scene shows the player as the knight, not the grey-box stand-in,
// on a fresh load and after an in-place area swap. The knight model used to load after the scene was
// presented (#app[data-scene] set, frame loop running), so the boxes showed until it arrived. An init
// script records, the moment each scene is announced (the frame loop starts after that, so before the
// scene's first frame is drawn), which body the page built (#app[data-player-model]); the body is
// built once, with its model, so what it is then is what every frame shows. The crossing is
// valley-01's north gate, as in transitions.spec.ts.

interface Announced {
  scene: string;
  model: string | null;
}

async function recordAnnouncements(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: Announced[] = [];
    (window as unknown as Record<string, unknown>)['__announced'] = seen;
    let last: string | undefined;
    new MutationObserver(() => {
      const app = document.querySelector<HTMLElement>('#app');
      const scene = app?.dataset['scene'];
      if (scene === undefined || scene === last) {
        if (scene === undefined) last = undefined;
        return;
      }
      last = scene;
      seen.push({ scene, model: app?.dataset['playerModel'] ?? null });
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-scene'] });
  });
}

async function announced(page: Page): Promise<Announced[]> {
  return page.evaluate(
    () => (window as unknown as Record<string, unknown>)['__announced'] as Announced[],
  );
}

test('AC-2: the knight, not a stand-in, is in place when a scene is shown, on load and after an area swap', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await stubPointerLock(page);
  await recordAnnouncements(page);
  // The model is loaded once per page and kept across swaps, so a crossing does not wait on it again.
  let knightFetches = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/model-char-knight-01.glb')) knightFetches += 1;
  });
  await page.goto('/?scene=valley-01&debug=1');
  const app = page.locator('#app');
  await expect(app).toHaveAttribute('data-scene', 'valley-01', { timeout: 60_000 });
  await expect(app).toHaveAttribute('data-player', /"grounded":true/, { timeout: 60_000 });
  // Fresh load: the body built before the scene was announced is the knight.
  expect(await announced(page)).toEqual([{ scene: 'valley-01', model: 'knight' }]);

  // Two metres inside the north gate (x 4.5…7.5, z 51.5…53.5): the page swaps in place.
  await runConsole(page, 'tp 6 0 52.5').catch((error: unknown) => {
    if (!/Execution context was destroyed|navigation|closed/i.test(String(error))) throw error;
  });
  await page.waitForURL(/scene=valley-02(&|$)/, { timeout: 90_000 });
  await expect(app).toHaveAttribute('data-scene', 'valley-02', { timeout: 60_000 });
  // Area swap: the new session built the knight before announcing its scene, too.
  expect(await announced(page)).toEqual([
    { scene: 'valley-01', model: 'knight' },
    { scene: 'valley-02', model: 'knight' },
  ]);
  expect(knightFetches).toBe(1);
});
