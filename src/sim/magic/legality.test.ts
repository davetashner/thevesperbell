import { describe, expect, it } from 'vitest';
import { BrainComponent, type Brain } from '../ai/components';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { compileDispositionRules, Dispositions, DispositionTrigger } from '../disposition/runtime';
import { installFactions, joinFaction } from '../factions/runtime';
import { buildFactionTable, PLAYER_FACTION } from '../factions/table';
import { installGameClock } from '../gametime/clock';
import { DEFAULT_CLOCK_CONFIG } from '../gametime/config';
import { noiseEmitted, type NoiseEvent } from '../noise/events';
import { entitySource, perceived } from '../perception';
import { placeEntity, PlacementComponent } from '../stimulus/placement';
import { SpellCast } from './events';
import {
  CONTRABAND_AI_EVENT,
  ConfiscationAttempted,
  ContrabandWitnessed,
  inWhisperHours,
  installContraband,
  type ConfiscationAttemptedInfo,
  type ContrabandOptions,
  type ContrabandWitnessedInfo,
  type Legality,
  type WhisperSpec,
} from './legality';
import { StudyStarted } from './study';

const factions = buildFactionTable([
  {
    id: 'watch',
    towardPlayer: 'friendly',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [],
  },
  {
    id: 'miners',
    towardPlayer: 'neutral',
    towardMembers: 'ally',
    towardOthers: 'neutral',
    relations: [],
  },
]);
const rules = compileDispositionRules([{ id: 'witnessed-contraband', delta: -15 }]);
const BOOKS = new Map<string, Legality>([
  ['bone-ledger', 'forbidden'],
  ['ember-primer', 'licensed'],
  ['mirror-self', 'restricted'],
]);
const SPELLS = new Map<string, Legality>([
  ['raise-bone', 'forbidden'],
  ['ember', 'licensed'],
]);
const WHISPER: WhisperSpec = {
  fromHour: 22,
  toHour: 4,
  intervalSeconds: 60,
  loudness: 30,
  attracts: ['undead-lure'],
};

interface Rig {
  readonly world: World<never>;
  readonly player: EntityId;
  readonly witnesses: ContrabandWitnessedInfo[];
  readonly confiscations: ConfiscationAttemptedInfo[];
  readonly noises: NoiseEvent[];
  readonly dispositions: Dispositions;
  readonly carried: Set<string>;
  readonly uninstall: () => void;
  /** A guard of `faction` that sees the player (or not) this tick. */
  guard(faction: string, sees?: boolean): EntityId;
  see(agent: EntityId, sees?: boolean): void;
  step(ticks?: number): void;
  setMinute(minute: number): void;
}

function rig(options: Partial<ContrabandOptions> = {}, clockMinute = 23 * 60): Rig {
  const world = installFactions(new World<never>({ seed: 11 }));
  world.register(PlacementComponent, BrainComponent);
  const clock = installGameClock(world, {
    ...DEFAULT_CLOCK_CONFIG,
    start: { ...DEFAULT_CLOCK_CONFIG.start, minute: clockMinute },
  });
  const player = world.spawn();
  joinFaction(world, factions, player, PLAYER_FACTION);
  placeEntity(world, player, { x: 1, y: 0, z: 2 }, 0.4);
  const carried = new Set<string>();
  const uninstall = installContraband(world, {
    player: () => player,
    bookLegality: (id) => BOOKS.get(id),
    spellLegality: (id) => SPELLS.get(id),
    lawfulFactions: new Set(['watch']),
    whispers: new Map([['bone-ledger', WHISPER]]),
    carries: (_w, _a, book) => carried.has(book),
    ...options,
  });
  const witnesses: ContrabandWitnessedInfo[] = [];
  const confiscations: ConfiscationAttemptedInfo[] = [];
  const noises: NoiseEvent[] = [];
  world.events.on(ContrabandWitnessed, (e) => witnesses.push(e));
  world.events.on(ConfiscationAttempted, (e) => confiscations.push(e));
  world.events.on(noiseEmitted, (e) => noises.push(e));
  const dispositions = new Dispositions(world, { factions, rules });
  dispositions.listen();
  world.step();
  const see = (agent: EntityId, sees = true): void => {
    world.events.emit(perceived, {
      tick: world.tick,
      agent,
      seconds: 0.2,
      percepts: sees
        ? [
            {
              source: entitySource(player),
              kind: 'seen-target',
              sense: 'sight',
              position: { x: 1, y: 0, z: 2 },
              strength: 1,
              certainty: 1,
            },
          ]
        : [],
    });
    world.step();
  };
  return {
    world,
    player,
    witnesses,
    confiscations,
    noises,
    dispositions,
    carried,
    uninstall,
    guard: (faction, sees = true) => {
      const id = world.spawn();
      joinFaction(world, factions, id, faction);
      world.add(id, BrainComponent, { state: 'idle', events: [] } as unknown as Brain);
      world.step();
      see(id, sees);
      return id;
    },
    see,
    step: (ticks = 1) => {
      for (let i = 0; i < ticks; i++) world.step();
    },
    setMinute: (minute) => {
      clock.setTime({ day: clock.time().day, minute });
    },
  };
}

