// mw-e37.13: the shared stylized material, headless. Real Three.js materials, the real element-look
// renderer and the shipped element-feedback table; only the GPU is missing, so the shader compiling and
// drawing is the e2e's (e2e/stylized-material.spec.ts).
import { BoxGeometry, DataTexture, Group, Mesh, MeshStandardMaterial, ShaderLib } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { loadGameContent, type ElementLookDef } from '@content/index';
import { combineLooks, type CombinedLook } from '@game/vfx/element-look';
import { ElementLooks } from '@render/element-look';
import {
  StylizedMaterial,
  WET_DARKEN,
  isStylized,
  patchStylizedShader,
  setStylizedAmbientZones,
  setStylizedLightMasks,
  setStylizedQuality,
  stylizeMaterial,
  stylizedPreset,
  useStylizedPreset,
  wetAlbedoFactor,
} from '@render/materials/index';
import { SPOT_SLOT0, zoneFill } from '@render/light/occlusion';

function wetLook(): CombinedLook {
  const table = loadGameContent().get('element-feedback', 'element-feedback');
  const wet = table.states.find((s) => s.id === 'wet')?.look as ElementLookDef;
  const look = combineLooks([wet]);
  if (look === undefined) throw new Error('no wet look');
  return look;
}

const texture = (): DataTexture => new DataTexture(new Uint8Array(4), 1, 1);

afterEach(() => {
  setStylizedQuality('high');
  useStylizedPreset('day');
});

