// The Interact verb in the sim (mw-e02.5). Once per tick, for every actor with an `Interactor`:
//
// 1. Focus: the objects the actor could interact with are scored (focus.ts) from its view, those it
//    can't reach in a straight line are dropped (line of sight against the physics world, ignoring
//    the object's own colliders), and one is picked with hysteresis. The result lives on the actor's
//    `interaction.focus` component, so it is snapshotted, hashed and replayed.
// 2. Interact: the tick's `interact` button acts on the focus's primary affordance, the first one the
//    actor can use. Nothing usable (a locked door, no key, no lockpicking): nothing is dispatched. An
//    instant affordance fires `interacted` on press. A hold affordance fires once Interact has been
//    held for its duration (round(hold × hz) ticks, the press tick counting as the first); releasing
//    early, losing focus or losing the affordance cancels it and nothing fires.
//
// Owning systems (doors, containers, carrying, hiding, talking) subscribe to `interacted` and act
// through properties and the stimulus API; this system never knows what an affordance does. An owning
// system can also gate its affordances on world state the actor's kit doesn't carry (`addAffordanceGate`:
// a locked door's Unlock needs a fitting key on the keyring, mw-e17.5). The UI reads
// `interactionPrompt` (text, availability, reason, hold progress) and adds the binding glyph.
//
// Candidates are entities with a placement (`spatial.placement`) that have an `Interactable`, or a
// property that implies an affordance (affordance.ts), and are not `hidden`. Setup: register the
// world properties (registerWorldProperties) and the placement component before
// `installInteraction`, and install it after the systems that move actors (the character
// controller), so focus is computed from this tick's positions.

import type { BodyId } from '../character/collision-world';
import { CharacterController } from '../character/system';
import { defineComponent, type EntityId } from '../core/component';
import { defineEvent } from '../core/events';
import type { System, World } from '../core/world';
import { actionFrameOf, type ActionButton } from '../input/action-frame';
import { PhysicsColliderComponent, PhysicsObjectComponent } from '../physics/objects';
import { PlayerLook } from '../player/player';
import { readProperty, WorldProperties } from '../properties/components';
import { isRevealed } from '../properties/derived';
import type { SceneSpawnPlacement } from '../scene/layout';
import type { SightWorld } from '../sight/sight-world';
import { placeEntity, PlacementComponent } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';
import {
  normalizeAffordance,
  PROPERTY_AFFORDANCES,
  unavailableReason,
  type Affordance,
  type AffordanceVerb,
  type InteractableSpec,
  type InteractorKit,
} from './affordance';
import {
  DEFAULT_FOCUS_SETTINGS,
  focusScore,
  selectFocus,
  type ActorView,
  type FocusSettings,
  type ScoredFocus,
} from './focus';

/** An object's declared affordances (`interaction.interactable`; a snapshot key, never renamed). */
export interface Interactable {
  readonly affordances: readonly Affordance[];
  /** Reach for this object, metres; null = the focus settings' range. */
  readonly range: number | null;
}

/** A hold in progress: which target and affordance, and for how many ticks so far. */
export interface InteractionHold {
  readonly target: EntityId;
  /** Index into the target's affordances (declared, then property-derived). */
  readonly affordance: number;
  readonly ticks: number;
}

/** An actor's focus and hold (`interaction.focus`; a snapshot key, never renamed). */
export interface InteractionFocus {
  readonly target: EntityId | null;
  /** The focus's score this tick (0 with no focus); hysteresis compares against it. */
  readonly score: number;
  readonly hold: InteractionHold | null;
}

export const InteractableComponent = defineComponent<Interactable>('interaction.interactable');
/** What an actor brings: capabilities and carried items (`interaction.interactor`). */
export const InteractorComponent = defineComponent<InteractorKit>('interaction.interactor');
export const InteractionFocusComponent = defineComponent<InteractionFocus>('interaction.focus');

