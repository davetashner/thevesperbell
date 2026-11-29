// Wellspring (mw-e08.6) against real content and the real fire, wetness, charge and plate rules. The
// spell is data over generic ops (an aimed `aoe` sphere that settles onto the floor, a water stimulus,
// a persistent water decal, quiet noises); nothing in src/sim names it. Every interaction below goes
// through properties and the one stimulus API: water raises `wetness`, soaked things put fire out and
// conduct charge, and a vessel that takes water gets heavier, which a plate reads as weight.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { burntMaterials, loadGameContent, materialPresets, type ItemDef } from '@content/index';
import { markExercised } from '@content/testing';
import {
  addMaterialProperties,
  addPhysicsObject,
  addProperties,
  applyStimulus,
  box,
  DAMAGE_COMPONENTS,
  ElementRuleSet,
  elementFieldOf,
  elementFieldSystem,
  elementRulesSystem,
  FakeSightWorld,
  fireExtinguished,
  fireIgnited,
  fireRules,
  giveCombatant,
  installElementField,
  installMechanisms,
  installPhysicsObjects,
  installRemoteHold,
  installSignals,
  installSpellEmission,
  installSpells,
  installSpellShapes,
  installSpellVolumes,
  installStimuli,
  makePlate,
  makeWaterVessel,
  PlateComponent,
  placeEntity,
  placementOf,
  RapierPhysics,
  readProperty,
  registerWorldProperties,
  signalSystem,
  SpellCast,
  SpellFizzled,
  SpellVolumeComponent,
  SpellVolumeExpired,
  SpellVolumeSpawned,
  stimulusSystem,
  vesselFilled,
  WATER_KG_PER_WETNESS,
  WaterVesselComponent,
  World,
  type CastCommand,
  type EntityId,
  type Vec3,
} from '@sim/index';

const content = loadGameContent();
const presets = materialPresets(content.all('material'));
const burnt = burntMaterials(content.all('material'));
const spell = content.get('spell', 'wellspring');
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** A flat floor under the origin, a caster at the origin, and whatever the test places on it. */
function rig() {
  const physics = new RapierPhysics(RAPIER);
  const world = installElementField(
    installSignals(
      installStimuli(registerWorldProperties(new World<CastCommand>({ seed: 6, hz: 60, physics }))),
    ),
    { maxChunks: 32 },
  );
  world.register(...DAMAGE_COMPONENTS);
  installPhysicsObjects(world);
  physics.add(box(v(-30, -1, -30), v(30, 0, 30)));
  elementFieldOf(world).setConductivity({ min: v(-3.9, -3.9, -3.9), max: v(11.9, 3.9, 3.9) }, 1);
  const pipeline = installSpells(world, {
    spells: (id) => (id === 'wellspring' ? spell : undefined),
  });
  installSpellShapes(pipeline, { sight: new FakeSightWorld([box(v(-30, -1, -30), v(30, 0, 30))]) });
  installSpellVolumes(world, pipeline);
  installSpellEmission(world, pipeline);
  world
    .addSystem(stimulusSystem())
    .addSystem(signalSystem())
    .addSystem(elementRulesSystem(new ElementRuleSet(fireRules({ presets, burnt }))))
    .addSystem(elementFieldSystem());
  installRemoteHold(world);
  installMechanisms(world, {});
  const caster = world.spawn();
  placeEntity(world, caster, v(-6, 0, 0), 0.5);
  const events = {
    cast: [] as string[],
    fizzle: [] as string[],
    out: [] as EntityId[],
    spawned: [] as Vec3[],
    expired: 0,
    filled: [] as number[],
  };
  world.events.on(SpellCast, (e) => events.cast.push(e.spell));
  world.events.on(SpellFizzled, (e) => events.fizzle.push(e.reason));
  world.events.on(fireExtinguished, (e) => events.out.push(e.entity));
  world.events.on(SpellVolumeSpawned, (e) => {
    if (e.shape.kind === 'box') events.spawned.push(e.shape.center);
  });
  world.events.on(SpellVolumeExpired, () => events.expired++);
  world.events.on(vesselFilled, (e) => events.filled.push(e.added));
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) world.step();
  };
  /** Casts for free (a scroll's way) at `aim`, so each test is about the effects, not mana. */
  const cast = (aim: Vec3) => {
    const result = pipeline.cast(world, { caster, spell: 'wellspring', source: 'free', aim });
    steps(1);
    return result;
  };
  /** A crate-like thing of `material` at `at`: flammable by its material, dry at first. */
  const thing = (material: string, at: Vec3, props: Record<string, unknown> = {}): EntityId => {
    const entity = world.spawn();
    addMaterialProperties(world, entity, presets, { material, temperature: 20, ...props });
    placeEntity(world, entity, at, 0.5);
    return entity;
  };
  /** Sets `entity` alight the way Ember does: a hot stimulus on it. */
  const light = (entity: EntityId) => {
    const at = placementOf(world, entity) ?? v(0, 0, 0);
    applyStimulus(world, {
      shape: { kind: 'sphere', center: { x: at.x, y: at.y, z: at.z }, radius: 0.6 },
      element: 'heat',
      intensity: 600,
    });
  };
  return { world, physics, caster, pipeline, events, steps, cast, thing, light };
}

