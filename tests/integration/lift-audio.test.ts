// mw-e42.27: the cage lift heard and captioned, in the grey-box lift room through the game's own
// wiring (real content, Rapier, the scene loader, the player), minus the renderer and the audio
// engine: the shipped lift cue sheet on the cue bridge, and the travel loop's glue, record what they
// would play and caption.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import type { CaptionTrigger, PlayOptions } from '@audio/index';
import { loadGameContent, UI_STRINGS } from '@content/index';
import { AudioCueBridge, worldCueLookups } from '@game/cues/audio-bridge';
import { attachLiftCues, LIFT_LOOP_CUE, readLiftSound } from '@game/mechanisms/lift-cues';
import {
  callLift,
  CharacterController,
  LiftComponent,
  liftStopAt,
  type ActionFrame,
  type EntityId,
  type Lift,
} from '@sim/index';
import {
  createGameWorld,
  testbedLog,
  type ScriptStep,
} from '@tools/replay/testbed-player-scenario';

const content = loadGameContent();
const START_CUE = 'sfx-arrow-rope-unfurl';
const ARRIVE_CUE = 'sfx-impact-metal';
const QUARTER = 524;

function start() {
  const game = createGameWorld<ActionFrame>(RAPIER, { seed: 1, hz: 60, scene: 'lift-room' });
  const { world, player, scene } = game;
  const found = scene.spawns.find((s) => s.spawn.id === 'cage');
  if (found === undefined) throw new Error('the lift room has no cage');
  const cage: EntityId = found.entity;
  /** What is heard, in order: each cue started, and `stop:<cue>` when a loop is stopped. */
  const heard: string[] = [];
  const plays: { cue: string; options: PlayOptions }[] = [];
  const captions: CaptionTrigger[] = [];
  const sim = world as never;
  new AudioCueBridge({
    sheets: [content.get('cue-sheet', 'lift')],
    player: {
      play: (cue, options) => {
        heard.push(cue);
        plays.push({ cue, options });
        return null;
      },
    },
    now: () => world.tick * (1000 / 60),
    lookups: worldCueLookups(sim, content.all('material')),
    onCaption: (caption) => captions.push(caption),
  }).attach(world.events);
  const cues = attachLiftCues({
    events: world.events,
    play: (cue, options) => {
      heard.push(cue);
      plays.push({ cue, options });
      return { stop: () => heard.push(`stop:${cue}`) };
    },
    caption: (caption) => captions.push(caption),
    positionOf: (entity) => readLiftSound(sim, entity)?.position,
  });
  const lift = (): Lift => {
    const own = world.get(cage, LiftComponent);
    if (own === undefined) throw new Error('no lift');
    return own;
  };
  const step = (frame?: ActionFrame): void => {
    world.step(frame === undefined ? [] : [frame]);
    cues.refresh();
  };
  const play = (script: readonly ScriptStep[]): void => {
    for (const frame of testbedLog(script)) step(frame);
  };
  /** Steps until the cage rests at `stop`. */
  const until = (stop: string): void => {
    for (let ticks = 0; ticks <= 600; ticks++) {
      if (liftStopAt(lift())?.id === stop && lift().built?.velocity === 0) return;
      step();
    }
    throw new Error(`the cage never came to rest at "${stop}"`);
  };
  const feet = () => {
    const state = world.get(player, CharacterController);
    if (state === undefined) throw new Error('no player');
    return state.position;
  };
  /** The distinct captions shown so far, in order of first appearance, as the player reads them. */
  const shown = (): string[] => [
    ...new Set(captions.map((caption) => String(UI_STRINGS[caption.stringId]))),
  ];
  return { world, cage, heard, plays, captions, cues, lift, step, play, until, feet, shown };
}

/** From the start: onto the cage, a quarter turn right to the winch post, and work it. */
const BOARD_AND_SEND: readonly ScriptStep[] = [
  { ticks: 30 },
  { ticks: 20, keys: ['KeyW'] },
  { ticks: 1, lookX: QUARTER },
  { ticks: 20 },
  { ticks: 2, keys: ['KeyE'] },
];

describe('the cage lift heard (mw-e42.27)', () => {
  it('AC-3: while the cage stands at its landing nothing plays', () => {
    const room = start();
    for (let i = 0; i < 300; i++) room.step();
    expect(room.heard).toEqual([]);
    expect(room.captions).toEqual([]);
  });

  it('AC-1: a ride plays one start cue, one travel loop and one arrival cue, each captioned, at the cage', () => {
    const room = start();
    room.play(BOARD_AND_SEND);
    room.until('bottom');
    // The winch takes up, the cage grinds down, and on the tick it lands the clank sounds and the
    // loop is stopped.
    expect(room.heard).toEqual([START_CUE, LIFT_LOOP_CUE, ARRIVE_CUE, `stop:${LIFT_LOOP_CUE}`]);
    expect(room.shown()).toEqual(['Winch taking up', 'Lift cage moving', 'Lift cage landing']);
    // Every sound is on the cage entity, so the engine carries it down the shaft with it.
    expect(room.plays.map((p) => p.options.entity)).toEqual([room.cage, room.cage, room.cage]);
    expect(room.plays[0]?.options.position?.y).toBe(4);
    expect(room.plays[2]?.options.position?.y).toBe(0);
    // The travel caption followed the cage down.
    const travel = room.captions.filter((c) => c.stringId === 'caption.lift-travel');
    expect(travel[0]?.position.y).toBe(4);
    expect(travel.at(-1)?.position.y).toBeLessThan(0.5);
    // At rest again: silence.
    const before = room.heard.length;
    for (let i = 0; i < 120; i++) room.step();
    expect(room.heard).toHaveLength(before);
  });

  it('AC-2: turned back by the knight in the pit, the loop keeps playing and no arrival sounds until the cage is back up', () => {
    const room = start();
    room.play(BOARD_AND_SEND);
    room.until('bottom');
    // Off to the south, send the cage up, then walk back into the shaft under it.
    room.play([
      { ticks: 1, lookX: -QUARTER },
      { ticks: 32, keys: ['KeyW'] },
      { ticks: 1, lookX: 244 },
      { ticks: 20 },
      { ticks: 2, keys: ['KeyE'] },
    ]);
    room.until('top');
    room.play([{ ticks: 1, lookX: 803 }, { ticks: 28, keys: ['KeyW'] }, { ticks: 20 }]);
    expect(room.feet().y).toBeLessThan(0);
    room.heard.length = 0;

    callLift(room.world, room.cage, 'bottom');
    // Down until it stops over the knight and has started back up.
    let lowest = room.lift().height;
    for (let i = 0; i < 300 && room.lift().height <= lowest; i++) {
      lowest = room.lift().height;
      room.step();
    }
    expect(lowest).toBeGreaterThan(1.5);
    expect(lowest).toBeLessThan(3);
    // Through the reversal: the one loop, still playing, and no arrival.
    expect(room.heard).toEqual([START_CUE, LIFT_LOOP_CUE]);
    expect(room.cues.travelling()).toEqual([room.cage]);
    room.until('top');
    expect(room.heard).toEqual([START_CUE, LIFT_LOOP_CUE, ARRIVE_CUE, `stop:${LIFT_LOOP_CUE}`]);
  });
});
