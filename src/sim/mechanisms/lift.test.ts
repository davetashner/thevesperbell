/* eslint-disable @typescript-eslint/no-non-null-assertion */
// Lifts (mw-e42.6): a platform between ordered stops that can always be called, never crushes, skips
// a stop closed by a fact and carries its rider. The ACs are named in the test titles.
import type { ControllerTuning, Frozen } from '@content/index';
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import {
  CharacterController,
  characterControllerSystem,
  spawnCharacter,
} from '../character/system';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { liftPersistence } from '../deltas/declarations';
import {
  InteractableComponent,
  INTERACTION_COMPONENTS,
  interacted,
  remoteAffordance,
} from '../interaction/system';
import { noiseEmitted, type NoiseEvent } from '../noise/events';
import { installPhysicsObjects, PhysicsColliderComponent } from '../physics/objects';
import { RapierPhysics } from '../physics/rapier';
import { RapierCollisionWorld } from '../physics/rapier-collision-world';
import { InMemoryColliderSink, type ColliderHandle } from '../physics/static-colliders';
import { registerWorldProperties } from '../properties/components';
import type { KitLookup, SceneSpec } from '../scene/layout';
import { loadScene, registerSceneComponents, ScenePieceComponent } from '../scene/loader';
import type { SignalGraphDef } from '../signals/graph';
import { installSignals, signalSystem } from '../signals/runtime';
import { PlacementComponent, placeEntity, setPlacementCentre } from '../stimulus/placement';
import { installStimuli } from '../stimulus/stimulus';
import {
  callLift,
  LIFT_LOUDNESS,
  liftArrived,
  liftBlocked,
  liftBounds,
  LiftComponent,
  liftDeparted,
  liftDestination,
  liftPosition,
  liftRefused,
  liftResumed,
  liftResting,
  liftStopAt,
  liftStopOpen,
  makeLift,
  sendLift,
  type Lift,
  type LiftArrived,
  type LiftBlocked,
  type LiftDeparted,
  type LiftPart,
  type LiftRefused,
  type LiftResumed,
  type LiftSpec,
} from './lift';
import { addSceneMechanisms } from './scene';
import { installMechanisms, makeSwitch, useSwitch } from './system';

/** A 2 × 2 m floor 0.2 m thick with its top at the origin, and a post that is drawn but not solid. */
const PLATFORM: readonly LiftPart[] = [
  { min: { x: -1, y: -0.2, z: -1 }, max: { x: 1, y: 0, z: 1 }, solid: true },
  { min: { x: -1, y: 0, z: -1 }, max: { x: -0.9, y: 2.2, z: -0.9 }, solid: false },
];

/** Three stops, lowest first: c at the bottom, b 4 m up, a 10 m up. */
const STOPS = [
  { id: 'c', height: 0 },
  { id: 'b', height: 4 },
  { id: 'a', height: 10 },
];
const SPEED = 2;
const OPEN_B = 'shaft.b-open';

function listen(world: World<never>) {
  const log = {
    departed: [] as LiftDeparted[],
    arrived: [] as LiftArrived[],
    blocked: [] as LiftBlocked[],
    refused: [] as LiftRefused[],
    resumed: [] as LiftResumed[],
    noises: [] as NoiseEvent[],
  };
  world.events.on(liftDeparted, (e) => log.departed.push(e));
  world.events.on(liftArrived, (e) => log.arrived.push(e));
  world.events.on(liftBlocked, (e) => log.blocked.push(e));
  world.events.on(liftRefused, (e) => log.refused.push(e));
  world.events.on(liftResumed, (e) => log.resumed.push(e));
  world.events.on(noiseEmitted, (e) => log.noises.push(e));
  return log;
}

function baseWorld(interaction = true): World<never> {
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 3 })))),
  );
  if (interaction) world.register(...INTERACTION_COMPONENTS);
  world.addSystem(signalSystem());
  world.facts.declare(OPEN_B, { type: 'bool', default: false });
  return world;
}

/** A world with mechanisms and one lift at the origin, starting at `a` (the top) unless told. */
function setup(spec: Partial<LiftSpec> = {}, interaction = true) {
  const world = baseWorld(interaction);
  const colliders = new InMemoryColliderSink();
  const off = installMechanisms(world, { colliders });
  const lift = world.spawn();
  makeLift(
    world,
    lift,
    { x: 0, y: 0, z: 0 },
    {
      parts: PLATFORM,
      stops: STOPS,
      speed: SPEED,
      start: 'a',
      ...spec,
    },
  );
  world.step();
  return { world, colliders, lift, off, log: listen(world) };
}

const steps = (world: World<never>, n: number): void => {
  for (let i = 0; i < n; i++) world.step();
};

function liftOf(world: World<never>, entity: EntityId): Lift {
  const lift = world.get(entity, LiftComponent);
  if (lift === undefined) throw new Error('not a lift');
  return lift;
}

/** Steps until the lift rests at `stop`; returns the ticks it took (fails after `limit`). */
function rideTo(world: World<never>, entity: EntityId, stop: string, limit = 2000): number {
  for (let ticks = 0; ticks <= limit; ticks++) {
    const lift = liftOf(world, entity);
    if (liftStopAt(lift)?.id === stop && lift.built?.velocity === 0) return ticks;
    world.step();
  }
  throw new Error(`the lift never came to rest at "${stop}"`);
}

/** A crate-like body: a sphere of `radius` centred at `at`. */
function body(world: World<never>, at: { x: number; y: number; z: number }, radius = 0.3) {
  const entity = world.spawn();
  placeEntity(world, entity, at, radius);
  return entity;
}

