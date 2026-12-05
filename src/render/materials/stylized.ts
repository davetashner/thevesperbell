// The shared stylized lit material (mw-e37.13, style bible §3 and §6.1): every surface in the game is
// lit by it, so kits, generated models and painted textures read as one world. It is a
// MeshStandardMaterial whose direct lighting is replaced by a soft three-band ramp; shadows lean toward
// dusk and are lifted off black in proportion to the ambient fill (a dark room stays dark, §3
// gameplay-true lighting), in the surface's own hue under the dark presets; a rim light in the
// preset's key colour picks out silhouettes; lit surfaces clamp below cream. The only specular is the wet sheen. Optional masks (an ORM-style texture: R
// ambient occlusion, G where wetness shows, B where the emissive colour glows) and a colour-grade LUT
// hook complete it. A world-space triplanar albedo (mw-e37.450) lays a tileable over surfaces that have
// no UVs of their own (the greybox): one more program for every textured surface, whatever the texture.
//
// One program per feature set: every preset parameter is a uniform shared by all stylized materials
// (switching preset never recompiles), and the cache key adds only whether a mask is bound, the
// optional extension's key, and what the scene's light needs (below). A plain MeshStandardMaterial left beside it doubles every feature set
// it shares (one stylized program, one plain), and each costs a compile stall when a scene loads (a
// second one whenever the light pool grows), which software GL pays dearly for; so world materials
// (greybox, props, doors, items, creatures, NPC models) all use this one. A subclass rather than an onBeforeCompile on an instance, so clone() (the
// element looks clone materials) keeps the stylized lighting and its own wetness.
//
// What a scene does not use is compiled out (mw-e37.444): software GL (CI's SwiftShader e2e) pays for
// shader code even where a uniform says there is nothing to do; the ambient-zone loop and the light
// masks cost about 2 ms a 1080p frame each there. So two defines, the same for every stylized
// material at any moment: VB_ZONES (the scene's ambient-zone count, absent for none: the loop runs
// exactly that often) and VB_LIGHT_MASKS (present while the light rig has a light a wall cuts into).
// Both join the program cache key, and changing either marks every live stylized material for a new
// program. That bounds the variants of one feature set at (MAX_ZONES + 1) × 2 = 18 across the game;
// a scene uses one (its zone count is fixed), or two when its first walled-in light comes into the
// light pool after the first frame.
//
// Scene swaps: a swap's releaseUploads() disposes these materials and the shared LUT texture on the
// GPU; three uploads them again on their next draw, and the shared uniform objects stay valid, so
// nothing here holds a renderer or assumes a fresh one.
//
// Render-only (needs a GPU to draw), so it is excluded from unit coverage; the shader patch is checked
// headless in tests/integration/stylized-material.test.ts and drawn in e2e/stylized-material.spec.ts.

