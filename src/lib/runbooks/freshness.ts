/**
 * How fresh a runbook is today, shared by the Runbook Maturity Scorer's page,
 * its AI prompt and its agent actions.
 *
 * A runbook goes out of date as fast as the system it describes
 * (https://sre.google/workbook/on-call/), so freshness is worked out each
 * time it is read. It used to be worked out once, when the review date was
 * typed, and stored: a runbook untouched for 400 days still read 5 of 5.
 */

import { dayNumber } from "@/lib/flow/days";
import type { Runbook, ScoreValue } from "@/lib/stores/workspace-types";

/** Whole days from a YYYY-MM-DD day to today; a day still to come (a typo) counts as today. */
export function daysSince(day: string | undefined, today: string): number | null {
  const from = dayNumber(day);
  const to = dayNumber(today);
  return from === null || to === null ? null : Math.max(0, to - from);
}

/** What a review gives after this many days: ≤30 5, ≤90 4, ≤180 3, ≤365 2, older 1. */
export function freshnessAfter(days: number): ScoreValue {
  if (days <= 30) return 5;
  if (days <= 90) return 4;
  if (days <= 180) return 3;
  if (days <= 365) return 2;
  return 1;
}

/**
 * The runbook with the freshness it has today: the stored value, or less once
 * a review that old would give less. It ages from the day somebody set it by
 * hand, else from the review; without either there is nothing to age from.
 * Runbooks saved before the hand-set day was kept count from their review.
 */
export function withFreshness<
  R extends Pick<Runbook, "freshness" | "freshnessSetAt" | "lastReviewedAt">,
>(runbook: R, today: string): R {
  const days = daysSince(runbook.freshnessSetAt ?? runbook.lastReviewedAt, today);
  if (days === null || !runbook.freshness) return runbook;
  return {
    ...runbook,
    freshness: Math.min(runbook.freshness, freshnessAfter(days)) as ScoreValue,
  };
}
