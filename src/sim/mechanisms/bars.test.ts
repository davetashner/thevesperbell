// Barred doors (mw-e42.3): a door barred on one face opens only once the bar is lifted, by hand only
// from that face's side; a remote use lifts it from either side; lifting is for good; a bar and a
// lock are independent.
import { describe, expect, it } from 'vitest';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { breakableBroken } from '../breakables/events';
import { factChanged, type FactChange } from '../facts/store';
import {
  addAffordanceGate,
  addInteractor,
  installInteraction,
  interacted,
  interactionRefused,
  interactionPrompt,
  interactRemotely,
} from '../interaction/system';
import type { ActorView } from '../interaction/focus';
import type { ActionButton } from '../input/action-frame';
import { addInventory, InventoryRules, type InventoryItemDef } from '../inventory/inventory';
import { InMemoryColliderSink } from '../physics/static-colliders';
import {
  addProperties,
  registerWorldProperties,
  type WorldPropertyInit,
} from '../properties/components';
import type { SignalGraphDef } from '../signals/graph';
import { addSignalGraph, installSignals, signalSystem } from '../signals/runtime';
import { PlacementComponent, placeEntity } from '../stimulus/placement';
import { installStimuli, stimulusSystem } from '../stimulus/stimulus';
import {
  BAR_FACES,
  DoorComponent,
  LockComponent,
  type BarFace,
  type Door,
  type DoorProfile,
  type LockSpec,
} from './components';
import {
  doorBarred,
  doorBlocked,
  doorUnbarred,
  type DoorBlocked,
  lockRefused,
  type DoorBarred,
  type DoorUnbarred,
  type LockRefused,
} from './events';
import { doorFaces, onDoorSide, type DoorFrame } from './geometry';
import { keyring } from './keys';
import {
  BARRED_REASON,
  closeDoor,
  doorAffordances,
  doorStatus,
  installMechanisms,
  LIFT_BAR_LABEL,
  liftBar,
  makeDoor,
  openDoor,
  refreshAffordances,
  slamDoor,
  useSwitch,
  makeSwitch,
} from './system';

const WOODEN_DOOR: DoorProfile = {
  id: 'wooden-door',
  kind: 'hinged',
  size: { x: 1.2, y: 2.2, z: 0.1 },
  seconds: 1,
  crush: 0,
  manual: true,
  blocks: { light: true, gas: true, sound: true },
  loudness: 50,
};
const PORTCULLIS: DoorProfile = {
  ...WOODEN_DOOR,
  id: 'portcullis',
  kind: 'portcullis',
  manual: false,
};
const HATCH: DoorProfile = {
  ...WOODEN_DOOR,
  id: 'trapdoor',
  kind: 'trapdoor',
  size: { x: 1.2, y: 1.2, z: 0.1 },
};
const VAULT_LOCK: LockSpec = {
  id: 'vault',
  tier: 2,
  pickTier: null,
  sealed: false,
  tags: [],
  hint: 'Locked.',
};
const ITEMS: InventoryItemDef[] = [
  {
    id: 'vault-key',
    category: 'key',
    stackable: false,
    flags: { unique: false, questItem: false },
    key: { opens: ['vault'] },
  },
];
const FACT = 'loop-room.shortcut-open';
const ORIGIN = { x: 0, y: 0, z: 0 };
/** The centre of the wooden door's closed leaf at ORIGIN: where its bar events are heard from. */
const LEAF = { x: 0, y: 1.1, z: 0 };
/** Look yaws: 0 faces −z (south), π faces +z (north). */
const SOUTHWARD = 0;
const NORTHWARD = Math.PI;
const DOWN: ActionButton = { pressed: true, held: true, released: false };

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

