"use client";
import { otherTabsFollower } from "./follow-other-tabs";
import { safeJSONStorage } from "./safe-storage";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Mood } from "@/lib/emotion/types";

export interface EmotionState {
  /** Master toggle. When false, the engine always resolves to "Neutral". */
  enabled: boolean;
  /** Explicit user-pinned mood — bypasses all other sources. */
  userOverride: Mood | null;
  /** Whether to allow weather to influence mood (privacy/UX toggle). */
  useWeatherFallback: boolean;
  /** Whether to allow time-of-day to nudge mood. */
  useTimeSignal: boolean;
  /** Whether to gate animation intensity with prefers-reduced-motion. */
  respectReducedMotion: boolean;

  setEnabled: (v: boolean) => void;
  setUserOverride: (mood: Mood | null) => void;
  setUseWeatherFallback: (v: boolean) => void;
  setUseTimeSignal: (v: boolean) => void;
  setRespectReducedMotion: (v: boolean) => void;
  resetToDefaults: () => void;
}

const DEFAULTS = {
  enabled: true,
  userOverride: null as Mood | null,
  useWeatherFallback: true,
  useTimeSignal: true,
  respectReducedMotion: true,
};

// A choice made in another tab is made here too, or this tab's next change
// would put its older ones back.
const otherTabs = otherTabsFollower("agile-toolkit:emotion");

export const useEmotionStore = create<EmotionState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setEnabled: (v) => set({ enabled: v }),
      setUserOverride: (mood) => set({ userOverride: mood }),
      setUseWeatherFallback: (v) => set({ useWeatherFallback: v }),
      setUseTimeSignal: (v) => set({ useTimeSignal: v }),
      setRespectReducedMotion: (v) => set({ respectReducedMotion: v }),
      resetToDefaults: () => set({ ...DEFAULTS }),
    }),
    {
      name: "agile-toolkit:emotion",
      storage: safeJSONStorage("emotion", otherTabs),
      skipHydration: true,
    }
  )
);

otherTabs.follow(useEmotionStore);
