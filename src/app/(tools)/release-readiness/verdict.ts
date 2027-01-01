/**
 * Release Readiness: the one-sentence answers. Each release in planning says
 * whether it's ready and what's still open; the page leads with how
 * releases have gone out, once enough have, and else with the next release.
 * Pure.
 */

import type { Release, Story } from "@/lib/stores/workspace-types";
import type { GateResult } from "@/lib/releases/auto-gates";
import type { ReleaseStats } from "@/lib/releases/model";
import { linkedStoriesOf } from "@/lib/releases/notes";
import { MIN_SAMPLE, enoughData, needMore } from "@/lib/analytics/min-sample";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { planMoves } from "@/lib/releases/plans";
import { dayLabel, daysBetween, nameOf, plannedWhen, shipTiming } from "./text";

/** "8 of 10 done" over the stories a release links, for the exports; null with none. */
export function storiesDoneText(
  r: Pick<Release, "storyIds">,
  stories: readonly Story[]
): string | null {
  const { done, notDone } = linkedStoriesOf(r, stories);
  const all = done.length + notDone.length;
  return all === 0 ? null : `${done.length} of ${all} done`;
}

/**
 * "2 of its 10 stories aren't done: “Login” and “Search”", or null when the
 * stories it links are all done (or it links none). Stories deleted since
 * don't count. The Definition of Done gate reads the done ones only, so it
 * passed while others had gone back to In progress.
 */
export function unfinishedText(
  r: Pick<Release, "storyIds">,
  stories: readonly Story[]
): string | null {
  const { done, notDone } = linkedStoriesOf(r, stories);
  if (notDone.length === 0) return null;
  const all = done.length + notDone.length;
  const names = notDone.slice(0, 3).map((s) => `“${s.title.trim() || "an untitled story"}”`);
  const more = notDone.length - names.length;
  const which = listAnd(more > 0 ? [...names, `${more} more`] : names);
  if (done.length === 0) {
    return all === 1 ? `its story isn't done: ${which}` : `none of its ${all} stories is done yet`;
  }
  return `${notDone.length} of its ${all} stories ${notDone.length === 1 ? "isn't" : "aren't"} done: ${which}`;
}

const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;

/**
 * "v3.4 is ready: all 9 gates pass." / "2 gates still open on v3.4,
 * planned in 3 days: Rollback tested and SRE review." / "v3.4 isn't ready: 2
 * of its 10 stories aren't done…" For a release that went out, how it went.
 */
