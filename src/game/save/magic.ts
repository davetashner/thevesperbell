// The `magic` save section (mw-e06.18): mana, cooldowns, statuses, persistent volumes and summons
// (src/sim/magic/persistence.ts), versioned and migrated on their own so spell changes never touch
// the world section. A save taken at tick N and loaded continues as a run that never saved, except
// that a running cast is called off (a wind-up refunds its held mana, a channel ends).
//
// Data version history:
// - v1 is the layout before this section existed (mw-e06.2 to mw-e06.13): these components sat in the
//   world section's components and loaded with the world. A save without a `magic` section is that
//   layout; the `missing` hook is its migration to v2: the state is already in the world, so it only
//   calls off running casts, and the next save writes it as a `magic` section.
// - v2 (mw-e06.18): the section holds the components as `{ components: { name: [[entity, data]] } }`.
// A shape change that old saves cannot simply carry bumps the version and adds a migration below.

import { applyMagic, cancelCastsOnLoad, captureMagic, MAGIC_SAVE_COMPONENTS } from '@sim/index';
import { z } from 'zod';
import { defineSaveSection, type SaveSection, type SectionMigration } from './format';
import type { MagicSaveData } from '@sim/index';

/** Id of the magic section (never renamed). */
export const MAGIC_SECTION_ID = 'magic';

/** Data version of the magic section (see the file header). */
export const MAGIC_SECTION_VERSION = 2;

/**
 * `MAGIC_MIGRATIONS[n]` upgrades magic data from v`n` to v`n + 1`. Section data never existed at v1
 * (v1 saves have no section; see `missing` below), so there is no step to run yet.
 */
export const MAGIC_MIGRATIONS: Readonly<Record<number, SectionMigration>> = Object.freeze({});

const rowsSchema = z.array(z.tuple([z.int().positive(), z.unknown()]));

const magicDataSchema = z.strictObject({
  components: z.strictObject(
    Object.fromEntries(MAGIC_SAVE_COMPONENTS.map(({ name }) => [name, rowsSchema.exactOptional()])),
  ),
}) satisfies z.ZodType<MagicSaveData>;

/** The magic save section; register it after the world and creatures sections. */
export function magicSaveSection(): SaveSection<MagicSaveData> {
  return defineSaveSection<MagicSaveData>({
    id: MAGIC_SECTION_ID,
    version: MAGIC_SECTION_VERSION,
    schema: magicDataSchema,
    components: MAGIC_SAVE_COMPONENTS,
    migrations: MAGIC_MIGRATIONS,
    serialize: (world) => captureMagic(world),
    deserialize: (world, data) => {
      applyMagic(world, data);
    },
    // A v1 save kept the magic state in the world section, which restored it; only its casts remain.
    missing: (world) => {
      cancelCastsOnLoad(world);
    },
  });
}
