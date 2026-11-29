// Probe paths and conditions for the play harness (mw-e33.18). The game publishes its state for
// tests on #app as data attributes, most of them JSON (data-player, data-ai, data-frame-data …).
// A probe path picks one value out of that: `<key>.<segment>.<segment>…`, where the key is the
// attribute's dataset name (data-frame-data → frameData), a segment is a field name or an array
// index, and `field=value` picks the first array element whose field has that value:
//
//   player.position.x          frameData.fighters.role=player.phase          ai.agents.0.state
//
// What the game only shows in its HUD is read from the page instead: `dom:<css selector>@<attribute>`
// (or `dom:<css selector>` for the element's text), e.g. the stamina bar's aria-valuenow.
import type { Condition } from './script.ts';

/** What the page reports: #app's data attributes (dataset name → raw string) and `dom:` probes. */
export type Dataset = Readonly<Record<string, string>>;

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

export function isDomProbe(path: string): boolean {
  return path.startsWith('dom:');
}

/** The value at `path` in the page's published state; undefined when any part is missing. */
export function readProbe(dataset: Dataset, path: string): unknown {
  const dom = isDomProbe(path);
  const [key = '', ...segments] = dom ? [path] : path.split('.');
  const raw = dataset[key];
  if (raw === undefined) return undefined;
  let value = parse(raw);
  for (const segment of segments) {
    if (typeof value !== 'object' || value === null) return undefined;
    const eq = segment.indexOf('=');
    if (eq > 0 && Array.isArray(value)) {
      const field = segment.slice(0, eq);
      const want = segment.slice(eq + 1);
      value = value.find(
        (item: unknown) =>
          typeof item === 'object' &&
          item !== null &&
          String((item as Record<string, unknown>)[field]) === want,
      );
    } else {
      value = (value as Record<string, unknown>)[segment];
    }
  }
  return value;
}

/** Reads the script's named probes; a missing value is recorded as null. */
export function readProbes(
  dataset: Dataset,
  probes: Readonly<Record<string, string>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(probes).map(([name, path]) => [name, readProbe(dataset, path) ?? null]),
  );
}

/** Whether `condition` holds on `value` (the probe's current value). */
export function holds(condition: Pick<Condition, 'op' | 'value'>, value: unknown): boolean {
  const want = condition.value;
  switch (condition.op) {
    case 'exists':
      return value !== undefined && value !== null;
    case '==':
      return value === want;
    case '!=':
      return value !== want;
    case 'includes':
      return (typeof value === 'string' || Array.isArray(value)) && value.includes(want as never);
    default: {
      if (typeof value !== 'number' || typeof want !== 'number') return false;
      if (condition.op === '<') return value < want;
      if (condition.op === '<=') return value <= want;
      if (condition.op === '>') return value > want;
      return value >= want;
    }
  }
}

/** A short text for a probe value on a tile label or in a failure message. */
export function showValue(value: unknown): string {
  if (typeof value === 'number') return String(Math.round(value * 100) / 100);
  if (typeof value === 'string') return value;
  return value === undefined ? 'undefined' : JSON.stringify(value);
}
