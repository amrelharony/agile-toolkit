"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { WhiteboardObject, WhiteboardTimer } from "@/lib/stores/workspace-types";
import { timesUp } from "@/lib/celebrate/chime";
import { changeBoardSession, useBoardSessionStore } from "@/lib/whiteboard/session-store";
import {
  nudgeSessionTimer,
  pauseSessionTimer,
  resumeSessionTimer,
  startSessionTimer,
  timerLeftMs,
  timerToken,
  type SessionTimer,
  type TimerAnchor,
} from "@/lib/whiteboard/session-timer";
import { timerEndsAt, timerRemaining } from "../lib/timer-clock";
import { announceOnBoard } from "./use-board-announcer";
import { TIMES_UP_NOTICE_MS } from "./use-timer-alarm";

/**
 * The board's session timer (Canvas round 2, PR 14) on the canvas: the
 * open board's run and where this client has it, the time left as it
 * counts down, the board's controls for it (its facilitators': the
 * session store authorises each change), its alarm, and what the status
 * slot shows of it. The record and its clock are lib/whiteboard's
 * session-timer; the pill (session-timer-pill) and the sheet that starts
 * one (session-timer-sheet) show it.
 */

/** The open board's session timer, and this client's anchor for it. */
export interface BoardTimer {
  timer: SessionTimer;
  anchor: TimerAnchor;
}

/** `boardId`'s session timer as this client has it, or null with none. */
export function useBoardTimer(boardId: string): BoardTimer | null {
  const timer = useBoardSessionStore((s) => (s.boardId === boardId ? s.session?.timer : undefined));
  const anchor = useBoardSessionStore((s) => (s.boardId === boardId ? s.timerAnchor : null));
  return useMemo(
    () => (timer && anchor && anchor.id === timer.id ? { timer, anchor } : null),
    [timer, anchor]
  );
}

/**
 * Re-renders as the whole second left to `endsAt` (this client's clock)
 * changes, until it passes; null for nothing counting down. One timeout
 * at a time, to the next second shown (formatTimerLeft rounds up).
 */
export function useSecondTicks(endsAt: number | null): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (endsAt === null) return;
    let handle: ReturnType<typeof setTimeout> | undefined;
    const next = () => {
      const left = endsAt - Date.now();
      if (left <= 0) return;
      handle = setTimeout(
        () => {
          setTick((n) => n + 1);
          next();
        },
        (left % 1000 || 1000) + 1
      );
    };
    next();
    return () => clearTimeout(handle);
  }, [endsAt]);
}

/** The time left on `anchor` now (ms; 0 with none), re-rendered each second it runs. */
export function useTimerLeft(anchor: TimerAnchor | null): number {
  useSecondTicks(anchor?.running ? anchor.endsAt : null);
  return anchor ? timerLeftMs(anchor, Date.now()) : 0;
}

// ─── The controls ────────────────────────────────────────────────────────
// Each is a change to the open record as this client (session-store's
// changeBoardSession): made and sent only if this client runs the board.
// Each returns whether it was.

/** The open record's timer and its time left now, or null. */
function current(): { timer: SessionTimer; leftMs: number } | null {
  const st = useBoardSessionStore.getState();
  const timer = st.session?.timer;
  const anchor = st.timerAnchor;
  if (!timer || !anchor || anchor.id !== timer.id) return null;
  return { timer, leftMs: timerLeftMs(anchor, Date.now()) };
}

/** Starts a run of `durationMs` for everyone, labelled `label`, over any before it. */
export function startBoardTimer(durationMs: number, label?: string): boolean {
  return changeBoardSession({ timer: startSessionTimer(durationMs, label) });
}

/** Pauses the run where it is. */
export function pauseBoardTimer(): boolean {
  const c = current();
  if (!c || !c.timer.running || c.leftMs <= 0) return false;
  return changeBoardSession({ timer: pauseSessionTimer(c.timer, c.leftMs) });
}

/** Runs a paused one on from where it was. */
export function resumeBoardTimer(): boolean {
  const c = current();
  if (!c || c.timer.running || c.leftMs <= 0) return false;
  return changeBoardSession({ timer: resumeSessionTimer(c.timer, c.leftMs) });
}

