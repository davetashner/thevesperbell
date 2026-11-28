// @vitest-environment happy-dom
// mw-e33.9 AC-3: the perception overlay (sight cones, alert labels, noise rings) is read-only. The
// same scripted run, three fixture guards and a noise every 20 ticks, ends on the same sim state
// hash with the AI debug overlay drawing every frame as with it off.
import { compileCreatures } from '@content/index';
import { loadFixtureContent } from '@content/test-fixtures';
import { markExercised } from '@content/testing';
import { createGameLoop, FakeFrames } from '@game/loop/index';
import {
  buildFactionTable,
  compileBehaviours,
  emitNoise,
  factionSpecFromDef,
  hashWorld,
  installAi,
  installFactions,
  registerCreatureComponents,
  registerSceneComponents,
  spawnCreature,
  World,
} from '@sim/index';
import type { ConsoleHost } from '@tools/console/builtins';
import { createGameHost } from '@tools/console/host';
import { CommandRegistry } from '@tools/console/registry';
import { startAiDebug, type AiDebugSession } from '@tools/ai-debug/start';
import { PerspectiveCamera, Scene } from 'three';
import { describe, expect, it } from 'vitest';

const FRAMES = 240;

function run(overlay: boolean, task: Parameters<typeof markExercised>[0]) {
  markExercised(task, 'creature', 'fixture-guard');
  const content = loadFixtureContent();
  const creatures = compileCreatures(content.all('creature'), content);
  const factions = buildFactionTable(content.all('faction').map(factionSpecFromDef));
  const world = installFactions(
    registerCreatureComponents(registerSceneComponents(new World<never>({ seed: 9 }))),
  );
  installAi(world, { behaviours: compileBehaviours(content.all('behaviour')) });
  for (const x of [-3, 0, 3]) {
    const spawned = spawnCreature(
      world,
      { creatures, factions },
      { creature: 'fixture-guard', at: { x, y: 0, z: -8 } },
    );
    expect(spawned.ok).toBe(true);
  }
  const registry = new CommandRegistry<ConsoleHost>(
    createGameHost({
      world,
      submit: () => undefined,
      player: () => undefined,
      spawnables: [],
      bookmarks: () => new Map(),
      scenes: [],
      loadScene: () => undefined,
      loop: { timeScale: 1 },
    }),
  );
  const frames = new FakeFrames(1000);
  const ref: { session?: AiDebugSession } = {};
  let drawn = 0;
  const { loop } = createGameLoop({
    world,
    sources: { now: frames.now, scheduler: frames, visibility: frames },
    simPaused: () => ref.session?.held() === true,
    draw: () => {
      ref.session?.frame();
      drawn++;
    },
    warn: () => undefined,
  });
  const root = document.createElement('div');
  document.body.append(root);
  const session = startAiDebug({
    world,
    loop,
    registry,
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    root,
    pointerLocked: () => false,
  });
  ref.session = session;
  if (overlay) expect(registry.execute('ai.debug on').ok).toBe(true);
  loop.start();
  let rings = 0;
  for (let i = 0; i < FRAMES; i++) {
    if (i % 20 === 0) {
      emitNoise(world, { position: { x: 0, y: 0, z: -4 }, loudness: 70, kind: 'pot' });
    }
    frames.frame(1000 / 60);
    rings = Math.max(rings, session.overlay.stats().noises);
  }
  const result = { hash: hashWorld(world), tick: world.tick, drawn, rings };
  session.dispose();
  return result;
}

describe('perception overlay is read-only (mw-e33.9)', () => {
  it('AC-3: the same run with the overlay on and off ends on the same state hash', ({ task }) => {
    const off = run(false, task);
    const on = run(true, task);
    expect(off.rings).toBe(0);
    expect(on.rings).toBeGreaterThan(0); // it really drew noise rings
    expect(on.drawn).toBe(off.drawn);
    expect(on.tick).toBe(off.tick);
    expect(on.tick).toBeGreaterThan(0);
    expect(on.hash).toBe(off.hash);
  });
});
