/**
 * How far NPS and CSAT could be off because only some customers answered,
 * and whether a move between two periods is more than that.
 *
 * NPS: the adjusted-Wald interval and two-sample test of Lewis and Sauro,
 * "How to Statistically Compare Two Net Promoter Scores" (2 Feb 2021),
 * https://measuringu.com/nps-significance-test/ : add ¾ to the promoters and
 * to the detractors and 3 to n, then read the score's own variance. Their
 * worked example is this module's test.
 * CSAT: the same idea for a share. One period's range is the Agresti-Coull
 * interval; two periods compare by Agresti and Caffo's rule of one more
 * satisfied and one more unsatisfied answer in each.
 *
 * All at 90%, the level that article calls common for decisions like these.
 * It reads the answers as a fair draw from the customers; a survey only the
 * happy ones answer is off by more than any formula shows.
 *
 * Pure; server-safe.
 */

import type { CsatSummary, NpsSummary } from "./score";

const Z90 = 1.645;

/** A share or score, −1..1, with the variance of one answer over the answers behind it. */
interface Estimate {
  value: number;
  /** Variance of `value` itself (one answer's variance / n). */
  variance: number;
}

type Counts = Pick<NpsSummary, "n" | "promoters" | "detractors">;

function npsEstimate({ n, promoters, detractors }: Counts): Estimate {
  const adjN = n + 3;
  const pro = (promoters + 0.75) / adjN;
  const det = (detractors + 0.75) / adjN;
  const value = pro - det;
  return { value, variance: (pro + det - value * value) / adjN };
}

/** `extra` answers added, half of them satisfied. */
function shareEstimate({ n, satisfied }: Pick<CsatSummary, "n" | "satisfied">, extra: number) {
  const adjN = n + extra;
  const value = (satisfied + extra / 2) / adjN;
  return { value, variance: (value * (1 - value)) / adjN };
}

export interface ScoreRange {
  low: number;
  high: number;
}

const points = (v: number) => Math.round(v * 100) + 0; // never −0

function rangeOf({ value, variance }: Estimate, min: number): ScoreRange {
  const half = Z90 * Math.sqrt(variance);
  return { low: points(Math.max(min, value - half)), high: points(Math.min(1, value + half)) };
}

/** The 90% range of an NPS in points; null with no answers. */
export function npsRange(s: Counts): ScoreRange | null {
  return s.n === 0 ? null : rangeOf(npsEstimate(s), -1);
}

/** The 90% range of % satisfied; null with no answers. */
export function csatRange(s: Pick<CsatSummary, "n" | "satisfied">): ScoreRange | null {
  return s.n === 0 ? null : rangeOf(shareEstimate(s, Z90 * Z90), 0);
}

export interface ScoreMove extends ScoreRange {
  /** Whether the 90% range of the move leaves out zero: more than chance alone tends to make. */
  clear: boolean;
}

function moveOf(from: Estimate, to: Estimate): ScoreMove {
  const diff = to.value - from.value;
  const half = Z90 * Math.sqrt(from.variance + to.variance);
  return {
    low: points(diff - half),
    high: points(diff + half),
    clear: Math.abs(diff) > half,
  };
}

/** The move in NPS from one group of answers to another; null when either is empty. */
export function npsMove(from: Counts, to: Counts): ScoreMove | null {
  return from.n === 0 || to.n === 0 ? null : moveOf(npsEstimate(from), npsEstimate(to));
}

/** The move in % satisfied, in percentage points; null when either is empty. */
export function csatMove(
  from: Pick<CsatSummary, "n" | "satisfied">,
  to: Pick<CsatSummary, "n" | "satisfied">
): ScoreMove | null {
  return from.n === 0 || to.n === 0 ? null : moveOf(shareEstimate(from, 2), shareEstimate(to, 2));
}
