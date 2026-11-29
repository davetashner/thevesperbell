// Barks in the running game (mw-e09.13): the lines creatures say as their alert state changes
// (the sim's BarkSpoken, src/sim/ai/barks.ts; `installCreatureAi` installs the rule with the bark
// tables in content), as floating text over the speaker's head. Presentation only: it reads the
// world and never writes to it.
//
// - Hearing: a bark the player is out of range of when it is spoken (`barkAudible`, the bark's own
//   range) is dropped. With no player in the world, nobody hears anything.
// - A heard line stays over its speaker for a time that grows with its length, then fades out. One
//   line per speaker: a new bark replaces the old one.
// - Distance fade: full strength up to half the hearing range, then fainter, down to
//   BARK_FAINTEST at the edge; a speaker further than that (the player walked away) shows nothing.
// - The line follows the speaker (its placement plus BARK_HEIGHT_M), projected through the drawn
//   camera. A speaker off screen keeps its line, held inside the screen's edge on its side: a guard
//   behind the player who says "Who's there?" is the one worth reading. Behind the camera the line
//   sits at mid height on the edge of the side the speaker is on. A speaker that is gone (dead and
//   removed, or left the scene) loses its line.
//
// The clock is the presentation's (ms), so lines run out while the sim is paused too. The numbers
// are PLACEHOLDER, to tune in play.

import type { BarkTextModel } from '@ui/index';
import {
  barkAudible,
  BarkSpoken,
  PlacementComponent,
  type Bark,
  type EntityId,
  type World,
} from '@sim/index';
import type { NdcProjection } from '../player/lock-marker';

/** Metres above a speaker's feet its line floats. */
export const BARK_HEIGHT_M = 2.1;
/** A line shows for this long, plus BARK_MS_PER_CHARACTER for each character. */
export const BARK_BASE_MS = 1800;
export const BARK_MS_PER_CHARACTER = 45;
/** The last stretch of a line's time, over which it fades out. */
export const BARK_FADE_OUT_MS = 400;
/** Fraction of the hearing range within which a line is at full strength. */
export const BARK_FULL_WITHIN = 0.5;
/** Opacity of a line at the very edge of the hearing range. */
export const BARK_FAINTEST = 0.25;
/** CSS pixels a line's anchor keeps from the left and right screen edges (half a line's width). */
export const BARK_EDGE_X_PX = 110;
/** CSS pixels its anchor (the line's bottom centre) keeps from the top and bottom edges. */
export const BARK_EDGE_TOP_PX = 48;
export const BARK_EDGE_BOTTOM_PX = 24;

export interface FloatingBarksOptions {
  readonly world: World<never>;
  /** The listener (the player), or undefined when there is none. */
  readonly player: () => EntityId | undefined;
  /** Presentation clock in ms. */
  readonly now: () => number;
}

interface Heard {
  readonly bark: Bark;
  readonly at: number;
  readonly until: number;
}

/** How long a line of `text` shows, ms. */
export function barkDurationMs(text: string): number {
  return BARK_BASE_MS + BARK_MS_PER_CHARACTER * text.length;
}

/** Opacity of a line `distance` metres from the listener, for a bark carrying `rangeM`; 0 = out of range. */
export function barkDistanceOpacity(distance: number, rangeM: number): number {
  if (distance > rangeM) return 0;
  const full = rangeM * BARK_FULL_WITHIN;
  if (distance <= full) return 1;
  return 1 - (1 - BARK_FAINTEST) * ((distance - full) / (rangeM - full));
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

/**
 * Where a line anchored at `ndc` (a speaker's head in normalised device coordinates) goes on a
 * `width` × `height` HUD: over the head when it is on screen, else held inside the nearest edge. A
 * point behind the camera (|z| > 1) projects mirrored, so its side is the opposite of its x.
 */
export function barkScreenPoint(
  ndc: { readonly x: number; readonly y: number; readonly z: number },
  width: number,
  height: number,
): { readonly x: number; readonly y: number } {
  const right = width - BARK_EDGE_X_PX;
  if (!(Math.abs(ndc.z) <= 1)) return { x: ndc.x < 0 ? right : BARK_EDGE_X_PX, y: height / 2 };
  return {
    x: clamp(((ndc.x + 1) / 2) * width, BARK_EDGE_X_PX, right),
    y: clamp(((1 - ndc.y) / 2) * height, BARK_EDGE_TOP_PX, height - BARK_EDGE_BOTTOM_PX),
  };
}

/** The barks the player has heard and that are still showing. One per world. */
export class FloatingBarks {
  readonly #world: World<never>;
  readonly #player: () => EntityId | undefined;
  readonly #now: () => number;
  readonly #heard = new Map<EntityId, Heard>();
  readonly #off: () => void;
  #count = 0;

  constructor({ world, player, now }: FloatingBarksOptions) {
    this.#world = world;
    this.#player = player;
    this.#now = now;
    this.#off = world.events.on(BarkSpoken, (bark) => {
      const speaker = this.#place(bark.entity);
      const listener = this.#place(this.#player());
      if (speaker === undefined || listener === undefined) return;
      if (!barkAudible(speaker, listener, bark.rangeM)) return;
      const at = this.#now();
      this.#heard.set(bark.entity, { bark, at, until: at + barkDurationMs(bark.text) });
      this.#count += 1;
    });
  }

  #place(entity: EntityId | undefined) {
    if (entity === undefined || !this.#world.isRegistered(PlacementComponent)) return undefined;
    return this.#world.get(entity, PlacementComponent);
  }

  /** How many barks the player has heard, and the lines showing now (the e2e's view). */
  readout(): { readonly heard: number; readonly showing: readonly string[] } {
    return { heard: this.#count, showing: [...this.#heard.values()].map((h) => h.bark.text) };
  }

  /**
   * The lines to draw at `timeMs` on a `width` × `height` CSS-pixel HUD, in the order they were
   * spoken. Lines that have run out, or whose speaker is gone, are forgotten.
   */
  frame(timeMs: number, project: NdcProjection, width: number, height: number): BarkTextModel[] {
    const models: BarkTextModel[] = [];
    const listener = this.#place(this.#player());
    for (const [entity, { bark, until }] of this.#heard) {
      const speaker = this.#place(entity);
      if (timeMs >= until || speaker === undefined) {
        this.#heard.delete(entity);
        continue;
      }
      if (listener === undefined) continue;
      const distance = Math.hypot(
        speaker.x - listener.x,
        speaker.y - listener.y,
        speaker.z - listener.z,
      );
      const near = barkDistanceOpacity(distance, bark.rangeM);
      if (near === 0) continue;
      const head = project({ x: speaker.x, y: speaker.y + BARK_HEIGHT_M, z: speaker.z });
      const left = Math.min(1, (until - timeMs) / BARK_FADE_OUT_MS);
      models.push({
        speaker: entity,
        text: bark.text,
        ...barkScreenPoint(head, width, height),
        opacity: near * left,
      });
    }
    return models;
  }

  /** Stops listening and forgets every line (leaving the scene). */
  dispose(): void {
    this.#off();
    this.#heard.clear();
  }
}
