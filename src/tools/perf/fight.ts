// The scripted fight of the perf-combat scene (mw-e32.13). The scene's twelve creatures fight the
// player on their own (perception and combat AI); the player's side is this script: Ember at a
// round-robin of the scene's `perf-aim` markers, a Thunderclap now and then, all through the spell
// pipeline's `cast` command, so the same spells, VFX and element rules run as in play. The command for
// a tick depends only on the tick (like the agitator, agitator.ts), so two runs of the scene cast the
// same spells at the same ticks and a frame-time measurement is repeatable.

import { givePlayerMagic } from '@game/magic/index';
import {
  learnSpell,
  UndyingComponent,
  type CastCommand,
  type EntityId,
  type Vec3,
  type World,
} from '@sim/index';

/** The scene the fight belongs to. */
export const FIGHT_SCENE = 'perf-combat';
/** The tag that makes a scene spawn an aim marker. */
export const AIM_TAG = 'perf-aim';
/** Mana the player starts with: more than the fight can spend in any measurement run. */
export const FIGHT_MANA = 100_000;

export interface FightTuning {
  /** Seconds between two Embers (0.3 s wind-up and 0.5 s cooldown after the cast: 1.25 s never fizzles). */
  readonly emberEveryS: number;
  /**
   * Seconds between two Thunderclaps: past its 10 s cooldown, and a whole number of Ember periods, so
   * it never lands inside an Ember's cast (a cast started then fizzles "already-casting").
   */
  readonly thunderclapEveryS: number;
  /** Seconds in at which the first Thunderclap is cast. */
  readonly thunderclapFirstS: number;
}

export const DEFAULT_FIGHT_TUNING: FightTuning = Object.freeze({
  emberEveryS: 1.25,
  thunderclapEveryS: 12.5,
  thunderclapFirstS: 6,
});

/** A scene spawn as far as the fight cares. */
export interface FightSpawn {
  readonly position: Vec3;
  readonly tags: readonly string[];
}

export class FightScript {
  private readonly emberPeriod: number;
  private readonly clapPeriod: number;
  private readonly clapFirst: number;

  constructor(
    private readonly caster: EntityId,
    private readonly from: Vec3,
    private readonly aims: readonly Vec3[],
    hz: number,
    tuning: FightTuning = DEFAULT_FIGHT_TUNING,
  ) {
    this.emberPeriod = Math.max(1, Math.round(tuning.emberEveryS * hz));
    this.clapPeriod = Math.max(1, Math.round(tuning.thunderclapEveryS * hz));
    this.clapFirst = Math.round(tuning.thunderclapFirstS * hz);
  }

  /** The spells to cast on `tick` (empty between casts, and always without aim markers). */
  commandsFor(tick: number): readonly CastCommand[] {
    if (this.aims.length === 0 || tick === 0) return [];
    const out: CastCommand[] = [];
    if (tick >= this.clapFirst && (tick - this.clapFirst) % this.clapPeriod === 0) {
      out.push({ type: 'cast', caster: this.caster, spell: 'thunderclap' });
    }
    if (tick % this.emberPeriod === 0) {
      // Total lookup (the index is always in range: the list is non-empty, checked above).
      const index = (tick / this.emberPeriod) % this.aims.length;
      const at = this.aims.reduce((pick, aim, i) => (i === index ? aim : pick), this.from);
      out.push({
        type: 'cast',
        caster: this.caster,
        spell: 'ember',
        aim: { x: at.x - this.from.x, y: 0.4, z: at.z - this.from.z },
      });
    }
    return out;
  }
}

/**
 * The player's side of the fight: a deep mana pool, Ember and Thunderclap learned, and undying (the
 * creatures still hit, but the death screen never interrupts a measurement). Call outside a step.
 */
export function prepareFight<TInput>(world: World<TInput>, player: EntityId): void {
  givePlayerMagic(world, player, FIGHT_MANA);
  learnSpell(world, player, 'ember');
  learnSpell(world, player, 'thunderclap');
  world.add(player, UndyingComponent, true);
}

/**
 * The scripted fight for `sceneId`, or undefined when the scene is not the combat stress scene or has
 * no aim markers. `from` is where the player stands (its spawn).
 */
export function sceneFight(
  sceneId: string,
  caster: EntityId,
  from: Vec3,
  spawns: readonly FightSpawn[],
  hz: number,
  tuning?: FightTuning,
): FightScript | undefined {
  if (sceneId !== FIGHT_SCENE) return undefined;
  const aims = spawns.filter((s) => s.tags.includes(AIM_TAG)).map((s) => s.position);
  return aims.length === 0 ? undefined : new FightScript(caster, from, aims, hz, tuning);
}
