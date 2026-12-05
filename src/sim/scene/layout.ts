// Scene layout (mw-e00.21): turns a scene (kit pieces placed on a grid, plus spawns) into world-space
// parts. Both the sim (static colliders, piece entities) and the renderer (greybox meshes) build from
// the same parts, so what you see is what collides. Pieces only turn in quarter turns, so every part
// stays axis-aligned and the maths is exact: rotations use a table of 0/±1 (no trigonometry), and a
// wedge's rise direction just turns with it.
//
// Coordinates: metres, +y up; yaw turns counter-clockwise seen from above (a right-handed rotation
// about +y, the same as Three.js `rotation.y`), so yaw 90 turns local +z into world +x.

import type { KitPurpose, KitShape, RouteKind, SceneYaw } from '@content/index';
import type { PatrolRoute, PatrolRoutine, PatrolWaypoint } from '../ai/routes';
import type { RampRise } from '../character/greybox';
import type { Condition } from '../facts/conditions';
import type { CreatureLeash } from '../creatures/components';
import type { InteractableSpec } from '../interaction/affordance';
import type { LightEnvironment } from '../light/field';
import type { BeamKind, OpticKind, ReceiverMode } from '../light/beams';
import type { LightSourceVariant } from '../light/sources';
import type { BarFace, DoorHinge, DoorSwing, SwitchKind } from '../mechanisms/components';
import type {
  ImpactDamageType,
  ImpactElement,
  ImpactSwitchMode,
  ImpactSwitchVariant,
} from '../mechanisms/impacts';
import type { PlateMode } from '../mechanisms/plates';
import type { StaticColliderDesc } from '../physics/static-colliders';
import type { WorldPropertyValues } from '../properties/spec';
import type { Vec3 } from '../stimulus/shapes';

/** A unit quaternion. */
export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** Three numbers: x, y, z. */
export type Triple = readonly [number, number, number];

/** One shape of a kit piece, relative to the piece's origin (see src/content/types/kit.ts). */
export interface KitPartSpec {
  readonly shape: KitShape;
  readonly size: Triple;
  readonly offset: Triple;
  readonly collider: boolean;
}

/** A kit piece as the layout needs it; `GameEntry<'kit'>` satisfies it. */
export interface KitPieceSpec {
  readonly id: string;
  readonly purpose: KitPurpose;
  readonly parts: readonly KitPartSpec[];
}

/** A horizontal side of a part: the face whose outward normal points along that axis. */
export type LedgeSide = '+x' | '-x' | '+z' | '-z';

/**
 * Switches ledges of a placed piece off (`ledge: false`) or forces them on (`ledge: true`), for one
 * part and side or for all of them (mw-e03.22). Sides are the piece's own (before yaw).
 */
export interface LedgeOverrideSpec {
  readonly side?: LedgeSide | undefined;
  /** Index of the part in the kit piece. */
  readonly part?: number | undefined;
  readonly ledge: boolean;
}

/**
 * World properties a placement gives its piece over the level material (mw-e03.22): the data-file
 * form, whose material is a reference.
 */
export type ScenePropertiesSpec = {
  readonly [K in Exclude<keyof WorldPropertyValues, 'material'>]?:
    WorldPropertyValues[K] | undefined;
} & { readonly material?: { readonly id: string } | undefined };

/** A breakable placement or spawn as written in data (mw-e03.11): its profile and instance data. */
export interface SceneBreakableSpec {
  readonly profile: { readonly id: string };
  /** Props it spills when it breaks. */
  readonly contents?: readonly { readonly id: string }[] | undefined;
  /** Passage it reveals when it breaks. */
  readonly reveals?: string | undefined;
}

/** A breakable as laid out: plain ids. */
export interface SceneBreakable {
  readonly profile: string;
  readonly contents: readonly string[];
  readonly reveals?: string;
}

/** A door spawn as written in data (mw-e03.18): its profile, lock and how it starts. */
export interface SceneDoorSpec {
  readonly profile: { readonly id: string };
  readonly lock?: { readonly id: string } | undefined;
  readonly locked?: boolean | undefined;
  readonly state?: 'closed' | 'open' | 'jammed' | undefined;
  readonly hinge?: DoorHinge | undefined;
  readonly swing?: DoorSwing | undefined;
  readonly interlock?: SceneDoorInterlock | undefined;
  readonly bar?: SceneDoorBar | undefined;
}

/** A bar across a door (mw-e42.3): the face it is on, and the fact set when it goes. */
export interface SceneDoorBar {
  readonly face: BarFace;
  readonly fact?: string | undefined;
}

/** A door held shut while a liquid volume stands outside a depth window (mw-e25.14). */
export interface SceneDoorInterlock {
  readonly volume: string;
  readonly minDepth?: number | undefined;
  readonly maxDepth?: number | undefined;
}

/** A door as laid out: plain ids. */
export interface SceneDoor {
  readonly profile: string;
  readonly lock?: string;
  readonly locked?: boolean;
  readonly state?: 'closed' | 'open' | 'jammed';
  readonly hinge?: DoorHinge;
  readonly swing?: DoorSwing;
  readonly interlock?: SceneDoorInterlock;
  readonly bar?: { readonly face: BarFace; readonly fact?: string };
}

/** A switch spawn (mw-e03.18). */
export interface SceneSwitchSpec {
  readonly kind: SwitchKind;
  readonly positions?: number | undefined;
  readonly initial?: number | undefined;
}

/** A lift spawn as written in data (mw-e42.6): the kit piece it carries, its stops and its speed. */
export interface SceneLiftSpec {
  readonly piece: { readonly id: string };
  readonly speed: number;
  readonly departAfter?: number | undefined;
  readonly stops: readonly {
    readonly id: string;
    readonly height: number;
    readonly openWhen?: string | undefined;
  }[];
  readonly start?: string | undefined;
  /** Where its control is on the piece, metres from the piece's origin (before yaw). */
  readonly control?: Triple | undefined;
}

/** A lift as laid out: its platform's boxes in metres about the spawn, turned with it. */
export interface SceneLift {
  readonly piece: string;
  readonly parts: readonly { readonly min: Vec3; readonly max: Vec3; readonly solid: boolean }[];
  readonly speed: number;
  readonly delay: number;
  readonly stops: readonly {
    readonly id: string;
    readonly height: number;
    readonly fact?: string;
  }[];
  readonly start?: string;
  readonly control?: Vec3;
}

/** A pressure plate spawn (mw-e03.19): the window, timing and footprint it is made with. */
export interface ScenePlateSpec {
  readonly minWeight: number;
  readonly maxWeight?: number | undefined;
  readonly hysteresis?: number | undefined;
  readonly mode?: PlateMode | undefined;
  readonly armSeconds?: number | undefined;
  readonly width?: number | undefined;
  readonly depth?: number | undefined;
  readonly hidden?: boolean | undefined;
}

/** Push rules of a movable prop (mw-e15.4; `push.config`). */
export interface ScenePushSpec {
  readonly axis?: readonly [number, number] | undefined;
  readonly grid?: number | undefined;
  readonly rotateStep?: number | undefined;
}

/** A volume of liquid (mw-e15.4; `liquid.volume`): size in metres, what it holds and its drain. */
export interface SceneLiquidSpec {
  readonly size: Triple;
  readonly liquid: { readonly id: string };
  readonly depth: number;
  readonly drain?: { readonly rate: number; readonly open: boolean } | undefined;
  readonly fill?: { readonly rate: number; readonly open: boolean } | undefined;
}

/** A beam emitter spawn (mw-e03.17). */
export interface SceneBeamEmitterSpec {
  readonly kind: BeamKind;
  readonly direction: Triple;
  readonly intensity?: number | undefined;
  readonly colour?: Triple | undefined;
  readonly range?: number | undefined;
  readonly maxBounces?: number | undefined;
  readonly active?: boolean | undefined;
}