/** A world with interaction (views and presses set by the test), signals and mechanisms. */
function setup() {
  const world = installSignals(
    installStimuli(registerWorldProperties(new World<never>({ seed: 7 }))),
  );
  const views = new Map<EntityId, ActorView>();
  const pressing = new Set<EntityId>();
  installInteraction(world, {
    view: (_world, actor) => views.get(actor),
    input: (_inputs, actor) => (pressing.has(actor) ? DOWN : undefined),
  });
  world.addSystem(stimulusSystem()).addSystem(signalSystem());
  const rules = new InventoryRules(ITEMS);
  installMechanisms(world, { colliders: new InMemoryColliderSink(), keys: keyring(rules) });
  const log = {
    barred: [] as DoorBarred[],
    unbarred: [] as DoorUnbarred[],
    refused: [] as LockRefused[],
    facts: [] as FactChange[],
  };
  world.events.on(doorBarred, (e) => log.barred.push(e));
  world.events.on(doorUnbarred, (e) => log.unbarred.push(e));
  world.events.on(lockRefused, (e) => log.refused.push(e));
  world.events.on(factChanged, (e) => log.facts.push(e));

  /** A character standing at `at`, looking along `yaw`, with `items` in its pack. */
  const stand = (
    at: { x: number; y: number; z: number },
    yaw: number,
    items: readonly string[] = [],
  ): EntityId => {
    const actor = world.spawn();
    placeEntity(world, actor, at, 0.3);
    addInteractor(world, actor);
    addInventory(world, actor);
    for (const item of items) rules.add(world, actor, item, 1);
    views.set(actor, { origin: { x: at.x, y: at.y + 1, z: at.z }, yaw });
    return actor;
  };
  /** One tick with `actor` pressing Interact. */
  const press = (actor: EntityId): void => {
    pressing.add(actor);
    world.step();
    pressing.delete(actor);
  };
  return { world, log, stand, press };
}

function door(
  world: World<never>,
  instance: Partial<Parameters<typeof makeDoor>[3]> = {},
  profile: DoorProfile = WOODEN_DOOR,
  init: WorldPropertyInit = {},
): EntityId {
  const entity = world.spawn();
  addProperties(world, entity, init);
  makeDoor(world, entity, profile, { origin: ORIGIN, swing: 'back', ...instance });
  refreshAffordances(world, entity);
  return entity;
}

const doorOf = (world: World<never>, entity: EntityId): Door =>
  must(world.get(entity, DoorComponent));

const NORTH_BAR = { bar: { face: 'north', fact: FACT } } as const;

