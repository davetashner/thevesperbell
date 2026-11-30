// The orbit camera in tight spaces (mw-e02.40): a wall close behind the player holds the boom short,
// and the camera rises and slides over the shoulder so the knight does not fill the view.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent, PLAYER_CAMERA_ID, type CameraTuning, type Frozen } from '@content/index';
import { markExercised } from '@content/testing';
import {
  box,
  FakeCollisionWorld,
  RapierCollisionWorld,
  RapierPhysics,
  type GreyboxBox as Box,
  type CollisionWorld,
} from '@sim/index';
import type { Vec3 } from '../loop/render-sync';
import {
  CAMERA_SKIN,
  lookForward,
  lookRight,
  nearPlaneClear,
  nearPlaneReach,
  OrbitCamera,
  RecoveringLength,
  toRadians,
  type CameraLens,
  type OrbitPose,
  type OrbitSubject,
} from './orbit-camera';

const TUNING: Frozen<CameraTuning> = {
  fov: 70,
  near: 0.1,
  pivotHeight: 1.5,
  shoulder: 0.5,
  distance: { min: 2, max: 6, initial: 3.5, step: 0.5 },
  pitch: { min: -70, max: 60, initial: -15 },
  mouseSensitivity: 0.003,
  stick: { deadzone: 0.15, exponent: 2, yawRate: 240, pitchRate: 160 },
  invertY: false,
  collisionRadius: 0.26,
  recoveryTime: 0.3,
  tight: { start: 1.8, full: 1.0, raise: 0.5, shoulder: 0.3 },
};
/** The same rig with the tight-space lift and slide switched off: the camera before mw-e02.40. */
const UNTIGHT: Frozen<CameraTuning> = {
  ...TUNING,
  tight: { ...TUNING.tight, raise: 0, shoulder: 0 },
};

const LENS: CameraLens = { fov: 70, near: 0.1, aspect: 16 / 9 };
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const FLOOR = box(v(-20, -1, -20), v(20, 0, 20));

/**
 * A nook like the mechanism room's (mw-e42.3): `half` m either side of the player (2 m wide), open
 * ahead (−z), a wall `behind` m back, and a ceiling if given.
 */
function nook(behind: number, ceiling?: number, half = 1): Box[] {
  const walls = [
    FLOOR,
    box(v(-half - 0.2, 0, behind), v(half + 0.2, 4, behind + 0.2)), // behind the player
    box(v(-half - 0.2, 0, -3), v(-half, 4, behind)), // left
    box(v(half, 0, -3), v(half + 0.2, 4, behind)), // right
  ];
  if (ceiling !== undefined) {
    walls.push(box(v(-half - 0.2, ceiling, -3), v(half + 0.2, ceiling + 0.2, behind)));
  }
  return walls;
}

/** Standing at the origin, looking along −z, a little down (the rig's starting pitch). */
const subject = (over: Partial<OrbitSubject> = {}): OrbitSubject => ({
  feet: v(0, 0, 0),
  yaw: 0,
  pitch: toRadians(-15),
  height: 1.8,
  ...over,
});

// --- The orbit camera as it was before mw-e02.40 (commit 1062ec05), kept as the AC-3 reference. ---

const along = (from: Vec3, d: Vec3, s: number): Vec3 => ({
  x: from.x + d.x * s,
  y: from.y + d.y * s,
  z: from.z + d.z * s,
});

function referenceClearance(
  collision: CollisionWorld,
  from: Vec3,
  direction: Vec3,
  max: number,
  radius: number,
): number {
  if (max <= 0) return 0;
  const hit = collision.sweepCapsule(
    { radius, height: 2 * radius },
    { ...from, y: from.y - radius },
    direction,
    max,
  );
  return hit === undefined ? max : Math.max(0, hit.distance - CAMERA_SKIN);
}

class ReferenceOrbit {
  zoom: number;
  pullBack = 0;
  readonly #boom: RecoveringLength;
  readonly #shoulder: RecoveringLength;

  constructor(
    private readonly tuning: Frozen<CameraTuning>,
    private readonly collision: CollisionWorld,
  ) {
    this.zoom = tuning.distance.initial;
    this.#boom = new RecoveringLength(tuning.recoveryTime);
    this.#shoulder = new RecoveringLength(tuning.recoveryTime);
  }

