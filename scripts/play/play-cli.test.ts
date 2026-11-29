import { afterEach, describe, expect, it, vi } from 'vitest';

const vite = {
  build: vi.fn(() => Promise.resolve()),
  preview: vi.fn(),
};
const launch = vi.fn();
const chromiumPath = vi.fn<() => string | undefined>(() => undefined);
vi.mock('vite', () => vite);
vi.mock('@playwright/test', () => ({ chromium: { launch } }));
vi.mock('../assets/chromium.ts', () => ({ chromiumPath }));

const { DEPS } = await import('./play-cli');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pnpm play on a real machine', () => {
  it('builds the production bundle with vite', async () => {
    await DEPS.build();
    expect(vite.build).toHaveBeenCalledWith({ logLevel: 'warn' });
  });

  it('serves it with vite preview on a local port and hands back the URL and a way to stop', async () => {
    const close = vi.fn(() => Promise.resolve());
    vite.preview.mockResolvedValueOnce({
      resolvedUrls: { local: ['http://127.0.0.1:4391/'] },
      close,
    });
    const server = await DEPS.serve();
    expect(vite.preview).toHaveBeenCalledWith({
      logLevel: 'warn',
      preview: { host: '127.0.0.1', port: 4390 },
    });
    expect(server.url).toBe('http://127.0.0.1:4391/');
    await server.close();
    expect(close).toHaveBeenCalledTimes(1);

    vite.preview.mockResolvedValueOnce({ resolvedUrls: null, close });
    await expect(DEPS.serve()).rejects.toThrow('vite preview did not report a URL');
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('opens a headless Chromium page, with the known executable when there is one', async () => {
    const page = {};
    const close = vi.fn(() => Promise.resolve());
    launch.mockResolvedValue({ newPage: () => Promise.resolve(page), close });
    const browser = await DEPS.browse();
    expect(launch).toHaveBeenLastCalledWith({});
    expect(browser.page).toBe(page);
    await browser.close();
    expect(close).toHaveBeenCalled();
    chromiumPath.mockReturnValueOnce('/opt/chrome');
    await DEPS.browse();
    expect(launch).toHaveBeenLastCalledWith({ executablePath: '/opt/chrome' });
  });

  it('prints to the console', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    DEPS.log('wrote x');
    DEPS.error('FAILED');
    expect(log).toHaveBeenCalledWith('wrote x');
    expect(error).toHaveBeenCalledWith('FAILED');
  });

  it('sets the exit code from main when run as a script', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const argv = process.argv;
    vi.resetModules();
    process.argv = ['node', 'scripts/play/play-cli.ts'];
    process.exitCode = 0;
    try {
      await import('./play-cli');
      expect(process.exitCode).toBe(2);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('usage: pnpm play'));
    } finally {
      process.argv = argv;
      process.exitCode = 0;
    }
  });
});
