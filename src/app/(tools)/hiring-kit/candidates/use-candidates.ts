"use client";

import { useEffect, useMemo, useState } from "react";
import { currentCandidates } from "@/lib/hiring/candidates/expiry";
import type { HiringCandidate } from "@/lib/hiring/candidates/model";
import {
  hiringCandidatesReady,
  hydrateHiringCandidates,
  useHiringCandidates,
} from "@/lib/hiring/candidates/store";

/**
 * True once this browser's saved candidates have been read back. Starts
 * false on every render path (server and first paint) so the markup
 * matches, then reads the store back (once) and flips.
 */
export function useCandidatesReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    if (hiringCandidatesReady()) {
      setReady(true);
      return;
    }
    const persist = useHiringCandidates.persist;
    const off = persist?.onFinishHydration(() => {
      if (live) setReady(true);
    });
    void hydrateHiringCandidates().finally(() => {
      if (live) setReady(hiringCandidatesReady());
    });
    return () => {
      live = false;
      off?.();
    };
  }, []);
  return ready;
}

/**
 * The stored candidates as every part of the page shows them: read clean,
 * and none past their 90 days (the expiry watcher removes those from the
 * store; until it has, they're already left out here).
 */
export function useCandidates(): HiringCandidate[] {
  const raw = useHiringCandidates((s) => s.candidates);
  return useMemo(() => currentCandidates(raw), [raw]);
}
