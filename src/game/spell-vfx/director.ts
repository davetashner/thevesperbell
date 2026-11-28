// Drawing the new spell deliveries (mw-e06.26): turns the sim's events into the spell VFX drawings.
// It only listens and draws; it never writes sim state, so replays and goldens cannot move.
//
//   SpellHit (aoe, the point hit)  -> the area slot's ring, cone or wall strip, held a moment
//   SpellBeamTraced (+ SpellCast)  -> the beam slot, one drawing per straight run (a bounce bends it)
//   SpellVolumeSpawned             -> a lingering ring, cone or strip; closed on SpellVolumeExpired
//   SpellVolumeTicked              -> that volume's drawing pulses once
//
// A beam is traced before its SpellCast (which names the spell), so a trace waits for its cast in the
// same sim tick. A volume belongs to the caster's latest SpellHit. `update` runs the hold timers; the
// owner calls `dispose` when the area is swapped out, which closes every drawing and stops listening,
// so a spell mid-flight leaks nothing.

import type { SpellEntry } from '@content/index';
import {
  SpellBeamTraced,
  SpellCast,
  SpellHit,
  SpellVolumeExpired,
  SpellVolumeSpawned,
  SpellVolumeTicked,
  type EntityId,
  type EventBus,
  type Vec3,
} from '@sim/index';
import type { ResolvedSpellVfx } from './library.ts';
import type { SpellVfxPlayer, SpellVfxPlaying, SpellVfxPulsing } from './player.ts';
import { AREA_HOLD_SECONDS, BEAM_HOLD_SECONDS, planArea, planVolume } from './shapes.ts';

/** What the director needs of the player (a SpellVfxPlayer satisfies it). */
export type ShapeVfxPlayer = Pick<SpellVfxPlayer, 'shape' | 'beamPath'>;

export interface ShapeVfxOptions {
  readonly events: Pick<EventBus, 'on'>;
  readonly player: ShapeVfxPlayer;
  /** A spell by id. */
  readonly spells: (id: string) => SpellEntry | undefined;
  /** A spell's resolved `vfx` block. */
  readonly resolve: (spell: SpellEntry) => ResolvedSpellVfx;
  /** Where `caster` faces, to aim a cone or wall; undefined (or none) aims north like the sim. */
  readonly facing?: (caster: EntityId) => Vec3 | undefined;
}

interface Held {
  readonly playing: SpellVfxPlaying;
  left: number;
}

interface LiveBeam extends Held {
  readonly playing: SpellVfxPlaying & { retrace(next: readonly { from: Vec3; to: Vec3 }[]): void };
}

/** Listens for the new deliveries and draws them. */
export class ShapeVfxDirector {
  readonly #options: ShapeVfxOptions;
  readonly #off: (() => void)[] = [];
  readonly #held = new Set<Held>();
  readonly #beams = new Map<EntityId, LiveBeam>();
  readonly #volumes = new Map<EntityId, SpellVfxPulsing>();
  readonly #lastSpell = new Map<EntityId, string>();
  readonly #waiting = new Map<EntityId, (spell: string) => void>();

  constructor(options: ShapeVfxOptions) {
    this.#options = options;
    const { events } = options;
    this.#off.push(
      events.on(SpellHit, (hit) => {
        this.#lastSpell.set(hit.caster, hit.spell);
        if (hit.target === null) this.#instant(hit.spell, hit.caster, hit.point);
      }),
      events.on(SpellBeamTraced, (traced) => {
        const live = this.#beams.get(traced.delivery);
        if (live !== undefined) {
          live.playing.retrace(traced.segments);
          live.left = BEAM_HOLD_SECONDS;
          return;
        }
        this.#waiting.set(traced.delivery, (spell) => {
          this.#beam(spell, traced.delivery, traced.segments);
        });
      }),
      events.on(SpellCast, (cast) => {
        this.#waiting.get(cast.delivery)?.(cast.spell);
        this.#waiting.delete(cast.delivery);
      }),
      events.on(SpellVolumeSpawned, (spawned) => {
        const spell = this.#lastSpell.get(spawned.caster);
        const entry = spell === undefined ? undefined : this.#options.spells(spell);
        const plan = planVolume(spawned.shape);
        if (entry === undefined || plan === undefined) return;
        const drawing = this.#options.player.shape(this.#options.resolve(entry), plan);
        if (drawing !== undefined) this.#volumes.set(spawned.volume, drawing);
      }),
      events.on(SpellVolumeTicked, (ticked) => {
        this.#volumes.get(ticked.volume)?.pulse();
      }),
      events.on(SpellVolumeExpired, (expired) => {
        this.#volumes.get(expired.volume)?.stop();
        this.#volumes.delete(expired.volume);
      }),
    );
  }

  /** Drawings alive now (volumes, held areas and beams), for tests and the e2e probe. */
  get live(): number {
    return this.#volumes.size + this.#held.size;
  }

  #instant(spellId: string, caster: EntityId, centre: Vec3): void {
    const spell = this.#options.spells(spellId);
    if (spell?.delivery.kind !== 'aoe') return;
    const vfx = this.#options.resolve(spell);
    if (vfx.area === undefined) return; // the spell has no area slot
    const plan = planArea(spell.delivery.shape, centre, this.#options.facing?.(caster));
    const playing = this.#options.player.shape(vfx, plan);
    if (playing === undefined) return;
    this.#held.add({ playing, left: AREA_HOLD_SECONDS + vfx.area.growSeconds });
  }

  #beam(spellId: string, delivery: EntityId, segments: readonly { from: Vec3; to: Vec3 }[]): void {
    const spell = this.#options.spells(spellId);
    if (spell === undefined) return;
    const playing = this.#options.player.beamPath(this.#options.resolve(spell), segments);
    if (playing === undefined) return;
    const live: LiveBeam = { playing, left: BEAM_HOLD_SECONDS };
    this.#beams.set(delivery, live);
    this.#held.add(live);
  }

  /** Runs the hold timers: a drawing that has held long enough closes. */
  update(seconds: number): void {
    this.#waiting.clear(); // a trace never waits past its own tick
    for (const held of this.#held) {
      held.left -= seconds;
      if (held.left > 0) continue;
      held.playing.stop();
      this.#held.delete(held);
    }
    for (const [delivery, beam] of this.#beams)
      if (!this.#held.has(beam)) this.#beams.delete(delivery);
  }

  /** Stops listening and closes every drawing (the area is being swapped out). */
  dispose(): void {
    for (const off of this.#off.splice(0)) off();
    for (const held of this.#held) held.playing.stop();
    this.#held.clear();
    this.#beams.clear();
    for (const volume of this.#volumes.values()) volume.stop();
    this.#volumes.clear();
    this.#waiting.clear();
  }
}