const volumes = (r: ReturnType<typeof rig>) => {
  let n = 0;
  r.world.query(SpellVolumeComponent).forEach(() => n++);
  return n;
};
const burning = (r: ReturnType<typeof rig>, e: EntityId) => readProperty(r.world, e, 'burning');

describe('Wellspring: the spell file (mw-e08.6)', () => {
  it('AC-1: it validates and loads with a school, a book item and its cues, and casts in the headless sim', ({
    task,
  }) => {
    markExercised(task, 'spell', 'wellspring');
    markExercised(task, 'item', 'wellspring');
    markExercised(task, 'miscast-table', 'miscast-conjuration');
    expect(spell).toMatchObject({
      id: 'wellspring',
      school: 'conjuration',
      bookId: 'wellspring',
      vfxCue: 'vfx-spell-wellspring-burst',
      sfxCue: 'sfx-spell-wellspring-splash',
      cost: { mana: 12 },
      delivery: { kind: 'aoe', shape: { kind: 'sphere', radius: 3 }, origin: 'aim', settle: 10 },
      flags: { tooUseful: false },
    });
    const book = content.get('item', 'wellspring') as ItemDef;
    if (book.category !== 'book') throw new Error('wellspring is not a book');
    expect(book.book).toMatchObject({
      kind: 'tome',
      school: 'conjuration',
      teaches: { kind: 'spell', spell: { id: 'wellspring' } },
    });
    expect(content.get('miscast-table', 'miscast-conjuration').school).toBe('conjuration');
    const r = rig();
    expect(r.cast(v(0, 0, 0))).toMatchObject({ status: 'cast' });
    expect(r.events.cast).toEqual(['wellspring']);
    expect(r.events.fizzle).toEqual([]);
  });
});

describe('Wellspring: fire (mw-e08.6)', () => {
  it('AC-2: burning things inside the 3 m burst are put out and left wet; a fire beyond it burns on', () => {
    const r = rig();
    const near = r.thing('wood', v(-0.5, 0.5, 1));
    const edge = r.thing('wood', v(2, 0.5, -1));
    const far = r.thing('wood', v(7, 0.5, 0));
    for (const e of [near, edge, far]) r.light(e);
    r.steps(30);
    for (const e of [near, edge, far]) expect(burning(r, e)).toBe(true);
    r.cast(v(0, 0, 0));
    r.steps(20);
    expect(burning(r, near)).toBe(false);
    expect(burning(r, edge)).toBe(false);
    expect(readProperty(r.world, near, 'wetness')).toBeGreaterThan(0.1);
    expect(readProperty(r.world, edge, 'wetness')).toBeGreaterThan(0.1);
    expect(r.events.out).toEqual(expect.arrayContaining([near, edge]));
    expect(burning(r, far)).toBe(true);
    expect(readProperty(r.world, far, 'wetness')).toBe(0);
  });

  it('a soaked thing will not catch fire from a flame that follows', () => {
    const r = rig();
    const crate = r.thing('wood', v(0, 0.5, 0));
    r.cast(v(0, 0, 0));
    r.steps(5);
    const ignited: EntityId[] = [];
    r.world.events.on(fireIgnited, (e) => ignited.push(e.entity));
    r.light(crate);
    r.steps(30);
    expect(ignited).toEqual([]);
    expect(burning(r, crate)).toBe(false);
  });
});