/** A mirror, lens or pane spawn (mw-e03.17). */
export interface SceneOpticSpec {
  readonly kind: OpticKind;
  readonly normal: Triple;
  readonly radius?: number | undefined;
  readonly focus?: number | undefined;
  readonly tint?: Triple | undefined;
}

/** A light receiver spawn (mw-e03.17). */
export interface SceneLightReceiverSpec {
  readonly threshold?: number | undefined;
  readonly dwellSeconds?: number | undefined;
  readonly filter?: Triple | undefined;
  readonly mode?: ReceiverMode | undefined;
  readonly radius?: number | undefined;
}

/** A light source spawn (mw-e03.16): its prefab and the designer flags. */
export interface SceneLightSourceSpec {
  readonly variant: LightSourceVariant;
  readonly unlit?: boolean | undefined;
  readonly infiniteFuel?: boolean | undefined;
  /** Colour of its rendered light, [r, g, b] 0-1; renderer only (mw-ju8.43). */
  readonly tint?: readonly [number, number, number] | undefined;
}

/** An impact switch spawn (mw-e03.20): its prefab and what it overrides. */
export interface SceneImpactSwitchSpec {
  readonly variant: ImpactSwitchVariant;
  readonly minEnergy?: number | undefined;
  readonly damageTypes?: readonly ImpactDamageType[] | undefined;
  readonly elements?: readonly ImpactElement[] | undefined;
  readonly radius?: number | undefined;
  readonly mode?: ImpactSwitchMode | undefined;
  readonly holdSeconds?: number | undefined;
  readonly loudness?: number | null | undefined;
}

/** Shares of each kind of hit a support ignores, 0 … 1 (mw-e03.13). */
export interface SceneResistancesSpec {
  readonly blunt?: number | undefined;
  readonly slash?: number | undefined;
  readonly pierce?: number | undefined;
  readonly force?: number | undefined;
}

/** What makes a rope a support with hit points and a rating (mw-e03.13). */
export interface SceneSupportSpec {
  readonly rating?: number | undefined;
  readonly resistances?: SceneResistancesSpec | undefined;
  readonly span?: string | undefined;
}

/**
 * A rope spawn (mw-e05.13): a cord from the spawn point straight down `length` metres, or to `to`
 * (grid cells). With `support` it has hit points and a load rating (mw-e03.13).
 */
export interface SceneRopeSpec {
  readonly length?: number | undefined;
  readonly to?: Triple | undefined;
  readonly radius?: number | undefined;
  readonly support?: SceneSupportSpec | undefined;
}

/** A rope as laid out, metres: where it ends and how long it is. */
export interface SceneRope {
  readonly length: number;
  /** Its other anchor; absent: it hangs straight down from the spawn point. */
  readonly to?: Vec3;
  readonly radius?: number;
  readonly support?: {
    readonly rating?: number;
    readonly resistances: Readonly<Partial<Record<'blunt' | 'slash' | 'pierce' | 'force', number>>>;
    readonly span?: string;
  };
}

/** A rope bridge prefab spawn (mw-e03.13): ropes and planks hung level from the spawn to `to`. */
export interface SceneBridgeSpec {
  readonly to: Triple;
  readonly planks: number;
  readonly plank: { readonly id: string };
  readonly rating: number;
  readonly resistances?: SceneResistancesSpec | undefined;
  /** Distance between its two ropes, metres. */
  readonly width: number;
}

/** A container spawn as written in data (mw-e18.3): its loot table, contents and lock. */
export interface SceneContainerSpec {
  /** Room for bodies, kg (mw-e03.23). */
  readonly stash?: { readonly capacityKg: number } | undefined;
  readonly loot?: { readonly id: string } | undefined;
  readonly contents?:
    readonly { readonly item: { readonly id: string }; readonly count: number }[] | undefined;
  readonly lock?: { readonly id: string } | undefined;
  readonly locked?: boolean | undefined;
}

/** A container as laid out: plain ids. */
export interface SceneContainer {
  readonly loot?: string;
  readonly contents: readonly { readonly item: string; readonly count: number }[];
  readonly lock?: string;
  readonly locked?: boolean;
  /** Room for bodies, kg (mw-e03.23). */
  readonly stashKg?: number;
}

/**
 * A hiding spot spawn as written in data (mw-e03.23). The spawn's `yaw` is which way its opening
 * faces; offsets are in metres in the spot's frame (x right of the opening, y up, z out of it).
 */
export interface SceneHidingSpec {
  readonly capacity?: number | undefined;
  readonly concealment?: number | undefined;
  readonly peek?: boolean | undefined;
  readonly enterDb?: number | undefined;
  readonly exitDb?: number | undefined;
  /** Greybox box drawn for it, metres, and its colour (glue; the sim never reads them). */
  readonly size?: Triple | undefined;
  readonly look?: 'wood' | 'hay' | undefined;
  readonly inside?: Triple | undefined;
  readonly eye?: Triple | undefined;
  readonly exits?: readonly Triple[] | undefined;
}

/** A hiding spot as laid out: the same data, only what the file set. */
export type SceneHiding = {
  readonly [K in keyof SceneHidingSpec]?: Exclude<SceneHidingSpec[K], undefined>;
};

/** A signal graph placed in a scene (mw-e03.18): its id and binding renames. */
export interface SceneSignalSpec {
  readonly graph: { readonly id: string };
  readonly bindings?: Readonly<Record<string, string>> | undefined;
  /** Volume node ids of the graph that are checkpoints (autosave triggers, mw-e30.5). */
  readonly checkpoints?: readonly string[] | undefined;
}

/**
 * A placed signal graph as laid out: binding name → spawn id, for names that are not spawn ids, and
 * the graph's volume nodes that are checkpoints.
 */
export interface SceneSignal {
  readonly graph: string;
  readonly bindings: Readonly<Record<string, string>>;
  readonly checkpoints: readonly string[];
}

/** A way into another scene as written in data (mw-e01.11): a box in grid cells and where it leads. */
export interface SceneTransitionSpec {
  readonly id: string;
  readonly min: Triple;
  readonly max: Triple;
  readonly scene: { readonly id: string };
  readonly spawn: string;
  readonly follow: boolean;
  readonly advanceMinutes?: number | undefined;
}

/** A way into another scene as laid out: its volume in metres and where it leads. */
export interface SceneTransition {
  readonly id: string;
  readonly min: Vec3;
  readonly max: Vec3;
  /** The scene it leads to. */
  readonly scene: string;
  /** The spawn of that scene the player arrives at. */
  readonly spawn: string;
  /** Companions flagged to follow travel through it. */
  readonly follow: boolean;
  /** Game minutes the clock advances by as the player crosses it; absent: none. */
  readonly advanceMinutes?: number;
}

/** A tagged box as written in data (mw-ju8.1): a river, a pool. */
export interface SceneRegionSpec {
  readonly id: string;
  readonly min: Triple;
  readonly max: Triple;
  readonly tags: readonly string[];
}

/** A box tagged with an acoustic surface, as authored (mw-e09.4). */
export interface SceneSurfaceSpec {
  readonly id: string;
  readonly min: Triple;
  readonly max: Triple;
  readonly surface: string;
  readonly priority: number;
  /** Render only: a painted floor tileable (content SURFACE_TEXTURES). */
  readonly texture?: string | undefined;
}

/** A surface region as laid out: its corners in metres (read by `surfaceAt`, src/sim/surfaces). */
export interface SceneSurface {
  readonly id: string;
  readonly min: Vec3;
  readonly max: Vec3;
  readonly surface: string;
  readonly priority: number;
  /** Render only: a painted floor tileable, or undefined for the flat greybox colour. */
  readonly texture: string | undefined;
}

