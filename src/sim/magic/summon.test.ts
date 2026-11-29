// Summons (mw-e06.10): caps, material, duration and allegiance, with spells written as data here (no
// real spell id) and creatures from a grey-box table, on the real faction rules.
import type { CreatureTable, RuntimeCreature, SpellEntry } from '@content/index';
import { describe, expect, it } from 'vitest';
import { box } from '../character/greybox';
import { FakeCollisionWorld } from '../character/fake-collision-world';
import { CharacterController, spawnCharacter } from '../character/system';
import { HealthComponent } from '../combat/damage/components';
import { alliesByStance, sameFaction } from '../combat/hits/system';
import type { EntityId } from '../core/component';
import { registerCreatureComponents, spawnCreature } from '../creatures/spawn';
import type { CreatureSpawnOptions } from '../creatures/spawn';
import {
  FactionMemberComponent,
  factionOf,
  installFactions,
  joinFaction,
  relation,
} from '../factions/runtime';
import { buildFactionTable, PLAYER_FACTION, UNALIGNED_FACTION } from '../factions/table';
import { addProperties, hasProperty, readProperty } from '../properties/components';
import { placeEntity, placementOf, PlacementComponent } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';
import { learnSpell } from './components';
import { installSpellDisplace } from './displace';
import { SpellFizzled } from './events';
import { giveMana, installMana, manaOf } from './mana';
import {
  installSpellSummons,
  SummonComponent,
  SummonDismissed,
  SummonRefused,
  SummonSpawned,
  SUMMON_RING_RADIUS,
  type SummonDismissedInfo,
} from './summon';
import { makeSpell, spellWorld, stimulusOp } from './testing';

type Summon = Extract<SpellEntry['effects'][number], { op: 'summon' }>;
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function creature(id: string, overrides: Record<string, unknown> = {}): RuntimeCreature {
  const def = {
    id,
    stats: { health: 40, poise: 10, mass: 30, size: 'small' },
    attacks: [],
    resistances: {},
    poiseRegen: { delayTicks: 120, percentPerSecond: 25 },
    reactions: { knockbackImpulse: 300, knockdownImpulse: 900, launchSpeed: 2, replace: {} },
    disposition: {},
    behaviour: { profile: `${id}-profile`, tuning: {} },
    needs: {},
    ...overrides,
  } as unknown as RuntimeCreature['def'];
  return Object.freeze({
    id,
    def,
    senses: Object.freeze({ sight: { range: 10 } }) as unknown as RuntimeCreature['senses'],
    nav: Object.freeze({ mask: 1, radius: 0.4, height: 1 }) as unknown as RuntimeCreature['nav'],
    gaits: Object.freeze({ sneak: 1, walk: 1.5, run: 4 }),
  });
}

// The summoned skeleton's own definition is hostile to the player: its allegiance must override that.
const bones = creature('bones', { disposition: { towardPlayer: 'hostile' } });
const wolf = creature('wolf', {
  faction: { id: 'wolves' },
  disposition: { towardPlayer: 'hostile' },
});
const stray = creature('stray', { faction: { id: 'nowhere' } });
const table: CreatureTable = new Map([bones, wolf, stray].map((c) => [c.id, c]));
const factions = buildFactionTable([
  {
    id: UNALIGNED_FACTION,
    towardPlayer: 'hostile',
    towardMembers: 'neutral',
    towardOthers: 'neutral',
    relations: [],
  },
  {
    id: 'wolves',
    towardPlayer: 'hostile',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [],
  },
  {
    id: 'crows',
    towardPlayer: 'neutral',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [],
  },
]);
// `stray` names a faction missing from this table, so spawning it fails.
const spawnOptions: CreatureSpawnOptions = { creatures: table, factions };

/** A value that a test knows is there. */
function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}
const creatureRef = (id: string): Summon['creature'] =>
  ({ type: 'creature', id }) as unknown as Summon['creature'];
const op = (overrides: Partial<Summon> = {}): Summon => ({
  op: 'summon',
  creature: creatureRef('bones'),
  duration: 30,
  count: 1,
  maxActive: 2,
  onExpire: [],
  ...overrides,
});
const raise = (id: string, effect: Summon): SpellEntry =>
  makeSpell(id, {
    cost: { mana: 10 },
    delivery: { kind: 'summonPoint', range: 20, lineOfSight: false },
    effects: [effect],
  });

