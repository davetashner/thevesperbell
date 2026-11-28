// Entry point: node scripts/assets/gen-model-cli.ts <image> <asset id> [options]
//
// Turns one flat reference image (an approved sheet crop from pnpm asset:crop) into a game-budget
// model candidate on this machine: assets/_incoming/<id>/vN.glb + vN.json provenance, vN.runtime.glb
// from the import pipeline and a vN.turntable/ render with stats (docs/research/local-image-to-3d.md).
//   --class C      small | medium | large | arch: the style bible §13.2 triangle budget (default medium)
//   --backend ID   hunyuan21 or trellis2 (default hunyuan21; see the report for licences)
//   --seed N       generator seed (default random)
//   --height M     scale the model to M metres tall (default: the generator's unit box)
//   --texture N    baked texture size (default 512)
// The venvs, port clones and weights live under GEN3D_ROOT (default ~/llm/3d); Blender comes from
// BLENDER (default `blender` on PATH, from `brew install --cask blender`).
import { randomInt } from 'node:crypto';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { spawnProcess } from './gen-image.ts';
import { BACKENDS, CLASSES, generateModel, type Deps } from './gen-model.ts';

const USAGE =
  'usage: gen-model-cli.ts <image> <asset id> [--class small|medium|large|arch] [--backend hunyuan21|trellis2] [--seed N] [--height M] [--texture N]';

/** The real processes, import pipeline, turntable, clock and folders. */
export function defaultDeps(env: NodeJS.ProcessEnv = process.env): Deps {
  return {
    spawn: spawnProcess,
    // buildCandidate joins the file onto the repo root, so an absolute --incoming path goes in relative.
    build: async (file) =>
      (await import('../../src/tools/assets/build/build.ts')).buildCandidate(process.cwd(), relative(process.cwd(), file)),
    turntable: async (args) => (await import('./turntable-cli.ts')).main(args),
    now: () => new Date(),
    root3d: env['GEN3D_ROOT'] ?? join(homedir(), 'llm', '3d'),
    blender: env['BLENDER'] ?? 'blender',
    log: (line) => {
      console.log(line);
    },
  };
}

/** Runs the CLI; returns the exit code: 0 within budget, 1 failed or over budget, 2 bad usage. */
export async function main(argv: readonly string[], deps: Deps = defaultDeps()): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        class: { type: 'string', default: 'medium' },
        backend: { type: 'string', default: 'hunyuan21' },
        seed: { type: 'string' },
        height: { type: 'string' },
        texture: { type: 'string', default: '512' },
        incoming: { type: 'string', default: 'assets/_incoming' },
      },
    });
  } catch (err) {
    console.error(`${(err as Error).message}\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [image, assetId] = positionals;
  const cls = CLASSES[values.class];
  const backend = BACKENDS[values.backend];
  if (image === undefined || assetId === undefined || positionals.length > 2) {
    console.error(USAGE);
    return 2;
  }
  if (cls === undefined || backend === undefined) {
    console.error(
      cls === undefined
        ? `unknown --class ${values.class}; one of ${Object.keys(CLASSES).join(', ')}`
        : `unknown --backend ${values.backend}; one of ${Object.keys(BACKENDS).join(', ')}`,
    );
    return 2;
  }
  try {
    const candidate = await generateModel(
      {
        image,
        assetId,
        cls,
        backend,
        seed: values.seed === undefined ? randomInt(2 ** 31) : Number(values.seed),
        height: values.height === undefined ? undefined : Number(values.height),
        textureSize: Number(values.texture),
        incoming: values.incoming,
      },
      deps,
    );
    return candidate.problems.length === 0 ? 0 : 1;
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
}

if (process.argv[1]?.endsWith('gen-model-cli.ts') === true) {
  process.exitCode = await main(process.argv.slice(2));
}
