// Entry point: node scripts/changelog-fold-cli.ts [--check]   (pnpm changelog:fold)
import { main } from './changelog-fragments.ts';

process.exitCode = main(process.argv.slice(2));
