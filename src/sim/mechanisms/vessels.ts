// Water vessels (mw-e08.6): basins, buckets and scale pans that fill when water reaches them. A vessel
// is any entity given a `WaterVesselComponent` (a scene author's choice, with the `container`
// property); nothing here names a spell. Water reaches a vessel through the one stimulus API (a
// splash, a conjured burst, rain on an open basin), and each resolution that hits it pours in
// `amount` (the wetness the stimulus delivered there) × `kgPerWetness` kilograms, up to the vessel's
// capacity. The water counts: the entity's `weight` property rises by what it took in, so a pressure
// plate that reads weight (a scale pan) feels the water and a heavy basin is harder to shove.
//
// An entity without the component takes the water as wetness only, so nothing existing changes. A
// vessel is given a `wetness` of 0 if it has none (water only reaches what can get wet).

import type { EntityId } from '../core/component';
import { defineComponent } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { addProperties, assignProperty, hasProperty, readProperty } from '../properties/components';
import { stimulusResolved } from '../stimulus/stimulus';

/** Kilograms of water one unit of delivered wetness pours into a vessel (a full splash fills 20 kg). */
export const WATER_KG_PER_WETNESS = 20;

/** What a vessel holds (`mechanisms.water-vessel`). Plain data. */
export interface WaterVessel {
  /** Most water it holds, kg (> 0). */
  readonly capacity: number;
  /** Water in it now, kg (0..capacity). */
  readonly held: number;
}
export const WaterVesselComponent = defineComponent<WaterVessel>('mechanisms.water-vessel');

/** A vessel took in water. */
export interface VesselFilledInfo {
  readonly tick: number;
  readonly entity: EntityId;
  /** Water added by this pour, kg. */
  readonly added: number;
  /** Water held after it, kg. */
  readonly held: number;
  /** Who sent the water, else null. */
  readonly source: EntityId | null;
}
export const vesselFilled = defineEvent<VesselFilledInfo>('vesselFilled');

/** Makes `entity` a vessel of `capacity` kg, empty. Call outside a step. */
export function makeWaterVessel(world: World<never>, entity: EntityId, capacity: number): void {
  if (!(capacity > 0) || !Number.isFinite(capacity)) {
    throw new RangeError('a vessel needs a finite capacity > 0');
  }
  // Registered on first use, so a world with no vessels carries no trace of them (its snapshots and
  // hashes are unchanged).
  if (!world.isRegistered(WaterVesselComponent)) world.register(WaterVesselComponent);
  world.add(entity, WaterVesselComponent, { capacity, held: 0 });
  // Water reaches only what has a `wetness` to raise; a vessel takes water without getting wet.
  if (!hasProperty(world, entity, 'wetness')) addProperties(world, entity, { wetness: 0 });
}

/**
 * Lets vessels fill from water stimuli (see the file header). Returns a function that removes the
 * subscription. Installed with the mechanisms.
 */
export function vesselFeeds<TInput>(world: World<TInput>): () => void {
  const w: World<never> = world;
  return world.events.on(stimulusResolved, ({ stimulus, hits }) => {
    if (stimulus.element !== 'water') return;
    for (const { entity, amount } of hits) {
      const vessel = w.isRegistered(WaterVesselComponent)
        ? w.get(entity, WaterVesselComponent)
        : undefined;
      if (vessel === undefined) continue;
      const added = Math.min(vessel.capacity - vessel.held, amount * WATER_KG_PER_WETNESS);
      if (added <= 0) continue;
      const held = vessel.held + added;
      w.set(entity, WaterVesselComponent, { ...vessel, held });
      const { source } = stimulus;
      assignProperty(
        w,
        entity,
        'weight',
        readProperty(w, entity, 'weight') + added,
        source === null ? {} : { source },
      );
      w.events.emit(vesselFilled, { tick: w.tick, entity, added, held, source });
    }
  });
}
