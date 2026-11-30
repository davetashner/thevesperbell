// Mechanisms in the game (mw-e03.18): the glue between the sim's doors, locks and switches
// (src/sim/mechanisms), content's door profiles, locks and signal graphs, and the renderer.
//
// - `startMechanisms` sets a loaded scene's mechanisms going: it installs signals (if nothing has
//   yet) and mechanisms, with door leaves colliding in the physics port, closed doors occluding the
//   light field, and keys found on the actor's keyring, then makes the scene's doors and switches
//   and wires its signal graphs. Call it after the player is set up, so doors and switches get their
//   prompts and run after the interaction system.
// - `readDoorLeaf` is how a door's leaf object follows the sim: the leaf's pose at its openness,
//   which RenderSync interpolates between ticks.
// - `liftLooks` and `readLiftPlatform` do the same for a lift (mw-e42.6): its platform's boxes about
//   its origin, and the origin at the lift's height.
// - `MechanismWatch` publishes what the doors, switches and lifts are doing, for the e2e
//   (#app[data-mechanisms]).
//
// - `sceneCheckpoints` reads which of a scene's trigger volumes are checkpoints (mw-e01.4), the
//   predicate the autosave's `autosaveAtCheckpoints` (mw-e30.5) takes.
//
// No mechanisms, no cost: the game only starts them in scenes that have some (`hasMechanisms`).

import type { GameContent } from '@content/index';
import {
  addSceneMechanisms,
  DoorComponent,
  doorStatus,
  EquipmentRules,
  gravityScaleOf,
  installMechanisms,
  installSignals,
  InventoryRules,
  keyring,
  leafPose,
  LiftComponent,
  liftPosition,
  liftStopAt,
  liftTarget,
  SceneSpawnComponent,
  SignalGraphComponent,
  signalSystem,
  SupportComponent,
  SwitchComponent,
  tagEntity,
  type DoorProfile,
  type DoorProfileLookup,
  type DoorStatus,
  type EntityId,
  type LoadedScene,
  type LockLookup,
  type MaterialPresets,
  type PlateOptions,
  type SceneLayout,
  type SceneMechanisms,
  type SignalGraphDef,
  type StaticColliderSink,
  type Vec3,
  type VolumeCrossing,
  type World,
} from '@sim/index';
import type { SimView, Transform } from '../loop/render-sync';

type Content = Pick<GameContent, 'all' | 'get' | 'has'>;

/** The sim's door profile lookup over content `door` entries. */
export function doorProfiles(content: Content): DoorProfileLookup {
  return (id) => {
    if (!content.has('door', id)) return undefined;
    const door = content.get('door', id);
    const [x, y, z] = door.size;
    const profile: DoorProfile = {
      id,
      kind: door.kind,
      size: { x, y, z },
      seconds: door.seconds,
      crush: door.crush,
      manual: door.manual,
      blocks: { ...door.blocks },
      loudness: door.loudness,
    };
    return profile;
  };
}

/** The sim's lock lookup over content `lock` entries. */
export function lockSpecs(content: Content): LockLookup {
  return (id) => {
    if (!content.has('lock', id)) return undefined;
    const { tier, pickTier, sealed, tags, hint } = content.get('lock', id);
    return { id, tier, pickTier, sealed, tags: [...tags], hint };
  };
}

/** Whether a scene has doors, switches, signal graphs or locked containers (mw-e18.3). */
export function hasMechanisms(layout: SceneLayout): boolean {
  return (
    layout.signals.length > 0 ||
    layout.spawns.some(
      (spawn) =>
        spawn.door !== undefined ||
        spawn.switch !== undefined ||
        spawn.lift !== undefined ||
        spawn.rope !== undefined ||
        spawn.impactSwitch !== undefined ||
        spawn.restPoint !== undefined ||
        spawn.properties?.shootable !== undefined ||
        spawn.container?.lock !== undefined,
    )
  );
}

