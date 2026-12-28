import type { BacklogItem } from "@/lib/stores/workspace-types";
import { linkedItem } from "@/lib/prioritization/binding";
import { readThrough } from "@/lib/prioritization/methods";
import { formatNumber, toChoice } from "@/lib/prioritization/methods/fields";
import {
  MOSCOW_BUCKETS,
  isSized,
  moscowSizes,
  mustBudget,
  sizeOnBacklog,
  type MoscowBucket,
  type MoscowBudget,
  type MoscowSizes,
} from "@/lib/prioritization/methods/moscow";
import type { RankedRow } from "@/lib/prioritization/rank";

/** A row's bucket as the registry read it (null: not sorted yet). */
export const bucketOf = (r: RankedRow): MoscowBucket | null =>
  toChoice(MOSCOW_BUCKETS, r.result.bucket) ?? null;

/** A row's effort and its backlog item's job size, as tool.moscow.list_items reads them. */
export function sizesOf(r: RankedRow, items: readonly BacklogItem[]): MoscowSizes {
  const item = linkedItem(r.row, items);
  return moscowSizes(readThrough(r.row, item), item);
}

/**
 * Both sizes in words, "40 points · backlog job size 20", or null. They're
 * different scales, so neither ever stands in for the other unseen.
 */
export function sizeText({ effort, jobSize }: MoscowSizes, joiner = " · "): string | null {
  const parts = [
    effort === null ? "" : `${formatNumber(effort, 2)} ${effort === 1 ? "point" : "points"}`,
    jobSize === null ? "" : `backlog job size ${formatNumber(jobSize, 2)}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(joiner) : null;
}

/**
 * The Must budget as the page reads it: the registry's, with the Musts it
 * couldn't count (unsizedMusts) and which way the unsized items can move
 * the share (bound).
 */
export type MoscowPageBudget = MoscowBudget;

/**
 * The Must budget over the tool's rows, by the registry's mustBudget (Won't
 * left out of the plan, a share only from three sized items): the same
 * entries tool.moscow.list_items builds, so the page and the agent agree.
 */
export function budgetOf(
  rows: readonly RankedRow[],
  items: readonly BacklogItem[]
): MoscowPageBudget {
  return mustBudget(rows.map((r) => ({ bucket: bucketOf(r), ...sizesOf(r, items) })));
}

/** A row that lacks a size, and whether it's on the backlog, where it could get a job size. */
export interface ToSize {
  ranked: RankedRow;
  linked: boolean;
}

/** The rows in the plan (a Must, a Should or a Could) whose sizes match, in list order. */
const planned = (
  rows: readonly RankedRow[],
  items: readonly BacklogItem[],
  match: (sizes: MoscowSizes) => boolean
): ToSize[] =>
  rows
    .filter((r) => bucketOf(r) !== null && bucketOf(r) !== "wont" && match(sizesOf(r, items)))
    .map((r) => ({ ranked: r, linked: linkedItem(r.row, items) !== undefined }));

/** The planned rows the budget can't count yet. */
export const unsizedPlanned = (rows: readonly RankedRow[], items: readonly BacklogItem[]) =>
  planned(rows, items, (sizes) => !isSized(sizes));

/**
 * In a mix of scales, the planned rows to size again: the ones that count in
 * points when fewer of them lack a job size, else the ones that count by it.
 */
export function offScale(
  budget: MoscowPageBudget,
  rows: readonly RankedRow[],
  items: readonly BacklogItem[]
): ToSize[] {
  if (budget.scale !== "mixed") return [];
  return sizeOnBacklog(budget, [])
    ? planned(rows, items, (s) => s.effort !== null && s.jobSize === null)
    : planned(rows, items, (s) => s.effort === null && s.jobSize !== null);
}
