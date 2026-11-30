// Lift platforms on screen (mw-e42.6): one box per part of the lift's kit piece, hung from the
// platform's origin, so following the sim's height (src/game/mechanisms `readLiftPlatform`) carries
// the whole cage up and down. Grey-box by design: every part shares one unit box and one material in
// the kit's interactive blue, and casts a shadow like the level it travels through. Cage art is E37.
// A removed platform is only taken out of the scene (`disposeLiftPlatform`): the shared geometry and
// material are never freed.
//
// Render-only (needs a GPU context to draw), so it is excluded from unit coverage and verified by the
// Playwright lift e2e (e2e/lift.spec.ts).

import { BoxGeometry, Color, Group, Mesh, type Object3D } from 'three';
import type { Vec3 } from '@sim/index';
import { StylizedMaterial } from '../materials/index.ts';

/** The greybox interactive blue (src/render/greybox PURPOSE_COLOURS.interactive). */
const PLATFORM_COLOUR = 0x3d7bc4;

let box: BoxGeometry | undefined;
let material: StylizedMaterial | undefined;

/** A lift platform: `parts` (size and centre, metres) about the object's origin. */
export function createLiftPlatform(
  parts: readonly { readonly size: Vec3; readonly centre: Vec3 }[],
): Object3D {
  box ??= new BoxGeometry(1, 1, 1);
  material ??= new StylizedMaterial({ color: new Color(PLATFORM_COLOUR), roughness: 0.85 });
  const platform = new Group();
  platform.name = 'lift';
  for (const { size, centre } of parts) {
    const part = new Mesh(box, material);
    part.name = 'lift-part';
    part.scale.set(size.x, size.y, size.z);
    part.position.set(centre.x, centre.y, centre.z);
    part.castShadow = true;
    part.receiveShadow = true;
    platform.add(part);
  }
  return platform;
}

/** Takes a platform out of the scene, keeping the shared geometry and material. */
export function disposeLiftPlatform(object: Object3D): void {
  object.removeFromParent();
}