function scene(spells: readonly SpellEntry[], extra: { uncommittedCaster?: string } = {}) {
  const { world, pipeline, spawn } = spellWorld(spells);
  world.register(CharacterController);
  registerCreatureComponents(world);
  installFactions(world);
  installMana(world, pipeline);
  installSpellDisplace(world, pipeline, {
    collision: new FakeCollisionWorld([box(v(-50, -1, -50), v(50, 0, 50))]),
  });
  installSpellSummons(world, pipeline, { creatures: spawnOptions, ...extra });
  const fizzled: string[] = [];
  const refused: string[] = [];
  const spawned: EntityId[] = [];
  const dismissed: SummonDismissedInfo[] = [];
  world.events.on(SpellFizzled, (e) => fizzled.push(e.reason));
  world.events.on(SummonRefused, (e) => refused.push(e.reason));
  world.events.on(SummonSpawned, (e) => spawned.push(e.entity));
  world.events.on(SummonDismissed, (e) => dismissed.push(e));
  const caster = (faction: string | null = PLAYER_FACTION, spells: readonly string[] = []) => {
    const id = spawnCharacter(world, v(0, 0, 0));
    placeEntity(world, id, v(0, 0, 0), 0.35);
    giveMana(world, id);
    for (const s of spells) learnSpell(world, id, s);
    if (faction !== null) joinFaction(world, factions, id, faction);
    return id;
  };
  const cast = (who: EntityId, spell: string, aim: Vec3 = v(2, 0, 0), source?: 'free') => {
    const result = pipeline.cast(world, {
      caster: who,
      spell,
      aim,
      ...(source !== undefined && { source }),
    });
    world.step();
    return result;
  };
  const remains = (at: Vec3): EntityId => {
    const id = world.spawn();
    addProperties(world, id, { remains: true });
    placeEntity(world, id, at, 0.3);
    world.step();
    return id;
  };
  const live = (): EntityId[] => [...world.query(SummonComponent).ids()];
  const steps = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * world.clock.hz); i++) world.step();
  };
  return {
    world,
    pipeline,
    spawn,
    fizzled,
    refused,
    spawned,
    dismissed,
    caster,
    cast,
    remains,
    live,
    steps,
  };
}

describe('summon caps (mw-e06.10)', () => {
  it('AC-1: a third summon with maxActive 2 dismisses the oldest with its on-expire ops', () => {
    const heat = stimulusOp('heat', 600, 3);
    const s = scene([raise('r', op({ onExpire: [heat as never] }))]);
    const who = s.caster(PLAYER_FACTION, ['r']);
    const bystander = s.spawn(2);
    const [a, b] = [1, 2].map(() => {
      s.cast(who, 'r');
      return must(s.spawned[s.spawned.length - 1]);
    }) as [EntityId, EntityId];
    s.world.step();
    expect(s.live()).toEqual([a, b]);
    s.cast(who, 'r');
    const c = must(s.spawned[2]);
    expect(s.live()).toEqual([b, c]);
    expect(s.world.isAlive(a)).toBe(false);
    expect(s.dismissed.map((d) => [d.entity, d.reason])).toEqual([[a, 'replaced']]);
    // The on-expire heat went off where the oldest stood.
    s.world.step();
    expect(readProperty(s.world, bystander, 'temperature')).toBeGreaterThan(20);
  });

  it('AC-1: a count above maxActive keeps only the newest, and casters have separate caps', () => {
    const s = scene([raise('pack', op({ count: 3, maxActive: 2 }))]);
    const one = s.caster(PLAYER_FACTION, ['pack']);
    const two = s.caster(PLAYER_FACTION, ['pack']);
    s.cast(one, 'pack');
    s.world.step();
    expect(s.live()).toHaveLength(2);
    expect(s.dismissed).toHaveLength(1);
    s.cast(two, 'pack');
    s.world.step();
    // The second caster's pack does not touch the first caster's.
    expect(s.live()).toHaveLength(4);
  });
});

