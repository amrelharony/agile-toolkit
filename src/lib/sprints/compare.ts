/**
 * Sprint Comparison's six scores (1–10) for one sprint, read from the data
 * the other tools keep wherever it exists, so the radar shows what happened
 * rather than opinions typed after the fact. Pure, so the page, its
 * Markdown, the `tool.sprint_compare.list_state` agent action and the
 * cockpit's "Average rating" tile give the same numbers.
 *
 *   Predictability   1 + 9 × the say/do score (1 = delivered exactly what
 *                    was committed, either way off counts against it).
 *   Velocity         1 + 9 × completed ÷ the team's best finished sprint,
 *                    from MIN_SAMPLE.average finished sprints: in points
 *                    per working day when the sprints differ in length.
 *   Goal Achievement the Sprint Goal's "Did we meet the goal?": met 10,
 *                    partly 5.5, not met 1.
 *   Scope Stability  1 + 9 × (1 − churn), churn being the scope that joined
 *                    or left after day 0 as a share of the commitment
 *                    (lib/sprints/trends).
 *   Team Happiness   prefilled from Mood Tracker check-ins during the sprint
 *                    (1–5 mapped onto 1–10), from MIN_SAMPLE.average of them.
 *   Quality          prefilled from the Squad Health Check taken for the
 *                    sprint: the share of health over the code and release
 *                    dimensions (yellow counts half).
 *
 * Happiness and Quality are opinions the data only suggests, so a rating
 * typed in Sprint Comparison (`SprintSeries.ratings`) overrides their
 * prefill. The four computed scores can't be overridden: a rating stored
 * for one of them (typed before they were computed, or by an agent) is
 * shown only while the computation has no input, and is never deleted.
 */

import type {
  HealthCheck,
  MoodEntry,
  MoodPulse,
  Sprint,
  SprintGoal,
  SprintGoalOutcome,
  SprintSeries,
  Story,
} from "@/lib/stores/workspace-types";
import { HEALTH_CHECK_ID } from "@/lib/stores/workspace-types";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { QUALITY_DIMENSIONS, healthCheckFor, healthShare } from "@/lib/health-check/score";
import { moodDuring } from "@/lib/team/mood";
import { DEFAULT_CADENCE, comparableDays, type CeremonyCadence } from "./cadence";
import { GOAL_OUTCOME_LABEL, goalDocId } from "./goal-doc";
import { SAY_DO_GRADE_LABEL, countsForVelocity, sayDoRatio, sprintsByEndDate } from "./metrics";
import { comparablePoints } from "./next-sprint";
import {
  SPRINT_RATING_DIMENSIONS,
  hasSyntheticDates,
  seriesFor,
  type SprintRatingDimension,
} from "./series";
import { SCOPE_SOURCE_LABEL, sprintScope } from "./trends";

/** The one health-check document's id (kept under this name for older imports). */
export const HEALTH_CHECK_DOC_ID = HEALTH_CHECK_ID;

// The scores read the shared libraries directly: lib/team/mood for Team
// Happiness and lib/health-check/score for Quality, both server-safe, so
// the page, the agent and the cockpit quote the numbers the Mood Tracker
// and the Health Check pages show.
export { QUALITY_DIMENSIONS };

/** Lowest and highest score. */
export const MIN_SCORE = 1;
export const MAX_SCORE = 10;

/** How many sprints Sprint Comparison shows side by side. */
export const MAX_COMPARED = 5;
/** How many of the newest sprints it compares by default while none is finished. */
export const DEFAULT_OPEN_COMPARED = 3;

/**
 * Which sprints Sprint Comparison compares when nothing is pinned: the
 * five newest that `include` (the page and the agent pass "finished"),
 * else the three newest. `sprints` newest first. Finished sprints, not
 * "scored" ones: a rating typed into a running sprint must not pull it
 * into the comparison (and move its row) while someone is still rating it.
 */
