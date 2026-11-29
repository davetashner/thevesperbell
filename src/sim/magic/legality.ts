// Forbidden magic is risky to be seen with (mw-e07.6). Legality is data: a book carries `legality`
// (licensed, restricted, forbidden; never looser than its school's floor) and a spell has its school's
// legality, both handed in as lookups so the sim names no book, spell or NPC.
//
// Witnesses. The player reading a forbidden book (a study session starts, or the reader opens) or
// casting a spell of a forbidden school is contraband. A witness is a creature that
//   - belongs to a lawful faction (`lawful` in the faction's data), and
//   - perceived the player by sight within `windowTicks`: it reads the perception system's `perceived`
//     reports and nothing else, so cover, darkness, facing and walls protect the reader exactly as
//     they protect a thief. No sight, no reaction (AC-2, AC-5).
// Each witness answers through the existing systems: a `ContrabandWitnessed` event, a
// `witnessed-contraband` DispositionTrigger (the disposition-rule's delta is the drop, AC-1), the
// `contraband-witnessed` AI event (a behaviour that lists it moves the guard to Alerted) and, for a
// forbidden book in the player's hands, a `ConfiscationAttempted` event dialogue can pick up. The same
// witness reacts to the same subject once per `repeatTicks`, so a spam of casts is one offence.
//
// Whispers. A book with `whispers` data murmurs at night, only while the player carries it: every
// `intervalSeconds` (plus seeded jitter) inside the hour window it emits a quiet `whisper` noise at the
// player (AC-3). A dropped or stashed book is silent (AC-4). The noise carries the `attracts` tags, so
// a creature that responds to them can come to look.

