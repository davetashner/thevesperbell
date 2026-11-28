// What to draw for an area (mw-e06.26): the pure half of drawing the new spell deliveries. A sphere or
// a ground decal is a ring at its radius, a cone is a cone, and a wall (a line, or the capsule a
// volume turns it into) is a strip along its length. The same plan comes from a spell's area shape
// (an instant aoe: centre and facing known) and from a volume's stimulus shape (carried by
// SpellVolumeSpawned), so both draw the same. Nothing here touches a GPU or the sim's state.

import type { SpellEntry } from '@content/index';
import type { StimulusShape, Vec3 } from '@sim/index';

/** What a spell's area shape is, as the content type spells it. */
export type AreaShape = Extract<SpellEntry['delivery'], { kind: 'aoe' }>['shape'];

/** Seconds an instant area stays drawn after it has grown to full size. */
export const AREA_HOLD_SECONDS = 0.6;
/** Seconds a beam stays drawn after it was last traced. */
export const BEAM_HOLD_SECONDS = 0.3;
/** How high above the ground a wall's strip is drawn, metres. */
export const STRIP_HEIGHT = 0.1;

export type AreaPlan =
  | { readonly kind: 'ring'; readonly centre: Vec3; readonly radius: number }
  | {
      readonly kind: 'cone';
      readonly apex: Vec3;
      /** Unit, horizontal. */
      readonly direction: Vec3;
      readonly length: number;
      /** Half the opening angle, radians. */
      readonly halfAngle: number;
    }
  | { readonly kind: 'strip'; readonly from: Vec3; readonly to: Vec3; readonly width: number };

const NORTH: Vec3 = { x: 0, y: 0, z: -1 };

/** The unit horizontal direction of `v`; north when it has none. */
export function flatten(v: Vec3 | undefined): Vec3 {
  if (v === undefined) return NORTH;
  const length = Math.hypot(v.x, v.z);
  return length < 1e-9 ? NORTH : { x: v.x / length, y: 0, z: v.z / length };
}

/** The plan for an instant area of `shape` at `centre`, aimed along `facing`. */
export function planArea(shape: AreaShape, centre: Vec3, facing: Vec3 | undefined): AreaPlan {
  const direction = flatten(facing);
  switch (shape.kind) {
    case 'sphere':
    case 'decal':
      return { kind: 'ring', centre, radius: shape.radius };
    case 'cone':
      return {
        kind: 'cone',
        apex: centre,
        direction,
        length: shape.length,
        halfAngle: (shape.angle / 2) * (Math.PI / 180),
      };
    case 'line':
      return {
        kind: 'strip',
        from: { x: centre.x, y: centre.y + STRIP_HEIGHT, z: centre.z },
        to: {
          x: centre.x + direction.x * shape.length,
          y: centre.y + STRIP_HEIGHT,
          z: centre.z + direction.z * shape.length,
        },
        width: shape.width,
      };
  }
}

/** The plan for a volume's stimulus shape; undefined for shapes a volume never takes. */
export function planVolume(shape: StimulusShape): AreaPlan | undefined {
  switch (shape.kind) {
    case 'sphere':
      return { kind: 'ring', centre: shape.center, radius: shape.radius };
    case 'box':
      return { kind: 'ring', centre: shape.center, radius: shape.halfExtents.x };
    case 'cone':
      return {
        kind: 'cone',
        apex: shape.apex,
        direction: flatten(shape.direction),
        length: shape.length,
        halfAngle: shape.halfAngle,
      };
    case 'capsule':
      return { kind: 'strip', from: shape.from, to: shape.to, width: shape.radius * 2 };
    case 'point':
    case 'contact':
      return undefined;
  }
}
