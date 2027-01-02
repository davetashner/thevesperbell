// Verbatim preamble checks for filled prompt files (mw-e37.2, style bible §14 & §14.2, audio bible §4.1).
// Reports the exact first differing character position when a preamble deviates from the bible.
import type { ValidationIssue } from './types.ts';

export interface BiblePreambles {
  /** Style bible §14 GPT STYLE PREAMBLE, verbatim. */
  readonly style: string;
  /** Style bible §14.2 Texture preamble, verbatim. */
  readonly texture: string;
  /** Audio bible §4.1 SUNO STYLE PREAMBLE, verbatim. */
  readonly suno: string;
}

export interface DiffPosition {
  /** 0-based character index where expected and actual first differ. */
  readonly index: number;
  /** 1-based line number within the preamble. */
  readonly line: number;
  /** 1-based column number within that line. */
  readonly column: number;
  readonly expectedChar: string;
  readonly actualChar: string;
  readonly expectedSnippet: string;
  readonly actualSnippet: string;
}

export interface PromptCheckResult {
  readonly checked: boolean;
  readonly issues: readonly ValidationIssue[];
}

function textFenceAfter(markdown: string, from: number): string | null {
  const open = markdown.indexOf('```text\n', from);
  if (open < 0) return null;
  const start = open + '```text\n'.length;
  const close = markdown.indexOf('\n```', start - 1);
  if (close < 0) return null;
  return markdown.slice(start, close);
}

function fenceUnderHeading(markdown: string, heading: RegExp, label: string): string {
  const match = heading.exec(markdown);
  const text = match === null ? null : textFenceAfter(markdown, match.index)?.trim();
  if (text === undefined || text === null || text === '') {
    throw new Error(`missing verbatim preamble block for ${label}`);
  }
  return text;
}

/** Extracts the §14, §14.2 and audio §4.1 preambles verbatim from the bible markdown texts. */
export function extractPreambles(styleBible: string, audioBible: string): BiblePreambles {
  return {
    style: fenceUnderHeading(styleBible, /^## 14\. .*$/m, 'style bible §14'),
    texture: fenceUnderHeading(styleBible, /^### 14\.2 .*$/m, 'style bible §14.2'),
    suno: fenceUnderHeading(audioBible, /^### 4\.1 .*$/m, 'audio bible §4.1'),
  };
}

function describeChar(text: string, index: number): string {
  return index >= text.length ? '<end>' : JSON.stringify(text[index]);
}

function snippet(text: string, index: number): string {
  const start = Math.max(0, index - 15);
  const end = Math.min(text.length, index + 20);
  return JSON.stringify(text.slice(start, end));
}

/** Finds the exact first differing position between two strings, or null when identical. */
export function firstDiff(expected: string, actual: string): DiffPosition | null {
  const limit = Math.min(expected.length, actual.length);
  let index = 0;
  while (index < limit && expected[index] === actual[index]) index++;
  if (index === expected.length && index === actual.length) return null;
  const before = actual.slice(0, index);
  const line = before.split('\n').length;
  const column = index - before.lastIndexOf('\n');
  return {
    index,
    line,
    column,
    expectedChar: describeChar(expected, index),
    actualChar: describeChar(actual, index),
    expectedSnippet: snippet(expected, index),
    actualSnippet: snippet(actual, index),
  };
}

const PROMPT_HEADING = /^## (?:\d+\.\s+)?(?:Filled prompt|Prompt)\b.*$/m;

function formatDiffMessage(repoPath: string, section: string, diff: DiffPosition): string {
  return `${repoPath}: preamble differs from ${section} at position ${String(diff.index)} (line ${String(diff.line)}, column ${String(diff.column)}): expected ${diff.expectedChar} near ${diff.expectedSnippet}, got ${diff.actualChar} near ${diff.actualSnippet}`;
}

/**
 * Validates one prompt markdown file's filled prompt block against the verbatim bible preamble.
 * Files without a Filled prompt / Prompt heading (e.g. 3D model production logs) are skipped.
 */
export function validatePromptFile(
  repoPath: string,
  markdown: string,
  preambles: BiblePreambles,
): PromptCheckResult {
  const heading = PROMPT_HEADING.exec(markdown);
  if (heading === null) return { checked: false, issues: [] };
  const block = textFenceAfter(markdown, heading.index);
  if (block === null) {
    return {
      checked: true,
      issues: [
        {
          rule: 'prompt:missing-block',
          target: repoPath,
          message: `${repoPath}: "${heading[0]}" heading has no \`\`\`text block`,
        },
      ],
    };
  }

  const isMusic = repoPath.includes('/music/') || block.trimStart().startsWith('STYLE FIELD:');
  if (isMusic) {
    const styleField = /STYLE FIELD:\s*\n(.+)/.exec(block);
    const actualLine =
      styleField !== null ? String(styleField[1]).trim() : String(block.trim().split('\n')[0]).trim();
    const diff = firstDiff(preambles.suno, actualLine.slice(0, preambles.suno.length));
    if (diff === null) return { checked: true, issues: [] };
    return {
      checked: true,
      issues: [
        {
          rule: 'prompt:preamble',
          target: repoPath,
          message: formatDiffMessage(repoPath, 'audio bible §4.1', diff),
        },
      ],
    };
  }

  const body = block
    .split('\n')
    .filter((line) => !line.startsWith('# ') && !line.startsWith('REFERENCE IMAGES:'))
    .join('\n')
    .trim();
  const opening = String(body.split(/\n\s*\n/)[0]).trim();
  const useTexture = opening.startsWith('STYLE: Stylized hand-painted game texture');
  const expected = useTexture ? preambles.texture : preambles.style;
  const section = useTexture ? 'style bible §14.2' : 'style bible §14';
  const diff = firstDiff(expected, opening);
  if (diff === null) return { checked: true, issues: [] };
  return {
    checked: true,
    issues: [
      {
        rule: 'prompt:preamble',
        target: repoPath,
        message: formatDiffMessage(repoPath, section, diff),
      },
    ],
  };
}
