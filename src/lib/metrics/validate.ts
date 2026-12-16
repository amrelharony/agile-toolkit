/**
 * The rules for numbers a tool stores as a measurement: a price, a latency,
 * a count, a 0–1 score, and a pair that must keep its order
 * (a p95 latency is never below its p50).
 *
 * Tools used to check these each in their own way, or not at all, so a page
 * could save a negative price or an eval score typed as 89 instead of 0.89
 * while an agent action refused it (or the other way round), and a reader
 * ranked whatever was stored. A page's form, the agent actions that write
 * the same record and the readers that rank stored rows all ask here now:
 * what one refuses the others refuse, and a stored value that breaks a rule
 * (saved before the rule, or imported) is never ranked as if it were true.
 *
 * Pure and server-safe.
 */

import { z } from "zod";

/**
 * What a measurement may be:
 * - `nonNegative`: 0 or more (a price, a latency, a count of things);
 * - `positiveInteger`: a whole number above 0 (a context window);
 * - `fraction`: 0 to 1 (an eval score, a Stacey axis).
 */
export type MetricKind = "nonNegative" | "positiveInteger" | "fraction";

/** What each kind asks for, as an inline message under the field. */
export const METRIC_MESSAGES: Readonly<Record<MetricKind, string>> = {
  nonNegative: "Use 0 or more.",
  positiveInteger: "Use a whole number above 0.",
  fraction: "Use a number from 0 to 1.",
};

/** For a value that isn't a number at all (NaN, text, Infinity). */
export const NOT_A_NUMBER = "Enter a number.";

/** True when `value` is a finite number that `kind` takes. */
export function isMetric(kind: MetricKind, value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  switch (kind) {
    case "nonNegative":
      return value >= 0;
    case "positiveInteger":
      return Number.isInteger(value) && value > 0;
    case "fraction":
      return value >= 0 && value <= 1;
  }
}

/**
 * Why `value` can't be stored as a `kind` measurement, or null when it can.
 * Undefined or null is "not measured", which an optional metric allows (a
 * required one checks for a blank itself). `message` replaces the kind's
 * wording for a field that needs its own ("Use a score from 0 to 1 …").
 */
export function metricProblem(kind: MetricKind, value: unknown, message?: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) return NOT_A_NUMBER;
  return isMetric(kind, value) ? null : (message ?? METRIC_MESSAGES[kind]);
}

/**
 * False only when both are numbers and `high` is below `low` (a p95 under
 * its p50). A side that isn't measured can't be out of order.
 */
export function isOrdered(low: unknown, high: unknown): boolean {
  if (typeof low !== "number" || typeof high !== "number") return true;
  if (!Number.isFinite(low) || !Number.isFinite(high)) return true;
  return high >= low;
}

/**
 * The same rule as a zod number, for an action's params: an agent is refused
 * what the page refuses, with the page's message, and the JSON Schema it
 * reads carries the bounds (`minimum`, `maximum`).
 */
export function metricSchema(kind: MetricKind, message?: string): z.ZodNumber {
  const m = message ?? METRIC_MESSAGES[kind];
  switch (kind) {
    case "nonNegative":
      return z.number().min(0, m);
    case "positiveInteger":
      return z.number().int(m).positive(m);
    case "fraction":
      return z.number().min(0, m).max(1, m);
  }
}
