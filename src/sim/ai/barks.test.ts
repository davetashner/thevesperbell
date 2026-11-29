// Barks (mw-e09.13): seeded line selection from a bark table by (state entered, cause), the
// per-creature cooldown and the hearing-range rule. The guard and its table are written tersely in
// the test (sim tests may not load content).

import type { AlertState, BarkTableEntry, BehaviourDef, Frozen } from '@content/index';
import { describe, expect, it } from 'vitest';
import type { EntityId } from '../core/component';
import { World } from '../core/world';
import { entitySource, perceived, percept, type PerceptSource } from '../perception/percept';
import { PlacementComponent, placeEntity } from '../stimulus/placement';
import { installAwareness } from './awareness';
import {
  alertShift,
  BARK_RNG_STREAM,
  barkAudible,
  barkCause,
  barkKey,
  BarkSpoken,
  compileBarkTables,
  installBarks,
  selectBark,
  type Bark,
} from './barks';
import { compileBehaviours } from './behaviour';
import { AlertStateChanged, type AlertStateChange, type Brain } from './components';
import { brainOf, giveBrain, installAi } from './runtime';

type Loose = Readonly<Record<string, unknown>>;

const state = (s: Loose) => ({ transitions: [], timeoutFrom: 'entered', postAlert: false, ...s });

/** A guard that grows suspicious on awareness and calms down after 6 s. */
const GUARD = {
  id: 'guard',
  schemaVersion: 1,
  tuning: { suspiciousAt: 0.3, suspiciousTimeoutS: 6 },
  thinkHz: 60,
  inertia: 0.1,
  initial: 'unaware',
  states: {
    unaware: state({
      transitions: [
        { to: 'suspicious', when: { input: 'awareness', gte: { tuning: 'suspiciousAt' } } },
      ],
      activities: ['stand'],
    }),
    suspicious: state({
      timeoutS: { tuning: 'suspiciousTimeoutS' },
      onTimeout: 'unaware',
      activities: ['stand'],
    }),
  },
  activities: {
    stand: {
      weight: 1,
      interruptible: true,
      retryAfterS: 2,
      considerations: [],
      steps: [{ do: 'wait', seconds: 1 }],
    },
  },
} as unknown as Frozen<BehaviourDef>;

const HEARD = ["Who's there?", 'What was that?', 'Hm?'];

const TABLE = {
  id: 'watch',
  notes: 'test table',
  behaviours: [{ type: 'behaviour', id: 'guard' }],
  cooldownS: 5,
  hearingRangeM: 20,
  urgent: [],
  lines: {
    'suspicious.heard': [
      { text: HEARD[0], weight: 3 },
      { text: HEARD[1], weight: 2 },
      { text: HEARD[2], weight: 1 },
    ],
    'suspicious.saw': [{ text: 'Something moved.', weight: 1 }],
    suspicious: [{ text: 'Hm.', weight: 1 }],
    'unaware.timeout': [{ text: 'Must be rats.', weight: 1 }],
  },
} as unknown as BarkTableEntry;

const QUIET_TABLE = { ...TABLE, id: 'quiet', cooldownS: 0 } as unknown as BarkTableEntry;

