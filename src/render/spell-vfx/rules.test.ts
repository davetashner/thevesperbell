import { describe, expect, it } from 'vitest';
import { PULSE_DEPTH, PULSE_SECONDS, pulseDip, ringGrowth, ringScale } from './rules.ts';

describe('spell ring growth (mw-e29.10)', () => {
  it('opens from the centre, eases out and never passes the radius', () => {
    expect(ringGrowth(0, 0.5)).toBe(0);
    expect(ringGrowth(0.25, 0.5)).toBeCloseTo(0.75);
    expect(ringGrowth(0.5, 0.5)).toBe(1);
    expect(ringGrowth(9, 0.5)).toBe(1);
    expect(ringGrowth(-1, 0.5)).toBe(0);
  });

  it('a ring with no grow time is at its full radius at once; reduced motion skips the growth', () => {
    expect(ringGrowth(0, 0)).toBe(1);
    expect(ringScale(0, 0.5, true)).toBe(1);
    expect(ringScale(0, 0.5, false)).toBeGreaterThan(0);
    expect(ringScale(1, 0.5, false)).toBe(1);
  });
});

describe('volume pulse (mw-e06.26)', () => {
  it('AC-4: dips inward at the tick and settles back, never past the radius', () => {
    expect(pulseDip(0, false)).toBeCloseTo(1 - PULSE_DEPTH);
    expect(pulseDip(PULSE_SECONDS / 2, false)).toBeGreaterThan(1 - PULSE_DEPTH);
    expect(pulseDip(PULSE_SECONDS / 2, false)).toBeLessThan(1);
    expect(pulseDip(PULSE_SECONDS, false)).toBe(1);
    expect(pulseDip(Infinity, false)).toBe(1);
    expect(pulseDip(-1, false)).toBe(1);
  });

  it('AC-5: reduced motion never pulses', () => {
    expect(pulseDip(0, true)).toBe(1);
  });
});