/** A paint box as specified (render only; see content scenePaintSchema). */
export interface ScenePaintSpec {
  readonly id: string;
  readonly min: Triple;
  readonly max: Triple;
  readonly texture: string;
}

/** A paint box as laid out: its corners in metres. Render only. */
export interface ScenePaint {
  readonly id: string;
  readonly min: Vec3;
  readonly max: Vec3;
  readonly texture: string;
}

/** A dressing model as specified (render only; see content sceneDressingSchema). */
export interface SceneDressingSpec {
  readonly id: string;
  readonly model: string;
  readonly at: Triple;
  readonly yaw: SceneYaw;
  readonly turn: SceneYaw;
  readonly size: Triple;
  readonly fit: 'box' | 'height';
  readonly fadesNearCamera?: boolean | undefined;
  readonly hides?:
    | {
        readonly min: Triple;
        readonly max: Triple;
        readonly climbables?: boolean | undefined;
        readonly inside?: boolean | undefined;
      }
    | undefined;
}

/** A dressing model as laid out: its base point and hide box in metres. Render only. */
export interface SceneDressing {
  readonly id: string;
  readonly model: string;
  readonly at: Vec3;
  readonly yaw: SceneYaw;
  readonly turn: SceneYaw;
  readonly size: Vec3;
  readonly fit: 'box' | 'height';
  readonly fadesNearCamera: boolean;
  readonly hides:
    | {
        readonly min: Vec3;
        readonly max: Vec3;
        readonly climbables: boolean;
        readonly inside: boolean;
      }
    | undefined;
}

/** A tagged box as laid out: its corners in metres (water: wading and swimming, mw-e02.14). */
export interface SceneRegion {
  readonly id: string;
  readonly min: Vec3;
  readonly max: Vec3;
  readonly tags: readonly string[];
}

export interface ScenePlacementSpec {
  readonly piece: { readonly id: string };
  /** Grid cells. */
  readonly at: Triple;
  readonly yaw: SceneYaw;
  readonly scale: Triple;
  readonly purpose?: KitPurpose | undefined;
  /** World properties of the piece over the level material (e.g. climbable ivy). */
  readonly properties?: ScenePropertiesSpec | undefined;
  /** Ledge overrides, applied in order. */
  readonly ledges?: readonly LedgeOverrideSpec[] | undefined;
  /** Makes the piece breakable (mw-e03.11). */
  readonly breakable?: SceneBreakableSpec | undefined;
  /** Render only (mw-e37.450): the surface finish, one for every face or per sides and top. */
  readonly finish?:
    string | { readonly sides?: string | undefined; readonly top?: string | undefined } | undefined;
}

export interface SceneSpawnSpec {
  readonly id: string;
  /** Grid cells. */
  readonly at: Triple;
  readonly yaw: SceneYaw;
  readonly prop?: { readonly id: string } | undefined;
  readonly tags: readonly string[];
  /** Makes the spawned entity interactable (mw-e02.5). */
  readonly interact?: InteractableSpec | undefined;
  /** Makes the spawned entity a lock-on target with this profile (mw-e02.16). */
  readonly targetable?: { readonly id: string } | undefined;
  /** An item lying here as a world item (mw-e17.7). */
  readonly item?: { readonly id: { readonly id: string }; readonly count: number } | undefined;
  /** Whom the item or container here belongs to (mw-e27.9). */
  readonly owner?: string | undefined;
  /** A creature to spawn here (mw-e12.4). */
  readonly creature?: { readonly id: string } | undefined;
  /** The faction the creature joins instead of its definition's. */
  readonly faction?: { readonly id: string } | undefined;
  /** The creature's patrol route, grid cells. */
  readonly patrol?: readonly Triple[] | undefined;
  /** The routes the creature walks, by route id, each in its window of hours (mw-e11.9). */
  readonly routine?: readonly SceneRoutineSpec[] | undefined;
  /** The creature's leash (mw-e01.17): metres around its post, grid cells (default the spawn). */
  readonly leash?: { readonly radius: number; readonly post?: Triple | undefined } | undefined;
  /** Opts the creature in to returning after a kill (mw-ju8.29). */
  readonly repopulate?: { readonly afterDays: number } | undefined;
  /** The clock phases the spawn's creature and interaction are there for (mw-ju8.14); absent = always. */
  readonly presence?:
    | {
        readonly phases?: readonly string[] | undefined;
        readonly hours?: readonly [number, number] | undefined;
      }
    | undefined;
  /** The spawn exists only while this holds (mw-e27.8). */
  readonly spawnIf?: Condition | undefined;
  /** The spawn is absent while this holds (mw-e27.8). */
  readonly despawnIf?: Condition | undefined;
  /** One variant of a group: the first whose `when` holds is the active one (mw-e27.8). */
  readonly variant?: { readonly group: string; readonly when?: Condition | undefined } | undefined;
  /** Changes may happen while the spawn is on screen (mw-e27.8); default: wait until it is not. */
  readonly swapInView?: boolean | undefined;
  /** What the creature carries and drops where it dies (mw-e01.5). */
  readonly carries?:
    readonly { readonly item: { readonly id: string }; readonly count: number }[] | undefined;
  /** World properties of the spawned entity (mw-e03.37: a torch that burns). */
  readonly properties?: ScenePropertiesSpec | undefined;
  /** The quest needs this world object, so it names a recovery anchor (mw-e17.14). */
  readonly questCritical?: boolean | undefined;
  /** Where the object returns to when lost, grid cells (mw-e17.14). */
  readonly recovery?: Triple | undefined;
  /** Makes the spawned entity breakable (mw-e03.11). */
  readonly breakable?: SceneBreakableSpec | undefined;
  /** Makes the spawned entity a door (mw-e03.18). */
  readonly door?: SceneDoorSpec | undefined;
  /** Makes the spawned entity a switch (mw-e03.18). */
  readonly switch?: SceneSwitchSpec | undefined;
  /** Makes the spawned entity a lift (mw-e42.6). */
  readonly lift?: SceneLiftSpec | undefined;
  /** Makes the spawned entity a pressure plate (mw-e03.19). */
  readonly plate?: ScenePlateSpec | undefined;
  /** Gives a movable prop push rules (mw-e15.4). */
  readonly push?: ScenePushSpec | undefined;
  /** Makes the spawned entity a volume of liquid (mw-e15.4). */
  readonly liquid?: SceneLiquidSpec | undefined;
  /** Makes the spawned entity a light source (mw-e03.16). */
  readonly lightSource?: SceneLightSourceSpec | undefined;
  /** Makes the spawned entity a rest point of this kind (mw-e27.13). */
  readonly restPoint?:
    { readonly kind: { readonly id: string }; readonly fact?: string | undefined } | undefined;
  /** Makes the spawned entity an impact switch (mw-e03.20). */
  readonly impactSwitch?: SceneImpactSwitchSpec | undefined;
  /** Makes the spawned entity a light beam emitter (mw-e03.17). */
  readonly beamEmitter?: SceneBeamEmitterSpec | undefined;
  /** Makes the spawned entity a mirror, lens or pane (mw-e03.17). */
  readonly optic?: SceneOpticSpec | undefined;
  /** Makes the spawned entity a light receiver (mw-e03.17). */
  readonly lightReceiver?: SceneLightReceiverSpec | undefined;
  /** Makes the spawned entity a lootable container (mw-e18.3). */
  readonly container?: SceneContainerSpec | undefined;
  /** Makes the spawned entity a hiding spot (mw-e03.23). */
  readonly hiding?: SceneHidingSpec | undefined;
  /** Makes a movable prop a shoulder-carry of this kind (mw-e03.23). */
  readonly bulky?: string | undefined;
  /** Makes the spawned entity a rope from its position (mw-e05.13, mw-e03.13). */
  readonly rope?: SceneRopeSpec | undefined;
  /** Makes the spawn one end of a rope bridge: its ropes and planks (mw-e03.13). */
  readonly bridge?: SceneBridgeSpec | undefined;
  /** Spawn id of the rope this spawned prop hangs from (mw-e05.13). */
  readonly suspendedFrom?: string | undefined;
}

