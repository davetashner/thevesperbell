// Real hanging props are unstable (mw-e08.26): the chandelier prop and the tunnel's roof slab carry an
// `unstable` threshold in their testprop content, so in the shipped scenes a Thunderclap (mw-e08.8)
// shakes them off their ropes while ordinary play (walking, steel, arrows, a shove) does not.
// Everything runs in the game's own wiring (createGameWorld with magic) on real content.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/index';
import {
  applyStimulus,
  PhysicsObjectComponent,
  readProperty,
  teleportCommand,
  unstableToppled,
  type EntityId,
  type Vec3,
  type World,
} from '@sim/index';
import { propBodies } from '@game/physics-objects';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const content = loadGameContent();
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function scene(name: string) {
  const game = createGameWorld<unknown>(RAPIER, { seed: 1, hz: 60, scene: name, magic: true });
  const sim = game.world as unknown as World<never>;
  const byId = new Map(game.scene.spawns.map(({ entity, spawn }) => [spawn.id, entity]));
  const id = (spawn: string): EntityId => {
    const found = byId.get(spawn);
    if (found === undefined) throw new Error(`no spawn ${spawn}`);
    return found;
  };
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) sim.step();
  };
  const stand = (to: Vec3) => {
    game.world.step([teleportCommand(game.player, to)]);
    steps(10);
  };
  const toppled: EntityId[] = [];
  sim.events.on(unstableToppled, (e) => toppled.push(e.entity));
  const cast = () => {
    const { magic } = game;
    if (magic === undefined) throw new Error('magic is installed');
    magic.pipeline.cast(sim, { caster: game.player, spell: 'thunderclap', source: 'free' });
    steps(1);
  };
  const y = (e: EntityId) => sim.get(e, PhysicsObjectComponent)?.position.y ?? NaN;
  const hangs = (e: EntityId) => readProperty(sim, e, 'suspended');
  steps(10);
  return { game, sim, id, steps, stand, cast, toppled, y, hangs };
}

describe('real hanging props are unstable (mw-e08.26)', () => {
  it('AC-1: a testprop threshold reaches the prop body, and a prop without one has none', () => {
    const bodies = propBodies(content);
    expect(bodies('chandelier')?.unstable).toBe(60);
    expect(bodies('tunnel-roof-slab')?.unstable).toBe(120);
    expect(bodies('crate')?.unstable).toBeUndefined();
  });

  it.each([
    ['chandelier-room', 'chandelier', v(-4, 0.2, 0)],
    ['chaos-room', 'combo-chandelier', v(5, 0.2, -2)],
  ])('AC-2: a Thunderclap cast beneath the %s chandelier brings it down', (name, spawn, under) => {
    const r = scene(name);
    const chandelier = r.id(spawn);
    expect(readProperty(r.sim, chandelier, 'unstable')).toBe(60);
    r.stand(under);
    const start = r.y(chandelier);
    expect(r.hangs(chandelier)).toBe(true);
    r.cast();
    r.steps(180);
    expect(r.toppled).toEqual([chandelier]);
    expect(r.hangs(chandelier)).toBe(false);
    expect(r.y(chandelier)).toBeLessThan(start - 4);
  });

  it('AC-2: the college chandelier is unstable too', () => {
    const r = scene('bridgeward-college');
    expect(readProperty(r.sim, r.id('chandelier'), 'unstable')).toBe(60);
  });

  it('AC-3: a Thunderclap cast on the mine side of the fall shakes the supply tunnel roof slab loose', () => {
    const r = scene('moorings-watch');
    const slab = r.id('supply-tunnel-slab');
    expect(readProperty(r.sim, slab, 'unstable')).toBe(120);
    // From the mine side of the fall: the rubble covers the slab from the tunnel's north end, and
    // Thunderclap does not reach what is fully covered.
    r.stand(v(78.5, 0.2, 85));
    const start = r.y(slab);
    expect(r.hangs(slab)).toBe(true);
    r.cast();
    r.steps(180);
    expect(r.toppled).toEqual([slab]);
    expect(r.hangs(slab)).toBe(false);
    expect(r.y(slab)).toBeLessThan(start - 2);
  });

  it('AC-4: walking, a sword blow, a stray arrow and a shove leave a chandelier hanging', () => {
    const r = scene('chandelier-room');
    const chandelier = r.id('chandelier');
    const rope = r.id('chandelier-rope');
    const start = r.y(chandelier);
    // Walking about beneath it.
    for (const x of [-6, -4, -2, -4]) r.stand(v(x, 0.2, 0));
    // A sword is a slash and a blunt arrow a little blunt energy; a shove from a hand is a few N·s.
    const hit = (element: 'slash' | 'pierce' | 'blunt' | 'force', target: EntityId, i: number) => {
      applyStimulus(r.sim, {
        shape: { kind: 'contact', target },
        element,
        intensity: i,
        source: r.game.player,
        direction: v(0, 0, 1),
      });
      r.steps(2);
    };
    hit('slash', chandelier, 500);
    hit('pierce', rope, 10); // an arrow that frays, not cuts, the rope
    hit('blunt', chandelier, 25); // a thrown bottle
    hit('blunt', rope, 40);
    hit('force', chandelier, 20); // 20 N·s on 30 kg is 6.7 J
    r.steps(120);
    expect(r.toppled).toEqual([]);
    expect(r.hangs(chandelier)).toBe(true);
    expect(r.y(chandelier)).toBeCloseTo(start, 2);
  });

  it('AC-4: the same shocks leave the tunnel roof slab hanging', () => {
    const r = scene('moorings-watch');
    const slab = r.id('supply-tunnel-slab');
    r.stand(v(78.5, 0.2, 78));
    for (const [element, i] of [
      ['blunt', 60],
      ['force', 30],
    ] as const) {
      applyStimulus(r.sim, {
        shape: { kind: 'contact', target: slab },
        element,
        intensity: i,
        source: r.game.player,
        direction: v(0, 0, 1),
      });
      r.steps(2);
    }
    r.steps(60);
    expect(r.toppled).toEqual([]);
    expect(r.hangs(slab)).toBe(true);
  });
});
