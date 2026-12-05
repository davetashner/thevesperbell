// mw-e42.8: the winch house, the hub of the Deepworks (docs/design/deepworks.md, ADR-0009), over real
// content. Behind the front gate: the rest lamp in the barred window beside the gate, the cage shaft
// in the west wall with its winch lever, and in the north wall the door on the haulage way, barred on
// its far face. The haulage way runs straight up the rails to the camp door at the far end of the old
// galleries; the galleries themselves are entered from the hall's two wings.
//
// Here the sightlines from the lamp are measured against the scene's colliders (AC-1; the browser run
// is e2e/winch-house.spec.ts), the door is lifted from the gallery side and the level saved and loaded
// (AC-2), the two walks from the lamp to the camp door are measured on the baked navmesh (AC-3), and
// the sleepers' walk through the gate and down the mine is walked on it (AC-5).
import { describe, expect, it } from 'vitest';
import {
  deriveNavAgent,
  loadGameContent,
  materialPresets,
  NAV_BITS,
  resolveLocomotion,
  type NavAgent,
} from '@content/index';
import { markExercised } from '@content/testing';
import { startMechanisms } from '@game/mechanisms';
import { respawnRulesFrom } from '@game/player/death-beat';
import {
  DoorComponent,
  doorStatus,
  INTERACTION_COMPONENTS,
  InMemoryColliderSink,
  installSignals,
  installStimuli,
  interacted,
  lightComponents,
  loadScene,
  NavMesh,
  NavMeshQuery,
  placeEntity,
  registerPersistence,
  registerSceneComponents,
  registerWorldProperties,
  RespawnRules,
  sceneAuthoredEntities,
  signalSystem,
  stimulusSystem,
  World,
  WorldPersistence,
  type FactSnapshot,
  type KitLookup,
  type LevelDeltas,
  type NavDoorLookup,
  type NavPathResult,
} from '@sim/index';

const content = loadGameContent();
const SCENE = 'deepworks';
const scene = content.get('scene', SCENE);
const query = new NavMeshQuery(new NavMesh(content.get('navmesh', SCENE)));
const humanoid = deriveNavAgent(resolveLocomotion(content.get('locomotion', 'humanoid'), content));
/** Someone who only walks: no climbing, as a required route must be. */
const walker: NavAgent = { ...humanoid, mask: humanoid.mask & ~NAV_BITS.climb, maxClimbGrade: 0 };

const LAMP_FACT = 'world.deepworks.lamp-lit';
const DOOR_FACT = 'world.deepworks.barred-door-open';
const DOOR = 'winch-barred-door';

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function spawnAt(id: string): Point {
  const spawn = scene.spawns.find((candidate) => candidate.id === id);
  if (spawn === undefined) throw new Error(`deepworks has no spawn ${id}`);
  const [x, y, z] = spawn.at;
  return { x, y, z };
}

const flat = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Where the player stands at the lamp (its wake marker) and the door to the goblin camp. */
const LAMP = spawnAt('winch-lamp-wake');
const CAMP_DOOR = spawnAt('camp-door');

/** The gate wall's doors stay shut in every walk here; only the barred door changes. */
const SHUT: NavDoorLookup = () => 'locked';
const UNBARRED: NavDoorLookup = (door) => (door === DOOR ? 'open' : 'locked');
/** The front gate open as well: the way in from the forecourt. */
const GATE_OPEN: NavDoorLookup = (door) => (door === 'front-gate-door' ? 'open' : 'locked');

const walk = (start: Point, goal: Point, doors: NavDoorLookup): NavPathResult =>
  query.findPath({ start, goal, agent: walker, doors });

function metres(result: NavPathResult): number {
  if (result.status !== 'found') throw new Error(`no path: ${result.status}`);
  let total = 0;
  result.points.forEach((point, index) => {
    const before = result.points[index - 1];
    if (before === undefined) return;
    total += Math.hypot(point.x - before.x, point.y - before.y, point.z - before.z);
  });
  return total;
}

