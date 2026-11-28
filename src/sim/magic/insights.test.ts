import { describe, expect, it } from 'vitest';
import type { InsightRuleEntry } from '@content/index';
import { giveCombatant } from '../combat/damage';
import type { EntityId } from '../core/component';
import { addProperties, setProperty } from '../properties/index';
import { placeEntity } from '../stimulus/placement';
import { applyStimulus } from '../stimulus/stimulus';
import {
  hasInsight,
  InsightDiscovered,
  type InsightDiscoveredInfo,
  insightsOf,
  installInsights,
} from './insights';
import { spellWorld } from './testing';

type Trigger = InsightRuleEntry['trigger'];

const rule = (id: string, trigger: Partial<Trigger> = {}): InsightRuleEntry => ({
  id,
  title: `Title of ${id}`,
  text: `Note on ${id}`,
  trigger: {
    stimulus: 'cold',
    target: [],
    withinSeconds: 2,
    ...trigger,
  },
  grants: { kind: 'variant', id: `${id}-variant` },
});

const FREEZE = rule('rime-brittle', {
  stimulus: 'cold',
  target: [
    { property: 'wetness', atLeast: 0.5 },
    { property: 'flammable', is: true },
  ],
  change: { property: 'frozen', to: true },
});
const ARC = rule('puddle-arc', {
  stimulus: 'charge',
  target: [{ property: 'wetness', atLeast: 0.5 }],
});

/** A world with a player, a trap (a non-player combatant) and soaked crates to experiment on. */
function lab(rules: readonly InsightRuleEntry[]) {
  const { world, spawn } = spellWorld([]);
  const player = spawn(0);
  giveCombatant(world, player, { health: 100, player: true });
  const trap = spawn(5);
  const crate = (x: number, wetness = 0.8): EntityId => {
    const entity = world.spawn();
    addProperties(world, entity, {
      temperature: 20,
      wetness,
      flammable: true,
      charge: 0,
      frozen: false,
    });
    placeEntity(world, entity, { x, y: 0, z: 0 }, 0.5);
    return entity;
  };
  installInsights(world, rules);
  const found: InsightDiscoveredInfo[] = [];
  world.events.on(InsightDiscovered, (e) => found.push(e));
  const hit = (target: EntityId, element: 'cold' | 'charge', source: EntityId | null) =>
    applyStimulus(world, { shape: { kind: 'contact', target }, element, intensity: 30, source });
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) world.step();
  };
  /** What the freeze rule does a few ticks after a chill: no source on the write. */
  const freeze = (target: EntityId) => setProperty(world, target, 'frozen', true);
  return { world, player, trap, crate, found, hit, steps, freeze };
}

