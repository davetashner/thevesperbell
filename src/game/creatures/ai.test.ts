import { describe, expect, it } from 'vitest';
import { loadGameContent } from '@content/index';
import {
  ClimbRopeComponent,
  entitySource,
  aiPorts,
  FakeSightWorld,
  MINUTE_FACT,
  giveBrain,
  giveCombatant,
  BrainComponent,
  buildFactionTable,
  compileBehaviours,
  CreatureComponent,
  factionSpecFromDef,
  installFactions,
  joinFaction,
  HealthComponent,
  PLAYER_FACTION,
  soundSource,
  DamageApplied,
  DamageModel,
  NavRouteComponent,
  placeEntity,
  placeRope,
  registerCreatureComponents,
  registerWorldProperties,
  retrieveRope,
  ROPE_ANCHOR_TAG,
  sceneRopeAnchors,
  straightLineNavigation,
  World,
  type EntityId,
  type Percept,
  type PerceptSource,
} from '@sim/index';
import {
  AiWatch,
  formatPerceptionStats,
  factionTarget,
  factionTargets,
  heedsUnlessOpenFriend,
  installCreatureAi,
  OPEN_FRIEND_ALARM_KEY,
  playerOnly,
  playerTarget,
  sourcePresent,
  sceneDoors,
  sceneNavMesh,
  SceneNavigation,
  watchCreatureAi,
  type CreatureAi,
} from './ai';
import { spareFriends } from './index';

const content = loadGameContent();

function aiWorld(player?: EntityId): { world: World<never>; ai: CreatureAi } {
  const world = registerCreatureComponents(new World<never>({ seed: 1, hz: 60 }));
  const ai = installCreatureAi(world, new Map(), {
    content,
    player,
    light: { levelAt: () => 1 },
    sight: new FakeSightWorld(),
    navigation: straightLineNavigation,
  });
  return { world, ai };
}

