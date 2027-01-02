import { describe, expect, it } from 'vitest';
import { ALLOWED_PREFIXES, MAX_ASSET_ID_LENGTH, validateAssetId } from './naming.ts';

describe('validateAssetId', () => {
  it('AC-1: accepts model-creature-minotaur-01 and rejects Model_Minotaur naming the naming rule', () => {
    expect(validateAssetId('model-creature-minotaur-01')).toEqual([]);
    const issues = validateAssetId('Model_Minotaur');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe('naming:kebab-case');
    expect(issues[0]?.target).toBe('Model_Minotaur');
    expect(issues[0]?.message).toMatch(/naming rule/i);
  });

  it('accepts every allowed category prefix from style bible §15.1 and audio bible §6', () => {
    for (const prefix of ALLOWED_PREFIXES) {
      expect(validateAssetId(`${prefix}sample-01`), prefix).toEqual([]);
    }
  });

  it('rejects valid kebab-case ids with an unknown category prefix', () => {
    expect(validateAssetId('foo-bar-01')).toEqual([
      expect.objectContaining({
        rule: 'naming:prefix',
        target: 'foo-bar-01',
        message: expect.stringMatching(/naming rule.*category prefix/i) as unknown,
      }),
    ]);
    expect(validateAssetId('icon-sword-01')[0]?.rule).toBe('naming:prefix');
  });

  it('rejects asset ids longer than 64 characters', () => {
    const longValid = `model-${'a'.repeat(MAX_ASSET_ID_LENGTH)}`;
    const issues = validateAssetId(longValid);
    expect(issues.map((i) => i.rule)).toEqual(['naming:length']);
    expect(issues[0]?.message).toContain(String(MAX_ASSET_ID_LENGTH));

    const longBad = `Bad_${'A'.repeat(MAX_ASSET_ID_LENGTH)}`;
    expect(validateAssetId(longBad).map((i) => i.rule)).toEqual([
      'naming:length',
      'naming:kebab-case',
    ]);
  });
});
