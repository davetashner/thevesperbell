import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  foldInto,
  fragmentEntries,
  fragmentErrors,
  fragmentPath,
  isFragmentPath,
  main,
  readFragments,
} from './changelog-fragments.ts';

const CHANGELOG = '# Changelog\n\nIntro.\n\n## [Unreleased]\n- Old note. [mw-e01.1]\n';

describe('fragment paths', () => {
  it('AC-1: two beads give two different files, so their PRs never touch the same path', () => {
    expect(fragmentPath('mw-e04.25')).toBe('changelog.d/mw-e04.25.md');
    expect(fragmentPath('mw-e11.29')).toBe('changelog.d/mw-e11.29.md');
    expect(fragmentPath('mw-e04.25')).not.toBe(fragmentPath('mw-e11.29'));
    expect(fragmentErrors(fragmentPath('mw-e04.25'), '- A note.\n')).toEqual([]);
  });

  it('everything in changelog.d except its README is a fragment', () => {
    expect(isFragmentPath('changelog.d/mw-e04.25.md')).toBe(true);
    expect(isFragmentPath('changelog.d/Notes.txt')).toBe(true);
    expect(isFragmentPath('changelog.d/README.md')).toBe(false);
    expect(isFragmentPath('CHANGELOG.md')).toBe(false);
    expect(isFragmentPath('docs/changelog.d/x.md')).toBe(false);
  });

  it('the committed directory explains itself', () => {
    expect(readFileSync('changelog.d/README.md', 'utf8')).toContain('pnpm changelog:fold');
  });
});

describe('fragmentErrors', () => {
  it('accepts house-style notes: one "- " line each, with or without bead ids', () => {
    for (const text of [
      '- Alarm bells remember being jammed across save and load. [mw-e11.29]\n',
      '- The fast-travel map now passes the quay. [mw-e25.31, mw-e25.24]',
      '- A guard says "Must be rats."\r\n\r\n- Is that all? [mw-e07.15]\n',
      '- Blink reaches 8 m (a ledge 7 m away and 3 m up)\n- Done!\n',
    ]) {
      expect(fragmentErrors('changelog.d/mw-e11.29.md', text), text).toEqual([]);
    }
    expect(fragmentErrors('changelog.d/stamina-gasp_2.md', '- A note.\n')).toEqual([]);
  });

  it('rejects an unsafe file name and says how to name it', () => {
    for (const path of [
      'changelog.d/My Note.md',
      'changelog.d/MW-E04.md',
      'changelog.d/note.txt',
      'changelog.d/sub/note.md',
      'changelog.d/.hidden.md',
    ]) {
      expect(fragmentErrors(path, '- A note.\n'), path).toEqual([
        expect.stringContaining('named changelog.d/<bead-id>.md'),
      ]);
    }
  });

  it('rejects an empty fragment', () => {
    expect(fragmentErrors('changelog.d/a.md', ' \n\n')).toEqual([
      expect.stringContaining('changelog.d/a.md is empty'),
    ]);
  });

  it('rejects lines that are not single "- " notes, naming the line', () => {
    const errors = fragmentErrors(
      'changelog.d/a.md',
      '### Added\n- A wrapped note that goes on\n  onto a second line.\n-No space.\n',
    );
    expect(errors).toHaveLength(4);
    expect(errors[0]).toContain(
      'changelog.d/a.md line 1: every line is one note starting with "- "',
    );
    expect(errors[1]).toContain('line 2: end the note with a full stop');
    expect(errors[2]).toContain('line 3: every line');
    expect(errors[3]).toContain('line 4: every line');
  });

  it('rejects a note with no full stop or a malformed bead id', () => {
    for (const line of ['- No full stop', '- A note. [e04.25]', '- A note. [mw-e04.25] extra']) {
      expect(fragmentErrors('changelog.d/a.md', line), line).toEqual([
        expect.stringContaining('[mw-e04.25]'),
      ]);
    }
  });
});

describe('foldInto', () => {
  it('AC-3: puts the notes under Unreleased, above the old ones, in file-name order', () => {
    const folded = foldInto(CHANGELOG, [
      { path: 'changelog.d/mw-e11.29.md', text: '- Bells. [mw-e11.29]\n' },
      { path: 'changelog.d/mw-e04.25.md', text: '- Gasp. [mw-e04.25]\n\n- Grunt. [mw-e04.25]\n' },
      { path: 'changelog.d/mw-e08.27.md', text: '- Basins. [mw-e08.27]\n' },
    ]);
    expect(folded).toBe(
      '# Changelog\n\nIntro.\n\n## [Unreleased]\n- Gasp. [mw-e04.25]\n- Grunt. [mw-e04.25]\n' +
        '- Basins. [mw-e08.27]\n- Bells. [mw-e11.29]\n- Old note. [mw-e01.1]\n',
    );
    expect(fragmentEntries('- A.  \n\n- B.\n')).toEqual(['- A.', '- B.']);
  });

  it('keeps a blank line after the heading, and copes with a heading at the end of the file', () => {
    const one = [{ path: 'changelog.d/a.md', text: '- New. $1 $& stay literal.\n' }];
    expect(foldInto('## [Unreleased]\n\n- Old.\n', one)).toBe(
      '## [Unreleased]\n\n- New. $1 $& stay literal.\n- Old.\n',
    );
    expect(foldInto('# Changelog\n\n## [Unreleased]', one)).toBe(
      '# Changelog\n\n## [Unreleased]\n- New. $1 $& stay literal.\n',
    );
  });

  it('leaves the changelog alone with nothing to fold, and refuses one without Unreleased', () => {
    expect(foldInto(CHANGELOG, [])).toBe(CHANGELOG);
    expect(foldInto('# Changelog\n\n## [0.1.0]\n', [])).toBeUndefined();
  });
});

