// mw-e42.26: a barred door seen and heard, over real content. The mechanism room's corridor ends in
// a door barred on its north face. Its beam is on that face until the bar is lifted, and is still
// gone after the level is saved and loaded fresh; trying it from the corridor rattles it once, with
// a caption; lifting the bar is heard once, with a caption, before the door's own opening sound.
import { describe, expect, it } from 'vitest';
import type { CaptionTrigger } from '@audio/index';
import { loadGameContent, materialPresets, UI_STRINGS } from '@content/index';
import { AudioCueBridge, worldCueLookups } from '@game/cues/audio-bridge';
import { startMechanisms } from '@game/mechanisms';
import { DoorBarViews, type DoorBarLook } from '@game/mechanisms/door-bars';
import {
  doorStatus,
  INTERACTION_COMPONENTS,
  InMemoryColliderSink,
  installSignals,
  installStimuli,
  interacted,
  lightComponents,
  loadScene,
  placeEntity,
  registerPersistence,
  registerSceneComponents,
  registerWorldProperties,
  sceneAuthoredEntities,
  signalSystem,
  stimulusSystem,
  World,
  WorldPersistence,
  type EntityId,
  type FactSnapshot,
  type KitLookup,
  type LevelDeltas,
} from '@sim/index';

const content = loadGameContent();
const kit: KitLookup = (id) => (content.has('kit', id) ? content.get('kit', id) : undefined);
const SCENE = 'mechanism-room';
/** Either side of the barred door (z = 11): the corridor south of it, the nook north of it. */
const CORRIDOR = 9;
const NOOK = 12.25;

/** The mechanism room loaded fresh from data, with its beams and the mechanism cue sheet listening. */
function visit(persistence: WorldPersistence) {
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 9 })))),
  );
  world.register(...INTERACTION_COMPONENTS, ...lightComponents);
  world.addSystem(stimulusSystem()).addSystem(signalSystem());
  registerPersistence(world);
  const colliders = new InMemoryColliderSink();
  const loaded = loadScene(world, content.get('scene', SCENE), kit, colliders);
  const made = startMechanisms(world, loaded, {
    content,
    materials: materialPresets(content.all('material')),
    colliders,
    occluders: new InMemoryColliderSink(),
  });
  const baseline = persistence.baseline(world, SCENE, sceneAuthoredEntities(world, loaded));
  const found = loaded.spawns.find((s) => s.spawn.id === 'barred-door');
  if (found === undefined) throw new Error('the mechanism room has no barred door');
  const door: EntityId = found.entity;

  const beams: { look: DoorBarLook; visible: boolean }[] = [];
  const bars = new DoorBarViews(
    world,
    made.doors.map((entity) => ({ entity })),
    (_entity, look) => {
      const beam = { look, visible: false };
      beams.push(beam);
      return beam;
    },
  );
  bars.update();

  const played: string[] = [];
  const captions: CaptionTrigger[] = [];
  new AudioCueBridge({
    sheets: [content.get('cue-sheet', 'mechanisms')],
    player: { play: (cue) => (played.push(cue), null) },
    now: () => world.tick * (1000 / 60),
    lookups: worldCueLookups(world, content.all('material')),
    onCaption: (caption) => captions.push(caption),
  }).attach(world.events);

  /** A character standing `z` metres along the corridor tries the door. */
  const tryDoor = (z: number): void => {
    const actor = world.spawn();
    placeEntity(world, actor, { x: 0, y: 0, z }, 0.3);
    world.events.emit(interacted, { actor, target: door, verb: 'open', affordance: 0 });
    world.step();
    bars.update();
  };
  const steps = (n: number): void => {
    for (let i = 0; i < n; i++) world.step();
    bars.update();
  };
  return { world, baseline, door, bars, beams, played, captions, tryDoor, steps };
}

const texts = (captions: readonly CaptionTrigger[]) =>
  captions.map((caption) => UI_STRINGS[caption.stringId]);

describe('a barred door seen and heard (mw-e42.26)', () => {
  it('AC-1: the beam is on the barred face, goes when the bar is lifted and stays gone after a save and reload', () => {
    const persistence = new WorldPersistence();
    const first = visit(persistence);
    // One barred door in the room, one beam: on its north face (the nook's side, +z of the leaf).
    expect(first.bars.readout()).toEqual({ 'barred-door': 'north' });
    expect(first.beams).toHaveLength(1);
    expect(first.beams[0]?.look.centre.z).toBeGreaterThan(0);
    // Tried from the corridor it holds, and the beam stays.
    first.tryDoor(CORRIDOR);
    expect(first.bars.readout()).toEqual({ 'barred-door': 'north' });
    // Lifted from the nook: the beam is gone before the door has moved.
    first.tryDoor(NOOK);
    expect(first.beams[0]?.visible).toBe(false);
    expect(first.bars.readout()).toEqual({});
    first.steps(120);
    expect(doorStatus(first.world, first.door)).toBe('open');
    expect(first.bars.readout()).toEqual({});

    const save = JSON.parse(
      JSON.stringify({
        deltas: persistence.capture(first.world, first.baseline),
        facts: first.world.facts.snapshot(),
      }),
    ) as { deltas: LevelDeltas; facts: FactSnapshot };
    // Loaded fresh, the scene's data bars the door again until the save is applied.
    const second = visit(persistence);
    expect(second.bars.readout()).toEqual({ 'barred-door': 'north' });
    second.world.facts.prepareRestore(save.facts)();
    persistence.apply(second.world, second.baseline, save.deltas);
    second.bars.update();
    expect(second.bars.readout()).toEqual({});
    second.steps(30);
    expect(second.bars.readout()).toEqual({});
  });

  it('AC-2: tried from the wrong side, the door rattles exactly once, with its caption', () => {
    const room = visit(new WorldPersistence());
    room.tryDoor(CORRIDOR);
    room.steps(30);
    expect(room.played).toEqual(['sfx-arrow-noise-rattle']);
    expect(texts(room.captions)).toEqual(['Barred door rattling']);
    // The caption comes from the door: the middle of its closed leaf.
    expect(room.captions[0]?.position).toEqual({ x: 0, y: 1.1, z: 11 });
    expect(doorStatus(room.world, room.door)).toBe('barred');
  });

  it('AC-3: lifting the bar is heard exactly once, before the door’s own opening sound', () => {
    const room = visit(new WorldPersistence());
    room.tryDoor(NOOK);
    room.steps(120);
    expect(doorStatus(room.world, room.door)).toBe('open');
    expect(room.played).toEqual(['sfx-blunt-impact-wood', 'sfx-impact-wood']);
    expect(texts(room.captions)).toEqual(['Bar lifted', 'Door opening']);
  });

  it('AC-4: an unbarred door, used, plays no bar cue', () => {
    const room = visit(new WorldPersistence());
    room.tryDoor(NOOK);
    room.steps(120);
    room.played.length = 0;
    room.captions.length = 0;
    // It is an ordinary door now: closing and opening it is only the door's own sounds.
    room.world.events.emit(interacted, {
      actor: room.world.spawn(),
      target: room.door,
      verb: 'close',
      affordance: 0,
    });
    room.steps(120);
    room.tryDoor(CORRIDOR);
    room.steps(120);
    expect(doorStatus(room.world, room.door)).toBe('open');
    expect(room.played).not.toContain('sfx-arrow-noise-rattle');
    expect(room.played).not.toContain('sfx-blunt-impact-wood');
    expect(texts(room.captions)).toEqual(['Door closing', 'Door opening']);
  });
});
