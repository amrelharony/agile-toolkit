import type { WhiteboardTimer } from "@/lib/stores/workspace-types";

/**
 * A timer widget's clock, worked out from what it saves (WhiteboardTimer):
 * its length (`durationSec`), and either when it started counting
 * (`running`, `startedAt`) or what was left when it stopped
 * (`remainingSec`). Every peer reads the same saved fields, so a late
 * joiner sees what everyone else sees, time's up included.
 *
 * Each change is a patch of those fields only (the timer's clock,
 * lib/widget-use): it works on a locked timer. Start and Pause record no
 * undo step; Reset, ±1m and a new length do, and their undo takes back
 * that change alone (timerCarry). Pure: the caller passes `now` (ms).
 */

type Clock = Pick<WhiteboardTimer, "durationSec" | "running" | "startedAt" | "remainingSec">;

/** A timer's clock: the fields above, and nothing else of it. */
export type TimerClock = Clock;

/** A change to a timer's clock. */
export type ClockPatch = Partial<
  Pick<WhiteboardTimer, "durationSec" | "running" | "startedAt" | "remainingSec">
>;

/** The longest length a timer saves (the validator's cap), seconds. */
export const TIMER_MAX_SEC = 86_400;
/** What ±1m adds or takes off, seconds. */
export const TIMER_STEP_SEC = 60;
/** The bar's preset lengths, seconds. */
export const TIMER_PRESETS = [60, 180, 300, 600, 1200] as const;

/** Seconds left at `now`: counted down from `startedAt` while it runs. Never below 0. */
export function timerRemaining(o: Clock, now: number): number {
  if (o.running && o.startedAt) return Math.max(0, o.durationSec - (now - o.startedAt) / 1000);
  return Math.max(0, o.remainingSec ?? o.durationSec);
}

/** When a running timer reaches zero (ms), or null when it isn't running. */
export function timerEndsAt(o: Clock): number | null {
  return o.running && o.startedAt ? o.startedAt + o.durationSec * 1000 : null;
}

/**
 * Time's up: stopped at zero, as saved (the first peer to see a running
 * timer reach zero saves it so), or still running past its end where
 * nobody has saved that yet. It stays until Reset or +1m.
 */
export function timerTimesUp(o: Clock, now: number): boolean {
  if (!o.running) return o.remainingSec === 0;
  const end = timerEndsAt(o);
  return end !== null && now >= end;
}

/** Start, or go on from where it was paused. Time's up, it starts again from its length. */
export function timerStart(o: Clock, now: number): ClockPatch | null {
  if (o.running) return null;
  const left = o.remainingSec === 0 ? o.durationSec : (o.remainingSec ?? o.durationSec);
  return { running: true, startedAt: now - (o.durationSec - left) * 1000, remainingSec: left };
}

/** Stop, keeping what's left. */
export function timerPause(o: Clock, now: number): ClockPatch | null {
  if (!o.running) return null;
  return { running: false, startedAt: undefined, remainingSec: timerRemaining(o, now) };
}

/** Back to its whole length, stopped. */
export function timerReset(o: Clock): ClockPatch {
  return { running: false, startedAt: undefined, remainingSec: o.durationSec };
}

/** What a running timer saves as it reaches zero: time's up. */
export const TIMER_FINISHED: ClockPatch = { running: false, startedAt: undefined, remainingSec: 0 };

/** A new length (a preset, the length field): stopped, and all of it left. */
export function timerLength(sec: number): ClockPatch {
  return { durationSec: sec, remainingSec: sec, running: false, startedAt: undefined };
}

/**
 * +1m (`deltaSec` 60) or −1m (-60), or null when it can't:
 *   - time's up: +1m runs it again for a minute (−1m has nothing to take);
 *   - not started yet: its length changes (−1m only from over a minute);
 *   - running or paused: the time left changes, never below zero, so a
 *     running timer's −1m in its last minute ends it (time's up).
 * Reset still goes back to its length.
 */
export function timerAdd(o: Clock, deltaSec: number, now: number): ClockPatch | null {
  if (timerTimesUp(o, now)) {
    if (deltaSec <= 0) return null;
    return {
      running: true,
      startedAt: now - (o.durationSec - deltaSec) * 1000,
      remainingSec: deltaSec,
    };
  }
  const left = timerRemaining(o, now);
  if (o.running && o.startedAt) {
    const next = Math.min(TIMER_MAX_SEC, left + deltaSec);
    if (next <= 0) return { ...TIMER_FINISHED };
    return { startedAt: now - (o.durationSec - next) * 1000 };
  }
  if ((o.remainingSec ?? o.durationSec) === o.durationSec) {
    const next = o.durationSec + deltaSec;
    if (next < 1 || next > TIMER_MAX_SEC) return null;
    return timerLength(next);
  }
  const next = Math.min(TIMER_MAX_SEC, Math.max(0, left + deltaSec));
  return next === left ? null : { remainingSec: next };
}

