// Rest lamps (mw-e42.4): rest points lit like a bonfire. A lamp is an ordinary rest point (its kind's
// data says it needs fire, so an unlit lamp refuses with `no-fire`) whose spawn names a lit fact
// (`RestPoint.fact`, `world.<place>.lamp-lit`). Nothing here lights it: any heat that makes it burn
// (the `light` verb's strike, a fire bolt, a torch) goes through the fire rules like any other flame.
//
// - Claiming. When a lamp ignites (`fireIgnited`), its lit fact is set and it becomes the player's
//   current lamp. Resting at a lamp (`rest.completed` naming it) makes it the current lamp again, so
//   the last lamp lit or rested at is home.
// - The current lamp is two world facts, `rest.lamp.scene` and `rest.lamp.spawn` (content
//   `fact/rest.json`): exactly the scene and spawn a respawn destination names. Facts are saved with
//   the world-facts section and cross areas with the transit carry, so no save section of its own.
//   `currentLamp` reads them back. Where the lamp stands is its spawn's position in that scene.
// - Staying lit. Loading a level burns out fires the level's data did not light (they would have
//   burnt out by now; src/sim/deltas/persistence.ts `settle`). A lamp whose lit fact is set holds its
//   flame instead (`keepsItsFlame`, the settle option `keepBurning`), so its saved `burning` state
//   stands: a lit lamp stays lit, and one put out by water stays out.
//
// `restLampClaimed` says each time a lamp becomes the current lamp and why.

import type { EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { fireIgnited } from '../elements/fire';
import type { FactReader } from '../facts/conditions';
import { restPointOf, RestPointComponent, type RestPoint } from './points';
import { restCompleted } from './rest';

/** Fact holding the scene id of the player's current lamp. */
export const CURRENT_LAMP_SCENE_FACT = 'rest.lamp.scene';
/** Fact holding the spawn id of the player's current lamp in that scene. */
export const CURRENT_LAMP_SPAWN_FACT = 'rest.lamp.spawn';

/** The player's current lamp: where waking after death goes (a respawn destination's shape). */
export interface CurrentLamp {
  readonly scene: string;
  readonly spawn: string;
}

/** A lamp became the current lamp. */
export interface RestLampClaimed {
  readonly tick: number;
  readonly scene: string;
  /** The lamp's spawn id. */
  readonly spawn: string;
  /** Its lit fact. */
  readonly fact: string;
  /** Whether it was just lit, or rested at. */
  readonly cause: 'lit' | 'rest';
}

export const restLampClaimed = defineEvent<RestLampClaimed>('rest.lamp-claimed');

/** The player's current lamp, or undefined before any lamp was lit. */
export function currentLamp(facts: FactReader): CurrentLamp | undefined {
  const scene = facts.get(CURRENT_LAMP_SCENE_FACT);
  const spawn = facts.get(CURRENT_LAMP_SPAWN_FACT);
  return typeof scene === 'string' && typeof spawn === 'string' ? { scene, spawn } : undefined;
}

/** The lamp `entity` is (a rest point with a lit fact), or undefined. */
function lampOf(world: World<never>, entity: EntityId): Required<RestPoint> | undefined {
  const point = restPointOf(world, entity);
  return point?.fact === undefined ? undefined : (point as Required<RestPoint>);
}

/**
 * Whether `entity` is a lamp that has been lit: loading a level leaves its flame as saved rather
 * than burning it out (the settle option `keepBurning`).
 */
export function keepsItsFlame(world: World<never>, entity: EntityId): boolean {
  const lamp = lampOf(world, entity);
  return lamp !== undefined && world.facts.get(lamp.fact) === true;
}

/** Settings of `installRestLamps`. */
export interface RestLampsOptions {
  /** The id of the scene the world holds: the current lamp's `scene`. */
  readonly scene: string;
}

/**
 * Lamps of `options.scene` set their lit fact when they ignite, and become the current lamp when lit
 * or rested at (see the file header). Returns a function that uninstalls it. Once per world.
 */
export function installRestLamps(world: World<never>, options: RestLampsOptions): () => void {
  const { scene } = options;
  const claim = (entity: EntityId, cause: RestLampClaimed['cause']): void => {
    const lamp = lampOf(world, entity);
    if (lamp === undefined) return;
    world.facts.set(lamp.fact, true);
    world.facts.set(CURRENT_LAMP_SCENE_FACT, scene);
    world.facts.set(CURRENT_LAMP_SPAWN_FACT, lamp.id);
    world.events.emit(restLampClaimed, {
      tick: world.tick,
      scene,
      spawn: lamp.id,
      fact: lamp.fact,
      cause,
    });
  };
  const offs = [
    world.events.on(fireIgnited, ({ entity }) => {
      claim(entity, 'lit');
    }),
    world.events.on(restCompleted, ({ point, kind }) => {
      if (!world.isRegistered(RestPointComponent)) return;
      const entity = world
        .query(RestPointComponent)
        .ids()
        .find((own) => {
          const rest = world.get(own, RestPointComponent);
          return rest?.id === point && rest.kind === kind;
        });
      if (entity !== undefined) claim(entity, 'rest');
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
