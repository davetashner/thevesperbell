import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePlayScript } from './script';

const errorsOf = (doc: unknown): string[] => {
  const parsed = parsePlayScript(doc);
  return parsed.ok ? [] : parsed.errors;
};

describe('play script validation', () => {
  it('AC-1: an unknown step type fails with the step index and the reason', () => {
    const errors = errorsOf({
      steps: [{ do: 'wait', ticks: 5 }, { do: 'jump' }, { ticks: 3 }, 'wait'],
    });
    expect(errors).toEqual([
      expect.stringMatching(/^step 1: unknown step type "jump" \(one of key, press, .*repeat\)$/),
      expect.stringMatching(/^step 2: missing "do"/),
      expect.stringMatching(/^step 3: missing "do"/),
    ]);
  });

  it('AC-1: a missing or wrong field fails with the step index, the step type and the field', () => {
    const errors = errorsOf({
      steps: [
        { do: 'wait' },
        { do: 'key', code: 'KeyW', action: 'hold' },
        { do: 'waitFor', until: { probe: 'player.tick', op: '>' }, timeoutTicks: 10 },
        { do: 'wait', ticks: 5, extra: true },
      ],
    });
    expect(errors).toHaveLength(4);
    expect(errors[0]).toMatch(/^step 0 \(wait\): ticks: /);
    expect(errors[1]).toMatch(/^step 1 \(key\): action: /);
    expect(errors[2]).toBe('step 2 (waitFor): until: value is required unless op is "exists"');
    expect(errors[3]).toMatch(/^step 3 \(wait\): .*extra/);
  });

  it('AC-1: a bad step inside a repeat is named by its path', () => {
    const errors = errorsOf({
      steps: [
        { do: 'wait', ticks: 1 },
        {
          do: 'repeat',
          times: 2,
          steps: [{ do: 'click' }, { do: 'repeat', times: 1, steps: [{ do: 'nope' }] }],
        },
      ],
    });
    expect(errors).toEqual([expect.stringMatching(/^step 1\.1\.0: unknown step type "nope"/)]);
  });

  it('rejects a document without steps, a bad header field and a label that is not a probe', () => {
    expect(errorsOf({})[0]).toMatch(/^steps: /);
    expect(errorsOf('nope')).toHaveLength(1);
    expect(errorsOf({ steps: [{ do: 'wait', ticks: 1 }], tickProbe: 'player' })).toEqual([
      'tickProbe: must be "<key>.<field>"',
    ]);
    expect(
      errorsOf({
        steps: [{ do: 'wait', ticks: 1 }],
        sheet: { crop: { x: 0.5, y: 0, width: 0.6, height: 1 } },
      }),
    ).toEqual(['sheet.crop: must lie inside the frame']);
    expect(errorsOf({ steps: [{ do: 'wait', ticks: 1 }], sheet: { label: ['stamina'] } })).toEqual([
      'sheet.label: "stamina" is not in probes',
    ]);
  });

  it('fills in the defaults and keeps nested steps', () => {
    const parsed = parsePlayScript({
      scene: 'testbed',
      probes: { x: 'player.position.x' },
      sheet: { label: ['x'] },
      steps: [
        { do: 'press', code: 'Space' },
        { do: 'click' },
        { do: 'look', dx: 10 },
        { do: 'snapshot' },
        { do: 'console', command: 'god on' },
        { do: 'mouse', button: 'right', action: 'down' },
        { do: 'waitFor', until: { probe: 'x', op: 'exists' }, timeoutTicks: 5 },
        {
          do: 'repeat',
          times: 2,
          until: { probe: 'x', op: '>', value: 1 },
          steps: [{ do: 'wait', ticks: 2 }],
        },
      ],
    });
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    const { script } = parsed;
    expect(script).toMatchObject({
      scene: 'testbed',
      query: '',
      viewport: { width: 1280, height: 720 },
      sampleEveryTicks: 12,
      maxTicks: 3600,
      tickProbe: 'player.tick',
      takeControl: true,
      settings: {},
      sheet: {
        columns: 3,
        rows: 4,
        tileWidth: 512,
        label: ['x'],
        crop: { x: 0, y: 0, width: 1, height: 1 },
      },
    });
    expect(script.steps[0]).toEqual({ do: 'press', code: 'Space', holdTicks: 2 });
    expect(script.steps[1]).toEqual({ do: 'click', button: 'left', holdTicks: 2 });
    expect(script.steps[2]).toEqual({ do: 'look', dx: 10, dy: 0 });
    expect(script.steps[7]).toMatchObject({ do: 'repeat', steps: [{ do: 'wait', ticks: 2 }] });
    expect(parsePlayScript({ steps: [{ do: 'wait', ticks: 1 }] })).toMatchObject({
      ok: true,
      script: { sheet: { columns: 3 } },
    });
  });

  // Every script in examples/ is checked, whatever it is called: a PR that adds one (as each
  // player-facing PR is asked to) must not have to edit a list here, where they would all collide.
  it('the example scripts are valid and name their scene', () => {
    const dir = join(import.meta.dirname, 'examples');
    const files = readdirSync(dir).filter((file) => file.endsWith('.json'));
    expect(files).toEqual(expect.arrayContaining(['combat-exhaust.json', 'stealth-alert.json']));
    for (const file of files) {
      const parsed = parsePlayScript(JSON.parse(readFileSync(join(dir, file), 'utf8')));
      expect(parsed, file).toMatchObject({ ok: true });
      expect(parsed.ok && parsed.script.scene, file).toBeTruthy();
    }
  });
});
