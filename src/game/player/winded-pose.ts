// The winded pose (mw-e04.25): a placeholder "out of breath" look for the knight while the sim says
// it is Exhausted (StaminaComponent.exhausted), so a player who cannot hear the panting loop (or is
// not watching the HUD) still sees it. Until the e37 animation pipeline supplies a winded idle clip,
// it is an additive layer over whatever the animation graph posed: the spine and chest hunch forward,
// the head tips up to keep looking ahead, and the torso heaves with each breath, at the panting loop's
// rate (one breath per BREATH_SECONDS, the length of sfx-knight-breath-heavy-loop). It eases in
// quickly on exhaustion and settles slowly on recovery, so getting the breath back reads as a beat
// rather than a snap.
//
// Presentation only: it reads the exhaustion flag and rewrites a pose copy; it allocates nothing per
// frame once the first pose has been seen.

import { multiplyInto, type Pose, type Rig } from '@render/animation/index';

/** Seconds to hunch over once Exhausted. */
export const WINDED_IN_SECONDS = 0.35;
/** Seconds to straighten up again once recovered (slower: the breath settles). */
export const WINDED_OUT_SECONDS = 1.2;
/** One in-and-out breath, seconds (the panting loop's length). */
export const BREATH_SECONDS = 0.8;

/** Per bone at full weight: forward hunch and breath heave, degrees about the bone's x axis. */
export const WINDED_BONES: readonly {
  readonly bone: string;
  readonly hunchDeg: number;
  readonly heaveDeg: number;
}[] = [
  // Negative x bends the grey-box humanoid forward (as its crouch clip hunches the back).
  { bone: 'spine', hunchDeg: -16, heaveDeg: -4 },
  { bone: 'chest', hunchDeg: -10, heaveDeg: -3 },
  { bone: 'head', hunchDeg: 18, heaveDeg: 3 },
];

const DEG = Math.PI / 180;

/** Eases one character's winded layer in and out and applies it to its poses. */
export class WindedPose {
  readonly #bones: readonly {
    readonly index: number;
    readonly hunch: number;
    readonly heave: number;
  }[];
  #weight = 0;
  #phase = 0;
  #out: Pose | undefined;
  /** Scratch rotation about x: [sin, 0, 0, cos] of the half angle. */
  readonly #turn = new Float64Array([0, 0, 0, 1]);

  constructor(rig: Pick<Rig, 'index'>) {
    this.#bones = WINDED_BONES.flatMap(({ bone, hunchDeg, heaveDeg }) => {
      const index = rig.index.get(bone);
      return index === undefined ? [] : [{ index, hunch: hunchDeg * DEG, heave: heaveDeg * DEG }];
    });
  }

  /** How winded the pose is, 0 (upright) to 1 (fully hunched). */
  get weight(): number {
    return this.#weight;
  }

  /** Advances the layer by `seconds` of presentation time towards `exhausted`. */
  update(exhausted: boolean, seconds: number): void {
    const step = seconds / (exhausted ? WINDED_IN_SECONDS : WINDED_OUT_SECONDS);
    this.#weight = exhausted ? Math.min(1, this.#weight + step) : Math.max(0, this.#weight - step);
    this.#phase = this.#weight === 0 ? 0 : (this.#phase + seconds / BREATH_SECONDS) % 1;
  }

  /** `pose` with the winded layer on top: `pose` itself while upright, else a reused copy. */
  adjust(pose: Pose): Pose {
    if (this.#weight === 0) return pose;
    if (this.#out?.length !== pose.length) this.#out = new Float64Array(pose.length);
    const out = this.#out;
    out.set(pose);
    // Smoothstep, so the hunch starts and settles gently.
    const w = this.#weight * this.#weight * (3 - 2 * this.#weight);
    const breath = Math.sin(this.#phase * 2 * Math.PI);
    for (const { index, hunch, heave } of this.#bones) {
      const half = ((hunch + heave * breath) * w) / 2;
      // pose · rotation about x by 2·half (the layer applies in the bone's own frame).
      this.#turn[0] = Math.sin(half);
      this.#turn[3] = Math.cos(half);
      multiplyInto(out, index * 4, pose, index * 4, this.#turn, 0);
    }
    return out;
  }
}
