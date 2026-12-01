/**
 * The Hiring Kit's candidate store (`agile-toolkit:hiring-candidates`):
 * candidates, their scorecards and decisions, apart from the workspace, so
 * they're never a workspace entity, in its snapshot or export, in Amr's
 * lists or in any AI input. Like every tool store it syncs to the signed-in
 * owner's account and rides in downloaded backups (HIRING_CANDIDATES_NOTICE
 * says so; Decision D13 kept the sync).
 *
 * Only the Hiring Kit's page reads it: no action file, API route or AI task
 * names its key or imports this folder (test/hiring/privacy-boundary).
 *
 * It skips hydration at load like every tool store; the page calls
 * `hydrateHiringCandidates()` and starts the expiry watcher with the page,
 * not with the Candidates tab, so the 90 days hold wherever the data loads.
 * Every write goes through `writeCandidates`: it waits for hydration (a
 * write before it would overwrite what was saved with the empty start),
 * starts from the clean list, refuses a write that would make the store
 * too big to save, and stores the result.
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import {
  candidateStoreProblem,
  readCandidates,
  restoreCandidates,
  withoutCandidates,
  type HiringCandidate,
  type HiringCandidatesState,
  type RemovedCandidates,
} from "./model";

export const HIRING_CANDIDATES_STORE = "hiring-candidates";
/** Where the store lives: the browser's key, and the synced row's store_key. */
export const HIRING_CANDIDATES_STORE_KEY = `agile-toolkit:${HIRING_CANDIDATES_STORE}`;

export const useHiringCandidates = createPersistedStore<HiringCandidatesState>(
  HIRING_CANDIDATES_STORE,
  { candidates: [] }
);

/** Read back what this browser saved, once. */
export async function hydrateHiringCandidates(): Promise<void> {
  const persist = useHiringCandidates.persist;
  if (!persist || persist.hasHydrated()) return;
  try {
    await persist.rehydrate();
  } catch {
    /* storage blocked: the store works in memory */
  }
}

/** Whether this browser's saved candidates have been read back (writes wait for it). */
export function hiringCandidatesReady(): boolean {
  return useHiringCandidates.persist?.hasHydrated() ?? false;
}

/** A write before the store has loaded. */
export const CANDIDATES_LOADING = "The candidates are still loading. Try again in a moment.";

/**
 * Change the stored candidates: `change` gets the clean list and returns
 * the new one, null for nothing to do, or a sentence saying why not. Returns
 * null once written (or when nothing changed), else why not. `restore`
 * skips the byte guard, for an Undo that puts back what was stored before.
 */
export function writeCandidates(
  change: (list: HiringCandidate[]) => HiringCandidate[] | string | null,
  opts: { restore?: boolean } = {}
): string | null {
  if (!hiringCandidatesReady()) return CANDIDATES_LOADING;
  const raw = useHiringCandidates.getState().candidates;
  const out = change(readCandidates(raw));
  if (out === null) return null;
  if (typeof out === "string") return out;
  if (!opts.restore) {
    const problem = candidateStoreProblem(out, raw);
    if (problem) return problem;
  }
  useHiringCandidates.setState({ candidates: out });
  return null;
}

/**
 * Remove the candidates `pick` chooses: what went (for Undo, empty when
 * none matched), and why not when the store refused.
 */
export function takeCandidates(pick: (c: HiringCandidate) => boolean): {
  problem: string | null;
  removed: RemovedCandidates;
} {
  let removed: RemovedCandidates = { items: [] };
  const problem = writeCandidates((list) => {
    const r = withoutCandidates(list, pick);
    removed = r.removed;
    return r.removed.items.length > 0 ? r.list : null;
  });
  return { problem, removed: problem ? { items: [] } : removed };
}

/** Undo of `takeCandidates`: each back in its place (it was stored before, so no byte guard). */
export function putBackCandidates(removed: RemovedCandidates): void {
  if (removed.items.length === 0) return;
  writeCandidates((list) => restoreCandidates(list, removed), { restore: true });
}