/** A character-like body: placed at its feet, standing 1.8 m tall, 0.35 m in radius. */
function person(world: World<never>, feet: { x: number; y: number; z: number }) {
  const entity = world.spawn();
  placeEntity(world, entity, feet, 0.35);
  setPlacementCentre(world, entity, { x: 0, y: 0.9, z: 0 }, 0.9);
  return entity;
}

describe('makeLift', () => {
  it('rests at its starting stop with fixed colliders for its solid parts', () => {
    const { world, lift, colliders } = setup({ start: 'c' });
    const own = liftOf(world, lift);
    expect(liftStopAt(own)?.id).toBe('c');
    expect(liftResting(own)).toBe(true);
    expect(liftPosition(own)).toEqual({ x: 0, y: 0, z: 0 });
    expect(liftBounds(own)).toEqual({ min: { x: -1, y: -0.2, z: -1 }, max: { x: 1, y: 0, z: 1 } });
    expect(colliders.all()).toEqual([
      { kind: 'box', min: { x: -1, y: -0.2, z: -1 }, max: { x: 1, y: 0, z: 1 } },
    ]);
    expect(own.stops.map((stop) => stop.fact)).toEqual([null, null, null]);
    expect(world.has(lift, InteractableComponent)).toBe(false);
  });

  it('refuses a lift that could not work', () => {
    const world = baseWorld();
    const make = (spec: Partial<LiftSpec>) => () => {
      makeLift(
        world,
        world.spawn(),
        { x: 0, y: 0, z: 0 },
        {
          parts: PLATFORM,
          stops: STOPS,
          speed: SPEED,
          ...spec,
        },
      );
    };
    expect(make({ stops: [{ id: 'only', height: 0 }] })).toThrow('at least 2 stops');
    expect(
      make({
        stops: [
          { id: 'low', height: 1 },
          { id: 'high', height: 1 },
        ],
      }),
    ).toThrow('"high" must be higher than "low"');
    expect(
      make({
        stops: [
          { id: 'low', height: 0 },
          { id: 'up', height: 1 },
        ],
      }),
    ).toThrow('"up" is reserved');
    expect(
      make({
        stops: [
          { id: 'low', height: 0 },
          { id: 'mid', height: 1 },
          { id: 'low', height: 2 },
        ],
      }),
    ).toThrow('"low" is listed twice');
    expect(make({ speed: 0 })).toThrow('speed');
    expect(make({ speed: Number.POSITIVE_INFINITY })).toThrow('speed');
    expect(make({ delay: -1 })).toThrow('delay');
    expect(make({ delay: Number.NaN })).toThrow('delay');
    expect(make({ parts: [{ ...PLATFORM[1]! }] })).toThrow('solid part');
    expect(make({ start: 'attic' })).toThrow('"attic"');
    expect(world.isRegistered(LiftComponent)).toBe(false);
  });
});

