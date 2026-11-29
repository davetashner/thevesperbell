import { describe, expect, it } from 'vitest';
import type { MiscastTableEntry, SpellEntry } from '@content/index';
import { giveCombatant, HealthComponent, healthOf, PoiseBroken } from '../combat/damage';
import { noiseEmitted, type NoiseEvent } from '../noise/events';
import { placeEntity } from '../stimulus/placement';
import { Rng } from '../rng';
import { installCasting } from './casting';
import { learnSpell, spellStatusesOf } from './components';
import { giveMana, installMana, MiscastRequested, type MiscastRequestedInfo } from './mana';
import {
  applyMiscast,
  drawMiscastOutcome,
  installMiscasts,
  MiscastOccurred,
  miscastBandOf,
  type MiscastOutcome,
  miscastMagnitude,
  outcomesInBand,
  type MiscastOccurredInfo,
} from './miscast';
import { damageOp, makeSpell, spellWorld, statusOp, stimulusOp } from './testing';

type Effect = SpellEntry['effects'][number];

const outcome = (
  id: string,
  weight: number,
  bands: MiscastOutcome['bands'],
  effects: readonly Effect[] = [],
): MiscastOutcome => ({
  id,
  weight,
  bands,
  effects,
  vfxCue: `vfx-miscast-${id}`,
  sfxCue: `sfx-miscast-${id}`,
  notes: 'test',
});
const noiseOp = (loudness: number): Effect => ({ op: 'noise', phase: 'release', loudness });

const table = (...outcomes: MiscastOutcome[]): MiscastTableEntry => ({
  id: 'miscast-arcane',
  school: 'arcane',
  notes: 'test',
  outcomes,
});

const surge = makeSpell('t-surge', {
  cost: { mana: 20 },
  flags: { tooUseful: false, castWhileMoving: false, allowOvercast: true },
});

const windy = makeSpell('t-windy', { castTime: 1, cost: { mana: 20 } });
const frost = makeSpell('t-frost', { school: 'frost' });

function setup(t: MiscastTableEntry | undefined, seed = 3) {
  const s = spellWorld([surge, windy, frost], seed);
  installMana(s.world, s.pipeline);
  installMiscasts(s.world, s.pipeline, t === undefined ? [] : [t]);
  const events: MiscastOccurredInfo[] = [];
  s.world.events.on(MiscastOccurred, (e) => events.push(e));
  const caster = s.spawn();
  const request = (severity: number, cause?: 'interrupted', spell = 't-surge') => {
    s.world.events.emit(MiscastRequested, {
      tick: s.world.tick,
      caster,
      spell,
      deficit: severity * 20,
      severity,
      ...(cause === undefined ? {} : { cause }),
    } satisfies MiscastRequestedInfo);
    s.world.step(); // the bus delivers at the next phase boundary
  };
  return { ...s, caster, events, request };
}

