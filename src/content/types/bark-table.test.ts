// The bark-table schema (mw-e09.13): keys are an alert state, alone or with a bark cause; lines are
// weighted; the shipped tables load and every key resolves.
import { describe, expect, it } from 'vitest';
import { serializeContent } from '../schema.ts';
import { describeContent } from '../testing.ts';
import {
  BARK_CAUSES,
  BARK_MAX_LENGTH,
  barkKeyState,
  barkTableSchema,
  DEFAULT_BARK_COOLDOWN_S,
  DEFAULT_BARK_HEARING_RANGE_M,
  type BarkTableDefInput,
} from './bark-table.ts';
import { ALERT_STATES } from './behaviour.ts';

const valid = {
  id: 'test-barks',
  notes: 'A table for tests.',
  behaviours: ['guard'],
  lines: {
    'suspicious.heard': [{ text: "Who's there?", weight: 3 }, { text: 'Hm?' }],
    unaware: [{ text: 'Must be rats.' }],
  },
} satisfies BarkTableDefInput;

const problems = (value: unknown) =>
  (barkTableSchema.safeParse(value).error?.issues ?? []).map(
    (i) => `${i.path.join('.')}: ${i.message}`,
  );

describe('bark-table schema (mw-e09.13)', () => {
  it('accepts a table, filling the cooldown, hearing range and line weights', () => {
    const table = barkTableSchema.parse(valid);
    expect(table.cooldownS).toBe(DEFAULT_BARK_COOLDOWN_S);
    expect(table.hearingRangeM).toBe(DEFAULT_BARK_HEARING_RANGE_M);
    expect(table.urgent).toEqual([]);
    expect(table.lines['suspicious.heard']).toEqual([
      { text: "Who's there?", weight: 3 },
      { text: 'Hm?', weight: 1 },
    ]);
    expect(table.behaviours.map(String)).toEqual(['behaviour:guard']);
    // A loaded table writes back as its content file.
    expect(barkTableSchema.parse(JSON.parse(serializeContent(table)))).toEqual(table);
  });

  it('accepts every alert state alone and with every cause', () => {
    const lines: Record<string, { text: string }[]> = {};
    for (const state of ALERT_STATES) {
      lines[state] = [{ text: 'Hm.' }];
      for (const cause of BARK_CAUSES) lines[`${state}.${cause}`] = [{ text: 'Hm.' }];
    }
    expect(problems({ ...valid, lines })).toEqual([]);
    expect(barkKeyState('suspicious.heard')).toBe('suspicious');
    expect(barkKeyState('combat')).toBe('combat');
  });

  it('AC-5: a table with an unknown transition key fails validation, naming the key', () => {
    const withKey = (key: string) =>
      problems({ ...valid, lines: { ...valid.lines, [key]: [{ text: 'Hm.' }] } });
    // An unknown state, an unknown cause, a from>to form and stray punctuation.
    for (const key of [
      'startled',
      'startled.heard',
      'suspicious.smelled',
      'unaware>suspicious',
      'suspicious.',
      'suspicious.heard.twice',
      'Suspicious',
      '',
    ]) {
      const found = withKey(key);
      expect(found, key).toHaveLength(1);
      expect(found[0], key).toContain(`lines.${key}`);
      expect(found[0], key).toContain('Invalid key');
    }
  });

  it('rejects empty line lists, bad weights, long lines and bad numbers', () => {
    const withLines = (list: unknown) => problems({ ...valid, lines: { unaware: list } });
    expect(withLines([])).toHaveLength(1);
    expect(withLines([{ text: '' }])).toHaveLength(1);
    expect(withLines([{ text: 'x'.repeat(BARK_MAX_LENGTH + 1) }])).toHaveLength(1);
    expect(withLines([{ text: 'x'.repeat(BARK_MAX_LENGTH) }])).toEqual([]);
    expect(withLines([{ text: 'Hm.', weight: 0 }])).toHaveLength(1);
    expect(withLines([{ text: 'Hm.', weight: 1.5 }])).toHaveLength(1);
    expect(withLines([{ text: 'Hm.', voice: 'gruff' }])).toHaveLength(1);
    expect(problems({ ...valid, behaviours: [] })).toHaveLength(1);
    expect(problems({ ...valid, cooldownS: -1 })).toHaveLength(1);
    expect(problems({ ...valid, cooldownS: 0 })).toEqual([]);
    expect(problems({ ...valid, hearingRangeM: 0 })).toHaveLength(1);
    expect(problems({ ...valid, urgent: ['alerted', 'combat'] })).toEqual([]);
    expect(problems({ ...valid, urgent: ['startled'] })).toHaveLength(1);
  });
});

describeContent('bark-table', 'every key has lines a speaker can reach', (table, content) => {
  expect(Object.keys(table.lines).length).toBeGreaterThan(0);
  const speakers = table.behaviours.map((behaviour) => content.resolve(behaviour));
  for (const key of Object.keys(table.lines)) {
    const state = barkKeyState(key);
    expect(
      speakers.some((def) => def.states[state] !== undefined),
      key,
    ).toBe(true);
  }
  // No line twice under one key (a weight says that).
  for (const [key, lines] of Object.entries(table.lines)) {
    expect(new Set(lines.map((l) => l.text)).size, key).toBe(lines.length);
  }
});
