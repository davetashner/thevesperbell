// Area and beam deliveries (mw-e06.7): `aoe` selects every creature and thing in a sphere, cone,
// line (wall) or ground decal; `beam` fires a ray that reflects off `reflective` things. Both reach
// their targets as ordinary delivery hits, so the spell's effect ops (damage, stimulus, force,
// status…) apply to each exactly as for a touch or a bolt; the world's properties, not this file,
// decide what a hit does. Persistent areas are `spawnVolume` ops (volumes.ts) with an optional tick
// interval.
//
// Area (`aoe`). The centre is the caster or, with `origin: "aim"`, the aim point within `range`. A
// cone or line points from the caster toward the aim. Targets are every placed entity but the caster,
// judged by the centre of its bounding sphere (so "a target at 2 m" is 2 m from the centre):
// - sphere: distance ≤ radius.            falloff linear: 1 - d / radius   (0 m 100%, rim 0%)
// - cone:   distance ≤ length, angle off the axis ≤ half the opening.   linear: 1 - d / length
// - line:   along the aim 0..length, sideways ≤ half the width, from CONE_BELOW under the base to
//           the height above it.            linear: 1 - sideways / half width
// - decal:  horizontally ≤ radius, from DECAL_BELOW under the point to DECAL_ABOVE over it.
//                                           linear: 1 - d / radius
// A hit with no falloff has magnitude 1; the pipeline scales damage, stimulus and force ops by a
// hit's magnitude, and a magnitude of 0 (the rim of a linear falloff) is no hit. The first hit is
// always the centre point itself (no target) so point ops (a volume, noise, light) apply once.
// With `settle` an aimed centre first falls straight down onto the first solid collider within that
// many metres (a splash thrown at the air lands on the floor below); with none in reach the cast
// fizzles (`no-floor`): it fell out of the world.
// `lineOfSight` removes targets that are fully covered: every sight line from the centre to the top,
// middle and bottom of the target crosses a solid collider. Partial cover still takes the effect.
//
// Beam. A ray from the caster's muzzle toward the aim, `length` long, traced by the light beams'
// tracer: an opaque thing, a creature or the level's walls stop it; a `reflective` thing turns it by
// its surface normal (an optic's, else the sphere's), at most `maxBounces` times. A reflective thing
// met after the last allowed bounce stops the beam there. Every creature and thing within half the
// `width` of any segment is hit, once, in ascending id; the first hit is the beam's end point. A
// channel calls the delivery every tick, so a held beam re-traces and re-applies each tick.
//
// Deterministic: the sim's own cos and sqrt, no clock or randomness.

