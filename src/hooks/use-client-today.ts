"use client";

import { useSyncExternalStore } from "react";
import { subscribeToday } from "@/hooks/use-today";
import { todayLocalISO } from "@/lib/utils/formatters";

const noDay = () => "";

/**
 * Today (local YYYY-MM-DD) as the browser sees it, following the clock past
 * midnight. "" in the prerendered page and while it hydrates: the static
 * HTML is built once, so a day computed then is the build's day, and
 * hydrating on any later day would find other text (React #418/#425).
 * The real day arrives in the render right after.
 */
export function useClientToday(): string {
  return useSyncExternalStore(subscribeToday, todayLocalISO, noDay);
}
