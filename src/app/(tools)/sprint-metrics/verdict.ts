/**
 * The trend in one sentence, from the same summary as the charts: how often
 * the team met its commitment or did more, what it carried over and how much
 * its scope changed mid-sprint. Null below MIN_SAMPLE.average finished
 * sprints, where the page says how many more to close instead.
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { pointsASprint } from "./view";
import type { SprintTrendSummary } from "@/lib/sprints/trends";

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function trendVerdict(summary: SprintTrendSummary): string | null {
  const n = summary.rows.length;
  if (n < MIN_SAMPLE.average) return null;
  const over = `Over the last ${n} sprints`;
  const { sayDo, carryOver, churn } = summary;
  const parts: string[] = [];
  const ofThese = sayDo.considered < n ? ` (of ${sayDo.considered} with one)` : "";
  if (sayDo.considered === 0) {
    parts.push("no sprint had a commitment to meet");
  } else if (sayDo.met > 0) {
    parts.push(`the team met its commitment ${times(sayDo.met)}${ofThese}`);
    if (sayDo.over > 0) parts.push(`did more than it committed ${times(sayDo.over)}`);
  } else if (sayDo.over > 0) {
    // Above the 90–110% band is a grade of its own, not a commitment missed.
    parts.push(`the team did more than it committed ${times(sayDo.over)}${ofThese}`);
    const short = sayDo.close + sayDo.missed;
    if (short > 0) parts.push(`fell short ${times(short)}`);
  } else {
    parts.push("the team never met its commitment");
  }
  if (carryOver.meanPoints !== null) {
    parts.push(`carried over ${pointsASprint(carryOver.meanPoints)}`);
  }
  if (churn.meanPct !== null) {
    parts.push(`changed ${churn.meanPct}% of its scope mid-sprint`);
  }
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${over} ${list}.`;
}