/** Every component the interaction system owns. */
export const INTERACTION_COMPONENTS = [
  InteractableComponent,
  InteractorComponent,
  InteractionFocusComponent,
] as const;

/** An actor used an affordance of an object. */
export interface Interaction {
  readonly actor: EntityId;
  readonly target: EntityId;
  readonly verb: AffordanceVerb;
  /** Index into the target's affordances (declared, then property-derived). */
  readonly affordance: number;
  /** Present (true) only when it was performed from afar (`interactRemotely`), not by hand. */
  readonly remote?: true;
}

/**
 * How an actor reaches what it uses: by `hand` (focus, reach and the Interact button), or `remote`,
 * from afar through `interactRemotely`, where the actor's own position says nothing about which part
 * of the object is reached (mw-e42.3: a bar on the far face of a door).
 */
export type InteractionReach = 'hand' | 'remote';

/** Fired once per completed interaction; the owning system acts on it. */
export const interacted = defineEvent<Interaction>('interacted');

const NO_FOCUS: InteractionFocus = Object.freeze({ target: null, score: 0, hold: null });

/** A validated, frozen Interactable from its spec (RangeError on a bad affordance or range). */
export function interactableOf(spec: InteractableSpec): Interactable {
  const { range } = spec;
  if (range !== undefined && !(Number.isFinite(range) && range > 0)) {
    throw new RangeError(`interaction range must be a finite number > 0, got ${String(range)}`);
  }
  return Object.freeze({
    affordances: Object.freeze(spec.affordances.map(normalizeAffordance)),
    range: range ?? null,
  });
}

/**
 * Makes `entity` interactable: its affordances, and a placement at its focus point (`origin` plus the
 * spec's anchor). Structural, so during a step it takes effect at the end of the tick.
 */
export function addInteractable(
  world: World<never>,
  entity: EntityId,
  spec: InteractableSpec,
  origin: Vec3,
): void {
  const interactable = interactableOf(spec);
  const [ax, ay, az] = spec.anchor ?? [0, 1, 0];
  world.add(entity, InteractableComponent, interactable);
  placeEntity(world, entity, { x: origin.x + ax, y: origin.y + ay, z: origin.z + az }, spec.radius);
}

/** A scene spawn and its entity (as `LoadedScene.spawns` lists them). */
export interface SpawnEntity {
  readonly entity: EntityId;
  readonly spawn: Pick<SceneSpawnPlacement, 'position' | 'interact'>;
}

/** Makes every loaded spawn that declares `interact` interactable; returns those entities. */
export function addSceneInteractables(
  world: World<never>,
  spawns: readonly SpawnEntity[],
): EntityId[] {
  const added: EntityId[] = [];
  for (const { entity, spawn } of spawns) {
    if (spawn.interact === undefined) continue;
    addInteractable(world, entity, spawn.interact, spawn.position);
    added.push(entity);
  }
  return added;
}

/** An entity's affordances: declared first, then property-derived ones whose verb is not declared. */
export function affordancesOf(world: World<never>, entity: EntityId): readonly Affordance[] {
  const declared = world.get(entity, InteractableComponent)?.affordances ?? [];
  const derived = PROPERTY_AFFORDANCES.filter(
    ([key, affordance]) =>
      readProperty(world, entity, key) === true &&
      !declared.some((own) => own.verb === affordance.verb),
  ).map(([, affordance]) => affordance);
  return derived.length === 0 ? declared : [...declared, ...derived];
}

const NO_FILTERS: readonly FocusFilter[] = Object.freeze([]);
const NO_DEMOTIONS: readonly FocusDemotion[] = Object.freeze([]);

const NO_KIT: InteractorKit = Object.freeze({ capabilities: [], items: [] });

