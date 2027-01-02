import { describe, expect, it } from 'vitest';
import { applyWaivers, DEFAULT_WAIVERS, parseWaivers } from './waivers.ts';

describe('waivers', () => {
  it('loads the repository default waivers and parses custom waiver files', () => {
    expect(DEFAULT_WAIVERS.length).toBeGreaterThan(0);
    const custom = parseWaivers(
      JSON.stringify({
        waivers: [
          {
            rule: 'texture:ktx2',
            matches: ['public/assets/vfx/vfx-*.png', 'public/assets/door/door-a.webp'],
            reason: 'placeholder pack',
            bead: 'mw-e37.8',
          },
        ],
      }),
    );
    expect(custom).toHaveLength(2);
  });

  it('partitions active issues, waived issues, and stale waivers for both exact and glob matches', () => {
    const waivers = parseWaivers(
      JSON.stringify({
        waivers: [
          {
            rule: 'texture:ktx2',
            matches: ['public/assets/vfx/vfx-*.png', 'public/assets/door/door-a.webp'],
            reason: 'legacy pack',
            bead: 'mw-e37.8',
          },
          {
            rule: 'naming:prefix',
            matches: ['old-unused-01'],
            reason: 'already fixed',
            bead: 'mw-e37.7',
          },
        ],
      }),
    );

    const partitioned = applyWaivers(
      [
        { rule: 'texture:ktx2', target: 'public/assets/vfx/vfx-ring-01.png', message: 'not ktx2' },
        { rule: 'texture:ktx2', target: 'public/assets/door/door-a.webp', message: 'not ktx2' },
        { rule: 'naming:prefix', target: 'bad-new-01', message: 'bad prefix' },
      ],
      waivers,
    );

    expect(partitioned.active).toEqual([
      { rule: 'naming:prefix', target: 'bad-new-01', message: 'bad prefix' },
    ]);
    expect(partitioned.waived).toHaveLength(2);
    expect(partitioned.waived[0]?.bead).toBe('mw-e37.8');
    expect(partitioned.staleWaivers).toEqual([
      { rule: 'naming:prefix', match: 'old-unused-01', bead: 'mw-e37.7' },
    ]);
  });
});
