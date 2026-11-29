// Experiment insights (mw-e07.7): "Wait... I can do that?" Some magic is found by trying things.
// Content `insight-rule` entries describe a trigger purely in properties: a stimulus element, conditions
// on the property values of the entity it reached, and optionally a property change it set going
// (`frozen` becoming true). Nothing in a trigger names an object, so a rule fires for any entity that
// has the right properties.
//
// What this module does, per tick (a system added last by `installInsights`):
//   - listens to `stimulusResolved` and keeps a record of each entity reached by a stimulus whose
//     source is the player (`PlayerCombatantComponent`). A spell's stimulus is sourced to its caster,
//     so the player's spells count; a frost trap, a creature or a delivery with no source is never
//     recorded, so it can teach nothing (AC-2);
//   - listens to `propertyChanged` and keeps the changes rules ask about. Element rules write a
//     property without a source (the freeze rule has no idea who chilled the crate), so a change is
//     attributed to the player the way a player would: a player stimulus of the rule's element reached
//     that entity within `withinSeconds` before it;
//   - runs every rule once the tick's events are in. A rule with a `change` fires for an entity that
//     changed as asked and was recently reached; a rule without one fires for each entity a fresh
//     stimulus reached. The `target` conditions are read from the entity at that moment.
// A rule that fires records its id on the discoverer (`magic.insights`, part of the snapshot and the
// save, so it survives a load) and emits `InsightDiscovered` once for the UI. An insight already
// discovered is skipped (AC-3). The reward itself (`grants`) travels in the event and is recorded;
// the spells and variants it unlocks are the school epics' (mw-e08).
//
// The record of recent stimuli and changes is not world state: it only bridges a few ticks, so a save
// taken between a stimulus and its freeze loses that one chance, never an insight.

import type { InsightRuleEntry } from '@content/index';
import { PlayerCombatantComponent } from '../combat/damage';
import { defineComponent, type EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import { propertyChanged, readProperty } from '../properties/components';
import { stimulusResolved } from '../stimulus/stimulus';

/** What a discoverer has found (`magic.insights`; a snapshot and save key, never renamed). */
export interface DiscoveredInsights {
  /** Insight ids, in the order they were found. */
  readonly ids: readonly string[];
}
export const InsightsComponent = defineComponent<DiscoveredInsights>('magic.insights');

/** An actor found an insight (once per insight per actor). */
export interface InsightDiscoveredInfo {
  readonly tick: number;
  readonly actor: EntityId;
  readonly insight: string;
  readonly title: string;
  readonly text: string;
  /** What it unlocks: `variant`, `verb` or `spell`, and the id of the unlocked thing. */
  readonly grantKind: string;
  readonly grantId: string;
  /** The entity the experiment was done on. */
  readonly entity: EntityId;
}
export const InsightDiscovered = defineEvent<InsightDiscoveredInfo>('InsightDiscovered');

/** Insight ids `actor` has discovered, in the order found. */
export function insightsOf(world: World<never>, actor: EntityId): readonly string[] {
  return world.isRegistered(InsightsComponent)
    ? (world.get(actor, InsightsComponent)?.ids ?? [])
    : [];
}

/** Whether `actor` has discovered `insight`. */
export function hasInsight(world: World<never>, actor: EntityId, insight: string): boolean {
  return insightsOf(world, actor).includes(insight);
}

type Condition = InsightRuleEntry['trigger']['target'][number];

/** Whether the entity's property reading satisfies a condition. */
function holds(world: World<never>, entity: EntityId, condition: Condition): boolean {
  const value = readProperty(world, entity, condition.property) as unknown;
  if (condition.is !== undefined) return value === condition.is;
  if (typeof value !== 'number') return false;
  return (
    (condition.atLeast === undefined || value >= condition.atLeast) &&
    (condition.atMost === undefined || value <= condition.atMost)
  );
}

interface Reach {
  readonly tick: number;
  readonly actor: EntityId;
  readonly element: string;
  readonly entity: EntityId;
}
interface Change {
  readonly entity: EntityId;
  readonly property: string;
  readonly value: unknown;
}

/**
 * Makes `world` watch the player's experiments for `rules`. Call once at setup, outside a step, after
 * the stimulus and element systems are added so the insights see each tick's results. No rules: no-op.
 */
export function installInsights<TInput>(
  world: World<TInput>,
  rules: readonly InsightRuleEntry[],
): void {
  if (rules.length === 0) return;
  const hz = world.clock.hz;
  const windowOf = (rule: InsightRuleEntry): number =>
    Math.max(1, Math.round(rule.trigger.withinSeconds * hz));
  const longest = Math.max(...rules.map(windowOf));
  let recent: Reach[] = [];
  let fresh: Reach[] = [];
  let changes: Change[] = [];
  const watched = new Set<string>(
    rules.flatMap((r) => (r.trigger.change ? [r.trigger.change.property] : [])),
  );

  world.events.on(stimulusResolved, ({ tick, stimulus, hits }) => {
    const { source, element } = stimulus;
    if (source === null || !world.has(source, PlayerCombatantComponent)) return;
    for (const hit of hits) {
      const reach = { tick, actor: source, element, entity: hit.entity };
      recent.push(reach);
      fresh.push(reach);
    }
  });
  world.events.on(propertyChanged, (change) => {
    if (watched.has(change.key)) {
      changes.push({ entity: change.entity, property: change.key, value: change.new });
    }
  });

  /** Each discoverer's full list this run; written back once at the end (adds apply after the tick). */
  const foundNow = new Map<EntityId, string[]>();
  const discover = (rule: InsightRuleEntry, actor: EntityId, entity: EntityId): void => {
    if (!world.isRegistered(InsightsComponent)) world.register(InsightsComponent);
    const found = foundNow.get(actor) ?? [...(world.get(actor, InsightsComponent)?.ids ?? [])];
    if (found.includes(rule.id)) return;
    found.push(rule.id);
    foundNow.set(actor, found);
    world.events.emit(InsightDiscovered, {
      tick: world.tick,
      actor,
      insight: rule.id,
      title: rule.title,
      text: rule.text,
      grantKind: rule.grants.kind,
      grantId: rule.grants.id,
      entity,
    });
  };

  world.addSystem({
    name: 'magic.insights',
    run: ({ tick }) => {
      for (const rule of rules) {
        const { stimulus, target, change } = rule.trigger;
        const matches = (entity: EntityId): boolean => target.every((c) => holds(world, entity, c));
        if (change === undefined) {
          for (const reach of fresh) {
            if (reach.element === stimulus && matches(reach.entity)) {
              discover(rule, reach.actor, reach.entity);
            }
          }
          continue;
        }
        for (const seen of changes) {
          if (seen.property !== change.property || seen.value !== change.to) continue;
          const cause = recent.find(
            (r) =>
              r.entity === seen.entity && r.element === stimulus && tick - r.tick <= windowOf(rule),
          );
          if (cause !== undefined && matches(seen.entity)) discover(rule, cause.actor, seen.entity);
        }
      }
      for (const [actor, ids] of foundNow) {
        if (world.has(actor, InsightsComponent)) world.set(actor, InsightsComponent, { ids });
        else world.add(actor, InsightsComponent, { ids });
      }
      foundNow.clear();
      fresh = [];
      changes = [];
      recent = recent.filter((r) => tick - r.tick <= longest);
    },
  });
}
