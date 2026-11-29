// pnpm play (mw-e33.18): plays a scene in the production build from an input script and writes a
// folder to review: contact sheets (the main output: stills an agent can read), a GIF of the same
// frames, timeline.json and summary.md. See README "Agent playtest harness".
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { openScene, SIM_HZ } from './driver.ts';
import { showValue } from './probes.ts';
import { runScript, type CapturedFrame } from './runner.ts';
import { parsePlayScript, type PlayScript } from './script.ts';
import { composeGif, composeSheet, cropRect, labelText, sheetCount, sheetRange } from './sheet.ts';
import { buildTimeline, frameFile, renderSummary, sheetFile, type Timeline } from './timeline.ts';

export const USAGE =
  'usage: pnpm play --script <file.json> [--scene <id>] [--out <dir>] [--url <running build>] [--no-build]';
/** Default output root; gitignored. */
export const OUTPUT_ROOT = 'play-output';
export const GIF_WIDTH = 640;
export const GIF_FILE = 'run.gif';

export interface PlayOptions {
  baseUrl: string;
  scene: string;
  script: PlayScript;
  /** The script's path, for the record. */
  scriptName: string;
  outDir: string;
  /** Wall clock, ms. */
  now?: () => number;
}

export interface PlayResult {
  timeline: Timeline;
  /** Files written, relative to the out dir (frames/ counted as one). */
  files: string[];
}

function tileLabel(frame: CapturedFrame, index: number, script: PlayScript): string {
  const values = script.sheet.label.map((name) => `${name}=${showValue(frame.probes[name])}`);
  const note = [...(frame.label === undefined ? [] : [`[${frame.label}]`]), ...values].join(' ');
  return labelText({ index, tick: frame.tick, hz: SIM_HZ, note });
}

async function frameSize(png: Buffer | undefined): Promise<{ width: number; height: number }> {
  if (png === undefined) return { width: 1, height: 1 };
  const { width, height } = await sharp(png).metadata();
  return { width, height };
}

/** Runs `script` on `page` (a fresh page of a browser the caller owns) and writes the output folder. */
export async function playScene(page: Page, options: PlayOptions): Promise<PlayResult> {
  const { scene, script, scriptName, outDir } = options;
  const now = options.now ?? Date.now;
  const started = now();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'frames'), { recursive: true });

  const driver = await openScene(page, options.baseUrl, scene, script);
  const run = await runScript(driver, script);
  const events = await driver.events(run.startTick).catch(() => []);

  const { frames } = run;
  const grid = script.sheet;
  // The frames' own size, not the viewport's: a screenshot is in device pixels.
  const source = cropRect(await frameSize(frames[0]?.png), grid.crop);
  const labels = frames.map((frame, i) => tileLabel(frame, i, script));
  const files: string[] = [];
  frames.forEach((frame, i) => {
    writeFileSync(join(outDir, frameFile(i)), frame.png);
  });
  const sheets = sheetCount(frames.length, grid);
  for (let sheet = 0; sheet < sheets; sheet++) {
    const { from, to } = sheetRange(frames.length, grid, sheet);
    const header =
      `${scene} · ${basename(scriptName)} · sheet ${String(sheet + 1)}/${String(sheets)} · ` +
      `a frame every ${String(script.sampleEveryTicks)} ticks (${(script.sampleEveryTicks / SIM_HZ).toFixed(2)} s) · read left to right`;
    const { png } = await composeSheet(
      frames.slice(from, to).map((frame) => frame.png),
      labels.slice(from, to),
      header,
      grid,
      source,
    );
    writeFileSync(join(outDir, sheetFile(sheet)), png);
    files.push(sheetFile(sheet));
  }
  if (frames.length > 0) {
    const delays = frames.map((frame, i) => {
      const next = frames[i + 1];
      return next === undefined ? 1000 : ((next.tick - frame.tick) / SIM_HZ) * 1000;
    });
    const gif = await composeGif(
      frames.map((frame) => frame.png),
      labels,
      delays,
      GIF_WIDTH,
      source,
    );
    writeFileSync(join(outDir, GIF_FILE), gif);
    files.push(GIF_FILE);
  }

  const timeline = buildTimeline({
    scene,
    script: scriptName,
    hz: SIM_HZ,
    sampleEveryTicks: script.sampleEveryTicks,
    tilesPerSheet: grid.columns * grid.rows,
    samples: frames,
    events,
    failure: run.failure,
  });
  writeFileSync(join(outDir, 'timeline.json'), `${JSON.stringify(timeline, null, 2)}\n`);
  files.push('timeline.json', 'summary.md', `frames/ (${String(frames.length)} full-size frames)`);
  writeFileSync(
    join(outDir, 'summary.md'),
    renderSummary({
      timeline,
      ...(script.description === undefined ? {} : { description: script.description }),
      wallSeconds: (now() - started) / 1000,
      files,
    }),
  );
  return { timeline, files };
}