/**
 * A rule an owning system adds to the Interact verb: why `actor` can't use `affordance` on `target`
 * right now (the reason the prompt shows), or undefined when this rule does not stop it. Gates are
 * checked after the affordance's own requirements, in the order they were added. They are rules, not
 * state (like systems, they are set up again when a world is made), and must only read the world.
 * `reach` says whether the actor is using it by hand or from afar (see `InteractionReach`).
 */
export type AffordanceGate = (
  world: World<never>,
  actor: EntityId,
  target: EntityId,
  affordance: Affordance,
  reach: InteractionReach,
) => string | undefined;

const gates = new WeakMap<World<never>, AffordanceGate[]>();

/** Adds `gate` to `world`'s Interact verb (see `AffordanceGate`). Returns a function that removes it. */
export function addAffordanceGate<TInput>(world: World<TInput>, gate: AffordanceGate): () => void {
  const w: World<never> = world;
  let own = gates.get(w);
  if (own === undefined) gates.set(w, (own = []));
  const list = own;
  list.push(gate);
  return () => {
    const at = list.indexOf(gate);
    if (at >= 0) list.splice(at, 1);
  };
}

/**
 * A rule that takes an object out of an actor's focus altogether: true when `target` must never be
 * focused by `actor` right now (the crate it is carrying, which would otherwise hide whatever lies
 * behind it). Like gates, filters are rules, not state, and must only read the world.
 */
export type FocusFilter = (world: World<never>, actor: EntityId, target: EntityId) => boolean;

const focusFilters = new WeakMap<World<never>, FocusFilter[]>();

/** Adds `filter` to `world`'s focus (see `FocusFilter`). Returns a function that removes it. */
export function addFocusFilter<TInput>(world: World<TInput>, filter: FocusFilter): () => void {
  const w: World<never> = world;
  let own = focusFilters.get(w);
  if (own === undefined) focusFilters.set(w, (own = []));
  const list = own;
  list.push(filter);
  return () => {
    const at = list.indexOf(filter);
    if (at >= 0) list.splice(at, 1);
  };
}

/**
 * A rule that words an affordance's prompt for the actor's focus: the label to show for `affordance`
 * of `target` ("Take arrows (3)"), or undefined to keep the affordance's own. The first rule that
 * answers wins. Rules are not state and must only read the world.
 */
export type AffordanceLabel = (
  world: World<never>,
  actor: EntityId,
  target: EntityId,
  affordance: Affordance,
) => string | undefined;

const labelRules = new WeakMap<World<never>, AffordanceLabel[]>();

/** Adds `rule` to `world`'s prompts (see `AffordanceLabel`). Returns a function that removes it. */
export function addAffordanceLabel<TInput>(
  world: World<TInput>,
  rule: AffordanceLabel,
): () => void {
  const w: World<never> = world;
  let own = labelRules.get(w);
  if (own === undefined) labelRules.set(w, (own = []));
  const list = own;
  list.push(rule);
  return () => {
    const at = list.indexOf(rule);
    if (at >= 0) list.splice(at, 1);
  };
}

/** The prompt text of `affordance` of `target` for `actor`. */
function labelFor(
  world: World<never>,
  actor: EntityId,
  target: EntityId,
  affordance: Affordance,
): string {
  for (const rule of labelRules.get(world) ?? []) {
    const label = rule(world, actor, target, affordance);
    if (label !== undefined) return label;
  }
  return affordance.label;
}

/**
 * A rule that makes `target` yield to anything else `actor` could focus: while it holds, the object is
 * focused only when no other candidate is in reach (a stuck arrow in a chest must never keep the chest
 * from opening). Like filters, demotions are rules, not state, and must only read the world.
 */
export type FocusDemotion = (world: World<never>, actor: EntityId, target: EntityId) => boolean;

const focusDemotions = new WeakMap<World<never>, FocusDemotion[]>();

