// The beam across a barred door (mw-e42.26): where it lies for each kind of door and face, and that
// it is made only for a barred door and shown only while the bar is there.
import { describe, expect, it } from 'vitest';
import {
  DoorComponent,
  InMemoryColliderSink,
  installMechanisms,
  installSignals,
  installStimuli,
  liftBar,
  makeDoor,
  registerSceneComponents,
  registerWorldProperties,
  SceneSpawnComponent,
  World,
  type BarFace,
  type Door,
  type DoorProfile,
  type EntityId,
} from '@sim/index';
import {
  BAR_DEPTH,
  BAR_HEIGHT,
  BAR_OVERHANG,
  doorBarLook,
  DoorBarViews,
  type DoorBarLook,
} from './door-bars';

const profile = (kind: DoorProfile['kind'], size: DoorProfile['size']): DoorProfile => ({
  id: `test-${kind}`,
  kind,
  size,
  seconds: 1,
  crush: 0,
  manual: true,
  blocks: { light: true, gas: true, sound: true },
  loudness: 1,
});
const UPRIGHT = profile('hinged', { x: 1.2, y: 2.2, z: 0.1 });
const HATCH = profile('trapdoor', { x: 1.2, y: 1.4, z: 0.2 });
const GATE = profile('portcullis', { x: 2, y: 3, z: 0.2 });

function setup() {
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 3 })))),
  );
  installMechanisms(world, { colliders: new InMemoryColliderSink() });
  const door = (
    of: DoorProfile,
    instance: Partial<Parameters<typeof makeDoor>[3]> = {},
  ): EntityId => {
    const entity = world.spawn();
    makeDoor(world, entity, of, { origin: { x: 0, y: 0, z: 0 }, ...instance });
    return entity;
  };
  const doorOf = (entity: EntityId): Door => {
    const own = world.get(entity, DoorComponent);
    if (own === undefined) throw new Error('not a door');
    return own;
  };
  return { world, door, doorOf };
}

const bar = (face: BarFace) => ({ bar: { face } });

describe('a barred door’s beam (mw-e42.26)', () => {
  it('AC-1: lies across the leaf at half its height, standing out from the barred face', () => {
    const { door, doorOf } = setup();
    const north = doorBarLook(doorOf(door(UPRIGHT, bar('north'))));
    expect(north).toEqual({
      face: 'north',
      size: { x: 1.2 + 2 * BAR_OVERHANG, y: BAR_HEIGHT, z: BAR_DEPTH },
      // Hinged on the left: the leaf runs from its pivot towards +x. North is the pivot's +z.
      centre: { x: 0.6, y: 1.1, z: (0.1 + BAR_DEPTH) / 2 },
    });
    const south = doorBarLook(doorOf(door(UPRIGHT, { ...bar('south'), hinge: 'right' })));
    expect(south?.centre).toEqual({ x: -0.6, y: 1.1, z: -(0.1 + BAR_DEPTH) / 2 });
    // Turned a quarter, the door's faces look east and west: the beam is still on the pivot's ±z.
    const west = doorBarLook(doorOf(door(UPRIGHT, { ...bar('west'), yaw: 90 })));
    expect(west?.face).toBe('west');
    expect(west?.centre.z).toBeLessThan(0);
  });

  it('AC-1: stands clear of a leaf that is drawn thicker than its collider', () => {
    const { door, doorOf } = setup();
    const gate = doorOf(door(GATE, bar('south')));
    expect(doorBarLook(gate)?.centre).toEqual({ x: 0, y: 1.5, z: -(0.2 + BAR_DEPTH) / 2 });
    expect(doorBarLook(gate, 0.55)?.centre.z).toBe(-(0.55 + BAR_DEPTH) / 2);
    // A drawn thickness under the collider's changes nothing.
    expect(doorBarLook(gate, 0.05)?.centre.z).toBe(-(0.2 + BAR_DEPTH) / 2);
  });

  it('AC-1: a trapdoor barred on its underside has its beam under the hatch, one barred above on top', () => {
    const { door, doorOf } = setup();
    const below = doorBarLook(doorOf(door(HATCH, bar('below'))));
    expect(below).toEqual({
      face: 'below',
      size: { x: 1.2 + 2 * BAR_OVERHANG, y: BAR_DEPTH, z: BAR_HEIGHT },
      // The hatch's top is flush with the floor (y = 0) and it is 0.2 thick: the beam hangs under it.
      centre: { x: 0.6, y: -0.2 - BAR_DEPTH / 2, z: 0 },
    });
    const above = doorBarLook(doorOf(door(HATCH, bar('above'))));
    expect(above?.centre.y).toBeCloseTo(BAR_DEPTH / 2, 12);
  });

  it('AC-4: a door with no bar has no beam', () => {
    const { world, door, doorOf } = setup();
    const plain = door(UPRIGHT);
    expect(doorBarLook(doorOf(plain))).toBeUndefined();
    const made: EntityId[] = [];
    const views = new DoorBarViews(world, [{ entity: plain }], (entity) => {
      made.push(entity);
      return { visible: true };
    });
    views.update();
    expect(made).toEqual([]);
    expect(views.readout()).toEqual({});
  });

  it('AC-1: the views make one beam per barred door, hide it when the bar is lifted and skip doors that are gone', () => {
    const { world, door } = setup();
    const barred = door(UPRIGHT, bar('north'));
    world.add(barred, SceneSpawnComponent, { id: 'shortcut', tags: [] });
    const gate = door(GATE, bar('south'));
    const plain = door(UPRIGHT);
    const gone = door(UPRIGHT, bar('north'));
    world.remove(gone, DoorComponent);
    const made: { entity: EntityId; look: DoorBarLook; visible: boolean }[] = [];
    const views = new DoorBarViews(
      world,
      [{ entity: barred }, { entity: gate, thickness: 0.55 }, { entity: plain }, { entity: gone }],
      (entity, look) => {
        const beam = { entity, look, visible: false };
        made.push(beam);
        return beam;
      },
    );
    views.update();
    views.update();
    expect(made.map((beam) => [beam.entity, beam.look.face, beam.visible])).toEqual([
      [barred, 'north', true],
      [gate, 'south', true],
    ]);
    expect(made[1]?.look.centre.z).toBe(-(0.55 + BAR_DEPTH) / 2);
    expect(views.readout()).toEqual({ shortcut: 'north', [String(gate)]: 'south' });

    expect(liftBar(world, barred)).toBe(true);
    views.update();
    expect(made).toHaveLength(2);
    expect(made[0]?.visible).toBe(false);
    expect(views.readout()).toEqual({ [String(gate)]: 'south' });
  });
});