/**
 * +1m (`deltaMs` 60 000) or -1m: from the time left now, never under
 * zero. +1m on a run whose time is up runs it again for a minute (its
 * red goes); -1m has nothing to take there.
 */
export function nudgeBoardTimer(deltaMs: number): boolean {
  const c = current();
  if (!c || (deltaMs < 0 && c.leftMs <= 0)) return false;
  return changeBoardSession({ timer: nudgeSessionTimer(c.timer, c.leftMs, deltaMs) });
}

/** Stops it: the pill goes, for everyone. */
export function stopBoardTimer(): boolean {
  if (!useBoardSessionStore.getState().session?.timer) return false;
  return changeBoardSession({ timer: undefined });
}

/**
 * A timer object's Pin to header: the board's session timer takes its
 * label and its time, left (its length where it hasn't started or its
 * time is up), running if it runs, else paused there for a facilitator
 * to start from the pill. The object isn't changed here: the board stops
 * a running one's own clock as it pins it (WhiteboardCanvas), so the run
 * is the header's alone and its end rings once.
 */
export function pinTimerToHeader(
  t: Pick<WhiteboardTimer, "durationSec" | "running" | "startedAt" | "remainingSec" | "label">,
  now: number = Date.now()
): boolean {
  const leftSec = timerRemaining(t, now);
  const running = t.running && !!t.startedAt && leftSec > 0;
  const ms = Math.round((leftSec > 0 ? leftSec : t.durationSec) * 1000);
  const run = startSessionTimer(ms, t.label);
  return changeBoardSession({
    timer: running ? run : pauseSessionTimer(run, ms, timerToken()),
  });
}

// ─── Its alarm ───────────────────────────────────────────────────────────

/** How near a timer object's end has to be to the session timer's to be the same moment, ms. */
const SAME_MOMENT_MS = 1_500;

/**
 * Where each timer object's own alarm rings (use-timer-alarm), by id:
 * its end as seen running here, from a run this client saw with time
 * left. Kept once it's saved finished: any editor's board saves that
 * within a moment of its end, often before this client's session end
 * (anchored as its record came, so a trip later), and the object's ring
 * is still that moment's. Saved finished before its end (its own -1m in
 * its last minute, or an editor whose clock runs ahead), its alarm rang
 * as that came, so that moment is kept instead: the session's own end
 * later on still rings. Gone with a pause, a reset or the object, whose
 * alarm then doesn't ring.
 */
function useTimerObjectEnds(objects: readonly WhiteboardObject[]): ReadonlyMap<string, number> {
  const ends = useRef(new Map<string, number>());
  useEffect(() => {
    const now = Date.now();
    const seen = new Set<string>();
    for (const o of objects) {
      if (o.type !== "timer") continue;
      seen.add(o.id);
      const end = timerEndsAt(o);
      if (end !== null) {
        // Over before this client saw it run: its alarm stays quiet here.
        if (end > now || ends.current.get(o.id) === end) ends.current.set(o.id, end);
        else ends.current.delete(o.id);
      } else if (o.remainingSec !== 0) ends.current.delete(o.id);
      else {
        // Saved finished: its alarm rang as this came, if that was before its end.
        const at = ends.current.get(o.id);
        if (at !== undefined && now < at) ends.current.set(o.id, now);
      }
    }
    for (const id of Array.from(ends.current.keys())) if (!seen.has(id)) ends.current.delete(id);
  }, [objects]);
  return ends.current;
}

/**
 * The session timer's alarm, for everyone on the board (guests too):
 * as it reaches zero, the tab's title flashes, the chime and a buzz follow
 * if this browser has them on (chime's timesUp, alarm-prefs: off unless
 * turned on), and the board's live region says "Time's up" once (never
 * a toast). Mounted once, by the board.
 *
 * Each change of a run rings at most once: its end, or a -1m that takes
 * it to zero; +1m runs it again, and its new end rings. Only a run this
 * client saw with time left: never on load, or on a join, for a run
 * whose time was already up (its red pill says so).
 *
 * Quiet when a timer object on the board (`objects`) ends at the same
 * moment, running still or saved finished since: its own alarm
 * (use-timer-alarm) rings and says it then, so that moment has one chime,
 * one title and one "Time's up", not two. A running object pinned to the
 * header by someone who can't stop its own clock (a viewer
 * co-facilitator) is that case.
 */