/** Adds `demotion` to `world`'s focus (see `FocusDemotion`). Returns a function that removes it. */
export function addFocusDemotion<TInput>(
  world: World<TInput>,
  demotion: FocusDemotion,
): () => void {
  const w: World<never> = world;
  let own = focusDemotions.get(w);
  if (own === undefined) focusDemotions.set(w, (own = []));
  const list = own;
  list.push(demotion);
  return () => {
    const at = list.indexOf(demotion);
    if (at >= 0) list.splice(at, 1);
  };
}

/**
 * A rule that names what `target` is embedded in: its colliders never block reach to it, as its own do
 * not (an arrow stuck in a wall sits on the wall's surface, so the ray to it grazes the wall). Returns
 * the host entity, or undefined/null for none. Like filters, hosts are rules, not state, and must only
 * read the world.
 */
export type ReachHost = (world: World<never>, target: EntityId) => EntityId | null | undefined;

const reachHosts = new WeakMap<World<never>, ReachHost[]>();

/** Adds `rule` to `world`'s reach tests (see `ReachHost`). Returns a function that removes it. */
export function addReachHost<TInput>(world: World<TInput>, rule: ReachHost): () => void {
  const w: World<never> = world;
  let own = reachHosts.get(w);
  if (own === undefined) reachHosts.set(w, (own = []));
  const list = own;
  list.push(rule);
  return () => {
    const at = list.indexOf(rule);
    if (at >= 0) list.splice(at, 1);
  };
}

/** Why `actor` (bringing `kit`) can't use `affordance` on `target`, or undefined when it can. */
function reasonFor(
  world: World<never>,
  actor: EntityId,
  kit: InteractorKit,
  target: EntityId,
  affordance: Affordance,
  reach: InteractionReach,
): string | undefined {
  const own = unavailableReason(kit, affordance);
  if (own !== undefined) return own;
  for (const gate of gates.get(world) ?? []) {
    const reason = gate(world, actor, target, affordance, reach);
    if (reason !== undefined) return reason;
  }
  return undefined;
}

/**
 * Interact was pressed on a focused object that offers something, none of which the actor can use
 * right now (the prompt is greyed, with its reason). Nothing is performed; this only says the press
 * happened, so the object's owner can answer it (mw-e42.26: a barred door rattles). Fired once per
 * press.
 */
export interface RefusedInteraction {
  readonly actor: EntityId;
  readonly target: EntityId;
  /** The headline affordance the prompt shows greyed: the object's first. */
  readonly verb: string;
}

export const interactionRefused = defineEvent<RefusedInteraction>('interactionRefused');

/** Index of the first affordance `actor` can use on `target`, or −1. */
function primaryIndex(
  world: World<never>,
  actor: EntityId,
  kit: InteractorKit,
  target: EntityId | null,
  affordances: readonly Affordance[],
  reach: InteractionReach,
): number {
  if (target === null) return -1;
  return affordances.findIndex(
    (affordance) => reasonFor(world, actor, kit, target, affordance, reach) === undefined,
  );
}

/**
 * Performs `target`'s primary affordance for `actor` without the actor's focus, reach or Interact
 * button (remote use: Mage Hand's tether, mw-e08.10). It is the same door a direct interaction goes
 * through: the first affordance the actor can use (its kit and every affordance gate apply) fires
 * `interacted`, marked `remote`; an owning system treats it like any other unless where the actor
 * stands matters to it (gates are told the reach for the same reason). A hold affordance fires at once
 * (the caller is already paying for the use). Returns the interaction, or undefined when the target
 * is hidden or nothing on it is usable (nothing is dispatched).
 */
export function interactRemotely(
  world: World<never>,
  actor: EntityId,
  target: EntityId,
): Interaction | undefined {
  const found = remoteAffordance(world, actor, target);
  if (found === undefined) return undefined;
  const interaction: Interaction = {
    actor,
    target,
    verb: found.verb,
    affordance: found.index,
    remote: true,
  };
  world.events.emit(interacted, interaction);
  return interaction;
}

