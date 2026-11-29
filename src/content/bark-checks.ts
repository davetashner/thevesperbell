// Load-time check of bark tables (mw-e09.13) against the behaviours that speak them: a transition
// key must name a state at least one of the table's behaviours defines (lines for a state none of
// its speakers can enter are a typo or a stale table; a shared table may hold keys only some reach), and a behaviour speaks at most one table (the sim
// looks a creature's table up by its behaviour). Unknown states and causes fail in the schema
// (types/bark-table.ts); unknown behaviour ids fail as broken references in the loader.

import type { ContentCheck, ContentIssue } from './loader.ts';
import { barkKeyState, type BarkTableDef } from './types/bark-table.ts';
import type { BehaviourDef } from './types/behaviour.ts';

const segment = (key: string): string => key.replaceAll('~', '~0').replaceAll('/', '~1');

/** The content check for bark tables. */
export const checkBarkTables: ContentCheck = (entries) => {
  const behaviours = new Map<string, BehaviourDef>();
  for (const { type, value } of entries) {
    if (type === 'behaviour') behaviours.set(value.id, value as BehaviourDef);
  }
  const speaks = new Map<string, string>();
  const issues: ContentIssue[] = [];
  for (const { type, file, value } of entries) {
    if (type !== 'bark-table') continue;
    const table = value as BarkTableDef;
    table.behaviours.forEach((behaviour, index) => {
      const other = speaks.get(behaviour.id);
      if (other === undefined) {
        speaks.set(behaviour.id, table.id);
        return;
      }
      issues.push({
        file,
        pointer: `/behaviours/${String(index)}`,
        message: `bark-table:${table.id} names behaviour "${behaviour.id}", which already speaks bark-table:${other}`,
      });
    });
    // A missing behaviour is the loader's broken-reference issue; it defines no states here.
    const defs = table.behaviours.flatMap((behaviour) => behaviours.get(behaviour.id) ?? []);
    for (const key of Object.keys(table.lines)) {
      const state = barkKeyState(key);
      if (defs.some((def) => def.states[state] !== undefined)) continue;
      issues.push({
        file,
        pointer: `/lines/${segment(key)}`,
        message: `bark-table:${table.id} has lines for "${key}", but none of its behaviours (${table.behaviours.map((b) => b.id).join(', ')}) defines the ${state} state`,
      });
    }
  }
  return issues;
};
