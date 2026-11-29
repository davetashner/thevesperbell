import type { Page } from '@playwright/test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installPlayPage } from './page-clock';

const helpers = {
  stubPointerLock: vi.fn(() => Promise.resolve()),
  takeControl: vi.fn(() => Promise.resolve()),
  runConsole: vi.fn<(page: unknown, line: string) => Promise<void>>(() => Promise.resolve()),
};
vi.mock('../../e2e/helpers/player.ts', () => helpers);

const { openScene, sceneUrl, settingsDocument, SETTINGS_KEY, TICKS_PER_FRAME } =
  await import('./driver');

const SCRIPT = {
  query: 'debug=1',
  viewport: { width: 1280, height: 720 },
  tickProbe: 'player.tick',
  takeControl: true,
  settings: {},
};

/** A stand-in page: records what it is asked and answers page evaluations from `answers`. */
function fakePage(answers: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const listeners: Record<string, (arg: never) => void> = {};
  const page = {
    on: (event: string, listener: (arg: never) => void) => {
      listeners[event] = listener;
    },
    setViewportSize: (size: { width: number; height: number }) => {
      calls.push(`viewport ${String(size.width)}x${String(size.height)}`);
      return Promise.resolve();
    },
    addInitScript: (script: unknown, arg?: unknown) => {
      calls.push(
        typeof script === 'function'
          ? `init ${script.name} ${JSON.stringify(arg)}`
          : `init ${(script as { content: string }).content}`,
      );
      return Promise.resolve();
    },
    goto: (url: string) => {
      calls.push(`goto ${url}`);
      return Promise.resolve();
    },
    waitForFunction: vi.fn((expression: string, _arg: unknown, options: { timeout: number }) => {
      calls.push(`wait ${expression} ${String(options.timeout)}`);
      return Promise.resolve();
    }),
    evaluate: (expression: string) => {
      calls.push(`eval ${expression}`);
      return Promise.resolve(answers[expression]);
    },
    screenshot: (options: { type: string }) => {
      calls.push(`screenshot ${options.type}`);
      return Promise.resolve(Buffer.from('png'));
    },
    keyboard: {
      down: (code: string) => Promise.resolve(void calls.push(`keydown ${code}`)),
      up: (code: string) => Promise.resolve(void calls.push(`keyup ${code}`)),
    },
    mouse: {
      down: (options: { button: string }) =>
        Promise.resolve(void calls.push(`mousedown ${options.button}`)),
      up: (options: { button: string }) =>
        Promise.resolve(void calls.push(`mouseup ${options.button}`)),
    },
  };
  const consoleMessage = (type: string, text: string): void => {
    (listeners['console'] as (message: unknown) => void)({ type: () => type, text: () => text });
  };
  const pageError = (message: string): void => {
    (listeners['pageerror'] as (error: unknown) => void)(new Error(message));
  };
  return { page: page as unknown as Page, raw: page, calls, consoleMessage, pageError };
}

beforeEach(() => {
  for (const helper of Object.values(helpers)) helper.mockClear();
});