describe('travel', () => {
  it('AC-1: called from a to c, it arrives in distance / speed seconds (within a tick) and stops', () => {
    const { world, lift, colliders, log } = setup();
    const hz = world.clock.hz;
    expect(callLift(world, lift, 'c')).toBe(true);
    const ticks = rideTo(world, lift, 'c');
    const expected = (10 / SPEED) * hz;
    expect(Math.abs(ticks - expected)).toBeLessThanOrEqual(1);
    // It set off once, with a winch's noise, passed b without stopping and arrived once.
    expect(log.departed.map(({ from, to, position }) => ({ from, to, y: position.y }))).toEqual([
      { from: 'a', to: 'c', y: 10 },
    ]);
    expect(log.noises).toMatchObject([{ kind: 'lift', loudness: LIFT_LOUDNESS, entity: lift }]);
    expect(log.arrived.map(({ stop, position }) => ({ stop, y: position.y }))).toEqual([
      { stop: 'c', y: 0 },
    ]);
    // And it stays: exactly at the stop, on fixed colliders.
    steps(world, 120);
    const own = liftOf(world, lift);
    expect(own.height).toBe(0);
    expect(own).toMatchObject({ target: 0, last: 0, heading: -1, blockedBy: null });
    expect(colliders.all()).toEqual([
      { kind: 'box', min: { x: -1, y: -0.2, z: -1 }, max: { x: 1, y: 0, z: 1 } },
    ]);
    expect(log.arrived).toHaveLength(1);
  });

  it('moves on kinematic colliders at its speed, rebuilt only when the velocity changes', () => {
    const { world, lift, colliders } = setup();
    callLift(world, lift, 'c');
    world.step();
    const first = liftOf(world, lift).colliders;
    expect(colliders.all()).toEqual([
      {
        kind: 'box',
        min: { x: -1, y: 9.8, z: -1 },
        max: { x: 1, y: 10, z: 1 },
        velocity: { x: 0, y: -SPEED, z: 0 },
      },
    ]);
    steps(world, 60);
    expect(liftOf(world, lift).colliders).toEqual(first);
    expect(liftOf(world, lift).height).toBeCloseTo(10 - SPEED, 9);
    expect(liftResting(liftOf(world, lift))).toBe(false);
    expect(liftStopAt(liftOf(world, lift))).toBeUndefined();
  });

  it('takes the last step at whatever speed lands exactly on a stop that is not a whole step away', () => {
    const { world, lift, colliders } = setup({
      stops: [
        { id: 'low', height: 0 },
        { id: 'high', height: 0.99 },
      ],
      start: 'low',
    });
    callLift(world, lift, 'high');
    const ticks = rideTo(world, lift, 'high');
    expect(ticks).toBe(Math.ceil(0.99 / (SPEED / world.clock.hz)) + 1);
    expect(liftOf(world, lift).height).toBe(0.99);
    expect(liftOf(world, lift).heading).toBe(1);
    expect(colliders.all()[0]).toEqual({
      kind: 'box',
      min: { x: -1, y: 0.99 - 0.2, z: -1 },
      max: { x: 1, y: 0.99, z: 1 },
    });
  });

  it('waits out its departure delay at a stop, but not when turned round between stops', () => {
    const { world, lift, log } = setup({ delay: 0.5 });
    const wait = 0.5 * world.clock.hz;
    callLift(world, lift, 'c');
    steps(world, wait - 1);
    expect(log.departed).toHaveLength(0);
    expect(liftOf(world, lift).height).toBe(10);
    world.step();
    expect(log.departed).toHaveLength(1);
    steps(world, 30);
    const height = liftOf(world, lift).height;
    callLift(world, lift, 'a');
    expect(liftOf(world, lift).wait).toBe(0);
    steps(world, 3);
    expect(liftOf(world, lift).height).toBeGreaterThan(height);
    expect(liftOf(world, lift).heading).toBe(1);
  });

  it('runs without a collider sink, and without interaction installed', () => {
    const world = baseWorld(false);
    installMechanisms(world);
    const lift = world.spawn();
    const control = { x: 0.8, y: 1, z: 0 };
    makeLift(
      world,
      lift,
      { x: 2, y: 1, z: 3 },
      { parts: PLATFORM, stops: STOPS, speed: 2, control },
    );
    world.step();
    expect(world.get(lift, PlacementComponent)).toMatchObject({ x: 2.8, y: 2, z: 3 });
    callLift(world, lift, 'b');
    rideTo(world, lift, 'b');
    expect(liftOf(world, lift).colliders).toEqual([]);
    expect(world.get(lift, PlacementComponent)).toMatchObject({ x: 2.8, y: 6, z: 3 });
    world.destroy(lift);
    world.step();
  });

  it('keeps a height it was put at while moving, and catches its colliders up', () => {
    const { world, lift, colliders } = setup();
    callLift(world, lift, 'c');
    steps(world, 10);
    world.set(lift, LiftComponent, { ...liftOf(world, lift), height: 5 });
    world.step();
    expect(liftOf(world, lift).height).toBe(5);
    expect(colliders.all()[0]).toMatchObject({ max: { x: 1, y: 5, z: 1 } });
    world.step();
    expect(liftOf(world, lift).height).toBeCloseTo(5 - SPEED / world.clock.hz, 9);
  });

  it('takes its colliders with it when it goes, even ones the sink has already lost', () => {
    const { world, lift, colliders } = setup();
    expect(colliders.count()).toBe(1);
    world.destroy(lift);
    world.step();
    expect(colliders.count()).toBe(0);
    const again = world.spawn();
    makeLift(world, again, { x: 0, y: 0, z: 0 }, { parts: PLATFORM, stops: STOPS, speed: SPEED });
    steps(world, 2);
    // With no starting stop named, it starts at the first.
    expect(liftStopAt(liftOf(world, again))?.id).toBe('c');
    for (const handle of liftOf(world, again).colliders) colliders.remove(handle as ColliderHandle);
    world.destroy(again);
    world.step();
    expect(colliders.count()).toBe(0);
  });
});