describe('summon material (mw-e06.10)', () => {
  const needy = raise('needy', op({ consumes: { property: 'remains', radius: 6, count: 1 } }));

  it('AC-2: with no remains in range the cast fizzles as no-material and spends no mana', () => {
    const s = scene([needy]);
    const who = s.caster(PLAYER_FACTION, ['needy']);
    const far = s.remains(v(30, 0, 0));
    const mana = manaOf(s.world, who)?.current;
    const result = s.cast(who, 'needy', v(2, 0, 0));
    expect(result).toMatchObject({ status: 'fizzled', reason: 'no-material' });
    expect(s.fizzled).toEqual(['no-material']);
    expect(manaOf(s.world, who)?.current).toBe(mana);
    expect(s.live()).toEqual([]);
    expect(s.world.isAlive(far)).toBe(true);
  });

  it('AC-2: a cast with no aim passes the gate and fizzles on its delivery; a free cast is refused by the op', () => {
    const s = scene([needy]);
    const who = s.caster(PLAYER_FACTION, ['needy']);
    const noAim = s.pipeline.cast(s.world, { caster: who, spell: 'needy' });
    expect(noAim).toMatchObject({ reason: 'no-target' });
    s.cast(who, 'needy', v(2, 0, 0), 'free');
    expect(s.refused).toEqual(['no-material']);
    expect(s.live()).toEqual([]);
  });

  it('AC-3: the nearest remains is consumed and the summon appears at its position', () => {
    const s = scene([needy]);
    const who = s.caster(PLAYER_FACTION, ['needy']);
    const near = s.remains(v(3, 0, 1));
    const other = s.remains(v(5, 0, 0));
    s.cast(who, 'needy', v(2, 0, 0));
    const [summon] = s.live();
    expect(s.world.isAlive(near)).toBe(false);
    expect(s.world.isAlive(other)).toBe(true);
    expect(placementOf(s.world, must(summon))).toMatchObject({ x: 3, y: 0, z: 1 });
    expect(hasProperty(s.world, other, 'remains')).toBe(true);
  });

  it('AC-3: count 2 needs two remains and puts each summon on one; the caster is never material', () => {
    const two = raise(
      'two',
      op({ count: 2, consumes: { property: 'remains', radius: 6, count: 2 } }),
    );
    const s = scene([two]);
    const who = s.caster(PLAYER_FACTION, ['two']);
    addProperties(s.world, who, { remains: true });
    s.remains(v(3, 0, 0));
    expect(s.cast(who, 'two')).toMatchObject({ reason: 'no-material' });
    s.remains(v(2, 0, 3));
    s.cast(who, 'two');
    const xs = s.live().map((e) => placementOf(s.world, e)?.x ?? 0);
    expect(xs.sort()).toEqual([2, 3]);
    expect(s.live()).toHaveLength(2);
  });

  it('without material several summons stand on a ring round the point', () => {
    const s = scene([raise('ring', op({ count: 2, maxActive: 4 }))]);
    const who = s.caster(PLAYER_FACTION, ['ring']);
    s.cast(who, 'ring', v(4, 0, 0));
    const xs = s.live().map((e) => placementOf(s.world, e)?.x ?? 0);
    expect(xs.map((x) => Math.round(x * 100) / 100).sort()).toEqual(
      [4 + SUMMON_RING_RADIUS, 4 - SUMMON_RING_RADIUS].sort(),
    );
  });

  it('an unknown creature or faction refuses the summon and consumes nothing', () => {
    const s = scene([
      raise(
        'ghost',
        op({
          creature: creatureRef('nobody'),
          consumes: { property: 'remains', radius: 6, count: 1 },
        }),
      ),
      raise('stray', op({ creature: creatureRef('stray') })),
    ]);
    const who = s.caster(PLAYER_FACTION, ['ghost']);
    const loner = s.caster(null, ['stray']);
    const rem = s.remains(v(3, 0, 0));
    s.cast(who, 'ghost');
    s.cast(loner, 'stray');
    expect(s.refused).toEqual(['unknown-creature', 'unknown-faction']);
    expect(s.world.isAlive(rem)).toBe(true);
  });
});

