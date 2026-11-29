// Barks (mw-e09.13): what a creature says as its alert state changes, so a player reads its mind
// without a meter. The rule is the sim's; showing the line (floating text, src/game/creatures/barks)
// and the stinger sounds (cue-sheet `stealth`) are presentation.
//
// - A bark table (content `bark-table`) belongs to behaviours: a creature speaks the table of its
//   brain's behaviour, or nothing.
// - On every AlertStateChanged the bark's cause is worked out (`barkCause`): the machine's own cause
//   (`timeout`, `event:…`, `done:…`, `failed:…`, `leash`) maps straight to the bark vocabulary; an
//   `input:…` condition is `lost` for the lost-target inputs and otherwise what it perceived: `saw`
//   when it sees its target or its strongest awareness came by sight, `heard` by hearing, `sensed`
//   by anything else or nothing on record.
// - Lines come from the key `<state>.<cause>` when the table has it, else `<state>`, else nothing.
//   The line is a weighted pick on the world's `ai.barks` RNG stream, so the same seed and the same
//   events give the same lines, and no other system's draws shift. The stream is only drawn from
//   when a bark is spoken.
// - Cooldown: a creature that barked less than the table's `cooldownS` ago says nothing (and draws
//   nothing). The tick of its last bark is in its brain (`barkedTick`), so saves carry it. A table
//   may name `urgent` states (none by default): a bark on entering one is said whatever the
//   cooldown, and restarts it.
// - `alertShift` names which way a change moved (escalated, lost, relaxed) for the stinger rules.
// - Hearing: a bark carries `rangeM`, the table's hearing range; `barkAudible` is the rule for who
//   gets it. The sim speaks the bark whoever is near (its draws never depend on a listener); the
//   game drops barks the player is out of range of.

