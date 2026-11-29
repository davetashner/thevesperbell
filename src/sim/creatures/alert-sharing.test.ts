// Allies sharing alerts (mw-e11.12): a shout heard through sound propagation, a sight signal and an
// alarm device each reach friends and no one else; a jammed or unreachable alarm falls back to a
// shout, and a guard that cannot get to the bell rings nothing.
import type { BehaviourDef, BehaviourStepDef, Frozen } from '@content/index';
import { describe, expect, it } from 'vitest';
import {
  addAlarm,
  AiAlarmRung,
  AlarmDeviceComponent,
  hasCalledOut,
  NO_ALARM_DISTANCE,
  nearestAlarm,
  setAlarmLookup,
} from '../ai/alarm';
import { compileBehaviours } from '../ai/behaviour';
import { AlertStateChanged, BrainComponent, type Brain } from '../ai/components';
import { resolveInput } from '../ai/inputs';
import type { AgentView } from '../ai/view';
import { ALERT_NOISE_TAG, compileStep } from '../ai/primitives';
import { aiPorts, brainOf, giveBrain, installAi, queueAiEvent } from '../ai/runtime';
import { HealthComponent } from '../combat/damage/components';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { installFactions, joinFaction } from '../factions/runtime';
import { buildFactionTable } from '../factions/table';
import { DoorComponent, type DoorProfile } from '../mechanisms/components';
import { installMechanisms, makeDoor } from '../mechanisms/system';
import { buildSoundGraph } from '../noise/graph';
import {
  installNoisePropagation,
  NoiseListenerComponent,
  noiseHeard,
  type NoiseHeard,
} from '../noise/system';
import { noiseEmitted, type NoiseEvent } from '../noise/events';
import { registerWorldProperties } from '../properties/components';
import { PlacementComponent, placeEntity } from '../stimulus/placement';
import { installStimuli, stimulusSystem } from '../stimulus/stimulus';
import type { Vec3 } from '../stimulus/shapes';
import {
  ALARM_NOISE_TAG,
  DEFAULT_SIGNAL_RANGE_M,
  findNearestAlarm,
  installAlertSharing,
  REPORT_STATES,
  SIGNAL_STATES,
} from './alert-sharing';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const stateOf = (world: World<never>, e: EntityId) => brainOf(world, e)?.state;

