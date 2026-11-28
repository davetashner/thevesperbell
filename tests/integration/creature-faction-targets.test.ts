// mw-e11.28: creatures pick their targets by faction stance, not only the player. A player's summoned
// skeleton and a hostile Forgotten fight each other; the Bridge Watch (friends of the player) and a
// summon never pick the player; a Forgotten ignores a creature it is neutral to and still goes for
// the player as before. Run through the game's own wiring in the skeleton pen (headless).
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/game-content';
import {
  brainOf,
  creatureEntities,
  DamageApplied,
  hashWorld,
  spawnCreature,
  teleportCommand,
  type EntityId,
  type Vec3,
} from '@sim/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const content = loadGameContent();
const FAR: Vec3 = { x: 40, y: 0, z: 40 };

function pen() {
  const game = createGameWorld<unknown>(RAPIER, {
    seed: 1,
    hz: 60,
    scene: 'skeleton-pen',
    content,
  });
  const world = game.world;
  // The pen's own creatures stay out of the way: only the ones a test spawns are on the stage.
  for (const entity of creatureEntities(world)) world.destroy(entity);
  world.step();
  return { ...game, world };
}

type Pen = ReturnType<typeof pen>;

function place(
  game: Pen,
  creature: string,
  at: Vec3,
  extra: { faction?: string; toward?: Record<string, never>; facing?: Vec3 } = {},
): EntityId {
  const result = spawnCreature(game.world, game.creatures.spawn, {
    creature,
    at,
    facing: { x: Math.sign(-at.x) || 1, y: 0, z: 0 },
    ...extra,
  });
  if (!result.ok) throw new Error(`spawn ${creature} failed`);
  return result.entity;
}

const targetOf = (game: Pen, entity: EntityId) => brainOf(game.world, entity)?.blackboard.target;

describe('creature targets by faction stance (mw-e11.28)', () => {
  it('AC-1: a player’s summoned skeleton and a hostile Forgotten fight each other', () => {
    const game = pen();
    const { world, player } = game;
    world.step([teleportCommand(player, FAR)]);
    // The summon keeps its definition's attacks but joins the player's faction, as #571 spawns it.
    const forgotten = place(game, 'forgotten-miner', { x: -4, y: 0, z: 0 });
    const summon = place(
      game,
      'forgotten-miner',
      { x: 4, y: 0, z: 0 },
      { faction: 'player', toward: {} },
    );
    const hits: [EntityId | null, EntityId][] = [];
    world.events.on(DamageApplied, (e) => hits.push([e.packet.instigator, e.target]));
    const picked = { forgotten: false, summon: false, summonOnPlayer: false };
    for (let tick = 0; tick < 60 * 40; tick++) {
      world.step();
      picked.forgotten ||= targetOf(game, forgotten) === summon;
      picked.summon ||= targetOf(game, summon) === forgotten;
      picked.summonOnPlayer ||= targetOf(game, summon) === player;
    }
    expect(picked).toEqual({ forgotten: true, summon: true, summonOnPlayer: false });
    const between = hits.filter(
      ([from, to]) =>
        (from === forgotten && to === summon) || (from === summon && to === forgotten),
    );
    expect(between.length).toBeGreaterThan(0);
    expect(hits.some(([from, to]) => from === summon && to === player)).toBe(false);
  }, 120_000);

  it('AC-3: a Forgotten still goes for the player as before', () => {
    const game = pen();
    const { world, player } = game;
    world.step([teleportCommand(player, { x: 0, y: 0, z: 0 })]);
    const forgotten = place(game, 'forgotten-miner', { x: 6, y: 0, z: 0 });
    let engaged = false;
    for (let tick = 0; tick < 60 * 20 && !engaged; tick++) {
      world.step();
      engaged =
        targetOf(game, forgotten) === player && brainOf(world, forgotten)?.state === 'combat';
    }
    expect(engaged).toBe(true);
  }, 60_000);

  it('AC-2: the Bridge Watch never fights the player, and no one targets a townsfolk (neutral to the Forgotten, ally of the Watch)', () => {
    const game = pen();
    const { world, player } = game;
    world.step([teleportCommand(player, { x: 0, y: 0, z: 0 })]);
    const guard = place(game, 'npc-watchman-day', { x: 3, y: 0, z: 0 });
    const neighbour = place(game, 'npc-townsfolk-neighbour', { x: -3, y: 0, z: 3 });
    const forgotten = place(game, 'forgotten-miner', { x: -6, y: 0, z: 3 });
    const hurt: EntityId[] = [];
    world.events.on(DamageApplied, (e) => hurt.push(e.target));
    const picked = new Set<EntityId | null | undefined>();
    let combat = false;
    let guardSawPlayer = false;
    for (let tick = 0; tick < 60 * 20; tick++) {
      world.step();
      combat ||= brainOf(world, guard)?.state === 'combat';
      for (const who of [guard, neighbour, forgotten]) picked.add(targetOf(game, who));
      guardSawPlayer ||= (brainOf(world, guard)?.awareness ?? []).length > 0;
    }
    expect(guardSawPlayer).toBe(true); // not vacuous: the guard did perceive someone
    expect(combat).toBe(false); // the Watch has no Combat state: a friend is never fought
    expect(picked).not.toContain(neighbour); // neutral to the Forgotten, ally of the Watch
    expect(hurt).not.toContain(neighbour);
  }, 60_000);

  it('AC-4: two runs with the same seed end in the same state', () => {
    const run = () => {
      const game = pen();
      game.world.step([teleportCommand(game.player, FAR)]);
      place(game, 'forgotten-miner', { x: -4, y: 0, z: 0 });
      place(game, 'forgotten-miner', { x: 4, y: 0, z: 0 }, { faction: 'player', toward: {} });
      for (let tick = 0; tick < 60 * 10; tick++) game.world.step();
      return hashWorld(game.world);
    };
    expect(run()).toBe(run());
  }, 60_000);
});
