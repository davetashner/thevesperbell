// Scaling an effect by a hit's magnitude (mw-e06.7): an area's falloff means a target near the rim
// takes a share of the damage, heat or shove the centre takes. The pipeline scales the op before the
// handler sees it, so handlers know nothing of falloff; ops with no amount (status, summon, light…)
// are unchanged.

import type { SpellEntry } from '@content/index';

type Effect = SpellEntry['effects'][number];

/** `op` with its amounts multiplied by `magnitude` (1 returns `op` itself). */
export function scaleEffect(op: Effect, magnitude: number): Effect {
  if (magnitude === 1) return op;
  switch (op.op) {
    case 'damage':
      return {
        ...op,
        amounts: Object.fromEntries(
          Object.entries(op.amounts).map(([type, points]) => [type, points * magnitude]),
        ),
        poiseDamage: op.poiseDamage * magnitude,
        staminaDamage: op.staminaDamage * magnitude,
        impulse: {
          x: op.impulse.x * magnitude,
          y: op.impulse.y * magnitude,
          z: op.impulse.z * magnitude,
        },
        impactForce: op.impactForce * magnitude,
      };
    case 'stimulus':
      return { ...op, intensity: op.intensity * magnitude };
    case 'force':
      return { ...op, impulse: op.impulse * magnitude };
    default:
      return op;
  }
}