describe('barred doors (mw-e42.3)', () => {
  it('AC-1: interacting from the south of a door barred on its north face leaves it closed and reports barred-other-side', () => {
    const { world, log, stand, press } = setup();
    const gate = door(world, NORTH_BAR);
    const actor = stand({ x: 0, y: 0, z: -1 }, NORTHWARD);
    expect(doorStatus(world, gate)).toBe('barred');
    world.step();
    // The prompt says so: Open is offered greyed, with the reason.
    expect(interactionPrompt(world, actor)).toMatchObject({
      target: gate,
      verb: 'open',
      label: 'Open door',
      available: false,
      reason: BARRED_REASON,
    });
    expect(BARRED_REASON).toBe('Barred from the other side');
    // Interact only tries the door against its bar (mw-e42.26): it is reported, once per press, and
    // nothing else happens: the door and the bar stay.
    press(actor);
    const pressed = world.tick - 1;
    world.step();
    expect(doorOf(world, gate)).toMatchObject({ openness: 0, target: 0, bar: NORTH_BAR.bar });
    expect(doorStatus(world, gate)).toBe('barred');
    expect(log.unbarred).toEqual([]);
    expect(world.facts.get(FACT)).toBeUndefined();
    expect(log.barred).toEqual([
      { tick: pressed, entity: gate, face: 'north', source: actor, position: LEAF },
    ]);
    // An interaction that arrives anyway (not through the prompt) is refused and reported.
    world.events.emit(interacted, { actor, target: gate, verb: 'open', affordance: 0 });
    world.step();
    expect(log.barred.slice(1)).toEqual([
      { tick: world.tick - 1, entity: gate, face: 'north', source: actor, position: LEAF },
    ]);
    expect(doorOf(world, gate).target).toBe(0);
  });

  it('mw-e42.26: only a press the bar itself refused rattles the door', () => {
    const { world, log, stand, press } = setup();
    // A locked, unbarred door refuses the press for want of a key: no bar, no rattle.
    const locked = door(world, { lock: VAULT_LOCK });
    const south = stand({ x: 0, y: 0, z: -1 }, NORTHWARD);
    press(south);
    expect(log.barred).toEqual([]);
    world.destroy(locked);
    world.destroy(south);
    // On the bar's side with something else in the way of Open (hands full), the bar is in reach:
    // the press is refused, but not by the bar.
    const gate = door(world, NORTH_BAR);
    const north = stand({ x: 0, y: 0, z: 1 }, SOUTHWARD);
    const off = addAffordanceGate(world, () => 'Hands full');
    press(north);
    expect(log.barred).toEqual([]);
    expect(doorStatus(world, gate)).toBe('barred');
    off();
    // A refused press on something that is not a door is none of the mechanisms' business.
    world.events.emit(interactionRefused, { actor: north, target: north, verb: 'open' });
    expect(log.barred).toEqual([]);
  });

  it('AC-1: a character exactly on the door plane, or with no position, is on neither side', () => {
    const { world, log, stand } = setup();
    const gate = door(world, NORTH_BAR);
    const onPlane = stand({ x: 0.3, y: 0, z: 0 }, NORTHWARD);
    const nowhere = world.spawn();
    for (const actor of [onPlane, nowhere]) {
      world.events.emit(interacted, { actor, target: gate, verb: 'open', affordance: 0 });
    }
    world.step();
    expect(log.barred.map((e) => e.source)).toEqual([onPlane, nowhere]);
    expect(doorStatus(world, gate)).toBe('barred');
  });

  it('AC-2: interacting from the north lifts the bar for good, opens the door and sets the fact once', () => {
    const { world, log, stand, press } = setup();
    const gate = door(world, NORTH_BAR);
    const actor = stand({ x: 0, y: 0, z: 1 }, SOUTHWARD);
    world.step();
    expect(interactionPrompt(world, actor)).toMatchObject({
      verb: 'open',
      label: LIFT_BAR_LABEL,
      available: true,
    });
    press(actor);
    const tick = world.tick - 1;
    expect('bar' in doorOf(world, gate)).toBe(false);
    expect(doorOf(world, gate).target).toBe(1);
    expect(log.unbarred).toEqual([
      { tick, entity: gate, face: 'north', source: actor, fact: FACT, position: LEAF },
    ]);
    expect(world.facts.get(FACT)).toBe(true);
    expect(log.facts).toMatchObject([{ key: FACT, new: true, source: actor }]);

    // It never bars again: closed, it opens from the south like any door, and the fact is not rewritten.
    for (let i = 0; i < 80; i++) world.step();
    expect(doorStatus(world, gate)).toBe('open');
    expect(closeDoor(world, gate)).toBe(true);
    for (let i = 0; i < 80; i++) world.step();
    expect(doorStatus(world, gate)).toBe('closed');
    const southerner = stand({ x: 0, y: 0, z: -1 }, NORTHWARD);
    world.step();
    expect(interactionPrompt(world, southerner)).toMatchObject({
      label: 'Open door',
      available: true,
    });
    press(southerner);
    expect(doorOf(world, gate).target).toBe(1);
    expect(liftBar(world, gate)).toBe(false);
    expect(liftBar(world, southerner)).toBe(false);
    expect(log.unbarred).toHaveLength(1);
    expect(log.facts).toHaveLength(1);
    expect(log.barred).toEqual([]);
  });

  it('AC-4: a remote use from the unbarred side lifts the bar of a remotely actuatable door, whoever sends it', () => {
    const { world, log, stand } = setup();
    const gate = door(world, NORTH_BAR, WOODEN_DOOR, { remoteActuatable: true });
    // Far to the south: out of arm's reach, on the unbarred side. No spell, class or item is involved.
    const caster = stand({ x: 0, y: 0, z: -8 }, NORTHWARD);
    world.step();
    expect(interactionPrompt(world, caster)).toBeUndefined();
    expect(interactRemotely(world, caster, gate)).toEqual({
      actor: caster,
      target: gate,
      verb: 'open',
      affordance: 0,
      remote: true,
    });
    world.step();
    expect('bar' in doorOf(world, gate)).toBe(false);
    expect(doorOf(world, gate).target).toBe(1);
    expect(world.facts.get(FACT)).toBe(true);
    expect(log.unbarred.map((e) => e.source)).toEqual([caster]);
    expect(log.barred).toEqual([]);

    // Anything else that reaches the bar lifts it the same way (a trap, a signal's actuator).
    const other = door(world, { bar: { face: 'north' }, origin: { x: 5, y: 0, z: 0 } });
    expect(liftBar(world, other)).toBe(true);
    world.step();
    expect(log.unbarred[1]).toMatchObject({ entity: other, source: null, fact: null });
    expect(doorStatus(world, other)).toBe('closed');
  });

  it('AC-4: a bar lifted by nothing in particular still sets its fact, with no source', () => {
    const { world, log } = setup();
    const gate = door(world, NORTH_BAR);
    expect(liftBar(world, gate)).toBe(true);
    world.step();
    expect(log.unbarred).toMatchObject([{ entity: gate, source: null, fact: FACT }]);
    expect(world.facts.get(FACT)).toBe(true);
    expect(log.facts).toMatchObject([{ key: FACT, new: true, source: null }]);
    expect(doorStatus(world, gate)).toBe('closed');
  });

  it('AC-4: a door that is not remotely actuatable keeps its bar against a remote use', () => {
    const { world, log, stand } = setup();
    const gate = door(world, NORTH_BAR);
    const caster = stand({ x: 0, y: 0, z: -8 }, NORTHWARD);
    expect(interactRemotely(world, caster, gate)).toBeUndefined();
    // A remote interaction that arrives anyway is refused.
    world.events.emit(interacted, {
      actor: caster,
      target: gate,
      verb: 'open',
      affordance: 0,
      remote: true,
    });
    world.step();
    expect(log.barred).toHaveLength(1);
    expect(doorStatus(world, gate)).toBe('barred');
  });

  it('AC-5: lifting the bar of a locked door leaves the lock locked', () => {
    const { world, log, stand, press } = setup();
    const gate = door(world, { ...NORTH_BAR, lock: VAULT_LOCK });
    expect(doorStatus(world, gate)).toBe('locked');
    expect(doorAffordances(doorOf(world, gate), world.get(gate, LockComponent))).toEqual([
      { verb: 'open', label: 'Open door' },
      { verb: 'unlock', label: 'Unlock' },
    ]);
    const actor = stand({ x: 0, y: 0, z: 1 }, SOUTHWARD);
    press(actor);
    expect('bar' in doorOf(world, gate)).toBe(false);
    expect(world.facts.get(FACT)).toBe(true);
    // The bar never bypasses the lock: it is still locked and the door has not moved.
    expect(must(world.get(gate, LockComponent)).locked).toBe(true);
    expect(doorOf(world, gate)).toMatchObject({ openness: 0, target: 0 });
    expect(doorStatus(world, gate)).toBe('locked');
    expect(log.refused.map((e) => e.reason)).toEqual(['locked']);
    world.step();
    expect(interactionPrompt(world, actor)).toMatchObject({
      verb: 'unlock',
      available: false,
      reason: 'Locked.',
    });
    expect(openDoor(world, gate)).toBe(false);
  });

  it('AC-5: unlocking a barred door from the unbarred side leaves the bar across', () => {
    const { world, log, stand, press } = setup();
    const gate = door(world, { ...NORTH_BAR, lock: VAULT_LOCK });
    const keyholder = stand({ x: 0, y: 0, z: -1 }, NORTHWARD, ['vault-key']);
    world.step();
    // Open is greyed (barred), so Interact falls through to Unlock.
    expect(interactionPrompt(world, keyholder)).toMatchObject({ verb: 'unlock', available: true });
    press(keyholder);
    expect(must(world.get(gate, LockComponent)).locked).toBe(false);
    expect(doorOf(world, gate)).toMatchObject({ target: 0, bar: NORTH_BAR.bar });
    expect(doorStatus(world, gate)).toBe('barred');
    expect(log.barred).toEqual([
      { tick: world.tick - 1, entity: gate, face: 'north', source: keyholder, position: LEAF },
    ]);
    world.step();
    expect(interactionPrompt(world, keyholder)).toMatchObject({
      verb: 'open',
      available: false,
      reason: BARRED_REASON,
    });
  });

  it('a trapdoor barred on its underside reports barred-other-side to a character standing on top, and opens for one below it', () => {
    const { world, log, stand, press } = setup();
    const hatch = door(world, { bar: { face: 'below', fact: FACT } }, HATCH);
    // Standing on the hatch: its top is flush with the floor, the plane lies inside the leaf.
    const above = stand({ x: 0, y: 0, z: 0.2 }, SOUTHWARD);
    world.step();
    expect(interactionPrompt(world, above)).toMatchObject({
      target: hatch,
      available: false,
      reason: BARRED_REASON,
    });
    press(above);
    expect(doorStatus(world, hatch)).toBe('barred');
    // On a ladder beneath it, head just under the hatch.
    const below = stand({ x: 0, y: -2.2, z: 0.2 }, SOUTHWARD);
    world.step();
    expect(interactionPrompt(world, below)).toMatchObject({
      target: hatch,
      label: LIFT_BAR_LABEL,
      available: true,
    });
    press(below);
    expect('bar' in doorOf(world, hatch)).toBe(false);
    expect(doorOf(world, hatch).target).toBe(1);
    expect(log.unbarred).toMatchObject([{ entity: hatch, face: 'below', source: below }]);
    expect(world.facts.get(FACT)).toBe(true);
  });

  it('a signal, a slam or a hand on a barred door all meet the bar; a barred signal door is freed by lifting it', () => {
    const { world, log, stand, press } = setup();
    const gate = door(world, { bar: { face: 'south' } }, PORTCULLIS);
    const lever = world.spawn();
    makeSwitch(world, lever, 'lever');
    const graph: SignalGraphDef = {
      id: 'gate',
      nodes: [
        { id: 'lever', kind: 'lever', entity: 'lever' },
        { id: 'gate', kind: 'receiver', receiver: 'door', entity: 'gate' },
      ],
      wires: [{ from: 'lever', to: 'gate' }],
    };
    const wiring = addSignalGraph(world, graph, { bindings: { lever, gate } });
    useSwitch(world, lever);
    world.step();
    world.step();
    expect(log.barred).toMatchObject([{ entity: gate, face: 'south', source: wiring }]);
    expect(slamDoor(world, gate)).toBe(false);
    world.step();
    expect(log.barred).toHaveLength(2);
    expect(log.barred[1]?.source).toBeNull();
    // A signal door has no Open of its own, but its bar does: lifting it does not move the door.
    const actor = stand({ x: 0, y: 0, z: -1 }, NORTHWARD);
    press(actor);
    expect('bar' in doorOf(world, gate)).toBe(false);
    expect(doorOf(world, gate).target).toBe(0);
    expect(doorAffordances(doorOf(world, gate), undefined)).toEqual([]);
    expect(log.facts).toEqual([]);
    // Now the lever raises it.
    for (let i = 0; i < 2; i++) {
      useSwitch(world, lever);
      world.step();
      world.step();
    }
    expect(doorOf(world, gate).target).toBe(1);
  });

  it('breaking a barred door down takes the bar with it and sets its fact', () => {
    const { world, log } = setup();
    const gate = door(world, NORTH_BAR);
    const brute = world.spawn();
    world.events.emit(breakableBroken, { entity: gate, source: brute } as never);
    world.step();
    expect(doorStatus(world, gate)).toBe('broken');
    expect('bar' in doorOf(world, gate)).toBe(false);
    expect(log.unbarred).toMatchObject([{ entity: gate, source: brute, fact: FACT }]);
    expect(world.facts.get(FACT)).toBe(true);
  });

  it('other verbs and other doors are untouched by the bar rules', () => {
    const { world, stand, press } = setup();
    door(world);
    const actor = stand({ x: 0, y: 0, z: -1 }, NORTHWARD);
    world.step();
    expect(interactionPrompt(world, actor)).toMatchObject({ label: 'Open door', available: true });
    press(actor);
    for (let i = 0; i < 80; i++) world.step();
    expect(interactionPrompt(world, actor)).toMatchObject({ verb: 'close', label: 'Close door' });
  });

  it('a bar goes on one of the two faces of a door that starts shut', () => {
    const { world } = setup();
    expect(() => door(world, { bar: { face: 'east' } })).toThrow(
      'a bar goes on one of the door\'s two faces (north, south), not "east"',
    );
    expect(() => door(world, { bar: { face: 'north' }, yaw: 90 })).toThrow(/east, west/);
    expect(() => door(world, { bar: { face: 'north' } }, HATCH)).toThrow(/above, below/);
    expect(() => door(world, { bar: { face: 'north' }, state: 'open' })).toThrow(
      'a door that starts open cannot be barred',
    );
    const jammed = door(world, { bar: { face: 'west' }, yaw: 270, state: 'jammed' });
    expect(doorOf(world, jammed).bar).toEqual({ face: 'west', fact: null });
  });
});

