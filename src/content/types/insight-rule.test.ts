import { describe, expect, it } from 'vitest';
import { gameContentSources } from '../game-content.ts';
import { ContentLoadError, loadContent, type ContentSource } from '../loader.ts';
import { contentChecks, contentTypes } from '../registry.ts';
import { describeContent } from '../testing.ts';
import { insightRuleSchema, type InsightRuleDefInput } from './insight-rule.ts';

const rule = (over: Record<string, unknown> = {}): InsightRuleDefInput => ({
  id: 'fixture-insight',
  title: 'x',
  text: 'x',
  trigger: { stimulus: 'cold', target: [{ property: 'wetness', atLeast: 0.5 }] },
  grants: { kind: 'variant', id: 'fixture-variant' },
  ...over,
});
const problems = (value: unknown) =>
  (insightRuleSchema.safeParse(value).error?.issues ?? []).map(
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

describeContent('insight-rule', 'AC-4: every shipped rule triggers on properties alone', (r) => {
  expect(r.trigger.target.length + (r.trigger.change === undefined ? 0 : 1)).toBeGreaterThan(0);
  expect(Object.keys(r.trigger).sort()).toEqual(
    ['change', 'stimulus', 'target', 'withinSeconds'].filter(
      (k) => k !== 'change' || r.trigger.change !== undefined,
    ),
  );
});

describe('insight rule validation (mw-e07.7)', () => {
  it('a valid rule passes and gets its defaults', () => {
    expect(problems(rule())).toEqual([]);
    const parsed = insightRuleSchema.parse(rule({ trigger: { stimulus: 'heat' } }));
    expect(parsed.trigger).toEqual({ stimulus: 'heat', target: [], withinSeconds: 2 });
  });

  it.each(['object', 'entityId', 'objectId', 'spell', 'target-id'])(
    'AC-4: a trigger naming "%s" fails: triggers must use properties',
    (key) => {
      const bad = rule({
        trigger: { stimulus: 'cold', target: [], [key]: 'chaos-room-crate' },
      });
      expect(problems(bad).join('\n')).toContain('triggers must use properties');
    },
  );

  it('AC-4: a condition naming an object, or a property that does not exist, fails', () => {
    const bad = (condition: Record<string, unknown>) =>
      rule({ trigger: { stimulus: 'cold', target: [condition] } });
    expect(problems(bad({ property: 'wetness', atLeast: 1, id: 'crate-1' }))).not.toEqual([]);
    expect(problems(bad({ property: 'crate-1', is: true }))).not.toEqual([]);
  });

  it('a condition needs one test, and "is" stands alone', () => {
    const bad = (condition: Record<string, unknown>) =>
      problems(rule({ trigger: { stimulus: 'cold', target: [condition] } })).join('\n');
    expect(bad({ property: 'wetness' })).toContain('needs "is"');
    expect(bad({ property: 'wetness', is: true, atLeast: 1 })).toContain('cannot be combined');
    expect(bad({ property: 'wetness', atLeast: 2, atMost: 1 })).toContain('nothing could match');
    expect(bad({ property: 'wetness', atLeast: 0.2, atMost: 0.9 })).toBe('');
  });

  it('a trigger without a stimulus fails with the usual message, not the property one', () => {
    const found = problems(rule({ trigger: { target: [] } })).join('\n');
    expect(found).toContain('trigger.stimulus');
    expect(found).not.toContain('triggers must use properties');
  });

  it('a zero or oversized window fails', () => {
    for (const withinSeconds of [0, 31]) {
      expect(problems(rule({ trigger: { stimulus: 'cold', withinSeconds } }))).not.toEqual([]);
    }
  });

  it('a rule granting a spell that is not defined fails to load; a defined one loads', () => {
    const source = (grants: unknown): ContentSource => ({
      path: 'src/content/data/insight-rule/fixture-insight.json',
      text: JSON.stringify(rule({ grants })),
    });
    expect(loadIssues([source({ kind: 'spell', id: 'no-such-spell' })]).join('\n')).toContain(
      'grants spell "no-such-spell"',
    );
    expect(loadIssues([source({ kind: 'spell', id: 'ember' })])).toEqual([]);
    expect(loadIssues([source({ kind: 'verb', id: 'anything' })])).toEqual([]);
  });
});
