// mw-e07.7: experiment insights, driven by the game's own element rules and shipped insight rules.
// Soak a crate, then chill it: the real freeze rule sets `frozen` with no idea who chilled it, and the
// player's stimulus is what earns the insight. A frost trap's chill earns nothing (AC-2), and a save
// taken after a discovery loads with it still discovered (AC-5).
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { INSIGHT_PROPERTIES, loadGameContent } from '@content/index';
import { markExercised } from '@content/testing';
import { createGameSaveRegistry } from '@game/save/sections';
import {
  addProperties,
  applyStimulus,
  hashWorld,
  hasInsight,
  InsightDiscovered,
  insightsOf,
  installInsights,
  placeEntity,
  readProperty,
  WORLD_PROPERTY_KEYS,
  World,
  type EntityId,
  type InsightDiscoveredInfo,
  type StimulusElement,
} from '@sim/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';
import { describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 120_000 });

const content = loadGameContent();
const rules = content.all('insight-rule');
const build = { gameVersion: '0.1.0', buildSha: 'deadbee', contentHash: 'c0ffee' };

function room() {
  const game = createGameWorld<unknown>(RAPIER, {
    seed: 1,
    hz: 60,
    scene: 'chaos-room',
    magic: true,
  });
  const sim = game.world as unknown as World<never>;
  const byId = new Map<string, EntityId>();
  for (const { entity, spawn } of game.scene.spawns) byId.set(spawn.id, entity);
  const id = (name: string): EntityId => {
    const entity = byId.get(name);
    if (entity === undefined) throw new Error(`no spawn ${name}`);
    return entity;
  };
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) sim.step();
  };
  const hit = (
    name: string,
    element: StimulusElement,
    intensity: number,
    source: EntityId | null = game.player,
  ) =>
    applyStimulus(sim, {
      shape: { kind: 'contact', target: id(name) },
      element,
      intensity,
      source,
    });
  steps(10);
  installInsights(sim, rules);
  const found: InsightDiscoveredInfo[] = [];
  sim.events.on(InsightDiscovered, (e) => found.push(e));
  return { game, sim, id, steps, hit, found, player: game.player };
}

describe('experiment insights in the chaos room (mw-e07.7)', () => {
  it('every property an insight rule may read is a real world property', () => {
    for (const property of INSIGHT_PROPERTIES) {
      expect(WORLD_PROPERTY_KEYS as readonly string[]).toContain(property);
    }
  });

  it('AC-1: the player soaking then freezing a crate discovers "rime-brittle" once', ({ task }) => {
    markExercised(task, 'insight-rule', 'rime-brittle');
    const { sim, id, steps, hit, found, player } = room();
    hit('freeze-crate-1', 'water', 5);
    steps(5);
    expect(readProperty(sim, id('freeze-crate-1'), 'wetness')).toBeGreaterThanOrEqual(0.5);
    hit('freeze-crate-1', 'cold', 80);
    steps(30);
    expect(readProperty(sim, id('freeze-crate-1'), 'frozen')).toBe(true);
    expect(found.map((f) => f.insight)).toEqual(['rime-brittle']);
    expect(found[0]?.entity).toBe(id('freeze-crate-1'));
    expect(hasInsight(sim, player, 'rime-brittle')).toBe(true);
    // The same trick on the next crate teaches nothing new (AC-3).
    hit('freeze-crate-2', 'water', 5);
    steps(5);
    hit('freeze-crate-2', 'cold', 80);
    steps(30);
    expect(readProperty(sim, id('freeze-crate-2'), 'frozen')).toBe(true);
    expect(found).toHaveLength(1);
  });

  it('AC-2: a frost trap (not the player) soaking and freezing a crate teaches nothing', () => {
    const { sim, id, steps, hit, found, player } = room();
    const trap = id('freeze-ice-block'); // a non-player entity standing in for the trap
    hit('freeze-crate-1', 'water', 5, trap);
    steps(5);
    hit('freeze-crate-1', 'cold', 80, trap);
    steps(30);
    expect(readProperty(sim, id('freeze-crate-1'), 'frozen')).toBe(true);
    expect(found).toEqual([]);
    expect(insightsOf(sim, player)).toEqual([]);
  });

  it('AC-1: heat on oil that catches fire discovers "oil-flare"', ({ task }) => {
    markExercised(task, 'insight-rule', 'oil-flare');
    const { sim, steps, found, player } = room();
    // A spilled slick (the chaos room's barrel is wood; the oil is a material, found by property).
    const slick = sim.spawn();
    addProperties(sim, slick, {
      material: 'oil',
      flammable: true,
      ignitionPoint: 210,
      fuel: 60,
      liquid: true,
      temperature: 20,
    });
    placeEntity(sim, slick, { x: -8, y: 0, z: 0 }, 0.5);
    steps(2);
    applyStimulus(sim, {
      shape: { kind: 'contact', target: slick },
      element: 'heat',
      intensity: 600,
      source: player,
    });
    steps(10);
    expect(readProperty(sim, slick, 'burning')).toBe(true);
    expect(found.map((f) => f.insight)).toEqual(['oil-flare']);
  });

  it('AC-1: charge through a soaked thing discovers "puddle-arc"', ({ task }) => {
    markExercised(task, 'insight-rule', 'puddle-arc');
    const { steps, hit, found } = room();
    hit('charge-crate', 'water', 5);
    steps(5);
    hit('charge-crate', 'charge', 20);
    steps(5);
    expect(found.map((f) => f.insight)).toEqual(['puddle-arc']);
  });

  it('AC-5: a save after a discovery loads with the insight still discovered', () => {
    const { sim, steps, hit, player } = room();
    hit('charge-crate', 'water', 5);
    steps(5);
    hit('charge-crate', 'charge', 20);
    steps(5);
    expect(insightsOf(sim, player)).toEqual(['puddle-arc']);
    const registry = createGameSaveRegistry();
    const bytes = registry.write(sim, { build, wallClockSavedAt: 1_790_000_000_000 });

    // A fresh world that has not discovered anything yet (the component is registered on first use).
    const fresh = room();
    expect(insightsOf(fresh.sim, fresh.player)).toEqual([]);
    const result = registry.read(fresh.sim, bytes);
    expect(result.ok).toBe(true);
    expect(insightsOf(fresh.sim, fresh.player)).toEqual(['puddle-arc']);
    expect(hashWorld(fresh.sim)).toBe(hashWorld(sim));
  });
});
