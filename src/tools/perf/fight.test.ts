import { describe, expect, it } from 'vitest';
import {
  KnownSpellsComponent,
  ManaComponent,
  manaOf,
  registerSceneComponents,
  UndyingComponent,
  World,
  type EntityId,
  type Vec3,
} from '@sim/index';
import {
  AIM_TAG,
  DEFAULT_FIGHT_TUNING,
  FIGHT_MANA,
  FightScript,
  prepareFight,
  sceneFight,
} from './fight';

const caster = 5 as EntityId;
const from: Vec3 = { x: 0, y: 0, z: -7 };
const aim = (x: number, z: number) => ({ position: { x, y: 0, z }, tags: [AIM_TAG] });

describe('perf-combat scripted fight (mw-e32.13)', () => {
  it('only the perf-combat scene with aim markers gets a fight', () => {
    expect(sceneFight('testbed', caster, from, [aim(0, 0)], 60)).toBeUndefined();
    expect(sceneFight('perf-combat', caster, from, [], 60)).toBeUndefined();
    expect(
      sceneFight('perf-combat', caster, from, [{ position: from, tags: ['torch'] }], 60),
    ).toBeUndefined();
    expect(sceneFight('perf-combat', caster, from, [aim(0, 0)], 60)).toBeInstanceOf(FightScript);
  });

  it('casts Ember at the markers round-robin and Thunderclap on its own period, by tick alone', () => {
    const fight = new FightScript(
      caster,
      from,
      [
        { x: -4, y: 0, z: 5 },
        { x: 4, y: 0, z: 5 },
      ],
      60,
      DEFAULT_FIGHT_TUNING,
    );
    expect(fight.commandsFor(0)).toEqual([]);
    expect(fight.commandsFor(7)).toEqual([]);
    // Ember every 75 ticks, aimed from the player to the marker.
    expect(fight.commandsFor(75)).toEqual([
      { type: 'cast', caster, spell: 'ember', aim: { x: 4, y: 0.4, z: 12 } },
    ]);
    expect(fight.commandsFor(150)).toEqual([
      { type: 'cast', caster, spell: 'ember', aim: { x: -4, y: 0.4, z: 12 } },
    ]);
    // Thunderclap every 750 ticks (12.5 s, past its 10 s cooldown), the first at 360 (6 s).
    expect(fight.commandsFor(360)).toEqual([{ type: 'cast', caster, spell: 'thunderclap' }]);
    expect(fight.commandsFor(720)).toEqual([]);
    expect(fight.commandsFor(359)).toEqual([]);
    expect(fight.commandsFor(1110)).toEqual([{ type: 'cast', caster, spell: 'thunderclap' }]);
    expect(fight.commandsFor(75)).toEqual(fight.commandsFor(75));
  });

  it('a period shorter than a tick still casts at most once a tick', () => {
    const fight = new FightScript(caster, from, [{ x: 0, y: 0, z: 0 }], 60, {
      emberEveryS: 0.001,
      thunderclapEveryS: 0.001,
      thunderclapFirstS: 0,
    });
    expect(fight.commandsFor(3).map((c) => c.spell)).toEqual(['thunderclap', 'ember']);
  });

  it('prepares the player: a deep mana pool, both spells known, and undying', () => {
    const world = registerSceneComponents(new World<never>({ seed: 1, hz: 60 }));
    // Components the game's wiring registers (src/main.ts: the spell pipeline, the sandbox rules).
    world.register(ManaComponent, KnownSpellsComponent, UndyingComponent);
    const player = world.spawn();
    prepareFight(world, player);
    world.step();
    expect(manaOf(world, player)?.profile.max).toBe(FIGHT_MANA);
    expect(world.get(player, KnownSpellsComponent)?.spells).toEqual(['ember', 'thunderclap']);
    expect(world.has(player, UndyingComponent)).toBe(true);
  });
});
