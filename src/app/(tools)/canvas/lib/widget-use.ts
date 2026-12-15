import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Using a widget, as against editing it. A timer's buttons run its clock
 * and a vote's buttons cast and reveal ballots and start the next round: neither moves, restyles
 * or renames anything, so a locked timer or vote (locked so nobody drags
 * it away mid-retro) still works. The board's onObjectUse lets a locked
 * object take these fields only.
 *
 * A timer's clock runs on its own: Start, Pause and its end are live
 * state, not a document edit. They record no undo step, and undo and redo
 * never wind them back (withLiveClock), so a facilitator's Cmd+Z can't
 * stop everyone's timer. A Reset, ±1m and a new length are edits of it:
 * each is an undo step, whose undo and redo put that timer's clock back
 * (a mistaken Reset of a running timer comes back running) if nothing has
 * moved it since; after a Start, a Pause or its end, they take back (or
 * make again) that change alone, and it stays running or stopped as it is
 * (timerCarry).
 */

/**
 * How a change to a timer's clock is kept: "live" (Start, Pause, its end)
 * adds no undo step; "step" (Reset, ±1m, a new length) is one, which takes
 * the change back.
 */
export type ClockChange = "live" | "step";

/** A timer's clock: what Start, Pause, Reset, ±1m and a new length change. */
export const TIMER_CLOCK_FIELDS: readonly string[] = [
  "running",
  "startedAt",
  "remainingSec",
  "durationSec",
];

/** A vote's ballots, its reveal and its round (New round: lib/vote-stats). */
export const VOTE_USE_FIELDS: readonly string[] = ["votes", "revealed", "round"];

/** The fields using `o` may change: none for anything but a timer or a vote. */
export function fieldsInUse(o: WhiteboardObject): readonly string[] {
  if (o.type === "timer") return TIMER_CLOCK_FIELDS;
  if (o.type === "voting") return VOTE_USE_FIELDS;
  return [];
}

/** `patch` cut to what using `o` may change, or null when nothing is left. */
export function patchForUse(
  o: WhiteboardObject,
  patch: Partial<WhiteboardObject>
): Partial<WhiteboardObject> | null {
  const allowed = fieldsInUse(o);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (allowed.includes(key)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? (out as Partial<WhiteboardObject>) : null;
}

/**
 * Whether `patch` only uses `o` (a timer's clock, a vote's ballots, reveal
 * or round): what a locked one still takes, from its own buttons or the
 * bar's.
 */
export function isUsePatch(o: WhiteboardObject, patch: Partial<WhiteboardObject>): boolean {
  const allowed = fieldsInUse(o);
  const keys = Object.keys(patch);
  return keys.length > 0 && keys.every((k) => allowed.includes(k));
}

/** Whether `patch` changes any of `o`'s clock (`o` a timer). */
export function touchesClock(o: WhiteboardObject, patch: Partial<WhiteboardObject>): boolean {
  return o.type === "timer" && Object.keys(patch).some((k) => TIMER_CLOCK_FIELDS.includes(k));
}

/** Whether `patch` changes `o`'s clock and nothing else (`o` a timer). */
export function isClockPatch(o: WhiteboardObject, patch: Partial<WhiteboardObject>): boolean {
  if (o.type !== "timer") return false;
  const keys = Object.keys(patch);
  return keys.length > 0 && keys.every((k) => TIMER_CLOCK_FIELDS.includes(k));
}

/**
 * `restored` (an undo or redo step's copy) with the clock `live` has now,
 * when both are the same timer: a step that didn't set its clock puts
 * back its name, place and look, and the countdown goes on as it is.
 */
export function withLiveClock(
  restored: WhiteboardObject,
  live: WhiteboardObject | undefined
): WhiteboardObject {
  if (restored.type !== "timer" || live?.type !== "timer") return restored;
  const out: Record<string, unknown> = { ...restored };
  for (const key of TIMER_CLOCK_FIELDS) {
    const value = (live as unknown as Record<string, unknown>)[key];
    if (value === undefined) delete out[key];
    else out[key] = value;
  }
  return out as unknown as WhiteboardObject;
}