describe('creature AI glue (mw-e11.21, mw-e11.23)', () => {
  it('installs perception and every behaviour in content; without a player, perception targets every character', () => {
    const { world, ai } = aiWorld();
    expect(ai.behaviours.has('forgotten')).toBe(true);
    expect(ai.perception.unitsPerTick).toBeGreaterThan(0);
    world.step();
    expect(ai.perception.lastUnits).toBe(0);
  });

  it('mw-8551: the AI reads the hour of the day from the game clock, none without one', () => {
    const { world } = aiWorld();
    const port = aiPorts(world).hourOfDay;
    expect(port?.(world)).toBeUndefined();
    world.facts.declare(MINUTE_FACT, { type: 'int', default: 13 * 60 + 30 });
    expect(port?.(world)).toBe(13.5);
    world.facts.set(MINUTE_FACT, 22 * 60);
    expect(port?.(world)).toBe(22);
  });

  it('mw-e11.27 AC-1: a creature hit by an attacker it cannot see is alerted in a world the game installs', () => {
    const { world } = aiWorld();
    const guard = world.spawn();
    placeEntity(world, guard, { x: 0, y: 0, z: 0 });
    giveBrain(world, guard, { behaviour: 'forgotten' });
    giveCombatant(world, guard, { health: 50 });
    new DamageModel().apply(world, guard, { amounts: { pierce: 1 }, instigator: world.spawn() });
    world.step();
    expect(world.get(guard, BrainComponent)?.events).toContain('damaged-by-unseen');
    // A torch (no instigator) does not alert.
    const other = world.spawn();
    giveBrain(world, other, { behaviour: 'forgotten' });
    giveCombatant(world, other, { health: 50 });
    new DamageModel().apply(world, other, { amounts: { fire: 1 }, instigator: null });
    world.step();
    expect(world.get(other, BrainComponent)?.events).not.toContain('damaged-by-unseen');
  });

  it('mw-e11.27 AC-2: the alert triggers are installed once per world, and a rebuilt world gets its own', () => {
    const listeners = (world: World<never>) => {
      let n = 0;
      const on = world.events.on.bind(world.events);
      world.events.on = (type: unknown, fn: never) => {
        if (type === DamageApplied) n++;
        return on(type as never, fn);
      };
      return () => n;
    };
    for (let rebuild = 0; rebuild < 2; rebuild++) {
      const world = registerCreatureComponents(new World<never>({ seed: 1, hz: 60 }));
      const count = listeners(world);
      installCreatureAi(world, new Map(), {
        content,
        player: undefined,
        light: { levelAt: () => 1 },
        sight: new FakeSightWorld(),
        navigation: straightLineNavigation,
      });
      expect(count()).toBe(1);
    }
  });

  it('mw-e11.28: without factions, perception targets the player alone', () => {
    expect(playerOnly(7)()).toEqual([7]);
    // The game's AI installs it when a player is given and no factions are.
    expect(aiWorld(7).ai.behaviours.size).toBeGreaterThan(0);
  });

  it('awareness resolves only the player’s source to a target', () => {
    expect(playerTarget(7)(entitySource(7))).toBe(7);
    expect(playerTarget(7)(entitySource(8))).toBeUndefined();
    expect(playerTarget(undefined)(entitySource(7))).toBeUndefined();
  });

  it('finds the navmesh baked for a scene and the door spawns of a loaded scene', () => {
    expect(sceneNavMesh(content, 'testbed')?.doors).toEqual(['closet-door']);
    expect(sceneNavMesh(content, 'mechanism-room')).toBeUndefined();
    const door = { id: 'gate', door: { profile: 'wooden-door' } };
    const loaded = {
      spawns: [
        { entity: 3, spawn: door },
        { entity: 4, spawn: { id: 'start' } },
      ],
    } as unknown as Parameters<typeof sceneDoors>[0];
    expect([...sceneDoors(loaded)]).toEqual([['gate', 3]]);
  });

  it('watches thinking creatures: off-mesh agent-ticks, perception’s peak, and a readout for the e2e', () => {
    const { world, ai } = aiWorld();
    const navigation = new SceneNavigation();
    expect(watchCreatureAi(world, undefined, navigation)).toBeUndefined();
    const watch = watchCreatureAi(world, ai, navigation);
    expect(watch).toBeInstanceOf(AiWatch);
    if (watch === undefined) return;
    const miner = world.spawn();
    placeEntity(world, miner, { x: 100, y: 0, z: 100 }, 0.4);
    giveBrain(world, miner, { behaviour: 'forgotten' });
    // No navmesh: nothing is off it.
    watch.step();
    expect(watch.readout()).toMatchObject({
      navmesh: false,
      offMesh: 0,
      agents: [{ entity: miner, state: 'unaware', at: [100, 0, 100], onMesh: true }],
    });
    // On the testbed's navmesh, 100 m out is off it, once per step.
    const mesh = sceneNavMesh(content, 'testbed');
    if (mesh === undefined) throw new Error('the testbed has a navmesh');
    Object.defineProperty(navigation, 'mesh', { get: () => mesh });
    watch.step();
    watch.step();
    const readout = watch.readout();
    expect(readout).toMatchObject({ navmesh: true, offMesh: 2, agents: [{ onMesh: false }] });
    expect(formatPerceptionStats(readout)).toBe(
      `perception 0/${String(ai.perception.unitsPerTick)} units (peak 0) · 1 thinking`,
    );
  });

  it('travels in straight lines without a navmesh, and by navmesh paths with one', () => {
    const world = registerCreatureComponents(new World<never>({ seed: 1, hz: 60 }));
    const navigation = new SceneNavigation();
    const walker = world.spawn();
    placeEntity(world, walker, { x: 0, y: 0, z: -1 }, 0.4);
    expect(navigation.distance(world, walker, { x: 3, y: 0, z: 3 })).toBe(5);
    const step = { goal: { x: 3, y: 0, z: 3 }, within: 0.1, speed: 1, dt: 1 };
    expect(navigation.travel(world, walker, step)).toBe('running');
    // Rooted, a straight-line approach cannot get closer: out of reach (mw-e11.13).
    expect(navigation.approach(world, walker, { ...step, speed: 0 })).toBe('unreachable');
    const testbed = { id: 'testbed', spawns: [] } as unknown as Parameters<
      SceneNavigation['load']
    >[2];
    navigation.load(world, sceneNavMesh(content, 'testbed'), testbed);
    expect(navigation.navmesh).toBeDefined();
    // Room to arena: round the doorways, longer than the straight line.
    const arena = { x: 0, y: 0, z: 24 };
    expect(navigation.distance(world, walker, arena)).toBeGreaterThan(24);
    expect(navigation.travel(world, walker, { ...step, goal: arena })).toBe('running');
    expect(navigation.approach(world, walker, { ...step, goal: arena })).toBe('running');
  });

  it('follows the ropes that hang: a tied rope adds climb links to the mesh, untying takes them away (mw-e10.9)', () => {
    const world = registerWorldProperties(
      registerCreatureComponents(new World<never>({ seed: 1, hz: 60 })),
    );
    world.register(ClimbRopeComponent);
    const navigation = new SceneNavigation();
    // Without a navmesh there is nothing to sync.
    navigation.syncRopes(world);
    expect(navigation.mesh).toBeUndefined();
    const hook = world.spawn();
    const testbed = {
      id: 'testbed',
      spawns: [
        {
          entity: hook,
          spawn: { id: 'hook', position: { x: -2.2, y: 3, z: 4.5 }, tags: [ROPE_ANCHOR_TAG] },
        },
      ],
    } as unknown as Parameters<SceneNavigation['load']>[2];
    sceneRopeAnchors(world, testbed);
    navigation.load(world, sceneNavMesh(content, 'testbed'), testbed);
    const base = navigation.mesh;
    if (base === undefined) throw new Error('the testbed has a navmesh');
    const walker = world.spawn();
    placeEntity(world, walker, { x: 0, y: 0, z: -1 }, 0.4);
    navigation.travel(world, walker, {
      goal: { x: 0, y: 0, z: 10 },
      within: 0.1,
      speed: 1,
      dt: 1,
    });
    expect(world.has(walker, NavRouteComponent)).toBe(true);
    navigation.syncRopes(world);
    expect(navigation.mesh).toBe(base);
    expect(world.has(walker, NavRouteComponent)).toBe(true);

    expect(placeRope(world, hook, { length: 3, item: 'climbing-rope' }).ok).toBe(true);
    navigation.syncRopes(world);
    expect(navigation.mesh?.linkCount).toBe(base.linkCount + 2);
    // Routes planned on the old links are dropped, and an unchanged rope rebuilds nothing.
    expect(world.has(walker, NavRouteComponent)).toBe(false);
    const roped = navigation.mesh;
    navigation.syncRopes(world);
    expect(navigation.mesh).toBe(roped);

    retrieveRope(world, hook);
    navigation.syncRopes(world);
    expect(navigation.mesh?.linkCount).toBe(base.linkCount);
    navigation.unload(world);
    navigation.syncRopes(world);
    expect(navigation.mesh).toBeUndefined();
  });
});

