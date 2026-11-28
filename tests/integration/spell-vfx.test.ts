// mw-e29.10: spell VFX slots through the real pieces, headless: the real VfxSystem spawns the tinted
// particle effects, and the real Three.js objects of the ring and the beam (src/render/spell-vfx) are
// built and moved; only the GPU is missing, so shader compilation is the e2e's (e2e/spell-vfx.spec.ts).
import { Box3, Scene, Vector3, type Mesh, type Object3D, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/game-content';
import { ShapeVfxDirector, SpellVfxLibrary, SpellVfxPlayer } from '@game/spell-vfx/index';
import { VfxSystem } from '@game/vfx/index';
import { MagicMaterials } from '@render/magic-materials/index';
import { SpellVfxView } from '@render/spell-vfx/index';
import {
  EventBus,
  SpellBeamTraced,
  SpellCast,
  SpellHit,
  SpellVolumeExpired,
  SpellVolumeSpawned,
  SpellVolumeTicked,
  type EntityId,
  type Vec3,
} from '@sim/index';
import type { SpellEntry } from '@content/index';
import { PULSE_DEPTH } from '@render/spell-vfx/rules';

const content = loadGameContent();
const library = new SpellVfxLibrary(content.all('spell-vfx-template'), content.all('vfx-effect'));
const BLOCK = library.resolve({
  castWindup: { template: 'svt-windup-gather' },
  area: { template: 'svt-area-rune-ring' },
  beam: { template: 'svt-beam-stream' },
});

const CASTER: EntityId = 7;
const places = new Map<EntityId, Vec3>([[CASTER, { x: 0, y: 1.3, z: 0 }]]);

function stage(reducedMotion = false) {
  const scene = new Scene();
  const magic = new MagicMaterials({ renderer: {} as WebGLRenderer, tier: 'high' });
  const view = new SpellVfxView(scene, magic, () => reducedMotion);
  const vfx = new VfxSystem({
    effects: [...content.all('vfx-effect'), ...library.derivedEffects()],
    anchors: (entity) => {
      const position = places.get(entity);
      return position && { position };
    },
    dev: false,
  });
  const player = new SpellVfxPlayer({
    vfx,
    anchors: (entity) => {
      const position = places.get(entity);
      return position && { position };
    },
    surfaces: view,
  });
  return { scene, magic, view, vfx, player };
}

const named = (scene: Scene, name: string): Object3D[] => {
  const found: Object3D[] = [];
  scene.traverse((o) => {
    if (o.name === name) found.push(o);
  });
  return found;
};

describe('spell VFX slots, headless (mw-e29.10)', () => {
  it('AC-2: an area spell of radius 4 m renders a ring 4 m in radius once it has grown', () => {
    const { scene, view, player } = stage();
    const centre = { x: 10, y: 0, z: -5 };
    player.area(BLOCK, centre, 4);
    const [decal] = named(scene, 'magic:rune-decal') as Mesh[];
    if (decal === undefined) throw new Error('no ring was drawn');
    view.update(0.1);
    const growing = new Box3().setFromObject(decal).getSize(new Vector3());
    expect(growing.x).toBeLessThan(8); // still opening
    view.update(1); // past its 0.5 s grow time
    decal.updateMatrixWorld(true);
    const box = new Box3().setFromObject(decal);
    const size = box.getSize(new Vector3());
    expect(size.x).toBeCloseTo(8, 6); // a 4 m radius: 8 m across, never more
    expect(size.z).toBeCloseTo(8, 6);
    expect(size.y).toBeCloseTo(0, 6); // lies flat
    const middle = box.getCenter(new Vector3());
    expect([middle.x, middle.z]).toEqual([centre.x, centre.z]);
  });

  it('AC-2: reduced motion shows the ring at its full radius at once', () => {
    const { scene, player } = stage(true);
    player.area(BLOCK, { x: 0, y: 0, z: 0 }, 4);
    const [decal] = named(scene, 'magic:rune-decal') as Mesh[];
    if (decal === undefined) throw new Error('no ring was drawn');
    decal.updateMatrixWorld(true);
    expect(new Box3().setFromObject(decal).getSize(new Vector3()).x).toBeCloseTo(8, 6);
  });

  it('AC-3: the beam start follows the cast socket every frame, as the caster moves', () => {
    const { scene, view, player } = stage();
    places.set(CASTER, { x: 0, y: 1.3, z: 0 });
    player.beam(
      BLOCK,
      { entity: CASTER, socket: 'hand-r' },
      { position: { x: 0, y: 1.3, z: -10 } },
    );
    const [beam] = named(scene, 'spell:beam');
    if (beam === undefined) throw new Error('no beam was drawn');
    // The strip's start end: its centre moved back half its length along the beam.
    const start = (): Vector3 => {
      beam.updateMatrixWorld(true);
      return new Vector3(-0.5, 0, 0).applyMatrix4(beam.matrixWorld);
    };
    const near = (at: number[]): void => {
      const got = start();
      at.forEach((n, i) => {
        expect([got.x, got.y, got.z][i]).toBeCloseTo(n, 5);
      });
    };
    near([0, 1.3, 0]);
    for (const x of [1, 2.5, 4]) {
      places.set(CASTER, { x, y: 1.3, z: 0 });
      player.update();
      view.update(1 / 60);
      near([x, 1.3, 0]);
    }
    expect(view.drawn.beams).toBe(1);
  });

  it('a spell cast through the real VfxSystem spawns its tinted effect; drawings close on stop', () => {
    const { scene, view, vfx, player } = stage();
    expect(vfx.has('vfx-spell-windup-motes~8b5cf6')).toBe(true);
    const windup = player.castWindup(BLOCK, { entity: CASTER });
    vfx.update(0.1, { x: 0, y: 0, z: 0 });
    expect(vfx.stats().particles).toBeGreaterThan(0);
    windup?.stop();
    const ring = player.area(BLOCK, { x: 0, y: 0, z: 0 }, 2);
    const beam = player.beam(BLOCK, { entity: CASTER }, { position: { x: 0, y: 1, z: -4 } });
    expect(view.drawn).toEqual({ rings: 1, beams: 1 });
    ring?.stop();
    beam?.stop();
    expect(view.drawn).toEqual({ rings: 0, beams: 0 });
    expect(view.active).toBe(false);
    expect(named(scene, 'spell:beam')).toEqual([]);
  });

  it('a zero-length beam is hidden rather than drawn degenerate', () => {
    const { scene, player } = stage();
    places.set(CASTER, { x: 0, y: 1, z: 0 });
    player.beam(BLOCK, { entity: CASTER }, { position: { x: 0, y: 1, z: 0 } });
    expect(named(scene, 'spell:beam')[0]?.visible).toBe(false);
  });
});

describe('new spell shapes drawn from sim events, headless (mw-e06.26)', () => {
  const entry = (delivery: unknown): SpellEntry => ({ id: 's', delivery }) as unknown as SpellEntry;
  const SPELLS: Record<string, SpellEntry> = {
    nova: entry({ kind: 'aoe', shape: { kind: 'sphere', radius: 4 } }),
    frost: entry({ kind: 'aoe', shape: { kind: 'cone', length: 6, angle: 60 } }),
    ray: entry({ kind: 'beam' }),
  };

  function shapes(reducedMotion = false) {
    const base = stage(reducedMotion);
    const events = new EventBus();
    const director = new ShapeVfxDirector({
      events,
      player: base.player,
      spells: (id) => SPELLS[id],
      resolve: () => BLOCK,
    });
    const hit = (spell: string, point: Vec3) => {
      events.emit(SpellHit, {
        tick: 1,
        caster: CASTER,
        spell,
        delivery: 3,
        target: null,
        point,
        facing: { x: 1, y: 0, z: 0 },
      });
      events.flush();
    };
    return { ...base, events, director, hit };
  }

  const sizeOf = (object: Object3D): Vector3 => {
    object.updateMatrixWorld(true);
    return new Box3().setFromObject(object).getSize(new Vector3());
  };

  it('AC-2: a frost cone is drawn 6 m long, 60 degrees wide, pointing where the hit says it was aimed', () => {
    const { scene, view, hit } = shapes();
    hit('frost', { x: 2, y: 0, z: 2 });
    const [cone] = named(scene, 'spell:cone') as Mesh[];
    if (cone === undefined) throw new Error('no cone was drawn');
    view.update(1); // grown
    const size = sizeOf(cone);
    expect(size.x).toBeCloseTo(6, 5); // the reach, along +x
    expect(size.z).toBeCloseTo(2 * 6 * Math.sin(Math.PI / 6), 1); // the chord of a 60 degree arc
    expect(size.y).toBeCloseTo(0, 6);
    const middle = new Box3().setFromObject(cone).getCenter(new Vector3());
    expect(middle.x).toBeGreaterThan(2); // opens away from the apex, toward +x
    expect(middle.z).toBeCloseTo(2, 5);
  });

  it('AC-3: a beam bouncing twice is drawn as three runs and all close after its hold', () => {
    const { scene, view, events, director } = shapes();
    const at = (x: number, z: number): Vec3 => ({ x, y: 1.2, z });
    const white = { x: 1, y: 1, z: 1 };
    const run = (from: Vec3, to: Vec3) => ({ from, to, intensity: 1, colour: white });
    events.emit(SpellBeamTraced, {
      tick: 1,
      caster: CASTER,
      delivery: 11,
      width: 0.1,
      segments: [run(at(0, 0), at(0, -6)), run(at(0, -6), at(4, -6)), run(at(4, -6), at(4, 0))],
      end: 'range',
      bounces: 2,
    });
    events.emit(SpellCast, {
      tick: 1,
      caster: CASTER,
      spell: 'ray',
      source: 'known',
      delivery: 11,
      deliveryKind: 'beam',
    });
    events.flush();
    expect(named(scene, 'spell:beam')).toHaveLength(3);
    expect(view.drawn.beams).toBe(3);
    director.update(1);
    expect(view.drawn.beams).toBe(0);
    expect(named(scene, 'spell:beam')).toEqual([]);
  });

  it('AC-4: a volume ring lingers at its radius, dips once per tick and closes on expiry', () => {
    const { scene, view, events, director, hit } = shapes();
    hit('nova', { x: 0, y: 0, z: 0 });
    director.update(10); // the instant ring is done
    events.emit(SpellVolumeSpawned, {
      tick: 1,
      volume: 40,
      caster: CASTER,
      element: 'heat',
      shape: { kind: 'sphere', center: { x: 5, y: 0, z: 5 }, radius: 3 },
    });
    events.flush();
    const [ring] = named(scene, 'magic:rune-decal');
    if (ring === undefined) throw new Error('no ring was drawn');
    view.update(1);
    expect(sizeOf(ring).x).toBeCloseTo(6, 5);
    events.emit(SpellVolumeTicked, { tick: 2, volume: 40, caster: CASTER });
    events.flush();
    view.update(0); // takes the dip at once
    expect(sizeOf(ring).x).toBeCloseTo(6 * (1 - PULSE_DEPTH), 5); // inward only
    view.update(1);
    expect(sizeOf(ring).x).toBeCloseTo(6, 5); // settled back, never past its radius
    events.emit(SpellVolumeExpired, { tick: 9, volume: 40, caster: CASTER });
    events.flush();
    expect(view.drawn.rings).toBe(0);
  });

  it('AC-5: in reduced motion the volume ring is full size at once and never dips', () => {
    const { scene, view, events, director, hit } = shapes(true);
    hit('nova', { x: 0, y: 0, z: 0 });
    director.update(10);
    events.emit(SpellVolumeSpawned, {
      tick: 1,
      volume: 40,
      caster: CASTER,
      element: 'heat',
      shape: { kind: 'sphere', center: { x: 0, y: 0, z: 0 }, radius: 3 },
    });
    events.emit(SpellVolumeTicked, { tick: 2, volume: 40, caster: CASTER });
    events.flush();
    const [ring] = named(scene, 'magic:rune-decal');
    if (ring === undefined) throw new Error('no ring was drawn');
    expect(sizeOf(ring).x).toBeCloseTo(6, 5);
    view.update(0);
    expect(sizeOf(ring).x).toBeCloseTo(6, 5);
  });

  it('AC-6: disposing mid-flight (an area swap) frees every drawing, and later events draw nothing', () => {
    const { scene, view, events, director, hit } = shapes();
    hit('nova', { x: 0, y: 0, z: 0 });
    hit('frost', { x: 0, y: 0, z: 0 });
    events.emit(SpellVolumeSpawned, {
      tick: 1,
      volume: 41,
      caster: CASTER,
      element: 'heat',
      shape: { kind: 'sphere', center: { x: 0, y: 0, z: 0 }, radius: 2 },
    });
    events.flush();
    expect(view.drawn.rings).toBe(3);
    director.dispose();
    view.dispose();
    expect(view.drawn).toEqual({ rings: 0, beams: 0 });
    expect(named(scene, 'magic:rune-decal')).toEqual([]);
    expect(named(scene, 'spell:cone')).toEqual([]);
    hit('nova', { x: 0, y: 0, z: 0 });
    expect(view.drawn.rings).toBe(0);
  });
});
