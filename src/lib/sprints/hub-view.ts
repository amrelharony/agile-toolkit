/**
 * One sprint's wording as plain text: the day line (the Sprint Metrics hub,
 * the Sprint Cockpit and the sprint board), the tiles (the cockpit) and the
 * data-quality nudges (the hub). Each sprint tool card's status line is
 * kept here too: the cards still take one, but no page passes it today (the
 * hub stopped when it became the trend view). Pure, so the pages and their
 * Markdown exports say the same thing and tests can check the wording
 * without rendering.
 */

import type { Sprint, SprintSeries } from "@/lib/stores/workspace-types";
// Not from workspace-store: loading the store starts the sync registry.
import { selectCompletedSprints } from "@/lib/stores/sprint-selectors";
import { MIN_SAMPLE, needMore } from "@/lib/analytics/min-sample";
import { DEFAULT_CADENCE, type CeremonyCadence } from "@/lib/sprints/cadence";
import {
  DEFAULT_VELOCITY_WINDOW,
  gapLabel,
  endedWords,
  noProjectionWords,
  velocity,
  noVelocityReason,
  type SprintStatus,
  type Velocity,
} from "@/lib/sprints/metrics";
import { nextSprint } from "@/lib/sprints/next-sprint";
import {
  completedAt,
  dayForDate,
  hasSyntheticDates,
  lastLoggedDay,
  sprintLengthDays,
} from "@/lib/sprints/series";

/** How many finished sprints the averages use. */
export const AVERAGE_WINDOW = DEFAULT_VELOCITY_WINDOW;

export const STATUS_LABEL: Record<Sprint["status"], string> = {
  planned: "Planned",
  active: "Active",
  completed: "Done",
  cancelled: "Cancelled",
};

/** A number for display: whole numbers as is, others to one decimal. */
export function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
}

/** "1 point", "3 points", "2.5 points" */
export function points(n: number): string {
  return `${fmt(n)} ${Math.abs(n) === 1 ? "point" : "points"}`;
}

