// Unstable things (mw-e08.8): what hangs or sits precariously and comes loose when something shakes
// it. The `unstable` world property is the force of one push, blast or quake, in joules, that topples
// the thing (docs/design/world-properties.md); the default is so large that nothing is unstable until
// a material or a placement says so. Nothing here names a spell, a chandelier or a kind of blast: any
// shock that reaches an unstable thing through the one stimulus API shakes it, whoever sent it.
//
// - A blunt stimulus carries its amount as impact energy (J), tested against the threshold as it is.
// - A force stimulus is a shove (N·s) and is read as the kinetic energy it gives the thing: I² / (2 m)
//   for a thing of weight m kg, the same energy the shove would put into it free to move.
//
// A hit at or above the threshold lets go of what is held: a suspended body is released (its
// `suspended` property turns false, blamed on whoever sent the shock, and gravity takes it), the same
// release a cut rope gives. Release is the only toppling here: a loose thing already under physics
// needs none. Every release is reported once as `unstableToppled`, so presentation and the alert
// machine can follow (a falling chandelier is loud). A thing that is not unstable ignores the shock.

import type { EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { readProperty } from '../properties/components';
import { WORLD_PROPERTY_SPECS } from '../properties/spec';
import { stimulusResolved } from '../stimulus/stimulus';
import { releaseSuspended, SuspendedComponent } from './ropes';

/** The `unstable` default: a threshold nothing reaches, so the thing is stable. */
const STABLE = WORLD_PROPERTY_SPECS.unstable.default;

/** An unstable thing was shaken loose. */
export interface UnstableToppled {
  readonly tick: number;
  readonly entity: EntityId;
  /** Energy the shock gave it, J. */
  readonly energy: number;
  /** Its `unstable` threshold, J. */
  readonly threshold: number;
  /** Who sent the shock, else null. */
  readonly source: EntityId | null;
}

export const unstableToppled = defineEvent<UnstableToppled>('unstableToppled');

/** The energy a shock of `amount` (J for blunt, N·s for force) gives something of `weight` kg. */
export function shockEnergy(element: 'blunt' | 'force', amount: number, weight: number): number {
  return element === 'blunt' ? amount : (amount * amount) / (2 * Math.max(weight, 1e-6));
}

/**
 * Lets unstable things be shaken loose by blunt and force stimuli (see the file header). Returns a
 * function that removes the subscription. Installed with the mechanisms.
 */
export function unstableFeeds<TInput>(world: World<TInput>): () => void {
  const w: World<never> = world;
  return world.events.on(stimulusResolved, ({ stimulus, hits }) => {
    const { element, source } = stimulus;
    if (element !== 'blunt' && element !== 'force') return;
    for (const { entity, amount } of hits) {
      const threshold = readProperty(w, entity, 'unstable');
      if (threshold >= STABLE) continue;
      const energy = shockEnergy(element, amount, readProperty(w, entity, 'weight'));
      if (energy < threshold || !w.has(entity, SuspendedComponent)) continue;
      releaseSuspended(w, entity, source);
      w.events.emit(unstableToppled, { tick: w.tick, entity, energy, threshold, source });
    }
  });
}
