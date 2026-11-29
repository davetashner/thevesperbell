// The miscast table content type (mw-e06.13): what goes wrong when a cast is botched, one file per
// school at `src/content/data/miscast-table/<id>.json`. A cast is botched when it is over-cast (it
// went past the available mana, e06.3) or interrupted in the last 20 % of its wind-up (e06.4); the
// pipeline then draws one weighted outcome for the caster's spell school from the seeded `miscast`
// stream and applies its effects to the caster, at the caster's feet. Effects are the spell
// schema's own ops (damage, stimulus, status, force, noise), so a miscast touches the world through
// the same property rules as a spell: a fire miscast lights the bookshelf you stand next to.
//
// Severity (0–1) picks a band (the sim's `miscastBandOf`): low below 1/3, mid below 2/3, high from
// 2/3. Each outcome lists the
// bands it may appear in; every band needs at least one outcome with weight above 0. Weights are
// whole numbers. Self-damage is capped at a quarter of the caster's max health and never kills
// (enforced by the sim, whatever the table says). Cue ids are placeholders until the school VFX and
// SFX land (mw-e37.69, mw-e38.55).
//
// The field reference in docs/content/miscast-table-schema.md is generated (`pnpm content:docs`).

import { z } from 'zod';
import type { Frozen } from '../loader.ts';
import { contentId } from '../schema.ts';
import { AUDIO_CUE_PATTERN, VFX_CUE_PATTERN } from './move.ts';
import { SPELL_SCHOOLS, spellEffectSchema } from './spell.ts';

/** Severity bands, mildest first. */
export const MISCAST_BANDS = ['low', 'mid', 'high'] as const;
/** One severity band. */
export type MiscastBand = (typeof MISCAST_BANDS)[number];

/** The effect ops a miscast outcome may use. */
export const MISCAST_EFFECT_OPS = ['damage', 'stimulus', 'status', 'force', 'noise'] as const;

const outcomeSchema = z.strictObject({
  id: contentId.describe('Outcome id, unique within the table, e.g. "heat-burst".'),
  weight: z
    .int()
    .nonnegative()
    .describe('Relative chance among the outcomes of the drawn band; 0 never comes up.'),
  bands: z
    .array(z.enum(MISCAST_BANDS))
    .min(1)
    .describe('Severity bands this outcome can be drawn in.'),
  effects: z
    .array(spellEffectSchema)
    .describe(
      'Ops applied to the caster, in order, at the caster’s feet: damage, stimulus, status, force, noise. ' +
        'Empty is a harmless cosmetic outcome. Amounts scale with severity (×0.5 at 0 up to ×1 at 1); a noise ' +
        'op sounds at its loudness in any phase.',
    ),
  vfxCue: z
    .string()
    .regex(VFX_CUE_PATTERN, 'must be a VFX cue id, e.g. "vfx-miscast-fire-burst"')
    .describe('VFX cue (a placeholder is fine).'),
  sfxCue: z
    .string()
    .regex(AUDIO_CUE_PATTERN, 'must be an audio cue id, e.g. "sfx-miscast-fire-burst"')
    .describe('SFX cue (a placeholder is fine).'),
  notes: z.string().min(1).describe('What the player sees and why it is fun, not punishing.'),
});

/** Schema of one miscast table file, `src/content/data/miscast-table/<id>.json`. */
export const miscastTableSchema = z
  .strictObject({
    id: contentId.describe('Unique table id, e.g. "miscast-fire".'),
    school: z.enum(SPELL_SCHOOLS).describe('The spell school this table serves (one table each).'),
    notes: z.string().min(1).describe('The school’s miscast flavour (story bible §3 tone).'),
    outcomes: z.array(outcomeSchema).min(1).describe('Weighted outcomes.'),
  })
  .superRefine((table, ctx) => {
    const fail = (path: (string | number)[], message: string) => {
      ctx.addIssue({ code: 'custom', path, message });
    };
    const seen = new Set<string>();
    table.outcomes.forEach((outcome, i) => {
      if (seen.has(outcome.id))
        fail(['outcomes', i, 'id'], `outcome "${outcome.id}" is listed twice`);
      seen.add(outcome.id);
      if (new Set(outcome.bands).size !== outcome.bands.length) {
        fail(['outcomes', i, 'bands'], 'lists a band twice');
      }
      outcome.effects.forEach((effect, j) => {
        if ((MISCAST_EFFECT_OPS as readonly string[]).includes(effect.op)) return;
        fail(
          ['outcomes', i, 'effects', j, 'op'],
          `a miscast cannot use op "${effect.op}"; use one of ${MISCAST_EFFECT_OPS.join(', ')}`,
        );
      });
    });
    if (table.outcomes.reduce((sum, o) => sum + o.weight, 0) === 0) {
      fail(['outcomes'], 'outcome weights sum to 0: nothing could ever be drawn');
    }
    for (const band of MISCAST_BANDS) {
      const total = table.outcomes
        .filter((o) => o.bands.includes(band))
        .reduce((sum, o) => sum + o.weight, 0);
      if (total === 0) {
        fail(['outcomes'], `no outcome with weight above 0 can be drawn in the "${band}" band`);
      }
    }
  });

/** A miscast table as written in JSON. */
export type MiscastTableDefInput = z.input<typeof miscastTableSchema>;
/** A validated miscast table. */
export type MiscastTableDef = z.output<typeof miscastTableSchema>;
/** A loaded (deeply frozen) miscast table. */
export type MiscastTableEntry = Frozen<MiscastTableDef>;
