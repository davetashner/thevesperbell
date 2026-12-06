// Greybox rendering (mw-e00.21): turns a scene layout (src/sim/scene) into Three.js objects. Kept
// cheap on purpose (AC-6: ≤ 8 ms p95 on the reference machine): all static parts of one purpose are
// merged into a single mesh, so a whole scene is at most one draw call per purpose (five), lit by a
// hemisphere light and one shadow-casting sun fitted to the scene's bounds. Both mirror the sim's
// light environment (mw-e03.37): the fill follows its ambient level, the sun its brightest
// directional light (off when it has none), through the same mapping as the torch lights. Materials are colour-coded
// by purpose and carry a 1 m world-space grid so distances read at a glance. A placement's surface
// finish (mw-e37.450, ./finishes.ts) lays a tileable over its sides and tops in world space through the
// stylized material's triplanar albedo; every textured surface shares one more program.
//
// Breakable pieces (mw-e03.11) are left out of the merged meshes: each is its own mesh (`piece`),
// which the scene loader binds to the piece's entity so it vanishes when the piece breaks. A piece
// whose profile telegraphs a weak spot gets dark crack lines on both faces of its thin side.
//
// Render-only (needs a GPU context), so it is excluded from unit coverage and verified by the
// Playwright scene smoke (e2e/scenes.spec.ts) and the breakables e2e (e2e/breakables.spec.ts).

import type { KitPurpose } from '@content/index';
import type {
  ResolvedLightEnvironment,
  SceneLayout,
  ScenePart,
  ScenePiecePlacement,
  SceneSpawnPlacement,
  Vec3,
} from '@sim/index';
import { renderIntensity } from '../light/index.ts';
import { zoneFill } from '../light/occlusion.ts';
import { SURFACE_COLOURS, surfacePatches } from './surface-patches';
import {
  finishLook,
  partFinishes,
  shippedTextures,
  type PartFinish,
  type TextureResolver,
} from './finishes';
import { hiddenByDressing, paintFor, revealedFrom } from './dressing-hides';
import { loadDressing } from '../props/dressing';
import { loadRigging } from '../props/tern-rigging';
import { loadBrazier, loadChest, loadTorch } from '../props/set-pieces';
import {
  containerModelFor,
  loadBodyDockModel,
  loadFixedDockModel,
  loadShipLantern,
  PROP_MODELS,
  SHIP_LANTERN_TAG,
} from '../props/dock-props';
import {
  CRATE_URL,
  IVY_TILE,
  IVY_URL,
  liquidPaintingFor,
  paintedMaterial,
  PILLAR_TILE,
  PILLAR_URL,
  SURFACE_TEXTURE_PAINTINGS,
  worldUvLiquidPlane,
  worldUvPartGeometry,
} from '../props/surfaces';
import {
  BoxGeometry,
  PlaneGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  PCFShadowMap,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Object3D,
  type Scene,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  StylizedMaterial,
  presetForKeyLight,
  setStylizedAmbientZones,
  useStylizedPreset,
  type StylizedTriplanar,
} from '../materials/index.ts';

/** Greybox colour code by purpose (sRGB). */
export const PURPOSE_COLOURS: Readonly<Record<KitPurpose, number>> = {
  walkable: 0x8c8676,
  blocking: 0x5d6470,
  climbable: 0x4f8f5a,
  interactive: 0x3d7bc4,
  hazard: 0xc4462f,
};

/** A rope (mw-e03.13): hemp, or grey iron when it ignores pierce and slash (a chain). */
const ROPE_COLOUR = 0x9b7b4a;
const CHAIN_COLOUR = 0x6b7078;
/** Thinnest a rope is drawn, metres across, so a 0.05 m cord still reads from the camera. */
const MIN_ROPE_WIDTH = 0.06;
const MARKER_COLOUR = 0xe8c547;
/** Liquid surfaces by liquid material (style bible §2.3: water #3F7FA0 clear, oil #3B2F1E glossy). */
const LIQUID_COLOURS: Readonly<Record<string, number>> = { water: 0x3f7fa0, oil: 0x3b2f1e };
/** Spawn tags whose marker keeps the facing cone: they stand on the ground (mw-ju8.42). */
export const MARKER_CONE_TAGS: readonly string[] = ['arrival', 'player-start'];
/** A sign board, metres (width, height, thickness), and its weathered-wood colour. */
const SIGN_BOARD = [1.1, 0.5, 0.08] as const;
const SIGN_COLOUR = 0xc9a66b;
/** Crack lines on a weak wall (mw-e03.11). */
const CRACK_COLOUR = 0x1a1612;
/** A wall bracket holding a light (a torch spawn). */
const BRACKET_COLOUR = 0x3b3a5a;
/** A rest lamp's iron (mw-e42.4). */
const LAMP_COLOUR = 0x4a4038;
const BACKGROUND = 0x10131c;
/** Direction the sunlight comes from until the scene's light environment says otherwise. */
const DEFAULT_SUN_DIRECTION = new Vector3(0.45, 1, -0.3).normalize();
const SHADOW_MAP_SIZE = 2048;

/** How strongly the 1 m grid shows: a uniform, so a textured surface without it shares the program. */
const GRID_ON = { value: 1 };
const GRID_OFF = { value: 0 };

/**
 * A stylized material with a 1 m world-space grid drawn over it. With `triplanar` (a finish whose
 * tileable resolved, mw-e37.450) it turns on the material's triplanar albedo once the URL is known;
 * until then, and for good when there is none, it is the flat purpose colour.
 */
