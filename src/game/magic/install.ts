// Magic in the running game (mw-e06.15): the spell pipeline and everything that hangs on it, installed
// into the game world in the one order ADR-0007 and the modules' own notes require. Before this the
// whole spell sim ran only in tests.
//
// Order (all before the stimulus system, so a spell's stimuli resolve in the tick it is cast; the
// caller installs this from `installGamePhysics`'s `beforeStimuli` hook):
//   spells (the pipeline and its `cast` command) → learning → hotbar (mw-e06.16) → mana → casting (cast phase, cooldowns,
//   `cancel-cast`) → projectiles → volumes → emission (light and noise; after projectiles so a light
//   reads this tick's position) → tether (Mage Hand, mw-e08.10). Displacement (Blink, mw-e06.12) installs
//   after volumes; it only registers an op, a delivery and a gate.
//
// Spells are the game content's (`spell`), looked up by id. The player gets a mana pool and nothing
// else: what it can cast is what it has learned (`learn-spell`, from the console until books and
// scrolls teach, mw-ju8.17).

import type {
  GameContent,
  InsightRuleEntry,
  MiscastTableEntry,
  SpellEntry,
  StatusEntry,
} from '@content/index';
import { createCapabilityRegistry } from '../capabilities';
import {
  DEFAULT_MANA_PROFILE,
  giveMana,
  installCasting,
  installInsights,
  installMana,
  installMiscasts,
  installSpellEmission,
  installSpellHotbar,
  installSpellLearning,
  KnownSpellsComponent,
  SpellLearning,
  type SpellLearner,
  installSpellProjectiles,
  installSpellShapes,
  installSpells,
  installRemoteHold,
  installSpellDisplace,
  installSpellForces,
  installSpellSummons,
  PLAYER_FACTION,
  installSpellTether,
  installSpellVolumes,
  type CastController,
  type CollisionWorld,
  type CreatureSpawnOptions,
  type DamageModel,
  type EntityId,
  type InvulnerabilityRule,
  type SpellLookup,
  type StatusLookup,
  type SightWorld,
  type SpellPipeline,
  type TetherController,
  type Vec3,
  type World,
} from '@sim/index';

export interface GameMagicOptions {
  /** Every spell in the game's content. */
  readonly spells: readonly SpellEntry[];
  /** Every status in the game's content (stack, break and expiry rules); omitted: none defined. */
  readonly statuses?: readonly StatusEntry[];
  /** The damage model every hit resolves through (the shield rule registered). */
  readonly damage: DamageModel;
  /** The level projectiles hit: RapierCollisionWorld over the sim's physics. */
  readonly collision: CollisionWorld;
  /** Who a bolt flies through this tick (dodge i-frames). */
  readonly invulnerable: InvulnerabilityRule;
  /** Whether a point is under water (the scene's water volumes): flames are quenched there. */
  readonly water?: (point: Vec3) => boolean;
  /** How the console's `learn-spell` teaches (see `debugSpellLearner`). */
  readonly learn: SpellLearner;
  /** Miscast tables, one per school (mw-e06.13); omitted: a botched cast has no outcome. */
  readonly miscastTables?: readonly MiscastTableEntry[];
  /** Experiment insight rules (mw-e07.7); omitted: nothing is discovered by experimenting. */
  readonly insightRules?: readonly InsightRuleEntry[];
  /** Solid colliders that block a tether's line of sight (RapierSightWorld); omitted: none block. */
  readonly sight?: SightWorld;
  /** The creatures a summon spell can raise (mw-e06.10); omitted: summon ops are not installed. */
  readonly creatures?: CreatureSpawnOptions;
}

/** What the game keeps of the installed magic. */
export interface GameMagic {
  readonly pipeline: SpellPipeline;
  readonly casting: CastController;
  /** Mage Hand's tether: what the caster holds, use and release (mw-e08.10). */
  readonly tether: TetherController;
  readonly spells: SpellLookup;
  /** Every spell id, sorted (the console completes from it). */
  readonly spellIds: readonly string[];
}

/** The content's statuses by id (mw-e06.24): what the pipeline, the player and creatures read. */
export function statusLookup(statuses: readonly StatusEntry[]): StatusLookup {
  const byId = new Map(statuses.map((status) => [status.id, status] as const));
  return (id) => byId.get(id);
}

/** Installs the spell pipeline and its systems in `world` (see the file header). Once, outside a step. */
export function installGameMagic<TInput>(
  world: World<TInput>,
  options: GameMagicOptions,
): GameMagic {
  const byId = new Map(options.spells.map((spell) => [spell.id, spell] as const));
  const spells: SpellLookup = (id) => byId.get(id);
  const pipeline = installSpells(world, {
    spells,
    damage: options.damage,
    ...(options.statuses !== undefined && { statuses: statusLookup(options.statuses) }),
  });
  installSpellLearning(world, pipeline, options.learn);
  installSpellHotbar(world);
  installMana(world, pipeline);
  const casting = installCasting(world, pipeline);
  installMiscasts(world, pipeline, options.miscastTables ?? []);
  installInsights(world, options.insightRules ?? []);
  installSpellProjectiles(world, pipeline, {
    collision: options.collision,
    invulnerable: options.invulnerable,
    ...(options.water !== undefined && { water: options.water }),
  });
  installSpellVolumes(world, pipeline);
  // Area and beam deliveries (mw-e06.7): Thunderclap's shockwave and every spell shaped like it.
  installSpellShapes(pipeline, options.sight === undefined ? {} : { sight: options.sight });
  installSpellDisplace(world, pipeline, {
    collision: options.collision,
    ...(options.sight !== undefined && { sight: options.sight }),
  });
  installSpellForces(world);
  if (options.creatures !== undefined) {
    installSpellSummons(world, pipeline, {
      creatures: options.creatures,
      // The player entity is in no faction; its summons are still the player's side.
      uncommittedCaster: PLAYER_FACTION,
    });
  }
  installRemoteHold(world);
  installSpellEmission(world, pipeline);
  const tether = installSpellTether(world, pipeline, {
    casting,
    ...(options.sight !== undefined && { sight: options.sight }),
  });
  return { pipeline, casting, tether, spells, spellIds: [...byId.keys()].sort() };
}

/**
 * The debug console's way to teach a spell: `SpellLearning`, the one door every teacher uses (mw-e07.2),
 * with no unlock rules (a cheat has no prerequisites), so the capability `spell.<id>` is granted too.
 */
export function debugSpellLearner(content: GameContent): SpellLearner {
  const learning = new SpellLearning({ capabilities: createCapabilityRegistry(content) });
  return (world, actor, spell) => {
    learning.learn(world, actor, spell, 'debug');
  };
}

/**
 * Gives the player a mana pool of `max` points (the sorcerer's regen and delay) and an empty spell
 * list, up front so a lesson or a command can add to it inside a step. Outside a step.
 */
export function givePlayerMagic<TInput>(world: World<TInput>, player: EntityId, max: number): void {
  giveMana(world, player, { ...DEFAULT_MANA_PROFILE, max });
  if (!world.has(player, KnownSpellsComponent))
    world.add(player, KnownSpellsComponent, { spells: [] });
}
