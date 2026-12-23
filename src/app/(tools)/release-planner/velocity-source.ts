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
export type SprintWindow = (typeof SPRINT_WINDOWS)[number] | "all";
export const DEFAULT_SPRINT_WINDOW: SprintWindow = 10;

/** The finished sprints a forecast replays, oldest first. */
export interface ReplayedSprints {
  /** Points as they are replayed: at the plan's sprint length when the sprints' own differ. */
  points: number[];
  sprintIds: string[];
  /** Finished sprints on file, the ones before the window too. */
  onFile: number;
  /** Set when lengths differ: the plan's working days, and the sprints' shortest and longest. */
  at: { days: number; shortest: number; longest: number } | null;
}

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
  const from = window === "all" ? 0 : Math.max(0, all.points.length - window);
  const sprintIds = all.sprintIds.slice(from);
  const byId = new Map(sprints.map((s) => [s.id, s]));
  const { past } = comparableDays({ past: sprintIds.map((id) => byId.get(id)), sprints }, cadence);
  const { points, at } = pointsAtLength(
    all.points.slice(from).map((p, i) => ({ points: p, days: past[i]?.full ?? null })),
    usualSprintDays(cadence)
  );
  return { points, sprintIds, onFile: all.points.length, at };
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

/** The headline velocity: the shared definition over the sprints, or the typed list (oldest first). */
export function headlineVelocity(
  source: VelocitySource,
  sprints: readonly Sprint[],
  typed: readonly number[]
): Velocity {
  return source === "sprints" ? velocity(sprints) : velocity(typedSprints(typed));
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
 * running sprint began, or before today with none running. The default is
 * never in the past either, for a sprint that ended and was never closed.
 */
export function effectiveStartDate(
  configured: string | undefined,
  activeSprint: Sprint | undefined,
  today: string = todayIso(),
  calendar?: WorkingCalendar
): PlanStart {
  const running = activeSprint && !hasSyntheticDates(activeSprint) ? activeSprint : undefined;
  const typed = configured && /^\d{4}-\d{2}-\d{2}$/.test(configured) ? configured : undefined;
  const began = running?.startDate.slice(0, 10);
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