describe('opening a scene for the play harness', () => {
  it('builds the scene URL from the base, the scene id and the script’s extra query', () => {
    expect(sceneUrl('http://127.0.0.1:4390/', 'combat-sandbox', '')).toBe(
      'http://127.0.0.1:4390/?scene=combat-sandbox',
    );
    expect(sceneUrl('http://x', 'stealth course', '?debug=1&perf')).toBe(
      'http://x/?scene=stealth%20course&debug=1&perf',
    );
    expect(sceneUrl('http://x', 'a', '&debug=1')).toBe('http://x/?scene=a&debug=1');
  });

  it('starts the page with captions on, under the script’s own settings', () => {
    expect(JSON.parse(settingsDocument({}))).toEqual({
      version: 2,
      settings: { accessibility: { captions: true } },
    });
    expect(
      JSON.parse(
        settingsDocument({
          graphics: { quality: 'low' },
          accessibility: { captions: false, textScale: 2 },
        }),
      ),
    ).toEqual({
      version: 2,
      settings: { graphics: { quality: 'low' }, accessibility: { captions: false, textScale: 2 } },
    });
  });

  it('sets the viewport, pointer lock, settings and the page clock before loading, waits for the scene, takes control and holds', async () => {
    const { page, calls } = fakePage({ 'window.vesperPlay.hold()': 321 });
    await openScene(page, 'http://127.0.0.1:4390', 'stealth-course', SCRIPT);
    expect(helpers.stubPointerLock).toHaveBeenCalledWith(page);
    expect(helpers.takeControl).toHaveBeenCalledWith(page);
    expect(calls).toEqual([
      'viewport 1280x720',
      `init localStorage.setItem("${SETTINGS_KEY}", ${JSON.stringify(settingsDocument({}))});`,
      `init ${installPlayPage.name} {"tickKey":"player","tickField":"tick","stepMs":${String(1000 / 60)}}`,
      'goto http://127.0.0.1:4390/?scene=stealth-course&debug=1',
      `wait document.querySelector('#app')?.dataset.scene === "stealth-course" && document.querySelector('#app')?.dataset["player"] !== undefined 60000`,
      'eval window.vesperPlay.hold()',
    ]);
  });

  it('leaves the pointer alone when the script says so, and says which scene never started', async () => {
    const { page, raw } = fakePage();
    await openScene(page, 'http://x', 'testbed', { ...SCRIPT, takeControl: false });
    expect(helpers.takeControl).not.toHaveBeenCalled();
    raw.waitForFunction.mockRejectedValueOnce(new Error('Timeout 2000ms exceeded'));
    await expect(
      openScene(
        page,
        'http://x',
        'no-such-scene',
        { ...SCRIPT, tickProbe: 'frameData.tick' },
        2000,
      ),
    ).rejects.toThrow(
      'scene "no-such-scene" did not start within 2 s: the page never showed #app[data-scene="no-such-scene"] with the tick probe "frameData.tick"',
    );
  });

  it('turns the runner’s requests into input and page reads', async () => {
    const dataset = { scene: 'testbed' };
    const { page, calls } = fakePage({
      'window.vesperPlay.hold()': 100,
      [`window.vesperPlay.advance(6, ${String(TICKS_PER_FRAME)})`]: 106,
      'window.vesperPlay.tick()': 107,
      'window.vesperPlay.dataset(["dom:.bar@value"])': dataset,
      'window.vesperPlay.drainFrames()': [3, 4],
    });
    const driver = await openScene(page, 'http://x', 'testbed', SCRIPT);
    calls.length = 0;
    await expect(driver.advance(6)).resolves.toBe(106);
    await expect(driver.tick()).resolves.toBe(107);
    await expect(driver.capture()).resolves.toEqual(Buffer.from('png'));
    await expect(driver.dataset(['dom:.bar@value'])).resolves.toBe(dataset);
    await expect(driver.frameTimes()).resolves.toEqual([3, 4]);
    await driver.key('KeyW', 'down');
    await driver.key('KeyW', 'up');
    await driver.mouse('left', 'down');
    await driver.mouse('left', 'up');
    await driver.look(-690, 12);
    expect(calls).toEqual([
      'eval window.vesperPlay.advance(6, 4)',
      'eval window.vesperPlay.tick()',
      'screenshot png',
      'eval window.vesperPlay.dataset(["dom:.bar@value"])',
      'eval window.vesperPlay.drainFrames()',
      'keydown KeyW',
      'keyup KeyW',
      'mousedown left',
      'mouseup left',
      "eval window.dispatchEvent(new MouseEvent('mousemove', { movementX: -690, movementY: 12 }))",
    ]);
  });

  it('lets the clock run while a console line is typed, and holds again even if the line fails', async () => {
    const { page, calls } = fakePage();
    const driver = await openScene(page, 'http://x', 'testbed', SCRIPT);
    calls.length = 0;
    await driver.console('tp station-6');
    expect(helpers.runConsole).toHaveBeenCalledWith(page, 'tp station-6');
    expect(calls).toEqual(['eval window.vesperPlay.run()', 'eval window.vesperPlay.hold()']);
    helpers.runConsole.mockRejectedValueOnce(new Error('timed out: the console to open'));
    await expect(driver.console('nope')).rejects.toThrow('timed out: the console to open');
    expect(calls.at(-1)).toBe('eval window.vesperPlay.hold()');
  });

  it('gathers console errors and warnings (not driver notices) with the page’s cues and captions, in script ticks', async () => {
    const { page, consoleMessage, pageError } = fakePage({
      'window.vesperPlay.hold()': 100,
      'window.vesperPlay.advance(10, 4)': 110,
      'window.vesperPlay.drainEvents()': [
        { tick: 40, kind: 'cue', text: 'amb-loaded' },
        { tick: 104, kind: 'cue', text: 'swing' },
        { tick: 112, kind: 'caption', text: '[Bell]' },
      ],
    });
    const pending = openScene(page, 'http://x', 'testbed', SCRIPT);
    consoleMessage('warning', 'while loading');
    const driver = await pending;
    consoleMessage('log', 'chatter');
    consoleMessage(
      'warning',
      '[.WebGL-0x1]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall',
    );
    await driver.advance(10);
    consoleMessage('error', 'boom');
    pageError('x is not a function');
    await expect(driver.events(100)).resolves.toEqual([
      { tick: 0, kind: 'cue', text: 'amb-loaded' },
      { tick: 0, kind: 'warning', text: 'while loading' },
      { tick: 4, kind: 'cue', text: 'swing' },
      { tick: 10, kind: 'error', text: 'boom' },
      { tick: 10, kind: 'error', text: 'uncaught: x is not a function' },
      { tick: 12, kind: 'caption', text: '[Bell]' },
    ]);
  });
});
