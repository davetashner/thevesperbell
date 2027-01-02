import { describe, expect, it } from 'vitest';
import { formatJsonReport, formatMarkdownReport } from './report.ts';
import type { ValidationReport } from './types.ts';

describe('report formatting', () => {
  it('formats passing and failing reports as JSON and Markdown', () => {
    const clean: ValidationReport = {
      ok: true,
      summary: {
        runtimeAssets: 2,
        modelsChecked: 1,
        texturesChecked: 1,
        promptsChecked: 1,
        creditsRows: 2,
        placeholders: 0,
        finals: 2,
        errors: 0,
        waived: 0,
        staleWaivers: 0,
      },
      issues: [],
      waived: [],
      staleWaivers: [],
      placeholders: [],
    };
    const json = formatJsonReport(clean);
    expect(JSON.parse(json)).toEqual(clean);
    const mdClean = formatMarkdownReport(clean);
    expect(mdClean).toContain('**Status:** PASSED (0 errors)');
    expect(mdClean).toContain('No violations found.');
    expect(mdClean).toContain('No placeholder runtime assets.');
    expect(mdClean).not.toContain('## Waived issues');
    expect(mdClean).not.toContain('## Stale waivers');

    const failing: ValidationReport = {
      ok: false,
      summary: {
        runtimeAssets: 3,
        modelsChecked: 1,
        texturesChecked: 1,
        promptsChecked: 1,
        creditsRows: 2,
        placeholders: 2,
        finals: 1,
        errors: 1,
        waived: 1,
        staleWaivers: 1,
      },
      issues: [
        {
          rule: 'credits:licence',
          target: 'model-creature-minotaur-01',
          message: 'disallowed | licence\nCC-BY-NC-4.0',
        },
      ],
      waived: [
        {
          rule: 'texture:ktx2',
          target: 'public/assets/door/door-a.webp',
          message: 'not ktx2',
          bead: 'mw-e37.8',
          reason: 'legacy | placeholder',
        },
      ],
      staleWaivers: [{ rule: 'naming:prefix', match: 'old-01', bead: 'mw-e37.7' }],
      placeholders: [
        { assetId: 'model-prop-a-01', type: 'model', files: ['public/assets/model/model-prop-a-01.glb'] },
        { assetId: 'tex-b-01', type: 'texture', files: ['public/assets/texture/tex-b-01.ktx2'] },
        { assetId: 'model-prop-c-01', type: 'model', files: ['public/assets/model/model-prop-c-01.glb'] },
      ],
    };
    const mdFail = formatMarkdownReport(failing);
    expect(mdFail).toContain('**Status:** FAILED (1 error(s))');
    expect(mdFail).toContain('disallowed \\| licence CC-BY-NC-4.0');
    expect(mdFail).toContain('| model | 2 |');
    expect(mdFail).toContain('| texture | 1 |');
    expect(mdFail).toContain('## Waived issues');
    expect(mdFail).toContain('legacy \\| placeholder');
    expect(mdFail).toContain('## Stale waivers');
    expect(mdFail).toContain('`old-01` (mw-e37.7)');
  });
});
