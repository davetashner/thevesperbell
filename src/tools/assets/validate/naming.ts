// Asset-id naming rules (style bible §15.1, audio bible §6, mw-e37.2): lower-kebab-case ASCII,
// ≤ 64 characters, beginning with a recognised category prefix.
import type { ValidationIssue } from './types.ts';

export const MAX_ASSET_ID_LENGTH = 64;

/** Lower-kebab-case ASCII with at least two hyphen-separated segments (style bible §15.1). */
export const ASSET_ID_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

/** Category prefixes defined in docs/art/style-bible.md §15.1 and docs/audio/audio-bible.md §6. */
export const ALLOWED_PREFIXES = [
  'concept-',
  'char-',
  'creature-',
  'env-',
  'tex-',
  'prop-',
  'model-',
  'anim-',
  'ui-',
  'icon-item-',
  'icon-spell-',
  'portrait-',
  'book-',
  'vfx-',
  'sky-',
  'keyart-',
  'music-',
  'amb-',
  'sfx-',
  'kit-',
  'font-',
] as const;

/** Validates one asset id against length, lower-kebab-case regex, and category prefix rules. */
export function validateAssetId(assetId: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (assetId.length > MAX_ASSET_ID_LENGTH) {
    issues.push({
      rule: 'naming:length',
      target: assetId,
      message: `naming rule (style bible §15.1): "${assetId}" is ${String(assetId.length)} chars, exceeding max length ${String(MAX_ASSET_ID_LENGTH)}`,
    });
  }
  if (!ASSET_ID_REGEX.test(assetId)) {
    issues.push({
      rule: 'naming:kebab-case',
      target: assetId,
      message: `naming rule (style bible §15.1): "${assetId}" must be lower-kebab-case ASCII matching ${String(ASSET_ID_REGEX)}`,
    });
    return issues;
  }
  if (!ALLOWED_PREFIXES.some((prefix) => assetId.startsWith(prefix))) {
    issues.push({
      rule: 'naming:prefix',
      target: assetId,
      message: `naming rule (style bible §15.1): "${assetId}" must start with an allowed category prefix (${ALLOWED_PREFIXES.join(', ')})`,
    });
  }
  return issues;
}
