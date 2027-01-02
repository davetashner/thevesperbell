import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractPreambles, firstDiff, validatePromptFile } from './prompts.ts';

const styleBible = readFileSync('docs/art/style-bible.md', 'utf8');
const audioBible = readFileSync('docs/audio/audio-bible.md', 'utf8');
const preambles = extractPreambles(styleBible, audioBible);

const promptDoc = (block: string, heading = '## 2. Filled prompt'): string =>
  `# tex-sample-01\n\n${heading}\n\n\`\`\`text\n${block}\n\`\`\`\n`;

describe('prompt verbatim preamble validation', () => {
  it('extracts §14, §14.2, and audio §4.1 preambles from the real bibles and errors on missing blocks', () => {
    expect(preambles.style.startsWith('STYLE: Stylized hand-painted fantasy art')).toBe(true);
    expect(preambles.texture.startsWith('STYLE: Stylized hand-painted game texture')).toBe(true);
    expect(preambles.suno.startsWith('instrumental, dark folk fantasy RPG score')).toBe(true);

    expect(() => extractPreambles('# empty', audioBible)).toThrow(/style bible §14/);
    expect(() => extractPreambles('## 14. GPT\n\n```text\nunclosed', audioBible)).toThrow(
      /style bible §14/,
    );
    expect(() => extractPreambles('## 14. GPT\n\n```text\n   \n```', audioBible)).toThrow(
      /style bible §14/,
    );
    expect(() =>
      extractPreambles('## 14. GPT\n\n```text\nok\n```\n### 14.2 Tex\nno fence', audioBible),
    ).toThrow(/style bible §14\.2/);
    expect(() => extractPreambles(styleBible, '# no suno')).toThrow(/audio bible §4\.1/);
  });

  it('finds exact first differing index, line, column, and EOF markers', () => {
    expect(firstDiff('abc', 'abc')).toBeNull();
    expect(firstDiff('abc', 'axc')).toMatchObject({
      index: 1,
      line: 1,
      column: 2,
      expectedChar: '"b"',
      actualChar: '"x"',
    });
    expect(firstDiff('a\nbc', 'a\nbx')).toMatchObject({ index: 3, line: 2, column: 2 });
    expect(firstDiff('abcd', 'abc')).toMatchObject({
      index: 3,
      expectedChar: '"d"',
      actualChar: '<end>',
    });
    expect(firstDiff('abc', 'abcd')).toMatchObject({
      index: 3,
      expectedChar: '<end>',
      actualChar: '"d"',
    });
  });

  it('AC-4: fails when a filled prompt differs from style bible §14 by one character and shows the first differing position', () => {
    const pos = 42;
    const ch = preambles.style[pos] === 'a' ? 'b' : 'a';
    const mutated = preambles.style.slice(0, pos) + ch + preambles.style.slice(pos + 1);
    const result = validatePromptFile(
      'assets/prompts/concept/concept-sample-01.md',
      promptDoc(`${mutated}\n\nSUBJECT: stone bridge.`),
      preambles,
    );
    expect(result.checked).toBe(true);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.rule).toBe('prompt:preamble');
    expect(result.issues[0]?.message).toContain(`position ${String(pos)}`);
    expect(result.issues[0]?.message).toContain(`line 1, column ${String(pos + 1)}`);
    expect(result.issues[0]?.message).toContain('style bible §14');
  });

  it('validates §14, §14.2 texture, and audio §4.1 music prompts, and handles missing fences or non-prompt notes', () => {
    expect(
      validatePromptFile(
        'assets/prompts/concept/concept-ok-01.md',
        promptDoc(`# comment\n${preambles.style}\nREFERENCE IMAGES: none\n\nSUBJECT: town.`),
        preambles,
      ),
    ).toEqual({ checked: true, issues: [] });

    expect(
      validatePromptFile(
        'assets/prompts/texture/tex-ok-01.md',
        promptDoc(`${preambles.texture}\n\nMATERIAL: stone.`),
        preambles,
      ),
    ).toEqual({ checked: true, issues: [] });

    const badTexture = preambles.texture.replace('weathered', 'Weathered');
    const texResult = validatePromptFile(
      'assets/prompts/texture/tex-bad-01.md',
      promptDoc(badTexture),
      preambles,
    );
    expect(texResult.issues[0]?.message).toContain('style bible §14.2');

    expect(
      validatePromptFile(
        'assets/prompts/music/music-ok.md',
        promptDoc(`STYLE FIELD:\n${preambles.suno}, D dorian, 84 bpm`, '## Filled prompt'),
        preambles,
      ),
    ).toEqual({ checked: true, issues: [] });

    expect(
      validatePromptFile(
        'assets/prompts/music/music-plain.md',
        promptDoc(`${preambles.suno}, E phrygian`, '## Filled prompt'),
        preambles,
      ),
    ).toEqual({ checked: true, issues: [] });

    const badMusic = validatePromptFile(
      'assets/prompts/music/music-bad.md',
      promptDoc(`STYLE FIELD:\n${preambles.suno.replace('dark folk', 'light pop')}`, '## Filled prompt'),
      preambles,
    );
    expect(badMusic.issues[0]?.rule).toBe('prompt:preamble');
    expect(badMusic.issues[0]?.message).toContain('audio bible §4.1');

    expect(
      validatePromptFile('assets/prompts/model/model-prop-crate-01.md', '# Model notes\n\nNo prompt.', preambles),
    ).toEqual({ checked: false, issues: [] });

    const noFence = validatePromptFile(
      'assets/prompts/concept/concept-empty.md',
      '# Empty\n\n## Filled prompt\n\nForgot code block.\n',
      preambles,
    );
    expect(noFence.checked).toBe(true);
    expect(noFence.issues[0]?.rule).toBe('prompt:missing-block');
  });
});