export function defaultComparedIds(
  sprints: readonly Sprint[],
  include: (s: Sprint) => boolean
): string[] {
  const picked = sprints.filter(include);
  const pick =
    picked.length > 0 ? picked.slice(0, MAX_COMPARED) : sprints.slice(0, DEFAULT_OPEN_COMPARED);
  return pick.map((s) => s.id);
}

/**
 *   computed  from the sprint's own data; read-only.
 *   prefilled from another tool's data, until someone types a rating.
 *   typed     a rating stored in Sprint Comparison.
 *   none      not scored: nothing to compute it from and nothing typed.
 */
export type ScoreSource = "computed" | "prefilled" | "typed" | "none";

/** What a score is missing, so a page can link to where it is fixed. */
export type ScoreGap =
  | "points"
  | "commitment"
  | "history"
  | "goal"
  | "scope"
  | "mood"
  | "health"
  | "dates";

export interface DimensionScore {
  /** 1–10, one decimal; null = not scored. */
  value: number | null;
  source: ScoreSource;
  /** The tool the value was read from ("Velocity", "Mood Tracker"); absent when typed or none. */
  from?: string;
  /** How it was worked out: "29 of 34 committed points (85%, close to the commitment)". */
  basis: string;
  /** Typing a rating sets it (Team Happiness, Quality). */
  editable: boolean;
  /** The rating stored for this dimension, if any (shown and kept even when not used). */
  typed?: number;
  /** Why the computation had no input, when it hadn't. */
  missing?: ScoreGap;
  /** Velocity, when the sprints differ in length: the points per working day it compares. */
  perDay?: number;
}

export type SprintScores = Record<SprintRatingDimension, DimensionScore>;

/** The dimensions a typed rating sets; the rest are computed. */
export const EDITABLE_DIMENSIONS: readonly SprintRatingDimension[] = ["Team Happiness", "Quality"];

export function isEditableDimension(dim: string): dim is SprintRatingDimension {
  return (EDITABLE_DIMENSIONS as readonly string[]).includes(dim);
}

export interface CompareInput {
  sprint: Sprint;
  /** Every sprint, for the team's best velocity and the health check's retro window. */
  sprints: readonly Sprint[];
  stories: readonly Story[];
  series?: readonly SprintSeries[];
  goals?: readonly SprintGoal[];
  moodEntries?: readonly MoodEntry[];
  /** Anonymous mood pulses: their answers count as check-ins, as on the Mood Tracker. */
  moodPulses?: readonly MoodPulse[];
  healthChecks?: readonly HealthCheck[];
  /** The team's working week and holidays, for sprints of different lengths. */
  cadence?: CeremonyCadence;
  /** `teamPace(sprints, cadence)`, from who scores more than one of them. */
  pace?: TeamPace;
}

