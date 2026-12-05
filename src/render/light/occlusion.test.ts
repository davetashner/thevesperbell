import { describe, expect, it } from 'vitest';
import {
  MASK_LOW_OFFSET,
  MASK_SIZE,
  MAX_ZONES,
  bakeMask,
  lightOccluded,
  maskOccluded,
  maskKey,
  maskRect,
  zoneFill,
  type MaskedLight,
} from './occlusion.ts';

const lamp: MaskedLight = { entity: 4, position: { x: -3, y: 1.25, z: 3.5 }, radius: 9 };

describe('light masks (mw-e37.444)', () => {
  it('covers the square of the light’s reach, and rebakes only when the light moves or changes', () => {
    expect(maskRect(lamp)).toEqual({ x0: -12, z0: -5.5, size: 18 });
    expect(maskKey(lamp)).toBe(maskKey({ ...lamp, position: { ...lamp.position } }));
    expect(maskKey(lamp)).not.toBe(maskKey({ ...lamp, radius: 8 }));
    expect(maskKey(lamp)).not.toBe(maskKey({ ...lamp, position: { x: -3, y: 1.25, z: 3.6 } }));
    expect(maskKey(lamp)).not.toBe(maskKey({ ...lamp, entity: 5 }));
  });

  it('AC-1: cells the field says the light cannot reach are dark; the rest are lit', () => {
    // A wall along z = 5 with no opening: nothing north of it is reached.
    const out = new Uint8Array(MASK_SIZE * MASK_SIZE);
    expect(bakeMask(lamp, (at) => at.z < 5, out)).toBe(true);
    const cell = 18 / MASK_SIZE;
    const at = (x: number, z: number) =>
      out[Math.floor((z + 5.5) / cell) * MASK_SIZE + Math.floor((x + 12) / cell)];
    expect(at(-3, 3)).toBe(255);
    expect(at(-3, 7)).toBe(0);
    expect(at(3, 8)).toBe(0);
    // The same answer again changes nothing, so the texture is not uploaded again.
    expect(bakeMask(lamp, (at) => at.z < 5, out)).toBe(false);
  });

  it('AC-2: a cell is lit when the light reaches it at the flame’s height or a metre below (a grille, a low opening)', () => {
    const out = new Uint8Array(MASK_SIZE * MASK_SIZE);
    const heights = new Set<number>();
    bakeMask(
      lamp,
      (at) => {
        heights.add(at.y);
        return at.y < lamp.position.y; // only the low sample gets through
      },
      out,
    );
    expect([...heights].sort()).toEqual([lamp.position.y - MASK_LOW_OFFSET, lamp.position.y]);
    expect(out.every((v) => v === 255)).toBe(true);
  });
});

describe('which lights need a mask (mw-e37.444)', () => {
  // What the sim answers for a light nothing stands in the way of: lit within its radius.
  const open = (at: { x: number; z: number }) =>
    Math.hypot(at.x - lamp.position.x, at.z - lamp.position.z) < lamp.radius;

  it('a light nothing cuts into needs none: its mask is dark only beyond its reach', () => {
    const out = new Uint8Array(MASK_SIZE * MASK_SIZE);
    bakeMask(lamp, open, out);
    expect(out[0]).toBe(0); // a corner of the square, beyond the radius
    expect(maskOccluded(lamp, out)).toBe(false);
    expect(lightOccluded(lamp, open)).toBe(false);
  });

  it('a wall within its reach makes it one', () => {
    const walled = (at: { x: number; z: number }) => open(at) && at.z < 5;
    const out = new Uint8Array(MASK_SIZE * MASK_SIZE);
    bakeMask(lamp, walled, out);
    expect(maskOccluded(lamp, out)).toBe(true);
    expect(lightOccluded(lamp, walled)).toBe(true);
    // Even one dark cell inside the radius counts.
    bakeMask(lamp, open, out);
    out[(MASK_SIZE / 2) * MASK_SIZE + MASK_SIZE / 2] = 0;
    expect(maskOccluded(lamp, out)).toBe(true);
  });
});

describe('ambient zones on the render fill (mw-e37.444)', () => {
  const zone = (id: string, level: number) => ({
    id,
    min: { x: 0, y: 0, z: 0 },
    max: { x: 1, y: 1, z: 1 },
    level,
  });

  it('AC-4: a zone darker than its scene draws its fill darker, by the sim’s ratio', () => {
    const fill = zoneFill(0.26, [zone('side-working', 0.05), zone('lit-hall', 0.52)]);
    expect(fill.reference).toBe(0.26);
    expect(fill.outside).toBe(1);
    expect(fill.zones.map((z) => z.scale)).toEqual([0.05 / 0.26, 2]);
  });

  it('a scene with no ambient draws its fill at the brightest zone, so a lit zone still shows', () => {
    const fill = zoneFill(0, [zone('a', 0.2), zone('b', 0.4)]);
    expect(fill.reference).toBe(0.4);
    expect(fill.outside).toBe(0);
    expect(fill.zones.map((z) => z.scale)).toEqual([0.5, 1]);
    expect(zoneFill(0, [])).toEqual({ reference: 0, outside: 0, zones: [] });
  });

  it('keeps the last MAX_ZONES zones (later zones win in the sim)', () => {
    const many = Array.from({ length: MAX_ZONES + 2 }, (_, i) =>
      zone(`z${String(i)}`, 0.1 * (i + 1)),
    );
    const fill = zoneFill(0.5, many);
    expect(fill.zones).toHaveLength(MAX_ZONES);
    expect(fill.zones[0]?.scale).toBeCloseTo(0.3 / 0.5);
  });
});
