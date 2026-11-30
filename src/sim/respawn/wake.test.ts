import { describe, expect, it, vi } from 'vitest';
import { DAMAGE_COMPONENTS, giveCombatant, HealthComponent } from '../combat/damage/components';
import { Died } from '../combat/damage/events';
import { giveStamina, StaminaComponent } from '../combat/stamina';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { giveMana, ManaComponent } from '../magic/mana';
import { CURRENT_LAMP_SCENE_FACT, CURRENT_LAMP_SPAWN_FACT } from '../rest/lamps';
import { restCompleted } from '../rest/rest';
import {
  installPlayerDeath,
  isPlayerDead,
  PlayerDeath,
  playerRespawned,
  type PlayerRespawned,
} from './death';
import { RespawnRules, type RespawnRule } from './rules';
import { FULL_WAKE, PLAYER_DEATHS_FACT, wakePlayer } from './wake';

const LAMP_LIT = 'world.mine.lamp-lit';
const RESCUES = 'horn.rescues';

const LAMP_RULE: RespawnRule = {
  id: 'mine-lamp',
  region: 'mine',
  priority: 1,
  conditions: { fact: LAMP_LIT, eq: true },
  destination: { scene: 'mine', spawn: 'player-start' },
  mode: 'wake-at-lamp',
  factsToSet: [],
  rescuerFact: RESCUES,
  wakeText: 'lamp-carried',
};
const RELOAD_RULE: RespawnRule = {
  id: 'mine-reload',
  region: 'mine',
  priority: 0,
  destination: { scene: 'mine', spawn: 'player-start' },
  mode: 'reload',
  factsToSet: [],
};

interface Setup {
  readonly world: World<never>;
  readonly player: EntityId;
  readonly creature: EntityId;
  readonly rules: RespawnRules;
  readonly respawned: PlayerRespawned[];
  /** Lights the mine's lamp and makes it the current lamp. */
  light(): void;
  /** Kills `target` and runs the death beat out. */
  kill(target: EntityId): void;
}

function setup(rules: readonly RespawnRule[] = [LAMP_RULE, RELOAD_RULE]): Setup {
  const world = new World<never>({ seed: 3 });
  world.register(...DAMAGE_COMPONENTS, StaminaComponent, ManaComponent);
  world.facts.declare(LAMP_LIT, { type: 'bool', default: false });
  world.facts.declare(RESCUES, { type: 'int', default: 0 });
  world.facts.declare(PLAYER_DEATHS_FACT, { type: 'int', default: 0 });
  world.facts.declare(CURRENT_LAMP_SCENE_FACT, { type: 'id' });
  world.facts.declare(CURRENT_LAMP_SPAWN_FACT, { type: 'id' });
  const player = world.spawn();
  giveCombatant(world, player, { health: 80 });
  giveStamina(world, player);
  giveMana(world, player);
  const creature = world.spawn();
  giveCombatant(world, creature, { health: 30 });
  let pending: EntityId | undefined;
  world.addSystem({
    name: 'test-damage',
    run: ({ world: w, tick }) => {
      if (pending === undefined) return;
      const health = w.get(pending, HealthComponent);
      if (health !== undefined) w.set(pending, HealthComponent, { ...health, current: 0 });
      w.events.emit(Died, { tick, target: pending, killer: null, source: null, tags: ['fire'] });
      pending = undefined;
    },
  });
  const table = new RespawnRules(rules);
  installPlayerDeath(world, { player, region: 'mine', rules: table, beatSeconds: 0 });
  const respawned: PlayerRespawned[] = [];
  world.events.on(playerRespawned, (event) => respawned.push(event));
  return {
    world,
    player,
    creature,
    rules: table,
    respawned,
    light: () => {
      world.facts.set(LAMP_LIT, true);
      world.facts.set(CURRENT_LAMP_SCENE_FACT, 'mine');
      world.facts.set(CURRENT_LAMP_SPAWN_FACT, 'winch-lamp');
    },
    kill: (target) => {
      pending = target;
      world.step();
      world.step();
      world.step();
    },
  };
}

