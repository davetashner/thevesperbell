// Area and beam deliveries (mw-e06.7): spheres, cones, lines and decals with falloff and cover,
// reflecting beams, and the effect scaling the pipeline applies. Generic property-tagged things.
import { describe, expect, it } from 'vitest';
import type { SpellEntry } from '@content/index';
import {
  addProperties,
  BeamTracer,
  FakeSightWorld,
  healthOf,
  installSpells,
  installSpellShapes,
  installStimuli,
  makeOptic,
  placeEntity,
  readProperty,
  registerWorldProperties,
  scaleEffect,
  SpellBeamTraced,
  SpellHit,
  SETTLE_LIFT,
  setPlacementCentre,
  stimulusSystem,
  World,
  type CastCommand,
  type EntityId,
  type SpellBeamTracedInfo,
  type SpellHitInfo,
  type Vec3,
} from '@sim/index';
import { DAMAGE_COMPONENTS, giveCombatant } from '../combat/damage';
import { box } from '../character/greybox';
import { cos, sin } from '../math';
import { LightReceiverComponent, BeamEmitterComponent, OpticComponent } from '../light/beams';
import { StaticOccluders } from '../light/occluders';
import { PushConfigComponent } from '../push/state';
import { TagsComponent } from '../signals/filter';
import { damageOp, makeSpell, stimulusOp } from './testing';

type Delivery = SpellEntry['delivery'];
type Effect = SpellEntry['effects'][number];
type Aoe = Extract<Delivery, { kind: 'aoe' }>;
type Shape = Aoe['shape'];

const v = (x: number, y = 0, z = 0): Vec3 => ({ x, y, z });

const aoeOf = (shape: Shape, overrides: Partial<Aoe> = {}): Aoe => ({
  kind: 'aoe',
  shape,
  origin: 'caster',
  range: 0,
  settle: 0,
  lineOfSight: false,
  falloff: 'none',
  ...overrides,
});

const beamOf = (maxBounces = 0, length = 30, width = 0.5): Delivery => ({
  kind: 'beam',
  length,
  width,
  maxBounces,
});

const wound = (fire = 100): Effect => damageOp({ fire });

function setup(options: { sight?: FakeSightWorld; tracer?: BeamTracer } = {}) {
  const world = installStimuli(registerWorldProperties(new World<CastCommand>({ seed: 5 })));
  world.register(...DAMAGE_COMPONENTS);
  world.register(BeamEmitterComponent, OpticComponent, LightReceiverComponent, PushConfigComponent);
  world.register(TagsComponent);
  const spells = new Map<string, SpellEntry>();
  const pipeline = installSpells(world, { spells: (id) => spells.get(id) });
  installSpellShapes(pipeline, options);
  world.addSystem(stimulusSystem());
  const caster = world.spawn();
  placeEntity(world, caster, v(0), 0.5);
  giveCombatant(world, caster, { health: 100 });
  const at = (position: Vec3, props: Parameters<typeof addProperties>[2] = {}): EntityId => {
    const entity = world.spawn();
    giveCombatant(world, entity, { health: 100 });
    addProperties(world, entity, { temperature: 20, ...props });
    placeEntity(world, entity, position, 0.5);
    return entity;
  };
  const cast = (delivery: Delivery, effects: Effect[], aim?: Vec3, step = true) => {
    spells.set('t', makeSpell('t', { delivery, effects }));
    const result = pipeline.cast(world, {
      caster,
      spell: 't',
      source: 'free',
      ...(aim === undefined ? {} : { aim }),
    });
    if (step) world.step();
    return result;
  };
  const health = (e: EntityId) => healthOf(world, e)?.current;
  return { world, pipeline, caster, at, cast, health };
}

