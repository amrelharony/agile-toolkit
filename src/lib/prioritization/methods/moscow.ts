/**
 * MoSCoW: Must have, Should have, Could have, Won't have (this time).
 *
 * A bucket is required to save and is never a default: a row or an item
 * without one is "Not sorted yet" (in the tool, the hub and the agent
 * actions alike). The score is the bucket's priority, 4 / 3 / 2 / 1, so a
 * cross-method view can order Musts above Won'ts.
 */

import type { BacklogItem } from "@/lib/stores/workspace-types";
import { readBacklogItem } from "../defaults";
import {
  defined,
  formatNumber,
  inputErrors,
  notScored,
  put,
  toChoice,
  toNumber,
  toValidation,
} from "./fields";
import type { BucketDef, MethodInput, PrioritizationMethod, RowFields, Values } from "./types";

export const MOSCOW_BUCKETS = ["must", "should", "could", "wont"] as const;
export type MoscowBucket = (typeof MOSCOW_BUCKETS)[number];

export const MOSCOW_LABEL: Record<MoscowBucket, string> = {
  must: "Must have",
  should: "Should have",
  could: "Could have",
  wont: "Won't have (this time)",
};

export const MOSCOW_MEANING: Record<MoscowBucket, string> = {
  must: "Without it the release fails, is unsafe or not allowed.",
  should: "Important, but there's a workaround.",
  could: "Nice to have; first to drop if time runs short.",
  wont: "Agreed out of scope for now.",
};

/** The bucket's priority: the score a cross-method view sorts by. */
export const MOSCOW_PRIORITY: Record<MoscowBucket, number> = {
  must: 4,
  should: 3,
  could: 2,
  wont: 1,
};

export const isMoscowBucket = (v: unknown): v is MoscowBucket =>
  toChoice(MOSCOW_BUCKETS, v) !== undefined;

/** Musts should take at most about this share of the planned effort. */
export const MUST_BUDGET_SHARE = 0.6;
/** The budget bar shows from this many sized items (MIN_SAMPLE.average). */
export const MUST_BUDGET_MIN_SIZED = 3;

const BUCKETS: readonly BucketDef[] = [
  { id: "must", label: MOSCOW_LABEL.must, meaning: MOSCOW_MEANING.must, order: 0, tone: "danger" },
  {
    id: "should",
    label: MOSCOW_LABEL.should,
    meaning: MOSCOW_MEANING.should,
    order: 1,
    tone: "accent",
  },
  {
    id: "could",
    label: MOSCOW_LABEL.could,
    meaning: MOSCOW_MEANING.could,
    order: 2,
    tone: "warning",
  },
  { id: "wont", label: MOSCOW_LABEL.wont, meaning: MOSCOW_MEANING.wont, order: 3, tone: "muted" },
];

const INPUTS: readonly MethodInput[] = [
  {
    key: "bucket",
    kind: "choice",
    label: "Bucket",
    hint: "Must: the release fails without it. Won't: agreed out of scope this time.",
    missing: "Pick a bucket.",
    backlogKey: "moscow",
    options: MOSCOW_BUCKETS.map((id) => ({
      id,
      label: MOSCOW_LABEL[id],
      meaning: MOSCOW_MEANING[id],
    })),
  },
  {
    key: "effort",
    kind: "number",
    label: "Effort",
    hint: "For the Must budget. Size every item on the same scale.",
    missing: "Enter the effort.",
    min: 0,
    optional: true,
  },
];

function read(fields: Values | undefined): Values {
  return {
    bucket: toChoice(MOSCOW_BUCKETS, fields?.bucket),
    effort: toNumber(fields?.effort),
  };
}

function write(fields: RowFields | undefined, v: Values): RowFields {
  const out: RowFields = { ...fields };
  put(out, "bucket", toChoice(MOSCOW_BUCKETS, v.bucket));
  put(out, "effort", toNumber(v.effort));
  return out;
}

