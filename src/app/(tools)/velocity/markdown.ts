import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { SAY_DO_GRADE_LABEL, noVelocityReason } from "@/lib/sprints/metrics";
import { fmt } from "@/lib/sprints/hub-view";
import { byLengthText, rangeText, type NextSprint } from "@/lib/sprints/next-sprint";
import {
  perDayText,
  sprintSpan,
  velocitySummary,
  type VelocityRow,
  type VelocitySummary,
} from "./view";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** A table cell: one line, pipes escaped. */
function cell(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The say/do column: "Met (97%)" for a finished sprint, else where it stands. */
function outcome(r: VelocityRow): string {
  if (r.finished && r.completed !== null) {
    if (!r.sayDo) return "No commitment";
    return `${SAY_DO_GRADE_LABEL[r.sayDo.grade]} (${r.sayDo.pct}%)`;
  }
  switch (r.status) {
    case "planned":
      return "Planned";
    case "active":
      return "In progress";
    case "cancelled":
      return "Cancelled";
    default:
      return r.completed === 0 ? "Not counted" : "—";
  }
}

/**
 * Velocity as Markdown, for a sprint review page or a planning thread: the
 * shared velocity (the last 3 finished sprints by end date), the graded
 * say/do, the points per person-day, then every sprint. Like the tiles,
 * only finished sprints count: a planned or running sprint can't have met
 * or missed anything yet.
 */
export function toMarkdown(
  rows: readonly VelocityRow[],
  now: Date = new Date(),
  {
    summary,
    verdict,
    next,
  }: {
    summary?: Pick<VelocitySummary, "velocity" | "sayDo" | "perPersonDay">;
    verdict?: string;
    /** What the page suggests for the next sprint. */
    next?: NextSprint | null;
  } = {}
): string {
  const title = `# Velocity — ${mdDate(now)}`;
  if (rows.length === 0) return `${title}\n\nNo sprints yet.\n`;

  const s =
    summary ??
    velocitySummary(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        startDate: "",
        endDate: "",
        pointsPlanned: r.committed,
        pointsCompleted: r.completed ?? undefined,
        status: r.status,
      }))
    );
  const v = s.velocity;
  const lines = [title];
  if (verdict) lines.push("", verdict);
  if (v.average === null) {
    // The verdict, when there is one, says why.
    if (!verdict) lines.push("", `${noVelocityReason(v)}.`);
  } else {
    lines.push(
      "",
      `**Velocity:** ${fmt(v.average)} points, the average of the last ${
        v.count === 1 ? "finished sprint" : plural(v.count, "finished sprint")
      } by end date (${sprintSpan(v.sprintIds, rows)})`
    );
    if (next) {
      const byLength = byLengthText(next);
      const range = rangeText(next);
      lines.push(
        "",
        `**Next sprint:** about ${fmt(Math.round(next.points))} points${
          byLength ? ` (${byLength})` : ""
        }${range ? `, ${range}` : ""}`
      );
    }
    const sd = s.sayDo;
    lines.push(
      "",
      sd.count === 0
        ? "**Say/do:** no finished sprint had a commitment."
        : `**Say/do:** ${sd.byGrade.met} of ${sd.count === 1 ? "1 sprint" : `the last ${sd.count} sprints`} with a commitment (${sprintSpan(
            sd.sprints.map((x) => x.sprintId),
            rows
          )}) met it (90–110%); ${sd.byGrade.close} close, ${sd.byGrade.missed} missed, ${sd.byGrade.over} over. Mean ${sd.meanSayDoPct}%.`
    );
    // From the same minimum sample as the page's tile.
    const pd = s.perPersonDay;
    lines.push(
      "",
      pd.average === null
        ? "**Per person-day:** no capacity plan for the last sprints."
        : pd.count < MIN_SAMPLE.average
          ? `**Per person-day:** not enough capacity plans yet (${pd.count} of ${v.count === 1 ? "1 finished sprint" : `the last ${v.count} finished sprints`}; needs ${MIN_SAMPLE.average}).`
          : `**Per person-day:** ${perDayText(pd.average)} points (${plural(pd.count, "sprint")} with a capacity plan: ${sprintSpan(
              pd.perSprint.map((x) => x.sprintId),
              rows
            )})`
    );
  }

  lines.push(
    "",
    "## Sprints",
    "",
    "| Sprint | Committed | Completed | Say/do | Points per person-day | Goal |",
    "|---|---:|---:|---|---:|---|",
    ...rows.map(
      (r) =>
        `| ${cell(r.name) || "—"} | ${fmt(r.committed)} | ${
          r.completed === null ? "—" : fmt(r.completed)
        } | ${outcome(r)} | ${r.perDay === null ? "—" : perDayText(r.perDay)} | ${cell(
          r.description
        )} |`
    )
  );
  return `${lines.join("\n")}\n`;
}