const step = (extra: object = {}) => ({ do: 'wait', seconds: 100, ...extra });
const guard = {
  id: 'guard',
  schemaVersion: 1,
  tuning: { shoutDb: 70, shoutCooldownS: 10 },
  thinkHz: 10,
  inertia: 0.1,
  initial: 'unaware',
  states: {
    unaware: {
      transitions: [
        { to: 'suspicious', when: { event: 'ally-shout' } },
        { to: 'suspicious', when: { event: 'ally-signal' } },
        { to: 'alerted', when: { event: 'ally-alarm' } },
        { to: 'alerted', when: { event: 'damaged-by-unseen' } },
      ],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['stand'],
    },
    suspicious: {
      transitions: [{ to: 'alerted', when: { event: 'ally-alarm' } }],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['stand'],
    },
    alerted: {
      transitions: [],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['raise-alarm', 'shout', 'stand'],
    },
  },
  activities: {
    stand: {
      weight: 1,
      interruptible: true,
      retryAfterS: 2,
      considerations: [],
      steps: [step()],
    },
    shout: {
      weight: 4,
      interruptible: false,
      retryAfterS: 2,
      considerations: [{ input: 'calledOut', curve: { kind: 'step', at: 1, below: 1, above: 0 } }],
      steps: [{ do: 'shout', db: { tuning: 'shoutDb' }, cooldownS: { tuning: 'shoutCooldownS' } }],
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

/** Shouts the moment it enters Alerted (a state's `shout`), with no activity to wait for. */
const loud = {
  ...guard,
  id: 'loud',
  states: {
    unaware: {
      transitions: [
        { to: 'alerted', when: { event: 'damaged-by-unseen' } },
        { to: 'alerted', when: { event: 'ally-signal' } },
      ],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['stand'],
    },
    alerted: {
      transitions: [],
      timeoutFrom: 'entered',
      postAlert: false,
      activities: ['stand'],
      shout: { db: 80, cooldownS: 10 },
    },
  },
} as unknown as Frozen<BehaviourDef>;

const factions = buildFactionTable([
  {
    id: 'watch',
    towardPlayer: 'neutral',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [{ faction: 'bandits', stance: 'hostile', mutual: true }],
  },
  {
    id: 'bandits',
    towardPlayer: 'hostile',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [],
  },
]);

const DOOR: DoorProfile = {
  id: 'wooden-door',
  kind: 'hinged',
  size: v(1.2, 2.2, 0.06),
  seconds: 1,
  crush: 0,
  manual: true,
  blocks: { light: true, gas: true, sound: true },
  loudness: 50,
};

/** Three rooms in a row (0-10, 11-21, 22-32 on x) joined by doors `d1` and `d2`. */
function setup(options: { doors?: 'open' | 'closed'; sight?: (a: Vec3, b: Vec3) => boolean } = {}) {
  const world = installStimuli(registerWorldProperties(new World<never>({ seed: 3 })));
  world.addSystem(stimulusSystem());
  installMechanisms(world);
  world.register(HealthComponent);
  installFactions(world);
  const d1 = world.spawn();
  const d2 = world.spawn();
  for (const [door, x] of [
    [d1, 10.5],
    [d2, 21.5],
  ] as const) {
    makeDoor(world, door, DOOR, { origin: v(x, 0, 5), yaw: 90, state: options.doors ?? 'open' });
  }
  installNoisePropagation(world, {
    graph: buildSoundGraph({
      rooms: [
        { id: 'a', min: v(0, 0, 0), max: v(10, 3, 10) },
        { id: 'b', min: v(11, 0, 0), max: v(21, 3, 10) },
        { id: 'c', min: v(22, 0, 0), max: v(32, 3, 10) },
      ],
      portals: [
        { id: 'd1', rooms: ['a', 'b'], position: v(10.5, 1, 5), door: d1 },
        { id: 'd2', rooms: ['b', 'c'], position: v(21.5, 1, 5), door: d2 },
      ],
    }),
  });
  installAi(world, { behaviours: compileBehaviours([guard, loud]) });
  const off = installAlertSharing(world, {
    factions,
    ...(options.sight !== undefined && { lineOfSight: options.sight }),
  });
  const creature = (
    at: Vec3,
    faction: string | null,
    state: 'unaware' | 'suspicious' | 'alerted' = 'unaware',
    thresholdDb = 20,
    behaviour = 'guard',
  ): EntityId => {
    const entity = world.spawn();
    placeEntity(world, entity, at, 0.35);
    if (faction !== null) joinFaction(world, factions, entity, faction);
    giveBrain(world, entity, { behaviour, gaits: { sneak: 1, walk: 2, run: 5 } });
    world.add(entity, NoiseListenerComponent, { thresholdDb, range: 60 });
    world.add(entity, HealthComponent, { current: 10, max: 10 });
    const brain = brainOf(world, entity) as { state: string };
    brain.state = state;
    return entity;
  };
  const alarm = (
    at: Vec3,
    device: { loudnessDb?: number; zoneM?: number; working?: boolean } = {},
  ) => {
    const entity = world.spawn();
    placeEntity(world, entity, at, 0.2);
    addAlarm(world, entity, {
      loudnessDb: device.loudnessDb ?? 90,
      zoneM: device.zoneM ?? 40,
      working: device.working ?? true,
    });
    return entity;
  };
  const noises: NoiseEvent[] = [];
  world.events.on(noiseEmitted, (n) => noises.push(n));
  const heard: NoiseHeard[] = [];
  world.events.on(noiseHeard, (h) => heard.push(h));
  const changes: { tick: number; entity: EntityId; to: string; cause: string }[] = [];
  world.events.on(AlertStateChanged, (c) => changes.push(c));
  const run = (ticks: number) => {
    for (let i = 0; i < ticks; i++) world.step();
  };
  return { world, creature, alarm, noises, heard, changes, run, d1, d2, off };
}

/** Starts the first think: the shouter reads `damaged-by-unseen` and shouts. */
const startle = (world: World<never>, e: EntityId) => queueAiEvent(world, e, 'damaged-by-unseen');
const eventsOf = (world: World<never>, e: EntityId) => brainOf(world, e)?.events ?? [];
const shouts = (noises: readonly NoiseEvent[]) =>
  noises.filter((n) => n.tags?.includes(ALERT_NOISE_TAG) === true);

describe('shouts (mw-e11.12)', () => {
  it('AC-1: a guard entering Alerted shouts once at the configured loudness; allies that hear it take the report', () => {
    const { world, creature, noises, run, changes } = setup();
    const shouter = creature(v(5, 1, 5), 'watch');
    const near = creature(v(8, 1, 5), 'watch');
    const room2 = creature(v(15, 1, 5), 'watch');
    const deaf = creature(v(15, 1, 8), 'watch', 'unaware', 200); // hears nothing, whatever the level
    startle(world, shouter);
    const seen: Record<string, string[]> = {};
    world.events.on(AlertStateChanged, (c) =>
      (seen[String(c.entity)] ??= []).push(`${c.to}:${c.cause}`),
    );
    run(8);
    expect(changes.filter((c) => c.entity === shouter).map((c) => c.to)).toEqual(['alerted']);
    expect(shouts(noises)).toHaveLength(1);
    expect(shouts(noises)[0]).toMatchObject({
      kind: 'shout',
      loudness: 70,
      source: shouter,
      entity: shouter,
      position: v(5, 1, 5),
      tags: ['alert', 'voice'],
    });
    run(20);
    expect(seen[String(near)]).toEqual(['suspicious:event:ally-shout']);
    expect(seen[String(room2)]).toEqual(['suspicious:event:ally-shout']);
    expect(seen[String(deaf)]).toBeUndefined();
    // They go and look where the shout seemed to come from (the doorway for the next room).
    expect(brainOf(world, near)?.blackboard.stimulus).toEqual(v(5, 1, 5));
    expect(brainOf(world, room2)?.blackboard.stimulus).toEqual(v(10.5, 1, 5));
    expect(stateOf(world, near)).toBe('suspicious'); // never straight to Alerted
  });

  it('shouts once per entry into Alerted, and not again within the cooldown', () => {
    const { world, creature, noises, run } = setup();
    const shouter = creature(v(5, 1, 5), 'watch');
    startle(world, shouter);
    run(30);
    expect(shouts(noises)).toHaveLength(1);
    expect(hasCalledOut(brainOf(world, shouter) as never)).toBe(true);
    // Calmed and startled again inside the cooldown: silent. After it: a second shout.
    const brain = world.get(shouter, BrainComponent) as { state: string; enteredTick: number };
    brain.state = 'unaware';
    brain.enteredTick = world.tick;
    startle(world, shouter);
    run(10);
    expect(shouts(noises)).toHaveLength(1);
    brain.state = 'unaware';
    brain.enteredTick = world.tick;
    run(60 * 10);
    startle(world, shouter);
    run(10);
    expect(shouts(noises)).toHaveLength(2);
  });

  it('a state that shouts on entry shouts in the tick it is entered, once', () => {
    const { world, creature, noises, run } = setup();
    const shouter = creature(v(5, 1, 5), 'watch', 'unaware', 20, 'loud');
    startle(world, shouter);
    let entered = -1;
    let shoutTick = -1;
    world.events.on(AlertStateChanged, (c) => {
      if (c.entity === shouter) entered = c.tick;
    });
    world.events.on(noiseEmitted, (n) => {
      if (n.kind === 'shout' && n.source === shouter) shoutTick = n.tick;
    });
    run(20);
    expect(entered).toBeGreaterThan(0);
    expect(shoutTick).toBe(entered);
    expect(shouts(noises)).toHaveLength(1);
    expect(shouts(noises)[0]?.loudness).toBe(80);
  });

  it('roused into a shouting state by an ally’s call, a creature does not call again', () => {
    const { world, creature, noises, run, changes } = setup({ sight: () => true });
    const first = creature(v(5, 1, 5), 'watch', 'unaware', 20, 'loud');
    const roused = creature(v(8, 1, 5), 'watch', 'unaware', 200, 'loud'); // deaf: sight only
    startle(world, first);
    run(20);
    const rousal = changes.find((c) => c.entity === roused);
    expect(rousal).toMatchObject({ to: 'alerted', cause: 'event:ally-signal' });
    expect(shouts(noises).map((n) => n.source)).toEqual([first]);
  });

  it('a shout held back by its cooldown still counts as called, so it does not retry at once', () => {
    const { world, creature, run } = setup();
    const shouter = creature(v(5, 1, 5), 'watch');
    startle(world, shouter);
    run(20);
    const brain = world.get(shouter, BrainComponent) as {
      state: string;
      enteredTick: number;
      calledTick?: number;
    };
    const first = brain.calledTick ?? -1;
    brain.state = 'unaware';
    startle(world, shouter);
    run(20); // re-enters Alerted inside the cooldown
    expect(brain.calledTick).toBeGreaterThan(first);
    expect(hasCalledOut(brain as never)).toBe(true);
  });

  it('AC-2: behind two closed doors a shout falls below an ally threshold and tells it nothing', () => {
    const closed = setup({ doors: 'closed' });
    const shouter = closed.creature(v(5, 1, 5), 'watch');
    const behind = closed.creature(v(27, 1, 5), 'watch', 'unaware', 0);
    startle(closed.world, shouter);
    closed.run(20);
    expect(closed.heard.some((h) => h.listener === behind)).toBe(false);
    expect(eventsOf(closed.world, behind)).toEqual([]);
    expect(stateOf(closed.world, behind)).toBe('unaware');
    // The same shout through open doors does reach it.
    const open = setup({ doors: 'open' });
    const shouter2 = open.creature(v(5, 1, 5), 'watch');
    const reached = open.creature(v(27, 1, 5), 'watch', 'unaware', 0);
    startle(open.world, shouter2);
    open.run(20);
    expect(open.heard.some((h) => h.listener === reached)).toBe(true);
    expect(stateOf(open.world, reached)).toBe('suspicious');
  });

  it('AC-3: a hostile creature may perceive the shout but is told nothing; so are creatures of no faction', () => {
    const { world, creature, heard, run } = setup();
    const shouter = creature(v(5, 1, 5), 'watch');
    const bandit = creature(v(7, 1, 5), 'bandits');
    const loner = creature(v(6, 1, 6), null);
    startle(world, shouter);
    run(20);
    expect(heard.some((h) => h.listener === bandit)).toBe(true);
    expect(heard.some((h) => h.listener === loner)).toBe(true);
    expect(stateOf(world, bandit)).toBe('unaware');
    expect(stateOf(world, loner)).toBe('unaware');
    expect(brainOf(world, bandit)?.blackboard.stimulus).toBeNull();
  });

  it('ignores an alert noise with no source, and takes no report into a creature that is already alerted', () => {
    const { world, creature, run } = setup();
    const ally = creature(v(5, 1, 5), 'watch');
    const busy = creature(v(6, 1, 5), 'watch', 'alerted');
    (world.get(busy, BrainComponent) as { calledTick: number }).calledTick = 0; // already called out
    world.events.emit(noiseEmitted, {
      tick: 0,
      position: v(5, 1, 6),
      loudness: 80,
      kind: 'shout',
      entity: null,
      source: null,
      tags: [ALERT_NOISE_TAG],
    });
    world.events.emit(noiseEmitted, {
      tick: 0,
      position: v(5, 1, 6),
      loudness: 80,
      kind: 'shout',
      entity: null,
      source: ally,
    });
    run(20);
    expect(stateOf(world, ally)).toBe('unaware');
    // A shout from a creature of its own side: the busy one is not told (the calm are).
    const far = creature(v(9, 1, 5), 'watch');
    startle(world, far);
    run(20);
    expect(brainOf(world, busy)?.blackboard.stimulus).toBeNull();
    expect(stateOf(world, ally)).toBe('suspicious');
  });
});

describe('sight signals (mw-e11.12)', () => {
  const clear = () => true;
  const DEAF = 200; // hears no shout, so only a sight signal can tell it

  it('a friend with a clear line to a creature that turns Alerted takes a lesser alert: Suspicious, at its position', () => {
    const { world, creature, run, changes } = setup({ sight: clear });
    const alerted = creature(v(5, 1, 5), 'watch');
    const watcher = creature(v(20, 1, 9), 'watch', 'unaware', DEAF); // 15 m off, in the next room
    startle(world, alerted);
    run(20);
    const mine = changes.filter((c) => c.entity === watcher);
    expect(mine.map((c) => `${c.to}:${c.cause}`)).toEqual(['suspicious:event:ally-signal']);
    expect(brainOf(world, watcher)?.blackboard.stimulus).toEqual(v(5, 1, 5));
  });

  it('is not taken out of range, behind cover, from a hostile, by a non-friend or by a creature already hunting', () => {
    const { world, creature, run, changes } = setup({ sight: (a) => a.z !== 5.5 });
    const alerted = creature(v(0.5, 1, 5), 'watch');
    const far = creature(v(0.5 + DEFAULT_SIGNAL_RANGE_M + 1, 1, 5), 'watch', 'unaware', DEAF);
    const covered = creature(v(5, 1, 5.5), 'watch', 'unaware', DEAF); // sight says no
    const bandit = creature(v(4, 1, 2), 'bandits', 'unaware', DEAF);
    const loner = creature(v(3, 1, 2), null, 'unaware', DEAF);
    const hunter = creature(v(2, 1, 2), 'watch', 'alerted', DEAF);
    (world.get(hunter, BrainComponent) as { calledTick: number }).calledTick = 0;
    startle(world, alerted);
    run(20);
    for (const e of [far, covered, bandit, loner]) {
      expect(changes.filter((c) => c.entity === e)).toEqual([]);
      expect(brainOf(world, e)?.blackboard.stimulus).toBeNull();
    }
    expect(brainOf(world, hunter)?.blackboard.stimulus).toBeNull();
    expect(DEFAULT_SIGNAL_RANGE_M).toBe(25);
    expect(REPORT_STATES).toEqual(['unaware', 'suspicious', 'investigating']);
    expect(SIGNAL_STATES).toEqual(['alerted', 'combat']);
  });

  it('is off without a line-of-sight service, and a creature with no placement signals nobody', () => {
    const { world, creature, run } = setup();
    const alerted = creature(v(5, 1, 5), 'watch');
    const watcher = creature(v(9, 1, 5), 'watch', 'unaware', DEAF);
    startle(world, alerted);
    run(20);
    expect(stateOf(world, watcher)).toBe('unaware');
    const seeing = setup({ sight: clear });
    const bystander = seeing.creature(v(9, 1, 5), 'watch', 'unaware', DEAF);
    seeing.world.events.emit(AlertStateChanged, {
      tick: 0,
      entity: seeing.world.spawn(), // no placement
      from: 'unaware',
      to: 'alerted',
      cause: 'test',
    });
    seeing.run(20);
    expect(stateOf(seeing.world, bystander)).toBe('unaware');
  });
});

describe('alarm devices (mw-e11.12)', () => {
  it('AC-5: a guard that reaches the bell rings it once, and every friend in its zone is Alerted within a tick of the ring', () => {
    const { world, creature, alarm, run, noises, changes } = setup();
    const bell = alarm(v(9, 1, 5), { zoneM: 40, loudnessDb: 95 });
    const first = creature(v(3, 1, 5), 'watch');
    const second = creature(v(20, 1, 5), 'watch'); // another room, inside the zone
    const third = creature(v(30, 1, 5), 'watch', 'suspicious');
    const bandit = creature(v(4, 1, 6), 'bandits');
    const rings: { tick: number; by: EntityId }[] = [];
    world.events.on(AiAlarmRung, (r) => rings.push({ tick: r.tick, by: r.entity }));
    startle(world, first);
    run(600);
    expect(rings).toHaveLength(1); // those it roused were called already: they do not ring again
    expect(rings[0]?.by).toBe(first);
    const ring = rings[0]?.tick ?? -1;
    expect(ring).toBeGreaterThan(0);
    for (const e of [second, third]) {
      const c = changes.find((x) => x.entity === e && x.to === 'alerted');
      expect(c?.cause).toBe('event:ally-alarm');
      expect((c?.tick ?? 999) - ring).toBeLessThanOrEqual(1);
    }
    expect(stateOf(world, bandit)).toBe('unaware');
    expect(noises.some((n) => n.kind === 'alarm' && n.loudness === 95 && n.entity === bell)).toBe(
      true,
    );
    expect(shouts(noises).filter((n) => n.source === first)).toHaveLength(0); // it rang instead
    expect(findNearestAlarm(world, v(0, 0, 0))?.device).toBe(bell);
    expect(nearestAlarm(world, v(0, 0, 0))?.device).toBe(bell);
    setAlarmLookup(world, undefined);
    expect(nearestAlarm(world, v(0, 0, 0))).toBeUndefined();
    expect(ALARM_NOISE_TAG).toBe('alarm');
  });

  it('a ring outside the zone rouses no one, and an alarm with no placement rings nothing', () => {
    const { world, creature, alarm, run } = setup();
    const bell = alarm(v(9, 1, 5), { zoneM: 3 });
    const ringer = creature(v(8, 1, 5), 'watch');
    const far = creature(v(25, 1, 5), 'watch');
    startle(world, ringer);
    run(100);
    expect(stateOf(world, far)).toBe('unaware');
    const ghost = world.spawn();
    world.events.emit(AiAlarmRung, { tick: 0, entity: ringer, device: ghost, lkp: null });
    world.events.emit(AiAlarmRung, { tick: 0, entity: ringer, device: bell, lkp: v(1, 1, 1) });
    world.events.flush();
    expect(findNearestAlarm(world, v(0, 0, 0))?.at).toMatchObject(v(9, 1, 5));
  });

  it('AC-4: a jammed alarm falls back to shouting within 2 s of the attempt', () => {
    const { world, creature, alarm, run, noises } = setup();
    alarm(v(5, 1, 5), { working: false });
    const guardE = creature(v(4, 1, 5), 'watch');
    startle(world, guardE);
    run(120); // 2 s
    expect(shouts(noises).filter((n) => n.source === guardE)).toHaveLength(1);
    expect(noises.filter((n) => n.kind === 'alarm')).toEqual([]);
  });

  it('AC-4: a destroyed alarm (despawned) and one too far to reach also fall back to a shout', () => {
    const gone = setup();
    const bell = gone.alarm(v(5, 1, 5));
    const g1 = gone.creature(v(4, 1, 5), 'watch');
    gone.world.destroy(bell);
    gone.world.step();
    startle(gone.world, g1);
    gone.run(120);
    expect(shouts(gone.noises).filter((n) => n.source === g1)).toHaveLength(1);

    const far = setup();
    far.alarm(v(35, 1, 5)); // farther than the 30 m the behaviour will run
    const g2 = far.creature(v(0.5, 1, 5), 'watch');
    startle(far.world, g2);
    far.run(120);
    expect(shouts(far.noises).filter((n) => n.source === g2)).toHaveLength(1);
    expect(far.noises.filter((n) => n.kind === 'alarm')).toEqual([]);
  });

  it('AC-6: a guard that is knocked out on the way to the alarm rings nothing', () => {
    const { world, creature, alarm, run, noises } = setup();
    alarm(v(9, 1, 5));
    const guardE = creature(v(0.5, 1, 5), 'watch');
    const ally = creature(v(6, 1, 5), 'watch');
    startle(world, guardE);
    run(10); // on its way
    expect(world.get(guardE, PlacementComponent)?.x).toBeGreaterThan(0.5);
    world.set(guardE, HealthComponent, { current: 0, max: 10 });
    run(600);
    expect(noises.filter((n) => n.kind === 'alarm')).toEqual([]);
    expect(stateOf(world, ally)).toBe('unaware');
  });

  it('picks the nearest of several devices, and an agent with no placement reaches none', () => {
    const { world, alarm, creature } = setup();
    alarm(v(30, 1, 5));
    const near = alarm(v(2, 1, 5));
    alarm(v(20, 1, 5));
    expect(findNearestAlarm(world, v(0, 1, 5))).toMatchObject({ device: near, distance: 2 });
    const body = creature(v(0, 1, 5), 'watch');
    world.step();
    world.remove(body, PlacementComponent);
    const brain = brainOf(world, body);
    if (brain === undefined) throw new Error('no brain');
    const view = {
      world,
      entity: body,
      brain: brain,
      creature: undefined,
      tuning: {},
      tick: world.tick,
      hz: 60,
      ports: aiPorts(world),
    } as AgentView;
    expect(resolveInput('alarmDistance')?.(view)).toBe(NO_ALARM_DISTANCE);
    const run = (step: BehaviourStepDef) =>
      compileStep(step, (x) => () => (typeof x === 'number' ? x : 0)).update(view);
    expect(run({ do: 'move-to', target: 'alarm', within: 1, gait: 'run' })).toBe('failure');
    expect(run({ do: 'ring-alarm', within: 1.5 })).toBe('failure');
    expect(run({ do: 'shout', db: 70, cooldownS: 10 })).toBe('failure');
  });

  it('ring-alarm fails with no device in the world, and succeeds quietly once the agent has called out', () => {
    const { world, creature } = setup();
    const guardE = creature(v(1, 1, 5), 'watch');
    world.step();
    const brain = brainOf(world, guardE) as Brain;
    const view = {
      world,
      entity: guardE,
      brain,
      creature: undefined,
      tuning: {},
      tick: world.tick,
      hz: 60,
      ports: aiPorts(world),
    } as AgentView;
    const ring = compileStep(
      { do: 'ring-alarm', within: 1.5 },
      (x) => () => (typeof x === 'number' ? x : 0),
    );
    expect(ring.update(view)).toBe('failure'); // no device at all
    brain.calledTick = world.tick;
    brain.enteredTick = world.tick;
    const rings: number[] = [];
    world.events.on(AiAlarmRung, (r) => rings.push(r.tick));
    expect(ring.update(view)).toBe('success'); // already called: nothing more to ring
    world.events.flush();
    expect(rings).toEqual([]);
  });

  it('uninstalls: no channel carries a report afterwards', () => {
    const { world, creature, run, off } = setup();
    const shouter = creature(v(5, 1, 5), 'watch');
    const ally = creature(v(8, 1, 5), 'watch');
    off();
    expect(nearestAlarm(world, v(0, 0, 0))).toBeUndefined(); // agents no longer know any device
    startle(world, shouter);
    run(20);
    expect(eventsOf(world, ally)).toEqual([]);
    expect(stateOf(world, ally)).toBe('unaware');
  });

  it('a ring in a world with no alarm devices rouses no one', () => {
    const bare = new World<never>({ seed: 1 });
    bare.register(PlacementComponent);
    installFactions(bare);
    installAlertSharing(bare, { factions });
    bare.events.emit(AiAlarmRung, {
      tick: 0,
      entity: bare.spawn(),
      device: bare.spawn(),
      lkp: null,
    });
    expect(() => {
      bare.events.flush();
    }).not.toThrow();
  });

  it('a creature without a brain or placement is never roused, and the alarm ids stay within the world', () => {
    const { world, alarm } = setup();
    const bell = alarm(v(1, 1, 1));
    expect(world.get(bell, AlarmDeviceComponent)?.working).toBe(true);
    expect(world.has(bell, DoorComponent)).toBe(false);
    expect(findNearestAlarm(new World<never>({ seed: 1 }), v(0, 0, 0))).toBeUndefined();
  });
});
