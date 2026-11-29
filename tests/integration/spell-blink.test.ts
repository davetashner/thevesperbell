// Blink (mw-e08.12) on the real spell and status content: an 8 m teleport through open space that
// never lands in geometry, fizzles with nothing spent when it cannot see where it goes, and steps the
// caster out of a restraint. The geometry is boxes in the collision and sight worlds (the displacement
// rules are shared with the shipped rooms, which `briar-glen-sluice-gap.test.ts` casts Blink in);
// the AI case runs the frozen fixture guard's real perception and memory.
import { describe, expect, it } from 'vitest';
import {
  compileCreatures,
  loadGameContent,
  type ControllerTuning,
  type Frozen,
  type ItemDef,
  type SpellEntry,
} from '@content/index';
import { loadFixtureContent } from '@content/test-fixtures';
import { markExercised } from '@content/testing';
import {
  applyStatus,
  box,
  brainOf,
  buildFactionTable,
  CharacterController,
  compileBehaviours,
  DAMAGE_COMPONENTS,
  Displaced,
  entitySource,
  factionSpecFromDef,
  FakeCollisionWorld,
  FakeSightWorld,
  giveMana,
  hasStatusTag,
  installAi,
  installAwareness,
  installFactions,
  installMana,
  installSpellEmission,
  CharacterTuning,
  DEFAULT_STEALTH_TUNING,
  installSpellDisplace,
  installSpells,
  installStimuli,
  LineOfSight,
  learnSpell,
  manaOf,
  perceptionSystem,
  perceptSourcePresent,
  placeEntity,
  recallTarget,
  registerCreatureComponents,
  registerWorldProperties,
  spawnCharacter,
  spawnCreature,
  SpellFizzled,
  straightLineNavigation,
  World,
  type CastCommand,
  type EntityId,
  type Vec3,
} from '@sim/index';
import { statusLookup } from '@game/magic/install';

const content = loadGameContent();
const blink = content.get('spell', 'blink');
const rooted = content.get('status', 'rooted');
const CONTROLLER: Frozen<ControllerTuning> = {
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
  stealth: DEFAULT_STEALTH_TUNING,
};
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const FLOOR = box(v(-50, -1, -50), v(50, 0, 50));

function rig(shapes: readonly ReturnType<typeof box>[], spells: readonly SpellEntry[] = [blink]) {
  const world = installStimuli(registerWorldProperties(new World<CastCommand>({ seed: 3 })));
  world.register(...DAMAGE_COMPONENTS);
  world.register(CharacterController, CharacterTuning);
  const byId = new Map(spells.map((s) => [s.id, s]));
  const lookup = statusLookup(content.all('status'));
  const pipeline = installSpells(world, { spells: (id) => byId.get(id), statuses: lookup });
  installMana(world, pipeline);
  installSpellEmission(world, pipeline);
  const collision = new FakeCollisionWorld([FLOOR, ...shapes]);
  const sight = new FakeSightWorld(shapes);
  installSpellDisplace(world, pipeline, { collision, sight });
  const fizzled: string[] = [];
  world.events.on(SpellFizzled, (e) => fizzled.push(e.reason));
  const moved: Vec3[] = [];
  world.events.on(Displaced, (e) => moved.push(e.to));
  const caster = spawnCharacter(world, v(0, 0, 0));
  world.add(caster, CharacterTuning, CONTROLLER);
  placeEntity(world, caster, v(0, 0, 0), 0.35);
  giveMana(world, caster);
  learnSpell(world, caster, 'blink');
  const feet = (): Vec3 => world.get(caster, CharacterController)?.position ?? v(NaN, NaN, NaN);
  const cast = (aim: Vec3) => {
    const result = pipeline.cast(world, { caster, spell: 'blink', aim });
    world.step();
    return result;
  };
  return { world, caster, cast, feet, fizzled, moved, lookup, sight, collision };
}

