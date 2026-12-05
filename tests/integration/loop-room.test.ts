// mw-e42.7: the loop room over real content. A rest lamp, a door beside it barred from its far side,
// and a long way round to that far side: the Deepworks loop (docs/design/deepworks.md) in one small
// grey-box scene. Here the layout is measured on its baked navmesh (AC-3: the open door cuts the walk
// from the lamp to the corridor's end to a quarter or less), the door is tried from both sides in the
// sim, and the scene's respawn rules are resolved. The browser run is e2e/loop-room.spec.ts, the wake
// through the game's hand-off src/game/transit/transit.integration.test.ts, and the whole loop walked
// by hand scripts/play/examples/loop-room.json.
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
  CreatureNavComponent,
  NavMesh,
  NavMeshQuery,
  navmeshNavigation,
  PlacementComponent,
  placeEntity,
  registerSceneComponents,
  registerWorldProperties,
  RespawnRules,
  signalSystem,
  stimulusSystem,
  World,
  worldNavDoors,
  type KitLookup,
  type NavDoorLookup,
  type NavPathResult,
} from '@sim/index';

const content = loadGameContent();
const SCENE = 'loop-room';
const scene = content.get('scene', SCENE);
const mesh = new NavMesh(content.get('navmesh', SCENE));
const query = new NavMeshQuery(mesh);
const humanoid = deriveNavAgent(resolveLocomotion(content.get('locomotion', 'humanoid'), content));
/** Someone who only walks: no climbing, as the knight's required route must be. */
const walker: NavAgent = { ...humanoid, mask: humanoid.mask & ~NAV_BITS.climb, maxClimbGrade: 0 };
const runSpeed = content.get('controller', 'player').speeds.run;

const LAMP_FACT = 'world.loop-room.lamp-lit';
const DOOR_FACT = 'world.loop-room.door-open';

function spawnAt(id: string): { x: number; y: number; z: number } {
  const spawn = scene.spawns.find((candidate) => candidate.id === id);
  if (spawn === undefined) throw new Error(`loop-room has no spawn ${id}`);
  const [x, y, z] = spawn.at;
  return { x, y, z };
}

/** Where the player stands at the lamp (its wake marker), and the end of the corridor behind the door. */
const LAMP = spawnAt('loop-lamp-wake');
const END = spawnAt('corridor-end');

const OPEN: NavDoorLookup = () => 'open';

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

const walk = (
  start: { x: number; y: number; z: number },
  goal: { x: number; y: number; z: number },
  doors: NavDoorLookup,
): NavPathResult => query.findPath({ start, goal, agent: walker, doors });

/** The loop room loaded fresh from data, mechanisms running. */
function visit() {
  const kit: KitLookup = (id) => (content.has('kit', id) ? content.get('kit', id) : undefined);
  const world = installSignals(
    installStimuli(registerWorldProperties(registerSceneComponents(new World<never>({ seed: 7 })))),
  );
  world.register(...INTERACTION_COMPONENTS, ...lightComponents);
  world.addSystem(stimulusSystem()).addSystem(signalSystem());
  const colliders = new InMemoryColliderSink();
  const loaded = loadScene(world, scene, kit, colliders);
  startMechanisms(world, loaded, {
    content,
    materials: materialPresets(content.all('material')),
    colliders,
    occluders: new InMemoryColliderSink(),
  });
  const found = loaded.spawns.find((placed) => placed.spawn.id === 'loop-door');
  if (found === undefined) throw new Error('loop-room has no door');
  const door = found.entity;
  /** Someone standing at `at` tries the door, then steps away (the leaf swings to the lamp's side). */
  const tryDoor = (at: { x: number; z: number }): void => {
    const actor = world.spawn();
    placeEntity(world, actor, { x: at.x, y: 0, z: at.z }, 0.3);
    world.events.emit(interacted, { actor, target: door, verb: 'open', affordance: 0 });
    world.step();
    world.destroy(actor);
  };
  const steps = (count: number): void => {
    for (let i = 0; i < count; i++) world.step();
  };
  return {
    world,
    door,
    tryDoor,
    steps,
    doors: worldNavDoors(world, new Map([['loop-door', door]])),
  };
}

// The door as it stands in a fresh visit, barred: navigation reads a barred door as locked
// (src/sim/nav/doors.ts, mw-e42.31), so the walks below are measured against the live door.
const SHUT: NavDoorLookup = visit().doors;

