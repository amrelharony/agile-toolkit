import type { AdkarInitiative } from "@/lib/stores/workspace-types";
import type { ChartText } from "@/lib/charts/chart-text";
import {
  ADKAR_ELEMENTS,
  ELEMENT_LABEL,
  adkarVerdict,
  barrierText,
  daysInStage,
  initiativeBarrier,
  scoreOf,
  stageCounts,
  stageDurations,
} from "@/lib/adkar/model";
import { formatDate } from "@/lib/utils/formatters";
import {
  KOTTER_LABEL,
  KOTTER_STATUS_LABEL,
  KOTTER_STEPS,
  kotterChecked,
  kotterStatusOf,
  kotterSummaryText,
} from "@/lib/adkar/kotter";
import {
  LEAN_DECISION_LABEL,
  LEAN_STAGE_LABEL,
  hasLeanChange,
  leanOf,
} from "@/lib/adkar/lean-change";
import { CURVE_LABEL } from "@/lib/adkar/curve";

/** An initiative's lenses as Markdown: Kotter check, Lean Change, each group's change curve. */
function lensLines(i: AdkarInitiative): string[] {
  const lines: string[] = [];
  if (kotterChecked(i.kotter)) {
    lines.push("### Kotter check", "", oneLine(kotterSummaryText(i.kotter)), "");
    for (const step of KOTTER_STEPS) {
      const note = i.kotter?.[step]?.note;
      lines.push(
        `- ${KOTTER_LABEL[step]}: ${KOTTER_STATUS_LABEL[kotterStatusOf(i.kotter, step)]}${note ? ` (${oneLine(note)})` : ""}`
      );
    }
    lines.push("");
  }
  if (hasLeanChange(i)) {
    const lean = leanOf(i);
    lines.push("### Lean Change", "");
    if (lean.insights.length > 0) {
      lines.push("Insights:", "", ...lean.insights.map((x) => `- ${oneLine(x.text)}`), "");
    }
    if (lean.options.length > 0) {
      lines.push(
        "Options:",
        "",
        ...lean.options.map(
          (o) => `- ${oneLine(o.text)} (value ${o.value ?? "—"}, cost ${o.cost ?? "—"})`
        ),
        ""
      );
    }
    if (lean.experiments.length > 0) {
      lines.push(
        row([
          "Experiment",
          "What we expect",
          "Stage",
          "Look back on",
          "What we learned",
          "Decision",
        ]),
        row(["---", "---", "---", "---", "---", "---"]),
        ...lean.experiments.map((e) =>
          row([
            e.text,
            e.expect ?? "—",
            LEAN_STAGE_LABEL[e.stage],
            e.reviewOn ?? "—",
            e.learned ?? "—",
            e.decision ? LEAN_DECISION_LABEL[e.decision] : "—",
          ])
        ),
        ""
      );
    }
  }
  for (const g of i.groups ?? []) {
    const curve = g.curve ?? [];
    if (curve.length === 0) continue;
    lines.push(
      `### Change curve: ${oneLine(g.name)}`,
      "",
      ...curve.map(
        (r) =>
          `- ${r.on}: ${CURVE_LABEL[r.stage]}${r.source === "room" ? ` (${r.answers ?? 0} ${r.answers === 1 ? "answer" : "answers"})` : ""}`
      ),
      ""
    );
  }
  return lines;
}

const daysText = (n: number) => (n === 1 ? "1 day" : `${n} days`);
const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");
const row = (cells: (string | number)[]) => `| ${cells.map(cell).join(" | ")} |`;

/** The stage chart's text: how many initiatives sit in each stage, and the table. */
export function stageChartText(initiatives: readonly AdkarInitiative[]): ChartText {
  const counts = stageCounts(initiatives);
  const total = initiatives.length;
  const where = ADKAR_ELEMENTS.filter((el) => counts[el] > 0)
    .map((el) => `${counts[el]} at ${ELEMENT_LABEL[el]}`)
    .join(", ");
  return {
    summary:
      total === 0
        ? "No initiatives yet."
        : `${total === 1 ? "1 initiative" : `${total} initiatives`}: ${where}.`,
    table: {
      columns: ["Stage", "Initiatives"],
      rows: ADKAR_ELEMENTS.map((el) => [ELEMENT_LABEL[el], counts[el]]),
      caption: "Initiatives by current stage",
    },
  };
}

/**
 * The initiatives as Markdown: the verdict, then per initiative its stage
 * and days in it, its barrier, a score table per group and the dated
 * stage history.
 */
export function adkarToMarkdown(initiatives: readonly AdkarInitiative[], today: string): string {
  const lines = [
    "# ADKAR change initiatives",
    "",
    `> ${oneLine(adkarVerdict(initiatives, today))}`,
    "",
  ];
  for (const i of initiatives) {
    const days = daysInStage(i, today);
    lines.push(`## ${oneLine(i.name)}`, "");
    const meta = [
      `Stage: ${ELEMENT_LABEL[i.currentStage]} (${daysText(days)})`,
      i.owner ? `Owner: ${oneLine(i.owner)}` : null,
      `Started ${formatDate(i.startDate)}`,
    ].filter(Boolean);
    lines.push(meta.join(" · "), "");
    if (i.description) lines.push(oneLine(i.description), "");
    const barrier = initiativeBarrier(i);
    if (barrier) {
      lines.push(
        `Barrier: ${ELEMENT_LABEL[barrier.element]} (${barrier.groupName} scored ${barrier.score}/5)`,
        ""
      );
    }
    const groups = i.groups ?? [];
    if (groups.length > 0) {
      lines.push(
        row(["Group", ...ADKAR_ELEMENTS.map((el) => ELEMENT_LABEL[el]), "Barrier"]),
        row(["---", ...ADKAR_ELEMENTS.map(() => "---"), "---"]),
        ...groups.map((g) =>
          row([g.name, ...ADKAR_ELEMENTS.map((el) => scoreOf(g.scores[el]) ?? "—"), barrierText(g)])
        ),
        ""
      );
    }
    lines.push("History:", "");
    for (const d of stageDurations(i, today)) {
      lines.push(
        d.to
          ? `- ${ELEMENT_LABEL[d.stage]}: ${d.from} to ${d.to} (${daysText(d.days)})`
          : `- ${ELEMENT_LABEL[d.stage]}: since ${d.from} (${daysText(d.days)} so far)`
      );
    }
    lines.push("");
    lines.push(...lensLines(i));
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