import type { AlertState, BarkCause, BarkTableEntry } from '@content/index';
import type { EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import type { Weighted } from '../rng';
import type { Vec3 } from '../stimulus/shapes';
import { topRecord } from './awareness';
import { AlertStateChanged, BrainComponent, type AlertStateChange, type Brain } from './components';
import { getIf, got } from './util';

/** The world RNG stream bark lines are picked on. */
export const BARK_RNG_STREAM = 'ai.barks';

/** A creature said a line. */
export interface Bark {
  readonly tick: number;
  readonly entity: EntityId;
  /** Bark table id. */
  readonly table: string;
  /** The table key the line came from, e.g. `suspicious.heard`. */
  readonly key: string;
  /** Index of the line in the key's list. */
  readonly line: number;
  readonly text: string;
  readonly from: AlertState;
  readonly to: AlertState;
  readonly cause: BarkCause;
  /** Metres it carries (`barkAudible`). */
  readonly rangeM: number;
}

/** A creature barked (mw-e09.13). */
export const BarkSpoken = defineEvent<Bark>('aiBarkSpoken');

/** Machine causes that are a bark cause as they stand, or by a fixed name. */
const FIXED_CAUSES: ReadonlyMap<string, BarkCause> = new Map([
  ['timeout', 'timeout'],
  ['leash', 'leash'],
  ['event:damaged-by-unseen', 'struck'],
  ['event:ally-alarm', 'warned'],
  ['event:ally-shout', 'warned'],
  ['event:ally-signal', 'warned'],
  ['event:contraband-witnessed', 'witnessed'],
  ['input:targetLostS', 'lost'],
  ['input:targetUnreachableS', 'lost'],
]);

const SENSE_CAUSES: ReadonlyMap<string, BarkCause> = new Map([
  ['sight', 'saw'],
  ['hearing', 'heard'],
]);

/** The bark cause of an alert change with machine cause `cause`, for the agent with `brain`. */
export function barkCause(cause: string, brain: Readonly<Brain>): BarkCause {
  const fixed = FIXED_CAUSES.get(cause);
  if (fixed !== undefined) return fixed;
  if (cause.startsWith('done:')) return 'done';
  if (cause.startsWith('failed:')) return 'failed';
  if (brain.blackboard.targetVisible) return 'saw';
  return SENSE_CAUSES.get(topRecord(brain.awareness)?.cause.sense ?? '') ?? 'sensed';
}

/** Which way an alert change moved: up, down having lost its quarry, or just down. */
export type AlertShift = 'escalated' | 'lost' | 'relaxed';

/** The alert states, calmest first (content's ALERT_STATES order; the sim imports content as types only). */
const ALERT_RANK: Readonly<Record<AlertState, number>> = {
  unaware: 0,
  suspicious: 1,
  investigating: 2,
  searching: 3,
  alerted: 4,
  combat: 5,
};

const rank = (state: AlertState): number => ALERT_RANK[state];
const ALERTED_RANK = ALERT_RANK.alerted;

/**
 * Which way a change from `from` to `to` moved (the stealth stingers key on it): `escalated` to a
 * more alert state (ALERT_STATES order), `lost` when it leaves Alerted or Combat for something
 * calmer than Alerted (it has lost its quarry), `relaxed` for every other move.
 */
export function alertShift(from: AlertState, to: AlertState): AlertShift {
  if (rank(to) > rank(from)) return 'escalated';
  return rank(from) >= ALERTED_RANK && rank(to) < ALERTED_RANK ? 'lost' : 'relaxed';
}

/** One line of a compiled key: its index in the table's list, and its text. */
interface BarkLine {
  readonly line: number;
  readonly text: string;
}

/** A bark table as the sim reads it. */
export interface CompiledBarkTable {
  readonly id: string;
  readonly cooldownS: number;
  readonly rangeM: number;
  /** States whose barks ignore the cooldown. */
  readonly urgent: ReadonlySet<AlertState>;
  readonly lines: ReadonlyMap<string, readonly Weighted<BarkLine>[]>;
}

/** Behaviour id → the bark table its creatures speak. */
export type BarkTables = ReadonlyMap<string, CompiledBarkTable>;

/** Compiles loaded bark tables by the behaviours that speak them (content checks one per behaviour). */
export function compileBarkTables(tables: readonly BarkTableEntry[]): BarkTables {
  const byBehaviour = new Map<string, CompiledBarkTable>();
  for (const table of tables) {
    const lines = new Map<string, readonly Weighted<BarkLine>[]>();
    for (const [key, list] of Object.entries(table.lines)) {
      lines.set(
        key,
        list.map(({ text, weight }, line) => ({ value: { line, text }, weight })),
      );
    }
    const compiled = {
      id: table.id,
      cooldownS: table.cooldownS,
      rangeM: table.hearingRangeM,
      urgent: new Set(table.urgent),
      lines,
    };
    for (const behaviour of table.behaviours) byBehaviour.set(behaviour.id, compiled);
  }
  return byBehaviour;
}

/** The key `table` answers a change into `to` for `cause` with: the one with the cause, else the bare state. */
export function barkKey(
  table: CompiledBarkTable,
  to: AlertState,
  cause: BarkCause,
): string | undefined {
  const specific = `${to}.${cause}`;
  if (table.lines.has(specific)) return specific;
  return table.lines.has(to) ? to : undefined;
}

/** Whether a listener at `listener` gets a bark spoken at `speaker` that carries `rangeM` metres. */
export function barkAudible(speaker: Vec3, listener: Vec3, rangeM: number): boolean {
  const dx = speaker.x - listener.x;
  const dy = speaker.y - listener.y;
  const dz = speaker.z - listener.z;
  return dx * dx + dy * dy + dz * dz <= rangeM * rangeM;
}

/**
 * The bark `change` draws from the agent with `brain`, or undefined: no table for its behaviour, no
 * lines for the change, or still cooling down. Speaking stamps the brain and draws from the stream.
 */
export function selectBark(
  world: World<never>,
  tables: BarkTables,
  brain: Brain,
  change: AlertStateChange,
): Bark | undefined {
  const table = tables.get(brain.behaviour);
  if (table === undefined) return undefined;
  const cause = barkCause(change.cause, brain);
  const key = barkKey(table, change.to, cause);
  if (key === undefined) return undefined;
  const last = brain.barkedTick;
  const cooldown = Math.round(table.cooldownS * world.clock.hz);
  const cooling = last !== undefined && change.tick - last < cooldown;
  if (cooling && !table.urgent.has(change.to)) return undefined;
  const { line, text } = world.random(BARK_RNG_STREAM).weighted(got(table.lines, key));
  brain.barkedTick = change.tick;
  return {
    tick: change.tick,
    entity: change.entity,
    table: table.id,
    key,
    line,
    text,
    from: change.from,
    to: change.to,
    cause,
    rangeM: table.rangeM,
  };
}

/**
 * Makes creatures bark on alert changes (see the file header): BarkSpoken for each line. Install it
 * with AI. Returns a function that uninstalls it.
 */
export function installBarks(world: World<never>, tables: BarkTables): () => void {
  return world.events.on(AlertStateChanged, (change) => {
    const brain = getIf(world, change.entity, BrainComponent);
    if (brain === undefined) return;
    const bark = selectBark(world, tables, brain, change);
    if (bark !== undefined) world.events.emit(BarkSpoken, bark);
  });
}
