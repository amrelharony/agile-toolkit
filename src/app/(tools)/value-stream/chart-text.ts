/**
 * The stage chart in words, and the numbers both the chart and the
 * comparison table show. Built from the same ordered stages the cards
 * render, through lib/value-stream/summary.
 */

import { cell, fmt, plural, type ChartText } from "@/lib/charts/chart-text";
import type { ValueStreamStage } from "@/lib/stores/workspace-types";
import {
  accuracyOf,
  bottleneck,
  leadOf,
  processOf,
  vsmSummary,
  waitOf,
  type StateComparison,
} from "@/lib/value-stream/summary";

/** One bar: a stage's work and wait, in days. */
export interface StageBar {
  id: string;
  name: string;
  process: number;
  wait: number;
}

export function stageBars(stages: readonly ValueStreamStage[]): StageBar[] {
  return stages.map((s) => ({
    id: s.id,
    name: s.name.trim() || "Unnamed stage",
    process: processOf(s),
    wait: waitOf(s),
  }));
}

const days = (n: number) => plural(n, "day");

export function stageChartText(stages: readonly ValueStreamStage[], mapLabel: string): ChartText {
  const s = vsmSummary(stages);
  const b = bottleneck(stages);
  let summary: string;
  if (stages.length === 0) {
    summary = "No stages yet.";
  } else {
    const waiting = `${fmt(s.totalWait)} of the ${days(s.totalLead)} across ${plural(
      stages.length,
      "stage"
    )} are waiting`;
    summary = b
      ? `${b.stage.name.trim() || "An unnamed stage"} waits longest: ${fmt(b.waitDays)} of its ${days(
          leadOf(b.stage)
        )}; ${waiting}.`
      : `${waiting[0].toUpperCase()}${waiting.slice(1)}.`;
  }
  return {
    summary,
    table: {
      caption: `${mapLabel}: work and wait per stage, in days`,
      columns: ["Stage", "Process (days)", "Wait (days)", "Lead (days)", "%C/A"],
      rows: stages.map((st) => [
        st.name.trim() || "Unnamed stage",
        cell(processOf(st)),
        cell(waitOf(st)),
        cell(leadOf(st)),
        cell(accuracyOf(st), 0),
      ]),
    },
  };
}

/** One row of the comparison: a measure, current, future and the change, formatted. */
export interface ComparisonRow {
  key: string;
  measure: string;
  current: string;
  future: string;
  change: string;
  /** Whether the change is an improvement (shorter, more efficient); null for no change. */
  better: boolean | null;
}

const dayText = (n: number) => `${fmt(n)} d`;
const pctText = (n: number | null) => (n === null ? "—" : `${fmt(n, 0)}%`);

/**
 * One measure's change, from the two numbers as the row shows them, so it is
 * their difference to the reader and agrees with the sentence above the table.
 */
function changeOf(
  from: number | null,
  to: number | null,
  digits: number,
  unit: string,
  lowerIsBetter: boolean
): Pick<ComparisonRow, "change" | "better"> {
  if (from === null || to === null) return { change: "—", better: null };
  const delta = Number(fmt(to, digits)) - Number(fmt(from, digits));
  const v = fmt(delta, digits);
  if (v === "0") return { change: "No change", better: null };
  return {
    change: `${delta > 0 ? "+" : ""}${v}${unit}`,
    better: lowerIsBetter ? delta < 0 : delta > 0,
  };
}

/** Lead, process, wait, flow efficiency and rolled %C/A, current against future. */
export function comparisonRows({ current: a, future: b }: StateComparison): ComparisonRow[] {
  return [
    {
      key: "lead",
      measure: "Lead time",
      current: dayText(a.totalLead),
      future: dayText(b.totalLead),
      ...changeOf(a.totalLead, b.totalLead, 1, " d", true),
    },
    {
      key: "process",
      measure: "Process time",
      current: dayText(a.totalProcess),
      future: dayText(b.totalProcess),
      ...changeOf(a.totalProcess, b.totalProcess, 1, " d", true),
      better: null,
    },
    {
      key: "wait",
      measure: "Wait time",
      current: dayText(a.totalWait),
      future: dayText(b.totalWait),
      ...changeOf(a.totalWait, b.totalWait, 1, " d", true),
    },
    {
      key: "flow",
      measure: "Flow efficiency",
      current: pctText(a.flowEfficiency),
      future: pctText(b.flowEfficiency),
      ...changeOf(a.flowEfficiency, b.flowEfficiency, 0, " pts", false),
    },
    {
      key: "ca",
      measure: "Rolled %C/A",
      current: pctText(a.rolledCA),
      future: pctText(b.rolledCA),
      ...changeOf(a.rolledCA, b.rolledCA, 0, " pts", false),
    },
  ];
}
