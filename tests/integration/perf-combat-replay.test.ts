// mw-e32.13 AC-3: the perf-combat scene's scripted fight (src/tools/perf/fight.ts) run twice gives the
// same sim state hash, at every checkpoint and at the end, so a frame-time measurement of it is
// repeatable. The scene is the real one through the game's own wiring (createGameWorld with magic:
// the scene loader, Rapier physics, creature AI and perception, the spell pipeline, fire), and the
// script casts Ember and Thunderclap as the browser build does.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { markExercised } from '@content/testing';
import {
  CreatureComponent,
  hashWorld,
  playReplay,
  recordScenario,
  SpellCast,
  type CastCommand,
  type ReplayScenario,
} from '@sim/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';
import { FIGHT_SCENE, prepareFight, sceneFight } from '@tools/perf/fight';

const HZ = 60;
// 21 s: past the first Thunderclap (6 s) with the creatures in melee, which is the part that must replay.
const TICKS = 21 * HZ;
// A whole scene stepped three times: 15 s unloaded, 80 s on a loaded runner under coverage.
const SUITE_TIMEOUT_MS = 240_000;

const command = z.object({
  type: z.literal('cast'),
  caster: z.number().int(),
  spell: z.string(),
  target: z.number().int().optional(),
  aim: z.object({ x: z.number(), y: z.number(), z: z.number() }).optional(),
});

function fightGame(seed: number) {
  const game = createGameWorld<CastCommand>(RAPIER, {
    seed,
    hz: HZ,
    scene: FIGHT_SCENE,
    magic: true,
  });
  prepareFight(game.world, game.player);
  const spawns = game.scene.layout.spawns;
  const start = spawns.find((s) => s.tags.includes('player-start'))?.position;
  if (start === undefined) throw new Error('perf-combat has a player start');
  const fight = sceneFight(FIGHT_SCENE, game.player, start, spawns, HZ);
  if (fight === undefined) throw new Error('perf-combat has aim markers');
  return { game, fight };
}

const scenario: ReplayScenario<CastCommand> = {
  name: 'perf-combat-test',
  usesContent: true,
  command: command as z.ZodType<CastCommand>,
  create: ({ seed }) => fightGame(seed).game.world,
  drive: () => [],
};

describe('perf-combat scripted fight (mw-e32.13)', () => {
  it(
    'AC-3: the scripted fight replays to identical state hashes, twice',
    ({ task }) => {
      markExercised(task, 'scene', FIGHT_SCENE);
      markExercised(task, 'spell', 'ember');
      markExercised(task, 'spell', 'thunderclap');
      const { fight } = fightGame(7);
      const replay = recordScenario(scenario, {
        seed: 7,
        hz: HZ,
        ticks: TICKS,
        buildSha: 'test',
        contentHash: 'test',
        checkpointInterval: 60,
        inputs: (tick) => fight.commandsFor(tick),
      });
      const first = playReplay(replay, scenario);
      const second = playReplay(replay, scenario);
      expect(first.status).toBe('passed');
      expect(second.status).toBe('passed');
      if (first.status !== 'passed' || second.status !== 'passed') return;
      expect(first.finalHash).toBe(second.finalHash);
      expect(first.finalHash).toBe(replay.finalHash);
      expect(first.checkpoints).toBeGreaterThanOrEqual(TICKS / 60);
    },
    SUITE_TIMEOUT_MS,
  );

  it(
    'the hashes cover a real fight: twelve creatures, both spells cast, and the hash moves',
    () => {
      const { game, fight } = fightGame(7);
      const { world } = game;
      expect(world.query(CreatureComponent).ids()).toHaveLength(12);
      const casts: string[] = [];
      world.events.on(SpellCast, (c) => casts.push(c.spell));
      const hashes = new Set<string>();
      for (let tick = 0; tick < TICKS; tick++) {
        world.step([...fight.commandsFor(world.tick)]);
        if (tick % 120 === 0) hashes.add(hashWorld(world));
      }
      expect(casts.filter((s) => s === 'ember').length).toBeGreaterThanOrEqual(10);
      // The creatures reach the caster by the second Thunderclap and can stagger it out of the wind-up.
      expect(casts.filter((s) => s === 'thunderclap').length).toBeGreaterThanOrEqual(1);
      expect(hashes.size).toBe(Math.ceil(TICKS / 120));
    },
    SUITE_TIMEOUT_MS,
  );
});
