/**
 * Where the Release Planner's velocities come from, and its start date.
 *
 * "sprints": the completed points of the shared sprints that are done,
 * oldest first by end date. A sprint that finished with 0 points counts: it
 * is what the team delivered, and leaving it out made every forecast
 * optimistic. "manual": the numbers typed in the box, which stays as an
 * override. Until the user picks one, the planner reads typed numbers when
 * there are some and the sprints otherwise.
 *
 * The headline velocity is the shared definition (`velocity` in
 * lib/sprints/metrics: the latest three sprints), so it matches Velocity,
 * the Sprint Cockpit and the dashboard. The Monte Carlo draws from more of
 * them, since a forecast needs the spread, not one average: the last 10
 * sprints unless the page says otherwise. It used to be every sprint ever
 * closed, so a team at 30 points a sprint for its last six, after twelve at
 * about 10, was told 21 sprints for 300 points; its last ten say 16.
 */

import type { Sprint } from "@/lib/stores/workspace-types";
import { lastChange, type Changepoint } from "@/lib/analytics/changepoint";
import { enoughData } from "@/lib/analytics/min-sample";
import { DEFAULT_CADENCE, comparableDays, type CeremonyCadence } from "@/lib/sprints/cadence";
import { velocity, type Velocity } from "@/lib/sprints/metrics";
import { roundedVelocity } from "@/lib/sprints/plan";
import {
  comingSprint,
  pointsAtLength,
  startAfter,
  teamSprintDays,
} from "@/lib/sprints/next-sprint";
import { hasSyntheticDates, todayIso } from "@/lib/sprints/series";
import { selectActiveSprint } from "@/lib/stores/sprint-selectors";
import type { Validation } from "@/lib/utils/form";
import { latinCommas } from "@/lib/utils/typed-list";
import { latinDigits } from "@/lib/utils/typed-number";

export type VelocitySource = "manual" | "sprints";

/**
 * Version 0's starter numbers in the box. They read as real history, so a
 * box that still holds them counts as empty (see store.ts).
 */
export const LEGACY_STARTER_VELOCITIES = "18, 22, 19, 25, 21, 17, 23, 20";

const squash = (s: string) => s.replace(/\s+/g, "");

/** True while the box holds version 0's starter numbers or nothing at all. */
export function isStarterVelocityInput(input: string): boolean {
  const v = squash(input ?? "");
  return v === "" || v === squash(LEGACY_STARTER_VELOCITIES);
}

/** The pieces of a typed list: numbers separated by commas, semicolons, spaces or lines. */
function tokens(input: string): string[] {
  return latinDigits(latinCommas(input ?? ""))
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Points per sprint from a typed list, zeros included; anything else is left out. */
export function parseVelocities(input: string): number[] {
  return tokens(input)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);
}

/**
 * A typed list checked before it is saved: every piece must be a number of
 * points, 0 or more. An empty box is valid (nothing typed yet).
 */
export function validateVelocities(input: string): Validation<number[], "velocities"> {
  const bad = tokens(input).filter((t) => {
    const n = Number(t);
    return !Number.isFinite(n) || n < 0;
  });
  if (bad.length === 0) return { ok: true, values: parseVelocities(input) };
  const shown = bad
    .slice(0, 3)
    .map((t) => `“${t}”`)
    .join(", ");
  return {
    ok: false,
    errors: {
      velocities: `${shown} ${bad.length === 1 ? "isn't" : "aren't"} a number of points. Use numbers of 0 or more, such as 18, 22, 0.`,
    },
  };
}

/** Every completed sprint with completed points, oldest first by end date (zeros included). */
export function sprintSample(sprints: readonly Sprint[]): Velocity {
  return velocity(sprints, { window: Number.POSITIVE_INFINITY });
}

/** Completed points of finished sprints, oldest first by end date; a 0 is kept. */
export function sprintVelocities(sprints: readonly Sprint[]): number[] {
  return sprintSample(sprints).points;
}

