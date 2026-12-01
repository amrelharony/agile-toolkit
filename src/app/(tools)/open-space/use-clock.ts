"use client";

import { useSyncExternalStore } from "react";

/** Asks again every 30 seconds, so the minute turns over on time. */
function subscribe(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 30_000);
  return () => window.clearInterval(id);
}

const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

const noTime = () => null;

/**
 * The browser's time of day, in minutes after midnight, following the clock.
 * Null in the prerendered page and while it hydrates (a time computed then
 * would be the build's), so "Now and next" shows only once it is real.
 */
export function useClockMinutes(): number | null {
  return useSyncExternalStore(subscribe, nowMinutes, noTime);
}
