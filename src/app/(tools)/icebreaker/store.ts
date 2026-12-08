"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isIcebreakerId } from "@/lib/icebreaker/settings";

/**
 * The Icebreaker's two stores.
 *
 * - Settings (`agile-toolkit:icebreaker`, synced like other tool stores):
 *   favourites, the activities the team has used and when, and whether the
 *   page hides the recent ones. Favourites used to sit in a raw localStorage
 *   key that never synced (moved once by ./migrate.ts). Its types,
 *   normalisers and store live in lib/icebreaker (./settings and
 *   ./settings-store), so Amr's actions can read them; this file re-exports
 *   every name, as before.
 * - Session (sessionStorage, per tab like the docked timer): the activity
 *   on screen and the one whose timer is running, so going to the retro
 *   board and back keeps the pick and its clock together.
 *
 * Both skip hydration at load and are rehydrated by the page on mount, so
 * the server render and the first client render agree.
 */

export {
  MAX_USES,
  SETTINGS_INITIAL,
  isIcebreakerId,
  normalizeFavorites,
  normalizeSettings,
  normalizeUses,
  type IcebreakerSettings,
  type IcebreakerUse,
} from "@/lib/icebreaker/settings";
export {
  hydrateIcebreakerSettings,
  updateFavorites,
  updateUses,
  useIcebreakerSettings,
} from "@/lib/icebreaker/settings-store";

/* -------------------------------------------------------------------------- */
/*  Session                                                                    */
/* -------------------------------------------------------------------------- */

export interface IcebreakerSession {
  /** The activity on screen. */
  selectedId: string | null;
  /** The activity the docked timer is timing, while it is ours. */
  runningId: string | null;
}

export const SESSION_KEY = "agile-toolkit:icebreaker:session";

export function normalizeSession(raw: unknown): IcebreakerSession {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    selectedId: isIcebreakerId(r.selectedId) ? r.selectedId : null,
    runningId: isIcebreakerId(r.runningId) ? r.runningId : null,
  };
}

export const useIcebreakerSession = create<IcebreakerSession>()(
  persist((): IcebreakerSession => ({ selectedId: null, runningId: null }), {
    name: SESSION_KEY,
    storage: createJSONStorage(() => sessionStorage),
    skipHydration: true,
    // Nothing stored (a new tab) keeps what's there.
    merge: (persisted, current) =>
      persisted ? { ...current, ...normalizeSession(persisted) } : current,
  })
);
