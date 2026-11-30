# Changelog fragments

A PR that changes what players or site visitors can see adds **one new file here** instead of editing
`CHANGELOG.md`. Every open PR used to insert its line at the top of `## [Unreleased]`, so each merge
put the others in conflict; two PRs that add different files never conflict (mw-e41.41).

## Writing one

- Name: `changelog.d/<bead-id>.md`, for example `changelog.d/mw-e04.25.md`. Lower-case letters,
  digits, dots and hyphens. A second PR for the same bead adds a suffix: `mw-e04.25-grunt.md`. A PR
  with no bead uses a short slug.
- Content: exactly the text that would have gone under Unreleased. One note per line, each a single
  line starting with `- `, written for players, ending with a full stop and, when there is one, the
  bead id:

  ```markdown
  - Alarm bells remember being jammed across save and load. [mw-e11.29]
  ```

  Several notes are several `- ` lines. No headings, no wrapped or indented lines.
- Nothing visible changes? Add no fragment; label the PR `no-changelog`.

CI's `changelog` check (`scripts/changelog-check.ts`) and `pnpm prechecks` accept a fragment as the
PR's note and fail a malformed one with a message that says what to fix. PRs opened before fragments
that edit `CHANGELOG.md` directly still pass; new PRs use a fragment.

## Folding

`pnpm changelog:fold` moves every fragment's notes to the top of `## [Unreleased]` in `CHANGELOG.md`,
in file-name order, and deletes the fragments. `pnpm changelog:fold --check` prints the pending notes
and writes nothing. The lead runs the fold when cutting a release (before the Unreleased section is
given its version) and now and then between releases, in a PR of its own or with the beads export.
CI never folds: a commit to main per merge would retrigger CI and conflict with open PRs.

Until a fold, the unreleased notes are the Unreleased section of `CHANGELOG.md` plus the fragments
here. Nothing in the build, the site or the release tooling reads `CHANGELOG.md` today; a tool that
starts to must run the fold first or read this directory as well.
