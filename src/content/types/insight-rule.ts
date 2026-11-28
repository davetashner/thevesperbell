// The insight rule content type (mw-e07.7): what experimenting teaches, one file per insight at
// `src/content/data/insight-rule/<id>.json`. "Wait... I can do that?": freeze something soaked and
// the sorcerer writes down a new variant. The sim (`src/sim/magic/insights.ts`) watches what the
// player's stimuli do to the world and, when a rule's trigger comes true for the first time,
// records the insight and announces it.
//
// A trigger speaks only of properties, never of objects: a stimulus element, conditions on the
// property values of the entity it reached, and optionally the property change it caused. There is
// no way to name an object, a creature, a scene or a spell in a trigger, and the schema refuses an
// extra key such as `object` or `entityId` (AC-4), so every rule fires for any entity with the right
// properties. The reward (`grants`) names the thing the insight unlocks; the unlocked spells and
// variants themselves belong to the school epics (mw-e08).
//
// The field reference in docs/content/insight-rule-schema.md is generated (`pnpm content:docs`).

import { z } from 'zod';
import type { Frozen } from '../loader.ts';
import { contentId } from '../schema.ts';
import { SPELL_STIMULUS_ELEMENTS } from './spell.ts';

/**
 * The world properties a trigger may read: the live element states and the few readings an
 * experiment turns on. Each is a key of the sim's world properties (a sim test keeps the two lists
 * in step).
 */
export const INSIGHT_PROPERTIES = [
  'burning',
  'charge',
  'conductive',
  'flammable',
  'fragile',
  'frozen',
  'liquid',
  'material',
  'temperature',
  'wetness',
] as const;

/** A property a trigger may read. */
export type InsightProperty = (typeof INSIGHT_PROPERTIES)[number];

/** What an insight unlocks. */
export const INSIGHT_GRANT_KINDS = ['variant', 'verb', 'spell'] as const;

/** Default seconds a stimulus stays the cause of a property change it set going. */
export const INSIGHT_DEFAULT_WITHIN_SECONDS = 2;

const OBJECT_ID_MESSAGE =
  'triggers must use properties: name a stimulus element, property conditions and a property change, never an object id';

const conditionSchema = z
  .strictObject({
    property: z.enum(INSIGHT_PROPERTIES).describe('The property to read on the entity reached.'),
    is: z
      .union([z.boolean(), z.string().min(1)])
      .exactOptional()
      .describe('It equals this exactly (a flag, or a material id).'),
    atLeast: z.number().exactOptional().describe('A number: at or above this.'),
    atMost: z.number().exactOptional().describe('A number: at or below this.'),
  })
  .refine((c) => c.is !== undefined || c.atLeast !== undefined || c.atMost !== undefined, {
    message: 'a condition needs "is", "atLeast" or "atMost"',
  })
  .refine((c) => c.is === undefined || (c.atLeast === undefined && c.atMost === undefined), {
    message: '"is" cannot be combined with "atLeast" or "atMost"',
  })
  .refine((c) => c.atLeast === undefined || c.atMost === undefined || c.atLeast <= c.atMost, {
    message: '"atLeast" is above "atMost": nothing could match',
  });

const changeSchema = z.strictObject({
  property: z.enum(INSIGHT_PROPERTIES).describe('The property the stimulus set going.'),
  to: z.union([z.boolean(), z.number()]).describe('The value it changed to (exactly).'),
});

const triggerSchema = z.strictObject(
  {
    stimulus: z
      .enum(SPELL_STIMULUS_ELEMENTS)
      .describe('Element of a stimulus the player caused that reached the entity.'),
    target: z
      .array(conditionSchema)
      .default([])
      .describe(
        'Conditions on the entity reached, all of which must hold when the rule is checked.',
      ),
    change: changeSchema
      .exactOptional()
      .describe(
        'Optional: the entity must also have changed this property within "withinSeconds" of the player’s stimulus (a freeze, a fire). Without it the rule fires when the stimulus reaches a matching entity.',
      ),
    withinSeconds: z
      .number()
      .positive()
      .max(30)
      .default(INSIGHT_DEFAULT_WITHIN_SECONDS)
      .describe('How long after the stimulus a "change" still counts as its result.'),
  },
  // The trigger object itself can only be wrong by carrying a key it does not have (AC-4); a bad
  // field reports its own message.
  { error: () => OBJECT_ID_MESSAGE },
);

/** Schema of one insight rule file, `src/content/data/insight-rule/<id>.json`. */
export const insightRuleSchema = z.strictObject({
  id: contentId.describe('Unique insight id, e.g. "rime-brittle"; it is what a save records.'),
  title: z.string().min(1).describe('The grimoire heading, a short phrase.'),
  text: z
    .string()
    .min(1)
    .describe('The sorcerer’s own note on what was learned, in the story bible’s voice.'),
  trigger: triggerSchema,
  grants: z
    .strictObject({
      kind: z
        .enum(INSIGHT_GRANT_KINDS)
        .describe('A spell variant, a new verb of an existing spell, or a whole spell.'),
      id: contentId.describe('Id of the variant, verb or spell unlocked.'),
    })
    .describe('The reward: what the insight unlocks (the unlocked thing is defined in mw-e08).'),
});

/** An insight rule as written in JSON. */
export type InsightRuleDefInput = z.input<typeof insightRuleSchema>;
/** A validated insight rule. */
export type InsightRuleDef = z.output<typeof insightRuleSchema>;
/** A loaded (deeply frozen) insight rule. */
export type InsightRuleEntry = Frozen<InsightRuleDef>;
