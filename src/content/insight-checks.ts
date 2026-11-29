// Load-time insight rule checks (mw-e07.7): an insight that grants a whole spell must name a spell
// that exists, so a typo cannot reward the player with nothing.

import type { ContentCheck, ContentIssue } from './loader.ts';
import type { InsightRuleDef } from './types/insight-rule.ts';

/** Fails an insight rule granting a `spell` that is not a defined spell. */
export const checkInsightRules: ContentCheck = (entries) => {
  const spells = new Set<string>();
  for (const { type, value } of entries) if (type === 'spell') spells.add(value.id);
  const issues: ContentIssue[] = [];
  for (const { type, file, value } of entries) {
    if (type !== 'insight-rule') continue;
    const rule = value as InsightRuleDef;
    if (rule.grants.kind === 'spell' && !spells.has(rule.grants.id)) {
      issues.push({
        file,
        pointer: '/grants/id',
        message: `insight-rule:${rule.id} grants spell "${rule.grants.id}", which is not a defined spell`,
      });
    }
  }
  return issues;
};