describe('experiment insights (mw-e07.7)', () => {
  it('AC-1: the player freezing a soaked flammable thing discovers the insight, once, with its reward', () => {
    const { world, player, crate, found, hit, steps, freeze } = lab([FREEZE]);
    const wood = crate(1);
    hit(wood, 'cold', player);
    steps(1);
    expect(found).toEqual([]); // reached, but not frozen yet
    steps(1);
    freeze(wood);
    steps(1);
    expect(found).toEqual([
      {
        tick: expect.any(Number) as number,
        actor: player,
        insight: 'rime-brittle',
        title: 'Title of rime-brittle',
        text: 'Note on rime-brittle',
        grantKind: 'variant',
        grantId: 'rime-brittle-variant',
        entity: wood,
      },
    ]);
    expect(hasInsight(world, player, 'rime-brittle')).toBe(true);
    expect(insightsOf(world, player)).toEqual(['rime-brittle']);
  });

  it('AC-1: a rule with no change fires when a player stimulus reaches a matching thing', () => {
    const { world, player, crate, found, hit, steps } = lab([ARC]);
    hit(crate(1), 'charge', player);
    steps(2);
    expect(found.map((f) => f.insight)).toEqual(['puddle-arc']);
    expect(hasInsight(world, player, 'puddle-arc')).toBe(true);
  });

  it('AC-1: the target conditions must hold (a dry crate teaches nothing)', () => {
    const { world, player, crate, found, hit, steps } = lab([ARC]);
    hit(crate(1, 0.1), 'charge', player);
    steps(2);
    expect(found).toEqual([]);
    expect(insightsOf(world, player)).toEqual([]);
  });

  it('AC-1: a change that comes long after the stimulus is not its result', () => {
    const { player, crate, found, hit, steps, freeze } = lab([FREEZE]);
    const wood = crate(1);
    hit(wood, 'cold', player);
    steps(200); // far beyond the rule's 2 s
    freeze(wood);
    steps(2);
    expect(found).toEqual([]);
  });

  it('AC-1: a change with the wrong element behind it teaches nothing', () => {
    const { player, crate, found, hit, steps, freeze } = lab([FREEZE]);
    const wood = crate(1);
    hit(wood, 'charge', player);
    steps(1);
    freeze(wood);
    steps(2);
    expect(found).toEqual([]);
  });

  it('AC-2: the same freeze caused by a non-player source (a frost trap) teaches nothing', () => {
    const { world, player, trap, crate, found, hit, steps, freeze } = lab([FREEZE, ARC]);
    const wood = crate(1);
    hit(wood, 'cold', trap);
    hit(crate(2), 'charge', trap);
    hit(crate(3), 'charge', null);
    steps(1);
    freeze(wood);
    steps(3);
    expect(found).toEqual([]);
    expect(insightsOf(world, player)).toEqual([]);
    expect(insightsOf(world, trap)).toEqual([]);
  });

  it('AC-3: a discovered insight is not granted again when its trigger recurs', () => {
    const { world, player, crate, found, hit, steps } = lab([ARC]);
    hit(crate(1), 'charge', player);
    steps(2);
    hit(crate(2), 'charge', player);
    steps(2);
    expect(found).toHaveLength(1);
    expect(insightsOf(world, player)).toEqual(['puddle-arc']);
  });

  it('AC-3: two insights in one tick are both recorded, once each', () => {
    const { world, player, crate, found, hit, steps } = lab([
      ARC,
      rule('also-arc', { stimulus: 'charge', target: [{ property: 'wetness', atMost: 1 }] }),
    ]);
    const wood = crate(1);
    hit(wood, 'charge', player);
    hit(wood, 'charge', player);
    steps(2);
    expect(found.map((f) => f.insight)).toEqual(['puddle-arc', 'also-arc']);
    expect(insightsOf(world, player)).toEqual(['puddle-arc', 'also-arc']);
  });

  it('keeps finding new insights after the first', () => {
    const { world, player, crate, found, hit, steps } = lab([
      ARC,
      rule('wet-and-cold', { stimulus: 'cold', target: [{ property: 'wetness', atLeast: 0.5 }] }),
    ]);
    hit(crate(1), 'charge', player);
    steps(2);
    hit(crate(2), 'cold', player);
    steps(2);
    expect(found.map((f) => f.insight)).toEqual(['puddle-arc', 'wet-and-cold']);
    expect(insightsOf(world, player)).toEqual(['puddle-arc', 'wet-and-cold']);
    expect(insightsOf(world, crate(3))).toEqual([]); // others have found nothing
  });

  it('AC-1: a rule watches only its own property change and value', () => {
    const { world, player, crate, found, hit, steps, freeze } = lab([
      rule('fire-rule', { change: { property: 'burning', to: true } }),
      rule('thaw-rule', { change: { property: 'frozen', to: false } }),
    ]);
    const wood = crate(1);
    hit(wood, 'cold', player);
    steps(1);
    freeze(wood); // frozen -> true: neither rule asks for it
    steps(2);
    expect(found).toEqual([]);
    expect(insightsOf(world, player)).toEqual([]);
  });

  it('conditions read exact values and numeric ranges; a number never equals a string', () => {
    const { world, player, crate, found, hit, steps } = lab([
      rule('is-material', {
        stimulus: 'charge',
        target: [{ property: 'material', is: 'oil' }],
      }),
      rule('hot-range', {
        stimulus: 'charge',
        target: [{ property: 'temperature', atLeast: 10, atMost: 30 }],
      }),
      rule('flag-vs-number', {
        stimulus: 'charge',
        target: [{ property: 'flammable', atLeast: 0 }],
      }),
    ]);
    hit(crate(1), 'charge', player);
    steps(2);
    expect(insightsOf(world, player)).toEqual(['hot-range']); // not oil; a flag has no range
    expect(found).toHaveLength(1);
  });

  it('no rules: installing is a no-op and nothing is recorded', () => {
    const { world, player, crate, hit, steps } = lab([]);
    hit(crate(1), 'charge', player);
    steps(2);
    expect(insightsOf(world, player)).toEqual([]);
  });
});
