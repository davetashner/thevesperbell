// A lift's travel loop (mw-e42.27): started, kept and stopped on the lift's own events, on a real sim
// world with a lift riding between two stops, plus the shipped lift cue sheet for the one-shots.

import { describe, expect, it, vi } from 'vitest';
import type { CaptionTrigger, PlayOptions } from '@audio/index';
import { gameSoundRegistry } from '@audio/index';
import { loadGameContent } from '@content/index';
import {
  callLift,
  InMemoryColliderSink,
  installMechanisms,
  installSignals,
  installStimuli,
  LiftComponent,
  liftResting,
  makeLift,
  placeEntity,
  registerSceneComponents,
  registerWorldProperties,
  setPlacementCentre,
  World,
  type EntityId,
} from '@sim/index';
import { AudioCueBridge } from '../cues/audio-bridge.ts';
import {
  attachLiftCues,
  LIFT_LOOP_CAPTION,
  LIFT_LOOP_CUE,
  LIFT_LOOP_FADE_SECONDS,
  LIFT_LOOP_PITCH,
  LIFT_LOOP_PRIORITY,
  LIFT_LOOP_VOLUME,
  readLiftSound,
  type LiftCueOptions,
} from './lift-cues.ts';

const content = loadGameContent();

interface Played {
  readonly cue: string;
  readonly options: PlayOptions;
  readonly stop: ReturnType<typeof vi.fn>;
}

/** A world with a 2 m square platform that rides between `low` (0 m) and `high` (4 m) at 2 m/s. */
function setup(wiring: { audible?: boolean; captions?: boolean; positions?: boolean } = {}) {
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 5 })))),
  );
  installMechanisms(world, { colliders: new InMemoryColliderSink() });
  const lift = world.spawn();
  makeLift(
    world,
    lift,
    { x: 0, y: 0, z: 0 },
    {
      parts: [{ min: { x: -1, y: -0.2, z: -1 }, max: { x: 1, y: 0, z: 1 }, solid: true }],
      stops: [
        { id: 'low', height: 0 },
        { id: 'high', height: 4 },
      ],
      speed: 2,
      start: 'high',
    },
  );
  const played: Played[] = [];
  const captions: CaptionTrigger[] = [];
  const options: LiftCueOptions = {
    events: world.events,
    play: (cue, playOptions) => {
      if (wiring.audible === false) return null;
      const stop = vi.fn();
      played.push({ cue, options: playOptions, stop });
      return { stop };
    },
    ...(wiring.captions !== false && { caption: (caption) => captions.push(caption) }),
    ...(wiring.positions !== false && {
      positionOf: (entity) => readLiftSound(world, entity)?.position,
    }),
  };
  const cues = attachLiftCues(options);
  const steps = (n: number): void => {
    for (let i = 0; i < n; i++) {
      world.step();
      cues.refresh();
    }
  };
  /** Steps until the lift rests (at most 600 ticks). */
  const settle = (): void => {
    for (let i = 0; i < 600; i++) {
      steps(1);
      const own = world.get(lift, LiftComponent);
      if (own !== undefined && liftResting(own)) return;
    }
    throw new Error('the lift never came to rest');
  };
  /** A person standing with their feet at `y`, a third of the body over the platform's edge. */
  const person = (y: number): EntityId => {
    const entity = world.spawn();
    placeEntity(world, entity, { x: 1.2, y, z: 0 }, 0.35);
    setPlacementCentre(world, entity, { x: 0, y: 0.9, z: 0 }, 0.9);
    return entity;
  };
  const height = (): number => world.get(lift, LiftComponent)?.height ?? Number.NaN;
  return { world, lift, cues, played, captions, steps, settle, person, height };
}

