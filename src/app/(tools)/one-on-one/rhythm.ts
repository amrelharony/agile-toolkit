/**
 * Where a report's 1:1s stand on the last 26 weeks, and a little way past today for
 * the next one. Pure. Places are shares of the lane's length.
 */

import { daysBetween, type ReportCadence } from "./model";

/** The timeline's span: the last 26 weeks, today included. */
export const TIMELINE_DAYS = 182;

/** The furthest past today the lanes run; a later 1:1 is only pointed at. */
export const AHEAD_MAX = 42;

export interface RhythmLane {
  key: string;
  name: string;
  /** A place for each 1:1 on its own day. */
  dots: number[];
  /** From the day the next one was due to today, for a report past their cadence. */
  lapse: { from: number; to: number } | null;
  /** The next 1:1; `beyond` when it is further off than the lanes run. */
  next: { at: number; beyond: boolean } | null;
}

export interface Rhythm {
  lanes: RhythmLane[];
  today: number;
  /** Every fourth week, counted back from today. */
  ticks: number[];
}

type Row = Pick<ReportCadence, "key" | "name" | "dates" | "overdueBy" | "nextDate">;

export function layoutRhythm(rows: readonly Row[], today: string): Rhythm {
  const until = (r: Row) => {
    const days = r.nextDate === null ? null : daysBetween(today, r.nextDate);
    return days !== null && days > 0 ? days : null;
  };
  const ahead = Math.min(AHEAD_MAX, Math.max(0, ...rows.map((r) => until(r) ?? 0)));
  const last = TIMELINE_DAYS - 1;
  /** `day` counts from today: -7 is a week ago. */
  const at = (day: number) => (last + day) / (last + ahead);
  return {
    today: at(0),
    ticks: Array.from({ length: Math.floor(last / 28) }, (_, i) => at(-28 * (i + 1))).reverse(),
    lanes: rows.map((r) => {
      const next = until(r);
      return {
        key: r.key,
        name: r.name,
        dots: r.dates.flatMap((d) => {
          const ago = daysBetween(d, today);
          return ago === null || ago < 0 || ago > last ? [] : [at(-ago)];
        }),
        lapse: r.overdueBy === null ? null : { from: at(-Math.min(last, r.overdueBy)), to: at(0) },
        next: next === null ? null : { at: at(Math.min(ahead, next)), beyond: next > ahead },
      };
    }),
  };
}
