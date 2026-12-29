/**
 * Tech Debt: the page's pure edits and its CSV. Every age and score comes
 * from lib/tech-debt/model, as the Markdown and the agent read them.
 */

import type { TechDebtItem } from "@/lib/stores/workspace-types";
import { debtScale, isInterestEstimated, isOpenDebt, rankedDebt } from "@/lib/tech-debt/model";
import { exportedDebt } from "./analysis";
import type { BacklogState } from "./markdown";

/** A change to an item's fields; an optional field given as undefined or "" is removed. */
export type DebtPatch = Partial<Omit<TechDebtItem, "id">>;

/** The fields a patch may take away (required ones are never removed). */
const OPTIONAL = new Set<keyof TechDebtItem>([
  "description",
  "area",
  "interestRate",
  "resolvedAt",
  "tags",
  "sentTo",
]);

/** The item with `patch` applied, the emptied optional fields removed. */
export function withPatch(t: TechDebtItem, patch: DebtPatch): TechDebtItem {
  const next = { ...t, ...patch } as TechDebtItem;
  const fields = next as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (!OPTIONAL.has(key as keyof TechDebtItem)) continue;
    if (
      value === undefined ||
      (typeof value === "string" && !value.trim()) ||
      (Array.isArray(value) && value.length === 0)
    ) {
      delete fields[key];
    }
  }
  return next;
}

/**
 * The page's CSV, in the page's order: the team's own items while there
 * are any (exportedDebt), as the Markdown lists them.
 */
export function debtCsv(
  items: readonly TechDebtItem[],
  sprintLengthDays: number,
  today: string,
  backlog: (t: TechDebtItem) => BacklogState = () => null
): { headers: string[]; rows: (string | number)[][] } {
  return {
    headers: [
      "Title",
      "Description",
      "Area",
      "Impact",
      "Effort",
      "Interest/Sprint",
      "Raised",
      "Age (days)",
      "Age (sprints)",
      "Score",
      "Backlog",
      "Resolved",
    ],
    rows: rankedDebt(exportedDebt(items), sprintLengthDays, today).map(
      ({ item: t, ageDays, ageSprints, score }) => {
        const sent = backlog(t);
        return [
          t.title,
          t.description ?? "",
          t.area ?? "",
          debtScale(t.impact),
          debtScale(t.effort),
          isInterestEstimated(t) ? (t.interestRate as number) : "",
          t.raisedAt,
          ageDays ?? "",
          ageSprints ?? "",
          Math.round(score.total * 100) / 100,
          sent === "done" ? "Story done" : sent === "sent" ? "On the backlog" : "",
          isOpenDebt(t) ? "" : (t.resolvedAt ?? "").slice(0, 10),
        ];
      }
    ),
  };
}

/** 1, 2 and 3 for the first three open items of a list, when there is more than one to choose from. */
export function topPlaces(items: readonly TechDebtItem[]): Map<string, number> {
  const open = items.filter(isOpenDebt);
  return new Map(open.length > 1 ? open.slice(0, 3).map((t, i) => [t.id, i + 1]) : []);
}