import type { EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { queueAiEvent } from '../ai/runtime';
import { DispositionTrigger } from '../disposition/runtime';
import { factionOf } from '../factions/runtime';
import { gameClockOf } from '../gametime/clock';
import { emitNoise } from '../noise/system';
import { entitySource, perceived } from '../perception';
import { Rng } from '../rng';
import { PlacementComponent } from '../stimulus/placement';
import { DEFAULT_TICK_RATE_HZ } from '../clock';
import { StudyStarted } from './study';
import { SpellCast } from './events';

/** How a book or school is regarded by the law. */
export type Legality = 'licensed' | 'restricted' | 'forbidden';

/** Disposition rule id a witness answers. */
export const CONTRABAND_RULE = 'witnessed-contraband';
/** AI event a witness queues. */
export const CONTRABAND_AI_EVENT = 'contraband-witnessed';
/** Noise kind a whispering book makes. */
export const WHISPER_NOISE_KIND = 'whisper';

/** A book's whispers (from its item data). */
export interface WhisperSpec {
  /** Game hour the whispers start (0-23). */
  readonly fromHour: number;
  /** Game hour they stop; less than `fromHour` wraps past midnight. */
  readonly toHour: number;
  /** Seconds between whispers. */
  readonly intervalSeconds: number;
  /** Level 1 m from the source, dB. */
  readonly loudness: number;
  /** Tags for creatures that answer them. */
  readonly attracts: readonly string[];
}

/** What kind of contraband act it was. */
export type ContrabandAct = 'read' | 'cast';

export interface ContrabandWitnessedInfo {
  readonly tick: number;
  readonly actor: EntityId;
  readonly witness: EntityId;
  readonly act: ContrabandAct;
  /** The book id, or the spell id. */
  readonly subject: string;
}
export const ContrabandWitnessed = defineEvent<ContrabandWitnessedInfo>('ContrabandWitnessed');

/** A lawful witness wants the book (dialogue and quests react; this layer only says so). */
export interface ConfiscationAttemptedInfo {
  readonly tick: number;
  readonly actor: EntityId;
  readonly witness: EntityId;
  readonly book: string;
}
export const ConfiscationAttempted =
  defineEvent<ConfiscationAttemptedInfo>('ConfiscationAttempted');

export interface ContrabandOptions {
  /** The player's entity, once there is one. */
  readonly player: () => EntityId | undefined;
  readonly bookLegality: (book: string) => Legality | undefined;
  readonly spellLegality: (spell: string) => Legality | undefined;
  /** Faction ids whose members enforce the law. */
  readonly lawfulFactions: ReadonlySet<string>;
  /** Books that whisper, with their data. */
  readonly whispers: ReadonlyMap<string, WhisperSpec>;
  /** Whether `actor` carries the book. */
  readonly carries: (world: World<never>, actor: EntityId, book: string) => boolean;
  /** How long a sighting counts, ticks (default 90). */
  readonly windowTicks?: number;
  /** Ticks before the same witness reacts to the same subject again (default 600). */
  readonly repeatTicks?: number;
  readonly tickRateHz?: number;
}

export const DEFAULT_WITNESS_WINDOW_TICKS = 90;
export const DEFAULT_REPEAT_TICKS = 600;

/** Whether `hour` (whole, 0-23) is inside `spec`'s window, which wraps past midnight. */
export function inWhisperHours(
  spec: Pick<WhisperSpec, 'fromHour' | 'toHour'>,
  hour: number,
): boolean {
  const { fromHour, toHour } = spec;
  return fromHour <= toHour ? hour >= fromHour && hour < toHour : hour >= fromHour || hour < toHour;
}

/**
 * Installs contraband witnessing and book whispers on `world`. Once per world, at setup. Returns the
 * function that uninstalls the listeners (the whisper system stays registered, idle).
 */
export function installContraband(world: World<never>, options: ContrabandOptions): () => void {
  const windowTicks = options.windowTicks ?? DEFAULT_WITNESS_WINDOW_TICKS;
  const repeatTicks = options.repeatTicks ?? DEFAULT_REPEAT_TICKS;
  const hz = options.tickRateHz ?? DEFAULT_TICK_RATE_HZ;
  /** The tick each agent last saw the player. */
  const sighted = new Map<EntityId, number>();
  /** The tick each `witness|subject` last drew a reaction. */
  const reacted = new Map<string, number>();
  /** The tick each carried book next whispers. */
  const nextWhisper = new Map<string, number>();
  const rng = Rng.create(world.seed).stream('contraband-whispers');

  const report = (actor: EntityId, act: ContrabandAct, subject: string): void => {
    const tick = world.tick;
    const witnesses = [...sighted]
      .filter(([agent, seen]) => tick - seen <= windowTicks && agent !== actor)
      .map(([agent]) => agent)
      .filter((agent) => world.isAlive(agent) && lawful(agent))
      .sort((a, b) => a - b);
    for (const witness of witnesses) {
      const key = `${String(witness)}|${act}|${subject}`;
      const last = reacted.get(key);
      if (last !== undefined && tick - last < repeatTicks) continue;
      reacted.set(key, tick);
      world.events.emit(ContrabandWitnessed, { tick, actor, witness, act, subject });
      world.events.emit(DispositionTrigger, { type: CONTRABAND_RULE, target: witness });
      queueAiEvent(world, witness, CONTRABAND_AI_EVENT);
      if (act === 'read')
        world.events.emit(ConfiscationAttempted, { tick, actor, witness, book: subject });
    }
  };
  const lawful = (agent: EntityId): boolean => {
    const faction = factionOf(world, agent);
    return faction !== undefined && options.lawfulFactions.has(faction);
  };

  const offs = [
    world.events.on(perceived, (seen) => {
      const player = options.player();
      if (player === undefined) return;
      const source = entitySource(player);
      if (seen.percepts.some((p) => p.kind === 'seen-target' && p.source === source)) {
        sighted.set(seen.agent, seen.tick);
      } else {
        sighted.delete(seen.agent);
      }
    }),
    world.events.on(StudyStarted, ({ actor, book }) => {
      if (actor === options.player() && options.bookLegality(book) === 'forbidden') {
        report(actor, 'read', book);
      }
    }),
    world.events.on(SpellCast, ({ caster, spell }) => {
      if (caster === options.player() && options.spellLegality(spell) === 'forbidden') {
        report(caster, 'cast', spell);
      }
    }),
  ];

  world.addSystem({
    name: 'contraband-whispers',
    run: () => {
      const player = options.player();
      const clock = gameClockOf(world);
      if (player === undefined || clock === undefined || options.whispers.size === 0) return;
      const hour = Math.floor(clock.time().minute / 60);
      const here = world.get(player, PlacementComponent);
      for (const [book, spec] of options.whispers) {
        const audible =
          here !== undefined && inWhisperHours(spec, hour) && options.carries(world, player, book);
        if (!audible) {
          nextWhisper.delete(book);
          continue;
        }
        const interval = Math.round(spec.intervalSeconds * hz);
        const due = nextWhisper.get(book);
        if (due === undefined) {
          nextWhisper.set(book, world.tick + rng.int(1, interval));
        } else if (world.tick >= due) {
          emitNoise(world, {
            position: here,
            loudness: spec.loudness,
            kind: WHISPER_NOISE_KIND,
            source: player,
            tags: [WHISPER_NOISE_KIND, ...spec.attracts],
          });
          nextWhisper.set(book, world.tick + interval);
        }
      }
    },
  });

  return () => {
    for (const off of offs) off();
    sighted.clear();
    reacted.clear();
    nextWhisper.clear();
  };
}
