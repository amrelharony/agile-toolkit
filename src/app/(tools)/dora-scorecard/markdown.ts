import type { DoraSample } from "@/lib/stores/workspace-types";
import {
  DORA_BANDS,
  DORA_BAND_ORDER,
  DORA_METRICS,
  DORA_METRIC_LABEL,
  bandRanges,
  bandsCitation,
  formatMetric,
  type DoraMetric,
} from "@/lib/dora/bands";
import {
  REWORK_LABEL,
  latestSample,
  measuredValue,
  metricDetail,
  restoreIsAverage,
  reworkRateOf,
  reworkText,
  sampleBands,
  sortSamples,
} from "@/lib/dora/samples";
import { sampleSourceText } from "@/lib/dora/derive";
import { doraVerdict } from "@/lib/dora/verdict";

/** A table cell: one line, pipes escaped. */
function md(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

// An average time to restore is marked: it stands beside medians in one column.
const valueOf = (s: DoraSample, m: DoraMetric) =>
  `${formatMetric(m, measuredValue(s, m))}${m === "mttrHours" && restoreIsAverage(s) ? " (average)" : ""}`;

// What the data gave and which numbers were typed, as the row says it.
const sourceOf = (s: DoraSample) => sampleSourceText(s);

/**
 * The scorecard for a quarterly review: the verdict, the latest quarter's
 * four metrics with their bands, every quarter (newest first) with where
 * its numbers came from, and the band table with the report it cites. A
 * metric not measured reads "not measured", with no band.
 */
export function toMarkdown(samples: readonly DoraSample[]): string {
  const lines = ["# DORA Scorecard", ""];
  if (samples.length === 0) {
    lines.push("No quarters logged yet.");
    return `${lines.join("\n")}\n`;
  }
  lines.push(`**${doraVerdict(samples)}**`, "", `Bands: ${bandsCitation()}.`, "");
  const latest = latestSample(samples);
  if (latest) {
    const bands = sampleBands(latest);
    lines.push(
      `## ${latest.quarter}`,
      "",
      "| Metric | Value | Band |",
      "|---|---|---|",
      ...DORA_METRICS.map((m) => {
        const detail = metricDetail(latest, m);
        return `| ${DORA_METRIC_LABEL[m]} | ${formatMetric(m, measuredValue(latest, m))}${detail ? ` (${detail})` : ""} | ${bands[m] ?? "—"} |`;
      }),
      ...(reworkRateOf(latest) !== null
        ? [`| ${REWORK_LABEL} | ${reworkText(reworkRateOf(latest))} | no band |`]
        : []),
      ""
    );
  }
  lines.push(
    "## Quarters",
    "",
    "| Quarter | Deploys a week | Lead time | Change failure | Time to restore | Rework | Source | Notes |",
    "|---|---:|---:|---:|---:|---:|---|---|",
    ...[...sortSamples(samples)]
      .reverse()
      .map(
        (s) =>
          `| ${md(s.quarter)} | ${DORA_METRICS.map((m) => valueOf(s, m)).join(" | ")} | ${reworkText(reworkRateOf(s))} | ${md(
            sourceOf(s)
          )} | ${md(s.description) || "—"} |`
      ),
    "",
    `## Bands (${DORA_BANDS.report} ${DORA_BANDS.year})`,
    "",
    `| Band | ${DORA_METRICS.map((m) => DORA_METRIC_LABEL[m]).join(" | ")} |`,
    `|---|${DORA_METRICS.map(() => "---").join("|")}|`,
    ...DORA_BAND_ORDER.map((band, i) => {
      const cells = DORA_METRICS.map((m) => bandRanges(m)[i].range);
      return `| ${band} | ${cells.join(" | ")} |`;
    }),
    "",
    md(DORA_BANDS.note)
  );
  return `${lines.join("\n")}\n`;
}
