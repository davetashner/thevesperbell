import { describe, expect, it } from 'vitest';
import { gameContentSources } from '../game-content.ts';
import { ContentLoadError, loadContent, type ContentSource } from '../loader.ts';
import { contentChecks, contentTypes } from '../registry.ts';
import { describeContent } from '../testing.ts';
import { miscastTableSchema, type MiscastTableDefInput } from './miscast-table.ts';

const noise = { op: 'noise', phase: 'release', loudness: 80 };
const outcome = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  weight: 1,
  bands: ['low', 'mid', 'high'],
  effects: [noise],
  vfxCue: `vfx-miscast-${id}`,
  sfxCue: `sfx-miscast-${id}`,
  notes: 'x',
  ...over,
});
const table = (over: Record<string, unknown> = {}): MiscastTableDefInput =>
  ({
    id: 'fixture-miscast',
    school: 'frost',
    notes: 'x',
    outcomes: [outcome('a')],
    ...over,
  }) as MiscastTableDefInput;
const problems = (value: unknown) =>
  (miscastTableSchema.safeParse(value).error?.issues ?? []).map(
    (i) => `${i.path.join('.')}: ${i.message}`,
  );

function loadIssues(extra: readonly ContentSource[]): string[] {
  try {
    loadContent(contentTypes, [...gameContentSources(), ...extra], contentChecks);
  } catch (error) {
    if (!(error instanceof ContentLoadError)) throw error;
    return error.issues.map((i) => `${i.file}#${i.pointer}: ${i.message}`);
  }
  return [];
}
const source = (value: unknown, name = 'fixture-miscast'): ContentSource => ({
  path: `src/content/data/miscast-table/${name}.json`,
  text: JSON.stringify(value),
});

describeContent('miscast-table', 'AC-4: validates and names a table for its school', (t) => {
  expect(t.outcomes.length).toBeGreaterThan(0);
  expect(t.id).toBe(`miscast-${t.school}`);
});

describe('miscast table validation (mw-e06.13)', () => {
  it('a valid table passes', () => {
    expect(problems(table())).toEqual([]);
  });

  it('AC-4: weights that sum to 0 fail', () => {
    expect(problems(table({ outcomes: [outcome('a', { weight: 0 })] })).join('\n')).toContain(
      'weights sum to 0',
    );
  });

  it('AC-4: a band no weighted outcome can fill fails', () => {
    const found = problems(
      table({ outcomes: [outcome('a', { bands: ['low'] }), outcome('b', { weight: 0 })] }),
    );
    expect(found.join('\n')).toContain('"mid" band');
    expect(found.join('\n')).toContain('"high" band');
  });

  it('AC-4: an unknown op fails, and so does an op a miscast may not use', () => {
    expect(
      problems(table({ outcomes: [outcome('a', { effects: [{ op: 'explode' }] })] })).length,
    ).toBeGreaterThan(0);
    const summon = { op: 'summon', creature: 'ghost', duration: 5, count: 1, maxActive: 1 };
    expect(
      problems(table({ outcomes: [outcome('a', { effects: [summon] })] })).join('\n'),
    ).toContain('a miscast cannot use op "summon"');
  });

  it('rejects a repeated outcome id, a repeated band, an unknown school and a bad cue', () => {
    expect(problems(table({ outcomes: [outcome('a'), outcome('a')] })).join('\n')).toContain(
      'listed twice',
    );
    expect(
      problems(table({ outcomes: [outcome('a', { bands: ['low', 'low', 'mid', 'high'] })] })).join(
        '\n',
      ),
    ).toContain('lists a band twice');
    expect(problems(table({ school: 'cheese' })).length).toBeGreaterThan(0);
    expect(
      problems(table({ outcomes: [outcome('a', { vfxCue: 'boom' })] })).length,
    ).toBeGreaterThan(0);
  });

  it('AC-4: a status op naming an undefined status fails the load, naming table and status', () => {
    const bad = table({
      outcomes: [
        outcome('a', { effects: [{ op: 'status', status: 'rotted', duration: 5, stacks: 1 }] }),
      ],
    });
    const found = loadIssues([source(bad)]).filter((m) => m.includes('not a defined status'));
    expect(found).toEqual([
      expect.stringContaining('miscast-table:fixture-miscast outcome "a" applies status "rotted"'),
    ]);
    const good = table({
      outcomes: [
        outcome('a', { effects: [{ op: 'status', status: 'rooted', duration: 5, stacks: 1 }] }),
      ],
    });
    expect(loadIssues([source(good)])).toEqual([]);
  });

  it('a second table for one school fails the load', () => {
    const found = loadIssues([source(table({ school: 'fire' }), 'second-fire')]).filter((m) =>
      m.includes('second table'),
    );
    expect(found).toHaveLength(1);
  });
});