/** How many finished sprints the page offers to replay, beside all of them. */
export const SPRINT_WINDOWS = [6, 10, 20] as const;
/** "change": the ones since the pace last changed, once a forecast can run on them. */
export type SprintWindow = (typeof SPRINT_WINDOWS)[number] | "all" | "change";
export const DEFAULT_SPRINT_WINDOW = 10;

/** The latest lasting change in the pace, in points a sprint of the plan's length. */
export interface PaceChange extends Pick<Changepoint, "direction" | "before" | "after"> {
  /** The first sprint at the new pace. */
  sprintId: string;
  /** Finished sprints since, that one included. */
  since: number;
}

/** The finished sprints a forecast replays, oldest first. */
export interface ReplayedSprints {
  /** Points as they are replayed: at the plan's sprint length when the sprints' own differ. */
  points: number[];
  sprintIds: string[];
  /** Finished sprints on file, the ones before the window too. */
  onFile: number;
  /** Set when lengths differ: the plan's working days, and the sprints' shortest and longest. */
  at: { days: number; shortest: number; longest: number } | null;
  /** With `at`: the working days each one ran, which is how often a run draws it. */
  weights?: number[];
  /** The pace changed among them, or they're the ones since it did; null otherwise. */
  change: PaceChange | null;
}

/** Enough sprints at the new pace to forecast from them alone. */
export const canReplaySince = (change: PaceChange | null): boolean =>
  change !== null && enoughData(change.since, "forecast");

/**
 * The latest `window` finished sprints. Sprints of other lengths than the
 * plan's (`cadence.sprintLengthDays`) are put on its length by their points
 * per working day, as Velocity does: 15 points in one week are 30 in two.
 * The plan's working days are the team's own (`teamSprintDays`): a team that
 * runs Monday to Thursday has 4 in a week, not the calendar's 5.
 */
export function replayedSprints(
  sprints: readonly Sprint[],
  window: SprintWindow,
  cadence: Pick<CeremonyCadence, "sprintLengthDays" | "workingDays" | "holidays">
): ReplayedSprints {
  const all = sprintSample(sprints);
  const n = all.points.length;
  const byId = new Map(sprints.map((s) => [s.id, s]));
  const { past } = comparableDays(
    { past: all.sprintIds.map((id) => byId.get(id)), sprints },
    cadence
  );
  const ran = all.points.map((points, i) => ({ points, days: past[i]?.full ?? null }));
  const days = teamSprintDays(sprints, cadence);

  // At one length first: a run of short sprints isn't a slower pace.
  const found = lastChange(pointsAtLength(ran, days).points);
  const change = found && {
    direction: found.direction,
    before: found.before,
    after: found.after,
    sprintId: all.sprintIds[found.index],
    since: n - found.index,
  };
  const since = window === "change" && canReplaySince(change) ? change?.since : undefined;
  const last = window === "change" ? DEFAULT_SPRINT_WINDOW : window;
  const count = since ?? (last === "all" ? n : Math.min(last, n));

  const { points, weights, at } = pointsAtLength(ran.slice(n - count), days);
  return {
    points,
    sprintIds: all.sprintIds.slice(n - count),
    onFile: n,
    at,
    ...(weights ? { weights } : {}),
    change: change && (since !== undefined || change.since < count) ? change : null,
  };
}

/** Typed numbers as stand-in sprints, so the shared definition reads them in typed order. */
function typedSprints(values: readonly number[]): Sprint[] {
  return values.map((pointsCompleted, i) => ({
    id: `typed-${i + 1}`,
    name: `Sprint ${i + 1}`,
    startDate: "",
    endDate: "",
    // A typed 0 is a sprint that finished nothing, not one without points.
    pointsPlanned: pointsCompleted === 0 ? 1 : 0,
    pointsCompleted,
    status: "completed",
  }));
}

/**
 * The headline velocity: the shared definition over the sprints, or the typed
 * list (oldest first). When the forecast counts its sprints at the plan's
 * length (`replayed.at`), so does this, by the points and the working days of
 * the last three together, as every other page's next sprint: 14 points in a
 * three-day sprint after 32 and 30 in ten days each are 33 a sprint. Averaged
 * one by one they were 36.2, beside a 33 on Velocity.
 */
