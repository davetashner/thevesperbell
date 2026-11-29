import { describe, expect, it } from 'vitest';
import { holds, isDomProbe, readProbe, readProbes, showValue } from './probes';

const dataset = {
  scene: 'combat-sandbox',
  player: JSON.stringify({ tick: 12, position: { x: 1.5, y: 0, z: -3 }, grounded: true }),
  frameData: JSON.stringify({
    fighters: [
      null,
      { role: 'attacker', phase: 'startup' },
      { role: 'player', phase: 'idle', entity: 7 },
    ],
  }),
  'dom:[role="meter"].stamina@aria-valuenow': '37',
  'dom:.title': 'The Vesper Bell',
};

describe('probe paths', () => {
  it('reads fields, array indexes and field=value picks out of the published JSON', () => {
    expect(readProbe(dataset, 'player.tick')).toBe(12);
    expect(readProbe(dataset, 'player.position.z')).toBe(-3);
    expect(readProbe(dataset, 'player')).toMatchObject({ grounded: true });
    expect(readProbe(dataset, 'frameData.fighters.1.phase')).toBe('startup');
    expect(readProbe(dataset, 'frameData.fighters.role=player.phase')).toBe('idle');
    expect(readProbe(dataset, 'frameData.fighters.entity=7.role')).toBe('player');
    // An attribute that is not JSON is its text.
    expect(readProbe(dataset, 'scene')).toBe('combat-sandbox');
  });

  it('is undefined when any part is missing', () => {
    expect(readProbe(dataset, 'nothing.here')).toBeUndefined();
    expect(readProbe(dataset, '')).toBeUndefined();
    expect(readProbe(dataset, 'player.velocity.x')).toBeUndefined();
    expect(readProbe(dataset, 'player.tick.more')).toBeUndefined();
    expect(readProbe(dataset, 'frameData.fighters.role=dummy.phase')).toBeUndefined();
    expect(readProbe(dataset, 'frameData.fighters.0.phase')).toBeUndefined();
  });

  it('reads dom: probes whole, as a number when they are one', () => {
    expect(isDomProbe('dom:.x')).toBe(true);
    expect(isDomProbe('player.tick')).toBe(false);
    expect(readProbe(dataset, 'dom:[role="meter"].stamina@aria-valuenow')).toBe(37);
    expect(readProbe(dataset, 'dom:.title')).toBe('The Vesper Bell');
    expect(readProbe(dataset, 'dom:.missing')).toBeUndefined();
  });

  it('reads the named probes of a script, null when missing', () => {
    expect(readProbes(dataset, { tick: 'player.tick', gone: 'ai.agents' })).toEqual({
      tick: 12,
      gone: null,
    });
  });
});

describe('conditions', () => {
  it('compares', () => {
    expect(holds({ op: '==', value: 'idle' }, 'idle')).toBe(true);
    expect(holds({ op: '==', value: 'idle' }, 'startup')).toBe(false);
    expect(holds({ op: '!=', value: 'idle' }, 'startup')).toBe(true);
    expect(holds({ op: '<', value: 5 }, 4)).toBe(true);
    expect(holds({ op: '<', value: 5 }, 5)).toBe(false);
    expect(holds({ op: '<=', value: 5 }, 5)).toBe(true);
    expect(holds({ op: '>', value: 5 }, 6)).toBe(true);
    expect(holds({ op: '>=', value: 5 }, 5)).toBe(true);
    expect(holds({ op: '>=', value: 5 }, 4)).toBe(false);
    // Ordering needs numbers on both sides.
    expect(holds({ op: '>', value: 5 }, '6')).toBe(false);
    expect(holds({ op: '>', value: 'a' }, 6)).toBe(false);
    expect(holds({ op: '<', value: 5 }, undefined)).toBe(false);
  });

  it('tests presence and membership', () => {
    expect(holds({ op: 'exists' }, 0)).toBe(true);
    expect(holds({ op: 'exists' }, null)).toBe(false);
    expect(holds({ op: 'exists' }, undefined)).toBe(false);
    expect(holds({ op: 'includes', value: 'loop' }, 'breath-loop')).toBe(true);
    expect(holds({ op: 'includes', value: 'b' }, ['a', 'b'])).toBe(true);
    expect(holds({ op: 'includes', value: 'c' }, ['a', 'b'])).toBe(false);
    expect(holds({ op: 'includes', value: 'c' }, 12)).toBe(false);
  });

  it('shows values briefly', () => {
    expect(showValue(64.66667)).toBe('64.67');
    expect(showValue('idle')).toBe('idle');
    expect(showValue(null)).toBe('null');
    expect(showValue([1, 2])).toBe('[1,2]');
    expect(showValue(undefined)).toBe('undefined');
  });
});
