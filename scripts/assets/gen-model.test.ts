// The local image-to-3D runner with the model process, Blender, the import pipeline and the turntable
// stood in for (mw-e37.436): spawn arguments, versioning without overwriting, provenance, the class
// budget verdict, every failure path and the CLI's exit codes.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Spawn, SpawnResult } from './gen-image';
import {
  BACKENDS,
  budgetProblems,
  CLASSES,
  generateModel,
  lastJson,
  targetTriangles,
  type Deps,
  type GenerateOptions,
  type TurntableStats,
} from './gen-model';

const buildCandidate = vi.fn((_root: string, file: string) => Promise.resolve([`built ${file}`]));
vi.mock('../../src/tools/assets/build/build.ts', () => ({ buildCandidate }));
vi.mock('./turntable-cli.ts', () => ({ main: vi.fn(() => Promise.resolve(0)) }));

const cli = await import('./gen-model-cli');
const { spawnProcess } = await import('./gen-image');

const HUNYUAN = BACKENDS['hunyuan21'];
const TRELLIS = BACKENDS['trellis2'];
const SMALL = CLASSES['small'];
const ARCH = CLASSES['arch'];
if (HUNYUAN === undefined || TRELLIS === undefined || SMALL === undefined || ARCH === undefined) {
  throw new Error('missing backend or class');
}

const tmp = (): string => mkdtempSync(join(tmpdir(), 'gen-model-'));

interface Call {
  command: string;
  args: readonly string[];
  env: NodeJS.ProcessEnv;
}

interface FakeOptions {
  genCode?: number;
  genJson?: string | null;
  writeMesh?: boolean;
  blenderCode?: number;
  writeGlb?: boolean;
}

/** A spawn that plays the model wrapper (python) and Blender, writing the files they would. */
function fakeSpawn(calls: Call[], o: FakeOptions = {}): Spawn {
  return (command, args, env) => {
    calls.push({ command, args, env });
    let result: SpawnResult;
    if (command.endsWith('python')) {
      const mesh = join(String(args[2]), 'mesh.obj');
      if (o.writeMesh ?? true) {
        mkdirSync(String(args[2]), { recursive: true });
        writeFileSync(mesh, 'obj');
      }
      const json = o.genJson === undefined ? JSON.stringify({ mesh, rawTriangles: 400000 }) : o.genJson;
      result = { code: o.genCode ?? 0, output: `loading\n${json ?? ''}\n` };
    } else {
      const sep = args.indexOf('--');
      if (o.writeGlb ?? true) writeFileSync(String(args[sep + 2]), 'glb');
      result = {
        code: o.blenderCode ?? 0,
        output: `{"inputTriangles": 123456, "outputTriangles": 380, "texture": 512}\nBlender quit\n`,
      };
    }
    return Promise.resolve(result);
  };
}

const STATS: TurntableStats = { tris: 380, materials: 1, textures: ['512x512'], size: [0.6, 1, 0.6] };

function deps(over: Partial<Deps> = {}, stats: TurntableStats | null = STATS): Deps & { lines: string[]; built: string[] } {
  const lines: string[] = [];
  const built: string[] = [];
  let t = Date.parse('2026-11-28T14:00:00Z');
  return {
    spawn: fakeSpawn([]),
    build: (file) => {
      built.push(file);
      writeFileSync(file.replace(/\.glb$/, '.runtime.glb'), 'runtime');
      return Promise.resolve([`${file}: built`]);
    },
    turntable: ([dir, model]) => {
      mkdirSync(String(dir), { recursive: true });
      const entry = stats === null ? {} : { [basename(String(model), '.glb')]: stats };
      writeFileSync(join(String(dir), 'stats.json'), JSON.stringify(entry));
      return Promise.resolve(0);
    },
    now: () => new Date((t += 2000)),
    root3d: '/r3d',
    blender: '/bin/blender',
    log: (line) => lines.push(line),
    lines,
    built,
    ...over,
  };
}