/** A named point routes walk through, grid cells (mw-e11.9). */
export interface SceneWaypointSpec {
  readonly id: string;
  readonly at: Triple;
  readonly dwellS?: number | undefined;
  readonly look?: number | undefined;
  readonly scanArc?: number | undefined;
  readonly scanS?: number | undefined;
  readonly idle?: string | undefined;
}

/** A patrol route over a scene's waypoints, by id (mw-e11.9). */
export interface SceneRouteSpec {
  readonly id: string;
  readonly kind: RouteKind;
  readonly waypoints: readonly string[];
  readonly links?:
    readonly { readonly from: string; readonly to: string; readonly weight: number }[] | undefined;
}

/** One entry of a spawn's routine (mw-e11.9). */
export interface SceneRoutineSpec {
  readonly route: string;
  readonly hours?: readonly [number, number] | undefined;
}

/** A box with its own ambient level, in grid cells (mw-e03.37). */
export interface SceneAmbientZoneSpec {
  readonly id: string;
  readonly min: Triple;
  readonly max: Triple;
  readonly level: number;
}

/** A directional light: direction of travel, level, and reach in metres (mw-e03.37). */
export interface SceneDirectionalLightSpec {
  readonly id: string;
  readonly direction: Triple;
  readonly level: number;
  readonly reach: number;
}

/** A scene's static lighting (mw-e03.37). */
export interface SceneLightSpec {
  readonly ambient?: number | undefined;
  readonly ambientZones?: readonly SceneAmbientZoneSpec[] | undefined;
  readonly directional?: readonly SceneDirectionalLightSpec[] | undefined;
}

/** A scene as the layout needs it; `GameEntry<'scene'>` satisfies it. */
export interface SceneSpec {
  readonly id: string;
  /** Metres per grid cell. */
  readonly grid: number;
  readonly placements: readonly ScenePlacementSpec[];
  readonly spawns: readonly SceneSpawnSpec[];
  /** Static lighting for the light field (mw-e03.37); none: dark but for emitters. */
  readonly light?: SceneLightSpec | undefined;
  /** Signal graphs wiring the scene's switches, volumes and doors (mw-e03.18). */
  readonly signals?: readonly SceneSignalSpec[] | undefined;
  /** Named points patrol routes walk through (mw-e11.9). */
  readonly waypoints?: readonly SceneWaypointSpec[] | undefined;
  /** Patrol routes and guard posts over the waypoints (mw-e11.9). */
  readonly routes?: readonly SceneRouteSpec[] | undefined;
  /** Volumes leading to other scenes (mw-e01.11). */
  readonly transitions?: readonly SceneTransitionSpec[] | undefined;
  /** Tagged boxes: rivers and pools (mw-ju8.1). */
  readonly regions?: readonly SceneRegionSpec[] | undefined;
  /** Boxes tagged with a footstep surface (mw-e09.4). */
  readonly surfaces?: readonly SceneSurfaceSpec[] | undefined;
  /** Approved 3D models drawn over the grey box, render only. */
  readonly dressings?: readonly SceneDressingSpec[] | undefined;
  /** Boxes whose grey-box walls are drawn with a tiling texture, render only. */
  readonly paints?: readonly ScenePaintSpec[] | undefined;
}

/** Finds a kit piece by id (undefined when there is none). */
export type KitLookup = (id: string) => KitPieceSpec | undefined;

/** One part of one placed piece, in world space. */
export interface ScenePart {
  /** Index of the placement in the scene. */
  readonly placement: number;
  readonly piece: string;
  /** The placement's purpose, or else the piece's. */
  readonly purpose: KitPurpose;
  readonly shape: KitShape;
  /** Centre of the part, world metres. */
  readonly center: Vec3;
  /** Size along the part's own (unrotated) axes after the placement's scale, metres. */
  readonly size: Vec3;
  readonly yaw: SceneYaw;
  readonly rotation: Quat;
  /** World-space bounds (axis-aligned, exact for every part). */
  readonly min: Vec3;
  readonly max: Vec3;
  /** The static collider for the part, when it is solid. */
  readonly collider: StaticColliderDesc | undefined;
}

/** One placed piece: its origin and rotation, and the bounds of all its parts. */
export interface ScenePiecePlacement {
  readonly placement: number;
  readonly piece: string;
  readonly purpose: KitPurpose;
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly min: Vec3;
  readonly max: Vec3;
  /** The placement's world properties, when it sets any. */
  readonly properties?: ScenePropertiesSpec;
  /** The placement's ledge overrides, when it has any. */
  readonly ledges?: readonly LedgeOverrideSpec[];
  /** The piece's breakable profile and instance data, when it is breakable (mw-e03.11). */
  readonly breakable?: SceneBreakable;
  /** Render only (mw-e37.450): the finish of its sides and its up-facing tops, when it has one. */
  readonly finish?: ScenePieceFinish;
}

/** A placement's surface finish (content SURFACE_FINISHES), split into its sides and its tops. */
export interface ScenePieceFinish {
  readonly sides?: string;
  readonly top?: string;
}

/** The placement's finish as sides and top: a single finish covers both. */
export function pieceFinish(finish: NonNullable<ScenePlacementSpec['finish']>): ScenePieceFinish {
  if (typeof finish === 'string') return Object.freeze({ sides: finish, top: finish });
  return Object.freeze({
    ...(finish.sides !== undefined && { sides: finish.sides }),
    ...(finish.top !== undefined && { top: finish.top }),
  });
}

/** The world conditions that decide whether a spawn exists (mw-e27.8; see ./variants.ts). */
export interface SpawnGate {
  readonly spawnIf?: Condition;
  readonly despawnIf?: Condition;
  readonly variant?: { readonly group: string; readonly when?: Condition };
  /** Changes may happen on screen; default: they wait until the spawn is out of view. */
  readonly swapInView?: boolean;
}

