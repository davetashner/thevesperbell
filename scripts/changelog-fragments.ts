// Changelog fragments (mw-e41.41): a PR's player-facing note is one new file, changelog.d/<bead-id>.md,
// instead of a line inserted at the top of CHANGELOG.md's Unreleased section, where every open PR
// used to collide. Two PRs that add different files never conflict. This module validates fragments
// (for scripts/changelog-check.ts and the prechecks) and folds them into CHANGELOG.md
// (`pnpm changelog:fold`, scripts/changelog-fold-cli.ts), which the lead runs at a release and now
// and then between releases; CI never folds. See changelog.d/README.md.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const FRAGMENT_DIR = 'changelog.d';
/** The directory's own explanation; never a fragment. */
export const FRAGMENT_README = `${FRAGMENT_DIR}/README.md`;

const UNRELEASED = /^(## \[Unreleased\][ \t]*)(\n*)/m;
/** Lower-case letters, digits, dots, hyphens and underscores, starting with a letter or digit. */
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*\.md$/;
/** A sentence end, then optionally the bead ids: `… again. [mw-e04.25]` or `[mw-e25.31, mw-e25.24]`. */
const ENTRY_END = /[.!?)"](?: \[mw-[a-z0-9.]+(?:, mw-[a-z0-9.]+)*\])?$/;

export interface Fragment {
  /** Repo-relative path, `changelog.d/<name>.md`. */
  path: string;
  text: string;
}

/** The fragment path for a bead id or a short slug: different ids give different files. */
export function fragmentPath(slug: string): string {
  return `${FRAGMENT_DIR}/${slug}.md`;
}

/** Whether a repo-relative path is a fragment: anything in changelog.d/ except its README. */
export function isFragmentPath(path: string): boolean {
  return path.startsWith(`${FRAGMENT_DIR}/`) && path !== FRAGMENT_README;
}

/** The `- ` lines of a fragment, in order; blank lines are dropped. */
export function fragmentEntries(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l !== '');
}

/** What is wrong with a fragment, each message saying how to fix it. Empty when it is fine. */
export function fragmentErrors(path: string, text: string): string[] {
  const errors: string[] = [];
  const name = path.slice(FRAGMENT_DIR.length + 1);
  if (!SAFE_NAME.test(name)) {
    errors.push(
      `${path}: a fragment is named ${fragmentPath('<bead-id>')} (for example ` +
        `${fragmentPath('mw-e04.25')}): lower-case letters, digits, dots and hyphens, ending in ` +
        '.md, directly in the directory. Rename it.',
    );
  }
  const entries = fragmentEntries(text);
  if (entries.length === 0) {
    errors.push(
      `${path} is empty. Write one line starting with "- " that says what players will notice, ` +
        'or delete the file.',
    );
  }
  entries.forEach((entry, i) => {
    const where = `${path} line ${String(i + 1)}`;
    if (!/^- \S/.test(entry)) {
      errors.push(
        `${where}: every line is one note starting with "- " (no headings, no wrapped or indented ` +
          `lines). Put each note on a single line: ${JSON.stringify(entry.slice(0, 60))}`,
      );
    } else if (!ENTRY_END.test(entry)) {
      errors.push(
        `${where}: end the note with a full stop, optionally followed by the bead id in the form ` +
          `[mw-e04.25]: ${JSON.stringify(entry.slice(-60))}`,
      );
    }
  });
  return errors;
}

/**
 * The changelog with every fragment's notes put directly under `## [Unreleased]`, above the notes
 * already there, in file-name order. Undefined when the changelog has no such heading.
 */
export function foldInto(changelog: string, fragments: readonly Fragment[]): string | undefined {
  if (!UNRELEASED.test(changelog)) return undefined;
  const notes = [...fragments]
    .sort((a, b) => (a.path < b.path ? -1 : 1))
    .flatMap((f) => fragmentEntries(f.text));
  if (notes.length === 0) return changelog;
  return changelog.replace(
    UNRELEASED,
    (_all, heading: string, gap: string) =>
      `${heading}${gap === '' ? '\n' : gap}${notes.join('\n')}\n`,
  );
}

/** Every fragment in `<root>/changelog.d`, sorted by name. No directory means no fragments. */
export function readFragments(root: string): Fragment[] {
  let names: string[];
  try {
    names = readdirSync(join(root, FRAGMENT_DIR));
  } catch {
    return [];
  }
  return names
    .map((name) => `${FRAGMENT_DIR}/${name}`)
    .filter(isFragmentPath)
    .sort()
    .map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
}

/**
 * `pnpm changelog:fold [--check]`: moves every fragment's notes into CHANGELOG.md and deletes the
 * fragments. `--check` validates and prints what would move, writing nothing. With no fragments it
 * does nothing, so running it twice is safe. Returns the exit code: 0 done, 1 a malformed fragment
 * or changelog, 2 usage.
 */
export function main(argv: readonly string[], root = '.'): number {
  const unknown = argv.find((a) => a !== '--check');
  if (unknown !== undefined) {
    console.log(`unknown argument ${unknown}\nusage: pnpm changelog:fold [--check]`);
    return 2;
  }
  const check = argv.includes('--check');
  const fragments = readFragments(root);
  const errors = fragments.flatMap((f) => fragmentErrors(f.path, f.text));
  const changelogPath = join(root, 'CHANGELOG.md');
  let folded: string | undefined;
  try {
    folded = foldInto(readFileSync(changelogPath, 'utf8'), fragments);
  } catch {
    folded = undefined;
  }
  if (folded === undefined)
    errors.push('CHANGELOG.md is missing or has no "## [Unreleased]" heading.');
  if (errors.length > 0 || folded === undefined) {
    for (const e of errors) console.log(`FAIL ${e}`);
    return 1;
  }
  if (fragments.length === 0) {
    console.log('No changelog fragments to fold.');
    return 0;
  }
  const notes = fragments.flatMap((f) => fragmentEntries(f.text));
  const summary = `${String(notes.length)} note(s) from ${String(fragments.length)} fragment(s)`;
  if (check) {
    for (const n of notes) console.log(n);
    console.log(`${summary} not yet in CHANGELOG.md; pnpm changelog:fold moves them.`);
    return 0;
  }
  writeFileSync(changelogPath, folded);
  for (const f of fragments) rmSync(join(root, f.path));
  console.log(`Folded ${summary} into CHANGELOG.md under "## [Unreleased]".`);
  return 0;
}
