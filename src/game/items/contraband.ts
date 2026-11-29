// Forbidden books and spells in the running game (mw-e07.6): content's legality, lawful factions and
// whispering books handed to the sim's contraband watch (src/sim/magic/legality.ts).
//
// A spell is as legal as its school (`SCHOOL_LEGALITY`); a book's own `legality` is never looser than
// its school's, so it is used as written. Lawful factions are the ones with `lawful: true`.

import { SCHOOL_LEGALITY } from '@content/index';
import type { GameContent } from '@content/index';
import {
  installContraband,
  inventoryOf,
  type ContrabandOptions,
  type EntityId,
  type Legality,
  type WhisperSpec,
  type World,
} from '@sim/index';

/** The sim's contraband options for `content`. */
export function contrabandOptions(
  content: Pick<GameContent, 'all'>,
  player: () => EntityId | undefined,
): ContrabandOptions {
  const books = new Map<string, Legality>();
  const whispers = new Map<string, WhisperSpec>();
  for (const item of content.all('item')) {
    if (item.category !== 'book') continue;
    books.set(item.id, item.book.legality);
    if (item.book.whispers !== undefined) whispers.set(item.id, item.book.whispers);
  }
  const spells = new Map(
    content.all('spell').map((spell) => [spell.id, SCHOOL_LEGALITY[spell.school]]),
  );
  return {
    player,
    bookLegality: (id) => books.get(id),
    spellLegality: (id) => spells.get(id),
    lawfulFactions: new Set(
      content
        .all('faction')
        .filter((f) => f.lawful)
        .map((f) => f.id),
    ),
    whispers,
    carries: (world, actor, book) =>
      inventoryOf(world, actor)?.items.some((item) => item.defId === book) ?? false,
  };
}

/** Installs the contraband watch on `world`; returns the uninstall function. */
export function startContraband(
  world: World<never>,
  content: Pick<GameContent, 'all'>,
  player: () => EntityId | undefined,
): () => void {
  return installContraband(world, contrabandOptions(content, player));
}
