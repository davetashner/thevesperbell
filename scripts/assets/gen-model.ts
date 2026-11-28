// The local image-to-3D runner behind `pnpm asset:gen-model` (mw-e37.436): one flat reference image in,
// a versioned candidate out (assets/_incoming/<id>/vN.glb + vN.json), generated on this machine.
//   1. the backend's Python (its own venv under ~/llm/3d) turns the image into a raw mesh;
//   2. headless Blender (scripts/assets/py/reduce_glb.py) decimates it to the style bible §13.2
//      triangle budget of its class and bakes its colour onto one texture → vN.glb;
//   3. the import pipeline (pnpm assets:build --candidate) builds vN.runtime.glb beside it;
//   4. the turntable (pnpm asset:turntable) renders the runtime file and its stats are checked
//      against the class budget.
// Every process, the build and the turntable are injected, so the decisions here are unit tested
// without a GPU; docs/research/local-image-to-3d.md has the install, weights and licences.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { getBounds } from '@gltf-transform/core';
import { countTriangles, nodeIo, textureSizes } from '../../src/tools/assets/build/pipeline.ts';
import { nextVersion, type Spawn } from './gen-image.ts';

/** One local image-to-3D model the runner can drive. */
export interface Backend {
  /** The runner's name for it (`--backend`). */
  readonly id: string;
  /** Python wrapper under scripts/assets/py/; its last stdout line is JSON with "mesh". */
  readonly script: string;
  /** The venv's python, relative to the 3D root (~/llm/3d). */
  readonly python: string;
  /** Extra arguments for the wrapper. */
  readonly args: readonly string[];
  /** The port's repo and the weights it loads, for the provenance. */
  readonly port: string;
  readonly weights: string;
  readonly licence: string;
  /**
   * False when the licence does not allow shipping its outputs to every player (Hunyuan's excludes
   * the EU, UK and South Korea); the runner still runs it, for evaluation, and says so loudly.
   */
  readonly shippable: boolean;
}

export const BACKENDS: Readonly<Record<string, Backend>> = {
  hunyuan21: {
    id: 'hunyuan21',
    script: 'scripts/assets/py/hunyuan_gen.py',
    python: 'venvs/hunyuan21/bin/python',
    args: ['--preset', 'low'],
    port: 'github.com/VladimirTalyzin/hunyuan3d-2.1-mac-rocm',
    weights: 'tencent/Hunyuan3D-2.1',
    licence: 'Tencent Hunyuan 3D 2.1 Community License (excludes EU, UK, South Korea)',
    shippable: false,
  },
  trellis2: {
    id: 'trellis2',
    script: 'scripts/assets/py/trellis_gen.py',
    python: 'src/trellis-mac/.venv/bin/python',
    args: [],
    port: 'github.com/shivampkumar/trellis-mac',
    weights: 'microsoft/TRELLIS.2-4B',
    licence: 'MIT (TRELLIS.2 weights); DINOv3 License (image encoder)',
    shippable: true,
  },
};

/** A style bible §13.2 asset class: the LOD0 triangle range the reduced model must land in. */
export interface ModelClass {
  readonly id: string;
  readonly minTriangles: number;
  readonly maxTriangles: number;
}

export const CLASSES: Readonly<Record<string, ModelClass>> = {
  small: { id: 'small', minTriangles: 50, maxTriangles: 400 },
  medium: { id: 'medium', minTriangles: 400, maxTriangles: 2000 },
  large: { id: 'large', minTriangles: 2000, maxTriangles: 5000 },
  arch: { id: 'arch', minTriangles: 1, maxTriangles: 1500 },
};

/** The decimation target: 5 % under the class ceiling, so the meshopt pass cannot tip it over. */
export const targetTriangles = (cls: ModelClass): number => Math.floor(cls.maxTriangles * 0.95);

