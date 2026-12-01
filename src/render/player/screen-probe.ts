// How much of the view the player's body covers, and whether it hides a point (mw-e02.40): the
// tight-camera e2e's probe on ?debug=1 pages. It draws the body alone, flat white on black, into a
// small target from the view camera and counts the pixels; the point is hidden when its pixel is
// covered. Whatever the body's fade, this measures its silhouette.
//
// Render-only (needs a GPU context to draw), so it is excluded from unit coverage and verified by the
// Playwright tight-camera e2e.

import {
  Color,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';

/** The layer the probe draws the body on (the view camera draws layer 0 only). */
export const PLAYER_PROBE_LAYER = 30;
/** The probe target's width in pixels; its height follows the camera's aspect. */
const WIDTH = 160;

export interface PlayerScreen {
  /** Share of the view the body covers, 0–1. */
  readonly coverage: number;
  /** Whether the body covers the given point (false when none was given or it is off screen). */
  readonly hides: boolean;
}

/** A point in world metres. */
export interface ProbePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Draws `body` alone from `camera` and measures it (see the file header). */
export function playerScreen(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera & { aspect: number },
  body: Object3D,
  point?: ProbePoint,
): PlayerScreen {
  body.traverse((object) => {
    if (object instanceof Mesh) object.layers.enable(PLAYER_PROBE_LAYER);
  });
  const height = Math.max(1, Math.round(WIDTH / camera.aspect));
  const target = new WebGLRenderTarget(WIDTH, height);
  const flat = new MeshBasicMaterial({ color: 0xffffff });
  const saved = {
    mask: camera.layers.mask,
    override: scene.overrideMaterial,
    background: scene.background,
    fog: scene.fog,
    target: renderer.getRenderTarget(),
    clear: renderer.getClearColor(new Color()),
    alpha: renderer.getClearAlpha(),
  };
  const pixels = new Uint8Array(WIDTH * height * 4);
  try {
    camera.layers.set(PLAYER_PROBE_LAYER);
    scene.overrideMaterial = flat;
    scene.background = null;
    scene.fog = null;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, WIDTH, height, pixels);
  } finally {
    camera.layers.mask = saved.mask;
    scene.overrideMaterial = saved.override;
    scene.background = saved.background;
    scene.fog = saved.fog;
    renderer.setRenderTarget(saved.target);
    renderer.setClearColor(saved.clear, saved.alpha);
    target.dispose();
    flat.dispose();
  }
  const covered = (x: number, y: number): boolean => (pixels[(y * WIDTH + x) * 4] ?? 0) > 127;
  let count = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < WIDTH; x++) if (covered(x, y)) count += 1;
  let hides = false;
  if (point !== undefined) {
    camera.updateMatrixWorld();
    const ndc = new Vector3(point.x, point.y, point.z).project(camera);
    const x = Math.floor(((ndc.x + 1) / 2) * WIDTH);
    const y = Math.floor(((ndc.y + 1) / 2) * height); // the target's rows run bottom up, as NDC y
    hides = ndc.z < 1 && x >= 0 && x < WIDTH && y >= 0 && y < height && covered(x, y);
  }
  return { coverage: count / (WIDTH * height), hides };
}