/** What a sprint's points are scored against: the same for all of a team's sprints. */
export interface TeamPace {
  /** The finished sprints, oldest first. */
  finished: readonly Sprint[];
  /** What each did, fit to compare: points, or points per working day (`perDay`). */
  values: readonly number[];
  perDay: boolean;
  /** Each one's working days, when `perDay`. */
  days: readonly number[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => String(round1(n));
const points = (n: number) => `${fmt(n)} ${Math.abs(n) === 1 ? "point" : "points"}`;

/** A 0–1 share onto the 1–10 scale, to one decimal. */
export function shareToScore(share: number): number {
  const s = Math.max(0, Math.min(1, share));
  return round1(MIN_SCORE + (MAX_SCORE - MIN_SCORE) * s);
}

/** A 1–5 mood average onto the 1–10 scale, to one decimal. */
export function moodToScore(average: number): number {
  return shareToScore((average - 1) / 4);
}

/** A typed rating as stored, if it is a usable 1–10 number. */
function typedRating(ratings: Record<string, number> | undefined, dim: string): number | undefined {
  const v = ratings?.[dim];
  return typeof v === "number" && Number.isFinite(v) && v >= MIN_SCORE && v <= MAX_SCORE
    ? v
    : undefined;
}

/** The goal outcome onto the 1–10 scale: met 10, partly half-way, not met 1. */
export const GOAL_OUTCOME_SCORE: Record<SprintGoalOutcome["met"], number> = {
  met: 10,
  partly: 5.5,
  "not-met": 1,
};

/**
 * A computed score, or (when it had no input) the rating stored for it,
 * shown as typed earlier, or not scored.
 */
function computedOr(
  value:
    | { value: number; from: string; basis: string; perDay?: number }
    | { missing: ScoreGap; basis: string },
  typed: number | undefined
): DimensionScore {
  if ("value" in value) {
    return {
      ...value,
      source: "computed",
      editable: false,
      ...(typed !== undefined ? { typed } : {}),
    };
  }
  if (typed !== undefined) {
    return {
      value: typed,
      source: "typed",
      basis: `Typed earlier. ${value.basis}`,
      editable: false,
      typed,
      missing: value.missing,
    };
  }
  return {
    value: null,
    source: "none",
    basis: value.basis,
    editable: false,
    missing: value.missing,
  };
}

/** A prefilled score that a typed rating overrides. */
function prefilledOr(
  value: { value: number; from: string; basis: string } | { missing: ScoreGap; basis: string },
  typed: number | undefined
): DimensionScore {
  if (typed !== undefined) {
    return {
      value: typed,
      source: "typed",
      basis:
        "value" in value
          ? `The team's rating; ${value.from} suggested ${fmt(value.value)} (${value.basis})`
          : `The team's rating. ${value.basis}`,
      editable: true,
      typed,
    };
  }
  if ("value" in value) {
    return {
      value: value.value,
      source: "prefilled",
      from: value.from,
      basis: value.basis,
      editable: true,
    };
  }
  return {
    value: null,
    source: "none",
    basis: value.basis,
    editable: true,
    missing: value.missing,
  };
}

/**
 * A finished sprint with something to compare: done, with completed points
 * (countsForVelocity). One closed with nothing planned and nothing done
 * isn't: the sprint after it "improved most on Velocity".
 */
export const isFinishedSprint = countsForVelocity;

/** Why a sprint has no points to score. */
const noPoints = (s: Pick<Sprint, "status" | "pointsCompleted">) =>
  s.status === "completed" && s.pointsCompleted === 0
    ? "Nothing was planned or done in this sprint."
    : "Close the sprint with its completed points.";

function predictabilityScore(sprint: Sprint) {
  if (!isFinishedSprint(sprint)) {
    return { missing: "points" as const, basis: noPoints(sprint) };
  }
  const sd = sayDoRatio(sprint.pointsPlanned, sprint.pointsCompleted);
  if (!sd) {
    return {
      missing: "commitment" as const,
      basis: "No points were committed, so there's no say/do.",
    };
  }
  return {
    value: shareToScore(sd.score),
    from: "Velocity",
    basis: `${fmt(sprint.pointsCompleted as number)} of ${points(sprint.pointsPlanned)} committed (${sd.pct}%, ${SAY_DO_GRADE_LABEL[sd.grade].toLowerCase()})`,
  };
}

/** Counts every finished sprint's working days, so it is read once for all the sprints scored. */
export function teamPace(
  sprints: readonly Sprint[],
  cadence: CeremonyCadence = DEFAULT_CADENCE
): TeamPace {
  const finished = sprintsByEndDate(sprints.filter(isFinishedSprint));
  // A one-week sprint can't be held to the points of a two-week one.
  const { values, perDay } = comparablePoints(finished, sprints, cadence);
  const days = perDay ? comparableDays({ past: finished, sprints }, cadence).past : [];
  return { finished, values, perDay, days: days.map((d) => d?.full ?? 0) };
}

function velocityScore({ sprint, sprints, cadence, pace: team }: CompareInput) {
  if (!isFinishedSprint(sprint)) {
    return { missing: "points" as const, basis: noPoints(sprint) };
  }
  const { finished, values, perDay, days } =
    team ?? teamPace([...sprints.filter((s) => s.id !== sprint.id), sprint], cadence);
  const count = finished.length;
  if (count < MIN_SAMPLE.average) {
    const more = MIN_SAMPLE.average - count;
    return {
      missing: "history" as const,
      basis: `Compared with the team's best sprint once there are ${MIN_SAMPLE.average} finished sprints (${more} more to go).`,
    };
  }
  const best = Math.max(...values);
  if (!(best > 0)) {
    return {
      missing: "points" as const,
      basis: "No finished sprint has completed points above 0 yet.",
    };
  }
  const at = finished.indexOf(sprint);
  const own = values[at];
  const done = points(sprint.pointsCompleted as number);
  const score = { value: shareToScore(own / best), from: "Velocity" };
  if (!perDay) {
    return {
      ...score,
      basis:
        own >= best
          ? `${done}: the team's best of ${count} finished sprints`
          : `${done} against the team's best of ${points(best)} (${count} finished sprints)`,
    };
  }
  const pace = `${done} in ${days[at]} working ${days[at] === 1 ? "day" : "days"}, ${own} a day`;
  return {
    ...score,
    basis:
      own >= best
        ? `${pace}: the team's best of ${count} finished sprints`
        : `${pace}; the team's best is ${best} a day (${count} finished sprints)`,
    perDay: own,
  };
}

function goalScore(sprint: Sprint, goals: readonly SprintGoal[] | undefined) {
  const doc = goals?.find((g) => g.id === goalDocId(sprint.id));
  const outcome = doc?.outcome;
  // The Sprint Goal document's wording, else the goal typed on the sprint
  // itself (Velocity's goal field, the cockpit's header).
  const goal = doc?.goal?.trim() || sprint.goal?.trim() || "";
  if (!outcome || !(outcome.met in GOAL_OUTCOME_SCORE)) {
    return {
      missing: "goal" as const,
      basis: goal
        ? "No answer to “Did we meet the goal?” yet."
        : "No sprint goal recorded for this sprint.",
    };
  }
  return {
    value: GOAL_OUTCOME_SCORE[outcome.met],
    from: "Sprint Goal",
    basis: `Goal ${GOAL_OUTCOME_LABEL[outcome.met].toLowerCase()}${goal ? `: “${goal}”` : ""}`,
  };
}

function scopeScore(
  sprint: Sprint,
  stories: readonly Story[],
  series: readonly SprintSeries[] | undefined
) {
  // Like Velocity and Predictability, only once the sprint is closed: a
  // planned sprint's stories joined before its first day, which reads as
  // no churn at all, and a running sprint's scope can still change.
  if (!isFinishedSprint(sprint)) {
    return { missing: "points" as const, basis: noPoints(sprint) };
  }
  if (!(sprint.pointsPlanned > 0)) {
    return {
      missing: "commitment" as const,
      basis: "No points were committed to measure the change against.",
    };
  }
  const scope = sprintScope(sprint, stories, seriesFor(series, sprint.id));
  if (scope.source === "none" || scope.churnPct === null) {
    return {
      missing: "scope" as const,
      basis: "No record of scope changing: the stories' moves or Burnup's scope log would show it.",
    };
  }
  const churn = scope.churnPct / 100;
  return {
    value: shareToScore(1 - churn),
    from: scope.source === "history" ? "Sprint board" : "Burnup",
    basis: `+${fmt(scope.added)} / −${fmt(scope.removed)} points against ${points(sprint.pointsPlanned)} committed (${scope.churnPct}% churn), ${SCOPE_SOURCE_LABEL[scope.source]}`,
  };
}

/** "3.4/5 from 9 check-ins by 4 people" (plus the anonymous answers when there are some). */
function moodBasis(average: number, checkIns: number, people: number, anonymous: number): string {
  const named = checkIns - anonymous;
  const who =
    anonymous === 0
      ? ` by ${people} ${people === 1 ? "person" : "people"}`
      : named === 0
        ? ", all anonymous"
        : ` (${anonymous} anonymous, ${named} by ${people} ${people === 1 ? "person" : "people"})`;
  return `${fmt(average)}/5 from ${checkIns} check-ins${who}`;
}

function happinessScore(
  sprint: Sprint,
  moodEntries: readonly MoodEntry[] | undefined,
  moodPulses: readonly MoodPulse[] | undefined
) {
  if (hasSyntheticDates(sprint)) {
    return {
      missing: "dates" as const,
      basis: "The sprint has no real dates to match check-ins to.",
    };
  }
  const mood = moodDuring(
    moodEntries,
    sprint.startDate.slice(0, 10),
    sprint.endDate.slice(0, 10),
    moodPulses
  );
  if (mood.average === null) {
    return {
      missing: "mood" as const,
      basis:
        mood.checkIns === 0
          ? "No Mood Tracker check-ins during the sprint."
          : `Only ${mood.checkIns} Mood Tracker check-in${mood.checkIns === 1 ? "" : "s"} during the sprint (needs ${MIN_SAMPLE.average}).`,
    };
  }
  return {
    value: moodToScore(mood.average),
    from: "Mood Tracker",
    basis: moodBasis(mood.average, mood.checkIns, mood.people, mood.anonymous ?? 0),
  };
}

/** "12 Oct" for a YYYY-MM-DD date. */
function shortDate(iso: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return "";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

function qualityScore(
  sprint: Sprint,
  sprints: readonly Sprint[],
  healthChecks: readonly HealthCheck[] | undefined
) {
  const doc = healthChecks?.find((d) => d.id === HEALTH_CHECK_ID) ?? healthChecks?.[0];
  const entry = healthCheckFor(doc, sprint, sprints);
  const share = entry ? healthShare(entry.scores, QUALITY_DIMENSIONS) : null;
  if (!entry || share === null) {
    return { missing: "health" as const, basis: "No Squad Health Check saved for this sprint." };
  }
  const lights = QUALITY_DIMENSIONS.flatMap((d) =>
    entry.scores?.[d]?.light ? [`${d} ${entry.scores[d].light}`] : []
  ).join(", ");
  const when = [entry.sprintName?.trim(), shortDate(entry.date)].filter(Boolean).join(", ");
  return {
    value: shareToScore(share),
    from: "Squad Health Check",
    basis: `${when ? `${when}: ` : ""}${lights}`,
  };
}

/** The six scores for one sprint (see the file comment for each). */
export function sprintScores(input: CompareInput): SprintScores {
  const { sprint, sprints, stories, series, goals, moodEntries, moodPulses, healthChecks } = input;
  const ratings = seriesFor(series, sprint.id).ratings;
  const typed = (dim: SprintRatingDimension) => typedRating(ratings, dim);
  return {
    Velocity: computedOr(velocityScore(input), typed("Velocity")),
    Quality: prefilledOr(qualityScore(sprint, sprints, healthChecks), typed("Quality")),
    "Scope Stability": computedOr(scopeScore(sprint, stories, series), typed("Scope Stability")),
    "Team Happiness": prefilledOr(
      happinessScore(sprint, moodEntries, moodPulses),
      typed("Team Happiness")
    ),
    "Goal Achievement": computedOr(goalScore(sprint, goals), typed("Goal Achievement")),
    Predictability: computedOr(predictabilityScore(sprint), typed("Predictability")),
  };
}

/** Mean of the scored dimensions to one decimal; null when none is scored. */
export function averageScore(scores: SprintScores): number | null {
  const values = SPRINT_RATING_DIMENSIONS.map((d) => scores[d]?.value).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (values.length === 0) return null;
  return round1(values.reduce((a, b) => a + b, 0) / values.length);
}

/** How many of the six have a score. */
export function scoredCount(scores: SprintScores): number {
  return SPRINT_RATING_DIMENSIONS.filter((d) => scores[d]?.value !== null).length;
}

/** "From Velocity", "Rated by the team", "Typed earlier" or "Not scored": the chip on a score. */
export function sourceLabel(score: DimensionScore): string {
  switch (score.source) {
    case "computed":
    case "prefilled":
      return `From ${score.from}`;
    case "typed":
      return score.editable ? "Rated by the team" : "Typed earlier";
    case "none":
      return "Not scored";
  }
}
