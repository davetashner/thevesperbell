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
  setStylizedAmbientZones(1, []);
  setStylizedLightMasks(null, []);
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

  it('mw-e37.450 AC-3: a triplanar albedo is one more program, whatever the texture, tile or fade', () => {
    const tri = (tile: number) => ({
      map: { value: texture() },
      tile: { value: tile },
      amount: { value: 0 },
    });
    const extension = { key: 'greybox-grid', patch: () => undefined };
    const plain = new StylizedMaterial({ extension });
    const cobble = new StylizedMaterial({ color: 0x8c8676, extension, triplanar: tri(2) });
    const slate = new StylizedMaterial({ color: 0x5d6470, extension, triplanar: tri(4) });
    expect(cobble.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
    expect(slate.customProgramCacheKey()).toBe(cobble.customProgramCacheKey());
    // Swapping one tileable for another keeps the program; turning it on or off does not.
    const before = plain.version;
    plain.triplanar = tri(2);
    expect(plain.version).toBeGreaterThan(before);
    expect(plain.customProgramCacheKey()).toBe(cobble.customProgramCacheKey());
    const on = plain.version;
    plain.triplanar = tri(3);
    expect(plain.version).toBe(on);
    plain.triplanar = null;
    expect(plain.version).toBeGreaterThan(on);
    // A clone (an element look) shares the uniforms, so it fades in with the original.
    const copy = cobble.clone();
    expect(copy.triplanar).toBe(cobble.triplanar);
    expect(copy.customProgramCacheKey()).toBe(cobble.customProgramCacheKey());
    // What the scene's light needs (mw-e37.444) is compiled into the triplanar program as into any
    // other: textured surfaces still share one program, a different one from the scene without.
    const triKey = cobble.customProgramCacheKey();
    const version = cobble.version;
    setStylizedLightMasks(texture(), []);
    setStylizedAmbientZones(1, [
      { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 }, scale: 0.5 },
    ]);
    expect(cobble.version).toBe(version + 2);
    expect(cobble.customProgramCacheKey()).not.toBe(triKey);
    expect(slate.customProgramCacheKey()).toBe(cobble.customProgramCacheKey());
    expect(cobble.customProgramCacheKey()).not.toBe(
      new StylizedMaterial({ extension }).customProgramCacheKey(),
    );
    const shader = {
      uniforms: {},
      defines: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
    cobble.onBeforeCompile(shader);
    expect(shader.defines).toEqual({ USE_VB_TRIPLANAR: '', VB_ZONES: 1, VB_LIGHT_MASKS: '' });
    setStylizedLightMasks(null, []);
    setStylizedAmbientZones(1, []);
    expect(cobble.customProgramCacheKey()).toBe(triKey);
  });

  it('mw-e37.450 AC-1: the triplanar program projects world position along the face axis, gradients from world space', () => {
    const triplanar = { map: { value: texture() }, tile: { value: 2 }, amount: { value: 1 } };
    const material = new StylizedMaterial({ triplanar });
    const shader = {
      uniforms: {},
      defines: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
    material.onBeforeCompile(shader);
    expect(shader.defines).toMatchObject({ USE_VB_TRIPLANAR: '' });
    expect(shader.defines).not.toHaveProperty('USE_UV');
    expect(shader.uniforms['vbTriMap']).toBe(triplanar.map);
    expect(shader.uniforms['vbTriTile']).toBe(triplanar.tile);
    expect(shader.uniforms['vbTriAmount']).toBe(triplanar.amount);
    expect(shader.vertexShader).toContain(
      'vbTriPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
    );
    // One explicit-level fetch, the level taken from the world-space gradients (textureGrad costs
    // several times more per pixel in software GL: CI's e2e frames slowed by a fifth with it).
    expect(shader.fragmentShader).toContain('textureLod( vbTriMap, vbTriUv, vbTriLod )');
    expect(shader.fragmentShader).toContain('dot( vbTriTx, vbTriTx ), dot( vbTriTy, vbTriTy )');
    expect(shader.fragmentShader).not.toContain('textureGrad(');
    // Before the vertex colour and the palette clamp, so the texture is lit and clamped like any albedo.
    const fs = shader.fragmentShader;
    expect(fs.indexOf('vbTriColour')).toBeLessThan(fs.indexOf('#include <color_fragment>'));
    expect(fs.indexOf('vbTriColour')).toBeLessThan(
      fs.indexOf('clamp( diffuseColor.rgb, vbAlbedoMin'),
    );
    // A material without one compiles none of it.
    const plain = {
      ...shader,
      defines: {},
      uniforms: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    };
    new StylizedMaterial().onBeforeCompile(plain);
    expect(plain.defines).not.toHaveProperty('USE_VB_TRIPLANAR');
    expect(plain.vertexShader).not.toContain('vbTriPos');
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

  /** What a stylized material compiles as things stand: its patched shader, defines and uniforms. */
  const compiled = (material = new StylizedMaterial()) => {
    const shader = {
      uniforms: {},
      defines: {},
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    } as unknown as Parameters<StylizedMaterial['onBeforeCompile']>[0];
    material.onBeforeCompile(shader);
    return {
      fs: shader.fragmentShader,
      defines: shader.defines,
      uniforms: shader.uniforms as Record<string, { value: unknown }>,
    };
  };
  // The loop room: scene ambient 0.26, the side working behind the gallery's east wall 0.05.
  const loopRoomFill = () =>
    zoneFill(0.26, [
      { id: 'side-working', min: { x: 33, y: 0, z: 28 }, max: { x: 37, y: 3, z: 48 }, level: 0.05 },
    ]);

  it('AC-4 (mw-e37.444): a sim ambient zone darker than its scene scales the drawn fill down inside it', () => {
    const fill = loopRoomFill();
    setStylizedAmbientZones(fill.outside, fill.zones);
    const { fs, defines, uniforms } = compiled();
    // The loop is compiled for the scene's zone count: one zone, one pass.
    expect(defines).toEqual({ VB_ZONES: 1 });
    expect(fs).toContain('for ( int z = 0; z < VB_ZONES; z ++ )');
    expect(uniforms['vbZoneOutside']?.value).toBe(1);
    const zone = (uniforms['vbZoneMin']?.value as { w: number; x: number }[])[0];
    expect(zone?.x).toBe(33);
    expect(zone?.w).toBeCloseTo(0.05 / 0.26);
    expect(zone?.w).toBeLessThan(1);
    // The fill is scaled where three has summed it, before light maps, and only there.
    expect(fs.indexOf('irradiance *= vbFill;')).toBeGreaterThan(
      fs.indexOf('getHemisphereLightIrradiance'),
    );
    expect(fs.indexOf('irradiance *= vbFill;')).toBeLessThan(
      fs.indexOf('#include <lights_fragment_maps>'),
    );
  });

  it('AC-1 (mw-e37.444): every point and spot light is multiplied by its slot’s mask', () => {
    const tex = texture();
    setStylizedLightMasks(tex, [{ x0: -12, z0: -5.5, size: 18 }, null]);
    const { fs, defines, uniforms } = compiled();
    expect(defines).toEqual({ VB_LIGHT_MASKS: '' });
    expect(fs).toContain(
      '#ifdef VB_LIGHT_MASKS\n\t\tdirectLight.color *= vbLightMask( UNROLLED_LOOP_INDEX );\n\t\t#endif',
    );
    expect(fs).toContain(
      `#ifdef VB_LIGHT_MASKS\n\t\tdirectLight.color *= vbLightMask( ${String(SPOT_SLOT0)} + UNROLLED_LOOP_INDEX );\n\t\t#endif`,
    );
    const rects = uniforms['vbMaskRects']?.value as { x: number; z: number; w: number }[];
    expect(uniforms['vbLightMasks']?.value).toBe(tex);
    expect(rects[0]).toMatchObject({ x: -12, y: -5.5, z: 1 / 18, w: 1 });
    // A light no wall cuts into has no rect: the shader skips its fetch.
    expect(rects[1]?.w).toBe(0);
    // No texture: nothing is masked.
    setStylizedLightMasks(null, [{ x0: 0, z0: 0, size: 1 }]);
    expect(rects[0]?.w).toBe(0);
  });

  it('mw-e37.444: a scene compiles only the zone loop and the light masks it uses, and never shares a program across that', () => {
    // No zones, no masked lights (most scenes): no define, and the plain key.
    const material = new StylizedMaterial();
    const plainKey = material.customProgramCacheKey();
    expect(compiled(material).defines).toEqual({});
    // Every use of a mask or a zone in the source sits under its define, so none of it compiles.
    const { fs } = compiled(material);
    const guarded = (name: string): boolean => {
      let depth = 0;
      for (const line of fs.split('\n')) {
        const text = line.trim();
        if (/^#if.*\b(VB_LIGHT_MASKS|VB_ZONES)\b/.test(text)) depth++;
        else if (depth > 0 && text.startsWith('#if')) depth++;
        else if (depth > 0 && text.startsWith('#endif')) depth--;
        else if (depth === 0 && !text.startsWith('//') && text.includes(name)) return false;
      }
      return true;
    };
    for (const name of [
      'vbLightMask',
      'vbMaskRects',
      'vbZoneMin',
      'vbZoneMax',
      'vbFill',
      'vbProbe',
      'vbPlan',
    ]) {
      expect(fs).toContain(name);
      expect(guarded(name), name).toBe(true);
    }

    // Zones: the count is the define and part of the key; live materials take the new program.
    const version = material.version;
    const fill = loopRoomFill();
    setStylizedAmbientZones(fill.outside, fill.zones);
    expect(material.version).toBe(version + 1);
    const zoneKey = material.customProgramCacheKey();
    expect(zoneKey).not.toBe(plainKey);
    expect(compiled(material).defines).toEqual({ VB_ZONES: 1 });
    // The same count again (a zone moved, the clock relit the scene): the same program, no recompile.
    setStylizedAmbientZones(0.5, fill.zones);
    expect(material.version).toBe(version + 1);
    setStylizedAmbientZones(1, [...fill.zones, ...fill.zones]);
    expect(material.version).toBe(version + 2);
    expect(compiled(material).defines).toEqual({ VB_ZONES: 2 });
    expect(material.customProgramCacheKey()).not.toBe(zoneKey);

    // Light masks: on with a texture, off without; each way is one recompile, and its own key.
    const bothOff = material.customProgramCacheKey();
    const tex = texture();
    setStylizedLightMasks(tex, [{ x0: 0, z0: 0, size: 1 }]);
    expect(material.version).toBe(version + 3);
    setStylizedLightMasks(tex, []);
    expect(material.version).toBe(version + 3);
    expect(compiled(material).defines).toEqual({ VB_ZONES: 2, VB_LIGHT_MASKS: '' });
    expect(material.customProgramCacheKey()).not.toBe(bothOff);
    // A material made now (the next area's) is keyed the same way, so the two can share a program.
    expect(new StylizedMaterial().customProgramCacheKey()).toBe(material.customProgramCacheKey());

    // The area ends (its view and light rig reset both): back to the plain program.
    setStylizedAmbientZones(1, []);
    setStylizedLightMasks(null, []);
    expect(material.version).toBe(version + 5);
    expect(material.customProgramCacheKey()).toBe(plainKey);
    expect(compiled(material).defines).toEqual({});
    // With an ORM mask bound the defines add up.
    setStylizedLightMasks(tex, []);
    expect(compiled(new StylizedMaterial({ maskMap: texture() })).defines).toEqual({
      USE_VB_MASKMAP: '',
      USE_UV: '',
      VB_LIGHT_MASKS: '',
    });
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