describe('a lift’s travel loop (mw-e42.27)', () => {
  it('AC-1: one loop starts on the cage when it sets off, with its caption, and stops when it arrives', () => {
    const { world, lift, cues, played, captions, steps, settle, height } = setup();
    callLift(world, lift, 'low');
    steps(2);
    expect(played.map((p) => p.cue)).toEqual([LIFT_LOOP_CUE]);
    expect(played[0]?.options).toEqual({
      entity: lift,
      position: { x: 0, y: 4, z: 0 },
      pitch: LIFT_LOOP_PITCH,
      volume: LIFT_LOOP_VOLUME,
      priority: LIFT_LOOP_PRIORITY,
    });
    expect(cues.travelling()).toEqual([lift]);
    // The caption is reported from the cage as it goes, so it stays up and moves with it.
    steps(30);
    const last = captions.at(-1);
    expect(last).toMatchObject({ stringId: LIFT_LOOP_CAPTION, source: `e${String(lift)}` });
    expect(last?.position.y).toBeCloseTo(height(), 6);
    expect(last?.position.y).toBeLessThan(3.5);
    expect(played[0]?.stop).not.toHaveBeenCalled();
    settle();
    expect(height()).toBe(0);
    expect(played).toHaveLength(1);
    expect(played[0]?.stop).toHaveBeenCalledExactlyOnceWith(LIFT_LOOP_FADE_SECONDS);
    expect(cues.travelling()).toEqual([]);
    // At rest nothing is reported any more.
    const shown = captions.length;
    steps(60);
    expect(captions).toHaveLength(shown);
  });

  it('AC-2: turned back by a body in the shaft, the same loop keeps playing until the cage is back at its stop', () => {
    const { world, lift, cues, played, steps, settle, person, height } = setup();
    person(0);
    callLift(world, lift, 'low');
    steps(1);
    // Down until it stops over the head and is on its way back up.
    let lowest = height();
    for (let i = 0; i < 600 && height() <= lowest; i++) {
      lowest = height();
      steps(1);
    }
    expect(lowest).toBeGreaterThan(1.8);
    expect(height()).toBeGreaterThan(lowest);
    expect(played).toHaveLength(1);
    expect(played[0]?.stop).not.toHaveBeenCalled();
    expect(cues.travelling()).toEqual([lift]);
    settle();
    expect(height()).toBe(4);
    expect(played).toHaveLength(1);
    expect(played[0]?.stop).toHaveBeenCalledOnce();
  });

  it('AC-2: a lift that has to wait in the shaft falls silent, and is heard again when it moves on', () => {
    const { world, lift, cues, played, steps, settle, person, height } = setup();
    const below = person(0);
    callLift(world, lift, 'low');
    steps(1);
    let lowest = height();
    for (let i = 0; i < 600 && height() <= lowest; i++) {
      lowest = height();
      if (height() < 2.2) {
        // Someone leans in over the cage as it nears the body below: it can go neither way.
        person(height() + 0.3);
      }
      steps(1);
    }
    steps(30);
    const stuck = height();
    steps(30);
    expect(height()).toBe(stuck);
    expect(played).toHaveLength(1);
    expect(played[0]?.stop).toHaveBeenCalledOnce();
    expect(cues.travelling()).toEqual([]);
    // The body below goes: called down again, it moves on with a new loop, to the bottom.
    world.destroy(below);
    callLift(world, lift, 'low');
    steps(2);
    expect(played.map((p) => p.cue)).toEqual([LIFT_LOOP_CUE, LIFT_LOOP_CUE]);
    expect(played[1]?.options.position).toEqual({ x: 0, y: stuck, z: 0 });
    settle();
    expect(height()).toBe(0);
    expect(played[1]?.stop).toHaveBeenCalledOnce();
  });

  it('AC-3: an idle lift plays nothing and shows no caption, however long it stands', () => {
    const { world, lift, cues, played, captions, steps } = setup();
    const heard: string[] = [];
    new AudioCueBridge({
      sheets: [content.get('cue-sheet', 'lift')],
      player: { play: (cue) => (heard.push(cue), null) },
      now: () => world.tick * (1000 / 60),
      onCaption: (caption) => captions.push(caption),
    }).attach(world.events);
    steps(600);
    // Called to where it already stands, it stays idle.
    callLift(world, lift, 'high');
    steps(60);
    expect(played).toEqual([]);
    expect(heard).toEqual([]);
    expect(captions).toEqual([]);
    expect(cues.travelling()).toEqual([]);
  });

  it('with audio locked the ride is still captioned; without captions or positions it still plays', () => {
    const silent = setup({ audible: false });
    callLift(silent.world, silent.lift, 'low');
    silent.steps(10);
    expect(silent.played).toEqual([]);
    expect(silent.cues.travelling()).toEqual([silent.lift]);
    expect(silent.captions.length).toBeGreaterThan(1);
    silent.settle();
    expect(silent.cues.travelling()).toEqual([]);

    const bare = setup({ captions: false, positions: false });
    callLift(bare.world, bare.lift, 'low');
    bare.steps(10);
    expect(bare.played).toHaveLength(1);
    expect(bare.captions).toEqual([]);

    // Without a position lookup the caption stays where the cage set off.
    const fixed = setup({ positions: false });
    callLift(fixed.world, fixed.lift, 'low');
    fixed.steps(30);
    expect(fixed.captions.at(-1)?.position).toEqual({ x: 0, y: 4, z: 0 });
    // A lift that has gone (unloaded) keeps the last place it was known at.
    const gone = setup();
    callLift(gone.world, gone.lift, 'low');
    gone.steps(30);
    const before = gone.captions.at(-1)?.position;
    gone.world.remove(gone.lift, LiftComponent);
    gone.cues.refresh();
    expect(gone.captions.at(-1)?.position).toEqual(before);
  });

  it('detaching silences a travelling lift and stops listening', () => {
    const { world, lift, cues, played, steps, settle } = setup();
    callLift(world, lift, 'low');
    steps(5);
    cues.detach();
    expect(played[0]?.stop).toHaveBeenCalledOnce();
    expect(cues.travelling()).toEqual([]);
    settle();
    callLift(world, lift, 'high');
    steps(5);
    expect(played).toHaveLength(1);
  });

  it('the loop is a looping, positional manifest cue', () => {
    expect(gameSoundRegistry().get(LIFT_LOOP_CUE)).toMatchObject({ loop: true, spatial: true });
  });

  it('reads a lift’s sound position at its cage, and nothing for anything else or a world without lifts', () => {
    const { world, lift, steps } = setup();
    expect(readLiftSound(world, lift)?.position).toEqual({ x: 0, y: 4, z: 0 });
    callLift(world, lift, 'low');
    steps(31);
    expect(readLiftSound(world, lift)?.position.y).toBeCloseTo(3, 1);
    expect(readLiftSound(world, world.spawn())).toBeUndefined();
    const empty = new World<never>({ seed: 1 });
    expect(readLiftSound(empty, empty.spawn())).toBeUndefined();
  });
});