function options(over: Partial<GenerateOptions> = {}): GenerateOptions {
  const dir = tmp();
  const image = join(dir, 'keg.png');
  writeFileSync(image, 'png');
  return {
    image,
    assetId: 'model-prop-keg-01',
    cls: SMALL,
    backend: HUNYUAN,
    seed: 7,
    textureSize: 512,
    incoming: join(dir, '_incoming'),
    ...over,
  } as GenerateOptions;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('gen-model runner', () => {
  it('AC-2: spawns the backend then Blender, versions vN without overwriting and writes provenance', async () => {
    const calls: Call[] = [];
    const d = deps({ spawn: fakeSpawn(calls) });
    const opts = options({ height: 0.9 });
    const first = await generateModel(opts, d);
    const second = await generateModel(opts, d);
    expect([first.version, second.version]).toEqual([1, 2]);
    const dir = join(opts.incoming, 'model-prop-keg-01');
    expect(first.glb).toBe(join(dir, 'v1.glb'));
    expect(second.sidecar).toBe(join(dir, 'v2.json'));
    expect(existsSync(join(dir, 'v1.input.png'))).toBe(true);

    const [gen, reduce] = calls;
    expect(gen?.command).toBe('/r3d/venvs/hunyuan21/bin/python');
    expect(gen?.args).toEqual([
      'scripts/assets/py/hunyuan_gen.py', join(dir, 'v1.input.png'), join(dir, 'v1.raw'), '--seed', '7', '--preset', 'low',
    ]); // prettier-ignore
    expect(gen?.env['HF_HOME']).toBe('/r3d/hf');
    expect(reduce?.command).toBe('/bin/blender');
    expect(reduce?.args).toEqual([
      '--background', '--factory-startup', '--python', 'scripts/assets/py/reduce_glb.py', '--',
      join(dir, 'v1.raw', 'mesh.obj'), join(dir, 'v1.glb'), '--tris', '380', '--texture', '512', '--height', '0.9',
    ]); // prettier-ignore
    expect(d.built).toEqual([join(dir, 'v1.glb'), join(dir, 'v2.glb')]);

    const sidecar = JSON.parse(readFileSync(first.sidecar, 'utf8')) as Record<string, unknown>;
    expect(sidecar).toMatchObject({
      assetId: 'model-prop-keg-01',
      version: 1,
      weights: 'tencent/Hunyuan3D-2.1',
      shippable: false,
      seed: 7,
      class: 'small',
      budget: [50, 400],
      rawTriangles: 400000,
      reducedTriangles: 380,
      runtimeTriangles: 380,
      sizeMetres: [0.6, 1, 0.6],
      seconds: { generate: 2, reduce: 2, buildAndTurntable: 2 },
      budgetProblems: [],
      date: '2026-11-28T14:00:02.000Z',
    });
    expect(String(sidecar['imageSha256'])).toMatch(/^[0-9a-f]{64}$/);
    expect(String(sidecar['glbSha256'])).toMatch(/^[0-9a-f]{64}$/);
    expect(first.problems).toEqual([]);
    expect(d.lines.some((l) => l.includes('within the small budget'))).toBe(true);
    expect(d.lines.some((l) => l.startsWith('warning: hunyuan21'))).toBe(true);
  });

  it('AC-2: a shippable backend gets no warning; raw triangles fall back to Blender’s count; no --height by default', async () => {
    const calls: Call[] = [];
    const json = JSON.stringify({ mesh: '' }).replace('""', '"MESH"');
    const spawn: Spawn = (command, args, env) => {
      const out = join(String(args[2]), 'out.glb');
      if (command.endsWith('python')) {
        mkdirSync(String(args[2]), { recursive: true });
        writeFileSync(out, 'glb');
      }
      return fakeSpawn(calls, { genJson: json.replace('MESH', out) })(command, args, env);
    };
    const d = deps({ spawn });
    const result = await generateModel(options({ backend: TRELLIS, cls: ARCH }), d);
    expect(calls[0]?.command).toBe('/r3d/src/trellis-mac/.venv/bin/python');
    expect(calls[1]?.args).not.toContain('--height');
    expect(calls[1]?.args).toContain('1425');
    expect(d.lines.some((l) => l.startsWith('warning'))).toBe(false);
    const sidecar = JSON.parse(readFileSync(result.sidecar, 'utf8')) as Record<string, unknown>;
    expect(sidecar['rawTriangles']).toBe(123456);
    expect(sidecar['shippable']).toBe(true);
  });

  it('AC-2: reports an over-budget candidate with its problems', async () => {
    const d = deps({}, { tris: 900, materials: 2, textures: ['1024x512'], size: [1, 1, 1] });
    const result = await generateModel(options(), d);
    expect(result.problems).toEqual(['900 triangles > 400', '2 materials > 1', 'texture 1024x512 > 512']);
    expect(d.lines.at(-1)).toContain('over the small budget');
  });

  it('fails clearly at each step', async () => {
    await expect(generateModel(options({ image: '/no/such.png' }), deps())).rejects.toThrow('does not exist');
    const fail = (o: FakeOptions): Deps => deps({ spawn: fakeSpawn([], o) });
    await expect(generateModel(options(), fail({ genCode: 1 }))).rejects.toThrow('hunyuan21 failed (exit 1)');
    await expect(generateModel(options(), fail({ genJson: null }))).rejects.toThrow('printed no JSON result');
    await expect(generateModel(options(), fail({ writeMesh: false }))).rejects.toThrow('which does not exist');
    await expect(generateModel(options(), fail({ blenderCode: 3 }))).rejects.toThrow('Blender reduction failed (exit 3)');
    await expect(generateModel(options(), fail({ writeGlb: false }))).rejects.toThrow('Blender reduction failed (exit 0)');
    const noTurntable = deps({ turntable: () => Promise.resolve(4) });
    await expect(generateModel(options(), noTurntable)).rejects.toThrow('turntable failed');
    await expect(generateModel(options(), deps({}, null))).rejects.toThrow('has no entry');
  });
});

describe('budgets and parsing', () => {
  it('AC-3: checks the §13.2 range, one material and 512 textures', () => {
    expect(budgetProblems(STATS, SMALL)).toEqual([]);
    expect(budgetProblems({ ...STATS, tris: 20 }, SMALL)).toEqual(['20 triangles < 50']);
    expect(budgetProblems({ ...STATS, tris: 1501 }, ARCH)).toEqual(['1501 triangles > 1500']);
  });

  it('aims 5 % under each class ceiling', () => {
    expect(Object.values(CLASSES).map(targetTriangles)).toEqual([380, 1900, 4750, 1425]);
  });

  it('reads the last JSON line of a process output', () => {
    expect(lastJson('{"a":1}\nnoise\n{"b":2}\nBlender quit\n', 'x')).toEqual({ b: 2 });
    expect(() => lastJson('nothing here', 'x')).toThrow('x printed no JSON result');
  });
});

describe('gen-model CLI', () => {
  const cliRun = async (argv: string[], d: Deps = deps()): Promise<number> => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    return cli.main(argv, d);
  };

  it('needs an image and an asset id, and a known class and backend', async () => {
    await expect(cliRun([])).resolves.toBe(2);
    await expect(cliRun(['a.png', 'b', 'c'])).resolves.toBe(2);
    await expect(cliRun(['a.png', 'b', '--class', 'huge'])).resolves.toBe(2);
    await expect(cliRun(['a.png', 'b', '--backend', 'meshy'])).resolves.toBe(2);
    await expect(cliRun(['a.png', 'b', '--class', '--height'])).resolves.toBe(2);
    await expect(cliRun(['a.png', 'b', '--colour', 'red'])).resolves.toBe(2);
  });

  it('runs one candidate with the options; 0 within budget, 1 over it or on failure', async () => {
    const opts = options();
    const calls: Call[] = [];
    const argv = [opts.image, 'model-prop-keg-01', '--class', 'small', '--incoming', opts.incoming];
    await expect(cliRun([...argv, '--seed', '5', '--height', '0.8'], deps({ spawn: fakeSpawn(calls) }))).resolves.toBe(0);
    expect(calls[0]?.args).toContain('5');
    expect(calls[1]?.args.slice(-2)).toEqual(['--height', '0.8']);
    const over = deps({}, { ...STATS, tris: 9000 });
    await expect(cliRun([...argv, '--backend', 'trellis2'], over)).resolves.toBe(1);
    await expect(cliRun(['/no/such.png', 'x', '--incoming', opts.incoming])).resolves.toBe(1);
    const sidecar = JSON.parse(readFileSync(join(opts.incoming, 'model-prop-keg-01', 'v2.json'), 'utf8')) as {
      seed: number;
      class: string;
    };
    expect(Number.isInteger(sidecar.seed)).toBe(true);
  });

  it('defaultDeps reads GEN3D_ROOT and BLENDER, falls back to ~/llm/3d and PATH, and wires the real steps', async () => {
    const set = cli.defaultDeps({ GEN3D_ROOT: '/g', BLENDER: '/b' });
    expect([set.root3d, set.blender]).toEqual(['/g', '/b']);
    const unset = cli.defaultDeps({});
    expect(unset.root3d.endsWith(join('llm', '3d'))).toBe(true);
    expect(unset.blender).toBe('blender');
    expect(unset.spawn).toBe(spawnProcess);
    expect(unset.now()).toBeInstanceOf(Date);
    await expect(unset.build(join(process.cwd(), 'assets/_incoming/x/v1.glb'))).resolves.toEqual([
      'built assets/_incoming/x/v1.glb',
    ]);
    await expect(unset.turntable(['out', 'm.glb'])).resolves.toBe(0);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    unset.log('hi');
    expect(log).toHaveBeenCalledWith('hi');
  });

  it('sets the exit code from main when run as a script', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.resetModules();
    const argv = process.argv;
    process.argv = ['node', 'scripts/assets/gen-model-cli.ts'];
    process.exitCode = 0;
    await import('./gen-model-cli');
    expect(process.exitCode).toBe(2);
    process.exitCode = 0;
    process.argv = argv;
  });
});
