import { describe, expect, it } from 'vitest';
import { POLL_TICKS, runScript, STALL_LIMIT, type Driver } from './runner';
import { parsePlayScript, type PlayScript } from './script';

function script(doc: Record<string, unknown>): PlayScript {
  const parsed = parsePlayScript({ sampleEveryTicks: 10, ...doc });
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.script;
}

interface Fake extends Driver {
  log: string[];
  now: number;
  /** Published state, by tick. */
  state: (tick: number) => Record<string, unknown>;
  frozen: boolean;
  failCapture: boolean;
}

/** A page whose sim starts at tick 500 and does what it is told. */
function fake(overrides: Partial<Fake> = {}): Fake {
  const driver: Fake = {
    log: [],
    now: 500,
    state: (tick) => ({ tick }),
    frozen: false,
    failCapture: false,
    advance(ticks) {
      this.log.push(`advance ${String(ticks)}`);
      if (!this.frozen) this.now += ticks;
      return Promise.resolve(this.now);
    },
    tick() {
      return Promise.resolve(this.now);
    },
    capture() {
      if (this.failCapture) return Promise.reject(new Error('page closed'));
      return Promise.resolve(Buffer.from(`frame@${String(this.now - 500)}`));
    },
    dataset(dom) {
      const out: Record<string, string> = { player: JSON.stringify(this.state(this.now - 500)) };
      for (const probe of dom) out[probe] = String(this.now - 500);
      return Promise.resolve(out);
    },
    frameTimes() {
      return Promise.resolve([4, 5]);
    },
    key(code, action) {
      this.log.push(`key ${code} ${action}`);
      return Promise.resolve();
    },
    mouse(button, action) {
      this.log.push(`mouse ${button} ${action}`);
      return Promise.resolve();
    },
    look(dx, dy) {
      this.log.push(`look ${String(dx)} ${String(dy)}`);
      return Promise.resolve();
    },
    console(command) {
      this.log.push(`console ${command}`);
      this.now += 7;
      return Promise.resolve();
    },
    ...overrides,
  };
  return driver;
}

