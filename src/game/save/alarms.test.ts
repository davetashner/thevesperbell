// Alarm devices in saves (mw-e11.29): `ai.alarm` is registered on first use (`addAlarm`), so a fresh
// world that loads a bell must register it from the save, and guards must find the restored bell.
import type { BehaviourDef, Frozen } from '@content/index';
import {
  addAlarm,
  AiAlarmRung,
  AlarmDeviceComponent,
  compileBehaviours,
  giveBrain,
  hashWorld,
  installAi,
  installAlertSharing,
  installFactions,
  installStimuli,
  nearestAlarm,
  placeEntity,
  queueAiEvent,
  registerWorldProperties,
  stimulusSystem,
  World,
  type EntityId,
} from '@sim/index';
import { buildFactionTable } from '../../sim/factions/table';
import { joinFaction } from '../../sim/factions/runtime';
import { BrainComponent } from '../../sim/ai/components';
import { HealthComponent } from '../../sim/combat/damage/components';
import { describe, expect, it } from 'vitest';
import { createGameSaveRegistry } from './sections';

const build = { gameVersion: '0.1.0', buildSha: 'deadbee', contentHash: 'c0ffee' };
const saveOptions = { build, wallClockSavedAt: 1_790_000_000_000 };
const v = (x: number, y: number, z: number) => ({ x, y, z });

const guard = {
  id: 'guard',
  schemaVersion: 1,
  tuning: {},
  thinkHz: 10,
  inertia: 0.1,
  initial: 'unaware',
  states: {
    unaware: {
      transitions: [{ to: 'alerted', when: { event: 'damaged-by-unseen' } }],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['stand'],
    },
    alerted: {
      transitions: [],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['raise-alarm', 'stand'],
    },
  },
  activities: {
    stand: {
      weight: 1,
      interruptible: true,
      retryAfterS: 2,
      considerations: [],
      steps: [{ do: 'wait', seconds: 100 }],
    },
    'raise-alarm': {
      weight: 5,
      interruptible: false,
      retryAfterS: 30,
      considerations: [
        { input: 'calledOut', curve: { kind: 'step', at: 1, below: 1, above: 0 } },
        { input: 'alarmDistance', curve: { kind: 'step', at: 30, below: 1, above: 0 } },
      ],
      steps: [
        { do: 'move-to', target: 'alarm', within: 1, gait: 'run' },
        { do: 'ring-alarm', within: 1.5 },
      ],
    },
  },
} as unknown as Frozen<BehaviourDef>;

const factions = buildFactionTable([
  {
    id: 'watch',
    towardPlayer: 'neutral',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [],
  },
]);

/** A world wired for guards and bells, with nothing placed yet (so no alarm component either). */
function rig(seed: number) {
  const world = installStimuli(registerWorldProperties(new World<never>({ seed, hz: 60 })));
  world.addSystem(stimulusSystem());
  world.register(HealthComponent);
  installFactions(world);
  installAi(world, { behaviours: compileBehaviours([guard]) });
  installAlertSharing(world, { factions });
  return world;
}

describe('alarm device save', () => {
  it('AC-1: a jammed and a working bell round-trip into a fresh world, a guard runs to the working one, and the run stays hash-identical', () => {
    const world = rig(11);
    const bell = world.spawn();
    placeEntity(world, bell, v(9, 1, 5), 0.2);
    addAlarm(world, bell, { loudnessDb: 95, zoneM: 40, working: true });
    const jammed = world.spawn();
    placeEntity(world, jammed, v(30, 1, 5), 0.2);
    addAlarm(world, jammed, { loudnessDb: 80, zoneM: 12, working: false });
    const guardE = world.spawn();
    placeEntity(world, guardE, v(3, 1, 5), 0.35);
    joinFaction(world, factions, guardE, 'watch');
    giveBrain(world, guardE, { behaviour: 'guard', gaits: { sneak: 1, walk: 2, run: 5 } });
    world.add(guardE, HealthComponent, { current: 10, max: 10 });

    const bytes = createGameSaveRegistry().write(world, saveOptions);
    const loaded = rig(11);
    expect(loaded.isRegistered(AlarmDeviceComponent)).toBe(false);
    expect(createGameSaveRegistry().read(loaded, bytes).ok).toBe(true);

    expect(loaded.get(bell, AlarmDeviceComponent)).toEqual({
      loudnessDb: 95,
      zoneM: 40,
      working: true,
    });
    expect(loaded.get(jammed, AlarmDeviceComponent)).toEqual({
      loudnessDb: 80,
      zoneM: 12,
      working: false,
    });
    expect(nearestAlarm(loaded, v(3, 1, 5))?.device).toBe(bell);
    expect(hashWorld(loaded)).toBe(hashWorld(world));

    const rings = { original: [] as EntityId[], loaded: [] as EntityId[] };
    world.events.on(AiAlarmRung, (r) => rings.original.push(r.entity));
    loaded.events.on(AiAlarmRung, (r) => rings.loaded.push(r.entity));
    queueAiEvent(world, guardE, 'damaged-by-unseen');
    queueAiEvent(loaded, guardE, 'damaged-by-unseen');
    for (let i = 0; i < 600; i += 1) {
      world.step();
      loaded.step();
      expect(hashWorld(loaded)).toBe(hashWorld(world));
    }
    expect(rings.loaded).toEqual([guardE]);
    expect(rings.original).toEqual([guardE]);
    const at = loaded.get(guardE, BrainComponent);
    expect(at?.calledTick).toBeDefined();
    expect(loaded.get(bell, AlarmDeviceComponent)?.working).toBe(true);
    expect(loaded.get(jammed, AlarmDeviceComponent)?.working).toBe(false);
  });

  it('AC-2: a world without alarms saves without the component, as before', () => {
    const world = rig(3);
    const bytes = createGameSaveRegistry().write(world, saveOptions);
    expect(world.isRegistered(AlarmDeviceComponent)).toBe(false);
    const loaded = rig(3);
    expect(createGameSaveRegistry().read(loaded, bytes).ok).toBe(true);
    expect(loaded.isRegistered(AlarmDeviceComponent)).toBe(false);
    expect(hashWorld(loaded)).toBe(hashWorld(world));
  });
});
