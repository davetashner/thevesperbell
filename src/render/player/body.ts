// The player's body (mw-e02.23, mw-e02.6): the grey-box humanoid rig in the knight's colours, animated
// from the sim's locomotion. Its origin is the feet and it faces −z (look yaw 0), matching the
// transform the testbed player binds to it. With the knight model (mw-e37.21) it is the knight, posed
// by the same rig; the boxes are the fallback for a model that did not load. The model is loaded
// before the scene is shown (mw-e01.22, src/game/player/body-model.ts), so the body is whole on the
// first frame and never swaps while the player watches. The animation runtime does not change.
//
// Render-only (needs a GPU context to draw), so it is excluded from unit coverage and verified by the
// Playwright testbed player e2e (e2e/testbed-player.spec.ts) and the first-frame e2e
// (e2e/first-frame.spec.ts).

import { createGreyboxRig, type GreyboxRig, type Rig } from '../animation/index';
import { stylizeMaterial } from '../materials/index.ts';
import { createKnightRig, KNIGHT_WRIST, knightHandShare, type KnightAssets } from './knight-model';

/** The player body's tint (the old capsule's parchment). */
export const PLAYER_BODY_COLOUR = 0xd8d2c4;

/** The player's body, and which model it wears. */
export interface PlayerBody extends GreyboxRig {
  /** `knight` with the knight model, `greybox` for the boxes (no model, or it did not load). */
  readonly model: 'knight' | 'greybox';
}

/**
 * The player's body: `rig` (the grey-box humanoid), named "player", wearing the knight `model` when
 * there is one and the boxes otherwise.
 */
export function createPlayerBody(rig: Rig, model?: KnightAssets): PlayerBody {
  const boxes = createGreyboxRig(rig, PLAYER_BODY_COLOUR);
  boxes.root.name = 'player';
  if (model === undefined) return { ...boxes, model: 'greybox' };
  // The model is kept for the whole page (one load, every area session), but its materials are this
  // body's own: the occlusion fade writes opacity into them, and a knight that crossed while faded
  // must not arrive faded. Textures stay shared. They are stylized like every other surface, so the
  // knight darkens in a dark ambient zone with the walls around him (mw-e37.444).
  const own: KnightAssets = {
    body: { ...model.body, material: stylizeMaterial(model.body.material.clone()) },
    props: model.props.map((prop) => ({
      ...prop,
      material: stylizeMaterial(prop.material.clone()),
    })),
  };
  const knight = createKnightRig(rig, own, {
    wrist: { pivot: KNIGHT_WRIST, hand: knightHandShare },
  });
  for (const child of boxes.root.children) child.visible = false;
  boxes.root.add(knight.root);
  return {
    root: boxes.root,
    model: 'knight',
    apply(pose) {
      boxes.apply(pose);
      knight.apply(pose);
    },
    lower(metres) {
      boxes.lower(metres);
      knight.lower(metres);
    },
  };
}
