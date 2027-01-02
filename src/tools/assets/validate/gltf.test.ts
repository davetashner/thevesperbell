import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { fixtureDocument, gradientPng, writeFixture } from '../build/fixture.ts';
import { nodeIo } from '../build/pipeline.ts';
import { resolveModelBudget, validateGltfBudget } from './budgets.ts';
import { extractGltfStats, inspectGltfFile } from './gltf.ts';
import { KTX2_MAGIC } from './textures.ts';

function ktx2Bytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(80);
  bytes.set(KTX2_MAGIC, 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(20, width, true);
  view.setUint32(24, height, true);
  return bytes;
}

describe('gltf headless inspection', () => {
  it('AC-3: inspects a real standard-creature GLB fixture with 7 000 tris, 2 materials and 2048² texture', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gltf-ac3-'));
    const glbPath = join(dir, 'model-creature-minotaur-01.glb');
    // 3 500 quads = 7 000 triangles, plus a second material and a 2048x2048 texture.
    const doc = await fixtureDocument({ quads: 3500, textureSize: 2048 });
    doc.createMaterial('second-mat');
    await (await nodeIo()).write(glbPath, doc);

    const inspected = await inspectGltfFile(glbPath);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    expect(inspected.stats.triangles).toBe(7000);
    expect(inspected.stats.materials).toBe(2);
    expect(inspected.stats.textures[0]).toMatchObject({ width: 2048, height: 2048 });

    const budget = resolveModelBudget('model-creature-minotaur-01');
    const issues = validateGltfBudget('model-creature-minotaur-01', inspected.stats, budget);
    expect(issues.map((i) => i.rule)).toEqual([
      'gltf:triangles',
      'gltf:materials',
      'gltf:texture-size',
    ]);
    expect(issues[0]?.message).toContain('7000');
    expect(issues[0]?.message).toContain('6000');
    expect(issues[1]?.message).toContain('2');
    expect(issues[1]?.message).toContain('1');
    expect(issues[2]?.message).toContain('2048x2048');
    expect(issues[2]?.message).toContain('512x512');
  });

  it('extracts max skin bone count and KTX2 embedded texture dimensions', async () => {
    const doc = new Document();
    const skinA = doc.createSkin('small');
    skinA.addJoint(doc.createNode('j0'));
    const skinB = doc.createSkin('big');
    for (let i = 0; i < 4; i++) skinB.addJoint(doc.createNode(`b${String(i)}`));
    doc
      .createTexture('')
      .setURI('albedo.ktx2')
      .setMimeType('image/ktx2')
      .setImage(ktx2Bytes(512, 256));
    doc.createTexture('').setMimeType('image/png').setImage(await gradientPng(64));

    const stats = extractGltfStats(doc);
    expect(stats.bones).toBe(4);
    expect(stats.textures).toEqual([
      { name: 'albedo.ktx2', width: 512, height: 256, mimeType: 'image/ktx2' },
      { name: '#1', width: 64, height: 64, mimeType: 'image/png' },
    ]);
  });

  it('reports structured errors for missing/corrupt embedded textures and corrupt .glb files (AC-6)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gltf-corrupt-'));
    const corrupt = join(dir, 'corrupt.glb');
    writeFileSync(corrupt, 'not a valid glb binary');
    const res = await inspectGltfFile(corrupt);
    expect(res.ok).toBe(false);

    const emptyTexDoc = new Document();
    emptyTexDoc.createTexture('empty').setMimeType('image/png');
    expect(() => extractGltfStats(emptyTexDoc)).toThrow(/no image data/);

    const badKtx2Doc = new Document();
    badKtx2Doc.createTexture('bad-ktx').setMimeType('image/ktx2').setImage(new Uint8Array([1, 2, 3]));
    expect(() => extractGltfStats(badKtx2Doc)).toThrow(/invalid KTX2 header/);

    const unknownMimeDoc = new Document();
    unknownMimeDoc
      .createTexture('unknown')
      .setMimeType('image/bmp')
      .setImage(new Uint8Array(32));
    expect(() => extractGltfStats(unknownMimeDoc)).toThrow(/unreadable dimensions/);

    const badPngPath = join(dir, 'bad-png.glb');
    await writeFixture(badPngPath, { textureBytes: new Uint8Array([0, 1, 2, 3, 4]) });
    const badPngRes = await inspectGltfFile(badPngPath);
    expect(badPngRes.ok).toBe(false);
  });
});
