// Floating barks (mw-e09.13): which barks the player gets, how long and how faint each line shows,
// and where it is drawn.
import { describe, expect, it } from 'vitest';
import {
  BarkSpoken,
  PlacementComponent,
  placeEntity,
  World,
  type Bark,
  type EntityId,
} from '@sim/index';
import {
  BARK_FADE_OUT_MS,
  BARK_FAINTEST,
  BARK_HEIGHT_M,
  barkDistanceOpacity,
  barkDurationMs,
  FloatingBarks,
} from './barks';

const W = 800;
const H = 600;

/** A flat projection: x and y map straight to NDC (÷10), z is depth (÷100). */
const project = (p: { x: number; y: number; z: number }) => ({
  x: p.x / 10,
  y: p.y / 10,
  z: p.z / 100,
});

function setup(options: { player?: boolean; placed?: boolean } = {}) {
  const world = new World<never>({ seed: 1, hz: 60 });
  if (options.placed !== false) world.register(PlacementComponent);
  const player = world.spawn();
  const guard = world.spawn();
  world.step();
  if (options.placed !== false) placeEntity(world, player, { x: 0, y: 0, z: 0 });
  let now = 0;
  const barks = new FloatingBarks({
    world,
    player: () => (options.player === false ? undefined : player),
    now: () => now,
  });
  const say = (entity: EntityId, text: string, rangeM = 20) => {
    const bark: Bark = {
      tick: world.tick,
      entity,
      table: 'watch',
      key: 'suspicious.heard',
      line: 0,
      text,
      from: 'unaware',
      to: 'suspicious',
      cause: 'heard',
      rangeM,
    };
    world.events.emit(BarkSpoken, bark);
    world.step();
  };
  const at = (entity: EntityId, x: number, y: number, z: number) => {
    placeEntity(world, entity, { x, y, z });
  };
  const frame = (timeMs: number) => barks.frame(timeMs, project, W, H);
  const clock = (ms: number) => {
    now = ms;
  };
  return { world, player, guard, barks, say, at, frame, clock };
}