  update(subject: OrbitSubject, lens: CameraLens, dt: number) {
    const { tuning, collision } = this;
    const radius = Math.max(tuning.collisionRadius, nearPlaneReach(lens) + CAMERA_SKIN);
    const lift = Math.min(tuning.pivotHeight, subject.height - radius);
    const pivot = { ...subject.feet, y: subject.feet.y + lift };
    const side = tuning.shoulder < 0 ? -1 : 1;
    const right = lookRight(subject.yaw);
    const outward = { x: right.x * side, y: 0, z: right.z * side };
    const reach = Math.abs(tuning.shoulder);
    const shoulder = this.#shoulder.update(
      referenceClearance(collision, pivot, outward, reach, radius),
      reach,
      dt,
    );
    const focus = along(pivot, outward, shoulder);
    const forward = lookForward(subject.yaw, subject.pitch);
    const back = { x: -forward.x, y: -forward.y, z: -forward.z };
    const ideal = this.zoom + this.pullBack;
    const boom = this.#boom.update(
      referenceClearance(collision, focus, back, ideal, radius),
      ideal,
      dt,
    );
    return { position: along(focus, back, boom), forward, focus, boom, ideal, radius };
  }
}

describe('tight spaces: open space is untouched (mw-e02.40)', () => {
  // Open ground, then a wall 2.2 m behind (the boom is pulled in, but stays past tight.start), with
  // the player turning, looking up and down, crouching, zooming, the death beat's pull-back, a wide
  // window and uneven frame times.
  // Looking up on open ground the floor cuts the boom short; only walls make a space tight, so that
  // is placed as before too.
  const scenes: [string, Box[], number][] = [
    ['open ground', [FLOOR], 110],
    ['a wall 2.6 m behind', [FLOOR, box(v(-5, 0, 2.6), v(5, 3, 2.8))], 40],
  ];
  for (const [name, boxes, pitchRange] of scenes) {
    it(`AC-3: ${name}: at full length the camera is placed exactly as before, frame for frame`, () => {
      const collision = new FakeCollisionWorld(boxes);
      const orbit = new OrbitCamera(TUNING, collision);
      const reference = new ReferenceOrbit(TUNING, collision);
      for (let frame = 0; frame < 240; frame++) {
        if (frame === 60) {
          orbit.zoomBy(-3);
          reference.zoom = 2;
        }
        if (frame === 120) {
          orbit.zoomBy(5);
          reference.zoom = 4.5;
        }
        if (frame === 150) orbit.pullBack = reference.pullBack = 0.8;
        if (frame === 200) orbit.pullBack = reference.pullBack = 0;
        const s = subject({
          yaw: Math.sin(frame / 17) * 0.4,
          pitch: toRadians(-30 + ((frame * 7) % pitchRange)),
          height: frame % 50 < 10 ? 1.1 : 1.8,
        });
        const lens = frame % 90 < 30 ? { ...LENS, aspect: 32 / 9 } : LENS;
        const dt = [1 / 60, 1 / 144, 1 / 30][frame % 3] ?? 0;
        const { tight, ...pose } = orbit.update(s, lens, dt);
        expect(pose).toEqual(reference.update(s, lens, dt));
        expect(tight).toBe(0);
      }
    });
  }

  it('AC-3: makes no extra collision queries in open space (the shoulder, then the boom)', () => {
    const collision = new FakeCollisionWorld([FLOOR]);
    let sweeps = 0;
    const counting: CollisionWorld = {
      sweepCapsule: (...args) => {
        sweeps += 1;
        return collision.sweepCapsule(...args);
      },
      raycast: (...args) => collision.raycast(...args),
      overlapCapsule: (...args) => collision.overlapCapsule(...args),
      bodyVelocity: (body) => collision.bodyVelocity(body),
    };
    new OrbitCamera(TUNING, counting).update(subject(), LENS, 0);
    expect(sweeps).toBe(2);
  });
});

