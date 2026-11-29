// Runs a play script against a driver (mw-e33.18): steps in order, a frame sampled every
// `sampleEveryTicks` sim ticks, and a failed step stops the run but keeps every frame captured so
// far. The driver is the game page (driver.ts) or a stand-in in tests; ticks here count from the
// script's start.
import { holds, isDomProbe, readProbe, readProbes, showValue, type Dataset } from './probes.ts';
import type { Condition, PlayScript, Step } from './script.ts';
import type { Sample } from './timeline.ts';

export interface Driver {
  /** Lets `ticks` sim ticks pass with the frame held after; returns the sim tick reached. */
  advance(ticks: number): Promise<number>;
  /** The sim tick now. */
  tick(): Promise<number>;
  /** The frame on screen, as a PNG. */
  capture(): Promise<Buffer>;
  /** What the page publishes on #app, and the `dom:` probes asked for. */
  dataset(dom: readonly string[]): Promise<Dataset>;
  /** Frame times since the last call, ms. */
  frameTimes(): Promise<number[]>;
  key(code: string, action: 'down' | 'up'): Promise<void>;
  mouse(button: 'left' | 'right' | 'middle', action: 'down' | 'up'): Promise<void>;
  look(dx: number, dy: number): Promise<void>;
  /** Runs a debug-console line; sim time may pass while it does. */
  console(command: string): Promise<void>;
}

export interface CapturedFrame extends Sample {
  png: Buffer;
}

export interface RunResult {
  frames: CapturedFrame[];
  /** The sim tick the script started on (page ticks minus this are script ticks). */
  startTick: number;
  failure: { step: string; reason: string } | null;
}

/** A step that could not finish; the message is the reason. */
class StepFailure extends Error {}

/** Ticks the sim may stand still (a pause, a menu) before the run gives up on it. */
export const STALL_LIMIT = 120;
/** Sim ticks advanced per round trip while waiting on a condition. */
export const POLL_TICKS = 4;

export async function runScript(driver: Driver, script: PlayScript): Promise<RunResult> {
  const frames: CapturedFrame[] = [];
  const every = script.sampleEveryTicks;
  const startTick = await driver.tick();
  let tick = 0;
  let nextSample = 0;
  const dom = Object.values(script.probes).filter(isDomProbe);

  const sample = async (label?: string): Promise<void> => {
    const png = await driver.capture();
    const probes = readProbes(await driver.dataset(dom), script.probes);
    const frameMs = await driver.frameTimes();
    frames.push({ tick, ...(label === undefined ? {} : { label }), probes, frameMs, png });
  };
  /** A labelled frame; a tick that already has its frame gets the label instead of a copy. */
  const snapshot = async (label: string): Promise<void> => {
    const last = frames.at(-1);
    if (last?.tick === tick) last.label ??= label;
    else await sample(label);
  };
  const sampleIfDue = async (): Promise<void> => {
    if (tick < nextSample) return;
    await sample();
    nextSample = (Math.floor(tick / every) + 1) * every;
  };
  const advanceTo = async (target: number): Promise<void> => {
    let stalled = 0;
    while (tick < target) {
      if (tick >= script.maxTicks) {
        throw new StepFailure(`the run reached maxTicks (${String(script.maxTicks)})`);
      }
      const want = Math.min(target, nextSample, script.maxTicks) - tick;
      const reached = (await driver.advance(want)) - startTick;
      stalled = reached > tick ? 0 : stalled + want;
      if (stalled >= STALL_LIMIT) {
        throw new StepFailure(
          `the sim stopped ticking at t${String(tick)} (paused, or a menu is open)`,
        );
      }
      tick = reached;
      await sampleIfDue();
    }
  };
  const probe = async (condition: Condition): Promise<unknown> => {
    const path = script.probes[condition.probe] ?? condition.probe;
    return readProbe(await driver.dataset(isDomProbe(path) ? [path] : []), path);
  };

  const run = async (steps: readonly Step[], prefix: string): Promise<void> => {
    for (const [i, step] of steps.entries()) {
      const index = `${prefix}${String(i)}`;
      try {
        switch (step.do) {
          case 'key':
            await driver.key(step.code, step.action);
            break;
          case 'press':
            await driver.key(step.code, 'down');
            await advanceTo(tick + step.holdTicks);
            await driver.key(step.code, 'up');
            break;
          case 'mouse':
            await driver.mouse(step.button, step.action);
            break;
          case 'click':
            await driver.mouse(step.button, 'down');
            await advanceTo(tick + step.holdTicks);
            await driver.mouse(step.button, 'up');
            break;
          case 'look':
            await driver.look(step.dx, step.dy);
            break;
          case 'wait':
            await advanceTo(tick + step.ticks);
            break;
          case 'waitFor': {
            const deadline = tick + step.timeoutTicks;
            let value = await probe(step.until);
            while (!holds(step.until, value)) {
              if (tick >= deadline) {
                const { probe: name, op, value: want } = step.until;
                throw new StepFailure(
                  `timed out after ${String(step.timeoutTicks)} ticks waiting for ${name} ${op}` +
                    `${want === undefined ? '' : ` ${showValue(want)}`} (last value: ${showValue(value)})`,
                );
              }
              await advanceTo(Math.min(deadline, tick + POLL_TICKS));
              value = await probe(step.until);
            }
            break;
          }
          case 'snapshot':
            await snapshot(step.label ?? 'snapshot');
            break;
          case 'console':
            await driver.console(step.command);
            tick = (await driver.tick()) - startTick;
            await sampleIfDue();
            break;
          case 'repeat':
            for (let round = 0; round < step.times; round++) {
              if (step.until !== undefined && holds(step.until, await probe(step.until))) break;
              await run(step.steps, `${index}.`);
            }
            break;
        }
      } catch (error) {
        if (error instanceof StepFailure && error.cause !== undefined) throw error;
        throw new StepFailure(`${step.do}: ${(error as Error).message}`, { cause: index });
      }
    }
  };

  let failure: RunResult['failure'] = null;
  try {
    await sampleIfDue();
    await run(script.steps, '');
  } catch (error) {
    const { cause, message } = error as Error;
    failure = { step: typeof cause === 'string' ? cause : 'start', reason: message };
  }
  // The frame the run ended on (already there when the last tick was a sample).
  try {
    await snapshot(failure === null ? 'end' : 'failed');
  } catch (error) {
    failure ??= {
      step: 'end',
      reason: `the last frame could not be captured: ${(error as Error).message}`,
    };
  }
  return { frames, startTick, failure };
}