export function headlineVelocity(
  source: VelocitySource,
  sprints: readonly Sprint[],
  typed: readonly number[],
  replayed?: Pick<ReplayedSprints, "points" | "at" | "weights">
): Velocity {
  if (source !== "sprints") return velocity(typedSprints(typed));
  const last = velocity(sprints);
  if (!replayed?.at || !replayed.weights || last.count === 0) return last;
  const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
  const perDay = sum(last.points) / sum(replayed.weights.slice(-last.count));
  return {
    ...last,
    points: replayed.points.slice(-last.count),
    average: roundedVelocity(perDay * replayed.at.days, last.points),
  };
}

/** The source in use: the user's choice, else typed numbers if there are any, else the sprints. */
export function resolveVelocitySource(config: {
  velocitySource?: VelocitySource;
  velocityInput: string;
}): VelocitySource {
  if (config.velocitySource === "manual" || config.velocitySource === "sprints") {
    return config.velocitySource;
  }
  return !isStarterVelocityInput(config.velocityInput) &&
    parseVelocities(config.velocityInput).length > 0
    ? "manual"
    : "sprints";
}

export interface PlanStart {
  date: string;
  from: "user" | "sprint" | "today";
  /** "sprint": the name of the one it starts with, once that is created. */
  with?: string;
  /** "sprint", with none created yet: the running one it comes after. */
  after?: { name: string; endDate: string };
  /** The start the user typed, once it has passed: the date is the default one. */
  expired?: string;
}

/**
 * The start date to plan from: the one the user set, else the first day of
 * the sprint that comes next (next-sprint's `comingSprint`, the one the rest
 * of the app forecasts), else today when that has gone by.
 *
 * A start that has gone by isn't one any more. What the team has done since
 * is off the backlog already, so the dates counted those days twice: with a
 * start on the first day of the running sprint a release was "very likely"
 * on its last day, and "very unlikely" the morning after. Only a number
 * typed for the scope (`typedScope`) stands as it was, so with one a start
 * inside the running sprint holds until that sprint is over.
 */
export function effectiveStartDate(
  configured: string | undefined,
  sprints: readonly Sprint[],
  {
    cadence = DEFAULT_CADENCE,
    today = todayIso(),
    typedScope = false,
  }: { cadence?: CeremonyCadence; today?: string; typedScope?: boolean } = {}
): PlanStart {
  const active = selectActiveSprint({ sprints });
  const running =
    active && !hasSyntheticDates(active) && active.endDate.slice(0, 10) >= today
      ? active
      : undefined;
  const typed = configured && /^\d{4}-\d{2}-\d{2}$/.test(configured) ? configured : undefined;
  const began = typedScope && running ? running.startDate.slice(0, 10) : today;
  if (typed && (typed >= today || typed >= began)) return { date: typed, from: "user" };
  const expired = typed ? { expired: typed } : {};
  const next = comingSprint(sprints, cadence, today);
  const date = next.startDate.slice(0, 10);
  // With no sprint to go by, the one that comes next would start today.
  if (date < today || (date === today && !next.sprint && !running)) {
    return { date: today, from: "today", ...expired };
  }
  return {
    date,
    from: "sprint",
    ...(next.sprint
      ? { with: next.sprint.name }
      : running
        ? { after: { name: running.name, endDate: running.endDate.slice(0, 10) } }
        : {}),
    ...expired,
  };
}

/**
 * The running sprint, when the forecast starts once it is over (the default
 * start, or a later date): its open stories are its own work, so the
 * backlog scope leaves them out. Undefined when the forecast starts during
 * it, when its dates can't say when it ends, or when its last day has passed
 * and nobody closed it: what is open in it then is work still left to do.
 */
export function sprintEndingBefore(
  activeSprint: Sprint | undefined,
  start: string,
  today: string = todayIso()
): Sprint | undefined {
  if (!activeSprint || hasSyntheticDates(activeSprint)) return undefined;
  const end = activeSprint.endDate.slice(0, 10);
  if (end < today) return undefined;
  const after = startAfter(activeSprint);
  // A sprint that ends on the weekday it began hands its last day to the next one.
  return start > end || (start === end && after === end) ? activeSprint : undefined;
}
