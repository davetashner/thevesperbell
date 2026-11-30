// Waking after a death (mw-e42.5, the wake modes of ./rules.ts): the player comes back with the
// world as it is, not from a save. Nothing here moves the player or touches the level: the game
// brings them to the wake's destination the way an area crossing would (src/game/respawn), so doors,
// switches, containers, facts and the dead stay as they were, and creatures come back only by the
// repopulation rule (a night's rest). `wakePlayer` is the sim's half, run on the player standing at
// the destination, between steps:
//
// - the death ends (PlayerDeath goes, so input is heard again);
// - health is the wake's share of its maximum, and stamina and mana gain theirs: the rest table of
//   the lamp woken at (content `rest-point`, `restores`), or everything when there is no table.
//   Health never wakes below one point;
// - the rule's rescuer fact goes up by one (`horn.rescues`: Horn carried you), and so does
//   `player.deaths`, the count of deaths the world remembers. A death answered by loading a save
//   leaves no trace, so only wakes count;
// - `player.respawned` goes out once, with the rule's wake text key.
//
// Nothing else is taken from or given to the player.

import { HealthComponent } from '../combat/damage/components';
import { roundPoints } from '../combat/damage/types';
import type { EntityId } from '../core/component';
import type { World } from '../core/world';
import type { ItemPool } from '../items/consumables';
import { DEFAULT_REST_POOLS } from '../rest/rules';
import { PlayerDeath, playerRespawned } from './death';
import type { RespawnMode } from './rules';

/** Int fact: deaths the player woke from (deaths answered by loading a save are not kept). */
export const PLAYER_DEATHS_FACT = 'player.deaths';

/** The share of each pool's maximum a wake restores (a rest point kind's `restores`). */
export type WakeRestores = Readonly<Record<ItemPool, number>>;

/** A wake with no rest table restores everything. */
export const FULL_WAKE: WakeRestores = Object.freeze({ health: 1, stamina: 1, mana: 1 });

export interface WakeOptions {
  readonly player: EntityId;
  /** The rule that woke the player, and its mode. */
  readonly rule: string | null;
  readonly mode: RespawnMode;
  /** The rest table of the lamp woken at; FULL_WAKE when omitted. */
  readonly restores?: WakeRestores;
  /** The rule's rescuer fact (a declared int fact), if it names one. */
  readonly rescuerFact?: string | undefined;
  /** The rule's wake text key, if it names one. */
  readonly text?: string | undefined;
}

/**
 * Wakes `options.player` where it stands (see the file header). Call between sim steps.
 * @throws RangeError for a share outside 0–1.
 */
export function wakePlayer(world: World<never>, options: WakeOptions): void {
  const { player, rule, mode, rescuerFact, text } = options;
  const restores = options.restores ?? FULL_WAKE;
  for (const share of Object.values(restores)) {
    if (!(share >= 0 && share <= 1)) {
      throw new RangeError(`a wake restores a share of 0 to 1 of a pool, got ${String(share)}`);
    }
  }
  if (world.isRegistered(PlayerDeath) && world.has(player, PlayerDeath)) {
    world.remove(player, PlayerDeath);
  }
  const health = world.isRegistered(HealthComponent)
    ? world.get(player, HealthComponent)
    : undefined;
  if (health !== undefined) {
    const current = roundPoints(Math.min(health.max, Math.max(1, health.max * restores.health)));
    world.set(player, HealthComponent, Object.freeze({ ...health, current }));
  }
  for (const pool of ['stamina', 'mana'] as const) {
    const { max, restore } = DEFAULT_REST_POOLS[pool];
    restore(world, player, max(world, player) * restores[pool]);
  }
  if (rescuerFact !== undefined) world.facts.increment(rescuerFact);
  world.facts.increment(PLAYER_DEATHS_FACT);
  world.events.emit(playerRespawned, {
    tick: world.tick,
    player,
    mode,
    rule,
    slot: null,
    ...(text !== undefined && { text }),
  });
}