describe('tight spaces: lift and slide (mw-e02.40)', () => {
  it('with a wall 0.8 m behind, the camera rises and slides over the shoulder, looking the same way', () => {
    const collision = new FakeCollisionWorld(nook(0.8, undefined, 1.5));
    const before = new OrbitCamera(UNTIGHT, collision).update(subject(), LENS, 0);
    const pose = new OrbitCamera(TUNING, collision).update(subject(), LENS, 0);
    expect(before.boom).toBeLessThan(TUNING.tight.full);
    expect(pose.tight).toBe(1);
    expect(pose.focus.y).toBeCloseTo(before.focus.y + 0.5, 9);
    expect(pose.focus.x).toBeCloseTo(before.focus.x + 0.3, 9);
    expect(pose.forward).toEqual(before.forward);
    expect(0.8 - pose.position.z).toBeGreaterThanOrEqual(0.2);
    expect(nearPlaneClear(collision, pose, LENS)).toBe(true);
  });

  it('does not swing out over a low wall behind (a 2 m landing): the wall would hide the player', () => {
    // The lift room's bottom (mw-e42.6): the middle landing, a block 2 m high, 0.8 m behind.
    const collision = new FakeCollisionWorld([FLOOR, box(v(-3, 0, 0.8), v(3, 2, 2.8))]);
    const pose = new OrbitCamera(TUNING, collision).update(subject(), LENS, 0);
    expect(pose.tight).toBe(1);
    expect(pose.focus.y).toBeCloseTo(2, 9); // lifted level with the landing's top
    expect(pose.position.z).toBeLessThan(0.8); // still in front of its face, not out over it
    expect(nearPlaneClear(collision, pose, LENS)).toBe(true);
  });

  it('drawing a bow keeps the camera over the shoulder: the arrow flies from the player, not the lifted camera', () => {
    const collision = new FakeCollisionWorld(nook(0.8));
    const orbit = new OrbitCamera(TUNING, collision);
    expect(orbit.update(subject(), LENS, 1 / 60).tight).toBe(1);
    const untight = new OrbitCamera(UNTIGHT, collision).update(subject(), LENS, 1 / 60);
    // It eases back down over the recovery time, then sits where the plain camera would.
    const drawn = Array.from({ length: 30 }, () =>
      orbit.update(subject({ aiming: true }), LENS, 1 / 60),
    );
    expect(drawn[0]?.tight).toBeGreaterThan(0);
    const settled = drawn.at(-1);
    expect(settled?.tight).toBe(0);
    expect(settled?.position).toEqual(untight.position);
    // Lowering the bow lifts it again at once.
    expect(orbit.update(subject({ aiming: false }), LENS, 1 / 60).tight).toBe(1);
  });

  it('a floor or a low ceiling cutting the boom short does not make the space tight', () => {
    const floor = new FakeCollisionWorld([FLOOR]);
    const up = new OrbitCamera(TUNING, floor).update(subject({ pitch: toRadians(50) }), LENS, 0);
    expect(up.boom).toBeLessThan(TUNING.tight.start);
    expect(up.tight).toBe(0);
    const ceiling = new FakeCollisionWorld([FLOOR, box(v(-9, 2.2, -9), v(9, 2.4, 9))]);
    const down = new OrbitCamera(TUNING, ceiling).update(
      subject({ pitch: toRadians(-50) }),
      LENS,
      0,
    );
    expect(down.boom).toBeLessThan(TUNING.tight.full);
    expect(down.tight).toBe(0);
  });

  it('lifts and slides in proportion between tight.start and tight.full', () => {
    // allowed = behind − radius − skin; halfway between 1.8 and 1.0 is 1.4.
    const behind = 1.4 + 0.26 + CAMERA_SKIN;
    const collision = new FakeCollisionWorld(nook(behind, undefined, 1.5));
    const pitch = 0; // level, so the boom runs straight back to the wall
    const pose = new OrbitCamera(TUNING, collision).update(subject({ pitch }), LENS, 0);
    expect(pose.tight).toBeCloseTo(0.5, 6);
    expect(pose.focus.y).toBeCloseTo(1.5 + 0.25, 6);
    expect(pose.focus.x).toBeCloseTo(0.5 + 0.15, 6);
  });

  it('a low ceiling and a near side wall hold the lift and slide to what collision allows', () => {
    const collision = new FakeCollisionWorld(nook(0.8, 2.0));
    const pose = new OrbitCamera(TUNING, collision).update(subject(), LENS, 0);
    expect(pose.tight).toBe(1);
    // The focus stops a sphere radius (and skin) short of the ceiling and the right wall.
    expect(pose.focus.y).toBeCloseTo(2.0 - 0.26 - CAMERA_SKIN, 9);
    expect(pose.focus.x).toBeCloseTo(1 - 0.26 - CAMERA_SKIN, 9);
    expect(nearPlaneClear(collision, pose, LENS)).toBe(true);
  });

  it('never puts the near plane in a wall, turning about in a nook on the Rapier world', () => {
    const physics = new RapierPhysics(RAPIER);
    for (const b of nook(0.9, 2.3)) physics.add(b);
    physics.step(0);
    const collision = new RapierCollisionWorld(physics);
    const orbit = new OrbitCamera(TUNING, collision);
    for (let frame = 0; frame < 120; frame++) {
      const s = subject({
        feet: v(Math.sin(frame / 9) * 0.4, 0, 0.3 * Math.cos(frame / 13)),
        yaw: (frame / 120) * 2 * Math.PI,
        pitch: toRadians(-60 + frame),
      });
      const pose = orbit.update(s, LENS, 1 / 60);
      expect(nearPlaneClear(collision, pose, LENS)).toBe(true);
    }
  });

  it('tightness rises at once and eases back to exactly 0 over the recovery time once clear', () => {
    let walls = nook(0.8);
    const collision: CollisionWorld = {
      sweepCapsule: (...args) => new FakeCollisionWorld(walls).sweepCapsule(...args),
      raycast: (...args) => new FakeCollisionWorld(walls).raycast(...args),
      overlapCapsule: (...args) => new FakeCollisionWorld(walls).overlapCapsule(...args),
      bodyVelocity: (body) => new FakeCollisionWorld(walls).bodyVelocity(body),
    };
    const orbit = new OrbitCamera(TUNING, collision);
    expect(orbit.update(subject(), LENS, 1 / 60).tight).toBe(1);
    walls = [FLOOR];
    const tights: number[] = [];
    for (let frame = 0; frame < 30; frame++)
      tights.push(orbit.update(subject(), LENS, 1 / 60).tight);
    for (let i = 1; i < tights.length; i++)
      expect(tights[i]).toBeLessThanOrEqual(tights[i - 1] ?? 1);
    expect(tights[5]).toBeGreaterThan(0); // still easing 0.1 s on
    expect(tights.at(-1)).toBe(0);
    // A cut drops the ease: back in the nook and out again, the camera is open at once.
    walls = nook(0.8);
    orbit.update(subject(), LENS, 1 / 60);
    walls = [FLOOR];
    orbit.cut();
    expect(orbit.update(subject(), LENS, 1 / 60).tight).toBe(0);
  });
});

