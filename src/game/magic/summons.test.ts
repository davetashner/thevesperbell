// The game installs summoning only where it has creatures to summon (mw-e06.10).
import {
  buildFactionTable,
  DamageModel,
  installStimuli,
  registerWorldProperties,
  World,
} from '@sim/index';
import { describe, expect, it } from 'vitest';
import { installGameMagic } from './install';

const nothing = {
  sweepCapsule: () => undefined,
  overlapCapsule: () => false,
  raycast: () => undefined,
} as never;

function install(withCreatures: boolean) {
  const world = new World<never>({ seed: 1 });
  installStimuli(registerWorldProperties(world));
  return installGameMagic(world, {
    spells: [],
    damage: new DamageModel(),
    collision: nothing,
    invulnerable: () => false,
    learn: () => undefined,
    ...(withCreatures && { creatures: { creatures: new Map(), factions: buildFactionTable([]) } }),
  });
}

describe('game summons (mw-e06.10)', () => {
  it('the summon op is installed when the game has creatures, and not otherwise', () => {
    expect(install(true).pipeline.ops.has('summon')).toBe(true);
    expect(install(false).pipeline.ops.has('summon')).toBe(false);
  });
});
