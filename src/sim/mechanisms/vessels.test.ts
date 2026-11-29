// Water vessels (mw-e08.6): fill by water stimulus up to capacity, weight follows, nothing else fills.
import { describe, expect, it } from 'vitest';
import { World } from '../core/world';
import { addProperties, readProperty, registerWorldProperties } from '../properties/components';
import { placeEntity } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';
import { applyStimulus, installStimuli, stimulusSystem } from '../stimulus/stimulus';
import type { EntityId } from '../core/component';
import {
  makeWaterVessel,
  vesselFeeds,
  vesselFilled,
  WATER_KG_PER_WETNESS,
  WaterVesselComponent,
  type VesselFilledInfo,
} from './vessels';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

function rig() {
  const world = installStimuli(registerWorldProperties(new World<never>({ seed: 1, hz: 60 })));
  world.addSystem(stimulusSystem());
  vesselFeeds(world);
  const filled: VesselFilledInfo[] = [];
  world.events.on(vesselFilled, (e) => filled.push(e));
  const basin = (capacity: number, at = v(0, 0, 0)): EntityId => {
    const e = world.spawn();
    addProperties(world, e, { weight: 5 });
    makeWaterVessel(world, e, capacity);
    placeEntity(world, e, at, 0.5);
    return e;
  };
  const pour = (
    amount: number,
    options: { element?: 'water' | 'cold'; source?: EntityId | null } = {},
  ) => {
    applyStimulus(world, {
      shape: { kind: 'sphere', center: v(0, 0, 0), radius: 2 },
      element: options.element ?? 'water',
      intensity: amount,
      falloff: 'none',
      ...(options.source === undefined ? {} : { source: options.source }),
    });
    world.step();
  };
  return { world, filled, basin, pour };
}

describe('water vessels (mw-e08.6)', () => {
  it('pours wetness x kg per wetness into the vessel and adds it to the weight', () => {
    const r = rig();
    const basin = r.basin(100);
    r.pour(0.5);
    expect(r.world.get(basin, WaterVesselComponent)).toEqual({
      capacity: 100,
      held: 0.5 * WATER_KG_PER_WETNESS,
    });
    expect(readProperty(r.world, basin, 'weight')).toBe(5 + 0.5 * WATER_KG_PER_WETNESS);
    expect(r.filled).toMatchObject([{ entity: basin, added: 10, held: 10, source: null }]);
  });

  it('stops at capacity, reports nothing once full, and names the sender', () => {
    const r = rig();
    const sender = r.world.spawn();
    const basin = r.basin(25);
    r.pour(1, { source: sender });
    r.pour(1, { source: sender });
    r.pour(1, { source: sender });
    expect(r.world.get(basin, WaterVesselComponent)?.held).toBe(25);
    expect(readProperty(r.world, basin, 'weight')).toBe(30);
    expect(r.filled.map((f) => f.added)).toEqual([20, 5]);
    expect(r.filled[0]?.source).toBe(sender);
  });

  it('ignores other elements, and things that are not vessels', () => {
    const r = rig();
    const basin = r.basin(25);
    const plain = r.world.spawn();
    addProperties(r.world, plain, { weight: 5, wetness: 0, absorbency: 1 });
    placeEntity(r.world, plain, v(1, 0, 0), 0.5);
    r.pour(5, { element: 'cold' });
    expect(r.world.get(basin, WaterVesselComponent)?.held).toBe(0);
    r.pour(0.5);
    expect(readProperty(r.world, plain, 'weight')).toBe(5);
    expect(r.filled).toHaveLength(1);
  });

  it('refuses a vessel with no capacity, and keeps the wetness it already has', () => {
    const r = rig();
    const e = r.world.spawn();
    expect(() => {
      makeWaterVessel(r.world, e, 0);
    }).toThrow(RangeError);
    expect(() => {
      makeWaterVessel(r.world, e, Infinity);
    }).toThrow(RangeError);
    addProperties(r.world, e, { wetness: 0.3 });
    makeWaterVessel(r.world, e, 10);
    expect(readProperty(r.world, e, 'wetness')).toBe(0.3);
    makeWaterVessel(r.world, r.world.spawn(), 10); // the component is registered once, not per vessel
  });

  it('a world with no vessel made leaves water alone and carries no vessel component', () => {
    const r = rig();
    const plain = r.world.spawn();
    addProperties(r.world, plain, { weight: 5, wetness: 0, absorbency: 1 });
    placeEntity(r.world, plain, v(0, 0, 0), 0.5);
    r.pour(0.5);
    expect(r.world.isRegistered(WaterVesselComponent)).toBe(false);
    expect(readProperty(r.world, plain, 'weight')).toBe(5);
    expect(r.filled).toEqual([]);
  });
});
