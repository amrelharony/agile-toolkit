/**
 * Follow-through per retro, as the chart, its text alternative and the
 * Markdown export read it. Pure: the counts come from
 * lib/retro/actions rateRetros, the sprint names from the caller.
 */

import type { RetroFollowThrough } from "@/lib/retro/actions";
import { enoughData } from "@/lib/analytics/min-sample";
import { NO_VALUE, listAnd, type ChartText } from "@/lib/charts/chart-text";

export { settleRetros } from "@/lib/retro/actions";

/** What to know before reading the bars side by side. */
export const FOLLOW_THROUGH_NOTE =
  "Older retros have had longer to get their actions done. A carried action counts once, on the retro that agreed it.";

/** Fewer rated retros than this and a "per retro" chart is one bar: the verdict says it better. */
export const CHART_MIN_RETROS = 2;

/** Looks a sprint's name up by id (undefined when the board names none, or it's gone). */
export type SprintNameOf = (sprintId: string | undefined) => string | undefined;

/** Retros that agreed at least one action: the only ones with a rate. */
export function ratedRetros<T extends RetroFollowThrough>(rows: readonly T[]): T[] {
  return rows.filter((r) => r.agreed > 0);
}

/** "58%"; NO_VALUE when nothing was agreed. */
export function pct(rate: number | null): string {
  return rate === null ? NO_VALUE : `${Math.round(rate * 100)}%`;
}

/** The archive day, short ("5 Oct"), in the same style as the retro labels. */
function shortDay(iso: string | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "Retro";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** The bar's name on the axis: the sprint it looked back on, else the day it was archived. */
export function retroShortName(
  row: Pick<RetroFollowThrough, "sprintId" | "archivedAt">,
  sprintName: SprintNameOf
): string {
  return sprintName(row.sprintId) ?? shortDay(row.archivedAt);
}

export interface FollowThroughPoint {
  name: string;
  done: number;
  carried: number;
  open: number;
  /** "75%", for the tooltip. */
  rate: string;
}

/** The chart's rows, oldest first. */
export function followThroughPoints(
  rows: readonly RetroFollowThrough[],
  sprintName: SprintNameOf
): FollowThroughPoint[] {
  return ratedRetros(rows).map((r) => ({
    name: retroShortName(r, sprintName),
    done: r.done,
    carried: r.carried,
    open: r.open,
    rate: pct(r.rate),
  }));
}

/** Done and agreed, summed. */
export function totals(rows: readonly RetroFollowThrough[]): { agreed: number; done: number } {
  return rows.reduce((t, r) => ({ agreed: t.agreed + r.agreed, done: t.done + r.done }), {
    agreed: 0,
    done: 0,
  });
}

/**
 * The summary and table behind the chart. The table has every rated retro,
 * oldest first, with what happened to its actions. The summary reads a few
 * rates in order, and gives more of them as their lowest and highest.
 */
export function followThroughText(
  rows: readonly RetroFollowThrough[],
  sprintName: SprintNameOf
): ChartText {
  const rated = ratedRetros(rows);
  const table = {
    columns: ["Retro", "Sprint", "Agreed", "Done", "Carried over", "Open", "Follow-through"],
    rows: rated.map((r) => [
      r.retroLabel,
      sprintName(r.sprintId) ?? NO_VALUE,
      r.agreed,
      r.done,
      r.carried,
      r.open,
      pct(r.rate),
    ]),
    caption: "Follow-through per retro, oldest first",
  };
  if (rated.length === 0) {
    return { summary: "No past retro has agreed an action yet.", table };
  }
  const rates = rated.map((r) => pct(r.rate));
  const { agreed, done } = totals(rated);
  const values = rated.map((r) => r.rate ?? 0);
  const low = pct(Math.min(...values));
  const high = pct(Math.max(...values));
  // Never from the first to the last: an older retro has had longer, so a
  // steady team would read as "from 100% to 50%". The verdict compares them
  // at the same age.
  const shape = !enoughData(rated.length, "trend")
    ? `Share of each retro's actions done, oldest first: ${listAnd(rates)}.`
    : low === high
      ? `${low} of each retro's actions done so far, across ${rated.length} retros.`
      : `Between ${low} and ${high} of a retro's actions done so far, across ${rated.length} retros.`;
  return {
    // Over these retros only (the window above), not every action ever agreed.
    summary: `${shape} ${done} of ${agreed} ${agreed === 1 ? "action" : "actions"} done in ${
      rated.length === 1 ? "that retro" : `these ${rated.length} retros`
    }.`,
    table,
  };
}
