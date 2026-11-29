// The winded pose (mw-e04.25): an additive hunch and breath heave while Exhausted, eased in fast and
// out slowly, on the grey-box humanoid rig from content.

import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/index';
import { boneAngleDeg, compileRig, createPose } from '@render/animation/index';
import {
  BREATH_SECONDS,
  WINDED_BONES,
  WINDED_IN_SECONDS,
  WINDED_OUT_SECONDS,
  WindedPose,
} from './winded-pose';

const rig = compileRig(loadGameContent().get('anim-graph', 'greybox-humanoid'));
const bone = (name: string): number => rig.index.get(name) ?? -1;

/** The pitch (rotation about x, degrees) of bone `i` in a pose whose bones only pitch. */
const pitchDeg = (pose: Float64Array, i: number): number =>
  ((2 * Math.atan2(pose[i * 4] ?? 0, pose[i * 4 + 3] ?? 1)) / Math.PI) * 180;

describe('winded pose (mw-e04.25)', () => {
  it('upright, it hands the pose through untouched', () => {
    const winded = new WindedPose(rig);
    const pose = createPose(rig.bones.length);
    winded.update(false, 1);
    expect(winded.weight).toBe(0);
    expect(winded.adjust(pose)).toBe(pose);
  });

  it('Exhausted, it hunches the spine and chest forward and tips the head up, leaving other bones alone', () => {
    const winded = new WindedPose(rig);
    const pose = createPose(rig.bones.length);
    winded.update(true, WINDED_IN_SECONDS);
    expect(winded.weight).toBe(1);
    const out = winded.adjust(pose);
    expect(out).not.toBe(pose);
    expect(pitchDeg(out, bone('spine'))).toBeLessThan(-10);
    expect(pitchDeg(out, bone('chest'))).toBeLessThan(-5);
    expect(pitchDeg(out, bone('head'))).toBeGreaterThan(10);
    const touched = new Set(WINDED_BONES.map((b) => bone(b.bone)));
    for (let i = 0; i < rig.bones.length; i++) {
      if (!touched.has(i)) expect(boneAngleDeg(out, pose, i)).toBe(0);
    }
    // The input pose is never written to.
    expect(pose).toEqual(createPose(rig.bones.length));
  });

  it('heaves with each breath: the spine moves within a breath and comes back after a whole one', () => {
    const winded = new WindedPose(rig);
    const pose = createPose(rig.bones.length);
    winded.update(true, WINDED_IN_SECONDS);
    const start = pitchDeg(winded.adjust(pose), bone('spine'));
    winded.update(true, BREATH_SECONDS / 4);
    const quarter = pitchDeg(winded.adjust(pose), bone('spine'));
    expect(Math.abs(quarter - start)).toBeGreaterThan(2);
    winded.update(true, (BREATH_SECONDS * 3) / 4);
    expect(pitchDeg(winded.adjust(pose), bone('spine'))).toBeCloseTo(start, 6);
  });

  it('eases in fast and settles slowly once recovered', () => {
    const winded = new WindedPose(rig);
    winded.update(true, WINDED_IN_SECONDS / 2);
    expect(winded.weight).toBeCloseTo(0.5, 9);
    winded.update(true, 10);
    expect(winded.weight).toBe(1);
    winded.update(false, WINDED_IN_SECONDS);
    expect(winded.weight).toBeGreaterThan(0.5);
    winded.update(false, WINDED_OUT_SECONDS);
    expect(winded.weight).toBe(0);
    expect(WINDED_OUT_SECONDS).toBeGreaterThan(WINDED_IN_SECONDS);
  });

  it('layers over the animated pose rather than replacing it', () => {
    const winded = new WindedPose(rig);
    const pose = createPose(rig.bones.length);
    const spine = bone('spine') * 4;
    // A 30° turn about y on the spine survives under the hunch.
    pose[spine + 1] = Math.sin(Math.PI / 12);
    pose[spine + 3] = Math.cos(Math.PI / 12);
    winded.update(true, WINDED_IN_SECONDS);
    const out = winded.adjust(pose);
    expect(boneAngleDeg(out, pose, bone('spine'))).toBeGreaterThan(10);
    expect(Math.abs(out[spine + 1] ?? 0)).toBeGreaterThan(0.2);
  });

  it('a rig without the bones is left as it is, and a longer pose gets a fresh buffer', () => {
    const bare = new WindedPose({ index: new Map() });
    bare.update(true, 1);
    const pose = createPose(2);
    expect(Array.from(bare.adjust(pose))).toEqual(Array.from(pose));
    const longer = createPose(3);
    expect(bare.adjust(longer)).toHaveLength(12);
  });
});
