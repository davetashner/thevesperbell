import { describe, expect, it } from 'vitest';
import {
  LIGHTING_PRESETS,
  PALETTE,
  STYLIZED_PRESETS,
  WET_DARKEN,
  clampAlbedo,
  hexToLinear,
  isLightingPreset,
  luminance,
  presetForKeyLight,
  rampLevel,
  shadeStylized,
  srgbToLinear,
  type StylizedParams,
  wetAlbedoFactor,
} from './presets.ts';

describe('stylized material parameters (mw-e37.13)', () => {
  it('the ramp has three soft bands: shadow, middle and lit, each flat away from its edges', () => {
    for (const preset of LIGHTING_PRESETS) {
      const params = STYLIZED_PRESETS[preset];
      const [shadow, mid, lit] = params.bandLevels;
      expect(rampLevel(-1, params)).toBeCloseTo(shadow);
      expect(rampLevel((params.bandEdges[0] + params.bandEdges[1]) / 2, params)).toBeCloseTo(mid);
      expect(rampLevel(1, params)).toBeCloseTo(lit);
      // Monotonic and soft: no step jumps more than a band over a 0.01 move in N·L.
      let last = rampLevel(-1, params);
      for (let x = -1; x <= 1; x += 0.01) {
        const level = rampLevel(x, params);
        expect(level).toBeGreaterThanOrEqual(last - 1e-9);
        expect(level - last).toBeLessThan(0.1);
        last = level;
      }
    }
  });

  it('AC-3: a wet surface keeps 70–80 % of its albedo; dry keeps all of it; out-of-range is clamped', () => {
    expect(WET_DARKEN).toBeGreaterThanOrEqual(0.2);
    expect(WET_DARKEN).toBeLessThanOrEqual(0.3);
    expect(wetAlbedoFactor(1)).toBeCloseTo(1 - WET_DARKEN);
    expect(wetAlbedoFactor(0)).toBe(1);
    expect(wetAlbedoFactor(3)).toBeCloseTo(1 - WET_DARKEN);
    expect(wetAlbedoFactor(-1)).toBe(1);
  });

  it('AC-5: pure black and pure white albedo are held between ink and cream, never black or white', () => {
    const black = clampAlbedo([0, 0, 0]);
    const white = clampAlbedo([1, 1, 1]);
    expect(black).toEqual(hexToLinear(PALETTE.ink));
    expect(white).toEqual(hexToLinear(PALETTE.cream));
    expect(Math.min(...black)).toBeGreaterThan(0);
    expect(Math.max(...white.slice(1))).toBeLessThan(1);
    expect(clampAlbedo([0.2, 0.2, 0.2])).toEqual([0.2, 0.2, 0.2]);
  });

  it('every preset tints shadows toward dusk (blue-violet, never neutral) and lifts them', () => {
    for (const preset of LIGHTING_PRESETS) {
      const params = STYLIZED_PRESETS[preset];
      const [r, g, b] = hexToLinear(params.shadowTint);
      expect(b).toBeGreaterThan(r);
      expect(b).toBeGreaterThan(g);
      expect(params.shadowLift).toBeGreaterThan(0);
      expect(params.shadowHue).toBeGreaterThan(0);
    }
  });

  it('converts sRGB to linear at both ends of the curve, and names the presets', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(0.02)).toBeCloseTo(0.02 / 12.92);
    expect(srgbToLinear(1)).toBeCloseTo(1);
    expect(isLightingPreset('golden-hour')).toBe(true);
    expect(isLightingPreset('noon')).toBe(false);
  });

  it('picks interior without a key light, night under moonlight and day under the sun', () => {
    expect(presetForKeyLight(null)).toBe('interior');
    expect(presetForKeyLight(0.08)).toBe('night');
    expect(presetForKeyLight(0.9)).toBe('day');
  });
});

/** A hemisphere fill as the greybox draws it for sim ambient `level` (sky #C4D2EC, ground #3A3228). */
function fill(level: number, upness: number): [number, number, number] {
  const sky = hexToLinear(0xc4d2ec);
  const ground = hexToLinear(0x3a3228);
  const intensity = (3.5 * level) / luminance(sky);
  const w = 0.5 + 0.5 * upness;
  return [0, 1, 2].map(
    (i) => ((ground[i] ?? 0) + ((sky[i] ?? 0) - (ground[i] ?? 0)) * w) * intensity,
  ) as [number, number, number];
}

