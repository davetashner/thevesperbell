// Thunderclap (mw-e08.8) against real content, in the game's own wiring (createGameWorld with magic:
// the chandelier room's rope-hung chandelier and Forgotten miner, Rapier physics, perception, the alert
// machine). The spell is pure data over generic ops (a point-blank `aoe` sphere, force, a blunt shock,
// the `deafened` status, loud noise); nothing in src/sim names it. The world decides what each part
// does through properties: fragile things break, unstable things shaken past their threshold let go,
// creatures lose poise and hear less.
import * as RAPIER from '@dimforge/rapier3d-deterministic';
import { describe, expect, it } from 'vitest';
import { loadGameContent, type ItemDef } from '@content/index';
import { markExercised } from '@content/testing';
import {
  AlertStateChanged,
  assignProperty,
  addProperties,
  brainOf,
  breakableBroken,
  CreatureComponent,
  CreatureSensesComponent,
  giveMana,
  HitReaction,
  learnSpell,
  makeBreakable,
  manaOf,
  modifiedStat,
  NoiseListenerComponent,
  noiseHeard,
  placeEntity,
  placementOf,
  PhysicsObjectComponent,
  readProperty,
  SpellCast,
  SpellFizzled,
  StatusEnded,
  statusLedger,
  teleportCommand,
  unstableToppled,
  type BreakableBrokenInfo,
  type EntityId,
  type HitReactionInfo,
  type Vec3,
  type World,
} from '@sim/index';
import { breakableProfiles } from '@game/breakables/index';
import { createGameWorld } from '@tools/replay/testbed-player-scenario';

const content = loadGameContent();
const spell = content.get('spell', 'thunderclap');
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const profiles = breakableProfiles(content);
const lookup = (id: string) => content.all('status').find((s) => s.id === id);

/** What a chandelier needs to be shaken loose: the shipped prop's threshold (mw-e08.26). */
const CHANDELIER_GIVE = 60;

function room() {
  const game = createGameWorld<unknown>(RAPIER, {
    seed: 1,
    hz: 60,
    scene: 'chandelier-room',
    magic: true,
  });
  const sim = game.world as unknown as World<never>;
  const { player, magic } = game;
  if (magic === undefined) throw new Error('magic is installed');
  const byId = new Map(game.scene.spawns.map(({ entity, spawn }) => [spawn.id, entity]));
  const id = (name: string): EntityId => {
    const found = byId.get(name);
    if (found === undefined) throw new Error(`no spawn ${name}`);
    return found;
  };
  let miner = 0 as EntityId;
  sim.query(CreatureComponent).forEach((entity) => {
    miner = entity;
  });
  const reactions: HitReactionInfo[] = [];
  sim.events.on(HitReaction, (e) => reactions.push(e));
  const broken: BreakableBrokenInfo[] = [];
  sim.events.on(breakableBroken, (e) => broken.push(e));
  const steps = (n: number) => {
    for (let i = 0; i < n; i++) sim.step();
  };
  /** Moves the caster to `to` (feet) and lets the room settle. */
  const stand = (to: Vec3) => {
    game.world.step([teleportCommand(player, to)]);
    steps(10);
  };
  /** A bottle-sized breakable at `at`, as the scenes place them: `fragile` J (or `hp` wear) to break. */
  const bottle = (at: Vec3, fragile: number, hp = 1): EntityId => {
    const e = sim.spawn();
    addProperties(sim, e, { fragile, hp, weight: 1 });
    const profile = profiles('glass-bottle');
    if (profile === undefined) throw new Error('no glass-bottle profile');
    makeBreakable(sim, e, profile);
    placeEntity(sim, e, at, 0.15);
    steps(1);
    return e;
  };
  /** Casts for free (a scroll's way: no mana or cooldown), so each test is about the effects. */
  const cast = () => {
    const result = magic.pipeline.cast(sim, {
      caster: player,
      spell: 'thunderclap',
      source: 'free',
    });
    steps(1);
    return result;
  };
  /** Takes the miner's eyes away, so only its ears can tell it anything. */
  const blind = () => {
    const hearing = sim.get(miner, CreatureSensesComponent)?.hearing;
    if (hearing === undefined) throw new Error('the miner hears');
    sim.add(miner, CreatureSensesComponent, { hearing });
  };
  steps(10);
  return {
    game,
    sim,
    player,
    magic,
    id,
    miner,
    reactions,
    broken,
    steps,
    stand,
    blind,
    bottle,
    cast,
  };
}

