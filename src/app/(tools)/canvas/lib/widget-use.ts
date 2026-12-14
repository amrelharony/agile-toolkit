import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Using a widget, as against editing it. A timer's buttons run its clock
 * and a vote's buttons cast and reveal ballots: neither moves, restyles
 * or renames anything, so a locked timer or vote (locked so nobody drags
 * it away mid-retro) still works. The board's onObjectUse lets a locked
 * object take these fields only.
 *
 * A timer's clock is live state, not a document edit: changing it records
 * no undo step, and undo and redo never wind it back (withLiveClock), so a
 * facilitator's Cmd+Z can't stop everyone's timer.
 */

/** A timer's clock: what Start, Pause, Reset, ±1m and a new length change. */
export const TIMER_CLOCK_FIELDS: readonly string[] = [
  "running",
  "startedAt",
  "remainingSec",
  "durationSec",
];

/** A vote's ballots and its reveal. */
export const VOTE_USE_FIELDS: readonly string[] = ["votes", "revealed"];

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

/** Whether `patch` changes `o`'s clock and nothing else (`o` a timer). */
export function isClockPatch(o: WhiteboardObject, patch: Partial<WhiteboardObject>): boolean {
  if (o.type !== "timer") return false;
  const keys = Object.keys(patch);
  return keys.length > 0 && keys.every((k) => TIMER_CLOCK_FIELDS.includes(k));
}

/**
 * `restored` (an undo or redo step's copy) with the clock `live` has now,
 * when both are the same timer: the step puts back its name, place and
 * look, and the countdown goes on as it is.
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
