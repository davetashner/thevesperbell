// Audited waiver parsing and matching for pre-existing legacy asset exceptions (mw-e37.2).
import { z } from 'zod';
import {
  VALIDATION_RULES,
  type StaleWaiver,
  type ValidationIssue,
  type WaivedIssue,
  type WaiverEntry,
} from './types.ts';
import defaultWaiversJson from './waivers.json' with { type: 'json' };

const waiverGroupSchema = z.strictObject({
  rule: z.enum(VALIDATION_RULES),
  matches: z.array(z.string().min(1)).min(1),
  reason: z.string().min(1),
  bead: z.string().regex(/^mw-[a-z0-9.]+$/, 'bead id must look like mw-e37.2'),
});

const waiversFileSchema = z.strictObject({
  $comment: z.string().optional(),
  waivers: z.array(waiverGroupSchema),
});

function flattenGroups(groups: readonly z.infer<typeof waiverGroupSchema>[]): WaiverEntry[] {
  return groups.flatMap((group) =>
    group.matches.map((match) => ({
      rule: group.rule,
      match,
      reason: group.reason,
      bead: group.bead,
    })),
  );
}

export const DEFAULT_WAIVERS: readonly WaiverEntry[] = flattenGroups(
  waiversFileSchema.parse(defaultWaiversJson).waivers,
);

export function parseWaivers(json: string): WaiverEntry[] {
  return flattenGroups(waiversFileSchema.parse(JSON.parse(json)).waivers);
}

function matchesPattern(pattern: string, target: string): boolean {
  if (!pattern.includes('*')) return pattern === target;
  const re = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  return re.test(target);
}

export interface WaiverPartition {
  readonly active: readonly ValidationIssue[];
  readonly waived: readonly WaivedIssue[];
  readonly staleWaivers: readonly StaleWaiver[];
}

/** Splits issues into active errors and waived items, reporting any waiver that matched nothing. */
export function applyWaivers(
  issues: readonly ValidationIssue[],
  waivers: readonly WaiverEntry[],
): WaiverPartition {
  const used = new Set<number>();
  const active: ValidationIssue[] = [];
  const waived: WaivedIssue[] = [];
  for (const issue of issues) {
    let matchedIdx = -1;
    let matchedWaiver: WaiverEntry | undefined;
    for (const [idx, waiver] of waivers.entries()) {
      if (waiver.rule === issue.rule && matchesPattern(waiver.match, issue.target)) {
        matchedIdx = idx;
        matchedWaiver = waiver;
        break;
      }
    }
    if (matchedWaiver === undefined) {
      active.push(issue);
    } else {
      used.add(matchedIdx);
      waived.push({ ...issue, bead: matchedWaiver.bead, reason: matchedWaiver.reason });
    }
  }
  const staleWaivers: StaleWaiver[] = waivers
    .filter((_, idx) => !used.has(idx))
    .map((w) => ({ rule: w.rule, match: w.match, bead: w.bead }));
  return { active, waived, staleWaivers };
}
