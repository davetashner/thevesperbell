import { describe, expect, it } from 'vitest';
import { flatten, planArea, planVolume, STRIP_HEIGHT } from './shapes.ts';

const o = { x: 1, y: 2, z: 3 };

describe('area plans (mw-e06.26)', () => {
  it('AC-1: sphere and decal areas are rings of their radius at the centre', () => {
    expect(planArea({ kind: 'sphere', radius: 4 }, o, undefined)).toEqual({
      kind: 'ring',
      centre: o,
      radius: 4,
    });
    expect(planArea({ kind: 'decal', radius: 2 }, o, undefined)).toMatchObject({ radius: 2 });
  });

  it('AC-2: a cone has its length and half its opening angle in radians, along the flat facing', () => {
    const plan = planArea({ kind: 'cone', length: 5, angle: 90 }, o, { x: 0, y: 3, z: 2 });
    expect(plan).toMatchObject({
      kind: 'cone',
      apex: o,
      length: 5,
      direction: { x: 0, y: 0, z: 1 },
    });
    expect(plan.kind === 'cone' && plan.halfAngle).toBeCloseTo(Math.PI / 4);
  });

  it('a wall is a strip from the centre along the facing, raised off the ground', () => {
    const plan = planArea({ kind: 'line', length: 4, width: 2, height: 3 }, o, {
      x: 1,
      y: 0,
      z: 0,
    });
    expect(plan).toEqual({
      kind: 'strip',
      from: { x: 1, y: 2 + STRIP_HEIGHT, z: 3 },
      to: { x: 5, y: 2 + STRIP_HEIGHT, z: 3 },
      width: 2,
    });
  });

  it('flatten gives a unit horizontal direction, north when there is none', () => {
    expect(flatten(undefined)).toEqual({ x: 0, y: 0, z: -1 });
    expect(flatten({ x: 0, y: 4, z: 0 })).toEqual({ x: 0, y: 0, z: -1 });
    expect(flatten({ x: 3, y: 1, z: 4 })).toEqual({ x: 0.6, y: 0, z: 0.8 });
  });

  it('AC-4: a volume plans from its stimulus shape', () => {
    expect(planVolume({ kind: 'sphere', center: o, radius: 3 })).toEqual({
      kind: 'ring',
      centre: o,
      radius: 3,
    });
    expect(
      planVolume({ kind: 'box', center: o, halfExtents: { x: 2, y: 0.5, z: 2 } }),
    ).toMatchObject({ kind: 'ring', radius: 2 });
    expect(
      planVolume({
        kind: 'cone',
        apex: o,
        direction: { x: 0, y: 1, z: 2 },
        length: 4,
        halfAngle: 0.3,
      }),
    ).toEqual({
      kind: 'cone',
      apex: o,
      direction: { x: 0, y: 0, z: 1 },
      length: 4,
      halfAngle: 0.3,
    });
    expect(
      planVolume({ kind: 'capsule', from: o, to: { x: 1, y: 2, z: 7 }, radius: 0.75 }),
    ).toEqual({
      kind: 'strip',
      from: o,
      to: { x: 1, y: 2, z: 7 },
      width: 1.5,
    });
    expect(planVolume({ kind: 'point', at: o })).toBeUndefined();
    expect(planVolume({ kind: 'contact', target: 1 })).toBeUndefined();
  });
});
