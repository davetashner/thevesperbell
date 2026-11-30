// Keys with owners (mw-e42.14, docs/design/deepworks.md "Locks and keys"): Vane's key ring opens the
// mine-gate padlock and Vane's door by the lock tag they share and stays on the ring; Duggan Marl's
// spare opens only Vane's door. Driven through the real Interact verb, the game's item and lock
// content and the game's creature drops.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/index';
import { startCreatureDrops } from '@game/creatures/drops';
import { prepareWorldItems } from '@game/items/index';
import {
  actionButton,
  actionFrame,
  actionVector,
  addInteractor,
  addInventory,
  box,
  breakableBroken,
  CharacterController,
  CREATURE_COMPONENTS,
  CreatureComponent,
  Died,
  doorStatus,
  initialCharacterState,
  installInteraction,
  installMechanisms,
  installPhysicsObjects,
  installStimuli,
  installWorldItems,
  interactionPrompt,
  InventoryRules,
  keyFits,
  keyring,
  LOCKPICK_CAPABILITY,
  LockComponent,
  lockOpened,
  lockUnlocked,
  makeDoor,
  placeEntity,
  PlayerLook,
  RapierPhysics,
  refreshAffordances,
  registerWorldProperties,
  World,
  WorldItemComponent,
  type ActionFrame,
  type DoorProfile,
  type LockOpened,
  type LockUnlocked,
} from '@sim/index';
import { lockSpecs } from './index';

const content = loadGameContent();
const specs = lockSpecs(content);
const locks = (id: string) => {
  const spec = specs(id);
  if (spec === undefined) throw new Error(`no lock ${id}`);
  return spec;
};
const RING = 'vanes-key-ring';
const SPARE = 'duggans-spare-key';
const GATE = 'mine-gate-padlock';
const DOOR_LOCK = 'vane-door';

const UP = actionButton(false, false, false);
const frame = (interact: boolean): ActionFrame =>
  actionFrame({
    move: actionVector(0, 0),
    look: actionVector(0, 0),
    buttons: (action) => (action === 'interact' && interact ? actionButton(true, true, false) : UP),
  });
const IDLE = frame(false);
const PRESS = frame(true);

const DOOR: DoorProfile = {
  id: 'wooden-door',
  kind: 'hinged',
  size: { x: 1.2, y: 2.2, z: 0.06 },
  seconds: 1,
  crush: 0,
  manual: true,
  blocks: { light: true, gas: true, sound: true },
  loudness: 50,
};

/** A player facing a door with content lock `lock`, holding `items` and `capabilities`. */
function setup(lock: string, items: readonly string[], capabilities: readonly string[] = []) {
  const world = installStimuli(registerWorldProperties(new World<ActionFrame>({ seed: 3 })));
  world.register(CharacterController, PlayerLook);
  installInteraction(world);
  const rules = new InventoryRules(content.all('item'));
  installMechanisms(world, { keys: keyring(rules) });
  const sim = world as unknown as World<never>;
  const player = world.spawn();
  world.add(player, CharacterController, initialCharacterState({ x: 0, y: 0, z: 1.5 }));
  world.add(player, PlayerLook, { yaw: 0, pitch: 0 });
  addInteractor(world, player, { capabilities });
  addInventory(world, player);
  const door = world.spawn();
  makeDoor(sim, door, DOOR, { origin: { x: 0, y: 0, z: 0 }, lock: locks(lock) });
  refreshAffordances(sim, door);
  for (const item of items) rules.add(sim, player, item, 1);
  world.step([IDLE]);
  const unlocked: LockUnlocked[] = [];
  const opened: LockOpened[] = [];
  world.events.on(lockUnlocked, (e) => unlocked.push(e));
  world.events.on(lockOpened, (e) => opened.push(e));
  return {
    world,
    sim,
    door,
    unlocked,
    opened,
    prompt: () => interactionPrompt(sim, player),
    locked: () => world.get(door, LockComponent)?.locked,
    held: (defId: string) => rules.count(sim, player, { defId }),
  };
}

/** The items a creature of `creature` drops when it dies unplaced (its loot table only). */
function dropsOf(creature: string): (string | undefined)[] {
  const physics = new RapierPhysics(RAPIER);
  const world = installStimuli(registerWorldProperties(new World<never>({ seed: 3, physics })));
  world.register(...CREATURE_COMPONENTS);
  installPhysicsObjects(world);
  physics.add(box({ x: -10, y: -1, z: -10 }, { x: 10, y: 0, z: 10 }));
  const items = prepareWorldItems(content);
  installWorldItems(world, items);
  const stop = startCreatureDrops(world, content, items, 'deepworks', []);
  const body = world.spawn();
  placeEntity(world, body, { x: 0, y: 0, z: 0 }, 0.35);
  world.add(body, CreatureComponent, {
    origin: { creature, at: { x: 0, y: 0, z: 0 }, facing: { x: 0, y: 0, z: 1 } },
    behaviour: 'shopkeeper',
    tuning: {},
    needs: {},
  });
  world.step([]);
  world.events.emit(Died, { tick: world.tick, target: body, killer: null, source: null, tags: [] });
  world.events.flush();
  world.step([]);
  stop();
  return world
    .query(WorldItemComponent)
    .ids()
    .map((entity) => world.get(entity, WorldItemComponent)?.defId);
}

