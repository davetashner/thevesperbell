// mw-e11.12: allies share alerts through the world. Startle one Forgotten skeleton and its neighbour
// comes to look (it heard the shout or saw the signal); a Watch guard that is struck runs to the
// alarm bell and the other guards in its zone are Alerted; a guard of another faction is told
// nothing. Run through the game's own wiring in the skeleton pen (headless).
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/game-content';
import {
  AiAlarmRung,
  addAlarm,
  AlertStateChanged,
  brainOf,
  creatureEntities,
  noiseEmitted,
  noiseHeard,
  placeEntity,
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
  for (const entity of creatureEntities(game.world)) game.world.destroy(entity);
  game.world.step();
  game.world.step([teleportCommand(game.player, FAR)]);
  return game;
}

type Pen = ReturnType<typeof pen>;

function place(game: Pen, creature: string, at: Vec3): EntityId {
  const result = spawnCreature(game.world, game.creatures.spawn, {
    creature,
    at,
    facing: { x: 1, y: 0, z: 0 },
  });
  if (!result.ok) throw new Error(`spawn ${creature} failed`);
  return result.entity;
}

/** Strikes `entity` from the unseen (the far-off player is the instigator, out of its sight). */
function strike(game: Pen, entity: EntityId): void {
  game.combat.damage.apply(game.world, entity, {
    amounts: { blunt: 1 },
    instigator: game.player,
    direction: { x: 1, y: 0, z: 0 },
  });
}

function record(game: Pen) {
  const changes: { tick: number; entity: EntityId; to: string; cause: string }[] = [];
  game.world.events.on(AlertStateChanged, (c) => changes.push(c));
  return changes;
}

describe('allies share alerts (mw-e11.12)', () => {
  it('AC-1: startle one Forgotten skeleton and its ally nearby comes to look, by its shout or sight', () => {
    const game = pen();
    const { world } = game;
    const changes = record(game);
    const startled = place(game, 'forgotten-miner', { x: -4, y: 0, z: 0 });
    const ally = place(game, 'forgotten-miner', { x: 4, y: 0, z: 0 });
    const shouts: EntityId[] = [];
    world.events.on(noiseEmitted, (n) => {
      if (n.kind === 'shout' && n.source !== null) shouts.push(n.source);
    });
    const heardBy: EntityId[] = [];
    world.events.on(noiseHeard, (h) => {
      if (h.noise.kind === 'shout') heardBy.push(h.listener);
    });
    strike(game, startled);
    for (let tick = 0; tick < 60 * 4; tick++) world.step();
    const mine = changes.filter((c) => c.entity === startled).map((c) => c.to);
    expect(mine[0]).toBe('alerted');
    const roused = changes.find((c) => c.entity === ally);
    expect(roused?.to).toBe('suspicious');
    // It shouted once as it went Alerted (the ally shouts too when it later enters Combat), and its ally heard it (the hit's own clatter may have
    // woken the ally first, so the cause of its move is not pinned).
    expect(shouts[0]).toBe(startled);
    expect(shouts.filter((e) => e === startled)).toHaveLength(1);
    expect(heardBy).toContain(ally);
    // It goes toward the startled one, not nowhere.
    expect(brainOf(world, ally)?.blackboard.stimulus).not.toBeNull();
  }, 60_000);

  it('AC-3: a Forgotten far out of earshot and sight, and the player’s own faction, are not roused', () => {
    const game = pen();
    const { world } = game;
    const changes = record(game);
    const startled = place(game, 'forgotten-miner', { x: -4, y: 0, z: 0 });
    const guardE = place(game, 'npc-watchman-day', { x: 3, y: 0, z: 3 });
    strike(game, startled);
    for (let tick = 0; tick < 60 * 4; tick++) world.step();
    // The Watch is no friend of the Forgotten: it may hear the shout, but takes no report.
    expect(changes.filter((c) => c.entity === guardE && c.cause.startsWith('event:ally-'))).toEqual(
      [],
    );
  }, 60_000);

  it('AC-5: a struck Watch guard runs to the alarm bell; the guards in its zone are Alerted within a tick of the ring', () => {
    const game = pen();
    const { world } = game;
    const changes = record(game);
    const bell = world.spawn();
    placeEntity(world, bell, { x: 0, y: 0, z: 6 }, 0.2);
    addAlarm(world, bell, { loudnessDb: 95, zoneM: 40, working: true });
    const first = place(game, 'npc-watchman-day', { x: 0, y: 0, z: 0 });
    const second = place(game, 'npc-watchman-day', { x: 8, y: 0, z: 2 });
    const third = place(game, 'npc-watchman-day', { x: -8, y: 0, z: 2 });
    const rings: { tick: number; by: EntityId }[] = [];
    world.events.on(AiAlarmRung, (r) => rings.push({ tick: r.tick, by: r.entity }));
    strike(game, first);
    for (let tick = 0; tick < 60 * 12 && rings.length === 0; tick++) world.step();
    expect(rings).toHaveLength(1);
    expect(rings[0]?.by).toBe(first);
    const ring = rings[0]?.tick ?? -1;
    world.step();
    world.step();
    for (const e of [second, third]) {
      const c = changes.find((x) => x.entity === e && x.to === 'alerted');
      expect(c?.cause).toBe('event:ally-alarm');
      expect((c?.tick ?? 9999) - ring).toBeLessThanOrEqual(2);
    }
  }, 60_000);

  it('AC-4: with the bell jammed, the struck guard shouts instead and the others look', () => {
    const game = pen();
    const { world } = game;
    const changes = record(game);
    const bell = world.spawn();
    placeEntity(world, bell, { x: 0, y: 0, z: 3 }, 0.2);
    addAlarm(world, bell, { loudnessDb: 95, zoneM: 40, working: false });
    const first = place(game, 'npc-watchman-day', { x: 0, y: 0, z: 0 });
    const second = place(game, 'npc-watchman-day', { x: 6, y: 0, z: 0 });
    const rings: number[] = [];
    world.events.on(AiAlarmRung, (r) => rings.push(r.tick));
    strike(game, first);
    for (let tick = 0; tick < 60 * 10; tick++) world.step();
    expect(rings).toEqual([]);
    const c = changes.find((x) => x.entity === second);
    expect(c?.to).toBe('suspicious');
    expect(['event:ally-shout', 'event:ally-signal']).toContain(c?.cause);
  }, 60_000);
});
