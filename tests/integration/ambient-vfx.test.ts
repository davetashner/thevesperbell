// mw-e29.14 on real content, headless on the game's own wiring (createGameWorld): ambient environment
// effects run on the real VfxSystem with the shipped vfx-ambient-* effects. Embers attach to every
// burning light source of Market Green with no per-torch authoring (AC-2) and follow its burning
// property; the scenes' hand-placed dust, fireflies, leaves, fog and drips keep to the clock and to
// the ambient quarter of the particle budget. Drawing them is the e2e's (e2e/ambient-vfx.spec.ts).
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/index';
import { readPhysicsObjectTransform, readSceneTransform } from '@game/scene/index';
import {
  AMBIENT_EMBER_EFFECT,
  AmbientVfx,
  ambientCap,
  emberPlacements,
  scatterAmbient,
  VFX_PARTICLE_CAPS,
  VfxSystem,
} from '@game/vfx/index';
import { readProperty, Rng, setProperty, type EntityId, type Vec3 } from '@sim/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const content = loadGameContent();
const effects = content.all('vfx-effect');
const DT = 1 / 60;

/** A scene loaded as the game loads it, with its ambient effects on the real runtime. */
function ambientScene(sceneId: string, minute: number) {
  const game = createGameWorld<never>(RAPIER, { seed: 1, hz: 60, scene: sceneId });
  const world = game.world;
  const anchor = (entity: EntityId) =>
    readPhysicsObjectTransform(world, entity) ?? readSceneTransform(world, entity);
  const vfx = new VfxSystem({ effects, anchors: anchor, dev: false });
  const scene = content.get('scene', sceneId);
  const rng = Rng.create(1).stream('presentation.ambient-vfx');
  const ambient = new AmbientVfx({
    vfx,
    placements: [
      ...scatterAmbient(scene, () => rng.float()),
      ...emberPlacements(game.scene.spawns),
    ],
    burning: (entity) => world.isAlive(entity) && readProperty(world, entity, 'burning'),
    minute: () => minute,
  });
  const frame = (camera: Vec3, seconds = DT): void => {
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      ambient.update();
      vfx.update(DT, camera);
    }
  };
  return { game, world, vfx, ambient, scene, frame };
}

describe('ambient environment VFX (mw-e29.14)', () => {
  it('AC-2: every burning light source of Market Green gets embers when loaded, none authored', () => {
    const { game, world, vfx, ambient, scene, frame } = ambientScene('briar-glen-green', 720);
    const burning = game.scene.spawns.filter(({ spawn }) => spawn.properties?.burning === true);
    expect(burning.length).toBeGreaterThanOrEqual(7); // the street lanterns and the forge yard
    // No scene entry names the ember effect: they come from the spawns' properties.
    expect(scene.ambientVfx.some((e) => e.effect.id === AMBIENT_EMBER_EFFECT)).toBe(false);
    const lantern = burning.find(({ spawn }) => spawn.id === 'street-lantern-1');
    if (lantern === undefined) throw new Error('no street-lantern-1');
    const at = { x: lantern.spawn.position.x, y: 2, z: lantern.spawn.position.z - 6 };
    frame(at, 1);
    expect(ambient.stats().embers).toBe(burning.length);
    const near = vfx.stats();
    expect(near.particles).toBeGreaterThan(0);

    // Doused, the lantern's embers stop; relit, they come back.
    setProperty(world, lantern.entity, 'burning', false);
    frame(at);
    expect(ambient.stats().embers).toBe(burning.length - 1);
    setProperty(world, lantern.entity, 'burning', true);
    frame(at);
    expect(ambient.stats().embers).toBe(burning.length);
  });

  it('night brings the fireflies, fog and moonlit leaves of Market Green, day its daylight leaves', () => {
    const night = ambientScene('briar-glen-green', 23 * 60);
    const day = ambientScene('briar-glen-green', 12 * 60);
    const centre = { x: 0, y: 2, z: 50 };
    night.frame(centre, 0.5);
    day.frame(centre, 0.5);
    const placed = night.ambient.stats().placements - night.ambient.stats().embers;
    const only = (when: 'day' | 'night') =>
      night.scene.ambientVfx.filter((e) => e.when === when).reduce((n, e) => n + e.count, 0);
    expect(only('night')).toBeGreaterThan(0);
    expect(only('day')).toBeGreaterThan(0); // the daylight leaves (mw-e29.20)
    expect(night.ambient.stats().running - night.ambient.stats().embers).toBe(placed - only('day'));
    expect(day.ambient.stats().running - day.ambient.stats().embers).toBe(placed - only('night'));
  });

  it('AC-1: a night in the Briarwood keeps ambient effects within a quarter of the particle cap', () => {
    const { vfx, ambient, frame } = ambientScene('briarwood', 23 * 60);
    frame({ x: 0, y: 3, z: 110 }, 2); // the hub: leaves, fog and fireflies all around
    expect(ambient.stats().running).toBeGreaterThan(0);
    const stats = vfx.stats();
    expect(stats.particles).toBeGreaterThan(0);
    expect(stats.ambient).toBeGreaterThan(0);
    expect(stats.ambient).toBeLessThanOrEqual(ambientCap(VFX_PARTICLE_CAPS.high));
  });

  it('the Sleeping Ox has dust in its window light and embers over the hearth', () => {
    const { vfx, ambient, frame } = ambientScene('sleeping-ox', 12 * 60);
    frame({ x: 0, y: 2, z: -3 }, 1);
    // A light shaft and three dust motes placed by hand (mw-e29.20); embers over the hearth and the
    // three lanterns, derived.
    expect(ambient.stats()).toEqual({ placements: 8, running: 8, embers: 4 });
    expect(vfx.stats().particles).toBeGreaterThan(0);
  });

  it('every scene ambient entry names a looping effect', () => {
    for (const scene of content.all('scene')) {
      for (const entry of scene.ambientVfx) {
        const effect = content.get('vfx-effect', entry.effect.id);
        expect(effect.loop, `${scene.id}: ${effect.id}`).toBe(true);
      }
    }
  });
});
