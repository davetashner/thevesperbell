// mw-e09.25: the Bridge Watch lets a lawful traveller pass. In the lane scene (briar-glen-lane),
// wired the way src/main.ts wires it (createGameWorld → installCreatureAi), a player who stands at
// the Watch post and walks past it in daylight draws no alert state change, no bark and no stealth
// stinger from the guards, though they see who is there; the same player sneaking is noticed as
// before (Suspicious, a stinger, a dry word). Contraband is covered by guard-patrols.test.ts AC-8,
// repeated here from the passer-by's side. Cross-layer (sim, content, audio), so it lives outside src/.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { FakeAudioContext } from '@audio/fake-context';
import { AudioEngine, gameSoundRegistry } from '@audio/index';
import { loadGameContent } from '@content/index';
import { markExercised } from '@content/testing';
import { attachGameAudio } from '@game/cues/index';
import { startContraband } from '@game/items/contraband';
import {
  actionButton,
  actionFrame,
  actionVector,
  AlertStateChanged,
  BarkSpoken,
  brainOf,
  CharacterController,
  ConfiscationAttempted,
  CreatureComponent,
  PlacementComponent,
  placementOf,
  StudyStarted,
  type ActionFrame,
  type AlertStateChange,
  type Bark,
  type EntityId,
  type World,
} from '@sim/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const HZ = 60;
const SCENE = 'briar-glen-lane';
const content = loadGameContent();

const UP = actionButton(false, false, false);
const HELD = actionButton(false, true, false);

/** One tick of input: the stick (`forward` up the lane, `side` across it), crouch held or not. */
const frame = (forward: number, crouch: boolean, side = 0): ActionFrame =>
  actionFrame({
    move: actionVector(side, forward),
    look: actionVector(0, 0),
    buttons: (action) => (crouch && action === 'crouch' ? HELD : UP),
  });

/** The lane by day, the traveller where they arrive off the bridge, with the game's real audio. */
async function lane() {
  const game = createGameWorld<ActionFrame>(RAPIER, {
    seed: 1,
    hz: HZ,
    scene: SCENE,
    phase: 'day',
  });
  const sim = game.world as unknown as World<never>;
  const changes: AlertStateChange[] = [];
  sim.events.on(AlertStateChanged, (change) => changes.push(change));
  const barks: Bark[] = [];
  sim.events.on(BarkSpoken, (bark) => barks.push(bark));
  const guards = game.sceneCreatures.entities.filter((e) =>
    sim.get(e, CreatureComponent)?.origin.creature.startsWith('npc-watchman'),
  );
  const ctx = new FakeAudioContext();
  const engine = new AudioEngine({
    registry: gameSoundRegistry(),
    createContext: () => ctx,
    fetchBytes: () => Promise.resolve(new ArrayBuffer(1)),
    resolveUrl: (id, ext) => `/a/${id}.${ext}`,
    format: 'ogg',
    now: () => (sim.tick * 1000) / HZ,
    warn: () => undefined,
    entityPosition: (entity) => placementOf(sim, entity),
  });
  const played: { cue: string; entity: EntityId | undefined }[] = [];
  attachGameAudio({
    world: sim,
    engine,
    registry: gameSoundRegistry(),
    sheets: content.all('cue-sheet'),
    materials: content.all('material'),
    creatures: content.all('creature'),
    now: () => (sim.tick * 1000) / HZ,
    onPlay: (cue, options) => played.push({ cue, entity: options.entity }),
    onCaption: () => undefined,
    positionOf: (entity) => placementOf(sim, entity),
  });
  await engine.unlock();
  const isGuard = (entity: EntityId | undefined) => entity !== undefined && guards.includes(entity);
  // The Watch's own: the lane's shopkeepers also look up at a customer (their Suspicious state means
  // only that, shopkeeper.json), which is not this bead's.
  const stingers = () =>
    played.filter((p) => p.cue.startsWith('sfx-stealth-') && isGuard(p.entity));
  const guardChanges = () => changes.filter((c) => isGuard(c.entity));
  const guardBarks = () => barks.filter((b) => isGuard(b.entity));
  /** The nearest the traveller came to a guard, metres (a bump is a touch, and anyone notices that). */
  let nearest = Infinity;
  /** Guards that have the player in mind (they saw who it is), accumulated over `run`. */
  const noticedBy = new Set<EntityId>();
  const run = (seconds: number, input: ActionFrame, each?: () => void) => {
    for (let t = 0; t < seconds * HZ; t++) {
      game.world.step([input]);
      for (const guard of guards) {
        if (brainOf(sim, guard)?.blackboard.target === game.player) noticedBy.add(guard);
        const at = where(guard);
        nearest = Math.min(nearest, Math.hypot(at.x - playerAt().x, at.z - playerAt().z));
      }
      each?.();
    }
  };
  const playerAt = () => {
    const state = sim.get(game.player, CharacterController);
    if (state === undefined) throw new Error('no player');
    return state.position;
  };
  const where = (entity: EntityId) => {
    const p = sim.get(entity, PlacementComponent);
    if (p === undefined) throw new Error('not placed');
    return p;
  };
  return {
    game,
    sim,
    guards,
    stingers,
    guardChanges,
    guardBarks,
    noticedBy,
    run,
    playerAt,
    nearest: () => nearest,
  };
}

