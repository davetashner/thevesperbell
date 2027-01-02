import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  inspectTextureFile,
  isPowerOfTwo,
  KTX2_MAGIC,
  parseKtx2Dimensions,
  validateTextureMetadata,
} from './textures.ts';

function ktx2Header(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(80);
  buf.set(KTX2_MAGIC, 0);
  const view = new DataView(buf.buffer);
  view.setUint32(20, width, true);
  view.setUint32(24, height, true);
  return buf;
}

describe('texture validation', () => {
  it('checks positive integer powers of two', () => {
    for (const n of [1, 2, 4, 64, 512, 1024, 2048]) expect(isPowerOfTwo(n)).toBe(true);
    for (const n of [0, -4, 3, 300, 512.5, 939, Number.NaN]) expect(isPowerOfTwo(n)).toBe(false);
  });

  it('parses valid KTX2 headers and rejects truncated, wrong-magic, or zero-dimension headers', () => {
    expect(parseKtx2Dimensions(ktx2Header(1024, 512))).toEqual({ width: 1024, height: 512 });
    expect(parseKtx2Dimensions(new Uint8Array(10))).toBeNull();
    const badMagic = ktx2Header(512, 512);
    badMagic[0] = 0x00;
    expect(parseKtx2Dimensions(badMagic)).toBeNull();
    expect(parseKtx2Dimensions(ktx2Header(0, 512))).toBeNull();
    expect(parseKtx2Dimensions(ktx2Header(512, 0))).toBeNull();
  });

  it('enforces power-of-two and KTX2 runtime format rules', () => {
    expect(validateTextureMetadata('public/assets/texture/tex-a-01.ktx2', 'ktx2', 512, 512)).toEqual(
      [],
    );
    expect(
      validateTextureMetadata('public/assets/texture/tex-a-01.ktx2', 'ktx2', 300, 512).map(
        (i) => i.rule,
      ),
    ).toEqual(['texture:power-of-two']);
    expect(
      validateTextureMetadata('public/assets/texture/tex-a-01.webp', 'other', 512, 512).map(
        (i) => i.rule,
      ),
    ).toEqual(['texture:ktx2']);
    expect(
      validateTextureMetadata('public/assets/texture/tex-a-01.png', 'other', 512, 939).map(
        (i) => i.rule,
      ),
    ).toEqual(['texture:power-of-two', 'texture:ktx2']);
  });

  it('inspects KTX2, PNG, and corrupt texture files on disk without crashing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tex-validate-'));
    const goodKtx2 = join(dir, 'tex-ok-01.ktx2');
    writeFileSync(goodKtx2, ktx2Header(512, 512));
    expect(await inspectTextureFile(goodKtx2, 'public/assets/texture/tex-ok-01.ktx2')).toEqual([]);

    const badKtx2 = join(dir, 'tex-bad-01.ktx2');
    writeFileSync(badKtx2, 'not ktx2');
    expect(
      (await inspectTextureFile(badKtx2, 'public/assets/texture/tex-bad-01.ktx2')).map((i) => i.rule),
    ).toEqual(['texture:parse']);

    const png = join(dir, 'tex-ok-01.png');
    await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 10, g: 20, b: 30 } } })
      .png()
      .toFile(png);
    expect((await inspectTextureFile(png, 'public/assets/texture/tex-ok-01.png')).map((i) => i.rule)).toEqual([
      'texture:ktx2',
    ]);

    const corruptPng = join(dir, 'tex-corrupt-01.png');
    writeFileSync(corruptPng, 'corrupt png bytes');
    expect(
      (await inspectTextureFile(corruptPng, 'public/assets/texture/tex-corrupt-01.png')).map(
        (i) => i.rule,
      ),
    ).toEqual(['texture:parse']);
  });
});