export interface StartMechanismsOptions {
  readonly content: Content;
  readonly materials: MaterialPresets;
  /** Where door leaves collide: the world's physics port. */
  readonly colliders: StaticColliderSink;
  /** Where closed doors occlude light: the light field's statics. */
  readonly occluders: StaticColliderSink;
  /**
   * The player, tagged `player` when the scene places signal graphs, so player-filtered trigger
   * volumes (checkpoints, the slice-complete volume) count it.
   */
  readonly player?: EntityId | undefined;
}

/** The tag player-filtered trigger volumes test for. */
export const PLAYER_TAG = 'player';

/**
 * What pressure plates read beyond properties (mw-e03.19): the gravity a thing feels (remote holds
 * and gravity zones) and the armour and shield an actor wears.
 */
export function plateOptions(content: Content): PlateOptions {
  const equipment = new EquipmentRules(content.all('item'), content.all('class'));
  return {
    gravityScale: gravityScaleOf,
    gear: (world, actor) => equipment.wornKg(world, actor),
  };
}

/**
 * Installs signals (unless installed) and mechanisms in `world` and makes `loaded`'s doors, switches
 * and signal graphs. Call between steps, once, after the player is set up.
 */
export function startMechanisms<T>(
  world: World<T>,
  loaded: LoadedScene,
  options: StartMechanismsOptions,
): SceneMechanisms {
  const sim = world as unknown as World<never>;
  const { content } = options;
  if (!sim.isRegistered(SignalGraphComponent)) {
    installSignals(sim);
    world.addSystem(signalSystem());
  }
  if (options.player !== undefined && loaded.layout.signals.length > 0) {
    tagEntity(sim, options.player, PLAYER_TAG);
  }
  installMechanisms(world, {
    colliders: options.colliders,
    occluders: options.occluders,
    keys: keyring(new InventoryRules(content.all('item'))),
    plates: plateOptions(content),
  });
  return addSceneMechanisms(world, loaded, {
    doors: doorProfiles(content),
    locks: lockSpecs(content),
    // Scene references are checked at content load, so every graph and profile named exists.
    graphs: (id) => content.get('signal-graph', id) as unknown as SignalGraphDef,
    doorMaterial: (id) => content.get('door', id).material.id,
    materials: options.materials,
    colliders: options.colliders,
  });
}

/**
 * Whether a volume crossing is a checkpoint of `layout`: the scene marks the volume node as one in
 * the graph it places (`signals[].checkpoints`). Pass it to `autosaveAtCheckpoints`.
 */
export function sceneCheckpoints(layout: SceneLayout): (crossing: VolumeCrossing) => boolean {
  const marked = new Set(
    layout.signals.flatMap(({ graph, checkpoints }) =>
      checkpoints.map((node) => `${graph}/${node}`),
    ),
  );
  return (crossing) => marked.has(`${crossing.graphId}/${crossing.node}`);
}

/** What a door's leaf object looks like: its box about its pivot, and its material. */
export interface DoorLeafLook {
  readonly entity: EntityId;
  readonly size: Vec3;
  readonly centre: Vec3;
  readonly material: string;
  /** Approved model that stands in for the grey leaf box, when the profile names one. */
  readonly model?: string;
}

/** The leaf looks of a scene's doors (the material from its profile, `generic` without one). */
export function doorLeafLooks(
  world: World<never>,
  made: SceneMechanisms,
  content: Content,
): DoorLeafLook[] {
  return made.doors.flatMap((entity) => {
    const door = world.get(entity, DoorComponent);
    if (door === undefined) return [];
    const { size, centre } = leafPose(door, 0);
    const profile = content.has('door', door.profile)
      ? content.get('door', door.profile)
      : undefined;
    const material = profile === undefined ? 'generic' : profile.material.id;
    return [
      profile?.model === undefined
        ? { entity, size, centre, material }
        : { entity, size, centre, material, model: profile.model },
    ];
  });
}

/** The pose a door's leaf object takes: its pivot at the leaf's openness. */
export function readDoorLeaf(view: SimView, entity: EntityId): Transform | undefined {
  const door = view.get(entity, DoorComponent);
  if (door === undefined) return undefined;
  const { position, rotation } = leafPose(door, door.openness);
  return { position, rotation };
}

