import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assetIdOf, parsePrompt, readStyleRules, TEXTURE_CATEGORIES } from './gen-image-prompt';

const bible = readFileSync('docs/art/style-bible.md', 'utf8');
const rules = readStyleRules(bible);
const TILE = rules.addOns.get('Tileable texture') ?? '';

const file = (block: string, heading = '## 3. Filled prompt'): string =>
  `# tex-x-01\n\n${heading}\n\n\`\`\`text\n${block}\n\`\`\`\n\n## 4. Output spec\n`;

describe('readStyleRules', () => {
  it('reads the §14 preamble and every §14.1 add-on from the real bible', () => {
    expect(rules.preamble.startsWith('STYLE: Stylized hand-painted fantasy art')).toBe(true);
    expect(rules.preamble.endsWith('no gore.')).toBe(true);
    expect(rules.addOns.size).toBe(14);
    expect(TILE.startsWith('Seamless tileable texture')).toBe(true);
  });

  it('AC-1 (mw-e37.439): reads the §14.2 texture preamble, which carries no scene light, fire or hearth words', () => {
    const tex = rules.texturePreamble;
    expect(tex.startsWith('STYLE: Stylized hand-painted game texture')).toBe(true);
    expect(tex.endsWith('no gore.')).toBe(true);
    for (const word of ['key light', 'upper left', 'rim light', 'hearth', 'fire', 'golden', 'silhouette']) {
      expect(tex.toLowerCase(), word).not.toContain(word);
    }
    // The palette hexes and the closing "no" list stay the same as §14.
    for (const hex of rules.preamble.match(/#[0-9A-F]{6}/g) ?? []) expect(tex).toContain(hex);
    expect(tex).toContain(rules.preamble.slice(rules.preamble.indexOf('No photorealism')));
    expect(TEXTURE_CATEGORIES.has('Tileable texture')).toBe(true);
  });

  it('throws when the bible has no §14 block', () => {
    expect(() => readStyleRules('# nothing here')).toThrow('no §14 preamble');
    expect(() => readStyleRules('## 14. GPT STYLE PREAMBLE\n\nno fence')).toThrow('no §14 preamble');
    expect(() => readStyleRules('## 14. GPT\n\n```text\nunclosed')).toThrow('no §14 preamble');
    expect(() => readStyleRules('## 14. GPT\n\n```text\n   \n```')).toThrow('no §14 preamble');
  });

  it('throws when the bible has no distinct §14.2 texture preamble', () => {
    const general = '## 14. GPT\n\n```text\nSTYLE: a.\n```\n';
    expect(() => readStyleRules(general)).toThrow('no §14.2 texture preamble');
    expect(() => readStyleRules(`${general}\n### 14.2 Texture\n\n\`\`\`text\nSTYLE: a.\n\`\`\`\n`)).toThrow('no §14.2 texture preamble');
    expect(readStyleRules(`${general}\n### 14.2 Texture\n\n\`\`\`text\nSTYLE: b.\n\`\`\`\n`).texturePreamble).toBe('STYLE: b.');
  });
});

describe('parsePrompt', () => {
  it('AC-1: rejects a prompt whose preamble is not verbatim', () => {
    const paraphrased = rules.preamble.replace('broad confident', 'bold');
    expect(() => parsePrompt('p/tex-x-01.md', file(`${paraphrased}\n\n${TILE}`), rules)).toThrow(
      'p/tex-x-01.md: the prompt does not open with the style bible §14 (or §14.2 texture) preamble verbatim',
    );
    expect(() => parsePrompt('p/tex-x-01.md', file(`MATERIAL: stone\n\n${rules.preamble}`), rules)).toThrow('verbatim');
  });

  it('AC-1: rejects a file with no filled-prompt block, or an unfilled placeholder', () => {
    expect(() => parsePrompt('a.md', '# a\n\n```text\nSTYLE\n```', rules)).toThrow('no ```text block');
    expect(() => parsePrompt('a.md', file('x', '## 3. Brief'), rules)).toThrow('no ```text block');
    expect(() => parsePrompt('a.md', file(`${rules.preamble}\n\nMATERIAL: <cobblestone|plank>.`), rules)).toThrow(
      'unfilled placeholder <cobblestone|plank>',
    );
    expect(() => parsePrompt('a.md', file(`${rules.preamble}\n\n{{GPT_STYLE_PREAMBLE}}`), rules)).toThrow(
      'unfilled placeholder {{GPT_STYLE_PREAMBLE}}',
    );
  });

  it('takes the block under the heading, drops template comments and reference-image lines, names the category', () => {
    const block = `${rules.preamble}\n# ↑ a template comment\n\n${TILE}\n\nCOLOURS: #8C8A80 stone.\nREFERENCE IMAGES: the attached images.`;
    const parsed = parsePrompt('assets/prompts/texture/tex-x-01.md', file(block, '## 2. Filled prompt (preamble verbatim)'), rules);
    expect(parsed).toEqual({
      assetId: 'tex-x-01',
      category: 'Tileable texture',
      preamble: 'texture',
      swappedPreamble: true,
      text: `${rules.texturePreamble}\n\n${TILE}\n\nCOLOURS: #8C8A80 stone.`,
      dropped: ['REFERENCE IMAGES: the attached images.'],
    });
  });

  it('AC-1 (mw-e37.439): a tileable texture on §14.2 is sent as written; any other category keeps §14', () => {
    const block = `${rules.texturePreamble}\n\n${TILE}\n\nMATERIAL: stone.`;
    expect(parsePrompt('tex-x-01.md', file(block), rules)).toMatchObject({ preamble: 'texture', swappedPreamble: false, text: block });
    const concept = rules.addOns.get('Concept art') ?? '';
    const art = `${rules.preamble}\n\n${concept}\n\nA town.`;
    expect(parsePrompt('c.md', file(art), rules)).toMatchObject({ category: 'Concept art', preamble: 'style', swappedPreamble: false, text: art });
  });

  it('AC-1 (mw-e37.439): rejects the §14.2 texture preamble on a non-texture prompt', () => {
    const concept = rules.addOns.get('Concept art') ?? '';
    expect(() => parsePrompt('c.md', file(`${rules.texturePreamble}\n\n${concept}`), rules)).toThrow(
      'c.md: the §14.2 texture preamble is only for Tileable texture prompts',
    );
    expect(() => parsePrompt('c.md', file(rules.texturePreamble), rules)).toThrow('only for Tileable texture');
  });

  it('has no category when no add-on follows the preamble', () => {
    expect(parsePrompt('x.md', file(rules.preamble), rules).category).toBeNull();
  });

  it('parses every committed texture, environment and prop-sheet prompt file', () => {
    for (const path of [
      'assets/prompts/texture/tex-stone-breakwater-01.md',
      'assets/prompts/texture/tex-rope-hawser-trim-01.md',
      'assets/prompts/environment/env-gilded-tern-deck-01.md',
    ]) {
      expect(parsePrompt(path, readFileSync(path, 'utf8'), rules).category, path).not.toBeNull();
    }
  });
});

describe('assetIdOf', () => {
  it('is the filename stem', () => {
    expect(assetIdOf('assets/prompts/texture/tex-a-01.md')).toBe('tex-a-01');
    expect(assetIdOf('tex-b-01')).toBe('tex-b-01');
  });
});
