"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Asks for the day again every ten seconds, and at once when somebody comes
 * back to the page: a phone stops the timers of a tab that sleeps. A laptop
 * that wakes with the page still on screen tells the page nothing, so the
 * ten seconds are all that stands between its owner and yesterday's day.
 */
export function subscribeToday(onChange: () => void): () => void {
  const id = window.setInterval(onChange, 10_000);
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("focus", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("focus", onChange);
    window.removeEventListener("pageshow", onChange);
  };
}

/**
 * Today (local YYYY-MM-DD), following the clock past midnight, so a page
 * left open overnight doesn't keep dating new work yesterday, nor refuse
 * the real today as the future.
 *
 * Never "". A page whose first HTML already says a day in words, or in a
 * date box's `max`, takes useClientToday: that HTML was built on another
 * day, and hydrating keeps what it says.
 */
export function useToday(): string {
  return useSyncExternalStore(subscribeToday, todayLocalISO, todayLocalISO);
}

/**
 * The time the page first saw the current day: for ages and "3 days ago",
 * which move on with the day, not with every render.
 */
export function useDayClock(): Date {
  const today = useToday();
  const seen = useRef<{ day: string; now: Date } | null>(null);
  if (seen.current?.day !== today) seen.current = { day: today, now: new Date() };
  return seen.current.now;
}

/**
 * A day someone can pick, starting on `today`: while it still is the day
 * that was today, it moves on with the clock; a day picked by hand stays.
 */
export function useDayPick(today: string): [string, (day: string) => void] {
  const [day, setDay] = useState(today);
  const was = useRef(today);
  useEffect(() => {
    const before = was.current;
    was.current = today;
    if (before !== today) setDay((d) => (d === before ? today : d));
  }, [today]);
  return [day, setDay];
}

/**
 * The same for a date box in a form (`useItemForm`), whose draft is filled
 * once and would stay on the day the page was opened. Only for a box that
 * starts on today: a form that edits a saved date passes null as its field.
 */
export function useDraftDay<F extends string, D extends { [P in F]: string }>(
  form: { draft: D; update: (patch: Partial<D>) => void },
  field: F | null,
  today: string
): void {
  const was = useRef(today);
  const latest = useRef(form);
  latest.current = form;
  useEffect(() => {
    const before = was.current;
    was.current = today;
    if (before === today || field === null) return;
    const { draft, update } = latest.current;
    if (draft[field] === before) update({ [field]: today } as Partial<D>);
  }, [today, field]);
}
