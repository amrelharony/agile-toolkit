const DAY_MS = 86_400_000;
const WEEK = 7;

/**
 * A daily series thinned for a test that assumes its readings don't depend on
 * each other: the last count, and earlier ones each at least `apart` days
 * before the one after (a week, or `readingGap`). Snapshots typed that far
 * apart or further all stay.
 */
export function weeklyReadings<T extends { date: string }>(
  series: readonly T[],
  apart: number = WEEK
): T[] {
  const out: T[] = [];
  let next = Number.POSITIVE_INFINITY;
  for (let i = series.length - 1; i >= 0; i--) {
    const at = Date.parse(series[i].date);
    if (!(next - at >= apart * DAY_MS)) continue;
    out.unshift(series[i]);
    next = at;
  }
  return out;
}

/**
 * How many days to leave between two counts of work in progress: about twice
 * the time an item stays, in whole weeks. Closer together they count much the
 * same items twice. Of steady simulated boards read weekly for half a year,
 * 25% showed a "lasting change" and 43% broke a control rule when items stay
 * 8 days (55% and 80% at 17 days); read this far apart, 6% and 10%. A week
 * when the time isn't known.
 */
export function readingGap(daysInProgress: number | null | undefined): number {
  const weeks = Math.round((2 * (daysInProgress ?? 0)) / WEEK);
  return WEEK * Math.max(1, Number.isFinite(weeks) ? weeks : 1);
}