/** The Deepworks loaded fresh from data, mechanisms running, with its save baseline taken. */
function visit(persistence = new WorldPersistence()) {
  const kit: KitLookup = (id) => (content.has('kit', id) ? content.get('kit', id) : undefined);
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 8 })))),
  );
  world.register(...INTERACTION_COMPONENTS, ...lightComponents);
  world.addSystem(stimulusSystem()).addSystem(signalSystem());
  registerPersistence(world);
  const colliders = new InMemoryColliderSink();
  const loaded = loadScene(world, scene, kit, colliders);
  /** The level's own geometry: walls, floors, pillars; no door leaves. */
  const level = colliders.all();
  startMechanisms(world, loaded, {
    content,
    materials: materialPresets(content.all('material')),
    colliders,
    occluders: new InMemoryColliderSink(),
  });
  const baseline = persistence.baseline(world, SCENE, sceneAuthoredEntities(world, loaded));
  const found = loaded.spawns.find((placed) => placed.spawn.id === DOOR);
  if (found === undefined) throw new Error('the winch house has no barred door');
  const door = found.entity;
  /** Someone standing at `at` tries the door, then steps away. */
  const tryDoor = (at: Point): void => {
    const actor = world.spawn();
    placeEntity(world, actor, { x: at.x, y: 0, z: at.z }, 0.3);
    world.events.emit(interacted, { actor, target: door, verb: 'open', affordance: 0 });
    world.step();
    world.destroy(actor);
  };
  const steps = (count: number): void => {
    for (let i = 0; i < count; i++) world.step();
  };
  return { world, door, level, baseline, tryDoor, steps };
}

/** Whether the straight line from `from` to `to` clears every collider of the level (slab test). */
function clear(level: ReturnType<typeof visit>['level'], from: Point, to: Point): boolean {
  const axes = ['x', 'y', 'z'] as const;
  return !level.some((shape) => {
    let enter = 0;
    let leave = 1;
    for (const axis of axes) {
      const delta = to[axis] - from[axis];
      const [low, high] = [shape.min[axis], shape.max[axis]];
      if (Math.abs(delta) < 1e-9) {
        if (from[axis] < low || from[axis] > high) return false;
        continue;
      }
      const [a, b] = [(low - from[axis]) / delta, (high - from[axis]) / delta];
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return false;
    }
    return true;
  });
}

/** Eye height of someone standing at a spot. */
const eye = (at: Point): Point => ({ x: at.x, y: at.y + 1.6, z: at.z });

