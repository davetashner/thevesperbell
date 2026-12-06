import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scene, Texture, TextureLoader, type Mesh, type WebGLRenderer } from 'three';
import { layoutScene } from '@sim/index';
import { TEST_SCENE, testKit } from '../../sim/scene/fixtures';
import type { StylizedMaterial } from '../materials/index.ts';
import { createGreyboxView } from './index';

// mw-e37.450: e2e/render-boot.spec.ts failed at 3x pixel density on CI's software GL because a finish
// tileable's load callback read the anisotropy limit. The first read is a synchronous GL query, and
// right after the first frame it waits for that frame's shader compiles and fill, freezing the page.

/** A stand-in renderer that counts reads of the anisotropy limit. */
function renderer(): { renderer: WebGLRenderer; getMaxAnisotropy: ReturnType<typeof vi.fn> } {
  const getMaxAnisotropy = vi.fn(() => 16);
  return {
    renderer: { shadowMap: {}, capabilities: { getMaxAnisotropy } } as unknown as WebGLRenderer,
    getMaxAnisotropy,
  };
}

/** The image loads handed to three.js, so a test can finish one when it chooses. */
function captureLoads(): { url: string; finish: (map: Texture<HTMLImageElement>) => void }[] {
  const loads: { url: string; finish: (map: Texture<HTMLImageElement>) => void }[] = [];
  vi.spyOn(TextureLoader.prototype, 'load').mockImplementation((url, onLoad) => {
    loads.push({ url, finish: (map) => onLoad?.(map) });
    return new Texture<HTMLImageElement>();
  });
  return loads;
}

describe('finish tileables (mw-e37.450)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the anisotropy limit while the scene is built, never when the image arrives', async () => {
    const loads = captureLoads();
    const { renderer: gl, getMaxAnisotropy } = renderer();
    const view = createGreyboxView(gl, new Scene(), {
      textures: (id) => Promise.resolve(`/assets/texture/${id}.webp`),
    });
    // The testbed's floors wear the glenstone finish (sceneDefaultFinish).
    const group = view.staticGeometry(layoutScene({ ...TEST_SCENE, id: 'testbed' }, testKit));
    expect(getMaxAnisotropy).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => {
      expect(loads).toHaveLength(1);
    });
    const map = new Texture<HTMLImageElement>();
    loads[0]?.finish(map);
    expect(getMaxAnisotropy).toHaveBeenCalledTimes(1);
    expect(map.anisotropy).toBe(8);

    const floor = group.children.find((child) => child.name === 'walkable:glenstone:grid') as Mesh;
    const material = floor.material as StylizedMaterial;
    expect(material.triplanar?.map.value).toBe(map);
    expect(material.triplanar?.amount.value).toBe(1);
    view.dispose();
  });

  it('a scene without finishes never reads it and loads no tileable', async () => {
    const loads = captureLoads();
    const { renderer: gl, getMaxAnisotropy } = renderer();
    const view = createGreyboxView(gl, new Scene());
    const group = view.staticGeometry(layoutScene(TEST_SCENE, testKit));
    await Promise.resolve();
    expect(getMaxAnisotropy).not.toHaveBeenCalled();
    expect(loads).toEqual([]);
    for (const child of group.children) {
      const material = (child as Mesh).material as StylizedMaterial | undefined;
      expect(material?.triplanar ?? null).toBeNull();
    }
    view.dispose();
  });
});