describe('sphere area (mw-e06.7)', () => {
  it('AC-1: a 4 m sphere with linear falloff gives 100%, 50% and 0% at 0, 2 and 4.1 m', () => {
    const s = setup();
    const centre = s.at(v(0.0001, 0, 0.0001));
    const mid = s.at(v(2));
    const out = s.at(v(4.1));
    s.cast(aoeOf({ kind: 'sphere', radius: 4 }, { falloff: 'linear' }), [wound(100)]);
    expect(s.health(centre)).toBeCloseTo(0, 1);
    expect(s.health(mid)).toBe(50);
    expect(s.health(out)).toBe(100);
  });

  it('falloff none gives full strength throughout; the caster is never hit', () => {
    const s = setup();
    const edge = s.at(v(3.9));
    s.cast(aoeOf({ kind: 'sphere', radius: 4 }), [wound(30)]);
    expect(s.health(edge)).toBe(70);
    expect(s.health(s.caster)).toBe(100);
  });

  it('a target exactly on the rim of a linear falloff takes nothing (magnitude 0 is no hit)', () => {
    const s = setup();
    const rim = s.at(v(4));
    s.cast(aoeOf({ kind: 'sphere', radius: 4 }, { falloff: 'linear' }), [wound()]);
    expect(s.health(rim)).toBe(100);
  });

  it('judges a target by its bounding-sphere centre', () => {
    const s = setup();
    const tall = s.at(v(3));
    setPlacementCentre(s.world, tall, v(0, 1.5, 0), 1);
    s.world.step();
    s.cast(aoeOf({ kind: 'sphere', radius: 3.2 }), [wound(10)]);
    expect(s.health(tall)).toBe(100);
  });

  it('with origin aim, centres on the aim point within range and fizzles beyond it or with none', () => {
    const s = setup();
    const near = s.at(v(8));
    const far = s.at(v(0, 0, 5));
    const delivery = aoeOf({ kind: 'sphere', radius: 2 }, { origin: 'aim', range: 9 });
    expect(s.cast(delivery, [wound(10)], v(8)).status).toBe('cast');
    expect(s.health(near)).toBe(90);
    expect(s.health(far)).toBe(100);
    expect(s.cast(delivery, [wound(10)], v(20)).status).toBe('fizzled');
    expect(s.cast(delivery, [wound(10)])).toMatchObject({ status: 'fizzled', reason: 'no-aim' });
  });

  it('a caster with no position fizzles', () => {
    const s = setup();
    s.cast(aoeOf({ kind: 'sphere', radius: 2 }), []);
    const bare = s.world.spawn();
    const result = s.pipeline.cast(s.world, { caster: bare, spell: 't', source: 'free' });
    expect(result).toMatchObject({ status: 'fizzled', reason: 'no-position' });
  });
});

describe('cone area (mw-e06.7)', () => {
  const cone = aoeOf({ kind: 'cone', length: 6, angle: 60 }, { falloff: 'linear' });
  const polar = (degrees: number, d: number) =>
    v(d * cos((degrees * Math.PI) / 180), 0, d * sin((degrees * Math.PI) / 180));

  it('AC-2: a 60 degree cone of range 6 m spares a target 35 degrees off-axis and hits one at 25', () => {
    const s = setup();
    const off = s.at(polar(35, 3));
    const on = s.at(polar(25, 3));
    const axis = s.at(v(1));
    s.cast(cone, [wound(10)], v(10));
    expect(s.health(off)).toBe(100);
    expect(s.health(on)).toBeLessThan(100);
    expect(s.health(axis)).toBeLessThan(s.health(on) ?? 0);
  });

  it('reaches only to its range and falls off linearly along it', () => {
    const s = setup();
    const half = s.at(v(3));
    const past = s.at(v(6.5));
    s.cast(cone, [wound(100)], v(10));
    expect(s.health(half)).toBeCloseTo(50, 3);
    expect(s.health(past)).toBe(100);
  });

  it('a target at the apex is hit, and a cone with no usable aim fizzles', () => {
    const s = setup();
    const here = s.at(v(0.0001));
    s.cast(cone, [wound(10)], v(10));
    expect(s.health(here)).toBeLessThan(100);
    expect(s.cast(cone, [wound(10)])).toMatchObject({ reason: 'no-aim' });
    expect(s.cast(cone, [wound(10)], v(0, 1.2 * 0, 0))).toMatchObject({ reason: 'no-aim' });
  });

  it('from an aim origin the apex is the aim point, pointed from the caster', () => {
    const s = setup();
    const ahead = s.at(v(7));
    const behind = s.at(v(3));
    s.cast({ ...cone, origin: 'aim', range: 8 }, [wound(10)], v(6));
    expect(s.health(ahead)).toBeLessThan(100);
    expect(s.health(behind)).toBe(100);
  });
});