describe('calls', () => {
  it('AC-3: from every stop, with the cage at any other stop or between stops, a call brings it', () => {
    const ids = STOPS.map((stop) => stop.id);
    for (const landing of ids) {
      for (const away of ids.filter((id) => id !== landing)) {
        // The cage rests at another stop.
        const resting = setup({ start: away });
        expect(callLift(resting.world, resting.lift, landing)).toBe(true);
        rideTo(resting.world, resting.lift, landing);
        expect(liftOf(resting.world, resting.lift).height).toBe(
          STOPS.find((stop) => stop.id === landing)?.height,
        );
        // The cage is on its way from this landing to another, half a second out.
        const leaving = setup({ start: landing });
        callLift(leaving.world, leaving.lift, away);
        steps(leaving.world, 30);
        expect(liftResting(liftOf(leaving.world, leaving.lift))).toBe(false);
        expect(callLift(leaving.world, leaving.lift, landing)).toBe(true);
        rideTo(leaving.world, leaving.lift, landing);
        expect(leaving.log.arrived.map((e) => e.stop)).toEqual([landing]);
      }
    }
    // Between two other stops, heading away: it turns round without visiting where it was going.
    const passing = setup({ start: 'b' });
    callLift(passing.world, passing.lift, 'c');
    steps(passing.world, 30);
    callLift(passing.world, passing.lift, 'a');
    rideTo(passing.world, passing.lift, 'a');
    expect(passing.log.arrived.map((e) => e.stop)).toEqual(['a']);
  });

  it('does nothing when called to where it already is or is going, or for what is not a lift', () => {
    const { world, lift } = setup();
    expect(callLift(world, lift, 'a')).toBe(false);
    callLift(world, lift, 'c');
    steps(world, 5);
    expect(callLift(world, lift, 'c')).toBe(false);
    expect(() => callLift(world, lift, 'attic')).toThrow('no stop "attic"');
    const other = world.spawn();
    expect(callLift(world, other, 'a')).toBe(false);
    expect(sendLift(world, other, 'up')).toBe(false);
    // A world that never had a lift: the system and its feeds have nothing to do.
    const bare = baseWorld();
    installMechanisms(bare);
    const thing = bare.spawn();
    expect(callLift(bare, thing, 'a')).toBe(false);
    expect(sendLift(bare, thing, 'next')).toBe(false);
    bare.events.emit(interacted, { actor: thing, target: thing, verb: 'use', affordance: 0 });
    expect(remoteAffordance(bare, thing, thing)).toBeUndefined();
    bare.step();
    expect(bare.isRegistered(LiftComponent)).toBe(false);
  });

  it('is sent up, down, or onwards the way it last went, turning round at the ends', () => {
    const { world, lift, log } = setup({ start: 'b' });
    const own = () => liftOf(world, lift);
    expect(liftDestination(world, own(), 'up')).toBe(2);
    expect(liftDestination(world, own(), 'down')).toBe(0);
    // It has not travelled yet: onwards is down.
    expect(sendLift(world, lift, 'next')).toBe(true);
    rideTo(world, lift, 'c');
    expect(sendLift(world, lift, 'down', 7)).toBe(false);
    world.step();
    expect(log.refused).toEqual([
      { tick: world.tick - 1, entity: lift, stop: null, reason: 'nowhere', source: 7 },
    ]);
    // At the bottom, onwards turns round; then it carries on up, then turns again at the top.
    for (const stop of ['b', 'a', 'b']) {
      expect(sendLift(world, lift, 'next')).toBe(true);
      rideTo(world, lift, stop);
    }
    expect(sendLift(world, lift, 'up')).toBe(true);
    world.step();
    world.step();
    // Moving, it is only called, never sent.
    expect(liftDestination(world, own(), 'next')).toBeUndefined();
    expect(sendLift(world, lift, 'down')).toBe(false);
    rideTo(world, lift, 'a');
    expect(sendLift(world, lift, 'up')).toBe(false);
  });

  it('AC-6: a stop closed by an unset fact is never stopped at, called to or from; once set it is', () => {
    const stops = [STOPS[0]!, { ...STOPS[1]!, fact: OPEN_B }, STOPS[2]!];
    const { world, lift, log } = setup({ stops });
    const own = () => liftOf(world, lift);
    expect(liftStopOpen(world, own().stops[1]!)).toBe(false);
    // A call from the closed landing is refused: the cage stays where it is.
    expect(callLift(world, lift, 'b', 9)).toBe(false);
    world.step();
    expect(log.refused).toEqual([
      { tick: world.tick - 1, entity: lift, stop: 'b', reason: 'closed', source: 9 },
    ]);
    steps(world, 30);
    expect(own().height).toBe(10);
    // Sent on from the top, it passes b and stops at c; sent on again, it passes b back to a.
    expect(liftDestination(world, own(), 'down')).toBe(0);
    sendLift(world, lift, 'next');
    rideTo(world, lift, 'c');
    expect(liftDestination(world, own(), 'up')).toBe(2);
    sendLift(world, lift, 'next');
    rideTo(world, lift, 'a');
    expect(log.arrived.map((e) => e.stop)).toEqual(['c', 'a']);
    // The landing is opened from inside its level: now it is a stop like any other.
    world.facts.set(OPEN_B, true);
    expect(liftStopOpen(world, own().stops[1]!)).toBe(true);
    expect(callLift(world, lift, 'b')).toBe(true);
    rideTo(world, lift, 'b');
    expect(own().height).toBe(4);
    sendLift(world, lift, 'up');
    rideTo(world, lift, 'a');
    sendLift(world, lift, 'next');
    rideTo(world, lift, 'b');
    expect(log.arrived.map((e) => e.stop)).toEqual(['c', 'a', 'b', 'a', 'b']);
  });
});

