// Surface finishes (mw-e37.450): the texture a placement's `finish` (content SURFACE_FINISHES) lays
// over the grey box, tiled in world space by the stylized material's triplanar albedo. The registry
// names each finish's tileable and how many metres one tile covers; the texture manifest
// (texture-manifest.json, written by pnpm assets:build) says which tileables are shipped. A finish
// whose tileable is not shipped (not approved yet) resolves to nothing, and its surfaces keep the
// grey box's flat purpose colour without requesting a missing file.
//
// The dev texture preview (?texpreview=_incoming, ./texture-preview.ts) swaps the resolver for one that
// serves the local candidates under assets/_incoming, for the owner's review. Never in a production
// build.

import type { KitPurpose, SurfaceFinish } from '@content/index';
import type { ScenePieceFinish } from '@sim/index';
import manifest from './texture-manifest.json';

/** A finish's tileable and the metres one tile covers (style bible §14.2: one tile = 2 m × 2 m). */
export interface FinishLook {
  readonly texture: string;
  readonly tile: number;
}

/** The registry: every content finish and its tileable. */
export const FINISH_LOOKS: Readonly<Record<SurfaceFinish, FinishLook>> = {
  cobble: { texture: 'tex-stone-cobble-briar-01', tile: 2 },
  'plaster-timber': { texture: 'tex-plaster-timber-briar-01', tile: 2 },
  slate: { texture: 'tex-roof-slate-briar-01', tile: 2 },
  thatch: { texture: 'tex-thatch-briar-01', tile: 2 },
  planks: { texture: 'tex-wood-floor-inn-01', tile: 2 },
  // The owner's quay probe (mw-7w0): blocks of 80 to 140 cm, one tile is 4 m × 4 m.
  glenstone: { texture: 'tex-glenstone-quay-wendmouth-probe-01', tile: 4 },
};

/** Where a tileable is loaded from, or undefined to keep the flat colour. */
export type TextureResolver = (textureId: string) => Promise<string | undefined>;

/** The shipped tileables, by the texture manifest. */
export function shippedTextures(
  textures: Readonly<Record<string, { readonly url: string }>> = manifest.textures,
): TextureResolver {
  return (textureId) => Promise.resolve(textures[textureId]?.url);
}

/** A finish id's look, or undefined for an id the registry does not know. */
export function finishLook(finish: string): FinishLook | undefined {
  return (FINISH_LOOKS as Readonly<Record<string, FinishLook>>)[finish];
}

/** What a part draws with: its finish (if any) and whether the 1 m grid stays over it. */
export interface PartFinish {
  readonly finish: string | undefined;
  readonly grid: boolean;
}

/**
 * Finishes for scenes that predate placement finishes: the testbed's floors and the slice's walls,
 * floors and ledges wear the glenstone probe (mw-7w0), the testbed keeping its grid.
 */
export function sceneDefaultFinish(
  layoutId: string,
  purpose: KitPurpose,
): { readonly finish: ScenePieceFinish; readonly grid: boolean } | undefined {
  if (layoutId === 'testbed' && purpose === 'walkable') {
    return { finish: { top: 'glenstone' }, grid: true };
  }
  if (layoutId === 'slice' && ['walkable', 'blocking', 'climbable'].includes(purpose)) {
    return { finish: { sides: 'glenstone', top: 'glenstone' }, grid: false };
  }
  return undefined;
}

/**
 * The finishes of a part's sides and tops: its placement's finish, else the scene default. A
 * placement finish drops the grid (it is meant to look built); without any finish the grid stays.
 */
export function partFinishes(
  layoutId: string,
  purpose: KitPurpose,
  finish: ScenePieceFinish | undefined,
): { readonly sides: PartFinish; readonly top: PartFinish } {
  if (finish !== undefined) {
    return {
      sides: { finish: finish.sides, grid: finish.sides === undefined },
      top: { finish: finish.top, grid: finish.top === undefined },
    };
  }
  const fallback = sceneDefaultFinish(layoutId, purpose);
  return {
    sides: { finish: fallback?.finish.sides, grid: fallback?.grid ?? true },
    top: { finish: fallback?.finish.top, grid: fallback?.grid ?? true },
  };
}
