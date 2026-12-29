/**
 * Work that has been going on for too long, for both Kanban boards. The
 * Kanban Guide has a team read each item's age against its service level
 * expectation (SLE). A card in progress for 24 days sat behind "Cards take
 * 3.1 days on average", which counts only what is finished, and the Sprint
 * board showed it the same grey "24d" as any other.
 *
 * An item is late once its days in work (never its days in the column, which
 * start again at each move) pass the board's SLE, or, without one, what 85%
 * of the items finished lately took, from MIN_SAMPLE.distribution of them on.
 * Lately is the period Cycle Time reads, so the team has one P85.
 *
 * Pure: the boards and the export pass their items in.
 */

import { enoughData } from "@/lib/analytics/min-sample";
import { fmt, plural } from "@/lib/charts/chart-text";
import {
  CYCLE_WINDOW_DAYS,
  ageingWip,
  cycleSummary,
  cycleWindow,
  finishedItems,
  lastDaysText,
  type AgeingItem,
} from "@/lib/flow/cycle";
import type { FlowItem } from "@/lib/flow/types";
import type { WorkflowDefinition } from "@/lib/stores/workspace-types";

/**
 * The days in work after which an item is late: the board's SLE, or what 85%
 * of the items finished in the last `lastDays` days took.
 */
export type LateMark = { days: number; sle: true } | { days: number; sle: false; lastDays: number };

export function lateMark(
  sle: WorkflowDefinition["sle"] | undefined,
  items: readonly FlowItem[],
  today: string,
  lastDays: number = CYCLE_WINDOW_DAYS
): LateMark | null {
  if (sle) return { days: sle.days, sle: true };
  const finished = finishedItems(items, cycleWindow(today, lastDays));
  const { count, p85 } = cycleSummary(finished.map((i) => i.days));
  return p85 !== null && enoughData(count, "distribution")
    ? { days: p85, sle: false, lastDays }
    : null;
}

/** The items in work for longer than the mark, the longest first. */
export function lateWork(
  items: readonly FlowItem[],
  today: string,
  mark: LateMark | null
): AgeingItem[] {
  return mark === null ? [] : ageingWip(items, today, mark.days).filter((i) => i.overP85);
}

/** "past the SLE of 5 days", or "longer than 85% of the cards finished in the last 90 days took (4 days)". */
function markText(mark: LateMark, things: string): string {
  return mark.sle
    ? `past the SLE of ${plural(mark.days, "day")}`
    : `longer than 85% of the ${things} finished in ${lastDaysText(mark.lastDays)} took (${plural(mark.days, "day")})`;
}

/** What a late card says beside its age: "24 days in work, past the SLE of 5 days". */
export function lateNote(ageDays: number, mark: LateMark, things: string): string {
  return `${plural(ageDays, "day")} in work, ${markText(mark, things)}`;
}

/**
 * The late item to talk about first, as a clause: "“Refund by card” has been
 * in work for 24 days, past the SLE of 5 days, and 2 more are late too".
 */
export function lateClause(
  late: readonly AgeingItem[],
  mark: LateMark | null,
  things: string
): string | null {
  const [first] = late;
  if (!first || first.ageDays === null || !mark) return null;
  const more = late.length - 1;
  const others = more > 0 ? `, and ${fmt(more)} more ${more === 1 ? "is" : "are"} late too` : "";
  return `“${first.title.trim() || "Untitled"}” has been in work for ${plural(first.ageDays, "day")}, ${markText(mark, things)}${others}`;
}