describe('Thunderclap: the spell file (mw-e08.8)', () => {
  it('AC-1: it validates and loads with a school, a book item and its cues, and casts in the headless sim', ({
    task,
  }) => {
    markExercised(task, 'spell', 'thunderclap');
    markExercised(task, 'item', 'thunderclap');
    markExercised(task, 'status', 'deafened');
    markExercised(task, 'scene', 'chandelier-room');
    expect(spell).toMatchObject({
      id: 'thunderclap',
      school: 'storm',
      bookId: 'thunderclap',
      vfxCue: 'vfx-spell-thunderclap-wave',
      sfxCue: 'sfx-spell-thunderclap-boom',
      delivery: { kind: 'aoe', shape: { kind: 'sphere', radius: 8 }, falloff: 'linear' },
      flags: { tooUseful: false },
    });
    expect(spell.effects.find((e) => e.op === 'noise' && e.phase === 'release')).toMatchObject({
      loudness: 100,
    });
    const book = content.get('item', 'thunderclap') as ItemDef;
    if (book.category !== 'book') throw new Error('thunderclap is not a book');
    expect(book.book).toMatchObject({
      kind: 'tome',
      school: 'storm',
      teaches: { kind: 'spell', spell: { id: 'thunderclap' } },
    });
    const r = room();
    // Learned and cast the way the game casts: mana up front, a 0.8 s wind-up, then it lands.
    const pool = manaOf(r.sim, r.player);
    if (pool === undefined) throw new Error('the player has a mana pool');
    giveMana(r.sim, r.player, { ...pool.profile, max: 100 });
    learnSpell(r.sim, r.player, 'thunderclap');
    const casts: string[] = [];
    r.sim.events.on(SpellCast, (c) => casts.push(c.spell));
    const fizzles: string[] = [];
    r.sim.events.on(SpellFizzled, (f) => fizzles.push(f.reason));
    const before = manaOf(r.sim, r.player)?.current ?? 0;
    r.game.world.step([{ type: 'cast', caster: r.player, spell: 'thunderclap' }]);
    r.steps(70);
    expect(fizzles).toEqual([]);
    expect(casts).toEqual(['thunderclap']);
    expect(manaOf(r.sim, r.player)?.current).toBeLessThan(before - spell.cost.mana + 5);
  });
});

