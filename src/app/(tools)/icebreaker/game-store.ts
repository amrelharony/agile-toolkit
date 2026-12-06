"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { IcebreakerGame } from "@/lib/icebreaker/games";
import {
  GAME_SESSION_KEY,
  newGameSession,
  normalizeGameSession,
  type GameSession,
} from "@/lib/icebreaker/session";

/**
 * The game open on the page, for this tab only (sessionStorage, like the
 * activity on screen and the docked timer): never synced, for a visitor or
 * the owner, and swept by "clear local data". Every read goes through
 * `normalizeGameSession` (lib/icebreaker/session). It skips hydration at
 * load; the page rehydrates it on mount, so the server render and the first
 * client render agree.
 */

export interface IcebreakerGameTab {
  session: GameSession | null;
}

export const useIcebreakerGameTab = create<IcebreakerGameTab>()(
  persist((): IcebreakerGameTab => ({ session: null }), {
    name: GAME_SESSION_KEY,
    storage: createJSONStorage(() => sessionStorage),
    skipHydration: true,
    merge: (persisted, current) => {
      const raw = persisted as Partial<IcebreakerGameTab> | undefined;
      return raw ? { ...current, session: normalizeGameSession(raw.session) } : current;
    },
  })
);

/** Open a game's setup (a new session). */
export function openGameSession(game: IcebreakerGame, activityId: string): void {
  useIcebreakerGameTab.setState({ session: newGameSession(game, activityId) });
}

/** Change the open game, starting from the clean copy; nothing when none is open. */
export function updateGameSession(fn: (s: GameSession) => GameSession): void {
  useIcebreakerGameTab.setState((tab) => {
    const clean = normalizeGameSession(tab.session);
    return clean ? { session: normalizeGameSession(fn(clean)) } : tab;
  });
}

/** Put a session back as it was (Undo of Close the game), or close the game. */
export function setGameSession(session: GameSession | null): void {
  useIcebreakerGameTab.setState({ session: session ? normalizeGameSession(session) : null });
}
