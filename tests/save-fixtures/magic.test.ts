// The magic save section (mw-e06.18): a sorcerer mid-fight keeps its mana, cooldowns, statuses,
// persistent volumes and summon across a save and load; a running cast is called off; and a save
// from before the section existed (v1: the magic state inside the world section) loads into v2.
import { readFileSync } from 'node:fs';
import {
  cancelCastsOnLoad,
  captureCreatures,
  captureMagic,
  CastLedgerComponent,
  castStateOf,
  CastCancelled,
  ChannelEnded,
  cooldownRemaining,
  factionOf,
  hashWorld,
  ManaComponent,
  manaOf,
  PLAYER_FACTION,
  SpellVolumeComponent,
  spellStatusesOf,
  SummonComponent,
  type EntityId,
  type World,
  type WorldSnapshot,
} from '@sim/index';
import { buildFixtureWorld, FIXTURE_WORLDS, parseFixture } from '@tools/save-fixtures/fixtures';
import { FIXTURE_SCENARIOS } from '@tools/save-fixtures/scenarios';
import { describe, expect, it } from 'vitest';
import { decodeSave } from '@game/save/format';
import {
  MAGIC_MIGRATIONS,
  MAGIC_SECTION_ID,
  MAGIC_SECTION_VERSION,
  magicSaveSection,
} from '@game/save/magic';
import { createGameSaveRegistry } from '@game/save/sections';

const build = { gameVersion: '0.1.0', buildSha: 'deadbee', contentHash: 'c0ffee' };
const saveOptions = { build, wallClockSavedAt: 1_790_000_000_000 };

const spec = (() => {
  const found = FIXTURE_WORLDS.find((w) => w.name === 'magic-sorcery');
  if (found === undefined) throw new Error('the magic-sorcery fixture world is missing');
  return found;
})();

/** The scripted fight (see src/tools/save-fixtures/magic-scenario.ts). */
const fight = (): World => buildFixtureWorld(spec);
const fresh = (): World => {
  const scenario = FIXTURE_SCENARIOS['magic-sorcery'];
  if (scenario === undefined) throw new Error('no magic-sorcery scenario');
  return scenario.create({ seed: spec.seed, hz: 60 });
};

function save(world: World): Uint8Array {
  return createGameSaveRegistry().write(world, saveOptions);
}

function load(bytes: Uint8Array, into: World = fresh()): World {
  const result = createGameSaveRegistry().read(into, bytes);
  if (!result.ok) throw result.error;
  expect(result.warnings).toEqual([]);
  return into;
}

const [sorcererId, secondId] = [5, 6] as const;
const w = (world: World) => world as World<never>;
const summonOf = (world: World): EntityId => {
  const [summon] = w(world).query(SummonComponent).ids();
  if (summon === undefined) throw new Error('no summon');
  return summon;
};

