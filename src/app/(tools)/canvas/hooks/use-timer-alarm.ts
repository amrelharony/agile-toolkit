"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WhiteboardObject, WhiteboardTimer } from "@/lib/stores/workspace-types";
import { timesUp } from "@/lib/celebrate/chime";
import { timerEndsAt, timerTimesUp } from "../lib/timer-clock";

/** How long the board's status says a timer's time is up, ms. */
export const TIMES_UP_NOTICE_MS = 10_000;

/** A timer whose time just ran out, for the board's status (lib/pick-status). */
export interface TimesUpNotice {
  id: string;
  label: string;
  /** When it rang (ms). */
  at: number;
}

/** One run of a timer: it rings at most once. */
const runKey = (t: WhiteboardTimer) => `${t.id}:${t.startedAt}`;

/**
 * The board's alarm for its timers: when one of them reaches zero while
 * the board is open, the tab's title flashes, and the chime and a buzz
 * follow if this browser has them on (timesUp, alarm-prefs: off unless
 * turned on). It also returns the notice the board's status shows for
 * TIMES_UP_NOTICE_MS ("Time's up · Retro · +1m"), gone sooner once that
 * timer is reset or given a minute more.
 *
 * Every timer on the board, on screen or not (a timer's own view is only
 * drawn on screen). Each run of a timer (its id and `startedAt`) rings
 * once: at its end by this device's clock, or as a peer saves it finished
 * if that comes first. Never on load: a run already over when the board
 * first sees it, or a timer saved finished, stays quiet (its red face says
 * so).
 */
export function useTimerAlarm(objects: readonly WhiteboardObject[]): {
  notice: TimesUpNotice | null;
  dismiss: () => void;
} {
  const [notice, setNotice] = useState<TimesUpNotice | null>(null);
  /** Each timer's run, as last seen running. */
  const lastRun = useRef(new Map<string, string>());
  /** Runs rung (or passed over), never rung again. */
  const done = useRef(new Set<string>());
  const timersRef = useRef<WhiteboardTimer[]>([]);
  const [wake, setWake] = useState(0);

  const ring = useCallback((t: WhiteboardTimer, key: string) => {
    if (done.current.has(key)) return;
    done.current.add(key);
    const label = (t.label ?? "").trim();
    timesUp({ title: label ? `Time's up · ${label}` : "Time's up" });
    setNotice({ id: t.id, label, at: Date.now() });
  }, []);

  useEffect(() => {
    const timers = objects.filter((o): o is WhiteboardTimer => o.type === "timer");
    timersRef.current = timers;
    const now = Date.now();
    let next = Infinity;
    for (const t of timers) {
      if (t.running && t.startedAt) {
        const key = runKey(t);
        const end = timerEndsAt(t) ?? Infinity;
        if (lastRun.current.get(t.id) !== key) {
          lastRun.current.set(t.id, key);
          // Over before the board saw it run: not this tab's to ring.
          if (end <= now) done.current.add(key);
        }
        if (done.current.has(key)) continue;
        if (end <= now) ring(t, key);
        else next = Math.min(next, end);
      } else {
        const key = lastRun.current.get(t.id);
        lastRun.current.delete(t.id);
        // Saved finished by a peer whose clock got there first.
        if (key && !t.running && t.remainingSec === 0) ring(t, key);
      }
    }
    if (next === Infinity) return;
    // Wakes at the earliest end, and goes over them all again.
    const timer = setTimeout(() => setWake((n) => n + 1), Math.max(0, next - now) + 20);
    return () => clearTimeout(timer);
  }, [objects, wake, ring]);

  // The notice goes after its time, or once its timer's time isn't up.
  useEffect(() => {
    if (!notice) return;
    const now = Date.now();
    const t = timersRef.current.find((x) => x.id === notice.id);
    const left = notice.at + TIMES_UP_NOTICE_MS - now;
    if (!t || !timerTimesUp(t, now) || left <= 0) {
      setNotice(null);
      return;
    }
    const timer = setTimeout(() => setNotice(null), left);
    return () => clearTimeout(timer);
  }, [notice, objects]);

  const dismiss = useCallback(() => setNotice(null), []);
  return { notice, dismiss };
}
