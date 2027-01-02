// Full parser and validator for assets/CREDITS.md (mw-e37.2, style bible §16).
// Parses all 10 required columns, reports malformed rows without crashing, validates allowed
// licences and required fields, and verifies every runtime asset has a matching compliant row.
import type { ValidationIssue } from './types.ts';

export const CREDITS_PATH = 'assets/CREDITS.md';
export const EXPECTED_COLUMNS = 10;

export const ALLOWED_LICENCES: ReadonlySet<string> = new Set([
  'CC0-1.0',
  'CC-BY-4.0',
  'OFL-1.1',
  'MIT',
  'Apache-2.0',
  'GEN-OWNED',
  'ORIGINAL',
]);

const ALLOWED_LICENCE_LIST = [...ALLOWED_LICENCES].join(', ');
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface FullCreditRow {
  readonly id: string;
  readonly type: string;
  readonly source: string;
  readonly tier: string;
  readonly date: string;
  readonly licence: string;
  readonly terms: string;
  readonly author: string;
  readonly promptFile: string;
  readonly placeholder: boolean;
  readonly placeholderRaw: string;
  readonly line: number;
}

export interface ParsedCredits {
  readonly rows: readonly FullCreditRow[];
  readonly issues: readonly ValidationIssue[];
}

function splitCells(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.endsWith('|') ? trimmed.slice(1, -1) : trimmed.slice(1);
  return inner.split('|').map((cell) => cell.trim());
}

/** Extracts the asset id from a row's first cell: a leading `code span`, or else its first word. */
export function extractRowId(cell: string): string {
  const quoted = /^`([^`]+)`/.exec(cell);
  return quoted !== null ? String(quoted[1]) : String(cell.split(/\s+/)[0]);
}

/**
 * Parses every asset table in assets/CREDITS.md (tables whose first header cell is "Asset id").
 * Malformed rows (missing or extra columns) produce a `credits:parse` issue and parsing continues.
 */
export function parseCreditsTable(markdown: string, filePath = CREDITS_PATH): ParsedCredits {
  const rows: FullCreditRow[] = [];
  const issues: ValidationIssue[] = [];
  let inAssetTable = false;
  const lines = markdown.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = String(lines[i]);
    if (!line.startsWith('|')) {
      inAssetTable = false;
      continue;
    }
    const cells = splitCells(line);
    const first = String(cells[0]);
    if (first === 'Asset id') {
      inAssetTable = true;
      continue;
    }
    if (!inAssetTable || /^-+$/.test(first) || first.startsWith('_(')) continue;
    const lineNo = i + 1;
    if (cells.length !== EXPECTED_COLUMNS) {
      issues.push({
        rule: 'credits:parse',
        target: `${filePath}:${String(lineNo)}`,
        message: `${filePath}:${String(lineNo)}: malformed CREDITS table row (expected ${String(EXPECTED_COLUMNS)} columns, got ${String(cells.length)})`,
      });
      continue;
    }
    const placeholderRaw = String(cells[9]);
    rows.push({
      id: extractRowId(first),
      type: String(cells[1]),
      source: String(cells[2]),
      tier: String(cells[3]),
      date: String(cells[4]),
      licence: String(cells[5]),
      terms: String(cells[6]),
      author: String(cells[7]),
      promptFile: String(cells[8]),
      placeholder: placeholderRaw.toLowerCase() === 'yes',
      placeholderRaw,
      line: lineNo,
    });
  }
  return { rows, issues };
}

function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
}

/** Finds the CREDITS row for an asset id: an exact id beats a glob pattern. */
export function findCreditRow(
  rows: readonly FullCreditRow[],
  assetId: string,
): FullCreditRow | undefined {
  return (
    rows.find((row) => row.id === assetId) ??
    rows.find((row) => row.id.includes('*') && globToRegExp(row.id).test(assetId))
  );
}

/** Validates required fields, date format, placeholder flag, and licence on every CREDITS row. */
export function validateCreditRows(
  rows: readonly FullCreditRow[],
  filePath = CREDITS_PATH,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const row of rows) {
    const target = row.id || `${filePath}:${String(row.line)}`;
    const label = `${filePath}:${String(row.line)} (${row.id || '<empty>'})`;
    const required: readonly (readonly [string, string])[] = [
      ['Asset id', row.id],
      ['Type', row.type],
      ['Source', row.source],
      ['Tier', row.tier],
      ['Date', row.date],
      ['Licence', row.licence],
      ['Terms / URL', row.terms],
      ['Author / attribution', row.author],
      ['Prompt file', row.promptFile],
      ['Placeholder', row.placeholderRaw],
    ];
    for (const [name, value] of required) {
      if (value === '') {
        issues.push({
          rule: 'credits:field',
          target,
          message: `${label}: missing required field "${name}"`,
        });
      }
    }
    if (row.date !== '' && !DATE_REGEX.test(row.date)) {
      issues.push({
        rule: 'credits:field',
        target,
        message: `${label}: Date "${row.date}" must be YYYY-MM-DD`,
      });
    }
    const ph = row.placeholderRaw.toLowerCase();
    if (ph !== '' && ph !== 'yes' && ph !== 'no') {
      issues.push({
        rule: 'credits:field',
        target,
        message: `${label}: Placeholder "${row.placeholderRaw}" must be "yes" or "no"`,
      });
    }
    if (row.licence !== '' && !ALLOWED_LICENCES.has(row.licence)) {
      issues.push({
        rule: 'credits:licence',
        target,
        message: `${label}: disallowed licence "${row.licence}" (allowed: ${ALLOWED_LICENCE_LIST})`,
      });
    }
  }
  return issues;
}

/** Verifies every runtime asset has a matching CREDITS row with an allowed licence. */
export function validateRuntimeCredits(
  assetIds: readonly string[],
  rows: readonly FullCreditRow[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const assetId of assetIds) {
    const row = findCreditRow(rows, assetId);
    if (row === undefined) {
      issues.push({
        rule: 'credits:missing',
        target: assetId,
        message: `${assetId}: no matching ${CREDITS_PATH} row`,
      });
      continue;
    }
    if (!ALLOWED_LICENCES.has(row.licence)) {
      issues.push({
        rule: 'credits:licence',
        target: assetId,
        message: `${assetId}: disallowed licence "${row.licence}" in ${CREDITS_PATH}:${String(row.line)} (allowed: ${ALLOWED_LICENCE_LIST})`,
      });
    }
  }
  return issues;
}

/** Whether a CREDITS row's Source describes a script-generated procedural placeholder pack. */
export function isProceduralSource(source: string): boolean {
  return source.toLowerCase().startsWith('original');
}