describe('safety', () => {
  it('AC-4: a body under the descending platform stops it, and it returns to its last stop', () => {
    const { world, lift, log } = setup();
    // A person stands in the shaft at the bottom, half under the platform's edge.
    const victim = person(world, { x: 1.2, y: -0.2, z: 0 });
    callLift(world, lift, 'c');
    for (let i = 0; i < 2000 && log.blocked.length === 0; i++) world.step();
    const at = liftOf(world, lift).height;
    // It stopped short of the head (1.6 m above the feet) by no less than the clearance.
    expect(at - 0.2).toBeGreaterThan(-0.2 + 1.8);
    expect(at - 0.2).toBeLessThan(-0.2 + 1.8 + 0.2);
    expect(log.blocked).toEqual([
      {
        tick: world.tick - 1,
        entity: lift,
        by: victim,
        reason: 'crush',
        turnsBack: true,
        position: { x: 0, y: at, z: 0 },
      },
    ]);
    // mw-e42.27: the tick after it stopped it is moving again, back up, and says so once.
    world.step();
    expect(log.resumed).toEqual([
      { tick: world.tick - 1, entity: lift, to: 'a', position: { x: 0, y: at, z: 0 } },
    ]);
    // The call is forgotten: it goes back to a, where it last rested, and stays.
    expect(liftOf(world, lift)).toMatchObject({ target: 2, last: 2 });
    rideTo(world, lift, 'a');
    expect(log.arrived.map((e) => e.stop)).toEqual(['a']);
    steps(world, 60);
    expect(liftOf(world, lift).height).toBe(10);
    // Called again with the body still there, it turns back again; with the way clear, it arrives.
    callLift(world, lift, 'c');
    for (let i = 0; i < 2000 && log.blocked.length === 1; i++) world.step();
    expect(log.blocked).toHaveLength(2);
    rideTo(world, lift, 'a');
    world.destroy(victim);
    callLift(world, lift, 'c');
    rideTo(world, lift, 'c');
    expect(liftOf(world, lift).height).toBe(0);
  });

  it('minds a crate under it, but not level geometry, mechanisms, points, or what is beside the shaft', () => {
    const { world, lift, log } = setup();
    // None of these stops it: a level piece, a switch and another lift under it, a point with no
    // size, a crate clear of the footprint, and one in the footprint but below the bottom stop.
    world.add(body(world, { x: 0, y: 5, z: 0 }), ScenePieceComponent, { index: 0 } as never);
    makeSwitch(world, body(world, { x: 0, y: 6, z: 0 }), 'lever');
    const other = body(world, { x: 0.5, y: 3, z: 0 });
    makeLift(world, other, { x: 40, y: 0, z: 0 }, { parts: PLATFORM, stops: STOPS, speed: 1 });
    body(world, { x: 0, y: 5, z: 0 }, 0);
    body(world, { x: 1.5, y: 5, z: 0 }, 0.3);
    callLift(world, lift, 'b');
    rideTo(world, lift, 'b');
    expect(log.blocked).toEqual([]);
    // A crate resting in the shaft does.
    const crate = body(world, { x: 0.9, y: 0.3, z: 0.9 }, 0.3);
    callLift(world, lift, 'c');
    for (let i = 0; i < 2000 && log.blocked.length === 0; i++) world.step();
    expect(log.blocked).toMatchObject([{ by: crate, reason: 'crush' }]);
    expect(liftOf(world, lift).height - 0.2).toBeGreaterThan(0.6);
    rideTo(world, lift, 'b');
  });

  it('carries what stands on it, up and down, without minding it', () => {
    const { world, lift, log } = setup({ start: 'c' });
    const rider = person(world, { x: 0.5, y: 0.01, z: 0 });
    callLift(world, lift, 'b');
    for (let i = 0; i < 400; i++) {
      world.step();
      const { x, z } = world.get(rider, PlacementComponent)!;
      placeEntity(world, rider, { x, y: liftOf(world, lift).height + 0.01, z }, 0.35);
    }
    expect(liftOf(world, lift).height).toBe(4);
    callLift(world, lift, 'c');
    for (let i = 0; i < 400; i++) {
      world.step();
      const { x, z } = world.get(rider, PlacementComponent)!;
      placeEntity(world, rider, { x, y: liftOf(world, lift).height + 0.01, z }, 0.35);
    }
    expect(liftOf(world, lift).height).toBe(0);
    expect(log.blocked).toEqual([]);
  });

  it('going up, stops for a body leaning in over the shaft from a landing above, and turns back', () => {
    const { world, lift, log } = setup({ start: 'c' });
    // Standing on a ledge 2 m up, a third of the body over the footprint.
    const leaning = person(world, { x: 1.2, y: 2, z: 0 });
    callLift(world, lift, 'b');
    for (let i = 0; i < 2000 && log.blocked.length === 0; i++) world.step();
    expect(log.blocked).toMatchObject([{ by: leaning, reason: 'crush' }]);
    const at = liftOf(world, lift).height;
    expect(at).toBeLessThan(2);
    expect(at).toBeGreaterThan(2 - 0.2);
    // Blocked on the way back too (something fell in under it), it waits where it is…
    const fallen = body(world, { x: 0, y: at - 0.2 - 0.3 - 0.02, z: 0 }, 0.3);
    steps(world, 30);
    expect(liftOf(world, lift).height).toBe(at);
    expect(log.blocked).toMatchObject([
      { by: leaning, turnsBack: true },
      { by: fallen, reason: 'crush', turnsBack: false },
    ]);
    expect(liftOf(world, lift).blockedBy).toBe(fallen);
    // mw-e42.27: held both ways, it has not moved since it stopped…
    expect(log.resumed).toEqual([]);
    // …until the way is clear, when it says it is moving again, once.
    world.destroy(fallen);
    rideTo(world, lift, 'c');
    expect(log.arrived.map((e) => e.stop)).toEqual(['c']);
    expect(log.resumed.map((e) => e.to)).toEqual(['c']);
    expect(log.departed).toHaveLength(1);
  });

  it('mw-e42.27: a lift waiting in the shaft that is called elsewhere, or one put between stops before its first tick, resumes', () => {
    const { world, lift, log } = setup({ start: 'c' });
    const leaning = person(world, { x: 1.2, y: 2, z: 0 });
    callLift(world, lift, 'b');
    for (let i = 0; i < 2000 && log.blocked.length === 0; i++) world.step();
    const at = liftOf(world, lift).height;
    body(world, { x: 0, y: at - 0.2 - 0.3 - 0.02, z: 0 }, 0.3);
    steps(world, 10);
    expect(log.resumed).toEqual([]);
    // The one above steps back: called up again, it goes on from where it waited.
    world.destroy(leaning);
    callLift(world, lift, 'a');
    world.step();
    expect(log.resumed).toEqual([
      { tick: world.tick - 1, entity: lift, to: 'a', position: { x: 0, y: at, z: 0 } },
    ]);
    rideTo(world, lift, 'a');
    expect(log.resumed).toHaveLength(1);

    // A lift placed between stops (a level delta applied before its first tick) says so as it moves.
    const fresh = setup();
    fresh.world.set(fresh.lift, LiftComponent, { ...liftOf(fresh.world, fresh.lift), height: 7 });
    fresh.world.step();
    expect(fresh.log.resumed.map((e) => e.to)).toEqual(['a']);
    expect(fresh.log.departed).toEqual([]);
  });

  it('does not leave a stop while a body stands half in its doorway', () => {
    const { world, lift, log } = setup({ start: 'c', delay: 0.1 });
    // On the landing, flush with the platform's floor, centre outside but reaching in.
    const dawdler = person(world, { x: 1.2, y: 0.01, z: 0 });
    // Above and below the doorway's height nothing holds it.
    body(world, { x: 1.2, y: -0.6, z: 0 }, 0.3);
    callLift(world, lift, 'b');
    steps(world, 120);
    expect(liftOf(world, lift)).toMatchObject({ height: 0, target: 1, blockedBy: dawdler });
    expect(log.blocked).toEqual([
      {
        tick: world.tick - 120,
        entity: lift,
        by: dawdler,
        reason: 'doorway',
        turnsBack: false,
        position: { x: 0, y: 0, z: 0 },
      },
    ]);
    expect(log.departed).toEqual([]);
    // It steps clear: the lift waits out its delay and goes where it was sent.
    placeEntity(world, dawdler, { x: 2, y: 0.01, z: 0 }, 0.35);
    steps(world, 0.1 * world.clock.hz - 1);
    expect(log.departed).toEqual([]);
    world.step();
    expect(log.departed).toHaveLength(1);
    rideTo(world, lift, 'b');
    // Held at a stop, it set off with liftDeparted: nothing resumed.
    expect(log.resumed).toEqual([]);
  });
});