const read = (r: Rig, book: string): void => {
  r.world.events.emit(StudyStarted, { tick: r.world.tick, actor: r.player, book, progress: 0 });
  r.world.step();
};
const cast = (r: Rig, spell: string, caster = r.player): void => {
  r.world.events.emit(SpellCast, {
    tick: r.world.tick,
    caster,
    spell,
    source: 'known',
    delivery: caster,
    deliveryKind: 'projectile',
  });
  r.world.step();
};

describe('witnessing contraband (mw-e07.6)', () => {
  it('AC-1: a lawful guard that sees the player read a forbidden book is witnessed, drops, alerts and wants the book', () => {
    const r = rig();
    const guard = r.guard('watch');
    const before = r.dispositions.get(guard);
    read(r, 'bone-ledger');
    expect(r.witnesses).toEqual([
      {
        tick: expect.any(Number) as number,
        actor: r.player,
        witness: guard,
        act: 'read',
        subject: 'bone-ledger',
      },
    ]);
    expect(r.dispositions.get(guard)).toBe(before - 15);
    expect(r.world.get(guard, BrainComponent)?.events).toEqual([CONTRABAND_AI_EVENT]);
    expect(r.confiscations).toEqual([
      {
        tick: expect.any(Number) as number,
        actor: r.player,
        witness: guard,
        book: 'bone-ledger',
      },
    ]);
  });

  it('AC-1: an openly cast forbidden-school spell is witnessed too, with no confiscation', () => {
    const r = rig();
    const guard = r.guard('watch');
    cast(r, 'raise-bone');
    expect(r.witnesses).toMatchObject([{ witness: guard, act: 'cast', subject: 'raise-bone' }]);
    expect(r.confiscations).toEqual([]);
  });

  it('AC-2: no line of sight means no reaction when reading a forbidden book', () => {
    const r = rig();
    r.guard('watch', false);
    const turned = r.guard('watch');
    r.see(turned, false);
    read(r, 'bone-ledger');
    expect(r.witnesses).toEqual([]);
    expect(r.confiscations).toEqual([]);
  });

  it('AC-2: a sighting that has gone stale does not count', () => {
    const r = rig();
    r.guard('watch');
    r.step(91);
    read(r, 'bone-ledger');
    expect(r.witnesses).toEqual([]);
  });

  it('AC-5: casting a forbidden spell unseen fires no ContrabandWitnessed', () => {
    const r = rig();
    r.guard('watch', false);
    cast(r, 'raise-bone');
    expect(r.witnesses).toEqual([]);
  });

  it('only lawful creatures react, and only to the player, and only to forbidden things', () => {
    const r = rig();
    r.guard('miners');
    const guard = r.guard('watch');
    read(r, 'ember-primer');
    read(r, 'mirror-self');
    read(r, 'not-a-book');
    cast(r, 'ember');
    cast(r, 'not-a-spell');
    cast(r, 'raise-bone', guard);
    r.world.events.emit(StudyStarted, { tick: 1, actor: guard, book: 'bone-ledger', progress: 0 });
    r.world.step();
    expect(r.witnesses).toEqual([]);
    read(r, 'bone-ledger');
    expect(r.witnesses.map((w) => w.witness)).toEqual([guard]);
  });

  it('a witness reacts to the same offence once per repeat window, and again after it', () => {
    const r = rig({ repeatTicks: 100 });
    const guard = r.guard('watch');
    cast(r, 'raise-bone');
    cast(r, 'raise-bone');
    r.step(50);
    r.see(guard);
    cast(r, 'raise-bone');
    expect(r.witnesses).toHaveLength(1);
    r.step(60);
    r.see(guard);
    cast(r, 'raise-bone');
    expect(r.witnesses).toHaveLength(2);
  });

  it('every lawful witness reacts, in entity order; one that was despawned or looked away does not', () => {
    const r = rig();
    const a = r.guard('watch');
    const gone = r.guard('watch');
    const away = r.guard('watch');
    const b = r.guard('watch');
    r.world.destroy(gone);
    r.see(away, false);
    r.world.step();
    r.see(a);
    r.see(b);
    cast(r, 'raise-bone');
    expect(r.witnesses.map((w) => w.witness)).toEqual([a, b]);
  });

  it('a creature with no faction, and perceptions before there is a player, are ignored', () => {
    const known: { player?: EntityId } = {};
    const r = rig({ player: () => known.player });
    const stray = r.world.spawn();
    r.world.step();
    r.see(stray);
    known.player = r.player;
    r.see(stray);
    cast(r, 'raise-bone');
    expect(r.witnesses).toEqual([]);
  });

  it('uninstalling stops the watch', () => {
    const r = rig();
    r.guard('watch');
    r.uninstall();
    cast(r, 'raise-bone');
    expect(r.witnesses).toEqual([]);
  });

  it('the disposition rule is the data: a trigger carries the witness as target', () => {
    const r = rig();
    const triggers: unknown[] = [];
    r.world.events.on(DispositionTrigger, (t) => triggers.push(t));
    const guard = r.guard('watch');
    cast(r, 'raise-bone');
    expect(triggers).toEqual([{ type: 'witnessed-contraband', target: guard }]);
  });
});

