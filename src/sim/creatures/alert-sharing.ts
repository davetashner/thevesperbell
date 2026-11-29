// Allies sharing alerts through the world, not telepathy (mw-e11.12). Three channels, each one
// carrying a report only to creatures that regard the sender as an ally or friend (faction
// relations), and only into creatures that are calm; those already hunting get fight reports
// (target-sharing.ts) instead. Each delivers a queued AI event and a stimulus (where it happened);
// what the listener does with it is its behaviour's table (`ally-shout`, `ally-signal`,
// `ally-alarm`), so one creature can ignore a channel another obeys.
//
// - Shouts. A noise tagged `alert` (the `shout` primitive) reaches a listener through sound
//   propagation (noiseHeard): doors and walls muffle it, and a listener it does not reach below its
//   threshold hears nothing. A hostile listener may perceive the noise as a stimulus but is told
//   nothing. The stimulus is where the shout seemed to come from (the doorway it came through).
// - Sight signals. When a creature moves into one of `signalStates` (Alerted, Combat), friends that
//   can see it within `signalRangeM` take `ally-signal`, with its position as the stimulus. Line of
//   sight is the world's (`lineOfSight`); without one there are no sight signals.
// - Alarm devices. A ring (AiAlarmRung) sounds the device (a noise tagged `alarm`) and gives every
//   friend of the ringer within the device's zone `ally-alarm` and the ringer's last-known position
//   (else the device's) as the stimulus and last-known position. A zone is a distance, not a wall:
//   a bell is a mechanism the world rings, whatever stands between. They think at once (next tick),
//   so a whole zone is Alerted within a tick of the ring.
//
// Listeners are reached in ascending entity id. This is the world's plumbing, outside agent code: it
// reads where creatures stand, which agent code may not (no omniscience, mw-e11.8). The ranges are
// PLACEHOLDER, to tune in play (mw-e11.16).

import type { AlertState } from '@content/index';
import { AiAlarmRung, AlarmDeviceComponent, setAlarmLookup, type NearestAlarm } from '../ai/alarm';
import { AlertStateChanged, BrainComponent } from '../ai/components';
import { queueAiEvent, wakeAgent, writeBlackboard } from '../ai/runtime';
import { ALERT_NOISE_TAG } from '../ai/primitives';
import type { EntityId } from '../core/component';
import type { World } from '../core/world';
import { relation } from '../factions/runtime';
import { isFriendlyStance } from '../factions/stance';
import type { FactionTable } from '../factions/table';
import { noiseHeard } from '../noise/system';
import { emitNoise } from '../noise/system';
import { PlacementComponent } from '../stimulus/placement';
import type { Vec3 } from '../stimulus/shapes';

/** Metres within which a friend that can see an alerted creature takes its signal (PLACEHOLDER). */
export const DEFAULT_SIGNAL_RANGE_M = 25;

/** The states in which a creature takes an ally's report: the calm ones. */
export const REPORT_STATES: readonly AlertState[] = Object.freeze([
  'unaware',
  'suspicious',
  'investigating',
]);

/** The states whose entry signals allies by sight. */
export const SIGNAL_STATES: readonly AlertState[] = Object.freeze(['alerted', 'combat']);

/** The tag of the noise an alarm device makes. */
export const ALARM_NOISE_TAG = 'alarm';

/** How alert sharing is wired to a world. */
export interface AlertSharingOptions {
  /** The faction table relations are read from. */
  readonly factions: FactionTable;
  /** Whether a clear line runs between two points (eye to eye); absent = no sight signals. */
  readonly lineOfSight?: (from: Vec3, to: Vec3) => boolean;
  /** Metres within which a seen alert is taken; default DEFAULT_SIGNAL_RANGE_M. */
  readonly signalRangeM?: number;
  /** Metres from a creature's feet to its eyes for `lineOfSight`; default 1.5. */
  readonly eyeM?: number;
}

const distance = (a: Vec3, b: Vec3): number =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

/** The nearest alarm device to `from` by straight line, working or not (the world's own query). */
export function findNearestAlarm(world: World<never>, from: Vec3): NearestAlarm | undefined {
  if (!world.isRegistered(AlarmDeviceComponent)) return undefined;
  let best: NearestAlarm | undefined;
  world.query(AlarmDeviceComponent, PlacementComponent).forEach((device, alarm, at) => {
    const d = distance(at, from);
    if (best === undefined || d < best.distance) best = { device, alarm, at, distance: d };
  });
  return best;
}

/**
 * Wires the three channels (see the file header) into `world`: listens to shouts, state changes
 * and rings (the alarm component is registered by `addAlarm`, only in worlds that have a device). Install it with AI and noise propagation. Returns a
 * function that uninstalls it.
 */
export function installAlertSharing(world: World<never>, options: AlertSharingOptions): () => void {
  const { factions, lineOfSight } = options;
  const range = options.signalRangeM ?? DEFAULT_SIGNAL_RANGE_M;
  const eye = options.eyeM ?? 1.5;
  setAlarmLookup(world, (from) => findNearestAlarm(world, from));

  const friends = (listener: EntityId, sender: EntityId): boolean =>
    isFriendlyStance(relation(world, factions, listener, sender));
  const calm = (listener: EntityId): boolean => {
    const brain = world.get(listener, BrainComponent);
    return brain !== undefined && REPORT_STATES.includes(brain.state);
  };

  const offShout = world.events.on(noiseHeard, ({ listener, noise, perceived }) => {
    if (noise.source === null || !noise.tags?.includes(ALERT_NOISE_TAG)) return;
    if (!calm(listener) || !friends(listener, noise.source)) return;
    writeBlackboard(world, listener, { stimulus: perceived });
    queueAiEvent(world, listener, 'ally-shout');
  });

  const offSignal = world.events.on(AlertStateChanged, ({ entity, to }) => {
    if (lineOfSight === undefined || !SIGNAL_STATES.includes(to)) return;
    const from = world.get(entity, PlacementComponent);
    if (from === undefined) return;
    const eyeOf = (p: Vec3): Vec3 => ({ x: p.x, y: p.y + eye, z: p.z });
    world.query(BrainComponent, PlacementComponent).forEach((listener, brain, at) => {
      if (listener === entity || !REPORT_STATES.includes(brain.state)) return;
      if (distance(at, from) > range || !friends(listener, entity)) return;
      if (!lineOfSight(eyeOf(at), eyeOf(from))) return;
      writeBlackboard(world, listener, { stimulus: from });
      queueAiEvent(world, listener, 'ally-signal');
    });
  });

  const offAlarm = world.events.on(AiAlarmRung, ({ entity, device, lkp }) => {
    const alarm = world.isRegistered(AlarmDeviceComponent)
      ? world.get(device, AlarmDeviceComponent)
      : undefined;
    const where = world.get(device, PlacementComponent);
    if (alarm === undefined || where === undefined) return;
    emitNoise(world, {
      position: where,
      loudness: alarm.loudnessDb,
      kind: 'alarm',
      entity: device,
      source: entity,
      tags: [ALARM_NOISE_TAG],
    });
    world.query(BrainComponent, PlacementComponent).forEach((listener, _brain, at) => {
      if (listener === entity || distance(at, where) > alarm.zoneM) return;
      if (!friends(listener, entity)) return;
      writeBlackboard(world, listener, { stimulus: lkp ?? where, lkp: lkp ?? where });
      queueAiEvent(world, listener, 'ally-alarm');
      wakeAgent(world, listener); // an alarm is answered at once, not at its next think
    });
  });

  return () => {
    setAlarmLookup(world, undefined);
    offShout();
    offSignal();
    offAlarm();
  };
}
