/**
 * Resets for in-memory state that a module holds and would write straight
 * back over this browser's stored data once that is replaced. The module
 * registers its own, so lib/utils/clear-local-data doesn't have to import
 * it into every page's first load. Today: Amr's mind (lib/agent/mascot/
 * mind.ts), which saves what he remembers a moment after anything happens
 * to him, his talk (lib/coaching/talk-store.ts), the sync record's waiting
 * writes (lib/sync/entity-baseline.ts), and a big workspace's waiting write
 * (lib/stores/paced-storage.ts).
 *
 * On its own, with no imports: the stores that register are ones
 * clear-local-data loads.
 */
const registeredResets = new Set<(why: LocalDataReplaced) => void>();

/**
 * What replaces this browser's stored data. A clear sweeps every app key,
 * the sync bookkeeping under `agile-toolkit:sync:` included. A restored
 * backup writes the backup's keys and leaves that bookkeeping as it is
 * (lib/data/backup.ts).
 */
export type LocalDataReplaced = "cleared" | "restored";

/**
 * Have `reset` run whenever this browser's stored data is replaced, told
 * why: on every clear, before the storage is swept, and on a restored backup,
 * once it is written (lib/data/backup.ts) or before another tab reloads to
 * read it. They run in the order they registered.
 */
export function resetOnLocalDataReplaced(reset: (why: LocalDataReplaced) => void): void {
  registeredResets.add(reset);
}

/**
 * Run the registered resets. For whatever replaces the stored data while the
 * page is still open: the reload that follows takes a moment, and a save in
 * that moment would land over the new data.
 */
export function forgetLocalDataInMemory(why: LocalDataReplaced): void {
  registeredResets.forEach((reset) => {
    try {
      reset(why);
    } catch {
      /* one that fails keeps none of the others from running */
    }
  });
}