describe('line and decal areas (mw-e06.7)', () => {
  it('a line covers its length, width and height along the aim, and nothing behind the caster', () => {
    const s = setup();
    const inside = s.at(v(3, 0.5, 0.4));
    const wide = s.at(v(3, 0.5, 1.5));
    const long = s.at(v(9));
    const behind = s.at(v(-2));
    const tall = s.at(v(3, 4, 0));
    const low = s.at(v(3, -2, 0));
    s.cast(
      aoeOf({ kind: 'line', length: 6, width: 2, height: 2 }, { falloff: 'linear' }),
      [wound(100)],
      v(1, 0, 0),
    );
    expect(s.health(inside)).toBeCloseTo(40, 3);
    for (const e of [wide, long, behind, tall, low]) expect(s.health(e)).toBe(100);
  });

  it('a line aimed straight up has no heading and runs north', () => {
    const s = setup();
    const north = s.at(v(0, 0.5, -3));
    const east = s.at(v(3, 0.5, 0));
    s.cast(aoeOf({ kind: 'line', length: 6, width: 2, height: 2 }), [wound(10)], v(0, 5, 0));
    expect(s.health(north)).toBe(90);
    expect(s.health(east)).toBe(100);
  });

  it('a decal covers a ground patch around the point, to a body height above it', () => {
    const s = setup();
    const on = s.at(v(5, 1, 0.5));
    const side = s.at(v(8));
    const high = s.at(v(5, 3, 0));
    const sunk = s.at(v(5, -2, 0));
    s.cast(
      aoeOf({ kind: 'decal', radius: 2 }, { origin: 'aim', range: 6, falloff: 'linear' }),
      [wound(100)],
      v(5),
    );
    expect(s.health(on)).toBeLessThan(100);
    expect(s.health(on)).toBeGreaterThan(0);
    for (const e of [side, high, sunk]) expect(s.health(e)).toBe(100);
  });
});

describe('line of sight (mw-e06.7)', () => {
  const wall = (z = 0): { min: Vec3; max: Vec3; kind: 'box' } => ({
    kind: 'box',
    min: v(2, -5, z - 5),
    max: v(2.5, 5, z + 5),
  });

  it('AC-5: a target fully behind an opaque wall receives no effect', () => {
    const sight = new FakeSightWorld([wall()]);
    const s = setup({ sight });
    const hidden = s.at(v(4));
    const open = s.at(v(-3));
    s.cast(aoeOf({ kind: 'sphere', radius: 8 }, { lineOfSight: true }), [wound(10)]);
    expect(s.health(hidden)).toBe(100);
    expect(s.health(open)).toBe(90);
  });

  it('without requiresLOS the wall does not matter, and partial cover still takes the effect', () => {
    const sight = new FakeSightWorld([{ kind: 'box', min: v(2, -5, -5), max: v(2.5, 0.3, 5) }]);
    const s = setup({ sight });
    const peeking = s.at(v(4, 0.3, 0));
    const hidden = s.at(v(4, -3, 0));
    s.cast(aoeOf({ kind: 'sphere', radius: 8 }, { lineOfSight: true }), [wound(10)]);
    expect(s.health(peeking)).toBe(90);
    expect(s.health(hidden)).toBe(100);
    s.cast(aoeOf({ kind: 'sphere', radius: 8 }), [wound(10)]);
    expect(s.health(hidden)).toBe(90);
  });

  it('a target standing on the centre needs no sight line, and no sight world means no cover', () => {
    const sight = new FakeSightWorld([wall()]);
    const s = setup({ sight });
    const here = s.at(v(0));
    s.cast(aoeOf({ kind: 'sphere', radius: 1 }, { lineOfSight: true }), [wound(10)]);
    expect(s.health(here)).toBe(90);
    const bare = setup();
    const behind = bare.at(v(4));
    bare.cast(aoeOf({ kind: 'sphere', radius: 8 }, { lineOfSight: true }), [wound(10)]);
    expect(bare.health(behind)).toBe(90);
  });
});

