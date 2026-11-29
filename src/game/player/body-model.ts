// The player's model before the scene is shown (mw-e01.22). The knight model used to load after the
// scene was presented, so the first frames of every load and area swap showed the grey-box stand-in
// until the model arrived. The page now starts loading it with physics and content and starts the
// world only once all three have settled, so the body is built whole. A model that fails to load is
// not fatal: the world starts with the grey-box body, as before, and the failure is reported once.

/** What `preloadPlayerModel` reports when the model did not load. */
export const PLAYER_MODEL_FAILED = 'The knight model did not load; keeping the grey-box body.';

/**
 * Starts `load` now and resolves with its model, or with undefined (and one `warn`) if it rejects.
 * Never rejects, so the page can wait on it beside physics and content.
 */
export async function preloadPlayerModel<T>(
  load: () => Promise<T>,
  warn: (message: string, error: unknown) => void,
): Promise<T | undefined> {
  try {
    return await load();
  } catch (error) {
    warn(PLAYER_MODEL_FAILED, error);
    return undefined;
  }
}