import type { EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { BeamTracer, type BeamEnd, type BeamSegment } from '../light/beams';
import { cos } from '../math';
import type { SightWorld } from '../sight/sight-world';
import { boundingSphereOf, PlacementComponent, placementOf } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';
import type { SpellPipeline } from './pipeline';
import type { DeliveryContext, DeliveryHit, DeliveryResult, DeliveryOf } from './registry';

/** How far below a wall's base a target's centre may be and still stand in it (a slope), metres. */
export const LINE_BELOW = 0.5;
/** How far below a decal's point a target's centre may be and still stand on it, metres. */
export const DECAL_BELOW = 0.5;
/** How far above a decal's point a target's centre may be and still stand on it, metres. */
export const DECAL_ABOVE = 1.5;
/** Height of a beam's muzzle above the caster's feet, metres. */
export const BEAM_MUZZLE_HEIGHT = 1.2;
/** Fraction of a target's radius above and below its centre the line-of-sight samples reach. */
export const SIGHT_SAMPLE_REACH = 0.9;

/** A beam was traced (render: draw its segments). */
export interface SpellBeamTracedInfo {
  readonly tick: number;
  readonly caster: EntityId;
  readonly delivery: EntityId;
  readonly width: number;
  readonly segments: readonly BeamSegment[];
  readonly end: BeamEnd;
  readonly bounces: number;
}
export const SpellBeamTraced = defineEvent<SpellBeamTracedInfo>('SpellBeamTraced');

export interface SpellShapeOptions {
  /** Solid colliders that cover targets from an area's `lineOfSight`; none: nothing covers. */
  readonly sight?: SightWorld;
  /** Traces beams (give it the level's statics so walls stop them); a bare tracer by default. */
  readonly tracer?: BeamTracer;
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: Vec3): number => Math.sqrt(dot(a, a));
const linear = (on: boolean, distance: number, reach: number): number =>
  on ? 1 - distance / reach : 1;

/** A candidate target: its id and the centre of its bounding sphere. */
interface Body {
  readonly id: EntityId;
  readonly at: Vec3;
  readonly radius: number;
}

/** Every placed body in ascending id, gathered once per sim tick (casts of one tick share it). */
class BodyScan {
  private world: World<never> | undefined;
  private tick = -1;
  private found: Body[] = [];

  all(world: World<never>): readonly Body[] {
    if (this.world === world && this.tick === world.tick) return this.found;
    const found: Body[] = [];
    world.query(PlacementComponent).forEach((id, placed) => {
      const sphere = boundingSphereOf(world, id, placed);
      found.push({ id, at: { x: sphere.x, y: sphere.y, z: sphere.z }, radius: sphere.radius });
    });
    this.found = found.sort((a, b) => a.id - b.id);
    this.world = world;
    this.tick = world.tick;
    return this.found;
  }
}

/** Whether a sight line from `from` to any of the target's sample points is clear. */
function uncovered(sight: SightWorld, from: Vec3, body: Body): boolean {
  const reach = body.radius * SIGHT_SAMPLE_REACH;
  return [0, reach, -reach].some((dy) => {
    const to = { x: body.at.x, y: body.at.y + dy, z: body.at.z };
    const gap = sub(to, from);
    return dot(gap, gap) < 1e-12 || sight.firstCrossing(from, to) === undefined;
  });
}

/** The unit vector along `v`, or undefined when it is (nearly) zero. */
function unitOf(v: Vec3): Vec3 | undefined {
  const length = norm(v);
  return length < 1e-9 ? undefined : { x: v.x / length, y: v.y / length, z: v.z / length };
}

/** How far above the floor a settled burst is centred, metres, so its own sight lines do not start inside it. */
export const SETTLE_LIFT = 0.1;
/** Halvings of the fall distance when a settling burst finds its floor: millimetre-exact for 10 m. */
const SETTLE_STEPS = 14;

/**
 * Where an area centred at `from` lands when it falls straight down at most `reach` metres: the first
 * solid collider under it (found by bisection on the sight world's segment query, which only says
 * whether a segment touches one), lifted `SETTLE_LIFT` clear of it (or `from` itself, lifted, when it already touches one). Undefined when there
 * is no floor in reach (the water falls out of the world), or when there is no sight world to ask.
 */
function settledOnFloor(
  sight: SightWorld | undefined,
  from: Vec3,
  reach: number,
): Vec3 | undefined {
  if (sight === undefined) return from;
  const at = (drop: number): Vec3 => ({ x: from.x, y: from.y - drop, z: from.z });
  if (sight.firstCrossing(from, at(reach)) === undefined) return undefined;
  let near = 0;
  let far = reach;
  for (let i = 0; i < SETTLE_STEPS; i++) {
    const mid = (near + far) / 2;
    if (sight.firstCrossing(from, at(mid)) === undefined) near = mid;
    else far = mid;
  }
  return at(far - SETTLE_LIFT);
}

function aoe(options: SpellShapeOptions, scan: BodyScan) {
  return (ctx: DeliveryContext<'aoe'>): DeliveryResult => {
    const { world, request, delivery } = ctx;
    const caster = placementOf(world, request.caster);
    if (caster === undefined) return { kind: 'fizzle', reason: 'no-position' };
    const body = boundingSphereOf(world, request.caster, caster);
    const heart: Vec3 = { x: body.x, y: body.y, z: body.z };
    const { shape } = delivery;
    const aimed = delivery.origin === 'aim';
    if (aimed) {
      if (request.aim === undefined) return { kind: 'fizzle', reason: 'no-aim' };
      if (norm(sub(request.aim, caster)) > delivery.range) {
        return { kind: 'fizzle', reason: 'out-of-reach' };
      }
    }
    let centre: Vec3 = aimed && request.aim !== undefined ? request.aim : heart;
    if (aimed && delivery.settle > 0) {
      const floor = settledOnFloor(options.sight, centre, delivery.settle);
      if (floor === undefined) return { kind: 'fizzle', reason: 'no-floor' };
      centre = floor;
    }
    const needsAim = shape.kind === 'cone' || shape.kind === 'line';
    const toward = request.aim === undefined ? undefined : unitOf(sub(request.aim, heart));
    if (needsAim && toward === undefined) return { kind: 'fizzle', reason: 'no-aim' };
    const axis = toward ?? { x: 0, y: 0, z: -1 };
    const flat = unitOf({ x: axis.x, y: 0, z: axis.z }) ?? { x: 0, y: 0, z: -1 };
    const falls = delivery.falloff === 'linear';

    const magnitude = (at: Vec3): number | undefined => {
      const v = sub(at, centre);
      switch (shape.kind) {
        case 'sphere': {
          const d = norm(v);
          return d <= shape.radius ? linear(falls, d, shape.radius) : undefined;
        }
        case 'cone': {
          const d = norm(v);
          if (d > shape.length) return undefined;
          const inside = d === 0 || dot(v, axis) / d >= cos((shape.angle / 2) * (Math.PI / 180));
          return inside ? linear(falls, d, shape.length) : undefined;
        }
        case 'line': {
          const along = v.x * flat.x + v.z * flat.z;
          const side = Math.abs(v.x * flat.z - v.z * flat.x);
          const half = shape.width / 2;
          const inside =
            along >= 0 &&
            along <= shape.length &&
            side <= half &&
            v.y >= -LINE_BELOW &&
            v.y <= shape.height;
          return inside ? linear(falls, side, half) : undefined;
        }
        case 'decal': {
          const d = Math.sqrt(v.x * v.x + v.z * v.z);
          const inside = d <= shape.radius && v.y >= -DECAL_BELOW && v.y <= DECAL_ABOVE;
          return inside ? linear(falls, d, shape.radius) : undefined;
        }
      }
    };

    const hits: DeliveryHit[] = [
      needsAim ? { target: null, point: centre, facing: flat } : { target: null, point: centre },
    ];
    for (const other of scan.all(world)) {
      if (other.id === request.caster) continue;
      const m = magnitude(other.at);
      if (m === undefined || m <= 0) continue;
      if (delivery.lineOfSight && options.sight !== undefined) {
        if (!uncovered(options.sight, centre, other)) continue;
      }
      hits.push({ target: other.id, point: other.at, magnitude: m });
    }
    return { kind: 'hits', hits };
  };
}

/** The distance from `p` to the segment `a`→`b`. */
function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const length2 = dot(ab, ab);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / Math.max(length2, 1e-12)));
  return norm(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t }));
}

