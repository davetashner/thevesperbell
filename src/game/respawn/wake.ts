// Waking after a death with the world kept (mw-e42.5), on the game side. The sim says how a death is
// answered (src/sim/respawn: the rule, its mode and where it wakes the player; `wakePlayer` restores
// them). This module carries the player there and shows the words.
//
// A wake travels as an area crossing does, whether the lamp is in this scene or another: the area's
// level changes are captured, the hand-off goes into session storage with the wake riding it, and the
// scene is swapped in place (`TransitionController.depart`; no page reload, no save loaded). So the
// level is rebuilt from the same deltas a walk back in would use: doors, switches, containers and
// the dead stay as they were, facts are carried whole, and creatures stand at their posts again
// without their grudges (AI state never crosses; repopulation still waits for a night's rest).
//
// - `wakeOffer` turns the end of a death beat into what the death screen offers: the rule's wake
//   line, and `wake`, which departs and hands control back (`takeControl`: the pointer lock, asked
//   for inside the Wake press, mw-e42.30) so the player can move as soon as they wake.
// - `arrivalSpawnOf` is where an arrival at a rest point stands: the marker its spawn names
//   (`restPoint.wake`), so the player wakes beside the lamp and not inside it.
// - `completeWake` runs on the arriving session, before its first step: the sim's `wakePlayer` with
//   the rest table of the lamp arrived at (everything when the destination is no rest point).
// - `wakeLine` is the text of a wake text key.

import type { Frozen, GameContent, SceneDef } from '@content/index';
import { findSequence, type Narration } from '@content/types/narration';
import {
  FULL_WAKE,
  wakePlayer,
  type EntityId,
  type PlayerDeathBeatEnded,
  type RespawnRules,
  type WakeRestores,
  type World,
} from '@sim/index';
import type { Transit, TransitWake } from '../transit/payload';

type Scene = Frozen<Pick<SceneDef, 'spawns'>>;

/** The line a wake text key shows, or undefined when no wake narration has it. */
export function wakeLine(content: Pick<GameContent, 'all'>, key: string): string | undefined {
  const narrations = content.all('narration') as readonly Narration[];
  return findSequence(narrations, 'wake', key)?.pages[0]?.text;
}

/** What the death screen offers for a death a wake rule answers. */
export interface WakeOffer {
  /** The rule's wake line, when it has one. */
  readonly text: string | undefined;
  /** Leaves for the wake's destination; false when the hand-off could not start. */
  readonly wake: () => boolean;
}

export interface WakeOfferOptions {
  readonly rules: RespawnRules;
  readonly content: Pick<GameContent, 'all'>;
  /** Hands off to a spawn of a scene (`TransitionController.depart`). */
  readonly depart: (scene: string, spawn: string, wake: TransitWake) => boolean;
  /** Hands input back to play once the wake has left (takes the pointer lock); from the press. */
  readonly takeControl?: () => void;
  readonly warn?: (message: string) => void;
}

/**
 * The wake a death beat's end offers, or undefined when its rule does not wake the player (a
 * reload, or a wake with nowhere to go, which warns).
 */
export function wakeOffer(
  end: PlayerDeathBeatEnded,
  options: WakeOfferOptions,
): WakeOffer | undefined {
  const { mode, destination } = end;
  if (mode === 'reload') return undefined;
  if (destination === null) {
    options.warn?.(`respawn rule ${String(end.rule)}: a ${mode} wake has no destination`);
    return undefined;
  }
  const rule = end.rule === null ? undefined : options.rules.rule(end.rule);
  const key = rule?.wakeText;
  const text = key === undefined ? undefined : wakeLine(options.content, key);
  return {
    text,
    wake: () => {
      const left = options.depart(destination.scene, destination.spawn, {
        rule: end.rule,
        mode,
        ...(rule?.rescuerFact !== undefined && { rescuerFact: rule.rescuerFact }),
        ...(key !== undefined && { text: key }),
      });
      // A hand-off that did not start leaves the death screen up, with the pointer free for it.
      if (left) options.takeControl?.();
      return left;
    },
  };
}

/**
 * The spawn an arrival asking for `asked` starts at: the wake marker of a rest point that names
 * one, else `asked` itself.
 */
export function arrivalSpawnOf(scene: Scene, asked: string): string {
  return scene.spawns.find((spawn) => spawn.id === asked)?.restPoint?.wake ?? asked;
}

/** The rest table of the rest point at spawn `spawn` of `scene`; everything when it is not one. */
export function wakeRestores(
  scene: Scene,
  spawn: string,
  content: Pick<GameContent, 'get'>,
): WakeRestores {
  const kind = scene.spawns.find((own) => own.id === spawn)?.restPoint?.kind.id;
  return kind === undefined ? FULL_WAKE : content.get('rest-point', kind).restores;
}

export interface CompleteWakeOptions {
  readonly world: World<never>;
  readonly player: EntityId;
  /** The hand-off this session arrived by, if any. */
  readonly transit: Pick<Transit, 'spawn' | 'wake'> | undefined;
  /** The scene arrived in. */
  readonly scene: Scene;
  readonly content: Pick<GameContent, 'get'>;
}

/**
 * Finishes the wake the session arrived by, if it arrived by one: the player, standing at the
 * destination with what they carried, is restored and `player.respawned` goes out (the sim's
 * `wakePlayer`). Call once, before the first step. Returns whether there was a wake.
 */
export function completeWake(options: CompleteWakeOptions): boolean {
  const { world, player, transit, scene, content } = options;
  const wake = transit?.wake;
  if (transit === undefined || wake === undefined) return false;
  wakePlayer(world, {
    player,
    rule: wake.rule,
    mode: wake.mode,
    restores: wakeRestores(scene, transit.spawn, content),
    rescuerFact: wake.rescuerFact,
    text: wake.text,
  });
  return true;
}
