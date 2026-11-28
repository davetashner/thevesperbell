// Unstable things (mw-e08.8): a blunt or force shock at or above a hanging thing's `unstable`
// threshold shakes it loose; anything else leaves it hanging. Bodies run on the real deterministic
// Rapier build; the shocks are the stimuli every other rule sends.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { box } from '../character/greybox';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import {
  PhysicsObjectComponent,
  addPhysicsObject,
  installPhysicsObjects,
} from '../physics/objects';
import { RapierPhysics } from '../physics/rapier';
import { addProperties, readProperty, registerWorldProperties } from '../properties/components';
import { installSignals, signalSystem } from '../signals/runtime';
import type { Vec3 } from '../stimulus/shapes';
import { applyStimulus, installStimuli, stimulusSystem } from '../stimulus/stimulus';
import { makeCuttable, suspendFrom, SuspendedComponent } from './ropes';
import { installMechanisms } from './system';
import { shockEnergy, unstableToppled, type UnstableToppled } from './unstable';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function rig() {
  const physics = new RapierPhysics(RAPIER);
  const world = installSignals(
    installStimuli(registerWorldProperties(new World<never>({ seed: 5, hz: 60, physics }))),
  );
  installPhysicsObjects(world);
  physics.add(box(v(-20, -1, -20), v(20, 0, 20)));
  world.addSystem(stimulusSystem()).addSystem(signalSystem());
  installMechanisms(world);
  const toppled: UnstableToppled[] = [];
  world.events.on(unstableToppled, (e) => toppled.push(e));
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) world.step();
  };
  /** A 20 kg weight hanging from a rope at (x, 4), with `unstable` J of give (none: stable). */
  const hang = (x: number, unstable?: number): EntityId => {
    const rope = world.spawn();
    makeCuttable(world, rope, v(x, 4, 0), 2);
    const thing = world.spawn();
    addProperties(world, thing, {
      weight: 20,
      pushable: true, // a force stimulus reaches pushable things (a blunt one reaches `unstable` ones)
      ...(unstable !== undefined && { unstable }),
    });
    world.step();
    addPhysicsObject(world, thing, {
      shape: { kind: 'box', halfExtents: v(0.3, 0.2, 0.3) },
      position: v(x, 1.8, 0),
    });
    world.step();
    suspendFrom(world, thing, rope);
    world.step();
    return thing;
  };
  const shock = (element: 'blunt' | 'force', target: EntityId, intensity: number, source = 9) => {
    applyStimulus(world, {
      shape: { kind: 'contact', target },
      element,
      intensity,
      source,
      direction: v(0, 0, 1),
    });
    world.step();
  };
  const heightOf = (e: EntityId) => world.get(e, PhysicsObjectComponent)?.position.y ?? NaN;
  return { world, toppled, steps, hang, shock, heightOf };
}

describe('unstable things (mw-e08.8)', () => {
  it('shockEnergy reads blunt as joules and force as the kinetic energy of the shove', () => {
    expect(shockEnergy('blunt', 75, 20)).toBe(75);
    expect(shockEnergy('force', 200, 20)).toBe(1000); // 200² / (2 · 20)
    expect(shockEnergy('force', 1, 0)).toBeGreaterThan(1e5); // no weight: finite, huge
  });

  it('a blunt shock at its threshold lets go of a hanging thing, blamed on whoever sent it', () => {
    const r = rig();
    const thing = r.hang(0, 50);
    r.steps(30);
    expect(r.heightOf(thing)).toBeCloseTo(1.8, 2);
    r.shock('blunt', thing, 50, 7);
    expect(r.toppled).toHaveLength(1);
    expect(r.toppled[0]).toMatchObject({ entity: thing, energy: 50, threshold: 50, source: 7 });
    expect(readProperty(r.world, thing, 'suspended')).toBe(false);
    expect(r.world.has(thing, SuspendedComponent)).toBe(false);
    r.steps(60);
    expect(r.heightOf(thing)).toBeLessThan(1);
  });

  it('a force shock shakes it loose by the energy it gives, not by its raw size', () => {
    const r = rig();
    const light = r.hang(0, 500);
    const heavy = r.hang(6, 5000);
    // 200 N·s into 20 kg is 1000 J: past 500 J, short of 5000 J.
    r.shock('force', light, 200);
    r.shock('force', heavy, 200);
    expect(r.toppled.map((e) => e.entity)).toEqual([light]);
    expect(r.toppled[0]?.energy).toBeCloseTo(1000, 3);
    expect(readProperty(r.world, heavy, 'suspended')).toBe(true);
  });

  it('leaves hanging what the shock does not reach the threshold of, and what is not unstable', () => {
    const r = rig();
    const firm = r.hang(0, 500);
    const stable = r.hang(6); // no `unstable`: nothing shakes it loose
    r.shock('blunt', firm, 499);
    r.shock('blunt', stable, 1_000_000);
    r.shock('force', stable, 1_000_000);
    r.steps(60);
    expect(r.toppled).toEqual([]);
    expect(readProperty(r.world, firm, 'suspended')).toBe(true);
    expect(readProperty(r.world, stable, 'suspended')).toBe(true);
    expect(r.heightOf(stable)).toBeCloseTo(1.8, 2);
  });

  it('ignores other elements, and an unstable thing that hangs from nothing', () => {
    const r = rig();
    const thing = r.hang(0, 10);
    applyStimulus(r.world, {
      shape: { kind: 'contact', target: thing },
      element: 'pierce',
      intensity: 1000,
    });
    r.steps(2);
    expect(r.toppled).toEqual([]);
    // A loose unstable thing (never hung) is hit: nothing to let go, nothing reported.
    const loose = r.world.spawn();
    addProperties(r.world, loose, { weight: 5, unstable: 1 });
    r.steps(1);
    r.shock('blunt', loose, 100);
    expect(r.toppled).toEqual([]);
  });
});