export function releaseVerdict(
  r: Release,
  results: readonly GateResult[],
  today: string,
  stories: readonly Story[] = []
): string {
  const name = nameOf(r);
  const open = results.filter((g) => !g.passed);
  if (r.status === "planning") {
    const unfinished = unfinishedText(r, stories);
    if (results.length === 0) {
      const gates = `${name} has no gates to check: add some under Gates.`;
      return unfinished ? `${gates} ${sentence(unfinished)}` : gates;
    }
    if (open.length === 0 && unfinished) {
      return `${name} isn't ready: ${unfinished}. ${results.length === 1 ? "Its one gate passes" : "Every gate passes"}.`;
    }
    if (open.length === 0) {
      return results.length === 1
        ? `${name} is ready: its one gate passes.`
        : `${name} is ready: all ${results.length} gates pass.`;
    }
    const what = open.length === 1 ? "1 gate still open" : `${open.length} gates still open`;
    const gates = `${what} on ${name}, ${plannedWhen(r.plannedDate, today)}: ${listAnd(open.map((g) => g.label))}.`;
    return unfinished ? `${gates} ${sentence(unfinished)}` : gates;
  }
  const { first, moves } = planMoves(r, r.shippedDate);
  const slip = moves > 0 ? daysBetween(first, r.shippedDate) : null;
  const timing = [
    shipTiming(r.shippedDate, r.plannedDate),
    slip !== null && slip > 0 ? `${plural(slip, "day")} after the first date planned` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const gates =
    results.length === 0
      ? ""
      : open.length === 0
        ? " with every gate passed"
        : ` with ${open.length} of ${results.length} gates open`;
  const shipped = `${name} shipped ${dayLabel(r.shippedDate)}${timing ? ` (${timing})` : ""}${gates}`;
  if (r.status === "rolled_back") {
    return `${shipped}, and was rolled back${r.rolledBackAt ? ` ${dayLabel(r.rolledBackAt)}` : ""}.`;
  }
  return `${shipped}.`;
}

/** The release in planning planned soonest (the one the team is working towards). */
export function nextRelease(releases: readonly Release[]): Release | undefined {
  return releases
    .filter((r) => r.status === "planning")
    .sort((a, b) => (a.plannedDate || "9999").localeCompare(b.plannedDate || "9999"))[0];
}

/**
 * "The date moved on all 4: by the first one planned, 0 of 4 were on time, 21
 * days late on average." "" when no planned date moved. A date moved with
 * everyone's agreement isn't a slip, so this stands beside the rate, not in
 * its place.
 */
export function firstDateText(
  stats: Pick<ReleaseStats, "shipped" | "moved" | "onTimeFirst" | "avgDaysPastFirst">
): string {
  if (stats.moved === 0) return "";
  const n = stats.shipped;
  const late = n - stats.onTimeFirst;
  const days = Math.round((stats.avgDaysPastFirst ?? 0) * 10) / 10;
  const by = `${plural(days, "day")} late${late > 1 ? " on average" : ""}`;
  const tail =
    late === 0
      ? ""
      : late === n
        ? `, ${by}`
        : `; the other ${late === 1 ? "one was" : `${late} were`} ${by}`;
  const which = stats.moved === n ? (n === 1 ? "it" : `all ${n}`) : `${stats.moved} of them`;
  return `The date moved on ${which}: by the first one planned, ${stats.onTimeFirst} of ${n} ${stats.onTimeFirst === 1 ? "was" : "were"} on time${tail}.`;
}

/**
 * The page's verdict. With enough ships to quote a rate: "3 of 5 ships were
 * on time; 2 were rolled back; Rollback tested is skipped most." Before
 * then, how many more ships it needs, after the next release's readiness.
 */
export function overallVerdict({
  releases,
  stats,
  labelOf,
  next,
}: {
  releases: readonly Release[];
  stats: ReleaseStats;
  labelOf: (gateId: string) => string;
  /** The next release in planning and its verdict, if there is one. */
  next?: string;
}): string {
  if (releases.length === 0) return "No releases yet.";
  const ships = stats.shipped;
  if (!enoughData(ships, "average")) {
    const more = needMore(ships, "average");
    const sofar =
      ships === 0
        ? "Nothing has shipped yet"
        : `${plural(ships, "ship")} so far: ${more} more to see how often releases go out on time`;
    return next ? `${next.replace(/\.$/, "")}. ${sofar}.` : `${sofar}.`;
  }
  const onTime = `${stats.onTime} of ${ships} ships ${stats.onTime === 1 ? "was" : "were"} on time`;
  const rolledBack =
    stats.rolledBack === 0
      ? "none was rolled back"
      : stats.rolledBack === 1
        ? "1 was rolled back"
        : `${stats.rolledBack} were rolled back`;
  const hotfixes = stats.fixed > 0 ? ` and ${stats.fixed} needed a hotfix` : "";
  return `${onTime}; ${rolledBack}${hotfixes}; ${skippedMost(stats, labelOf)}. ${firstDateText(stats)}`.trim();
}

/** The gate skipped most, or every one that ties for it: naming the first of them singled it out. */
function skippedMost(stats: ReleaseStats, labelOf: (gateId: string) => string): string {
  const most = stats.skippedByGate.filter(
    (g) => g.skipped > 0 && g.skipped === stats.skippedByGate[0].skipped
  );
  if (most.length === 0) return "no gate was skipped";
  if (most.length > 3) return `${most.length} gates tie as the most skipped`;
  return `${listAnd(most.map((g) => g.label ?? labelOf(g.gateId)))} ${most.length === 1 ? "is" : "are"} skipped most`;
}

/** Shown with the % on time while it's hidden. */
export const ON_TIME_MIN = MIN_SAMPLE.average;
