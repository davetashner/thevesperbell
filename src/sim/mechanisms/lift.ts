// Lifts (mw-e42.6): a platform that travels straight up and down between ordered stops, carrying
// whatever stands on it. A winch cage, a counterweighted floor, a hoist.
//
// - The platform is a set of boxes (a kit piece's parts) hung from the lift's origin. While it
//   travels they are kinematic colliders moving at the lift's speed, which the character controller
//   and physics objects ride; at rest they are fixed colliders exactly at the stop. The colliders are
//   rebuilt only when the velocity changes (setting off, the last step into a stop, stopping), never
//   every tick. The last step into a stop is taken at whatever speed lands on it exactly, so a ride
//   of d metres takes ceil(d / (speed / hz)) ticks.
// - Calls. `callLift` sends it to a stop from wherever it is, moving or not: a `mechanism` receiver
//   bound to the lift whose `key` is a stop id calls it there when its input turns on (a call button
//   on each landing). `sendLift` sends a resting lift to the next open stop up, down, or onwards the
//   way it last travelled, turning round at the end (`up`, `down`, `next` as receiver keys; Interact
//   on the lift's own control is `next`). A lift only stops where it is sent: it passes every stop
//   in between. The control is a point on the platform that rides with it, in reach only from the
//   platform (LIFT_CONTROL_REACH), and cannot be worked while the lift moves.
// - Never stranded: a call is taken from any stop whatever the lift is doing, so the stop's call
//   always brings it. What can still hold it is a body (see Safety): one left across a doorway keeps
//   it at that stop, and one in the shaft turns it back each time, until the body is moved.
// - Closed stops. A stop with a `fact` is closed until that world fact is true: a call to it is
//   refused (`liftRefused`) and `sendLift` skips it, so the lift neither stops there nor answers a
//   call from there. Once the fact is set it is a stop like any other.
// - Safety. Bodies are placed entities with a size that are not level geometry or mechanisms (the
//   door rule). The footprint is the bounding rectangle of the platform's solid parts.
//   - It does not leave a stop while a body stands half in its doorway: a body whose centre is
//     outside the footprint but which reaches into it, level with the platform (its feet no higher
//     than LIFT_CLEARANCE above the platform's top, so one standing on a landing flush with the
//     floor counts). It waits there and reports `liftBlocked` (`doorway`) once.
//   - Going down, a body under it (reaching into the footprint, feet below the platform's underside)
//     that the next step would touch stops it. Going up, the same for a body reaching in from the
//     side above its top (one standing on top of it, centre inside the footprint, just rides).
//     It reports `liftBlocked` (`crush`) and turns back for the stop it last rested at; the call is
//     forgotten. Blocked again on the way back, it waits where it is until the way is clear.
//     `liftBlocked` says which (`turnsBack`), and a lift held between stops reports `liftResumed`
//     when it moves again (mw-e42.27: what its travel sound follows).
//   - It knows nothing about level geometry: the shaft above the footprint must be clear, which is
//     the level's job.
// - State. Height, target, last stop, heading and the departure wait are plain data on the entity, so
//   snapshots, hashes and level deltas carry them; the colliders follow on the next tick.
//
// The component is registered on first use, so a world with no lifts hashes as it always did.