describe('door faces and sides (mw-e42.3)', () => {
  const frame = (yaw: Door['yaw'], kind: Door['kind'] = 'hinged'): DoorFrame => ({
    kind,
    size: { x: 1.2, y: 2.2, z: 0.1 },
    origin: { x: 10, y: 1, z: -4 },
    yaw,
    hinge: 'left',
    swing: 'forward',
  });
  const at = (x: number, y: number, z: number) => ({ x: 10 + x, y: 1 + y, z: -4 + z });

  it('names the two faces of a door by its yaw; a trapdoor faces up and down', () => {
    expect(doorFaces(frame(0))).toEqual(['north', 'south']);
    expect(doorFaces(frame(90))).toEqual(['east', 'west']);
    expect(doorFaces(frame(180))).toEqual(['south', 'north']);
    expect(doorFaces(frame(270))).toEqual(['west', 'east']);
    expect(doorFaces(frame(90, 'trapdoor'))).toEqual(['above', 'below']);
    expect(BAR_FACES).toEqual(['north', 'south', 'east', 'west', 'above', 'below']);
  });

  it('puts a point on the side its face looks to, in the door’s own frame; the plane is neither side', () => {
    const sides = (door: DoorFrame, point: { x: number; y: number; z: number }): BarFace[] =>
      BAR_FACES.filter((face) => onDoorSide(door, face, point));
    // North is +z, east +x.
    expect(sides(frame(0), at(3, 0, 0.01))).toEqual(['north']);
    expect(sides(frame(0), at(3, 0, -0.01))).toEqual(['south']);
    expect(sides(frame(180), at(0, 0, 2))).toEqual(['north']);
    expect(sides(frame(180), at(0, 0, -2))).toEqual(['south']);
    expect(sides(frame(90), at(2, 0, 5))).toEqual(['east']);
    expect(sides(frame(90), at(-2, 0, 5))).toEqual(['west']);
    expect(sides(frame(270), at(2, 0, 0))).toEqual(['east']);
    expect(sides(frame(270), at(-2, 0, 0))).toEqual(['west']);
    expect(sides(frame(0), at(3, 5, 0))).toEqual([]);
    expect(sides(frame(90), at(0, 0, 3))).toEqual([]);
    // A trapdoor's plane lies half its thickness under its top.
    const hatch: DoorFrame = { ...frame(0, 'trapdoor'), size: { x: 1.2, y: 1.2, z: 0.25 } };
    expect(sides(hatch, at(0, 0, 0))).toEqual(['above']);
    expect(sides(hatch, at(4, -0.1, 4))).toEqual(['above']);
    expect(sides(hatch, at(0, -0.125, 0))).toEqual([]);
    expect(sides(hatch, at(0, -2, 0))).toEqual(['below']);
  });
});