export function useSessionTimerAlarm(
  boardId: string,
  objects: readonly WhiteboardObject[] = []
): void {
  const anchor = useBoardSessionStore((s) => (s.boardId === boardId ? s.timerAnchor : null));
  const label = useBoardSessionStore((s) =>
    s.boardId === boardId ? (s.session?.timer?.label ?? "") : ""
  );
  // Read as it rings, not a reason to look again: the board's objects
  // change far more often than the run.
  const objectEnds = useTimerObjectEnds(objects);
  /** Runs seen with time left here, by id. */
  const sawLeft = useRef(new Set<string>());
  /** Changes rung, by run and change. */
  const rung = useRef(new Set<string>());
  const [wake, setWake] = useState(0);
  useEffect(() => {
    if (!anchor) return;
    const now = Date.now();
    if (timerLeftMs(anchor, now) > 0) {
      sawLeft.current.add(anchor.id);
      if (!anchor.running || anchor.endsAt === null) return;
      // Wakes at its end, and looks again.
      const handle = setTimeout(() => setWake((n) => n + 1), anchor.endsAt - now + 20);
      return () => clearTimeout(handle);
    }
    const key = `${anchor.id}:${anchor.change}`;
    if (!sawLeft.current.has(anchor.id) || rung.current.has(key)) return;
    rung.current.add(key);
    const end = anchor.endsAt ?? now;
    for (const at of Array.from(objectEnds.values())) {
      if (Math.abs(at - end) <= SAME_MOMENT_MS) return;
    }
    timesUp({ title: label ? `Time's up · ${label}` : "Time's up" });
    announceOnBoard(label ? `Time's up: ${label}` : "Time's up");
  }, [anchor, label, wake, objectEnds]);
}

// ─── The status slot's ───────────────────────────────────────────────────

/** Its last stretch: under this much left, a facilitator's compact board shows it in the slot. */
export const SESSION_TIMER_LAST_MS = 60_000;

/**
 * What a facilitator's compact board shows of the session timer in its
 * status slot (lib/pick-status's `sessionTimer`): its last minute as it
 * runs ("0:42 · +1m"), then "Time's up · +1m" for as long as a timer
 * object's time's up shows there (TIMES_UP_NOTICE_MS), the pill staying
 * red after. Null the rest of the time: paused, it isn't running out, so
 * it never holds the slot over the selection or a tool (its pill says
 * Paused). Null for anyone else too (`enabled` false). The
 * board re-renders only as it comes, turns and goes, never each second:
 * the slot counts the seconds down itself (BoardStatus's `countdown`).
 */
export function useSessionTimerStatus(
  boardId: string,
  enabled: boolean
): { leftMs: number; endsAt: number | null } | null {
  const anchor = useBoardSessionStore((s) => (s.boardId === boardId ? s.timerAnchor : null));
  const [wake, setWake] = useState(0);
  useEffect(() => {
    if (!enabled || !anchor?.running || anchor.endsAt === null) return;
    const now = Date.now();
    const turns = [
      anchor.endsAt - SESSION_TIMER_LAST_MS,
      anchor.endsAt,
      anchor.endsAt + TIMES_UP_NOTICE_MS,
    ].filter((at) => at > now);
    if (turns.length === 0) return;
    const handle = setTimeout(() => setWake((n) => n + 1), turns[0] - now + 5);
    return () => clearTimeout(handle);
  }, [enabled, anchor, wake]);
  return useMemo(() => {
    if (!enabled || !anchor) return null;
    const now = Date.now();
    const leftMs = timerLeftMs(anchor, now);
    if (leftMs > 0) {
      if (leftMs >= SESSION_TIMER_LAST_MS || !anchor.running) return null;
      return { leftMs, endsAt: anchor.endsAt };
    }
    if (!anchor.running || anchor.endsAt === null) return null;
    return now - anchor.endsAt < TIMES_UP_NOTICE_MS ? { leftMs: 0, endsAt: anchor.endsAt } : null;
    // `wake` turns it at each of its moments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, anchor, wake]);
}
