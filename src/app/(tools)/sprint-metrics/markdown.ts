import { SAY_DO_GRADE_LABEL } from "@/lib/sprints/metrics";
import { fmt } from "@/lib/charts/chart-text";
import type { SprintTrendSummary } from "@/lib/sprints/trends";
import { sprintDates } from "@/lib/sprints/hub-view";
import {
  carryOverText,
  followThroughText,
  pointsASprint,
  scopeText,
  sourcesText,
  type FollowThroughRead,
} from "./view";

/** "19 Oct 2026" */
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

/**
 * The cross-sprint trend as Markdown, for a retro page or a quarterly
 * review: the verdict, the window's averages (with the retros'
 * follow-through beside say/do, when given), then one row per finished
 * sprint with where its carry-over and scope numbers came from.
 */
export function toMarkdown(
  summary: SprintTrendSummary,
  {
    verdict,
    now = new Date(),
    followThrough,
  }: { verdict?: string | null; now?: Date; followThrough?: FollowThroughRead } = {}
): string {
  const title = `# Sprint trends — ${mdDate(now)}`;
  if (summary.rows.length === 0) {
    return `${title}\n\nNo finished sprints yet: a sprint counts once it is closed with its completed points.\n`;
  }
  const n = summary.rows.length;
  const lines = [title, ""];
  if (verdict) lines.push(verdict, "");
  // From the first sprint's start to the last one's end; none for made-up dates.
  const span = sprintDates({
    startDate: summary.rows[0].sprint.startDate,
    endDate: summary.rows[n - 1].sprint.endDate,
  });
  const dates = span ? ` (${span})` : "";
  lines.push(
    summary.window === null
      ? `All ${n} finished sprints, oldest first by end date${dates}.`
      : `The last ${n} of ${summary.finishedCount} finished sprints, oldest first by end date${dates}.`,
    ""
  );

  const { sayDo, carryOver, churn } = summary;
  lines.push(
    "## Averages",
    "",
    `- **Say/do:** ${sayDo.met} met (90–110%), ${sayDo.close} close, ${sayDo.missed} missed, ${sayDo.over} over${
      sayDo.meanPct !== null ? `; mean ${sayDo.meanPct}%` : ""
    }`,
    `- **Carry-over:** ${
      carryOver.meanPoints !== null
        ? pointsASprint(carryOver.meanPoints)
        : "not enough sprints say yet"
    }`,
    `- **Scope churn:** ${churn.meanPct !== null ? `${churn.meanPct}% of the commitment` : "not enough sprints record it yet"}`,
    ...(followThrough ? [`- **Retro follow-through:** ${followThroughText(followThrough)}`] : []),
    "",
    "## Sprints",
    "",
    "| Sprint | Dates | Committed | Completed | Say/do | Carried over | Scope +/− | Source |",
    "|---|---|---:|---:|---|---|---|---|",
    ...summary.rows.map(
      (r) =>
        `| ${cell(r.sprint.name) || "—"} | ${sprintDates(r.sprint) ?? "—"} | ${fmt(r.committed)} | ${
          r.completed === null ? "—" : fmt(r.completed)
        } | ${r.sayDo ? `${r.sayDo.pct}% (${SAY_DO_GRADE_LABEL[r.sayDo.grade]})` : "No commitment"} | ${cell(
          carryOverText(r)
        )} | ${cell(scopeText(r))} | ${cell(sourcesText(r))} |`
    )
  );
  return `${lines.join("\n")}\n`;
}
