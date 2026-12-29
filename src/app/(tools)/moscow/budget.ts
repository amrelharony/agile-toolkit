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
  type MoscowScale,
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

/* ── Drawn ─────────────────────────────────────────────────────────── */

/** The size a row's bar and its part of the tube go by; null when it has none on that scale. */
const sizeOn = (s: MoscowSizes, scale: MoscowScale | null): number | null =>
  scale === "jobSize" ? s.jobSize : s.effort;

/** What the list's effort bars are drawn on: one scale for all of them, full at the biggest item. */
export interface EffortScale {
  scale: MoscowScale | null;
  biggest: number;
}

/** By the list of rows, which is a new one whenever a row or a backlog item changes. */
const effortScales = new WeakMap<readonly RankedRow[], EffortScale>();

export function effortScale(
  rows: readonly RankedRow[],
  items: readonly BacklogItem[]
): EffortScale {
  let found = effortScales.get(rows);
  if (!found) {
    const { scale } = budgetOf(rows, items);
    const biggest = rows.reduce((n, r) => Math.max(n, sizeOn(sizesOf(r, items), scale) ?? 0), 0);
    found = { scale, biggest };
    effortScales.set(rows, found);
  }
  return found;
}

/**
 * How long a row's bar is, in percent of the biggest item's. "none" for a row
 * without any size, null for one that is only sized on the other scale.
 */
export function effortShare(sizes: MoscowSizes, on: EffortScale): number | "none" | null {
  if (!isSized(sizes)) return "none";
  const size = sizeOn(sizes, on.scale);
  if (size === null || !(on.biggest > 0)) return size === null ? null : 0;
  return Math.max(0, Math.min(1, size / on.biggest)) * 100;
}

/** One bucket's part of the planned effort. */
export interface PlanPart {
  bucket: Exclude<MoscowBucket, "wont">;
  /** Its sized items' effort, on the budget's own scale. */
  effort: number;
  /** In percent of the plan. */
  share: number;
}

/** The planned effort by bucket, counted as the budget counts it: the parts add up to 100%. */
export function planParts(
  rows: readonly RankedRow[],
  items: readonly BacklogItem[],
  budget: Pick<MoscowPageBudget, "scale" | "plannedEffort">
): PlanPart[] {
  const sum = { must: 0, should: 0, could: 0 };
  for (const r of rows) {
    const bucket = bucketOf(r);
    if (bucket === null || bucket === "wont") continue;
    const s = sizesOf(r, items);
    // As mustBudget: the typed effort where there is one, unless job sizes count.
    const size = budget.scale === "jobSize" ? s.jobSize : (s.effort ?? s.jobSize);
    if (size !== null && size > 0) sum[bucket] += size;
  }
  return (["must", "should", "could"] as const).map((bucket) => ({
    bucket,
    effort: sum[bucket],
    share: budget.plannedEffort > 0 ? (sum[bucket] / budget.plannedEffort) * 100 : 0,
  }));
}