// The door at ORIGIN swings back (towards −z, south), its hinge at x = −0.6; the bar is on its north
// face, so it is lifted from the north and swings away from the lifter, into the south.
describe('shortcut doors swing clear of a body in their way (mw-e42.32)', () => {
  /** A crate-sized body resting at `at` (a bounding sphere, 0.3 m). */
  const crate = (world: World<never>, at: { x: number; z: number }): EntityId => {
    const entity = world.spawn();
    placeEntity(world, entity, { x: at.x, y: 0.3, z: at.z }, 0.3);
    return entity;
  };
  const SOUTH_FACE = { x: 0, z: -0.4 };
  const NORTH_FACE = { x: 0, z: 0.4 };
  const steps = (world: World<never>, n: number): void => {
    for (let i = 0; i < n; i++) world.step();
  };

  it('AC-1: with a body resting against its near face, lifting the bar from the far side leaves the door open within 3 s', () => {
    const { world, stand, press } = setup();
    const blocked: DoorBlocked[] = [];
    world.events.on(doorBlocked, (e) => blocked.push(e));
    const gate = door(world, NORTH_BAR);
    const body = crate(world, SOUTH_FACE);
    // Where the loop room's far-side marker stands: 1.5 m back, clear of the leaf.
    const lifter = stand({ x: 0, y: 0, z: 1.5 }, SOUTHWARD);
    world.step();
    press(lifter);
    expect(doorOf(world, gate).bar).toBeUndefined();
    steps(world, 3 * world.clock.hz);
    expect(doorStatus(world, gate)).toBe('open');
    // It swung north, towards the lifter and away from the body, which never stopped it.
    expect(doorOf(world, gate).swing).toBe('forward');
    expect(blocked).toEqual([]);
    expect(world.get(body, PlacementComponent)).toMatchObject({ x: 0, z: -0.4 });
  });

  it('AC-1: a crate pushed flush against the near face (its bounding sphere across the leaf) does not hold it either', () => {
    const { world, stand, press } = setup();
    const gate = door(world, NORTH_BAR);
    // A 0.7 m crate 0.6 m south of the door: its 0.61 m sphere reaches past the leaf's plane.
    const flush = world.spawn();
    placeEntity(world, flush, { x: 0, y: 0.35, z: -0.6 }, 0.61);
    const lifter = stand({ x: 0, y: 0, z: 1.5 }, SOUTHWARD);
    world.step();
    press(lifter);
    steps(world, 3 * world.clock.hz);
    expect(doorStatus(world, gate)).toBe('open');
    expect(doorOf(world, gate).swing).toBe('forward');
  });

  it('AC-1: a door hung to swing forward turns back the same way, clear of a body on its north face', () => {
    const { world } = setup();
    const gate = door(world, { swing: 'forward', bar: { face: 'south', fact: FACT } });
    crate(world, NORTH_FACE);
    expect(liftBar(world, gate)).toBe(true);
    expect(openDoor(world, gate)).toBe(true);
    steps(world, 3 * world.clock.hz);
    expect(doorOf(world, gate)).toMatchObject({ swing: 'back', openness: 1 });
  });

  it('AC-1: the opener standing in the other swing does not keep it shut: the leaf stops against them and opens when they step back', () => {
    const { world, stand, press } = setup();
    const gate = door(world, NORTH_BAR);
    crate(world, SOUTH_FACE);
    const lifter = stand({ x: 0, y: 0, z: 0.6 }, SOUTHWARD);
    world.step();
    press(lifter);
    steps(world, 60);
    expect(doorOf(world, gate).swing).toBe('forward');
    expect(doorStatus(world, gate)).toBe('blocked');
    expect(doorOf(world, gate).blockedBy).toBe(lifter);
    placeEntity(world, lifter, { x: 0, y: 0, z: 2 }, 0.3);
    steps(world, 60);
    expect(doorStatus(world, gate)).toBe('open');
  });

  it('AC-2: an obstruction on both sides holds it blocked; once the one in its swing is gone it opens', () => {
    const { world } = setup();
    const blocked: DoorBlocked[] = [];
    world.events.on(doorBlocked, (e) => blocked.push(e));
    const gate = door(world, NORTH_BAR);
    const south = crate(world, SOUTH_FACE);
    const north = crate(world, NORTH_FACE);
    expect(liftBar(world, gate)).toBe(true);
    expect(openDoor(world, gate)).toBe(true);
    steps(world, 3 * world.clock.hz);
    // Nowhere clear to swing: its own way, against the body there, reported.
    expect(doorOf(world, gate).swing).toBe('back');
    expect(doorStatus(world, gate)).toBe('blocked');
    expect(blocked).toEqual([expect.objectContaining({ entity: gate, by: south })]);
    world.destroy(south);
    steps(world, 60);
    expect(doorStatus(world, gate)).toBe('open');
    expect(world.isAlive(north)).toBe(true);
  });

  it('only doors whose bar was lifted swing clear, and only when starting from shut: other doors keep their one swing', () => {
    const { world } = setup();
    // Never barred: a crate against it holds it from that side, as ever.
    const plain = door(world);
    crate(world, SOUTH_FACE);
    openDoor(world, plain);
    steps(world, 60);
    expect(doorOf(world, plain).swing).toBe('back');
    expect(doorStatus(world, plain)).toBe('blocked');
    expect(doorOf(world, plain).swingsClear).toBeUndefined();

    // A lifted bar with nothing in the way: its own swing.
    const { world: clear } = setup();
    const shortcut = door(clear, NORTH_BAR);
    liftBar(clear, shortcut);
    expect(doorOf(clear, shortcut).swingsClear).toBe(true);
    openDoor(clear, shortcut);
    steps(clear, 70);
    expect(doorOf(clear, shortcut)).toMatchObject({ swing: 'back', openness: 1 });
    // Closing never turns it round, nor does reopening from part way.
    crate(clear, SOUTH_FACE);
    closeDoor(clear, shortcut);
    steps(clear, 30);
    openDoor(clear, shortcut);
    expect(doorOf(clear, shortcut).swing).toBe('back');
  });

  it('a sliding shortcut door has no swing to turn', () => {
    const { world } = setup();
    const slider = door(world, NORTH_BAR, { ...WOODEN_DOOR, id: 'slider', kind: 'sliding' });
    crate(world, SOUTH_FACE);
    liftBar(world, slider);
    openDoor(world, slider);
    expect(doorOf(world, slider).swing).toBe('back');
  });
});
