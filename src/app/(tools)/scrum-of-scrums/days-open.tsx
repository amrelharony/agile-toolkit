import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { STALE_DAYS } from "./agenda";

const WEEK = 7;
/** Past four weeks a day is too short to see. */
const LONGEST = 4 * WEEK;

/** The one scale all of an agenda's rulers have, in days: whole weeks, enough for the oldest. */
export function daysScale(ages: readonly number[]): number {
  const oldest = Math.max(1, ...ages);
  return Math.min(LONGEST, Math.ceil(oldest / WEEK) * WEEK);
}

/** What stands on the ruler of an entry open for `age` days. */
export function daysMarks(age: number, scale: number, blocker: boolean): RulerMark[] {
  const stale = blocker && age >= STALE_DAYS;
  const color = stale ? "var(--warning)" : undefined;
  return [
    ...(blocker && age > STALE_DAYS
      ? [{ kind: "range", from: STALE_DAYS, to: Math.min(age, scale), color } as const]
      : []),
    ...(blocker ? [{ kind: "gate", at: STALE_DAYS } as const] : []),
    // Older than the scale: an arrow says it goes on.
    age > scale
      ? { kind: "move", from: scale - WEEK / 2, to: scale }
      : { kind: "now", at: age, color },
  ];
}

/**
 * How long an entry has been open, a tick a day (a week on a longer scale). A blocker's
 * has a gate at the day it counts as stale, and what is past it is painted. Decorative: the days are written beside it.
 */
export function DaysOpen({
  age,
  scale,
  blocker,
}: {
  age: number;
  scale: number;
  blocker: boolean;
}) {
  return (
    <Ruler
      max={scale}
      ticks={scale > 2 * WEEK ? scale / WEEK : scale}
      marks={daysMarks(age, scale, blocker)}
      // Its line is at its foot, so that it runs on from words that end beside it.
      className="-mt-2 mb-[3px] w-44"
    />
  );
}
