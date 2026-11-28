// Miscasts (mw-e06.13): what happens when a cast is botched. "Botched" is already decided upstream:
// mana (e06.3) emits `MiscastRequested` for a cast that went past the available mana (severity =
// deficit / cost), and the cast phase (e06.4) emits it for a wind-up interrupted in its last 20 %
// (severity = how far the wind-up had got). This module listens and resolves it:
//
//   1. the spell's school picks the miscast table (content `miscast-table`); no table, no miscast;
//   2. severity picks a band (low < 1/3 ≤ mid < 2/3 ≤ high);
//   3. one outcome is drawn from that band's weighted outcomes, from the world's seeded `miscast`
//      stream (the same seed and history draw the same outcome);
//   4. the outcome's effect ops run on the caster, at the caster's feet, through the same op handlers
//      as any spell (so heat ignites what is flammable, a status applies, a force shoves) with
//      amounts scaled by severity (×0.5 at 0 up to ×1 at 1);
//   5. `MiscastOccurred` is emitted for render, audio and UI (the cue ids are placeholders).
//
// Safety. Self-damage is capped here whatever the table says: a miscast takes at most a quarter of
// the caster's max health in total, and never more than leaves 1 point (it cannot kill). The cap
// allows for the caster's own vulnerabilities. A `noise` op sounds at its loudness at the caster
// (any phase), where stealth and AI hear it.