/** What the turntable measured for one model (scripts/assets/turntable-cli.ts stats.json). */
export interface TurntableStats {
  readonly tris: number;
  readonly materials: number;
  readonly textures: readonly string[];
  readonly size: readonly number[];
}

/** The class budget verdict for one model: [] when it passes. */
export function budgetProblems(stats: TurntableStats, cls: ModelClass): string[] {
  const problems: string[] = [];
  if (stats.tris > cls.maxTriangles) problems.push(`${String(stats.tris)} triangles > ${String(cls.maxTriangles)}`);
  if (stats.tris < cls.minTriangles) problems.push(`${String(stats.tris)} triangles < ${String(cls.minTriangles)}`);
  if (stats.materials > 1) problems.push(`${String(stats.materials)} materials > 1`);
  for (const size of stats.textures) {
    if (size.split('x').some((side) => Number(side) > 512)) problems.push(`texture ${size} > 512`);
  }
  return problems;
}

/**
 * The turntable's numbers for a GLB, read in Node with gltf-transform (no browser): triangles drawn,
 * materials, texture sizes and the scene's bounds in metres, rounded as the turntable rounds them.
 */
export async function glbStats(path: string): Promise<TurntableStats> {
  const doc = await (await nodeIo()).read(path);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const { min, max } = scene === undefined ? { min: [0, 0, 0], max: [0, 0, 0] } : getBounds(scene);
  return {
    tris: countTriangles(doc),
    materials: root.listMaterials().length,
    textures: textureSizes(doc),
    size: max.map((v, i) => +(v - Number(min[i])).toFixed(2)),
  };
}

/** The JSON object on the last line of a process's output that has one, or throws. */
export function lastJson(output: string, what: string): Record<string, unknown> {
  const line = output
    .split('\n')
    .map((l) => l.trim())
    .reverse()
    .find((l) => l.startsWith('{') && l.endsWith('}'));
  if (line === undefined) throw new Error(`${what} printed no JSON result:\n${output}`);
  return JSON.parse(line) as Record<string, unknown>;
}

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

export interface Deps {
  readonly spawn: Spawn;
  /** pnpm assets:build --candidate <file>; returns its report lines. */
  readonly build: (file: string) => Promise<string[]>;
  /** pnpm asset:turntable <out dir> <model>; returns its exit code. */
  readonly turntable: (args: readonly string[]) => Promise<number>;
  readonly now: () => Date;
  /** Where the venvs, port clones and weights live (~/llm/3d). */
  readonly root3d: string;
  /** The Blender executable. */
  readonly blender: string;
  readonly log: (line: string) => void;
}

export interface GenerateOptions {
  readonly image: string;
  readonly assetId: string;
  readonly cls: ModelClass;
  readonly backend: Backend;
  readonly seed: number;
  /** Height in metres to scale the model to; undefined keeps the generator's unit box. */
  readonly height?: number | undefined;
  readonly textureSize: number;
  /** assets/_incoming (or another staging root). */
  readonly incoming: string;
}

export interface Candidate {
  readonly version: number;
  readonly glb: string;
  readonly runtime: string;
  readonly sidecar: string;
  readonly stats: TurntableStats;
  readonly problems: readonly string[];
}

const seconds = (from: Date, to: Date): number => Math.round((to.getTime() - from.getTime()) / 100) / 10;

