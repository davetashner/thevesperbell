// The dev texture preview (mw-e37.450): serves local, unapproved tileable candidates from
// assets/_incoming/<texture id>/vN.tile.webp (pnpm asset:gen-image output) at /_incoming/, so a page
// opened with ?texpreview=_incoming draws scene finishes with them for the owner's review. The
// dev server always has it; `vite preview` only when the build was made with VESPER_TEX_PREVIEW=on
// (a review build, e.g. for pnpm play). A production build has neither the middleware nor the page code.
//
//   GET /_incoming/index.json[?pick=<id>:vN,…]  → { textures: { <id>: { url, version } } }
//   GET /_incoming/<root index>/<id>/vN.tile.webp → the candidate file
//
// Which candidate stands for an id: one made seamless at generation time (its vN.json has `seamless`)
// before one that is not, then the highest version, then the first root. `pick` overrides by version.
// VESPER_TEX_PREVIEW_ROOTS (path-delimited) names the folders to scan; default assets/_incoming.
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { delimiter, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

export const PREVIEW_PREFIX = '/_incoming/';
const TEXTURE_ID = /^tex-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TILE_FILE = /^v(\d+)\.tile\.webp$/;

/** One candidate tile on disk. */
export interface Candidate {
  readonly id: string;
  readonly version: number;
  readonly seamless: boolean;
  /** Index of its root in the scanned list. */
  readonly root: number;
}

/** Every tile candidate under `roots`, in root, id and version order. */
export function scanCandidates(roots: readonly string[]): Candidate[] {
  const found: Candidate[] = [];
  roots.forEach((root, index) => {
    if (!existsSync(root)) return;
    for (const id of readdirSync(root).sort()) {
      if (!TEXTURE_ID.test(id) || !statSync(join(root, id)).isDirectory()) continue;
      for (const file of readdirSync(join(root, id))) {
        const match = TILE_FILE.exec(file);
        if (match === null) continue;
        const version = Number(match[1]);
        const meta = join(root, id, `v${String(version)}.json`);
        let seamless = false;
        if (existsSync(meta)) {
          try {
            seamless = (JSON.parse(readFileSync(meta, 'utf8')) as { seamless?: unknown }).seamless !== undefined;
          } catch {
            // An unreadable record: not known to be seamless.
          }
        }
        found.push({ id, version, seamless, root: index });
      }
    }
  });
  return found.sort((a, b) => a.root - b.root || a.id.localeCompare(b.id) || a.version - b.version);
}

/** `pick` as id → version: "tex-a-01:v3,tex-b-01:2". Malformed entries are ignored. */
export function parsePicks(pick: string | null): Map<string, number> {
  const picks = new Map<string, number>();
  for (const entry of (pick ?? '').split(',')) {
    const match = /^(tex-[a-z0-9-]+):v?(\d+)$/.exec(entry.trim());
    if (match?.[1] !== undefined) picks.set(match[1], Number(match[2]));
  }
  return picks;
}

/** Whether `a` should stand for its id before `b`. */
function better(a: Candidate, b: Candidate): boolean {
  if (a.seamless !== b.seamless) return a.seamless;
  if (a.version !== b.version) return a.version > b.version;
  return a.root < b.root;
}

/** The candidate chosen for each id (see the header), honouring `picks` where one exists. */
export function chooseCandidates(
  candidates: readonly Candidate[],
  picks: ReadonlyMap<string, number> = new Map(),
): Map<string, Candidate> {
  const chosen = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const wanted = picks.get(candidate.id);
    const current = chosen.get(candidate.id);
    if (wanted !== undefined) {
      if (candidate.version === wanted && current?.version !== wanted) chosen.set(candidate.id, candidate);
      continue;
    }
    if (current === undefined || better(candidate, current)) chosen.set(candidate.id, candidate);
  }
  return chosen;
}

/** The URL a candidate is served at. */
export function candidateUrl(candidate: Candidate): string {
  return `${PREVIEW_PREFIX}${String(candidate.root)}/${candidate.id}/v${String(candidate.version)}.tile.webp`;
}

/** The index the page reads: each id's chosen candidate. */
export function previewIndex(
  roots: readonly string[],
  pick: string | null,
): { textures: Record<string, { url: string; version: number }> } {
  const textures: Record<string, { url: string; version: number }> = {};
  for (const [id, candidate] of chooseCandidates(scanCandidates(roots), parsePicks(pick))) {
    textures[id] = { url: candidateUrl(candidate), version: candidate.version };
  }
  return { textures };
}

/** The folders to scan: VESPER_TEX_PREVIEW_ROOTS, else `cwd`'s assets/_incoming. */
export function previewRoots(env: NodeJS.ProcessEnv, cwd: string): string[] {
  const listed = env['VESPER_TEX_PREVIEW_ROOTS'];
  const roots = listed === undefined || listed === '' ? ['assets/_incoming'] : listed.split(delimiter);
  return roots.filter((root) => root !== '').map((root) => resolve(cwd, root));
}

type Next = () => void;

/** The middleware: the index and the tiles; anything else under the prefix is a 404, the rest passes. */
export function previewMiddleware(
  roots: readonly string[],
): (req: IncomingMessage, res: ServerResponse, next: Next) => void {
  return (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://preview.invalid');
    if (!url.pathname.startsWith(PREVIEW_PREFIX)) {
      next();
      return;
    }
    const rest = url.pathname.slice(PREVIEW_PREFIX.length);
    if (rest === 'index.json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(previewIndex(roots, url.searchParams.get('pick'))));
      return;
    }
    const [index = '', id = '', file = '', ...extra] = rest.split('/');
    const root = /^\d+$/.test(index) ? roots[Number(index)] : undefined;
    const path = root === undefined ? undefined : join(root, id, file);
    if (
      path === undefined ||
      extra.length > 0 ||
      !TEXTURE_ID.test(id) ||
      !TILE_FILE.test(file) ||
      !existsSync(path)
    ) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'no-store');
    createReadStream(path).pipe(res);
  };
}

/**
 * The Vite plugin: the middleware on the dev server always, on `vite preview` only when `preview`
 * (VESPER_TEX_PREVIEW=on). It adds nothing to a build.
 */
export function texturePreviewPlugin(options: {
  readonly roots: readonly string[];
  readonly preview: boolean;
}): Plugin {
  const middleware = previewMiddleware(options.roots);
  return {
    name: 'vesper:texture-preview',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      if (options.preview) server.middlewares.use(middleware);
    },
  };
}
