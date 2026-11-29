import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageDriver } from './driver';
import type { PlayEvent, Timeline } from './timeline';

const frame = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#336699' } })
  .png()
  .toBuffer();

/** The page behind the stand-in driver: a sim from tick 200 and what the page reported. */
const world: {
  now: number;
  events: PlayEvent[] | Error;
  opened: unknown[];
  noCapture: boolean;
  fail?: Error;
} = {
  noCapture: false,
  now: 200,
  events: [],
  opened: [],
};
const driver: PageDriver = {
  advance: (ticks) => Promise.resolve((world.now += ticks)),
  tick: () => Promise.resolve(world.now),
  capture: () => (world.noCapture ? Promise.reject(new Error('no page')) : Promise.resolve(frame)),
  dataset: () =>
    Promise.resolve({
      player: JSON.stringify({ tick: world.now, combat: { stamina: 250 - world.now } }),
    }),
  frameTimes: () => Promise.resolve([5]),
  key: () => Promise.resolve(),
  mouse: () => Promise.resolve(),
  look: () => Promise.resolve(),
  console: () => Promise.resolve(),
  events: () =>
    world.events instanceof Error ? Promise.reject(world.events) : Promise.resolve(world.events),
};
vi.mock('./driver.ts', async (original) => ({
  ...(await original<typeof import('./driver')>()),
  openScene: (...args: unknown[]) => {
    world.opened.push(args.slice(1, 3));
    return world.fail === undefined ? Promise.resolve(driver) : Promise.reject(world.fail);
  },
}));

const { main, playScene, USAGE, OUTPUT_ROOT, GIF_FILE } = await import('./play');
const { parsePlayScript } = await import('./script');

const dir = mkdtempSync(join(tmpdir(), 'play-'));
const page = {} as Page;

function scriptFile(name: string, doc: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, typeof doc === 'string' ? doc : JSON.stringify(doc));
  return path;
}

const SWING = {
  description: 'Swings once.',
  scene: 'combat-sandbox',
  sampleEveryTicks: 10,
  probes: { stamina: 'player.combat.stamina' },
  sheet: { columns: 2, rows: 2, tileWidth: 160, label: ['stamina'] },
  steps: [{ do: 'click' }, { do: 'wait', ticks: 40 }, { do: 'snapshot', label: 'after' }],
};

function deps() {
  const out = {
    lines: [] as string[],
    errors: [] as string[],
    built: 0,
    served: 0,
    closed: [] as string[],
    build: () => {
      out.built++;
      return Promise.resolve();
    },
    serve: () => {
      out.served++;
      return Promise.resolve({
        url: 'http://127.0.0.1:4391/',
        close: () => Promise.resolve(void out.closed.push('server')),
      });
    },
    browse: () =>
      Promise.resolve({ page, close: () => Promise.resolve(void out.closed.push('browser')) }),
    log: (line: string) => void out.lines.push(line),
    error: (line: string) => void out.errors.push(line),
  };
  return out;
}

beforeEach(() => {
  world.now = 200;
  world.events = [];
  world.opened = [];
  world.noCapture = false;
  delete world.fail;
});

