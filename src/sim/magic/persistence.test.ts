// Magic persistence (mw-e06.18): the rows a save holds of mana, cooldowns, statuses, volumes and
// summons, and the casts a load calls off. Round trips through the game's save registry live in
// src/game/save/magic.test.ts; this file covers the rules on a bare world.
import { describe, expect, it } from 'vitest';
import { DAMAGE_COMPONENTS, giveCombatant } from '../combat/damage';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { registerWorldProperties } from '../properties/components';
import { placeEntity } from '../stimulus/placement';
import { installStimuli, stimulusSystem } from '../stimulus/stimulus';
import {
  cancelCastsOnLoad,
  CastCancelled,
  castStateOf,
  ChannelEnded,
  installCasting,
  type CancelCastCommand,
} from './casting';
import { learnSpell } from './components';
import { cooldownRemaining } from './cooldown';
import { giveMana, installMana, ManaComponent, manaOf } from './mana';
import { applyMagic, captureMagic, MAGIC_SAVE_COMPONENTS } from './persistence';
import { installSpells, type CastCommand } from './pipeline';
import { makeSpell } from './testing';

type Input = CastCommand | CancelCastCommand;

const wind = makeSpell('t-wind', { castTime: 1, cost: { mana: 20 } });
const beam = makeSpell('t-beam', {
  cost: { mana: 5 },
  cooldown: 4,
  channel: { interval: 0.25, manaPerSecond: 16, maxDuration: 2 },
});
const freeBeam = makeSpell('t-free-beam', {
  channel: { interval: 0.25, manaPerSecond: 0, maxDuration: 2 },
});
const SPELLS = [wind, beam, freeBeam];

function setup() {
  const world = installStimuli(registerWorldProperties(new World<Input>({ seed: 3 })));
  world.register(...DAMAGE_COMPONENTS);
  const byId = new Map(SPELLS.map((s) => [s.id, s]));
  const pipeline = installSpells(world, { spells: (id) => byId.get(id) });
  installMana(world, pipeline);
  installCasting(world, pipeline);
  world.addSystem(stimulusSystem());
  const caster = (x: number): EntityId => {
    const id = world.spawn();
    giveCombatant(world, id, { health: 100 });
    placeEntity(world, id, { x, y: 0, z: 0 }, 0.5);
    giveMana(world, id);
    for (const spell of SPELLS) learnSpell(world, id, spell.id);
    return id;
  };
  const cast = (who: EntityId, spell: string): void => {
    world.step([{ type: 'cast', caster: who, spell }]);
  };
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) world.step();
  };
  const ended: { reason: string }[] = [];
  const cancelled: { reason: string }[] = [];
  world.events.on(ChannelEnded, (e) => void ended.push(e));
  world.events.on(CastCancelled, (e) => void cancelled.push(e));
  return { world, caster, cast, steps, ended, cancelled };
}

describe('magic persistence rows (mw-e06.18)', () => {
  it('captures only components that are installed and have rows, in entity order', () => {
    const s = setup();
    const a = s.caster(0);
    const b = s.caster(4);
    const { components } = captureMagic(s.world);
    expect(Object.keys(components).sort()).toEqual([
      'magic.casts',
      'magic.cooldowns',
      'magic.mana',
      'magic.statuses',
    ]);
    expect(components['magic.mana']?.map(([entity]) => entity)).toEqual([a, b]);
    expect(MAGIC_SAVE_COMPONENTS.map((type) => type.name)).toContain('magic.summon');
    // an installed component nobody has a row of is left out
    expect(Object.keys(captureMagic(setup().world).components)).not.toContain('magic.mana');
    // a world with no magic at all saves nothing
    expect(captureMagic(new World<never>({ seed: 1 }))).toEqual({ components: {} });
  });

  it('applies rows into a world that lacks the component types, registering them', () => {
    const s = setup();
    s.caster(0);
    const data = captureMagic(s.world);
    const bare = new World<never>({ seed: 3 });
    const highest = Math.max(
      ...Object.values(data.components).flatMap((rows) => rows.map(([entity]) => entity)),
    );
    for (let i = 0; i < highest; i++) bare.spawn();
    expect(bare.isRegistered(ManaComponent)).toBe(false);
    applyMagic(bare, data);
    expect(bare.isRegistered(ManaComponent)).toBe(true);
    expect(captureMagic(bare)).toEqual(data);
  });

  it('rejects a component magic persistence does not save', () => {
    const w = new World<never>({ seed: 1 });
    expect(() => {
      applyMagic(w, { components: { 'magic.known': [[1, {}]] } });
    }).toThrow('"magic.known" is not a magic component');
  });
});

describe('casts called off on load (mw-e06.18)', () => {
  it('AC-2: a wind-up gives its held mana back in full and says it was cancelled by a load', () => {
    const s = setup();
    const who = s.caster(0);
    s.cast(who, 't-wind');
    expect(manaOf(s.world, who)?.reserved).toBe(20);
    expect(cancelCastsOnLoad(s.world)).toBe(1);
    s.steps(1); // events raised outside a step are heard on the next
    expect(castStateOf(s.world, who)).toBeUndefined();
    expect(manaOf(s.world, who)).toMatchObject({ current: 100, reserved: 0 });
    expect(s.cancelled).toEqual([expect.objectContaining({ reason: 'loaded' })]);
  });

  it('AC-2: a channel ends with its cooldown started and keeps the mana its ticks drained', () => {
    const s = setup();
    const who = s.caster(0);
    s.cast(who, 't-beam');
    s.steps(30);
    const drained = manaOf(s.world, who)?.current ?? 0;
    expect(drained).toBeLessThan(95);
    expect(cancelCastsOnLoad(s.world)).toBe(1);
    expect(castStateOf(s.world, who)).toBeUndefined();
    expect(manaOf(s.world, who)?.current).toBe(drained);
    expect(cooldownRemaining(s.world, who, 't-beam')).toBe(240);
    s.steps(1);
    expect(s.ended).toEqual([expect.objectContaining({ reason: 'loaded' })]);
  });

  it('a channel whose spell has no cooldown starts none', () => {
    const s = setup();
    const who = s.caster(0);
    s.cast(who, 't-free-beam');
    cancelCastsOnLoad(s.world);
    s.steps(1);
    expect(s.ended).toHaveLength(1);
    expect(cooldownRemaining(s.world, who, 't-free-beam')).toBe(0);
  });

  it('does nothing when nobody is casting or casting is not installed', () => {
    const s = setup();
    s.caster(0);
    expect(cancelCastsOnLoad(s.world)).toBe(0);
    expect(cancelCastsOnLoad(new World<never>({ seed: 1 }))).toBe(0);
  });
});