describe('beams (mw-e06.7)', () => {
  const mirror = (s: ReturnType<typeof setup>, at: Vec3, normal: Vec3) => {
    const e = s.world.spawn();
    makeOptic(s.world, e, 'mirror', at, normal, { radius: 2 });
    s.world.step();
    return e;
  };
  const traced = (s: ReturnType<typeof setup>) => {
    const seen: SpellBeamTracedInfo[] = [];
    s.world.events.on(SpellBeamTraced, (e) => seen.push(e));
    return seen;
  };
  // muzzle height 1.2: aim along +x at that height.
  const aim = (x: number, z = 0) => v(x, 1.2, z);

  it('hits everything within its width along the ray, once, and not what is beside or beyond it', () => {
    const s = setup();
    const on = s.at(v(5, 1.2, 0));
    const beside = s.at(v(5, 1.2, 3));
    const beyond = s.at(v(40, 1.2, 0));
    const seen = traced(s);
    s.cast(beamOf(), [wound(10)], aim(10));
    expect(s.health(on)).toBe(90);
    expect(s.health(beside)).toBe(100);
    expect(s.health(beyond)).toBe(100);
    expect(seen[0]).toMatchObject({ end: 'range', bounces: 0, width: 0.5 });
    expect(seen[0]?.segments.length).toBe(1);
  });

  it('AC-4: reflects off a reflective surface by its normal, and stops at the third mirror with maxBounces 2', () => {
    const s = setup();
    mirror(s, v(5, 1.2, 0), v(-1, 0, 1)); // +x ray turns to +z
    mirror(s, v(5, 1.2, 6), v(-1, 0, -1)); // +z turns to -x
    const target = s.at(v(2, 1.2, 6));
    const third = mirror(s, v(-2, 1.2, 6), v(1, 0, 0));
    const past = s.at(v(-10, 1.2, 6));
    const seen = traced(s);
    s.cast(beamOf(2), [wound(10)], aim(10));
    const path = seen[0];
    expect(path?.bounces).toBe(2);
    expect(path?.end).toBe('bounces');
    expect(path?.segments.length).toBe(3);
    expect(path?.segments[1]?.to.z).toBeCloseTo(6, 3);
    expect(s.health(target)).toBe(90);
    expect(s.health(past)).toBe(100);
    expect(third).toBeGreaterThan(0);
  });

  it('with maxBounces 0 a reflective thing is where the beam stops', () => {
    const s = setup();
    mirror(s, v(5, 1.2, 0), v(-1, 0, 1));
    const beyond = s.at(v(8, 1.2, 4));
    const seen = traced(s);
    s.cast(beamOf(0), [wound(10)], aim(10));
    expect(seen[0]).toMatchObject({ end: 'bounces', bounces: 0 });
    expect(s.health(beyond)).toBe(100);
  });

  it('an opaque level wall stops it', () => {
    const statics = new StaticOccluders();
    statics.add(box(v(3, -1, -3), v(3.5, 4, 3)));
    const s = setup({ tracer: new BeamTracer({ statics }) });
    const behind = s.at(v(6, 1.2, 0));
    const seen = traced(s);
    s.cast(beamOf(), [wound(10)], aim(10));
    expect(seen[0]?.end).toBe('wall');
    expect(s.health(behind)).toBe(100);
  });

  it('casts in one tick share a scan and each still lands, beams and areas alike', () => {
    const s = setup();
    const on = s.at(v(5, 1.2, 0));
    s.world.step();
    s.cast(beamOf(), [wound(10)], aim(10), false);
    s.cast(beamOf(), [wound(10)], aim(10), false);
    s.cast(aoeOf({ kind: 'sphere', radius: 9 }), [wound(10)], undefined, false);
    expect(s.health(on)).toBe(70);
  });

  it('fizzles with no aim, a zero aim, or a caster with no position', () => {
    const s = setup();
    expect(s.cast(beamOf(), [wound()])).toMatchObject({ reason: 'no-aim' });
    expect(s.cast(beamOf(), [wound()], v(0, 1.2, 0))).toMatchObject({ reason: 'no-aim' });
    const bare = s.world.spawn();
    expect(
      s.pipeline.cast(s.world, { caster: bare, spell: 't', source: 'free', aim: aim(5) }),
    ).toMatchObject({
      reason: 'no-position',
    });
  });
});