describe('floating barks (mw-e09.13)', () => {
  it('shows a heard bark over the speaker’s head, at full strength when near', () => {
    const t = setup();
    t.at(t.guard, 5, 0, 0);
    t.clock(1000);
    t.say(t.guard, "Who's there?");
    expect(t.barks.readout()).toEqual({ heard: 1, showing: ["Who's there?"] });
    // Projected from the guard's feet plus the head height.
    expect(t.frame(1016)).toEqual([
      {
        speaker: t.guard,
        text: "Who's there?",
        x: ((5 / 10 + 1) / 2) * W,
        y: ((1 - BARK_HEIGHT_M / 10) / 2) * H,
        opacity: 1,
      },
    ]);
  });

  it('AC-3: a bark from a speaker 40 m away, beyond its 20 m hearing range, is not shown to the player', () => {
    const t = setup();
    t.at(t.guard, 0, 0, 40);
    t.say(t.guard, "Who's there?");
    expect(t.barks.readout()).toEqual({ heard: 0, showing: [] });
    expect(t.frame(16)).toEqual([]);
    // Walking up afterwards does not bring the missed line back.
    t.at(t.guard, 0, 0, 5);
    expect(t.frame(32)).toEqual([]);
    // The same bark at 19 m is heard.
    t.at(t.guard, 0, 0, 19);
    t.say(t.guard, "Who's there?");
    expect(t.barks.readout().heard).toBe(1);
  });

  it('nobody hears a bark with no player, an unplaced player or an unplaced speaker', () => {
    const none = setup({ player: false });
    none.at(none.guard, 1, 0, 0);
    none.say(none.guard, 'Hm.');
    expect(none.barks.readout().heard).toBe(0);
    const unplaced = setup({ placed: false });
    unplaced.say(unplaced.guard, 'Hm.');
    expect(unplaced.barks.readout().heard).toBe(0);
    const ghost = setup();
    ghost.say(ghost.guard, 'Hm.');
    expect(ghost.barks.readout().heard).toBe(0);
  });

  it('fades with distance: full up to half the range, fainter to the edge, nothing beyond', () => {
    expect(barkDistanceOpacity(0, 20)).toBe(1);
    expect(barkDistanceOpacity(10, 20)).toBe(1);
    expect(barkDistanceOpacity(15, 20)).toBeCloseTo((1 + BARK_FAINTEST) / 2);
    expect(barkDistanceOpacity(20, 20)).toBeCloseTo(BARK_FAINTEST);
    expect(barkDistanceOpacity(20.01, 20)).toBe(0);
    const t = setup();
    t.at(t.guard, 0, 0, 5);
    t.say(t.guard, 'Hm.');
    expect(t.frame(16)[0]?.opacity).toBe(1);
    // The player backs away: the line grows faint, then goes, and comes back if they return in time.
    t.at(t.guard, 0, 0, 15);
    expect(t.frame(32)[0]?.opacity).toBeCloseTo((1 + BARK_FAINTEST) / 2);
    t.at(t.guard, 0, 0, 30);
    expect(t.frame(48)).toEqual([]);
    t.at(t.guard, 0, 0, 5);
    expect(t.frame(64)).toHaveLength(1);
  });

  it('a line lasts longer the longer it is, fades out at the end and is then forgotten', () => {
    expect(barkDurationMs('Hm.')).toBeLessThan(barkDurationMs('Come out. I have a long shift.'));
    const t = setup();
    t.at(t.guard, 3, 0, 0);
    t.clock(500);
    t.say(t.guard, 'Hm.');
    const until = 500 + barkDurationMs('Hm.');
    expect(t.frame(until - BARK_FADE_OUT_MS)[0]?.opacity).toBe(1);
    expect(t.frame(until - BARK_FADE_OUT_MS / 2)[0]?.opacity).toBeCloseTo(0.5);
    expect(t.frame(until)).toEqual([]);
    expect(t.barks.readout()).toEqual({ heard: 1, showing: [] });
  });

  it('keeps one line per speaker, hides lines behind the camera and drops a speaker that is gone', () => {
    const t = setup();
    const second = t.world.spawn();
    t.world.step();
    t.at(t.guard, 2, 0, 0);
    t.at(second, -2, 0, 0);
    t.say(t.guard, 'Hm.');
    t.say(second, 'What was that?');
    t.say(t.guard, 'Must be rats.');
    // Each speaker's latest line, in the order they first spoke.
    expect(t.frame(16).map((m) => [m.speaker, m.text])).toEqual([
      [t.guard, 'Must be rats.'],
      [second, 'What was that?'],
    ]);
    // Behind the camera (|z| > 1 in NDC): hidden, not forgotten.
    const behind = t.barks.frame(32, (p) => ({ ...project(p), z: p.x > 0 ? 1.5 : 0 }), W, H);
    expect(behind.map((m) => m.speaker)).toEqual([second]);
    expect(t.barks.readout().showing).toHaveLength(2);
    // The guard is removed from the world: its line goes with it.
    t.world.destroy(t.guard);
    t.world.step();
    expect(t.frame(48).map((m) => m.speaker)).toEqual([second]);
    expect(t.barks.readout().showing).toEqual(['What was that?']);
  });

  it('shows nothing while the player is gone, and stops listening when disposed', () => {
    const t = setup();
    t.at(t.guard, 2, 0, 0);
    t.say(t.guard, 'Hm.');
    t.world.destroy(t.player);
    t.world.step();
    expect(t.frame(16)).toEqual([]);
    expect(t.barks.readout().showing).toEqual(['Hm.']);
    t.barks.dispose();
    expect(t.barks.readout().showing).toEqual([]);
    t.say(t.guard, 'Hm.');
    expect(t.barks.readout()).toEqual({ heard: 1, showing: [] });
  });
});
