import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/game-content';
import { addInventory, InventoryRules, World } from '@sim/index';
import { contrabandOptions, startContraband } from './contraband';

const content = loadGameContent();

describe('contraband from content (mw-e07.6)', () => {
  it('AC-1: books carry their own legality, spells their school’s, and the Watch is lawful', () => {
    const options = contrabandOptions(content, () => undefined);
    expect(options.bookLegality('book-bone-ledger')).toBe('forbidden');
    expect(options.bookLegality('book-nope')).toBeUndefined();
    expect(options.spellLegality('ember')).toBe('licensed');
    expect(options.spellLegality('nope')).toBeUndefined();
    expect([...options.lawfulFactions]).toEqual(['bridge-watch']);
    expect([...options.whispers.keys()]).toEqual(['book-bone-ledger']);
  });

  it('AC-3: a book counts as carried only while it is in the pack', () => {
    const world = new World<never>({ seed: 1 });
    const options = contrabandOptions(content, () => undefined);
    const actor = world.spawn();
    expect(options.carries(world, actor, 'book-bone-ledger')).toBe(false);
    addInventory(world, actor);
    expect(options.carries(world, actor, 'book-bone-ledger')).toBe(false);
    new InventoryRules(content.all('item')).add(world, actor, 'book-bone-ledger', 1);
    expect(options.carries(world, actor, 'book-bone-ledger')).toBe(true);
    const off = startContraband(world, content, () => undefined);
    off();
  });
});