describe('summon edge cases (mw-e06.10)', () => {
  it('equally near remains are taken in entity order', () => {
    const s = scene([
      raise('needy', op({ consumes: { property: 'remains', radius: 6, count: 1 } })),
    ]);
    const who = s.caster(PLAYER_FACTION, ['needy']);
    const first = s.remains(v(3, 0, 0));
    const second = s.remains(v(1, 0, 0));
    s.cast(who, 'needy', v(2, 0, 0));
    expect(s.world.isAlive(first)).toBe(false);
    expect(s.world.isAlive(second)).toBe(true);
  });

  it('a cast inside a step dismisses the older of several summons made at once', () => {
    const s = scene([raise('pack', op({ count: 3, maxActive: 1 }))]);
    const who = s.caster(PLAYER_FACTION, ['pack']);
    s.world.addSystem({
      name: 'cast-in-step',
      run: () => {
        if (s.world.tick === 5)
          s.pipeline.cast(s.world, { caster: who, spell: 'pack', aim: v(2, 0, 0) });
      },
    });
    s.cast(who, 'pack');
    s.steps(0.2);
    expect(s.spawned).toHaveLength(6);
    expect(s.dismissed.filter((d) => d.reason === 'replaced')).toHaveLength(5);
    expect(s.live()).toEqual([s.spawned[5]]);
  });

  it('an op run outside a cast still summons, naming no spell', () => {
    const s = scene([raise('r', op())]);
    const who = s.caster();
    const stub = s.world.spawn();
    s.pipeline.ops.require('summon')(
      {
        world: s.world,
        caster: who,
        target: null,
        point: v(1, 0, 0),
        delivery: stub,
        damage: s.pipeline.damage,
      },
      op(),
    );
    s.world.step();
    const [summon] = s.live();
    expect(s.world.get(must(summon), SummonComponent)?.spell).toBe('');
  });
});

describe('summon duration (mw-e06.10)', () => {
  it('AC-4: after 30 s the summon is removed and its on-expire ops apply where it stood', () => {
    const s = scene([raise('r', op({ onExpire: [stimulusOp('heat', 900, 3) as never] }))]);
    const who = s.caster(PLAYER_FACTION, ['r']);
    const bystander = s.spawn(2);
    s.cast(who, 'r', v(2, 0, 0));
    const [summon] = s.live();
    s.steps(29);
    expect(s.world.isAlive(must(summon))).toBe(true);
    s.steps(2);
    expect(s.world.isAlive(must(summon))).toBe(false);
    expect(s.dismissed).toMatchObject([
      { entity: summon, reason: 'expired', at: { x: 2, y: 0, z: 0 } },
    ]);
    s.world.step();
    expect(readProperty(s.world, bystander, 'temperature')).toBeGreaterThan(20);
  });

  it('a summon that dies is released and its corpse stays; one with no placement still expires', () => {
    const s = scene([raise('r', op({ maxActive: 4, count: 2 }))]);
    const who = s.caster(PLAYER_FACTION, ['r']);
    s.cast(who, 'r');
    const [dying, placeless] = s.live() as [EntityId, EntityId];
    s.world.set(dying, HealthComponent, { max: 40, current: 0 });
    s.world.remove(placeless, PlacementComponent);
    s.world.step();
    s.world.step();
    expect(s.dismissed.find((d) => d.entity === dying)?.reason).toBe('died');
    expect(s.world.isAlive(dying)).toBe(true);
    expect(s.world.has(dying, SummonComponent)).toBe(false);
    s.steps(31);
    expect(s.dismissed.find((d) => d.entity === placeless)).toMatchObject({
      reason: 'expired',
      at: null,
    });
  });
});