describe('the control on the platform', () => {
  it('offers the winch, sends the lift on, rides with it, and says why it cannot be worked', () => {
    const stops = [STOPS[0]!, { ...STOPS[1]!, fact: OPEN_B }];
    const control = { x: 0.8, y: 1, z: 0 };
    const { world, lift, log } = setup({ stops, start: 'c', control });
    const actor = world.spawn();
    expect(world.get(lift, InteractableComponent)?.affordances).toMatchObject([
      { verb: 'use', label: 'Work the winch' },
    ]);
    expect(world.get(lift, PlacementComponent)).toMatchObject({ x: 0.8, y: 1, z: 0 });
    // Its only other stop is closed: nowhere to go.
    expect(remoteAffordance(world, actor, lift)).toBeUndefined();
    world.events.emit(interacted, { actor, target: lift, verb: 'use', affordance: 0 });
    world.step();
    expect(log.refused).toMatchObject([{ stop: null, reason: 'nowhere', source: actor }]);
    world.facts.set(OPEN_B, true);
    expect(remoteAffordance(world, actor, lift)).toEqual({ verb: 'use', index: 0 });
    world.events.emit(interacted, { actor, target: lift, verb: 'use', affordance: 0 });
    steps(world, 31);
    // Moving: the control rides with it and cannot be worked.
    expect(world.get(lift, PlacementComponent)?.y).toBeCloseTo(1 + liftOf(world, lift).height, 9);
    expect(liftOf(world, lift).height).toBeGreaterThan(0.9);
    expect(remoteAffordance(world, actor, lift)).toBeUndefined();
    rideTo(world, lift, 'b');
    expect(world.get(lift, PlacementComponent)).toMatchObject({ x: 0.8, y: 5, z: 0 });
    expect(remoteAffordance(world, actor, lift)).toEqual({ verb: 'use', index: 0 });
    // Using something that is not a lift is none of its business.
    world.events.emit(interacted, { actor, target: actor, verb: 'use', affordance: 0 });
    expect(remoteAffordance(world, actor, actor)).toBeUndefined();
  });

  it('stops listening once its feeds are removed', () => {
    const { world, lift, off } = setup({ start: 'c', control: { x: 0, y: 1, z: 0 } });
    off();
    world.events.emit(interacted, { actor: lift, target: lift, verb: 'use', affordance: 0 });
    steps(world, 5);
    expect(liftOf(world, lift).height).toBe(0);
  });
});

// A shaft as a scene writes it: the cage, a call button on each landing, a button that sends it up
// and one wired with no key at all.
const KIT: KitLookup = (id) =>
  id === 'cage'
    ? {
        id,
        purpose: 'interactive',
        parts: [
          { shape: 'box', size: [2, 0.2, 3], offset: [0, -0.1, 0.5], collider: true },
          { shape: 'box', size: [0.1, 2, 0.1], offset: [0.95, 1, 0], collider: false },
        ],
      }
    : id === 'ramp'
      ? {
          id,
          purpose: 'walkable',
          parts: [{ shape: 'wedge', size: [2, 1, 2], offset: [0, 0.5, 0], collider: true }],
        }
      : undefined;

const button = (id: string, x: number, y: number) => ({
  id,
  at: [x, y, 2],
  yaw: 0,
  tags: [],
  switch: { kind: 'button' },
});

const cage = (lift: object, yaw = 90) => ({ id: 'cage', at: [0, 0, 0], yaw, tags: [], lift });

const SHAFT_LIFT = {
  piece: { id: 'cage' },
  speed: 2,
  departAfter: 0.25,
  stops: [
    { id: 'pit', height: 0 },
    { id: 'gallery', height: 3, openWhen: OPEN_B },
    { id: 'lamp', height: 6 },
  ],
  start: 'lamp',
  control: [0.8, 1, 0],
};

const shaft = (lift: object, yaw = 90) =>
  ({
    id: 'shaft',
    grid: 1,
    placements: [],
    spawns: [
      cage(lift, yaw),
      button('call-pit', 2, 0),
      button('call-gallery', 2, 3),
      button('call-lamp', 2, 6),
      button('send-up', 3, 0),
      button('send-on', 4, 0),
      { id: 'lamp-post', at: [9, 0, 9], yaw: 0, tags: [] },
    ],
    signals: [{ graph: { id: 'shaft' }, bindings: { winch: 'cage' } }],
  }) as unknown as SceneSpec;

const receiver = (id: string, key?: string, entity = 'winch') => ({
  id,
  kind: 'receiver' as const,
  receiver: 'mechanism' as const,
  entity,
  ...(key !== undefined && { key }),
});

