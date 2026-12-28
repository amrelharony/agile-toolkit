import { NO_VALUE, plural } from "@/lib/charts/chart-text";
import {
  lastDaysText,
  paceText,
  type AgeingItem,
  type ItemPace,
  type StageBreakdown,
} from "@/lib/flow";
import { chanceText } from "./pace-text";
import type { CycleRow, CycleSource } from "./types";
import { PERCENTILE_KEYS, SOURCE_LABEL, type CycleStats } from "./helpers";
import { cycleTimeVerdict, noStartVerdict, type PeriodRead } from "./verdict";
import { stageMarkdown } from "./stage-text";

/** A table cell: one line, pipes escaped. */
function md(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

const STAGE_LABEL: Record<string, string> = { in_progress: "In progress", review: "Review" };

/**
 * Cycle time for a retro or a status report: the verdict, the summary
 * (each figure only once there are enough items, as on the page), the SLE
 * and percentile table, the ageing work in progress, the time in each
 * status (when given), and the finished items by source.
 */
export function cycleTimeToMarkdown(input: {
  today: string;
  rows: readonly CycleRow[];
  sources: ReadonlySet<CycleSource>;
  stats: CycleStats;
  ageing: readonly AgeingItem[];
  sle: { pct: number; days: number | null };
  /** The period the figures read; left out, every finished item. */
  read?: PeriodRead;
  /** Each ageing item's pace by `kind:id`, and the days it is read against. */
  paces?: ReadonlyMap<string, ItemPace>;
  goalDays?: number | null;
  /** Time in each status for the stories and cards shown (lib/flow stageBreakdown). */
  stages?: StageBreakdown;
  /** Finished items with no start day (finishedWithoutStart). */
  withoutStart?: number;
}): string {
  const { today, rows, sources, stats, ageing, sle, stages, paces, goalDays } = input;
  const read: PeriodRead = input.read ?? { period: "all", earlier: 0 };
  const { withoutStart = 0 } = input;
  const s = stats.summary;
  const lines = [
    `# Cycle time — ${today}`,
    "",
    `From: ${
      (["story", "card", "typed"] as const)
        .filter((src) => sources.has(src))
        .map((src) => SOURCE_LABEL[src])
        .join(", ") || NO_VALUE
    }. ${
      read.period === "all"
        ? "Every finished item."
        : `Items finished in ${lastDaysText(read.period)}${
            read.earlier > 0 ? ` (${plural(read.earlier, "earlier item")} left out)` : ""
          }.`
    } Days count the start and the finish, so a same-day item is 1 day.`,
    "",
    `**${noStartVerdict(stats.summary.count + read.earlier, withoutStart) ?? cycleTimeVerdict(stats, ageing, sle, read)}**`,
    "",
    `- Finished items: ${s.count}`,
    `- Average: ${stats.averageQuoted && s.average !== null ? plural(s.average, "day") : NO_VALUE}`,
    `- Median: ${stats.distributionQuoted && s.median !== null ? plural(s.median, "day") : NO_VALUE}`,
    `- 85th percentile: ${stats.distributionQuoted && s.p85 !== null ? plural(s.p85, "day") : NO_VALUE}`,
    `- Spread (standard deviation): ${stats.distributionQuoted && s.spread !== null ? plural(s.spread, "day") : NO_VALUE}`,
  ];
  if (stats.distributionQuoted) {
    lines.push(
      "",
      "## Service level expectation",
      "",
      sle.days !== null
        ? `${sle.pct}% of items finish within ${plural(sle.days, "day")}.`
        : NO_VALUE,
      "",
      "| Percentile | Cycle time |",
      "|---|---:|",
      ...PERCENTILE_KEYS.map((p) => {
        const d = stats.percentiles[p];
        return `| ${p}th | ${d === null ? NO_VALUE : plural(d, "day")} |`;
      })
    );
  }
  if (ageing.length > 0) {
    lines.push(
      "",
      `## Work in progress (${ageing.length})`,
      "",
      `| Item | Stage | Owner | Age | Over the P85 |${
        paces
          ? ` Pace in this stage | Finish within ${goalDays ? plural(goalDays, "day") : "the target"}? |`
          : ""
      }`,
      `|---|---|---|---:|---|${paces ? "---|---|" : ""}`,
      ...ageing.map(
        (a) =>
          `| ${md(a.title)}${a.blocked ? " (blocked)" : ""} | ${STAGE_LABEL[a.stage] ?? a.stage} | ${
            md(a.owner) || NO_VALUE
          } | ${plural(a.ageDays, "day")} | ${a.overP85 === null ? NO_VALUE : a.overP85 ? "Yes" : "No"} |${
            paces
              ? ` ${paceText(paces.get(`${a.kind}:${a.id}`)?.stage ?? null) ?? NO_VALUE} | ${
                  goalDays ? chanceText(paces.get(`${a.kind}:${a.id}`)) : NO_VALUE
                } |`
              : ""
          }`
      )
    );
  }
  if (stages) lines.push(...stageMarkdown(stages));
  if (rows.length > 0) {
    lines.push(
      "",
      "## Finished items",
      "",
      "| Item | Source | Started | Finished | Days |",
      "|---|---|---|---|---:|",
      ...rows.map(
        (r) =>
          `| ${md(r.title)} | ${SOURCE_LABEL[r.source]} | ${r.startedOn} | ${r.doneOn} | ${r.days} |`
      )
    );
  }
  return `${lines.join("\n")}\n`;
}
