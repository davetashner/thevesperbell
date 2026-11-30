// A loaded scene's mechanisms (mw-e03.18): after `loadScene` and `addScenePhysics`, every spawn with a
// `door` becomes a door of its profile (with its lock and its material's world properties), every
// spawn with a `switch` a switch, and every placed signal graph is wired to the spawns its nodes name
// (a binding name is a spawn id unless the scene renames it). Switches that start on drive their
// bound lever nodes from the start. A switch the scene gave no affordance gets its kind's (Pull lever,
// Press button, Turn crank, Turn wheel). Every spawn with a `lift` becomes a lift (lift.ts). The sim never imports content: the game passes the profiles,
// locks and graphs in as lookups.

import type { EntityId } from '../core/component';
import type { World } from '../core/world';
import type { StaticColliderSink } from '../physics/static-colliders';
import type { AffordanceSpec } from '../interaction/affordance';
import { addInteractable, InteractableComponent } from '../interaction/system';
import { hasProperty, readProperty } from '../properties/components';
import { addMaterialProperties, type MaterialPresets } from '../properties/materials';
import type { SceneImpactSwitchSpec } from '../scene/layout';
import type { LoadedScene } from '../scene/loader';
import { placementProperties } from '../scene/physics';
import { compileSignalGraph, type SignalGraphDef } from '../signals/graph';
import { addSignalGraph } from '../signals/runtime';
import { PlacementComponent, placeEntity } from '../stimulus/placement';
import type { DoorProfileLookup, LockLookup, SwitchKind } from './components';
import { makeLightSource } from '../light/sources';
import { createVolume } from '../liquids/volumes';
import { addPushConfig } from '../push/push';
import { makeCuttable, suspendFrom } from './ropes';
import { linkSpan, makeSupport } from './supports';
import { makeImpactSwitch, syncImpactSwitchNodes } from './impacts';
import { makePlate, syncPlateNodes } from './plates';
import { makeBeamEmitter, makeLightReceiver, makeOptic } from '../light/beams';
import { syncLightReceiverNodes } from './receivers';
import { makeDoor, makeSwitch, refreshAffordances, syncSwitchNodes } from './system';
import { makeInterlock } from './interlocks';
import { addSceneLifts } from './lift';
import { makeRestPoint } from '../rest/points';

/** What `addSceneMechanisms` reads: profiles, locks and graphs by id. */
export interface SceneMechanismsOptions {
  readonly doors: DoorProfileLookup;
  readonly locks: LockLookup;
  readonly graphs: (id: string) => SignalGraphDef | undefined;
  /** Door profile id → its material; with `materials`, doors get that material's properties. */
  readonly doorMaterial?: (profile: string) => string | undefined;
  readonly materials?: MaterialPresets;
  /** Where ropes' colliders go (the physics port in the game); none: ropes have no body to hit. */
  readonly colliders?: StaticColliderSink;
}

/** What `addSceneMechanisms` made, in scene order. */
export interface SceneMechanisms {
  readonly doors: readonly EntityId[];
  readonly switches: readonly EntityId[];
  /** Pressure plates (mw-e03.19). */
  readonly plates: readonly EntityId[];
  /** Impact switches (mw-e03.20). */
  readonly impactSwitches: readonly EntityId[];
  /** Cuttable ropes (mw-e05.13). */
  readonly ropes: readonly EntityId[];
  /** Light sources (mw-e03.16). */
  readonly lights: readonly EntityId[];
  /** Light receivers (mw-e03.17). */
  readonly receivers: readonly EntityId[];
  /** Lifts (mw-e42.6). */
  readonly lifts: readonly EntityId[];
  /** The placed graphs' entities. */
  readonly graphs: readonly EntityId[];
}

/** The affordance a switch of `kind` offers when the scene gives it none. */
export const SWITCH_AFFORDANCES: Readonly<Record<SwitchKind, AffordanceSpec>> = Object.freeze({
  lever: { verb: 'pull', label: 'Pull lever' },
  button: { verb: 'press', label: 'Press button' },
  crank: { verb: 'use', label: 'Turn crank' },
  wheel: { verb: 'use', label: 'Turn wheel' },
});

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new RangeError(what);
  return value;
}

/**
 * Makes `loaded`'s door and switch spawns mechanisms and places its signal graphs. Call between
 * steps, after `addScenePhysics` and after interaction is installed (so doors and switches get their
 * prompts), in a world with mechanisms installed (and signals, when the scene places graphs).
 * @throws RangeError for an unknown door profile, lock or graph, or a graph binding no spawn has.
 */
