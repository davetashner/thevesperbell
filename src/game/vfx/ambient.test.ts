import { describe, expect, it } from 'vitest';
import {
  AMBIENT_DAY_START,
  AMBIENT_EMBER_EFFECT,
  AMBIENT_NIGHT_START,
  AmbientVfx,
  emberPlacements,
  runsAt,
  scatterAmbient,
  type AmbientPlacement,
  type AmbientScene,
} from './ambient.ts';
import type { VfxSpawnOptions } from './system.ts';

const entity = (n: number) => n;

/** A fake runtime: hands out handles, records calls; `refuse` effects get null. */
function runtime(refuse: readonly string[] = []) {
  let next = 1;
  const live = new Set<number>();
  const spawned: { effect: string; options: VfxSpawnOptions; handle: number }[] = [];
  const stopped: number[] = [];
  const killed: number[] = [];
  return {
    spawned,
    stopped,
    killed,
    live,
    spawn(effect: string, options: VfxSpawnOptions) {
      if (refuse.includes(effect)) return null;
      const handle = next++;
      live.add(handle);
      spawned.push({ effect, options, handle });
      return handle;
    },
    stop(handle: number) {
      stopped.push(handle);
      live.delete(handle);
    },
    kill(handle: number) {
      killed.push(handle);
      live.delete(handle);
    },
    alive: (handle: number) => live.has(handle),
  };
}

describe('runsAt', () => {
  it('runs always effects at any minute, and day or night ones by the clock', () => {
    expect(runsAt('always', 0)).toBe(true);
    expect(runsAt('day', AMBIENT_DAY_START)).toBe(true);
    expect(runsAt('day', AMBIENT_NIGHT_START)).toBe(false);
    expect(runsAt('night', AMBIENT_NIGHT_START)).toBe(true);
    expect(runsAt('night', AMBIENT_DAY_START - 1)).toBe(true);
    expect(runsAt('night', 720)).toBe(false);
  });

  it('runs everything without a clock', () => {
    expect(runsAt('night', undefined)).toBe(true);
    expect(runsAt('day', undefined)).toBe(true);
  });
});

describe('scatterAmbient', () => {
  const scene: AmbientScene = {
    grid: 2,
    ambientVfx: [
      { effect: { id: 'vfx-a' }, at: [1, 2, 3], spread: [4, 0, 1], count: 3, when: 'night' },
      { effect: { id: 'vfx-b' }, at: [0, 0, 0], spread: [0, 0, 0], count: 1, when: 'always' },
    ],
  };

  it('puts the first copy at `at` (grid cells) and the rest inside the spread box', () => {
    const values = [0, 1, 0.5, 0.75, 0.25, 0.5];
    let i = 0;
    const placements = scatterAmbient(scene, () => values[i++ % values.length] ?? 0);
    expect(placements).toHaveLength(4);
    expect(placements[0]).toEqual({
      effect: 'vfx-a',
      position: { x: 2, y: 4, z: 6 },
      when: 'night',
    });
    expect(placements[1]?.position).toEqual({ x: -2, y: 4, z: 6 });
    expect(placements[2]?.position).toEqual({ x: 4, y: 4, z: 6 });
    expect(placements[3]).toEqual({
      effect: 'vfx-b',
      position: { x: 0, y: 0, z: 0 },
      when: 'always',
    });
  });
});

describe('emberPlacements', () => {
  it('derives embers from spawns that burn or are light sources, following each entity', () => {
    const placements = emberPlacements([
      { entity: entity(1), spawn: { properties: { burning: true } } },
      { entity: entity(2), spawn: { properties: {} } },
      { entity: entity(3), spawn: { lightSource: { lit: false } } },
      { entity: entity(4), spawn: {} },
      { entity: entity(5), spawn: { properties: { burning: false } } },
    ]);
    expect(placements).toEqual(
      [1, 3, 5].map((n) => ({ effect: AMBIENT_EMBER_EFFECT, entity: entity(n), when: 'always' })),
    );
  });
});

