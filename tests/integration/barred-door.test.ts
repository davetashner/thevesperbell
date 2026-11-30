// mw-e42.3: a barred door over real content. The mechanism room's corridor ends in a door barred on
// its north face. A character in the corridor (south) cannot open it; one in the nook behind it
// (north, spawn `bar-side`) lifts the bar and it opens. The level is then saved (its deltas and the
// world's facts, through JSON) and loaded fresh from data in another world: the bar is still lifted,
// the door opens from both sides, and the fact the bar set is still set.
import { describe, expect, it } from 'vitest';
import { loadGameContent, materialPresets } from '@content/index';
import { startMechanisms } from '@game/mechanisms';
import {
  closeDoor,
  DoorComponent,
  doorStatus,
  INTERACTION_COMPONENTS,
  InMemoryColliderSink,
  installSignals,
  installStimuli,
  interacted,
  lightComponents,
  loadScene,
  placeEntity,
  registerPersistence,
  registerSceneComponents,
  registerWorldProperties,
  sceneAuthoredEntities,
  signalSystem,
  stimulusSystem,
  World,
  WorldPersistence,
  type EntityId,
  type FactSnapshot,
  type KitLookup,
  type LevelDeltas,
} from '@sim/index';

const content = loadGameContent();
const kit: KitLookup = (id) => (content.has('kit', id) ? content.get('kit', id) : undefined);
const SCENE = 'mechanism-room';
const FACT = 'mechanism-room.bar-lifted';

/** The mechanism room loaded fresh from data, with its baseline taken. */
function visit(persistence: WorldPersistence) {
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 9 })))),
  );
  world.register(...INTERACTION_COMPONENTS, ...lightComponents);
  world.addSystem(stimulusSystem()).addSystem(signalSystem());
  registerPersistence(world);
  const colliders = new InMemoryColliderSink();
  const loaded = loadScene(world, content.get('scene', SCENE), kit, colliders);
  startMechanisms(world, loaded, {
    content,
    materials: materialPresets(content.all('material')),
    colliders,
    occluders: new InMemoryColliderSink(),
  });
  const baseline = persistence.baseline(world, SCENE, sceneAuthoredEntities(world, loaded));
  const spawn = (id: string) => {
    const found = loaded.spawns.find((s) => s.spawn.id === id);
    if (found === undefined) throw new Error(`no spawn ${id}`);
    return found;
  };
  const door = spawn('barred-door').entity;
  /** A character standing `z` metres along the corridor tries the door. */
  const tryDoor = (z: number): EntityId => {
    const actor = world.spawn();
    placeEntity(world, actor, { x: 0, y: 0, z }, 0.3);
    world.events.emit(interacted, { actor, target: door, verb: 'open', affordance: 0 });
    world.step();
    return actor;
  };
  const steps = (n: number): void => {
    for (let i = 0; i < n; i++) world.step();
  };
  return { world, baseline, spawn, door, tryDoor, steps };
}

describe('the mechanism room’s barred door (mw-e42.3)', () => {
  it('AC-1, AC-2: it holds from the corridor and opens from the nook behind it, setting its fact', () => {
    const room = visit(new WorldPersistence());
    const { world, door } = room;
    expect(doorStatus(world, door)).toBe('barred');
    room.tryDoor(9);
    room.steps(5);
    expect(doorStatus(world, door)).toBe('barred');
    expect(world.facts.get(FACT)).toBeUndefined();
    // The spawn the playtest teleports to is on the bar's side.
    expect(room.spawn('bar-side').spawn.position.z).toBeGreaterThan(11);
    room.tryDoor(room.spawn('bar-side').spawn.position.z);
    expect(world.get(door, DoorComponent)?.target).toBe(1);
    expect(world.facts.get(FACT)).toBe(true);
  });

  it('AC-3: after a save and reload the unbarred door opens from both sides and the fact is still set', () => {
    const persistence = new WorldPersistence();
    const first = visit(persistence);
    first.tryDoor(12.25);
    first.steps(120);
    expect(doorStatus(first.world, first.door)).toBe('open');
    // Close it again, so the reloaded door has to be opened: only the bar's absence is carried over.
    closeDoor(first.world, first.door);
    first.steps(120);
    expect(doorStatus(first.world, first.door)).toBe('closed');
    const save = JSON.parse(
      JSON.stringify({
        deltas: persistence.capture(first.world, first.baseline),
        facts: first.world.facts.snapshot(),
      }),
    ) as { deltas: LevelDeltas; facts: FactSnapshot };
    expect(save.deltas.entities).toEqual([
      {
        id: 'spawn:barred-door',
        aspects: { door: { openness: 0, target: 0, jammed: false, broken: false } },
      },
    ]);

    for (const z of [9, 12.25]) {
      const second = visit(persistence);
      expect(doorStatus(second.world, second.door)).toBe('barred');
      second.world.facts.prepareRestore(save.facts)();
      expect(persistence.apply(second.world, second.baseline, save.deltas).skipped).toEqual([]);
      expect(doorStatus(second.world, second.door)).toBe('closed');
      expect(second.world.facts.get(FACT)).toBe(true);
      second.tryDoor(z);
      second.steps(120);
      expect(doorStatus(second.world, second.door)).toBe('open');
    }
  });

  it('AC-3: a door still barred when the level is saved is still barred after the reload', () => {
    const persistence = new WorldPersistence();
    const first = visit(persistence);
    first.tryDoor(9);
    first.steps(10);
    const deltas = persistence.capture(first.world, first.baseline);
    expect(deltas.entities).toEqual([]);
    const second = visit(persistence);
    persistence.apply(second.world, second.baseline, deltas);
    expect(doorStatus(second.world, second.door)).toBe('barred');
  });
});