export const MOSCOW: PrioritizationMethod = {
  id: "moscow",
  toolId: "moscow",
  label: "MoSCoW",
  embedded: true,
  inputs: INPUTS,
  buckets: BUCKETS,
  read,
  write,
  validate: (draft) => toValidation(draft, inputErrors(INPUTS, draft)),
  evaluate(v) {
    const bucket = toChoice(MOSCOW_BUCKETS, v.bucket);
    if (!bucket) return notScored(["bucket"]);
    const priority = MOSCOW_PRIORITY[bucket];
    return { score: priority, bucket, sortKey: priority, missing: [], warnings: [] };
  },
  format: (score, extra = 0) => formatNumber(score, 2 + extra),
  owns: ["moscow"],
  fromBacklog: (item: BacklogItem) => ({
    bucket: toChoice(MOSCOW_BUCKETS, readBacklogItem(item).moscow),
  }),
  toBacklog: (v) => defined({ moscow: toChoice(MOSCOW_BUCKETS, v.bucket) }),
};

/** A row's two possible sizes for the Must budget (null: it has none). */
export interface MoscowSizes {
  /** The effort typed on the row, in points. */
  effort: number | null;
  /** Its backlog item's WSJF job size: relative, 1 to 20. */
  jobSize: number | null;
}

/** One row's place in the Must budget. */
export interface MoscowBudgetEntry extends Partial<MoscowSizes> {
  bucket: MoscowBucket | null;
}

/**
 * What the budget adds up. Points and job sizes don't add: linking a Must of
 * 40 points to an item of job size 20 took it from 67% of the plan to 50%,
 * inside the limit. So job sizes count once every sized item has one, else
 * the typed efforts once every one has that. In a mix a job size only stands
 * in where no effort is typed, and the share is never settled.
 */
export type MoscowScale = "effort" | "jobSize" | "mixed";

export interface MoscowBudget {
  /** Effort of the sized Musts. */
  mustEffort: number;
  /** Effort of the sized Musts, Shoulds and Coulds (Won't has no place in the plan). */
  plannedEffort: number;
  /** mustEffort ÷ plannedEffort, once MUST_BUDGET_MIN_SIZED items are sized; else null. */
  share: number | null;
  /**
   * The sized Musts take more than MUST_BUDGET_SHARE of the sized planned
   * effort. Settled only while `bound` is final or lower (settledOver).
   */
  over: boolean;
  /** How much Must effort sits above the limit (0 when within it). */
  excess: number;
  /** Planned items (Must, Should, Could) with an effort, and without one. */
  sized: number;
  unsized: number;
  /** Of the unsized, the Musts: the share leaves them out. */
  unsizedMusts: number;
  /** What the efforts above are counted in; null while nothing is sized. */
  scale: MoscowScale | null;
  /** The sized items that count by their job size. */
  byJobSize: number;
  /** The sized items with an effort and no job size: the ones a plan in job sizes lacks. */
  noJobSize: number;
  /**
   * The share by the typed efforts, when job sizes count but every sized
   * item has both; else null. Job sizes stop at 20, so 60, 10, 10 and 8
   * points (68%) can read as 20, 8, 8 and 8 (45%). Like the share, it
   * leaves out the items with no size at all.
   */
  typedShare: number | null;
  /** How far the share holds while planned items have no effort (MustBudgetBound). */
  bound: MustBudgetBound;
}

/**
 * What sizing the rest can do to the share. final: nothing; every planned
 * item is sized, or the share already sits where the unsized ones would
 * push it (0% with no Must effort and only Shoulds or Coulds unsized, 100%
 * with only Musts unsized and all the sized effort theirs). lower: only
 * Musts lack an effort, so sizing them can only raise it (a floor). upper:
 * only Shoulds or Coulds do, so it can only fall (a ceiling). provisional:
 * both do, or the items aren't sized on one scale (MoscowScale "mixed"), so
 * it could go either way.
 */
export type MustBudgetBound = "final" | "lower" | "upper" | "provisional";

/** Over the limit whatever the unsized items turn out to be: the share is final or a floor. */
export const settledOver = (b: Pick<MoscowBudget, "over" | "bound">): boolean =>
  b.over && (b.bound === "final" || b.bound === "lower");

/** Inside the limit whatever the unsized items turn out to be: the share is final or a ceiling. */
export const settledInside = (b: Pick<MoscowBudget, "share" | "over" | "bound">): boolean =>
  b.share !== null && !b.over && (b.bound === "final" || b.bound === "upper");

