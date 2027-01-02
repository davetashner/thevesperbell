import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFixture } from '../build/fixture.ts';
import { extractPreambles } from './prompts.ts';
import { KTX2_MAGIC } from './textures.ts';
import { AUDIO_BIBLE_PATH, STYLE_BIBLE_PATH, validateAssets } from './validator.ts';

const STYLE_BIBLE = readFileSync(STYLE_BIBLE_PATH, 'utf8');
const AUDIO_BIBLE = readFileSync(AUDIO_BIBLE_PATH, 'utf8');
const PREAMBLES = extractPreambles(STYLE_BIBLE, AUDIO_BIBLE);

const CREDITS_HEADER = `# Asset Credits

| Asset id | Type | Source | Tier | Date | Licence | Terms / URL | Author / attribution | Prompt file | Placeholder |
|---|---|---|---|---|---|---|---|---|---|
`;

function ktx2(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(80);
  bytes.set(KTX2_MAGIC, 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(20, width, true);
  view.setUint32(24, height, true);
  return bytes;
}

function makeRepo(files: Record<string, string | Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), 'asset-validator-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

const sha256 = (data: string | Uint8Array): string =>
  createHash('sha256').update(data).digest('hex');

describe('validateAssets orchestrator', () => {
  it('passes a fully compliant repo and reports placeholder flags', async () => {
    const srcTex = 'source-png-bytes';
    const root = makeRepo({
      [STYLE_BIBLE_PATH]: STYLE_BIBLE,
      [AUDIO_BIBLE_PATH]: AUDIO_BIBLE,
      'assets/CREDITS.md': `${CREDITS_HEADER}| tex-stone-01 | texture | generated:gpt/v1 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | assets/prompts/texture/tex-stone-01.md | no |
| model-creature-minotaur-01 | model | generated:tripo/v3 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | n/a | yes |
| \`vfx-*\` | vfx | original (procedural) | n/a | 2026-10-03 | ORIGINAL | n/a | project | n/a | yes |
`,
      'assets/approvals.json': JSON.stringify({
        records: [
          {
            assetId: 'tex-stone-01',
            gate: 'image',
            version: 'v1',
            sha256: sha256(srcTex),
            decision: 'approved',
            approver: 'owner',
            date: '2026-11-27T22:00:00.000Z',
            file: 'assets/source/texture/tex-stone-01/tex-stone-01.png',
            note: 'ok',
          },
        ],
      }),
      'assets/source/texture/tex-stone-01/tex-stone-01.png': srcTex,
      'public/assets/texture/tex-stone-01.ktx2': ktx2(512, 512),
      'assets/source/model/model-creature-minotaur-01/model-creature-minotaur-01.glb': 'raw',
      'assets/source/model/model-creature-minotaur-01/budget.json': JSON.stringify({
        maxTriangles: 6000,
      }),
      'assets/source/README.txt': 'ignored shallow file',
      'assets/prompts/texture/tex-stone-01.md': `# tex-stone-01\n\n## Filled prompt\n\n\`\`\`text\n${PREAMBLES.texture}\n\nMATERIAL: stone.\n\`\`\`\n`,
      'assets/prompts/model/model-creature-minotaur-01.md': '# Model notes\n\nNo prompt heading.\n',
      'assets/prompts/_templates/tileable-texture.md': '# Template\n',
      'assets/prompts/README.md': '# Prompts\n',
    });
    mkdirSync(join(root, 'public/assets/model'), { recursive: true });
    await writeFixture(join(root, 'public/assets/model/model-creature-minotaur-01.glb'), {
      quads: 10,
      textureSize: 256,
    });

    const report = await validateAssets(root, { strict: true });
    expect(report.issues).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.summary).toMatchObject({
      runtimeAssets: 2,
      modelsChecked: 1,
      texturesChecked: 1,
      promptsChecked: 1,
      creditsRows: 3,
      placeholders: 1,
      finals: 1,
      errors: 0,
    });
    expect(report.placeholders).toEqual([
      {
        assetId: 'model-creature-minotaur-01',
        type: 'model',
        files: ['public/assets/model/model-creature-minotaur-01.glb'],
      },
    ]);
  });

  it('AC-6: reports parse errors for malformed CREDITS rows and corrupt .glb files and continues validating the rest', async () => {
    const root = makeRepo({
      'assets/CREDITS.md': `${CREDITS_HEADER}| broken-row | only | three |
| model-prop-corrupt-01 | model | generated:tripo/v3 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | n/a | yes |
| model-prop-badlic-01 | model | generated:tripo/v3 | Free | 2026-10-03 | CC-BY-NC-4.0 | https://example.test | owner | n/a | yes |
| \`tex-badglob-*\` | texture | generated:gpt/v1 | Free | 2026-10-03 | CC-BY-NC-4.0 | https://example.test | owner | n/a | yes |
`,
      'assets/source/model/model-prop-corrupt-01/model-prop-corrupt-01.glb': 'raw',
      'public/assets/model/model-prop-corrupt-01.glb': 'not a real glb',
      'assets/source/model/model-prop-badlic-01/model-prop-badlic-01.glb': 'raw',
      'assets/source/texture/tex-badglob-01/tex-badglob-01.png': 'raw',
      'public/assets/texture/tex-badglob-01.ktx2': ktx2(512, 512),
      'public/assets/model/Model_Minotaur.glb': 'corrupt too',
    });
    await writeFixture(join(root, 'public/assets/model/model-prop-badlic-01.glb'), {
      quads: 4,
      textureSize: 64,
    });

    const report = await validateAssets(root, { strict: true, preambles: PREAMBLES });
    expect(report.ok).toBe(false);
    const rules = report.issues.map((i) => `${i.rule}:${i.target}`);
    expect(rules).toContain('credits:parse:assets/CREDITS.md:5');
    expect(rules).toContain('gltf:parse:public/assets/model/model-prop-corrupt-01.glb');
    expect(rules).toContain('credits:licence:model-prop-badlic-01');
    expect(rules).toContain('credits:licence:tex-badglob-01');
    expect(rules).toContain('naming:kebab-case:Model_Minotaur');
    expect(rules).toContain('credits:missing:Model_Minotaur');
    // Both corrupt GLBs were inspected and the valid GLB was also checked without crashing.
    expect(report.summary.modelsChecked).toBe(3);
  });

  it('handles missing CREDITS.md, malformed approvals.json, unapproved finals, and invalid budget sidecars', async () => {
    const emptyRoot = makeRepo({});
    const emptyReport = await validateAssets(emptyRoot, { strict: true });
    expect(emptyReport.ok).toBe(false);
    expect(emptyReport.issues).toEqual([
      {
        rule: 'credits:parse',
        target: 'assets/CREDITS.md',
        message: 'assets/CREDITS.md: file not found',
      },
    ]);

    const badApprovalsRoot = makeRepo({
      'assets/CREDITS.md': `${CREDITS_HEADER}| model-prop-a-01 | model | generated:tripo/v3 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | n/a | yes |
| model-prop-b-01 | model | generated:tripo/v3 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | n/a | yes |
`,
      'assets/approvals.json': '{ broken json',
      'assets/source/model/model-prop-a-01/model-prop-a-01.glb': 'raw',
      'public/assets/model/model-prop-a-01.budget.json': '{ bad json',
      'assets/source/model/model-prop-b-01/model-prop-b-01.glb': 'raw',
      'public/assets/model/model-prop-b-01.budget.json': JSON.stringify({ budgetClass: 'nope' }),
    });
    await writeFixture(join(badApprovalsRoot, 'public/assets/model/model-prop-a-01.glb'));
    await writeFixture(join(badApprovalsRoot, 'public/assets/model/model-prop-b-01.glb'));

    const sidecarReport = await validateAssets(badApprovalsRoot, { strict: true });
    expect(sidecarReport.issues.map((i) => i.rule)).toEqual([
      'gltf:sidecar',
      'gltf:sidecar',
      'approvals:parse',
    ]);

    const unapprovedRoot = makeRepo({
      'assets/CREDITS.md': `${CREDITS_HEADER}| tex-final-01 | texture | generated:gpt/v1 | Plus | 2026-10-03 | GEN-OWNED | https://example.test | owner | n/a | no |
`,
      'assets/source/texture/tex-final-01/tex-final-01.png': 'raw',
      'public/assets/texture/tex-final-01.ktx2': ktx2(256, 256),
    });
    const unapprovedReport = await validateAssets(unapprovedRoot, { strict: true });
    expect(unapprovedReport.issues.map((i) => i.rule)).toEqual(['approvals:gate']);
  });
});