describe('main (pnpm changelog:fold)', () => {
  const dirs: string[] = [];
  const repo = (fragments: Record<string, string>, changelog: string | null = CHANGELOG) => {
    const root = mkdtempSync(join(tmpdir(), 'changelog-fold-'));
    dirs.push(root);
    if (changelog !== null) writeFileSync(join(root, 'CHANGELOG.md'), changelog);
    mkdirSync(join(root, 'changelog.d'));
    writeFileSync(join(root, 'changelog.d', 'README.md'), '# Fragments\n');
    for (const [name, text] of Object.entries(fragments)) {
      writeFileSync(join(root, 'changelog.d', name), text);
    }
    return root;
  };
  const output = (): string[] => {
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((m: unknown) => {
      out.push(String(m));
    });
    return out;
  };
  afterEach(() => {
    vi.restoreAllMocks();
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true });
  });

  it('AC-3: folds every fragment into CHANGELOG.md, removes them, and is idempotent', () => {
    const out = output();
    const root = repo({ 'mw-e11.29.md': '- Bells. [mw-e11.29]\n', 'mw-e04.25.md': '- Gasp.\n' });
    expect(readFragments(root).map((f) => f.path)).toEqual([
      'changelog.d/mw-e04.25.md',
      'changelog.d/mw-e11.29.md',
    ]);
    expect(main([], root)).toBe(0);
    const folded = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    expect(folded).toBe(
      '# Changelog\n\nIntro.\n\n## [Unreleased]\n- Gasp.\n- Bells. [mw-e11.29]\n- Old note. [mw-e01.1]\n',
    );
    expect(readFragments(root)).toEqual([]);
    expect(existsSync(join(root, 'changelog.d', 'README.md'))).toBe(true);
    expect(out.at(-1)).toBe(
      'Folded 2 note(s) from 2 fragment(s) into CHANGELOG.md under "## [Unreleased]".',
    );
    expect(main([], root)).toBe(0);
    expect(out.at(-1)).toBe('No changelog fragments to fold.');
    expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(folded);
  });

  it('AC-3: --check prints the pending notes and writes nothing', () => {
    const out = output();
    const root = repo({ 'mw-e04.25.md': '- Gasp.\n' });
    expect(main(['--check'], root)).toBe(0);
    expect(out).toEqual([
      '- Gasp.',
      '1 note(s) from 1 fragment(s) not yet in CHANGELOG.md; pnpm changelog:fold moves them.',
    ]);
    expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG);
    expect(readFragments(root)).toHaveLength(1);
  });

  it('a malformed fragment stops the fold and changes nothing', () => {
    const out = output();
    const root = repo({ 'mw-e04.25.md': '- Gasp.\n', 'bad.md': 'no dash\n' });
    expect(main([], root)).toBe(1);
    expect(out).toEqual([expect.stringMatching(/^FAIL changelog\.d\/bad\.md line 1/)]);
    expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(CHANGELOG);
    expect(readFragments(root)).toHaveLength(2);
  });

  it('a missing changelog, or one without Unreleased, fails', () => {
    const out = output();
    expect(main([], repo({ 'a.md': '- A.\n' }, null))).toBe(1);
    expect(main(['--check'], repo({}, '# Changelog\n'))).toBe(1);
    expect(out).toEqual([
      'FAIL CHANGELOG.md is missing or has no "## [Unreleased]" heading.',
      'FAIL CHANGELOG.md is missing or has no "## [Unreleased]" heading.',
    ]);
  });

  it('no changelog.d directory means nothing to fold; an unknown flag is a usage error', () => {
    const out = output();
    const root = mkdtempSync(join(tmpdir(), 'changelog-fold-'));
    dirs.push(root);
    writeFileSync(join(root, 'CHANGELOG.md'), CHANGELOG);
    expect(main([], root)).toBe(0);
    expect(main(['--dry'], root)).toBe(2);
    expect(out.at(-1)).toContain('usage: pnpm changelog:fold [--check]');
  });

  it('the CLI checks the repo itself and sets the process exit code', async () => {
    output();
    const argv = process.argv;
    process.argv = ['node', 'changelog-fold-cli.ts', '--check'];
    try {
      await import('./changelog-fold-cli.ts');
      expect(process.exitCode).toBe(0);
    } finally {
      process.argv = argv;
      process.exitCode = undefined;
    }
  });
});
