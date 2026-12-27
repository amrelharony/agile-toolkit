/**
 * Incidents by root cause, the open ones apart from the closed: what the
 * page's chart, the AI prompt and the agent count.
 *
 * The chart used to count every incident ever logged, beside "Open by
 * severity", which counts open ones. With eight retrieval misses fixed and
 * three prompt problems open, the tallest bar sent the team back to the work
 * it had finished. The closed ones still show, because which causes keep
 * coming up is what the log is for. They are "closed" and not "fixed":
 * closing one can also mean living with it.
 *
 * Pure; server-safe.
 */
import type { ChartText } from "@/lib/charts/chart-text";
import type { Hallucination } from "@/lib/stores/workspace-types";

/** An incident logged without a root cause. */
export const UNKNOWN_CAUSE = "unknown";

export interface CauseCount {
  cause: string;
  open: number;
  closed: number;
}

/** Every cause with an incident: the most open first, then the most closed, then by name. */
export function causeCounts(
  items: readonly Pick<Hallucination, "rootCause" | "resolvedAt">[]
): CauseCount[] {
  const byCause = new Map<string, CauseCount>();
  for (const x of items) {
    const cause = x.rootCause ?? UNKNOWN_CAUSE;
    const row = byCause.get(cause) ?? { cause, open: 0, closed: 0 };
    if (x.resolvedAt) row.closed += 1;
    else row.open += 1;
    byCause.set(cause, row);
  }
  return Array.from(byCause.values()).sort(
    (a, b) => b.open - a.open || b.closed - a.closed || a.cause.localeCompare(b.cause)
  );
}

/** "prompt 3, model 1", the most first. */
function listed(rows: readonly CauseCount[], key: "open" | "closed"): string {
  return rows
    .filter((r) => r[key] > 0)
    .sort((a, b) => b[key] - a[key])
    .map((r) => `${r.cause} ${r[key]}`)
    .join(", ");
}

/** The open incidents by severity, the worst first, in a sentence and as a table. */
export function severityText(rows: readonly { severity: string; count: number }[]): ChartText {
  const worstFirst = [...rows].reverse();
  const listed = worstFirst.filter((r) => r.count > 0).map((r) => `${r.severity} ${r.count}`);
  return {
    summary: listed.length > 0 ? `Open: ${listed.join(", ")}.` : "Nothing is open.",
    table: {
      columns: ["Severity", "Open"],
      rows: worstFirst.map((r) => [r.severity, r.count]),
    },
  };
}

/** The chart in a sentence and as a table; both give the open and the closed number. */
export function causesText(rows: readonly CauseCount[]): ChartText {
  const open = listed(rows, "open");
  const closed = listed(rows, "closed");
  return {
    summary: `${open ? `Open: ${open}.` : "Nothing is open."} ${closed ? `Closed: ${closed}.` : "None closed yet."}`,
    table: {
      columns: ["Root cause", "Open", "Closed"],
      rows: rows.map((r) => [r.cause, r.open, r.closed]),
    },
  };
}
