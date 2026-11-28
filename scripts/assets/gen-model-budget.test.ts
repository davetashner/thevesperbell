// AC-3 (mw-e37.436), integration: a GLB that came out of the gen-model reduction step goes through the
// real import pipeline (assets:build --candidate) and its runtime file passes the style bible §13.2
// budget for its class, on the numbers the turntable reports.
//
// The fixture (tests/fixtures/gen-model/model-prop-barrel-fixture.glb, 38 KB) is scripts/assets/py/
// reduce_glb.py's output for a procedural 333k-triangle vertex-coloured barrel, reduced to the small
// class (--tris 380 --height 0.6). It is not a model output: the Hunyuan3D 2.1 meshes that pass the
// same budget locally (docs/research/local-image-to-3d.md) cannot be committed to this public repo,
// because that licence bars displaying its outputs in the EU, UK and South Korea.
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { buildCandidate } from '../../src/tools/assets/build/build';
import { nodeIo } from '../../src/tools/assets/build/pipeline';
import { budgetProblems, CLASSES, glbStats } from './gen-model';

const FIXTURE = 'tests/fixtures/gen-model/model-prop-barrel-fixture.glb';

describe('gen-model output against the class budget', () => {
  it('AC-3: a reduced GLB builds and its runtime file passes the small-prop budget', async () => {
    const root = mkdtempSync(join(tmpdir(), 'gen-model-budget-'));
    const file = 'assets/_incoming/model-prop-barrel-01/v1.glb';
    mkdirSync(join(root, 'assets/_incoming/model-prop-barrel-01'), { recursive: true });
    copyFileSync(FIXTURE, join(root, file));
    const report = await buildCandidate(root, file);
    expect(report[0]).toContain('v1.runtime.glb');

    const stats = await glbStats(join(root, 'assets/_incoming/model-prop-barrel-01/v1.runtime.glb'));
    expect(stats).toEqual({ tris: 372, materials: 1, textures: ['512x512'], size: [0.58, 0.6, 0.57] });
    expect(budgetProblems(stats, CLASSES['small'] ?? { id: '', minTriangles: 0, maxTriangles: 0 })).toEqual([]);
  });

  it('reads a GLB with no scene as empty', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'gen-model-empty-')), 'empty.glb');
    writeFileSync(path, await (await nodeIo()).writeBinary(new Document()));
    await expect(glbStats(path)).resolves.toEqual({ tris: 0, materials: 0, textures: [], size: [0, 0, 0] });
  });
});
