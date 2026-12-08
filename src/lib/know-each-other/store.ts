/**
 * Know Each Other's settings store (`agile-toolkit:know-each-other`), shared
 * by the page and Amr's actions in the same tab, so prompts Amr sets show on
 * the page at once.
 *
 * It skips hydration at load like every tool store; the page and the
 * actions call `hydrateKnowSettings()` before they read or write, so a
 * write never lands on the starting state and overwrites what was saved.
 * Writes go through `updateKnowSettings`, which starts from the clean data
 * (./state.ts) and stores it clean.
 *
 * No "use client": the actions import it, and on the server the store is an
 * empty, unpersisted stand-in that the MCP handlers never use (they patch
 * the user's synced row with serverPatchUserStateBlob).
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import {
  KNOW_SETTINGS_INITIAL,
  KNOW_STORE,
  normalizeKnowSettings,
  type KnowSettings,
} from "./state";

export { KNOW_STORE_KEY } from "./state";

export const useKnowSettings = createPersistedStore<KnowSettings>(
  KNOW_STORE,
  KNOW_SETTINGS_INITIAL
);

/** Read back what this browser saved, once. */
export async function hydrateKnowSettings(): Promise<void> {
  const persist = useKnowSettings.persist;
  if (!persist || persist.hasHydrated()) return;
  try {
    await persist.rehydrate();
  } catch {
    /* storage blocked: the store works in memory */
  }
}

/** Whether this browser's saved settings have been read back (writes wait for it). */
export function knowSettingsReady(): boolean {
  return useKnowSettings.persist?.hasHydrated() ?? false;
}

/** The settings, clean. */
export function knowSettings(): KnowSettings {
  return normalizeKnowSettings(useKnowSettings.getState());
}

/**
 * Change the settings, starting from the clean copy. Every write waits for
 * `hydrateKnowSettings`: before it the store holds only the starting
 * state, and persisting that would overwrite what was saved. Returns false
 * when nothing was written.
 */
export function updateKnowSettings(fn: (s: KnowSettings) => KnowSettings | null): boolean {
  if (!knowSettingsReady()) return false;
  const next = fn(knowSettings());
  if (!next) return false;
  const clean = normalizeKnowSettings(next);
  useKnowSettings.setState({
    manualPrompts: clean.manualPrompts,
    mapBranches: clean.mapBranches,
    factPrompts: clean.factPrompts,
    factsAsked: clean.factsAsked,
    wordSetId: clean.wordSetId,
    linkParts: clean.linkParts,
  });
  return true;
}
