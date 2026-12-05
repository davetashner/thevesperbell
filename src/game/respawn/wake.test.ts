import { loadGameContent } from '@content/index';
import { FULL_WAKE, RespawnRules, type PlayerDeathBeatEnded, type RespawnRule } from '@sim/index';
import { describe, expect, it, vi } from 'vitest';
import type { TransitWake } from '../transit/payload';
import { arrivalSpawnOf, wakeLine, wakeOffer, wakeRestores } from './wake';

const content = loadGameContent();
const restRoom = content.get('scene', 'rest-room');

const LAMP: RespawnRule = {
  id: 'room-lamp',
  region: 'rest-room',
  priority: 1,
  destination: { scene: 'rest-room', spawn: 'player-start' },
  mode: 'wake-at-lamp',
  factsToSet: [],
  rescuerFact: 'horn.rescues',
  wakeText: 'lamp-carried',
};
const PLAIN: RespawnRule = { ...LAMP, id: 'room-plain', rescuerFact: undefined, wakeText: 'gone' };
const rules = new RespawnRules([LAMP, PLAIN]);

const end = (over: Partial<PlayerDeathBeatEnded> = {}): PlayerDeathBeatEnded => ({
  tick: 90,
  player: 1,
  rule: 'room-lamp',
  mode: 'wake-at-lamp',
  destination: { scene: 'rest-room', spawn: 'rest-lamp' },
  ...over,
});

describe('the wake a death offers (mw-e42.5)', () => {
  it('AC-7: offers the rule’s wake line and departs for the lamp with its rescuer fact and text key', () => {
    const depart = vi.fn<(scene: string, spawn: string, wake: TransitWake) => boolean>(() => true);
    const offer = wakeOffer(end(), { rules, content, depart });
    expect(offer?.text).toBe(wakeLine(content, 'lamp-carried'));
    expect(offer?.text).toMatch(/You wake beside the lamp/);
    expect(depart).not.toHaveBeenCalled();
    expect(offer?.wake()).toBe(true);
    expect(depart).toHaveBeenCalledWith('rest-room', 'rest-lamp', {
      rule: 'room-lamp',
      mode: 'wake-at-lamp',
      rescuerFact: 'horn.rescues',
      text: 'lamp-carried',
    });
  });

  it('a rule with no rescuer, an unknown line or no rule at all still wakes; a failed hand-off says so', () => {
    const depart = vi.fn<(scene: string, spawn: string, wake: TransitWake) => boolean>(() => false);
    const plain = wakeOffer(end({ rule: 'room-plain' }), { rules, content, depart });
    expect(plain?.text).toBeUndefined();
    expect(plain?.wake()).toBe(false);
    expect(depart).toHaveBeenLastCalledWith('rest-room', 'rest-lamp', {
      rule: 'room-plain',
      mode: 'wake-at-lamp',
      text: 'gone',
    });
    for (const rule of [null, 'not-a-rule']) {
      const bare = wakeOffer(end({ rule, mode: 'wake-in-place' }), { rules, content, depart });
      expect(bare?.text).toBeUndefined();
      bare?.wake();
      expect(depart).toHaveBeenLastCalledWith('rest-room', 'rest-lamp', {
        rule,
        mode: 'wake-in-place',
      });
    }
  });

  it('mw-e42.30 AC-1: waking hands control back inside the press once the hand-off has started, not when it failed', () => {
    const order: string[] = [];
    let starts = true;
    const depart = vi.fn(() => {
      order.push('depart');
      return starts;
    });
    const takeControl = vi.fn(() => order.push('takeControl'));
    const offer = wakeOffer(end(), { rules, content, depart, takeControl });
    expect(takeControl).not.toHaveBeenCalled();
    expect(offer?.wake()).toBe(true);
    expect(order).toEqual(['depart', 'takeControl']);
    starts = false;
    expect(offer?.wake()).toBe(false);
    expect(takeControl).toHaveBeenCalledTimes(1);
  });

  it('AC-3: a reload offers no wake, and a wake with nowhere to go warns and offers none', () => {
    const depart = vi.fn(() => true);
    expect(wakeOffer(end({ mode: 'reload' }), { rules, content, depart })).toBeUndefined();
    const warn = vi.fn();
    expect(wakeOffer(end({ destination: null }), { rules, content, depart, warn })).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      'respawn rule room-lamp: a wake-at-lamp wake has no destination',
    );
    expect(wakeOffer(end({ destination: null }), { rules, content, depart })).toBeUndefined();
    expect(depart).not.toHaveBeenCalled();
  });

  it('an arrival at a rest point stands at its wake marker, and wakes by its rest table', () => {
    expect(arrivalSpawnOf(restRoom, 'rest-lamp')).toBe('rest-lamp-wake');
    expect(arrivalSpawnOf(restRoom, 'rest-campfire')).toBe('rest-campfire');
    expect(arrivalSpawnOf(restRoom, 'player-start')).toBe('player-start');
    expect(arrivalSpawnOf(restRoom, 'nowhere')).toBe('nowhere');
    expect(wakeRestores(restRoom, 'rest-lamp', content)).toEqual(
      content.get('rest-point', 'lamp').restores,
    );
    expect(wakeRestores(restRoom, 'player-start', content)).toBe(FULL_WAKE);
    expect(wakeRestores(restRoom, 'nowhere', content)).toBe(FULL_WAKE);
    expect(wakeLine(content, 'no-such-line')).toBeUndefined();
  });
});