describe('Wellspring: a soaked creature (mw-e08.6)', () => {
  /** A creature-like body: flesh, a health pool, at `x`. */
  const creature = (r: ReturnType<typeof rig>, x: number): EntityId => {
    // What the game's actor setup gives a creature: wetness 0, absorbency 0.8 (actor-setup.ts). Bone
    // does not conduct dry (flesh does, salty), so the difference water makes is what shows.
    const entity = r.thing('bone', v(x, 0.9, 0), { wetness: 0, absorbency: 0.8 });
    giveCombatant(r.world, entity, { health: 50 });
    return entity;
  };
  const shock = (r: ReturnType<typeof rig>, at: EntityId) => {
    const p = placementOf(r.world, at) ?? v(0, 0, 0);
    applyStimulus(r.world, {
      shape: { kind: 'sphere', center: { x: p.x, y: p.y, z: p.z }, radius: 0.5 },
      element: 'charge',
      intensity: 300,
    });
    r.steps(2);
  };

  it('AC-3: a creature in the burst is soaked, and the storm then charges it; a dry one is not', () => {
    const r = rig();
    const wet = creature(r, 1);
    const dry = creature(r, 9);
    r.cast(v(0, 0, 0));
    r.steps(5);
    expect(readProperty(r.world, wet, 'wetness')).toBeGreaterThanOrEqual(0.5);
    expect(readProperty(r.world, dry, 'wetness')).toBe(0);
    shock(r, wet);
    shock(r, dry);
    expect(readProperty(r.world, wet, 'charge')).toBeGreaterThan(10);
    expect(readProperty(r.world, dry, 'charge')).toBe(0);
  });

  it('AC-3: soaked, it can be frozen where the dry one only chills', () => {
    const r = rig();
    const wet = creature(r, 1);
    r.cast(v(0, 0, 0));
    r.steps(5);
    expect(readProperty(r.world, wet, 'wetness')).toBeGreaterThanOrEqual(0.5);
    const at = placementOf(r.world, wet) ?? v(0, 0, 0);
    applyStimulus(r.world, {
      shape: { kind: 'sphere', center: { x: at.x, y: at.y, z: at.z }, radius: 0.5 },
      element: 'cold',
      intensity: 60,
    });
    r.steps(5);
    expect(readProperty(r.world, wet, 'temperature')).toBeLessThan(0);
  });
});

describe('Wellspring: the puddle (mw-e08.6)', () => {
  it('leaves one 3 m puddle that soaks whatever steps into it for 15 s, then is gone', () => {
    const r = rig();
    r.cast(v(0, 0, 0));
    expect(r.events.spawned).toHaveLength(1);
    expect(volumes(r)).toBe(1);
    r.steps(300); // 5 s: the first splash has dried none, but a newcomer is soaked by the puddle alone
    const newcomer = r.thing('wood', v(2, 0.5, 0));
    r.steps(200);
    expect(readProperty(r.world, newcomer, 'wetness')).toBeGreaterThan(0.2);
    r.steps(500); // past 15 s from the cast
    expect(r.events.expired).toBe(1);
    expect(volumes(r)).toBe(0);
    const late = r.thing('wood', v(2, 0.5, 1));
    r.steps(120);
    expect(readProperty(r.world, late, 'wetness')).toBe(0);
  }, 30_000);
});

