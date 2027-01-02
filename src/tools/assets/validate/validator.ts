// End-to-end repository asset validator (mw-e37.2): naming, mirroring, CREDITS provenance/licences,
// glTF §13.2 budgets, runtime texture POT + KTX2, filled prompt verbatim preambles, approvals, and
// placeholder reporting. Never crashes on a single corrupt or malformed file.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { APPROVALS_PATH } from '../approvals/cli.ts';
import { parseApprovals, REQUIRED_GATES, type ApprovalRecord } from '../approvals/schema.ts';
import { committedFile, sha256File, validateApprovals } from '../approvals/validate.ts';
import {
  BUDGET_TABLE,
  resolveModelBudget,
  validateGltfBudget,
  type BudgetTable,
} from './budgets.ts';
import {
  CREDITS_PATH,
  findCreditRow,
  isProceduralSource,
  parseCreditsTable,
  validateCreditRows,
  validateRuntimeCredits,
  type FullCreditRow,
} from './credits.ts';
import { inspectGltfFile } from './gltf.ts';
import {
  RUNTIME_ROOT,
  SOURCE_ROOT,
  validateMirroring,
  type MirrorRuntimeEntry,
} from './mirroring.ts';
import { validateAssetId } from './naming.ts';
import { extractPreambles, validatePromptFile, type BiblePreambles } from './prompts.ts';
import { inspectTextureFile, TEXTURE_EXTENSIONS } from './textures.ts';
import type {
  PlaceholderEntry,
  ValidationIssue,
  ValidationReport,
  WaiverEntry,
} from './types.ts';
import { applyWaivers, DEFAULT_WAIVERS } from './waivers.ts';

export const STYLE_BIBLE_PATH = 'docs/art/style-bible.md';
export const AUDIO_BIBLE_PATH = 'docs/audio/audio-bible.md';
export const PROMPTS_ROOT = 'assets/prompts';
const MODEL_EXTENSIONS = new Set(['.glb', '.gltf']);

export interface ValidateOptions {
  /** Override waiver list (defaults to waivers.json; ignored when `strict` is true). */
  readonly waivers?: readonly WaiverEntry[];
  /** Disable all waivers so every rule is enforced strictly. */
  readonly strict?: boolean;
  /** Override bible preambles (defaults to reading style-bible.md and audio-bible.md). */
  readonly preambles?: BiblePreambles;
  /** Override §13.2 budget table (defaults to budgets.json). */
  readonly budgetTable?: BudgetTable;
}

function walkFiles(root: string, dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs)
    .sort()
    .flatMap((name) => {
      const rel = `${dir}/${name}`;
      return statSync(join(root, rel)).isDirectory() ? walkFiles(root, rel) : [rel];
    });
}

/** Collects source asset directories (`assets/source/<category>/<asset-id>`) that contain files. */
function discoverSourceDirs(root: string): { dirs: Set<string>; assetIds: string[] } {
  const dirs = new Set<string>();
  const assetIds = new Set<string>();
  for (const file of walkFiles(root, SOURCE_ROOT)) {
    const parts = file.slice(SOURCE_ROOT.length + 1).split('/');
    if (parts.length < 3) continue;
    const category = String(parts[0]);
    const id = String(parts[1]);
    dirs.add(`${SOURCE_ROOT}/${category}/${id}`);
    assetIds.add(id);
  }
  return { dirs, assetIds: [...assetIds].sort() };
}

function findBudgetSidecar(root: string, modelPath: string, assetId: string): string | undefined {
  const candidates = [
    `${dirname(modelPath)}/${assetId}.budget.json`,
    `${SOURCE_ROOT}/model/${assetId}/budget.json`,
  ];
  return candidates.find((candidate) => existsSync(join(root, candidate)));
}

function readApprovalsSafe(
  root: string,
  issues: ValidationIssue[],
): readonly ApprovalRecord[] | null {
  const abs = join(root, APPROVALS_PATH);
  if (!existsSync(abs)) return [];
  try {
    return parseApprovals(readFileSync(abs, 'utf8'), APPROVALS_PATH).records;
  } catch (error) {
    issues.push({
      rule: 'approvals:parse',
      target: APPROVALS_PATH,
      message: (error as Error).message,
    });
    return null;
  }
}