function gridMaterial(
  colour: number,
  finish?: { readonly triplanar: Promise<StylizedTriplanar | undefined>; readonly grid: boolean },
): StylizedMaterial {
  const gridAmount = finish === undefined || finish.grid ? GRID_ON : GRID_OFF;
  const patch = (shader: WebGLProgramParametersWithUniforms): void => {
    shader.uniforms['vbGridAmount'] = gridAmount;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vGridPos;\nvarying vec3 vGridNormal;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        [
          '#include <project_vertex>',
          'vGridPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          'vGridNormal = normalize(mat3(modelMatrix) * objectNormal);',
        ].join('\n'),
      );
    const gridLines = [
      'if (vbGridAmount > 0.0) {',
      '  vec3 gridN = abs(normalize(vGridNormal));',
      '  vec3 gridW = max(fwidth(vGridPos) * 1.5, vec3(1e-4));',
      '  vec3 gridL = 1.0 - clamp(abs(fract(vGridPos - 0.5) - 0.5) / gridW, 0.0, 1.0);',
      '  float grid = max(max(gridL.x * (1.0 - gridN.x), gridL.y * (1.0 - gridN.y)), gridL.z * (1.0 - gridN.z));',
      '  diffuseColor.rgb *= 1.0 - 0.3 * grid * vbGridAmount;',
      '}',
    ];
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        'uniform float vbGridAmount;\nvarying vec3 vGridPos;\nvarying vec3 vGridNormal;\nvoid main() {',
      )
      .replace('#include <color_fragment>', ['#include <color_fragment>', ...gridLines].join('\n'));
  };
  const material = new StylizedMaterial({
    color: new Color(colour),
    extension: { key: 'greybox-grid', patch },
  });
  void finish?.triplanar.then((triplanar) => {
    if (triplanar !== undefined) material.triplanar = triplanar;
  });
  return material;
}

/**
 * Splits a part's triangles into its tops (facing up, a roof or a floor) and the rest (its sides), so
 * each can wear its own finish. Non-indexed position + normal geometry; either may come back empty.
 */
function splitTops(geometry: BufferGeometry): { top?: BufferGeometry; sides?: BufferGeometry } {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const top: number[][] = [[], []];
  const sides: number[][] = [[], []];
  for (let tri = 0; tri < position.count; tri += 3) {
    let ny = 0;
    for (let v = tri; v < tri + 3; v++) ny += normal.getY(v);
    const into = ny / 3 > 0.7 ? top : sides;
    for (let v = tri; v < tri + 3; v++) {
      into[0]?.push(position.getX(v), position.getY(v), position.getZ(v));
      into[1]?.push(normal.getX(v), normal.getY(v), normal.getZ(v));
    }
  }
  geometry.dispose();
  const build = ([positions = [], normals = []]: number[][]): BufferGeometry | undefined => {
    if (positions.length === 0) return undefined;
    const part = new BufferGeometry();
    part.setAttribute('position', new Float32BufferAttribute(positions, 3));
    part.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    return part;
  };
  const result: { top?: BufferGeometry; sides?: BufferGeometry } = {};
  const t = build(top);
  const s = build(sides);
  if (t !== undefined) result.top = t;
  if (s !== undefined) result.sides = s;
  return result;
}

/** The merged-mesh key of a purpose under a finish: `purpose` alone without one. */
function finishKey(purpose: KitPurpose, finish: PartFinish): string {
  return finish.finish === undefined
    ? purpose
    : `${purpose}:${finish.finish}:${finish.grid ? 'grid' : 'plain'}`;
}

