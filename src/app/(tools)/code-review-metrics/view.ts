/**
 * What the Code Review Metrics page shows, worked out from
 * lib/quality/review: hours wording, a PR's state, and the team-level
 * charts' summaries and tables. Pure, so the page, the Markdown export and
 * the tests read the same text. There is no per-author view on purpose: the
 * page reads review flow by PR size, not people.
 */

import { NO_VALUE, listAnd, plural, type ChartText } from "@/lib/charts/chart-text";
import { enoughData, needMore, type SampleKind } from "@/lib/analytics/min-sample";
import { periodLabel } from "@/lib/analytics/periods";
import {
  formatReviewHours,
  reviewTimes,
  windowMinutes,
  workingBasisLabel,
  type ReviewBand,
  type ReviewSummary,
  type ReviewTimes,
  type ReviewWait,
} from "@/lib/quality/review";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import type { CodeReviewWorkingWindow, PrSample } from "@/lib/stores/workspace-types";

/**
 * What a CSV check's ready rows will count, before they are imported: the
 * working-hours basis, and the first merged row's cycle time worked out on
 * it ("Working hours count Mon–Fri, 09:00–17:00: PR 7 comes to 1.5 working
 * hours from open to merge (65.5 elapsed)."). Null with no ready rows.
 */
export function importBasisText(
  ready: readonly PrSample[],
  calendar: WorkingCalendar,
  window: CodeReviewWorkingWindow | null | undefined
): string | null {
  if (ready.length === 0) return null;
  const basis = `Working hours count ${workingBasisLabel(calendar, window)}`;
  const win = windowMinutes(window);
  for (const s of ready) {
    const t = reviewTimes(s, calendar, win);
    if (t.cycleWorkingH === null || t.cycleH === null) continue;
    const who = s.prNumber?.trim() ? `PR ${s.prNumber.trim()}` : `${s.author}'s PR`;
    const working = formatReviewHours(t.cycleWorkingH);
    const unit = working === "1" ? "working hour" : "working hours";
    return `${basis}: ${who} comes to ${working} ${unit} from open to merge (${formatReviewHours(t.cycleH)} elapsed).`;
  }
  return `${basis}.`;
}

/** "3.5 h", or "—" for a number not worth quoting. */
export const hoursText = (h: number | null) =>
  h === null ? NO_VALUE : `${formatReviewHours(h)} h`;

/**
 * What a KPI under its minimum sample (`kind`) still needs, as a full
 * clause with the right plural: "Log 1 more merged PR to see it".
 */
export const moreToSee = (count: number, kind: SampleKind, [one, many]: [string, string]) =>
  `Log ${plural(needMore(count, kind), `more ${one}`, `more ${many}`)} to see it`;

const REVIEWED: [string, string] = ["PR with a first review", "PRs with a first review"];
const MERGED: [string, string] = ["merged PR", "merged PRs"];

/**
 * What a median's tile says under it: the elapsed median and the PRs it
 * counts ("8 h elapsed · 22 reviewed, 3 still waiting"); how many got there
 * while fewer than half have ("6 of 14 reviewed; the rest waited up to 48 h");
 * or what to log to see it.
 */
export function waitHint(w: ReviewWait, what: "review" | "merge"): string {
  const got = what === "review" ? "reviewed" : "merged";
  if (w.medianWorkingH !== null) {
    const prs =
      w.waiting === 0
        ? plural(w.reached, "PR")
        : `${w.reached} ${got}, ${w.waiting} still ${what === "review" ? "waiting" : "open"}`;
    return w.medianH === null ? prs : `${hoursText(w.medianH)} elapsed · ${prs}`;
  }
  if (w.notHalf) {
    const rest = what === "review" ? "waited" : "open";
    return `${w.reached} of ${w.reached + w.waiting} ${got}; the rest ${rest} up to ${hoursText(w.longestWaitingWorkingH)}`;
  }
  return moreToSee(w.reached, "average", what === "review" ? REVIEWED : MERGED);
}

/** What the P85 tile says under it: what it means, why it can't be said yet, or what to log. */
export function p85Hint(w: ReviewWait): string {
  if (w.p85WorkingH !== null) return "85% merge within this";
  return enoughData(w.reached, "distribution")
    ? "Fewer than 85% have merged so far"
    : moreToSee(w.reached, "distribution", MERGED);
}

/**
 * How the PRs still open count, for the line under the cards, or null when
 * none is and every merged one has its first review. "Open PRs count up to
 * when each was last saved, 23 Dec, 14:05 at the latest."
 */
