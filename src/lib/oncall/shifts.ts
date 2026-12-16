/**
 * On-Call Roster — which shift is on call at a moment. The page's Log page
 * credits a page to a shift on call now (the user picks when shifts
 * overlap), and the agent's `tool.oncall_roster.log_page` credits a page
 * only to a shift on call at the page's time, both by these rules, so
 * neither can put a page on a shift that wasn't on call when it fired. Over
 * MCP, where the clock is the
 * server's, a time that names its offset is judged on the date written in it
 * ({@link writtenDate}, {@link shiftsOnCallOn}).
 */

/** The dates a shift covers (`YYYY-MM-DD`, start and end inclusive). */
export interface ShiftWindow {
  startDate: string;
  endDate: string;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Milliseconds for a date or a timestamp. R5: a `YYYY-MM-DD` string is read
 * as LOCAL midnight so the start/end of the shift window matches the user's
 * clock, not UTC midnight. `new Date("YYYY-MM-DD")` parses as UTC midnight
 * and then `setHours(23,59,...)` set local hours — mixing the two produced a
 * UTC-offset-shifted window so a page logged "noon local" could fall outside
 * the shift the user perceived as covering it. NaN when unreadable.
 */
export function parseLocalDate(s: string): number {
  if (DATE_ONLY.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }
  return new Date(s).getTime();
}

/** Whether `shift` is on call at `ts`: from its start date to the end of its end date. */
export function shiftCovers(shift: ShiftWindow, ts: number): boolean {
  const start = parseLocalDate(shift.startDate);
  const endDate = new Date(parseLocalDate(shift.endDate));
  // Inclusive end-of-day so a same-day shift covers events that day.
  endDate.setHours(23, 59, 59, 999);
  const end = endDate.getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return ts >= start && ts <= end;
}

/** Every shift on call at `ts`, in roster order. */
export function shiftsOnCallAt<S extends ShiftWindow>(shifts: readonly S[], ts: number): S[] {
  return shifts.filter((s) => shiftCovers(s, ts));
}

/**
 * An ISO date-time that names its offset: `YYYY-MM-DDTHH:MM[:SS[.sss]]`
 * then `Z` or `±HH:MM`, with a T or, as RFC 3339 allows, one space between
 * the date and the time. Group 1 is the date as written.
 */
const ZONED_ISO =
  /^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * The calendar date `ts` is written on, when it names its offset:
 * `2026-05-07T18:00:00-08:00` (or `2026-05-07 18:00:00-08:00`) is 7 May to
 * whoever stamped it, though it is 8 May in UTC. Null for any other string,
 * or one that isn't a time.
 */
export function writtenDate(ts: string): string | null {
  const m = ZONED_ISO.exec(ts);
  return m && !Number.isNaN(new Date(ts).getTime()) ? m[1] : null;
}

/**
 * Every shift on call on the calendar day `date` (`YYYY-MM-DD`), in roster
 * order. The day and the shift's dates are each read as the running clock's
 * midnight, which is comparing `startDate <= date <= endDate` as written,
 * whatever that clock's zone.
 */
export function shiftsOnCallOn<S extends ShiftWindow>(shifts: readonly S[], date: string): S[] {
  return shiftsOnCallAt(shifts, parseLocalDate(date));
}

/**
 * The shifts on call ranked as {@link creditedShift} picks: the newest start
 * first, on equal starts the one added first. The page's Log page lists
 * overlapping shifts in this order, the first one preselected.
 */
export function rankedOnCall<S extends ShiftWindow>(onCall: readonly S[]): S[] {
  return [...onCall].sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/**
 * Which of the shifts on call when a page fired it is credited to when no
 * one names a shift. For overlapping shifts (handover days), the newest
 * start wins so a hand-over to the next shift is reflected immediately; on
 * equal starts, the one added first. The page preselects it and lets the
 * user pick another shift on call.
 */
export function creditedShift<S extends ShiftWindow>(onCall: readonly S[]): S | null {
  return rankedOnCall(onCall)[0] ?? null;
}

/** The shift a page at `ts` is credited to (see {@link creditedShift}). */
export function activeShiftAt<S extends ShiftWindow>(shifts: readonly S[], ts: number): S | null {
  return creditedShift(shiftsOnCallAt(shifts, ts));
}