/** A world with the guard at the origin, AI, awareness and barks running. */
function setup(seed = 7, table: BarkTableEntry = TABLE) {
  const world = new World<never>({ seed, hz: 60 });
  world.register(PlacementComponent);
  installAi(world, { behaviours: compileBehaviours([GUARD]) });
  const guard = world.spawn();
  const noiseMaker = world.spawn();
  placeEntity(world, guard, { x: 0, y: 0, z: 0 });
  const source = entitySource(noiseMaker);
  installAwareness(world, {
    target: (s: PerceptSource) => (s === source ? noiseMaker : undefined),
  });
  const tables = compileBarkTables([table]);
  const uninstall = installBarks(world, tables);
  giveBrain(world, guard, { behaviour: 'guard' });
  world.step();
  const barks: Bark[] = [];
  world.events.on(BarkSpoken, (bark) => barks.push(bark));
  const changes: AlertStateChange[] = [];
  world.events.on(AlertStateChanged, (change) => changes.push(change));
  const run = (n: number) => {
    for (let i = 0; i < n; i++) world.step();
  };
  /** One tick in which the guard perceives a noise (`hearing`) or a movement (`sight`). */
  const sense = (kind: 'hearing' | 'sight' | 'life-sense') => {
    world.events.emit(perceived, {
      tick: world.tick,
      agent: guard,
      seconds: 1,
      percepts: [
        percept({
          source,
          kind: kind === 'hearing' ? 'heard-noise' : 'seen-target',
          sense: kind,
          position: { x: 0, y: 0, z: 6 },
          strength: 1,
          certainty: 1,
        }),
      ],
    });
    world.step();
  };
  /** Delivers an alert change the machine did not make (to reach causes this guard has no rule for). */
  const change = (to: Brain['state'], cause: string, entity: EntityId = guard) => {
    world.events.emit(AlertStateChanged, { tick: world.tick, entity, from: 'unaware', to, cause });
    world.step();
  };
  const brain = () => brainOf(world, guard) as Brain;
  return { world, guard, tables, barks, changes, run, sense, change, brain, uninstall };
}

/** The bark of a guard that hears a noise in a world seeded with `seed`. */
function heardBark(seed: number): Bark {
  const t = setup(seed);
  t.sense('hearing');
  t.run(2);
  expect(t.changes.map((c) => `${c.from}>${c.to}`)).toEqual(['unaware>suspicious']);
  expect(t.barks).toHaveLength(1);
  const [bark] = t.barks;
  if (bark === undefined) throw new Error('no bark');
  return bark;
}