function beam(tracer: BeamTracer, scan: BodyScan) {
  return (ctx: DeliveryContext<'beam'>): DeliveryResult => {
    const { world, request, delivery, entity } = ctx;
    const caster = placementOf(world, request.caster);
    if (caster === undefined) return { kind: 'fizzle', reason: 'no-position' };
    if (request.aim === undefined) return { kind: 'fizzle', reason: 'no-aim' };
    const muzzle: Vec3 = { x: caster.x, y: caster.y + BEAM_MUZZLE_HEIGHT, z: caster.z };
    const direction = unitOf(sub(request.aim, muzzle));
    if (direction === undefined) return { kind: 'fizzle', reason: 'no-aim' };
    const path = tracer.traceRay(world, muzzle, direction, {
      range: delivery.length,
      maxBounces: delivery.maxBounces,
      skip: request.caster,
    });
    world.events.emit(SpellBeamTraced, {
      tick: world.tick,
      caster: request.caster,
      delivery: entity,
      width: delivery.width,
      segments: path.segments,
      end: path.end,
      bounces: path.bounces,
    });
    const end = path.segments.reduce<Vec3>((_, segment) => segment.to, muzzle);
    const hits: DeliveryHit[] = [{ target: null, point: end }];
    for (const other of scan.all(world)) {
      if (other.id === request.caster) continue;
      const reach = delivery.width / 2 + other.radius;
      if (path.segments.some((s) => segmentDistance(other.at, s.from, s.to) <= reach)) {
        hits.push({ target: other.id, point: other.at });
      }
    }
    return { kind: 'hits', hits };
  };
}

/** The aoe delivery's section of a spell, for callers that read it (aim preview). */
export type AoeDelivery = DeliveryOf<'aoe'>;
/** The beam delivery's section of a spell. */
export type BeamDelivery = DeliveryOf<'beam'>;

/**
 * Registers the `aoe` and `beam` deliveries on `pipeline`. Call once at setup, outside a step; no
 * system is needed (a channelled beam is re-delivered by the cast phase each tick).
 */
export function installSpellShapes(pipeline: SpellPipeline, options: SpellShapeOptions = {}): void {
  const scan = new BodyScan();
  pipeline.deliveries
    .register('aoe', aoe(options, scan))
    .register('beam', beam(options.tracer ?? new BeamTracer(), scan));
}