describe('magic section (mw-e06.18)', () => {
  it('AC-1: 2 volumes, 1 summon and 3 statuses round-trip, with the magic state hash matching', () => {
    const before = fight();
    expect(w(before).query(SpellVolumeComponent).ids().length).toBe(2);
    expect(w(before).query(SummonComponent).ids().length).toBe(1);
    const statuses = spellStatusesOf(w(before), sorcererId).map((s) => s.status);
    expect(statuses).toEqual(['warded', 'hasted', 'slowed']);

    const after = load(save(before));
    expect(w(after).query(SpellVolumeComponent).ids().length).toBe(2);
    expect(w(after).query(SummonComponent).ids().length).toBe(1);
    expect(spellStatusesOf(w(after), sorcererId)).toEqual(spellStatusesOf(w(before), sorcererId));

    // The magic subsystem and the creatures carry over exactly, once the casts a load calls off are.
    cancelCastsOnLoad(w(before));
    expect(captureMagic(w(after))).toEqual(captureMagic(w(before)));
    expect(captureCreatures(w(after))).toEqual(captureCreatures(w(before)));
    expect(hashWorld(after)).toBe(hashWorld(before));
  });

  it('AC-1: the summon is the same creature: allegiance, caster link, remaining duration and cap', () => {
    const before = fight();
    const after = load(save(before));
    const summon = summonOf(after);
    expect(summon).toBe(summonOf(before));
    expect(factionOf(w(after), summon)).toBe(PLAYER_FACTION);
    expect(w(after).get(summon, SummonComponent)).toEqual(w(before).get(summon, SummonComponent));
    expect(w(after).get(summon, SummonComponent)?.caster).toBe(sorcererId);

    // It lives out the very same remaining duration: gone at the tick the saved one is.
    const endTick = w(before).get(summon, SummonComponent)?.expiresTick ?? 0;
    cancelCastsOnLoad(w(before));
    while (before.tick < endTick - 1) {
      before.step();
      after.step();
    }
    expect(w(after).query(SummonComponent).ids().length).toBe(1);
    expect(hashWorld(after)).toBe(hashWorld(before));
    while (w(before).query(SummonComponent).ids().length > 0) {
      expect(w(after).query(SummonComponent).ids().length).toBe(1);
      before.step();
      after.step();
    }
    expect(before.tick).toBeGreaterThanOrEqual(endTick);
    expect(w(after).query(SummonComponent).ids().length).toBe(0);
    expect(hashWorld(after)).toBe(hashWorld(before));
  });

  it('AC-1: a load resumes the saved run exactly (volumes burn down the same)', () => {
    const before = fight();
    const after = load(save(before));
    cancelCastsOnLoad(w(before));
    for (let i = 0; i < 300; i++) {
      before.step();
      after.step();
    }
    expect(hashWorld(after)).toBe(hashWorld(before));
    expect(w(after).query(SpellVolumeComponent).ids().length).toBe(2);
  });

  it('AC-2: a save made while channeling loads with the channel and the wind-up called off', () => {
    const before = fight();
    expect(castStateOf(w(before), sorcererId)?.phase).toBe('channeling');
    expect(castStateOf(w(before), secondId)?.phase).toBe('winding');
    const saved = manaOf(w(before), sorcererId)?.current;
    const heldBack = manaOf(w(before), secondId);
    expect(heldBack?.reserved).toBe(20);

    const target = fresh();
    const ended: string[] = [];
    const cancelled: string[] = [];
    target.events.on(ChannelEnded, (e) => void ended.push(e.reason));
    target.events.on(CastCancelled, (e) => void cancelled.push(e.reason));
    load(save(before), target);
    target.step();

    expect(w(target).query(CastLedgerComponent).ids().length).toBe(1);
    expect(castStateOf(w(target), sorcererId)).toBeUndefined();
    expect(castStateOf(w(target), secondId)).toBeUndefined();
    expect(ended).toEqual(['loaded']);
    expect(cancelled).toEqual(['loaded']);
    // No mana is lost beyond the channel ticks already applied; the wind-up's held mana is free again.
    expect(manaOf(w(target), sorcererId)?.current).toBeGreaterThanOrEqual(saved ?? 0);
    expect(manaOf(w(target), secondId)).toMatchObject({ current: 100, reserved: 0 });
    // The cooldowns the fight had earned stand, and the channel's own started.
    expect(cooldownRemaining(w(target), sorcererId, 'fire-wall')).toBeGreaterThan(0);
    expect(cooldownRemaining(w(target), sorcererId, 'beam')).toBeGreaterThan(0);
  });

  it('writes the magic components into their own section, not the world section', () => {
    const decoded = decodeSave(save(fight()));
    if (!decoded.ok) throw decoded.error;
    expect(decoded.envelope.sections[MAGIC_SECTION_ID]?.version).toBe(MAGIC_SECTION_VERSION);
    const world = decoded.envelope.sections['world']?.data as WorldSnapshot;
    expect(Object.keys(world.components).filter((name) => name.startsWith('magic.'))).toEqual([
      'magic.delivery',
      'magic.known',
    ]);
    const magic = decoded.envelope.sections[MAGIC_SECTION_ID]?.data as {
      components: Record<string, unknown[]>;
    };
    expect(Object.keys(magic.components)).toContain('magic.summon');
    expect(w(fight()).isRegistered(ManaComponent)).toBe(true);
  });

  it('rejects magic data naming a component the section does not save', () => {
    const section = magicSaveSection();
    const bad = section.schema.safeParse({ components: { 'magic.known': [[1, {}]] } });
    expect(bad.success).toBe(false);
    expect(section.schema.safeParse({ components: {} }).success).toBe(true);
    expect(Object.keys(MAGIC_MIGRATIONS)).toEqual([]);
  });

  it('AC-3: a v1 save, with the magic state in the world section, loads into v2 and saves as v2', () => {
    const v1 = parseFixture(
      JSON.parse(readFileSync('tests/save-fixtures/11/magic-sorcery.json', 'utf8')),
    );
    const bytes = Buffer.from(v1.save, 'base64');
    const old = decodeSave(bytes);
    if (!old.ok) throw old.error;
    expect(old.envelope.sections[MAGIC_SECTION_ID]).toBeUndefined();
    const oldWorld = old.envelope.sections['world']?.data as WorldSnapshot;
    expect(Object.keys(oldWorld.components)).toContain('magic.summon');

    const target = fresh();
    load(bytes, target);
    expect(w(target).query(SpellVolumeComponent).ids().length).toBe(2);
    expect(w(target).query(SummonComponent).ids().length).toBe(1);
    expect(spellStatusesOf(w(target), sorcererId)).toHaveLength(3);
    expect(castStateOf(w(target), sorcererId)).toBeUndefined();
    expect(manaOf(w(target), secondId)).toMatchObject({ current: 100, reserved: 0 });

    // The same world as one saved by this build, and it resaves in the v2 layout.
    const current = load(save(fight()));
    expect(captureMagic(w(target))).toEqual(captureMagic(w(current)));
    const resaved = decodeSave(save(target));
    if (!resaved.ok) throw resaved.error;
    expect(resaved.envelope.sections[MAGIC_SECTION_ID]?.version).toBe(MAGIC_SECTION_VERSION);
    expect(hashWorld(load(save(target)))).toBe(hashWorld(target));
  });

  it('survives encoding the section twice (a save of a loaded save is stable)', () => {
    const once = load(save(fight()));
    const twice = load(save(once));
    expect(hashWorld(twice)).toBe(hashWorld(once));
  });
});
