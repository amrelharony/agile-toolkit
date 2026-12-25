/**
 * SPACE Pulse — how a quarterly score is added. The page's "Add pulse" and
 * the agent's `tool.space_pulse.add_score` both go through here, so a score
 * an agent records is filed, checked and de-duplicated exactly as the page
 * files it.
 */

import { isDashQuarter } from "@/lib/roadmap/quarters";
import type { SpaceScore } from "@/lib/stores/workspace-types";
import { putBackList } from "@/lib/utils/put-back-list";

/** `YYYY-Q1`…`YYYY-Q4`: the form that sorts chronologically as a string. */
export const QUARTER_FORMAT = /^\d{4}-Q[1-4]$/;

/**
 * A quarter as an agent may send it: {@link QUARTER_FORMAT} in either case,
 * since it is stored upper-cased. The agent's schema refuses anything else.
 */
export const QUARTER_INPUT = /^\d{4}-[Qq][1-4]$/;

/** What the page and the agent say about a quarter outside {@link QUARTER_FORMAT}. */
export const QUARTER_FORMAT_MESSAGE =
  "Use a quarter like 2026-Q3: the year, a dash, then Q1 to Q4.";

/** What the page and the agent say about a YYYY-Qn quarter outside 1900–2200. */
export const QUARTER_YEAR_MESSAGE = "Use a quarter from 1900-Q1 to 2200-Q4.";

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
 * Whether a canonical quarter is one a pulse is filed under: YYYY-Q1..Q4
 * with a year from 1900 to 2200, the quarters the roadmap and the DORA
 * Scorecard read (lib/roadmap/quarters). "9999-Q4" is well formed but, as
 * the latest quarter, would drive the cards and the radar for good.
 */
export function isPulseQuarter(quarter: string): boolean {
  return isDashQuarter(quarter);
}

/**
 * Why a quarter can't be saved, or null when it can. Only YYYY-Q1..Q4 from
 * 1900 to 2200 is saved: "2026-Q5" used to be kept with a warning and,
 * sorting after 2026-Q4, then drove the cards and the radar as the latest
 * pulse, as "9999-Q4" would.
 */
export function quarterError(raw: string): string | null {
  const quarter = canonicalQuarter(raw);
  if (!quarter) return "Pick a quarter.";
  if (!isQuarterFormatted(quarter)) return QUARTER_FORMAT_MESSAGE;
  return isPulseQuarter(quarter) ? null : QUARTER_YEAR_MESSAGE;
}

/** Whether a stored pulse has a quarter the cards and the radar can place in time. */
export function isDatedPulse(score: Pick<SpaceScore, "quarter">): boolean {
  return isPulseQuarter(canonicalQuarter(score.quarter));
}

/**
 * The stored pulses split by whether they can be placed in time: `dated`
 * (quarter YYYY-Qn in any case, 1900 to 2200) oldest first, which the
 * latest and prior cards, the radar and the AI prompts read; `undated` (a
 * quarter an older write kept, such as "2026-Q5", which sorted after
 * 2026-Q4 as text, or "9999-Q4"), in stored order, for the table to flag.
 */
export function pulseTimeline(scores: readonly SpaceScore[]): {
  dated: SpaceScore[];
  undated: SpaceScore[];
} {
  const dated = scores
    .filter(isDatedPulse)
    .sort((a, b) => canonicalQuarter(a.quarter).localeCompare(canonicalQuarter(b.quarter)));
  return { dated, undated: scores.filter((s) => !isDatedPulse(s)) };
}

/**
 * The stored pulses filed under `quarter`, compared canonically (a "2026-q1"
 * saved before quarters were canonicalised is 2026-Q1): what a new pulse for
 * that quarter replaces (see {@link withSpaceScore}), which the page shows
 * before it does. More than one only where an older write appended without
 * checking.
 */
export function pulsesForQuarter(scores: readonly SpaceScore[], quarter: string): SpaceScore[] {
  const q = canonicalQuarter(quarter);
  return scores.filter((x) => canonicalQuarter(x.quarter) === q);
}

/**
 * The scores with a removed pulse back, for its Undo: `was` is the list
 * before it was removed, `left` what that left. Null when a pulse was logged
 * for its quarter since: that one stays, as a quarter holds one.
 */
export function withPulseBack(
  now: readonly SpaceScore[],
  was: readonly SpaceScore[],
  left: readonly SpaceScore[],
  pulse: SpaceScore
): SpaceScore[] | null {
  const before = new Set(was.map((x) => x.id));
  if (pulsesForQuarter(now, pulse.quarter).some((x) => !before.has(x.id))) return null;
  return putBackList(now, was, left, (x) => x.id);
}

/**
 * The scores with `score` added. One pulse per quarter: a score for a
 * quarter that already has one takes its place (the radar and the trend chip
 * would otherwise read two pulses for one quarter), and `replaced` is every
 * one it took the place of. Stored quarters are compared canonically, so a
 * "2026-q1" saved before quarters were canonicalised is the same quarter as
 * "2026-Q1". A quarter that already holds two pulses (the agent's add_score
 * used to append without checking) ends with the new one only, at the first
 * one's place, never with two copies of it.
 */
export function withSpaceScore(
  scores: readonly SpaceScore[],
  score: SpaceScore
): { scores: SpaceScore[]; replaced: SpaceScore[] } {
  const quarter = canonicalQuarter(score.quarter);
  const sameQuarter = (x: SpaceScore) => canonicalQuarter(x.quarter) === quarter;
  const at = scores.findIndex(sameQuarter);
  if (at === -1) return { scores: [...scores, score], replaced: [] };
  return {
    scores: [...scores.slice(0, at), score, ...scores.slice(at).filter((x) => !sameQuarter(x))],
    replaced: scores.filter(sameQuarter),
  };
}
