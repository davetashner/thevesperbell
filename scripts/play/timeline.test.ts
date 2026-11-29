import { describe, expect, it } from 'vitest';
import {
  buildTimeline,
  frameFile,
  frameStats,
  renderSummary,
  sheetFile,
  type PlayEvent,
  type Sample,
  type TimelineInput,
} from './timeline';

const sample = (tick: number, extra: Partial<Sample> = {}): Sample => ({
  tick,
  probes: {},
  frameMs: [],
  ...extra,
});

const input = (
  events: PlayEvent[],
  samples: Sample[],
  extra: Partial<TimelineInput> = {},
): TimelineInput => ({
  scene: 'combat-sandbox',
  script: 'examples/x.json',
  hz: 60,
  sampleEveryTicks: 10,
  tilesPerSheet: 2,
  samples,
  events,
  failure: null,
  ...extra,
});

describe('timeline', () => {
  it('AC-3: each event lands in the first sample at or after its tick, in the order reported', () => {
    const events: PlayEvent[] = [
      { tick: 0, kind: 'cue', text: 'amb-start' },
      { tick: 3, kind: 'cue', text: 'swing' },
      { tick: 10, kind: 'caption', text: '[Sword swing, ahead]' },
      { tick: 10, kind: 'cue', text: 'hit' },
      { tick: 11, kind: 'warning', text: 'slow frame' },
      { tick: 14, kind: 'cue', text: 'step-a' },
      { tick: 14, kind: 'error', text: 'boom' },
      { tick: 19, kind: 'cue', text: 'step-b' },
      { tick: 20, kind: 'cue', text: 'step-c' },
    ];
    const timeline = buildTimeline(input(events, [sample(0), sample(10), sample(20), sample(30)]));
    expect(timeline.samples.map((s) => s.cues)).toEqual([
      ['amb-start'],
      ['swing', 'hit'],
      ['step-a', 'step-b', 'step-c'],
      [],
    ]);
    expect(timeline.samples.map((s) => s.captions)).toEqual([[], ['[Sword swing, ahead]'], [], []]);
    expect(timeline.samples.map((s) => s.console)).toEqual([
      [],
      [],
      [
        { level: 'warning', text: 'slow frame' },
        { level: 'error', text: 'boom' },
      ],
      [],
    ]);
    expect(timeline).toMatchObject({
      errors: 1,
      warnings: 1,
      ticks: 30,
      trailing: [],
      failure: null,
    });
  });

  it('AC-3: an event after the last sample is kept as trailing, and still counted', () => {
    const late: PlayEvent = { tick: 12, kind: 'error', text: 'late' };
    const timeline = buildTimeline(input([late], [sample(0), sample(10)]));
    expect(timeline.trailing).toEqual([late]);
    expect(timeline.errors).toBe(1);
    expect(buildTimeline(input([late], []))).toMatchObject({
      ticks: 0,
      samples: [],
      trailing: [late],
    });
  });

  it('gives every sample its time, files, tile, probes, label and frame-time stats', () => {
    const timeline = buildTimeline(
      input(
        [],
        [
          sample(0, { probes: { stamina: 100 }, frameMs: [4, 8, 6] }),
          sample(10),
          sample(15, { label: 'hit' }),
        ],
        { failure: { step: '3', reason: 'waitFor: timed out' } },
      ),
    );
    expect(timeline.samples[0]).toEqual({
      index: 0,
      tick: 0,
      timeS: 0,
      frame: 'frames/0000.png',
      sheet: 'sheet-01.png',
      tile: 1,
      probes: { stamina: 100 },
      cues: [],
      captions: [],
      console: [],
      frameMs: { frames: 3, avgMs: 6, maxMs: 8 },
    });
    expect(timeline.samples[2]).toMatchObject({
      label: 'hit',
      timeS: 0.25,
      frame: 'frames/0002.png',
      sheet: 'sheet-02.png',
      tile: 1,
      frameMs: { frames: 0, avgMs: 0, maxMs: 0 },
    });
    expect(timeline.failure).toEqual({ step: '3', reason: 'waitFor: timed out' });
    expect(frameFile(12)).toBe('frames/0012.png');
    expect(sheetFile(0)).toBe('sheet-01.png');
    expect(frameStats([1.004, 2.006])).toEqual({ frames: 2, avgMs: 1.51, maxMs: 2.01 });
  });
});

describe('summary.md', () => {
  it('names the scene, script, duration, error count, result and files, and lists events by frame', () => {
    const timeline = buildTimeline(
      input(
        [
          { tick: 2, kind: 'cue', text: 'swing' },
          { tick: 3, kind: 'cue', text: 'swing' },
          { tick: 4, kind: 'cue', text: 'hit' },
          { tick: 12, kind: 'caption', text: '[Footsteps]' },
          { tick: 12, kind: 'error', text: 'boom' },
          { tick: 99, kind: 'warning', text: 'late' },
        ],
        [sample(0), sample(10), sample(20, { label: 'end' }), sample(30, { label: 'quiet' })],
      ),
    );
    const text = renderSummary({
      timeline,
      description: 'Swings twice.',
      wallSeconds: 12.34,
      files: ['sheet-01.png', 'run.gif'],
    });
    expect(text).toContain('# Play run: combat-sandbox\n\nSwings twice.\n');
    expect(text).toContain('- Script: `examples/x.json`');
    expect(text).toContain('- Duration: 30 sim ticks (0.50 s of game time), 12.3 s to run');
    expect(text).toContain('- Frames: 4, one every 10 ticks plus snapshots');
    expect(text).toContain('- Console errors: 1, warnings: 1');
    expect(text).toContain('- Result: completed');
    expect(text).toContain('- `sheet-01.png`\n- `run.gif`');
    expect(text).toContain('- #01 0.17s (sheet-01.png tile 2): cues: swing ×2, hit');
    expect(text).toContain(
      '- #02 0.33s (sheet-02.png tile 1): snapshot "end"; captions: [Footsteps]; error: boom',
    );
    expect(text).toContain('- #03 0.50s (sheet-02.png tile 2): snapshot "quiet"');
    expect(text).toContain('- after the last frame, t99: warning: late');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('says when a run failed and when nothing was recorded', () => {
    const timeline = buildTimeline(
      input([], [sample(0)], { failure: { step: '2.1', reason: 'waitFor: timed out' } }),
    );
    const text = renderSummary({ timeline, wallSeconds: 1, files: [] });
    expect(text).toContain('- Result: FAILED at step 2.1: waitFor: timed out');
    expect(text).toContain('No cues, captions or console output were recorded.');
    expect(text).not.toContain('undefined');
  });
});
