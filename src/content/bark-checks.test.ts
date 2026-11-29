// mw-e09.13: bark tables are checked against the behaviours that speak them.
import { describe, expect, it } from 'vitest';
import { gameContentSources } from './game-content.ts';
import { checkBarkTables } from './bark-checks.ts';
import { barkTableSchema } from './types/bark-table.ts';
import { ContentLoadError, loadContent, type ContentSource } from './loader.ts';
import { contentChecks, contentTypes } from './registry.ts';

type Json = Record<string, unknown>;

const WATCH = 'bark-table/watch.json';

/** Every problem loading the game content with `edit` applied to the watch table, plus `extra` files. */
function issuesWith(edit: (json: Json) => void, extra: readonly ContentSource[] = []): string[] {
  const sources: ContentSource[] = gameContentSources().map((source) => {
    if (!source.path.endsWith(WATCH)) return source;
    const json = JSON.parse(source.text) as Json;
    edit(json);
    return { ...source, text: JSON.stringify(json) };
  });
  try {
    loadContent(contentTypes, [...sources, ...extra], contentChecks);
  } catch (error) {
    if (!(error instanceof ContentLoadError)) throw error;
    return error.issues.map((i) => `${i.file}#${i.pointer}: ${i.message}`);
  }
  return [];
}

const lines = (json: Json) => json['lines'] as Record<string, unknown>;

describe('bark table validation (mw-e09.13)', () => {
  it('the shipped tables load clean', () => {
    expect(issuesWith(() => undefined)).toEqual([]);
  });

  it('AC-5: a table referencing an unknown transition key fails validation', () => {
    const found = issuesWith((json) => {
      lines(json)['startled.heard'] = [{ text: 'Eek.' }];
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${WATCH}#/lines/startled.heard`);
    expect(found[0]).toContain('Invalid key');
  });

  it('AC-5: a key for a state none of its behaviours defines fails, naming them', () => {
    // The Watch never fights: the watchman has no Combat state.
    const found = issuesWith((json) => {
      lines(json)['combat.saw'] = [{ text: 'Have at you!' }];
    });
    expect(found).toEqual([
      `src/content/data/${WATCH}#/lines/combat.saw: bark-table:watch has lines for "combat.saw", but none of its behaviours (watchman) defines the combat state`,
    ]);
    // A key only one of a shared table's speakers reaches is fine: only the watchman investigates.
    expect(
      issuesWith((json) => {
        json['behaviours'] = ['watchman', 'duellist'];
      }),
    ).toEqual([]);
  });

  it('an unknown behaviour is a broken reference, and a behaviour speaks only one table', () => {
    const unknown = issuesWith((json) => {
      json['behaviours'] = ['watchman', 'night-porter'];
    });
    expect(unknown).toHaveLength(1);
    expect(unknown[0]).toContain(`${WATCH}#/behaviours/1`);
    const second: ContentSource = {
      path: 'src/content/data/bark-table/second.json',
      text: JSON.stringify({
        id: 'second',
        notes: 'A second table for the watchman.',
        behaviours: ['watchman'],
        lines: { unaware: [{ text: 'Hm.' }] },
      }),
    };
    const twice = issuesWith(() => undefined, [second]);
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatch(
      /#\/behaviours\/0: bark-table:\w+ names behaviour "watchman", which already speaks bark-table:\w+/,
    );
    // Run on its own, the check treats an unknown behaviour as one with no states.
    const table = barkTableSchema.parse({
      id: 'lost',
      notes: 'A table for nobody.',
      behaviours: ['night-porter'],
      lines: { unaware: [{ text: 'Hm.' }] },
    });
    expect(checkBarkTables([{ type: 'bark-table', file: 'lost.json', value: table }])).toEqual([
      {
        file: 'lost.json',
        pointer: '/lines/unaware',
        message:
          'bark-table:lost has lines for "unaware", but none of its behaviours (night-porter) defines the unaware state',
      },
    ]);
  });
});