function days(n: number): string {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/** Completed sprints with points, oldest first by start date. */
export function completedSprints(sprints: readonly Sprint[]): Sprint[] {
  return selectCompletedSprints({ sprints });
}

export interface AverageVelocity extends Pick<Velocity, "unpointed"> {
  average: number | null;
  /** How many sprints went into it. */
  count: number;
  /** Their ids, oldest first: the sprints the capacity forecast measures against. */
  sprintIds: string[];
  /** It is what those sprints finish in the length of the one it stands beside (`velocityFor`). */
  atLength?: boolean;
}

/**
 * Mean completed points of the latest finished sprints (latest by end date,
 * the shared `velocity`), leaving out `excludeId`.
 */
export function averageVelocity(completed: readonly Sprint[], excludeId?: string): AverageVelocity {
  const pool = excludeId ? completed.filter((s) => s.id !== excludeId) : completed;
  const { average, count, sprintIds, unpointed } = velocity(pool, { window: AVERAGE_WINDOW });
  return { average, count, sprintIds, ...(unpointed ? { unpointed } : {}) };
}

/**
 * What `sprint`'s plan is held against: the velocity of the other sprints, at
 * this one's own length, as Sprint Planning suggests and checks it. Against
 * the plain average, a three-week sprint planned at the 45 points Planning
 * suggests read as 15 too many.
 */
export function velocityFor(
  sprint: Sprint,
  sprints: readonly Sprint[],
  cadence: CeremonyCadence = DEFAULT_CADENCE
): AverageVelocity {
  const others = sprints.filter((s) => s.id !== sprint.id);
  const recent = averageVelocity(others);
  const n = nextSprint(others, { next: sprint, cadence });
  if (!n) return recent;
  return {
    average: n.points,
    count: n.count,
    sprintIds: recent.sprintIds,
    ...(n.byLength ? { atLength: true } : {}),
  };
}

/** "Day 3 of 10", "Starts in 2 days", "Ended 4 days ago", or "No dates set". */
export function sprintDayLine(sprint: Sprint, today: string): string {
  if (hasSyntheticDates(sprint)) return "No dates set";
  const day = dayForDate(sprint, today);
  if (day === null) return "No dates set";
  const length = sprintLengthDays(sprint);
  if (day < 0) return `Starts in ${days(-day)}`;
  if (day > length) return `Ended ${days(day - length)} ago`;
  return `Day ${day} of ${length}`;
}

/** "5 Oct – 15 Oct 2026", or null when the dates can't be placed. */
export function sprintDates(sprint: Pick<Sprint, "startDate" | "endDate">): string | null {
  if (hasSyntheticDates(sprint)) return null;
  const parse = (iso: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const start = parse(sprint.startDate);
  const end = parse(sprint.endDate);
  if (!start || !end) return null;
  const sameYear = start.getFullYear() === end.getFullYear();
  const a = start.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const b = end.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${a} – ${b}`;
}

export type TileId =
  | "committed"
  | "scope"
  | "done"
  | "remaining"
  | "gap"
  | "finish"
  | "average"
  | "rating"
  /** The cockpit's open-impediments tile. */
  | "blockers"
  /** The cockpit's interrupt-buffer tile (lib/sprints/interrupts). */
  | "interrupts";

export interface Tile {
  id: TileId;
  label: string;
  value: string;
  /** Shown smaller after the value ("points", "/ 10"). */
  unit?: string;
  hint?: string;
  tone: "default" | "success" | "warning";
  /** No data yet: the value is a message, shown muted. */
  empty?: boolean;
  /** Where the whole tile links to (the tool that holds its numbers). */
  href?: string;
  /** The link's name for screen readers, e.g. "Open the Interrupt Buffer". */
  linkLabel?: string;
}

const NOT_LOGGED = "Not logged yet";
/** As Velocity and Sprint Metrics call a sprint nobody committed points to. */
const NO_COMMITMENT = "No commitment";

export interface RatingOption {
  /**
   * The sprint's average score as Sprint Comparison computes it
   * (`averageScore(sprintScores(...))` from lib/sprints/compare), so the
   * tile shows the same number as that page. Null: not scored. Left out,
   * the ratings typed into the sprint's series are averaged, as before.
   */
  rating?: number | null;
}

/** The rating to show: the computed one when given, else the typed ratings' average. */
function ratingOf(status: SprintStatus, opts: RatingOption): number | null {
  return opts.rating !== undefined ? opts.rating : status.averageRating;
}

/**
 * The hub's tiles for one sprint. `average` is the recent velocity of the
 * other finished sprints, for "committed vs average". A sprint without a
 * commitment (brought in from a tracker, or not planned here) didn't promise
 * 0 points: nothing is measured against one.
 */
export function hubTiles(
  sprint: Sprint,
  status: SprintStatus,
  average: Omit<AverageVelocity, "sprintIds">,
  opts: RatingOption = {}
): Tile[] {
  const logged = status.lastDay !== null;
  const committed = status.committed > 0;
  // Without a commitment the scope is what the log recorded, or started with (scopeAt).
  const scoped = committed || status.scopeNow > 0;
  const tiles: Tile[] = [
    committed
      ? {
          id: "committed",
          label: "Committed",
          value: fmt(status.committed),
          unit: "points",
          tone: "default",
        }
      : {
          id: "committed",
          label: "Committed",
          value: NO_COMMITMENT,
          tone: "default",
          empty: true,
        },
    !scoped
      ? { id: "scope", label: "Scope now", value: NOT_LOGGED, tone: "default", empty: true }
      : {
          id: "scope",
          label: "Scope now",
          value: fmt(status.scopeNow),
          unit: "points",
          hint: !committed
            ? undefined
            : status.scopeChange > 0
              ? `+${fmt(status.scopeChange)} since the plan`
              : status.scopeChange < 0
                ? `−${fmt(-status.scopeChange)} since the plan`
                : "No change since the plan",
          tone: committed && status.scopeChange > 0 ? "warning" : "default",
        },
  ];

  if (logged && scoped && status.done !== null) {
    tiles.push({
      id: "done",
      label: "Done",
      value: fmt(status.done),
      unit: "points",
      hint: status.percentDone !== null ? `${status.percentDone}% of the scope` : undefined,
      tone: "default",
    });
  } else if (sprint.status === "completed" && typeof sprint.pointsCompleted === "number") {
    tiles.push({
      id: "done",
      label: "Done",
      value: fmt(sprint.pointsCompleted),
      unit: "points",
      hint: "When the sprint closed",
      tone: "default",
    });
  } else {
    tiles.push({ id: "done", label: "Done", value: NOT_LOGGED, tone: "default", empty: true });
  }

  if (logged && status.remaining !== null) {
    tiles.push({
      id: "remaining",
      label: "Remaining",
      value: fmt(status.remaining),
      unit: "points",
      hint: `On day ${status.lastDay}`,
      tone: "default",
    });
  } else {
    tiles.push({
      id: "remaining",
      label: "Remaining",
      value: NOT_LOGGED,
      tone: "default",
      empty: true,
    });
  }

  if (!committed) {
    // The ideal line runs from the commitment to 0: without one there is none.
    tiles.push({
      id: "gap",
      label: "Pace vs ideal",
      value: NO_COMMITMENT,
      tone: "default",
      empty: true,
    });
  } else if (logged && status.gap !== null && status.idealRemaining !== null) {
    const gap = status.gap;
    tiles.push({
      id: "gap",
      label: "Pace vs ideal",
      value: gapLabel(gap),
      hint: `Ideal: ${fmt(status.idealRemaining)} left on day ${status.lastDay}`,
      tone: gap > 0 ? "warning" : "success",
    });
  } else {
    tiles.push({
      id: "gap",
      label: "Pace vs ideal",
      value: NOT_LOGGED,
      tone: "default",
      empty: true,
    });
  }

  if (!logged) {
    tiles.push({
      id: "finish",
      label: "Projected finish",
      value: NOT_LOGGED,
      tone: "default",
      empty: true,
    });
  } else if (status.remaining === 0 && status.scopeNow === 0) {
    // Nothing planned yet reads 0 left as well, and isn't finished work.
    tiles.push({
      id: "finish",
      label: "Projected finish",
      value: "No points yet",
      hint: "Nothing is planned to finish",
      tone: "default",
      empty: true,
    });
  } else if (status.remaining === 0) {
    tiles.push({
      id: "finish",
      label: "Projected finish",
      value: "Finished",
      hint: `All done by day ${status.lastDay}`,
      tone: "success",
    });
  } else if (status.projectedFinishDay === null) {
    const why = status.loggedDays >= 2 ? status.noProjection : null;
    const over = sprint.status === "completed" || sprint.status === "cancelled";
    const words = over
      ? { ...endedWords(status.remaining ?? 0), warn: false }
      : why && noProjectionWords(why);
    tiles.push({
      id: "finish",
      label: "Projected finish",
      value: words?.value ?? "No trend yet",
      hint:
        words?.hint ??
        (status.loggedDays < 2
          ? "Log another day to see a trend"
          : "The points left aren't going down"),
      tone: words?.warn ? "warning" : "default",
      empty: !over && !words?.warn,
    });
  } else {
    tiles.push({
      id: "finish",
      label: "Projected finish",
      value: `Day ${Math.ceil(status.projectedFinishDay)}`,
      hint: `Trend of points left · last day is day ${status.lengthDays}`,
      tone: status.willFinishOnTime ? "success" : "warning",
    });
  }

  if (average.average === null) {
    tiles.push({
      id: "average",
      label: "Plan vs average",
      value: average.unpointed ? "No velocity" : "No history yet",
      hint: average.unpointed ? noVelocityReason(average) : "Close a sprint to compare",
      tone: "default",
      empty: true,
    });
  } else if (!committed) {
    const n = average.count === 1 ? "sprint" : `${average.count} sprints`;
    tiles.push({
      id: "average",
      label: "Recent average",
      value: fmt(average.average),
      unit: "points",
      hint: `The last ${n}${average.atLength ? " at this length" : ""}`,
      tone: "default",
    });
  } else {
    const diff = Math.round((status.committed - average.average) * 10) / 10;
    const basis = average.atLength
      ? `the last ${average.count === 1 ? "sprint" : `${average.count} sprints`} at this length`
      : average.count === 1
        ? "the last sprint"
        : `the last ${average.count} sprints' average`;
    tiles.push({
      id: "average",
      label: "Plan vs average",
      value: `${fmt(status.committed)} vs ${fmt(average.average)}`,
      hint:
        diff > 0
          ? `${fmt(diff)} over ${basis}`
          : diff < 0
            ? `${fmt(-diff)} under ${basis}`
            : `Same as ${basis}`,
      // More than 10% over what the team has been finishing.
      tone: status.committed > average.average * 1.1 ? "warning" : "default",
    });
  }

  const rating = ratingOf(status, opts);
  if (rating !== null) {
    tiles.push({
      id: "rating",
      label: "Average rating",
      value: fmt(rating),
      unit: "/ 10",
      hint: "From Sprint Comparison",
      tone: "default",
    });
  }
  return tiles;
}

export type SprintToolId =
  | "burndown"
  | "burnup"
  | "velocity"
  | "sprint-compare"
  | "release-planner";

/**
 * The Release Planner card's line. The planner samples every finished
 * sprint with its completed points (its `sprintSample`: the shared
 * `velocity` with no window), not the latest three the averages use, and
 * forecasts from MIN_SAMPLE.forecast of them; below that it asks for more.
 * When every sampled sprint delivered 0 it shows no forecast at all
 * ("no-progress"), so the line doesn't say ready then. Blocks that hang on
 * the release's scope (none set, beyond the cap) can't be known here.
 */
function releasePlannerLine(sprints: readonly Sprint[]): string {
  const sample = velocity(sprints, { window: Number.POSITIVE_INFINITY });
  const sampled = sample.count;
  const more = needMore(sampled, "forecast");
  if (more === 0)
    return sample.points.every((p) => p === 0)
      ? `All ${sampled} completed sprints delivered 0 points: nothing to forecast from yet`
      : `Ready to forecast from ${sampled} completed sprints`;
  if (sampled === 0) return `Close ${MIN_SAMPLE.forecast} sprints with their points to forecast`;
  return more === 1
    ? "Close 1 more sprint with its points to forecast"
    : `Close ${more} more sprints with their points to forecast`;
}

/**
 * One status line per sprint tool card. `sprints` are the team's sprints
 * (all of them, or only the completed ones): the Release Planner's line
 * counts what that page samples. The Sprint Metrics hub stopped showing
 * these lines when it became the trend view; the cards still take them.
 */
export function toolStatusLines(
  status: SprintStatus,
  teamAverage: Omit<AverageVelocity, "sprintIds">,
  sprints: readonly Sprint[],
  opts: RatingOption = {}
): Record<SprintToolId, string> {
  const logged = status.lastDay !== null && status.done !== null;
  const rating = ratingOf(status, opts);
  return {
    burndown:
      status.loggedDays === 0
        ? NOT_LOGGED
        : `${status.loggedDays} of ${status.lengthDays + 1} days logged`,
    burnup: !logged
      ? NOT_LOGGED
      : `${fmt(status.done as number)} of ${points(status.scopeNow)} done`,
    velocity:
      teamAverage.average === null
        ? noVelocityReason(teamAverage)
        : `Average ${points(teamAverage.average)} over ${
            teamAverage.count === 1 ? "1 sprint" : `${teamAverage.count} sprints`
          }`,
    "sprint-compare": rating === null ? "Not rated yet" : `Rated ${fmt(rating)}`,
    "release-planner": releasePlannerLine(sprints),
  };
}

/** Completed points to suggest when closing: the daily log's last reading, else what's stored. */
export function suggestedCompletedPoints(
  sprint: Sprint,
  series: SprintSeries | undefined
): { points: number | null; fromDay: number | null } {
  const last = lastLoggedDay(series);
  const logged = last === null ? null : completedAt(sprint, series, last);
  if (logged !== null) return { points: logged, fromDay: last };
  return {
    points: typeof sprint.pointsCompleted === "number" ? sprint.pointsCompleted : null,
    fromDay: null,
  };
}

export type NudgeKind = "no-points" | "synthetic-dates" | "migrated";

/** Where a migrated sprint's data came from, in words: "Burndown and Velocity". */
export function migratedSourceNames(migratedFrom: readonly string[] | undefined): string {
  const names: string[] = [];
  const add = (n: string) => {
    if (!names.includes(n)) names.push(n);
  };
  for (const raw of migratedFrom ?? []) {
    const key = raw.toLowerCase();
    if (key.includes("burndown")) add("Burndown");
    else if (key.includes("burnup")) add("Burnup");
    else if (key.includes("velocity")) add("Velocity");
    else if (key.includes("compare")) add("Sprint Comparison");
  }
  if (names.length === 0) return "older tool data";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Data problems on one sprint, in the order the hub lists them. A migrated
 * sprint the user has already checked (`checked`) isn't flagged again.
 */
export function sprintNudges(
  sprint: Sprint,
  series: SprintSeries | undefined,
  checked: ReadonlySet<string> = new Set()
): NudgeKind[] {
  const out: NudgeKind[] = [];
  if (sprint.status === "completed" && typeof sprint.pointsCompleted !== "number") {
    out.push("no-points");
  }
  if (hasSyntheticDates(sprint)) out.push("synthetic-dates");
  if ((series?.migratedFrom?.length ?? 0) > 0 && !checked.has(sprint.id)) out.push("migrated");
  return out;
}
