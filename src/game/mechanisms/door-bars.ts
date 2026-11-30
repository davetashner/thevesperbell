// The beam across a barred door (mw-e42.26): a door barred on one face (mw-e42.3) shows a beam on
// that face and none on the other, so its two sides read differently before the prompt does (the
// Deepworks' rule 2: a shortcut is seen before it can be used).
//
// - `doorBarLook` is the beam's box about the leaf's pivot, in the frame the leaf object is drawn in
//   (src/render/mechanisms `createDoorLeaf`), on the face the door's bar is on: across the leaf at
//   half its height for an upright door, on the top or the underside of a trapdoor.
// - `DoorBarViews` keeps the beams of a scene's doors: it makes one the first time a door is seen
//   barred and shows it only while the door's bar is there, so a bar that is lifted disappears, and
//   one that a loaded save has already lifted is hidden as soon as the save is applied. `readout`
//   is what the e2e reads (#app[data-door-bars]): the faces of the beams on screen, by spawn id.
//
// Presentation only: it reads the door and never writes to the sim. No barred door, no beam.

import {
  DoorComponent,
  doorFaces,
  leafPose,
  SceneSpawnComponent,
  type BarFace,
  type Door,
  type EntityId,
  type Vec3,
  type World,
} from '@sim/index';

/** How tall the beam is across an upright door (how wide it lies on a trapdoor), metres. */
export const BAR_HEIGHT = 0.18;
/** How far the beam stands out from the face it is on, metres. */
export const BAR_DEPTH = 0.12;
/** How far the beam reaches past each edge of the leaf, into its brackets on the frame, metres. */
export const BAR_OVERHANG = 0.12;

/** A door's beam: the face it is on, and its box (size and centre, metres) about the leaf's pivot. */
export interface DoorBarLook {
  readonly face: BarFace;
  readonly size: Vec3;
  readonly centre: Vec3;
}

/**
 * The beam of `door`'s bar, or undefined when it has none. `thickness` is how thick the leaf is
 * drawn when that is more than its collider (a model leaf), so the beam is not buried in it.
 */
export function doorBarLook(door: Door, thickness = 0): DoorBarLook | undefined {
  const { bar } = door;
  if (bar === undefined) return undefined;
  const { size, centre } = leafPose(door, 0);
  // The first face looks along the pivot's +z (a trapdoor's: up, +y).
  const side = bar.face === doorFaces(door)[0] ? 1 : -1;
  const length = size.x + 2 * BAR_OVERHANG;
  if (door.kind === 'trapdoor') {
    return {
      face: bar.face,
      size: { x: length, y: BAR_DEPTH, z: BAR_HEIGHT },
      centre: { x: centre.x, y: centre.y + (side * (size.y + BAR_DEPTH)) / 2, z: centre.z },
    };
  }
  const drawn = Math.max(size.z, thickness);
  return {
    face: bar.face,
    size: { x: length, y: BAR_HEIGHT, z: BAR_DEPTH },
    centre: { x: centre.x, y: centre.y, z: centre.z + (side * (drawn + BAR_DEPTH)) / 2 },
  };
}

/** A door whose beam is kept: its entity, and how thick its leaf is drawn when not its collider's. */
export interface BarredLeaf {
  readonly entity: EntityId;
  readonly thickness?: number | undefined;
}

/** A beam on screen (a three.js Object3D satisfies it). */
export interface BarObject {
  visible: boolean;
}

/** The beams of a scene's doors. */
export class DoorBarViews<T extends BarObject> {
  private readonly beams = new Map<EntityId, { readonly object: T; readonly face: BarFace }>();

  /**
   * @param leaves the scene's doors.
   * @param make builds a door's beam and hangs it from the door's leaf object.
   */
  constructor(
    private readonly world: World<never>,
    private readonly leaves: readonly BarredLeaf[],
    private readonly make: (entity: EntityId, look: DoorBarLook) => T,
  ) {}

  /** Shows each barred door's beam (made on first sight) and hides the rest. Call after a step. */
  update(): void {
    for (const { entity, thickness } of this.leaves) {
      const door = this.world.get(entity, DoorComponent);
      const look = door === undefined ? undefined : doorBarLook(door, thickness);
      let beam = this.beams.get(entity);
      if (beam === undefined && look !== undefined) {
        beam = { object: this.make(entity, look), face: look.face };
        this.beams.set(entity, beam);
      }
      if (beam !== undefined) beam.object.visible = look !== undefined;
    }
  }

  /** The face of every beam on screen, by the door's spawn id. */
  readout(): Record<string, BarFace> {
    const shown: Record<string, BarFace> = {};
    for (const [entity, { object, face }] of this.beams) {
      if (!object.visible) continue;
      shown[this.world.get(entity, SceneSpawnComponent)?.id ?? String(entity)] = face;
    }
    return shown;
  }
}