describe("Vane's key ring and Duggan Marl's spare (mw-e42.14)", () => {
  it('AC-1: the key ring opens the gate padlock and Vane’s door, and stays on the ring', () => {
    for (const lock of [GATE, DOOR_LOCK]) {
      const t = setup(lock, [RING]);
      expect(t.prompt()).toMatchObject({ target: t.door, verb: 'unlock', available: true });
      t.world.step([PRESS]);
      expect(t.locked(), lock).toBe(false);
      expect(t.unlocked.map((e) => [e.lock, e.by, e.key])).toEqual([[lock, 'key', RING]]);
      expect(t.opened.map((e) => [e.keyId, e.consumed])).toEqual([[RING, false]]);
      expect(t.held(RING), lock).toBe(1);
    }
  });

  it('AC-1: Duggan’s spare opens Vane’s door and stays on the ring, but not the gate', () => {
    const door = setup(DOOR_LOCK, [SPARE]);
    door.world.step([PRESS]);
    expect(door.locked()).toBe(false);
    expect(door.opened.map((e) => [e.keyId, e.consumed])).toEqual([[SPARE, false]]);
    expect(door.held(SPARE)).toBe(1);
    const gate = setup(GATE, [SPARE]);
    expect(gate.prompt()).toMatchObject({ verb: 'unlock', available: false });
    gate.world.step([PRESS]);
    expect(gate.locked()).toBe(true);
  });

  it('AC-2: both locks carry the ring’s tag, and the spare opens only Vane’s door', () => {
    const ring = content.get('item', RING);
    const spare = content.get('item', SPARE);
    if (ring.category !== 'key' || spare.category !== 'key') throw new Error('not keys');
    expect(ring.key).toMatchObject({ opens: [], opensTag: 'vane-deepworks', singleUse: false });
    expect(ring.flags).toMatchObject({ unique: true, questItem: true });
    expect(spare.key).toMatchObject({ opens: [DOOR_LOCK], singleUse: false });
    expect(spare.flags).toMatchObject({ unique: true, questItem: true });
    for (const lock of [GATE, DOOR_LOCK]) expect(locks(lock).tags).toContain('vane-deepworks');
    const fits = (key: typeof spare.key) =>
      content
        .all('lock')
        .filter((l) => keyFits(key, { lock: l.id, tags: l.tags }))
        .map((l) => l.id)
        .sort();
    expect(fits(spare.key)).toEqual([DOOR_LOCK]);
    expect(fits(ring.key)).toEqual([GATE, DOOR_LOCK].sort());
  });

  it('AC-3: Duggan Marl and Harrow Vane carry their keys and drop them where they fall', () => {
    const carried = (creature: string) => {
      const loot = content.get('creature', creature).loot;
      return loot === undefined
        ? []
        : content.get('loot-table', loot).guaranteed.map((g) => [g.item.id, g.count]);
    };
    expect(carried('npc-duggan')).toEqual([[SPARE, 1]]);
    expect(carried('npc-vane')).toEqual([[RING, 1]]);
    expect(dropsOf('npc-duggan')).toEqual([SPARE]);
    expect(dropsOf('npc-vane')).toEqual([RING]);
  });

  it('AC-4: with neither key Vane’s door reports locked, and pick and smash still get through', () => {
    const t = setup(DOOR_LOCK, ['rusted-gallery-key']);
    const hint = locks(DOOR_LOCK).hint;
    expect(t.prompt()).toMatchObject({ verb: 'unlock', available: false, reason: hint });
    t.world.step([PRESS]);
    expect(t.locked()).toBe(true);
    expect(doorStatus(t.sim, t.door)).toBe('locked');
    // A thief picks it.
    const thief = setup(DOOR_LOCK, [], [LOCKPICK_CAPABILITY]);
    expect(thief.prompt()).toMatchObject({ verb: 'pick-lock', available: true });
    thief.world.step([PRESS]);
    expect(thief.locked()).toBe(false);
    expect(thief.unlocked.map((e) => e.by)).toEqual(['pick']);
    // A knight smashes the door it sits in: broken, it stands open whatever the lock says.
    const knight = setup(DOOR_LOCK, []);
    knight.world.events.emit(breakableBroken, { entity: knight.door, source: null } as never);
    knight.world.events.flush();
    expect(doorStatus(knight.sim, knight.door)).toBe('broken');
  });
});