const SHAFT_GRAPH = {
  id: 'shaft',
  nodes: [
    ...['call-pit', 'call-gallery', 'call-lamp', 'send-up', 'send-on'].map((id) => ({
      id,
      kind: 'button',
      entity: id,
    })),
    receiver('to-pit', 'pit'),
    receiver('to-gallery', 'gallery'),
    receiver('to-lamp', 'lamp'),
    receiver('up', 'up'),
    receiver('on'),
    receiver('post', 'pit', 'lamp-post'),
  ],
  wires: [
    { from: 'call-pit', to: 'to-pit' },
    { from: 'call-gallery', to: 'to-gallery' },
    { from: 'call-lamp', to: 'to-lamp' },
    { from: 'send-up', to: 'up' },
    { from: 'send-on', to: 'on' },
    { from: 'call-pit', to: 'post' },
  ],
} as unknown as SignalGraphDef;

function loadShaft(lift: object = SHAFT_LIFT, yaw = 90) {
  const world = baseWorld();
  installMechanisms(world, { colliders: new InMemoryColliderSink() });
  const loaded = loadScene(world, shaft(lift, yaw), KIT, new InMemoryColliderSink());
  const made = addSceneMechanisms(world, loaded, {
    doors: () => undefined,
    locks: () => undefined,
    graphs: () => SHAFT_GRAPH,
    doorMaterial: () => undefined,
    materials: new Map(),
  });
  const entity = (id: string): EntityId => {
    const found = loaded.spawns.find(({ spawn }) => spawn.id === id);
    if (found === undefined) throw new Error(`no spawn "${id}"`);
    return found.entity;
  };
  world.step();
  return { world, loaded, made, entity, lift: entity('cage'), log: listen(world) };
}

describe('a lift in a scene', () => {
  it('is laid out from its kit piece, turned with the spawn, with its stops, delay and control', () => {
    const { world, made, lift, loaded } = loadShaft();
    expect(made.lifts).toEqual([lift]);
    const own = liftOf(world, lift);
    // Yaw 90 turns the 2 × 3 m floor (reaching towards +z) to 3 × 2 m reaching towards +x.
    const [floor, post] = own.parts;
    expect(floor?.solid).toBe(true);
    expect(floor?.min.x).toBeCloseTo(-1, 9);
    expect(floor?.max.x).toBeCloseTo(2, 9);
    expect(floor?.min.z).toBeCloseTo(-1, 9);
    expect(floor?.max.z).toBeCloseTo(1, 9);
    expect(floor?.min.y).toBeCloseTo(-0.2, 9);
    expect(post?.solid).toBe(false);
    expect(own.stops).toEqual([
      { id: 'pit', height: 0, fact: null },
      { id: 'gallery', height: 3, fact: OPEN_B },
      { id: 'lamp', height: 6, fact: null },
    ]);
    expect(own).toMatchObject({ speed: 2, delay: 0.25, height: 6, target: 2 });
    expect(own.control?.z).toBeCloseTo(-0.8, 9);
    expect(loaded.layout.spawns[0]?.lift?.piece).toBe('cage');
    // The bare minimum: no delay, start or control.
    const bare = loadShaft({ piece: { id: 'cage' }, speed: 1, stops: SHAFT_LIFT.stops }, 0);
    expect(liftOf(bare.world, bare.lift)).toMatchObject({ delay: 0, height: 0, control: null });
    expect(bare.loaded.layout.spawns[0]?.lift).not.toHaveProperty('start');
  });

  it('refuses a piece it does not know, or one with a wedge', () => {
    expect(() => loadShaft({ ...SHAFT_LIFT, piece: { id: 'gondola' } })).toThrow(
      'scene "shaft" lift "cage" uses unknown kit piece "gondola"',
    );
    expect(() => loadShaft({ ...SHAFT_LIFT, piece: { id: 'ramp' } })).toThrow(
      'scene "shaft" lift "cage" carries kit piece "ramp", which has a wedge',
    );
  });

  it('AC-3: the call button on each landing brings the cage through the signal graph', () => {
    const { world, entity, lift, log } = loadShaft();
    world.facts.set(OPEN_B, true);
    for (const [call, stop, height] of [
      ['call-pit', 'pit', 0],
      ['call-lamp', 'lamp', 6],
      ['call-gallery', 'gallery', 3],
      ['call-pit', 'pit', 0],
      ['call-gallery', 'gallery', 3],
      ['call-lamp', 'lamp', 6],
    ] as const) {
      expect(useSwitch(world, entity(call))).toBe(true);
      rideTo(world, lift, stop);
      expect(liftOf(world, lift).height).toBe(height);
    }
    expect(log.arrived.map((e) => e.stop)).toEqual([
      'pit',
      'lamp',
      'gallery',
      'pit',
      'gallery',
      'lamp',
    ]);
    // Pressed while the cage is on its way elsewhere, a call still turns it round.
    useSwitch(world, entity('call-pit'));
    steps(world, 60);
    useSwitch(world, entity('call-lamp'));
    rideTo(world, lift, 'lamp');
    expect(liftOf(world, lift).height).toBe(6);
  });

  it('AC-6: the call button of a closed landing does nothing until its fact is set', () => {
    const { world, entity, lift, log } = loadShaft();
    useSwitch(world, entity('call-gallery'));
    steps(world, 120);
    expect(liftOf(world, lift).height).toBe(6);
    expect(log.refused).toMatchObject([{ stop: 'gallery', reason: 'closed' }]);
    world.facts.set(OPEN_B, true);
    useSwitch(world, entity('call-gallery'));
    rideTo(world, lift, 'gallery');
    expect(liftOf(world, lift).height).toBe(3);
  });

  it('is sent a way by a receiver keyed up, down or next, and onwards by one with no key', () => {
    const { world, entity, lift } = loadShaft();
    useSwitch(world, entity('send-on'));
    rideTo(world, lift, 'pit');
    useSwitch(world, entity('send-up'));
    rideTo(world, lift, 'lamp');
    expect(liftOf(world, lift).height).toBe(6);
  });
});

