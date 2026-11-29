// The play harness's input script (mw-e33.18): a JSON file of timed steps that `pnpm play` runs
// against a scene. Validation is here; a bad script fails before a browser starts, naming the step.
//
// Steps run in order. Time only passes in `wait`, `waitFor`, `press`, `click` and `console` steps;
// everything else happens on the sim tick the script has reached.
import { z } from 'zod';

const ticks = z.number().int().min(1).max(36_000);
const unit = z.number().min(0).max(1);
const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const OPS = ['==', '!=', '<', '<=', '>', '>=', 'includes', 'exists'] as const;
export type Op = (typeof OPS)[number];

/** A test on one probe: `probe` is a name from the script's `probes` or a path (see probes.ts). */
const condition = z
  .strictObject({ probe: z.string().min(1), op: z.enum(OPS), value: scalar.optional() })
  .refine((c) => c.op === 'exists' || c.value !== undefined, {
    message: 'value is required unless op is "exists"',
  });
export type Condition = z.infer<typeof condition>;

const button = z.enum(['left', 'right', 'middle']);

const STEP_SCHEMAS = {
  /** Holds or lets go of a key (KeyboardEvent.code: "KeyW", "Space", "ShiftLeft"). */
  key: z.strictObject({
    do: z.literal('key'),
    code: z.string().min(1),
    action: z.enum(['down', 'up']),
  }),
  /** Presses a key for `holdTicks` sim ticks (default 2). */
  press: z.strictObject({
    do: z.literal('press'),
    code: z.string().min(1),
    holdTicks: ticks.default(2),
  }),
  /** Holds or lets go of a mouse button. */
  mouse: z.strictObject({ do: z.literal('mouse'), button, action: z.enum(['down', 'up']) }),
  /** Clicks a mouse button (default left), held for `holdTicks` sim ticks (default 2). */
  click: z.strictObject({
    do: z.literal('click'),
    button: button.default('left'),
    holdTicks: ticks.default(2),
  }),
  /** Mouse look: moves the mouse by dx, dy counts (0.003 rad a count; +dx turns right). */
  look: z.strictObject({
    do: z.literal('look'),
    dx: z.number().default(0),
    dy: z.number().default(0),
  }),
  /** Lets `ticks` sim ticks pass. */
  wait: z.strictObject({ do: z.literal('wait'), ticks }),
  /** Lets sim ticks pass until the condition holds; fails the run after `timeoutTicks`. */
  waitFor: z.strictObject({
    do: z.literal('waitFor'),
    until: condition,
    timeoutTicks: ticks,
  }),
  /** Adds a frame to the contact sheet now, between the regular samples, with a label. */
  snapshot: z.strictObject({ do: z.literal('snapshot'), label: z.string().max(40).optional() }),
  /** Runs one debug-console line (the scene needs the console: the sandbox, or `"query": "debug=1"`). */
  console: z.strictObject({ do: z.literal('console'), command: z.string().min(1) }),
  /** Runs `steps` up to `times` times, stopping early once `until` holds (checked before each round). */
  repeat: z.strictObject({
    do: z.literal('repeat'),
    times: z.number().int().min(1).max(1000),
    until: condition.optional(),
    steps: z.array(z.unknown()).min(1),
  }),
} as const;

type StepKind = keyof typeof STEP_SCHEMAS;
type Parsed<K extends StepKind> = z.infer<(typeof STEP_SCHEMAS)[K]>;
export type RepeatStep = Omit<Parsed<'repeat'>, 'steps'> & { steps: Step[] };
export type Step =
  | Parsed<'key'>
  | Parsed<'press'>
  | Parsed<'mouse'>
  | Parsed<'click'>
  | Parsed<'look'>
  | Parsed<'wait'>
  | Parsed<'waitFor'>
  | Parsed<'snapshot'>
  | Parsed<'console'>
  | RepeatStep;

