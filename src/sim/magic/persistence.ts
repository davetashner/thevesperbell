// Magic persistence (mw-e06.18): what a save carries of the spells in play, as one list of rows
// (entity, component data) per component. The game's `magic` save section (src/game/save/magic.ts)
// wraps it with a schema, a version and migrations; this file holds the rules, so they stay
// deterministic.
//
// Kept: each caster's mana pool, the spell cooldowns, the status ledger (every status with its
// stacks, expiry and next tick), persistent volumes (with the ticks they still emit) and summons
// (caster, spell, creature, spawn and expiry tick, on-expire ops). A summon is its creature's own
// entity, so its body, faction allegiance and AI state come back with the world and creature
// sections and `magic.summon` puts the caster link and the remaining duration back on it; the cap
// "ledger" is these rows (the cap counts live summons per caster, spell and creature), so it is
// restored by construction. Every value goes through its component's own snapshot hooks.
//
// Dropped on load, never saved as live: running casts. A wind-up gives its held mana back in full and
// a channel ends with its cooldown started (`cancelCastsOnLoad`); mana the channel's earlier ticks
// drained stays spent. The cast ledger itself is saved, so the snapshot a save was cut from is whole,
// and then called off on load.
//
// Not here: known spells, the hotbar and insights (learning state, world section), spell
// projectiles and deliveries in flight (world section; a load puts them back as they were).

import type { ComponentType, EntityId } from '../core/component';
import type { World } from '../core/world';
import { CastLedgerComponent, cancelCastsOnLoad } from './casting';
import { StatusLedgerComponent } from './components';
import { CooldownsComponent } from './cooldown';
import { ManaComponent } from './mana';
import { SummonComponent } from './summon';
import { SpellVolumeComponent } from './volumes';

/** Saved rows of one component, in ascending entity order: `[entity, data]`. */
export type MagicSaveRows = readonly (readonly [EntityId, unknown])[];

/** Everything magic persistence saves: component name → rows. A component with no rows is left out. */
export interface MagicSaveData {
  readonly components: Readonly<Record<string, MagicSaveRows>>;
}

/** The components magic persistence saves (the world snapshot leaves them out). */
export const MAGIC_SAVE_COMPONENTS: readonly ComponentType<unknown>[] = Object.freeze([
  ManaComponent,
  CooldownsComponent,
  CastLedgerComponent,
  StatusLedgerComponent,
  SpellVolumeComponent,
  SummonComponent,
] as readonly ComponentType<unknown>[]);

const BY_NAME: ReadonlyMap<string, ComponentType<unknown>> = new Map(
  MAGIC_SAVE_COMPONENTS.map((type) => [type.name, type]),
);

/** Reads the saved magic components out of `world` (detached copies). */
export function captureMagic(world: World<never>): MagicSaveData {
  const components: Record<string, MagicSaveRows> = {};
  for (const type of MAGIC_SAVE_COMPONENTS) {
    if (!world.isRegistered(type)) continue;
    const rows: (readonly [EntityId, unknown])[] = [];
    world.query(type).forEach((entity, value) => rows.push([entity, type.serialize(value)]));
    if (rows.length > 0) components[type.name] = rows.sort(([a], [b]) => a - b);
  }
  return { components };
}

/**
 * Writes saved magic state into `world`, registering a component type the world lacks, then calls
 * off running casts. Call on a world whose entities exist and hold none of these components (as a
 * save load leaves it).
 * @throws RangeError for a component name magic persistence does not save.
 */
export function applyMagic(world: World<never>, data: MagicSaveData): void {
  for (const [name, rows] of Object.entries(data.components)) {
    const type = BY_NAME.get(name);
    if (type === undefined) throw new RangeError(`"${name}" is not a magic component`);
    if (!world.isRegistered(type)) world.register(type);
    for (const [entity, value] of rows) world.add(entity, type, type.deserialize(value));
  }
  cancelCastsOnLoad(world);
}
