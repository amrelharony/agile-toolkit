import type { PromptDefinition } from "./types";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { buildPreamble, formatTable, latestNote, newestFirst } from "./prompt-utils";

interface CycleTimeData {
  /** The days the items finished in ("the last 90 days"); null for any time. */
  period: string | null;
  items: {
    name: string;
    startDate: string;
    endDate: string;
    cycleTimeDays: number;
    description?: string;
  }[];
  /** Null where the page shows a dash: too few items to quote the figure. */
  stats: Record<"mean" | "median" | "p85" | "p95" | "stdDev", number | null>;
}

export function generateCycleTimePrompts(data: CycleTimeData): PromptDefinition[] {
  if (data.items.length === 0) return [];

  const totalCount = data.items.length;
  const shown = newestFirst(data.items, (i) => i.endDate).slice(0, 20);
  const table = formatTable(
    ["Item", "Start", "End", "Cycle Time (days)", "Description"],
    shown.map((i) => [
      i.name,
      i.startDate,
      i.endDate,
      i.cycleTimeDays,
      (i.description ?? "—").slice(0, 80),
    ])
  );
  const note = latestNote(shown.length, totalCount, "items");

  // The figures change with the period, so whoever reads them has to know it.
  const days = (n: number | null) => (n === null ? "too few items to quote" : `${n} days`);
  const statsBlock = [
    `Period: ${data.period ? `items finished in ${data.period}` : "every finished item"}`,
    `Mean: ${days(data.stats.mean)}`,
    `Median: ${days(data.stats.median)}`,
    `85th Percentile: ${days(data.stats.p85)}`,
    `95th Percentile: ${days(data.stats.p95)}`,
    `Std Deviation: ${days(data.stats.stdDev)}`,
    ...(data.stats.p85 === null
      ? [
          `Only ${totalCount} finished ${totalCount === 1 ? "item" : "items"} here, and percentiles need ${MIN_SAMPLE.distribution}: treat any answer about predictability as a guess.`,
        ]
      : []),
  ].join("\n");

  return [
    {
      id: "cycletime-analysis",
      title: "Cycle Time Distribution Analysis",
      description:
        "Evaluate predictability, identify outliers, and set service level expectations.",
      prompt:
        buildPreamble(
          "Cycle Time Tracker",
          "It measures how long work items take from start to done."
        ) +
        `## Statistics\n\n${statsBlock}\n\n## Work Items\n\n${table}${note}\n\n## Questions\n\n1. How predictable is this team's delivery? What does the spread between median and P85 tell us?\n2. Are there outlier items? What patterns explain the longest cycle times?\n3. What Service Level Expectation (SLE) would you recommend? (e.g., "85% of items done within X days")\n4. How does the standard deviation compare to the mean — is the process stable or chaotic?\n5. What specific process changes would reduce cycle time variability?`,
    },
    {
      id: "cycletime-forecast",
      title: "Probabilistic Forecasting",
      description: "Use cycle time percentiles to forecast delivery dates for upcoming work.",
      prompt:
        buildPreamble(
          "Cycle Time Tracker",
          "Help the team forecast delivery using historical cycle time data."
        ) +
        `## Statistics\n\n${statsBlock}\n\n## Work Items\n\n${table}${note}\n\n## Questions\n\n1. If a new item starts today, when can we promise delivery with 85% confidence?\n2. How should we communicate delivery timelines to stakeholders using this data?\n3. How many items can the team expect to complete in the next 2 weeks based on throughput?\n4. What is the Monte Carlo probability of completing 5 items within 10 days?\n5. How should this data inform sprint planning and backlog prioritization?`,
    },
  ];
}
