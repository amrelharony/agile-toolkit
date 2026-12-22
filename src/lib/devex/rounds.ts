/**
 * Reading a DevEx survey round by round.
 *
 * The survey is asked again every month or quarter, and what it is for is the
 * change since last time: Noda, Storey, Forsgren and Greiler, "DevEx: What
 * Actually Drives Productivity" (ACM Queue 21(2), 2023), call a survey each
 * quarter or half year right for most teams
 * (https://queue.acm.org/detail.cfm?id=3595878). One average over every answer ever given hides
 * exactly that: a year of poor scores keeps a much better round looking poor.
 *
 * A change between two rounds is tested with the pooled two-sample t-test at
 * 90%, the level the NPS and CSAT page uses (lib/nps/margin.ts), because a
 * squad gives five to ten answers and an average of those moves by half a
 * point on its own: with five in each round, 44% of the time in a simulated
 * team where nothing had changed. The test called a change in 10% of those. It reads each round as a fair draw of the team's days; a
 * round only the unhappy answered is off by more than any test shows.
 *
 * Pure; server-safe.
 */

import type { DevexResponse } from "@/lib/stores/workspace-types";

/** This many days without an answer ends a round. */
const ROUND_GAP_DAYS = 10;
/** No round is longer, so answers that trickle in still split by the month. */
const ROUND_MAX_DAYS = 31;
/** Answers each round needs before a change between them can be called. */
export const DEVEX_MIN_ANSWERS = 5;

export const DEVEX_DIMENSIONS = ["flowState", "feedbackLoops", "cognitiveLoad"] as const;
export type DevexDimension = (typeof DEVEX_DIMENSIONS)[number];

/** Whether a higher score is better; cognitive load is the one where it isn't. */
export const HIGHER_IS_BETTER: Record<DevexDimension, boolean> = {
  flowState: true,
  feedbackLoops: true,
  cognitiveLoad: false,
};

export interface DevexRound {
  /** First and last answer, "YYYY-MM-DD". */
  from: string;
  to: string;
  answers: number;
  averages: Record<DevexDimension, number>;
}

export interface DevexChange {
  /** Latest average minus the one before it. */
  by: number;
  /** better, worse, or unclear: a change this size can be chance, or there are too few answers. */
  reading: "better" | "worse" | "unclear";
}

export interface DevexReading {
  latest: DevexRound;
  previous: DevexRound | null;
  /** null without an earlier round. */
  changes: Record<DevexDimension, DevexChange> | null;
  rounds: DevexRound[];
}

const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function splitRounds(responses: readonly DevexResponse[]): DevexResponse[][] {
  const dated = responses
    .filter((r) => Number.isFinite(dayNumber(r.date)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const rounds: DevexResponse[][] = [];
  for (const r of dated) {
    const round = rounds[rounds.length - 1];
    const day = dayNumber(r.date);
    if (
      round &&
      day - dayNumber(round[round.length - 1].date) < ROUND_GAP_DAYS &&
      day - dayNumber(round[0].date) < ROUND_MAX_DAYS
    ) {
      round.push(r);
    } else {
      rounds.push([r]);
    }
  }
  return rounds;
}

function summary(round: readonly DevexResponse[]): DevexRound {
  return {
    from: round[0].date,
    to: round[round.length - 1].date,
    answers: round.length,
    averages: {
      flowState: mean(round.map((r) => r.flowState)),
      feedbackLoops: mean(round.map((r) => r.feedbackLoops)),
      cognitiveLoad: mean(round.map((r) => r.cognitiveLoad)),
    },
  };
}

/** Two-sided 90% t quantiles for 8 to 30 degrees of freedom; 1.645 is their limit. */
const T90 = [
  1.86, 1.833, 1.812, 1.796, 1.782, 1.771, 1.761, 1.753, 1.746, 1.74, 1.734, 1.729, 1.725, 1.721,
  1.717, 1.714, 1.711, 1.708, 1.706, 1.703, 1.701, 1.699, 1.697,
];
const t90 = (df: number) => T90[df - 8] ?? 1.68;
/**
 * The least one answer is taken to vary by. Everyone picking the same whole
 * number still leaves half a point either way that the scale can't show.
 */
const MIN_VARIANCE = 1 / 12;

function clearChange(now: readonly number[], before: readonly number[]): boolean {
  if (now.length < DEVEX_MIN_ANSWERS || before.length < DEVEX_MIN_ANSWERS) return false;
  const squares = (xs: readonly number[]) => {
    const m = mean(xs);
    return xs.reduce((a, x) => a + (x - m) ** 2, 0);
  };
  const df = now.length + before.length - 2;
  const variance = Math.max(MIN_VARIANCE, (squares(now) + squares(before)) / df);
  const error = Math.sqrt(variance * (1 / now.length + 1 / before.length));
  return Math.abs(mean(now) - mean(before)) > t90(df) * error;
}

/** The latest round, the one before it, and what changed; null without a dated answer. */
export function readDevexSurvey(responses: readonly DevexResponse[]): DevexReading | null {
  const rounds = splitRounds(responses);
  if (rounds.length === 0) return null;
  const now = rounds[rounds.length - 1];
  const before = rounds.length > 1 ? rounds[rounds.length - 2] : null;
  const change = (d: DevexDimension): DevexChange => {
    const a = now.map((r) => r[d]);
    const b = before!.map((r) => r[d]);
    const by = mean(a) - mean(b);
    return {
      by,
      reading: !clearChange(a, b) ? "unclear" : by > 0 === HIGHER_IS_BETTER[d] ? "better" : "worse",
    };
  };
  return {
    latest: summary(now),
    previous: before && summary(before),
    changes: before && {
      flowState: change("flowState"),
      feedbackLoops: change("feedbackLoops"),
      cognitiveLoad: change("cognitiveLoad"),
    },
    rounds: rounds.map(summary),
  };
}

/** One dimension's change in a few words, for the line under its average. */
export function devexChangeText(reading: DevexReading, d: DevexDimension): string {
  const { previous, changes, latest } = reading;
  if (!previous || !changes) return "First round";
  const was = previous.averages[d].toFixed(1);
  const { reading: verdict } = changes[d];
  if (verdict !== "unclear")
    return `${verdict === "better" ? "Better" : "Worse"} than ${was} last round`;
  if (Math.min(previous.answers, latest.answers) < DEVEX_MIN_ANSWERS) {
    return `${was} last round, too few answers to compare`;
  }
  return `${was} last round, no clear change`;
}
