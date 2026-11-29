// Out-of-breath audio (mw-e04.25): running out of stamina must be readable without the HUD. When the
// sim announces StaminaExhausted for the player, a heavy-breathing loop starts on the player (the
// combat bus, positional on the knight) and keeps panting until StaminaRecovered, when it fades out
// as the breath settles. The one-shot sounds around it are cue sheet rules (cue-sheet/combat.json):
// the gasp on StaminaExhausted and the strained grunt on ActionRejected{reason:"stamina"}, which
// the sim emits once per refused press. A loop is not a rule because a rule cannot stop a sound.
// The winded pose that shows the same state is src/game/player/winded-pose.ts.
//
// Presentation only: this reads two sim events and never writes to the sim.

import type { PlayOptions } from '@audio/index';
import { StaminaExhausted, StaminaRecovered, type EntityId, type EventType } from '@sim/index';

/** The panting loop's sound manifest cue. */
export const BREATH_LOOP_CUE = 'sfx-knight-breath-heavy-loop';
/** Seconds the panting takes to fade once stamina has recovered. */
export const BREATH_FADE_SECONDS = 0.8;
/**
 * Voice priority of the loop: above hits and swings so a busy fight does not steal it (a stolen
 * loop would stay silent until the next exhaustion), below telegraphs, guard breaks and parries.
 */
export const BREATH_PRIORITY = 75;

/** A sound that can be stopped (the engine's SoundHandle satisfies it). */
export interface StoppableSound {
  stop(fadeSeconds?: number): void;
}

export interface ExhaustionCueOptions {
  /** The world's event bus. */
  readonly events: {
    on<T>(type: EventType<T>, handler: (payload: T) => void): () => void;
  };
  /** The player entity: only its exhaustion pants. */
  readonly player: EntityId;
  /** Starts a sound; null when nothing will play (audio locked or the cue unknown). */
  readonly play: (cue: string, options: PlayOptions) => StoppableSound | null;
}

/** Starts and stops the player's panting loop; returns a function that detaches (and silences) it. */
export function attachExhaustionCues(options: ExhaustionCueOptions): () => void {
  const { events, player, play } = options;
  let loop: StoppableSound | null = null;
  const offExhausted = events.on(StaminaExhausted, ({ entity }) => {
    if (entity !== player || loop !== null) return;
    loop = play(BREATH_LOOP_CUE, { entity: player, priority: BREATH_PRIORITY });
  });
  const offRecovered = events.on(StaminaRecovered, ({ entity }) => {
    if (entity !== player) return;
    loop?.stop(BREATH_FADE_SECONDS);
    loop = null;
  });
  return () => {
    offExhausted();
    offRecovered();
    loop?.stop();
    loop = null;
  };
}
