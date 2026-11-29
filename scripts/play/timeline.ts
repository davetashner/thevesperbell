// timeline.json and summary.md for the play harness (mw-e33.18): what the page reported, lined up
// with the sampled frames. Audio cannot be looked at, so the cues that played and the captions that
// showed are listed with the frame they belong to, next to console output and frame times.

/** Something the page reported at a sim tick (ticks count from the script's start). */
export interface PlayEvent {
  tick: number;
  kind: 'cue' | 'caption' | 'error' | 'warning';
  text: string;
}

export interface FrameStats {
  /** Frames drawn since the previous sample. */
  frames: number;
  /** Time the page spent in a frame's callbacks (sim steps and draw), ms. */
  avgMs: number;
  maxMs: number;
}

/** A sampled frame as the runner recorded it. */
export interface Sample {
  tick: number;
  /** A snapshot step's label. */
  label?: string;
  probes: Record<string, unknown>;
  frameMs: number[];
}

export interface TimelineEntry {
  index: number;
  tick: number;
  timeS: number;
  label?: string;
  /** Where to look: the full frame's file, and its sheet and tile (both from 1). */
  frame: string;
  sheet: string;
  tile: number;
  probes: Record<string, unknown>;
  cues: string[];
  captions: string[];
  console: { level: 'error' | 'warning'; text: string }[];
  frameMs: FrameStats;
}

export interface Timeline {
  scene: string;
  script: string;
  hz: number;
  sampleEveryTicks: number;
  ticks: number;
  errors: number;
  warnings: number;
  failure: { step: string; reason: string } | null;
  samples: TimelineEntry[];
  /** Events after the last sample (only when the last frame could not be captured). */
  trailing: PlayEvent[];
}

export function frameStats(frameMs: readonly number[]): FrameStats {
  if (frameMs.length === 0) return { frames: 0, avgMs: 0, maxMs: 0 };
  const round = (ms: number): number => Math.round(ms * 100) / 100;
  return {
    frames: frameMs.length,
    avgMs: round(frameMs.reduce((sum, ms) => sum + ms, 0) / frameMs.length),
    maxMs: round(Math.max(...frameMs)),
  };
}

export interface TimelineInput {
  scene: string;
  script: string;
  hz: number;
  sampleEveryTicks: number;
  tilesPerSheet: number;
  samples: readonly Sample[];
  events: readonly PlayEvent[];
  failure: { step: string; reason: string } | null;
}

export function frameFile(index: number): string {
  return `frames/${String(index).padStart(4, '0')}.png`;
}

export function sheetFile(sheet: number): string {
  return `sheet-${String(sheet + 1).padStart(2, '0')}.png`;
}

/**
 * Lines the events up with the samples: each event goes to the first sample at or after its tick,
 * and keeps its place among the events of that sample (the order they were reported in).
 */
export function buildTimeline(input: TimelineInput): Timeline {
  const samples: TimelineEntry[] = input.samples.map((sample, index) => ({
    index,
    tick: sample.tick,
    timeS: Math.round((sample.tick / input.hz) * 1000) / 1000,
    ...(sample.label === undefined ? {} : { label: sample.label }),
    frame: frameFile(index),
    sheet: sheetFile(Math.floor(index / input.tilesPerSheet)),
    tile: (index % input.tilesPerSheet) + 1,
    probes: sample.probes,
    cues: [],
    captions: [],
    console: [],
    frameMs: frameStats(sample.frameMs),
  }));
  const trailing: PlayEvent[] = [];
  let errors = 0;
  let warnings = 0;
  for (const event of input.events) {
    if (event.kind === 'error') errors++;
    if (event.kind === 'warning') warnings++;
    const entry = samples.find((sample) => sample.tick >= event.tick);
    if (entry === undefined) trailing.push(event);
    else if (event.kind === 'cue') entry.cues.push(event.text);
    else if (event.kind === 'caption') entry.captions.push(event.text);
    else entry.console.push({ level: event.kind, text: event.text });
  }
  return {
    scene: input.scene,
    script: input.script,
    hz: input.hz,
    sampleEveryTicks: input.sampleEveryTicks,
    ticks: samples.at(-1)?.tick ?? 0,
    errors,
    warnings,
    failure: input.failure,
    samples,
    trailing,
  };
}

/** Counts runs of the same text: `a, a, b` → `a ×2, b`. */
function tally(texts: readonly string[]): string {
  const runs: { text: string; count: number }[] = [];
  for (const text of texts) {
    const last = runs.at(-1);
    if (last?.text === text) last.count++;
    else runs.push({ text, count: 1 });
  }
  return runs
    .map((run) => (run.count > 1 ? `${run.text} ×${String(run.count)}` : run.text))
    .join(', ');
}

export interface SummaryInput {
  timeline: Timeline;
  description?: string;
  wallSeconds: number;
  files: readonly string[];
}

/** summary.md: what ran, how it went, what to open, and the events by frame. */
export function renderSummary({ timeline, description, wallSeconds, files }: SummaryInput): string {
  const lines = [
    `# Play run: ${timeline.scene}`,
    '',
    ...(description === undefined ? [] : [description, '']),
    `- Scene: \`${timeline.scene}\``,
    `- Script: \`${timeline.script}\``,
    `- Duration: ${String(timeline.ticks)} sim ticks (${(timeline.ticks / timeline.hz).toFixed(2)} s of game time), ${wallSeconds.toFixed(1)} s to run`,
    `- Frames: ${String(timeline.samples.length)}, one every ${String(timeline.sampleEveryTicks)} ticks plus snapshots`,
    `- Console errors: ${String(timeline.errors)}, warnings: ${String(timeline.warnings)}`,
    `- Result: ${timeline.failure === null ? 'completed' : `FAILED at step ${timeline.failure.step}: ${timeline.failure.reason}`}`,
    '',
    '## Files',
    '',
    ...files.map((file) => `- \`${file}\``),
    '',
    '## Events by frame',
    '',
  ];
  const rows = timeline.samples.filter(
    (s) => s.label !== undefined || s.cues.length + s.captions.length + s.console.length > 0,
  );
  if (rows.length === 0) lines.push('No cues, captions or console output were recorded.');
  for (const s of rows) {
    const parts = [
      ...(s.label === undefined ? [] : [`snapshot "${s.label}"`]),
      ...(s.cues.length === 0 ? [] : [`cues: ${tally(s.cues)}`]),
      ...(s.captions.length === 0 ? [] : [`captions: ${tally(s.captions)}`]),
      ...s.console.map((c) => `${c.level}: ${c.text}`),
    ];
    lines.push(
      `- #${String(s.index).padStart(2, '0')} ${s.timeS.toFixed(2)}s (${s.sheet} tile ${String(s.tile)}): ${parts.join('; ')}`,
    );
  }
  for (const event of timeline.trailing) {
    lines.push(`- after the last frame, t${String(event.tick)}: ${event.kind}: ${event.text}`);
  }
  return `${lines.join('\n')}\n`;
}
