// Rendered light that respects walls (mw-e37.444). Point and spot lights cast no shadows (the style
// bible's budget, and every shadow-casting point light would add six scene passes and a program
// variant), so without this a lamp's glow reaches the floor behind a solid wall. Two pieces, both
// mirrors of the sim's light field, so what looks lit is still what guards see:
//
// - Light masks: for each drawn light, a top-down grid (MASK_SIZE² cells over the square its reach
//   covers) of whether the sim's field lets that light reach each cell, sampled at two heights (the
//   flame's and a metre below it, about knee height under a lamp or a sconce). The stylized shader
//   multiplies the light by the mask at the fragment, offset a little along its normal so a wall's
//   lit face samples the room it faces and its back face the room behind. Masks for every slot live
//   in one small texture and one sampler. Only a light a wall actually cuts into is masked
//   (maskOccluded): the shader's mask code costs software GL about 2 ms a frame, so the stylized
//   material compiles it in only once the rig has such a light.
// - Ambient zones: the sim's ambient zones (a dark side working, a lit hall) as boxes with a fill
//   scale against the scene's ambient, which the stylized shader applies to the hemisphere fill.
//
// Pure data and maths here (unit tested); the texture and the shader live in index.ts and
// ../materials/stylized.ts.

import type { AmbientZone, Vec3 } from '@sim/index';

/** Cells along each side of a light's mask. 64 over a 9 m lamp's 18 m square is 0.28 m a cell. */
export const MASK_SIZE = 64;
/** Mask slots: the rig's point lights first, then its spots (the style bible's 8-light cap). */
export const MASK_SLOTS = 8;
/** The first spot light's slot; the rig draws at most this many point lights. */
export const SPOT_SLOT0 = 6;
/** How far below its flame a light's mask is also sampled, metres (knee height under a lamp). */
export const MASK_LOW_OFFSET = 1;
/** Ambient zones the shader takes; later zones win, as in the sim, so extra early ones are dropped. */
export const MAX_ZONES = 8;

/** A drawn light, as the mask needs it. */
export interface MaskedLight {
  /** The emitting entity, or null (a light stimulus: never masked). */
  readonly entity: number | null;
  readonly position: Vec3;
  readonly radius: number;
}

/** Where a light's mask lies on the floor plan: its low corner and side length, metres. */
export interface MaskRect {
  readonly x0: number;
  readonly z0: number;
  readonly size: number;
}

/** The square a light's reach covers. */
export function maskRect(light: MaskedLight): MaskRect {
  const { x, z } = light.position;
  return { x0: x - light.radius, z0: z - light.radius, size: 2 * light.radius };
}

/** A key that changes whenever a light's mask must be rebaked for where it is. */
export function maskKey(light: MaskedLight): string {
  const { x, y, z } = light.position;
  return `${String(light.entity)}@${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}r${light.radius.toFixed(2)}`;
}

/**
 * Fills `out` (MASK_SIZE², row by row along z, 255 lit and 0 dark) with whether `reaches` says the
 * light gets to each cell's centre at the flame's height or MASK_LOW_OFFSET below it. Returns
 * whether any cell changed.
 */
export function bakeMask(
  light: MaskedLight,
  reaches: (position: Vec3) => boolean,
  out: Uint8Array,
): boolean {
  const { x0, z0, size } = maskRect(light);
  const cell = size / MASK_SIZE;
  const high = light.position.y;
  const low = high - MASK_LOW_OFFSET;
  let changed = false;
  for (let j = 0; j < MASK_SIZE; j++) {
    const z = z0 + (j + 0.5) * cell;
    for (let i = 0; i < MASK_SIZE; i++) {
      const x = x0 + (i + 0.5) * cell;
      const lit = reaches({ x, y: high, z }) || reaches({ x, y: low, z });
      const value = lit ? 255 : 0;
      const at = j * MASK_SIZE + i;
      if (out[at] !== value) {
        out[at] = value;
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Whether a baked mask `tile` darkens anything `light` would otherwise light: a dark cell whose
 * centre is within the light's radius on the plan. (Cells in the square's corners are beyond its
 * reach, so always dark.) False means the light needs no mask. A spot's mask is dark outside its
 * cone too, so a spot short of a full circle always counts as occluded.
 */
export function maskOccluded(light: MaskedLight, tile: Uint8Array): boolean {
  const cell = (2 * light.radius) / MASK_SIZE;
  // A hair inside the radius, so rounding at the very edge never reads as a wall.
  const reach = light.radius * (1 - 1e-6);
  const reach2 = reach * reach;
  for (let j = 0; j < MASK_SIZE; j++) {
    const dz = (j + 0.5) * cell - light.radius;
    for (let i = 0; i < MASK_SIZE; i++) {
      const dx = (i + 0.5) * cell - light.radius;
      if (tile[j * MASK_SIZE + i] === 0 && dx * dx + dz * dz < reach2) return true;
    }
  }
  return false;
}

/** Whether anything cuts into `light` as `reaches` has it: its mask, baked and tested, kept nowhere. */
export function lightOccluded(light: MaskedLight, reaches: (position: Vec3) => boolean): boolean {
  const tile = new Uint8Array(MASK_SIZE * MASK_SIZE);
  bakeMask(light, reaches, tile);
  return maskOccluded(light, tile);
}

/** The ambient fill as the renderer draws it: one level for the hemisphere, and zone scales on it. */
export interface ZoneFill {
  /** The ambient level the hemisphere light is drawn at. */
  readonly reference: number;
  /** The fill's scale outside every zone (the scene's ambient over the reference). */
  readonly outside: number;
  /** The zones the shader takes (the last MAX_ZONES), each with its scale on the reference. */
  readonly zones: readonly { readonly min: Vec3; readonly max: Vec3; readonly scale: number }[];
}

/**
 * The fill for a scene of ambient `ambient` with `zones`. The hemisphere stays at the scene's
 * ambient (so materials that are not stylized look as they always did) unless that is 0, when it
 * takes the brightest zone's level so a lit zone can still be drawn.
 */
export function zoneFill(ambient: number, zones: readonly AmbientZone[]): ZoneFill {
  const kept = zones.slice(-MAX_ZONES);
  const reference = ambient > 0 ? ambient : Math.max(0, ...kept.map((zone) => zone.level));
  const scale = (level: number): number => (reference > 0 ? level / reference : 0);
  return {
    reference,
    outside: scale(ambient),
    zones: kept.map((zone) => ({ min: zone.min, max: zone.max, scale: scale(zone.level) })),
  };
}