/** Hue angle (degrees) of a linear colour, from its sRGB channels. */
function hue([r, g, b]: readonly [number, number, number]): number {
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
}

describe('dark rooms keep their characters (mw-e37.443)', () => {
  const interior = STYLIZED_PRESETS.interior;
  const bark = hexToLinear(0x5a3e2b);
  const leaf = hexToLinear(0x6b8f4e);
  const floor = hexToLinear(0x8c8676);
  const wall = hexToLinear(0x5d6470);
  const wall0 = { ...interior, shadowKeepHue: 0 } satisfies StylizedParams;

  it('AC-1: a character lit only by the interior fill has a luminance ratio of at least 1.5:1 against a floor of the same lighting', () => {
    // The stealth course's dark room: scene ambient 0.35, no key light, so the interior preset.
    for (const level of [0.35, 0.1, 0.03]) {
      // The character stands (its sides face the horizon); the floor faces the sky fill.
      const light = fill(level, 0);
      const ground = luminance(shadeStylized(floor, fill(level, 1), interior));
      for (const character of [bark, leaf]) {
        const body = luminance(shadeStylized(character, light, interior));
        expect(Math.max(body, ground) / Math.min(body, ground)).toBeGreaterThanOrEqual(1.5);
      }
    }
  });

  it('AC-1: under the interior fill a brown body stays brown and a green one green, not dusk-blue like the wall', () => {
    const light = fill(0.35, 0);
    const brown = shadeStylized(bark, light, interior);
    const green = shadeStylized(leaf, light, interior);
    const stone = shadeStylized(wall, light, interior);
    // Brown: red leads blue. Green: green leads both. The wall leans blue.
    expect(brown[0]).toBeGreaterThan(brown[2]);
    expect(green[1]).toBeGreaterThan(Math.max(green[0], green[2]));
    expect(stone[2]).toBeGreaterThan(stone[0]);
    // The hue is within 25° of the plainly lit albedo's; the old tint-flooded lift turned it to violet.
    const plain = (albedo: [number, number, number]) =>
      light.map((e, i) => e * (albedo[i] ?? 0)) as typeof albedo;
    expect(Math.abs(hue(brown) - hue(plain(bark)))).toBeLessThan(25);
    expect(Math.abs(hue(shadeStylized(bark, light, wall0)) - hue(plain(bark)))).toBeGreaterThan(90);
  });

  it('AC-1: the lift keeps the brightness it always had, so a dark room is no brighter', () => {
    for (const level of [0.35, 0.03]) {
      for (const albedo of [bark, leaf, floor, wall, hexToLinear(PALETTE.ink)]) {
        const now = luminance(shadeStylized(albedo, fill(level, 0), interior));
        const before = luminance(shadeStylized(albedo, fill(level, 0), wall0));
        // Never brighter, and within 5 % (the lift now matches luminance, not each channel).
        expect(now).toBeLessThanOrEqual(before * 1.0001);
        expect(now).toBeGreaterThan(before * 0.95);
      }
    }
    // No fill, no light: black stays black (nothing divides by zero).
    expect(shadeStylized(bark, [0, 0, 0], interior)).toEqual([0, 0, 0]);
  });

  it('AC-3: a fully lit character is shaded exactly as before; only the dark end changes', () => {
    const sun: [number, number, number] = [0.3, 0.25, 0.2];
    for (const preset of LIGHTING_PRESETS) {
      const params = STYLIZED_PRESETS[preset];
      const flat = { ...params, shadowKeepHue: 0 };
      expect(shadeStylized(bark, fill(0.35, 0), params, 1, sun)).toEqual(
        shadeStylized(bark, fill(0.35, 0), flat, 1, sun),
      );
    }
    // The daylight presets keep the tint-flooded lift (dusk shadows outdoors are unchanged).
    for (const preset of ['dawn', 'day', 'golden-hour', 'dusk'] as const) {
      expect(STYLIZED_PRESETS[preset].shadowKeepHue).toBe(0);
    }
    expect(STYLIZED_PRESETS.interior.shadowKeepHue).toBe(1);
    expect(STYLIZED_PRESETS.night.shadowKeepHue).toBeGreaterThan(0);
  });

  it('a lit surface never passes cream', () => {
    const blaze = shadeStylized([1, 1, 1], [40, 40, 40], interior, 1, [5, 5, 5]);
    expect(blaze).toEqual(hexToLinear(PALETTE.cream));
  });
});
