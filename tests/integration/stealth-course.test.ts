// mw-e09.15: the stealth grey-box course (src/content/data/scene/stealth-course.json) through the
// game's own wiring: eight stations, one per stealth input, each with a placard and a teleport
// station the debug console's `tp station-<n>` jumps to; guards on the scene's patrol routes; a
// baked navmesh that joins the stations.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/index';
import { markExercised } from '@content/testing';
import { sceneNavMesh } from '@game/creatures/ai';
import { CommandQueue } from '@game/loop/index';
import { DEFAULT_NAV_AGENT, NavMeshQuery, NAV_AGENT_BITS, PlacementComponent } from '@sim/index';
import { registerBuiltins, type ConsoleHost } from '@tools/console/builtins';
import { createGameHost } from '@tools/console/host';
import { CommandRegistry } from '@tools/console/registry';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const SCENE = 'stealth-course';
const INPUTS = [
  'light-hall',
  'surface-strip',
  'door-maze',
  'vertical-hall',
  'hiding-gallery',
  'distraction-room',
  'patrol-yard',
  'alarm-bell-zone',
];

function course() {
  const game = createGameWorld<unknown>(RAPIER, { seed: 1, hz: 60, scene: SCENE });
  const queue = new CommandQueue<unknown>();
  const bookmarks = new Map(
    game.scene.layout.spawns.map((spawn) => [spawn.id, spawn.position] as const),
  );
  const host = createGameHost({
    world: game.world,
    submit: (command) => {
      queue.push(command);
    },
    player: () => game.player,
    spawnables: [],
    checkSpawn: () => undefined,
    bookmarks: () => bookmarks,
    scenes: [SCENE],
    loadScene: () => undefined,
    loop: { timeScale: 1 },
  });
  const registry = new CommandRegistry<ConsoleHost>(host);
  registerBuiltins(registry);
  const where = () => {
    const p = game.world.get(game.player, PlacementComponent);
    if (p === undefined) throw new Error('the player is not placed');
    return p;
  };
  return { game, bookmarks, registry, queue, where };
}

describe('the stealth course (mw-e09.15)', () => {
  it('AC-3: `tp station-<n>` puts the player at that station, station 3 at the door maze start', ({
    task,
  }) => {
    markExercised(task, 'scene', SCENE);
    const s = course();
    for (let n = 1; n <= 8; n++) {
      const station = s.bookmarks.get(`station-${String(n)}`);
      if (station === undefined) throw new Error(`no station-${String(n)}`);
      expect(s.registry.execute(`tp station-${String(n)}`).ok).toBe(true);
      s.game.world.step(s.queue.drain());
      expect(s.where().x, `station ${String(n)} x`).toBeCloseTo(station.x, 1);
      expect(s.where().z, `station ${String(n)} z`).toBeCloseTo(station.z, 1);
    }
    const mazeStart = s.game.scene.layout.spawns.find((spawn) =>
      spawn.tags.includes('door-maze-start'),
    );
    expect(mazeStart?.position).toEqual(s.bookmarks.get('station-3'));
  });

  it('AC-1: eight stations, each with a placard naming its input and a teleport station', () => {
    const { game } = course();
    const spawns = game.scene.layout.spawns;
    for (const [i, input] of INPUTS.entries()) {
      const n = `station:${String(i + 1)}`;
      expect(
        spawns.filter((s) => s.tags.includes('teleport-station') && s.tags.includes(n)),
        n,
      ).toHaveLength(1);
      expect(
        spawns.filter((s) => s.tags.includes('placard') && s.tags.includes(`input:${input}`)),
        input,
      ).toHaveLength(1);
    }
  });

  it('AC-2: seven guards walk the scene routes, and the stations are joined on the navmesh', ({
    task,
  }) => {
    markExercised(task, 'creature', 'course-guard');
    markExercised(task, 'behaviour', 'course-guard');
    const { game, bookmarks } = course();
    expect(game.sceneCreatures.errors).toEqual([]);
    expect(game.sceneCreatures.entities).toHaveLength(7);
    const guards = game.scene.layout.spawns.filter((s) => s.tags.includes('guard'));
    expect(guards).toHaveLength(7);
    expect(guards.every((guard) => (guard.routine ?? []).length === 1)).toBe(true);
    const kinds = guards.flatMap((guard) => guard.routine?.map((entry) => entry.route.kind) ?? []);
    expect(new Set(kinds)).toEqual(new Set(['loop', 'ping-pong', 'random', 'post']));
    const mesh = sceneNavMesh(loadGameContent(), SCENE);
    if (mesh === undefined) throw new Error('the course has no navmesh');
    const query = new NavMeshQuery(mesh);
    const agent = { ...DEFAULT_NAV_AGENT, mask: NAV_AGENT_BITS.walk | NAV_AGENT_BITS.openDoors };
    for (let n = 1; n < 8; n++) {
      const from = bookmarks.get(`station-${String(n)}`);
      const to = bookmarks.get(`station-${String(n + 1)}`);
      if (from === undefined || to === undefined) throw new Error('missing station');
      const result = query.findPath({ start: from, goal: to, agent, doors: () => 'open' });
      expect(result.status, `station ${String(n)} to ${String(n + 1)}`).toBe('found');
    }
    // Every guard's waypoints can be walked to from the start.
    const start = bookmarks.get('station-1');
    if (start === undefined) throw new Error('missing station');
    for (const guard of guards) {
      for (const way of guard.routine?.flatMap((entry) => entry.route.waypoints) ?? []) {
        const result = query.findPath({ start, goal: way.at, agent, doors: () => 'open' });
        expect(result.status, `${guard.id} to ${way.id}`).toBe('found');
      }
    }
  });
});
