// mw-e09.24: the Bridge Watch walks patrol routes in the real lane scene (briar-glen-lane): the day
// guard loops the lane, the night guard ping-pongs it, the second day guard holds the bridge-end post,
// all on the lane's baked navmesh and one shared behaviour (`watchman`). A noise draws a patrolling
// guard off its route to look, and he returns to it afterwards; a blow from the unseen alerts him,
// he searches and calms down. The Watch has no attacks, so there is no combat state to reach.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { markExercised } from '@content/testing';
import { sceneNavMesh } from '@game/creatures/ai';
import { loadGameContent } from '@content/index';
import {
  AlertStateChanged,
  ConfiscationAttempted,
  CreatureComponent,
  StudyStarted,
  DamageModel,
  DEFAULT_NAV_AGENT,
  emitNoise,
  NavMeshQuery,
  NAV_AGENT_BITS,
  PlacementComponent,
  brainOf,
  type AlertStateChange,
  type EntityId,
  type World,
} from '@sim/index';
import { startContraband } from '@game/items/contraband';
import { CommandQueue } from '@game/loop/index';
import { registerBuiltins, type ConsoleHost } from '@tools/console/builtins';
import { createGameHost } from '@tools/console/host';
import { CommandRegistry } from '@tools/console/registry';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const SCENE = 'briar-glen-lane';
const HZ = 60;

type Phase = 'day' | 'night';

