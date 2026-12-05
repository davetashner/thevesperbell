import { describe, expect, it } from 'vitest';
import { World } from '../core/world';
import type { DoorProfile, LockSpec } from '../mechanisms/components';
import { installMechanisms, liftBar, makeDoor, openDoor, unlockDoor } from '../mechanisms/system';
import { installSignals } from '../signals/runtime';
import { installStimuli } from '../stimulus/stimulus';
import { registerWorldProperties } from '../properties/components';
import { InMemoryColliderSink } from '../physics/static-colliders';
import { navDoorState, worldNavDoors } from './doors';
import { IN_A, IN_B, OPENER, twoRooms } from './fixtures';
import { NavMeshQuery } from './path';

const PROFILE: DoorProfile = {
  id: 'gate',
  kind: 'hinged',
  size: { x: 1.2, y: 2.2, z: 0.06 },
  seconds: 0.1,
  crush: 0,
  manual: true,
  blocks: { light: true, gas: true, sound: true },
  loudness: 0,
};
const LOCK: LockSpec = {
  id: 'gate-lock',
  tier: 1,
  pickTier: null,
  sealed: false,
  tags: [],
  hint: 'Locked.',
};

function mechanismWorld(): World<never> {
  const world = installSignals(
    installStimuli(registerWorldProperties(new World<never>({ seed: 3 }))),
  );
  installMechanisms(world, {
    colliders: new InMemoryColliderSink(),
    occluders: new InMemoryColliderSink(),
  });
  return world;
}

describe('doors for navigation (mw-e11.4)', () => {
  it('reads mechanism door statuses as open, closed or locked', () => {
    expect(navDoorState(undefined)).toBe('open');
    expect(navDoorState('open')).toBe('open');
    expect(navDoorState('broken')).toBe('open');
    expect(navDoorState('locked')).toBe('locked');
    expect(navDoorState('jammed')).toBe('locked');
    expect(navDoorState('barred')).toBe('locked');
    for (const status of ['closed', 'opening', 'closing', 'blocked'] as const) {
      expect(navDoorState(status)).toBe('closed');
    }
  });

  it('AC-2: a real locked door blocks the path; unlocked and opened, the path is found', () => {
    const world = installSignals(
      installStimuli(registerWorldProperties(new World<never>({ seed: 3 }))),
    );
    installMechanisms(world, {
      colliders: new InMemoryColliderSink(),
      occluders: new InMemoryColliderSink(),
    });
    const entity = world.spawn();
    makeDoor(world, entity, PROFILE, { origin: { x: 7, y: 0, z: 3 }, yaw: 90, lock: LOCK });
    const doors = worldNavDoors(world, new Map([['gate', entity]]));
    const query = new NavMeshQuery(twoRooms());
    const find = () => query.findPath({ start: IN_A, goal: IN_B, agent: OPENER, doors });
    expect(doors('gate')).toBe('locked');
    expect(find().status).toBe('unreachable');
    expect(unlockDoor(world, entity, { by: 'key' })).toBe(true);
    expect(doors('gate')).toBe('closed');
    openDoor(world, entity);
    for (let n = 0; n < 30; n++) world.step();
    expect(doors('gate')).toBe('open');
    expect(find().status).toBe('found');
    // Unknown spawns and doors that are gone count as open.
    expect(doors('elsewhere')).toBe('open');
    world.destroy(entity);
    world.step();
    expect(doors('gate')).toBe('open');
  });
});

// The gate stands at x = 7 across the doorway between room A (west, IN_A) and room B (east, IN_B).
describe('barred doors for navigation (mw-e42.31)', () => {
  function barred(face: 'east' | 'west') {
    const world = mechanismWorld();
    const entity = world.spawn();
    makeDoor(world, entity, PROFILE, { origin: { x: 7, y: 0, z: 3 }, yaw: 90, bar: { face } });
    const doors = worldNavDoors(world, new Map([['gate', entity]]));
    const query = new NavMeshQuery(twoRooms());
    const find = () => query.findPath({ start: IN_A, goal: IN_B, agent: OPENER, doors });
    return { world, entity, doors, find };
  }

  it('AC-1: a door barred on its far face gives a door-opening creature on the near side no path through it', () => {
    const { doors, find } = barred('east');
    expect(doors('gate')).toBe('locked');
    expect(find().status).toBe('unreachable');
  });

  it('AC-1: creatures do not lift bars, so from the bar’s own side it is shut to them too', () => {
    const { find } = barred('west');
    expect(find().status).toBe('unreachable');
  });

  it('AC-2: with the bar lifted the same request goes through the door', () => {
    const { world, entity, doors, find } = barred('east');
    expect(liftBar(world, entity, null)).toBe(true);
    expect(doors('gate')).toBe('closed');
    const path = find();
    expect(path.status).toBe('found');
    // Through the doorway at x = 7: the only way between the rooms.
    expect(path.status === 'found' && path.points.some((p) => Math.abs(p.x - 7) < 0.5)).toBe(true);
  });
});
