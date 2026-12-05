// The dev texture preview's page side (mw-e37.450, ?texpreview=_incoming): resolves finish tileables to
// the local candidates the preview middleware serves (scripts/assets/texture-preview.ts), so the owner
// can judge unapproved textures in a scene. Loaded only by a dynamic import that src/main.ts guards
// with `__TEX_PREVIEW__ || import.meta.env.DEV`, so a production build has none of it. A candidate the
// folder lacks falls back to the shipped texture (or the flat colour), quietly.

import { shippedTextures, type TextureResolver } from './finishes.ts';

/** The preview's index URL; `pick` (?texpick=<id>:vN,…) chooses versions. */
export const PREVIEW_INDEX_URL = '/_incoming/index.json';

/** A resolver serving the local candidates first, then the shipped tileables. */
export function incomingTextures(pick: string | null): TextureResolver {
  const shipped = shippedTextures();
  const query = pick === null || pick === '' ? '' : `?pick=${encodeURIComponent(pick)}`;
  type Index = Record<string, { url: string } | undefined>;
  const index: Promise<Index> = fetch(`${PREVIEW_INDEX_URL}${query}`)
    .then((response) => (response.ok ? (response.json() as Promise<unknown>) : {}))
    .then((json) => (json as { textures?: Index }).textures ?? {})
    .catch((): Index => ({}));
  return async (textureId) => (await index)[textureId]?.url ?? (await shipped(textureId));
}