// --- AC-1: how much of the screen the knight covers, on the game's Rapier world. ---

/** The knight, in metres about the feet, facing −z: legs, torso with pauldrons, head. */
const KNIGHT: readonly { min: Vec3; max: Vec3 }[] = [
  { min: v(-0.22, 0, -0.15), max: v(0.22, 0.95, 0.15) }, // legs and hips
  { min: v(-0.25, 0.95, -0.17), max: v(0.25, 1.4, 0.17) }, // torso
  { min: v(-0.4, 1.3, -0.2), max: v(0.4, 1.58, 0.2) }, // shoulders and pauldrons
  { min: v(-0.14, 1.52, -0.15), max: v(0.14, 1.85, 0.15) }, // head and helmet
];

/** Where a ray from `origin` along `dir` first enters the box, or undefined (slab test). */
function hitBox(origin: Vec3, dir: Vec3, b: { min: Vec3; max: Vec3 }): number | undefined {
  let near = 0;
  let far = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = dir[axis];
    const lo = (b.min[axis] - origin[axis]) / d;
    const hi = (b.max[axis] - origin[axis]) / d;
    near = Math.max(near, Math.min(lo, hi));
    far = Math.min(far, Math.max(lo, hi));
  }
  return near <= far ? near : undefined;
}

/** The camera ray through normalised screen point (sx, sy) ∈ [−1, 1]² for this pose and lens. */
function screenRay(pose: OrbitPose, lens: CameraLens, sx: number, sy: number): Vec3 {
  const f = pose.forward;
  const right = { x: -f.z, y: 0, z: f.x };
  const rl = Math.hypot(right.x, right.z);
  const r = { x: right.x / rl, y: 0, z: right.z / rl };
  const up = { x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x };
  const th = Math.tan(toRadians(lens.fov) / 2);
  const a = sx * th * lens.aspect;
  const b = sy * th;
  return { x: f.x + r.x * a + up.x * b, y: f.y + r.y * a + up.y * b, z: f.z + r.z * a + up.z * b };
}

