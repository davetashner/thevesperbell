// Out-of-breath cues (mw-e04.25): the panting loop follows the player's exhaustion, and the combat
// cue sheet strains once per stamina-refused press, run on a real sim world with the knight's
// stamina rules and the shipped content.

import { describe, expect, it, vi } from 'vitest';
import type { PlayOptions } from '@audio/index';
import { gameSoundRegistry } from '@audio/index';
import { loadGameContent } from '@content/index';
import {
  drainStamina,
  giveStamina,
  setSprintHeld,
  spendStamina,
  StaminaComponent,
  StaminaExhausted,
  staminaOf,
  staminaSystem,
  World,
  type EntityId,
} from '@sim/index';
import { AudioCueBridge } from '../cues/audio-bridge.ts';
import {
  attachExhaustionCues,
  BREATH_FADE_SECONDS,
  BREATH_LOOP_CUE,
  BREATH_PRIORITY,
  type StoppableSound,
} from './exhaustion-cues.ts';

const content = loadGameContent();

interface Played {
  readonly cue: string;
  readonly options: PlayOptions;
  readonly stop: ReturnType<typeof vi.fn>;
}

/** A world with the stamina system, the player and another stamina-using entity. */
function setup(options: { audible?: boolean } = {}) {
  const world = new World<never>({ seed: 1 }).register(StaminaComponent);
  world.addSystem(staminaSystem());
  const player = world.spawn();
  const other = world.spawn();
  giveStamina(world, player);
  giveStamina(world, other);
  world.step();
  const played: Played[] = [];
  const play = (cue: string, playOptions: PlayOptions): StoppableSound | null => {
    if (options.audible === false) return null;
    const stop = vi.fn();
    played.push({ cue, options: playOptions, stop });
    return { stop };
  };
  const detach = attachExhaustionCues({ events: world.events, player, play });
  const loops = () => played.filter((p) => p.cue === BREATH_LOOP_CUE);
  /** Empties `entity`'s stamina and steps once so the events are delivered. */
  const exhaust = (entity: EntityId) => {
    drainStamina(world, entity, 1000);
    world.step();
  };
  /** Steps until `entity` is no longer Exhausted (at most 10 s). */
  const recover = (entity: EntityId) => {
    for (let i = 0; i < 600 && staminaOf(world, entity)?.exhausted === true; i++) world.step();
    world.step();
  };
  return { world, player, other, played, loops, exhaust, recover, detach };
}

describe('exhaustion cues (mw-e04.25)', () => {
  it('AC-1: StaminaExhausted starts the breathing loop once on the player; StaminaRecovered fades it out', () => {
    const { player, loops, exhaust, recover, world } = setup();
    exhaust(player);
    expect(staminaOf(world, player)?.exhausted).toBe(true);
    expect(loops()).toHaveLength(1);
    expect(loops()[0]?.options).toEqual({ entity: player, priority: BREATH_PRIORITY });
    // Still Exhausted for a while: the loop keeps going, nothing new starts.
    for (let i = 0; i < 30; i++) world.step();
    expect(loops()).toHaveLength(1);
    expect(loops()[0]?.stop).not.toHaveBeenCalled();
    recover(player);
    expect(staminaOf(world, player)?.exhausted).toBe(false);
    expect(loops()[0]?.stop).toHaveBeenCalledTimes(1);
    expect(loops()[0]?.stop).toHaveBeenCalledWith(BREATH_FADE_SECONDS);
  });

  it('AC-1: a second exhaustion after recovering starts a fresh loop', () => {
    const { player, loops, exhaust, recover } = setup();
    exhaust(player);
    recover(player);
    exhaust(player);
    expect(loops()).toHaveLength(2);
    expect(loops()[1]?.stop).not.toHaveBeenCalled();
  });

  it('AC-1: a repeated StaminaExhausted while the loop runs does not start a second one', () => {
    const { world, player, loops, exhaust } = setup();
    exhaust(player);
    // The sim never emits it twice in a row; the binding holds anyway.
    world.events.emit(StaminaExhausted, { entity: player, tick: world.tick });
    world.step();
    expect(loops()).toHaveLength(1);
  });

  it('only the player pants: another entity’s exhaustion and recovery play and stop nothing', () => {
    const { world, other, player, loops, exhaust, recover } = setup();
    exhaust(other);
    expect(loops()).toEqual([]);
    for (let i = 0; i < 30; i++) world.step();
    exhaust(player);
    recover(other); // the player, exhausted half a second later, is still out of breath
    expect(staminaOf(world, player)?.exhausted).toBe(true);
    expect(loops()).toHaveLength(1);
    expect(loops()[0]?.stop).not.toHaveBeenCalled();
  });

  it('a loop the audio could not start (locked context) is not stopped later, and the next exhaustion tries again', () => {
    const audio = { audible: false };
    const { player, loops, exhaust, recover } = setup(audio);
    exhaust(player);
    recover(player);
    expect(loops()).toEqual([]);
    audio.audible = true;
    exhaust(player);
    expect(loops()).toHaveLength(1);
  });

  it('detaching silences a running loop at once and stops listening', () => {
    const { player, loops, exhaust, recover, detach } = setup();
    exhaust(player);
    detach();
    expect(loops()[0]?.stop).toHaveBeenCalledWith();
    recover(player);
    exhaust(player);
    expect(loops()).toHaveLength(1);
    expect(loops()[0]?.stop).toHaveBeenCalledTimes(1);
    detach(); // idempotent with no loop
  });

  it('the loop cue is a looping, positional sound in the manifest', () => {
    const def = gameSoundRegistry().get(BREATH_LOOP_CUE);
    expect(def).toMatchObject({ loop: true, spatial: true, bus: 'combat' });
  });
});

describe('stamina one-shots in the combat cue sheet (mw-e04.25)', () => {
  function sheetSetup() {
    const { world, player, exhaust } = setup();
    const played: string[] = [];
    new AudioCueBridge({
      sheets: [content.get('cue-sheet', 'combat')],
      player: { play: (cue) => played.push(cue) },
      now: () => world.tick * 1000, // a second per tick: cooldowns never interfere
      warn: () => undefined,
    }).attach(world.events);
    return { world, player, played, exhaust };
  }

  it('AC-2: a press refused for stamina plays the strain cue once', () => {
    const { world, player, played, exhaust } = sheetSetup();
    exhaust(player);
    played.length = 0;
    expect(spendStamina(world, player, 'attack', 10)).toBe(false);
    world.step();
    expect(played).toEqual(['sfx-combat-stamina-wheeze']);
    // A second press is a second refusal: one more strain.
    expect(spendStamina(world, player, 'dodge', 20)).toBe(false);
    world.step();
    expect(played).toEqual(['sfx-combat-stamina-wheeze', 'sfx-combat-stamina-wheeze']);
  });

  it('AC-2: holding sprint while Exhausted strains once for the press, not every tick', () => {
    const { world, player, played, exhaust } = sheetSetup();
    exhaust(player);
    played.length = 0;
    for (let i = 0; i < 10; i++) {
      setSprintHeld(world, player, true);
      world.step();
    }
    expect(played).toEqual(['sfx-combat-stamina-wheeze']);
  });

  it('running out of stamina gasps once with the knight’s exhausted cue', () => {
    const { player, played, exhaust } = sheetSetup();
    exhaust(player);
    expect(played).toEqual(['sfx-knight-stamina-exhausted']);
  });
});