describe('Thunderclap: what the shockwave does to the world (mw-e08.8)', () => {
  it('AC-2: anything fragile within 4 m breaks, anything sturdy there does not', () => {
    const r = room();
    r.stand(v(0, 0.2, 0));
    // Clear of the rope bridge east of the caster, whose planks would cover what lies behind them.
    const near = r.bottle(v(-3.5, 1, 1), 5); // glass: 5 J
    const lower = r.bottle(v(0, 1, -3), 5);
    const iron = r.bottle(v(-2, 1, 2), 100_000, 100_000); // past any blow a spell gives, in J or in wear
    const far = r.bottle(v(-7.5, 1, -1), 5); // near the rim the shock is weak, but glass takes 5 J
    r.cast();
    r.steps(2);
    expect(r.sim.isAlive(near)).toBe(false);
    expect(r.sim.isAlive(lower)).toBe(false);
    expect(r.sim.isAlive(far)).toBe(false);
    expect(r.sim.isAlive(iron)).toBe(true);
    expect(r.broken.map((b) => b.entity).sort()).toEqual([near, lower, far].sort());
  });

  it('AC-3: anything unstable (hanging, precarious) within 6 m detaches and falls under physics', () => {
    const r = room();
    const chandelier = r.id('chandelier');
    assignProperty(r.sim, chandelier, 'unstable', CHANDELIER_GIVE);
    r.stand(v(-4, 0.2, 0)); // straight under it: about 6 m from the caster's chest
    const start = r.sim.get(chandelier, PhysicsObjectComponent)?.position.y ?? 0;
    expect(readProperty(r.sim, chandelier, 'suspended')).toBe(true);
    const toppled: unknown[] = [];
    r.sim.events.on(unstableToppled, (e) => toppled.push(e));
    r.cast();
    r.steps(180);
    expect(toppled).toMatchObject([{ entity: chandelier, source: r.player }]);
    expect(readProperty(r.sim, chandelier, 'suspended')).toBe(false);
    expect(r.sim.get(chandelier, PhysicsObjectComponent)?.position.y).toBeLessThan(start - 4);
  });

  it('AC-3: the same chandelier with no unstable property stays hung, however loud the room', () => {
    const r = room();
    const chandelier = r.id('chandelier');
    // The shipped chandelier is unstable (mw-e08.26); give it a frame that does not give.
    assignProperty(r.sim, chandelier, 'unstable', 1e9);
    r.stand(v(-4, 0.2, 0));
    const start = r.sim.get(chandelier, PhysicsObjectComponent)?.position.y ?? 0;
    r.cast();
    r.steps(120);
    expect(readProperty(r.sim, chandelier, 'suspended')).toBe(true);
    expect(r.sim.get(chandelier, PhysicsObjectComponent)?.position.y).toBeCloseTo(start, 2);
  });

  it('AC-4: creatures within 4 m are knocked down when poise is exceeded, and are deafened for 5 s', () => {
    const r = room();
    r.stand(v(-8, 0.2, 1)); // 3 m from the miner (poise 40)
    const startTick = r.sim.tick;
    const ended: string[] = [];
    r.sim.events.on(StatusEnded, (e) => ended.push(`${e.status}:${e.reason}`));
    r.cast();
    r.steps(5);
    expect(r.reactions.find((e) => e.entity === r.miner)?.reaction).toBe('knockdown');
    const [deaf] = statusLedger(r.sim)[1].entries.filter((e) => e.target === r.miner);
    expect(deaf).toMatchObject({ status: 'deafened', source: r.player });
    expect((deaf?.expiresTick ?? 0) - startTick).toBeGreaterThanOrEqual(300);
    expect((deaf?.expiresTick ?? 0) - startTick).toBeLessThanOrEqual(315);
    expect(modifiedStat(r.sim, lookup, r.miner, 'hearing', 1)).toBe(0.25);
    r.steps(330);
    expect(ended).toContain('deafened:expired');
    expect(modifiedStat(r.sim, lookup, r.miner, 'hearing', 1)).toBe(1);
  });

  it('AC-4: a creature near the rim loses less poise than it has and stays on its feet', () => {
    const r = room();
    r.stand(v(-8, 0.2, -3)); // 7 m from the miner: the shove has faded to a flinch
    r.cast();
    r.steps(5);
    const reaction = r.reactions.find((e) => e.entity === r.miner)?.reaction;
    expect(reaction).toBeDefined();
    expect(reaction).not.toBe('knockdown');
  });

  it('a deafened creature stops hearing what it would hear, then hears again', () => {
    const r = room();
    r.stand(v(-8, 0.2, 1));
    const senses = r.sim.get(r.miner, CreatureSensesComponent);
    expect(r.sim.get(r.miner, NoiseListenerComponent)).toEqual(senses?.hearing);
    r.cast();
    r.steps(5);
    const deafened = r.sim.get(r.miner, NoiseListenerComponent);
    expect(deafened?.range).toBeCloseTo((senses?.hearing?.range ?? 0) * 0.25, 5);
    expect(deafened?.thresholdDb).toBeGreaterThan((senses?.hearing?.thresholdDb ?? 0) + 40);
    r.steps(330);
    expect(r.sim.get(r.miner, NoiseListenerComponent)).toEqual(senses?.hearing);
  });

  it('AC-5: an Unaware creature within audible range of the 100 dB boom becomes at least Suspicious', () => {
    const r = room();
    // Blind the miner, so only its ears can tell it anything, and keep the boom beyond the shockwave
    // (the miner is 10 m from the caster, past the 8 m sphere): it is only the noise that reaches it.
    r.blind();
    r.stand(v(2, 0.2, 4));
    r.steps(60);
    expect(brainOf(r.sim, r.miner)?.state).toBe('unaware');
    const changes: string[] = [];
    r.sim.events.on(AlertStateChanged, (e) =>
      changes.push(`${String(e.entity)}:${e.from}>${e.to}`),
    );
    const heard: number[] = [];
    r.sim.events.on(noiseHeard, (e) => {
      if (e.listener === r.miner) heard.push(e.level);
    });
    const at = placementOf(r.sim, r.miner) ?? v(0, 0, 0);
    const from = placementOf(r.sim, r.player) ?? v(0, 0, 0);
    expect(Math.hypot(at.x - from.x, at.z - from.z)).toBeGreaterThan(8);
    r.cast();
    r.steps(30);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toBeGreaterThan(60);
    expect(changes).toEqual([`${String(r.miner)}:unaware>suspicious`]);
    expect(['suspicious', 'investigating', 'searching', 'alerted', 'combat']).toContain(
      brainOf(r.sim, r.miner)?.state,
    );
  });

  it('AC-5 control: the same blind creature, with no thunderclap, stays Unaware', () => {
    const r = room();
    r.blind();
    r.stand(v(2, 0.2, 4));
    r.steps(120);
    expect(brainOf(r.sim, r.miner)?.state).toBe('unaware');
  });

  it('AC-6: the caster is not shoved by their own shockwave, and the fragile ice beside them cracks', () => {
    const r = room();
    r.stand(v(0, 0.2, 0));
    const ice = r.bottle(v(1, 0.2, 0), 10); // an ice sheet: fragile, underfoot
    const before = placementOf(r.sim, r.player) ?? v(0, 0, 0);
    r.cast();
    r.steps(30);
    const after = placementOf(r.sim, r.player) ?? v(0, 0, 0);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);
    expect(r.sim.isAlive(ice)).toBe(false);
    expect(r.reactions.filter((e) => e.entity === r.player && e.reaction !== 'none')).toEqual([]);
  });
});
