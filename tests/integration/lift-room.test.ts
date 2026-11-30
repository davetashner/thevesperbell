// mw-e42.6: the cage lift in the grey-box lift room, through the game's own wiring (real content, the
// sim's Rapier physics, the scene loader, the player and its controller, mechanisms and the signal
// graph), minus the renderer. The knight is driven by key and mouse input, as in the e2e
// (e2e/lift.spec.ts), which only proves the same ride in a browser.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import {
  callLift,
  CharacterController,
  interacted,
  liftArrived,
  liftBlocked,
  LiftComponent,
  liftDeparted,
  liftRefused,
  liftStopAt,
  registerPersistence,
  sceneAuthoredEntities,
  SceneSpawnComponent,
  SwitchComponent,
  useSwitch,
  WorldPersistence,
  type ActionFrame,
  type EntityId,
  type Lift,
  type LiftBlocked,
} from '@sim/index';
import {
  createGameWorld,
  testbedLog,
  type ScriptStep,
} from '@tools/replay/testbed-player-scenario';

const SCENE = 'lift-room';
const OPEN_MID = 'lift-room.mid-landing-open';

/** A quarter turn of the mouse, counts (0.003 rad each): positive turns right. */
const QUARTER = 524;

function start(seed = 1) {
  const game = createGameWorld<ActionFrame>(RAPIER, { seed, hz: 60, scene: SCENE });
  const { world, player, scene } = game;
  const spawn = (id: string): EntityId => {
    const found = scene.spawns.find((s) => s.spawn.id === id);
    if (found === undefined) throw new Error(`no spawn "${id}"`);
    return found.entity;
  };
  const cage = spawn('cage');
  const log = { events: [] as string[], blocked: [] as LiftBlocked[], used: [] as string[] };
  world.events.on(liftDeparted, ({ from, to }) => log.events.push(`${from}>${to}`));
  world.events.on(liftArrived, ({ stop }) => log.events.push(`@${stop}`));
  world.events.on(liftRefused, ({ stop, reason }) => log.events.push(`!${String(stop)}:${reason}`));
  world.events.on(liftBlocked, (e) => log.blocked.push(e));
  world.events.on(interacted, ({ target }) => {
    log.used.push(world.get(target, SceneSpawnComponent)?.id ?? String(target));
  });
  const lift = (): Lift => {
    const own = world.get(cage, LiftComponent);
    if (own === undefined) throw new Error('no lift');
    return own;
  };
  const at = () => {
    const state = world.get(player, CharacterController);
    if (state === undefined) throw new Error('no player');
    return state.position;
  };
  /** Plays `script` as key and mouse input, a tick at a time. */
  const play = (script: readonly ScriptStep[]): void => {
    for (const frame of testbedLog(script)) world.step([frame]);
  };
  /** Steps until the cage rests at `stop` (at most `limit` ticks); returns the ticks taken. */
  const until = (stop: string, limit = 600): number => {
    for (let ticks = 0; ticks <= limit; ticks++) {
      if (liftStopAt(lift())?.id === stop && lift().built?.velocity === 0) return ticks;
      world.step([]);
    }
    throw new Error(`the cage never came to rest at "${stop}"`);
  };
  return { game, world, player, cage, spawn, log, lift, at, play, until };
}

/** From the start: onto the cage, a quarter turn right to the winch post, and work it. */
const BOARD_AND_SEND: readonly ScriptStep[] = [
  { ticks: 30 },
  { ticks: 20, keys: ['KeyW'] },
  { ticks: 1, lookX: QUARTER },
  { ticks: 20 },
  { ticks: 2, keys: ['KeyE'] },
];

