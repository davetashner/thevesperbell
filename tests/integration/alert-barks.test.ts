// mw-e09.13: guards bark in the real game world. The Bridge Watch in the lane scene
// (briar-glen-lane) and the guards of the stealth course say lines from their bark tables as their
// alert state changes, wired the way src/main.ts wires them (createGameWorld → installCreatureAi);
// the player gets the lines in earshot as floating text (FloatingBarks), and each escalation plays
// one stealth stinger through the real AudioEngine (on a fake AudioContext) from the shipped cue
// sheets and sound manifest. Cross-layer, so it lives outside src/.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { FakeAudioContext } from '@audio/fake-context';
import { AudioEngine, gameSoundRegistry } from '@audio/index';
import { loadGameContent } from '@content/index';
import { markExercised } from '@content/testing';
import { FloatingBarks } from '@game/creatures/index';
import { attachGameAudio } from '@game/cues/index';
import {
  actionButton,
  actionFrame,
  actionVector,
  AlertStateChanged,
  BarkSpoken,
  brainOf,
  CreatureComponent,
  DamageModel,
  emitNoise,
  PlacementComponent,
  placementOf,
  type AlertStateChange,
  type Bark,
  type EntityId,
  type World,
} from '@sim/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const HZ = 60;
const content = loadGameContent();
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The traveller holds crouch and stands where they are: sneaking, which the Watch looks twice at. */
const SNEAK = actionFrame({
  move: actionVector(0, 0),
  look: actionVector(0, 0),
  buttons: (action) => actionButton(false, action === 'crouch', false),
});

const textsOf = (table: string, key: string): string[] =>
  (content.get('bark-table', table).lines[key] ?? []).map((line) => line.text);

interface SceneOptions {
  readonly scene: string;
  readonly phase?: 'day' | 'night';
  readonly seed?: number;
}

/** A real scene with its creatures, the player where the scene starts them, and barks recorded. */
function start({ scene, phase, seed = 1 }: SceneOptions) {
  const game = createGameWorld<unknown>(RAPIER, {
    seed,
    hz: HZ,
    scene,
    ...(phase !== undefined && { phase }),
  });
  const sim = game.world as unknown as World<never>;
  const barks: Bark[] = [];
  sim.events.on(BarkSpoken, (bark) => barks.push(bark));
  const changes: AlertStateChange[] = [];
  sim.events.on(AlertStateChanged, (change) => changes.push(change));
  const floating = new FloatingBarks({
    world: sim,
    player: () => game.player,
    now: () => (sim.tick * 1000) / HZ,
  });
  const creaturesOf = (prefix: string): EntityId[] =>
    game.sceneCreatures.entities.filter((e) =>
      sim.get(e, CreatureComponent)?.origin.creature.startsWith(prefix),
    );
  const where = (entity: EntityId) => {
    const p = sim.get(entity, PlacementComponent);
    if (p === undefined) throw new Error('not placed');
    return p;
  };
  // The Watch lets a traveller who goes openly be (mw-e09.25); `sneak` has the traveller crouch.
  const run = (seconds: number, each?: () => void, sneak = false) => {
    for (let t = 0; t < seconds * HZ; t++) {
      game.world.step(sneak ? [SNEAK] : []);
      each?.();
    }
  };
  const sneak = (seconds: number, each?: () => void) => {
    run(seconds, each, true);
  };
  /** The lines on screen now, through an identity projection onto an 800 × 600 HUD. */
  const shown = () =>
    floating.frame((sim.tick * 1000) / HZ, () => ({ x: 0, y: 0, z: 0 }), 800, 600);
  return { game, sim, barks, changes, floating, creaturesOf, where, run, sneak, shown };
}

/** The game's audio on `sim`: every shipped cue sheet, the shipped manifest, a real engine. */
async function withAudio(sim: World<never>) {
  const ctx = new FakeAudioContext();
  const registry = gameSoundRegistry();
  const engine = new AudioEngine({
    registry,
    createContext: () => ctx,
    fetchBytes: () => Promise.resolve(new ArrayBuffer(1)),
    resolveUrl: (id, ext) => `/a/${id}.${ext}`,
    format: 'ogg',
    now: () => (sim.tick * 1000) / HZ,
    warn: () => undefined,
    entityPosition: (entity) => placementOf(sim, entity),
  });
  const played: { cue: string; entity: EntityId | undefined; tick: number }[] = [];
  const captions: string[] = [];
  attachGameAudio({
    world: sim,
    engine,
    registry,
    sheets: content.all('cue-sheet'),
    materials: content.all('material'),
    creatures: content.all('creature'),
    now: () => (sim.tick * 1000) / HZ,
    onPlay: (cue, options) => played.push({ cue, entity: options.entity, tick: sim.tick }),
    onCaption: (caption) => captions.push(caption.stringId),
    positionOf: (entity) => placementOf(sim, entity),
  });
  await engine.unlock();
  const stingers = () => played.filter((p) => p.cue.startsWith('sfx-stealth-'));
  return { ctx, engine, played, captions, stingers };
}

