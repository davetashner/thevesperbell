import { describe, expect, it, vi } from 'vitest';
import {
  installPlayPage,
  type PlayPageApi,
  type PlayPageElement,
  type PlayPageScope,
} from './page-clock';

const STEP = 1000 / 60;

/** A stand-in window: a real clock the test moves, an rAF the test fires, and a small document. */
function page() {
  let real = 1000;
  const pending: ((time: number) => void)[] = [];
  const app: PlayPageElement = { dataset: {}, textContent: '', getAttribute: () => null };
  const captions: { textContent: string | null }[] = [];
  const elements: Record<string, PlayPageElement | null> = { '#app': app };
  const scope: PlayPageScope = {
    performance: { now: () => real },
    requestAnimationFrame: (callback) => pending.push(callback),
    cancelAnimationFrame: () => undefined,
    document: {
      querySelector: (selector) => elements[selector] ?? null,
      querySelectorAll: () => captions,
    },
  };
  installPlayPage({ tickKey: 'player', tickField: 'tick', stepMs: STEP }, scope);
  const api = scope.vesperPlay;
  if (api === undefined) throw new Error('the page clock did not install');
  /** One browser frame, `ms` of real time after the last. */
  const frame = (ms = 16): void => {
    real += ms;
    for (const callback of pending.splice(0)) callback(real);
  };
  /** A game loop: counts the sim ticks the page clock lets pass and publishes the tick. */
  const game = { ticks: 0, frames: 0, last: scope.performance.now(), silent: false };
  const loop = (): void => {
    const now = scope.performance.now();
    game.ticks += Math.round((now - game.last) / STEP);
    game.last = now;
    game.frames++;
    if (!game.silent) app.dataset['player'] = JSON.stringify({ tick: game.ticks });
    scope.requestAnimationFrame(loop);
  };
  scope.requestAnimationFrame(loop);
  return {
    scope,
    api,
    frame,
    game,
    app,
    captions,
    elements,
    advanceReal: (ms: number) => (real += ms),
  };
}