describe('playScene', () => {
  it('writes sheets, the GIF, the frames, timeline.json and summary.md, replacing an older run', async () => {
    const parsed = parsePlayScript(SWING);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    const outDir = join(dir, 'out-a');
    world.events = [{ tick: 3, kind: 'cue', text: 'sfx-swing' }];
    const clock = [1000, 3500];
    const options = {
      baseUrl: 'http://x',
      scene: 'combat-sandbox',
      script: parsed.script,
      scriptName: 'examples/swing.json',
      outDir,
      now: () => clock.shift() ?? 0,
    };
    await playScene(page, { ...options, now: () => 0 });
    writeFileSync(join(outDir, 'stale.txt'), 'old');
    world.now = 200;
    const { timeline, files } = await playScene(page, options);

    // Samples at 0, 10, 20, 30, 40 and the snapshot at 42: six frames on two 2×2 sheets.
    expect(timeline.samples.map((s) => s.tick)).toEqual([0, 10, 20, 30, 40, 42]);
    expect(files).toEqual([
      'sheet-01.png',
      'sheet-02.png',
      GIF_FILE,
      'timeline.json',
      'summary.md',
      'frames/ (6 full-size frames)',
    ]);
    expect(readdirSync(outDir).sort()).toEqual([
      'frames',
      'run.gif',
      'sheet-01.png',
      'sheet-02.png',
      'summary.md',
      'timeline.json',
    ]);
    expect(readdirSync(join(outDir, 'frames'))).toHaveLength(6);
    const first = await sharp(join(outDir, 'sheet-01.png')).metadata();
    const second = await sharp(join(outDir, 'sheet-02.png')).metadata();
    expect([first.width, second.width]).toEqual([338, 338]);
    // Four tiles in two rows, then the last two in one.
    expect([first.height, second.height]).toEqual([270, 150]);
    const gif = await sharp(join(outDir, GIF_FILE), { animated: true }).metadata();
    expect(gif.pages).toBe(6);
    expect(gif.delay).toEqual([170, 170, 170, 170, 30, 1000]);

    const written = JSON.parse(readFileSync(join(outDir, 'timeline.json'), 'utf8')) as Timeline;
    expect(written).toEqual(timeline);
    expect(written.samples[1]).toMatchObject({
      tick: 10,
      probes: { stamina: 40 },
      cues: ['sfx-swing'],
      sheet: 'sheet-01.png',
      tile: 2,
      frameMs: { frames: 1, avgMs: 5, maxMs: 5 },
    });
    expect(written.samples[5]).toMatchObject({ label: 'after', sheet: 'sheet-02.png', tile: 2 });
    expect(JSON.stringify(written)).not.toContain('"png"');
    const summary = readFileSync(join(outDir, 'summary.md'), 'utf8');
    expect(summary).toContain('Swings once.');
    expect(summary).toContain('42 sim ticks (0.70 s of game time), 2.5 s to run');
    expect(summary).toContain('- `sheet-02.png`');
    expect(world.opened.at(-1)).toEqual(['http://x', 'combat-sandbox']);
  });

  it('still writes the frames when the page’s events cannot be read, and no sheet when there is no frame', async () => {
    const parsed = parsePlayScript({ scene: 'testbed', steps: [{ do: 'wait', ticks: 3 }] });
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    world.events = new Error('page closed');
    const outDir = join(dir, 'out-b');
    const base = {
      baseUrl: 'http://x',
      scene: 'testbed',
      script: parsed.script,
      scriptName: 's.json',
      outDir,
    };
    const { timeline, files } = await playScene(page, base);
    expect(timeline.samples.map((s) => s.label)).toEqual([undefined, 'end']);
    expect(files).toContain('sheet-01.png');
    expect(readFileSync(join(outDir, 'summary.md'), 'utf8')).not.toContain('undefined');

    world.noCapture = true;
    const none = await playScene(page, base);
    expect(none.files).toEqual(['timeline.json', 'summary.md', 'frames/ (0 full-size frames)']);
    expect(none.timeline.failure).toEqual({ step: 'start', reason: 'no page' });
  });
});

