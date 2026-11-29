// Entry point: pnpm play --script <file.json> [--scene <id>] [--out <dir>] [--url <build>] [--no-build]
// (mw-e33.18). Builds the production bundle, serves it on a free port with vite preview, plays the
// script in headless Chromium and stops the server. --url plays against a build that is already
// being served; --no-build serves the dist/ that is there.
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { chromiumPath } from '../assets/chromium.ts';
import { main, type PlayDeps } from './play.ts';

export const DEPS: PlayDeps = {
  build: async () => {
    await build({ logLevel: 'warn' });
  },
  serve: async () => {
    // Vite takes the next free port when this one is busy.
    const server = await preview({ logLevel: 'warn', preview: { host: '127.0.0.1', port: 4390 } });
    const url = server.resolvedUrls?.local[0];
    if (url === undefined) {
      await server.close();
      throw new Error('vite preview did not report a URL');
    }
    return { url, close: () => server.close() };
  },
  browse: async () => {
    const executablePath = chromiumPath();
    const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
    return { page: await browser.newPage(), close: () => browser.close() };
  },
  log: (line) => {
    console.log(line);
  },
  error: (line) => {
    console.error(line);
  },
};

if (process.argv[1]?.endsWith('play-cli.ts') === true) {
  process.exitCode = await main(process.argv.slice(2), DEPS);
}