import { defineComponent, type EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { System, World } from '../core/world';
import {
  addAffordanceGate,
  addInteractable,
  InteractableComponent,
  interacted,
} from '../interaction/system';
import { noiseEmitted } from '../noise/events';
import { bodyMaterialOf, PhysicsColliderComponent, rigidBodiesOf } from '../physics/objects';
import type { ColliderHandle, StaticColliderSink } from '../physics/static-colliders';
import { ScenePieceComponent, type LoadedScene } from '../scene/loader';
import { signalReceived } from '../signals/runtime';
import { PlacementCentreComponent, PlacementComponent, placeEntity } from '../stimulus/placement';
import type { Bounds, Vec3 } from '../stimulus/shapes';
import { DoorComponent, SwitchComponent } from './components';

/** One box of a lift's platform, relative to the lift's origin at height 0, metres. */
export interface LiftPart extends Bounds {
  /** Whether it collides (a bar drawn but not solid does not). */
  readonly solid: boolean;
}

/** A place a lift stops. */
export interface LiftStop {
  readonly id: string;
  /** Height of the platform's origin above the lift's origin when it rests here, metres. */
  readonly height: number;
  /** The bool world fact that opens the stop; null: always open. */
  readonly fact: string | null;
}

/** How a lift is made (a scene spawn's lift data). */
export interface LiftSpec {
  readonly parts: readonly LiftPart[];
  /** At least two, lowest first. */
  readonly stops: readonly {
    readonly id: string;
    readonly height: number;
    readonly fact?: string;
  }[];
  /** Metres a second. */
  readonly speed: number;
  /** Seconds it waits at a stop between being sent and setting off; 0 by default. */
  readonly delay?: number;
  /** The stop it starts at; the first by default. */
  readonly start?: string;
  /** Where its own control is, relative to the platform's origin; none: it has no control. */
  readonly control?: Vec3;
}

/** A lift (`mechanisms.lift`; a snapshot and save key, never renamed). */
export interface Lift {
  /** The platform's origin at height 0, metres. */
  readonly origin: Vec3;
  readonly parts: readonly LiftPart[];
  readonly stops: readonly LiftStop[];
  readonly speed: number;
  /** Seconds between being sent from a stop and setting off. */
  readonly delay: number;
  /** Its control, relative to the platform's origin, or null. */
  readonly control: Vec3 | null;
  /** The platform's origin above the lift's origin now, metres. */
  readonly height: number;
  /** Index of the stop it is at or heading for. */
  readonly target: number;
  /** Index of the stop it last rested at: where a blocked lift returns. */
  readonly last: number;
  /** The way it is travelling or last travelled: 1 up, −1 down. */
  readonly heading: 1 | -1;
  /** Ticks left before it sets off from its stop. */
  readonly wait: number;
  /** What is holding it right now, or null. */
  readonly blockedBy: EntityId | null;
  /** Its colliders in the collider sink. */
  readonly colliders: readonly number[];
  /** The height and vertical velocity its colliders stand at, or null before the first tick. */
  readonly built: { readonly height: number; readonly velocity: number } | null;
}

export const LiftComponent = defineComponent<Lift>('mechanisms.lift');

/** Where `sendLift` can send a lift. */
export const LIFT_DIRECTIONS = ['up', 'down', 'next'] as const;
export type LiftDirection = (typeof LIFT_DIRECTIONS)[number];

/** A lift set off from a stop. */
export interface LiftDeparted {
  readonly tick: number;
  readonly entity: EntityId;
  /** The stop it left and the one it is heading for. */
  readonly from: string;
  readonly to: string;
  /** The platform's origin, metres. */
  readonly position: Vec3;
}

export const liftDeparted = defineEvent<LiftDeparted>('liftDeparted');

/** A lift came to rest at a stop. */
export interface LiftArrived {
  readonly tick: number;
  readonly entity: EntityId;
  readonly stop: string;
  readonly position: Vec3;
}

export const liftArrived = defineEvent<LiftArrived>('liftArrived');

/** A body held a lift: in its doorway as it was about to leave, or where it would be crushed. */
export interface LiftBlocked {
  readonly tick: number;
  readonly entity: EntityId;
  readonly by: EntityId;
  readonly reason: 'doorway' | 'crush';
  /**
   * It turned back for the stop it last rested at and travels on; false: it waits where it is (at
   * its doorway, or blocked again on its way back) until the way is clear.
   */
  readonly turnsBack: boolean;
  readonly position: Vec3;
}

export const liftBlocked = defineEvent<LiftBlocked>('liftBlocked');

/**
 * A lift that stood still between stops is moving again (mw-e42.27): the tick after a body turned it
 * back, once the way cleared for one that waited, or when one that waited is called elsewhere. One
 * standing at a stop sets off with `liftDeparted`.
 */
export interface LiftResumed {
  readonly tick: number;
  readonly entity: EntityId;
  /** The stop it is heading for. */
  readonly to: string;
  /** The platform's origin, metres. */
  readonly position: Vec3;
}

export const liftResumed = defineEvent<LiftResumed>('liftResumed');

/** A lift was sent somewhere it will not go. */
export interface LiftRefused {
  readonly tick: number;
  readonly entity: EntityId;
  /** The stop asked for, or null when there was none to go to. */
  readonly stop: string | null;
  /** `closed`: the stop's fact is not set; `nowhere`: no open stop that way, or it is not at rest. */
  readonly reason: 'closed' | 'nowhere';
  readonly source: EntityId | null;
}

export const liftRefused = defineEvent<LiftRefused>('liftRefused');

/** Noise of a lift setting off, dB 1 m away: a winch taking up its chain. */
export const LIFT_LOUDNESS = 60;

/** Reach of a lift's own control, metres: it is worked from the platform, not from a landing. */
export const LIFT_CONTROL_REACH = 1.5;

/** How close a body may come to a moving platform before it stops, metres. */
export const LIFT_CLEARANCE = 0.05;

/** A platform this close to its stop is at it, metres (float error of the last step). */
const ARRIVE_EPSILON = 1e-9;

/** A value known to be present by construction (noUncheckedIndexedAccess can't see it). */
function known<T>(value: T | undefined): T {
  return value as T;
}

/** Whether `stop` can be stopped at now: it has no fact, or its fact is true. */
export function liftStopOpen(world: World<never>, stop: LiftStop): boolean {
  return stop.fact === null || world.facts.get(stop.fact) === true;
}

/** The stop a lift is at or heading for. */
export function liftTarget(lift: Lift): LiftStop {
  return known(lift.stops[lift.target]);
}

/** Whether a lift is at rest at its target stop. */
export function liftResting(lift: Lift): boolean {
  return lift.height === liftTarget(lift).height;
}

/** The stop a lift is resting at, or undefined while it is between stops. */
export function liftStopAt(lift: Lift): LiftStop | undefined {
  return liftResting(lift) ? lift.stops[lift.target] : undefined;
}

/** The platform's origin now, metres. */
export function liftPosition(lift: Lift): Vec3 {
  return { x: lift.origin.x, y: lift.origin.y + lift.height, z: lift.origin.z };
}

/** The box around a lift's solid parts at its height: the footprint, underside and top. */
export function liftBounds(lift: Lift): Bounds {
  const solid = lift.parts.filter((part) => part.solid);
  const lo = (axis: keyof Vec3) => Math.min(...solid.map((part) => part.min[axis]));
  const hi = (axis: keyof Vec3) => Math.max(...solid.map((part) => part.max[axis]));
  const { x, y, z } = liftPosition(lift);
  return {
    min: { x: x + lo('x'), y: y + lo('y'), z: z + lo('z') },
    max: { x: x + hi('x'), y: y + hi('y'), z: z + hi('z') },
  };
}

/**
 * Makes `entity` a lift (see the file header), resting at its starting stop, with its control (when
 * it has one) placed and, where interaction is installed, offering Use. Like `World.add`, deferred to
 * the end of the tick during a step.
 * @throws RangeError for fewer than two stops, stops not in rising order, a repeated or reserved stop
 *   id, an unknown starting stop, no solid part, or a speed or delay that is not a positive (delay:
 *   non-negative) finite number.
 */
export function makeLift(
  world: World<never>,
  entity: EntityId,
  origin: Vec3,
  spec: LiftSpec,
): void {
  const { stops, speed, delay = 0 } = spec;
  if (stops.length < 2) throw new RangeError('a lift needs at least 2 stops');
  stops.forEach((stop, index) => {
    const below = stops[index - 1];
    if (below !== undefined && !(stop.height > below.height)) {
      throw new RangeError(`lift stop "${stop.id}" must be higher than "${below.id}"`);
    }
    if ((LIFT_DIRECTIONS as readonly string[]).includes(stop.id)) {
      throw new RangeError(`lift stop id "${stop.id}" is reserved`);
    }
    if (stops.findIndex((other) => other.id === stop.id) !== index) {
      throw new RangeError(`lift stop "${stop.id}" is listed twice`);
    }
  });
  if (!(Number.isFinite(speed) && speed > 0)) {
    throw new RangeError(`lift speed must be a finite number > 0, got ${String(speed)}`);
  }
  if (!(Number.isFinite(delay) && delay >= 0)) {
    throw new RangeError(`lift delay must be a finite number ≥ 0, got ${String(delay)}`);
  }
  if (!spec.parts.some((part) => part.solid)) throw new RangeError('a lift needs a solid part');
  const start = spec.start === undefined ? 0 : stops.findIndex((stop) => stop.id === spec.start);
  if (start < 0)
    throw new RangeError(`lift starts at "${String(spec.start)}", not one of its stops`);
  // Registered on first use, so a world with no lifts keeps the state hash it always had.
  if (!world.isRegistered(LiftComponent)) world.register(LiftComponent);
  const lift: Lift = {
    origin: { ...origin },
    parts: spec.parts.map((part) => ({
      min: { ...part.min },
      max: { ...part.max },
      solid: part.solid,
    })),
    stops: stops.map(({ id, height, fact }) => ({ id, height, fact: fact ?? null })),
    speed,
    delay,
    control: spec.control === undefined ? null : { ...spec.control },
    height: known(stops[start]).height,
    target: start,
    last: start,
    heading: -1,
    wait: 0,
    blockedBy: null,
    colliders: [],
    built: null,
  };
  world.add(entity, LiftComponent, lift);
  if (lift.control === null) return;
  const at = controlPoint(lift, lift.control);
  if (world.isRegistered(InteractableComponent)) {
    const affordances = [{ verb: 'use' as const, label: 'Work the winch' }];
    addInteractable(
      world,
      entity,
      { affordances, anchor: [0, 0, 0], range: LIFT_CONTROL_REACH },
      at,
    );
  } else placeEntity(world, entity, at);
}

/** Where a lift's `control` is now. */
function controlPoint(lift: Lift, control: Vec3): Vec3 {
  const { x, y, z } = liftPosition(lift);
  return { x: x + control.x, y: y + control.y, z: z + control.z };
}

function refuse(
  world: World<never>,
  entity: EntityId,
  stop: string | null,
  reason: LiftRefused['reason'],
  source: EntityId | null,
): false {
  world.events.emit(liftRefused, { tick: world.tick, entity, stop, reason, source });
  return false;
}

/** Points `lift` at stop `index`: it waits out its delay when it leaves from a stop. */
function head(world: World<never>, entity: EntityId, lift: Lift, index: number): true {
  const atStop = lift.height === known(lift.stops[lift.last]).height;
  const wait = atStop ? Math.round(lift.delay * world.clock.hz) : 0;
  world.set(entity, LiftComponent, { ...lift, target: index, wait, blockedBy: null });
  return true;
}

/**
 * Calls `entity`'s lift to the stop `stop`, from wherever it is and whichever way it is going.
 * Returns whether it turned for it: a lift already at or heading for that stop does nothing, and a
 * closed stop reports `liftRefused`.
 * @throws RangeError for a stop the lift does not have.
 */
export function callLift(
  world: World<never>,
  entity: EntityId,
  stop: string,
  source: EntityId | null = null,
): boolean {
  const lift = world.isRegistered(LiftComponent) ? world.get(entity, LiftComponent) : undefined;
  if (lift === undefined) return false;
  const index = lift.stops.findIndex((own) => own.id === stop);
  if (index < 0) throw new RangeError(`lift has no stop "${stop}"`);
  if (!liftStopOpen(world, known(lift.stops[index]))) {
    return refuse(world, entity, stop, 'closed', source);
  }
  if (index === lift.target) return false;
  return head(world, entity, lift, index);
}

/** The nearest open stop from stop `from` going `step` (1 up, −1 down), or undefined. */
function openStopFrom(
  world: World<never>,
  lift: Lift,
  from: number,
  step: 1 | -1,
): number | undefined {
  for (let index = from + step; index >= 0 && index < lift.stops.length; index += step) {
    if (liftStopOpen(world, known(lift.stops[index]))) return index;
  }
  return undefined;
}

/**
 * Where `sendLift` would send `lift` now: the index of the nearest open stop up or down, or (`next`)
 * onwards the way it last travelled and, failing that, back the other way. Undefined when there is
 * none or the lift is not at rest.
 */
export function liftDestination(
  world: World<never>,
  lift: Lift,
  direction: LiftDirection,
): number | undefined {
  if (!liftResting(lift)) return undefined;
  const from = lift.target;
  if (direction === 'up') return openStopFrom(world, lift, from, 1);
  if (direction === 'down') return openStopFrom(world, lift, from, -1);
  const onwards = openStopFrom(world, lift, from, lift.heading);
  return onwards ?? openStopFrom(world, lift, from, lift.heading === 1 ? -1 : 1);
}

/**
 * Sends `entity`'s resting lift to the next open stop `direction` (see `liftDestination`). Returns
 * whether it was sent; with nowhere to go it reports `liftRefused` (`nowhere`).
 */
export function sendLift(
  world: World<never>,
  entity: EntityId,
  direction: LiftDirection,
  source: EntityId | null = null,
): boolean {
  const lift = world.isRegistered(LiftComponent) ? world.get(entity, LiftComponent) : undefined;
  if (lift === undefined) return false;
  const index = liftDestination(world, lift, direction);
  if (index === undefined) return refuse(world, entity, null, 'nowhere', source);
  return head(world, entity, lift, index);
}

/** A body near a lift: its footprint circle and the heights of its feet and head. */
interface Body {
  readonly entity: EntityId;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly bottom: number;
  readonly top: number;
}

/**
 * Bodies a lift minds: placed, with a size, and not level geometry or mechanisms. One placed at its
 * feet with a centre above them (a character) stands from its feet to the top of its bounding sphere;
 * anything else is its sphere. Needs PlacementCentreComponent registered (`installStimuli` does), as
 * doors do.
 */
function bodies(world: World<never>, self: EntityId): Body[] {
  const found: Body[] = [];
  const pieces = world.isRegistered(ScenePieceComponent);
  world.query(PlacementComponent).forEach((entity, placed) => {
    if (entity === self || placed.radius <= 0) return;
    if (world.has(entity, DoorComponent) || world.has(entity, SwitchComponent)) return;
    if (world.has(entity, LiftComponent)) return;
    if (pieces && world.has(entity, ScenePieceComponent)) return;
    const centre = world.get(entity, PlacementCentreComponent);
    const { x, y, z, radius } = placed;
    found.push(
      centre === undefined
        ? { entity, x, z, radius, bottom: y - radius, top: y + radius }
        : { entity, x, z, radius, bottom: y, top: y + centre.offset.y + centre.radius },
    );
  });
  return found;
}

/** How far outside `box`'s footprint a point is, squared metres (0 inside). */
function outside(box: Bounds, x: number, z: number): number {
  const dx = Math.max(box.min.x - x, 0, x - box.max.x);
  const dz = Math.max(box.min.z - z, 0, z - box.max.z);
  return dx * dx + dz * dz;
}

/**
 * The first body that holds a lift, or null. With `direction` 0: one standing half in its doorway.
 * Going down (−1): one under it within `reach`. Going up (1): one reaching in from the side above it
 * within `reach`.
 */
function holder(
  world: World<never>,
  self: EntityId,
  lift: Lift,
  direction: -1 | 0 | 1,
  reach: number,
): EntityId | null {
  const box = liftBounds(lift);
  for (const body of bodies(world, self)) {
    const gap = outside(box, body.x, body.z);
    if (gap >= body.radius * body.radius) continue;
    const beside = gap > 0;
    const held =
      direction === 0
        ? beside && body.bottom < box.max.y + LIFT_CLEARANCE && body.top > box.min.y
        : direction < 0
          ? body.bottom < box.min.y && body.top > box.min.y - reach
          : beside && body.bottom >= box.max.y && body.bottom < box.max.y + reach;
    if (held) return body.entity;
  }
  return null;
}

/** Brings a lift's colliders and control in line with its height and `velocity`. */
function syncLift(
  world: World<never>,
  entity: EntityId,
  lift: Lift,
  velocity: number,
  sink: StaticColliderSink | undefined,
): Lift {
  const { built } = lift;
  // The control rides with the platform every tick, so its prompt stays where the winch is.
  if (lift.control !== null) placeEntity(world, entity, controlPoint(lift, lift.control));
  if (built?.height === lift.height && built.velocity === velocity) return lift;
  const next = { ...lift, built: { height: lift.height, velocity } };
  if (sink === undefined) return next;
  for (const handle of lift.colliders) sink.remove(handle as ColliderHandle);
  const { x, y, z } = liftPosition(lift);
  const colliders = lift.parts
    .filter((part) => part.solid)
    .map(({ min, max }) =>
      sink.add({
        kind: 'box',
        min: { x: x + min.x, y: y + min.y, z: z + min.z },
        max: { x: x + max.x, y: y + max.y, z: z + max.z },
        ...(velocity !== 0 && { velocity: { x: 0, y: velocity, z: 0 } }),
      }),
    );
  if (world.isRegistered(PhysicsColliderComponent)) {
    const material = bodyMaterialOf(world, entity);
    for (const collider of colliders) rigidBodiesOf(world).setMaterial(collider, material);
    if (world.has(entity, PhysicsColliderComponent)) {
      world.set(entity, PhysicsColliderComponent, { colliders });
    } else world.add(entity, PhysicsColliderComponent, { colliders });
  }
  return { ...next, colliders };
}

/** Moves one lift a tick (see the file header). */
function stepLift(
  world: World<never>,
  entity: EntityId,
  before: Lift,
  sink: StaticColliderSink | undefined,
): void {
  const dt = 1 / world.clock.hz;
  let { height, built, target, last, heading, wait } = before;
  // The physics port moved the colliders at the start of this tick; the height follows them. One
  // put somewhere else since (a delta, a restore) keeps its height and gets new colliders below.
  if (built !== null && built.velocity !== 0) {
    const moved = built.height + built.velocity * dt;
    if (height === built.height) height = moved;
    built = { height: moved, velocity: built.velocity };
  }
  const goal = known(before.stops[target]).height;
  if (height !== goal && Math.abs(goal - height) <= ARRIVE_EPSILON) height = goal;
  let lift: Lift = { ...before, height, built };
  let blockedBy: EntityId | null = null;
  if (height === goal && before.height !== goal) {
    last = target;
    wait = 0;
    const stop = known(lift.stops[target]).id;
    world.events.emit(liftArrived, {
      tick: world.tick,
      entity,
      stop,
      position: liftPosition(lift),
    });
  }
  let velocity = 0;
  if (height !== goal) {
    const atStop = height === known(lift.stops[last]).height;
    let reason: LiftBlocked['reason'] = 'doorway';
    let turnsBack = false;
    if (atStop) {
      blockedBy = holder(world, entity, lift, 0, 0);
      if (blockedBy === null && wait > 0) wait -= 1;
    } else wait = 0;
    if (blockedBy === null && wait === 0) {
      const direction = goal > height ? 1 : -1;
      const pace = Math.min(lift.speed, Math.abs(goal - height) / dt);
      blockedBy = holder(world, entity, lift, direction, pace * dt + LIFT_CLEARANCE);
      if (blockedBy === null) {
        velocity = direction * pace;
        heading = direction;
        if (atStop) {
          const position = liftPosition(lift);
          const from = known(lift.stops[last]).id;
          const to = known(lift.stops[target]).id;
          world.events.emit(liftDeparted, { tick: world.tick, entity, from, to, position });
          world.events.emit(noiseEmitted, {
            tick: world.tick,
            position,
            loudness: LIFT_LOUDNESS,
            kind: 'lift',
            entity,
            source: null,
          });
        } else if ((before.built?.velocity ?? 0) === 0) {
          // It stood still between stops (held, or put there before its first tick) and moves again.
          const to = known(lift.stops[target]).id;
          world.events.emit(liftResumed, {
            tick: world.tick,
            entity,
            to,
            position: liftPosition(lift),
          });
        }
      } else {
        // It would crush what is in its way: back to where it last rested (already heading there,
        // it can only wait).
        reason = 'crush';
        turnsBack = target !== last;
        target = last;
      }
    }
    if (blockedBy !== null && blockedBy !== before.blockedBy) {
      world.events.emit(liftBlocked, {
        tick: world.tick,
        entity,
        by: blockedBy,
        reason,
        turnsBack,
        position: liftPosition(lift),
      });
    }
  }
  lift = { ...lift, target, last, heading, wait, blockedBy };
  world.set(entity, LiftComponent, syncLift(world, entity, lift, velocity, sink));
}

/**
 * The lifts system: moves every lift a tick and keeps its colliders with it. A lift that goes
 * (unloaded, destroyed) takes its colliders with it.
 */
export function liftsSystem<TInput>(sink?: StaticColliderSink): System<TInput> {
  let hooked = false;
  return {
    name: 'lifts',
    run: ({ world: w }) => {
      const world: World<never> = w;
      if (!world.isRegistered(LiftComponent)) return;
      if (!hooked) {
        hooked = true;
        world.onRemove(LiftComponent, (_entity, lift) => {
          for (const handle of lift.colliders) {
            if (sink?.has(handle as ColliderHandle) === true) sink.remove(handle as ColliderHandle);
          }
        });
      }
      for (const entity of [...world.query(LiftComponent).ids()]) {
        stepLift(world, entity, known(world.get(entity, LiftComponent)), sink);
      }
    },
  };
}

/**
 * What drives lifts from outside (`installMechanisms` adds it): Interact on a lift's control sends it
 * on (`next`), offered only while it has somewhere to go; a `mechanism` receiver bound to a lift
 * calls it to the stop its `key` names, or sends it `up`, `down` or `next` (no key: `next`), when
 * its input turns on. Returns a function that removes the subscriptions.
 */
export function liftFeeds<TInput>(world: World<TInput>): () => void {
  const w: World<never> = world;
  const liftOf = (entity: EntityId): Lift | undefined =>
    w.isRegistered(LiftComponent) ? w.get(entity, LiftComponent) : undefined;
  const offs = [
    addAffordanceGate(world, (_world, _actor, target) => {
      const lift = liftOf(target);
      if (lift === undefined || liftDestination(w, lift, 'next') !== undefined) return undefined;
      return liftResting(lift) ? 'The winch has nowhere to take it.' : 'The cage is moving.';
    }),
    world.events.on(interacted, ({ actor, target }) => {
      sendLift(w, target, 'next', actor);
    }),
    world.events.on(signalReceived, ({ receiver, entity, value, graph, key }) => {
      if (receiver !== 'mechanism' || entity === null || !value) return;
      if (liftOf(entity) === undefined) return;
      const where = key ?? 'next';
      if ((LIFT_DIRECTIONS as readonly string[]).includes(where)) {
        sendLift(w, entity, where as LiftDirection, graph);
      } else callLift(w, entity, where, graph);
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}

/** The lifts `addSceneLifts` made, in scene order. */
export function addSceneLifts(world: World<never>, loaded: LoadedScene): EntityId[] {
  const lifts: EntityId[] = [];
  for (const { entity, spawn } of loaded.spawns) {
    const { lift } = spawn;
    if (lift === undefined) continue;
    makeLift(world, entity, spawn.position, lift);
    lifts.push(entity);
  }
  return lifts;
}
