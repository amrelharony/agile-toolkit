/** After the tool stores' chunk fails to load, it is tried once more, this long after. */
export const TOOL_STORES_RETRY_MS = 1000;

let loading: Promise<void> | null = null;

const importStores = () => import("./tool-stores");

/**
 * Loads the tool stores (tool-stores.ts, a chunk of its own) and resolves
 * once each has registered with sync. Only ever called for the owner, with
 * sync running: a visitor's page never fetches them.
 *
 * Every caller shares one load. A failed one is tried once more, then
 * forgotten, so the next caller tries again.
 */
export function loadToolStores(): Promise<void> {
  loading ??= importStores()
    .catch(() =>
      new Promise<void>((done) => setTimeout(done, TOOL_STORES_RETRY_MS)).then(importStores)
    )
    // The stores register through this same import, queued before this one.
    .then(() => import("./register"))
    .then(
      () => undefined,
      (err: unknown) => {
        loading = null;
        throw err;
      }
    );
  return loading;
}
