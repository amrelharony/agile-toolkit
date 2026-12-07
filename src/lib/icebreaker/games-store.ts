/**
 * The Ice Breaker's games store (`agile-toolkit:icebreaker-games`): the
 * team's line-ups, statements, bingo lists and drawing words, and the escape
 * results. Synced like the other tool stores; every read goes through
 * `normalizeIcebreakerGames` (./games-state).
 *
 * No "use client": Amr's `add_lines` writes here in the browser (an open
 * page picks the change up). On the server the store is an empty singleton,
 * so the verb's MCP handler writes the synced copy instead. It skips
 * hydration at load; the game lists rehydrate it on first use, and the
 * verbs do before they read or write, so a write never lands on an empty
 * store and replaces what was saved.
 */

import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import {
  GAMES_INITIAL,
  ICEBREAKER_GAMES_STORE,
  normalizeIcebreakerGames,
  type IcebreakerGamesState,
} from "./games-state";

export const useIcebreakerGames = createPersistedStore<IcebreakerGamesState>(
  ICEBREAKER_GAMES_STORE,
  GAMES_INITIAL
);

/** The saved lists, cleaned. */
export function readIcebreakerGames(): IcebreakerGamesState {
  return normalizeIcebreakerGames(useIcebreakerGames.getState());
}

/** Change the lists, starting from the clean copy; the result is cleaned again. */
export function updateIcebreakerGames(
  fn: (state: IcebreakerGamesState) => IcebreakerGamesState
): void {
  useIcebreakerGames.setState((s) => normalizeIcebreakerGames(fn(normalizeIcebreakerGames(s))));
}

let hydrating: Promise<void> | null = null;

/** Read the saved lists back once (no-op once they have been). Never throws. */
export function hydrateIcebreakerGames(): Promise<void> {
  const persist = useIcebreakerGames.persist;
  if (!persist || persist.hasHydrated()) return Promise.resolve();
  hydrating ??= Promise.resolve(persist.rehydrate())
    .catch(() => {
      /* storage blocked: the lists work from memory */
    })
    .finally(() => {
      hydrating = null;
    });
  return hydrating;
}