/** Generates, reduces, builds and turntables one candidate as the next free vN, never overwriting. */
export async function generateModel(options: GenerateOptions, deps: Deps): Promise<Candidate> {
  const { backend, cls, assetId } = options;
  if (!existsSync(options.image)) throw new Error(`${options.image} does not exist`);
  if (!backend.shippable) {
    deps.log(`warning: ${backend.id} is ${backend.licence}; its output is for evaluation, not for shipping`);
  }
  const dir = join(options.incoming, assetId);
  mkdirSync(dir, { recursive: true });
  const version = nextVersion(dir);
  const stem = join(dir, `v${String(version)}`);
  const rawDir = `${stem}.raw`;
  const input = `${stem}.input${extname(options.image)}`;
  copyFileSync(options.image, input);
  const env = { ...process.env, HF_HOME: join(deps.root3d, 'hf'), HF_HUB_DISABLE_TELEMETRY: '1' };

  const started = deps.now();
  deps.log(`${assetId} v${String(version)}: ${backend.id}, seed ${String(options.seed)}, class ${cls.id}`);
  const gen = await deps.spawn(
    join(deps.root3d, backend.python),
    [backend.script, input, rawDir, '--seed', String(options.seed), ...backend.args],
    env,
  );
  if (gen.code !== 0) throw new Error(`${backend.id} failed (exit ${String(gen.code)}):\n${gen.output}`);
  const raw = lastJson(gen.output, backend.id);
  const mesh = String(raw['mesh']);
  if (!existsSync(mesh)) throw new Error(`${backend.id} reported ${mesh}, which does not exist`);
  const generated = deps.now();

  const glb = `${stem}.glb`;
  const reduceArgs = ['--background', '--factory-startup', '--python', 'scripts/assets/py/reduce_glb.py', '--'];
  reduceArgs.push(mesh, glb, '--tris', String(targetTriangles(cls)), '--texture', String(options.textureSize));
  if (options.height !== undefined) reduceArgs.push('--height', String(options.height));
  const reduce = await deps.spawn(deps.blender, reduceArgs, env);
  if (reduce.code !== 0 || !existsSync(glb)) {
    throw new Error(`Blender reduction failed (exit ${String(reduce.code)}):\n${reduce.output}`);
  }
  const reduced = lastJson(reduce.output, 'reduce_glb.py');
  const reducedAt = deps.now();

  for (const line of await deps.build(glb)) deps.log(line);
  const runtime = `${stem}.runtime.glb`;
  const turntableDir = `${stem}.turntable`;
  const code = await deps.turntable([turntableDir, runtime]);
  if (code !== 0) throw new Error(`turntable failed for ${runtime} (exit ${String(code)})`);
  const all = JSON.parse(readFileSync(join(turntableDir, 'stats.json'), 'utf8')) as Record<string, TurntableStats>;
  const stats = all[basename(runtime, '.glb')];
  if (stats === undefined) throw new Error(`${turntableDir}/stats.json has no entry for ${runtime}`);
  const problems = budgetProblems(stats, cls);
  const finished = deps.now();

  const provenance = {
    assetId,
    version,
    image: options.image,
    imageSha256: sha256(readFileSync(input)),
    tool: `${backend.id} (local, ${backend.port})`,
    weights: backend.weights,
    licence: backend.licence,
    shippable: backend.shippable,
    seed: options.seed,
    class: cls.id,
    budget: [cls.minTriangles, cls.maxTriangles],
    rawTriangles: raw['rawTriangles'] ?? reduced['inputTriangles'],
    reducedTriangles: reduced['outputTriangles'],
    runtimeTriangles: stats.tris,
    textureSize: options.textureSize,
    sizeMetres: stats.size,
    seconds: {
      generate: seconds(started, generated),
      reduce: seconds(generated, reducedAt),
      buildAndTurntable: seconds(reducedAt, finished),
    },
    budgetProblems: problems,
    date: started.toISOString(),
    glbSha256: sha256(readFileSync(glb)),
  };
  const sidecar = `${stem}.json`;
  writeFileSync(sidecar, `${JSON.stringify(provenance, null, 2)}\n`, { flag: 'wx' });
  deps.log(
    problems.length === 0
      ? `${glb}: ${String(stats.tris)} tris, within the ${cls.id} budget; turntable in ${turntableDir}`
      : `${glb}: over the ${cls.id} budget: ${problems.join('; ')}`,
  );
  return { version, glb, runtime, sidecar, stats, problems };
}
