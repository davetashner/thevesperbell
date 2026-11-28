// mw-e06.7 AC-6: eight persistent volumes and four beams active in a stress scene cost the magic sim
// ≤ 1.0 ms per tick p95 on the reference machine.
//
// The scene follows mw-e32.13's perf-combat scene in what it counts (12 creatures, 30 props) but is a
// bare-sim stand-in on a 7 × 6 grid, two mirrors, and the casters: the real scene (Rapier, creature AI,
// scene loader; tests/integration/perf-combat-replay.test.ts) takes seconds to build and step, and this
// bench times the magic sim alone, with mirrors and four beams cast every tick, which the scripted fight
// does not do. Four channelled beams are cast
// again every tick (each traces, bounces off the mirrors, selects what it crosses and applies its
// effect to each), and eight volumes feed the stimulus API every tick.
//
// What is timed is the magic sim: the four beam casts and one World.step() with the spell and volume
// systems. The stimulus system is not in the step: resolving stimuli is the stimulus API's budget
// (sim-stress.bench.ts, mw-e03.30), and its cost depends on what the stimuli are, not on how a spell
// delivered them. The queue the magic sim fills is emptied after each timed tick, untimed, so it never
// grows. Timed with performance.now per tick and read as the p95 of the samples (tinybench has no
// p95); the budget is asserted on every machine, so a CI runner may be a few times slower than the
// reference machine and still pass.
import { describe, expect, test } from 'vitest';
import type { SpellEntry } from '@content/index';
import {
  addProperties,
  BeamEmitterComponent,
  BeamTracer,
  DAMAGE_COMPONENTS,
  giveCombatant,
  installSpells,
  installSpellShapes,
  installSpellVolumes,
  installStimuli,
  LightReceiverComponent,
  makeOptic,
  OpticComponent,
  placeEntity,
  PushConfigComponent,
  registerWorldProperties,
  StimulusQueueComponent,
  TagsComponent,
  World,
  type CastCommand,
  type EntityId,
} from '@sim/index';
import { makeSpell, stimulusOp } from '../../src/sim/magic/testing';

const VOLUMES = 8;
const BEAMS = 4;
const CREATURES = 12;
const PROPS = 30;
const TICKS = 4000;
const WARMUP = 1000;

function at<T>(list: readonly (T | undefined)[], i: number): T {
  const item = list[i];
  if (item === undefined) throw new Error(`no item ${String(i)}`);
  return item;
}

function buildScene() {
  const world = installStimuli(registerWorldProperties(new World<CastCommand>({ seed: 1 })));
  world.register(...DAMAGE_COMPONENTS);
  world.register(BeamEmitterComponent, OpticComponent, LightReceiverComponent, PushConfigComponent);
  world.register(TagsComponent);
  const patch = makeSpell('patch', {
    delivery: { kind: 'touch', reach: 100 },
    effects: [
      {
        op: 'spawnVolume',
        shape: { kind: 'sphere', radius: 5 },
        element: 'cold',
        intensity: 1,
        duration: 100000,
        falloff: 'linear',
      },
    ],
  });
  const lance = makeSpell('lance', {
    delivery: { kind: 'beam', length: 40, width: 0.5, maxBounces: 4 },
    effects: [stimulusOp('light', 1)],
  });
  const spells = new Map<string, SpellEntry>([
    ['patch', patch],
    ['lance', lance],
  ]);
  const pipeline = installSpells(world, { spells: (id) => spells.get(id) });
  installSpellVolumes(world, pipeline);
  installSpellShapes(pipeline, { tracer: new BeamTracer() });

  const thing = (x: number, z: number, creature: boolean): EntityId => {
    const entity = world.spawn();
    addProperties(world, entity, { temperature: 20, flammable: !creature });
    if (creature) giveCombatant(world, entity, { health: 100 });
    placeEntity(world, entity, { x, y: 0.6, z }, 0.5);
    return entity;
  };
  for (let i = 0; i < CREATURES + PROPS; i++) {
    thing((i % 7) * 3 - 9, Math.floor(i / 7) * 3 - 8, i < CREATURES);
  }
  const mirrors = [
    { at: { x: 20, y: 1.2, z: 0 }, normal: { x: -1, y: 0, z: 1 } },
    { at: { x: 20, y: 1.2, z: 20 }, normal: { x: -1, y: 0, z: -1 } },
  ];
  for (const { at, normal } of mirrors) {
    const mirror = world.spawn();
    makeOptic(world, mirror, 'mirror', at, normal, { radius: 3 });
  }
  const casters: EntityId[] = [];
  for (let i = 0; i < Math.max(VOLUMES, BEAMS); i++) casters.push(thing(-14, -8 + i * 4, false));
  world.step();
  for (let i = 0; i < VOLUMES; i++) {
    const caster = at(casters, i);
    const target = thing(-6 + i * 3, -2, false);
    pipeline.cast(world, { caster, spell: 'patch', source: 'free', target });
  }
  world.step();
  const [queue] = world.query(StimulusQueueComponent).ids();
  const drain = (): void => {
    world.set(at([queue], 0), StimulusQueueComponent, { entries: [] });
  };
  const tick = (): void => {
    for (let i = 0; i < BEAMS; i++) {
      pipeline.cast(world, {
        caster: at(casters, i),
        spell: 'lance',
        source: 'free',
        aim: { x: 20, y: 1.2, z: 0 },
      });
    }
    world.step();
  };
  return { tick, drain };
}

describe('spell shapes', () => {
  test('AC-6: 8 persistent volumes and 4 beams cost the magic sim ≤ 1.0 ms per tick p95', () => {
    const { tick, drain } = buildScene();
    const samples: number[] = [];
    for (let i = 0; i < WARMUP + TICKS; i++) {
      const start = performance.now();
      tick();
      const spent = performance.now() - start;
      drain();
      if (i >= WARMUP) samples.push(spent);
    }
    samples.sort((a, b) => a - b);
    const p95 = samples[Math.ceil(0.95 * samples.length) - 1] ?? Infinity;
    expect(p95).toBeLessThanOrEqual(1.0); // milliseconds
  });
});
