// Per-asset glTF budget rules loaded from budgets.json (docs/art/style-bible.md §13.2, mw-e37.2).
// Budget classes are inferred from the longest matching asset-id prefix and can be overridden via
// a sidecar JSON (selecting a class or overriding individual numeric limits).
import { z } from 'zod';
import budgetsJson from './budgets.json' with { type: 'json' };
import { isPowerOfTwo } from './textures.ts';
import type { ValidationIssue } from './types.ts';

const budgetClassSchema = z.strictObject({
  id: z.string().min(1),
  docRow: z.string().min(1),
  prefixes: z.array(z.string().min(1)),
  maxTriangles: z.number().int().positive(),
  maxMaterials: z.number().int().positive(),
  maxBones: z.number().int().nonnegative(),
  maxTextureSize: z.number().int().positive(),
});

const budgetTableSchema = z.strictObject({
  $comment: z.string(),
  classes: z.array(budgetClassSchema).min(1),
  defaultClass: z.string().min(1),
});

export type BudgetClass = z.infer<typeof budgetClassSchema>;
export type BudgetTable = z.infer<typeof budgetTableSchema>;

/** Sidecar JSON override for a single model's budget class or numeric caps. */
export const budgetSidecarSchema = z.strictObject({
  budgetClass: z.string().min(1).optional(),
  maxTriangles: z.number().int().positive().optional(),
  maxMaterials: z.number().int().positive().optional(),
  maxBones: z.number().int().nonnegative().optional(),
  maxTextureSize: z.number().int().positive().optional(),
});
export type BudgetSidecar = z.infer<typeof budgetSidecarSchema>;

export const BUDGET_TABLE: BudgetTable = budgetTableSchema.parse(budgetsJson);

export interface ResolvedBudget {
  readonly classId: string;
  readonly maxTriangles: number;
  readonly maxMaterials: number;
  readonly maxBones: number;
  readonly maxTextureSize: number;
}

export interface GltfTextureInfo {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: string;
}

export interface GltfStats {
  readonly triangles: number;
  readonly materials: number;
  readonly bones: number;
  readonly textures: readonly GltfTextureInfo[];
}

function classById(table: BudgetTable, id: string): BudgetClass {
  const found = table.classes.find((c) => c.id === id);
  if (found === undefined) {
    const known = table.classes.map((c) => c.id).join(', ');
    throw new Error(`unknown budget class "${id}" (known: ${known})`);
  }
  return found;
}

/** Infers the budget class from the longest matching prefix, then applies any sidecar override. */
export function resolveModelBudget(
  assetId: string,
  sidecar?: unknown,
  table: BudgetTable = BUDGET_TABLE,
): ResolvedBudget {
  const overrides = sidecar === undefined ? {} : budgetSidecarSchema.parse(sidecar);
  let base: BudgetClass | undefined;
  if (overrides.budgetClass !== undefined) {
    base = classById(table, overrides.budgetClass);
  } else {
    let bestLen = -1;
    for (const cls of table.classes) {
      for (const prefix of cls.prefixes) {
        if (assetId.startsWith(prefix) && prefix.length > bestLen) {
          bestLen = prefix.length;
          base = cls;
        }
      }
    }
    base ??= classById(table, table.defaultClass);
  }
  return {
    classId: base.id,
    maxTriangles: overrides.maxTriangles ?? base.maxTriangles,
    maxMaterials: overrides.maxMaterials ?? base.maxMaterials,
    maxBones: overrides.maxBones ?? base.maxBones,
    maxTextureSize: overrides.maxTextureSize ?? base.maxTextureSize,
  };
}

/** Checks every glTF budget dimension independently, reporting actual vs limit for each violation. */
export function validateGltfBudget(
  assetId: string,
  stats: GltfStats,
  budget: ResolvedBudget,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (stats.triangles > budget.maxTriangles) {
    issues.push({
      rule: 'gltf:triangles',
      target: assetId,
      message: `${assetId} (${budget.classId}): ${String(stats.triangles)} triangles exceeds budget of ${String(budget.maxTriangles)}`,
    });
  }
  if (stats.materials > budget.maxMaterials) {
    issues.push({
      rule: 'gltf:materials',
      target: assetId,
      message: `${assetId} (${budget.classId}): ${String(stats.materials)} materials exceeds budget of ${String(budget.maxMaterials)}`,
    });
  }
  if (stats.bones > budget.maxBones) {
    issues.push({
      rule: 'gltf:bones',
      target: assetId,
      message: `${assetId} (${budget.classId}): ${String(stats.bones)} bones exceeds budget of ${String(budget.maxBones)}`,
    });
  }
  for (const tex of stats.textures) {
    if (tex.width > budget.maxTextureSize || tex.height > budget.maxTextureSize) {
      issues.push({
        rule: 'gltf:texture-size',
        target: assetId,
        message: `${assetId} (${budget.classId}): texture ${tex.name} (${String(tex.width)}x${String(tex.height)}) exceeds budget of ${String(budget.maxTextureSize)}x${String(budget.maxTextureSize)}`,
      });
    }
    if (!isPowerOfTwo(tex.width) || !isPowerOfTwo(tex.height)) {
      issues.push({
        rule: 'gltf:texture-pot',
        target: assetId,
        message: `${assetId} (${budget.classId}): texture ${tex.name} (${String(tex.width)}x${String(tex.height)}) is not power-of-two`,
      });
    }
  }
  return issues;
}
