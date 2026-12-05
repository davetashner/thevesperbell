import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SURFACE_FINISHES } from '@content/index';
import {
  FINISH_LOOKS,
  finishLook,
  partFinishes,
  sceneDefaultFinish,
  shippedTextures,
} from './finishes';
import manifest from './texture-manifest.json';

describe('surface finishes (mw-e37.450)', () => {
  it('the registry names a tileable and a tile size for every content finish', () => {
    expect(Object.keys(FINISH_LOOKS).sort()).toEqual([...SURFACE_FINISHES].sort());
    for (const finish of SURFACE_FINISHES) {
      expect(finishLook(finish)?.texture, finish).toMatch(/^tex-[a-z0-9-]+$/);
      expect(finishLook(finish)?.tile, finish).toBeGreaterThan(0);
    }
    expect(finishLook('marble')).toBeUndefined();
  });

  it('AC-2: only shipped tileables resolve; an unshipped one resolves to nothing (flat colour, no request)', async () => {
    const resolve = shippedTextures();
    expect(await resolve('tex-glenstone-quay-wendmouth-probe-01')).toBe(
      '/assets/texture/tex-glenstone-quay-wendmouth-probe-01.webp',
    );
    expect(await resolve('tex-never-made-01')).toBeUndefined();
    expect(await shippedTextures({ 'tex-a-01': { url: '/a.webp' } })('tex-a-01')).toBe('/a.webp');
    // Every listed tileable is a shipped file.
    for (const { url } of Object.values(manifest.textures)) {
      expect(readFileSync(`public${url}`).byteLength, url).toBeGreaterThan(0);
    }
  });

  it('the testbed keeps the glenstone on its floors with the grid; the slice on its walls, floors and ledges without', () => {
    expect(sceneDefaultFinish('testbed', 'walkable')).toEqual({
      finish: { top: 'glenstone' },
      grid: true,
    });
    expect(sceneDefaultFinish('testbed', 'blocking')).toBeUndefined();
    for (const purpose of ['walkable', 'blocking', 'climbable'] as const) {
      expect(sceneDefaultFinish('slice', purpose)).toEqual({
        finish: { sides: 'glenstone', top: 'glenstone' },
        grid: false,
      });
    }
    expect(sceneDefaultFinish('slice', 'hazard')).toBeUndefined();
    expect(sceneDefaultFinish('briar-glen-green', 'blocking')).toBeUndefined();
  });

  it('a placement finish wins over the scene default and drops the grid where it lays a tileable', () => {
    expect(partFinishes('slice', 'blocking', { sides: 'plaster-timber', top: 'thatch' })).toEqual({
      sides: { finish: 'plaster-timber', grid: false },
      top: { finish: 'thatch', grid: false },
    });
    expect(partFinishes('briar-glen-green', 'blocking', { top: 'slate' })).toEqual({
      sides: { finish: undefined, grid: true },
      top: { finish: 'slate', grid: false },
    });
    expect(partFinishes('testbed', 'walkable', undefined)).toEqual({
      sides: { finish: undefined, grid: true },
      top: { finish: 'glenstone', grid: true },
    });
    expect(partFinishes('briar-glen-green', 'hazard', undefined)).toEqual({
      sides: { finish: undefined, grid: true },
      top: { finish: undefined, grid: true },
    });
  });
});
