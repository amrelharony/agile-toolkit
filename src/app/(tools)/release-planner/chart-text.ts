/**
 * The Monte Carlo histogram in words: a one-sentence summary and the
 * distribution as a table, both built from the bars the chart draws.
 */

import { fmt, plural, type ChartText } from "@/lib/charts/chart-text";
import { shareText } from "./finish-evidence";
import { MAX_SPRINTS } from "@/lib/sprints/release-forecast";

export interface SimulationText {
  /** One bar per sprint count: how many runs finished in that many sprints. */
  histogram: readonly { sprints: number; count: number }[];
  /** Total runs. */
  total: number;
  p50: number;
  /** Null when more than 15% (P85) or 5% (P95) of runs never finish. */
  p85: number | null;
  p95: number | null;
  /** The sprints that fit before the target date, or null. */
  target: number | null;
}

const share = (count: number, total: number) => (total > 0 ? (count / total) * 100 : 0);

export function simulationHistogramText({
  histogram,
  total,
  p50,
  p85,
  p95,
  target,
}: SimulationText): ChartText {
  let summary: string;
  if (histogram.length === 0 || total <= 0) {
    summary = "No simulation yet.";
  } else {
    const finished = histogram.reduce((s, h) => s + h.count, 0);
    const groups = new Map<number, string[]>();
    for (const [label, n] of [
      ["P50", p50],
      ["P85", p85],
      ["P95", p95],
      ["Target", target],
    ] as const) {
      if (n !== null) groups.set(n, [...(groups.get(n) ?? []), label]);
    }
    const lines = Array.from(groups.entries())
      .sort(([a], [b]) => a - b)
      .map(([n, labels]) => {
        const done = histogram.filter((h) => h.sprints <= n).reduce((s, h) => s + h.count, 0);
        return `${shareText({ done, total })} finish within ${plural(n, "sprint")} (${labels.join(" · ")}).`;
      });
    if (finished < total)
      lines.push(
        `${plural(total - finished, "run")} did not finish within ${MAX_SPRINTS} sprints.`
      );
    summary = lines.join(" ");
  }

  return {
    summary,
    table: {
      caption: "Simulated runs by sprints needed",
      columns: ["Sprints needed", "Runs", "Share of runs"],
      rows: histogram.map((h) => [h.sprints, h.count, `${fmt(share(h.count, total))}%`]),
    },
  };
}
