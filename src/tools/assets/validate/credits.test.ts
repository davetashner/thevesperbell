import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CREDITS_PATH,
  extractRowId,
  findCreditRow,
  isProceduralSource,
  parseCreditsTable,
  validateCreditRows,
  validateRuntimeCredits,
} from './credits.ts';

const HEADER = `| Asset id | Type | Source | Tier | Date | Licence | Terms / URL | Author / attribution | Prompt file | Placeholder |
|---|---|---|---|---|---|---|---|---|---|`;

describe('CREDITS parsing and validation', () => {
  it('extracts asset id from backtick spans or leading word', () => {
    expect(extractRowId('`vfx-*` — placeholder pack')).toBe('vfx-*');
    expect(extractRowId('model-prop-crate-01 (note)')).toBe('model-prop-crate-01');
  });

  it('AC-2: fails runtime assets missing a CREDITS row or using a disallowed licence like CC-BY-NC-4.0', () => {
    const md = `${HEADER}
| model-creature-minotaur-01 | model | generated:tripo/v3 | Free | 2026-10-03 | CC-BY-NC-4.0 | https://example.test | owner | assets/prompts/model/model-creature-minotaur-01.md | no |
| \`vfx-*\` | vfx | original | n/a | 2026-10-03 | ORIGINAL | n/a | project | n/a | yes |
`;
    const parsed = parseCreditsTable(md);
    expect(parsed.issues).toEqual([]);
    const issues = validateRuntimeCredits(
      ['model-creature-minotaur-01', 'model-prop-unlisted-01', 'vfx-spark-01'],
      parsed.rows,
    );
    expect(issues).toEqual([
      expect.objectContaining({
        rule: 'credits:licence',
        target: 'model-creature-minotaur-01',
        message: expect.stringMatching(/model-creature-minotaur-01.*CC-BY-NC-4\.0/) as unknown,
      }),
      expect.objectContaining({
        rule: 'credits:missing',
        target: 'model-prop-unlisted-01',
        message: expect.stringMatching(/model-prop-unlisted-01.*no matching assets\/CREDITS\.md row/) as unknown,
      }),
    ]);
  });

  it('AC-6: reports a parse error for malformed rows (missing columns) and continues parsing the rest', () => {
    const md = `# Credits

| Licence id | Meaning |
|---|---|
| \`CC0-1.0\` | Public domain |

${HEADER}
| model-prop-broken-01 | model | only-four | cols |
| model-prop-no-trailing-pipe | model | missing
| _(none yet)_ | | | | | | | | | |
| model-prop-ok-01 | model | generated:tripo/v3 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | n/a | yes |
`;
    const parsed = parseCreditsTable(md);
    expect(parsed.issues).toHaveLength(2);
    expect(parsed.issues[0]?.rule).toBe('credits:parse');
    expect(parsed.issues[0]?.message).toContain('expected 10 columns, got 4');
    expect(parsed.issues[1]?.rule).toBe('credits:parse');
    expect(parsed.issues[1]?.message).toContain('expected 10 columns, got 3');
    expect(parsed.rows.map((r) => r.id)).toEqual(['model-prop-ok-01']);
  });

  it('validates required fields, YYYY-MM-DD date, yes/no placeholder flag, and allowed licences', () => {
    const md = `${HEADER}
|  |  |  |  |  |  |  |  |  |  |
| model-prop-bad-01 | model | generated:x | Free | 10/03/2026 | CC-BY-NC-4.0 | https://x | owner | n/a | maybe |
`;
    const { rows } = parseCreditsTable(md);
    const issues = validateCreditRows(rows);
    expect(issues.filter((i) => i.target === `${CREDITS_PATH}:3`)).toHaveLength(10);
    const badRow = issues.filter((i) => i.target === 'model-prop-bad-01');
    expect(badRow.map((i) => i.rule)).toEqual(['credits:field', 'credits:field', 'credits:licence']);
    expect(badRow[0]?.message).toContain('YYYY-MM-DD');
    expect(badRow[1]?.message).toContain('"yes" or "no"');
    expect(badRow[2]?.message).toContain('CC-BY-NC-4.0');
  });

  it('prefers exact id over glob and recognises procedural original sources', () => {
    const md = `${HEADER}
| \`vfx-*\` | vfx | original (procedural) | n/a | 2026-10-02 | ORIGINAL | n/a | project | n/a | yes |
| vfx-hero-01 | vfx | generated:gpt/v1 | Plus | 2026-10-03 | GEN-OWNED | https://x | owner | n/a | no |
`;
    const { rows } = parseCreditsTable(md);
    expect(findCreditRow(rows, 'vfx-hero-01')?.placeholder).toBe(false);
    expect(findCreditRow(rows, 'vfx-ring-01')?.placeholder).toBe(true);
    expect(findCreditRow(rows, 'tex-other-01')).toBeUndefined();
    expect(isProceduralSource('Original (script)')).toBe(true);
    expect(isProceduralSource('generated:suno/v6')).toBe(false);
  });

  it('parses and validates the real repository assets/CREDITS.md with zero issues', () => {
    const parsed = parseCreditsTable(readFileSync(CREDITS_PATH, 'utf8'));
    expect(parsed.issues).toEqual([]);
    expect(parsed.rows.length).toBeGreaterThan(150);
    expect(validateCreditRows(parsed.rows)).toEqual([]);
  });
});
