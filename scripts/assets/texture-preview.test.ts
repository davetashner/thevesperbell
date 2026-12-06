import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import {
  candidateUrl,
  chooseCandidates,
  parsePicks,
  previewIndex,
  previewMiddleware,
  previewRoots,
  scanCandidates,
  texturePreviewPlugin,
  type Candidate,
} from './texture-preview.ts';

/** A root holding `files` (path → contents). */
function root(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tex-preview-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const seamless = JSON.stringify({ seamless: 'wrap' });

/** Runs the middleware on `url`; resolves with the status, headers, body and whether it passed on. */
async function request(
  roots: readonly string[],
  url: string | undefined,
): Promise<{ status: number; type: unknown; body: string; next: boolean }> {
  const res = new PassThrough() as unknown as ServerResponse & PassThrough;
  const headers = new Map<string, unknown>();
  res.statusCode = 200;
  res.setHeader = (name: string, value: unknown) => {
    headers.set(name, value);
    return res;
  };
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<boolean>((done) => {
    res.on('finish', () => {
      done(false);
    });
    previewMiddleware(roots)({ url } as IncomingMessage, res, () => {
      done(true);
    });
  });
  const next = await done;
  return {
    status: res.statusCode,
    type: headers.get('Content-Type'),
    body: Buffer.concat(chunks).toString(),
    next,
  };
}

describe('dev texture preview (mw-e37.450)', () => {
  it('finds tile candidates by id and version, with their seamless flag', () => {
    const a = root({
      'tex-cobble-01/v1.tile.webp': 'x',
      'tex-cobble-01/v2.tile.webp': 'x',
      'tex-cobble-01/v2.json': seamless,
      'tex-cobble-01/v2.png': 'source, not a tile',
      'tex-cobble-01/v3.tile.webp': 'x',
      'tex-cobble-01/v3.json': '{ broken',
      'tex-slate-01/v1.tile.webp': 'x',
      'tex-slate-01/v1.json': '{}',
      'model-prop-a-01/v1.tile.webp': 'not a texture id',
      'tex-loose-file.txt': 'not a folder',
    });
    expect(scanCandidates([a, join(a, 'missing')])).toEqual([
      { id: 'tex-cobble-01', version: 1, seamless: false, root: 0 },
      { id: 'tex-cobble-01', version: 2, seamless: true, root: 0 },
      { id: 'tex-cobble-01', version: 3, seamless: false, root: 0 },
      { id: 'tex-slate-01', version: 1, seamless: false, root: 0 },
    ]);
  });

  it('picks a seamless candidate first, then the highest version, then the first root; picks override', () => {
    const c = (id: string, version: number, seamless: boolean, root: number): Candidate => ({
      id,
      version,
      seamless,
      root,
    });
    const all = [
      c('tex-a-01', 1, false, 0),
      c('tex-a-01', 4, false, 0),
      c('tex-a-01', 2, true, 1),
      c('tex-a-01', 3, true, 1),
      c('tex-b-01', 2, false, 0),
      c('tex-b-01', 2, false, 1),
      c('tex-b-01', 1, false, 1),
    ];
    const chosen = chooseCandidates(all);
    expect(chosen.get('tex-a-01')).toEqual(c('tex-a-01', 3, true, 1));
    expect(chosen.get('tex-b-01')).toEqual(c('tex-b-01', 2, false, 0));
    const picked = chooseCandidates(all, parsePicks('tex-a-01:v1, tex-b-01:2,tex-c-01:v9,bad'));
    expect(picked.get('tex-a-01')).toEqual(c('tex-a-01', 1, false, 0));
    expect(picked.get('tex-b-01')).toEqual(c('tex-b-01', 2, false, 0));
    expect(picked.has('tex-c-01')).toBe(false);
    expect(parsePicks(null).size).toBe(0);
    expect(candidateUrl(c('tex-a-01', 3, true, 1))).toBe('/_incoming/1/tex-a-01/v3.tile.webp');
  });

  it('lists the chosen candidates in the index', () => {
    const a = root({ 'tex-a-01/v1.tile.webp': 'x', 'tex-a-01/v2.tile.webp': 'x' });
    expect(previewIndex([a], null)).toEqual({
      textures: { 'tex-a-01': { url: '/_incoming/0/tex-a-01/v2.tile.webp', version: 2 } },
    });
    expect(previewIndex([a], 'tex-a-01:v1').textures['tex-a-01']?.version).toBe(1);
  });

  it('scans VESPER_TEX_PREVIEW_ROOTS, else assets/_incoming', () => {
    expect(previewRoots({}, '/repo')).toEqual([resolve('/repo', 'assets/_incoming')]);
    expect(previewRoots({ VESPER_TEX_PREVIEW_ROOTS: '' }, '/repo')).toEqual([
      resolve('/repo', 'assets/_incoming'),
    ]);
    expect(
      previewRoots({ VESPER_TEX_PREVIEW_ROOTS: ['a', '', '/abs/b'].join(delimiter) }, '/repo'),
    ).toEqual([resolve('/repo', 'a'), resolve('/abs/b')]);
  });

  it('serves the index and the tiles, 404s anything else under the prefix, and passes the rest on', async () => {
    const a = root({ 'tex-a-01/v1.tile.webp': 'tile bytes', 'tex-a-01/v1.png': 'source' });
    const index = await request([a], '/_incoming/index.json?pick=tex-a-01:v1');
    expect(index.type).toBe('application/json');
    expect(JSON.parse(index.body)).toEqual({
      textures: { 'tex-a-01': { url: '/_incoming/0/tex-a-01/v1.tile.webp', version: 1 } },
    });
    const tile = await request([a], '/_incoming/0/tex-a-01/v1.tile.webp');
    expect(tile).toMatchObject({ status: 200, type: 'image/webp', body: 'tile bytes' });
    for (const url of [
      '/_incoming/1/tex-a-01/v1.tile.webp',
      '/_incoming/x/tex-a-01/v1.tile.webp',
      '/_incoming/0/tex-a-01/v1.png',
      '/_incoming/0/tex-a-01/v2.tile.webp',
      '/_incoming/0/..%2F..%2Fetc/v1.tile.webp',
      '/_incoming/0/tex-a-01/v1.tile.webp/more',
      '/_incoming/',
    ]) {
      expect((await request([a], url)).status, url).toBe(404);
    }
    expect((await request([a], '/index.html')).next).toBe(true);
    expect((await request([a], undefined)).next).toBe(true);
  });

  it('the plugin serves on the dev server always, and on vite preview only when asked', () => {
    const server = () => ({ middlewares: { use: vi.fn() } });
    const off = texturePreviewPlugin({ roots: [], preview: false });
    const on = texturePreviewPlugin({ roots: [], preview: true });
    expect(off.name).toBe('vesper:texture-preview');
    const dev = server();
    const quiet = server();
    const review = server();
    (off.configureServer as (s: unknown) => void)(dev);
    (off.configurePreviewServer as (s: unknown) => void)(quiet);
    (on.configurePreviewServer as (s: unknown) => void)(review);
    expect(dev.middlewares.use).toHaveBeenCalledOnce();
    expect(quiet.middlewares.use).not.toHaveBeenCalled();
    expect(review.middlewares.use).toHaveBeenCalledOnce();
  });
});
