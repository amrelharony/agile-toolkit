import type { BacklogItem } from "@/lib/stores/workspace-types";
import { formatNumber } from "@/lib/prioritization/methods/fields";
import {
  MOSCOW_BUCKETS,
  MUST_BUDGET_SHARE,
  overLimit,
  settledOver,
  sizeOnBacklog,
  type MoscowBucket,
  type MoscowBudget,
  type MoscowScale,
} from "@/lib/prioritization/methods/moscow";
import type { RankedRow } from "@/lib/prioritization/rank";
import { plural } from "@/lib/charts/chart-text";
import { bucketOf, budgetOf, type MoscowPageBudget } from "./budget";

/** Short bucket names for counts ("3 Must, 2 Should"). */
const SHORT: Record<MoscowBucket, string> = {
  must: "Must",
  should: "Should",
  could: "Could",
  wont: "Won't",
};

/** "42%" */
export const pct = (share: number) => `${Math.round(share * 100)}%`;

/** The limit as words: "about 60%". */
export const LIMIT_TEXT = `about ${pct(MUST_BUDGET_SHARE)}`;

/** What the efforts are counted in: "(20 of 33 in relative job size; …". */
const UNIT: Record<MoscowScale, string> = {
  effort: "points",
  jobSize: "in relative job size",
  mixed: "on two scales",
};

/** The rows counted by bucket, unsorted ones last. */
export function bucketCounts(rows: readonly RankedRow[]): Record<MoscowBucket | "none", number> {
  const out: Record<MoscowBucket | "none", number> = {
    must: 0,
    should: 0,
    could: 0,
    wont: 0,
    none: 0,
  };
  for (const r of rows) out[bucketOf(r) ?? "none"] += 1;
  return out;
}

