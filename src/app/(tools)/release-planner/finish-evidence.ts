import { formatDay } from "@/lib/sprints/release-forecast";
import type { HowManyAnswer, WhenAnswer } from "@/lib/sprints/throughput-forecast";
import type { ReleasePlan } from "./plan";

export type Threshold = 50 | 75 | 85 | 95;
export interface FinishRow {
  thresholds: Threshold[];
  periods: number | null;
  date: string | null;
  done: number;
  total: number;
  target: boolean;
}

type Bucket = { count: number } & ({ weeks: number } | { sprints: number });

/** Keep ties together. A percentile is a lower bound. Every run in the
 * corresponding bucket counts, as do the earlier buckets. Unfinished runs
 * remain in the denominator, including for a target past the simulation cap. */
function grouped(
  marks: { pct: Threshold; periods: number | null; date: string | null }[],
  histogram: readonly Bucket[],
  unfinished: number,
  target: { date: string; periods: number } | null
): FinishRow[] {
  const total = histogram.reduce((n, h) => n + h.count, unfinished);
  const rows = new Map<string | null, FinishRow>();
  function rowFor(date: string | null, periods: number | null) {
    const prior = rows.get(date);
    if (prior) return prior;
    const done = histogram.reduce(
      (n, h) =>
        n + (periods === null || ("weeks" in h ? h.weeks : h.sprints) <= periods ? h.count : 0),
      0
    );
    const row: FinishRow = { thresholds: [], periods, date, done, total, target: false };
    rows.set(date, row);
    return row;
  }
  for (const { pct, date, periods } of marks) rowFor(date, periods).thresholds.push(pct);
  if (target && marks.length > 0) rowFor(target.date, target.periods).target = true;
  return Array.from(rows.values()).sort((a, b) =>
    (a.date ?? "~") < (b.date ?? "~") ? -1 : a.date === b.date ? 0 : 1
  );
}

export function itemRows(
  w: WhenAnswer,
  h: HowManyAnswer | null,
  target: string | null = null
): FinishRow[] {
  return grouped(
    ([50, 85, 95] as const).map((pct) => ({
      pct,
      periods: w.weeks[`p${pct}`],
      date: w.dates[`p${pct}`],
    })),
    w.histogram,
    w.unfinished,
    h
      ? { date: h.target, periods: h.weeks }
      : target && w.chance !== null
        ? { date: target, periods: 0 }
        : null
  );
}

export function sprintRows(plan: ReleasePlan): FinishRow[] {
  const f = plan.forecast;
  if (!f) return [];
  return grouped(
    plan.rows.map((r) => ({ pct: r.pct, periods: r.sprints, date: r.date || null })),
    f.histogram,
    f.unfinished,
    plan.target ? { date: plan.target.date, periods: plan.target.sprints } : null
  );
}

/** A value just below the threshold must never be rounded up to it. */
export function wholeChance(chance: number): number {
  return Math.floor(chance * 100 + Number.EPSILON * 100);
}
export const chanceText = (chance: number) => `${wholeChance(chance)}%`;
const count = (n: number) => n.toLocaleString("en-US");
export function shareText({ done, total }: Pick<FinishRow, "done" | "total">): string {
  return total > 0
    ? `${count(done)} of ${count(total)} runs (${Math.floor((done * 100) / total)}%)`
    : "No simulated runs";
}
export function amountText(h: HowManyAnswer, amount: number): string {
  return shareText({
    done: h.histogram.filter((x) => x.items >= amount).reduce((n, x) => n + x.count, 0),
    total: h.histogram.reduce((n, x) => n + x.count, 0),
  });
}
export function thresholdText(row: FinishRow): string {
  return [...row.thresholds.map((p) => `P${p}`), ...(row.target ? ["Target"] : [])].join(" · ");
}
export const thresholdNote =
  "P85 is the first period when at least 85% of simulated runs finish. Ties can raise that share. The percentage shown rounds down.";
export function finishMarkdown(rows: FinishRow[], unit: "Sprints" | "Weeks"): string[] {
  return [
    thresholdNote,
    "",
    `| Threshold | ${unit} | Done by | Runs finished |`,
    "|---|---:|---|---|",
    ...rows.map(
      (r) =>
        `| ${thresholdText(r)} | ${r.periods ?? "—"} | ${r.date ? formatDay(r.date) : "Beyond the horizon"} | ${shareText(r)}${r.date ? "" : " by the horizon"} |`
    ),
  ];
}
export function finishCsv(rows: FinishRow[], unit: "Sprints" | "Weeks") {
  return {
    headers: ["Threshold", unit, "Done by", "Runs finished", "Total runs", "Share (rounded down)"],
    rows: rows.map((r) => [
      thresholdText(r),
      r.periods ?? "",
      r.date ?? "Beyond the horizon",
      r.done,
      r.total,
      r.total ? `${Math.floor((r.done * 100) / r.total)}%` : "",
    ]),
  };
}
