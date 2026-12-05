import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildAll } from './build.ts';
import {
  TEXTURE_DIR,
  TEXTURE_MANIFEST_PATH,
  textureManifest,
  textureManifestText,
  writeTextureManifest,
} from './textures.ts';

const repo = fileURLToPath(new URL('../../../..', import.meta.url));

describe('surface texture manifest (mw-e37.450)', () => {
  it('lists every shipped .webp tileable with its URL and bytes, sorted; none without a folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'tex-manifest-'));
    expect(textureManifest(root).textures).toEqual({});
    expect(writeTextureManifest(root)).toBeUndefined();
    mkdirSync(join(root, TEXTURE_DIR), { recursive: true });
    writeFileSync(join(root, TEXTURE_DIR, 'tex-b-01.webp'), 'bb');
    writeFileSync(join(root, TEXTURE_DIR, 'tex-a-01.webp'), 'a');
    writeFileSync(join(root, TEXTURE_DIR, 'notes.txt'), 'not a texture');
    expect(textureManifest(root).textures).toEqual({
      'tex-a-01': { url: '/assets/texture/tex-a-01.webp', bytes: 1 },
      'tex-b-01': { url: '/assets/texture/tex-b-01.webp', bytes: 2 },
    });
    expect(Object.keys(textureManifest(root).textures)).toEqual(['tex-a-01', 'tex-b-01']);
  });

  it('writes only when the listing changes, and assets:build writes it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'tex-manifest-'));
    mkdirSync(join(root, TEXTURE_DIR), { recursive: true });
    writeFileSync(join(root, TEXTURE_DIR, 'tex-a-01.webp'), 'a');
    const lines: string[] = [];
    await buildAll(root, (line) => lines.push(line));
    expect(lines).toEqual([`wrote ${TEXTURE_MANIFEST_PATH}: 1 textures`]);
    expect(readFileSync(join(root, TEXTURE_MANIFEST_PATH), 'utf8')).toBe(textureManifestText(root));
    expect(writeTextureManifest(root)).toBeUndefined();
    writeFileSync(join(root, TEXTURE_DIR, 'tex-b-01.webp'), 'b');
    expect(writeTextureManifest(root)).toBe(2);
  });

  it('the committed manifest is current: run pnpm assets:build after adding a texture', () => {
    expect(readFileSync(join(repo, TEXTURE_MANIFEST_PATH), 'utf8')).toBe(textureManifestText(repo));
  });
});