/** `o`'s clock alone, without the fields it doesn't have. */
export function clockOf(o: Clock): TimerClock {
  const out: TimerClock = { durationSec: o.durationSec, running: o.running };
  if (o.startedAt !== undefined) out.startedAt = o.startedAt;
  if (o.remainingSec !== undefined) out.remainingSec = o.remainingSec;
  return out;
}

/** Whether two clocks are the same: nothing started, paused or ended it between them. */
export function sameClock(a: Clock, b: Clock): boolean {
  return (
    a.durationSec === b.durationSec &&
    !!a.running === !!b.running &&
    (a.startedAt ?? null) === (b.startedAt ?? null) &&
    (a.remainingSec ?? null) === (b.remainingSec ?? null)
  );
}

/** Stopped with all of its length left: what a Reset or a new length leaves. */
function isFull(c: Clock): boolean {
  return !c.running && (c.remainingSec ?? c.durationSec) === c.durationSec;
}

/** Stopped at zero, as saved: time's up. */
function stoppedAtZero(c: Clock): boolean {
  return !c.running && c.remainingSec === 0;
}

/**
 * The run going now began from its whole length after `at`: a Start from
 * full or from time's up (timerStart saves all of the length as left).
 */
function freshRunSince(o: Clock, at: number): boolean {
  return (
    !!o.running &&
    o.startedAt !== undefined &&
    o.startedAt >= at &&
    o.remainingSec === o.durationSec
  );
}

/**
 * One step's change to a timer's clock (a Reset, ±1m, a new length: from
 * `from` to `to`, at `at`), made on a clock that has moved on since: a
 * Start, a Pause or its end came after, and stays. An undo step's
 * change is the step's own, backwards (`from` the clock the step left,
 * `to` the one before it); a redo's is the undo's, backwards. Time's up
 * stays up, and a stopped clock stays stopped, a running one running.
 *
 * The length becomes the step's other one, unless someone has set
 * another since: theirs stays.
 *
 * The time left changes by what the step's did then, never below zero
 * nor past the length (a running timer the change takes to zero ends, as
 * a −1m in its last minute would), except where something since has
 * overtaken that change, and only the length's change carries:
 *   - the step filled a clock that was at time's up (a Reset or a new
 *     length), so the Start after it would have filled it anyway;
 *   - the run going now was filled after the step by someone else (a
 *     Start from time's up after the step's own minute ran out, or from
 *     another's Reset);
 *   - someone has set another length since.
 * Then, as for any run started after the step, Cmd+Z never ends it nor
 * leaves it less than a minute (or what it has, if less): it is the
 * countdown everyone is watching now.
 */
export function timerCarry(o: Clock, from: Clock, to: Clock, at: number, now: number): ClockPatch {
  const ownLength = o.durationSec === from.durationSec;
  const length = ownLength ? Math.min(TIMER_MAX_SEC, Math.max(1, to.durationSec)) : o.durationSec;
  if (timerTimesUp(o, now)) {
    // Saved finished, so a new length can't put a run back on.
    return o.running ? { durationSec: length, ...TIMER_FINISHED } : { durationSec: length };
  }
  const running = !!(o.running && o.startedAt);
  const live = timerRemaining(o, now);
  const fresh = freshRunSince(o, at);
  const overtaken = !ownLength || (stoppedAtZero(to) && isFull(from)) || (fresh && !isFull(from));
  const shift = overtaken
    ? length - o.durationSec
    : timerRemaining(to, at) - timerRemaining(from, at);
  let left = Math.min(length, Math.max(0, live + shift));
  if (overtaken || fresh) {
    left = Math.min(length, Math.max(left, Math.min(live, TIMER_STEP_SEC)));
  }
  if (running) {
    if (left <= 0) return { durationSec: length, ...TIMER_FINISHED };
    return { durationSec: length, startedAt: now - (length - left) * 1000 };
  }
  return { durationSec: length, remainingSec: left };
}

/** "4:05": minutes (any number of them) and seconds, rounded down. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A length typed into the bar's field, seconds, or null for anything
 * else: "7" (minutes), "7:30", "90:00" or "1:30:00", from 1 s up to
 * TIMER_MAX_SEC.
 */
export function parseClock(text: string): number | null {
  const t = text.trim();
  let sec: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,4})$/.exec(t))) sec = Number(m[1]) * 60;
  else if ((m = /^(\d{1,4}):([0-5]?\d)$/.exec(t))) sec = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(t))) {
    sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return sec !== null && sec >= 1 && sec <= TIMER_MAX_SEC ? sec : null;
}
