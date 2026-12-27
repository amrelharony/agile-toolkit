import { NO_VALUE } from "@/lib/charts/chart-text";
import {
  nowWallClock,
  openFor,
  reviewSummary,
  reviewTimes,
  reviewVerdict,
  windowMinutes,
  workingBasisLabel,
} from "@/lib/quality/review";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import type { CodeReviewLog } from "@/lib/stores/workspace-types";
import { bandChartText, hoursText, p85Hint, stateText, waitHint, waitingText } from "./view";

/** A table cell: one line, pipes escaped. */
function md(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

const table = (columns: readonly string[], rows: readonly (readonly (string | number)[])[]) => [
  `| ${columns.join(" | ")} |`,
  `| ${columns.map(() => "---").join(" | ")} |`,
  ...rows.map((r) => `| ${r.map(md).join(" | ")} |`),
];

/**
 * The review log as Markdown: the verdict, the headline medians with the
 * working-hours basis, the team view by PR size, and every pull request.
 * No per-author figures.
 */
export function reviewMarkdown(
  log: CodeReviewLog | null,
  calendar: WorkingCalendar,
  now: string = nowWallClock()
): string {
  const samples = log?.samples ?? [];
  const window = windowMinutes(log?.workingWindow);
  const summary = reviewSummary(samples, calendar, window, now);
  const h = summary.headline;
  const lines = ["# Code review metrics", "", `> ${reviewVerdict(summary)}`, ""];
  if (samples.length === 0) return `${lines.join("\n").trimEnd()}\n`;
  // "3.5 h working (65 h elapsed · 22 PRs)", or why there is none.
  const working = (v: number | null, why: string) =>
    v === null ? `${NO_VALUE} (${why})` : `${hoursText(v)} working (${why})`;
  const waiting = waitingText(summary, now.slice(0, 10));
  lines.push(
    `Working hours: ${workingBasisLabel(calendar, log?.workingWindow)}`,
    ...(waiting ? ["", waiting] : []),
    "",
    `- Median time to first review: ${working(h.medianFirstReviewWorkingH, waitHint(summary.toFirstReview, "review"))}`,
    `- Median cycle time: ${working(h.medianCycleWorkingH, waitHint(summary.toMerge, "merge"))}`,
    `- P85 cycle time: ${h.p85CycleWorkingH === null ? `${NO_VALUE} (${p85Hint(summary.toMerge)})` : `${hoursText(h.p85CycleWorkingH)} working`}`,
    `- Pull requests: ${summary.total} (${summary.merged} merged, ${summary.open} open${summary.invalid > 0 ? `, ${summary.invalid} with dates out of order` : ""})`,
    `- Large PRs merged with no review comment: ${summary.largeNoComments}`,
    "",
    "## By PR size",
    ""
  );
  const bands = bandChartText(summary.bySize).table;
  lines.push(...table(bands.columns, bands.rows), "", "## Pull requests", "");
  lines.push(
    ...table(
      [
        "PR",
        "Author",
        "Opened",
        "First review",
        "Merged",
        "State",
        "Lines",
        "Comments",
        "Reviewers",
      ],
      samples.map((s) => [
        s.prNumber ?? NO_VALUE,
        s.author,
        s.openedAt,
        s.firstReviewAt ?? NO_VALUE,
        s.mergedAt ?? NO_VALUE,
        stateText(reviewTimes(s, calendar, window), openFor(s, calendar, window)?.workingH ?? null),
        s.linesChanged,
        s.commentCount,
        s.reviewerCount,
      ])
    )
  );
  return `${lines.join("\n")}\n`;
}