describe('the play harness page clock', () => {
  it('while the page loads, game time follows the real clock, at most 50 ms a frame', () => {
    const { scope, frame, game } = page();
    const start = scope.performance.now();
    frame(16);
    expect(scope.performance.now() - start).toBeCloseTo(16);
    frame(400);
    expect(scope.performance.now() - start).toBeCloseTo(66);
    expect(game.frames).toBe(2);
  });

  it('hold stops game time and the game’s frames; the page keeps its own frames coming', () => {
    const { scope, api, frame, game } = page();
    frame();
    const tick = api.hold();
    expect(tick).toBe(game.ticks);
    const now = scope.performance.now();
    frame();
    frame(500);
    expect(scope.performance.now()).toBe(now);
    expect(game.frames).toBe(1);
    expect(api.tick()).toBe(tick);
  });

  it('advance lets exactly that many sim ticks pass, a few per frame, then holds and resolves with the tick', async () => {
    const { api, frame, game } = page();
    frame();
    const start = api.hold();
    let reached: number | undefined;
    void api.advance(10, 4).then((tick) => (reached = tick));
    frame(3);
    frame(200);
    await Promise.resolve();
    expect(reached).toBeUndefined();
    expect(game.ticks - start).toBe(8);
    frame();
    await Promise.resolve();
    expect(reached).toBe(start + 10);
    // Three frames: 4 + 4 + 2 ticks. Nothing more runs afterwards.
    expect(game.frames).toBe(4);
    frame();
    expect(game.frames).toBe(4);
    expect(game.ticks - start).toBe(10);
  });

  it('run lets one tick pass per frame until held', () => {
    const { api, frame, game } = page();
    api.hold();
    api.run();
    frame(1);
    frame(900);
    frame();
    expect(game.ticks).toBe(3);
    api.hold();
    frame();
    expect(game.ticks).toBe(3);
  });

  it('a cancelled frame request never runs, and the advance still finishes when a callback throws', async () => {
    const { scope, api, frame } = page();
    api.hold();
    let ran = 0;
    const handle = scope.requestAnimationFrame(() => ran++);
    scope.requestAnimationFrame(() => ran++);
    scope.cancelAnimationFrame(handle);
    scope.requestAnimationFrame(() => {
      throw new Error('game bug');
    });
    let reached: number | undefined;
    void api.advance(1, 4).then((tick) => (reached = tick));
    expect(() => {
      frame();
    }).toThrow('game bug');
    await Promise.resolve();
    expect(ran).toBe(1);
    expect(reached).toBe(1);
  });

  it('measures the real time each frame’s callbacks took', () => {
    const { scope, api, frame, advanceReal } = page();
    api.hold();
    expect(api.drainFrames()).toEqual([]);
    scope.requestAnimationFrame(() => advanceReal(7));
    void api.advance(2, 1);
    frame();
    frame();
    expect(api.drainFrames()).toEqual([7, 0]);
    expect(api.drainFrames()).toEqual([]);
  });

  it('records the cues played, by the running count the page publishes, stamped with the sim tick', () => {
    const { api, frame, app, game } = page();
    api.hold();
    api.run();
    const publish = (cues: string[], played: number): void => {
      app.dataset['audio'] = JSON.stringify({ state: 'running', cues, played });
    };
    // What had played before the first look is not new.
    publish(['old'], 1);
    frame();
    publish(['old', 'swing', 'swing'], 3);
    frame();
    frame();
    // More played than the page keeps: all ten kept are new.
    publish(
      Array.from({ length: 10 }, (_, i) => `step-${String(i)}`),
      40,
    );
    frame();
    expect(game.ticks).toBe(4);
    const events = api.drainEvents();
    expect(events.slice(0, 2)).toEqual([
      { tick: 2, kind: 'cue', text: 'swing' },
      { tick: 2, kind: 'cue', text: 'swing' },
    ]);
    expect(events).toHaveLength(12);
    expect(events.at(-1)).toEqual({ tick: 4, kind: 'cue', text: 'step-9' });
    expect(api.drainEvents()).toEqual([]);
    // A page without the count (an older build), or unreadable JSON, records nothing.
    app.dataset['audio'] = JSON.stringify({ cues: ['x'] });
    frame();
    game.silent = true;
    app.dataset['audio'] = '{broken';
    app.dataset['player'] = '{broken';
    frame();
    app.dataset['player'] = JSON.stringify({ tick: 'soon' });
    frame();
    expect(api.drainEvents()).toEqual([]);
    expect(api.tick()).toBe(5);
  });

  it('records each caption once, on the frame it appears, and again if it comes back', () => {
    const { api, frame, captions } = page();
    api.hold();
    api.run();
    captions.push(
      { textContent: '[Footsteps, behind]' },
      { textContent: '' },
      { textContent: null },
    );
    frame();
    frame();
    captions.push({ textContent: '[Footsteps, behind]' }, { textContent: '[Bell]' });
    frame();
    captions.length = 0;
    frame();
    captions.push({ textContent: '[Bell]' });
    frame();
    expect(api.drainEvents().map((e) => [e.tick, e.kind, e.text])).toEqual([
      [1, 'caption', '[Footsteps, behind]'],
      [3, 'caption', '[Footsteps, behind]'],
      [3, 'caption', '[Bell]'],
      [5, 'caption', '[Bell]'],
    ]);
  });

  it('hands over #app’s data attributes and the dom probes asked for', () => {
    const { api, app, elements, frame } = page();
    app.dataset['scene'] = 'testbed';
    app.dataset['gone'] = undefined;
    elements['[role="meter"]'] = {
      dataset: {},
      textContent: 'Stamina',
      getAttribute: (name) => (name === 'aria-valuenow' ? '37' : null),
    };
    expect(
      api.dataset([
        'dom:[role="meter"]@aria-valuenow',
        'dom:[role="meter"]',
        'dom:.none',
        'dom:[role="meter"]@nope',
      ]),
    ).toEqual({
      scene: 'testbed',
      'dom:[role="meter"]@aria-valuenow': '37',
      'dom:[role="meter"]': 'Stamina',
    });
    elements['#app'] = null;
    expect(api.dataset([])).toEqual({});
    // A frame before the page has its #app (the script runs before the document exists).
    api.run();
    frame();
    expect(api.drainEvents()).toEqual([]);
  });

  it('installs on the page’s own window when given nothing else', () => {
    vi.stubGlobal('performance', { now: () => 5 });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [] });
    try {
      installPlayPage({ tickKey: 'player', tickField: 'tick', stepMs: STEP });
      const installed = (globalThis as { vesperPlay?: PlayPageApi }).vesperPlay;
      expect(installed?.hold()).toBe(0);
      expect(performance.now()).toBe(5);
    } finally {
      vi.unstubAllGlobals();
      delete (globalThis as { vesperPlay?: PlayPageApi }).vesperPlay;
    }
  });
});
