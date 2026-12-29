import { MIN_SAMPLE, enoughData, needMore } from "@/lib/analytics/min-sample";
import { fmt, plural } from "@/lib/charts/chart-text";
import { lastDaysText, type AgeingItem } from "@/lib/flow";
import type { CyclePeriod, CycleStats } from "./helpers";

/** The period the statistics read, and the finished items it leaves out. */
export interface PeriodRead {
  period: CyclePeriod;
  /** Items finished before it, from the sources picked. */
  earlier: number;
}

/**
 * The one-sentence answer above the charts: the service-level expectation
 * and how much of the work in progress is already past it.
 *
 *   "85% of items finish within 7 days (14 finished in the last 90 days);
 *    2 items in progress are already older than that."
 *
 * It names the period, since another one gives another number, and says so
 * when the work that would answer it finished before the period.
 */
export function cycleTimeVerdict(
  stats: CycleStats,
  ageing: readonly AgeingItem[],
  sle: { pct: number; days: number | null },
  { period, earlier }: PeriodRead = { period: "all", earlier: 0 }
): string {
  const n = stats.summary.count;
  const inProgress = ageing.length;
  const within = period === "all" ? "" : ` in ${lastDaysText(period)}`;
  if (n === 0 && earlier > 0) {
    return `Nothing with a start date finished${within}. Pick a longer period to read the ${plural(earlier, "item")} finished before that.`;
  }
  if (n === 0) {
    return inProgress > 0
      ? `Nothing finished yet; ${plural(inProgress, "item")} in progress. Cycle times show once work reaches Done.`
      : "No finished items yet.";
  }
  if (!stats.distributionQuoted || sle.days === null) {
    const more = needMore(n, "distribution");
    const expectation = `Finish ${plural(more, "more item")} to set a service-level expectation (it needs ${MIN_SAMPLE.distribution}${within})`;
    // Only when the earlier items would make up the number.
    return enoughData(n + earlier, "distribution") && earlier > 0
      ? `${expectation}, or pick a longer period: ${plural(earlier, "item")} finished before that.`
      : `${expectation}.`;
  }
  const head = `${sle.pct}% of items finish within ${plural(sle.days, "day")} (${n} finished${within})`;
  const unknown = ageing.filter((a) => a.ageDays === null).length;
  const late = ageing.filter((a) => a.ageDays !== null && a.ageDays > (sle.days as number)).length;
  if (unknown)
    return (
      head +
      ". " +
      (inProgress - unknown) +
      " of " +
      inProgress +
      " active items have a verified start. " +
      (late
        ? plural(late, "item") + (late === 1 ? " exceeds" : " exceed") + " the threshold. "
        : "") +
      "Age unknown for " +
      plural(unknown, "item") +
      "."
    );
  if (late > 0) {
    return `${head}; ${plural(late, "item")} in progress ${late === 1 ? "is" : "are"} already older than that.`;
  }
  return inProgress > 0
    ? `${head}; none of the ${plural(inProgress, "item")} in progress is older than that yet.`
    : `${head}.`;
}

/**
 * The answer when work is finished but none of it has a start day, else
 * null. "Nothing finished yet" is what 45 items brought in from Jira used to
 * read as.
 */
export function noStartVerdict(finished: number, withoutStart: number): string | null {
  if (finished > 0 || withoutStart === 0) return null;
  return `${plural(withoutStart, "item")} finished, but nothing says when work on ${withoutStart === 1 ? "it" : "them"} started, so there are no cycle times yet.`;
}

/** "5.3 days" or "—", for a statistic that may not be quoted yet. */
export const daysOrDash = (n: number | null | undefined, quoted: boolean): string =>
  quoted && n !== null && n !== undefined ? fmt(n) : "—";