describe('whispering books (mw-e07.6)', () => {
  const seconds = (n: number): number => n * 60;

  it('AC-3: a carried book whispers at the player every 60 s between 22:00 and 04:00', () => {
    const r = rig();
    r.carried.add('bone-ledger');
    r.step(seconds(60) * 3 + 2);
    expect(r.noises.length).toBeGreaterThanOrEqual(2);
    expect(r.noises.length).toBeLessThanOrEqual(3);
    const [first, second] = r.noises;
    expect(first).toMatchObject({
      position: { x: 1, y: 0, z: 2 },
      kind: 'whisper',
      loudness: 30,
      source: r.player,
      tags: ['whisper', 'undead-lure'],
    });
    expect(second?.tick).toBe((first?.tick ?? 0) + seconds(60));
  });

  it('AC-3: the same seed whispers at the same ticks', () => {
    const ticks = (): number[] => {
      const r = rig();
      r.carried.add('bone-ledger');
      r.step(seconds(60) * 3);
      return r.noises.map((n) => n.tick);
    };
    expect(ticks()).toEqual(ticks());
  });

  it('AC-3: it is silent outside the night hours', () => {
    const r = rig({}, 12 * 60);
    r.carried.add('bone-ledger');
    r.step(seconds(60) * 2);
    expect(r.noises).toEqual([]);
  });

  it('AC-3: it whispers across midnight and stops at the end of the window', () => {
    const r = rig({}, 3 * 60 + 59);
    r.carried.add('bone-ledger');
    r.step(5);
    r.setMinute(4 * 60);
    const before = r.noises.length;
    r.step(seconds(60) * 2);
    expect(r.noises.length).toBe(before);
  });

  it('AC-4: a dropped or stashed book emits nothing, and resumes only when carried again', () => {
    const r = rig();
    r.step(seconds(60) * 2);
    expect(r.noises).toEqual([]);
    r.carried.add('bone-ledger');
    r.step(seconds(60) * 2);
    const n = r.noises.length;
    expect(n).toBeGreaterThan(0);
    r.carried.delete('bone-ledger');
    r.step(seconds(60) * 2);
    expect(r.noises.length).toBe(n);
  });

  it('whispers need a player with a position, a clock, and a book that whispers', () => {
    const noPlayer = rig({ player: () => undefined });
    noPlayer.carried.add('bone-ledger');
    noPlayer.step(seconds(60) * 2);
    expect(noPlayer.noises).toEqual([]);

    const unplaced = rig();
    unplaced.carried.add('bone-ledger');
    unplaced.world.remove(unplaced.player, PlacementComponent);
    unplaced.step(seconds(60) * 2);
    expect(unplaced.noises).toEqual([]);

    const none = rig({ whispers: new Map() });
    none.carried.add('bone-ledger');
    none.step(seconds(60) * 2);
    expect(none.noises).toEqual([]);

    const world = new World<never>({ seed: 1 });
    installContraband(world, {
      player: () => 1,
      bookLegality: () => undefined,
      spellLegality: () => undefined,
      lawfulFactions: new Set(),
      whispers: new Map([['bone-ledger', WHISPER]]),
      carries: () => true,
    });
    expect(() => {
      world.step();
    }).not.toThrow();
  });

  it('knows the hour window, wrapping midnight', () => {
    expect([21, 22, 23, 0, 3, 4, 12].map((h) => inWhisperHours(WHISPER, h))).toEqual([
      false,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
    expect([8, 9, 17, 18].map((h) => inWhisperHours({ fromHour: 9, toHour: 18 }, h))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });
});
