import { describe, expect, it, vi } from 'vitest';
import { PLAYER_MODEL_FAILED, preloadPlayerModel } from './body-model';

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