describe('the loop room (mw-e42.7)', () => {
  it('AC-3: with the door open the walk from the lamp to the corridor’s end is at most a quarter of the way round', ({
    task,
  }) => {
    markExercised(task, 'scene', SCENE);
    markExercised(task, 'navmesh', SCENE);
    markExercised(task, 'fact', SCENE);
    expect(mesh.doors).toEqual(['loop-door']);
    expect(SHUT('loop-door')).toBe('locked');
    const round = walk(LAMP, END, SHUT);
    const through = walk(LAMP, END, OPEN);
    const shut = metres(round);
    const open = metres(through);
    expect(open).toBeLessThanOrEqual(shut / 4);
    // The bead's note: 30 to 45 s of walking round at the knight's run speed, under 8 s through.
    expect(shut / runSpeed).toBeGreaterThanOrEqual(30);
    expect(shut / runSpeed).toBeLessThanOrEqual(45);
    expect(open / runSpeed).toBeLessThan(8);
    // The way round is flat: no jump, drop or climb on it, so no class is stuck on it.
    for (const path of [round, through]) {
      expect(path.status === 'found' && path.points.some((p) => p.link !== undefined)).toBe(false);
    }
    // It bends out of sight of the lamp and comes back: its farthest point is far from the lamp.
    const farthest = Math.max(
      ...(round.status === 'found' ? round.points : []).map((p) =>
        Math.hypot(p.x - LAMP.x, p.z - LAMP.z),
      ),
    );
    expect(farthest).toBeGreaterThan(50);
    console.info(
      `loop-room: round ${shut.toFixed(1)} m (${(shut / runSpeed).toFixed(1)} s), through ${open.toFixed(1)} m (${(open / runSpeed).toFixed(1)} s), ratio ${(open / shut).toFixed(3)}`,
    );
  });

  it('AC-2: the far side of the door is within 10 m of the lamp, and the lamp shows through the grille beside it', () => {
    const far = spawnAt('door-far-side');
    const lamp = spawnAt('loop-lamp');
    const door = spawnAt('loop-door');
    expect(Math.hypot(far.x - lamp.x, far.z - lamp.z)).toBeLessThan(10);
    // The far-side marker is on the bar's face (north), the lamp on the other.
    expect(far.z).toBeGreaterThan(door.z);
    expect(lamp.z).toBeLessThan(door.z);
    // The grille: thin bars in the door's wall, within 4 m of the door and in line with the lamp.
    const bars = scene.placements.filter(
      (piece) => piece.piece.id === 'pillar' && piece.at[2] === door.z && piece.scale[0] < 0.5,
    );
    expect(bars.length).toBeGreaterThanOrEqual(3);
    for (const bar of bars) {
      expect(Math.abs(bar.at[0] - door.x)).toBeLessThan(4);
      expect(Math.abs(bar.at[0] - lamp.x)).toBeLessThan(1);
    }
    // Nobody walks through it: the way round is the only way while the door is shut.
    expect(metres(walk(LAMP, END, SHUT))).toBeGreaterThan(100);
  });

  it('AC-1, AC-2: the door holds from the lamp’s side and opens from the far side, setting its fact; the navmesh then takes the short way', () => {
    const room = visit();
    const { world, door } = room;
    expect(doorStatus(world, door)).toBe('barred');
    room.tryDoor({ x: 0, z: spawnAt('loop-door').z - 1.2 });
    room.steps(5);
    expect(doorStatus(world, door)).toBe('barred');
    expect(world.facts.get(DOOR_FACT)).toBeUndefined();

    room.tryDoor(spawnAt('door-far-side'));
    expect(world.get(door, DoorComponent)?.target).toBe(1);
    expect(world.facts.get(DOOR_FACT)).toBe(true);
    room.steps(120);
    expect(doorStatus(world, door)).toBe('open');
    expect(metres(walk(LAMP, END, room.doors))).toBeLessThan(10);
  });

  it('there is a second way past the gallery: the side working joins both of its ends and costs little more', () => {
    const south = { x: 25, y: 0, z: 27 };
    const north = { x: 25, y: 0, z: 49 };
    const working = { x: 35, y: 0, z: 38 };
    const aisle = metres(walk(south, north, SHUT));
    const side = metres(walk(south, working, SHUT)) + metres(walk(working, north, SHUT));
    expect(side).toBeGreaterThan(aisle);
    expect(side - aisle).toBeLessThan(20);
    // The Forgotten's post is in the aisle, on the straight way through.
    const forgotten = scene.spawns.find((spawn) => spawn.creature !== undefined);
    expect(forgotten?.creature?.id).toBe('forgotten-miner');
    const post = spawnAt('gallery-forgotten');
    expect(Math.abs(post.x - south.x)).toBeLessThan(2);
    // Its leash keeps it out of the lamp room and the passage behind the door.
    const reach = forgotten?.leash?.radius ?? Infinity;
    expect(Math.hypot(post.x - LAMP.x, post.z - LAMP.z) - reach).toBeGreaterThan(20);
    expect(Math.hypot(post.x - END.x, post.z - END.z) - reach).toBeGreaterThan(20);
  });

  it('the cut kills: its floor is a lethal fall below the crossing, and nothing walks down to it', () => {
    const { fall } = content.get('environment-damage', 'default');
    const floors = scene.placements.filter((piece) => piece.piece.id === 'floor');
    const bottom = floors.find((piece) => piece.at[1] < 0);
    if (bottom === undefined) throw new Error('the cut has no floor');
    expect(-bottom.at[1]).toBeGreaterThanOrEqual(fall.lethalHeight);
    // The crossing is on the way round, over the cut.
    const round = walk(LAMP, END, SHUT);
    const [x, , z] = bottom.at;
    const [halfX, , halfZ] = bottom.scale;
    const over = (round.status === 'found' ? round.points : []).filter(
      (p) => Math.abs(p.x - x) < halfX && Math.abs(p.z - z) < halfZ,
    );
    expect(over.length).toBeGreaterThan(0);
    const down = { x, y: bottom.at[1], z: z + 1 };
    expect(mesh.locate(down, 0.45, 0.45)).toBeGreaterThanOrEqual(0);
    expect(walk(LAMP, down, OPEN).status).toBe('unreachable');
    // Not even the Forgotten, who step off 6 m drops, follow a fall into it.
    const forgotten = deriveNavAgent(
      resolveLocomotion(content.get('locomotion', 'forgotten'), content),
    );
    expect(query.findPath({ start: LAMP, goal: down, agent: forgotten, doors: OPEN }).status).toBe(
      'unreachable',
    );
  });

  it('AC-4: a death in the scene reloads until the lamp is lit, then wakes at the lamp', () => {
    const rules = new RespawnRules(respawnRulesFrom(content.get('respawn-rules', 'respawn-rules')));
    const { world } = visit();
    expect(rules.resolve({ region: SCENE, facts: world.facts })).toMatchObject({
      rule: 'loop-room-reload',
      mode: 'reload',
    });
    world.facts.set(LAMP_FACT, true);
    world.facts.set('rest.lamp.scene', SCENE);
    world.facts.set('rest.lamp.spawn', 'loop-lamp');
    expect(rules.resolve({ region: SCENE, facts: world.facts })).toMatchObject({
      rule: 'loop-room-lamp',
      mode: 'wake-at-lamp',
      destination: { scene: SCENE, spawn: 'loop-lamp' },
    });
    // The lamp names its lit fact and its wake marker, a step from it and facing the door.
    const lamp = scene.spawns.find((spawn) => spawn.id === 'loop-lamp');
    expect(lamp?.restPoint).toMatchObject({ fact: LAMP_FACT, wake: 'loop-lamp-wake' });
    const at = spawnAt('loop-lamp');
    expect(Math.hypot(LAMP.x - at.x, LAMP.z - at.z)).toBeLessThan(3);
  });
});

