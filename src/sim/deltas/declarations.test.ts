// Persistence declarations (mw-e27.3): plain-data equality and the property diff's edge cases.
import { describe, expect, it } from 'vitest';
import { World } from '../core/world';
import { DoorComponent, type DoorProfile } from '../mechanisms/components';
import { installMechanisms, jamDoor, liftBar, makeDoor } from '../mechanisms/system';
import { addProperties, getProperty, registerWorldProperties } from '../properties/components';
import { installSignals } from '../signals/runtime';
import { installStimuli } from '../stimulus/stimulus';
import { doorPersistence, propertyPersistence, samePlain } from './declarations';

const WOODEN_DOOR: DoorProfile = {
  id: 'wooden-door',
  kind: 'hinged',
  size: { x: 1.2, y: 2.2, z: 0.1 },
  seconds: 1,
  crush: 0,
  manual: true,
  blocks: { light: true, gas: true, sound: true },
  loudness: 50,
};

/** A world with one door barred on its north face, as a level's data spawns it. */
function barredDoor() {
  const world = installSignals(
    installStimuli(registerWorldProperties(new World<never>({ seed: 1 }))),
  );
  installMechanisms(world);
  const door = world.spawn();
  makeDoor(world, door, WOODEN_DOOR, { origin: { x: 0, y: 0, z: 0 }, bar: { face: 'north' } });
  return { world, door, baseline: doorPersistence.capture(world, door) };
}

describe('persistence declarations', () => {
  it('compares plain data field by field', () => {
    expect(samePlain({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(samePlain(Number.NaN, Number.NaN)).toBe(true);
    expect(samePlain(0, -0)).toBe(false);
    expect(samePlain([1], { 0: 1 })).toBe(false);
    expect(samePlain({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(samePlain({ a: 1, b: undefined }, { a: 1, c: undefined })).toBe(false);
    expect(samePlain({ a: 1 }, null)).toBe(false);
    expect(samePlain('a', { a: 1 })).toBe(false);
  });

  it('diffs properties against a missing baseline, and copies record values', () => {
    const declaration = propertyPersistence();
    expect(declaration.diff(undefined, { hp: 3 })).toEqual({ hp: 3 });
    expect(declaration.diff({ hp: 3 }, undefined)).toBeUndefined();
    const world = registerWorldProperties(new World<never>({ seed: 1 }));
    const entity = world.spawn();
    addProperties(world, entity, { toughness: { blunt: 40 } });
    const state = declaration.capture(world, entity);
    expect(state).toEqual({ toughness: { blunt: 40 } });
    expect(state?.['toughness']).not.toBe(getProperty(world, entity, 'toughness'));
  });

  it('applies properties in a world without physics', () => {
    const declaration = propertyPersistence();
    const world = registerWorldProperties(new World<never>({ seed: 1 }));
    const entity = world.spawn();
    expect(declaration.apply(world, entity, { burning: true })).toBe(true);
    expect(getProperty(world, entity, 'burning')).toBe(true);
  });

  it('AC-3 (mw-e42.3): a lifted bar stays lifted, and a bar still across stays across', () => {
    const first = barredDoor();
    expect(first.baseline).toEqual({
      openness: 0,
      target: 0,
      jammed: false,
      broken: false,
      barred: true,
    });
    // Lifted: the delta no longer says barred, and applying it to the freshly barred door unbars it.
    liftBar(first.world, first.door);
    const lifted = doorPersistence.diff(
      first.baseline,
      doorPersistence.capture(first.world, first.door),
    );
    expect(lifted).toEqual({ openness: 0, target: 0, jammed: false, broken: false });
    const again = barredDoor();
    expect(doorPersistence.apply(again.world, again.door, lifted as never)).toBe(true);
    expect('bar' in (again.world.get(again.door, DoorComponent) as object)).toBe(false);

    // Jammed but still barred: the delta says so, and the bar is kept.
    const second = barredDoor();
    jamDoor(second.world, second.door, true);
    const jammed = doorPersistence.diff(
      second.baseline,
      doorPersistence.capture(second.world, second.door),
    );
    expect(jammed).toEqual({ openness: 0, target: 0, jammed: true, broken: false, barred: true });
    const third = barredDoor();
    doorPersistence.apply(third.world, third.door, jammed as never);
    expect(third.world.get(third.door, DoorComponent)).toMatchObject({
      jammed: true,
      bar: { face: 'north', fact: null },
    });
    // An untouched barred door records nothing.
    expect(doorPersistence.diff(third.baseline, third.baseline)).toBeUndefined();
  });
});
