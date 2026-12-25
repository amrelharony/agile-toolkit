/**
 * The ball pass game: the team estimates how many balls it will pass in a
 * round, plays it, and changes one thing before the next. The rules and the
 * lines here are in our own words.
 *
 * Pure: no store, no React.
 */

import { fmt, listAnd, mean } from "@/lib/charts/chart-text";
import { FLOW_GAMES_LIMITS, lineOf, wholeIn, type BallRound } from "./state";

export const BALL_RULES: readonly string[] = [
  "Everyone touches every ball.",
  "A ball can't go to the person next to you.",
  "Each ball starts and ends with the same person.",
  "A ball that falls doesn't count; pick it up and carry on.",
];

/** The remote version: no balls, a number said aloud in turn. */
export const BALL_REMOTE =
  "Remote: agree an order first. The “ball” is a number each person says in turn, in that order; it counts once the first person says it again.";

/** A round's steps on the step timer: plan, play, then change one thing. */
export const BALL_STEPS = [
  { id: "plan", label: "Plan", seconds: 120 },
  { id: "play", label: "Play", seconds: 120 },
  { id: "improve", label: "Improve", seconds: 60 },
] as const;

export const BALL_DEFAULT_ROUNDS = 5;

export type BallRoundValues = Omit<BallRound, "n">;

/**
 * A round, checked as the page and Amr's `record_round` check it: the
 * estimate, the count and the drops from 0 to 999, a change of up to 140
 * characters, and something in it.
 */
export function validateBallRound(
  raw: BallRoundValues
): { ok: true; round: BallRoundValues } | { ok: false; reason: string } {
  const out: BallRoundValues = {};
  const keys = ["estimate", "actual", "dropped"] as const;
  for (const k of keys) {
    const v = raw[k];
    if (v === undefined) continue;
    const n = wholeIn(v, 0, FLOW_GAMES_LIMITS.count);
    if (n === undefined)
      return {
        ok: false,
        reason: `Counts are whole numbers from 0 to ${FLOW_GAMES_LIMITS.count}.`,
      };
    out[k] = n;
  }
  if (raw.change !== undefined) {
    if (raw.change.replace(/\s+/g, " ").trim().length > FLOW_GAMES_LIMITS.note)
      return { ok: false, reason: `Keep the change to ${FLOW_GAMES_LIMITS.note} characters.` };
    const change = lineOf(raw.change, FLOW_GAMES_LIMITS.note);
    if (change) out.change = change;
  }
  if (Object.keys(out).length === 0)
    return { ok: false, reason: "Give the estimate, the balls passed, the drops or the change." };
  return { ok: true, round: out };
}

/** Actual minus estimate, when the round has both. */
export const estimateError = (r: BallRound): number | null =>
  r.estimate !== undefined && r.actual !== undefined ? r.actual - r.estimate : null;

export interface BallSummary {
  /** The round with the most balls passed. */
  best: BallRound | null;
  /** The last counted round's balls minus round 1's. */
  changeFromFirst: number | null;
  /** How far the estimates were off, on average (ignoring the sign). */
  meanError: number | null;
}

export function ballSummary(rounds: readonly BallRound[]): BallSummary {
  const counted = rounds.filter((r) => r.actual !== undefined);
  const best = counted.reduce<BallRound | null>(
    (a, b) => (a === null || (b.actual ?? 0) > (a.actual ?? 0) ? b : a),
    null
  );
  const first = counted[0];
  const last = counted[counted.length - 1];
  const errors = rounds.map(estimateError).filter((e): e is number => e !== null);
  return {
    best,
    changeFromFirst: first && last && first !== last ? last.actual! - first.actual! : null,
    meanError: errors.length > 0 ? mean(errors.map(Math.abs)) : null,
  };
}

const balls = (n: number) => `${fmt(n)} ${n === 1 ? "ball" : "balls"}`;

/**
 * What changed, in a sentence: the best round (or every round that ties for
 * it) against round 1, and how far the estimates were off. Empty before a
 * round has a count.
 */
export function ballTakeaway(rounds: readonly BallRound[]): string {
  const s = ballSummary(rounds);
  if (!s.best) return "";
  const first = rounds.find((r) => r.actual !== undefined)!;
  const most = s.best.actual!;
  const tied = rounds.filter((r) => r.actual === most).map((r) => String(r.n));
  const more = `, ${fmt(most - first.actual!)} more than round ${first.n}`;
  const head =
    most === 0
      ? "No ball has been passed yet."
      : tied.length > 1
        ? `Rounds ${listAnd(tied)} passed the most: ${balls(most)} each${s.best === first ? "" : more}.`
        : s.best === first
          ? `Round ${s.best.n} passed the most: ${balls(most)}.`
          : `The best round was round ${s.best.n} with ${balls(most)}${more}.`;
  return s.meanError === null
    ? head
    : `${head} Estimates were off by ${balls(Math.round(s.meanError * 10) / 10)} on average.`;
}
