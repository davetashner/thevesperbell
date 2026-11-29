// Miscasts (mw-e06.13) against the real tables and the real fire rules: a botched Fire cast puts a
// heat burst at the caster's feet and the E03 rules light what is flammable in reach. Everything
// that needs the miscast-table files lives here (src/sim cannot load content at runtime).
import { describe, expect, it } from 'vitest';
import {
  burntMaterials,
  loadGameContent,
  materialPresets,
  MISCAST_BANDS,
  type MiscastTableEntry,
  type SpellEntry,
} from '@content/index';
import { markExercised } from '@content/testing';
import {
  addMaterialProperties,
  addProperties,
  applyMiscast,
  DAMAGE_COMPONENTS,
  ElementRuleSet,
  elementFieldOf,
  elementFieldSystem,
  elementRulesSystem,
  fireIgnited,
  fireRules,
  giveCombatant,
  giveMana,
  healthOf,
  installElementField,
  installMana,
  installMiscasts,
  installSpells,
  installStimuli,
  learnSpell,
  MISCAST_SELF_DAMAGE_SHARE,
  MiscastOccurred,
  placeEntity,
  readProperty,
  registerWorldProperties,
  stimulusSystem,
  World,
  type CastCommand,
  type EntityId,
  type MiscastOccurredInfo,
  type Vec3,
} from '@sim/index';

const content = loadGameContent();
const presets = materialPresets(content.all('material'));
const burnt = burntMaterials(content.all('material'));
const tables = content.all('miscast-table');
const fireTable = content.get('miscast-table', 'miscast-fire');
const ember = content.get('spell', 'ember');
/** A fire-school spell that may be cast with too little mana: the botched cast under test. */
const overcastEmber: SpellEntry = {
  ...ember,
  delivery: { kind: 'self' },
  effects: [],
  castTime: 0,
  flags: { ...ember.flags, allowOvercast: true },
};

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** A caster at the origin whose Ember (a one-spell fire school) is cast with 1 mana in the pool. */
function scene(use: readonly MiscastTableEntry[], seed = 8) {
  const world = installElementField(
    installStimuli(registerWorldProperties(new World<CastCommand>({ seed, hz: 60 }))),
    { maxChunks: 32 },
  );
  world.register(...DAMAGE_COMPONENTS);
  elementFieldOf(world).setConductivity({ min: v3(-3.9, -3.9, -3.9), max: v3(11.9, 3.9, 3.9) }, 1);
  const pipeline = installSpells(world, {
    spells: (id) => (id === 'ember' ? overcastEmber : undefined),
  });
  installMana(world, pipeline);
  installMiscasts(world, pipeline, use);
  world
    .addSystem(stimulusSystem())
    .addSystem(elementRulesSystem(new ElementRuleSet(fireRules({ presets, burnt }))))
    .addSystem(elementFieldSystem());
  const caster = world.spawn();
  placeEntity(world, caster, v3(0, 0, 0), 0.5);
  giveCombatant(world, caster, { health: 100 });
  addProperties(world, caster, { temperature: 20 });
  giveMana(world, caster, { max: 1, regenPerSecond: 0, regenDelayTicks: 90, interruptRefund: 0.5 });
  learnSpell(world, caster, 'ember');
  const ignited: EntityId[] = [];
  world.events.on(fireIgnited, (e) => ignited.push(e.entity));
  const occurred: MiscastOccurredInfo[] = [];
  world.events.on(MiscastOccurred, (e) => occurred.push(e));
  const nearby = (material: string, x: number): EntityId => {
    const entity = world.spawn();
    addMaterialProperties(world, entity, presets, { material, temperature: 20 });
    placeEntity(world, entity, v3(x, 0, 0), 0.5);
    return entity;
  };
  /** Over-casts Ember (cost 4 against 1 mana: severity 0.75, the high band). */
  const botch = (): void => {
    world.step([{ type: 'cast', caster, spell: 'ember', aim: v3(6, 0, 0) }]);
  };
  return { world, pipeline, caster, ignited, occurred, nearby, botch };
}

describe('Miscast tables, the shipped content (mw-e06.13)', () => {
  it('AC-3: a Fire miscast heat burst at the caster ignites flammable things within its radius', ({
    task,
  }) => {
    markExercised(task, 'miscast-table', 'miscast-fire');
    // Only the heat burst can be drawn, so the draw is not what the test depends on.
    const burst = fireTable.outcomes.find((o) => o.id === 'heat-burst');
    if (burst === undefined) throw new Error('the fire table has no heat-burst');
    const s = scene([{ ...fireTable, outcomes: [burst] }]);
    const crate = s.nearby('wood', 1.5);
    const far = s.nearby('wood', 8);
    const stone = s.nearby('stone', 1.5);
    s.botch();
    for (let i = 0; i < 90; i++) s.world.step();
    expect(s.occurred.map((e) => e.outcome)).toEqual(['heat-burst']);
    expect(s.ignited).toContain(crate);
    expect(s.ignited).not.toContain(far);
    expect(readProperty(s.world, stone, 'burning')).toBe(false);
  });

  it('AC-1: the same seed draws the same outcome from the real fire table, whatever else ran', () => {
    const run = () => {
      const s = scene(tables, 31);
      s.botch();
      return s.occurred.map((e) => `${e.outcome}/${e.band}`);
    };
    expect(run()).toEqual(run());
    expect(run()).toHaveLength(1);
  });

  for (const table of tables) {
    it(`AC-2: no outcome of ${table.id} takes more than 25% of a full-health caster, at any severity [miscast-table:${table.id}]`, ({
      task,
    }) => {
      markExercised(task, 'miscast-table', table.id);
      for (const outcome of table.outcomes) {
        for (const severity of [0, 0.2, 0.5, 0.8, 1]) {
          const s = scene([]);
          const before = healthOf(s.world, s.caster)?.current ?? 0;
          const done = applyMiscast(s.world, s.pipeline, s.caster, outcome, severity);
          const lost = before - (healthOf(s.world, s.caster)?.current ?? 0);
          expect(lost, `${outcome.id} at ${String(severity)}`).toBeLessThanOrEqual(
            100 * MISCAST_SELF_DAMAGE_SHARE,
          );
          expect(done.damage).toBeCloseTo(lost, 6);
        }
      }
    });

    it(`AC-4: ${table.id} has an outcome in every severity band [miscast-table:${table.id}]`, ({
      task,
    }) => {
      markExercised(task, 'miscast-table', table.id);
      for (const band of MISCAST_BANDS) {
        const weight = table.outcomes
          .filter((o) => o.bands.includes(band))
          .reduce((sum, o) => sum + o.weight, 0);
        expect(weight, `${table.id} ${band}`).toBeGreaterThan(0);
      }
    });
  }

  it('there is a table for the fire, storm, arcane, conjuration and necromancy schools', () => {
    expect(tables.map((t) => t.school).sort()).toEqual([
      'arcane',
      'conjuration',
      'fire',
      'necromancy',
      'storm',
    ]);
  });
});
