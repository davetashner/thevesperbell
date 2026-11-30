import { describe, expect, it } from 'vitest';
import { BrainComponent, type Brain } from '../ai/components';
import { DAMAGE_COMPONENTS, giveCombatant, HealthComponent } from '../combat/damage/components';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { fireRules, type BurntMaterials } from '../elements/fire';
import { ElementRuleSet, elementRulesSystem } from '../elements/rules';
import { elementFieldSystem, installElementField } from '../field/install';
import { installGameClock, type GameClock } from '../gametime/clock';
import { DEFAULT_CLOCK_CONFIG } from '../gametime/config';
import { LightSourceComponent } from '../light/components';
import { LightField } from '../light/field';
import { installLightField, lightFieldSystem } from '../light/install';
import { spawnLightSource } from '../light/sources';
import { readProperty, registerWorldProperties, setProperty } from '../properties/components';
import { placeEntity } from '../stimulus/placement';
import { applyStimulus, installStimuli, stimulusSystem } from '../stimulus/stimulus';
import {
  CURRENT_LAMP_SCENE_FACT,
  CURRENT_LAMP_SPAWN_FACT,
  currentLamp,
  installRestLamps,
  keepsItsFlame,
  restLampClaimed,
  type RestLampClaimed,
} from './lamps';
import { makeRestPoint, restPointOf } from './points';
import { restCompleted } from './rest';
import { RestRules, type RestKindSpec } from './rules';
import { restHostility } from './safety';

/** The `lamp` kind as content declares it (src/content/data/rest-point/lamp.json). */
const LAMP: RestKindSpec = {
  id: 'lamp',
  name: 'Rest lamp',
  needsFire: true,
  fullRestHours: 1,
  restores: { health: 1, stamina: 1, mana: 1 },
  durations: [{ kind: 'hours', hours: 1 }, { kind: 'dawn' }, { kind: 'dusk' }],
  interrupts: [],
};
const CAMPFIRE: RestKindSpec = { ...LAMP, id: 'campfire', name: 'Campfire' };

const FACT_A = 'world.mine.lamp-lit';
const FACT_B = 'world.winch.lamp-lit';
const SCENE = 'deepworks';
const ONE_HOUR = { kind: 'hours', hours: 1 } as const;

function setup() {
  const world = installElementField(
    installStimuli(registerWorldProperties(new World<never>({ seed: 7 }))),
    { maxChunks: 8 },
  );
  const field = new LightField();
  installLightField(world, field);
  const burnt: BurntMaterials = new Map();
  world
    .addSystem(stimulusSystem())
    .addSystem(
      elementRulesSystem(
        new ElementRuleSet(
          fireRules({
            presets: new Map(),
            burnt,
            keepWhenSpent: (w, e) => w.has(e, LightSourceComponent),
          }),
        ),
      ),
    )
    .addSystem(elementFieldSystem())
    .addSystem(lightFieldSystem(field));
  const clock: GameClock = installGameClock(world, DEFAULT_CLOCK_CONFIG);
  clock.setTime({ day: 1, minute: 22 * 60 });
  for (const key of [FACT_A, FACT_B]) world.facts.declare(key, { type: 'bool', default: false });
  world.facts.declare(CURRENT_LAMP_SCENE_FACT, { type: 'id' });
  world.facts.declare(CURRENT_LAMP_SPAWN_FACT, { type: 'id' });
  world.register(...DAMAGE_COMPONENTS, BrainComponent);
  const actor = world.spawn();
  giveCombatant(world, actor, { health: 100 });
  world.set(actor, HealthComponent, { max: 100, current: 20 });
  const lamp = (id: string, fact: string, x: number): EntityId => {
    const entity = spawnLightSource(world, 'lamp', { x, y: 1.25, z: 0 }, { unlit: true });
    makeRestPoint(world, entity, 'lamp', id, fact);
    return entity;
  };
  const a = lamp('lamp-a', FACT_A, 0);
  const b = lamp('lamp-b', FACT_B, 40);
  const claimed: RestLampClaimed[] = [];
  world.events.on(restLampClaimed, (e) => claimed.push(e));
  const uninstall = installRestLamps(world, { scene: SCENE });
  const rules = new RestRules([LAMP, CAMPFIRE]);
  world.step();
  const step = (ticks = 3): void => {
    for (let i = 0; i < ticks; i++) world.step();
  };
  const heat = (target: EntityId): void => {
    applyStimulus(world, { shape: { kind: 'contact', target }, element: 'heat', intensity: 600 });
    step();
  };
  return { world, clock, actor, a, b, rules, claimed, uninstall, step, heat };
}

