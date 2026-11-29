// Animate Bones (mw-e08.21) against real content, in the game's own wiring (createGameWorld with
// magic, plus the summon op the way src/main.ts installs it): remains within 6 m become a Forgotten
// skeleton that fights for the caster for 45 s and crumbles back into remains. The spell is data over
// the generic `summon` op; nothing in src/sim names it. Necromancy is forbidden, so a lawful witness
// who sees the cast reacts through the contraband watch (mw-e07.6).
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent, type ItemDef } from '@content/index';
import { markExercised } from '@content/testing';
import {
  addProperties,
  ContrabandWitnessed,
  CreatureComponent,
  factionOf,
  isHostileTo,
  giveMana,
  hasProperty,
  joinFaction,
  learnSpell,
  manaOf,
  placeEntity,
  placementOf,
  SpellCast,
  SpellFizzled,
  SummonComponent,
  SummonDismissed,
  SummonSpawned,
  entitySource,
  perceived,
  installSpellSummons,
  PLAYER_FACTION,
  type EntityId,
  type Vec3,
  type World,
} from '@sim/index';
import { startContraband } from '@game/items/contraband';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const content = loadGameContent();
const spell = content.get('spell', 'animate-bones');
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function room() {
  const game = createGameWorld<unknown>(RAPIER, {
    seed: 1,
    hz: 60,
    scene: 'chandelier-room',
    magic: true,
  });
  const sim = game.world as unknown as World<never>;
  const { player, magic } = game;
  if (magic === undefined) throw new Error('magic is installed');
  // As installGameMagic installs it when it has creatures: the player is in no faction.
  installSpellSummons(sim, magic.pipeline, {
    creatures: game.creatures.spawn,
    uncommittedCaster: PLAYER_FACTION,
  });
  const pool = manaOf(sim, player);
  if (pool === undefined) throw new Error('the player has a mana pool');
  giveMana(sim, player, { ...pool.profile, max: 100 });
  learnSpell(sim, player, 'animate-bones');
  const casts: string[] = [];
  const fizzles: string[] = [];
  const spawned: EntityId[] = [];
  const dismissed: { entity: EntityId; reason: string; at: Vec3 | null }[] = [];
  sim.events.on(SpellCast, (e) => casts.push(e.spell));
  sim.events.on(SpellFizzled, (e) => fizzles.push(e.reason));
  sim.events.on(SummonSpawned, (e) => spawned.push(e.entity));
  sim.events.on(SummonDismissed, (e) =>
    dismissed.push({ entity: e.entity, reason: e.reason, at: e.at }),
  );
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) sim.step();
  };
  const at = (e: EntityId): Vec3 => {
    const p = placementOf(sim, e);
    if (p === undefined) throw new Error('no placement');
    return p;
  };
  /** Inert remains, `from` the caster's feet. */
  const remains = (dx: number, dz: number): EntityId => {
    const feet = at(player);
    const e = sim.spawn();
    addProperties(sim, e, { remains: true });
    placeEntity(sim, e, v(feet.x + dx, feet.y, feet.z + dz), 0.3);
    steps(1);
    return e;
  };
  /** Casts for free (a scroll's way), so each test is about the effects; the aim is at the caster's feet. */
  const cast = (source?: 'free') => {
    const feet = at(player);
    const result = magic.pipeline.cast(sim, {
      caster: player,
      spell: 'animate-bones',
      aim: v(feet.x, feet.y, feet.z),
      ...(source !== undefined && { source }),
    });
    steps(1);
    return result;
  };
  const servants = (): EntityId[] => [...sim.query(SummonComponent).ids()];
  steps(10);
  return {
    game,
    sim,
    player,
    magic,
    casts,
    fizzles,
    spawned,
    dismissed,
    steps,
    at,
    remains,
    cast,
    servants,
  };
}