describe('saved state', () => {
  it('AC-5: its height, target, last stop, heading and wait are what a level delta carries', () => {
    const { world, lift } = setup({ delay: 0.5 });
    const baseline = liftPersistence.capture(world, lift);
    expect(baseline).toEqual({ height: 10, target: 2, last: 2, heading: -1, wait: 0 });
    callLift(world, lift, 'c');
    steps(world, 100);
    const saved = liftPersistence.capture(world, lift);
    expect(liftPersistence.diff(baseline, saved)).toBe(saved);
    expect(saved).toMatchObject({ target: 0, last: 2, heading: -1, wait: 0 });
    expect(saved?.height).toBeLessThan(10);
    // A fresh world: the lift starts at a, then takes up where the saved one was.
    const fresh = setup({ delay: 0.5 });
    expect(liftPersistence.apply(fresh.world, fresh.lift, saved!)).toBe(true);
    // Its first tick puts its colliders there, moving; from then on it keeps pace with the saved one
    // a tick behind, without waiting out a departure delay again.
    fresh.world.step();
    expect(liftOf(fresh.world, fresh.lift)).toMatchObject({ ...saved, blockedBy: null });
    expect(fresh.colliders.all()).toMatchObject([
      { max: { x: 1, y: saved?.height, z: 1 }, velocity: { x: 0, y: -SPEED, z: 0 } },
    ]);
    fresh.world.step();
    world.step();
    expect(liftOf(fresh.world, fresh.lift).height).toBe(liftOf(world, lift).height);
    expect(rideTo(fresh.world, fresh.lift, 'c')).toBe(rideTo(world, lift, 'c'));
    expect(fresh.log.departed).toEqual([]);
    expect(fresh.log.arrived.map((e) => e.stop)).toEqual(['c']);
    // What is not a lift is left alone.
    expect(liftPersistence.capture(world, world.spawn())).toBeUndefined();
  });
});

const TUNING: Frozen<ControllerTuning> = {
  capsule: { radius: 0.35, height: 1.8, crouchHeight: 1.0 },
  speeds: { run: 5, sprint: 7.5, crouch: 2.2 },
  accelTime: 0.15,
  decelTime: 0.1,
  airControl: 0.3,
  gravity: 25,
  maxFallSpeed: 40,
  jumpApex: 1.2,
  coyoteMs: 120,
  jumpBufferMs: 150,
  stepHeight: 0.35,
  slopeLimit: 45,
};

describe('a lift on Rapier', () => {
  function rapierShaft(speed: number) {
    const physics = new RapierPhysics(RAPIER);
    const world = installSignals(
      installStimuli(
        registerWorldProperties(registerSceneComponents(new World<never>({ seed: 5, physics }))),
      ),
    );
    installPhysicsObjects(world);
    world.register(...INTERACTION_COMPONENTS, CharacterController);
    world.addSystem(
      characterControllerSystem({
        collision: new RapierCollisionWorld(physics),
        tuning: TUNING,
        input: () => undefined,
      }),
    );
    installMechanisms(world, { colliders: physics });
    const lift = world.spawn();
    makeLift(
      world,
      lift,
      { x: 0, y: 0, z: 0 },
      {
        parts: PLATFORM,
        stops: STOPS,
        speed,
        start: 'a',
      },
    );
    steps(world, 2);
    const rider = spawnCharacter(world, { x: 0.4, y: 10.01, z: -0.3 });
    steps(world, 10);
    return { world, physics, lift, rider };
  }

  it.each([1, 2.5])(
    'AC-2: a rider standing on the platform stays within 0.05 m of its place on it at %d m/s',
    (speed) => {
      const { world, lift, rider } = rapierShaft(speed);
      const riderOf = () => world.get(rider, CharacterController)!;
      const rest = riderOf().position.y - liftOf(world, lift).height;
      expect(riderOf().grounded).toBe(true);
      let worst = 0;
      const ride = (stop: string) => {
        callLift(world, lift, stop);
        for (let i = 0; i < 3000; i++) {
          world.step();
          const { position } = riderOf();
          const own = liftOf(world, lift);
          worst = Math.max(
            worst,
            Math.abs(position.y - own.height - rest),
            Math.abs(position.x - 0.4),
            Math.abs(position.z + 0.3),
          );
          if (liftStopAt(own)?.id === stop && own.built?.velocity === 0) return;
        }
        throw new Error(`never reached ${stop}`);
      };
      // Down the whole shaft, up to the middle, and turned round between stops.
      ride('c');
      ride('b');
      callLift(world, lift, 'a');
      steps(world, 40);
      ride('c');
      steps(world, 30);
      expect(riderOf().grounded).toBe(true);
      expect(riderOf().position.y - liftOf(world, lift).height).toBeCloseTo(rest, 3);
      expect(worst).toBeLessThan(0.05);
    },
  );

  it('binds its colliders to the entity and frees them when it goes', () => {
    const { world, physics, lift } = rapierShaft(2);
    const before = physics.count();
    const bound = world.get(lift, PhysicsColliderComponent)?.colliders;
    expect(bound).toEqual(liftOf(world, lift).colliders);
    expect(bound).toHaveLength(1);
    callLift(world, lift, 'b');
    steps(world, 3);
    const moving = world.get(lift, PhysicsColliderComponent)?.colliders;
    expect(moving).toEqual(liftOf(world, lift).colliders);
    expect(moving).not.toEqual(bound);
    expect(physics.velocityOf(moving?.[0] as ColliderHandle)).toEqual({ x: 0, y: -2, z: 0 });
    expect(physics.count()).toBe(before);
    world.destroy(lift);
    world.step();
    expect(physics.count()).toBe(before - 1);
  });
});