describe('rest lamps (mw-e42.4)', () => {
  it('AC-1: an unlit lamp refuses a rest with no-fire; any heat lights it, the same rest succeeds and its fact is set', () => {
    const s = setup();
    const request = { point: s.a, duration: ONE_HOUR };
    expect(s.rules.rest(s.world, s.actor, request)).toEqual({
      ok: false,
      reason: 'no-fire',
      detail: 'The fire is out',
    });
    expect(s.world.facts.get(FACT_A)).toBe(false);
    expect(currentLamp(s.world.facts)).toBeUndefined();
    expect(keepsItsFlame(s.world, s.a)).toBe(false);

    s.heat(s.a);
    expect(readProperty(s.world, s.a, 'burning')).toBe(true);
    expect(s.world.facts.get(FACT_A)).toBe(true);
    expect(currentLamp(s.world.facts)).toEqual({ scene: SCENE, spawn: 'lamp-a' });
    expect(s.claimed).toHaveLength(1);
    expect(s.claimed[0]).toMatchObject({
      scene: SCENE,
      spawn: 'lamp-a',
      fact: FACT_A,
      cause: 'lit',
    });
    expect(keepsItsFlame(s.world, s.a)).toBe(true);

    const out = s.rules.rest(s.world, s.actor, request);
    expect(out).toMatchObject({ ok: true, hours: 1 });
    // A one-hour rest is a full one at a lamp.
    expect(s.world.get(s.actor, HealthComponent)?.current).toBe(100);
  });

  it('AC-1 (edge): a soaked lamp does not catch, and a lamp put out by water refuses again', () => {
    const s = setup();
    setProperty(s.world, s.a, 'wetness', 1);
    s.heat(s.a);
    expect(readProperty(s.world, s.a, 'burning')).toBe(false);
    expect(s.world.facts.get(FACT_A)).toBe(false);
    setProperty(s.world, s.a, 'wetness', 0);
    s.heat(s.a);
    expect(readProperty(s.world, s.a, 'burning')).toBe(true);
    setProperty(s.world, s.a, 'wetness', 1);
    s.step();
    expect(readProperty(s.world, s.a, 'burning')).toBe(false);
    expect(s.rules.rest(s.world, s.actor, { point: s.a, duration: ONE_HOUR })).toMatchObject({
      ok: false,
      reason: 'no-fire',
    });
    // It was lit once: its fact stays set, and the lamp keeps what flame it has on load (none).
    expect(s.world.facts.get(FACT_A)).toBe(true);
  });

  it('AC-2: given two lit lamps, resting at the second makes it the current lamp', () => {
    const s = setup();
    s.heat(s.b);
    s.heat(s.a);
    expect(currentLamp(s.world.facts)).toEqual({ scene: SCENE, spawn: 'lamp-a' });
    expect(s.rules.rest(s.world, s.actor, { point: s.b, duration: ONE_HOUR })).toMatchObject({
      ok: true,
    });
    s.step(1);
    expect(currentLamp(s.world.facts)).toEqual({ scene: SCENE, spawn: 'lamp-b' });
    expect(s.claimed.map((c) => `${c.spawn}:${c.cause}`)).toEqual([
      'lamp-b:lit',
      'lamp-a:lit',
      'lamp-b:rest',
    ]);
    // Both stay lit and claimed.
    expect([s.world.facts.get(FACT_A), s.world.facts.get(FACT_B)]).toEqual([true, true]);
  });

  it('AC-4: with a hostile within 20 m, a rest at a lit lamp fails unsafe and time does not advance', () => {
    const s = setup();
    s.heat(s.a);
    const guard = s.world.spawn();
    s.world.add(guard, BrainComponent, { state: 'suspicious' } as unknown as Brain);
    giveCombatant(s.world, guard, { health: 10 });
    placeEntity(s.world, guard, { x: 12, y: 0, z: 0 }, 0.4);
    const before = s.clock.total();
    const out = s.rules.rest(s.world, s.actor, { point: s.a, duration: ONE_HOUR }, () =>
      restHostility(s.world, s.a),
    );
    expect(out).toEqual({
      ok: false,
      reason: 'unsafe',
      detail: 'Something hostile is too close',
    });
    expect(s.clock.total()).toBe(before);
    expect(s.world.get(s.actor, HealthComponent)?.current).toBe(20);
    // A refused rest claims nothing.
    s.step(1);
    expect(s.claimed.map((c) => c.cause)).toEqual(['lit']);
  });

  it('other fires and other rests claim nothing; uninstalling stops it', () => {
    const s = setup();
    // A campfire rest point (no lit fact) and a plain torch light without claiming.
    const camp = spawnLightSource(s.world, 'campfire', { x: 5, y: 0, z: 0 }, { unlit: true });
    makeRestPoint(s.world, camp, 'campfire', 'camp');
    const torch = spawnLightSource(s.world, 'torch', { x: 8, y: 1, z: 0 }, { unlit: true });
    s.step(1);
    s.heat(camp);
    s.heat(torch);
    expect(s.rules.rest(s.world, s.actor, { point: camp, duration: ONE_HOUR })).toMatchObject({
      ok: true,
    });
    // An inn's rest names a merchant, not a spawn; a lamp's id under another kind is not the lamp.
    for (const [point, kind] of [
      ['sleeping-ox', 'inn'],
      ['lamp-a', 'campfire'],
    ] as const) {
      s.world.events.emit(restCompleted, {
        tick: s.world.tick,
        actor: s.actor,
        kind,
        hours: 8,
        point,
        wakes: { day: 2, minute: 360 },
      });
    }
    s.step(1);
    expect(s.claimed).toEqual([]);
    expect(currentLamp(s.world.facts)).toBeUndefined();
    expect(keepsItsFlame(s.world, camp)).toBe(false);
    s.uninstall();
    s.heat(s.a);
    expect(readProperty(s.world, s.a, 'burning')).toBe(true);
    expect(s.world.facts.get(FACT_A)).toBe(false);
  });

  it('a world with no rest points ignores rests', () => {
    const world = new World<never>({ seed: 1 });
    const claimed: RestLampClaimed[] = [];
    world.events.on(restLampClaimed, (e) => claimed.push(e));
    installRestLamps(world, { scene: SCENE });
    world.events.emit(restCompleted, {
      tick: 0,
      actor: 1,
      kind: 'inn',
      hours: 8,
      point: 'sleeping-ox',
      wakes: { day: 2, minute: 360 },
    });
    world.step();
    expect(claimed).toEqual([]);
    expect(keepsItsFlame(world, 1)).toBe(false);
  });

  it('a lamp records its fact on its rest point; an empty fact is refused', () => {
    const world = new World<never>({ seed: 1 });
    const lamp = world.spawn();
    makeRestPoint(world, lamp, 'lamp', 'lamp-a', FACT_A);
    const camp = world.spawn();
    makeRestPoint(world, camp, 'campfire', 'camp');
    world.step();
    expect(restPointOf(world, lamp)).toEqual({ kind: 'lamp', id: 'lamp-a', fact: FACT_A });
    expect(restPointOf(world, camp)).toEqual({ kind: 'campfire', id: 'camp' });
    expect(() => {
      makeRestPoint(world, world.spawn(), 'lamp', 'lamp-c', '');
    }).toThrow(RangeError);
  });

  it('the current lamp is unset until both facts hold ids', () => {
    const facts = new Map<string, string>([[CURRENT_LAMP_SCENE_FACT, SCENE]]);
    const reader = { get: (key: string) => facts.get(key), entries: () => [] };
    expect(currentLamp(reader)).toBeUndefined();
    facts.set(CURRENT_LAMP_SPAWN_FACT, 'lamp-a');
    expect(currentLamp(reader)).toEqual({ scene: SCENE, spawn: 'lamp-a' });
  });
});
