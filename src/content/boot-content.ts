// The content a game page boots with (mw-e32.29): every data file except the per-scene ones a page
// fetches when it enters that scene (navmeshes, scene-navmesh.ts). Vite's eager import.meta.glob
// inlines these files as raw text at build time; the navmeshes stay out of the first bundle, one
// lazy chunk each. Boot validation runs every check over this content; a navmesh is validated
// against its scene when it is fetched. Tests and tools load everything at once (game-content.ts).

import { loadContent, type ContentSource } from './loader.ts';
import { contentChecks, contentTypes, type GameContent } from './registry.ts';

/** Where the game's content lives, relative to the repo root (used in error messages). */
export const GAME_CONTENT_ROOT = 'src/content/data';

const files = import.meta.glob<string>(['./data/*/*.json', '!./data/navmesh/*.json'], {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** Glob results (`./data/<type>/<file>.json` → text) as content sources with repo-relative paths. */
export function dataSources(globbed: Readonly<Record<string, string>>): ContentSource[] {
  return Object.entries(globbed).map(([path, text]) => ({
    path: `${GAME_CONTENT_ROOT}/${path.slice('./data/'.length)}`,
    text,
  }));
}

/** Every content file a page boots with: all of them but the navmeshes. */
export function bootContentSources(): ContentSource[] {
  return dataSources(files);
}

/**
 * Loads and validates the boot content; throws a ContentLoadError listing every problem. It has no
 * navmesh entries: a page gets its scene's navmesh from `SceneNavmeshes` (scene-navmesh.ts).
 */
export function loadBootContent(): GameContent {
  return loadContent(contentTypes, bootContentSources(), contentChecks);
}