describe('Animate Bones: the spell file (mw-e08.21)', () => {
  it('AC-1: it validates and loads with a school, a forbidden book item and its cues, and casts in the headless sim', ({
    task,
  }) => {
    markExercised(task, 'spell', 'animate-bones');
    markExercised(task, 'item', 'animate-bones');
    markExercised(task, 'creature', 'forgotten-skeleton-servant');
    expect(spell).toMatchObject({
      id: 'animate-bones',
      school: 'necromancy',
      bookId: 'animate-bones',
      vfxCue: 'vfx-spell-animate-bones-assemble',
      sfxCue: 'sfx-spell-animate-bones-assemble',
      cost: { mana: 35 },
      castTime: 1.2,
      cooldown: 15,
      flags: { tooUseful: false },
    });
    expect(spell.effects[0]).toMatchObject({
      op: 'summon',
      duration: 45,
      maxActive: 2,
      consumes: { property: 'remains', radius: 6, count: 1 },
      leaves: { property: 'remains' },
    });
    const book = content.get('item', 'animate-bones') as ItemDef;
    if (book.category !== 'book') throw new Error('animate-bones is not a book');
    expect(book.book).toMatchObject({
      school: 'necromancy',
      legality: 'forbidden',
      teaches: { kind: 'spell', spell: { id: 'animate-bones' } },
    });
    // Learned and cast the way the game casts: mana up front, a 1.2 s wind-up, then it lands.
    const r = room();
    r.remains(3, 0);
    const before = manaOf(r.sim, r.player)?.current ?? 0;
    const feet = r.at(r.player);
    r.game.world.step([
      { type: 'cast', caster: r.player, spell: 'animate-bones', aim: v(feet.x, feet.y, feet.z) },
    ]);
    r.steps(90);
    expect(r.fizzles).toEqual([]);
    expect(r.casts).toEqual(['animate-bones']);
    expect(r.servants()).toHaveLength(1);
    expect(manaOf(r.sim, r.player)?.current).toBeLessThan(before - spell.cost.mana + 5);
  });
});