describe('the Bridge Watch and passers-by (mw-e09.25)', () => {
  it('AC-1: a traveller standing at the Watch post and walking past it in daylight draws no alert change, bark or stinger in 60 s', async ({
    task,
  }) => {
    markExercised(task, 'behaviour', 'watchman');
    const s = await lane();
    expect(s.guards).toHaveLength(2);
    // Twenty seconds standing between the two guards, a few metres from each; then across to the
    // west side of the lane (clear of the patrol's loop) and on up it past the post; then waiting.
    s.run(20, frame(0, false));
    const start = { ...s.playerAt() };
    s.run(1, frame(0, false, 1));
    s.run(16, frame(0.5, false));
    expect(s.playerAt().z - start.z, 'the traveller walked up the lane').toBeGreaterThan(12);
    s.run(23, frame(0, false));
    expect(s.sim.tick).toBeGreaterThanOrEqual(60 * HZ);
    expect(s.nearest(), 'never bumped into a guard').toBeGreaterThan(1);
    // The guards are not blind: both knew who was there. They thought nothing of it.
    expect(s.noticedBy.size, 'both guards saw the traveller').toBe(2);
    expect(s.guardChanges()).toEqual([]);
    expect(s.guardBarks()).toEqual([]);
    expect(s.stingers()).toEqual([]);
    for (const guard of s.guards) {
      expect(brainOf(s.sim, guard)?.state).toBe('unaware');
      expect(brainOf(s.sim, guard)?.blackboard.awareness).toBe(0);
    }
  });

  it('AC-2: the same traveller sneaking in their sight makes a watchman Suspicious, with his stinger and a word', async () => {
    const s = await lane();
    // Standing openly first: nothing.
    s.run(5, frame(0, false));
    expect(s.guardChanges()).toEqual([]);
    // Then down into a crouch, where they stand, until the guard on the post looks their way.
    s.run(15, frame(0, true));
    expect(s.sim.get(s.game.player, CharacterController)?.crouched).toBe(true);
    const [first] = s.guardChanges();
    expect(first).toMatchObject({ from: 'unaware', to: 'suspicious', cause: 'input:awareness' });
    expect(s.stingers()[0]).toEqual({ cue: 'sfx-stealth-suspicious', entity: first?.entity });
    expect(s.guardBarks()[0]).toMatchObject({
      entity: first?.entity,
      table: 'watch',
      key: 'suspicious.saw',
    });
    // Nobody is hunted for it: the Watch looks, and that is all.
    s.run(30, frame(0, true));
    const reached = new Set(s.guardChanges().map((c) => c.to));
    expect([...reached].sort()).toEqual(['suspicious', 'unaware']);
  });

  it('AC-2: the same traveller reading a forbidden book in their sight still draws a watchman over', async () => {
    const s = await lane();
    startContraband(s.game.world, content, () => s.game.player);
    const confiscations: unknown[] = [];
    s.sim.events.on(ConfiscationAttempted, (c) => confiscations.push(c));
    s.run(3, frame(0, false));
    expect(s.guardChanges()).toEqual([]);
    s.sim.events.emit(StudyStarted, {
      tick: s.sim.tick,
      actor: s.game.player,
      book: 'book-bone-ledger',
      progress: 0,
    });
    s.run(1, frame(0, false));
    expect(confiscations.length).toBeGreaterThan(0);
    expect(s.guardChanges()[0]).toMatchObject({
      from: 'unaware',
      to: 'investigating',
      cause: 'event:contraband-witnessed',
    });
  });
});
