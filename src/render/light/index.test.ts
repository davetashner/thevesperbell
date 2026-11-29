import { PointLight, Scene, SpotLight } from 'three';
import { describe, expect, it } from 'vitest';
import { createLightRig, grownPool, POOL_STEP } from './index';

describe('light rig pools (mw-e03.37)', () => {
  it('a scene with no lit emitters adds no lights', () => {
    expect(grownPool(0, 0, 6)).toBe(0);
  });

  it('grows in whole steps to hold the lights wanted, up to the cap', () => {
    expect(POOL_STEP).toBe(2);
    expect(grownPool(0, 1, 6)).toBe(2);
    expect(grownPool(0, 3, 6)).toBe(4);
    expect(grownPool(2, 9, 6)).toBe(6);
    expect(grownPool(0, 1, 1)).toBe(1);
  });

  it('never shrinks, so materials do not recompile when lights go out', () => {
    expect(grownPool(4, 1, 6)).toBe(4);
    expect(grownPool(4, 0, 6)).toBe(4);
  });

  it('mw-e32.26: reserve grows the pools before the first frame without lighting anything', () => {
    const scene = new Scene();
    const rig = createLightRig(scene);
    rig.reserve(3, 1);
    const points = scene.children.filter((c): c is PointLight => c instanceof PointLight);
    const spots = scene.children.filter((c): c is SpotLight => c instanceof SpotLight);
    expect(points).toHaveLength(4);
    expect(spots).toHaveLength(2);
    expect([...points, ...spots].every((light) => light.intensity === 0)).toBe(true);
    // The first sync with the lights reserved for adds none, so no material recompiles.
    const count = scene.children.length;
    rig.sync([], []);
    expect(scene.children.length).toBe(count);
    rig.dispose();
  });
});