/** "3 Must, 2 Should, 1 Could, 1 Won't and 1 not sorted yet" (empty buckets left out). */
function countsText(rows: readonly RankedRow[]): string {
  const c = bucketCounts(rows);
  const parts = MOSCOW_BUCKETS.filter((b) => c[b] > 0).map((b) => `${c[b]} ${SHORT[b]}`);
  if (c.none > 0) parts.push(`${c.none} not sorted yet`);
  return parts.length <= 1
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * "Move about 6 points of Musts down to Should or Could.", or Musts worth
 * about 6 in job size when that is what the budget counts. Rounded up (the
 * epsilon absorbs float noise such as 1.0000000000000009), so moving that
 * much does bring the Musts to the limit or under it: 2.4 points over
 * reads 3, never 2.
 */
export function excessText(budget: MoscowBudget): string {
  const excess = Math.max(1, Math.ceil(budget.excess - 1e-9));
  switch (budget.scale) {
    case "jobSize":
      return `Move Musts worth about ${excess} in job size down to Should or Could.`;
    case "mixed":
      // Settled only when the whole plan is Musts, so any amount on two scales is a guess.
      return `Move Musts worth about ${pct(1 - MUST_BUDGET_SHARE)} of the plan down to Should or Could.`;
    default:
      return `Move about ${plural(excess, "point")} of Musts down to Should or Could.`;
  }
}

/** Job sizes count, and the typed efforts put the Musts on the other side of the limit. */
export const scalesDisagree = (
  budget: MoscowBudget
): budget is MoscowBudget & { typedShare: number } =>
  budget.typedShare !== null && overLimit(budget.typedShare) !== budget.over;

/** The share by the typed efforts: "68%", or "68% so far" while an item has no size at all. */
export const typedShareText = (budget: MoscowBudget & { typedShare: number }): string =>
  `${pct(budget.typedShare)}${budget.unsized > 0 ? " so far" : ""}`;

/** " By the efforts typed here it's 68%, over the limit.", when the scales disagree. */
const otherScaleText = (budget: MoscowBudget): string =>
  scalesDisagree(budget)
    ? ` By the efforts typed here it's ${typedShareText(budget)}, ${budget.over ? "inside" : "over"} the limit.`
    : "";

/**
 * The Musts the budget couldn't count: "The Must has no effort yet",
 * "The 2 Musts have…" when none is sized, "1 more Must has…" when some are.
 */
export function unsizedMustsText(budget: MoscowPageBudget, musts: number): string {
  const n = budget.unsizedMusts;
  if (n < musts) return `${plural(n, "more Must has", "more Musts have")} no effort yet`;
  return n === 1 ? "The Must has no effort yet" : `The ${n} Musts have no effort yet`;
}

/** Shoulds and Coulds with no effort: they'd add to the planned effort, never to the Musts'. */
const unsizedOthers = (budget: MoscowPageBudget) => budget.unsized - budget.unsizedMusts;

/**
 * The planned items the share leaves out, while some Musts are sized:
 * "1 Should or Could item", "1 more Must and 2 Should or Could items".
 */
export function unsizedItemsText(budget: MoscowPageBudget): string {
  const others = unsizedOthers(budget);
  const parts = [
    budget.unsizedMusts > 0 ? plural(budget.unsizedMusts, "more Must", "more Musts") : "",
    others > 0 ? plural(others, "Should or Could item") : "",
  ].filter(Boolean);
  return parts.join(" and ");
}

/** "1 Should or Could item has no effort yet", "1 more Must and 1 … have no effort yet". */
function noEffortText(budget: MoscowPageBudget): string {
  return `${unsizedItemsText(budget)} ${budget.unsized === 1 ? "has" : "have"} no effort yet`;
}

/**
 * While the share is a ceiling or could go either way, what the unsized
 * items can still do to it, and what to do first: "…, so the share can
 * only fall: size it before moving any Musts down." In a mix of scales it
 * asks for the size that fewer items lack, an effort or a job size.
 */
export function unsettledText(budget: MoscowPageBudget, before: string): string {
  if (budget.scale === "mixed") {
    const onBacklog = sizeOnBacklog(budget, []);
    const n = onBacklog ? budget.noJobSize : budget.byJobSize;
    const others = budget.unsized > 0 ? `, and ${noEffortText(budget)}` : "";
    return `${plural(n, "item counts", "items count")} ${
      onBacklog ? "in points, not by backlog job size" : "by backlog job size, not in points"
    }${others}, so the share could still rise or fall: give ${n + budget.unsized === 1 ? "it" : "them"} ${
      onBacklog ? "a job size in the Backlog Prioritizer" : "an effort"
    } ${before}`;
  }
  const which =
    budget.bound === "upper" ? "the share can only fall" : "the share could still rise or fall";
  return `${noEffortText(budget)}, so ${which}: size ${budget.unsized === 1 ? "it" : "them"} ${before}`;
}

/**
 * The one-sentence answer over the buckets: the counts, and once three
 * planned items have an effort, the Musts' share of the planned effort
 * against the ~60% limit (what to move when it's over). The budget is
 * the registry's mustBudget over the same entries the agent reads. The
 * share counts sized items only, so its bound decides the words: over the
 * limit with a move to make only while it's final or a floor (only Musts
 * unsized), inside the limit only while it's final or a ceiling (only
 * Shoulds or Coulds unsized), and with both unsized neither. With no Must
 * sized there's no share at all.
 */
export function moscowVerdict(rows: readonly RankedRow[], items: readonly BacklogItem[]): string {
  if (rows.length === 0) return "Nothing sorted yet.";
  const c = bucketCounts(rows);
  const lead = `${plural(rows.length, "item")}: ${countsText(rows)}.`;
  const budget = budgetOf(rows, items);
  if (budget.share === null) return lead;
  if (c.must === 0) return `${lead} No Musts yet: the whole plan can bend.`;
  const unsized = budget.unsizedMusts;
  if (unsized >= c.must) {
    return `${lead} ${unsizedMustsText(budget, c.must)}, so the Must budget can't be judged: size ${
      unsized === 1 ? "it" : "them"
    }.`;
  }
  const take =
    unsized > 0
      ? `The sized ${c.must - unsized === 1 ? "Must takes" : "Musts take"}`
      : c.must === 1
        ? "The Must takes"
        : `The ${c.must} Musts take`;
  const share = `${take} ${pct(budget.share)} of the planned effort`;
  if (settledOver(budget)) {
    const more = unsized > 0 ? `, and ${unsizedMustsText(budget, c.must)}` : "";
    return `${lead} ${share}, over the limit of ${LIMIT_TEXT}${more}. ${excessText(budget)}${otherScaleText(budget)}`;
  }
  const byEffort = otherScaleText(budget);
  if (budget.over) {
    // A ceiling, or either way: sizing the rest may bring it inside.
    return `${lead} ${share} so far, over the limit of ${LIMIT_TEXT}, but ${unsettledText(
      budget,
      "before moving any Musts down"
    )}.${byEffort}`;
  }
  if (budget.bound === "provisional") {
    return `${lead} ${share} so far, but ${unsettledText(budget, "before trusting the budget")}.${byEffort}`;
  }
  return budget.bound === "lower"
    ? `${lead} ${share}, but ${unsizedMustsText(budget, c.must)}, so the share can only rise: size ${
        unsized === 1 ? "it" : "them"
      } before trusting the budget.${byEffort}`
    : `${lead} ${share}, inside the limit of ${LIMIT_TEXT}.${byEffort}`;
}

/** The share as words by its bound: "at least 42%", "at most 42%", "42% so far" or "42%". */
export function shareText(budget: MoscowPageBudget & { share: number }): string {
  const p = pct(budget.share);
  switch (budget.bound) {
    case "lower":
      return `at least ${p}`;
    case "upper":
      return `at most ${p}`;
    case "provisional":
      return `${p} so far`;
    default:
      return p;
  }
}

/**
 * The budget as one line for the Markdown export and the panel ("Musts:
 * 42% of the planned effort (11 of 26 points; limit about 60%)."). With
 * only Musts unsized the share is a floor ("at least 42%"), with only
 * Shoulds or Coulds a ceiling ("at most 42%"), with both "42% … so far";
 * with none of the `musts` sized there is no share to give (null, as
 * below three sized).
 */
export function budgetLine(budget: MoscowPageBudget, musts: number): string | null {
  const share = budget.share;
  if (share === null) return null;
  if (musts > 0 && budget.unsizedMusts >= musts) return null;
  const unsized = budget.unsized > 0 ? `; ${unsizedItemsText(budget)} not sized` : "";
  const bound = budget.bound === "lower" ? "at least " : budget.bound === "upper" ? "at most " : "";
  const sofar = budget.bound === "provisional" ? " so far" : "";
  return `Musts: ${bound}${pct(share)} of the planned effort${sofar} (${formatNumber(
    budget.mustEffort,
    2
  )} of ${formatNumber(budget.plannedEffort, 2)} ${UNIT[budget.scale ?? "effort"]}; limit ${LIMIT_TEXT}${unsized}).`;
}
