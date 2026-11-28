// Load-time miscast table checks (mw-e06.13): the schema sees status ids as strings, but only after
// every file has parsed can it tell that a `status` op names a defined status, and that each school
// has one table (two would make the draw ambiguous).

import type { ContentCheck, ContentIssue } from './loader.ts';
import type { MiscastTableDef } from './types/miscast-table.ts';

/** Fails a miscast `status` op naming an undefined status, and a school with two tables. */
export const checkMiscastTables: ContentCheck = (entries) => {
  const statuses = new Set<string>();
  for (const { type, value } of entries) if (type === 'status') statuses.add(value.id);
  const issues: ContentIssue[] = [];
  const bySchool = new Map<string, string>();
  for (const { type, file, value } of entries) {
    if (type !== 'miscast-table') continue;
    const table = value as MiscastTableDef;
    const first = bySchool.get(table.school);
    if (first !== undefined) {
      issues.push({
        file,
        pointer: '/school',
        message: `miscast-table:${table.id} is the second table for school "${table.school}" (${first} is the first)`,
      });
    }
    bySchool.set(table.school, table.id);
    table.outcomes.forEach((outcome, i) => {
      outcome.effects.forEach((effect, j) => {
        if (effect.op !== 'status' || statuses.has(effect.status)) return;
        issues.push({
          file,
          pointer: `/outcomes/${String(i)}/effects/${String(j)}/status`,
          message: `miscast-table:${table.id} outcome "${outcome.id}" applies status "${effect.status}", which is not a defined status`,
        });
      });
    });
  }
  return issues;
};