/** The share of the screen the knight at the origin covers, sampled on a 96 × 54 grid. */
function knightCoverage(pose: OrbitPose, lens: CameraLens): number {
  let covered = 0;
  const [w, h] = [96, 54];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const ray = screenRay(pose, lens, ((i + 0.5) / w) * 2 - 1, ((j + 0.5) / h) * 2 - 1);
      if (KNIGHT.some((b) => hitBox(pose.position, ray, b) !== undefined)) covered += 1;
    }
  }
  return covered / (w * h);
}

/** Whether the line from the camera to `point` passes through the knight. */
function knightHides(pose: OrbitPose, point: Vec3): boolean {
  const dir = {
    x: point.x - pose.position.x,
    y: point.y - pose.position.y,
    z: point.z - pose.position.z,
  };
  return KNIGHT.some((b) => {
    const t = hitBox(pose.position, dir, b);
    return t !== undefined && t < 1;
  });
}

function rapierNook(behind: number): CollisionWorld {
  const physics = new RapierPhysics(RAPIER);
  for (const b of nook(behind)) physics.add(b);
  physics.step(0);
  return new RapierCollisionWorld(physics);
}

describe('tight spaces: the knight on screen (mw-e02.40)', () => {
  // The camera from content, as the game draws it: a 16:9 window.
  const tuning = loadGameContent().get('camera', PLAYER_CAMERA_ID);

  for (const behind of [0.7, 0.9, 1.15]) {
    it(`AC-1: with a wall ${String(behind)} m behind (boom under 1 m), the knight covers under 15% of the screen`, ({
      task,
    }) => {
      markExercised(task, 'camera', PLAYER_CAMERA_ID);
      const collision = rapierNook(behind);
      const s = subject({ pitch: toRadians(tuning.pitch.initial) });
      const old = new OrbitCamera(
        { ...tuning, tight: { ...tuning.tight, raise: 0, shoulder: 0 } },
        collision,
      ).update(s, LENS, 1 / 60);
      const pose = new OrbitCamera(tuning, collision).update(s, LENS, 1 / 60);
      expect(old.boom).toBeLessThan(1);
      // Without the lift and slide the knight fills the view (the bug); with them, under 15%.
      expect(knightCoverage(old, LENS)).toBeGreaterThan(0.15);
      expect(knightCoverage(pose, LENS)).toBeLessThan(0.15);
      // And the knight is still in the picture: the player stays readable.
      expect(knightCoverage(pose, LENS)).toBeGreaterThan(0.01);
      expect(nearPlaneClear(collision, pose, LENS)).toBe(true);
    });
  }

  it('the door ahead (1.2 m, at chest height) is not hidden by the knight in the nook', () => {
    const collision = rapierNook(0.8);
    const s = subject({ pitch: toRadians(tuning.pitch.initial) });
    const pose = new OrbitCamera(tuning, collision).update(s, LENS, 1 / 60);
    const door = v(0, 1.1, -1.2);
    expect(knightHides(pose, door)).toBe(false);
    const old = new OrbitCamera(
      { ...tuning, tight: { ...tuning.tight, raise: 0, shoulder: 0 } },
      collision,
    ).update(s, LENS, 1 / 60);
    expect(knightHides(old, door)).toBe(true);
  });
});