/** One spawn in world space. */
export interface SceneSpawnPlacement {
  readonly id: string;
  readonly position: Vec3;
  readonly yaw: SceneYaw;
  readonly rotation: Quat;
  readonly prop: string | undefined;
  readonly tags: readonly string[];
  /** Its affordances, when the spawn is interactable (see src/sim/interaction). */
  readonly interact?: InteractableSpec | undefined;
  /** Its lock-on target profile, when it is targetable (see src/sim/targeting). */
  readonly targetable?: string | undefined;
  /** The item lying here (see src/sim/items), when there is one. */
  readonly item?: { readonly id: string; readonly count: number };
  /** Whom the item or container here belongs to, a faction or NPC id (mw-e27.9). */
  readonly owner?: string;
  /** The creature spawned here (see src/sim/creatures), when there is one. */
  readonly creature?: string;
  /** The faction that creature joins instead of its definition's. */
  readonly faction?: string;
  /** That creature's patrol route, world metres. */
  readonly patrol?: readonly Vec3[];
  /** The routes that creature walks, world metres (mw-e11.9). */
  readonly routine?: readonly PatrolRoutine[];
  /** That creature's leash, world metres (mw-e01.17): the post defaults to the spawn point. */
  readonly leash?: CreatureLeash;
  /** Returns after a kill once `afterDays` world days have passed (mw-ju8.29). */
  readonly repopulate?: { readonly afterDays: number };
  /** The clock phases that spawn's creature and interaction are there for (mw-ju8.14); absent = always. */
  readonly presence?: {
    readonly phases?: readonly string[];
    readonly hours?: readonly [number, number];
  };
  /** Which world conditions decide whether the spawn exists (mw-e27.8); absent = always there. */
  readonly gate?: SpawnGate;
  /** What that creature carries and drops where it dies (mw-e01.5), in order. */
  readonly carries?: readonly { readonly item: string; readonly count: number }[];
  /** Its world properties, when the spawn sets any (mw-e03.37). */
  readonly properties?: ScenePropertiesSpec;
  /** Where it returns to when lost, world metres, when it is quest-critical (mw-e17.14). */
  readonly recovery?: Vec3;
  /** Its breakable profile and instance data, when it is breakable (mw-e03.11). */
  readonly breakable?: SceneBreakable;
  /** Its door data, when it is a door (mw-e03.18). */
  readonly door?: SceneDoor;
  /** Its switch data, when it is a switch (mw-e03.18). */
  readonly switch?: SceneSwitchSpec;
  /** Its lift data, when it is a lift (mw-e42.6). */
  readonly lift?: SceneLift;
  /** Its pressure plate data, when it is a plate (mw-e03.19). */
  readonly plate?: ScenePlateSpec;
  /** Its push rules, when it has any (mw-e15.4). */
  readonly push?: ScenePushSpec;
  /** Its liquid volume, when it is one (mw-e15.4); size in metres, the liquid by id. */
  readonly liquid?: {
    readonly size: Vec3;
    readonly liquid: string;
    readonly depth: number;
    readonly drain?: { readonly rate: number; readonly open: boolean };
    readonly fill?: { readonly rate: number; readonly open: boolean };
  };
  /** Its light source data, when it is one (mw-e03.16). */
  readonly lightSource?: SceneLightSourceSpec;
  /** The kind of rest point it is, when it is one (mw-e27.13). */
  readonly restPoint?: { readonly kind: string; readonly fact?: string };
  /** Its impact switch data, when it is one (mw-e03.20). */
  readonly impactSwitch?: SceneImpactSwitchSpec;
  /** Its beam emitter, optic and receiver data (mw-e03.17). */
  readonly beamEmitter?: SceneBeamEmitterSpec;
  readonly optic?: SceneOpticSpec;
  readonly lightReceiver?: SceneLightReceiverSpec;
  /** Its container data, when it is a container (mw-e18.3). */
  readonly container?: SceneContainer;
  /** Its hiding spot data, when it is one (mw-e03.23). */
  readonly hiding?: SceneHiding;
  /** What kind of shoulder-carry it is, when it is one (mw-e03.23). */
  readonly bulky?: string;
  /** Its rope data, when it is a rope (mw-e05.13, mw-e03.13). */
  readonly rope?: SceneRope;
  /** The rope spawn it hangs from, when it hangs (mw-e05.13). */
  readonly suspendedFrom?: string;
}

export interface SceneLayout {
  readonly id: string;
  readonly pieces: readonly ScenePiecePlacement[];
  readonly parts: readonly ScenePart[];
  readonly spawns: readonly SceneSpawnPlacement[];
  /** The scene's static lighting in metres, for `LightField.setEnvironment` (mw-e03.37). */
  readonly light: LightEnvironment;
  /** Its placed signal graphs, in scene order (mw-e03.18). */
  readonly signals: readonly SceneSignal[];
  /** Its ways into other scenes, in scene order, in metres (mw-e01.11). */
  readonly transitions: readonly SceneTransition[];
  /** Its tagged boxes (water), in scene order, in metres. */
  readonly regions: readonly SceneRegion[];
  /** Its footstep surface boxes, in scene order, in metres (mw-e09.4). */
  readonly surfaces: readonly SceneSurface[];
  /** Dressing models over the grey box (render only). */
  readonly dressings: readonly SceneDressing[];
  /** Paint boxes for grey-box walls (render only). */
  readonly paints: readonly ScenePaint[];
}

/** Thrown when a scene names a kit piece the lookup does not have. */
export class SceneLayoutError extends Error {
  override readonly name = 'SceneLayoutError';
}

/** cos/sin of each yaw, exact. */
const TURNS: Record<SceneYaw, { readonly cos: number; readonly sin: number }> = {
  0: { cos: 1, sin: 0 },
  90: { cos: 0, sin: 1 },
  180: { cos: -1, sin: 0 },
  270: { cos: 0, sin: -1 },
};

const RISES: Record<SceneYaw, RampRise> = { 0: '+z', 90: '+x', 180: '-z', 270: '-x' };

const HALF = Math.SQRT1_2;
const ROTATIONS: Record<SceneYaw, Quat> = {
  0: Object.freeze({ x: 0, y: 0, z: 0, w: 1 }),
  90: Object.freeze({ x: 0, y: HALF, z: 0, w: HALF }),
  180: Object.freeze({ x: 0, y: 1, z: 0, w: 0 }),
  270: Object.freeze({ x: 0, y: -HALF, z: 0, w: HALF }),
};

/** The rotation of a yaw, as a unit quaternion. */
export function yawRotation(yaw: SceneYaw): Quat {
  return ROTATIONS[yaw];
}

const vec = (x: number, y: number, z: number): Vec3 => Object.freeze({ x, y, z });

/** Turns `v` by `yaw` about +y. */
export function rotateYaw(v: Vec3, yaw: SceneYaw): Vec3 {
  const { cos, sin } = TURNS[yaw];
  // `+ 0` turns the -0 a zero coefficient can produce into 0, so equal layouts compare equal.
  return vec(v.x * cos + v.z * sin + 0, v.y, -v.x * sin + v.z * cos + 0);
}

function minOf(a: Vec3, b: Vec3): Vec3 {
  return vec(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z));
}

function maxOf(a: Vec3, b: Vec3): Vec3 {
  return vec(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z));
}

function gridToWorld(at: Triple, grid: number): Vec3 {
  return vec(at[0] * grid, at[1] * grid, at[2] * grid);
}

/** The shares a spec sets, without the absent ones. */
function definedShares(
  spec: SceneResistancesSpec | undefined,
): Partial<Record<'blunt' | 'slash' | 'pierce' | 'force', number>> {
  const shares: Partial<Record<'blunt' | 'slash' | 'pierce' | 'force', number>> = {};
  for (const kind of ['blunt', 'slash', 'pierce', 'force'] as const) {
    const share = spec?.[kind];
    if (share !== undefined) shares[kind] = share;
  }
  return shares;
}

const known = <T>(value: T | undefined): T => value as T;

/** A rope spawn as laid out (see `SceneRope`). */
function ropeOf(spawn: SceneSpawnSpec, grid: number): SceneRope {
  const rope = known(spawn.rope);
  const from = gridToWorld(spawn.at, grid);
  const to = rope.to === undefined ? undefined : gridToWorld(rope.to, grid);
  const length =
    to === undefined
      ? known(rope.length)
      : Math.sqrt((to.x - from.x) ** 2 + (to.y - from.y) ** 2 + (to.z - from.z) ** 2);
  const { support } = rope;
  return Object.freeze({
    length,
    ...(to !== undefined && { to }),
    ...(rope.radius !== undefined && { radius: rope.radius }),
    ...(support !== undefined && {
      support: Object.freeze({
        ...(support.rating !== undefined && { rating: support.rating }),
        resistances: Object.freeze(definedShares(support.resistances)),
        ...(support.span !== undefined && { span: support.span }),
      }),
    }),
  });
}

/**
 * How far a bridge's ropes run below the planks' undersides, metres: past a rope's collider (0.05 m
 * either way), so a plank let go is never inside it.
 */
const BRIDGE_ROPE_DROP = 0.06;

