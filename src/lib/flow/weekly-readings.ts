const DAY_MS = 86_400_000;

/**
 * A daily series thinned for a test that assumes its readings don't depend on
 * each other: the last count, and one from each week before it: each at least seven days
 * before the one after. Snapshots typed weekly or less often all stay.
 */
export function weeklyReadings<T extends { date: string }>(series: readonly T[]): T[] {
  const out: T[] = [];
  let next = Number.POSITIVE_INFINITY;
  for (let i = series.length - 1; i >= 0; i--) {
    const at = Date.parse(series[i].date);
    if (!(next - at >= 7 * DAY_MS)) continue;
    out.unshift(series[i]);
    next = at;
  }
  return out;
}
