import { describe, expect, it } from 'vitest';
import { gameContentSources } from './game-content.ts';
import { ContentLoadError, loadContent, type ContentSource } from './loader.ts';
import { checkSceneDoorBars, checkSceneSignals } from './mechanism-checks.ts';
import { contentChecks, contentTypes } from './registry.ts';
import { ContentRef } from './schema.ts';

const file = (path: string, json: unknown): ContentSource => ({ path, text: JSON.stringify(json) });

function loadIssues(extra: readonly ContentSource[]): string[] {
  try {
    loadContent(contentTypes, [...gameContentSources(), ...extra], contentChecks);
  } catch (error) {
    if (!(error instanceof ContentLoadError)) throw error;
    return error.issues.map((i) => `${i.file}#${i.pointer}: ${i.message}`);
  }
  return [];
}

const scene = (signals: unknown) =>
  file('src/content/data/scene/wired.json', {
    id: 'wired',
    name: 'Wired',
    camera: { position: [0, 5, -5], target: [0, 0, 0] },
    placements: [{ piece: 'floor', at: [0, 0, 0] }],
    spawns: [
      { id: 'north-gate', at: [0, 0, 5], door: { profile: 'portcullis' } },
      { id: 'lever', at: [1, 0, 4], switch: { kind: 'lever' } },
    ],
    signals,
  });

describe('scene signal checks (mw-e03.18)', () => {
  it('reports every name a placed graph binds that is not a spawn of the scene', () => {
    expect(loadIssues([scene([{ graph: 'mechanism-room', bindings: {} }])])).toEqual([
      'src/content/data/scene/wired.json#/signals/0: scene:wired places signal graph "mechanism-room", whose "north-lever" binds spawn "north-lever", which the scene does not have',
      'src/content/data/scene/wired.json#/signals/0: scene:wired places signal graph "mechanism-room", whose "east-button" binds spawn "east-button", which the scene does not have',
      'src/content/data/scene/wired.json#/signals/0: scene:wired places signal graph "mechanism-room", whose "east-door" binds spawn "east-door", which the scene does not have',
      'src/content/data/scene/wired.json#/signals/0: scene:wired places signal graph "mechanism-room", whose "floor-crank" binds spawn "floor-crank", which the scene does not have',
      'src/content/data/scene/wired.json#/signals/0: scene:wired places signal graph "mechanism-room", whose "trapdoor" binds spawn "trapdoor", which the scene does not have',
    ]);
  });

  it('leaves a missing graph to the reference check', () => {
    expect(loadIssues([scene([{ graph: 'no-such-graph' }])])).toEqual([
      expect.stringContaining('no-such-graph'),
    ]);
  });

  it('skips a graph the content does not have (the reference check reports it)', () => {
    const value = {
      id: 'wired',
      spawns: [],
      signals: [{ graph: new ContentRef('signal-graph', 'missing'), bindings: {} }],
    };
    expect(checkSceneSignals([{ type: 'scene', file: 'wired.json', value }])).toEqual([]);
  });

  it('accepts renamed bindings', () => {
    const graph = file('src/content/data/signal-graph/gate.json', {
      id: 'gate',
      name: 'Gate',
      notes: 'Test.',
      nodes: [
        { id: 'pull', kind: 'lever', entity: 'gate-lever' },
        { id: 'gate', kind: 'receiver', receiver: 'door', entity: 'north-gate' },
      ],
      wires: [{ from: 'pull', to: 'gate' }],
    });
    expect(
      loadIssues([graph, scene([{ graph: 'gate', bindings: { 'gate-lever': 'lever' } }])]),
    ).toEqual([]);
  });

  it('reports a checkpoint that is not a volume node of its graph (mw-e01.4)', () => {
    const graph = file('src/content/data/signal-graph/gate.json', {
      id: 'gate',
      name: 'Gate',
      notes: 'Test.',
      nodes: [
        {
          id: 'step',
          kind: 'volume',
          shape: { kind: 'sphere', center: { x: 0, y: 0, z: 0 }, radius: 1 },
        },
        { id: 'pull', kind: 'lever', entity: 'lever' },
        { id: 'gate', kind: 'receiver', receiver: 'door', entity: 'north-gate' },
      ],
      wires: [
        { from: 'pull', to: 'gate' },
        { from: 'step.enter', to: 'gate' },
      ],
    });
    expect(loadIssues([graph, scene([{ graph: 'gate', checkpoints: ['step'] }])])).toEqual([]);
    expect(
      loadIssues([graph, scene([{ graph: 'gate', checkpoints: ['step', 'pull', 'nowhere'] }])]),
    ).toEqual([
      'src/content/data/scene/wired.json#/signals/0/checkpoints/1: scene:wired marks "pull" of signal graph "gate" as a checkpoint, but the graph has no volume "pull"',
      'src/content/data/scene/wired.json#/signals/0/checkpoints/2: scene:wired marks "nowhere" of signal graph "gate" as a checkpoint, but the graph has no volume "nowhere"',
    ]);
  });
  it('mw-e42.6: a receiver bound to a lift must name one of its stops, or a direction', () => {
    const shaft = (keys: readonly (string | undefined)[]) => [
      file('src/content/data/signal-graph/shaft.json', {
        id: 'shaft',
        name: 'Shaft',
        notes: 'Test.',
        nodes: [
          { id: 'call', kind: 'button', entity: 'call' },
          ...keys.map((key, at) => ({
            id: `to-${String(at)}`,
            kind: 'receiver',
            receiver: 'mechanism',
            entity: 'cage',
            ...(key !== undefined && { key }),
          })),
          { id: 'reset', kind: 'receiver', receiver: 'mechanism', entity: 'call', key: 'attic' },
        ],
        wires: [
          ...keys.map((_, at) => ({ from: 'call', to: `to-${String(at)}` })),
          { from: 'call', to: 'reset' },
        ],
      }),
      file('src/content/data/scene/wired.json', {
        id: 'wired',
        name: 'Wired',
        camera: { position: [0, 5, -5], target: [0, 0, 0] },
        placements: [{ piece: 'floor', at: [0, 0, 0] }],
        spawns: [
          { id: 'call', at: [1, 0, 4], switch: { kind: 'button' } },
          {
            id: 'cage',
            at: [0, 0, 0],
            lift: {
              piece: 'floor',
              speed: 1,
              stops: [
                { id: 'pit', height: 0 },
                { id: 'lamp', height: 4 },
              ],
            },
          },
        ],
        signals: [{ graph: 'shaft' }],
      }),
    ];
    expect(loadIssues(shaft(['pit', 'lamp', 'up', 'down', 'next', undefined]))).toEqual([]);
    expect(loadIssues(shaft(['pit', 'attic']))).toEqual([
      'src/content/data/scene/wired.json#/signals/0: scene:wired places signal graph "shaft", whose "to-1" calls lift "cage" to "attic", which is not one of its stops',
    ]);
  });
});