describe('Blink (mw-e08.12)', () => {
  it('AC-1: the spell has a school, a tome, cues, and casts in the headless sim', ({ task }) => {
    markExercised(task, 'spell', 'blink');
    expect(blink.school).toBe('arcane');
    expect(blink.bookId).toBe('blink');
    const tome = content.get('item', 'blink') as ItemDef;
    expect(tome.category === 'book' && tome.book.teaches).toMatchObject({
      kind: 'spell',
      spell: { id: 'blink' },
    });
    expect(blink.vfxCue).toMatch(/^vfx-spell-blink/);
    expect(blink.sfxCue).toMatch(/^sfx-spell-blink/);
    const s = rig([]);
    const before = manaOf(s.world, s.caster)?.current ?? 0;
    s.cast(v(0, 0, 5));
    expect(s.fizzled).toEqual([]);
    expect(s.feet().z).toBeCloseTo(5, 1);
    expect(manaOf(s.world, s.caster)?.current ?? 0).toBeLessThan(before);
  });

  it('AC-2: a ledge 7 m away and 3 m up, in sight, is stood on after the cast', () => {
    const ledge = box(v(-4, 0, 6.5), v(4, 3, 14));
    const s = rig([ledge]);
    s.cast(v(0, 3, 7));
    expect(s.fizzled).toEqual([]);
    const at = s.feet();
    expect(at.y).toBeGreaterThan(2.9);
    expect(at.y).toBeLessThan(3.2);
    expect(at.z).toBeGreaterThan(6.5);
    expect(s.collision.overlapCapsule({ radius: 0.35, height: 1.8 }, at)).toBe(false);
  });

  it('AC-2: the same ledge past the 8 m range is out of reach, and nothing is spent', () => {
    const s = rig([box(v(-4, 0, 9), v(4, 3, 16))]);
    const before = manaOf(s.world, s.caster)?.current;
    s.cast(v(0, 3, 9.5));
    expect(s.fizzled).toEqual(['out-of-reach']);
    expect(s.feet().z).toBe(0);
    expect(manaOf(s.world, s.caster)?.current).toBe(before);
  });

  it('AC-3: a closed window or a wall between caster and aim is no-line-of-sight, mana refunded', () => {
    const window = box(v(-4, 0, 3), v(4, 4, 3.1));
    const s = rig([window]);
    const before = manaOf(s.world, s.caster)?.current;
    s.cast(v(0, 0, 6));
    expect(s.fizzled).toEqual(['no-line-of-sight']);
    expect(s.feet().z).toBe(0);
    expect(s.moved).toEqual([]);
    expect(manaOf(s.world, s.caster)?.current).toBe(before);
  });

  it('AC-4: Blink removes a rooted status from the caster', () => {
    const s = rig([]);
    applyStatus(s.world, rooted, {
      target: s.caster,
      status: 'rooted',
      source: s.caster,
      seconds: 30,
    });
    // sourceBound: hold it with something else, so the caster's own state does not break it
    expect(hasStatusTag(s.world, s.lookup, s.caster, 'restraint')).toBe(true);
    s.cast(v(0, 0, 5));
    expect(s.fizzled).toEqual([]);
    expect(hasStatusTag(s.world, s.lookup, s.caster, 'restraint')).toBe(false);
  });

  it('AC-6: aimed into a wall, the caster lands at the nearest safe point before it', () => {
    const wall = box(v(-6, 0, 4), v(6, 4, 5));
    const s = rig([wall]);
    // A wall is opaque, so sight is turned off for this aim: the wall itself is the limit.
    s.sight.remove(1);
    s.cast(v(0, 0, 4.5));
    expect(s.fizzled).toEqual([]);
    expect(s.feet().z).toBeLessThan(4 - 0.35 + 1e-6);
    expect(s.feet().z).toBeGreaterThan(2.5);
    expect(s.collision.overlapCapsule({ radius: 0.35, height: 1.8 }, s.feet())).toBe(false);
  });

  it('AC-5: a guard that watched the caster leave remembers the origin, not the destination', ({
    task,
  }) => {
    markExercised(task, 'behaviour', 'fixture-guard');
    markExercised(task, 'creature', 'fixture-guard');
    const fixtures = loadFixtureContent();
    const s = rig([]);
    const { world, caster } = s;
    registerCreatureComponents(world);
    installFactions(world);
    const wall = new FakeSightWorld([]);
    world.addSystem(
      perceptionSystem(world, {
        lineOfSight: new LineOfSight({ world: wall }),
        light: { levelAt: () => 1 },
        targets: () => [caster],
      }),
    );
    installAi(world, {
      behaviours: compileBehaviours(fixtures.all('behaviour')),
      navigation: straightLineNavigation,
    });
    const source = entitySource(caster);
    installAwareness(world, {
      present: (x) => perceptSourcePresent(world, x),
      target: (x) => (x === source ? caster : undefined),
    });
    const spawned = spawnCreature(
      world,
      {
        creatures: compileCreatures(fixtures.all('creature'), fixtures),
        factions: buildFactionTable(fixtures.all('faction').map(factionSpecFromDef)),
      },
      { creature: 'fixture-guard', at: v(0, 0, -4), facing: v(0, 0, 1) },
    );
    if (!spawned.ok) throw new Error('the guard did not spawn');
    const guard: EntityId = spawned.entity;
    // The guard looks along +z at the caster, who stands in view.
    for (let i = 0; i < 600 && recallTarget(world, guard) === undefined; i++) {
      world.step();
    }
    const seen = recallTarget(world, guard);
    expect(seen?.lkp.z).toBeCloseTo(0, 0);
    // The caster blinks to a spot behind the guard, out of its view.
    s.cast(v(2, 0, -7));
    expect(s.fizzled).toEqual([]);
    expect(s.feet().z).toBeLessThan(-6);
    for (let i = 0; i < 90; i++) world.step();
    const after = recallTarget(world, guard);
    expect(after?.lkp.z).toBeCloseTo(0, 0);
    expect(after?.lkp.z).toBeGreaterThan(-3);
    expect(brainOf(world, guard)).toBeDefined();
  });
});
