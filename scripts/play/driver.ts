// The play harness's hold on the game page (mw-e33.18): opens a scene in the production build with
// the harness clock installed (page-clock.ts), and turns the runner's requests into real key and
// mouse input and reads of what the page publishes. Pointer lock, taking control and debug-console
// lines are the e2e suite's own helpers. Everything evaluated in the page is passed as source text,
// so this file is plain Node code and is unit tested against a stand-in page.
import type { Page } from '@playwright/test';
import { runConsole, stubPointerLock, takeControl } from '../../e2e/helpers/player.ts';
import { installPlayPage, type PageEvent, type PlayPageConfig } from './page-clock.ts';
import type { Dataset } from './probes.ts';
import type { Driver } from './runner.ts';
import type { PlayScript } from './script.ts';
import type { PlayEvent } from './timeline.ts';

/** The sim's tick rate (src/sim/clock.ts DEFAULT_TICK_RATE_HZ). */
export const SIM_HZ = 60;
/** Sim ticks per drawn frame while advancing: under the frame loop's cap of five. */
export const TICKS_PER_FRAME = 4;
/** Where the game keeps settings (src/game/settings/store.ts); older versions are migrated on load. */
export const SETTINGS_KEY = 'vesper-bell.settings';
export const SETTINGS_VERSION = 2;

// Driver performance notices from the GPU process are not the game's errors (e2e/render-boot.spec.ts).
const DRIVER_PERF_NOTICE = /^\[\.WebGL-[^\]]+\]GL Driver Message \([^)]*\bPerformance\b/;

export interface PageDriver extends Driver {
  /** Everything reported since the page opened, with ticks counted from `startTick` (never below 0). */
  events(startTick: number): Promise<PlayEvent[]>;
}

/** The settings document the page starts with: captions on (they stand in for sound), then the script's. */
export function settingsDocument(settings: Readonly<Record<string, unknown>>): string {
  const accessibility = settings['accessibility'];
  return JSON.stringify({
    version: SETTINGS_VERSION,
    settings: {
      ...settings,
      accessibility: {
        captions: true,
        ...(typeof accessibility === 'object' ? accessibility : {}),
      },
    },
  });
}

/** The scene's URL: `<base>/?scene=<id>` plus the script's extra query. */
export function sceneUrl(baseUrl: string, scene: string, query: string): string {
  const extra = query.replace(/^[?&]/, '');
  return `${baseUrl.replace(/\/$/, '')}/?scene=${encodeURIComponent(scene)}${extra === '' ? '' : `&${extra}`}`;
}

/**
 * Opens `scene` and waits until it runs (the page names the scene and publishes the sim tick), takes
 * pointer lock if the script wants it, then stops the clock. Throws if the scene does not start.
 */
export async function openScene(
  page: Page,
  baseUrl: string,
  scene: string,
  script: Pick<PlayScript, 'query' | 'viewport' | 'tickProbe' | 'takeControl' | 'settings'>,
  timeoutMs = 60_000,
): Promise<PageDriver> {
  const [tickKey = '', tickField = ''] = script.tickProbe.split('.');
  const config: PlayPageConfig = { tickKey, tickField, stepMs: 1000 / SIM_HZ };
  let lastTick = 0;
  const reported: PlayEvent[] = [];
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    if (DRIVER_PERF_NOTICE.test(message.text())) return;
    reported.push({ tick: lastTick, kind: type, text: message.text() });
  });
  page.on('pageerror', (error) => {
    reported.push({ tick: lastTick, kind: 'error', text: `uncaught: ${error.message}` });
  });

  await page.setViewportSize(script.viewport);
  await stubPointerLock(page);
  await page.addInitScript({
    content: `localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(settingsDocument(script.settings))});`,
  });
  await page.addInitScript(installPlayPage, config);
  await page.goto(sceneUrl(baseUrl, scene, script.query));
  const started =
    `document.querySelector('#app')?.dataset.scene === ${JSON.stringify(scene)}` +
    ` && document.querySelector('#app')?.dataset[${JSON.stringify(tickKey)}] !== undefined`;
  try {
    await page.waitForFunction(started, undefined, { timeout: timeoutMs });
  } catch {
    throw new Error(
      `scene "${scene}" did not start within ${String(timeoutMs / 1000)} s: the page never showed ` +
        `#app[data-scene="${scene}"] with the tick probe "${script.tickProbe}"`,
    );
  }
  if (script.takeControl) await takeControl(page);
  lastTick = await page.evaluate<number>('window.vesperPlay.hold()');

  return {
    advance: async (ticks) => {
      lastTick = await page.evaluate<number>(
        `window.vesperPlay.advance(${String(ticks)}, ${String(TICKS_PER_FRAME)})`,
      );
      return lastTick;
    },
    tick: async () => {
      lastTick = await page.evaluate<number>('window.vesperPlay.tick()');
      return lastTick;
    },
    capture: () => page.screenshot({ type: 'png' }),
    dataset: (dom) => page.evaluate<Dataset>(`window.vesperPlay.dataset(${JSON.stringify(dom)})`),
    frameTimes: () => page.evaluate<number[]>('window.vesperPlay.drainFrames()'),
    key: (code, action) => (action === 'down' ? page.keyboard.down(code) : page.keyboard.up(code)),
    mouse: (button, action) =>
      action === 'down' ? page.mouse.down({ button }) : page.mouse.up({ button }),
    look: async (dx, dy) => {
      await page.evaluate(
        `window.dispatchEvent(new MouseEvent('mousemove', { movementX: ${String(dx)}, movementY: ${String(dy)} }))`,
      );
    },
    console: async (command) => {
      // The helper waits on the page's frames (console open, line run, console closed), so the
      // clock runs, a tick a frame, while it works.
      await page.evaluate('window.vesperPlay.run()');
      try {
        await runConsole(page, command);
      } finally {
        await page.evaluate('window.vesperPlay.hold()');
      }
    },
    events: async (startTick) => {
      const seen = await page.evaluate<PageEvent[]>('window.vesperPlay.drainEvents()');
      return [...seen, ...reported.splice(0)]
        .map((event) => ({ ...event, tick: Math.max(0, event.tick - startTick) }))
        .sort((a, b) => a.tick - b.tick);
    },
  };
}