/** Rope bridges are prefabs: the spawn stays, joined by two support ropes and the planks they hold. */
function expandBridge(spawn: SceneSpawnSpec, grid: number): readonly SceneSpawnSpec[] {
  const { bridge } = spawn;
  if (bridge === undefined) return [spawn];
  const [x0, y0, z0] = spawn.at;
  const [x1, , z1] = bridge.to;
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const run = alongX ? x1 - x0 : z1 - z0;
  const span = spawn.id;
  const ropeIds = [`${span}-rope-1`, `${span}-rope-2`] as const;
  const out: SceneSpawnSpec[] = [spawn];
  ropeIds.forEach((id, i) => {
    // Each rope sits half the width (metres, here in cells) either side of the centre line.
    const side = ((i === 0 ? -1 : 1) * bridge.width) / (2 * grid);
    const offset = (cells: number) => cells + side;
    const y = y0 - BRIDGE_ROPE_DROP / grid;
    out.push({
      id,
      at: alongX ? [x0, y, offset(z0)] : [offset(x0), y, z0],
      yaw: 0,
      tags: ['rope', 'bridge'],
      properties: { material: { id: 'rope' } },
      rope: {
        to: alongX ? [x1, y, offset(z0)] : [offset(x0), y, z1],
        support: { rating: bridge.rating, resistances: bridge.resistances, span },
      },
    });
  });
  for (let i = 0; i < bridge.planks; i++) {
    const along = (run * (i + 0.5)) / bridge.planks;
    out.push({
      id: `${span}-plank-${String(i + 1)}`,
      at: alongX ? [x0 + along, y0, z0] : [x0, y0, z0 + along],
      yaw: alongX ? 90 : 0,
      prop: bridge.plank,
      tags: ['bridge-plank'],
      suspendedFrom: ropeIds[0],
    });
  }
  return out;
}

function layoutPart(
  part: KitPartSpec,
  placement: ScenePlacementSpec,
  index: number,
  origin: Vec3,
  purpose: KitPurpose,
): ScenePart {
  const { scale, yaw } = placement;
  const size = vec(part.size[0] * scale[0], part.size[1] * scale[1], part.size[2] * scale[2]);
  const offset = rotateYaw(
    vec(part.offset[0] * scale[0], part.offset[1] * scale[1], part.offset[2] * scale[2]),
    yaw,
  );
  const center = vec(origin.x + offset.x, origin.y + offset.y, origin.z + offset.z);
  const turned = rotateYaw(size, yaw);
  const half = vec(Math.abs(turned.x) / 2, turned.y / 2, Math.abs(turned.z) / 2);
  const min = vec(center.x - half.x, center.y - half.y, center.z - half.z);
  const max = vec(center.x + half.x, center.y + half.y, center.z + half.z);
  const collider: StaticColliderDesc | undefined = !part.collider
    ? undefined
    : part.shape === 'wedge'
      ? Object.freeze({ kind: 'ramp', min, max, rises: RISES[yaw] })
      : Object.freeze({ kind: 'box', min, max });
  return Object.freeze({
    placement: index,
    piece: placement.piece.id,
    purpose,
    shape: part.shape,
    center,
    size,
    yaw,
    rotation: ROTATIONS[yaw],
    min,
    max,
    collider,
  });
}

/** A breakable's data-file form as plain ids. */
function breakableOf(spec: SceneBreakableSpec): SceneBreakable {
  return Object.freeze({
    profile: spec.profile.id,
    contents: Object.freeze((spec.contents ?? []).map((prop) => prop.id)),
    ...(spec.reveals !== undefined && { reveals: spec.reveals }),
  });
}

/** A door's data-file form as plain ids. */
function doorOf(spec: SceneDoorSpec): SceneDoor {
  return Object.freeze({
    profile: spec.profile.id,
    ...(spec.lock !== undefined && { lock: spec.lock.id }),
    ...(spec.locked !== undefined && { locked: spec.locked }),
    ...(spec.state !== undefined && { state: spec.state }),
    ...(spec.hinge !== undefined && { hinge: spec.hinge }),
    ...(spec.swing !== undefined && { swing: spec.swing }),
    ...(spec.interlock !== undefined && { interlock: Object.freeze({ ...spec.interlock }) }),
    ...(spec.bar !== undefined && {
      bar: Object.freeze({
        face: spec.bar.face,
        ...(spec.bar.fact !== undefined && { fact: spec.bar.fact }),
      }),
    }),
  });
}

/**
 * A lift's platform from its kit piece: every part a box about the spawn, turned by the spawn's yaw.
 * @throws SceneLayoutError for an unknown piece, or one with a wedge (a platform is boxes).
 */
function liftOf(spec: SceneLiftSpec, yaw: SceneYaw, kit: KitLookup, where: string): SceneLift {
  const piece = kit(spec.piece.id);
  if (piece === undefined) {
    throw new SceneLayoutError(`${where} uses unknown kit piece "${spec.piece.id}"`);
  }
  const parts = piece.parts.map((part) => {
    if (part.shape !== 'box') {
      throw new SceneLayoutError(`${where} carries kit piece "${piece.id}", which has a wedge`);
    }
    const centre = rotateYaw(vec(...part.offset), yaw);
    const turned = rotateYaw(vec(...part.size), yaw);
    const half = vec(Math.abs(turned.x) / 2, turned.y / 2, Math.abs(turned.z) / 2);
    return Object.freeze({
      min: vec(centre.x - half.x, centre.y - half.y, centre.z - half.z),
      max: vec(centre.x + half.x, centre.y + half.y, centre.z + half.z),
      solid: part.collider,
    });
  });
  return Object.freeze({
    piece: piece.id,
    parts: Object.freeze(parts),
    speed: spec.speed,
    delay: spec.departAfter ?? 0,
    stops: Object.freeze(
      spec.stops.map(({ id, height, openWhen }) =>
        Object.freeze({ id, height, ...(openWhen !== undefined && { fact: openWhen }) }),
      ),
    ),
    ...(spec.start !== undefined && { start: spec.start }),
    ...(spec.control !== undefined && { control: rotateYaw(vec(...spec.control), yaw) }),
  });
}

/** A switch's data without absent fields. */
function switchOf(spec: SceneSwitchSpec): SceneSwitchSpec {
  return Object.freeze({
    kind: spec.kind,
    ...(spec.positions !== undefined && { positions: spec.positions }),
    ...(spec.initial !== undefined && { initial: spec.initial }),
  });
}

/** A frozen copy of `spec` (zod leaves absent fields out), its vectors and colours copied too. */
function definedOf<T extends object>(spec: T): T {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(spec)) {
    copy[key] = Array.isArray(value) ? Object.freeze([...(value as unknown[])]) : value;
  }
  return Object.freeze(copy) as T;
}

/** A plate's data without absent fields. */
function plateOf(spec: ScenePlateSpec): ScenePlateSpec {
  return Object.freeze({
    minWeight: spec.minWeight,
    ...(spec.maxWeight !== undefined && { maxWeight: spec.maxWeight }),
    ...(spec.hysteresis !== undefined && { hysteresis: spec.hysteresis }),
    ...(spec.mode !== undefined && { mode: spec.mode }),
    ...(spec.armSeconds !== undefined && { armSeconds: spec.armSeconds }),
    ...(spec.width !== undefined && { width: spec.width }),
    ...(spec.depth !== undefined && { depth: spec.depth }),
    ...(spec.hidden !== undefined && { hidden: spec.hidden }),
  });
}

/** A prop's push rules without absent fields. */
function pushOf(spec: ScenePushSpec): ScenePushSpec {
  return Object.freeze({
    ...(spec.axis !== undefined && { axis: Object.freeze([spec.axis[0], spec.axis[1]] as const) }),
    ...(spec.grid !== undefined && { grid: spec.grid }),
    ...(spec.rotateStep !== undefined && { rotateStep: spec.rotateStep }),
  });
}

