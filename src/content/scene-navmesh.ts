// A scene's navmesh, fetched when a page enters the scene (mw-e32.29). Navmeshes are most of the
// content's bytes and a page only ever walks one scene's, so they are not boot content
// (boot-content.ts): the build puts each in a lazy chunk of its own, and `SceneNavmeshes` fetches and
// validates one on demand, once per page. Validation is the boot check it replaces: the navmesh
// schema, then `checkNavmeshes` against its scene in the boot content (the scene exists, every door
// is one of its door spawns). CI still validates every navmesh with all the content
// (loadGameContent, the content tests, pnpm nav:check). In Node (no bundler), pass a `NavmeshText`
// that reads the file from disk.

import type { ContentIssue } from './loader.ts';
import { ContentLoadError, loadContent } from './loader.ts';
import { GAME_CONTENT_ROOT } from './boot-content.ts';
import type { GameContent, GameEntry } from './registry.ts';
import { checkNavmeshes, navmeshSchema } from './types/navmesh.ts';

/** The raw text of scene `sceneId`'s navmesh, or undefined when the scene has none. */
export type NavmeshText = (sceneId: string) => Promise<string> | undefined;

/** A navmesh as the game reads it. */
export type SceneNavmesh = GameEntry<'navmesh'>;

const chunks = import.meta.glob<string>('./data/navmesh/*.json', {
  query: '?raw',
  import: 'default',
});

/** The bundle's navmeshes, one lazy chunk each: the import fetches the chunk. */
export const bundledNavmeshText: NavmeshText = (sceneId) =>
  chunks[`./data/navmesh/${sceneId}.json`]?.();

/** The repo-relative path of scene `sceneId`'s navmesh file. */
export const navmeshPath = (sceneId: string): string =>
  `${GAME_CONTENT_ROOT}/navmesh/${sceneId}.json`;

/**
 * Parses and validates scene `sceneId`'s navmesh against `content`; throws a ContentLoadError
 * listing every problem (bad JSON, schema errors, the wrong scene, doors the scene does not have).
 */
export function parseSceneNavmesh(
  content: GameContent,
  sceneId: string,
  text: string,
): SceneNavmesh {
  const file = navmeshPath(sceneId);
  // One file that loads without error holds exactly one navmesh.
  const [navmesh] = loadContent({ navmesh: navmeshSchema }, [{ path: file, text }]).all(
    'navmesh',
  ) as readonly [SceneNavmesh];
  const issues: ContentIssue[] =
    navmesh.id === sceneId
      ? [
          ...checkNavmeshes([
            ...(content.has('scene', sceneId)
              ? [{ type: 'scene', file, value: content.get('scene', sceneId) }]
              : []),
            { type: 'navmesh', file, value: navmesh },
          ]),
        ]
      : [
          {
            file,
            pointer: '/id',
            message: `navmesh:${navmesh.id} is in scene ${sceneId}'s navmesh file`,
          },
        ];
  if (issues.length > 0) throw new ContentLoadError(issues);
  return navmesh;
}

/** The navmeshes of the scenes a page enters, fetched and validated once each. */
export class SceneNavmeshes {
  readonly #loads = new Map<string, Promise<SceneNavmesh | undefined>>();

  constructor(
    private readonly content: GameContent,
    private readonly text: NavmeshText = bundledNavmeshText,
  ) {}

  /**
   * Scene `sceneId`'s navmesh, or undefined when it has none. It rejects when the fetch fails or the
   * file is invalid, and is not remembered then: the next call fetches again.
   */
  load(sceneId: string): Promise<SceneNavmesh | undefined> {
    const known = this.#loads.get(sceneId);
    if (known !== undefined) return known;
    const load = Promise.resolve(this.text(sceneId)).then((text) =>
      text === undefined ? undefined : parseSceneNavmesh(this.content, sceneId, text),
    );
    this.#loads.set(sceneId, load);
    load.catch(() => {
      this.#loads.delete(sceneId);
    });
    return load;
  }
}
