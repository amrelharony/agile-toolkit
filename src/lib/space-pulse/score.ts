/**
 * SPACE Pulse — how a quarterly score is added. The page's "Add pulse" and
 * the agent's `tool.space_pulse.add_score` both go through here, so a score
 * an agent records is filed, checked and de-duplicated exactly as the page
 * files it.
 */

import type { SpaceScore } from "@/lib/stores/workspace-types";

/** `YYYY-Q1`…`YYYY-Q4`: the form that sorts chronologically as a string. */
export const QUARTER_FORMAT = /^\d{4}-Q[1-4]$/;

/** What the page and the agent say about a quarter outside {@link QUARTER_FORMAT}. */
export const QUARTER_FORMAT_WARNING =
  "Quarter should be formatted as YYYY-Q1..Q4 (e.g. 2026-Q1) — sort order may be off otherwise.";

/**
 * The quarter as it is stored: trimmed and upper-cased, so "2026-q1" and
 * "2026-Q1 " file under the same quarter. Empty when nothing was typed.
 */
export function canonicalQuarter(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Whether a canonical quarter sorts chronologically (see {@link QUARTER_FORMAT}). */
export function isQuarterFormatted(quarter: string): boolean {
  return QUARTER_FORMAT.test(quarter);
}

/**
 * The scores with `score` added. One pulse per quarter: a score for a
 * quarter that already has one takes its place (the radar and the trend chip
 * would otherwise read two pulses for one quarter), and `replaced` is the
 * one it took the place of.
 */
export function withSpaceScore(
  scores: readonly SpaceScore[],
  score: SpaceScore
): { scores: SpaceScore[]; replaced: SpaceScore | null } {
  const replaced = scores.find((x) => x.quarter === score.quarter) ?? null;
  return {
    scores: replaced
      ? scores.map((x) => (x.quarter === score.quarter ? score : x))
      : [...scores, score],
    replaced,
  };
}