import type { MiscastBand, MiscastTableEntry, SpellEntry } from '@content/index';
import { ResistancesComponent, healthOf } from '../combat/damage';
import type { EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { noiseEmitted } from '../noise/events';
import { placementOf } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';
import type { Rng } from '../rng';
import { MiscastRequested, type MiscastRequestedInfo } from './mana';
import type { SpellPipeline } from './pipeline';
import { scaleEffect } from './scale';

/** Name of the seeded random stream outcomes are drawn from. */
export const MISCAST_STREAM = 'miscast';

type Effect = SpellEntry['effects'][number];
/** One outcome of a loaded miscast table. */
export type MiscastOutcome = MiscastTableEntry['outcomes'][number];

/** Severity at which each band starts: low from 0, mid from 1/3, high from 2/3. */
export const MISCAST_BAND_EDGES = Object.freeze({ mid: 1 / 3, high: 2 / 3 });

/** The most health a miscast may take from its caster, as a share of max health. */
export const MISCAST_SELF_DAMAGE_SHARE = 0.25;

/** The band a severity in [0, 1] falls in. */
export function miscastBandOf(severity: number): MiscastBand {
  if (severity >= MISCAST_BAND_EDGES.high) return 'high';
  return severity >= MISCAST_BAND_EDGES.mid ? 'mid' : 'low';
}

/** A miscast happened: its outcome was drawn and applied. Render and audio bind to the cues. */
export interface MiscastOccurredInfo {
  readonly tick: number;
  readonly caster: EntityId;
  readonly spell: string;
  readonly school: string;
  readonly table: string;
  readonly outcome: string;
  readonly band: MiscastBand;
  readonly severity: number;
  /** What botched the cast: over-cast (mana) or an interruption late in the wind-up. */
  readonly cause: 'overcast' | 'interrupted';
  /** Placeholder presentation cues. */
  readonly vfxCue: string;
  readonly sfxCue: string;
  /** Health the caster lost to the outcome. */
  readonly damage: number;
  /** Effect ops that took effect. */
  readonly applied: number;
}
export const MiscastOccurred = defineEvent<MiscastOccurredInfo>('MiscastOccurred');

/** Share of an outcome's amounts applied at `severity`: 0.5 at 0, 1 at 1. */
export const miscastMagnitude = (severity: number): number => 0.5 + 0.5 * severity;

/** The outcomes of `table` that can be drawn at `severity`'s band. */
export function outcomesInBand(
  table: MiscastTableEntry,
  severity: number,
): readonly MiscastOutcome[] {
  const band = miscastBandOf(severity);
  return table.outcomes.filter((o) => o.bands.includes(band));
}

/** Draws one outcome of `table` for `severity` from `rng` (weighted; deterministic for a seed). */
export function drawMiscastOutcome(
  table: MiscastTableEntry,
  severity: number,
  rng: Rng,
): MiscastOutcome {
  return rng.weighted(
    outcomesInBand(table, severity).map((value) => ({ value, weight: value.weight })),
  );
}

/** Health a miscast may still take from `caster`: a quarter of max, always leaving 1 point. */
function damageBudget(world: World<never>, caster: EntityId): number {
  const health = healthOf(world, caster);
  if (health === undefined) return 0;
  return Math.max(0, Math.min(health.max * MISCAST_SELF_DAMAGE_SHARE, health.current - 1));
}

/** `op` (a damage op) shrunk so that its worst case, with the caster's vulnerabilities, fits `budget`. */
function capDamage(
  world: World<never>,
  caster: EntityId,
  op: Extract<Effect, { op: 'damage' }>,
  budget: number,
): Effect {
  const multipliers = world.get(caster, ResistancesComponent)?.multipliers ?? {};
  let worst = 0;
  for (const [type, points] of Object.entries(op.amounts)) {
    worst += points * Math.max(1, (multipliers as Record<string, number | undefined>)[type] ?? 1);
  }
  return worst <= budget ? op : scaleEffect(op, budget / worst);
}

/** What `applyMiscast` did. */
export interface MiscastApplied {
  readonly damage: number;
  readonly applied: number;
}

/**
 * Applies `outcome` to `caster` at `severity`: each op in order, on the caster, at its feet. Damage
 * is capped (see the file header); a caster with no placement takes only the ops that need no place.
 */
export function applyMiscast(
  world: World<never>,
  pipeline: SpellPipeline,
  caster: EntityId,
  outcome: MiscastOutcome,
  severity: number,
): MiscastApplied {
  const at = placementOf(world, caster);
  const point: Vec3 | undefined = at === undefined ? undefined : { x: at.x, y: at.y, z: at.z };
  const magnitude = miscastMagnitude(severity);
  let budget = damageBudget(world, caster);
  let damage = 0;
  let applied = 0;
  for (const raw of outcome.effects) {
    if (point === undefined) continue;
    if (raw.op === 'noise') {
      world.events.emit(noiseEmitted, {
        tick: world.tick,
        position: point,
        loudness: raw.loudness,
        kind: 'spell',
        entity: null,
        source: caster,
        tags: ['magic', 'miscast'],
      });
      applied += 1;
      continue;
    }
    const scaled = scaleEffect(raw, magnitude);
    const op = scaled.op === 'damage' ? capDamage(world, caster, scaled, budget) : scaled;
    const detail = pipeline.ops.require(op.op)(
      {
        world,
        caster,
        target: caster,
        point,
        delivery: caster,
        damage: pipeline.damage,
        statuses: pipeline.statuses,
      },
      op,
    );
    if (detail === undefined) continue;
    applied += 1;
    if (op.op === 'damage') {
      const lost = detail['total'] as number;
      damage += lost;
      budget = Math.max(0, budget - lost);
    }
  }
  return { damage, applied };
}

/** Resolves one miscast request: draws and applies the school's outcome, then announces it. */
export function resolveMiscast(
  world: World<never>,
  pipeline: SpellPipeline,
  tables: ReadonlyMap<string, MiscastTableEntry>,
  request: MiscastRequestedInfo,
): MiscastOccurredInfo | undefined {
  const spell = pipeline.spells(request.spell);
  const table = spell === undefined ? undefined : tables.get(spell.school);
  if (spell === undefined || table === undefined || !world.isAlive(request.caster))
    return undefined;
  const outcome = drawMiscastOutcome(table, request.severity, world.random(MISCAST_STREAM));
  const done = applyMiscast(world, pipeline, request.caster, outcome, request.severity);
  const info: MiscastOccurredInfo = {
    tick: world.tick,
    caster: request.caster,
    spell: spell.id,
    school: spell.school,
    table: table.id,
    outcome: outcome.id,
    band: miscastBandOf(request.severity),
    severity: request.severity,
    cause: request.cause ?? 'overcast',
    vfxCue: outcome.vfxCue,
    sfxCue: outcome.sfxCue,
    damage: done.damage,
    applied: done.applied,
  };
  world.events.emit(MiscastOccurred, info);
  return info;
}

/**
 * Makes `world` resolve botched casts with `tables` (one per school): listens for `MiscastRequested`.
 * Registers nothing and keeps no state of its own (the draw uses the world's seeded `miscast`
 * stream), so a world that never miscasts is unchanged. Call once at setup, outside a step.
 */
export function installMiscasts<TInput>(
  world: World<TInput>,
  pipeline: SpellPipeline,
  tables: readonly MiscastTableEntry[],
): void {
  const bySchool = new Map(tables.map((table) => [table.school as string, table] as const));
  world.events.on(MiscastRequested, (request) => {
    resolveMiscast(world, pipeline, bySchool, request);
  });
}
