// A lift's travel sound (mw-e42.27): the winch grinding for as long as the cage moves, so a shortcut
// is heard working from a landing away. The one-shot sounds around it are cue sheet rules
// (cue-sheet/lift.json): the winch taking up on liftDeparted and the landing clank on liftArrived.
// The grinding is a loop, and a rule cannot stop a sound, so this starts and stops it, the way
// src/game/combat/exhaustion-cues.ts does the knight's panting:
//
// - liftDeparted starts the loop on the lift (positional: it follows the cage);
// - liftArrived stops it, with a short fade under the landing clank;
// - a body in the shaft (liftBlocked) leaves it playing when the lift turns back, since the cage
//   only changes direction, and stops it when the lift has to wait where it is; liftResumed starts
//   it again when a waiting lift moves on.
//
// While a lift's loop plays it is captioned ("Lift cage moving"): `refresh`, called after each sim
// step, keeps the caption up and moves it with the cage (the caption tracker shows one per source and
// drops it 2.5 s after the last report).
//
// `readLiftSound` is where a lift's sounds are: at its cage, for the engine's entity lookup.
//
// Presentation only: this reads four sim events and never writes to the sim. Any lift, any scene.

import type { CaptionTrigger, PlayOptions, Vec3 } from '@audio/index';
import {
  liftArrived,
  liftBlocked,
  LiftComponent,
  liftDeparted,
  liftPosition,
  liftResumed,
  type EntityId,
  type EventType,
} from '@sim/index';
import type { SimView, Transform } from '../loop/render-sync';

/** The travel loop's sound manifest cue: the bow's creak loop, slowed to a winch's ratchet. */
export const LIFT_LOOP_CUE = 'sfx-bow-draw-creak-loop';
/** Playback rate of the loop: slower and lower than a bow being drawn. */
export const LIFT_LOOP_PITCH = 0.6;
/** Linear volume of the loop. */
export const LIFT_LOOP_VOLUME = 0.7;
/** Seconds the loop takes to fade once the lift has stopped. */
export const LIFT_LOOP_FADE_SECONDS = 0.25;
/**
 * Voice priority of the loop: above impacts and footsteps, so a busy room does not steal it (a
 * stolen loop would stay silent for the rest of the ride), below telegraphs and parries.
 */
export const LIFT_LOOP_PRIORITY = 60;
/** The loop's caption (a localisation key), and its priority among captions. */
export const LIFT_LOOP_CAPTION = 'caption.lift-travel';
export const LIFT_LOOP_CAPTION_PRIORITY = 40;

const NO_TURN = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

/**
 * Where a lift's sounds come from: its cage, wherever it is now. A reader for `soundPositions`
 * (src/game/cues), to go before the scene's static transforms so a sound on a lift follows the cage
 * instead of staying at the spawn point. Anything that is not a lift, and any world without lifts,
 * reads as unknown.
 */
export function readLiftSound(view: SimView, entity: EntityId): Transform | undefined {
  const lift = view.isRegistered(LiftComponent) ? view.get(entity, LiftComponent) : undefined;
  return lift === undefined ? undefined : { position: liftPosition(lift), rotation: NO_TURN };
}

/** A sound that can be stopped (the engine's SoundHandle satisfies it). */
export interface StoppableSound {
  stop(fadeSeconds?: number): void;
}

export interface LiftCueOptions {
  /** The world's event bus. */
  readonly events: {
    on<T>(type: EventType<T>, handler: (payload: T) => void): () => void;
  };
  /** Starts a sound; null when nothing will play (audio locked or the cue unknown). */
  readonly play: (cue: string, options: PlayOptions) => StoppableSound | null;
  /** Shows a caption (the caption tracker's trigger); none: no captions. */
  readonly caption?: (caption: CaptionTrigger) => void;
  /** Where a lift's cage is now, for the caption that travels with it. */
  readonly positionOf?: (entity: EntityId) => Vec3 | undefined;
}

export interface LiftCues {
  /** Keeps the caption of every travelling lift up, at its cage. Call after each sim step. */
  readonly refresh: () => void;
  /** The lifts whose travel is being heard or captioned now. */
  readonly travelling: () => EntityId[];
  /** Detaches from the events and silences every loop. */
  readonly detach: () => void;
}

/** Starts and stops each lift's travel loop and captions it. */
export function attachLiftCues(options: LiftCueOptions): LiftCues {
  const { events, play, caption, positionOf } = options;
  /** Lifts on the move: the loop (null when nothing would play) and where it was last known. */
  const moving = new Map<EntityId, { readonly loop: StoppableSound | null; at: Vec3 }>();

  const captionAt = (entity: EntityId, position: Vec3): void => {
    caption?.({
      stringId: LIFT_LOOP_CAPTION,
      source: `e${String(entity)}`,
      position,
      priority: LIFT_LOOP_CAPTION_PRIORITY,
    });
  };
  const start = (entity: EntityId, position: Vec3): void => {
    if (moving.has(entity)) return;
    const loop = play(LIFT_LOOP_CUE, {
      entity,
      position,
      pitch: LIFT_LOOP_PITCH,
      volume: LIFT_LOOP_VOLUME,
      priority: LIFT_LOOP_PRIORITY,
    });
    moving.set(entity, { loop, at: position });
    captionAt(entity, position);
  };
  const stop = (entity: EntityId): void => {
    moving.get(entity)?.loop?.stop(LIFT_LOOP_FADE_SECONDS);
    moving.delete(entity);
  };

  const offs = [
    events.on(liftDeparted, ({ entity, position }) => {
      start(entity, position);
    }),
    events.on(liftResumed, ({ entity, position }) => {
      start(entity, position);
    }),
    events.on(liftBlocked, ({ entity, turnsBack }) => {
      if (!turnsBack) stop(entity);
    }),
    events.on(liftArrived, ({ entity }) => {
      stop(entity);
    }),
  ];

  return {
    refresh() {
      for (const [entity, travel] of moving) {
        travel.at = positionOf?.(entity) ?? travel.at;
        captionAt(entity, travel.at);
      }
    },
    travelling: () => [...moving.keys()],
    detach() {
      for (const off of offs) off();
      for (const entity of [...moving.keys()]) stop(entity);
    },
  };
}