describe('a pursuer at the barred door (mw-e42.31)', () => {
  it('AC-3: a Forgotten chasing the player to the door from the lamp’s side does not stand pushing at it for more than 2 s', () => {
    const room = visit();
    const { world, door } = room;
    if (!world.isRegistered(CreatureNavComponent)) world.register(CreatureNavComponent);
    const forgotten = resolveLocomotion(content.get('locomotion', 'forgotten'), content);
    const agent = deriveNavAgent(forgotten);
    expect(agent.mask & NAV_BITS['open-doors']).toBe(NAV_BITS['open-doors']); // it opens doors
    const nav = navmeshNavigation({ mesh, doors: room.doors });
    // Just south of the door, on the lamp's side; the player stands in the passage behind it.
    const doorAt = spawnAt('loop-door');
    const pursuer = world.spawn();
    placeEntity(world, pursuer, { x: doorAt.x, y: 0, z: doorAt.z - 1.5 }, 0.35);
    world.add(pursuer, CreatureNavComponent, agent);
    const player = spawnAt('door-far-side');
    const speed = forgotten.modes.walk?.speeds.run ?? 2.6;
    const hz = world.clock.hz;
    let pushing = 0;
    let longest = 0;
    for (let tick = 0; tick < 10 * hz; tick++) {
      nav.approach(world, pursuer, { goal: player, within: 1, speed, dt: 1 / hz });
      // The leaf is solid: nothing walks through the shut door (this test has no character physics).
      const at = world.get(pursuer, PlacementComponent);
      if (at === undefined) throw new Error('the pursuer has no placement');
      const inDoorway = Math.abs(at.x - doorAt.x) < 0.6;
      if (inDoorway && at.z > doorAt.z - at.radius - 0.05) {
        placeEntity(
          world,
          pursuer,
          { x: at.x, y: at.y, z: doorAt.z - at.radius - 0.05 },
          at.radius,
        );
      }
      world.step();
      const now = world.get(pursuer, PlacementComponent);
      const against = now !== undefined && inDoorway && doorAt.z - now.z < 0.6;
      pushing = against ? pushing + 1 : 0;
      longest = Math.max(longest, pushing);
    }
    expect(doorStatus(world, door)).toBe('barred');
    expect(longest / hz).toBeLessThanOrEqual(2);
    // It went the long way instead: away from the door, out of the lamp room.
    const end = world.get(pursuer, PlacementComponent);
    expect(end === undefined ? 0 : Math.hypot(end.x - doorAt.x, end.z - doorAt.z)).toBeGreaterThan(
      5,
    );
  });
});
