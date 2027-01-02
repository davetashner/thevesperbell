// CLI for pnpm assets:validate (mw-e37.2): runs all asset checks, writes JSON/Markdown reports and
// $GITHUB_STEP_SUMMARY, and exits 1 when any unwaived violation is found.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { formatJsonReport, formatMarkdownReport } from './report.ts';
import type { WaiverEntry } from './types.ts';
import { validateAssets } from './validator.ts';
import { parseWaivers } from './waivers.ts';

export const USAGE = `Usage: pnpm assets:validate [options]

Checks naming, source/runtime mirroring, assets/CREDITS.md licences and fields, glTF §13.2 budgets,
runtime texture power-of-two + KTX2, filled prompt verbatim preambles, and owner approvals.

Options:
  --json <path>      write JSON validation report to <path>
  --markdown <path>  write Markdown validation report to <path>
  --waivers <path>   load waivers from a custom JSON file
  --strict           ignore all waivers and fail on every violation
  -h, --help         show this help`;

export interface ValidatorCliIo {
  readonly root: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  log(line: string): void;
  error(line: string): void;
}

export const defaultValidatorIo: ValidatorCliIo = {
  root: process.cwd(),
  env: process.env,
  log: (line) => {
    console.log(line);
  },
  error: (line) => {
    console.error(line);
  },
};

function writeOutput(root: string, path: string, content: string): void {
  const full = path.startsWith('/') ? path : join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

/** Runs pnpm assets:validate; returns 0 when clean, 1 on violations or usage errors. */
export async function runValidateCli(
  argv: readonly string[],
  io: ValidatorCliIo = defaultValidatorIo,
): Promise<number> {
  try {
    const { values } = parseArgs({
      args: [...argv],
      allowPositionals: false,
      options: {
        json: { type: 'string' },
        markdown: { type: 'string' },
        waivers: { type: 'string' },
        strict: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
    if (values.help) {
      io.log(USAGE);
      return 0;
    }

    let waivers: readonly WaiverEntry[] | undefined;
    if (values.waivers !== undefined) {
      const full = values.waivers.startsWith('/') ? values.waivers : join(io.root, values.waivers);
      waivers = parseWaivers(readFileSync(full, 'utf8'));
    }

    const report = await validateAssets(io.root, {
      strict: values.strict,
      ...(waivers === undefined ? {} : { waivers }),
    });
    const markdown = formatMarkdownReport(report);

    if (values.json !== undefined) {
      writeOutput(io.root, values.json, formatJsonReport(report));
    }
    if (values.markdown !== undefined) {
      writeOutput(io.root, values.markdown, markdown);
    }
    const stepSummary = io.env['GITHUB_STEP_SUMMARY'];
    if (stepSummary !== undefined && stepSummary !== '') {
      appendFileSync(stepSummary, markdown);
    }

    for (const issue of report.issues) {
      io.error(`[${issue.rule}] ${issue.message}`);
    }
    const s = report.summary;
    io.log(
      `assets:validate: ${String(s.runtimeAssets)} runtime assets (${String(s.finals)} final, ${String(s.placeholders)} placeholder), ${String(s.modelsChecked)} models, ${String(s.texturesChecked)} textures, ${String(s.promptsChecked)} prompts, ${String(s.errors)} error(s), ${String(s.waived)} waived`,
    );
    return report.ok ? 0 : 1;
  } catch (error) {
    io.error(`assets:validate: ${(error as Error).message}`);
    return 1;
  }
}
