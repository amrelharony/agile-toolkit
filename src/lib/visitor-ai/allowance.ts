/**
 * How many AI uses a visitor has left with Amr's AI, for the tools that show
 * it (Coaching Studio's talk):
 *
 *   messagesLeft   the uses left now: the day's, or fewer in busy hours;
 *                  unknown again once the Cairo day the route answered in is
 *                  over (dayOver), so the next use asks it
 *   dayOver        the Cairo day the route last answered in is over, its count
 *                  with it (the meter counts by Cairo's day)
 *   peakOver       the busy-hours window the route reported is over
 *
 * Intl only: no React and no agent runtime.
 */

import type { VisitorQuota } from "@/lib/agent/store";

let cairoFormat: Intl.DateTimeFormat | null = null;

/** The calendar date in Cairo, the day the route's meter counts by (migration 0037). */
const cairoDate = (d: Date): string =>
  (cairoFormat ??= new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })).format(d);

/**
 * The Cairo day the route last answered in is over by `now`, so the day's
 * count it gave (none left, say) no longer holds: a new day's allowance waits
 * for the next use to ask for it. An allowance with no time on it counts
 * as just now.
 */
export function dayOver(quota: VisitorQuota | null, now: Date): boolean {
  return (
    !!quota &&
    quota.receivedAt !== undefined &&
    cairoDate(new Date(quota.receivedAt)) !== cairoDate(now)
  );
}

/** The busy-hours window the route last reported is over by `now` (its smaller allowance no longer applies). */
export function peakOver(quota: VisitorQuota | null, now: Date): boolean {
  return !!quota?.peak && !!quota.peakEndsAt && new Date(quota.peakEndsAt) <= now;
}

/**
 * A visitor's AI uses left at `now`: today's, or fewer in busy hours while
 * the window the route reported lasts. Null before the route has said, and
 * again once its Cairo day is over (dayOver): not known until it says again.
 */
export function messagesLeft(quota: VisitorQuota | null, now: Date = new Date()): number | null {
  if (!quota || dayOver(quota, now)) return null;
  return quota.peak && quota.peakRemaining !== null && !peakOver(quota, now)
    ? Math.min(quota.remaining, quota.peakRemaining)
    : quota.remaining;
}
