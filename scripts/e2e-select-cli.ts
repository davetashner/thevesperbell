// Entry points (mw-e41.38), logic in e2e-select.ts:
//   GITHUB_EVENT_NAME=pull_request node scripts/e2e-select-cli.ts plan <changed-files.txt> >> "$GITHUB_OUTPUT"
//   node scripts/e2e-select-cli.ts check        validate e2e/areas.json (pnpm e2e:areas:check)
import { main } from './e2e-select.ts';

process.exitCode = main(process.argv.slice(2), process.env);