describe('bark selection (mw-e09.13)', () => {
  it('AC-1: an Unaware→Suspicious change caused by a noise barks from suspicious.heard, the same line for the same seed', () => {
    const first = heardBark(7);
    expect(first).toMatchObject({
      table: 'watch',
      key: 'suspicious.heard',
      from: 'unaware',
      to: 'suspicious',
      cause: 'heard',
      rangeM: 20,
    });
    expect(HEARD[first.line]).toBe(first.text);
    // Deterministic: the same seed gives the same line every time.
    for (let i = 0; i < 3; i++) expect(heardBark(7)).toEqual(first);
    // And it is a real draw: other seeds reach the table's other lines, only ever from this key.
    const texts = new Set(Array.from({ length: 40 }, (_, seed) => heardBark(seed).text));
    expect([...texts].sort()).toEqual([...HEARD].sort());
  });

  it('AC-1: lines are picked by weight on the bark stream alone', () => {
    const t = setup(11, QUIET_TABLE);
    const counts = [0, 0, 0];
    for (let i = 0; i < 600; i++) {
      t.sense('hearing');
      t.change('suspicious', 'input:awareness');
    }
    for (const bark of t.barks) counts[bark.line] = (counts[bark.line] ?? 0) + 1;
    expect(t.barks.length).toBeGreaterThanOrEqual(600);
    const total = t.barks.length;
    expect((counts[0] ?? 0) / total).toBeCloseTo(3 / 6, 1);
    expect((counts[1] ?? 0) / total).toBeCloseTo(2 / 6, 1);
    expect((counts[2] ?? 0) / total).toBeCloseTo(1 / 6, 1);
    // Only the bark stream moved: a world that never barks has no such stream in its snapshot.
    expect(Object.keys(t.world.snapshot().rng)).toContain(BARK_RNG_STREAM);
    expect(Object.keys(setup().world.snapshot().rng)).not.toContain(BARK_RNG_STREAM);
  });

  it('AC-2: a creature that barked 2 s ago with a 5 s cooldown says nothing on its next change', () => {
    const t = setup();
    t.sense('hearing');
    t.run(2);
    expect(t.barks).toHaveLength(1);
    const barkedAt = t.brain().barkedTick ?? Number.NaN;
    const stream = JSON.stringify(t.world.snapshot().rng[BARK_RNG_STREAM]);
    /** Delivers a change stamped `seconds` after the bark. */
    const changeAfter = (seconds: number, less = 0) => {
      t.run(barkedAt + seconds * 60 - less - t.world.tick);
      t.change('unaware', 'timeout');
    };
    changeAfter(2);
    expect(t.barks).toHaveLength(1);
    // A swallowed bark draws nothing and does not restart the cooldown.
    expect(JSON.stringify(t.world.snapshot().rng[BARK_RNG_STREAM])).toBe(stream);
    expect(t.brain().barkedTick).toBe(barkedAt);
    // Still silent one tick short of 5 s; at 5 s it speaks again.
    changeAfter(5, 1);
    expect(t.barks).toHaveLength(1);
    changeAfter(5);
    expect(t.barks.map((b) => b.text)).toEqual([t.barks[0]?.text, 'Must be rats.']);
    expect(t.barks[1]?.tick).toBe(barkedAt + 5 * 60);
  });

  it('AC-2: the cooldown is per creature', () => {
    const t = setup();
    const second = t.world.spawn();
    giveBrain(t.world, second, { behaviour: 'guard' });
    t.world.step();
    t.change('unaware', 'timeout');
    t.change('unaware', 'timeout', second);
    t.change('unaware', 'timeout');
    expect(t.barks.map((b) => b.entity)).toEqual([t.guard, second]);
  });

  it('a table’s urgent states bark through the cooldown and restart it', () => {
    const urgent = { ...TABLE, id: 'urgent', urgent: ['suspicious'] } as unknown as BarkTableEntry;
    const t = setup(7, urgent);
    t.change('unaware', 'timeout');
    t.change('suspicious', 'timeout');
    expect(t.barks.map((b) => b.to)).toEqual(['unaware', 'suspicious']);
    expect(t.brain().barkedTick).toBe(t.barks[1]?.tick);
    // Other states still wait, counting from the urgent bark.
    t.change('unaware', 'timeout');
    expect(t.barks).toHaveLength(2);
  });

  it('AC-3: a bark 40 m away is beyond a 20 m hearing range; one inside it is heard', () => {
    const speaker = { x: 0, y: 0, z: 0 };
    expect(barkAudible(speaker, { x: 0, y: 0, z: 40 }, 20)).toBe(false);
    expect(barkAudible(speaker, { x: 24, y: 0, z: 32 }, 20)).toBe(false);
    expect(barkAudible(speaker, { x: 0, y: 0, z: 20 }, 20)).toBe(true);
    expect(barkAudible(speaker, { x: 3, y: 1, z: -4 }, 20)).toBe(true);
    // Height counts: a guard 25 m overhead is out of earshot.
    expect(barkAudible(speaker, { x: 0, y: 25, z: 0 }, 20)).toBe(false);
  });

  it('falls back to the bare state, and says nothing with no lines, no table or no brain', () => {
    const t = setup(7, QUIET_TABLE);
    // suspicious.struck is not in the table: the bare `suspicious` list answers.
    t.change('suspicious', 'event:damaged-by-unseen');
    expect(t.barks.at(-1)).toMatchObject({ key: 'suspicious', cause: 'struck', text: 'Hm.' });
    // No `alerted` lines at all.
    t.change('alerted', 'event:damaged-by-unseen');
    expect(t.barks).toHaveLength(1);
    const table = t.tables.get('guard');
    expect(table && barkKey(table, 'unaware', 'timeout')).toBe('unaware.timeout');
    expect(table && barkKey(table, 'unaware', 'done')).toBeUndefined();
    // A behaviour without a table, and an entity without a brain.
    const brain = { ...t.brain(), behaviour: 'villager' };
    const change = { tick: 0, entity: t.guard, from: 'unaware', to: 'suspicious', cause: 'leash' };
    expect(selectBark(t.world, t.tables, brain, change as AlertStateChange)).toBeUndefined();
    t.change('suspicious', 'timeout', t.world.spawn());
    expect(t.barks).toHaveLength(1);
    // Uninstalled, changes are silent.
    t.uninstall();
    t.change('suspicious', 'event:damaged-by-unseen');
    expect(t.barks).toHaveLength(1);
  });

  it('works out the bark cause from the machine’s cause and what the creature perceived', () => {
    const t = setup();
    const brain = t.brain();
    expect(barkCause('timeout', brain)).toBe('timeout');
    expect(barkCause('leash', brain)).toBe('leash');
    expect(barkCause('event:damaged-by-unseen', brain)).toBe('struck');
    expect(barkCause('event:ally-alarm', brain)).toBe('warned');
    expect(barkCause('event:ally-shout', brain)).toBe('warned');
    expect(barkCause('event:ally-signal', brain)).toBe('warned');
    expect(barkCause('event:contraband-witnessed', brain)).toBe('witnessed');
    expect(barkCause('input:targetLostS', brain)).toBe('lost');
    expect(barkCause('input:targetUnreachableS', brain)).toBe('lost');
    expect(barkCause('done:seek', brain)).toBe('done');
    expect(barkCause('failed:seek', brain)).toBe('failed');
    // Nothing on record: it sensed something.
    expect(barkCause('input:awareness', brain)).toBe('sensed');
    // A special sense is neither sight nor hearing.
    const sensing = setup();
    sensing.sense('life-sense');
    expect(barkCause('input:awareness', sensing.brain())).toBe('sensed');
    const seeing = setup();
    seeing.sense('sight');
    seeing.run(2);
    expect(seeing.barks[0]).toMatchObject({ key: 'suspicious.saw', cause: 'saw' });
    // Seeing its target now wins over what it last heard.
    const hearing = setup();
    hearing.sense('hearing');
    expect(barkCause('input:targetVisible', hearing.brain())).toBe('heard');
    hearing.brain().blackboard.targetVisible = true;
    expect(barkCause('input:targetVisible', hearing.brain())).toBe('saw');
  });

  it('names which way an alert change moved, for the stingers', () => {
    expect(alertShift('unaware', 'suspicious')).toBe('escalated');
    expect(alertShift('suspicious', 'alerted')).toBe('escalated');
    expect(alertShift('searching', 'alerted')).toBe('escalated');
    expect(alertShift('alerted', 'combat')).toBe('escalated');
    // Standing down from Alerted or Combat to something calmer than Alerted: the trail is lost.
    expect(alertShift('alerted', 'searching')).toBe('lost');
    expect(alertShift('combat', 'searching')).toBe('lost');
    expect(alertShift('combat', 'unaware')).toBe('lost');
    // Combat back to Alerted still has its quarry in mind; calming from lower states is just calm.
    expect(alertShift('combat', 'alerted')).toBe('relaxed');
    expect(alertShift('searching', 'unaware')).toBe('relaxed');
    expect(alertShift('suspicious', 'unaware')).toBe('relaxed');
    expect(alertShift('alerted', 'alerted')).toBe('relaxed');
    // Calmest first, as content's ALERT_STATES: each next state is an escalation.
    const order: AlertState[] = [
      'unaware',
      'suspicious',
      'investigating',
      'searching',
      'alerted',
      'combat',
    ];
    for (let i = 1; i < order.length; i++) {
      const [calmer, sharper] = [order[i - 1], order[i]];
      if (calmer === undefined || sharper === undefined) throw new Error('no state');
      expect(alertShift(calmer, sharper)).toBe('escalated');
    }
  });
});