describe('Wellspring: filling a vessel (mw-e08.6)', () => {
  /** A basin on a scale: a physics body of 5 kg, a vessel of `capacity` kg, a plate under it. */
  function scale(r: ReturnType<typeof rig>, capacity: number, vessel = true) {
    const plate = r.world.spawn();
    makePlate(r.world, plate, v(0, 0, 0), { minWeight: 15, mode: 'momentary' });
    const basin = r.world.spawn();
    addProperties(r.world, basin, { weight: 5, liftable: true, container: true });
    if (vessel) makeWaterVessel(r.world, basin, capacity);
    addPhysicsObject(r.world, basin, {
      shape: { kind: 'sphere', radius: 0.25 },
      position: v(0, 0.26, 0),
    });
    r.steps(30);
    return { plate, basin };
  }
  const on = (r: ReturnType<typeof rig>, plate: EntityId) =>
    r.world.get(plate, PlateComponent)?.active ?? false;

  it('AC-4: a basin under the burst takes on the configured water mass and weighs the plate down', () => {
    const r = rig();
    const { plate, basin } = scale(r, 40);
    expect(on(r, plate)).toBe(false);
    r.cast(v(0, 0, 0));
    r.steps(60);
    // The burst's splash pours a full wetness (20 kg); the puddle adds a little each half second.
    expect(Math.max(...r.events.filled)).toBeCloseTo(WATER_KG_PER_WETNESS, 5);
    expect(r.world.get(basin, WaterVesselComponent)?.held).toBeGreaterThanOrEqual(
      WATER_KG_PER_WETNESS,
    );
    expect(readProperty(r.world, basin, 'weight')).toBeGreaterThanOrEqual(5 + WATER_KG_PER_WETNESS);
    expect(on(r, plate)).toBe(true);
  });

  it('AC-4: a basin never takes more than its capacity, the puddle topping it up to the brim', () => {
    const r = rig();
    const { basin } = scale(r, 25);
    r.cast(v(0, 0, 0));
    r.steps(1000);
    expect(r.world.get(basin, WaterVesselComponent)?.held).toBe(25);
    expect(readProperty(r.world, basin, 'weight')).toBe(30);
  }, 30_000);

  it('AC-4: an object that is only tagged container, with no vessel, takes the water as wetness only', () => {
    const r = rig();
    const { plate, basin } = scale(r, 40, false);
    r.cast(v(0, 0, 0));
    r.steps(60);
    expect(readProperty(r.world, basin, 'weight')).toBe(5);
    expect(on(r, plate)).toBe(false);
    expect(r.events.filled).toEqual([]);
  });
});

describe('Wellspring: aimed at the air (mw-e08.6)', () => {
  it('AC-5: a burst aimed above the floor falls and makes its puddle where it lands', () => {
    const r = rig();
    r.cast(v(2, 8, 0));
    const [puddle] = r.events.spawned;
    expect(puddle?.x).toBeCloseTo(2, 5);
    expect(puddle?.y).toBeCloseTo(0.1, 2);
    const wet = r.thing('wood', v(2, 0.5, 1));
    r.cast(v(2, 8, 0));
    r.steps(5);
    expect(readProperty(r.world, wet, 'wetness')).toBeGreaterThanOrEqual(0.5);
  });

  it('AC-5: with no floor within 10 m below, the water falls out of the world: no puddle, no effects', () => {
    const r = rig();
    const spared = r.thing('wood', v(-4, 0.5, 0));
    expect(r.cast(v(-4, 11, 0))).toMatchObject({ status: 'fizzled', reason: 'no-floor' });
    r.steps(5);
    expect(r.events.spawned).toEqual([]);
    expect(readProperty(r.world, spared, 'wetness')).toBe(0);
  });
});
