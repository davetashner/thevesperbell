// Water vessels in saves (mw-e08.27): the vessel component is registered on first use, so a fresh
// world that loads a filled basin must register it from the save.
import {
  addProperties,
  applyStimulus,
  hashWorld,
  installStimuli,
  makeWaterVessel,
  placeEntity,
  readProperty,
  registerWorldProperties,
  stimulusSystem,
  vesselFeeds,
  WaterVesselComponent,
  World,
} from '@sim/index';
import { describe, expect, it } from 'vitest';
import { createGameSaveRegistry } from './sections';

const build = { gameVersion: '0.1.0', buildSha: 'deadbee', contentHash: 'c0ffee' };
const saveOptions = { build, wallClockSavedAt: 1_790_000_000_000 };

function rig(seed: number) {
  const world = installStimuli(registerWorldProperties(new World<never>({ seed, hz: 60 })));
  world.addSystem(stimulusSystem());
  vesselFeeds(world);
  return world;
}

describe('water vessel save', () => {
  it('AC-1: a basin filled by a Wellspring burst keeps held water and weight, and runs hash-identical after load', () => {
    const world = rig(7);
    const basin = world.spawn();
    addProperties(world, basin, { weight: 5 });
    makeWaterVessel(world, basin, 100);
    placeEntity(world, basin, { x: 0, y: 0, z: 0 }, 0.5);
    applyStimulus(world, {
      shape: { kind: 'sphere', center: { x: 0, y: 0, z: 0 }, radius: 2 },
      element: 'water',
      intensity: 0.5,
      falloff: 'none',
    });
    world.step();
    expect(world.get(basin, WaterVesselComponent)?.held).toBe(10);

    const bytes = createGameSaveRegistry().write(world, saveOptions);
    const loaded = rig(7);
    expect(loaded.isRegistered(WaterVesselComponent)).toBe(false);
    expect(createGameSaveRegistry().read(loaded, bytes).ok).toBe(true);

    expect(loaded.get(basin, WaterVesselComponent)).toEqual({ capacity: 100, held: 10 });
    expect(readProperty(loaded, basin, 'weight')).toBe(15);
    expect(hashWorld(loaded)).toBe(hashWorld(world));
    for (let i = 0; i < 30; i += 1) {
      world.step();
      loaded.step();
      expect(hashWorld(loaded)).toBe(hashWorld(world));
    }
  });

  it('AC-2: a world without vessels saves without the component, as before', () => {
    const world = rig(3);
    const bytes = createGameSaveRegistry().write(world, saveOptions);
    expect(world.isRegistered(WaterVesselComponent)).toBe(false);
    const loaded = rig(3);
    expect(createGameSaveRegistry().read(loaded, bytes).ok).toBe(true);
    expect(loaded.isRegistered(WaterVesselComponent)).toBe(false);
    expect(hashWorld(loaded)).toBe(hashWorld(world));
  });
});
