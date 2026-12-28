import { plural } from "@/lib/charts/chart-text";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { toChoice, toDay, toNumber } from "@/lib/prioritization/methods/fields";
import {
  COD_URGENCIES,
  COD_URGENCY_LABEL,
  type CodUrgency,
} from "@/lib/prioritization/methods/cost-of-delay";
import type { RankedRow } from "@/lib/prioritization/rank";

/** A lane on the page: an urgency profile, "no profile yet", or "not scored". */
export type LaneId = CodUrgency | "none" | "unscored";

/** What each lane is ordered by, in the lane heading (the AI prompt quotes it too). */
export const LANE_HEADING: Record<LaneId, string> = {
  expedite: `${COD_URGENCY_LABEL.expedite}: do now`,
  fixed_date: `${COD_URGENCY_LABEL.fixed_date}: by the day it must land`,
  standard: `${COD_URGENCY_LABEL.standard}: by CD3`,
  none: "No urgency profile yet: by CD3",
  intangible: `${COD_URGENCY_LABEL.intangible}: by CD3`,
  unscored: "Not scored: add a duration",
};

/** What a row's # is, for the export and the AI prompt: the lanes alone don't give the order. */
export const QUEUE_ORDER_TEXT =
  "# is the order to work in, one at a time: expedite first, then standard and intangible work by CD3, with each fixed date placed where it still lands in time. A date that can't be made any more goes by CD3 too.";

/** The lanes in the registry's order (expedite, fixed date, standard, no profile, intangible), unscored last. */
export const LANE_ORDER: readonly LaneId[] = [
  "expedite",
  "fixed_date",
  "standard",
  "none",
  "intangible",
  "unscored",
];

/** A row's lane: unscored rows (no duration) wait in their own lane, whatever their profile. */
export function laneOf(r: RankedRow): LaneId {
  if (r.result.score === null) return "unscored";
  return toChoice(COD_URGENCIES, r.result.bucket) ?? "none";
}

/**
 * The rows by lane, each lane in the order it came in (the registry's:
 * fixed dates by the day they must land, the rest by CD3). Each row's number
 * is its place in the whole queue, where a date that is still far off comes
 * after the standard work that fits in before it. Empty lanes are left out,
 * except the four profiles, which always show so the structure reads.
 */
export function codGroups(rows: readonly RankedRow[]) {
  return LANE_ORDER.map((id) => ({
    id,
    label: LANE_HEADING[id],
    rows: rows.filter((r) => laneOf(r) === id),
  })).filter((g) => g.rows.length > 0 || (COD_URGENCIES as readonly string[]).includes(g.id));
}

/** "3 Nov", with the year when it isn't this year's ("3 Jan 2027"). */
export function dayText(iso: string, today: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** A fixed-date row's schedule: the day it must land by, its latest start, and whether that start has passed. */
export interface FixedDateStart {
  fixedDate: string;
  latestStart: string;
  /** That start has passed, so the date can't be made: it's ordered by CD3. */
  late: boolean;
  /** Days until the latest start (negative: past it). */
  daysLeft: number;
  /** The last day it can start for this date and the ones after it, one at a time. */
  startBy: string;
  /** Other work fits in before it. */
  waits: boolean;
  /** The day it's done, working the queue one item at a time from today. */
  doneOn: string | null;
  /** How many days after its date that is; 0 in time. */
  daysLate: number;
  /** The date itself has passed: it's ordered by CD3. */
  missed: boolean;
}

export function fixedDateStart(r: RankedRow, today: string): FixedDateStart | null {
  if (laneOf(r) !== "fixed_date") return null;
  const fixedDate = toDay(r.values.fixedDate);
  const latestStart =
    typeof r.result.extra?.latestStart === "string" ? r.result.extra.latestStart : null;
  if (!fixedDate || !latestStart) return null;
  const daysLeft = (isoDayNumber(latestStart) ?? 0) - (isoDayNumber(today) ?? 0);
  const { startBy, waits, doneOn, daysLate } = r.result.extra ?? {};
  return {
    fixedDate,
    latestStart,
    late: daysLeft < 0,
    daysLeft,
    startBy: typeof startBy === "string" ? startBy : latestStart,
    waits: waits === true,
    doneOn: typeof doneOn === "string" ? doneOn : null,
    daysLate: typeof daysLate === "number" ? daysLate : 0,
    missed: fixedDate < today,
  };
}

/**
 * "Start by 3 Nov to land by 1 Dec", "Later: start by 6 Dec 2027 to land by
 * 20 Dec 2027" while other work fits in before it, "Late: it had to start by
 * 3 Nov to land by 1 Dec, so it goes by CD3", or "Missed its date, 1 Jun: it
 * goes by CD3". One the queue can't get to in time says when it would land.
 */
export function startText(s: FixedDateStart, today: string): string {
  const land = dayText(s.fixedDate, today);
  if (s.missed) return `Missed its date, ${land}: it goes by CD3`;
  if (s.late) {
    return `Late: it had to start by ${dayText(s.latestStart, today)} to land by ${land}, so it goes by CD3`;
  }
  const start = `${s.waits ? "Later: start" : "Start"} by ${dayText(s.startBy, today)} to land by ${land}`;
  if (s.daysLate > 0 && s.doneOn) {
    return `${start}. One at a time it would land on ${dayText(s.doneOn, today)}, ${plural(s.daysLate, "day")} late`;
  }
  return s.startBy < s.latestStart ? `${start} and leave time for the next date` : start;
}

/**
 * What waiting costs per week across the scored initiatives: the sum of
 * their cost of delay per week (one week of every one of them waiting).
 */
export function waitingPerWeek(rows: readonly RankedRow[]): { perWeek: number; count: number } {
  let perWeek = 0;
  let count = 0;
  for (const r of rows) {
    if (r.result.score === null) continue;
    const n = toNumber(r.values.perWeekUsd);
    if (n === undefined) continue;
    perWeek += Math.max(0, n);
    count += 1;
  }
  return { perWeek, count };
}