/** What a lift's platform looks like: its boxes (size and centre) about its origin. */
export interface LiftLook {
  readonly entity: EntityId;
  readonly parts: readonly { readonly size: Vec3; readonly centre: Vec3 }[];
}

/** The platform looks of a scene's lifts: every part, solid or not. */
export function liftLooks(world: World<never>, made: SceneMechanisms): LiftLook[] {
  return made.lifts.flatMap((entity) => {
    const lift = world.get(entity, LiftComponent);
    if (lift === undefined) return [];
    const parts = lift.parts.map(({ min, max }) => ({
      size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
      centre: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
    }));
    return [{ entity, parts }];
  });
}

const NO_TURN = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

/** The pose a lift's platform object takes: its origin at the lift's height. */
export function readLiftPlatform(view: SimView, entity: EntityId): Transform | undefined {
  const lift = view.get(entity, LiftComponent);
  if (lift === undefined) return undefined;
  return { position: liftPosition(lift), rotation: NO_TURN };
}

/** One door as the readout reports it. */
export interface DoorReading {
  readonly status: DoorStatus;
  /** 0 closed … 1 open, to 2 decimals. */
  readonly openness: number;
}

/** One lift as the readout reports it. */
export interface LiftReading {
  /** The stop it rests at, or null between stops. */
  readonly stop: string | null;
  /** The stop it is at or heading for. */
  readonly target: string;
  /** Its platform's origin above the spawn point, metres, to 2 decimals. */
  readonly height: number;
}

/** What the doors, switches, lifts and ropes are doing, by spawn id. */
export interface MechanismReadout {
  readonly doors: Readonly<Record<string, DoorReading>>;
  readonly switches: Readonly<Record<string, number>>;
  readonly lifts: Readonly<Record<string, LiftReading>>;
  /** Each rope or chain: holding what hangs from it, or gone (cut, burnt, snapped; mw-e03.13). */
  readonly ropes: Readonly<Record<string, 'holding' | 'gone'>>;
}

/** Reads a scene's doors, switches and ropes. */
export class MechanismWatch {
  /** The ropes' spawn ids, taken while they exist: a rope that goes takes its name with it. */
  private readonly ropeNames: readonly (readonly [EntityId, string])[];

  constructor(
    private readonly world: World<never>,
    private readonly made: SceneMechanisms,
  ) {
    this.ropeNames = made.ropes.map(
      (entity) => [entity, world.get(entity, SceneSpawnComponent)?.id ?? String(entity)] as const,
    );
  }

  /** The readout now; entities that are gone (a door burnt away) are left out. */
  readout(): MechanismReadout {
    const { world } = this;
    const name = (entity: EntityId) => world.get(entity, SceneSpawnComponent)?.id ?? String(entity);
    const doors: Record<string, DoorReading> = {};
    for (const entity of this.made.doors) {
      const door = world.get(entity, DoorComponent);
      const status = doorStatus(world, entity);
      if (door === undefined || status === undefined) continue;
      doors[name(entity)] = { status, openness: Math.round(door.openness * 100) / 100 };
    }
    const switches: Record<string, number> = {};
    for (const entity of this.made.switches) {
      const own = world.get(entity, SwitchComponent);
      if (own !== undefined) switches[name(entity)] = own.position;
    }
    const lifts: Record<string, LiftReading> = {};
    for (const entity of this.made.lifts) {
      const lift = world.get(entity, LiftComponent);
      if (lift === undefined) continue;
      lifts[name(entity)] = {
        stop: liftStopAt(lift)?.id ?? null,
        target: liftTarget(lift).id,
        height: Math.round(lift.height * 100) / 100,
      };
    }
    const ropes: Record<string, 'holding' | 'gone'> = {};
    for (const [entity, id] of this.ropeNames) {
      const released = world.get(entity, SupportComponent)?.released === true;
      ropes[id] = world.isAlive(entity) && !released ? 'holding' : 'gone';
    }
    return { doors, switches, lifts, ropes };
  }

  /** Whether a door is broken (its leaf is no longer drawn). */
  broken(entity: EntityId): boolean {
    return this.world.get(entity, DoorComponent)?.broken === true;
  }
}