describe('Animate Bones: what it does to the world (mw-e08.21)', () => {
  it('AC-2: remains within 6 m become a servant of the caster at the remains, and are consumed', () => {
    const r = room();
    const near = r.remains(3, 1);
    const far = r.remains(5, -1);
    const out = r.remains(12, 0);
    r.cast('free');
    const [servant] = r.servants();
    if (servant === undefined) throw new Error('a servant rose');
    expect(r.servants()).toHaveLength(1);
    expect(r.sim.isAlive(near)).toBe(false);
    expect(r.sim.isAlive(far)).toBe(true);
    expect(r.sim.isAlive(out)).toBe(true);
    expect(r.sim.has(servant, CreatureComponent)).toBe(true);
    expect(factionOf(r.sim, servant)).toBe(PLAYER_FACTION);
    // The room's Forgotten miner and the servant are enemies, so the AI fights them.
    let miner: EntityId | undefined;
    r.sim.query(CreatureComponent).forEach((entity) => {
      if (entity !== servant && factionOf(r.sim, entity) === 'forgotten') miner = entity;
    });
    if (miner === undefined) throw new Error('the room has a Forgotten miner');
    expect(isHostileTo(r.sim, r.game.creatures.spawn.factions, miner, servant)).toBe(true);
    expect(isHostileTo(r.sim, r.game.creatures.spawn.factions, servant, miner)).toBe(true);
    const feet = r.at(r.player);
    expect(r.at(servant)).toMatchObject({ x: feet.x + 3, z: feet.z + 1 });
  });

  it('AC-3: with no remains in range the cast fizzles as no-material and costs no mana', () => {
    const r = room();
    r.remains(20, 0);
    const mana = manaOf(r.sim, r.player)?.current;
    const result = r.cast();
    expect(result).toMatchObject({ status: 'fizzled', reason: 'no-material' });
    expect(r.fizzles).toEqual(['no-material']);
    expect(manaOf(r.sim, r.player)?.current).toBe(mana);
    expect(r.servants()).toEqual([]);
  });

  it('AC-4: after 45 s the servant crumbles and a remains object stands where it fell, to be raised again', () => {
    const r = room();
    r.remains(3, 0);
    r.cast('free');
    const [servant] = r.servants();
    if (servant === undefined) throw new Error('a servant rose');
    r.steps(45 * 60 + 5);
    expect(r.servants()).toEqual([]);
    expect(r.dismissed).toMatchObject([{ entity: servant, reason: 'expired' }]);
    const spot = r.dismissed[0]?.at;
    if (spot == null) throw new Error('it stood somewhere');
    let found: EntityId | undefined;
    for (let id = 0; id < 5000 && found === undefined; id++) {
      const e = id;
      if (!r.sim.isAlive(e) || r.sim.has(e, CreatureComponent)) continue;
      if (!hasProperty(r.sim, e, 'remains')) continue;
      const p = placementOf(r.sim, e);
      if (p !== undefined && Math.abs(p.x - spot.x) < 0.01 && Math.abs(p.z - spot.z) < 0.01) {
        found = e;
      }
    }
    expect(found).toBeDefined();
    // Reusable: casting again raises another servant from the same bones.
    r.cast('free');
    expect(r.servants()).toHaveLength(1);
    expect(found === undefined ? true : r.sim.isAlive(found)).toBe(false);
  });

  it('AC-5: a living hostile skeleton is not remains, even when it carries the property', () => {
    const r = room();
    let miner: EntityId | undefined;
    r.sim.query(CreatureComponent).forEach((entity) => {
      if (entity !== r.player) miner = entity;
    });
    if (miner === undefined) throw new Error('the room has a Forgotten miner');
    expect(factionOf(r.sim, miner)).toBe('forgotten');
    const feet = r.at(r.player);
    r.game.world.step([]);
    placeEntity(r.sim, miner, v(feet.x + 2, feet.y, feet.z), 0.4);
    addProperties(r.sim, miner, { remains: true });
    r.steps(2);
    const result = r.cast();
    expect(result).toMatchObject({ status: 'fizzled', reason: 'no-material' });
    expect(r.servants()).toEqual([]);
    expect(r.sim.isAlive(miner)).toBe(true);
    expect(factionOf(r.sim, miner)).toBe('forgotten');
    // Free casts skip gates; the op refuses itself, with the same result.
    r.cast('free');
    expect(r.servants()).toEqual([]);
    expect(factionOf(r.sim, miner)).toBe('forgotten');
  });

  it('AC-6: a lawful witness who sees the cast fires ContrabandWitnessed; one who does not see it does not', () => {
    const r = room();
    const off = startContraband(r.sim, content, () => r.player);
    const factions = r.game.creatures.spawn.factions;
    const guard = (sees: boolean): EntityId => {
      const id = r.sim.spawn();
      joinFaction(r.sim, factions, id, 'bridge-watch');
      r.steps(1);
      r.sim.events.emit(perceived, {
        tick: r.sim.tick,
        agent: id,
        seconds: 0.2,
        percepts: sees
          ? [
              {
                source: entitySource(r.player),
                kind: 'seen-target',
                sense: 'sight',
                position: r.at(r.player),
                strength: 1,
                certainty: 1,
              },
            ]
          : [],
      });
      r.steps(1);
      return id;
    };
    const blind = guard(false);
    const watching = guard(true);
    const witnessed: { witness: EntityId; act: string; subject: string }[] = [];
    r.sim.events.on(ContrabandWitnessed, (e) =>
      witnessed.push({ witness: e.witness, act: e.act, subject: e.subject }),
    );
    r.remains(3, 0);
    r.cast('free');
    r.steps(2);
    off();
    expect(witnessed).toEqual([{ witness: watching, act: 'cast', subject: 'animate-bones' }]);
    expect(witnessed.map((w) => w.witness)).not.toContain(blind);
  });
});