/** A wedge (ramp) of `size` centred on the origin, rising towards +z; flat-shaded. */
function wedgeGeometry(w: number, h: number, l: number): BufferGeometry {
  const [x0, x1, y0, y1, z0, z1] = [-w / 2, w / 2, -h / 2, h / 2, -l / 2, l / 2];
  const a = [x0, y0, z0];
  const b = [x1, y0, z0];
  const c = [x0, y0, z1];
  const d = [x1, y0, z1];
  const e = [x0, y1, z1];
  const f = [x1, y1, z1];
  // Counter-clockwise seen from outside: slope, bottom, back, left, right.
  const triangles = [a, e, f, a, f, b, a, b, d, a, d, c, c, d, f, c, f, e, a, c, e, b, f, d];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(triangles.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** One part's geometry, placed in world space. Non-indexed, position + normal only, so all merge. */
/** The layout parts that wear a painting (mw-va0): what it is, how many metres a tile covers, its colour until it loads. */
const PAINTED = {
  pillar: { url: PILLAR_URL, tile: PILLAR_TILE, fallback: 0x8c8a80 },
  ivy: { url: IVY_URL, tile: IVY_TILE, fallback: 0x2f4a3a },
} as const;
export type PaintedKind = keyof typeof PAINTED;

/** The world properties of a placement that decide a part's painting (the level material, a climb grade). */
export interface PaintedProperties {
  readonly material?: { readonly id: string } | undefined;
  readonly climbable?: string | undefined;
}

/** Which painting a part wears: a kit pillar, or a piece whose material or climb grade is ivy. */
export function paintedKind(
  part: Pick<ScenePart, 'piece'>,
  properties: PaintedProperties | undefined,
): PaintedKind | undefined {
  if (part.piece === 'pillar') return 'pillar';
  if (properties?.material?.id === 'ivy' || properties?.climbable === 'ivy') return 'ivy';
  return undefined;
}

/**
 * True for a placed crate (the kit's 1 m cube, purpose interactive): it is drawn with the crate painting
 * on every face instead of the flat interactive blue, so a stack of cargo reads as cargo. Its collider,
 * purpose and gameplay are unchanged; the painting is the cue that it is a movable-looking block.
 */
export function isPaintedCrate(part: Pick<ScenePart, 'piece' | 'purpose' | 'shape'>): boolean {
  return part.piece === 'crate' && part.purpose === 'interactive' && part.shape !== 'wedge';
}

/** A crate part's box, placed in world space, keeping the per-face UVs the crate painting needs. */
function crateGeometry(part: ScenePart): BufferGeometry {
  const box = new BoxGeometry(part.size.x, part.size.y, part.size.z);
  const geometry = box.toNonIndexed();
  box.dispose();
  geometry.applyMatrix4(partMatrix(part));
  return geometry;
}

const paintedMaterialCache = new Map<PaintedKind, StylizedMaterial>();

/** The shared tiling material of a painted kind. */
function paintedMaterials(kind: PaintedKind): StylizedMaterial {
  let material = paintedMaterialCache.get(kind);
  if (material === undefined) {
    material = paintedMaterial(PAINTED[kind].url, PAINTED[kind].fallback, true);
    paintedMaterialCache.set(kind, material);
  }
  return material;
}

/** The crate's painted face, on all six faces of its box (mw-va0); shared by every crate. */
let crateMaterial: StylizedMaterial | undefined;
function crateFaces(): StylizedMaterial {
  crateMaterial ??= paintedMaterial(CRATE_URL, PURPOSE_COLOURS.interactive, false);
  return crateMaterial;
}

function partGeometry(part: ScenePart): BufferGeometry {
  const { size, center, rotation } = part;
  let geometry: BufferGeometry;
  if (part.shape === 'wedge') {
    geometry = wedgeGeometry(size.x, size.y, size.z);
  } else {
    const box = new BoxGeometry(size.x, size.y, size.z);
    geometry = box.toNonIndexed();
    box.dispose();
    geometry.deleteAttribute('uv');
  }
  geometry.applyMatrix4(
    new Matrix4().compose(
      new Vector3(center.x, center.y, center.z),
      new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
      new Vector3(1, 1, 1),
    ),
  );
  return geometry;
}

/** The part's world matrix: its centre and rotation. */
function partMatrix(part: ScenePart): Matrix4 {
  const { center, rotation } = part;
  return new Matrix4().compose(
    new Vector3(center.x, center.y, center.z),
    new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
    new Vector3(1, 1, 1),
  );
}

/**
 * Crack lines on both faces of a box part's thin side, in world space: a jagged line of thin dark
 * slabs from low on one side to high on the other, with a branch.
 */
function crackGeometry(part: ScenePart): BufferGeometry {
  const { x, y, z } = part.size;
  const alongX = z <= x; // the thin side faces ±z (a wall) or ±x
  const width = alongX ? x : z;
  const depth = (alongX ? z : x) / 2 + 0.004;
  const points: [number, number][] = [
    [-0.35, -0.4],
    [-0.15, -0.15],
    [-0.22, 0.05],
    [0.05, 0.2],
    [0.02, 0.38],
    [0.3, 0.45],
  ];
  const branch: [number, number][] = [
    [-0.22, 0.05],
    [-0.38, 0.22],
  ];
  const slabs: BufferGeometry[] = [];
  for (const line of [points, branch]) {
    line.slice(1).forEach(([u1, v1], i) => {
      const [u0, v0] = line[i] ?? [u1, v1];
      const du = (u1 - u0) * width;
      const dv = (v1 - v0) * y;
      const length = Math.hypot(du, dv);
      for (const side of [-1, 1]) {
        const slab = new BoxGeometry(length, 0.035, 0.01).toNonIndexed();
        slab.deleteAttribute('uv');
        slab.rotateZ(Math.atan2(dv, du));
        slab.translate(((u0 + u1) / 2) * width, ((v0 + v1) / 2) * y, side * depth);
        if (!alongX) slab.rotateY(Math.PI / 2);
        slabs.push(slab);
      }
    });
  }
  const merged = mergeGeometries(slabs);
  for (const slab of slabs) slab.dispose();
  merged.applyMatrix4(partMatrix(part));
  return merged;
}

export interface GreyboxView {
  /** The scene's static geometry: one merged mesh per purpose, added to the scene. */
  staticGeometry(layout: SceneLayout): Object3D;
  /** The object for one spawn (a prop box, or a marker cone pointing the spawn's way). */
  spawn(spawn: SceneSpawnPlacement): Object3D;
  /** A movable prop (mw-e03.39): a `size` box centred on the origin, which follows its body. */
  body(spawn: SceneSpawnPlacement, size: Vec3): Object3D;
  /** A breakable piece (mw-e03.11): its parts in world space, with crack lines when `crack`. */
  piece(piece: ScenePiecePlacement, parts: readonly ScenePart[], crack: boolean): Object3D;
  /**
   * Mirrors the sim's light environment (mw-e03.37): hemisphere fill from its ambient level (and
   * its ambient zones on stylized surfaces, mw-e37.444), the shadow-casting sun from its brightest
   * directional light (none: the sun is off).
   */
  setEnvironment(environment: ResolvedLightEnvironment): void;
  /** Removes the lights. Scene objects are disposed through their render bindings. */
  dispose(): void;
}

/** What the greybox view draws beyond the level itself. */
export interface GreyboxOptions {
  /**
   * Whether the start point and arrival markers (MARKER_CONE_TAGS) are drawn (mw-e01.22). They mark
   * where a player appears for whoever builds the level, so only a page that asks (`?markers`) shows
   * them; elsewhere the cone is built hidden, so the scene graph is the same either way.
   */
  readonly spawnMarkers?: boolean;
  /**
   * Where finish tileables come from (mw-e37.450): the shipped ones by default; the dev texture
   * preview passes the local candidates.
   */
  readonly textures?: TextureResolver;
}

/** Sets up greybox lighting in `scene` and returns the builders for scene objects. */
export function createGreyboxView(
  renderer: WebGLRenderer,
  scene: Scene,
  options: GreyboxOptions = {},
): GreyboxView {
  const spawnMarkers = options.spawnMarkers ?? false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  scene.background = new Color(BACKGROUND);

  const sky = new HemisphereLight(0xc4d2ec, 0x3a3228, 1.4);
  const sun = new DirectionalLight(0xfff1dc, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sky, sun, sun.target);
  const sunDirection = DEFAULT_SUN_DIRECTION.clone();
  let fitted: readonly ScenePart[] = [];
  const resolveTexture = options.textures ?? shippedTextures();
  /** Each finish's triplanar albedo, loaded on first use and shared by every surface wearing it. */
  const finishTextures = new Map<string, Promise<StylizedTriplanar | undefined>>();
  const loadedMaps: { dispose(): void }[] = [];

  /**
   * The triplanar albedo of `finish`, or undefined when its tileable is not shipped (the surfaces keep
   * their flat colour, and no file is requested). The fade-in waits for the image, so nothing flashes.
   *
   * The anisotropy limit is read here, while the scene is being built, never in the image's load
   * callback: the first read is a synchronous GL query, which waits for everything the GPU process has
   * queued. An image that arrives right after the first frame would wait for that whole frame's shader
   * compiles and fill, with the page frozen (about 5 s on CI's software GL at 3x pixel density, which
   * failed e2e/render-boot.spec.ts). Before any draw it costs nothing, and three.js caches it.
   */
  const finishTexture = (finish: string): Promise<StylizedTriplanar | undefined> => {
    let pending = finishTextures.get(finish);
    if (pending === undefined) {
      const look = finishLook(finish);
      const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      pending = (
        look === undefined ? Promise.resolve(undefined) : resolveTexture(look.texture)
      ).then((url) => {
        if (url === undefined || look === undefined) return undefined;
        const triplanar: StylizedTriplanar = {
          map: { value: null },
          tile: { value: look.tile },
          amount: { value: 0 },
        };
        new TextureLoader().load(
          url,
          (map) => {
            map.name = `texture:${look.texture}`;
            map.colorSpace = SRGBColorSpace;
            map.wrapS = RepeatWrapping;
            map.wrapT = RepeatWrapping;
            map.anisotropy = anisotropy;
            loadedMaps.push(map);
            triplanar.map.value = map;
            triplanar.amount.value = 1;
          },
          undefined,
          () => {
            // Keep the flat purpose colour.
          },
        );
        return triplanar;
      });
      finishTextures.set(finish, pending);
    }
    return pending;
  };

  /** Points the sun at the layout and fits its shadow camera around it. */
  const fitSun = (parts: readonly ScenePart[]): void => {
    fitted = parts;
    if (parts.length === 0) return;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const part of parts) {
      min.min(new Vector3(part.min.x, part.min.y, part.min.z));
      max.max(new Vector3(part.max.x, part.max.y, part.max.z));
    }
    const centre = min.clone().add(max).multiplyScalar(0.5);
    const radius = Math.max(1, max.distanceTo(min) / 2);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(sunDirection, radius * 2);
    const camera = sun.shadow.camera;
    camera.left = -radius;
    camera.right = radius;
    camera.top = radius;
    camera.bottom = -radius;
    camera.near = 0.1;
    camera.far = radius * 4;
    camera.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
  };

  return {
    staticGeometry(layout) {
      const group = new Group();
      group.name = `scene:${layout.id}`;
      // Merged by purpose and finish (finishKey): plain purposes keep their one mesh each.
      const byPurpose = new Map<
        string,
        { purpose: KitPurpose; finish: PartFinish; geometries: BufferGeometry[] }
      >();
      const addByPurpose = (
        purpose: KitPurpose,
        finish: PartFinish,
        geometry: BufferGeometry,
      ): void => {
        const key = finishKey(purpose, finish);
        const entry = byPurpose.get(key) ?? { purpose, finish, geometries: [] };
        entry.geometries.push(geometry);
        byPurpose.set(key, entry);
      };
      const paintedParts = new Map<PaintedKind, BufferGeometry[]>();
      // Grey-box parts a dressing model replaces (a ship's hull over its blocking mass) are drawn in the
      // dressing's own group, hidden once its model has loaded (they stay if it never does).
      const dressingParts = new Map<number, Map<KitPurpose, BufferGeometry[]>>();
      // Parts a dressing hides but shows again from inside (`hides.inside`: a hold seen from within).
      // They are drawn the ordinary way (painted walls, floor patches) in a group of their own.
      const interiorParts = new Map<number, ScenePart[]>();
      const paintedWalls = new Map<string, BufferGeometry[]>();
      const crateParts: BufferGeometry[] = [];
      for (const part of layout.parts) {
        // A breakable piece is drawn on its own (`piece`), so it can go when it breaks.
        if (layout.pieces[part.placement]?.breakable !== undefined) continue;
        const dressing = layout.dressings.findIndex((d) => hiddenByDressing(part, [d]));
        if (dressing >= 0) {
          if (layout.dressings[dressing]?.hides?.inside === true && part.purpose !== 'climbable') {
            interiorParts.set(dressing, [...(interiorParts.get(dressing) ?? []), part]);
            continue;
          }
          const byDressingPurpose =
            dressingParts.get(dressing) ?? new Map<KitPurpose, BufferGeometry[]>();
          const list = byDressingPurpose.get(part.purpose) ?? [];
          list.push(partGeometry(part));
          byDressingPurpose.set(part.purpose, list);
          dressingParts.set(dressing, byDressingPurpose);
          continue;
        }
        // A paint box lays a wall tileable on it in world units (a ship cabin as pine bulkhead).
        const paint = paintFor(part, layout.paints);
        const painting = paint === undefined ? undefined : SURFACE_TEXTURE_PAINTINGS[paint];
        const paintedWall =
          paint === undefined || painting === undefined
            ? undefined
            : worldUvPartGeometry(part, painting.tile);
        if (paint !== undefined && paintedWall !== undefined) {
          const list = paintedWalls.get(paint) ?? [];
          list.push(paintedWall);
          paintedWalls.set(paint, list);
          continue;
        }
        if (isPaintedCrate(part)) {
          crateParts.push(crateGeometry(part));
          continue;
        }
        // The pillars and the ivy wear paintings (mw-va0), so they are drawn on their own, with UVs.
        const kind = paintedKind(part, layout.pieces[part.placement]?.properties);
        const geometry =
          kind === undefined ? undefined : worldUvPartGeometry(part, PAINTED[kind].tile);
        if (kind !== undefined && geometry !== undefined) {
          const painted = paintedParts.get(kind) ?? [];
          painted.push(geometry);
          paintedParts.set(kind, painted);
          continue;
        }
        const finishes = partFinishes(
          layout.id,
          part.purpose,
          layout.pieces[part.placement]?.finish,
        );
        if (
          finishes.sides.finish === finishes.top.finish &&
          finishes.sides.grid === finishes.top.grid
        ) {
          addByPurpose(part.purpose, finishes.sides, partGeometry(part));
        } else {
          const { top, sides } = splitTops(partGeometry(part));
          if (top !== undefined) addByPurpose(part.purpose, finishes.top, top);
          if (sides !== undefined) addByPurpose(part.purpose, finishes.sides, sides);
        }
      }
      if (crateParts.length > 0) {
        const merged = mergeGeometries(crateParts);
        for (const geometry of crateParts) geometry.dispose();
        const mesh = new Mesh(merged, crateFaces());
        mesh.name = 'crate';
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const [kind, geometries] of paintedParts) {
        const merged = mergeGeometries(geometries);
        for (const geometry of geometries) geometry.dispose();
        const mesh = new Mesh(merged, paintedMaterials(kind));
        mesh.name = kind;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const [key, { purpose, finish, geometries }] of byPurpose) {
        const merged = mergeGeometries(geometries);
        for (const geometry of geometries) geometry.dispose();
        const material =
          finish.finish === undefined
            ? gridMaterial(PURPOSE_COLOURS[purpose])
            : gridMaterial(PURPOSE_COLOURS[purpose], {
                triplanar: finishTexture(finish.finish),
                grid: finish.grid,
              });
        const mesh = new Mesh(merged, material);
        mesh.name = key;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const [texture, geometries] of paintedWalls) {
        const painting = SURFACE_TEXTURE_PAINTINGS[texture];
        if (painting === undefined) continue;
        const merged = mergeGeometries(geometries);
        for (const geometry of geometries) geometry.dispose();
        const mesh = new Mesh(
          merged,
          paintedMaterial(painting.url, PURPOSE_COLOURS.blocking, true),
        );
        mesh.name = `paint:${texture}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      // Rope the models cannot draw (shrouds, ratlines, stays, the climb ladder) is built from tubes.
      for (const rope of loadRigging(layout.dressings)) group.add(rope);
      layout.dressings.forEach((dressing, index) => {
        const replaced = new Group();
        replaced.name = `dressing-greybox:${dressing.id}`;
        // Climbables the dressing hides are left out for good once it loads (it draws its own ladder);
        // the rest may come back while the camera is inside the box (`hides.inside`).
        const climbs = new Group();
        climbs.name = `dressing-greybox-climbs:${dressing.id}`;
        for (const [purpose, geometries] of dressingParts.get(index) ??
          new Map<KitPurpose, BufferGeometry[]>()) {
          const merged = mergeGeometries(geometries);
          for (const geometry of geometries) geometry.dispose();
          const mesh = new Mesh(merged, gridMaterial(PURPOSE_COLOURS[purpose]));
          mesh.name = purpose;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          (purpose === 'climbable' ? climbs : replaced).add(mesh);
        }
        group.add(replaced, climbs);
        const interiorList = interiorParts.get(index);
        const interior =
          interiorList === undefined
            ? undefined
            : this.staticGeometry({ ...layout, parts: interiorList, dressings: [] });
        if (interior !== undefined) group.add(interior);
        void loadDressing(dressing).then(
          (mesh) => {
            replaced.visible = false;
            climbs.visible = false;
            if (interior !== undefined) {
              interior.visible = false;
              const before = mesh.onBeforeRender.bind(mesh);
              mesh.onBeforeRender = (renderer, scene, camera, geometry, material, g) => {
                before(renderer, scene, camera, geometry, material, g);
                // Only the player's view decides (the sun's shadow camera is orthographic).
                if ('isPerspectiveCamera' in camera) {
                  interior.visible = revealedFrom(camera.position, dressing);
                }
              };
            }
            group.add(mesh);
          },
          (error: unknown) => {
            console.warn(`The ${dressing.id} dressing did not load; keeping the grey box.`, error);
          },
        );
      });
      // Tagged surface regions (mw-1jm): a flat patch of the surface's colour on the floor it covers.
      // A part drawn in an interior group (the hold) gets its patch there, not here: out here its flat
      // plank floor would hang out past the hull model as a thin plate.
      const drawnInside = new Set<ScenePart>([...interiorParts.values()].flat());
      const patches = surfacePatches(
        layout.parts.filter((part) => !drawnInside.has(part)),
        layout.surfaces,
      );
      // A region with a painted texture lays it in world units (one tile = `tile` metres), so the
      // boards line up across neighbouring patches; the rest keep their flat colour.
      const bySurface = new Map<string, BufferGeometry[]>();
      for (const patch of patches) {
        const plane = new PlaneGeometry(patch.maxX - patch.minX, patch.maxZ - patch.minZ);
        plane.rotateX(-Math.PI / 2);
        plane.translate((patch.minX + patch.maxX) / 2, patch.y, (patch.minZ + patch.maxZ) / 2);
        const painting =
          patch.texture === undefined ? undefined : SURFACE_TEXTURE_PAINTINGS[patch.texture];
        if (painting !== undefined) {
          const position = plane.getAttribute('position');
          const uv = plane.getAttribute('uv');
          for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, position.getX(i) / painting.tile, -position.getZ(i) / painting.tile);
          }
          uv.needsUpdate = true;
        }
        const key =
          painting === undefined || patch.texture === undefined
            ? patch.surface
            : `${patch.surface}|${patch.texture}`;
        const list = bySurface.get(key) ?? [];
        list.push(plane);
        bySurface.set(key, list);
      }
      for (const [key, geometries] of bySurface) {
        const merged = mergeGeometries(geometries);
        for (const geometry of geometries) geometry.dispose();
        const [surface = key, texture] = key.split('|');
        const colour = SURFACE_COLOURS[surface as keyof typeof SURFACE_COLOURS];
        const painting = texture === undefined ? undefined : SURFACE_TEXTURE_PAINTINGS[texture];
        const material =
          painting === undefined
            ? gridMaterial(colour)
            : paintedMaterial(painting.url, colour, true);
        const mesh = new Mesh(merged, material);
        mesh.name =
          painting === undefined ? `surface:${surface}` : `surface:${key.replace('|', ':')}`;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      fitSun(layout.parts);
      scene.add(group);
      return group;
    },

    spawn(spawn) {
      const group = new Group();
      group.name = `spawn:${spawn.id}`;
      let mesh: Mesh;
      if (spawn.targetable !== undefined && spawn.prop === undefined) {
        // A lock-on target (mw-e02.16): a training-dummy post with a crossbar, about 1.8 m tall.
        const post = new BoxGeometry(0.3, 1.8, 0.3).translate(0, 0.9, 0);
        const arms = new BoxGeometry(1.1, 0.2, 0.2).translate(0, 1.3, 0);
        mesh = new Mesh(mergeGeometries([post, arms]), gridMaterial(PURPOSE_COLOURS.interactive));
        post.dispose();
        arms.dispose();
      } else if (spawn.container !== undefined && spawn.prop === undefined) {
        // A container (mw-e18.3): a chest-sized box standing on the spawn point.
        mesh = new Mesh(new BoxGeometry(0.9, 0.6, 0.6), gridMaterial(PURPOSE_COLOURS.interactive));
        mesh.position.y = 0.3;
      } else if (spawn.prop === undefined && spawn.rope !== undefined) {
        // A rope or chain (mw-e03.13): a thin cylinder from the spawn point to its other anchor, or
        // straight down. It leaves with the entity, so a burnt or snapped rope vanishes.
        const { rope } = spawn;
        const to = rope.to ?? {
          x: spawn.position.x,
          y: spawn.position.y - rope.length,
          z: spawn.position.z,
        };
        const along = new Vector3(
          to.x - spawn.position.x,
          to.y - spawn.position.y,
          to.z - spawn.position.z,
        );
        const width = Math.max(MIN_ROPE_WIDTH, (rope.radius ?? 0.05) * 2) / 2;
        mesh = new Mesh(
          new CylinderGeometry(width, width, along.length(), 6),
          new StylizedMaterial({
            color: new Color(rope.support?.resistances.pierce === 1 ? CHAIN_COLOUR : ROPE_COLOUR),
            // A little glow, so a thin rope still reads across a dim room.
            emissive: new Color(
              rope.support?.resistances.pierce === 1 ? CHAIN_COLOUR : ROPE_COLOUR,
            ),
            emissiveIntensity: 0.4,
            roughness: 0.9,
          }),
        );
        mesh.position.copy(along).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), along.normalize());
      } else if (spawn.prop === undefined && spawn.lightSource?.variant === 'lamp') {
        // A rest lamp (mw-e42.4), grey-box until prop-rest-lamp-01: an iron post standing
        // REST_LAMP_HEIGHT below the flame (the spawn point) up to an open cage around it, so the
        // light the rig draws shows through.
        mesh = new Mesh(
          restLampGeometry(),
          new StylizedMaterial({
            color: new Color(LAMP_COLOUR),
            roughness: 0.7,
          }),
        );
      } else if (
        spawn.prop === undefined &&
        (spawn.properties !== undefined || spawn.lightSource !== undefined)
      ) {
        // A placed light (a torch): a small bracket under where its flame burns. The flame and
        // its light come from the light rig, which mirrors the sim (src/render/light).
        mesh = new Mesh(
          new BoxGeometry(0.1, 0.35, 0.1).translate(0, -0.25, 0),
          new StylizedMaterial({ color: new Color(BRACKET_COLOUR), roughness: 0.8 }),
        );
      } else if (
        spawn.prop === undefined &&
        spawn.liquid !== undefined &&
        spawn.liquid.drain === undefined
      ) {
        // A standing liquid volume (a harbour pool, a cistern): its surface at its level, translucent
        // so the bed and anything sunk in it still read. A volume that can drain keeps the marker,
        // since a fixed surface would lie about its level once it falls.
        // A tagged liquid (the harbour's water) wears its painting, laid in world units.
        const { size, depth, liquid } = spawn.liquid;
        const colour = LIQUID_COLOURS[liquid] ?? LIQUID_COLOURS['water'] ?? 0x3f7fa0;
        const painting = liquidPaintingFor(spawn.tags);
        const material =
          painting === undefined
            ? new StylizedMaterial({ color: new Color(colour) })
            : paintedMaterial(painting.url, colour, true);
        material.transparent = true;
        material.opacity = liquid === 'oil' ? 0.9 : painting === undefined ? 0.72 : 0.85;
        material.depthWrite = false;
        material.roughness = liquid === 'oil' ? 0.2 : 0.35;
        // The stylized material's only specular is the wet sheen: a liquid is wet through.
        material.wetness = 1;
        mesh = new Mesh(
          painting === undefined
            ? new PlaneGeometry(size.x, size.z).rotateX(-Math.PI / 2)
            : worldUvLiquidPlane(size.x, size.z, spawn.position.x, spawn.position.z, painting.tile),
          material,
        );
        mesh.position.y = depth;
        mesh.renderOrder = 1;
      } else if (spawn.prop === undefined && spawn.tags.includes('sign')) {
        // A sign (mw-ju8.42): a flat board at its own height, facing the way the spawn faces, not a
        // cone floating in the air.
        mesh = new Mesh(
          new BoxGeometry(SIGN_BOARD[0], SIGN_BOARD[1], SIGN_BOARD[2]),
          new StylizedMaterial({ color: new Color(SIGN_COLOUR), roughness: 0.8 }),
        );
      } else if (spawn.prop === undefined && MARKER_CONE_TAGS.some((t) => spawn.tags.includes(t))) {
        // An arrival or the start point: a flat cone lying down, pointing the way the spawn faces
        // (+z at yaw 0). It stands on the ground, so it cannot mislead. A level-building aid: hidden
        // unless the page asked for spawn markers (mw-e01.22).
        mesh = new Mesh(
          new ConeGeometry(0.3, 0.8, 12),
          new StylizedMaterial({ color: new Color(MARKER_COLOUR), roughness: 0.6 }),
        );
        mesh.rotation.x = Math.PI / 2;
        mesh.position.y = 0.3;
        mesh.visible = spawnMarkers;
      } else if (spawn.prop === undefined) {
        // Any other marker (a banner, a path, a bridge end): a small flat disc, so it does not
        // read as a thing in the world (mw-ju8.42).
        mesh = new Mesh(
          new CylinderGeometry(0.15, 0.15, 0.02, 12),
          new StylizedMaterial({ color: new Color(MARKER_COLOUR), roughness: 0.6 }),
        );
      } else {
        mesh = new Mesh(
          new BoxGeometry(0.7, 0.7, 0.7),
          spawn.prop === 'crate' ? crateFaces() : gridMaterial(PURPOSE_COLOURS.interactive),
        );
        mesh.position.y = 0.35;
      }
      mesh.name =
        spawn.prop ??
        (spawn.container !== undefined
          ? 'container'
          : spawn.rope !== undefined
            ? 'rope'
            : spawn.tags.includes('sign')
              ? 'sign'
              : spawn.liquid !== undefined && spawn.liquid.drain === undefined
                ? 'liquid'
                : 'marker');
      // A liquid surface takes the light but casts no shadow (it would shade its own bed).
      mesh.castShadow = mesh.name !== 'liquid';
      mesh.receiveShadow = true;
      group.add(mesh);
      // A torch or a brazier (mw-546): its model takes the bracket's place once loaded (the bracket
      // stays if it never loads). The flame and light are the light rig's, at this spawn point.
      if (spawn.container !== undefined && spawn.prop === undefined) {
        // A dock chest (sea chest, ditty box, strongbox) by its tag; any other container is the slice chest.
        const dockChest = containerModelFor(spawn.tags);
        void (dockChest === undefined ? loadChest() : loadFixedDockModel(dockChest)).then(
          (model) => {
            mesh.visible = false;
            const chest = new Mesh(model.geometry, model.material);
            chest.name = dockChest?.model ?? 'chest';
            chest.castShadow = true;
            chest.receiveShadow = true;
            group.add(chest);
          },
          (error: unknown) => {
            console.warn('The chest model did not load; keeping the stand-in.', error);
          },
        );
      }
      const isTorch = spawn.tags.includes('torch');
      if (spawn.prop === undefined && (isTorch || spawn.tags.includes('brazier'))) {
        const loaded = isTorch ? loadTorch() : loadBrazier(spawn.position.y);
        void loaded.then(
          (model) => {
            mesh.visible = false;
            const piece = new Mesh(model.geometry, model.material);
            piece.name = isTorch ? 'torch' : 'brazier';
            piece.castShadow = true;
            piece.receiveShadow = true;
            // Its wall plate is on −x; a torch on the east side of the room turns to put it on +x.
            if (isTorch && spawn.position.x > 0) piece.rotation.y = Math.PI;
            group.add(piece);
          },
          (error: unknown) => {
            console.warn(
              `The ${isTorch ? 'torch' : 'brazier'} model did not load; keeping the stand-in.`,
              error,
            );
          },
        );
      }
      // A fixed dock prop (a coil, a grating, the Tern's hutch and tiller) or the ship's lantern: its
      // model takes the stand-in's place once loaded (the stand-in stays if it never loads).
      const fixedDock = spawn.prop === undefined ? undefined : PROP_MODELS[spawn.prop];
      const isShipLantern = spawn.prop === undefined && spawn.tags.includes(SHIP_LANTERN_TAG);
      if (fixedDock !== undefined || isShipLantern) {
        void (fixedDock === undefined ? loadShipLantern() : loadFixedDockModel(fixedDock)).then(
          (model) => {
            mesh.visible = false;
            const piece = new Mesh(model.geometry, model.material);
            piece.name = fixedDock?.model ?? SHIP_LANTERN_TAG;
            piece.castShadow = true;
            piece.receiveShadow = true;
            group.add(piece);
          },
          (error: unknown) => {
            console.warn(`The ${spawn.id} model did not load; keeping the stand-in.`, error);
          },
        );
      }
      scene.add(group);
      return group;
    },

    body(spawn, size) {
      const group = new Group();
      group.name = `body:${spawn.id}`;
      const mesh = new Mesh(
        new BoxGeometry(size.x, size.y, size.z),
        spawn.prop === 'crate' ? crateFaces() : gridMaterial(PURPOSE_COLOURS.interactive),
      );
      mesh.name = spawn.prop ?? 'body';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      // A movable dock prop (a barrel, a keg, the hoist's crate): its model rides the body.
      const dock = spawn.prop === undefined ? undefined : PROP_MODELS[spawn.prop];
      if (dock !== undefined) {
        void loadBodyDockModel(dock, size.y).then(
          (model) => {
            mesh.visible = false;
            const piece = new Mesh(model.geometry, model.material);
            piece.name = dock.model;
            piece.castShadow = true;
            piece.receiveShadow = true;
            group.add(piece);
          },
          (error: unknown) => {
            console.warn(`The ${spawn.id} model did not load; keeping the stand-in.`, error);
          },
        );
      }
      scene.add(group);
      return group;
    },

    piece(piece, parts, crack) {
      const group = new Group();
      group.name = `piece:${piece.piece}:${String(piece.placement)}`;
      const geometries = parts.map(partGeometry);
      const mesh = new Mesh(
        mergeGeometries(geometries),
        gridMaterial(PURPOSE_COLOURS[piece.purpose]),
      );
      for (const geometry of geometries) geometry.dispose();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      if (crack) {
        const lines = parts.filter((part) => part.shape === 'box').map(crackGeometry);
        if (lines.length > 0) {
          const cracks = new Mesh(
            mergeGeometries(lines),
            new StylizedMaterial({ color: new Color(CRACK_COLOUR), roughness: 1 }),
          );
          for (const line of lines) line.dispose();
          cracks.name = 'cracks';
          group.add(cracks);
        }
      }
      scene.add(group);
      return group;
    },

    setEnvironment(environment) {
      const fill = zoneFill(environment.ambient, environment.ambientZones);
      sky.intensity = renderIntensity(fill.reference, sky.color);
      setStylizedAmbientZones(fill.outside, fill.zones);
      const key = environment.directional.reduce<(typeof environment.directional)[number] | null>(
        (best, light) => (best === null || light.level > best.level ? light : best),
        null,
      );
      // Floor-referenced: a directional light of level L brightens a floor as much as a torch of
      // level L right above it, whatever its elevation (the sim's level has no angle term).
      sun.intensity =
        key === null
          ? 0
          : renderIntensity(key.level, sun.color) / Math.max(0.2, Math.abs(key.direction.y));
      sun.castShadow = key !== null;
      // The stylized material's rim and shadow tint (mw-e37.13): torchlit when there is no sun.
      useStylizedPreset(presetForKeyLight(key?.level ?? null));
      if (key !== null) {
        const { x, y, z } = key.direction;
        sunDirection.set(-x, -y, -z).normalize();
      }
      fitSun(fitted);
    },

    dispose() {
      for (const map of loadedMaps) map.dispose();
      loadedMaps.length = 0;
      finishTextures.clear();
      sun.shadow.dispose();
      scene.remove(sky, sun, sun.target);
      setStylizedAmbientZones(1, []);
    },
  };
}

/** How far a rest lamp's flame (its spawn point) stands above the floor, metres (mw-e42.4). */
const REST_LAMP_HEIGHT = 1.25;

/**
 * The grey-box rest lamp (mw-e42.4) around its flame: a base and a post from the floor
 * REST_LAMP_HEIGHT below, a plate under the flame, four corner rods and a cap, so the flame is seen.
 */
function restLampGeometry(): BufferGeometry {
  const height = REST_LAMP_HEIGHT;
  const post = height - 0.12;
  const parts = [
    new BoxGeometry(0.4, 0.08, 0.4).translate(0, 0.04 - height, 0),
    new BoxGeometry(0.1, post, 0.1).translate(0, post / 2 - height, 0),
    new BoxGeometry(0.3, 0.05, 0.3).translate(0, -0.12, 0),
    new BoxGeometry(0.36, 0.06, 0.36).translate(0, 0.22, 0),
  ];
  for (const [x, z] of [
    [-0.13, -0.13],
    [0.13, -0.13],
    [-0.13, 0.13],
    [0.13, 0.13],
  ] as const) {
    parts.push(new BoxGeometry(0.03, 0.34, 0.03).translate(x, 0.05, z));
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}
