// The bark-table content type (mw-e09.13): what creatures mutter and call out as their alert state
// changes ("Who's there?", "Must be rats…"), so a player reads their mind without a meter. One file
// per table at `src/content/data/bark-table/<id>.json`; a table names the behaviour profiles that
// speak it and maps a transition key to weighted lines.
//
// A transition key is the alert state entered, alone (`suspicious`) or with why (`suspicious.heard`):
// the sim (src/sim/ai/barks.ts) picks from the key with the cause when the table has it, else from
// the bare state, else says nothing. The causes are the bark vocabulary below, which the sim derives
// from the alert machine's own cause and what the creature last perceived. A key naming an unknown
// state or cause fails validation here; a state the table's behaviours never define fails the content
// check (bark-checks.ts).
//
// Text is English in the file (PLACEHOLDER until the narrative pass); there is no voice in the MVP,
// so a bark is floating text near the speaker plus the stealth stinger cues (cue-sheet `stealth`).
// The field reference in docs/content/bark-table-schema.md is generated (`pnpm content:docs`).

import { z } from 'zod';
import type { Frozen } from '../loader.ts';
import { contentId, ref } from '../schema.ts';
import { ALERT_STATES, type AlertState } from './behaviour.ts';

/**
 * Why a creature's alert state changed, as barks tell it apart: it `saw` or `heard` something (or
 * `sensed` it some other way), was `struck` from the unseen, was `warned` by an ally, `witnessed`
 * contraband, has `lost` its target, its state ran out (`timeout`), its activity ended (`done`) or
 * could not be finished (`failed`), or its `leash` broke.
 */
export const BARK_CAUSES = [
  'saw',
  'heard',
  'sensed',
  'struck',
  'warned',
  'witnessed',
  'lost',
  'timeout',
  'done',
  'failed',
  'leash',
] as const;

/** A bark cause. */
export type BarkCause = (typeof BARK_CAUSES)[number];

/** A transition key: the state entered, alone or with the cause. */
export type BarkKey = AlertState | `${AlertState}.${BarkCause}`;

/** Longest bark line: it floats over a head for a few seconds, so it is short. */
export const BARK_MAX_LENGTH = 80;

/** Seconds between two barks of one creature when a table names none. */
export const DEFAULT_BARK_COOLDOWN_S = 5;

/** Metres a bark carries when a table names none. */
export const DEFAULT_BARK_HEARING_RANGE_M = 20;

const KEY_PATTERN = new RegExp(
  `^(?:${ALERT_STATES.join('|')})(?:\\.(?:${BARK_CAUSES.join('|')}))?$`,
);

const lineSchema = z.strictObject({
  text: z
    .string()
    .min(1)
    .max(BARK_MAX_LENGTH)
    .describe('The line, as shown (at most 80 characters).'),
  weight: z
    .int()
    .positive()
    .default(1)
    .describe('How often it is picked against the key’s other lines (integer; default 1).'),
});

/** Schema of one bark-table file, `src/content/data/bark-table/<id>.json`. */
export const barkTableSchema = z.strictObject({
  id: contentId.describe('Unique table id, e.g. "watch".'),
  notes: z.string().min(1).describe('Who speaks it and the writing status.'),
  behaviours: z
    .array(ref('behaviour'))
    .min(1)
    .describe('Behaviour profiles whose creatures speak this table (a behaviour has at most one).'),
  cooldownS: z
    .number()
    .nonnegative()
    .default(DEFAULT_BARK_COOLDOWN_S)
    .describe('Seconds after a bark before the same creature barks again (default 5).'),
  urgent: z
    .array(z.enum(ALERT_STATES))
    .default([])
    .describe(
      'Alert states whose barks ignore the cooldown (they still restart it), e.g. ["alerted"], so a greeting never swallows "Who did that?". Default: none.',
    ),
  hearingRangeM: z
    .number()
    .positive()
    .default(DEFAULT_BARK_HEARING_RANGE_M)
    .describe('Metres from the speaker within which the player gets the bark (default 20).'),
  lines: z
    .record(
      z
        .string()
        .regex(
          KEY_PATTERN,
          `must be an alert state (${ALERT_STATES.join(', ')}), alone or followed by "." and a cause (${BARK_CAUSES.join(', ')})`,
        ),
      z.array(lineSchema).min(1),
    )
    .describe(
      'Transition key → weighted lines. A key is the alert state entered ("suspicious") or the ' +
        'state and the cause ("suspicious.heard"); the key with the cause wins when both exist.',
    ),
});

/** A bark table as written in JSON. */
export type BarkTableDefInput = z.input<typeof barkTableSchema>;
/** A validated bark table. */
export type BarkTableDef = z.output<typeof barkTableSchema>;
/** A loaded (deeply frozen) bark table. */
export type BarkTableEntry = Frozen<BarkTableDef>;

/** The alert state a transition key names. */
export function barkKeyState(key: string): AlertState {
  return key.split('.', 1)[0] as AlertState;
}
