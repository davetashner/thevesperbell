import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultValidatorIo, runValidateCli, USAGE, type ValidatorCliIo } from './cli.ts';

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'assets-validate-cli-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

function makeIo(root: string, env: Record<string, string | undefined> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const io: ValidatorCliIo = {
    root,
    env,
    log: (line) => out.push(line),
    error: (line) => err.push(line),
  };
  return { io, out, err };
}

describe('pnpm assets:validate CLI & CI integration', () => {
  const origArgv = process.argv;
  afterEach(() => {
    process.argv = origArgv;
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  it('prints usage with --help and fails cleanly on invalid flags', async () => {
    const { io, out, err } = makeIo(process.cwd());
    expect(await runValidateCli(['--help'], io)).toBe(0);
    expect(out).toEqual([USAGE]);
    expect(err).toEqual([]);

    const bad = makeIo(process.cwd());
    expect(await runValidateCli(['--unknown-flag'], bad.io)).toBe(1);
    expect(bad.err[0]).toMatch(/Unknown option/);
  });

  it('AC-5: fails on an invalid asset, writes JSON + Markdown report artifacts and $GITHUB_STEP_SUMMARY, and is wired in ci.yml', async () => {
    const ciYaml = readFileSync('.github/workflows/ci.yml', 'utf8');
    expect(ciYaml).toContain('name: assets:validate');
    expect(ciYaml).toContain('pnpm assets:validate');
    expect(ciYaml).toContain('--markdown build-report/asset-validation.md');
    expect(ciYaml).toContain('name: asset-validation-report');
    expect(ciYaml).toContain('if: always()');

    const root = makeRepo({
      'assets/CREDITS.md': `# Credits\n\n| Asset id | Type | Source | Tier | Date | Licence | Terms / URL | Author / attribution | Prompt file | Placeholder |\n|---|---|---|---|---|---|---|---|---|---|\n`,
      'public/assets/model/Model_Minotaur.glb': 'corrupt',
      'custom-waivers.json': JSON.stringify({ waivers: [] }),
    });
    const absJson = join(root, 'abs-out/report.json');
    const summaryPath = join(root, 'step-summary.md');
    const { io, err } = makeIo(root, { GITHUB_STEP_SUMMARY: summaryPath });

    const code = await runValidateCli(
      [
        '--json',
        absJson,
        '--markdown',
        'build-report/asset-validation.md',
        '--waivers',
        'custom-waivers.json',
      ],
      io,
    );
    expect(code).toBe(1);
    expect(err.some((l) => l.includes('Model_Minotaur'))).toBe(true);

    const md = readFileSync(join(root, 'build-report/asset-validation.md'), 'utf8');
    expect(md).toContain('# Asset Validation Report');
    expect(md).toContain('**Status:** FAILED');
    expect(md).toContain('Model_Minotaur');
    expect(readFileSync(summaryPath, 'utf8')).toBe(md);
    const json = JSON.parse(readFileSync(absJson, 'utf8')) as { ok: boolean; summary: { errors: number } };
    expect(json.ok).toBe(false);
    expect(json.summary.errors).toBeGreaterThan(0);

    // Also test absolute --waivers path and --strict mode.
    const absWaivers = join(root, 'custom-waivers.json');
    const strictRun = makeIo(root);
    expect(await runValidateCli(['--waivers', absWaivers, '--strict'], strictRun.io)).toBe(1);
  });

  it('passes against the real repository with zero errors', async () => {
    const { io, out, err } = makeIo(process.cwd());
    const code = await runValidateCli([], io);
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(out[0]).toMatch(/0 error\(s\)/);
  });

  it('defaultValidatorIo logs to console and validate-cli entry point sets process.exitCode', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    defaultValidatorIo.log('ok');
    defaultValidatorIo.error('bad');
    expect(log).toHaveBeenCalledWith('ok');
    expect(error).toHaveBeenCalledWith('bad');

    process.argv = ['node', 'validate-cli.ts', '--help'];
    await import('./validate-cli.ts');
    expect(process.exitCode).toBe(0);
  });
});
