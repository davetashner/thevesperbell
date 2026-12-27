// Loads all of the game's content from src/content/data/ (mw-e00.18) at once: the boot content
// (boot-content.ts) plus every scene's navmesh, inlined by an eager import.meta.glob. Tests and
// headless tools use this; the game page boots from loadBootContent and fetches a scene's navmesh
// when it enters it (mw-e32.29), so this module's navmesh glob never reaches the page's bundle.
// Node tools use fs-sources.ts instead.

import { bootContentSources, dataSources, GAME_CONTENT_ROOT } from './boot-content.ts';
import { loadContent, type ContentSource } from './loader.ts';
import { contentChecks, contentTypes, type GameContent } from './registry.ts';

export { GAME_CONTENT_ROOT };

const navmeshFiles = import.meta.glob<string>('./data/navmesh/*.json', {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** Every game content file, with repo-relative paths. */
export function gameContentSources(): ContentSource[] {
  return [...bootContentSources(), ...dataSources(navmeshFiles)];
}

let loaded: GameContent | undefined;

/**
 * Loads and validates the game's content; throws a ContentLoadError listing every problem. The files
 * are inlined and the catalogue is deeply frozen, so it is loaded once and every later call returns
 * the same one: test files that ask for it in each test spent most of their time loading it again.
 */
export function loadGameContent(): GameContent {
  loaded ??= loadContent(contentTypes, gameContentSources(), contentChecks);
  return loaded;
}
