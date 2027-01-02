// Runtime texture checks (mw-e37.2, style bible §6.3 & §13.3): power-of-two dimensions and KTX2
// format for runtime textures, with native KTX2 header parsing and sharp metadata fallback.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import sharp from 'sharp';
import type { ValidationIssue } from './types.ts';

export const TEXTURE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.ktx2',
  '.png',
  '.webp',
  '.jpg',
  '.jpeg',
]);

/** 12-byte KTX2 file identifier: «KTX 20»\r\n\x1A\n. */
export const KTX2_MAGIC: readonly number[] = [
  0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
];

/** True when `n` is a positive integer power of two (1, 2, 4, …, 4096, …). */
export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

/** Reads width and height from a KTX2 header, or returns null if the header is invalid/truncated. */
export function parseKtx2Dimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 28) return null;
  for (let i = 0; i < KTX2_MAGIC.length; i++) {
    if (bytes[i] !== KTX2_MAGIC[i]) return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(20, true);
  const height = view.getUint32(24, true);
  if (width === 0 || height === 0) return null;
  return { width, height };
}

/** Pure texture rule check: power-of-two dimensions and KTX2 runtime format. */
export function validateTextureMetadata(
  repoPath: string,
  format: 'ktx2' | 'other',
  width: number,
  height: number,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isPowerOfTwo(width) || !isPowerOfTwo(height)) {
    issues.push({
      rule: 'texture:power-of-two',
      target: repoPath,
      message: `${repoPath}: texture dimensions ${String(width)}x${String(height)} are not power-of-two`,
    });
  }
  if (format !== 'ktx2') {
    issues.push({
      rule: 'texture:ktx2',
      target: repoPath,
      message: `${repoPath}: runtime texture must be KTX2 (.ktx2) per style bible §6.3/§13.3`,
    });
  }
  return issues;
}

/** Inspects a runtime texture file on disk; reports a parse error on corrupt files without throwing. */
export async function inspectTextureFile(
  absPath: string,
  repoPath: string,
): Promise<ValidationIssue[]> {
  if (extname(repoPath).toLowerCase() === '.ktx2') {
    const dims = parseKtx2Dimensions(readFileSync(absPath));
    if (dims === null) {
      return [
        {
          rule: 'texture:parse',
          target: repoPath,
          message: `${repoPath}: invalid or corrupt KTX2 header`,
        },
      ];
    }
    return validateTextureMetadata(repoPath, 'ktx2', dims.width, dims.height);
  }
  try {
    const meta = await sharp(absPath).metadata();
    return validateTextureMetadata(repoPath, 'other', meta.width, meta.height);
  } catch (error) {
    return [
      {
        rule: 'texture:parse',
        target: repoPath,
        message: `${repoPath}: cannot read texture: ${(error as Error).message}`,
      },
    ];
  }
}
