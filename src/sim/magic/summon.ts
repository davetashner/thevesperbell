// Summons (mw-e06.10): a spell raises a temporary creature that fights for its caster. Everything
// reuses what the world already has; nothing here is a special case for one spell.
//
// - Allegiance. A summon joins its caster's faction (a player's summon joins `player`) and its own
//   stances toward other factions are cleared, so the creature definition's `towardPlayer` cannot
//   turn it on its caster. The faction rules then do the rest: `sameFaction`/`alliesByStance` (the
//   hit rules' ally check) make its attacks skip the caster and the caster's allies, and a hostile
//   creature regards it by `relation(hostile, summon)`, the stance toward the caster's faction (a
//   wolf hostile to the player is hostile to the player's summons). A caster in no known faction
//   leaves the summon in its definition's own faction, unless `uncommittedCaster` names the faction
//   such a caster summons for (the game's player has no membership and passes `player`).
// - Caps. `maxActive` counts live summons of one caster, one spell and one creature. Past it the
//   OLDEST (earliest spawned, lowest id on a tie) is dismissed with its on-expire ops; the cast is
//   never refused for the cap. A `count` above `maxActive` therefore keeps only the newest.
// - Material. `consumes {property, radius, count}`: entities with the world property within `radius`
//   of the summon point (the caster excluded), nearest first. A learned-spell cast with too few is
//   refused by the `summon` cast gate as `no-material` before anything is spent (a SpellFizzled; the
//   mana is never taken, so it is refunded in full). A free cast (a scroll) skips gates, so the op
//   refuses itself (`SummonRefused`). On success the consumed entities are removed and the summons
//   appear at their positions (a ring round the point when there is no material).
// - Duration. `duration` seconds after it spawned the summon is dismissed (`expired`): its on-expire
//   ops run at its feet, it is removed, and `SummonDismissed` is emitted. A summon that dies is
//   released from the ledger (`died`), its corpse left to the creature rules; on-expire ops run there
//   too. On-expire ops strike no target, so only point ops (stimulus, force) have effect.
// - Leaving something behind. `leaves {property}` spawns an inert object with that world property at
//   the summon's feet when it expires or is replaced (not when it dies: its corpse is the creature's).
//   Animate Bones leaves `remains`, so the bones can be raised again.
// - Saves. The state is the `magic.summon` component on the summon, so snapshots, state hashes and
//   replays carry it. The `magic` save section saves it (mw-e06.18, src/sim/magic/persistence.ts); the
//   creature section keeps the summon's body and AI, and its faction comes back with the world.
//
// Deterministic: sim clock and spawn order only; no randomness.

