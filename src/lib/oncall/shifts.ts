/**
 * On-Call Roster — which shift is on call at a moment. The page's Log page
 * credits a page to the shift on call now, and the agent's
 * `tool.oncall_roster.log_page` credits a page only to a shift on call at
 * the page's time, both by these rules, so neither can put a page on a shift
 * that wasn't on call when it fired.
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
 * The shift a page at `ts` is credited to. For overlapping shifts (handover
 * days), the newest start wins so a hand-over to the next shift is reflected
 * immediately; on equal starts, the one added first.
 */
export function activeShiftAt<S extends ShiftWindow>(shifts: readonly S[], ts: number): S | null {
  const candidates = shiftsOnCallAt(shifts, ts);
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
}