describe('summon allegiance (mw-e06.10)', () => {
  it('AC-5: hostile creatures regard the summon as they regard its caster; its attacks spare the caster and allies', () => {
    const s = scene([raise('r', op())]);
    const who = s.caster(PLAYER_FACTION, ['r']);
    const friend = s.caster(PLAYER_FACTION);
    s.cast(who, 'r');
    const [summon] = s.live() as [EntityId];
    const w = s.world;
    const hunter = spawnCreature(w, spawnOptions, { creature: 'wolf', at: v(8, 0, 0) });
    const raw = spawnCreature(w, spawnOptions, { creature: 'bones', at: v(9, 0, 0) });
    if (!hunter.ok || !raw.ok) throw new Error('spawn');
    w.step();
    expect(factionOf(w, summon)).toBe(PLAYER_FACTION);
    expect(w.get(summon, FactionMemberComponent)?.toward).toEqual({});
    // Wolves are hostile to the player's faction, so to its summon; an ordinary skeleton is nothing to them.
    expect(relation(w, factions, hunter.entity, summon)).toBe('hostile');
    expect(relation(w, factions, hunter.entity, raw.entity)).toBe('neutral');
    // The summon is the caster's ally for the hit rules, not the wolf's.
    expect(sameFaction(w, summon, who)).toBe(true);
    expect(sameFaction(w, summon, friend)).toBe(true);
    expect(sameFaction(w, summon, hunter.entity)).toBe(false);
    expect(alliesByStance(factions)(w, summon, who)).toBe(false);
  });

  it('a creature caster passes its own faction on, and a caster in none leaves the summon its own', () => {
    const s = scene([raise('r', op())]);
    const crow = s.caster('crows', ['r']);
    const nobody = s.caster(null, ['r']);
    s.cast(crow, 'r');
    s.cast(nobody, 'r');
    const [a, b] = s.live() as [EntityId, EntityId];
    expect(factionOf(s.world, a)).toBe('crows');
    expect(factionOf(s.world, b)).toBe(UNALIGNED_FACTION);
  });
});

describe('summon leaves and living material (mw-e08.21)', () => {
  const leaving = op({ leaves: { property: 'remains' }, maxActive: 1, duration: 5 });
  const remainsAt = (s: ReturnType<typeof scene>, at: Vec3): EntityId[] =>
    [...s.world.query(PlacementComponent).ids()].filter(
      (e) =>
        hasProperty(s.world, e, 'remains') &&
        placementOf(s.world, e)?.x === at.x &&
        placementOf(s.world, e)?.z === at.z,
    );

  it('AC-4: an expired summon leaves an inert object with the property where it stood', () => {
    const s = scene([raise('r', leaving)]);
    const who = s.caster(PLAYER_FACTION, ['r']);
    s.cast(who, 'r', v(2, 0, 3));
    s.steps(6);
    expect(s.live()).toEqual([]);
    const [left] = remainsAt(s, v(2, 0, 3));
    expect(left).toBeDefined();
    expect(s.world.has(must(left), SummonComponent)).toBe(false);
  });

  it('a summon replaced past the cap leaves its object too, and one that dies leaves only its corpse', () => {
    const s = scene([raise('r', { ...leaving, duration: 60 })]);
    const who = s.caster(PLAYER_FACTION, ['r']);
    s.cast(who, 'r', v(1, 0, 0));
    s.cast(who, 'r', v(4, 0, 0));
    expect(s.dismissed.map((d) => d.reason)).toEqual(['replaced']);
    expect(remainsAt(s, v(1, 0, 0))).toHaveLength(1);
    const [dying] = s.live() as [EntityId];
    s.world.set(dying, HealthComponent, { max: 40, current: 0 });
    s.steps(3);
    expect(s.dismissed.at(-1)?.reason).toBe('died');
    expect(remainsAt(s, v(4, 0, 0))).toEqual([]);
  });

  it('AC-5: a living creature that carries the property is not material, a dead one is', () => {
    const needy = raise('needy', op({ consumes: { property: 'remains', radius: 6, count: 1 } }));
    const s = scene([needy]);
    const who = s.caster(PLAYER_FACTION, ['needy']);
    const wolfEntity = must(
      (
        spawnCreature(s.world, spawnOptions, {
          creature: 'wolf',
          at: v(3, 0, 0),
        }) as { entity?: EntityId }
      ).entity,
    );
    addProperties(s.world, wolfEntity, { remains: true });
    s.world.step();
    expect(s.cast(who, 'needy')).toMatchObject({ status: 'fizzled', reason: 'no-material' });
    expect(s.world.isAlive(wolfEntity)).toBe(true);
    s.world.set(wolfEntity, HealthComponent, { max: 40, current: 0 });
    s.world.step();
    s.cast(who, 'needy');
    expect(s.world.isAlive(wolfEntity)).toBe(false);
    expect(s.live()).toHaveLength(1);
  });

  it('a caster with no faction summons for `uncommittedCaster` when the game names one', () => {
    const s = scene([raise('r', op())], { uncommittedCaster: PLAYER_FACTION });
    const loner = s.caster(null, ['r']);
    s.cast(loner, 'r');
    const [summon] = s.live() as [EntityId];
    expect(factionOf(s.world, summon)).toBe(PLAYER_FACTION);
  });
});