describe('the lift room (mw-e42.6)', () => {
  it('AC-7: the knight rides down, steps off, sends the cage away, calls it back and rides up', () => {
    const { world, log, lift, at, play, until } = start();
    expect(lift()).toMatchObject({ height: 4, speed: 2 });
    expect(at().y).toBeCloseTo(4.01, 2);
    play(BOARD_AND_SEND);
    expect(log.used).toEqual(['cage']);
    // AC-2 over the game's controller: the rider keeps its place on the floor all the way down.
    const before = at();
    let worst = 0;
    for (let i = 0; i < 400 && liftStopAt(lift())?.id !== 'bottom'; i++) {
      world.step([]);
      const now = at();
      worst = Math.max(
        worst,
        Math.abs(now.y - lift().height - 0.01),
        Math.abs(now.x - before.x),
        Math.abs(now.z - before.z),
      );
    }
    expect(worst).toBeLessThan(0.05);
    // The middle landing is closed: it went straight to the bottom, in half a second's wait plus
    // 4 m at 2 m/s.
    expect(log.events).toEqual(['top>bottom', '@bottom']);
    expect(world.tick).toBeLessThan(73 + 30 + 120 + 4);
    expect(at().y).toBeCloseTo(0.01, 2);
    // Off the cage to the south, then turn to the send button and press it: the cage leaves.
    play([
      { ticks: 1, lookX: -QUARTER },
      { ticks: 32, keys: ['KeyW'] },
      { ticks: 1, lookX: 244 },
      { ticks: 20 },
      { ticks: 2, keys: ['KeyE'] },
    ]);
    expect(at().z).toBeGreaterThan(1.5);
    expect(log.used).toEqual(['cage', 'send-up']);
    until('top');
    expect(at().y).toBeCloseTo(0.01, 2);
    // The cage is away and the knight is at the bottom: the landing's call button brings it.
    play([{ ticks: 1, lookX: 403 }, { ticks: 20 }, { ticks: 2, keys: ['KeyE'] }]);
    expect(log.used).toEqual(['cage', 'send-up', 'call-bottom']);
    until('bottom');
    // Back on, a quarter turn left to the winch, and up.
    play([
      { ticks: 1, lookX: 400 },
      { ticks: 28, keys: ['KeyW'] },
      { ticks: 1, lookX: -QUARTER },
      { ticks: 20 },
      { ticks: 2, keys: ['KeyE'] },
    ]);
    expect(log.used).toEqual(['cage', 'send-up', 'call-bottom', 'cage']);
    until('top');
    expect(at().y).toBeCloseTo(4.01, 2);
    // And off onto the upper landing.
    play([{ ticks: 1, lookX: QUARTER }, { ticks: 26, keys: ['KeyW'] }, { ticks: 20 }]);
    expect(at().z).toBeLessThan(-1.2);
    expect(at().y).toBeCloseTo(4.01, 2);
    expect(log.events).toEqual([
      'top>bottom',
      '@bottom',
      'bottom>top',
      '@top',
      'top>bottom',
      '@bottom',
      'bottom>top',
      '@top',
    ]);
    expect(log.blocked).toEqual([]);
  });

  it('AC-5: saved between stops and reloaded, the cage resumes from the same height towards the same stop', () => {
    const persistence = new WorldPersistence();
    const first = start();
    registerPersistence(first.world as never);
    const baseline = persistence.baseline(
      first.world,
      SCENE,
      sceneAuthoredEntities(first.world, first.game.scene),
    );
    first.play(BOARD_AND_SEND);
    for (let i = 0; i < 60; i++) first.world.step([]);
    const saved = first.lift();
    expect(saved.height).toBeGreaterThan(0.5);
    expect(saved.height).toBeLessThan(3.5);
    const deltas = persistence.capture(first.world, baseline);
    expect(deltas.entities).toContainEqual({
      id: 'spawn:cage',
      aspects: {
        lift: { height: saved.height, target: 0, last: 2, heading: -1, wait: 0 },
      },
    });
    // The game is loaded again: the level spawns from data, then the deltas apply before its first
    // tick.
    const again = start();
    registerPersistence(again.world as never);
    const fresh = persistence.baseline(
      again.world,
      SCENE,
      sceneAuthoredEntities(again.world, again.game.scene),
    );
    expect(again.lift().height).toBe(4);
    const report = persistence.apply(again.world, fresh, deltas);
    expect(report.skipped).toEqual([]);
    expect(again.lift()).toMatchObject({ height: saved.height, target: 0, last: 2, heading: -1 });
    again.world.step([]);
    expect(again.lift().height).toBe(saved.height);
    again.world.step([]);
    expect(again.lift().height).toBeLessThan(saved.height);
    // It arrives where it was going when the saved one does (a tick later: its colliders had to be
    // put back first), without setting off again.
    expect(again.until('bottom') + 2).toBe(first.until('bottom') + 1);
    expect(again.log.events).toEqual(['@bottom']);
  });

  it('AC-6: the middle landing is passed and its call button does nothing until its latch lever is pulled', () => {
    const { world, spawn, cage, log, lift, until } = start();
    expect(world.facts.get(OPEN_MID)).not.toBe(true);
    expect(useSwitch(world as never, spawn('call-mid'))).toBe(true);
    for (let i = 0; i < 120; i++) world.step([]);
    expect(lift().height).toBe(4);
    callLift(world, cage, 'bottom');
    until('bottom');
    expect(log.events).toEqual(['!mid:closed', 'top>bottom', '@bottom']);
    // The landing is opened from the landing itself.
    expect(useSwitch(world as never, spawn('mid-latch'))).toBe(true);
    world.step([]);
    expect(world.get(spawn('mid-latch'), SwitchComponent)?.position).toBe(1);
    expect(world.facts.get(OPEN_MID)).toBe(true);
    useSwitch(world, spawn('call-mid'));
    until('mid');
    expect(lift().height).toBe(2);
    // And from then on the send button stops there on the way up.
    callLift(world, cage, 'bottom');
    until('bottom');
    useSwitch(world, spawn('send-up'));
    until('mid');
    expect(log.events.slice(3)).toEqual([
      'bottom>mid',
      '@mid',
      'mid>bottom',
      '@bottom',
      'bottom>mid',
      '@mid',
    ]);
  });

  it('AC-4: the knight standing in the pit under the cage stops it, and it goes back up', () => {
    const { world, player, cage, log, lift, at, play, until } = start();
    play(BOARD_AND_SEND);
    until('bottom');
    // Off to the south, send the cage up, then walk back into the shaft under it.
    play([
      { ticks: 1, lookX: -QUARTER },
      { ticks: 32, keys: ['KeyW'] },
      { ticks: 1, lookX: 244 },
      { ticks: 20 },
      { ticks: 2, keys: ['KeyE'] },
    ]);
    until('top');
    play([{ ticks: 1, lookX: 803 }, { ticks: 28, keys: ['KeyW'] }, { ticks: 20 }]);
    expect(Math.abs(at().z)).toBeLessThan(0.8);
    expect(at().y).toBeCloseTo(-0.24, 2);
    callLift(world, cage, 'bottom');
    for (let i = 0; i < 200 && log.blocked.length === 0; i++) world.step([]);
    expect(log.blocked).toMatchObject([{ by: player, reason: 'crush' }]);
    // It stopped clear of the knight's head and went back to where it last rested.
    const stopped = lift().height;
    expect(stopped - 0.2).toBeGreaterThan(at().y + 1.8);
    until('top');
    expect(lift().target).toBe(2);
    expect(at().y).toBeCloseTo(-0.24, 2);
    // Out of the shaft, the same call brings it down.
    play([
      { ticks: 1, lookX: 2 * QUARTER },
      { ticks: 30, keys: ['KeyW'] },
    ]);
    expect(at().z).toBeGreaterThan(1.3);
    callLift(world, cage, 'bottom');
    until('bottom');
    expect(lift().height).toBe(0);
  });
});
