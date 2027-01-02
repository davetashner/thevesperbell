// Shared types for the asset validator (mw-e37.2).

export const VALIDATION_RULES = [
  'naming:length',
  'naming:kebab-case',
  'naming:prefix',
  'mirroring:missing-source',
  'credits:parse',
  'credits:missing',
  'credits:licence',
  'credits:field',
  'gltf:parse',
  'gltf:triangles',
  'gltf:materials',
  'gltf:bones',
  'gltf:texture-size',
  'gltf:texture-pot',
  'gltf:sidecar',
  'texture:parse',
  'texture:power-of-two',
  'texture:ktx2',
  'prompt:missing-block',
  'prompt:preamble',
  'approvals:parse',
  'approvals:gate',
] as const;

export type ValidationRule = (typeof VALIDATION_RULES)[number];

export interface ValidationIssue {
  readonly rule: ValidationRule;
  /** Asset id or repo-relative path that failed. */
  readonly target: string;
  readonly message: string;
}

export interface WaiverEntry {
  readonly rule: ValidationRule;
  /** Exact target (asset id or repo-relative path) or `*` glob. */
  readonly match: string;
  readonly reason: string;
  readonly bead: string;
}

export interface WaiverGroup {
  readonly rule: ValidationRule;
  /** One or more exact targets or `*` globs covered by the same bead and reason. */
  readonly matches: readonly string[];
  readonly reason: string;
  readonly bead: string;
}

export interface WaivedIssue extends ValidationIssue {
  readonly bead: string;
  readonly reason: string;
}

export interface StaleWaiver {
  readonly rule: ValidationRule;
  readonly match: string;
  readonly bead: string;
}

export interface PlaceholderEntry {
  readonly assetId: string;
  readonly type: string;
  readonly files: readonly string[];
}

export interface ValidationSummary {
  readonly runtimeAssets: number;
  readonly modelsChecked: number;
  readonly texturesChecked: number;
  readonly promptsChecked: number;
  readonly creditsRows: number;
  readonly placeholders: number;
  readonly finals: number;
  readonly errors: number;
  readonly waived: number;
  readonly staleWaivers: number;
}

export interface ValidationReport {
  readonly ok: boolean;
  readonly summary: ValidationSummary;
  readonly issues: readonly ValidationIssue[];
  readonly waived: readonly WaivedIssue[];
  readonly staleWaivers: readonly StaleWaiver[];
  readonly placeholders: readonly PlaceholderEntry[];
}
