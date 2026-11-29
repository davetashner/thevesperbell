// Alarm devices and calling for help (mw-e11.12). An alarm is a bell, gong or horn on an object: the
// `ai.alarm` component says how loud it is, how far its zone reaches and whether it still works
// (a jammed or smashed one does not; a despawned one is gone). A creature's behaviour reaches one
// with `move-to` (target `alarm`: the nearest, working or not; a guard knows where the bell hangs,
// not that it is jammed) and sounds it with `ring-alarm`. The agent only knows the device's distance
// and whether it rang; who it alerts is the world's business (`installAlertSharing`,
// src/sim/creatures), so agent code never reads where its allies stand (no omniscience, mw-e11.8).
//
// `calledTick` on the brain is when the agent last shouted or rang (or was held silent by a shout's
// cooldown): `calledOut` (an input) is whether
// that was since it entered its current state, so a behaviour calls for help once per escalation.

import type { EntityId } from '../core/component';
import { defineComponent } from '../core/component';
import { defineEvent } from '../core/events';
import type { World } from '../core/world';
import type { Vec3 } from '../stimulus/shapes';
import type { Brain } from './components';

/** An alarm device (`ai.alarm`; a snapshot and save key, never renamed). */
export interface AlarmDevice {
  /** Level 1 m from the device when it sounds, dB. */
  readonly loudnessDb: number;
  /** Metres around the device whose friends of the ringer it alerts (its zone). */
  readonly zoneM: number;
  /** False once jammed or broken: it cannot be rung. */
  readonly working: boolean;
}

/** The alarm component. */
export const AlarmDeviceComponent = defineComponent<AlarmDevice>('ai.alarm');

/**
 * Makes `entity` an alarm device (registering the component on first use: worlds without a bell keep
 * the state they had before alarms existed).
 */
export function addAlarm(world: World<never>, entity: EntityId, device: AlarmDevice): void {
  if (!world.isRegistered(AlarmDeviceComponent)) world.register(AlarmDeviceComponent);
  world.add(entity, AlarmDeviceComponent, device);
}

/** Metres reported for the nearest alarm when there is none (the `alarmDistance` input). */
export const NO_ALARM_DISTANCE = 1000;

/** A creature rang an alarm device. */
export interface AlarmRing {
  readonly tick: number;
  /** Who rang it. */
  readonly entity: EntityId;
  /** The device. */
  readonly device: EntityId;
  /** Where the ringer believes its target is (its last-known position), or null. */
  readonly lkp: Vec3 | null;
}

/** An agent sounded an alarm device; `installAlertSharing` rouses its zone. */
export const AiAlarmRung = defineEvent<AlarmRing>('aiAlarmRung');

/** An alarm device found for an agent. */
export interface NearestAlarm {
  readonly device: EntityId;
  readonly alarm: AlarmDevice;
  readonly at: Vec3;
  /** Metres from the point asked about. */
  readonly distance: number;
}

/** Finds the alarm device nearest to a point (the world's side: it reads where devices hang). */
export type AlarmLookup = (from: Vec3) => NearestAlarm | undefined;

const lookups = new WeakMap<World<never>, AlarmLookup>();

/**
 * Tells agents of `world` where its alarm devices are (`installAlertSharing` does, from the devices'
 * placements). A guard knows where the bell hangs, not what is behind every door, so agent code gets
 * devices through this lookup and never reads placements itself (no omniscience, mw-e11.8). Pass
 * undefined to take it away.
 */
export function setAlarmLookup(world: World<never>, lookup: AlarmLookup | undefined): void {
  if (lookup === undefined) lookups.delete(world);
  else lookups.set(world, lookup);
}

/** The nearest alarm device to `from`, working or not, or undefined when there is none known. */
export function nearestAlarm(world: World<never>, from: Vec3): NearestAlarm | undefined {
  return lookups.get(world)?.(from);
}

/** Whether `brain` shouted or rang since it entered its current state. */
export function hasCalledOut(brain: Readonly<Brain>): boolean {
  return brain.calledTick !== undefined && brain.calledTick >= brain.enteredTick;
}
