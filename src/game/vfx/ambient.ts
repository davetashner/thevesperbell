// Ambient environment VFX (mw-e29.14): the effects that make a place feel alive without anything
// happening in it. Dust motes in a light shaft, fireflies over a clearing at night, falling leaves,
// a ground fog bank and water drips are placed by the scene (`ambientVfx` entries, scattered over a
// box); embers rise from every burning light source the scene spawns, derived from its properties
// with no per-torch authoring. All of them are ordinary looping effects of the one VFX runtime
// (system.ts), spawned with `ambient: true`, so together they reserve at most a quarter of the
// particle budget, the distance LOD and culling apply, and the renderer draws them in its batches.
//
// Presentation only: the controller reads the game clock and the burning property through injected
// callbacks and never writes to the sim. Scatter positions come from the caller's presentation RNG.

import type { AmbientVfxTime } from '@content/index';
import type { EntityId, Vec3 } from '@sim/index';
import { at } from './indexing.ts';
import type { VfxHandle, VfxSpawnOptions } from './system.ts';

/** The effect every burning light source gets (embers drifting up from the flame). */
export const AMBIENT_EMBER_EFFECT = 'vfx-ambient-embers';

/** Day runs from 05:30 to 20:00 on the game clock; night is the rest (minutes of the day). */
export const AMBIENT_DAY_START = 330;
export const AMBIENT_NIGHT_START = 1200;

/** One ambient effect to keep running: at a fixed point, or on an entity while it burns. */
export type AmbientPlacement = {
  readonly effect: string;
  readonly when: AmbientVfxTime;
} & (
  | { readonly position: Vec3; readonly entity?: never }
  | {
      /** Followed; the effect runs only while `burning` says the entity burns. */
      readonly entity: EntityId;
      readonly position?: never;
    }
);

/** Whether an effect for `when` runs at `minute` of the day; with no clock (undefined) it always does. */
export function runsAt(when: AmbientVfxTime, minute: number | undefined): boolean {
  if (when === 'always' || minute === undefined) return true;
  const day = minute >= AMBIENT_DAY_START && minute < AMBIENT_NIGHT_START;
  return when === 'day' ? day : !day;
}

/** A scene's ambient entries, as content loads them (only what scattering reads). */
export interface AmbientScene {
  /** Metres per grid cell. */
  readonly grid: number;
  readonly ambientVfx: readonly {
    readonly effect: { readonly id: string };
    /** Grid cells. */
    readonly at: readonly [number, number, number];
    /** Metres either side of `at`. */
    readonly spread: readonly [number, number, number];
    readonly count: number;
    readonly when: AmbientVfxTime;
  }[];
}

/**
 * Expands a scene's ambient entries into placements: each entry's first copy stands at `at`, the
 * others anywhere in its spread box, drawn from `random` (0–1).
 */
export function scatterAmbient(scene: AmbientScene, random: () => number): AmbientPlacement[] {
  const out: AmbientPlacement[] = [];
  for (const entry of scene.ambientVfx) {
    const [x, y, z] = entry.at;
    const [sx, sy, sz] = entry.spread;
    for (let copy = 0; copy < entry.count; copy++) {
      const jitter = (half: number): number => (copy === 0 ? 0 : (random() * 2 - 1) * half);
      out.push({
        effect: entry.effect.id,
        position: {
          x: x * scene.grid + jitter(sx),
          y: y * scene.grid + jitter(sy),
          z: z * scene.grid + jitter(sz),
        },
        when: entry.when,
      });
    }
  }
  return out;
}

/** A loaded scene spawn, as ember derivation reads it. */
export interface AmbientSpawn {
  readonly entity: EntityId;
  readonly spawn: {
    readonly properties?: { readonly burning?: boolean | undefined } | undefined;
    readonly lightSource?: unknown;
  };
}