describe('who a creature may target (mw-e11.28)', () => {
  const factions = buildFactionTable(content.all('faction').map(factionSpecFromDef));

  function stage() {
    const world = installFactions(
      registerCreatureComponents(new World<never>({ seed: 1, hz: 60 })),
    );
    const player = world.spawn();
    const creature = (faction: string, toward: Record<string, never> = {}): EntityId => {
      const entity = world.spawn();
      world.add(entity, CreatureComponent, { origin: { creature: 'test' } } as never);
      joinFaction(world, factions, entity, faction, toward);
      return entity;
    };
    return { world, player, creature };
  }

  it('AC-1: a hostile creature is a target for the one it is hostile to, the player for all but its friends', () => {
    const { world, player, creature } = stage();
    const miner = creature('forgotten');
    const summon = creature(PLAYER_FACTION);
    const guard = creature('bridge-watch');
    const neighbour = creature('townsfolk');
    const pick = factionTarget(world, factions, player);
    expect(pick(entitySource(summon), miner)).toBe(summon);
    expect(pick(entitySource(miner), summon)).toBe(miner);
    expect(pick(entitySource(player), miner)).toBe(player);
    expect(pick(entitySource(miner), guard)).toBe(miner); // the Watch turns the Forgotten away
    // Friends and neutrals are nobody's target, nor is anything that is not a creature.
    expect(pick(entitySource(player), guard)).toBeUndefined();
    expect(pick(entitySource(player), summon)).toBeUndefined();
    expect(pick(entitySource(neighbour), guard)).toBeUndefined();
    expect(pick(entitySource(neighbour), miner)).toBeUndefined();
    expect(pick(entitySource(world.spawn()), miner)).toBeUndefined();
    expect(pick(soundSource('throw'), miner)).toBeUndefined();
    expect(factionTarget(world, factions, undefined)(entitySource(player), miner)).toBeUndefined();
    // A friend whose behaviour cannot fight (the Watch's patrol) keeps the friend it sees in mind.
    const patrol = factionTarget(world, factions, player, () => false);
    expect(patrol(entitySource(player), guard)).toBe(player);
    expect(patrol(entitySource(player), summon)).toBe(player);
  });

  describe('a friend lets the player go openly (mw-e09.25)', () => {
    const behaviours = compileBehaviours(content.all('behaviour'));
    const seen = (source: PerceptSource, furtive = false): Percept => ({
      source,
      kind: 'seen-target',
      sense: 'sight',
      position: { x: 0, y: 0, z: 0 },
      strength: 1,
      certainty: 1,
      ...(furtive && { furtive: true as const }),
    });

    function watch() {
      const s = stage();
      s.world.register(BrainComponent); // installAi does, in the game
      const member = (faction: string, behaviour: string, tuning: Record<string, number> = {}) => {
        const entity = s.world.spawn();
        s.world.add(entity, CreatureComponent, { origin: { creature: 'test' }, tuning } as never);
        joinFaction(s.world, factions, entity, faction, {});
        s.world.add(entity, BrainComponent, { behaviour } as never);
        return entity;
      };
      const heeds = heedsUnlessOpenFriend(s.world, factions, s.player, behaviours);
      return { ...s, member, heeds, open: seen(entitySource(s.player)) };
    }

    it('AC-1: the Bridge Watch does not heed the player seen going openly', () => {
      const { member, heeds, open } = watch();
      expect(behaviours.get('watchman')?.tuning[OPEN_FRIEND_ALARM_KEY]).toBe(0);
      expect(heeds(open, member('bridge-watch', 'watchman'))).toBe(false);
    });

    it('AC-2: he heeds the player sneaking, and everything that is not a sighting of the player', () => {
      const { world, player, member, heeds, open } = watch();
      const guard = member('bridge-watch', 'watchman');
      expect(heeds(seen(entitySource(player), true), guard)).toBe(true);
      expect(heeds({ ...open, kind: 'heard-noise', sense: 'hearing' }, guard)).toBe(true);
      expect(heeds({ ...open, kind: 'touched', sense: 'touch' }, guard)).toBe(true);
      expect(heeds(seen(entitySource(world.spawn())), guard)).toBe(true);
    });

    it('AC-2: he heeds the player again once he is no longer their friend', () => {
      const { world, member, heeds, open } = watch();
      const guard = member('bridge-watch', 'watchman');
      joinFaction(world, factions, guard, 'bridge-watch', { player: 'wary' });
      expect(heeds(open, guard)).toBe(true);
      // And one who never was a friend heeds the player whatever its tuning.
      const miner = member('forgotten', 'forgotten', { [OPEN_FRIEND_ALARM_KEY]: 0 });
      expect(heeds(open, miner)).toBe(true);
    });

    it('the tuning decides: a creature’s override wins, and the default is to heed', () => {
      const { world, member, heeds, open } = watch();
      // A shopkeeper looks up at a customer (her behaviour keeps the built-in 1).
      expect(heeds(open, member('townsfolk', 'shopkeeper'))).toBe(true);
      // One shopkeeper told to let customers be; one watchman told to look at everyone.
      expect(heeds(open, member('townsfolk', 'shopkeeper', { [OPEN_FRIEND_ALARM_KEY]: 0 }))).toBe(
        false,
      );
      expect(heeds(open, member('bridge-watch', 'watchman', { [OPEN_FRIEND_ALARM_KEY]: 1 }))).toBe(
        true,
      );
      // A friend with no brain or creature data has no tuning to read: it heeds.
      const bare = world.spawn();
      joinFaction(world, factions, bare, 'bridge-watch', {});
      expect(heeds(open, bare)).toBe(true);
      // A brain whose behaviour content does not have, likewise.
      const stray = world.spawn();
      joinFaction(world, factions, stray, 'bridge-watch', {});
      world.add(stray, BrainComponent, { behaviour: 'no-such-behaviour' } as never);
      expect(heeds(open, stray)).toBe(true);
    });
  });

  it('AC-2: the Bridge Watch, whose patrol has no Combat state, is the only shipped friend that cannot fight', () => {
    const behaviours = compileBehaviours(content.all('behaviour'));
    expect(behaviours.get('watchman')?.states.has('combat')).toBe(false);
    expect(behaviours.get('forgotten')?.states.has('combat')).toBe(true);
  });

  it('AC-5: perception is offered the player and the living creatures in id order, once a tick', () => {
    const { world, player, creature } = stage();
    const a = creature('forgotten');
    const b = creature('townsfolk');
    const targets = factionTargets(world, player);
    expect(targets(world)).toEqual([player, a, b]);
    const dead = creature('forgotten');
    expect(targets(world)).toEqual([player, a, b]); // the same tick: the list it made
    world.step();
    expect(targets(world)).toEqual([player, a, b, dead]);
    giveCombatant(world, b, { health: 10 });
    world.step();
    expect(targets(world)).toEqual([player, a, b, dead]); // alive with health: still offered
    new DamageModel().apply(world, b, { amounts: { pierce: 99 }, instigator: null });
    world.step();
    expect(targets(world)).toEqual([player, a, dead]);
  });

  it('AC-5: with no creatures registered the player alone is offered; a creature with no health counts as alive', () => {
    const bare = new World<never>({ seed: 1, hz: 60 });
    const you = bare.spawn();
    expect(factionTargets(bare, you)(bare)).toEqual([you]);
    bare.register(CreatureComponent);
    const thing = bare.spawn();
    bare.add(thing, CreatureComponent, { definition: 'forgotten' } as never);
    expect(factionTargets(bare, you)(bare)).toEqual([you, thing]);
  });

  it('AC-6: a creature that has died is no longer there to be remembered; the player still is', () => {
    const { world, player, creature } = stage();
    const miner = creature('forgotten');
    giveCombatant(world, miner, { health: 10 });
    giveCombatant(world, player, { health: 10 });
    expect(sourcePresent(world, entitySource(miner))).toBe(true);
    new DamageModel().apply(world, miner, { amounts: { pierce: 99 }, instigator: null });
    new DamageModel().apply(world, player, { amounts: { pierce: 99 }, instigator: null });
    expect(world.get(miner, HealthComponent)?.current).toBe(0);
    expect(sourcePresent(world, entitySource(miner))).toBe(false);
    expect(sourcePresent(world, entitySource(player))).toBe(true);
    expect(sourcePresent(world, soundSource('throw'))).toBe(true);
    expect(sourcePresent(world, entitySource(9999))).toBe(false);
  });

  it('AC-1: the player’s friends spare the player’s blows, as their own faction spares them', () => {
    const { world, player, creature } = stage();
    const spare = spareFriends(factions, player);
    const summon = creature(PLAYER_FACTION);
    const guard = creature('bridge-watch');
    const miner = creature('forgotten');
    const miner2 = creature('forgotten');
    expect(spare(world, summon, player)).toBe(true);
    expect(spare(world, guard, player)).toBe(true);
    expect(spare(world, miner, player)).toBe(false);
    expect(spare(world, miner, miner2)).toBe(true);
    expect(spare(world, miner, summon)).toBe(false);
    expect(spareFriends(factions, undefined)(world, guard, player)).toBe(false);
  });
});