/** Wakes the dead player by the rule its death resolved to, as the game does. */
function wake(s: Setup, restores = FULL_WAKE): void {
  const death = s.world.get(s.player, PlayerDeath);
  if (death === undefined) throw new Error('the player is not dead');
  const rule = death.rule === null ? undefined : s.rules.rule(death.rule);
  wakePlayer(s.world, {
    player: s.player,
    rule: death.rule,
    mode: death.mode,
    restores,
    rescuerFact: rule?.rescuerFact,
    text: rule?.wakeText,
  });
  s.world.step();
}

describe('waking after a death (mw-e42.5)', () => {
  it('AC-1: with a lit current lamp, a death in its region wakes at the lamp with health, stamina and mana per its rest table', () => {
    const s = setup();
    s.light();
    const stamina = s.world.get(s.player, StaminaComponent);
    const mana = s.world.get(s.player, ManaComponent);
    if (stamina === undefined || mana === undefined) throw new Error('the player has no pools');
    s.world.set(s.player, StaminaComponent, { ...stamina, current: 10 });
    s.world.set(s.player, ManaComponent, { ...mana, current: 0 });
    s.kill(s.player);
    const death = s.world.get(s.player, PlayerDeath);
    expect(death).toMatchObject({
      rule: 'mine-lamp',
      mode: 'wake-at-lamp',
      // The lamp, not the rule's own destination.
      destination: { scene: 'mine', spawn: 'winch-lamp' },
      handedOff: true,
    });
    expect(isPlayerDead(s.world, s.player)).toBe(true);

    wake(s, { health: 0.5, stamina: 0.25, mana: 1 });
    expect(isPlayerDead(s.world, s.player)).toBe(false);
    expect(s.world.get(s.player, HealthComponent)).toMatchObject({ max: 80, current: 40 });
    // Stamina and mana gain their share, as a full rest at the lamp gives it.
    expect(s.world.get(s.player, StaminaComponent)?.current).toBe(35);
    expect(s.world.get(s.player, ManaComponent)?.current).toBe(100);
  });

  it('AC-1: a wake with no rest table restores everything, and health never wakes below one point', () => {
    const s = setup();
    s.light();
    s.kill(s.player);
    wake(s, { health: 0, stamina: 0, mana: 0 });
    expect(s.world.get(s.player, HealthComponent)?.current).toBe(1);

    s.kill(s.player);
    const death = s.world.get(s.player, PlayerDeath);
    wakePlayer(s.world, { player: s.player, rule: death?.rule ?? null, mode: 'wake-at-lamp' });
    expect(s.world.get(s.player, HealthComponent)?.current).toBe(80);
    expect(() => {
      wakePlayer(s.world, {
        player: s.player,
        rule: null,
        mode: 'wake-at-lamp',
        restores: { health: 1.5, stamina: 1, mana: 1 },
      });
    }).toThrow(RangeError);
  });

  it('AC-3: with no lit lamp in the region the death falls back to reloading the last save', () => {
    const s = setup();
    s.kill(s.player);
    expect(s.world.get(s.player, PlayerDeath)).toMatchObject({
      rule: 'mine-reload',
      mode: 'reload',
      destination: RELOAD_RULE.destination,
    });

    // The region's lamp is lit but no lamp is the current one: still the reload.
    const lit = setup();
    lit.world.facts.set(LAMP_LIT, true);
    lit.kill(lit.player);
    expect(lit.world.get(lit.player, PlayerDeath)?.mode).toBe('reload');

    // A lamp lit somewhere else does not make this region's rule apply.
    const elsewhere = setup();
    elsewhere.world.facts.set(CURRENT_LAMP_SCENE_FACT, 'rest-room');
    elsewhere.world.facts.set(CURRENT_LAMP_SPAWN_FACT, 'rest-lamp');
    elsewhere.kill(elsewhere.player);
    expect(elsewhere.world.get(elsewhere.player, PlayerDeath)?.rule).toBe('mine-reload');

    // With no reload rule under it, the fallback is the same reload, with the content warning.
    const warn = vi.fn();
    expect(
      new RespawnRules([LAMP_RULE]).resolve({ region: 'mine', facts: s.world.facts }, warn).mode,
    ).toBe('reload');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('AC-4: a creature killed before the death is still dead after the wake, and no rest has passed', () => {
    const s = setup();
    s.light();
    const rests = vi.fn();
    s.world.events.on(restCompleted, rests);
    s.kill(s.creature);
    expect(s.world.get(s.creature, HealthComponent)?.current).toBe(0);
    const facts = s.world.facts.entries();
    s.kill(s.player);
    wake(s);
    expect(s.world.get(s.creature, HealthComponent)?.current).toBe(0);
    // Repopulation listens to rest.completed (a night's rest): a wake is not one.
    expect(rests).not.toHaveBeenCalled();
    // The only facts a wake writes are its two counters.
    const changed = s.world.facts
      .entries()
      .filter(([key, value]) => facts.find(([k]) => k === key)?.[1] !== value)
      .map(([key]) => key);
    expect(changed.sort()).toEqual([RESCUES, PLAYER_DEATHS_FACT].sort());
  });

  it('AC-7: a rule with a rescuer fact adds exactly one to it per wake, and the wake text key is the rule’s', () => {
    const s = setup();
    s.light();
    s.kill(s.player);
    wake(s);
    expect(s.world.facts.get(RESCUES)).toBe(1);
    expect(s.world.facts.get(PLAYER_DEATHS_FACT)).toBe(1);
    expect(s.respawned).toEqual([
      {
        tick: expect.any(Number) as number,
        player: s.player,
        mode: 'wake-at-lamp',
        rule: 'mine-lamp',
        slot: null,
        text: 'lamp-carried',
      },
    ]);
    s.kill(s.player);
    wake(s);
    expect(s.world.facts.get(RESCUES)).toBe(2);
    expect(s.respawned).toHaveLength(2);
  });

  it('a rule with no rescuer or text wakes the player and counts only the death; a higher rule with its own condition wins over the lamp', () => {
    const capture: RespawnRule = {
      id: 'mine-capture',
      region: 'mine',
      priority: 2,
      conditions: { fact: 'player.captured', eq: true },
      destination: { scene: 'camp', spawn: 'before-kettleback' },
      mode: 'wake-in-place',
      factsToSet: [],
    };
    const s = setup([LAMP_RULE, RELOAD_RULE, capture]);
    s.world.facts.declare('player.captured', { type: 'bool', default: false });
    s.light();
    s.world.facts.set('player.captured', true);
    s.kill(s.player);
    expect(s.world.get(s.player, PlayerDeath)).toMatchObject({
      rule: 'mine-capture',
      mode: 'wake-in-place',
      destination: capture.destination,
    });
    wake(s);
    expect(s.world.facts.get(RESCUES)).toBe(0);
    expect(s.world.facts.get(PLAYER_DEATHS_FACT)).toBe(1);
    expect(s.respawned[0]).not.toHaveProperty('text');
    expect(s.rules.rule('nobody')).toBeUndefined();
  });

  it('wakes a player the death wiring never saw (carried into a new area), and one with no pools', () => {
    const world = new World<never>({ seed: 1 });
    world.facts.declare(PLAYER_DEATHS_FACT, { type: 'int', default: 0 });
    const bare = world.spawn();
    wakePlayer(world, { player: bare, rule: null, mode: 'wake-in-place' });
    expect(world.facts.get(PLAYER_DEATHS_FACT)).toBe(1);
    world.register(...DAMAGE_COMPONENTS);
    const carried = world.spawn();
    giveCombatant(world, carried, { health: 50 });
    world.set(carried, HealthComponent, { max: 50, current: 0 });
    world.register(PlayerDeath);
    wakePlayer(world, { player: carried, rule: null, mode: 'wake-in-place' });
    expect(world.get(carried, HealthComponent)?.current).toBe(50);
  });
});