/**
 * Ember placements for a scene's light sources that can burn: spawns that start with a `burning`
 * property or are relightable light sources. Each follows its entity and runs while it burns.
 */
export function emberPlacements(spawns: readonly AmbientSpawn[]): AmbientPlacement[] {
  return spawns
    .filter(
      ({ spawn }) => spawn.properties?.burning !== undefined || spawn.lightSource !== undefined,
    )
    .map(({ entity }) => ({ effect: AMBIENT_EMBER_EFFECT, entity, when: 'always' as const }));
}

/** The VFX runtime as the controller uses it (VfxSystem satisfies it). */
export interface AmbientVfxRuntime {
  spawn(effectId: string, options: VfxSpawnOptions): VfxHandle | null;
  stop(handle: VfxHandle): void;
  kill(handle: VfxHandle): void;
  alive(handle: VfxHandle): boolean;
}

export interface AmbientVfxOptions {
  readonly vfx: AmbientVfxRuntime;
  readonly placements: readonly AmbientPlacement[];
  /** Whether an entity burns now (false once it is gone). */
  readonly burning: (entity: EntityId) => boolean;
  /** The game clock's minute of the day, or undefined without a clock. */
  readonly minute: () => number | undefined;
}

/** Counters for the scene probe and tests. */
export interface AmbientVfxStats {
  readonly placements: number;
  /** Placements whose effect is running (possibly dormant in the runtime: far away or over budget). */
  readonly running: number;
  /** Running embers on burning light sources. */
  readonly embers: number;
}

/** Not wanted, or wanted and its spawn was refused for good (unknown effect, nothing on this tier). */
const OFF = 0;
const FAILED = -1;

/** Keeps a scene's ambient effects running when they should. Call `update` once per frame. */
export class AmbientVfx {
  readonly #vfx: AmbientVfxRuntime;
  readonly #placements: readonly AmbientPlacement[];
  readonly #burning: (entity: EntityId) => boolean;
  readonly #minute: () => number | undefined;
  readonly #timed: boolean;
  /** Per placement: a live handle, OFF or FAILED. */
  readonly #state: number[];

  constructor(options: AmbientVfxOptions) {
    this.#vfx = options.vfx;
    this.#placements = options.placements;
    this.#burning = options.burning;
    this.#minute = options.minute;
    this.#timed = options.placements.some((p) => p.when !== 'always');
    this.#state = options.placements.map(() => OFF);
  }

  update(): void {
    const minute = this.#timed ? this.#minute() : undefined;
    this.#placements.forEach((placement, i) => {
      const want =
        runsAt(placement.when, minute) &&
        (placement.entity === undefined || this.#burning(placement.entity));
      let state = at(this.#state, i);
      // The runtime ended it (its entity went away): spawn again if it is still wanted.
      if (state > 0 && !this.#vfx.alive(state)) state = OFF;
      if (!want) {
        if (state > 0) this.#vfx.stop(state);
        state = OFF;
      } else if (state === OFF) {
        state = this.#spawn(placement) ?? FAILED;
      }
      this.#state[i] = state;
    });
  }

  #spawn(placement: AmbientPlacement): VfxHandle | null {
    const options: VfxSpawnOptions =
      placement.entity === undefined
        ? { position: placement.position, ambient: true }
        : { entity: placement.entity, ambient: true };
    return this.#vfx.spawn(placement.effect, options);
  }

  stats(): AmbientVfxStats {
    let running = 0;
    let embers = 0;
    this.#placements.forEach((placement, i) => {
      if (at(this.#state, i) <= 0) return;
      running++;
      if (placement.effect === AMBIENT_EMBER_EFFECT) embers++;
    });
    return { placements: this.#placements.length, running, embers };
  }

  /** Removes every ambient effect at once (the area is going away). */
  dispose(): void {
    this.#state.forEach((state, i) => {
      if (state > 0) this.#vfx.kill(state);
      this.#state[i] = OFF;
    });
  }
}