describe('effect scaling (mw-e06.7)', () => {
  it('scales damage, stimulus and force amounts, leaves other ops alone, and 1 is the same op', () => {
    const damage = damageOp({ fire: 10 }) as Extract<Effect, { op: 'damage' }>;
    const scaled = scaleEffect(
      { ...damage, poiseDamage: 4, staminaDamage: 6, impulse: v(2, 4, 6), impactForce: 8 },
      0.5,
    );
    expect(scaled).toMatchObject({
      amounts: { fire: 5 },
      poiseDamage: 2,
      staminaDamage: 3,
      impulse: v(1, 2, 3),
      impactForce: 4,
    });
    expect(scaleEffect(stimulusOp('heat', 100), 0.25)).toMatchObject({ intensity: 25 });
    const force: Effect = { op: 'force', mode: 'push', impulse: 80, duration: 0 };
    expect(scaleEffect(force, 0.5)).toMatchObject({ impulse: 40 });
    const status: Effect = { op: 'status', status: 'x', duration: 1, stacks: 1 };
    expect(scaleEffect(status, 0.5)).toBe(status);
    expect(scaleEffect(force, 1)).toBe(force);
  });

  it('a stimulus effect through an area heats a thing by its falloff share', () => {
    const s = setup();
    const near = s.at(v(1));
    const far = s.at(v(3));
    s.cast(aoeOf({ kind: 'sphere', radius: 4 }, { falloff: 'linear' }), [
      { ...(stimulusOp('heat', 100) as Extract<Effect, { op: 'stimulus' }>), falloff: 'none' },
    ]);
    expect(readProperty(s.world, near, 'temperature')).toBeGreaterThan(
      readProperty(s.world, far, 'temperature'),
    );
  });
});

describe('aim carried on the point hit (mw-e06.27)', () => {
  const cone = aoeOf({ kind: 'cone', length: 6, angle: 60 });
  const wall = aoeOf({ kind: 'line', length: 6, width: 2, height: 2 });

  /** Casts as `caster` toward `aim` and returns the SpellHit events of the cast. */
  function hitsOf(s: ReturnType<typeof setup>, caster: EntityId, delivery: Delivery, aim: Vec3) {
    const seen: SpellHitInfo[] = [];
    const off = s.world.events.on(SpellHit, (hit) => seen.push(hit));
    s.cast(delivery, [wound(1)], v(99, 0, 99)); // sets spell 't'
    seen.length = 0;
    s.pipeline.cast(s.world, { caster, spell: 't', source: 'free', aim });
    s.world.step();
    off();
    return seen;
  }

  it('AC-1: a cone from the player carries the horizontal heading it picked targets by', () => {
    const s = setup();
    const seen = hitsOf(s, s.caster, cone, v(3, 4, 0));
    expect(seen[0]).toMatchObject({ target: null, facing: { x: 1, y: 0, z: 0 } });
  });

  it('AC-2: a wall from the player carries its heading, and it is the one targets are judged by', () => {
    const s = setup();
    const ahead = s.at(v(0.4, 0.5, -3));
    const seen = hitsOf(s, s.caster, wall, v(0, 0, -5));
    expect(seen[0]?.facing).toEqual({ x: 0, y: 0, z: -1 });
    expect(seen.map((h) => h.target)).toContain(ahead);
  });

  it('AC-3: a non-player caster far from the origin carries its own heading, not north', () => {
    const s = setup();
    const npc = s.at(v(20, 0, 20));
    const coneSeen = hitsOf(s, npc, cone, v(20, 0, 30));
    const wallSeen = hitsOf(s, npc, wall, v(10, 0, 20));
    expect(coneSeen[0]?.facing).toEqual({ x: 0, y: 0, z: 1 });
    expect(wallSeen[0]?.facing).toEqual({ x: -1, y: 0, z: 0 });
  });

  it('AC-4: the cone hits what its carried facing points at', () => {
    const s = setup();
    const npc = s.at(v(20, 0, 20));
    const front = s.at(v(20, 0, 23));
    const behind = s.at(v(20, 0, 17));
    s.cast(cone, [wound(10)], v(99, 0, 99), false); // registers spell 't'
    s.pipeline.cast(s.world, { caster: npc, spell: 't', source: 'free', aim: v(20, 0, 30) });
    s.world.step();
    expect(s.health(front)).toBeLessThan(100);
    expect(s.health(behind)).toBe(100);
  });

  it('AC-5: a sphere and a decal carry no facing, and neither does a target hit', () => {
    const s = setup();
    s.at(v(1));
    const sphere = hitsOf(s, s.caster, aoeOf({ kind: 'sphere', radius: 4 }), v(1));
    expect(sphere.every((h) => h.facing === undefined)).toBe(true);
    const decal = hitsOf(s, s.caster, aoeOf({ kind: 'decal', radius: 2 }), v(1));
    expect(decal.every((h) => h.facing === undefined)).toBe(true);
    const coneSeen = hitsOf(s, s.caster, cone, v(1));
    expect(coneSeen.filter((h) => h.target !== null).every((h) => h.facing === undefined)).toBe(
      true,
    );
  });
});

