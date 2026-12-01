/**
 * The Ice Breaker's settings store (`agile-toolkit:icebreaker`): favourites,
 * uses and "hide recent", normalised by ./settings. Moved here from the
 * page's store.ts (which re-exports it) so Amr's actions can read it.
 *
 * No "use client": the actions read it in the browser. On the server the
 * store is an empty singleton, so their MCP handlers read the synced copy
 * instead. It skips hydration at load; the page rehydrates it on mount, and
 * the actions do before they read (`hydrateIcebreakerSettings`).
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import {
  ICEBREAKER_SETTINGS_STORE,
  SETTINGS_INITIAL,
  normalizeFavorites,
  normalizeSettings,
  normalizeUses,
  type IcebreakerSettings,
  type IcebreakerUse,
} from "./settings";

export const useIcebreakerSettings = createPersistedStore<IcebreakerSettings>(
  ICEBREAKER_SETTINGS_STORE,
  SETTINGS_INITIAL
);

/** Change the favourites, starting from the clean list. */
export function updateFavorites(fn: (list: readonly string[]) => string[]): void {
  useIcebreakerSettings.setState((s) => ({
    favorites: normalizeFavorites(fn(normalizeFavorites(s.favorites))),
  }));
}

/** Change the uses, starting from the clean list. */
export function updateUses(fn: (list: readonly IcebreakerUse[]) => IcebreakerUse[]): void {
  useIcebreakerSettings.setState((s) => ({ used: normalizeUses(fn(normalizeUses(s.used))) }));
}

/** The saved settings, cleaned. */
export function readIcebreakerSettings(): IcebreakerSettings {
  return normalizeSettings(useIcebreakerSettings.getState());
}

let hydrating: Promise<void> | null = null;

/** Read the saved settings back once (no-op once they have been). Never throws. */
export function hydrateIcebreakerSettings(): Promise<void> {
  const persist = useIcebreakerSettings.persist;
  if (!persist || persist.hasHydrated()) return Promise.resolve();
  hydrating ??= Promise.resolve(persist.rehydrate())
    .catch(() => {
      /* storage blocked: the page works from memory */
    })
    .finally(() => {
      hydrating = null;
    });
  return hydrating;
}