describe('miscast severity bands and the draw (mw-e06.13)', () => {
  it('AC-1: a severity falls in the low band below 1/3, mid below 2/3, high from there', () => {
    expect([0, 0.1, 0.33].map(miscastBandOf)).toEqual(['low', 'low', 'low']);
    expect([1 / 3, 0.5, 0.66].map(miscastBandOf)).toEqual(['mid', 'mid', 'mid']);
    expect([2 / 3, 0.9, 1].map(miscastBandOf)).toEqual(['high', 'high', 'high']);
  });

  const low = outcome('low-only', 1, ['low']);
  const mid = outcome('mid-only', 1, ['mid']);
  const high = outcome('high-only', 1, ['high']);
  const t = table(low, mid, high, outcome('zero', 0, ['low', 'mid', 'high']));

  it('AC-1: severity 0.1 draws only from the low band, the same every run for a seed', () => {
    expect(outcomesInBand(t, 0.1).map((o) => o.id)).toEqual(['low-only', 'zero']);
    const draw = (seed: number) =>
      Array.from({ length: 20 }, () => drawMiscastOutcome(t, 0.1, Rng.create(seed)).id);
    expect(new Set(draw(7))).toEqual(new Set(['low-only']));
    const a = setup(t, 11);
    const b = setup(t, 11);
    a.request(0.1);
    b.request(0.1);
    expect(a.events.map((e) => e.outcome)).toEqual(['low-only']);
    expect(a.events[0]).toEqual(b.events[0]);
  });

  it('AC-1: band edges are 1/3 and 2/3, and a weighted band is drawn by weight', () => {
    expect(outcomesInBand(t, 0.4).map((o) => o.id)).toEqual(['mid-only', 'zero']);
    expect(outcomesInBand(t, 0.9).map((o) => o.id)).toEqual(['high-only', 'zero']);
    const weighted = table(outcome('rare', 1, ['low']), outcome('common', 9, ['low']));
    const rng = Rng.create(5);
    const counts = { rare: 0, common: 0 };
    for (let i = 0; i < 400; i++) counts[drawMiscastOutcome(weighted, 0, rng).id as 'rare']++;
    expect(counts.common).toBeGreaterThan(counts.rare * 4);
    expect(counts.rare).toBeGreaterThan(0);
  });

  it('AC-1: two worlds with one seed draw one sequence; another seed may differ', () => {
    const wide = table(
      outcome('a', 1, ['high']),
      outcome('b', 1, ['high']),
      outcome('c', 1, ['high']),
    );
    const run = (seed: number) => {
      const s = setup(wide, seed);
      for (let i = 0; i < 12; i++) s.request(1);
      return s.events.map((e) => e.outcome).join('');
    };
    expect(run(21)).toBe(run(21));
    expect(run(21)).not.toBe(run(22));
  });

  it('scales amounts from half at severity 0 to full at severity 1', () => {
    expect(miscastMagnitude(0)).toBe(0.5);
    expect(miscastMagnitude(1)).toBe(1);
  });
});

describe('miscast self-damage is capped (mw-e06.13)', () => {
  const big = outcome('big', 1, ['high'], [damageOp({ fire: 500, shock: 500 })]);

  it('AC-2: a huge damage op takes at most 25% of max health from a caster at full HP', () => {
    const s = setup(table(big));
    s.request(1);
    const health = healthOf(s.world, s.caster);
    expect(100 - (health?.current ?? 0)).toBeLessThanOrEqual(25);
    expect(s.events[0]?.damage).toBeLessThanOrEqual(25);
    expect(s.events[0]?.damage).toBeGreaterThan(20);
  });

  it('AC-2: the cap allows for the caster being vulnerable to the damage type', () => {
    const s = setup(table(big));
    const victim = s.world.spawn();
    giveCombatant(s.world, victim, { health: 100, resistances: { fire: 3, shock: 0.5 } });
    placeEntity(s.world, victim, { x: 0, y: 0, z: 0 }, 0.5);
    applyMiscast(s.world, s.pipeline, victim, big, 1);
    expect(100 - (healthOf(s.world, victim)?.current ?? 0)).toBeLessThanOrEqual(25);
  });

  it('AC-2: a wounded caster is never killed: it keeps at least 1 health', () => {
    const s = setup(table(big));
    s.world.set(s.caster, HealthComponent, { max: 100, current: 10 });
    s.request(1);
    expect(healthOf(s.world, s.caster)?.current).toBeGreaterThanOrEqual(1);
    s.world.set(s.caster, HealthComponent, { max: 100, current: 1 });
    s.request(1);
    expect(healthOf(s.world, s.caster)?.current).toBe(1);
  });

  it('a caster with no health takes no damage and the miscast still resolves', () => {
    const s = setup(table(big));
    const ghost = s.world.spawn();
    placeEntity(s.world, ghost, { x: 0, y: 0, z: 0 }, 0.5);
    expect(applyMiscast(s.world, s.pipeline, ghost, big, 1)).toEqual({ damage: 0, applied: 0 });
  });

  it('a second damage op in one outcome shares the budget', () => {
    const twice = outcome('twice', 1, ['high'], [damageOp({ fire: 20 }), damageOp({ fire: 20 })]);
    const s = setup(table(twice));
    s.request(1);
    expect(s.events[0]?.damage).toBeLessThanOrEqual(25);
    expect(s.events[0]?.applied).toBeGreaterThanOrEqual(1);
  });
});

