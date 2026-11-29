// The part of the play harness that runs inside the game page (mw-e33.18). Playwright installs
// `installPlayPage` before the page's own scripts (addInitScript sends the function's source), so it
// must stay self-contained: no imports, nothing from module scope.
//
// It takes over the page's clock. The game reads performance.now() and draws on
// requestAnimationFrame; here both belong to the harness, so sim time passes only when the harness
// lets it and a frame can be held on screen while a screenshot is taken:
//
//   free  while the page loads: time follows the real clock (at most 50 ms a frame)
//   hold  nothing runs; the last frame stays up
//   run   one sim tick a frame until told to hold (for helpers that wait on frames themselves)
//   advance(n)  n sim ticks, a few per frame, then hold
//
// After every frame it reads what the game publishes on #app: the sim tick, the sound cues played
// (#app[data-audio]) and the sound captions on screen, and keeps them as events stamped with the tick.

export interface PlayPageConfig {
  /** #app dataset key and JSON field holding the sim tick (data-player → "player", "tick"). */
  tickKey: string;
  tickField: string;
  /** One sim tick, ms. */
  stepMs: number;
}

export interface PageEvent {
  tick: number;
  kind: 'cue' | 'caption';
  text: string;
}

export interface PlayPageApi {
  /** Stops the clock; returns the sim tick. */
  hold(): number;
  /** One sim tick per frame until hold(). */
  run(): void;
  /** Lets `ticks` sim ticks pass, at most `perFrame` a frame; resolves with the sim tick after. */
  advance(ticks: number, perFrame: number): Promise<number>;
  tick(): number;
  /**
   * #app's data attributes, plus one entry per `dom` probe (`dom:<selector>@<attribute>`, or
   * `dom:<selector>` for the element's text), keyed by the probe itself; absent when nothing matches.
   */
  dataset(dom: readonly string[]): Record<string, string>;
  /** Time spent in each frame's callbacks since the last call, ms. */
  drainFrames(): number[];
  drainEvents(): PageEvent[];
}

export interface PlayPageElement {
  dataset: Record<string, string | undefined>;
  textContent: string | null;
  getAttribute(name: string): string | null;
}

/** The slice of `window` the clock replaces and reads. */
export interface PlayPageScope {
  performance: { now(): number };
  requestAnimationFrame(callback: (time: number) => void): number;
  cancelAnimationFrame(handle: number): void;
  document: {
    querySelector(selector: string): PlayPageElement | null;
    querySelectorAll(selector: string): Iterable<{ textContent: string | null }>;
  };
  vesperPlay?: PlayPageApi;
}

export function installPlayPage(config: PlayPageConfig, scope: PlayPageScope = globalThis): void {
  const realNow = scope.performance.now.bind(scope.performance);
  const realRequest = scope.requestAnimationFrame.bind(scope);
  const queue = new Map<number, (time: number) => void>();
  let nextHandle = 1;
  let mode: 'free' | 'hold' | 'run' = 'free';
  let now = realNow();
  let lastReal = now;
  let pending = 0;
  let perFrame = 1;
  let done: ((tick: number) => void) | undefined;
  let tick = 0;
  let played: number | undefined;
  let shown: string[] = [];
  let frames: number[] = [];
  let events: PageEvent[] = [];

  scope.performance.now = () => now;
  scope.requestAnimationFrame = (callback) => {
    const handle = nextHandle++;
    queue.set(handle, callback);
    return handle;
  };
  scope.cancelAnimationFrame = (handle) => {
    queue.delete(handle);
  };

  const app = (): PlayPageElement | null => scope.document.querySelector('#app');
  const json = (text: string | undefined): unknown => {
    try {
      return JSON.parse(text ?? 'null') as unknown;
    } catch {
      return null;
    }
  };

  const observe = (): void => {
    const data = app()?.dataset ?? {};
    const state = json(data[config.tickKey]) as Record<string, unknown> | null;
    const value = state?.[config.tickField];
    if (typeof value === 'number') tick = value;
    // Cues: the page keeps the last ten and a running count; the count says how many are new.
    const audio = json(data['audio']) as { cues?: string[]; played?: number } | null;
    if (typeof audio?.played === 'number' && Array.isArray(audio.cues)) {
      const fresh = Math.min(audio.played - (played ?? audio.played), audio.cues.length);
      if (fresh > 0)
        for (const text of audio.cues.slice(-fresh)) events.push({ tick, kind: 'cue', text });
      played = audio.played;
    }
    // Captions: a line that was not on screen a frame ago.
    const lines: string[] = [];
    for (const line of scope.document.querySelectorAll(
      '[data-testid="sound-captions"] .vb-caption-text',
    )) {
      if (line.textContent !== null && line.textContent !== '') lines.push(line.textContent);
    }
    const before = [...shown];
    for (const text of lines) {
      const at = before.indexOf(text);
      if (at >= 0) before.splice(at, 1);
      else events.push({ tick, kind: 'caption', text });
    }
    shown = lines;
  };

  const pump = (): void => {
    realRequest(pump);
    const real = realNow();
    let delta: number;
    if (mode === 'free') {
      delta = Math.min(real - lastReal, 50);
    } else if (mode === 'run') {
      delta = config.stepMs;
    } else if (pending > 0) {
      const steps = Math.min(pending, perFrame);
      pending -= steps;
      delta = steps * config.stepMs;
    } else {
      lastReal = real;
      return;
    }
    lastReal = real;
    now += delta;
    const batch = [...queue.values()];
    queue.clear();
    try {
      for (const callback of batch) callback(now);
    } finally {
      frames.push(realNow() - real);
      observe();
      if (mode === 'hold' && pending === 0 && done !== undefined) {
        const resolve = done;
        done = undefined;
        resolve(tick);
      }
    }
  };
  realRequest(pump);

  scope.vesperPlay = {
    hold: () => {
      mode = 'hold';
      return tick;
    },
    run: () => {
      mode = 'run';
    },
    advance: (ticks, each) =>
      new Promise<number>((resolve) => {
        mode = 'hold';
        pending = ticks;
        perFrame = each;
        done = resolve;
      }),
    tick: () => tick,
    dataset: (dom) => {
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(app()?.dataset ?? {})) {
        if (value !== undefined) out[key] = value;
      }
      for (const probe of dom) {
        const at = probe.lastIndexOf('@');
        const element = scope.document.querySelector(
          probe.slice('dom:'.length, at < 0 ? undefined : at),
        );
        const value = at < 0 ? element?.textContent : element?.getAttribute(probe.slice(at + 1));
        if (typeof value === 'string') out[probe] = value;
      }
      return out;
    },
    drainFrames: () => {
      const out = frames;
      frames = [];
      return out;
    },
    drainEvents: () => {
      const out = events;
      events = [];
      return out;
    },
  };
}