export function addSceneMechanisms<T>(
  world: World<T>,
  loaded: LoadedScene,
  options: SceneMechanismsOptions,
): SceneMechanisms {
  const sim = world as unknown as World<never>;
  const doors: EntityId[] = [];
  const switches: EntityId[] = [];
  const plates: EntityId[] = [];
  const impactSwitches: EntityId[] = [];
  const ropes: EntityId[] = [];
  const spans = new Map<string, EntityId[]>();
  const lights: EntityId[] = [];
  const receivers: EntityId[] = [];
  const interactive = sim.isRegistered(InteractableComponent);
  for (const { entity, spawn } of loaded.spawns) {
    const { door } = spawn;
    if (door !== undefined) {
      const profile = need(options.doors(door.profile), `unknown door profile "${door.profile}"`);
      const lock =
        door.lock === undefined
          ? undefined
          : need(options.locks(door.lock), `unknown lock "${door.lock}"`);
      const material = options.doorMaterial?.(door.profile);
      if (material !== undefined && options.materials !== undefined) {
        const own = placementProperties(spawn.properties);
        addMaterialProperties(sim, entity, options.materials, { material, ...own });
      }
      makeDoor(sim, entity, profile, {
        origin: spawn.position,
        yaw: spawn.yaw,
        ...(door.hinge !== undefined && { hinge: door.hinge }),
        ...(door.swing !== undefined && { swing: door.swing }),
        ...(door.state !== undefined && { state: door.state }),
        ...(lock !== undefined && { lock }),
        ...(door.locked !== undefined && { locked: door.locked }),
        ...(door.bar !== undefined && { bar: door.bar }),
      });
      refreshAffordances(sim, entity);
      doors.push(entity);
    }
    const { plate } = spawn;
    if (plate !== undefined) {
      makePlate(sim, entity, spawn.position, {
        minWeight: plate.minWeight,
        ...(plate.maxWeight !== undefined && { maxWeight: plate.maxWeight }),
        ...(plate.hysteresis !== undefined && { hysteresis: plate.hysteresis }),
        ...(plate.mode !== undefined && { mode: plate.mode }),
        ...(plate.armSeconds !== undefined && { armSeconds: plate.armSeconds }),
        ...(plate.width !== undefined && { width: plate.width }),
        ...(plate.depth !== undefined && { depth: plate.depth }),
        ...(plate.hidden !== undefined && { hidden: plate.hidden }),
      });
      plates.push(entity);
    }
    const { push } = spawn;
    if (push !== undefined) {
      addPushConfig(sim, entity, {
        ...(push.axis !== undefined && { axis: push.axis }),
        ...(push.grid !== undefined && { grid: push.grid }),
        ...(push.rotateStep !== undefined && { rotateStep: push.rotateStep }),
      });
    }
    const { liquid } = spawn;
    if (liquid !== undefined) {
      const presets = need(options.materials, `liquid "${spawn.id}" needs the material presets`);
      const { x, y, z } = spawn.position;
      const [hx, hz] = [liquid.size.x / 2, liquid.size.z / 2];
      createVolume(sim, presets, {
        entity,
        min: { x: x - hx, y, z: z - hz },
        max: { x: x + hx, y: y + liquid.size.y, z: z + hz },
        layers: [{ liquid: liquid.liquid, depth: liquid.depth }],
        ...(liquid.drain !== undefined && { drain: liquid.drain }),
        ...(liquid.fill !== undefined && { fill: { ...liquid.fill, liquid: liquid.liquid } }),
      });
    }
    const { rope } = spawn;
    if (rope !== undefined) {
      const { support } = rope;
      if (support === undefined) {
        makeCuttable(sim, entity, spawn.position, rope.length, {
          ...(rope.radius !== undefined && { radius: rope.radius }),
          ...(options.colliders !== undefined && { colliders: options.colliders }),
        });
      } else {
        const { x, y, z } = spawn.position;
        makeSupport(sim, entity, spawn.position, rope.to ?? { x, y: y - rope.length, z }, {
          ...(rope.radius !== undefined && { radius: rope.radius }),
          resistances: support.resistances,
          ...(support.rating !== undefined && { rating: support.rating }),
          ...(options.colliders !== undefined && { colliders: options.colliders }),
        });
        if (support.span !== undefined) {
          spans.set(support.span, [...(spans.get(support.span) ?? []), entity]);
        }
      }
      ropes.push(entity);
    }
    const { lightSource: light } = spawn;
    if (light !== undefined) {
      makeLightSource(sim, entity, light.variant, spawn.position, {
        unlit: light.unlit === true,
        infiniteFuel: light.infiniteFuel === true,
      });
      lights.push(entity);
    }
    if (spawn.restPoint !== undefined) {
      makeRestPoint(sim, entity, spawn.restPoint.kind, spawn.id, spawn.restPoint.fact);
    }
    const { beamEmitter: beam, optic, lightReceiver: receiver } = spawn;
    const [px, py, pz] = [spawn.position.x, spawn.position.y, spawn.position.z];
    const at = { x: px, y: py, z: pz };
    const vec = ([x, y, z]: readonly [number, number, number]) => ({ x, y, z });
    if (beam !== undefined) {
      makeBeamEmitter(sim, entity, beam.kind, at, vec(beam.direction), {
        ...(beam.intensity !== undefined && { intensity: beam.intensity }),
        ...(beam.colour !== undefined && { colour: vec(beam.colour) }),
        ...(beam.range !== undefined && { range: beam.range }),
        ...(beam.maxBounces !== undefined && { maxBounces: beam.maxBounces }),
        ...(beam.active !== undefined && { active: beam.active }),
      });
    }
    if (optic !== undefined) {
      makeOptic(sim, entity, optic.kind, at, vec(optic.normal), {
        ...(optic.radius !== undefined && { radius: optic.radius }),
        ...(optic.focus !== undefined && { focus: optic.focus }),
        ...(optic.tint !== undefined && { tint: vec(optic.tint) }),
      });
    }
    if (receiver !== undefined) {
      makeLightReceiver(sim, entity, at, {
        ...(receiver.threshold !== undefined && { threshold: receiver.threshold }),
        ...(receiver.dwellSeconds !== undefined && { dwellSeconds: receiver.dwellSeconds }),
        ...(receiver.filter !== undefined && { filter: vec(receiver.filter) }),
        ...(receiver.mode !== undefined && { mode: receiver.mode }),
        ...(receiver.radius !== undefined && { radius: receiver.radius }),
      });
      receivers.push(entity);
    }
    const { impactSwitch: impact } = spawn;
    // A spawn with the `shootable` property is a target even when the scene says no more
    // (mw-e05.13); the property is the threshold of whichever prefab it is.
    const shootable = hasProperty(sim, entity, 'shootable');
    if (impact !== undefined || shootable) {
      const { variant = 'target', ...rest }: Partial<SceneImpactSwitchSpec> = impact ?? {};
      makeImpactSwitch(sim, entity, spawn.position, variant, {
        ...(shootable && { minImpulse: readProperty(sim, entity, 'shootable') }),
        ...(rest.minEnergy !== undefined && { minEnergy: rest.minEnergy }),
        ...(rest.damageTypes !== undefined && { damageTypes: rest.damageTypes }),
        ...(rest.elements !== undefined && { elements: rest.elements }),
        ...(rest.radius !== undefined && { radius: rest.radius }),
        ...(rest.mode !== undefined && { mode: rest.mode }),
        ...(rest.holdSeconds !== undefined && { holdSeconds: rest.holdSeconds }),
        ...(rest.loudness !== undefined && { loudness: rest.loudness }),
      });
      impactSwitches.push(entity);
    }
    const own = spawn.switch;
    if (own === undefined) continue;
    makeSwitch(sim, entity, own.kind, {
      ...(own.positions !== undefined && { positions: own.positions }),
      ...(own.initial !== undefined && { position: own.initial }),
    });
    if (interactive && !sim.has(entity, InteractableComponent)) {
      addInteractable(
        sim,
        entity,
        { affordances: [SWITCH_AFFORDANCES[own.kind]], radius: 0.3 },
        spawn.position,
      );
    } else if (!sim.has(entity, PlacementComponent)) {
      placeEntity(sim, entity, spawn.position);
    }
    switches.push(entity);
  }

  const lifts = addSceneLifts(sim, loaded);

  const bySpawn = new Map(loaded.spawns.map(({ entity, spawn }) => [spawn.id, entity]));
  for (const { entity, spawn } of loaded.spawns) {
    if (spawn.suspendedFrom === undefined) continue;
    const rope = need(
      bySpawn.get(spawn.suspendedFrom),
      `spawn "${spawn.id}" hangs from "${spawn.suspendedFrom}", which the scene does not have`,
    );
    suspendFrom(sim, entity, rope);
  }
  for (const { entity, spawn } of loaded.spawns) {
    const interlock = spawn.door?.interlock;
    if (interlock === undefined) continue;
    const volume = need(
      bySpawn.get(interlock.volume),
      `door "${spawn.id}" answers to "${interlock.volume}", which the scene does not have`,
    );
    makeInterlock(sim, entity, volume, interlock);
  }
  for (const members of spans.values()) linkSpan(sim, members);
  const graphs = loaded.layout.signals.map((signal, index) => {
    const def = need(options.graphs(signal.graph), `unknown signal graph "${signal.graph}"`);
    const bindings: Record<string, EntityId> = {};
    for (const name of compileSignalGraph(def).bindings) {
      const id = signal.bindings[name] ?? name;
      bindings[name] = need(
        bySpawn.get(id),
        `scene "${loaded.id}" signal ${String(index)} binds "${name}" to spawn "${id}", which it does not have`,
      );
    }
    return addSignalGraph(sim, def, { bindings });
  });

  // Switches that start on hold their bound lever nodes on from the first evaluation.
  for (const entity of switches) syncSwitchNodes(sim, entity);
  for (const entity of plates) syncPlateNodes(sim, entity);
  for (const entity of impactSwitches) syncImpactSwitchNodes(sim, entity);
  for (const entity of receivers) syncLightReceiverNodes(sim, entity);
  return Object.freeze({
    doors: Object.freeze(doors),
    switches: Object.freeze(switches),
    plates: Object.freeze(plates),
    impactSwitches: Object.freeze(impactSwitches),
    ropes: Object.freeze(ropes),
    lights: Object.freeze(lights),
    receivers: Object.freeze(receivers),
    lifts: Object.freeze(lifts),
    graphs: Object.freeze(graphs),
  });
}