describe('running a play script', () => {
  it('samples a frame every sampleEveryTicks sim ticks, counted from the script’s start, and the last frame', async () => {
    const driver = fake();
    const run = await runScript(
      driver,
      script({
        probes: { tick: 'player.tick', hud: 'dom:.bar@value' },
        steps: [{ do: 'wait', ticks: 25 }],
      }),
    );
    expect(run.failure).toBeNull();
    expect(run.startTick).toBe(500);
    expect(run.frames.map((f) => [f.tick, f.label, f.png.toString()])).toEqual([
      [0, undefined, 'frame@0'],
      [10, undefined, 'frame@10'],
      [20, undefined, 'frame@20'],
      [25, 'end', 'frame@25'],
    ]);
    expect(run.frames[1]).toMatchObject({ probes: { tick: 10, hud: 10 }, frameMs: [4, 5] });
    // The sim is only ever advanced up to the next sample: frames are never skipped past.
    expect(driver.log).toEqual(['advance 10', 'advance 10', 'advance 5']);
  });

  it('sends keys, mouse buttons and mouse look on the tick the script has reached', async () => {
    const driver = fake();
    const run = await runScript(
      driver,
      script({
        steps: [
          { do: 'key', code: 'KeyW', action: 'down' },
          { do: 'wait', ticks: 3 },
          { do: 'press', code: 'Space', holdTicks: 2 },
          { do: 'mouse', button: 'right', action: 'down' },
          { do: 'click' },
          { do: 'mouse', button: 'right', action: 'up' },
          { do: 'look', dx: 40 },
          { do: 'key', code: 'KeyW', action: 'up' },
        ],
      }),
    );
    expect(run.failure).toBeNull();
    expect(driver.log).toEqual([
      'key KeyW down',
      'advance 3',
      'key Space down',
      'advance 2',
      'key Space up',
      'mouse right down',
      'mouse left down',
      'advance 2',
      'mouse left up',
      'mouse right up',
      'look 40 0',
      'key KeyW up',
    ]);
    expect(run.frames.map((f) => f.tick)).toEqual([0, 7]);
  });

  it('a snapshot adds a labelled frame between samples; on a sampled tick it names that frame', async () => {
    const run = await runScript(
      fake(),
      script({
        steps: [
          { do: 'snapshot', label: 'start' },
          { do: 'wait', ticks: 4 },
          { do: 'snapshot' },
          { do: 'wait', ticks: 6 },
          { do: 'snapshot', label: 'ten' },
          { do: 'snapshot', label: 'again' },
        ],
      }),
    );
    expect(run.frames.map((f) => [f.tick, f.label])).toEqual([
      [0, 'start'],
      [4, 'snapshot'],
      [10, 'ten'],
    ]);
  });

  it('waitFor polls the probe a few ticks at a time and goes on once the condition holds', async () => {
    const driver = fake({ state: (tick) => ({ tick, phase: tick >= 9 ? 'recovery' : 'startup' }) });
    const run = await runScript(
      driver,
      script({
        probes: { phase: 'player.phase' },
        steps: [
          {
            do: 'waitFor',
            until: { probe: 'phase', op: '==', value: 'recovery' },
            timeoutTicks: 60,
          },
          { do: 'waitFor', until: { probe: 'player.tick', op: '>=', value: 14 }, timeoutTicks: 60 },
          {
            do: 'waitFor',
            until: { probe: 'dom:.hud@value', op: '>=', value: 12 },
            timeoutTicks: 60,
          },
        ],
      }),
    );
    expect(run.failure).toBeNull();
    expect(POLL_TICKS).toBe(4);
    expect(driver.log).toEqual(['advance 4', 'advance 4', 'advance 2', 'advance 2', 'advance 4']);
    expect(run.frames.at(-1)).toMatchObject({
      tick: 16,
      label: 'end',
      probes: { phase: 'recovery' },
    });
  });

  it('AC-5: a condition that never holds stops the run at the step timeout, keeps the frames so far and names the step', async () => {
    const driver = fake();
    const run = await runScript(
      driver,
      script({
        probes: { phase: 'player.phase' },
        steps: [
          { do: 'wait', ticks: 10 },
          { do: 'waitFor', until: { probe: 'phase', op: '==', value: 'dead' }, timeoutTicks: 25 },
          { do: 'key', code: 'KeyW', action: 'down' },
        ],
      }),
    );
    expect(run.failure).toEqual({
      step: '1',
      reason: 'waitFor: timed out after 25 ticks waiting for phase == dead (last value: undefined)',
    });
    expect(run.frames.map((f) => [f.tick, f.label])).toEqual([
      [0, undefined],
      [10, undefined],
      [20, undefined],
      [30, undefined],
      [35, 'failed'],
    ]);
    // Nothing after the failed step ran.
    expect(driver.log).not.toContain('key KeyW down');
  });

  it('AC-5: a timeout inside a repeat names the nested step; an exists condition has no value to show', async () => {
    const run = await runScript(
      fake(),
      script({
        steps: [
          {
            do: 'repeat',
            times: 3,
            steps: [
              { do: 'wait', ticks: 1 },
              { do: 'waitFor', until: { probe: 'ai.agents', op: 'exists' }, timeoutTicks: 2 },
            ],
          },
        ],
      }),
    );
    expect(run.failure).toEqual({
      step: '0.1',
      reason:
        'waitFor: timed out after 2 ticks waiting for ai.agents exists (last value: undefined)',
    });
    expect(run.frames.at(-1)).toMatchObject({ tick: 3, label: 'failed' });
  });

  it('repeat runs its steps up to `times` times and stops once `until` holds', async () => {
    const driver = fake();
    const run = await runScript(
      driver,
      script({
        steps: [
          { do: 'repeat', times: 2, steps: [{ do: 'click', holdTicks: 1 }] },
          {
            do: 'repeat',
            times: 50,
            until: { probe: 'player.tick', op: '>=', value: 8 },
            steps: [{ do: 'wait', ticks: 3 }],
          },
        ],
      }),
    );
    expect(run.failure).toBeNull();
    expect(driver.log.filter((line) => line === 'mouse left down')).toHaveLength(2);
    expect(run.frames.at(-1)?.tick).toBe(8);
  });

  it('a console step may let sim time pass; the run picks up the tick after it and samples if one is due', async () => {
    const driver = fake();
    const run = await runScript(
      driver,
      script({
        steps: [
          { do: 'wait', ticks: 5 },
          { do: 'console', command: 'tp bed' },
          { do: 'console', command: 'god on' },
        ],
      }),
    );
    expect(driver.log).toEqual(['advance 5', 'console tp bed', 'console god on']);
    expect(run.frames.map((f) => f.tick)).toEqual([0, 12, 19]);
  });

  it('fails the step when the run uses up maxTicks', async () => {
    const run = await runScript(
      fake(),
      script({ maxTicks: 15, steps: [{ do: 'wait', ticks: 40 }] }),
    );
    expect(run.failure).toEqual({ step: '0', reason: 'wait: the run reached maxTicks (15)' });
    expect(run.frames.map((f) => f.tick)).toEqual([0, 10, 15]);
  });

  it('fails the step when the sim stops ticking', async () => {
    const driver = fake({ frozen: true });
    const run = await runScript(driver, script({ steps: [{ do: 'wait', ticks: 500 }] }));
    expect(run.failure).toEqual({
      step: '0',
      reason: 'wait: the sim stopped ticking at t0 (paused, or a menu is open)',
    });
    expect(driver.log).toHaveLength(STALL_LIMIT / 10);
    expect(run.frames).toHaveLength(1);
  });

  it('a driver error fails the step it happened in', async () => {
    const driver = fake({ key: () => Promise.reject(new Error('keyboard gone')) });
    const run = await runScript(
      driver,
      script({ steps: [{ do: 'key', code: 'KeyW', action: 'down' }] }),
    );
    expect(run.failure).toEqual({ step: '0', reason: 'key: keyboard gone' });
    expect(run.frames).toHaveLength(1);
  });

  it('reports a page that cannot be captured, at the start or at the end', async () => {
    const atStart = await runScript(
      fake({ failCapture: true }),
      script({ steps: [{ do: 'wait', ticks: 1 }] }),
    );
    expect(atStart).toMatchObject({
      frames: [],
      failure: { step: 'start', reason: 'page closed' },
    });

    const driver = fake();
    const late = script({ steps: [{ do: 'wait', ticks: 3 }] });
    const original = driver.advance.bind(driver);
    driver.advance = (ticks) => {
      driver.failCapture = true;
      return original(ticks);
    };
    const atEnd = await runScript(driver, late);
    expect(atEnd.frames).toHaveLength(1);
    expect(atEnd.failure).toEqual({
      step: 'end',
      reason: 'the last frame could not be captured: page closed',
    });
  });
});
