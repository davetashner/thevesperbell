// mw-e37.450 AC-4: the dev texture preview (?texpreview=_incoming) loads unapproved local candidates,
// so it is for the dev server and review builds only. A production build (no VESPER_TEX_PREVIEW) must
// not contain it; a build made with VESPER_TEX_PREVIEW=on must (so the scan looks for something real).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { PREVIEW_INDEX_URL } from '@render/greybox/texture-preview';

const root = fileURLToPath(new URL('../..', import.meta.url));
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

async function bundle(preview: boolean): Promise<string> {
  const outDir = mkdtempSync(join(tmpdir(), 'vesper-tex-preview-'));
  dirs.push(outDir);
  const before = process.env['VESPER_TEX_PREVIEW'];
  // Vitest runs with NODE_ENV=test, which makes import.meta.env.DEV true in a build; a production
  // build is made with NODE_ENV=production, as `vite build` does.
  const nodeEnv = process.env['NODE_ENV'];
  process.env['NODE_ENV'] = 'production';
  if (preview) process.env['VESPER_TEX_PREVIEW'] = 'on';
  else delete process.env['VESPER_TEX_PREVIEW'];
  try {
    await build({ root, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
  } finally {
    process.env['NODE_ENV'] = nodeEnv;
    if (before === undefined) delete process.env['VESPER_TEX_PREVIEW'];
    else process.env['VESPER_TEX_PREVIEW'] = before;
  }
  const files = (readdirSync(outDir, { recursive: true }) as string[]).filter((f) =>
    /\.(js|html)$/.test(f),
  );
  return files.map((f) => readFileSync(join(outDir, f), 'utf8')).join('\n');
}

describe('texture preview in builds', () => {
  it(
    'AC-4: a production build has no texture preview; a VESPER_TEX_PREVIEW=on build has it',
    { timeout: 180_000 },
    async () => {
      expect(PREVIEW_INDEX_URL).toBe('/_incoming/index.json');
      const review = await bundle(true);
      expect(review).toContain(PREVIEW_INDEX_URL);
      expect(review).toContain('texpreview');
      const production = await bundle(false);
      expect(production).not.toContain(PREVIEW_INDEX_URL);
      expect(production).not.toContain('texpreview');
    },
  );
});