/** A share of the plan the Musts shouldn't take. */
export const overLimit = (share: number): boolean => share > MUST_BUDGET_SHARE;

const isSize = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;

/** The budget can count the item, on one scale or the other. */
export const isSized = (e: Partial<MoscowSizes>): boolean => isSize(e.effort) || isSize(e.jobSize);

/**
 * The Must budget: Musts should take at most about 60% of the effort of
 * what's planned (Must + Should + Could; Won't is out of the plan). Below
 * three sized items the share is null: too few to say. The share counts
 * sized items only, so `bound` says which way the unsized ones can move it.
 */
export function mustBudget(entries: readonly MoscowBudgetEntry[]): MoscowBudget {
  const counted = entries.filter((e) => e.bucket && e.bucket !== "wont" && isSized(e));
  const scale =
    counted.length === 0
      ? null
      : counted.every((e) => isSize(e.jobSize))
        ? "jobSize"
        : counted.every((e) => isSize(e.effort))
          ? "effort"
          : "mixed";
  let byJobSize = 0;
  let noJobSize = 0;
  let mustEffort = 0;
  let plannedEffort = 0;
  let sized = 0;
  let unsized = 0;
  let unsizedMusts = 0;
  for (const e of entries) {
    if (!e.bucket || e.bucket === "wont") continue;
    const typed = scale !== "jobSize" && isSize(e.effort);
    const size = typed ? e.effort : e.jobSize;
    if (!isSize(size)) {
      unsized += 1;
      if (e.bucket === "must") unsizedMusts += 1;
      continue;
    }
    sized += 1;
    if (!typed) byJobSize += 1;
    if (!isSize(e.jobSize)) noJobSize += 1;
    plannedEffort += size;
    if (e.bucket === "must") mustEffort += size;
  }
  const share =
    sized >= MUST_BUDGET_MIN_SIZED && plannedEffort > 0 ? mustEffort / plannedEffort : null;
  const excess = share === null ? 0 : Math.max(0, mustEffort - MUST_BUDGET_SHARE * plannedEffort);
  const others = unsized - unsizedMusts;
  // A ceiling at 0% or a floor at 100% can't move: the share is final.
  const pinned =
    (unsizedMusts === 0 && mustEffort === 0) ||
    (others === 0 && plannedEffort > 0 && mustEffort === plannedEffort);
  return {
    mustEffort,
    plannedEffort,
    share,
    over: share !== null && overLimit(share),
    excess,
    sized,
    unsized,
    unsizedMusts,
    scale,
    byJobSize,
    noJobSize,
    typedShare:
      scale === "jobSize" && counted.every((e) => isSize(e.effort))
        ? mustBudget(counted.map((e) => ({ ...e, jobSize: null }))).share
        : null,
    bound:
      scale === "mixed" && !pinned
        ? "provisional"
        : unsized === 0 || pinned
          ? "final"
          : others === 0
            ? "lower"
            : unsizedMusts === 0
              ? "upper"
              : "provisional",
  };
}

/** A MoSCoW row's sizes for the budget: its own effort and the linked item's WSJF job size. */
export function moscowSizes(fields: RowFields | undefined, item?: BacklogItem): MoscowSizes {
  const jobSize = item ? readBacklogItem(item).jobSize : undefined;
  return {
    effort: toNumber(fields?.effort) ?? null,
    jobSize: isSize(jobSize) ? jobSize : null,
  };
}

/**
 * Whether the items the budget can't count yet should get a job size in the
 * Backlog Prioritizer, not an effort here: the plan's sizes are job sizes so
 * far, or a mix that fewer job sizes than efforts would settle, or there are
 * none yet and every one of these is on the backlog.
 */
export const sizeOnBacklog = (
  budget: Pick<MoscowBudget, "scale" | "byJobSize" | "noJobSize">,
  missing: readonly { linked: boolean }[]
): boolean => {
  switch (budget.scale) {
    case "jobSize":
      return true;
    case "mixed":
      return budget.noJobSize < budget.byJobSize;
    case null:
      return missing.every((m) => m.linked);
    default:
      return false;
  }
};
