import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { NO_VALUE, fmt, type ChartText } from "@/lib/charts/chart-text";
import {
  dayOf,
  daysToComplete,
  milestoneStatus,
  onboardingStats,
  onboardingVerdict,
  rampCurve,
  type MarkStat,
  type Onboardee,
  type OnboardingStats,
  type RampPoint,
} from "./model";

const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");
const row = (cells: (string | number)[]) => `| ${cells.map(cell).join(" | ")} |`;

const STATUS_TEXT = {
  done: "done",
  overdue: "overdue",
  "due-soon": "due soon",
  "on-track": "on track",
} as const;

/**
 * Who hasn't got there yet: "3 more are still waiting, the longest 120 days
 * so far", or "" with nobody. An average says it beside its number.
 */
export function stillWaitingText(s: MarkStat): string {
  if (s.waiting === 0 || s.longestWait === null) return "";
  const who = `${s.waiting}${s.n > 0 ? " more" : ""} ${s.waiting === 1 ? "is" : "are"} still waiting`;
  if (s.longestWait === 0) return `${who}, since today`;
  const days = `${s.longestWait} ${s.longestWait === 1 ? "day" : "days"} so far`;
  return `${who}, ${s.waiting === 1 ? "" : "the longest "}${days}`;
}

/** "5.0 days (3 people)", or why there's no average yet, then who is still waiting. */
export function markStatText(s: MarkStat): string {
  const reached =
    s.avg !== null
      ? `${s.avg.toFixed(1)} days (${s.n} people)`
      : s.n === 0
        ? "no one yet"
        : `not enough data (${s.n} of ${MIN_SAMPLE.average} people)`;
  return [reached, stillWaitingText(s)].filter(Boolean).join("; ");
}

/** Who the active count leaves out: "1 finished, 2 not started yet", or "". */
export function activeAside(s: Pick<OnboardingStats, "finished" | "upcoming">): string {
  return [
    s.finished > 0 ? `${s.finished} finished` : "",
    s.upcoming > 0 ? `${s.upcoming} not started yet` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** "starts in 1 day", "starts in 3 days". */
const startsIn = (days: number) => `starts in ${days} ${days === 1 ? "day" : "days"}`;

/**
 * The ramp's text: the furthest day enough people have reached, and the
 * points behind the curve (only days someone has reached).
 */
export function rampText(points: readonly RampPoint[]): ChartText {
  const shown = points.filter((p) => p.reached > 0);
  const last = [...points].reverse().find((p) => p.avgPct !== null);
  const summary = last
    ? `By day ${last.day}, the ${last.reached} people who have reached it had completed ${Math.round(last.avgPct as number)}% of their milestones on average.`
    : `Not enough people have reached a day yet: each point needs ${MIN_SAMPLE.average}.`;
  return {
    summary,
    table: {
      columns: ["Day", "People reached", "Avg % complete"],
      rows: shown.map((p) => [
        p.day,
        p.reached,
        p.avgPct === null ? NO_VALUE : `${fmt(p.avgPct)}%`,
      ]),
    },
  };
}

/** The CSV's rows, one per milestone; a joiner with none still gets their row. */
export function onboardingCsvRows(people: readonly Onboardee[]): (string | number)[][] {
  return people.flatMap((p) => {
    const who = [p.name, p.role ?? "", p.buddy ?? "", p.startDate, p.description ?? ""];
    if (p.milestones.length === 0) return [[...who, "", "", "", "", ""]];
    return p.milestones.map((m) => [
      ...who,
      m.name,
      m.targetDays,
      m.completedAt ?? "",
      daysToComplete(p, m) ?? "",
      m.notes ?? "",
    ]);
  });
}

/**
 * The tracker as Markdown: the verdict and KPIs, each person's milestones
 * (target, the day reached, days taken, status), and the ramp table.
 */
export function onboardingToMarkdown(people: readonly Onboardee[], today: string): string {
  const stats = onboardingStats(people, today);
  const lines = ["# Onboarding", "", `> ${oneLine(onboardingVerdict(people, today))}`, ""];
  lines.push(
    `- Active: ${stats.active}${activeAside(stats) ? ` (${activeAside(stats)})` : ""}`,
    `- Overdue / due soon: ${stats.overdue} / ${stats.dueSoon}`,
    `- Time to first PR: ${markStatText(stats.firstPr)}`,
    `- Time to productivity: ${markStatText(stats.productive)}`,
    ""
  );
  if (people.length === 0) {
    lines.push("No new joiners yet.");
    return `${lines.join("\n")}\n`;
  }
  lines.push("## People", "");
  for (const p of people) {
    const day = dayOf(p, today);
    const meta = [
      p.role ? oneLine(p.role) : null,
      p.startDate
        ? `${day !== null && day < 0 ? "starts" : "started"} ${p.startDate}`
        : "no start date",
      day !== null ? (day >= 0 ? `day ${day}` : startsIn(-day)) : null,
      p.buddy ? `buddy ${oneLine(p.buddy)}` : null,
    ].filter(Boolean);
    lines.push(`### ${oneLine(p.name)}`, "", meta.join(" · "), "");
    if (p.milestones.length === 0) {
      lines.push("No milestones.", "");
      continue;
    }
    lines.push(
      "| Milestone | Target (days) | Done on | Days | Status |",
      "| --- | --- | --- | --- | --- |",
      ...p.milestones.map((m) =>
        row([
          m.name,
          m.targetDays,
          m.completedAt ?? NO_VALUE,
          daysToComplete(p, m) ?? NO_VALUE,
          STATUS_TEXT[milestoneStatus(day ?? 0, m, p.milestones)],
        ])
      ),
      ""
    );
  }
  const ramp = rampText(rampCurve(people, today));
  if (ramp.table.rows.length > 0) {
    lines.push(
      "## Ramp",
      "",
      ramp.summary,
      "",
      row(ramp.table.columns),
      `| ${ramp.table.columns.map(() => "---").join(" | ")} |`,
      ...ramp.table.rows.map(row),
      ""
    );
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