describe('AmbientVfx', () => {
  const at = { x: 1, y: 2, z: 3 };

  it('spawns placed effects as ambient and keeps them running', () => {
    const vfx = runtime();
    const placements: AmbientPlacement[] = [{ effect: 'vfx-dust', position: at, when: 'always' }];
    const ambient = new AmbientVfx({ vfx, placements, burning: () => false, minute: () => 0 });
    ambient.update();
    ambient.update();
    expect(vfx.spawned).toEqual([
      { effect: 'vfx-dust', options: { position: at, ambient: true }, handle: 1 },
    ]);
    expect(ambient.stats()).toEqual({ placements: 1, running: 1, embers: 0 });
  });

  it('follows the clock: night effects stop at dawn and come back at dusk', () => {
    const vfx = runtime();
    let minute = 0;
    const ambient = new AmbientVfx({
      vfx,
      placements: [{ effect: 'vfx-flies', position: at, when: 'night' }],
      burning: () => false,
      minute: () => minute,
    });
    ambient.update();
    expect(vfx.live.size).toBe(1);
    minute = 720;
    ambient.update();
    expect(vfx.stopped).toEqual([1]);
    expect(ambient.stats().running).toBe(0);
    ambient.update(); // stays off without stopping again
    expect(vfx.stopped).toEqual([1]);
    minute = AMBIENT_NIGHT_START;
    ambient.update();
    expect(vfx.spawned.map((s) => s.handle)).toEqual([1, 2]);
  });

  it('does not read the clock when every effect runs always', () => {
    const vfx = runtime();
    const ambient = new AmbientVfx({
      vfx,
      placements: [{ effect: 'vfx-dust', position: at, when: 'always' }],
      burning: () => false,
      minute: () => {
        throw new Error('read the clock');
      },
    });
    expect(() => {
      ambient.update();
    }).not.toThrow();
  });

  it('AC-2: embers run on an entity while it burns, and again when it is relit', () => {
    const vfx = runtime();
    let burning = true;
    const ambient = new AmbientVfx({
      vfx,
      placements: emberPlacements([{ entity: entity(7), spawn: { properties: { burning } } }]),
      burning: (e) => e === entity(7) && burning,
      minute: () => 0,
    });
    ambient.update();
    expect(vfx.spawned[0]).toMatchObject({
      effect: AMBIENT_EMBER_EFFECT,
      options: { entity: entity(7), ambient: true },
    });
    expect(ambient.stats()).toEqual({ placements: 1, running: 1, embers: 1 });
    burning = false;
    ambient.update();
    expect(vfx.stopped).toEqual([1]);
    burning = true;
    ambient.update();
    expect(vfx.spawned).toHaveLength(2);
  });

  it('spawns again when the runtime ended an effect that is still wanted', () => {
    const vfx = runtime();
    const ambient = new AmbientVfx({
      vfx,
      placements: [{ effect: 'vfx-dust', position: at, when: 'always' }],
      burning: () => false,
      minute: () => 0,
    });
    ambient.update();
    vfx.live.clear();
    ambient.update();
    expect(vfx.spawned.map((s) => s.handle)).toEqual([1, 2]);
  });

  it('does not retry a refused spawn until the effect is wanted afresh', () => {
    const vfx = runtime(['vfx-missing']);
    let minute = 0;
    const ambient = new AmbientVfx({
      vfx,
      placements: [{ effect: 'vfx-missing', position: at, when: 'night' }],
      burning: () => false,
      minute: () => minute,
    });
    const spawn = vfx.spawn.bind(vfx);
    let calls = 0;
    vfx.spawn = (effect, options) => {
      calls++;
      return spawn(effect, options);
    };
    ambient.update();
    ambient.update();
    expect(calls).toBe(1);
    expect(ambient.stats().running).toBe(0);
    minute = 720;
    ambient.update();
    minute = 0;
    ambient.update();
    expect(calls).toBe(2);
  });

  it('dispose kills every running effect', () => {
    const vfx = runtime();
    const ambient = new AmbientVfx({
      vfx,
      placements: [
        { effect: 'vfx-dust', position: at, when: 'always' },
        { effect: 'vfx-flies', position: at, when: 'day' },
      ],
      burning: () => false,
      minute: () => 0,
    });
    ambient.update();
    ambient.dispose();
    expect(vfx.killed).toEqual([1]);
    expect(ambient.stats().running).toBe(0);
  });
});
