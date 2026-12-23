/**
 * Resets for in-memory state that a module holds and would write straight
 * back over this browser's stored data once that is replaced. The module
 * registers its own, so lib/utils/clear-local-data doesn't have to import
 * it into every page's first load. Today: Amr's mind (lib/agent/mascot/
 * mind.ts), which saves what he remembers a moment after anything happens
 * to him, and a big workspace's waiting write (lib/stores/paced-storage.ts).
 *
 * On its own, with no imports: the stores that register are ones
 * clear-local-data loads.
 */
const registeredResets = new Set<() => void>();

/**
 * Have `reset` run whenever this browser's stored data is replaced: on every
 * clear, before the storage is swept, and on a restored backup, before it is
 * written (lib/data/backup.ts).
 */
export function resetOnLocalDataReplaced(reset: () => void): void {
  registeredResets.add(reset);
}

/**
 * Run the registered resets. For whatever replaces the stored data while the
 * page is still open: the reload that follows takes a moment, and a save in
 * that moment would land over the new data.
 */
export function forgetLocalDataInMemory(): void {
  registeredResets.forEach((reset) => {
    try {
      reset();
    } catch {
      /* one that fails keeps none of the others from running */
    }
  });
}