/** The affordance `interactRemotely` would perform (verb and index), or undefined; dispatches nothing. */
export function remoteAffordance(
  world: World<never>,
  actor: EntityId,
  target: EntityId,
): { readonly verb: AffordanceVerb; readonly index: number } | undefined {
  if (!isRevealed(world, target)) return undefined;
  const kit = world.get(actor, InteractorComponent) ?? NO_KIT;
  const affordances = affordancesOf(world, target);
  const index = primaryIndex(world, actor, kit, target, affordances, 'remote');
  const chosen = affordances[index];
  return chosen === undefined ? undefined : { verb: chosen.verb, index };
}

export interface InteractionOptions<TInput> {
  /** Solid colliders that block reach (RapierSightWorld in the game). Omitted: no reach test. */
  readonly sight?: SightWorld;
  /** Colliders belonging to `entity`, which never block reach to it. Defaults to none. */
  readonly bodiesOf?: (world: World<TInput>, entity: EntityId) => readonly BodyId[];
  /** Overrides of DEFAULT_FOCUS_SETTINGS. */
  readonly settings?: Partial<FocusSettings>;
  /** Where `actor` reaches from and faces; defaults to the player's (see `playerView`). */
  readonly view?: (world: World<TInput>, actor: EntityId) => ActorView | undefined;
  /** This tick's Interact button for `actor`; defaults to the tick's ActionFrame's `interact`. */
  readonly input?: (inputs: readonly TInput[], actor: EntityId) => ActionButton | undefined;
}

/**
 * A character's view: its reach point `reachHeight` above its feet (CharacterController) and its look
 * yaw (PlayerLook); undefined without either.
 */
export function playerView(
  world: World<never>,
  actor: EntityId,
  reachHeight: number = DEFAULT_FOCUS_SETTINGS.reachHeight,
): ActorView | undefined {
  const state = world.get(actor, CharacterController);
  const look = world.get(actor, PlayerLook);
  if (state === undefined || look === undefined) return undefined;
  const { x, y, z } = state.position;
  return { origin: { x, y: y + reachHeight, z }, yaw: look.yaw };
}

const NO_BODIES: readonly BodyId[] = Object.freeze([]);

/** How far above an object's focus point its reach ray ends, metres (see `reachable`). */
const REACH_LIFT = 0.1;

/**
 * An entity's own colliders in the physics port: its physics object's body and its bound level
 * colliders (mw-e03.10). Pass it as `bodiesOf` once the physics-object components are registered
 * (installGamePhysics), so a crate's own collider never hides the crate from reach.
 */
export function physicsBodiesOf(world: World<never>, entity: EntityId): BodyId[] {
  const bodies: BodyId[] = [];
  const object = world.get(entity, PhysicsObjectComponent);
  if (object !== undefined) bodies.push(object.body);
  const bound = world.get(entity, PhysicsColliderComponent);
  if (bound !== undefined) bodies.push(...bound.colliders);
  return bodies;
}

