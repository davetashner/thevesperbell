import type { Page } from '@playwright/test';

/** The renderer's live geometry, texture and program counts (`#app[data-renderer-memory]`, published on `?debug=1`). */
export interface RendererMemory {
  geometries: number;
  textures: number;
  /** Shader programs compiled (mw-e37.450): software GL pays seconds for each. */
  programs?: number;
}

export async function rendererMemory(page: Page): Promise<RendererMemory> {
  const raw = await page.locator('#app').getAttribute('data-renderer-memory');
  return JSON.parse(raw ?? '{}') as RendererMemory;
}

/**
 * The counts once they stop changing: the renderer uploads a mesh or texture the first time a frame
 * draws it, a few frames after a scene reports ready, so an early read can miss them (mw-e32.24).
 * Waits for 10 identical reads 100 ms apart, at most 30 s.
 */
export async function settledMemory(page: Page): Promise<RendererMemory> {
  let last = await rendererMemory(page);
  let steady = 0;
  for (let reads = 0; steady < 10 && reads < 300; reads += 1) {
    await page.waitForTimeout(100);
    const now = await rendererMemory(page);
    steady = now.geometries === last.geometries && now.textures === last.textures ? steady + 1 : 0;
    last = now;
  }
  return last;
}
