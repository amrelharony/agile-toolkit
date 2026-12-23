import type { ChartText } from "@/lib/charts/chart-text";
import type { BudgetDay } from "@/lib/slo/budget";

/** The budget chart in words, and its days as a table (latest first). */
export function budgetChartText(
  history: readonly BudgetDay[],
  slos: readonly { id: string; name: string }[],
  day: (iso: string) => string
): ChartText {
  const last = history[history.length - 1];
  return {
    summary: last
      ? `Share of each error budget used in the window ending each day. Today: ${slos
          .map((s) => `${s.name} ${last.used[s.id]}%`)
          .join(", ")}.`
      : "",
    table: {
      columns: ["Day", ...slos.map((s) => `${s.name} (% used)`)],
      rows: [...history].reverse().map((d) => [day(d.date), ...slos.map((s) => d.used[s.id])]),
    },
  };
}
