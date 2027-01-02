import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BUDGET_TABLE, resolveModelBudget, validateGltfBudget, type GltfStats } from './budgets.ts';

describe('model budgets (style bible §13.2)', () => {
  it('infers budget classes from longest matching asset-id prefix and falls back to default', () => {
    expect(resolveModelBudget('model-char-knight-01')).toEqual({
      classId: 'player-character',
      maxTriangles: 12000,
      maxMaterials: 1,
      maxBones: 65,
      maxTextureSize: 1024,
    });
    expect(resolveModelBudget('model-npc-ottilie-01').classId).toBe('key-npc');
    expect(resolveModelBudget('model-creature-minotaur-01')).toEqual({
      classId: 'standard-creature',
      maxTriangles: 6000,
      maxMaterials: 1,
      maxBones: 65,
      maxTextureSize: 512,
    });
    expect(resolveModelBudget('model-creature-horn-01')).toEqual({
      classId: 'hero-creature',
      maxTriangles: 20000,
      maxMaterials: 2,
      maxBones: 80,
      maxTextureSize: 2048,
    });
    expect(resolveModelBudget('model-prop-crate-01').classId).toBe('large-prop');
    expect(resolveModelBudget('model-arch-wall-01').classId).toBe('modular-architecture');
    expect(resolveModelBudget('model-tree-oak-01').classId).toBe('tree');
    expect(resolveModelBudget('model-weapon-sword-01').classId).toBe('held-weapon');
    expect(resolveModelBudget('model-custom-01').classId).toBe('large-prop');
  });

  it('supports sidecar JSON overrides for budgetClass and individual caps', () => {
    expect(resolveModelBudget('model-prop-cup-01', { budgetClass: 'small-prop' })).toEqual({
      classId: 'small-prop',
      maxTriangles: 400,
      maxMaterials: 1,
      maxBones: 0,
      maxTextureSize: 512,
    });
    expect(
      resolveModelBudget('model-creature-minotaur-01', {
        maxTriangles: 8000,
        maxMaterials: 2,
        maxBones: 70,
        maxTextureSize: 1024,
      }),
    ).toEqual({
      classId: 'standard-creature',
      maxTriangles: 8000,
      maxMaterials: 2,
      maxBones: 70,
      maxTextureSize: 1024,
    });
    expect(() => resolveModelBudget('model-prop-x-01', { budgetClass: 'boss-titan' })).toThrow(
      /unknown budget class "boss-titan"/,
    );
  });

  it('AC-3: reports triangles, materials, bones, texture size, and non-POT violations separately with actual vs limit', () => {
    const budget = resolveModelBudget('model-creature-minotaur-01');
    const over: GltfStats = {
      triangles: 7000,
      materials: 2,
      bones: 72,
      textures: [
        { name: 'albedo.png', width: 2048, height: 2048, mimeType: 'image/png' },
        { name: 'bad-pot.png', width: 300, height: 512, mimeType: 'image/png' },
      ],
    };
    const issues = validateGltfBudget('model-creature-minotaur-01', over, budget);
    expect(issues.map((i) => i.rule)).toEqual([
      'gltf:triangles',
      'gltf:materials',
      'gltf:bones',
      'gltf:texture-size',
      'gltf:texture-pot',
    ]);
    expect(issues[0]?.message).toContain('7000 triangles exceeds budget of 6000');
    expect(issues[1]?.message).toContain('2 materials exceeds budget of 1');
    expect(issues[2]?.message).toContain('72 bones exceeds budget of 65');
    expect(issues[3]?.message).toContain('2048x2048');
    expect(issues[3]?.message).toContain('512x512');
    expect(issues[4]?.message).toContain('300x512');

    const ok: GltfStats = {
      triangles: 6000,
      materials: 1,
      bones: 65,
      textures: [{ name: 'albedo.ktx2', width: 512, height: 512, mimeType: 'image/ktx2' }],
    };
    expect(validateGltfBudget('model-creature-minotaur-01', ok, budget)).toEqual([]);
  });

  it('matches every row of docs/art/style-bible.md §13.2 so docs and data never drift', () => {
    const bible = readFileSync('docs/art/style-bible.md', 'utf8');
    const start = bible.indexOf('### 13.2 Per-asset budgets');
    const end = bible.indexOf('### 13.3', start);
    const section = bible.slice(start, end);
    const docRows = section
      .split('\n')
      .filter((l) => l.startsWith('|') && !l.startsWith('| Asset class') && !l.startsWith('|---'))
      .map((l) =>
        l
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim()),
      );
    expect(docRows.length).toBe(BUDGET_TABLE.classes.length);

    const parseMaxNumber = (cell: string): number => {
      const nums = [...cell.matchAll(/(\d+(?:\.\d+)?)\s*(k)?/g)].map(
        (m) => Number(m[1]) * (m[2] === 'k' ? 1000 : 1),
      );
      return Math.max(0, ...nums);
    };

    for (const row of docRows) {
      const [name = '', trisCell = '', , , matsCell = '', bonesCell = ''] = row;
      const cls = BUDGET_TABLE.classes.find((c) => c.docRow === name);
      expect(cls, `budgets.json entry for "${name}"`).toBeDefined();
      expect(cls?.maxTriangles, `${name} maxTriangles`).toBe(parseMaxNumber(trisCell));
      const expectedMats = matsCell === 'shared' ? 1 : parseMaxNumber(matsCell);
      expect(cls?.maxMaterials, `${name} maxMaterials`).toBe(expectedMats);
      const expectedBones = bonesCell === '—' ? 0 : parseMaxNumber(bonesCell);
      expect(cls?.maxBones, `${name} maxBones`).toBe(expectedBones);
    }
  });
});
