/**
 * Flow Games' store (`agile-toolkit:flow-games`), shared by the page and
 * Amr's actions in the same tab, so a game Amr starts shows on the page at
 * once.
 *
 * It skips hydration at load like every tool store; the page and the
 * actions call `hydrateFlowGames()` before they read or write, so a write
 * never lands on the empty starting state and overwrites what was saved.
 * Writes go through `updateFlowGames`, which starts from the clean data
 * (./state.ts), stores it clean, and refuses a write past the size a
 * synced row may have.
 *
 * No "use client": the actions import it, and on the server the store is
 * an empty, unpersisted stand-in that the MCP handlers never use (they
 * patch the user's synced row with serverPatchUserStateBlob).
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import {
  FLOW_GAMES_INITIAL,
  FLOW_GAMES_STORE,
  flowGamesFits,
  normalizeFlowGamesState,
  type FlowGamesState,
} from "./state";

export { FLOW_GAMES_STORE_KEY } from "./state";

export const useFlowGames = createPersistedStore<FlowGamesState>(
  FLOW_GAMES_STORE,
  FLOW_GAMES_INITIAL
);

/** Read back what this browser saved, once. */
export async function hydrateFlowGames(): Promise<void> {
  const persist = useFlowGames.persist;
  if (!persist || persist.hasHydrated()) return;
  try {
    await persist.rehydrate();
  } catch {
    /* storage blocked: the store works in memory */
  }
}

/** Whether this browser's saved data has been read back (writes wait for it). */
export function flowGamesReady(): boolean {
  return useFlowGames.persist?.hasHydrated() ?? false;
}

/** The store's data, clean. */
export function flowGamesState(): FlowGamesState {
  return normalizeFlowGamesState(useFlowGames.getState());
}

export type FlowGamesWrite =
  | { ok: true }
  | { ok: false; reason: "not_ready" | "unchanged" | "too_big" };

/**
 * Change the data, starting from the clean copy. Every write waits for
 * `hydrateFlowGames`: before it the store holds only the empty starting
 * state, and persisting that would overwrite what was saved. `fn` returns
 * null to write nothing; a result too big to save is refused.
 */
export function updateFlowGames(
  fn: (state: FlowGamesState) => FlowGamesState | null
): FlowGamesWrite {
  if (!flowGamesReady()) return { ok: false, reason: "not_ready" };
  const next = fn(flowGamesState());
  if (!next) return { ok: false, reason: "unchanged" };
  const clean = normalizeFlowGamesState(next);
  if (!flowGamesFits(clean)) return { ok: false, reason: "too_big" };
  useFlowGames.setState({ runs: clean.runs, activeRunId: clean.activeRunId });
  return { ok: true };
}