describe('an aimed area that falls to the floor (mw-e08.6)', () => {
  const splash = aoeOf(
    { kind: 'sphere', radius: 3 },
    { origin: 'aim', range: 20, settle: 10, falloff: 'none' },
  );
  const floor = { kind: 'box' as const, min: v(-20, -1, -20), max: v(20, 0, 20) };

  /** Casts the splash at `aim` and returns the bare point it landed on, or the cast's result. */
  function land(s: ReturnType<typeof setup>, delivery: Delivery, aim: Vec3) {
    const seen: SpellHitInfo[] = [];
    const off = s.world.events.on(SpellHit, (hit) => seen.push(hit));
    const result = s.cast(delivery, [wound(1)], aim);
    off();
    return { result, point: seen.find((h) => h.target === null)?.point };
  }

  it('AC-5: a burst aimed in mid-air falls straight down and centres on the floor', () => {
    const s = setup({ sight: new FakeSightWorld([floor]) });
    const { point } = land(s, splash, v(5, 6, 0));
    expect(point?.x).toBe(5);
    expect(point?.y).toBeCloseTo(SETTLE_LIFT, 2);
  });

  it('AC-5: a burst aimed on the floor stays where it was aimed', () => {
    const s = setup({ sight: new FakeSightWorld([floor]) });
    const { point } = land(s, splash, v(5, 0, 0));
    expect(point?.x).toBe(5);
    expect(point?.y).toBeCloseTo(SETTLE_LIFT, 2);
  });

  it('AC-5: with no floor within the fall distance the cast fizzles: it fell out of the world', () => {
    const s = setup({ sight: new FakeSightWorld([floor]) });
    const { result } = land(s, splash, v(5, 15, 0));
    expect(result).toMatchObject({ status: 'fizzled', reason: 'no-floor' });
    const bare = land(setup({ sight: new FakeSightWorld() }), splash, v(5, 3, 0));
    expect(bare.result).toMatchObject({ status: 'fizzled', reason: 'no-floor' });
  });

  it('with no sight world there is nothing to fall onto, so the burst stays where it was aimed', () => {
    const { point } = land(setup(), splash, v(5, 6, 0));
    expect(point).toEqual(v(5, 6, 0));
  });

  it('a settle of 0 never falls, however high the aim', () => {
    const s = setup({ sight: new FakeSightWorld([floor]) });
    const { point } = land(s, { ...splash, settle: 0 }, v(5, 6, 0));
    expect(point).toEqual(v(5, 6, 0));
  });
});
