// JSON and Markdown report formatters for pnpm assets:validate (mw-e37.2).
import type { ValidationReport } from './types.ts';

function escapeCell(text: string): string {
  return text.replaceAll('|', '\\|').replaceAll('\n', ' ');
}

/** Pretty-printed JSON report with trailing newline. */
export function formatJsonReport(report: ValidationReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

/** Human-readable Markdown report for CI artifacts and $GITHUB_STEP_SUMMARY. */
export function formatMarkdownReport(report: ValidationReport): string {
  const s = report.summary;
  const lines: string[] = [
    '# Asset Validation Report',
    '',
    report.ok
      ? '**Status:** PASSED (0 errors)'
      : `**Status:** FAILED (${String(s.errors)} error(s))`,
    '',
    '## Summary',
    '',
    '| Metric | Count |',
    '|---|---|',
    `| Runtime assets | ${String(s.runtimeAssets)} |`,
    `| Models checked | ${String(s.modelsChecked)} |`,
    `| Textures checked | ${String(s.texturesChecked)} |`,
    `| Prompts checked | ${String(s.promptsChecked)} |`,
    `| CREDITS rows | ${String(s.creditsRows)} |`,
    `| Final assets | ${String(s.finals)} |`,
    `| Placeholder assets | ${String(s.placeholders)} |`,
    `| Errors | ${String(s.errors)} |`,
    `| Waived issues | ${String(s.waived)} |`,
    `| Stale waivers | ${String(s.staleWaivers)} |`,
    '',
    '## Violations',
    '',
  ];

  if (report.issues.length === 0) {
    lines.push('No violations found.');
  } else {
    lines.push('| Rule | Target | Message |', '|---|---|---|');
    for (const issue of report.issues) {
      lines.push(
        `| \`${issue.rule}\` | \`${escapeCell(issue.target)}\` | ${escapeCell(issue.message)} |`,
      );
    }
  }

  lines.push('', '## Placeholders', '');
  if (report.placeholders.length === 0) {
    lines.push('No placeholder runtime assets.');
  } else {
    const byType = new Map<string, number>();
    for (const p of report.placeholders) {
      byType.set(p.type, (byType.get(p.type) ?? 0) + 1);
    }
    lines.push(
      `${String(report.placeholders.length)} placeholder runtime asset(s) flagged \`placeholder: yes\` in \`assets/CREDITS.md\`:`,
      '',
      '| Type | Count |',
      '|---|---|',
      ...[...byType.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([type, count]) => `| ${type} | ${String(count)} |`),
    );
  }

  if (report.waived.length > 0) {
    lines.push(
      '',
      '## Waived issues',
      '',
      '| Rule | Target | Bead | Reason |',
      '|---|---|---|---|',
      ...report.waived.map(
        (w) =>
          `| \`${w.rule}\` | \`${escapeCell(w.target)}\` | ${w.bead} | ${escapeCell(w.reason)} |`,
      ),
    );
  }

  if (report.staleWaivers.length > 0) {
    lines.push(
      '',
      '## Stale waivers',
      '',
      ...report.staleWaivers.map((w) => `- \`${w.rule}\` matching \`${w.match}\` (${w.bead})`),
    );
  }

  return `${lines.join('\n')}\n`;
}