describe('the winch house (mw-e42.8)', () => {
  it('AC-1: from the lamp the barred door, the cage shaft and its winch lever are each within 15 m and in line of sight', ({
    task,
  }) => {
    markExercised(task, 'scene', SCENE);
    markExercised(task, 'navmesh', SCENE);
    const { level } = visit();
    const door = spawnAt(DOOR);
    const cage = spawnAt('cage-gate');
    const lever = spawnAt('winch-lever');
    for (const [name, at] of Object.entries({ door, cage, lever })) {
      expect(flat(LAMP, at), name).toBeLessThanOrEqual(15);
      expect(flat(spawnAt('winch-lamp'), at), name).toBeLessThanOrEqual(15);
    }
    // Sightlines stop just short of each leaf, at chest height (the leaves are not level geometry).
    expect(clear(level, eye(LAMP), { x: door.x, y: 1.2, z: door.z - 0.3 })).toBe(true);
    expect(clear(level, eye(LAMP), { x: cage.x + 0.3, y: 1.2, z: cage.z })).toBe(true);
    expect(clear(level, eye(LAMP), { x: lever.x, y: 1, z: lever.z })).toBe(true);
    // The probe does see walls: the camp door is not in sight of the lamp, nor is the cage landing.
    expect(clear(level, eye(LAMP), eye(CAMP_DOOR))).toBe(false);
    expect(clear(level, eye(LAMP), eye(spawnAt('cage-landing')))).toBe(false);
    // The walk from the gate to the lamp is short and flat.
    const arrive = walk(spawnAt('front-gate'), LAMP, GATE_OPEN);
    expect(metres(arrive)).toBeLessThan(10);
  });

  it('AC-1: the lamp stands in a barred window of the gate wall, facing the forecourt and the mine road', () => {
    const { level } = visit();
    const lamp = spawnAt('winch-lamp');
    const gate = spawnAt('front-gate-door');
    // Just inside the gate wall, beside the front gate.
    expect(lamp.z - gate.z).toBeGreaterThan(0);
    expect(lamp.z - gate.z).toBeLessThan(2);
    expect(Math.abs(lamp.x - gate.x)).toBeLessThan(4);
    // Seen between the bars from the forecourt and from the end of the mine road (x 90 to 110, z 40).
    expect(clear(level, { x: lamp.x, y: 1.6, z: 70 }, lamp)).toBe(true);
    expect(clear(level, { x: lamp.x, y: 1.6, z: 42 }, lamp)).toBe(true);
    // Not through the gate wall beside the window.
    expect(clear(level, { x: lamp.x - 6, y: 1.6, z: 70 }, lamp)).toBe(false);
    // Nobody walks or climbs in by the window: with every door shut the lamp is out of reach.
    expect(walk(spawnAt('mine-gate'), LAMP, SHUT).status).toBe('unreachable');
    expect(
      query.findPath({ start: spawnAt('mine-gate'), goal: LAMP, agent: humanoid, doors: SHUT })
        .status,
    ).toBe('unreachable');
    // The lamp names its lit fact and its wake marker, a step from it.
    const spawn = scene.spawns.find((candidate) => candidate.id === 'winch-lamp');
    expect(spawn?.restPoint).toMatchObject({ fact: LAMP_FACT, wake: 'winch-lamp-wake' });
    expect(flat(LAMP, lamp)).toBeLessThan(3);
  });

  it('AC-2: the door holds from the lamp’s side, opens from the gallery side and sets its fact; after a save and reload the fact is set and the door is open', () => {
    const persistence = new WorldPersistence();
    const first = visit(persistence);
    expect(doorStatus(first.world, first.door)).toBe('barred');
    first.tryDoor({ ...spawnAt(DOOR), z: spawnAt(DOOR).z - 1.2 });
    first.steps(5);
    expect(doorStatus(first.world, first.door)).toBe('barred');
    expect(first.world.facts.get(DOOR_FACT)).toBeUndefined();

    first.tryDoor(spawnAt('barred-door-far-side'));
    expect(first.world.get(first.door, DoorComponent)?.target).toBe(1);
    expect(first.world.facts.get(DOOR_FACT)).toBe(true);
    first.steps(120);
    expect(doorStatus(first.world, first.door)).toBe('open');

    const save = JSON.parse(
      JSON.stringify({
        deltas: persistence.capture(first.world, first.baseline),
        facts: first.world.facts.snapshot(),
      }),
    ) as { deltas: LevelDeltas; facts: FactSnapshot };
    const second = visit(persistence);
    expect(doorStatus(second.world, second.door)).toBe('barred');
    second.world.facts.prepareRestore(save.facts)();
    expect(persistence.apply(second.world, second.baseline, save.deltas).skipped).toEqual([]);
    expect(second.world.facts.get(DOOR_FACT)).toBe(true);
    expect(doorStatus(second.world, second.door)).toBe('open');
    second.steps(120);
    expect(doorStatus(second.world, second.door)).toBe('open');
  });

  it('AC-3: with the barred door shut the walk from the lamp to the camp door is at least 150 m, and it is flat', () => {
    const round = walk(LAMP, CAMP_DOOR, SHUT);
    const shut = metres(round);
    expect(shut).toBeGreaterThanOrEqual(150);
    expect(round.status === 'found' && round.points.some((p) => p.link !== undefined)).toBe(false);
    // Both wings lead round: the east one is not a shorter way than the bound either.
    const east = metres(walk({ x: 150, y: 0, z: 118 }, CAMP_DOOR, SHUT));
    const toEast = metres(walk(LAMP, { x: 150, y: 0, z: 118 }, SHUT));
    expect(east + toEast).toBeGreaterThanOrEqual(150);
    console.info(`winch-house: lamp to camp door, door shut ${shut.toFixed(1)} m`);
  });

  // The bead's budget for the open door is 40 m. The grey-box cannot meet it: the gate wall, where
  // the lamp's window is, and the camp door are 110 m apart in a straight line, so the straightest
  // possible corridor is the number below. Closing the gap means moving a canon area (see the PR).
  it('AC-3 (open leg, budget of 40 m not met): with the door open the walk is the straight haulage way, about 105 m, and at least 40 m shorter than the way round', () => {
    const through = walk(LAMP, CAMP_DOOR, UNBARRED);
    const open = metres(through);
    const shut = metres(walk(LAMP, CAMP_DOOR, SHUT));
    expect(open).toBeLessThan(110);
    expect(shut - open).toBeGreaterThanOrEqual(40);
    // It cannot be shorter than the straight line, and is within 3 m of it.
    expect(open - flat(LAMP, CAMP_DOOR)).toBeLessThan(3);
    expect(through.status === 'found' && through.points.some((p) => p.link !== undefined)).toBe(
      false,
    );
    console.info(
      `winch-house: lamp to camp door, door open ${open.toFixed(1)} m (straight line ${flat(LAMP, CAMP_DOOR).toFixed(1)} m)`,
    );
  });

  it('the reversed discovery: from the supply tunnel the haulage way leads to the bar’s side of the door, and the lamp shows through the grille and the open doorway', () => {
    const { level } = visit();
    const far = spawnAt('barred-door-far-side');
    const door = spawnAt(DOOR);
    const lamp = spawnAt('winch-lamp');
    // The far-side marker is on the bar's face (north), the lamp on the other.
    expect(far.z).toBeGreaterThan(door.z);
    expect(lamp.z).toBeLessThan(door.z);
    // Someone inside the collapse walks to the bar without passing the winch house.
    const inside = { x: 44, y: 0, z: 155 };
    const way = walk(inside, far, SHUT);
    expect(way.status).toBe('found');
    expect((way.status === 'found' ? way.points : []).every((p) => p.z > door.z)).toBe(true);
    // Through the doorway (the leaf swings away to the east) and through the grille beside it.
    expect(clear(level, eye(far), lamp)).toBe(true);
    expect(clear(level, { x: 98.5, y: 1.6, z: far.z }, lamp)).toBe(true);
    // Not through the wall.
    expect(clear(level, { x: 101.5, y: 1.6, z: far.z }, lamp)).toBe(false);
    // And from the lamp the supply tunnel is reachable with no door at all (mw-e42.9 AC-4).
    expect(walk(LAMP, inside, SHUT).status).toBe('found');
  });

  it('AC-5: the sleepers’ walk is not blocked: from the mine road through the front gate, the winch house and the mine to the breach, flat all the way', () => {
    const start = spawnAt('arrive-from-briar-glen-green');
    // Beat 2's path ends at the gate (the quest's mine-gate area, tests/integration/main-quest-wiring).
    expect(walk(start, spawnAt('mine-gate'), SHUT).status).toBe('found');
    for (const doors of [GATE_OPEN, UNBARRED]) {
      expect(walk(spawnAt('mine-gate'), spawnAt('winch-house'), GATE_OPEN).status).toBe('found');
      const down = walk(spawnAt('winch-house'), spawnAt('breach'), doors);
      expect(down.status).toBe('found');
      expect(down.status === 'found' && down.points.some((p) => p.link !== undefined)).toBe(false);
    }
    // Straight through the gate the winch house is right there: under 12 m from the gate marker.
    expect(
      metres(walk(spawnAt('front-gate'), spawnAt('winch-house'), GATE_OPEN)),
    ).toBeLessThanOrEqual(12);
    // Every other way in still reaches it.
    for (const open of ['inner-bar-door', 'cage-bay-gate']) {
      const doors: NavDoorLookup = (door) => (door === open ? 'open' : 'locked');
      expect(walk(spawnAt('mine-gate'), spawnAt('winch-house'), doors).status, open).toBe('found');
    }
  });

  it('a death in the mine reloads until the lamp is lit, then wakes at the winch-house lamp', () => {
    const rules = new RespawnRules(respawnRulesFrom(content.get('respawn-rules', 'respawn-rules')));
    const { world } = visit();
    expect(rules.resolve({ region: SCENE, facts: world.facts })).toMatchObject({
      rule: 'deepworks-reload',
      mode: 'reload',
    });
    world.facts.set(LAMP_FACT, true);
    world.facts.set('rest.lamp.scene', SCENE);
    world.facts.set('rest.lamp.spawn', 'winch-lamp');
    expect(rules.resolve({ region: SCENE, facts: world.facts })).toMatchObject({
      rule: 'deepworks-lamp',
      mode: 'wake-at-lamp',
      destination: { scene: SCENE, spawn: 'winch-lamp' },
    });
    // Quiet ground: no encounter marker within 20 m of the lamp.
    for (const spawn of scene.spawns) {
      if (!(spawn.tags ?? []).includes('encounter-stub')) continue;
      const [x, , z] = spawn.at;
      expect(Math.hypot(x - LAMP.x, z - LAMP.z), spawn.id).toBeGreaterThan(20);
    }
  });
});