/** The interaction system (see the file header). */
export function interactionSystem<TInput>(
  options: InteractionOptions<TInput> = {},
): System<TInput> {
  const settings: FocusSettings = { ...DEFAULT_FOCUS_SETTINGS, ...options.settings };
  const { sight } = options;
  const bodiesOf = options.bodiesOf ?? (() => NO_BODIES);
  const viewOf =
    options.view ??
    ((world: World<TInput>, actor: EntityId) => playerView(world, actor, settings.reachHeight));
  const inputOf = options.input ?? ((inputs: readonly TInput[]) => actionFrameOf(inputs)?.interact);

  /**
   * Whether nothing solid but the target's own colliders lies between `from` and `to`. The ray ends
   * `REACH_LIFT` above `to`: a creature's placement is its feet, which rest exactly on a floor's top face,
   * and whether a ray ending on a face counts as touching it is down to rounding (it did at some floor
   * heights and not at others), so the floor under it would hide it from Talk.
   */
  const reachable = (world: World<TInput>, target: EntityId, from: Vec3, point: Vec3): boolean => {
    if (sight === undefined) return true;
    if (from.x === point.x && from.y === point.y && from.z === point.z) return true;
    const to = { x: point.x, y: point.y + REACH_LIFT, z: point.z };
    if (from.x === to.x && from.y === to.y && from.z === to.z) return true;
    const own = [...bodiesOf(world, target)];
    for (const rule of reachHosts.get(world) ?? []) {
      const host = rule(world, target);
      if (host !== undefined && host !== null) own.push(...bodiesOf(world, host));
    }
    let clear = true;
    sight.forEachCrossing(from, to, (body) => {
      clear = own.includes(body);
      return clear;
    });
    return clear;
  };

  /** Every candidate entity, ascending id. */
  const candidates = (world: World<TInput>): EntityId[] => {
    const ids = new Set(world.query(InteractableComponent).ids());
    for (const [key] of PROPERTY_AFFORDANCES) {
      world.query(WorldProperties[key]).forEach((id, value) => {
        if (value === true) ids.add(id);
      });
    }
    return [...ids].sort((a, b) => a - b);
  };

  const focusOf = (
    world: World<TInput>,
    actor: EntityId,
    view: ActorView,
    all: readonly EntityId[],
    current: EntityId | null,
  ): ScoredFocus | undefined => {
    const filters = focusFilters.get(world) ?? NO_FILTERS;
    const demotions = focusDemotions.get(world) ?? NO_DEMOTIONS;
    const scored: ScoredFocus[] = [];
    const yielding: ScoredFocus[] = [];
    for (const entity of all) {
      if (entity === actor || !isRevealed(world, entity)) continue;
      if (filters.some((excluded) => excluded(world, actor, entity))) continue;
      const placement = world.get(entity, PlacementComponent);
      if (placement === undefined) continue;
      const range = world.get(entity, InteractableComponent)?.range ?? settings.range;
      const score = focusScore(
        view,
        { entity, center: placement, radius: placement.radius, range },
        settings,
      );
      if (score === undefined || !reachable(world, entity, view.origin, placement)) continue;
      const yields = demotions.some((demoted) => demoted(world, actor, entity));
      (yields ? yielding : scored).push({ entity, score });
    }
    return selectFocus(scored.length > 0 ? scored : yielding, current, settings);
  };

  return {
    name: 'interaction',
    run({ world, inputs, clock }) {
      const actors = world.query(InteractorComponent);
      if (actors.count === 0) return;
      const all = candidates(world);
      actors.forEach((actor, kit) => {
        const before = world.get(actor, InteractionFocusComponent) ?? NO_FOCUS;
        const view = viewOf(world, actor);
        const focus =
          view === undefined ? undefined : focusOf(world, actor, view, all, before.target);
        const target = focus?.entity ?? null;
        const button = inputOf(inputs, actor);
        const affordances = target === null ? [] : affordancesOf(world, target);
        const index = primaryIndex(world, actor, kit, target, affordances, 'hand');
        const chosen = affordances[index];

        // A hold carries on only while Interact stays down on the same target and affordance.
        let hold: InteractionHold | null = null;
        if (target !== null && chosen !== undefined) {
          const needed = holdTicks(chosen, clock.hz);
          const fire = (): void => {
            world.events.emit(interacted, { actor, target, verb: chosen.verb, affordance: index });
          };
          const ongoing = before.hold;
          if (ongoing !== null) {
            const same = ongoing.target === target && ongoing.affordance === index;
            if (same && button?.held === true) {
              const ticks = ongoing.ticks + 1;
              if (ticks >= needed) fire();
              else hold = { target, affordance: index, ticks };
            }
          } else if (button?.pressed === true) {
            if (needed <= 1) fire();
            else if (button.held) hold = { target, affordance: index, ticks: 1 };
          }
        } else if (target !== null && button?.pressed === true) {
          // Nothing it offers can be used: the press is refused, and reported (see the event).
          const headline = affordances[0];
          if (headline !== undefined) {
            world.events.emit(interactionRefused, { actor, target, verb: headline.verb });
          }
        }

        const next: InteractionFocus =
          focus === undefined ? NO_FOCUS : Object.freeze({ target, score: focus.score, hold });
        if (world.has(actor, InteractionFocusComponent)) {
          world.set(actor, InteractionFocusComponent, next);
        } else {
          world.add(actor, InteractionFocusComponent, next);
        }
      });
    },
  };
}