/** Seconds of sneaking at the lane's bridge end by which the night guard has noticed. */
const NOTICE_S = 3;

describe('guards bark in the running game (mw-e09.13)', () => {
  it('AC-1: a Bridge Watch guard who notices a traveller sneaking says a line from his table, shown over his head', ({
    task,
  }) => {
    markExercised(task, 'bark-table', 'watch');
    const s = start({ scene: 'briar-glen-lane', phase: 'night' });
    const [guard] = s.creaturesOf('npc-watchman');
    if (guard === undefined) throw new Error('no guard in the lane');
    // The traveller starts at the town end of the bridge, a few metres from the guard at his post.
    // Standing there openly is nothing to him (mw-e09.25); crouching in his sight is.
    s.run(1);
    expect(s.changes).toEqual([]);
    expect(s.barks).toEqual([]);
    s.sneak(NOTICE_S);
    expect(s.changes[0]).toMatchObject({ entity: guard, from: 'unaware', to: 'suspicious' });
    expect(s.barks).toHaveLength(1);
    const [bark] = s.barks;
    expect(bark).toMatchObject({
      entity: guard,
      table: 'watch',
      key: 'suspicious.saw',
      cause: 'saw',
    });
    expect(textsOf('watch', 'suspicious.saw')).toContain(bark?.text);
    // The player is in earshot: the line floats over the guard.
    expect(s.shown()).toEqual([expect.objectContaining({ speaker: guard, text: bark?.text })]);
    expect(s.floating.readout().heard).toBe(1);
    // It runs out after a few seconds.
    s.run(6);
    expect(s.shown()).toEqual([]);
  });

  it('AC-1: the same seed gives the same lines, in the lane and on the stealth course', ({
    task,
  }) => {
    markExercised(task, 'bark-table', 'course-guard');
    const lane = () => {
      const s = start({ scene: 'briar-glen-lane', phase: 'day', seed: 5 });
      s.sneak(60);
      return s.barks;
    };
    const first = lane();
    expect(first.length).toBeGreaterThan(2);
    expect(lane()).toEqual(first);
    // The course: a pot smashes near a guard, he comes to look, gives up and says so.
    const course = () => {
      const s = start({ scene: 'stealth-course', seed: 5 });
      const [guard] = s.creaturesOf('course-guard');
      if (guard === undefined) throw new Error('no guard on the course');
      s.run(1);
      const at = s.where(guard);
      emitNoise(s.sim, {
        position: { x: at.x + 3, y: at.y, z: at.z },
        loudness: 90,
        kind: 'break',
      });
      s.run(30);
      return { barks: s.barks, guard };
    };
    const run = course();
    const mine = run.barks.filter((b) => b.entity === run.guard);
    expect(mine[0]).toMatchObject({
      table: 'course-guard',
      key: 'suspicious.heard',
      cause: 'heard',
    });
    expect(textsOf('course-guard', 'suspicious.heard')).toContain(mine[0]?.text);
    // Standing down has its own line ("Must be rats." and its kin).
    expect(mine.some((b) => b.to === 'unaware')).toBe(true);
    expect(course().barks).toEqual(run.barks);
  });

  it('AC-2: a guard does not talk over himself: his barks are at least his table’s cooldown apart', () => {
    const s = start({ scene: 'briar-glen-lane', phase: 'day' });
    s.sneak(90);
    const cooldown = content.get('bark-table', 'watch').cooldownS * HZ;
    const bySpeaker = new Map<EntityId, number[]>();
    for (const bark of s.barks) {
      bySpeaker.set(bark.entity, [...(bySpeaker.get(bark.entity) ?? []), bark.tick]);
    }
    expect(bySpeaker.size).toBeGreaterThan(0);
    for (const ticks of bySpeaker.values()) {
      expect(ticks.length).toBeGreaterThan(1);
      for (let i = 1; i < ticks.length; i++) {
        expect((ticks[i] ?? 0) - (ticks[i - 1] ?? 0)).toBeGreaterThanOrEqual(cooldown);
      }
    }
    // They changed state more often than they spoke: the cooldown swallowed some.
    const noticed = s.changes.filter((c) => c.to === 'suspicious').length;
    expect(noticed).toBeGreaterThan(s.barks.length);
  });

  it('AC-3: a guard barking out of earshot is not shown to the player', () => {
    const s = start({ scene: 'stealth-course' });
    const guards = s.creaturesOf('course-guard');
    const [guard] = guards;
    if (guard === undefined) throw new Error('no guard on the course');
    s.run(1);
    const at = s.where(guard);
    const player = s.where(s.game.player);
    const range = content.get('bark-table', 'course-guard').hearingRangeM;
    expect(Math.hypot(at.x - player.x, at.z - player.z)).toBeGreaterThan(range);
    emitNoise(s.sim, { position: { x: at.x + 3, y: at.y, z: at.z }, loudness: 90, kind: 'break' });
    s.run(2);
    // He barked, for nobody: the player is at the start of the course, far out of range.
    expect(s.barks.filter((b) => b.entity === guard)).toHaveLength(1);
    expect(s.floating.readout()).toEqual({ heard: 0, showing: [] });
    expect(s.shown()).toEqual([]);
  });

  it('AC-4: an escalation to Alerted plays exactly one stinger through the audio engine', async ({
    task,
  }) => {
    markExercised(task, 'cue-sheet', 'stealth');
    const s = start({ scene: 'briar-glen-lane', phase: 'night' });
    const [guard] = s.creaturesOf('npc-watchman');
    if (guard === undefined) throw new Error('no guard in the lane');
    const audio = await withAudio(s.sim);
    // He notices the traveller sneaking at his post: one Suspicious stinger, where he stands.
    s.sneak(NOTICE_S);
    expect(audio.stingers().map((p) => [p.cue, p.entity])).toEqual([
      ['sfx-stealth-suspicious', guard],
    ]);
    // An arrow out of the dark: Alerted.
    const before = audio.played.length;
    new DamageModel().apply(s.sim, guard, {
      amounts: { pierce: 5 },
      instigator: s.sim.spawn(),
      direction: { x: 0, y: 0, z: 1 },
    });
    s.run(0.5);
    expect(brainOf(s.sim, guard)?.state).toBe('alerted');
    const escalation = s.changes.filter((c) => c.to === 'alerted');
    expect(escalation).toHaveLength(1);
    const since = audio.played.slice(before).filter((p) => p.cue.startsWith('sfx-stealth-'));
    // Exactly one stinger for his escalation. His shout (mw-e11.12) makes neighbours who hear it
    // Suspicious, and each of those escalations plays its own single stinger where they stand.
    expect(since.filter((p) => p.entity === guard).map((p) => p.cue)).toEqual([
      'sfx-stealth-alerted',
    ]);
    expect(since.filter((p) => p.cue === 'sfx-stealth-alerted')).toHaveLength(1);
    const others = since.filter((p) => p.entity !== guard);
    expect(others.every((p) => p.cue === 'sfx-stealth-suspicious')).toBe(true);
    expect(new Set(others.map((p) => p.entity)).size).toBe(others.length);
    // The engine has the cue and started a voice for it.
    await settle();
    audio.engine.update();
    expect(gameSoundRegistry().get('sfx-stealth-alerted')).toBeDefined();
    expect(audio.ctx.sources.length).toBeGreaterThan(0);
    expect(audio.captions).toContain('caption.stealth-alerted');
    // Struck moments after his remark to the traveller, he still says so: Alerted is urgent.
    expect(s.barks.at(-1)).toMatchObject({ entity: guard, key: 'alerted.struck', cause: 'struck' });
    // He hunts, loses the trail (one "lost" stinger) and stands down without another Alerted one.
    s.run(60);
    expect(s.changes.map((c) => c.to)).toContain('searching');
    expect(brainOf(s.sim, guard)?.state).not.toBe('alerted');
    const after = audio
      .stingers()
      .filter((p) => p.entity === guard)
      .map((p) => p.cue);
    expect(after.filter((cue) => cue === 'sfx-stealth-alerted')).toHaveLength(1);
    expect(after.filter((cue) => cue === 'sfx-stealth-lost')).toHaveLength(1);
    expect(after).not.toContain('sfx-stealth-combat');
  });
});
