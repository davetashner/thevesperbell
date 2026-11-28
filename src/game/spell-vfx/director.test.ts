import { describe, expect, it } from 'vitest';
import type { SpellEntry } from '@content/index';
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
import { NO_SPELL_VFX, type ResolvedSpellVfx } from './library.ts';
import { ShapeVfxDirector, type ShapeVfxPlayer } from './director.ts';
import { AREA_HOLD_SECONDS, BEAM_HOLD_SECONDS, type AreaPlan } from './shapes.ts';

const CASTER: EntityId = 1;
const at = (x: number, z: number): Vec3 => ({ x, y: 0, z });

const spell = (delivery: unknown): SpellEntry => ({ id: 'x', delivery }) as unknown as SpellEntry;
const SPELLS: Record<string, SpellEntry> = {
  nova: spell({ kind: 'aoe', shape: { kind: 'sphere', radius: 4 } }),
  frost: spell({ kind: 'aoe', shape: { kind: 'cone', length: 6, angle: 60 } }),
  bolt: spell({ kind: 'projectile' }),
  ray: spell({ kind: 'beam' }),
  quiet: spell({ kind: 'aoe', shape: { kind: 'sphere', radius: 1 } }),
};
const WITH_AREA = {
  ...NO_SPELL_VFX,
  area: { growSeconds: 0.5 },
  beam: {},
} as unknown as ResolvedSpellVfx;
const SILENT = NO_SPELL_VFX;

function rig(options: { refuse?: boolean } = {}) {
  const { refuse = false } = options;
  const events = new EventBus();
  const shapes: { plan: AreaPlan; pulses: number; stopped: boolean }[] = [];
  const paths: { runs: { from: Vec3; to: Vec3 }[]; retraces: number; stopped: boolean }[] = [];
  const player: ShapeVfxPlayer = {
    shape: (vfx, plan) => {
      if (vfx.area === undefined || refuse) return undefined;
      const live = { plan, pulses: 0, stopped: false };
      shapes.push(live);
      return { pulse: () => live.pulses++, stop: () => (live.stopped = true) };
    },
    beamPath: (vfx, runs) => {
      if (vfx.beam === undefined) return undefined;
      const live = { runs: [...runs], retraces: 0, stopped: false };
      paths.push(live);
      return {
        retrace: (next) => {
          live.runs = [...next];
          live.retraces++;
        },
        stop: () => (live.stopped = true),
      };
    },
  };
  const director = new ShapeVfxDirector({
    events,
    player,
    spells: (id) => SPELLS[id],
    resolve: (entry) => (entry === SPELLS['quiet'] ? SILENT : WITH_AREA),
  });
  const hit = (spellId: string, target: EntityId | null, point: Vec3, facing?: Vec3) => {
    events.emit(SpellHit, {
      tick: 1,
      caster: CASTER,
      spell: spellId,
      delivery: 9,
      target,
      point,
      ...(facing === undefined ? {} : { facing }),
    });
    events.flush();
  };
  return { events, director, shapes, paths, hit };
}

