/**
 * Work item age, read two ways while there is still time to act on it:
 *
 *   - against the service level expectation: of the finished items that also
 *     got this old, how many still made it. An item 5 days in has already
 *     outlasted the quick ones, so its odds are no longer the 85% the whole
 *     team has: they fall as it ages, well before it is late;
 *   - against its stage: how old finished items were on the day they left
 *     the stage it is in. One still in progress on day 6, when 85% had moved
 *     on to Review by day 3, is behind, whatever the total says.
 *
 * Ages and exits count whole local days with the start day as 1, like every
 * cycle time (./cycle). The stage read needs items with their moves recorded
 * (./stages cycleStints).
 *
 * Pure, so the Cycle Time page, its export and tool.cycle_time.list_state
 * read the same numbers.
 */

import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { percentile } from "@/lib/sprints/metrics";
import { localDay } from "@/lib/sprints/series";
import { cycleDays, inDayRange, type AgeingItem, type DayRange } from "./cycle";
import { cycleStints, isStageId, type StageId } from "./stages";
import type { FlowItem } from "./types";

/** How old finished items were when they left a stage. */
export interface StageExit {
  stage: StageId;
  /** Finished items read. */
  items: number;
  /** Half, and 85%, had left it by this age in days. */
  p50: number;
  p85: number;
}

/**
 * Each stage's exit ages, for the stages enough finished items went through:
 * the ones finished in `range`, so an item's pace and its odds are read from
 * the same period as the P85 beside them.
 */
export function stageExits(
  items: readonly FlowItem[],
  range: DayRange = {}
): Map<StageId, StageExit> {
  const ages = new Map<StageId, number[]>();
  for (const item of items) {
    if (!inDayRange(item.doneOn, range)) continue;
    const stints = cycleStints(item);
    if (!stints) continue;
    // Back in a stage after a review: the last time it left is the one that counts.
    const left = new Map(stints.map((s) => [s.stage, s.to]));
    for (const [stage, at] of Array.from(left)) {
      const age = cycleDays(item.startedOn, localDay(new Date(at).toISOString()));
      if (age !== null) ages.set(stage, [...(ages.get(stage) ?? []), age]);
    }
  }
  const out = new Map<StageId, StageExit>();
  for (const [stage, days] of Array.from(ages)) {
    if (!enoughData(days.length, "distribution")) continue;
    out.set(stage, {
      stage,
      items: days.length,
      p50: percentile(days, 50) as number,
      p85: percentile(days, 85) as number,
    });
  }
  return out;
}

/** Behind: older than 85% were when they left the stage. Slow: older than half were. */
export type PaceBand = "usual" | "slow" | "behind";

export interface ItemPace {
  /**
   * Of the finished items that got this old, how many finished within the
   * expectation. Null without one, or below MIN_SAMPLE.average such items
   * (unless it is already past it, when the answer is 0 whatever the sample).
   */
  chance: { made: number; of: number } | null;
  /** Already older than the expectation. */
  missed: boolean;
  /** Null when too few finished items have their moves recorded. */
  stage: { band: PaceBand; exit: StageExit } | null;
}

/** Each ageing item's pace, by `kind:id`. */
export function itemPaces(
  ageing: readonly Pick<AgeingItem, "id" | "kind" | "stage" | "ageDays">[],
  {
    finishedDays,
    sleDays,
    exits,
  }: {
    /** The finished items' cycle times: the ones the expectation is read from. */
    finishedDays: readonly number[];
    sleDays: number | null;
    exits: ReadonlyMap<StageId, StageExit>;
  }
): Map<string, ItemPace> {
  const out = new Map<string, ItemPace>();
  for (const a of ageing) {
    if (a.ageDays === null) continue;
    const age = a.ageDays;
    const missed = sleDays !== null && age > sleDays;
    // An item that finishes today takes exactly its age: ones that did count too.
    const asOld = finishedDays.filter((d) => d >= age);
    const exit = isStageId(a.stage) ? exits.get(a.stage) : undefined;
    out.set(`${a.kind}:${a.id}`, {
      chance:
        sleDays === null || (!missed && asOld.length < MIN_SAMPLE.average)
          ? null
          : { made: asOld.filter((d) => d <= sleDays).length, of: asOld.length },
      missed,
      stage: exit
        ? {
            exit,
            band: a.ageDays > exit.p85 ? "behind" : a.ageDays > exit.p50 ? "slow" : "usual",
          }
        : null,
    });
  }
  return out;
}

const STAGE_EXIT_PHRASE: Partial<Record<StageId, string>> = {
  in_progress: "had left In progress",
  review: "had left Review",
};

/** "Behind: 85% had left In progress by day 3". */
export function paceText(stage: ItemPace["stage"]): string | null {
  if (!stage) return null;
  const { band, exit } = stage;
  const left = STAGE_EXIT_PHRASE[exit.stage] ?? "had moved on";
  if (band === "behind") return `Behind: 85% ${left} by day ${exit.p85}`;
  if (band === "slow") return `Slower than half: 50% ${left} by day ${exit.p50}`;
  return `Usual: half ${left} by day ${exit.p50}`;
}
