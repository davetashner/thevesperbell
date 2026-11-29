import { describe, expect, it, vi } from 'vitest';
import { PLAYER_MODEL_FAILED, playerModelCache, preloadPlayerModel } from './body-model';

describe('preloadPlayerModel (mw-e01.22)', () => {
  it('AC-2: resolves with the loaded model, so the body is built wearing it', async () => {
    const warn = vi.fn();
    const model = { name: 'knight' };
    await expect(preloadPlayerModel(() => Promise.resolve(model), warn)).resolves.toBe(model);
    expect(warn).not.toHaveBeenCalled();
  });

  it('AC-2: starts loading at once, before anything waits on it', () => {
    const load = vi.fn(() => new Promise<never>(() => undefined));
    void preloadPlayerModel(load, vi.fn());
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('AC-2: a model that fails to load resolves undefined (the grey-box body) and warns once', async () => {
    const warn = vi.fn();
    const error = new Error('404');
    await expect(preloadPlayerModel(() => Promise.reject(error), warn)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(PLAYER_MODEL_FAILED, error);
  });

  it('AC-2: a loader that throws before returning a promise is treated as a failed load', async () => {
    const warn = vi.fn();
    const error = new Error('no loader');
    await expect(
      preloadPlayerModel(() => {
        throw error;
      }, warn),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(PLAYER_MODEL_FAILED, error);
  });
});

describe('playerModelCache (mw-e01.22)', () => {
  it('AC-2: loads nothing until asked, then once for every session after (an area swap reuses it)', async () => {
    const model = { name: 'knight' };
    const load = vi.fn(() => Promise.resolve(model));
    const kept = playerModelCache(load, vi.fn());
    expect(load).not.toHaveBeenCalled();
    const first = kept();
    const second = kept();
    expect(second).toBe(first);
    await expect(first).resolves.toBe(model);
    await expect(kept()).resolves.toBe(model);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('AC-2: a failed load is not kept: the next session tries again', async () => {
    const warn = vi.fn();
    const model = { name: 'knight' };
    const load = vi
      .fn<() => Promise<typeof model>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(model);
    const kept = playerModelCache(load, warn);
    await expect(kept()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    await expect(kept()).resolves.toBe(model);
    await expect(kept()).resolves.toBe(model);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