/** What the command line needs from the machine; stood in for in tests. */
export interface PlayDeps {
  /** Builds the production bundle into dist/. */
  build(): Promise<void>;
  /** Serves dist/ on a free port. */
  serve(): Promise<{ url: string; close(): Promise<void> }>;
  /** A headless Chromium page. */
  browse(): Promise<{ page: Page; close(): Promise<void> }>;
  log(line: string): void;
  error(line: string): void;
}

/** Runs the command line; returns the exit code (0 clean, 1 failed step or console errors, 2 usage). */
export async function main(argv: readonly string[], deps: PlayDeps): Promise<number> {
  let values: { scene?: string; script?: string; out?: string; url?: string; 'no-build'?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        scene: { type: 'string' },
        script: { type: 'string' },
        out: { type: 'string' },
        url: { type: 'string' },
        'no-build': { type: 'boolean' },
      },
    }));
  } catch (error) {
    deps.error(`${(error as Error).message}\n${USAGE}`);
    return 2;
  }
  if (values.script === undefined) {
    deps.error(USAGE);
    return 2;
  }
  let doc: unknown;
  try {
    doc = JSON.parse(readFileSync(values.script, 'utf8'));
  } catch (error) {
    deps.error(`${values.script}: ${(error as Error).message}`);
    return 2;
  }
  const parsed = parsePlayScript(doc);
  if (!parsed.ok) {
    deps.error(
      `${values.script} is not a valid play script:\n${parsed.errors.map((e) => `  ${e}`).join('\n')}`,
    );
    return 2;
  }
  const scene = values.scene ?? parsed.script.scene;
  if (scene === undefined) {
    deps.error(`no scene: pass --scene <id> or set "scene" in the script\n${USAGE}`);
    return 2;
  }
  const outDir = resolve(
    values.out ?? join(OUTPUT_ROOT, `${scene}-${basename(values.script, '.json')}`),
  );

  let server: { url: string; close(): Promise<void> } | undefined;
  let baseUrl = values.url;
  if (baseUrl === undefined) {
    if (values['no-build'] !== true) {
      deps.log('building the production bundle (skip with --no-build or --url)');
      await deps.build();
    }
    server = await deps.serve();
    baseUrl = server.url;
  }
  try {
    const browser = await deps.browse();
    try {
      deps.log(`playing ${scene} from ${values.script} at ${baseUrl}`);
      const { timeline, files } = await playScene(browser.page, {
        baseUrl,
        scene,
        script: parsed.script,
        scriptName: values.script,
        outDir,
      });
      deps.log(`wrote ${outDir}`);
      for (const file of files) deps.log(`  ${file}`);
      let code = 0;
      if (timeline.errors > 0) {
        deps.error(`${String(timeline.errors)} console error(s) recorded; see summary.md`);
        code = 1;
      }
      if (timeline.failure !== null) {
        deps.error(`FAILED at step ${timeline.failure.step}: ${timeline.failure.reason}`);
        code = 1;
      }
      return code;
    } finally {
      await browser.close();
    }
  } catch (error) {
    deps.error((error as Error).message);
    return 1;
  } finally {
    await server?.close();
  }
}