const header = z.strictObject({
  /** What the run shows, for summary.md. */
  description: z.string().optional(),
  /** Scene id (`?scene=<id>`); `--scene` on the command line wins. */
  scene: z.string().min(1).optional(),
  /** Extra URL query, e.g. "debug=1". */
  query: z.string().default(''),
  viewport: z
    .strictObject({
      width: z.number().int().min(320).max(1920),
      height: z.number().int().min(240).max(1080),
    })
    .default({ width: 1280, height: 720 }),
  /** A frame is sampled every this many sim ticks (the sim runs 60 a second). */
  sampleEveryTicks: ticks.default(12),
  /** The run fails once it has used this many sim ticks. */
  maxTicks: ticks.default(3600),
  /** Where the page publishes the sim tick: `<#app data key>.<field>`. */
  tickProbe: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9]*\.[A-Za-z][A-Za-z0-9]*$/, 'must be "<key>.<field>"')
    .default('player.tick'),
  /** Clicks the game to take pointer lock before the first step (mouse look and attacks need it). */
  takeControl: z.boolean().default(true),
  /** Named probes recorded with every sampled frame: name → path into the page's published state. */
  probes: z.record(z.string().min(1), z.string().min(1)).default({}),
  /** Settings merged over the defaults before the page loads (captions are on unless set here). */
  settings: z.record(z.string(), z.unknown()).default({}),
  sheet: z
    .strictObject({
      columns: z.number().int().min(1).max(8).default(3),
      rows: z.number().int().min(1).max(8).default(4),
      tileWidth: z.number().int().min(120).max(960).default(512),
      /** Probe names printed on each tile's label after the time. */
      label: z.array(z.string().min(1)).default([]),
      /** The part of the frame the tiles (and the GIF) show, as fractions of the frame: a zoom. */
      crop: z
        .strictObject({ x: unit, y: unit, width: unit.gt(0), height: unit.gt(0) })
        .refine((c) => c.x + c.width <= 1 && c.y + c.height <= 1, {
          message: 'must lie inside the frame',
        })
        .default({ x: 0, y: 0, width: 1, height: 1 }),
    })
    .default({
      columns: 3,
      rows: 4,
      tileWidth: 512,
      label: [],
      crop: { x: 0, y: 0, width: 1, height: 1 },
    }),
  steps: z.array(z.unknown()).min(1),
});

export type PlayScript = Omit<z.infer<typeof header>, 'steps'> & { steps: Step[] };

export type ParseResult = { ok: true; script: PlayScript } | { ok: false; errors: string[] };

function issueText(issue: z.core.$ZodIssue): string {
  const path = issue.path.map(String).join('.');
  return path === '' ? issue.message : `${path}: ${issue.message}`;
}

function parseSteps(raw: readonly unknown[], prefix: string, errors: string[]): Step[] {
  const steps: Step[] = [];
  raw.forEach((entry, i) => {
    const index = `${prefix}${String(i)}`;
    const kind: unknown =
      typeof entry === 'object' && entry !== null ? (entry as { do?: unknown }).do : undefined;
    if (typeof kind !== 'string') {
      errors.push(`step ${index}: missing "do" (one of ${Object.keys(STEP_SCHEMAS).join(', ')})`);
      return;
    }
    if (!Object.hasOwn(STEP_SCHEMAS, kind)) {
      errors.push(
        `step ${index}: unknown step type "${kind}" (one of ${Object.keys(STEP_SCHEMAS).join(', ')})`,
      );
      return;
    }
    const parsed = STEP_SCHEMAS[kind as StepKind].safeParse(entry);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        errors.push(`step ${index} (${kind}): ${issueText(issue)}`);
      return;
    }
    const step = parsed.data;
    steps.push(
      step.do === 'repeat' ? { ...step, steps: parseSteps(step.steps, `${index}.`, errors) } : step,
    );
  });
  return steps;
}

/** Validates a parsed JSON document as a play script; every error names its step index and reason. */
export function parsePlayScript(doc: unknown): ParseResult {
  const parsed = header.safeParse(doc);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map(issueText) };
  const errors: string[] = [];
  const steps = parseSteps(parsed.data.steps, '', errors);
  for (const name of parsed.data.sheet.label) {
    if (!Object.hasOwn(parsed.data.probes, name))
      errors.push(`sheet.label: "${name}" is not in probes`);
  }
  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, script: { ...parsed.data, steps } };
}
