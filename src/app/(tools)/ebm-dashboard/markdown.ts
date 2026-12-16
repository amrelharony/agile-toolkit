/**
 * The EBM Dashboard as Markdown: the goal ladder, each key value area's
 * measures and progress, the experiments, and the last three reviews.
 */

import {
  EBM_VALUE_AREAS,
  type EbmBoard,
  type Hypothesis,
  type ProductMetric,
} from "@/lib/stores/workspace-types";
import { formatMetric } from "@/lib/hypotheses/model";
import {
  latestReading,
  latestText,
  metricProgress,
  metricTrend,
  progressText,
  readingSource,
} from "@/lib/product-metrics/model";
import {
  AREA_LABEL,
  AREA_PROGRESS_BASIS,
  EBM_CREDIT,
  areaProgress,
  experimentsFor,
  reviewsNewestFirst,
  scoreText,
  type GoalLadder,
} from "@/lib/ebm/model";
import { SOURCE_INFO } from "@/lib/ebm/source-info";

const cell = (s: string | undefined) => (s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();

/** The Latest cell: the latest reading with its day, "31 on 2026-12-15". */
function latestCell(m: ProductMetric): string {
  const r = latestReading(m);
  return r ? `${latestText(m)} on ${r.date}` : latestText(m);
}

/**
 * The Source cell: where the latest reading came from, never the measure's
 * link alone (a typed reading on a measure that reads NPS is "typed"). A
 * reading saved before readings kept their origin is "not recorded" on a
 * measure with a source, and "typed" on one without (nothing else writes
 * there). With no reading yet, the source its readings can come from.
 */
function sourceCell(m: ProductMetric): string {
  const r = latestReading(m);
  const link = m.source ? SOURCE_INFO[m.source].tool : null;
  if (!r) return link ?? "—";
  const from = readingSource(r);
  if (from) return SOURCE_INFO[from].tool;
  if (r.origin === "typed" || !link) return "typed";
  return "not recorded";
}

export function toMarkdown({
  ladder,
  byArea,
  board,
  hypotheses,
}: {
  ladder: GoalLadder;
  byArea: Record<(typeof EBM_VALUE_AREAS)[number], readonly ProductMetric[]>;
  board: EbmBoard | null;
  hypotheses: readonly Hypothesis[];
}): string {
  const out: string[] = ["# EBM Dashboard", "", `_${EBM_CREDIT}_`, "", "## Goals", ""];
  out.push(
    `- Strategic goal: ${ladder.strategic ? cell(ladder.strategic.goal) : "not written yet"}`,
    ...(ladder.strategic?.why ? [`  - Why: ${cell(ladder.strategic.why)}`] : []),
    `- Intermediate goal (Product Goal): ${ladder.intermediate ? cell(ladder.intermediate.statement) : "none active"}`,
    `- Immediate tactical goal: ${ladder.tactical ? `${cell(ladder.tactical.goal)} (${cell(ladder.tactical.sprintName)})` : "no sprint goal yet"}`,
    ""
  );
  for (const area of EBM_VALUE_AREAS) {
    const measures = byArea[area] ?? [];
    const progress = areaProgress(measures);
    const basis = progress === null ? "" : ` (${AREA_PROGRESS_BASIS})`;
    out.push(`## ${AREA_LABEL[area]}`, "", `Area progress: ${scoreText(progress)}${basis}`, "");
    if (measures.length === 0) {
      out.push("No measures yet.", "");
      continue;
    }
    out.push(
      "| Measure | Latest | Target | Progress | Trend | Source |",
      "| --- | --- | --- | --- | --- | --- |"
    );
    for (const m of measures) {
      const trend = metricTrend(m).word ?? "—";
      out.push(
        `| ${cell(m.name)} | ${cell(latestCell(m))} | ${m.target !== undefined ? cell(formatMetric(m.target, m.unit)) : "—"} | ${progressText(metricProgress(m))} | ${trend} | ${sourceCell(m)} |`
      );
    }
    out.push("");
    const experiments = experimentsFor(measures, hypotheses);
    if (experiments.length > 0) {
      out.push("Experiments:", "");
      for (const e of experiments) {
        out.push(`- ${cell(e.hypothesis.believe)} (${e.hypothesis.status})`);
      }
      out.push("");
    }
  }
  out.push("## Reviews", "");
  const reviews = reviewsNewestFirst(board).slice(0, 3);
  if (reviews.length === 0) out.push("No review yet.", "");
  for (const r of reviews) {
    const areas = EBM_VALUE_AREAS.map((a) => `${AREA_LABEL[a]} ${scoreText(r.areas[a])}`).join(
      ", "
    );
    out.push(`### ${r.date}: focus on ${AREA_LABEL[r.focus]}`, "", areas);
    if (r.note) out.push("", cell(r.note));
    out.push("");
  }
  return out.join("\n").trimEnd() + "\n";
}
