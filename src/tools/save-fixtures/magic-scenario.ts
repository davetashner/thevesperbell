// The `magic-sorcery` save fixture scenario (mw-e06.18): a sorcerer mid-fight, so the magic state a
// save must keep has real bytes to load. By tick 30 the sorcerer has spent mana, has spells on
// cooldown, two persistent volumes burning, one summoned guard (a player's ally with its remaining
// duration), three statuses and a channel running; a second caster is winding up a spell with mana
// held back. The spells are written as data here (the fixture is about the save, not the content).

import { compileCreatures } from '@content/index';
import { loadFixtureContent } from '@content/test-fixtures';
import type { SpellEntry } from '@content/index';
import {
  buildFactionTable,
  DAMAGE_COMPONENTS,
  factionSpecFromDef,
  giveCombatant,
  giveMana,
  installCasting,
  installFactions,
  installMana,
  installSpells,
  installSpellSummons,
  installSpellVolumes,
  installStimuli,
  joinFaction,
  learnSpell,
  ManaComponent,
  PLAYER_FACTION,
  placeEntity,
  registerCreatureComponents,
  registerWorldProperties,
  stimulusSystem,
  World,
  type CastCommand,
  type CancelCastCommand,
  type CreatureSpawnOptions,
  type ReplayScenario,
} from '@sim/index';
import { makeSpell, statusOp } from '../../sim/magic/testing';
import { z } from 'zod';

type Input = CastCommand | CancelCastCommand;
type Effect = SpellEntry['effects'][number];

const volume = (element: 'heat' | 'cold', intensity: number): Effect => ({
  op: 'spawnVolume',
  shape: { kind: 'sphere', radius: 2 },
  element,
  intensity,
  duration: 20,
  falloff: 'none',
});

const SPELLS: readonly SpellEntry[] = [
  makeSpell('fire-wall', { cost: { mana: 10 }, cooldown: 8, effects: [volume('heat', 30)] }),
  makeSpell('frost-pool', { cost: { mana: 10 }, cooldown: 8, effects: [volume('cold', 20)] }),
  makeSpell('raise-guard', {
    cost: { mana: 15 },
    cooldown: 12,
    effects: [
      {
        op: 'summon',
        creature: { type: 'creature', id: 'fixture-guard' } as never,
        duration: 40,
        count: 1,
        maxActive: 2,
        onExpire: [],
      },
    ],
  }),
  makeSpell('ward', {
    effects: [statusOp('warded', 30), statusOp('hasted', 25, 2), statusOp('slowed', 20)],
  }),
  makeSpell('beam', {
    cost: { mana: 5 },
    cooldown: 6,
    channel: { interval: 0.25, manaPerSecond: 8, maxDuration: 10 },
  }),
  makeSpell('slow-bolt', { cost: { mana: 20 }, castTime: 3 }),
];

let options: CreatureSpawnOptions | undefined;

function spawnOptions(): CreatureSpawnOptions {
  if (options === undefined) {
    const content = loadFixtureContent();
    options = {
      creatures: compileCreatures(content.all('creature'), content),
      factions: buildFactionTable(content.all('faction').map(factionSpecFromDef)),
    };
  }
  return options;
}

const SCRIPT: readonly (readonly [tick: number, who: 'sorcerer' | 'second', spell: string])[] = [
  [0, 'sorcerer', 'fire-wall'],
  [2, 'sorcerer', 'frost-pool'],
  [4, 'sorcerer', 'raise-guard'],
  [6, 'sorcerer', 'ward'],
  [8, 'second', 'slow-bolt'],
  [10, 'sorcerer', 'beam'],
];

/** The two casters, in the order they were spawned. */
export function castersOf(world: World<Input>): readonly [number, number] {
  const [sorcerer, second] = world.query(ManaComponent).ids();
  if (sorcerer === undefined || second === undefined) throw new Error('casters are missing');
  return [sorcerer, second];
}

/** The magic-sorcery replay scenario: scripted casts drive the world. */
export const magicSorceryScenario: ReplayScenario<Input> = {
  name: 'magic-sorcery',
  usesContent: true,
  command: z.unknown() as unknown as z.ZodType<Input>,
  create({ seed, hz }) {
    const world = installStimuli(registerWorldProperties(new World<Input>({ seed, hz })));
    world.register(...DAMAGE_COMPONENTS);
    registerCreatureComponents(world);
    installFactions(world);
    const byId = new Map(SPELLS.map((spell) => [spell.id, spell]));
    const pipeline = installSpells(world, { spells: (id) => byId.get(id) });
    installMana(world, pipeline);
    installCasting(world, pipeline);
    installSpellVolumes(world, pipeline);
    installSpellSummons(world, pipeline, { creatures: spawnOptions() });
    world.addSystem(stimulusSystem());
    for (const [x, who] of [
      [0, 'sorcerer'],
      [6, 'second'],
    ] as const) {
      const caster = world.spawn();
      giveCombatant(world, caster, { health: 100 });
      placeEntity(world, caster, { x, y: 0, z: 0 }, 0.5);
      giveMana(world, caster);
      for (const spell of SPELLS) learnSpell(world, caster, spell.id);
      if (who === 'sorcerer') joinFaction(world, spawnOptions().factions, caster, PLAYER_FACTION);
    }
    return world;
  },
  drive: ({ tick, world }) => {
    const [sorcerer, second] = castersOf(world);
    return SCRIPT.filter(([at]) => at === tick).map(([, who, spell]) => ({
      type: 'cast' as const,
      caster: who === 'sorcerer' ? sorcerer : second,
      spell,
      aim: { x: 3, y: 0, z: 0 },
    }));
  },
};