/** Runs every asset validation rule against `root` and returns a structured report. */
export async function validateAssets(
  root: string,
  options: ValidateOptions = {},
): Promise<ValidationReport> {
  const budgetTable = options.budgetTable ?? BUDGET_TABLE;
  const issues: ValidationIssue[] = [];

  // 1. Discover runtime files (excluding JSON sidecars) and source directories.
  const runtimeFiles = walkFiles(root, RUNTIME_ROOT).filter((p) => extname(p) !== '.json');
  const runtimeById = new Map<string, string[]>();
  for (const file of runtimeFiles) {
    const id = basename(file, extname(file));
    runtimeById.set(id, [...(runtimeById.get(id) ?? []), file]);
  }
  const runtimeAssets = [...runtimeById.entries()].map(([assetId, files]) => ({ assetId, files }));
  const { dirs: sourceDirs, assetIds: sourceAssetIds } = discoverSourceDirs(root);

  // 2. Naming checks across all runtime and source asset ids.
  const allAssetIds = [...new Set([...runtimeById.keys(), ...sourceAssetIds])].sort();
  for (const assetId of allAssetIds) {
    issues.push(...validateAssetId(assetId));
  }

  // 3. CREDITS.md parsing, row validation, runtime coverage, and placeholder inventory.
  let creditRows: readonly FullCreditRow[] = [];
  const creditsAbs = join(root, CREDITS_PATH);
  if (!existsSync(creditsAbs)) {
    issues.push({
      rule: 'credits:parse',
      target: CREDITS_PATH,
      message: `${CREDITS_PATH}: file not found`,
    });
  } else {
    const parsed = parseCreditsTable(readFileSync(creditsAbs, 'utf8'), CREDITS_PATH);
    creditRows = parsed.rows;
    issues.push(...parsed.issues);
    issues.push(...validateCreditRows(creditRows, CREDITS_PATH));
  }
  const rowLicenceTargets = new Set(
    issues.filter((i) => i.rule === 'credits:licence').map((i) => i.target),
  );
  for (const issue of validateRuntimeCredits([...runtimeById.keys()], creditRows)) {
    if (issue.rule === 'credits:licence' && rowLicenceTargets.has(issue.target)) continue;
    issues.push(issue);
  }

  const placeholders: PlaceholderEntry[] = [];
  let finals = 0;
  for (const asset of runtimeAssets) {
    const credit = findCreditRow(creditRows, asset.assetId);
    if (credit === undefined) continue;
    if (credit.placeholder) {
      placeholders.push({ assetId: asset.assetId, type: credit.type, files: asset.files });
    } else {
      finals++;
    }
  }

  // 4. Source/runtime folder mirroring (procedural ORIGINAL packs have no assets/source copy).
  const mirrorEntries: MirrorRuntimeEntry[] = runtimeFiles.map((file) => {
    const assetId = basename(file, extname(file));
    const credit = findCreditRow(creditRows, assetId);
    return {
      assetId,
      path: file,
      procedural: credit !== undefined && isProceduralSource(credit.source),
    };
  });
  issues.push(...validateMirroring(mirrorEntries, sourceDirs));

  // 5. glTF budget checks (.glb/.gltf under public/assets/).
  const modelFiles = runtimeFiles.filter((f) => MODEL_EXTENSIONS.has(extname(f).toLowerCase()));
  for (const modelPath of modelFiles) {
    const assetId = basename(modelPath, extname(modelPath));
    let budget;
    const sidecarPath = findBudgetSidecar(root, modelPath, assetId);
    if (sidecarPath !== undefined) {
      try {
        const sidecar: unknown = JSON.parse(readFileSync(join(root, sidecarPath), 'utf8'));
        budget = resolveModelBudget(assetId, sidecar, budgetTable);
      } catch (error) {
        issues.push({
          rule: 'gltf:sidecar',
          target: sidecarPath,
          message: `${sidecarPath}: invalid budget sidecar: ${(error as Error).message}`,
        });
        continue;
      }
    } else {
      budget = resolveModelBudget(assetId, undefined, budgetTable);
    }
    const inspected = await inspectGltfFile(join(root, modelPath));
    if (!inspected.ok) {
      issues.push({
        rule: 'gltf:parse',
        target: modelPath,
        message: `${modelPath}: cannot parse glTF: ${inspected.error}`,
      });
      continue;
    }
    issues.push(...validateGltfBudget(assetId, inspected.stats, budget));
  }

  // 6. Runtime texture checks (power-of-two + KTX2).
  const textureFiles = runtimeFiles.filter((f) => TEXTURE_EXTENSIONS.has(extname(f).toLowerCase()));
  for (const texPath of textureFiles) {
    issues.push(...(await inspectTextureFile(join(root, texPath), texPath)));
  }

  // 7. Filled prompt verbatim preamble checks.
  const promptFiles = walkFiles(root, PROMPTS_ROOT).filter(
    (f) => f.endsWith('.md') && !f.includes('/_templates/') && basename(f) !== 'README.md',
  );
  let promptsChecked = 0;
  if (promptFiles.length > 0) {
    const preambles =
      options.preambles ??
      extractPreambles(
        readFileSync(join(root, STYLE_BIBLE_PATH), 'utf8'),
        readFileSync(join(root, AUDIO_BIBLE_PATH), 'utf8'),
      );
    for (const promptPath of promptFiles) {
      const result = validatePromptFile(promptPath, readFileSync(join(root, promptPath), 'utf8'), preambles);
      if (result.checked) promptsChecked++;
      issues.push(...result.issues);
    }
  }

  // 8. Owner approval gates for credited runtime assets (mw-e37.3).
  const approvalRecords = readApprovalsSafe(root, issues);
  if (approvalRecords !== null) {
    const creditedRuntime = runtimeAssets.filter(
      (asset) => findCreditRow(creditRows, asset.assetId) !== undefined,
    );
    const approvalReport = validateApprovals({
      assets: creditedRuntime,
      credits: creditRows,
      records: approvalRecords,
      requiredGates: REQUIRED_GATES,
      committedFile: (record) => committedFile(root, record),
      hashOf: (path) => sha256File(join(root, path)),
    });
    for (const problem of approvalReport.problems) {
      const target = String(problem.split(':')[0]);
      issues.push({ rule: 'approvals:gate', target, message: problem });
    }
  }

  // 9. Apply waivers (skipped in strict mode).
  const activeWaivers = options.strict ? [] : (options.waivers ?? DEFAULT_WAIVERS);
  const partitioned = applyWaivers(issues, activeWaivers);

  return {
    ok: partitioned.active.length === 0,
    summary: {
      runtimeAssets: runtimeAssets.length,
      modelsChecked: modelFiles.length,
      texturesChecked: textureFiles.length,
      promptsChecked,
      creditsRows: creditRows.length,
      placeholders: placeholders.length,
      finals,
      errors: partitioned.active.length,
      waived: partitioned.waived.length,
      staleWaivers: partitioned.staleWaivers.length,
    },
    issues: partitioned.active,
    waived: partitioned.waived,
    staleWaivers: partitioned.staleWaivers,
    placeholders,
  };
}
