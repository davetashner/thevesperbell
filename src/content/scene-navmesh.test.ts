import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bootContentSources, loadBootContent } from './boot-content.ts';
import { readContentSources } from './fs-sources.ts';
import { GAME_CONTENT_ROOT, gameContentSources, loadGameContent } from './game-content.ts';
import { ContentLoadError } from './loader.ts';
import {
  bundledNavmeshText,
  navmeshPath,
  neighbourScenes,
  parseSceneNavmesh,
  SceneNavmeshes,
  type NavmeshText,
} from './scene-navmesh.ts';

// mw-e32.29: navmeshes are not boot content; a page fetches its scene's when it enters it.

const boot = loadBootContent();
const all = loadGameContent();
const text = (sceneId: string): string => readFileSync(navmeshPath(sceneId), 'utf8');
/** A NavmeshText reading from disk (the Node path), recording what it was asked for. */
const fromDisk = (asked: string[]): NavmeshText => {
  return (sceneId) => {
    asked.push(sceneId);
    return all.has('navmesh', sceneId) ? Promise.resolve(text(sceneId)) : undefined;
  };
};
const edited = (sceneId: string, patch: object): string =>
  JSON.stringify({ ...(JSON.parse(text(sceneId)) as object), ...patch });

describe('boot content and scene navmeshes (mw-e32.29)', () => {
  it('AC-4: boots with every content file but the navmeshes; loadGameContent adds them back', () => {
    const navmeshes = readContentSources(GAME_CONTENT_ROOT).filter((s) =>
      s.path.includes('/navmesh/'),
    );
    expect(navmeshes.length).toBeGreaterThan(0);
    const bootPaths = new Set(bootContentSources().map((s) => s.path));
    expect(navmeshes.filter((s) => bootPaths.has(s.path))).toEqual([]);
    expect(bootContentSources().length + navmeshes.length).toBe(gameContentSources().length);
    expect(boot.all('navmesh')).toEqual([]);
    expect(boot.all('scene')).toEqual(all.all('scene'));
  });

  it('AC-4: fetches only the scene asked for, once, and validates it against that scene', async () => {
    const asked: string[] = [];
    const navmeshes = new SceneNavmeshes(boot, fromDisk(asked));
    const first = navmeshes.load('testbed');
    expect(navmeshes.load('testbed')).toBe(first);
    expect(await first).toEqual(all.get('navmesh', 'testbed'));
    expect(asked).toEqual(['testbed']);
    // A scene without a navmesh has none, and asking again does not fetch again.
    expect(boot.has('scene', 'creature-pen') || all.has('navmesh', 'creature-pen')).toBe(false);
    expect(await navmeshes.load('creature-pen')).toBeUndefined();
    await navmeshes.load('creature-pen');
    expect(asked).toEqual(['testbed', 'creature-pen']);
  });

  it('a failed fetch rejects and is not remembered: the next load fetches again', async () => {
    let fail = true;
    const navmeshes = new SceneNavmeshes(boot, (sceneId) =>
      fail ? Promise.reject(new Error('offline')) : Promise.resolve(text(sceneId)),
    );
    await expect(navmeshes.load('slice')).rejects.toThrow('offline');
    fail = false;
    expect(await navmeshes.load('slice')).toEqual(all.get('navmesh', 'slice'));
  });

  it('rejects a navmesh that is not valid JSON, breaks the schema, names another scene or a door the scene lacks', () => {
    expect(() => parseSceneNavmesh(boot, 'testbed', '{')).toThrow(ContentLoadError);
    expect(() => parseSceneNavmesh(boot, 'testbed', edited('testbed', { version: 99 }))).toThrow(
      /navmesh\/testbed\.json#\/version/,
    );
    expect(() => parseSceneNavmesh(boot, 'slice', text('testbed'))).toThrow(
      /navmesh:testbed is in scene slice's navmesh file/,
    );
    expect(() =>
      parseSceneNavmesh(boot, 'testbed', edited('testbed', { doors: ['no-such-door'] })),
    ).toThrow(/names door "no-such-door", which scene:testbed has no door spawn for/);
    expect(() => parseSceneNavmesh(boot, 'nowhere', edited('testbed', { id: 'nowhere' }))).toThrow(
      /navmesh:nowhere has no scene "nowhere" to belong to/,
    );
  });

  it('the bundled loader reads each navmesh file as its own lazy import, and has none for other scenes', async () => {
    for (const { id } of all.all('navmesh')) expect(await bundledNavmeshText(id)).toBe(text(id));
    expect(bundledNavmeshText('creature-pen')).toBeUndefined();
    expect(await new SceneNavmeshes(boot).load('slice')).toEqual(all.get('navmesh', 'slice'));
  });

  it('prefetches a neighbour’s file once; the later load fetches nothing more, and a failed prefetch is retried by the load', async () => {
    const asked: string[] = [];
    const navmeshes = new SceneNavmeshes(boot, fromDisk(asked));
    navmeshes.prefetch('wendmouth-harbour');
    navmeshes.prefetch('wendmouth-harbour');
    expect(asked).toEqual(['wendmouth-harbour']);
    expect(await navmeshes.load('wendmouth-harbour')).toEqual(
      all.get('navmesh', 'wendmouth-harbour'),
    );
    expect(asked).toEqual(['wendmouth-harbour']);

    let fail = true;
    const flaky = new SceneNavmeshes(boot, (sceneId) =>
      fail ? Promise.reject(new Error('offline')) : Promise.resolve(text(sceneId)),
    );
    flaky.prefetch('slice');
    await Promise.resolve();
    fail = false;
    expect(await flaky.load('slice')).toEqual(all.get('navmesh', 'slice'));
  });

  it('finds the scenes one world-map step away: by places and by transition volumes, barge rides included', () => {
    const river = neighbourScenes(boot, 'briar-glen-river');
    expect(river).toEqual(expect.arrayContaining(['kestrel-lock', 'wendmouth-harbour']));
    expect(river).not.toContain('briar-glen-river');
    expect(neighbourScenes(boot, 'valley-02')).toEqual(['valley-01', 'valley-03']);
    expect(neighbourScenes(boot, 'no-such-scene')).toEqual([]);
  });
});