/** A liquid volume's data: its size (metres already) and its liquid by id. */
function liquidOf(spec: SceneLiquidSpec): NonNullable<SceneSpawnPlacement['liquid']> {
  return Object.freeze({
    size: Object.freeze({ x: spec.size[0], y: spec.size[1], z: spec.size[2] }),
    liquid: spec.liquid.id,
    depth: spec.depth,
    ...(spec.drain !== undefined && {
      drain: Object.freeze({ rate: spec.drain.rate, open: spec.drain.open }),
    }),
    ...(spec.fill !== undefined && {
      fill: Object.freeze({ rate: spec.fill.rate, open: spec.fill.open }),
    }),
  });
}

/** An impact switch's data without absent fields. */
function impactSwitchOf(spec: SceneImpactSwitchSpec): SceneImpactSwitchSpec {
  return Object.freeze({
    variant: spec.variant,
    ...(spec.minEnergy !== undefined && { minEnergy: spec.minEnergy }),
    ...(spec.damageTypes !== undefined && { damageTypes: Object.freeze([...spec.damageTypes]) }),
    ...(spec.elements !== undefined && { elements: Object.freeze([...spec.elements]) }),
    ...(spec.radius !== undefined && { radius: spec.radius }),
    ...(spec.mode !== undefined && { mode: spec.mode }),
    ...(spec.holdSeconds !== undefined && { holdSeconds: spec.holdSeconds }),
    ...(spec.loudness !== undefined && { loudness: spec.loudness }),
  });
}

/** A container's data-file form as plain ids. */
function containerOf(spec: SceneContainerSpec): SceneContainer {
  return Object.freeze({
    ...(spec.loot !== undefined && { loot: spec.loot.id }),
    contents: Object.freeze(
      (spec.contents ?? []).map(({ item, count }) => Object.freeze({ item: item.id, count })),
    ),
    ...(spec.lock !== undefined && { lock: spec.lock.id }),
    ...(spec.locked !== undefined && { locked: spec.locked }),
    ...(spec.stash !== undefined && { stashKg: spec.stash.capacityKg }),
  });
}

/** A hiding spot's data-file form: only what the file set. */
function hidingOf(spec: SceneHidingSpec): SceneHiding {
  const set = Object.entries(spec).filter(([, value]) => value !== undefined);
  return Object.freeze(Object.fromEntries(set));
}

/**
 * The scene's routes in world metres by id (mw-e11.9): each waypoint resolved from its id, and a
 * random route's links to indices into its waypoints.
 * @throws SceneLayoutError when a route names a waypoint the scene does not have.
 */
function sceneRoutes(scene: SceneSpec): Map<string, PatrolRoute> {
  const points = new Map<string, PatrolWaypoint>();
  for (const wp of scene.waypoints ?? []) {
    points.set(
      wp.id,
      Object.freeze({
        id: wp.id,
        at: gridToWorld(wp.at, scene.grid),
        ...(wp.dwellS !== undefined && { dwellS: wp.dwellS }),
        ...(wp.look !== undefined && { look: wp.look }),
        ...(wp.scanArc !== undefined && { scanArc: wp.scanArc }),
        ...(wp.scanS !== undefined && { scanS: wp.scanS }),
        ...(wp.idle !== undefined && { idle: wp.idle }),
      }),
    );
  }
  const routes = new Map<string, PatrolRoute>();
  for (const route of scene.routes ?? []) {
    const waypoints = route.waypoints.map((id) => {
      const wp = points.get(id);
      if (wp === undefined) {
        throw new SceneLayoutError(
          `scene "${scene.id}" route "${route.id}" names unknown waypoint "${id}"`,
        );
      }
      return wp;
    });
    const index = (id: string) => {
      const i = route.waypoints.indexOf(id);
      if (i < 0) {
        throw new SceneLayoutError(
          `scene "${scene.id}" route "${route.id}" links waypoint "${id}", which it does not list`,
        );
      }
      return i;
    };
    routes.set(
      route.id,
      Object.freeze({
        id: route.id,
        kind: route.kind,
        waypoints: Object.freeze(waypoints),
        ...(route.links !== undefined && {
          links: Object.freeze(
            route.links.map((link) =>
              Object.freeze({ from: index(link.from), to: index(link.to), weight: link.weight }),
            ),
          ),
        }),
      }),
    );
  }
  return routes;
}

/** The conditions that gate a spawn, when it has any (mw-e27.8), as a spread for the placement. */
function gateOf(spawn: SceneSpawnSpec): { readonly gate: SpawnGate } | undefined {
  const { spawnIf, despawnIf, variant, swapInView } = spawn;
  if (spawnIf === undefined && despawnIf === undefined && variant === undefined) return undefined;
  const gate: SpawnGate = Object.freeze({
    ...(spawnIf !== undefined && { spawnIf }),
    ...(despawnIf !== undefined && { despawnIf }),
    ...(variant !== undefined && {
      variant: Object.freeze({
        group: variant.group,
        ...(variant.when !== undefined && { when: variant.when }),
      }),
    }),
    ...(swapInView === true && { swapInView }),
  });
  return { gate };
}

/** A spawn's routine with its routes resolved (mw-e11.9). */
function routineOf(
  scene: SceneSpec,
  routes: ReadonlyMap<string, PatrolRoute>,
  spawn: SceneSpawnSpec,
  entries: readonly SceneRoutineSpec[],
): readonly PatrolRoutine[] {
  return Object.freeze(
    entries.map(({ route: id, hours }) => {
      const route = routes.get(id);
      if (route === undefined) {
        throw new SceneLayoutError(
          `scene "${scene.id}" spawn "${spawn.id}" names unknown route "${id}"`,
        );
      }
      return Object.freeze({
        route,
        ...(hours !== undefined && { hours: Object.freeze([hours[0], hours[1]] as const) }),
      });
    }),
  );
}

/**
 * Lays out every placement and spawn of `scene` in world space, in scene order.
 * @throws SceneLayoutError when a placement names a piece `kit` does not have, or a route or
 * routine names a waypoint or route the scene does not have.
 */