describe('stylized material (mw-e37.13)', () => {
  it('AC-3: when an object turns wet its stylized albedo drops 20–30 % with a sheen, and reverting clears it', () => {
    const material = new StylizedMaterial({ color: 0x8c8a80 });
    const object = new Group().add(new Mesh(new BoxGeometry(), material));
    const looks = new ElementLooks();
    const look = wetLook();
    expect(look.wetness).toBe(1);

    looks.sync(new Map([[object, look]]), () => 1);
    const mesh = object.children[0] as Mesh;
    const wet = mesh.material as StylizedMaterial;
    expect(wet).not.toBe(material);
    expect(isStylized(wet)).toBe(true);
    expect(wet.wetness).toBe(1);
    // The wet look's own tint is not layered on top: the albedo drop is the wet mask's alone.
    expect(wet.color.getHex()).toBe(material.color.getHex());
    const drop = 1 - wetAlbedoFactor(wet.wetness);
    expect(drop).toBeGreaterThanOrEqual(0.2);
    expect(drop).toBeLessThanOrEqual(0.3);
    expect(drop).toBeCloseTo(WET_DARKEN);
    expect(material.wetness).toBe(0); // the shared original never changes

    looks.sync(new Map(), () => 1);
    expect(mesh.material).toBe(material);
    expect((mesh.material as StylizedMaterial).wetness).toBe(0);
  });

  it('AC-3: the shader darkens the albedo by the wet mask and adds the sheen only where wet', () => {
    const shader = { fragmentShader: ShaderLib.physical.fragmentShader };
    patchStylizedShader(shader);
    const fs = shader.fragmentShader;
    expect(fs).toContain('( 1.0 - vbWetDarken * vbWet )');
    expect(fs).toMatch(/directSpecular \+=.*vbWetSheen \* vbWet;/);
    // The physical direct light is replaced by the ramp, before the lights loop uses it.
    expect(fs.indexOf('#define RE_Direct RE_Direct_Stylized')).toBeLessThan(
      fs.indexOf('vbPunctual = 1.0;'),
    );
    // Point and spot lights stay Lambertian (gameplay light); the key light takes the ramp.
    const point = fs.indexOf('vbPunctual = 1.0;');
    const directional = fs.indexOf('vbPunctual = 0.0;', point);
    const section = (lights: string): number =>
      fs.indexOf(`NUM_${lights}_LIGHTS > 0 ) && defined( RE_Direct )`, point);
    expect(point).toBeGreaterThan(0);
    expect(section('POINT')).toBeGreaterThan(point);
    expect(section('SPOT')).toBeLessThan(directional);
    expect(section('DIR')).toBeGreaterThan(directional);
    // The finish runs before the output is written, the highlight clamp leaving emission out.
    expect(fs.indexOf('vbSurface = min( vbSurface, vbAlbedoMax )')).toBeLessThan(
      fs.indexOf('#include <opaque_fragment>'),
    );
  });

  it('a non-standard program cannot be patched silently', () => {
    expect(() => {
      patchStylizedShader({ fragmentShader: 'void main() {}' });
    }).toThrow(/no #include/);
  });

  it('clones keep the stylized lighting, the wetness, the mask and the extension', () => {
    const extension = { key: 'test', patch: () => undefined };
    const material = new StylizedMaterial({ wetness: 0.5, maskMap: texture(), extension });
    const copy = material.clone();
    expect(copy).toBeInstanceOf(StylizedMaterial);
    expect(copy.wetness).toBe(0.5);
    expect(copy.maskMap).toBe(material.maskMap);
    expect(copy.extension).toBe(extension);
    expect(copy.customProgramCacheKey()).toBe(material.customProgramCacheKey());
    copy.wetness = 1;
    expect(material.wetness).toBe(0.5);
    copy.wetness = 7;
    expect(copy.wetness).toBe(1);
  });

  it('one program per feature set: presets and wetness are uniforms, only a mask or extension changes the key', () => {
    const plain = new StylizedMaterial({ color: 0xff0000 });
    const other = new StylizedMaterial({ color: 0x00ff00, wetness: 1 });
    expect(other.customProgramCacheKey()).toBe(plain.customProgramCacheKey());
    useStylizedPreset('night');
    expect(stylizedPreset()).toBe('night');
    expect(plain.customProgramCacheKey()).toBe(other.customProgramCacheKey());
    const masked = new StylizedMaterial({ maskMap: texture() });
    expect(masked.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
    const before = masked.version;
    masked.maskMap = texture(); // swapping one mask for another keeps the program
    expect(masked.version).toBe(before);
    masked.maskMap = null;
    expect(masked.version).toBeGreaterThan(before);
  });

  it('compiles with the shared and own uniforms, and a mask turns on its define and the uv', () => {
    const material = new StylizedMaterial({ maskMap: texture() });
    const shader = {
      uniforms: {},
      defines: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
    material.onBeforeCompile(shader);
    expect(Object.keys(shader.uniforms)).toEqual(
      expect.arrayContaining(['vbShadowTint', 'vbRimColour', 'vbWetness', 'vbMaskMap']),
    );
    expect(shader.defines).toMatchObject({ USE_VB_MASKMAP: '', USE_UV: '' });
  });

  it('AC-4 (mw-e37.443): the hue-keeping lift is a shared uniform set by the preset, never a new program', () => {
    const material = new StylizedMaterial();
    const key = material.customProgramCacheKey();
    const compile = () => {
      const shader = {
        uniforms: {},
        defines: {},
        vertexShader: ShaderLib.physical.vertexShader,
        fragmentShader: ShaderLib.physical.fragmentShader,
      } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
      material.onBeforeCompile(shader);
      return shader;
    };
    useStylizedPreset('interior');
    const dark = compile();
    const keep = (dark.uniforms as Record<string, { value: number }>)['vbShadowKeepHue'];
    expect(keep?.value).toBe(1);
    expect(dark.fragmentShader).toContain('uniform float vbShadowKeepHue;');
    expect(dark.defines).toEqual({});
    useStylizedPreset('day');
    expect(keep?.value).toBe(0);
    expect(compile().fragmentShader).toBe(dark.fragmentShader);
    expect(material.customProgramCacheKey()).toBe(key);
  });

  it('AC-4 (mw-e37.444): a sim ambient zone darker than its scene scales the drawn fill down inside it', () => {
    const material = new StylizedMaterial();
    const shader = {
      uniforms: {},
      defines: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
    material.onBeforeCompile(shader);
    // The loop room: scene ambient 0.26, the side working behind the gallery's east wall 0.05.
    const fill = zoneFill(0.26, [
      { id: 'side-working', min: { x: 33, y: 0, z: 28 }, max: { x: 37, y: 3, z: 48 }, level: 0.05 },
    ]);
    setStylizedAmbientZones(fill.outside, fill.zones);
    const uniforms = shader.uniforms as Record<string, { value: unknown }>;
    expect(uniforms['vbZoneCount']?.value).toBe(1);
    expect(uniforms['vbZoneOutside']?.value).toBe(1);
    const zone = (uniforms['vbZoneMin']?.value as { w: number; x: number }[])[0];
    expect(zone?.x).toBe(33);
    expect(zone?.w).toBeCloseTo(0.05 / 0.26);
    expect(zone?.w).toBeLessThan(1);
    // The fill is scaled where three has summed it, before light maps, and only there.
    const fs = shader.fragmentShader;
    expect(fs.indexOf('irradiance *= vbFill;')).toBeGreaterThan(
      fs.indexOf('getHemisphereLightIrradiance'),
    );
    expect(fs.indexOf('irradiance *= vbFill;')).toBeLessThan(
      fs.indexOf('#include <lights_fragment_maps>'),
    );
    setStylizedAmbientZones(1, []);
    expect(uniforms['vbZoneCount']?.value).toBe(0);
  });

  it('AC-1 (mw-e37.444): every point and spot light is multiplied by its slot’s mask, with no new program', () => {
    const material = new StylizedMaterial();
    const key = material.customProgramCacheKey();
    const shader = {
      uniforms: {},
      defines: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
    material.onBeforeCompile(shader);
    const fs = shader.fragmentShader;
    // Only for a light that reaches the fragment at all: most fragments are out of most lights'
    // range, and skipping the mask fetch there keeps software GL (CI's e2e) at main's frame time.
    expect(fs).toContain(
      'if ( directLight.visible ) directLight.color *= vbLightMask( UNROLLED_LOOP_INDEX );',
    );
    expect(fs).toContain(
      `directLight.color *= vbLightMask( ${String(SPOT_SLOT0)} + UNROLLED_LOOP_INDEX );`,
    );
    expect(shader.defines).toEqual({});
    expect(material.customProgramCacheKey()).toBe(key);
    const rects = (
      shader.uniforms as Record<string, { value: { x: number; z: number; w: number }[] }>
    )['vbMaskRects']?.value;
    const tex = texture();
    setStylizedLightMasks(tex, [{ x0: -12, z0: -5.5, size: 18 }, null]);
    expect(rects?.[0]).toMatchObject({ x: -12, y: -5.5, z: 1 / 18, w: 1 });
    expect(rects?.[1]?.w).toBe(0);
    // No texture: nothing is masked.
    setStylizedLightMasks(null, [{ x0: 0, z0: 0, size: 1 }]);
    expect(rects?.[0]?.w).toBe(0);
  });

  it('AC-4: Low hides normal maps from the shader and High brings them back', () => {
    const normal = texture();
    const material = new StylizedMaterial({ normalMap: normal });
    expect(material.normalMap).toBe(normal);
    const version = material.version;
    setStylizedQuality('low');
    expect(material.normalMap).toBeNull();
    expect(material.version).toBeGreaterThan(version);
    const madeOnLow = new StylizedMaterial({ normalMap: normal });
    expect(madeOnLow.normalMap).toBeNull();
    expect(madeOnLow.clone().normalMap).toBeNull();
    setStylizedQuality('low'); // no change, no recompile
    setStylizedQuality('high');
    expect(material.normalMap).toBe(normal);
    expect(madeOnLow.normalMap).toBe(normal);
    madeOnLow.setNormalMap(null);
    expect(madeOnLow.normalMap).toBeNull();
  });

  it('a loaded PBR material becomes stylized with its maps; others pass through', () => {
    const map = texture();
    const pbr = new MeshStandardMaterial({ color: 0x336699, map, metalness: 1, roughness: 0.2 });
    const stylized = stylizeMaterial(pbr) as StylizedMaterial;
    expect(isStylized(stylized)).toBe(true);
    expect(stylized.map).toBe(map);
    expect(stylized.color.getHex()).toBe(0x336699);
    expect(stylized.metalness).toBe(0);
    expect(stylizeMaterial(stylized)).toBe(stylized);
    const group = new Group();
    expect(stylizeMaterial(group as never)).toBe(group);
  });
});
