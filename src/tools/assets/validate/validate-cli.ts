// Entry point: pnpm assets:validate (mw-e37.2 + mw-e37.3). Run directly by Node (type stripping).
import { runValidateCli } from './cli.ts';

process.exitCode = await runValidateCli(process.argv.slice(2));
