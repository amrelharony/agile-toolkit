"use client";

import { useEffect, useState } from "react";

/**
 * The current time, refreshed every `everyMs` (default hourly) so day-based
 * numbers move on while a tab stays open.
 *
 * BUG-RD3-kanban-3: "finished in the last 7 days" read `Date.now()` inside a
 * memo keyed only on the cards, so a tab left open past midnight kept the
 * cutoff frozen at the last edit. Ages in a column have the same problem;
 * an hourly tick is plenty for day-sized numbers.
 */
export function useNow(everyMs = 60 * 60 * 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, everyMs);
    // A tab that slept has missed its ticks: catch up as somebody comes back.
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [everyMs]);
  return now;
}