import type { SpellEntry } from '@content/index';
import { zeroHealth } from '../targeting/lock-on';
import { defineComponent, type EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { CreatureComponent } from '../creatures/components';
import { spawnCreature, type CreatureSpawnOptions } from '../creatures/spawn';
import { factionOf } from '../factions';
import { cos, hypot, sin } from '../math';
import { addProperties, forEachWithProperty } from '../properties/components';
import type { WorldPropertyKey } from '../properties/spec';
import { placeEntity, placementOf } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';
import type { CastGate, SpellPipeline } from './pipeline';
import type { OpContext, OpOf } from './registry';

type SummonOp = OpOf<'summon'>;
type Consumes = NonNullable<SummonOp['consumes']>;
type Effect = SpellEntry['effects'][number];

/** Radius of the ring several summons without material stand on, metres. */
export const SUMMON_RING_RADIUS = 1;

/** Radius of the object a dismissed summon leaves behind, metres. */
const LEFT_BEHIND_RADIUS = 0.3;

/** Why a summon ends. */
export type SummonDismissReason = 'expired' | 'replaced' | 'died';

/** Why a summon was refused. */
export type SummonRefusal = 'no-material' | 'unknown-creature' | 'unknown-faction';

/** One live summon (`magic.summon`; a snapshot key, never renamed). */
export interface SummonState {
  readonly caster: EntityId;
  readonly spell: string;
  readonly creature: string;
  readonly spawnedTick: number;
  /** First tick it is gone. */
  readonly expiresTick: number;
  /** Ops applied at its feet when it is dismissed. */
  readonly onExpire: readonly Effect[];
  /** World property of the inert object left where it stood when it expires or is replaced. */
  readonly leaves?: string;
}
export const SummonComponent = defineComponent<SummonState>('magic.summon');

export interface SummonSpawnedInfo {
  readonly tick: number;
  readonly caster: EntityId;
  readonly spell: string;
  readonly entity: EntityId;
  readonly creature: string;
  readonly at: Vec3;
  readonly expiresTick: number;
}
/** A summon appeared (render and audio play the arrival cue). */
export const SummonSpawned = defineEvent<SummonSpawnedInfo>('SummonSpawned');

export interface SummonDismissedInfo {
  readonly tick: number;
  readonly caster: EntityId;
  readonly spell: string;
  readonly entity: EntityId;
  readonly creature: string;
  /** Where it stood, or null when it had no placement. */
  readonly at: Vec3 | null;
  readonly reason: SummonDismissReason;
}
/** A summon ended: its duration ran out, a newer one replaced it past the cap, or it died. */
export const SummonDismissed = defineEvent<SummonDismissedInfo>('SummonDismissed');

export interface SummonRefusedInfo {
  readonly tick: number;
  readonly caster: EntityId;
  readonly creature: string;
  readonly reason: SummonRefusal;
}
/** A summon that reached its op was refused (nothing consumed). */
export const SummonRefused = defineEvent<SummonRefusedInfo>('SummonRefused');

export interface SummonOptions {
  /** The creatures that can be summoned and the factions they join. */
  readonly creatures: CreatureSpawnOptions;
  /**
   * The faction a caster with no faction membership summons for. The game passes `player`: the
   * player entity is in no faction, so without it their servant would keep its definition's own
   * faction (a Forgotten skeleton) and turn on them. Omitted: such a caster's summon keeps its own.
   */
  readonly uncommittedCaster?: string;
}

/** One entity of the required material and where it stands. */
interface Material {
  readonly entity: EntityId;
  readonly at: Vec3;
}

const distance = (a: Vec3, b: Vec3): number => hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The material `consumes` asks for around `point`, nearest first (ties by id), without `caster`. */
function materialNear(
  world: World<never>,
  caster: EntityId,
  point: Vec3,
  consumes: Consumes,
): readonly Material[] {
  const found: (Material & { readonly apart: number })[] = [];
  forEachWithProperty(world, consumes.property as WorldPropertyKey, (entity) => {
    const at = placementOf(world, entity);
    if (entity === caster || at === undefined) return;
    // Material is inert: a living creature that carries the property (a skeleton that is `remains`
    // in name only) is never raised. A dead one, at zero health, is.
    if (world.has(entity, CreatureComponent) && !zeroHealth(world, entity)) return;
    const apart = distance(at, point);
    if (apart <= consumes.radius) found.push({ entity, at, apart });
  });
  found.sort((a, b) => a.apart - b.apart || a.entity - b.entity);
  return found;
}

const ringAround = (point: Vec3, index: number, count: number): Vec3 => {
  if (count === 1) return point;
  const angle = (2 * Math.PI * index) / count;
  return {
    x: point.x + SUMMON_RING_RADIUS * cos(angle),
    y: point.y,
    z: point.z + SUMMON_RING_RADIUS * sin(angle),
  };
};

/**
 * Wires summoning into a world that has `installSpells` and creatures: the `summon` op, the
 * `no-material` cast gate and the system that dismisses summons that expire or die. Once, outside a
 * step.
 */
export function installSpellSummons(
  world: World<never>,
  pipeline: SpellPipeline,
  options: SummonOptions,
): void {
  world.register(SummonComponent);
  /** Summons dismissed this tick; their removal is deferred to the end of the tick. */
  const retiring = new Set<EntityId>();

  const dismiss = (entity: EntityId, state: SummonState, reason: SummonDismissReason): void => {
    retiring.add(entity);
    const at = placementOf(world, entity) ?? null;
    if (at !== null) {
      const ctx: OpContext = {
        world,
        caster: state.caster,
        target: null,
        point: at,
        delivery: entity,
        damage: pipeline.damage,
        statuses: pipeline.statuses,
      };
      for (const op of state.onExpire) pipeline.ops.require(op.op)(ctx, op);
    }
    if (at !== null && state.leaves !== undefined && reason !== 'died') {
      // What it was made of stays behind, inert and usable again (a summoned skeleton's bones).
      const left = world.spawn();
      addProperties(world, left, { [state.leaves]: true });
      placeEntity(world, left, at, LEFT_BEHIND_RADIUS);
    }
    world.events.emit(SummonDismissed, {
      tick: world.tick,
      caster: state.caster,
      spell: state.spell,
      entity,
      creature: state.creature,
      at: at === null ? null : { x: at.x, y: at.y, z: at.z },
      reason,
    });
    if (reason === 'died') world.remove(entity, SummonComponent);
    else world.destroy(entity);
  };

  /** Live summons of one caster, spell and creature, oldest first. */
  const active = (caster: EntityId, spell: string, creature: string) => {
    const mine: { entity: EntityId; state: SummonState }[] = [];
    world.query(SummonComponent).forEach((entity, state) => {
      if (retiring.has(entity)) return;
      if (state.caster === caster && state.spell === spell && state.creature === creature) {
        mine.push({ entity, state });
      }
    });
    return mine.sort((a, b) => a.state.spawnedTick - b.state.spawnedTick || a.entity - b.entity);
  };

  pipeline.ops.register('summon', (ctx, op) => {
    const creatureId = op.creature.id;
    const spell = ctx.spell ?? '';
    const refuse = (reason: SummonRefusal) => {
      world.events.emit(SummonRefused, {
        tick: world.tick,
        caster: ctx.caster,
        creature: creatureId,
        reason,
      });
      return undefined;
    };
    const material =
      op.consumes === undefined ? [] : materialNear(world, ctx.caster, ctx.point, op.consumes);
    const need = op.consumes?.count ?? 0;
    if (material.length < need) {
      refuse('no-material');
      return undefined;
    }

    const casterFaction = factionOf(world, ctx.caster) ?? options.uncommittedCaster;
    const faction =
      casterFaction !== undefined && options.creatures.factions.has(casterFaction)
        ? casterFaction
        : undefined;
    const ticks = Math.max(1, Math.round(op.duration * world.clock.hz));
    const created: { entity: EntityId; state: SummonState }[] = [];
    for (let i = 0; i < op.count; i++) {
      const used = material.slice(0, need);
      const at = used[i % used.length]?.at ?? ringAround(ctx.point, i, op.count);
      const result = spawnCreature(world, options.creatures, {
        creature: creatureId,
        at,
        ...(faction !== undefined && { faction, toward: {} }),
      });
      if (!result.ok) {
        refuse(result.error.kind === 'unknown-creature' ? 'unknown-creature' : 'unknown-faction');
        break;
      }
      const state: SummonState = Object.freeze({
        caster: ctx.caster,
        spell,
        creature: creatureId,
        spawnedTick: world.tick,
        expiresTick: world.tick + ticks,
        onExpire: op.onExpire,
        ...(op.leaves !== undefined && { leaves: op.leaves.property }),
      });
      world.add(result.entity, SummonComponent, state);
      // A destroyed id can be reused by this very spawn.
      retiring.delete(result.entity);
      created.push({ entity: result.entity, state });
      world.events.emit(SummonSpawned, {
        tick: world.tick,
        caster: ctx.caster,
        spell,
        entity: result.entity,
        creature: creatureId,
        at: { x: at.x, y: at.y, z: at.z },
        expiresTick: state.expiresTick,
      });
      // Past the cap the oldest go (a spawn made outside a step is already in the query, one made
      // inside it is not, so the new ones are counted by hand).
      const made = new Set(created.map((c) => c.entity));
      const live = [
        ...active(ctx.caster, spell, creatureId).filter((c) => !made.has(c.entity)),
        ...created.filter((c) => !retiring.has(c.entity)),
      ];
      for (const old of live.slice(0, Math.max(0, live.length - op.maxActive))) {
        dismiss(old.entity, old.state, 'replaced');
      }
    }
    const kept = created.filter((c) => !retiring.has(c.entity));
    if (created.length === 0) return undefined;
    for (const { entity } of material.slice(0, need)) world.destroy(entity);
    return { creature: creatureId, summoned: kept.length, consumed: need };
  });

  const gate: CastGate = {
    name: 'summon',
    check: ({ request, spell }) => {
      if (request.aim === undefined) return undefined;
      const aim = request.aim;
      for (const effect of spell.effects) {
        if (effect.op !== 'summon' || effect.consumes === undefined) continue;
        if (
          materialNear(world, request.caster, aim, effect.consumes).length < effect.consumes.count
        ) {
          return 'no-material';
        }
      }
      return undefined;
    },
  };
  pipeline.addGate(gate);

  world.addSystem({
    name: 'summons',
    run: () => {
      retiring.clear();
      const due: { entity: EntityId; state: SummonState; reason: SummonDismissReason }[] = [];
      world.query(SummonComponent).forEach((entity, state) => {
        if (zeroHealth(world, entity)) due.push({ entity, state, reason: 'died' });
        else if (world.tick >= state.expiresTick) due.push({ entity, state, reason: 'expired' });
      });
      for (const { entity, state, reason } of due) dismiss(entity, state, reason);
    },
  });
}