describe('miscast effects reach the world (mw-e06.13)', () => {
  const heat = outcome('heat', 1, ['mid'], [stimulusOp('heat', 100, 2), statusOp('slowed', 3)]);

  it('AC-5: a loud outcome emits a noise event of the configured loudness at the caster', () => {
    const s = setup(table(outcome('loud', 1, ['mid'], [noiseOp(85)])));
    const heard: NoiseEvent[] = [];
    s.world.events.on(noiseEmitted, (e) => heard.push(e));
    placeEntity(s.world, s.caster, { x: 4, y: 0, z: -2 }, 0.5);
    s.request(0.5);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({
      loudness: 85,
      position: { x: 4, y: 0, z: -2 },
      source: s.caster,
      kind: 'spell',
    });
    expect(heard[0]?.tags).toContain('miscast');
    expect(s.events[0]).toMatchObject({ outcome: 'loud', applied: 1 });
  });

  it('applies stimulus and status ops to the caster and reports the cues', () => {
    const s = setup(table(heat));
    s.request(0.5);
    expect(spellStatusesOf(s.world, s.caster).map((e) => e.status)).toEqual(['slowed']);
    expect(s.events[0]).toMatchObject({
      spell: 't-surge',
      school: 'arcane',
      table: 'miscast-arcane',
      outcome: 'heat',
      band: 'mid',
      severity: 0.5,
      cause: 'overcast',
      vfxCue: 'vfx-miscast-heat',
      sfxCue: 'sfx-miscast-heat',
    });
    expect(s.events[0]?.applied).toBeGreaterThanOrEqual(1);
  });

  it('a caster with no placement takes no positional effects but the miscast is still announced', () => {
    const s = setup(table(heat));
    const nowhere = s.world.spawn();
    expect(applyMiscast(s.world, s.pipeline, nowhere, heat, 0.5)).toEqual({
      damage: 0,
      applied: 0,
    });
  });

  it('does nothing for a school with no table, an unknown spell or a dead caster', () => {
    const s = setup(table(heat));
    s.request(0.5, undefined, 't-frost');
    s.request(0.5, undefined, 'no-such-spell');
    s.world.destroy(s.caster);
    s.world.step();
    s.request(0.5);
    expect(s.events).toEqual([]);
    expect(setup(undefined).events).toEqual([]);
  });
});

describe('miscasts follow real botched casts (mw-e06.13)', () => {
  const t = table(outcome('only', 1, ['low', 'mid', 'high'], [noiseOp(50)]));
  const profile = { max: 100, regenPerSecond: 0, regenDelayTicks: 90, interruptRefund: 0.5 };

  it('an over-cast resolves an outcome in the tick the cast pays, severity = deficit / cost', () => {
    const s = setup(t);
    giveMana(s.world, s.caster, { ...profile, max: 5 });
    learnSpell(s.world, s.caster, 't-surge');
    s.world.step([{ type: 'cast', caster: s.caster, spell: 't-surge' }]);
    expect(s.events).toHaveLength(1);
    expect(s.events[0]).toMatchObject({ cause: 'overcast', severity: 0.75, band: 'high' });
  });

  it('a wind-up interrupted in its last 20% resolves one; an early interruption does not', () => {
    const s = setup(t);
    installCasting(s.world, s.pipeline);
    giveMana(s.world, s.caster, profile);
    learnSpell(s.world, s.caster, 't-windy');
    const hit = (): void => {
      s.world.events.emit(PoiseBroken, {
        tick: s.world.tick,
        target: s.caster,
        instigator: null,
        source: null,
      });
      s.world.step();
    };
    const stepTo = (n: number): void => {
      while (s.world.tick < n) s.world.step();
    };
    s.world.step([{ type: 'cast', caster: s.caster, spell: 't-windy' }]);
    stepTo(10);
    hit();
    expect(s.events).toEqual([]);
    s.world.step([{ type: 'cast', caster: s.caster, spell: 't-windy' }]);
    stepTo(s.world.tick + 52);
    hit();
    expect(s.events).toHaveLength(1);
    expect(s.events[0]).toMatchObject({ cause: 'interrupted', band: 'high' });
    expect(s.events[0]?.severity).toBeGreaterThan(0.8);
  });
});