describe('barred door checks (mw-e42.3)', () => {
  const barred = (spawns: unknown) =>
    file('src/content/data/scene/barred.json', {
      id: 'barred',
      name: 'Barred',
      camera: { position: [0, 5, -5], target: [0, 0, 0] },
      placements: [{ piece: 'floor', at: [0, 0, 0] }],
      spawns,
    });
  const door = (id: string, yaw: number, face: string, profile = 'wooden-door') => ({
    id,
    at: [0, 0, 0],
    yaw,
    door: { profile, bar: { face } },
  });

  it('AC-6: a bar on a face that is not one of the door’s two faces fails validation', () => {
    expect(
      loadIssues([
        barred([
          door('a', 0, 'east'),
          door('b', 90, 'north'),
          door('c', 180, 'above'),
          door('d', 270, 'south'),
          door('hatch', 0, 'north', 'trapdoor'),
        ]),
      ]),
    ).toEqual([
      'src/content/data/scene/barred.json#/spawns/0/door/bar/face: scene:barred bars door "a" on its east face, but its faces are north and south',
      'src/content/data/scene/barred.json#/spawns/1/door/bar/face: scene:barred bars door "b" on its north face, but its faces are east and west',
      'src/content/data/scene/barred.json#/spawns/2/door/bar/face: scene:barred bars door "c" on its above face, but its faces are south and north',
      'src/content/data/scene/barred.json#/spawns/3/door/bar/face: scene:barred bars door "d" on its south face, but its faces are west and east',
      'src/content/data/scene/barred.json#/spawns/4/door/bar/face: scene:barred bars door "hatch" on its north face, but its faces are above and below',
    ]);
  });

  it('AC-6: a bar on either face of the door passes, whatever its yaw or kind', () => {
    expect(
      loadIssues([
        barred([
          door('a', 0, 'north'),
          door('b', 0, 'south'),
          door('c', 90, 'east'),
          door('d', 270, 'east'),
          door('e', 180, 'north'),
          door('hatch', 90, 'below', 'trapdoor'),
          { id: 'plain', at: [0, 0, 0], door: { profile: 'wooden-door' } },
          { id: 'marker', at: [0, 0, 0] },
        ]),
      ]),
    ).toEqual([]);
  });

  it('AC-6: a face that is no face at all, or a bar on a door that starts open, fails the schema', () => {
    const unknown = loadIssues([barred([door('a', 0, 'front')])]);
    expect(unknown).toHaveLength(1);
    expect(unknown[0]).toContain('/spawns/0/door/bar/face');
    const open = loadIssues([
      barred([
        {
          id: 'b',
          at: [0, 0, 0],
          door: { profile: 'wooden-door', state: 'open', bar: { face: 'north' } },
        },
      ]),
    ]);
    expect(open).toHaveLength(1);
    expect(open[0]).toContain('spawn "b" is barred but starts open: a bar holds a shut door');
  });

  it('AC-2: the fact a bar sets must be declared', () => {
    const withFact = (fact: string) =>
      barred([
        { id: 'a', at: [0, 0, 0], door: { profile: 'wooden-door', bar: { face: 'north', fact } } },
      ]);
    expect(loadIssues([withFact('mechanism-room.bar-lifted')])).toEqual([]);
    expect(loadIssues([withFact('barred.no-such-fact')])).toEqual([
      'src/content/data/scene/barred.json#/spawns/0/door/bar/fact: scene:barred names undeclared fact "barred.no-such-fact": declare it in src/content/data/fact/',
    ]);
  });

  it('leaves a door profile the content does not have to the reference check', () => {
    const value = {
      id: 'barred',
      spawns: [
        {
          id: 'a',
          yaw: 0,
          door: { profile: new ContentRef('door', 'missing'), bar: { face: 'east' } },
        },
      ],
    };
    expect(checkSceneDoorBars([{ type: 'scene', file: 'barred.json', value }])).toEqual([]);
  });

  it('the mechanism room’s barred door is barred on its north face and names its fact', () => {
    const content = loadContent(contentTypes, gameContentSources(), contentChecks);
    const spawn = content.get('scene', 'mechanism-room').spawns.find((s) => s.id === 'barred-door');
    expect(spawn?.door?.bar).toEqual({ face: 'north', fact: 'mechanism-room.bar-lifted' });
  });
});