import {
  Color,
  DataTexture,
  LinearFilter,
  MeshStandardMaterial,
  RGBAFormat,
  ShaderChunk,
  Vector3,
  Vector4,
  type Material,
  type MeshStandardMaterialParameters,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import {
  PALETTE,
  STYLIZED_PRESETS,
  WET_DARKEN,
  WET_SHEEN,
  type LightingPreset,
  type StylizedParams,
  type StylizedQuality,
} from './presets.ts';
import { MASK_SIZE, MASK_SLOTS, MAX_ZONES, SPOT_SLOT0 } from '../light/occlusion.ts';

/** A uniform as three reads it. */
interface Uniform<T> {
  value: T;
}

/** Size of the identity grading LUT along each axis (a 16×16×16 cube laid out as a 256×16 strip). */
const LUT_SIZE = 16;

/** The identity colour-grade LUT: sampling it returns the colour unchanged. */
function identityLut(): DataTexture {
  const data = new Uint8Array(LUT_SIZE * LUT_SIZE * LUT_SIZE * 4);
  for (let b = 0; b < LUT_SIZE; b++) {
    for (let g = 0; g < LUT_SIZE; g++) {
      for (let r = 0; r < LUT_SIZE; r++) {
        const i = (g * LUT_SIZE * LUT_SIZE + b * LUT_SIZE + r) * 4;
        data[i] = Math.round((r / (LUT_SIZE - 1)) * 255);
        data[i + 1] = Math.round((g / (LUT_SIZE - 1)) * 255);
        data[i + 2] = Math.round((b / (LUT_SIZE - 1)) * 255);
        data[i + 3] = 255;
      }
    }
  }
  const texture = new DataTexture(data, LUT_SIZE * LUT_SIZE, LUT_SIZE, RGBAFormat);
  texture.name = 'stylized-grade-identity';
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Uniforms every stylized material shares: the preset, the palette limits and the grading hook. */
const shared = {
  vbShadowTint: { value: new Color() },
  /** The shadow hue gain (tint scaled to its brightest channel, less one, times the hue) and the tint times the lift: per-frame, not per-pixel, maths. */
  vbShadowHueGain: { value: new Color() },
  vbShadowFloor: { value: new Color() },
  vbShadowLift: { value: 0 },
  vbShadowKeepHue: { value: 0 },
  vbRimColour: { value: new Color() },
  vbRimStrength: { value: 0 },
  vbBandEdges: { value: [0, 0] as number[] },
  vbBandSoftness: { value: 0 },
  vbBandLevels: { value: [0, 0, 0] as number[] },
  vbAlbedoMin: { value: new Color(PALETTE.ink) },
  vbAlbedoMax: { value: new Color(PALETTE.cream) },
  vbWetDarken: { value: WET_DARKEN },
  vbWetSheen: { value: WET_SHEEN },
  vbGradeLut: { value: null as Texture | null },
  vbGradeAmount: { value: 0 },
  /** Light masks (mw-e37.444): one MASK_SIZE² tile per slot, stacked along v. */
  vbLightMasks: { value: null as Texture | null },
  /** Per slot: the mask's low corner (x, z), 1 / its side, and 1 when the slot is masked. */
  vbMaskRects: { value: Array.from({ length: MASK_SLOTS }, () => new Vector4()) },
  /** Ambient zones: min corner and fill scale, max corner; how many; the scale outside them all. */
  vbZoneMin: { value: Array.from({ length: MAX_ZONES }, () => new Vector4()) },
  vbZoneMax: { value: Array.from({ length: MAX_ZONES }, () => new Vector3()) },
  vbZoneOutside: { value: 1 },
} satisfies Record<string, Uniform<unknown>>;

let currentPreset: LightingPreset = 'day';
let quality: StylizedQuality = 'high';
let lutTexture: DataTexture | undefined;
/** Ambient zones the shader loops over (VB_ZONES), and whether it samples light masks (VB_LIGHT_MASKS). */
let zoneCount = 0;
let lightMasks = false;

/** Puts `params` into the shared uniforms; every stylized material shows it on its next draw. */
function applyParams(params: StylizedParams): void {
  const tint = shared.vbShadowTint.value.setHex(params.shadowTint);
  const peak = Math.max(tint.r, tint.g, tint.b, 1e-4);
  shared.vbShadowHueGain.value.setRGB(
    (tint.r / peak - 1) * params.shadowHue,
    (tint.g / peak - 1) * params.shadowHue,
    (tint.b / peak - 1) * params.shadowHue,
  );
  shared.vbShadowFloor.value.setRGB(
    tint.r * params.shadowLift,
    tint.g * params.shadowLift,
    tint.b * params.shadowLift,
  );
  shared.vbShadowLift.value = params.shadowLift;
  shared.vbShadowKeepHue.value = params.shadowKeepHue;
  shared.vbRimColour.value.setHex(params.rimColour);
  shared.vbRimStrength.value = params.rimStrength;
  shared.vbBandEdges.value = [...params.bandEdges];
  shared.vbBandSoftness.value = params.bandSoftness;
  shared.vbBandLevels.value = [...params.bandLevels];
}
applyParams(STYLIZED_PRESETS[currentPreset]);

/** Lights every stylized material by `preset` (style bible §3). No recompile. */
export function useStylizedPreset(preset: LightingPreset): void {
  if (preset === currentPreset) return;
  currentPreset = preset;
  applyParams(STYLIZED_PRESETS[preset]);
}

/** The preset stylized materials are lit by. */
export function stylizedPreset(): LightingPreset {
  return currentPreset;
}

/**
 * The colour-grade hook (style bible §3, a LUT per location): `lut` is a 16³ cube laid out as a
 * 256×16 strip (blue picks the 16-pixel tile, red runs along it, green up it), blended in by `amount`.
 * Null turns grading off.
 */
export function setStylizedGrade(lut: Texture | null, amount = 1): void {
  shared.vbGradeLut.value = lut;
  shared.vbGradeAmount.value = lut === null ? 0 : Math.min(1, Math.max(0, amount));
}

/** A light slot's mask rectangle (mw-e37.444), or null when that slot is not masked. */
export interface StylizedMaskRect {
  readonly x0: number;
  readonly z0: number;
  readonly size: number;
}

/**
 * Masks the rig's lights by `texture` (MASK_SLOTS tiles of MASK_SIZE², stacked along v): slot i is the
 * i-th point light, slot SPOT_SLOT0 + i the i-th spot. A null rect leaves that light unmasked. A
 * null texture masks none and compiles the mask code out; going between a texture and none gives
 * every stylized material a new program, so callers keep to one or the other (the rig passes none
 * until a wall first cuts into one of its lights, and the texture from then on).
 */
export function setStylizedLightMasks(
  texture: Texture | null,
  rects: readonly (StylizedMaskRect | null)[],
): void {
  shared.vbLightMasks.value = texture;
  if (lightMasks !== (texture !== null)) {
    lightMasks = texture !== null;
    recompileLive();
  }
  shared.vbMaskRects.value.forEach((slot, i) => {
    const rect = texture === null ? null : (rects[i] ?? null);
    if (rect === null) slot.set(0, 0, 0, 0);
    else slot.set(rect.x0, rect.z0, 1 / rect.size, 1);
  });
}

/** One ambient zone as the shader draws it: a box and its fill scale. */
export interface StylizedZone {
  readonly min: { readonly x: number; readonly y: number; readonly z: number };
  readonly max: { readonly x: number; readonly y: number; readonly z: number };
  readonly scale: number;
}

/**
 * Scales the hemisphere fill by `outside`, or by a zone's scale inside it (later zones win; at most
 * MAX_ZONES are kept, the last ones), as the sim's ambient zones do (mw-e37.444). A different
 * number of zones gives every stylized material a new program (the loop is compiled for the count);
 * moving or relighting zones does not.
 */
export function setStylizedAmbientZones(outside: number, zones: readonly StylizedZone[]): void {
  const kept = zones.slice(-MAX_ZONES);
  shared.vbZoneOutside.value = outside;
  if (kept.length !== zoneCount) {
    zoneCount = kept.length;
    recompileLive();
  }
  kept.forEach((zone, i) => {
    shared.vbZoneMin.value[i]?.set(zone.min.x, zone.min.y, zone.min.z, zone.scale);
    shared.vbZoneMax.value[i]?.set(zone.max.x, zone.max.y, zone.max.z);
  });
}

/** Every live stylized material, so a quality change can recompile them. */
const live = new Set<WeakRef<StylizedMaterial>>();

/** Has every live stylized material take the program for the current defines on its next draw. */
function recompileLive(): void {
  for (const ref of [...live]) {
    const material = ref.deref();
    if (material === undefined) live.delete(ref);
    else material.needsUpdate = true;
  }
}

/** Switches quality: Low drops normal maps (they are kept and come back on High). */
export function setStylizedQuality(next: StylizedQuality): void {
  if (next === quality) return;
  quality = next;
  for (const ref of [...live]) {
    const material = ref.deref();
    if (material === undefined) live.delete(ref);
    else if (material.stylizedNormalMap !== null) material.showNormalMap();
  }
}

/** The current quality. */
export function stylizedQuality(): StylizedQuality {
  return quality;
}

/**
 * A further shader patch a caller layers under the stylized lighting (the greybox grid and stone,
 * say). It runs before the stylized patch and must keep the chunk includes it hooks, and `key` must
 * change whenever the source it writes does (it joins the program cache key).
 */
export interface StylizedExtension {
  readonly key: string;
  patch(shader: WebGLProgramParametersWithUniforms): void;
}

/**
 * A world-space triplanar albedo (mw-e37.450): `map` tiled every `tile` metres along each world axis,
 * projected along the face's dominant axis (one fetch: greybox faces are axis-aligned boxes; a ramp
 * takes its steeper side's projection), mixed over the flat colour by `amount` (0 until the texture
 * has loaded, so nothing flashes). The uniform objects are shared, not copied: every surface of one
 * texture fades in together, clones included.
 */
export interface StylizedTriplanar {
  readonly map: Uniform<Texture | null>;
  readonly tile: Uniform<number>;
  readonly amount: Uniform<number>;
}

export interface StylizedMaterialParameters extends MeshStandardMaterialParameters {
  /** 0 = dry … 1 = soaked: darker albedo and a sheen (driven by the element looks). */
  wetness?: number;
  /** ORM-style mask: R ambient occlusion, G where wetness shows, B where the emissive colour glows. */
  maskMap?: Texture | null;
  extension?: StylizedExtension;
  /** A world-space triplanar albedo (mw-e37.450). */
  triplanar?: StylizedTriplanar | null;
}

/** Fragment declarations: the ramp and the stylized direct-light equation that replaces the physical one. */
const FRAGMENT_PARS = /* glsl */ `
uniform vec3 vbShadowTint;
uniform vec3 vbShadowHueGain;
uniform vec3 vbShadowFloor;
uniform float vbShadowLift;
uniform float vbShadowKeepHue;
uniform vec3 vbRimColour;
uniform float vbRimStrength;
uniform vec2 vbBandEdges;
uniform float vbBandSoftness;
uniform vec3 vbBandLevels;
uniform vec3 vbAlbedoMin;
uniform vec3 vbAlbedoMax;
uniform float vbWetness;
uniform float vbWetDarken;
uniform float vbWetSheen;
uniform sampler2D vbGradeLut;
uniform float vbGradeAmount;
#ifdef VB_ZONES
  uniform vec4 vbZoneMin[ VB_ZONES ];
  uniform vec3 vbZoneMax[ VB_ZONES ];
  uniform float vbZoneOutside;
#endif
#ifdef USE_VB_MASKMAP
  uniform sampler2D vbMaskMap;
#endif
#ifdef USE_VB_TRIPLANAR
  uniform sampler2D vbTriMap;
  uniform float vbTriTile;
  uniform float vbTriAmount;
  varying vec3 vbTriPos;
  varying vec3 vbTriNormal;
#endif
float vbLit = 0.0;
float vbPunctual = 0.0;
float vbWet = 0.0;
#if defined( VB_LIGHT_MASKS ) || defined( VB_ZONES )
  // Where this fragment samples the light masks and ambient zones, on the floor plan (world x, z)
  // and in the world: a little in front of the surface, so a wall's faces take the rooms they face.
  vec2 vbPlan = vec2( 0.0 );
  vec3 vbProbe = vec3( 0.0 );
#endif
#ifdef VB_LIGHT_MASKS
  uniform sampler2D vbLightMasks;
  uniform vec4 vbMaskRects[ ${String(MASK_SLOTS)} ];
  // The light mask of slot i at this fragment (1 when the slot is not masked). Beyond the mask's
  // square the light has no reach, so 0.
  float vbLightMask( const in int slot ) {
    vec4 rect = vbMaskRects[ slot ];
    if ( rect.w < 0.5 ) return 1.0;
    vec2 uv = ( vbPlan - rect.xy ) * rect.z;
    if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return 0.0;
    uv = clamp( uv, ${(0.5 / MASK_SIZE).toFixed(6)}, ${(1 - 0.5 / MASK_SIZE).toFixed(6)} );
    return texture2D( vbLightMasks, vec2( uv.x, ( float( slot ) + uv.y ) / ${MASK_SLOTS.toFixed(1)} ) ).r;
  }
#endif
float vbLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
float vbRamp( float ndl ) {
  float a = smoothstep( vbBandEdges.x - vbBandSoftness, vbBandEdges.x + vbBandSoftness, ndl );
  float b = smoothstep( vbBandEdges.y - vbBandSoftness, vbBandEdges.y + vbBandSoftness, ndl );
  return mix( vbBandLevels.x, mix( vbBandLevels.y, vbBandLevels.z, b ), a );
}
void RE_Direct_Stylized( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  // The ramp shapes the key (sun or moon). Point and spot lights keep Lambert: they are gameplay
  // light, and their pools must fall off on screen as the sim's light level does (style bible §3).
  float ndl = dot( geometryNormal, directLight.direction );
  float ramp = vbPunctual > 0.5 ? saturate( ndl ) : vbRamp( ndl );
  reflectedLight.directDiffuse += ramp * directLight.color * BRDF_Lambert( material.diffuseColor );
  vbLit = min( 1.0, vbLit + ramp * min( 1.0, vbLuma( directLight.color ) ) );
  // The wet sheen is the only specular, so dry surfaces (nearly all of them) skip it. The
  // exponent is 48, as squarings: software GL pays for every pow.
  if ( vbWet > 0.0 ) {
    vec3 halfDir = normalize( directLight.direction + geometryViewDir );
    float nh = saturate( dot( geometryNormal, halfDir ) );
    float nh2 = nh * nh;
    float nh8 = nh2 * nh2;
    nh8 *= nh8;
    float nh16 = nh8 * nh8;
    float spec = nh16 * nh16 * nh16;
    reflectedLight.directSpecular += directLight.color * smoothstep( 0.3, 0.6, spec ) * ramp * vbWetSheen * vbWet;
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Stylized
vec3 vbGrade( vec3 c ) {
  vec3 s = clamp( c, 0.0, 1.0 ) * ${(LUT_SIZE - 1).toFixed(1)};
  float b0 = floor( s.b );
  float b1 = min( b0 + 1.0, ${(LUT_SIZE - 1).toFixed(1)} );
  vec2 uv = ( vec2( s.r, s.g ) + 0.5 ) / vec2( ${(LUT_SIZE * LUT_SIZE).toFixed(1)}, ${LUT_SIZE.toFixed(1)} );
  vec3 g0 = texture2D( vbGradeLut, uv + vec2( b0 / ${LUT_SIZE.toFixed(1)}, 0.0 ) ).rgb;
  vec3 g1 = texture2D( vbGradeLut, uv + vec2( b1 / ${LUT_SIZE.toFixed(1)}, 0.0 ) ).rgb;
  return mix( g0, g1, s.b - b0 );
}
`;

/**
 * The triplanar albedo (mw-e37.450), after the map and before the vertex colour: the world position
 * over the tile, projected along the dominant axis of the face. The gradients come from the world
 * position, not the chosen UV, so the mip level does not jump along the edge where the projection
 * changes (no seam line where a wall meets the floor).
 */
const TRIPLANAR = /* glsl */ `
#ifdef USE_VB_TRIPLANAR
{
  vec3 vbTriA = abs( vbTriNormal );
  vec3 vbTriP = vbTriPos / vbTriTile;
  vec3 vbTriDx = dFdx( vbTriP );
  vec3 vbTriDy = dFdy( vbTriP );
  vec2 vbTriUv = vbTriP.xy;
  vec2 vbTriGx = vbTriDx.xy;
  vec2 vbTriGy = vbTriDy.xy;
  if ( vbTriA.y >= max( vbTriA.x, vbTriA.z ) ) {
    vbTriUv = vbTriP.xz; vbTriGx = vbTriDx.xz; vbTriGy = vbTriDy.xz;
  } else if ( vbTriA.x >= vbTriA.z ) {
    vbTriUv = vbTriP.zy; vbTriGx = vbTriDx.zy; vbTriGy = vbTriDy.zy;
  }
  // The mip level from those gradients, as the hardware would pick it, then one textureLod fetch:
  // an explicit-gradient fetch picks the same level but costs several times more per pixel in
  // software GL (CI's SwiftShader e2e frames were a fifth slower with it).
  vec2 vbTriSize = vec2( textureSize( vbTriMap, 0 ) );
  vec2 vbTriTx = vbTriGx * vbTriSize;
  vec2 vbTriTy = vbTriGy * vbTriSize;
  float vbTriLod = 0.5 * log2( max( max( dot( vbTriTx, vbTriTx ), dot( vbTriTy, vbTriTy ) ), 1e-8 ) );
  vec3 vbTriColour = textureLod( vbTriMap, vbTriUv, vbTriLod ).rgb;
  diffuseColor.rgb = mix( diffuseColor.rgb, vbTriColour, vbTriAmount );
}
#endif
`;

/** The triplanar albedo's world position and normal, from the vertex shader. */
const TRIPLANAR_VERTEX_PARS = /* glsl */ `
#ifdef USE_VB_TRIPLANAR
  varying vec3 vbTriPos;
  varying vec3 vbTriNormal;
#endif
`;
const TRIPLANAR_VERTEX = /* glsl */ `
#ifdef USE_VB_TRIPLANAR
  vbTriPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vbTriNormal = normalize( mat3( modelMatrix ) * objectNormal );
#endif
`;

/** After the albedo is known: clamp it to the palette, sample the mask, darken when wet. */
const ALBEDO = /* glsl */ `
#ifdef USE_VB_MASKMAP
  vec4 vbMask = texture2D( vbMaskMap, vUv );
#else
  vec4 vbMask = vec4( 1.0 );
#endif
vbWet = saturate( vbWetness ) * vbMask.g;
diffuseColor.rgb = clamp( diffuseColor.rgb, vbAlbedoMin, vbAlbedoMax ) * ( 1.0 - vbWetDarken * vbWet );
`;

/** The mask's B channel gates the emissive colour (glyphs, magic). */
const EMISSIVE = /* glsl */ `
totalEmissiveRadiance *= vbMask.b;
`;

/** The mask's R channel occludes the ambient fill. */
const OCCLUSION = /* glsl */ `
reflectedLight.indirectDiffuse *= vbMask.r;
`;

/** The finish: rim, shadow tint and lift, highlight clamp (emission excepted), then the grade. */
const FINISH = /* glsl */ `
{
  vec3 vbSurface = outgoingLight - totalEmissiveRadiance;
  float vbShade = 1.0 - vbLit;
  // The fill's irradiance against a daylit fill of 0.25: full lift in daylight, little in a dark room.
  float vbAmbient = min( 1.0, PI * vbLuma( reflectedLight.indirectDiffuse ) / max( vbLuma( diffuseColor.rgb ), 1e-4 ) / 0.25 );
  // The rim picks out silhouettes where light falls (never on floors, never in the dark), so it
  // never makes an unlit place look lit (style bible §3, gameplay-true lighting).
  // Up-facing surfaces (floors: most of the screen) get no rim, so they skip the work too.
  float vbUp = dot( normal, vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] ) );
  if ( vbRimStrength * vbLit > 0.0 && vbUp < 0.8 ) {
    float vbNdv = saturate( dot( normal, geometryViewDir ) );
    // A cubed falloff (a pow costs two transcendentals per pixel in software GL).
    float vbEdge = 1.0 - vbNdv;
    float vbRim = vbEdge * vbEdge * vbEdge * vbRimStrength * vbLit * ( 1.0 - smoothstep( 0.4, 0.8, vbUp ) );
    vbSurface += vbRimColour * vbRim * mix( vec3( 1.0 ), diffuseColor.rgb, 0.5 );
  }
  vbSurface *= 1.0 + vbShade * vbShadowHueGain;
  // A soft floor: black rises to the tint, brighter texels keep their contrast (a smooth max).
  vec3 vbFloor = vbShadowFloor * ( vbAmbient * vbShade );
  vec3 vbLifted = sqrt( vbSurface * vbSurface + vbFloor * vbFloor );
  // Dark presets lift to the same brightness in the surface's own hue (mw-e37.443), so a character
  // lit by the fill alone keeps its colours instead of flooding to the tint. A uniform, not a define.
  if ( vbShadowKeepHue > 0.0 ) {
    float vbLs = vbLuma( vbSurface );
    float vbLf = vbLuma( vbFloor );
    vec3 vbKept = vbSurface * ( sqrt( vbLs * vbLs + vbLf * vbLf ) / max( vbLs, 1e-5 ) );
    vbLifted = mix( vbLifted, vbKept, vbShadowKeepHue );
  }
  vbSurface = min( vbLifted, vbAlbedoMax );
  outgoingLight = vbSurface + totalEmissiveRadiance;
  if ( vbGradeAmount > 0.0 ) outgoingLight = mix( outgoingLight, vbGrade( outgoingLight ), vbGradeAmount );
}
`;

/** Where the fragment samples masks and zones (mw-e37.444): world space, 0.3 m in front of it. */
const PROBE = /* glsl */ `
#if defined( VB_LIGHT_MASKS ) || defined( VB_ZONES )
{
  // View space to world: the view matrix's rotation transposed (a row-vector product), then the eye.
  vec3 vbWorld = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 vbNormal = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;
  vbProbe = vbWorld + vbNormal * 0.3;
  vbPlan = vbProbe.xz;
}
#endif
`;

/**
 * The sim's ambient zones on the hemisphere fill (mw-e37.444): later zones win, as in the sim. The
 * loop runs VB_ZONES times, the scene's zone count; a scene with none compiles none of this (its
 * fill outside zones is the hemisphere's own level).
 */
const ZONES = /* glsl */ `
#if defined( RE_IndirectDiffuse ) && defined( VB_ZONES )
{
  float vbFill = vbZoneOutside;
  for ( int z = 0; z < VB_ZONES; z ++ ) {
    vec4 lo = vbZoneMin[ z ];
    vec3 hi = vbZoneMax[ z ];
    if ( all( greaterThanEqual( vbProbe, lo.xyz ) ) && all( lessThanEqual( vbProbe, hi ) ) ) vbFill = lo.w;
  }
  irradiance *= vbFill;
}
#endif
`;

const POINT_INFO = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const SPOT_INFO = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';

/**
 * Three's light loops, marking the point and spot lights so the ramp leaves them Lambertian, and
 * masking each of them by the walls between it and the fragment (mw-e37.444). The rig's lights are
 * the only punctual lights in a game scene, and three keeps them in scene order (none casts a
 * shadow), so loop index i is the rig's i-th point light (or spot).
 * Only under VB_LIGHT_MASKS, so a scene whose lights no wall cuts into compiles no mask code. The
 * mask is not guarded by directLight.visible: measured under SwiftShader (CI's e2e renderer) that
 * extra branch made frames slower, not faster (the loop room 24.6 ms against 21.3 at 1080p, Briar
 * Glen lane at 2x density 92.7 against 84.3); vbLightMask's own early returns do the skipping.
 */
function lightsBegin(): string {
  const chunk = ShaderChunk.lights_fragment_begin;
  const point = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
  const directional = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  if (
    !chunk.includes(point) ||
    !chunk.includes(directional) ||
    !chunk.includes(POINT_INFO) ||
    !chunk.includes(SPOT_INFO)
  ) {
    throw new Error('stylized material: the light loops have changed shape');
  }
  return chunk
    .replace(point, `${PROBE}\nvbPunctual = 1.0;\n${point}`)
    .replace(
      POINT_INFO,
      `${POINT_INFO}\n\t\t#ifdef VB_LIGHT_MASKS\n\t\tdirectLight.color *= vbLightMask( UNROLLED_LOOP_INDEX );\n\t\t#endif`,
    )
    .replace(
      SPOT_INFO,
      `${SPOT_INFO}\n\t\t#ifdef VB_LIGHT_MASKS\n\t\tdirectLight.color *= vbLightMask( ${String(SPOT_SLOT0)} + UNROLLED_LOOP_INDEX );\n\t\t#endif`,
    )
    .replace(directional, `vbPunctual = 0.0;\n${directional}`);
}

/** Replaces `include` in `source` with itself followed (or preceded) by `code`; throws if it is missing. */
function inject(source: string, include: string, code: string, before = false): string {
  const marker = `#include <${include}>`;
  if (!source.includes(marker)) throw new Error(`stylized material: no ${marker} to patch`);
  return source.replace(marker, before ? `${code}\n${marker}` : `${marker}\n${code}`);
}

/**
 * Adds the triplanar albedo's varyings (mw-e37.450) to a MeshStandardMaterial program's shaders; the
 * code only runs under USE_VB_TRIPLANAR. Exported for tests.
 */
export function patchTriplanarShader(shader: { vertexShader: string }): void {
  let vs = shader.vertexShader;
  vs = inject(vs, 'common', TRIPLANAR_VERTEX_PARS);
  vs = inject(vs, 'project_vertex', TRIPLANAR_VERTEX);
  shader.vertexShader = vs;
}

/** Applies the stylized lighting to a MeshStandardMaterial program's shaders. Exported for tests. */
export function patchStylizedShader(shader: { fragmentShader: string }): void {
  let fs = shader.fragmentShader;
  fs = inject(fs, 'lights_physical_pars_fragment', FRAGMENT_PARS);
  fs = inject(fs, 'map_fragment', TRIPLANAR);
  fs = inject(fs, 'alphamap_fragment', ALBEDO, true);
  fs = inject(fs, 'emissivemap_fragment', EMISSIVE);
  fs = inject(fs, 'aomap_fragment', OCCLUSION);
  fs = inject(fs, 'opaque_fragment', FINISH, true);
  fs = inject(fs, 'lights_fragment_maps', ZONES, true);
  fs = fs.replace('#include <lights_fragment_begin>', lightsBegin());
  shader.fragmentShader = fs;
}

/** The shared stylized lit material. Use it (or `toStylized`) for every mesh. */
export class StylizedMaterial extends MeshStandardMaterial {
  readonly isStylizedMaterial = true;
  /** This material's own uniforms (the rest are shared). */
  readonly vbUniforms: { vbWetness: Uniform<number>; vbMaskMap: Uniform<Texture | null> };
  /** The world-space triplanar albedo, if any (mw-e37.450). */
  #triplanar: StylizedTriplanar | null;
  /** A further patch under the stylized lighting, if any. */
  extension: StylizedExtension | undefined;
  /** The normal map, kept while Low quality hides it from the shader. */
  stylizedNormalMap: Texture | null;

  constructor(parameters: StylizedMaterialParameters = {}) {
    const { wetness, maskMap, extension, normalMap, triplanar, ...standard } = parameters;
    super({ roughness: 0.9, metalness: 0, ...standard });
    this.vbUniforms = { vbWetness: { value: wetness ?? 0 }, vbMaskMap: { value: maskMap ?? null } };
    this.extension = extension;
    this.#triplanar = triplanar ?? null;
    this.stylizedNormalMap = normalMap ?? null;
    this.normalMap = quality === 'high' ? this.stylizedNormalMap : null;
    live.add(new WeakRef(this));
  }

  /** The world-space triplanar albedo (mw-e37.450). Turning it on or off recompiles; swapping one does not. */
  get triplanar(): StylizedTriplanar | null {
    return this.#triplanar;
  }

  set triplanar(next: StylizedTriplanar | null) {
    if ((next === null) !== (this.#triplanar === null)) this.needsUpdate = true;
    this.#triplanar = next;
  }

  /** 0 = dry … 1 = soaked. Takes effect on the next frame; no recompile. */
  get wetness(): number {
    return this.vbUniforms.vbWetness.value;
  }

  set wetness(value: number) {
    this.vbUniforms.vbWetness.value = Math.min(1, Math.max(0, value));
  }

  /** The ORM-style mask. Binding or unbinding one recompiles (it changes the program). */
  get maskMap(): Texture | null {
    return this.vbUniforms.vbMaskMap.value;
  }

  set maskMap(texture: Texture | null) {
    if ((texture === null) !== (this.vbUniforms.vbMaskMap.value === null)) this.needsUpdate = true;
    this.vbUniforms.vbMaskMap.value = texture;
  }

  /** Sets the normal map (shown on High only). */
  setNormalMap(texture: Texture | null): void {
    this.stylizedNormalMap = texture;
    this.showNormalMap();
  }

  /** Shows the kept normal map when the quality allows it (Low never samples one, AC-4). */
  showNormalMap(): void {
    const wanted = quality === 'high' ? this.stylizedNormalMap : null;
    if (this.normalMap === wanted) return;
    this.normalMap = wanted;
    this.needsUpdate = true;
  }

  override onBeforeCompile(shader: WebGLProgramParametersWithUniforms): void {
    this.extension?.patch(shader);
    Object.assign(shader.uniforms, shared, this.vbUniforms);
    if (this.maskMap !== null) {
      shader.defines = { ...shader.defines, USE_VB_MASKMAP: '', USE_UV: '' };
    }
    const triplanar = this.#triplanar;
    if (triplanar !== null) {
      shader.defines = { ...shader.defines, USE_VB_TRIPLANAR: '' };
      Object.assign(shader.uniforms, {
        vbTriMap: triplanar.map,
        vbTriTile: triplanar.tile,
        vbTriAmount: triplanar.amount,
      });
      patchTriplanarShader(shader);
    }
    if (zoneCount > 0) shader.defines = { ...shader.defines, VB_ZONES: zoneCount };
    if (lightMasks) shader.defines = { ...shader.defines, VB_LIGHT_MASKS: '' };
    patchStylizedShader(shader);
  }

  /** Everything onBeforeCompile's output depends on, so no two different sources share a program. */
  override customProgramCacheKey(): string {
    return [
      'vb-stylized',
      this.maskMap === null ? '' : 'mask',
      this.#triplanar === null ? '' : 'tri',
      this.extension?.key ?? '',
      zoneCount > 0 ? `zones${String(zoneCount)}` : '',
      lightMasks ? 'lightmasks' : '',
    ].join('|');
  }

  override copy(source: MeshStandardMaterial): this {
    super.copy(source);
    if (isStylized(source)) {
      this.vbUniforms.vbWetness.value = source.vbUniforms.vbWetness.value;
      this.vbUniforms.vbMaskMap.value = source.vbUniforms.vbMaskMap.value;
      this.extension = source.extension;
      this.#triplanar = source.triplanar;
      this.stylizedNormalMap = source.stylizedNormalMap;
      this.normalMap = quality === 'high' ? this.stylizedNormalMap : null;
    }
    return this;
  }
}

/** Whether `material` is a stylized material. */
export function isStylized(material: unknown): material is StylizedMaterial {
  return (material as { isStylizedMaterial?: boolean } | null)?.isStylizedMaterial === true;
}

/**
 * A stylized material carrying `source`'s colour, maps, emissive and transparency (a GLB's PBR
 * material, say). Metal and roughness maps are dropped: the stylized look has no PBR specular. A
 * stylized source is returned as is.
 */
export function toStylized(source: MeshStandardMaterial): StylizedMaterial {
  if (isStylized(source)) return source;
  const material = new StylizedMaterial({
    name: source.name,
    color: source.color,
    map: source.map,
    normalMap: source.normalMap,
    normalScale: source.normalScale.clone(),
    emissive: source.emissive,
    emissiveMap: source.emissiveMap,
    emissiveIntensity: source.emissiveIntensity,
    aoMap: source.aoMap,
    aoMapIntensity: source.aoMapIntensity,
    alphaMap: source.alphaMap,
    alphaTest: source.alphaTest,
    transparent: source.transparent,
    opacity: source.opacity,
    side: source.side,
    vertexColors: source.vertexColors,
    flatShading: source.flatShading,
  });
  return material;
}

/** The shared identity LUT, made on first use (a test page can grade with it to check the hook). */
export function identityGradeLut(): DataTexture {
  lutTexture ??= identityLut();
  return lutTexture;
}

/** `material` as a stylized material when it is a standard (PBR) one, a loaded GLB's say; others pass through. */
export function stylizeMaterial(material: Material): Material {
  return (material as Partial<MeshStandardMaterial>).isMeshStandardMaterial === true
    ? toStylized(material as MeshStandardMaterial)
    : material;
}