describe('pnpm play', () => {
  it('AC-4: a clean run builds, serves, plays, writes the folder and exits 0', async () => {
    const d = deps();
    const out = join(dir, 'cli-a');
    const script = scriptFile('swing.json', SWING);
    await expect(main(['--script', script, '--out', out], d)).resolves.toBe(0);
    expect([d.built, d.served]).toEqual([1, 1]);
    expect(d.closed).toEqual(['browser', 'server']);
    expect(world.opened).toEqual([['http://127.0.0.1:4391/', 'combat-sandbox']]);
    expect(d.errors).toEqual([]);
    expect(d.lines).toContain(`wrote ${out}`);
    expect(d.lines).toContain('  sheet-01.png');
    for (const file of ['sheet-01.png', GIF_FILE, 'timeline.json', 'summary.md']) {
      expect(existsSync(join(out, file)), file).toBe(true);
    }
  });

  it('--url plays against a running build without building or serving; --scene wins over the script', async () => {
    const d = deps();
    const script = scriptFile('swing.json', SWING);
    await expect(
      main(
        [
          '--script',
          script,
          '--scene',
          'testbed',
          '--url',
          'http://127.0.0.1:5000',
          '--out',
          join(dir, 'cli-b'),
        ],
        d,
      ),
    ).resolves.toBe(0);
    expect([d.built, d.served]).toEqual([0, 0]);
    expect(d.closed).toEqual(['browser']);
    expect(world.opened).toEqual([['http://127.0.0.1:5000', 'testbed']]);
  });

  it('--no-build serves the bundle that is there; the default folder is play-output/<scene>-<script>', async () => {
    const d = deps();
    const script = scriptFile('swing.json', SWING);
    const cwd = process.cwd();
    process.chdir(dir);
    try {
      await expect(main(['--script', script, '--no-build'], d)).resolves.toBe(0);
    } finally {
      process.chdir(cwd);
    }
    expect([d.built, d.served]).toEqual([0, 1]);
    const out = resolve(dir, OUTPUT_ROOT, 'combat-sandbox-swing');
    expect(
      d.lines.some(
        (line) =>
          line.startsWith('wrote ') && line.endsWith(join(OUTPUT_ROOT, 'combat-sandbox-swing')),
      ),
    ).toBe(true);
    expect(existsSync(join(out, 'summary.md'))).toBe(true);
  });

  it('AC-5: a failed step still writes the folder and exits 1 naming the step', async () => {
    const d = deps();
    const out = join(dir, 'cli-c');
    const script = scriptFile('never.json', {
      ...SWING,
      steps: [
        { do: 'wait', ticks: 10 },
        { do: 'waitFor', until: { probe: 'stamina', op: '>', value: 1000 }, timeoutTicks: 20 },
      ],
    });
    await expect(main(['--script', script, '--out', out], d)).resolves.toBe(1);
    expect(d.errors).toEqual([
      'FAILED at step 1: waitFor: timed out after 20 ticks waiting for stamina > 1000 (last value: 20)',
    ]);
    expect(readdirSync(join(out, 'frames'))).toHaveLength(4);
    expect(existsSync(join(out, 'sheet-01.png'))).toBe(true);
    expect(readFileSync(join(out, 'summary.md'), 'utf8')).toContain(
      'FAILED at step 1: waitFor: timed out',
    );
    expect(d.closed).toEqual(['browser', 'server']);
  });

  it('exits 1 when console errors were recorded', async () => {
    const d = deps();
    world.events = [
      { tick: 1, kind: 'error', text: 'boom' },
      { tick: 2, kind: 'warning', text: 'hm' },
    ];
    await expect(
      main(['--script', scriptFile('swing.json', SWING), '--out', join(dir, 'cli-d')], d),
    ).resolves.toBe(1);
    expect(d.errors).toEqual(['1 console error(s) recorded; see summary.md']);
  });

  it('exits 1 and stops the server when the scene cannot be opened', async () => {
    const d = deps();
    world.fail = new Error('scene "nope" did not start');
    await expect(
      main(['--script', scriptFile('swing.json', SWING), '--out', join(dir, 'cli-e')], d),
    ).resolves.toBe(1);
    expect(d.errors).toEqual(['scene "nope" did not start']);
    expect(d.closed).toEqual(['browser', 'server']);
  });

  it('AC-1: exits 2 before any browser starts on bad arguments or a bad script, naming the step', async () => {
    const d = deps();
    await expect(main([], d)).resolves.toBe(2);
    await expect(main(['--frames', '3'], d)).resolves.toBe(2);
    await expect(main(['--script', join(dir, 'missing.json')], d)).resolves.toBe(2);
    await expect(main(['--script', scriptFile('broken.json', '{nope')], d)).resolves.toBe(2);
    await expect(
      main(
        [
          '--script',
          scriptFile('bad.json', { scene: 'x', steps: [{ do: 'wait', ticks: 1 }, { do: 'jump' }] }),
        ],
        d,
      ),
    ).resolves.toBe(2);
    await expect(
      main(['--script', scriptFile('sceneless.json', { steps: [{ do: 'wait', ticks: 1 }] })], d),
    ).resolves.toBe(2);
    expect(d.errors[0]).toBe(USAGE);
    expect(d.errors[1]).toContain("Unknown option '--frames'");
    expect(d.errors[1]).toContain(USAGE);
    expect(d.errors[2]).toContain('missing.json: ENOENT');
    expect(d.errors[3]).toContain('broken.json: ');
    expect(d.errors[4]).toMatch(
      /bad\.json is not a valid play script:\n {2}step 1: unknown step type "jump"/,
    );
    expect(d.errors[5]).toContain('no scene: pass --scene <id> or set "scene" in the script');
    expect([d.built, d.served, d.closed.length]).toEqual([0, 0, 0]);
  });
});
