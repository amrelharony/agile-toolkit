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
import { comparableDays, usualSprintDays, type CeremonyCadence } from "@/lib/sprints/cadence";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import { velocity, type Velocity } from "@/lib/sprints/metrics";
import { pointsAtLength, startAfter } from "@/lib/sprints/next-sprint";
import { hasSyntheticDates, todayIso } from "@/lib/sprints/series";
import type { Validation } from "@/lib/utils/form";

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
  return (input ?? "")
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
  const days = usualSprintDays(cadence);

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

  const { points, at } = pointsAtLength(ran.slice(n - count), days);
  return {
    points,
    sprintIds: all.sprintIds.slice(n - count),
    onFile: n,
    at,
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
 * length (`replayed.at`), so does this: a team that moved to one-week sprints
 * read "15 points per sprint" beside a date that runs on 30.
 */
export function headlineVelocity(
  source: VelocitySource,
  sprints: readonly Sprint[],
  typed: readonly number[],
  replayed?: Pick<ReplayedSprints, "points" | "at">
): Velocity {
  if (source !== "sprints") return velocity(typedSprints(typed));
  const last = velocity(sprints);
  if (!replayed?.at || last.count === 0) return last;
  const points = replayed.points.slice(-last.count);
  const total = points.reduce((a, b) => a + b, 0);
  return { ...last, points, average: Math.round((total / points.length) * 10) / 10 };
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
  /** The start the user typed, once it has passed: the date is the default one. */
  expired?: string;
}

/**
 * The start date to plan from: the one the user set, else the first day
 * after the running sprint, else today.
 *
 * A start set weeks ago isn't one any more. It gave dates counted from then
 * for the points left now: 80 points left, a start three weeks back, and a
 * commit date three weeks too early. It passes when it falls before the
 * running sprint began, or before today with none running. A sprint that
 * ended and was never closed isn't running: a start inside it has passed, and
 * the default is never in the past either.
 */
export function effectiveStartDate(
  configured: string | undefined,
  activeSprint: Sprint | undefined,
  today: string = todayIso(),
  calendar?: WorkingCalendar
): PlanStart {
  const running = activeSprint && !hasSyntheticDates(activeSprint) ? activeSprint : undefined;
  const typed = configured && /^\d{4}-\d{2}-\d{2}$/.test(configured) ? configured : undefined;
  const began =
    running && running.endDate.slice(0, 10) >= today ? running.startDate.slice(0, 10) : undefined;
  const since = began && began < today ? began : today;
  if (typed && typed >= since) return { date: typed, from: "user" };
  const next = running ? startAfter(running, calendar) : null;
  return {
    ...(next && next >= today
      ? { date: next, from: "sprint" as const }
      : { date: today, from: "today" as const }),
    ...(typed ? { expired: typed } : {}),
  };
}

/**
 * The running sprint, when the forecast starts once it is over (the default
 * start, or a later date): its open stories are its own work, so the
 * backlog scope leaves them out. Undefined when the forecast starts during
 * it, when its dates can't say when it ends, and once its last day has
 * passed: what is still open then is left to do.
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