describe('shape VFX director (mw-e06.26)', () => {
  it('AC-1: an aoe sphere draws a ring at its radius on the point hit, then closes after its hold', () => {
    const { director, shapes, hit } = rig();
    hit('nova', null, at(3, 4));
    expect(shapes[0]?.plan).toEqual({ kind: 'ring', centre: at(3, 4), radius: 4 });
    director.update(0.5 + AREA_HOLD_SECONDS - 0.1);
    expect(shapes[0]?.stopped).toBe(false);
    director.update(0.2);
    expect(shapes[0]?.stopped).toBe(true);
    expect(director.live).toBe(0);
  });

  it('AC-1: a creature reached is not the point; only the point draws, once', () => {
    const { shapes, hit } = rig();
    hit('nova', 5, at(1, 1));
    expect(shapes).toHaveLength(0);
  });

  it('AC-2: an aoe cone draws along the facing its hit carries, flattened, whoever cast it', () => {
    const { shapes, hit } = rig();
    hit('frost', null, at(0, 0), { x: 1, y: 0, z: 0 });
    expect(shapes[0]?.plan).toMatchObject({
      kind: 'cone',
      direction: { x: 1, y: 0, z: 0 },
      length: 6,
    });
    const halfAngle = shapes[0]?.plan.kind === 'cone' ? shapes[0].plan.halfAngle : 0;
    expect(halfAngle).toBeCloseTo(Math.PI / 6);
  });

  it('AC-3: an NPC caster 7 casting frost draws its cone along its own facing, not north', () => {
    const { shapes, events } = rig();
    events.emit(SpellHit, {
      tick: 1,
      caster: 7,
      spell: 'frost',
      delivery: 9,
      target: null,
      point: at(2, 2),
      facing: { x: 0, y: 0, z: 1 },
    });
    events.flush();
    expect(shapes[0]?.plan).toMatchObject({ direction: { x: 0, y: 0, z: 1 } });
  });

  it('AC-4: a cone hit with no facing (an older event) falls back to north', () => {
    const { shapes, hit } = rig();
    hit('frost', null, at(0, 0));
    expect(shapes[0]?.plan).toMatchObject({ direction: { x: 0, y: 0, z: -1 } });
  });

  it('a player that declines to draw leaves nothing held', () => {
    const { director, hit } = rig({ refuse: true });
    hit('nova', null, at(0, 0));
    expect(director.live).toBe(0);
  });

  it('draws nothing for spells that are not aoe, are unknown, or have no area slot', () => {
    const { shapes, hit } = rig();
    hit('bolt', null, at(0, 0));
    hit('missing', null, at(0, 0));
    hit('quiet', null, at(0, 0));
    expect(shapes).toHaveLength(0);
  });

  it('AC-3: a beam draws one run per reflected segment, once its cast names the spell', () => {
    const { events, director, paths } = rig();
    const segments = [0, 1, 2].map((i) => ({ from: at(i, 0), to: at(i + 1, 0) }));
    events.emit(SpellBeamTraced, {
      tick: 1,
      caster: CASTER,
      delivery: 7,
      width: 0.2,
      segments: segments as never,
      end: 'range',
      bounces: 2,
    });
    events.flush();
    expect(paths).toHaveLength(0); // no cast yet: the spell is unknown
    events.emit(SpellCast, {
      tick: 1,
      caster: CASTER,
      spell: 'ray',
      source: 'known',
      delivery: 7,
      deliveryKind: 'beam',
    });
    events.flush();
    expect(paths[0]?.runs).toHaveLength(3); // bounces + 1
    director.update(BEAM_HOLD_SECONDS + 0.01);
    expect(paths[0]?.stopped).toBe(true);
  });

  it('AC-3: a retrace of the same delivery moves its drawings and renews the hold', () => {
    const { events, director, paths } = rig();
    const trace = (n: number) => {
      events.emit(SpellBeamTraced, {
        tick: 1,
        caster: CASTER,
        delivery: 7,
        width: 0.2,
        segments: Array.from({ length: n }, () => ({ from: at(0, 0), to: at(0, 1) })) as never,
        end: 'range',
        bounces: n - 1,
      });
    };
    trace(1);
    events.emit(SpellCast, {
      tick: 1,
      caster: CASTER,
      spell: 'ray',
      source: 'known',
      delivery: 7,
      deliveryKind: 'beam',
    });
    events.flush();
    director.update(BEAM_HOLD_SECONDS - 0.1);
    trace(2);
    events.flush();
    director.update(BEAM_HOLD_SECONDS - 0.1); // would have closed without the renewal
    expect(paths[0]?.stopped).toBe(false);
    expect([paths.length, paths[0]?.retraces, paths[0]?.runs.length]).toEqual([1, 1, 2]);
  });

  it('a trace whose spell has no beam slot, or is unknown, draws nothing and does not linger', () => {
    const { events, director, paths } = rig();
    for (const [delivery, id] of [
      [1, 'gone'],
      [2, 'quiet'],
    ] as const) {
      events.emit(SpellBeamTraced, {
        tick: 1,
        caster: CASTER,
        delivery,
        width: 0.2,
        segments: [] as never,
        end: 'range',
        bounces: 0,
      });
      events.emit(SpellCast, {
        tick: 1,
        caster: CASTER,
        spell: id,
        source: 'known',
        delivery,
        deliveryKind: 'beam',
      });
    }
    events.flush();
    expect(paths).toHaveLength(0);
    director.update(0.1);
    expect(director.live).toBe(0);
    // A cast with no trace waiting is ignored, and a trace never waits past its tick.
    events.emit(SpellBeamTraced, {
      tick: 2,
      caster: CASTER,
      delivery: 3,
      width: 0.2,
      segments: [] as never,
      end: 'range',
      bounces: 0,
    });
    events.flush();
    director.update(0.1);
    events.emit(SpellCast, {
      tick: 3,
      caster: CASTER,
      spell: 'ray',
      source: 'known',
      delivery: 3,
      deliveryKind: 'beam',
    });
    events.flush();
    expect(paths).toHaveLength(0);
  });

  const volume = (events: EventBus, id: EntityId, shape: unknown) => {
    events.emit(SpellVolumeSpawned, {
      tick: 1,
      volume: id,
      caster: CASTER,
      element: 'heat',
      shape: shape as never,
    });
    events.flush();
  };

  it('AC-4: a volume lingers as a ring, pulses once per tick, and closes when it expires', () => {
    const { events, director, shapes, hit } = rig();
    hit('nova', null, at(0, 0)); // names the caster's spell
    director.update(10); // the instant ring is gone; the volume's is not yet drawn
    volume(events, 20, { kind: 'sphere', center: at(2, 2), radius: 3 });
    expect(shapes[1]?.plan).toEqual({ kind: 'ring', centre: at(2, 2), radius: 3 });
    for (let tick = 0; tick < 6; tick++) {
      events.emit(SpellVolumeTicked, { tick, volume: 20, caster: CASTER });
    }
    events.emit(SpellVolumeTicked, { tick: 7, volume: 99, caster: CASTER }); // not ours
    events.flush();
    expect(shapes[1]?.pulses).toBe(6);
    director.update(60); // a volume has no hold
    expect(shapes[1]?.stopped).toBe(false);
    events.emit(SpellVolumeExpired, { tick: 9, volume: 20, caster: CASTER });
    events.emit(SpellVolumeExpired, { tick: 9, volume: 98, caster: CASTER });
    events.flush();
    expect(shapes[1]?.stopped).toBe(true);
    expect(director.live).toBe(0);
  });

  it('AC-4: a volume draws the plan of its stimulus shape; shapes it cannot draw are skipped', () => {
    const { events, shapes, hit } = rig();
    hit('nova', null, at(0, 0));
    volume(events, 1, { kind: 'box', center: at(0, 0), halfExtents: { x: 2, y: 0.5, z: 2 } });
    volume(events, 2, { kind: 'point', at: at(0, 0) });
    volume(events, 3, { kind: 'capsule', from: at(0, 0), to: at(0, -4), radius: 1 });
    expect(shapes.slice(1).map((s) => s.plan.kind)).toEqual(['ring', 'strip']);
  });

  it('a volume of an unknown caster, or a spell with no area slot, draws nothing', () => {
    const { events, shapes, hit } = rig();
    volume(events, 1, { kind: 'sphere', center: at(0, 0), radius: 1 }); // no spell seen yet
    hit('quiet', 7, at(0, 0));
    volume(events, 2, { kind: 'sphere', center: at(0, 0), radius: 1 });
    expect(shapes).toHaveLength(0);
  });

  it('AC-6: dispose closes every live drawing and stops listening, mid-flight', () => {
    const { events, director, shapes, paths, hit } = rig();
    hit('nova', null, at(0, 0)); // held ring
    volume(events, 5, { kind: 'sphere', center: at(0, 0), radius: 2 }); // lingering ring
    events.emit(SpellBeamTraced, {
      tick: 1,
      caster: CASTER,
      delivery: 7,
      width: 0.2,
      segments: [{ from: at(0, 0), to: at(0, 1) }] as never,
      end: 'range',
      bounces: 0,
    });
    events.emit(SpellCast, {
      tick: 1,
      caster: CASTER,
      spell: 'ray',
      source: 'known',
      delivery: 7,
      deliveryKind: 'beam',
    });
    events.flush();
    expect(director.live).toBe(3);
    director.dispose();
    expect(shapes.every((s) => s.stopped)).toBe(true);
    expect(paths[0]?.stopped).toBe(true);
    expect(director.live).toBe(0);
    hit('nova', null, at(1, 1)); // after dispose: nothing listens
    expect(shapes).toHaveLength(2);
  });
});