export function waitingText(s: ReviewSummary, today: string): string | null {
  const parts: string[] = [];
  if (s.missingReviewTime > 0) {
    parts.push(
      `${plural(s.missingReviewTime, "open PR")} ${s.missingReviewTime === 1 ? "has" : "have"} review comments but no first review time. Add the first comment time to include ${s.missingReviewTime === 1 ? "it" : "them"} in review timing.`
    );
  }
  if (s.asOf !== null) {
    parts.push(
      `Open PRs count up to when each was last saved, ${whenText(s.asOf, today)} at the latest: edit one, or import a fresh export from GitHub or GitLab, to bring it up to date.`
    );
  }
  const { untimed } = s.toMerge;
  if (untimed > 0) {
    parts.push(
      `${plural(untimed, "open PR")} ${untimed === 1 ? "isn't" : "aren't"} counted yet: edit and save ${untimed === 1 ? "it" : "each"}, or import a fresh export.`
    );
  }
  if (s.mergedWithoutReview > 0 && s.firstReview.count > 0) {
    parts.push(
      `${plural(s.mergedWithoutReview, "PR")} merged with no first review recorded ${s.mergedWithoutReview === 1 ? "isn't" : "aren't"} in that median.`
    );
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * A stored wall-clock time as people read it: "16 Oct, 16:30", with the year
 * when it isn't `today`'s ("16 Oct 2025, 16:30").
 */
export function whenText(value: string | undefined, today: string): string {
  if (!value) return NO_VALUE;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value);
  if (!m) return value;
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(m[1] === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
  return m[4] ? `${day}, ${m[4]}:${m[5]}` : day;
}

/**
 * A PR's state in the list: its working cycle, "Open" with the working
 * hours it had been when last saved (`openH`), or that its dates are out of
 * order.
 */
export function stateText(t: ReviewTimes, openH: number | null = null): string {
  if (t.status === "invalid") return "Dates out of order";
  if (t.status === "open") return openH === null ? "Open" : `Open, ${hoursText(openH)} so far`;
  return `${hoursText(t.cycleWorkingH)} working`;
}

/** A size band's median cell: the hours, that fewer than half got there, or "—" for too few PRs. */
const bandCell = (h: number | null, notHalf: boolean) =>
  h !== null ? formatReviewHours(h) : notHalf ? "Not half yet" : NO_VALUE;

/** The PR-size view: the band whose merges are slowest, and a row per band. */
export function bandChartText(bands: readonly ReviewBand[]): ChartText {
  const timed = bands.filter((b) => b.medianCycleWorkingH !== null);
  const slowest = [...timed].sort(
    (a, b) => (b.medianCycleWorkingH as number) - (a.medianCycleWorkingH as number)
  )[0];
  // Slower than any band with a median: half of them haven't merged at all.
  const stuck = bands.filter((b) => b.cycleNotHalf).map((b) => b.label);
  const summary =
    timed.length === 0
      ? stuck.length > 0
        ? ""
        : "No PR size has enough merges for a median yet."
      : timed.length === 1 || stuck.length > 0
        ? `${slowest.label}: half merge within ${hoursText(slowest.medianCycleWorkingH)} of working time.`
        : `${slowest.label} take longest to merge: half within ${hoursText(slowest.medianCycleWorkingH)} of working time.`;
  return {
    summary: [summary, stuck.length > 0 ? `${listAnd(stuck)}: fewer than half have merged.` : ""]
      .filter(Boolean)
      .join(" "),
    table: {
      columns: [
        "PR size",
        "PRs",
        "Merged",
        "Median first review (working h)",
        "Median cycle (working h)",
        "Median comments",
      ],
      rows: bands.map((b) => [
        b.label,
        b.n,
        b.merged,
        bandCell(b.medianFirstReviewWorkingH, b.firstReviewNotHalf),
        bandCell(b.medianCycleWorkingH, b.cycleNotHalf),
        b.medianComments ?? NO_VALUE,
      ]),
    },
  };
}

/** The weekly median line: first and last week with a median, and a row per week. */
export function weeklyChartText(weekly: ReviewSummary["weekly"]): ChartText {
  const timed = weekly.filter((w) => w.medianCycleWorkingH !== null);
  const first = timed[0];
  const last = timed[timed.length - 1];
  let summary = "No week has enough merges for a median yet.";
  if (first && last && first !== last) {
    const a = formatReviewHours(first.medianCycleWorkingH as number);
    const b = formatReviewHours(last.medianCycleWorkingH as number);
    summary =
      a === b
        ? `The weekly median stayed at ${a} working hours from ${periodLabel(first.week)} to ${periodLabel(last.week)}.`
        : `The weekly median ${Number(b) > Number(a) ? "rose" : "fell"} from ${a} working hours in ${periodLabel(first.week)} to ${b} in ${periodLabel(last.week)}.`;
  } else if (last) {
    summary = `One week with enough merges: a median of ${formatReviewHours(last.medianCycleWorkingH as number)} working hours in ${periodLabel(last.week)}.`;
  }
  return {
    summary,
    table: {
      columns: ["Week", "Merged", "Median cycle (working h)"],
      rows: weekly.map((w) => [
        periodLabel(w.week),
        w.n,
        w.medianCycleWorkingH === null ? NO_VALUE : formatReviewHours(w.medianCycleWorkingH),
      ]),
    },
  };
}

export interface ScatterPoint {
  label: string;
  linesChanged: number;
  cycleWorkingH: number;
}

/** PR size against working cycle hours: how many points, and a row each. */
export function scatterText(points: readonly ScatterPoint[]): ChartText {
  return {
    summary:
      points.length === 0
        ? "No merged pull requests yet."
        : `${plural(points.length, "merged pull request")} by size and working hours to merge.`,
    table: {
      columns: ["PR", "Lines changed", "Cycle (working h)"],
      rows: points.map((p) => [p.label, p.linesChanged, formatReviewHours(p.cycleWorkingH)]),
    },
  };
}