export function layoutScene(scene: SceneSpec, kit: KitLookup): SceneLayout {
  const pieces: ScenePiecePlacement[] = [];
  const parts: ScenePart[] = [];
  scene.placements.forEach((placement, index) => {
    const piece = kit(placement.piece.id);
    if (piece === undefined) {
      throw new SceneLayoutError(
        `scene "${scene.id}" placement ${String(index)} uses unknown kit piece "${placement.piece.id}"`,
      );
    }
    if (piece.parts.length === 0) {
      throw new SceneLayoutError(`kit piece "${piece.id}" has no parts`);
    }
    const origin = gridToWorld(placement.at, scene.grid);
    const purpose = placement.purpose ?? piece.purpose;
    const own = piece.parts.map((part) => layoutPart(part, placement, index, origin, purpose));
    parts.push(...own);
    pieces.push(
      Object.freeze({
        placement: index,
        piece: piece.id,
        purpose,
        position: origin,
        rotation: ROTATIONS[placement.yaw],
        min: own.map((p) => p.min).reduce(minOf),
        max: own.map((p) => p.max).reduce(maxOf),
        ...(placement.properties !== undefined && { properties: placement.properties }),
        ...(placement.ledges !== undefined && { ledges: placement.ledges }),
        ...(placement.breakable !== undefined && { breakable: breakableOf(placement.breakable) }),
        ...(placement.finish !== undefined && { finish: pieceFinish(placement.finish) }),
      }),
    );
  });
  const routes = sceneRoutes(scene);
  const spawns = scene.spawns
    .flatMap((spawn) => expandBridge(spawn, scene.grid))
    .map((spawn) =>
      Object.freeze({
        id: spawn.id,
        position: gridToWorld(spawn.at, scene.grid),
        yaw: spawn.yaw,
        rotation: ROTATIONS[spawn.yaw],
        prop: spawn.prop?.id,
        tags: Object.freeze([...spawn.tags]),
        interact: spawn.interact,
        targetable: spawn.targetable?.id,
        ...(spawn.item !== undefined && {
          item: Object.freeze({ id: spawn.item.id.id, count: spawn.item.count }),
        }),
        ...(spawn.owner !== undefined && { owner: spawn.owner }),
        ...(spawn.creature !== undefined && { creature: spawn.creature.id }),
        ...(spawn.faction !== undefined && { faction: spawn.faction.id }),
        ...(spawn.patrol !== undefined && {
          patrol: Object.freeze(spawn.patrol.map((at) => gridToWorld(at, scene.grid))),
        }),
        ...(spawn.routine !== undefined && {
          routine: routineOf(scene, routes, spawn, spawn.routine),
        }),
        ...(spawn.leash !== undefined && {
          leash: Object.freeze({
            radius: spawn.leash.radius,
            post: gridToWorld(spawn.leash.post ?? spawn.at, scene.grid),
          }),
        }),
        ...(spawn.repopulate !== undefined && {
          repopulate: Object.freeze({ afterDays: spawn.repopulate.afterDays }),
        }),
        ...(spawn.presence !== undefined && {
          presence: Object.freeze({
            ...(spawn.presence.phases !== undefined && {
              phases: Object.freeze([...spawn.presence.phases]),
            }),
            ...(spawn.presence.hours !== undefined && {
              hours: Object.freeze([...spawn.presence.hours] as [number, number]),
            }),
          }),
        }),
        ...gateOf(spawn),
        ...(spawn.carries !== undefined && {
          carries: Object.freeze(
            spawn.carries.map(({ item, count }) => Object.freeze({ item: item.id, count })),
          ),
        }),
        ...(spawn.properties !== undefined && { properties: spawn.properties }),
        ...(spawn.recovery !== undefined && { recovery: gridToWorld(spawn.recovery, scene.grid) }),
        ...(spawn.breakable !== undefined && { breakable: breakableOf(spawn.breakable) }),
        ...(spawn.door !== undefined && { door: doorOf(spawn.door) }),
        ...(spawn.switch !== undefined && { switch: switchOf(spawn.switch) }),
        ...(spawn.lift !== undefined && {
          lift: liftOf(spawn.lift, spawn.yaw, kit, `scene "${scene.id}" lift "${spawn.id}"`),
        }),
        ...(spawn.plate !== undefined && { plate: plateOf(spawn.plate) }),
        ...(spawn.push !== undefined && { push: pushOf(spawn.push) }),
        ...(spawn.liquid !== undefined && { liquid: liquidOf(spawn.liquid) }),
        ...(spawn.lightSource !== undefined && {
          lightSource: Object.freeze({ ...spawn.lightSource }),
        }),
        ...(spawn.restPoint !== undefined && {
          restPoint: Object.freeze({
            kind: spawn.restPoint.kind.id,
            ...(spawn.restPoint.fact !== undefined && { fact: spawn.restPoint.fact }),
          }),
        }),
        ...(spawn.impactSwitch !== undefined && {
          impactSwitch: impactSwitchOf(spawn.impactSwitch),
        }),
        ...(spawn.beamEmitter !== undefined && { beamEmitter: definedOf(spawn.beamEmitter) }),
        ...(spawn.optic !== undefined && { optic: definedOf(spawn.optic) }),
        ...(spawn.lightReceiver !== undefined && { lightReceiver: definedOf(spawn.lightReceiver) }),
        ...(spawn.container !== undefined && { container: containerOf(spawn.container) }),
        ...(spawn.hiding !== undefined && { hiding: hidingOf(spawn.hiding) }),
        ...(spawn.bulky !== undefined && { bulky: spawn.bulky }),
        ...(spawn.rope !== undefined && { rope: ropeOf(spawn, scene.grid) }),
        ...(spawn.suspendedFrom !== undefined && { suspendedFrom: spawn.suspendedFrom }),
      }),
    );
  return Object.freeze({
    id: scene.id,
    pieces: Object.freeze(pieces),
    parts: Object.freeze(parts),
    spawns: Object.freeze(spawns),
    light: sceneLight(scene.light, scene.grid),
    signals: Object.freeze(
      (scene.signals ?? []).map((signal) =>
        Object.freeze({
          graph: signal.graph.id,
          bindings: Object.freeze({ ...signal.bindings }),
          checkpoints: Object.freeze([...(signal.checkpoints ?? [])]),
        }),
      ),
    ),
    regions: Object.freeze(
      (scene.regions ?? []).map((r) =>
        Object.freeze({
          id: r.id,
          min: gridToWorld(r.min, scene.grid),
          max: gridToWorld(r.max, scene.grid),
          tags: Object.freeze([...r.tags]),
        }),
      ),
    ),
    surfaces: Object.freeze(
      (scene.surfaces ?? []).map((r) =>
        Object.freeze({
          id: r.id,
          min: gridToWorld(r.min, scene.grid),
          max: gridToWorld(r.max, scene.grid),
          surface: r.surface,
          priority: r.priority,
          texture: r.texture,
        }),
      ),
    ),
    paints: Object.freeze(
      (scene.paints ?? []).map((p) =>
        Object.freeze({
          id: p.id,
          min: gridToWorld(p.min, scene.grid),
          max: gridToWorld(p.max, scene.grid),
          texture: p.texture,
        }),
      ),
    ),
    dressings: Object.freeze(
      (scene.dressings ?? []).map((d) =>
        Object.freeze({
          id: d.id,
          model: d.model,
          at: gridToWorld(d.at, scene.grid),
          yaw: d.yaw,
          turn: d.turn,
          size: vec(d.size[0], d.size[1], d.size[2]),
          fit: d.fit,
          fadesNearCamera: d.fadesNearCamera ?? false,
          hides:
            d.hides === undefined
              ? undefined
              : Object.freeze({
                  min: gridToWorld(d.hides.min, scene.grid),
                  max: gridToWorld(d.hides.max, scene.grid),
                  climbables: d.hides.climbables ?? false,
                  inside: d.hides.inside ?? false,
                }),
        }),
      ),
    ),
    transitions: Object.freeze(
      (scene.transitions ?? []).map((t) =>
        Object.freeze({
          id: t.id,
          min: gridToWorld(t.min, scene.grid),
          max: gridToWorld(t.max, scene.grid),
          scene: t.scene.id,
          spawn: t.spawn,
          follow: t.follow,
          ...(t.advanceMinutes !== undefined && { advanceMinutes: t.advanceMinutes }),
        }),
      ),
    ),
  });
}

/**
 * A scene's light data as the light field takes it (mw-e03.37): zone bounds from grid cells to
 * metres; directions and reach as written. Values are validated by the field.
 */
export function sceneLight(light: SceneLightSpec | undefined, grid: number): LightEnvironment {
  if (light === undefined) return Object.freeze({});
  return Object.freeze({
    ...(light.ambient !== undefined && { ambient: light.ambient }),
    ambientZones: Object.freeze(
      (light.ambientZones ?? []).map((zone) =>
        Object.freeze({
          id: zone.id,
          min: gridToWorld(zone.min, grid),
          max: gridToWorld(zone.max, grid),
          level: zone.level,
        }),
      ),
    ),
    directional: Object.freeze(
      (light.directional ?? []).map((d) =>
        Object.freeze({ id: d.id, direction: vec(...d.direction), level: d.level, reach: d.reach }),
      ),
    ),
  });
}