/** Ticks Interact must be held for `affordance` at `hz` (0 for an instant one). */
export function holdTicks(affordance: Pick<Affordance, 'hold'>, hz: number): number {
  return Math.round(affordance.hold * hz);
}

/** Registers the interaction components and adds the system. Once per world, between steps. */
export function installInteraction<TInput>(
  world: World<TInput>,
  options: InteractionOptions<TInput> = {},
): void {
  world.register(...INTERACTION_COMPONENTS);
  world.addSystem(interactionSystem(options));
}

/** Makes `actor` an interactor with the given capabilities and items (none by default). */
export function addInteractor(
  world: World<never>,
  actor: EntityId,
  kit: Partial<InteractorKit> = {},
): void {
  world.add(
    actor,
    InteractorComponent,
    Object.freeze({
      capabilities: Object.freeze([...(kit.capabilities ?? NO_KIT.capabilities)]),
      items: Object.freeze([...(kit.items ?? NO_KIT.items)]),
    }),
  );
}

/** One affordance as a prompt lists it. */
export interface PromptOption {
  readonly verb: AffordanceVerb;
  readonly label: string;
  readonly available: boolean;
  /** Why it can't be used; empty when available. */
  readonly reason: string;
}

/** What the contextual prompt shows for an actor's focus. The UI adds the Interact binding glyph. */
export interface InteractionPrompt extends PromptOption {
  readonly target: EntityId;
  /** Seconds Interact must be held (0 = press). */
  readonly hold: number;
  /** Hold progress, 0…1 (0 unless a hold is under way). */
  readonly progress: number;
  /** Every affordance of the target, in order (the headline is the primary, else the first). */
  readonly options: readonly PromptOption[];
}

/**
 * The prompt for `actor`'s focus, or undefined with no focus (or an object with no affordances).
 * The headline is the affordance Interact would use; when there is none, the first one, unavailable
 * with its reason. Pure: reads the world as of the last tick.
 */
export function interactionPrompt(
  world: World<never>,
  actor: EntityId,
): InteractionPrompt | undefined {
  const { target, hold } = world.get(actor, InteractionFocusComponent) ?? NO_FOCUS;
  if (target === null || !world.isAlive(target)) return undefined;
  const affordances = affordancesOf(world, target);
  const kit = world.get(actor, InteractorComponent) ?? NO_KIT;
  const option = (affordance: Affordance): PromptOption => {
    const reason = reasonFor(world, actor, kit, target, affordance, 'hand');
    return {
      verb: affordance.verb,
      label: labelFor(world, actor, target, affordance),
      available: reason === undefined,
      reason: reason ?? '',
    };
  };
  const primary = Math.max(0, primaryIndex(world, actor, kit, target, affordances, 'hand'));
  const affordance = affordances[primary];
  if (affordance === undefined) return undefined;
  const needed = holdTicks(affordance, world.clock.hz);
  const progress =
    hold !== null && hold.target === target && hold.affordance === primary && needed > 0
      ? Math.min(1, hold.ticks / needed)
      : 0;
  return {
    ...option(affordance),
    target,
    hold: affordance.hold,
    progress,
    options: affordances.map(option),
  };
}