function lane(phase: Phase, standAt = 'arrive-from-deepworks') {
  const game = createGameWorld<unknown>(RAPIER, { seed: 1, hz: HZ, scene: SCENE, phase });
  const sim = game.world as unknown as World<never>;
  const changes: AlertStateChange[] = [];
  sim.events.on(AlertStateChanged, (c) => changes.push(c));
  const guards = game.sceneCreatures.entities.filter((e) =>
    sim.get(e, CreatureComponent)?.origin.creature.startsWith('npc-watchman'),
  );
  // The traveller waits down the Miners' Stair, out of the guards' sight, so only what a test does
  // moves them off their routes.
  const queue = new CommandQueue<unknown>();
  const bookmarks = new Map(
    game.scene.layout.spawns.map((spawn) => [spawn.id, spawn.position] as const),
  );
  const registry = new CommandRegistry<ConsoleHost>(
    createGameHost({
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
    }),
  );
  registerBuiltins(registry);
  registry.execute(`tp ${standAt}`);
  game.world.step(queue.drain());
  const where = (e: EntityId) => {
    const p = game.world.get(e, PlacementComponent);
    if (p === undefined) throw new Error('not placed');
    return p;
  };
  const run = (seconds: number, each?: (tick: number) => void) => {
    for (let t = 0; t < seconds * HZ; t++) {
      each?.(t);
      game.world.step();
    }
  };
  return { game, sim, guards, where, run, changes, queue, registry };
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

describe('the Bridge Watch patrols (mw-e09.24)', () => {
  it('AC-1: every guard of the lane names a route of the scene, and all use the watchman behaviour', ({
    task,
  }) => {
    markExercised(task, 'behaviour', 'watchman');
    markExercised(task, 'creature', 'npc-watchman-day');
    markExercised(task, 'creature', 'npc-watchman-night');
    markExercised(task, 'scene', SCENE);
    const content = loadGameContent();
    const guards = content
      .get('scene', SCENE)
      .spawns.filter((s) => s.creature?.id.startsWith('npc-watchman'));
    expect(guards).toHaveLength(3);
    const kinds = guards.map((g) => g.routine?.map((r) => r.route));
    expect(kinds).toEqual([['day-patrol'], ['gate-post'], ['night-patrol']]);
    for (const creature of ['npc-watchman-day', 'npc-watchman-night']) {
      expect(content.get('creature', creature).behaviour.profile).toBe('watchman');
    }
    const routes = content.get('scene', SCENE).routes;
    expect(routes.map((r) => r.kind).sort()).toEqual(['loop', 'ping-pong', 'post']);
  });

  it('AC-2: the route waypoints are joined on the lane navmesh from the bridge end', () => {
    const content = loadGameContent();
    const mesh = sceneNavMesh(content, SCENE);
    if (mesh === undefined) throw new Error('the lane has no navmesh');
    const query = new NavMeshQuery(mesh);
    const agent = { ...DEFAULT_NAV_AGENT, mask: NAV_AGENT_BITS.walk | NAV_AGENT_BITS.openDoors };
    const start = { x: 0, y: 0, z: 4 };
    for (const wp of content.get('scene', SCENE).waypoints) {
      const [x, y, z] = wp.at;
      const result = query.findPath({ start, goal: { x, y, z }, agent, doors: () => 'open' });
      expect(result.status, wp.id).toBe('found');
    }
  });

  it('AC-3: the day guard walks his loop through every waypoint and comes back to the gate', () => {
    const s = lane('day');
    const [loopGuard, postGuard] = s.guards;
    if (loopGuard === undefined || postGuard === undefined) throw new Error('no day guards');
    const content = loadGameContent().get('scene', SCENE);
    const way = (id: string) => {
      const at = content.waypoints.find((w) => w.id === id)?.at;
      if (at === undefined) throw new Error(id);
      return { x: at[0], z: at[2] };
    };
    const west = way('watch-lane-west');
    const east = way('watch-lane-east');
    const gate = way('watch-gate-west');
    let reachedWest = false;
    let reachedEast = false;
    let returned = false;
    s.run(90, () => {
      const p = s.where(loopGuard);
      reachedWest ||= dist(p, west) < 1;
      reachedEast ||= reachedWest && dist(p, east) < 1;
      returned ||= reachedEast && dist(p, gate) < 1;
    });
    expect(reachedWest, 'lane west').toBe(true);
    expect(reachedEast, 'lane east').toBe(true);
    expect(returned, 'back at the gate').toBe(true);
    // The other day guard holds the bridge-end post.
    expect(dist(s.where(postGuard), way('watch-gate-east'))).toBeLessThan(1);
  });

  it('AC-4: the night guard ping-pongs the lane out to its far end and back', () => {
    const s = lane('night');
    const [guard] = s.guards;
    if (guard === undefined || s.guards.length !== 1) throw new Error('want one night guard');
    const far = { x: 1, z: 22 };
    const gate = { x: 4.25, z: 3.25 };
    let reachedFar = false;
    let back = false;
    s.run(120, () => {
      const p = s.where(guard);
      reachedFar ||= dist(p, far) < 1;
      back ||= reachedFar && dist(p, gate) < 1;
    });
    expect(reachedFar, 'far end').toBe(true);
    expect(back, 'back at the gate').toBe(true);
  });

  it('AC-5: a noise draws the patrolling guard off his route, and he returns to it afterwards', () => {
    const s = lane('night');
    const [guard] = s.guards;
    if (guard === undefined) throw new Error('no guard');
    // Let him settle into his first dwell at the gate, then smash something up the lane.
    s.run(2);
    const noise = { x: -2, y: 0, z: 14 };
    emitNoise(s.sim, { position: noise, loudness: 90, kind: 'break' });
    let nearest = Infinity;
    s.run(40, () => {
      nearest = Math.min(nearest, dist(s.where(guard), noise));
    });
    expect(nearest, 'walked over to look').toBeLessThan(3.5);
    const states = s.changes.map((c) => `${c.from}>${c.to}`);
    expect(states[0]).toBe('unaware>suspicious');
    s.run(40);
    expect(brainOf(s.sim, guard)?.state).toBe('unaware');
    // Back on his route: he reaches the gate end again.
    let atGate = false;
    s.run(60, () => {
      atGate ||= dist(s.where(guard), { x: 4.25, z: 3.25 }) < 1;
    });
    expect(atGate, 'back at the gate').toBe(true);
  });

  it('AC-6: a blow from the unseen alerts the guard, he searches, calms down and patrols on', () => {
    const s = lane('night');
    const [guard] = s.guards;
    if (guard === undefined) throw new Error('no guard');
    // The game world wires the hit-to-alert triggers itself (mw-e11.27).
    s.run(1);
    new DamageModel().apply(s.sim, guard, {
      amounts: { pierce: 5 },
      instigator: s.sim.spawn(), // an archer out in the dark
      direction: { x: 0, y: 0, z: 1 },
    });
    s.run(0.5);
    expect(brainOf(s.sim, guard)?.state).toBe('alerted');
    // Alerted, then Searching, then calm (the Watch has no attacks, so never Combat).
    s.run(60);
    const states = s.changes.map((c) => c.to);
    expect(states).toContain('searching');
    expect(states).not.toContain('combat');
    expect(brainOf(s.sim, guard)?.state).toBe('unaware');
  });
  it('AC-7: a player in plain sight of a patrolling guard does not draw him off his route', () => {
    // The player stands just inside the lane at the bridge end (arrive-from-valley-03), a few metres
    // from the guard at the gate and in his sight, as a traveller who has just crossed the bridge.
    const s = lane('night', 'arrive-from-valley-03');
    const [guard] = s.guards;
    if (guard === undefined) throw new Error('no guard');
    let seen = false;
    let furthestFromLine = 0;
    let reachedFar = false;
    s.run(90, () => {
      const p = s.where(guard);
      seen ||= brainOf(s.sim, guard)?.blackboard.target === s.game.player;
      furthestFromLine = Math.max(furthestFromLine, Math.abs(p.x - 1));
      reachedFar ||= dist(p, { x: 1, z: 22 }) < 1;
    });
    expect(seen, 'he saw the player').toBe(true);
    // A traveller going openly is no cause for alarm at all (mw-e09.25).
    expect(s.changes).toEqual([]);
    expect(reachedFar, 'he still walked to the far end').toBe(true);
    expect(furthestFromLine, 'never left the route to trail the player').toBeLessThan(5);
  });

  // mw-e07.15: contraband is the one thing that does draw a guard to the player.
  const BOOK = 'book-bone-ledger';
  function witness(standAt: string) {
    const s = lane('night', standAt);
    startContraband(s.game.world, loadGameContent(), () => s.game.player);
    const confiscations: unknown[] = [];
    s.sim.events.on(ConfiscationAttempted, (c) => confiscations.push(c));
    const [guard] = s.guards;
    if (guard === undefined) throw new Error('no guard');
    const study = () => {
      s.sim.events.emit(StudyStarted, {
        tick: s.sim.tick,
        actor: s.game.player,
        book: BOOK,
        progress: 0,
      });
    };
    const playerAt = () => {
      const p = s.sim.get(s.game.player, PlacementComponent);
      if (p === undefined) throw new Error('player not placed');
      return p;
    };
    return { s, guard, study, playerAt, confiscations };
  }

  it('AC-8: a guard who sees the player study a forbidden book faces them, walks to within 2 m, holds, then returns to his route', ({
    task,
  }) => {
    markExercised(task, 'behaviour', 'watchman');
    const { s, guard, study, playerAt, confiscations } = witness('arrive-from-valley-03');
    // He sees the traveller (AC-7) and keeps to his route; the moment he does, the book comes out.
    let sawPlayer = false;
    s.run(5, () => {
      if (sawPlayer || brainOf(s.sim, guard)?.blackboard.target !== s.game.player) return;
      sawPlayer = true;
      expect(brainOf(s.sim, guard)?.state).not.toBe('investigating');
      study();
    });
    expect(sawPlayer, 'he sees the player').toBe(true);
    expect(confiscations).toHaveLength(1);
    expect(s.changes.map((c) => c.to)).toContain('investigating');
    let nearest = Infinity;
    let heldNear = 0;
    s.run(20, () => {
      const d = dist(s.where(guard), playerAt());
      nearest = Math.min(nearest, d);
      if (brainOf(s.sim, guard)?.state === 'investigating' && d < 2.6) heldNear++;
    });
    expect(nearest, 'came within 2 m').toBeLessThan(2.6);
    expect(heldNear / HZ, 'held there for a few seconds').toBeGreaterThan(3);
    const states = s.changes.map((c) => c.to);
    expect(states).toContain('investigating');
    expect(states).not.toContain('combat');
    // He is done confronting (seeing the player again is nothing to him, as in AC-7).
    expect(brainOf(s.sim, guard)?.state).not.toBe('investigating');
    // Back on his route: he walks away from the player to the far end of the lane.
    let reachedFar = false;
    s.run(60, () => {
      reachedFar ||= dist(s.where(guard), { x: 1, z: 22 }) < 1;
    });
    expect(reachedFar, 'back on his route').toBe(true);
  });

  it('AC-9: a study nobody saw does not draw the guard', () => {
    const { s, guard, study, confiscations } = witness('arrive-from-deepworks');
    s.run(2);
    expect(brainOf(s.sim, guard)?.blackboard.targetVisible).not.toBe(true);
    study();
    s.run(30);
    expect(confiscations).toHaveLength(0);
    expect(s.changes.map((c) => c.to)).not.toContain('investigating');
  });
});
