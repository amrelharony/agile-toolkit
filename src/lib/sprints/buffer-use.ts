/**
 * Reading an interrupt buffer over time: how big the next one should be,
 * from what earlier sprints needed, and whether this one is going faster
 * than the sprint.
 *
 * Size: the average alone is a trap. A buffer of the average is too small in
 * about half the sprints, and an overflow is not a small thing here, it
 * starts the Emergency Procedure. So the record says how often a buffer of
 * that size would have held, next to the size that holds in most of them.
 * Sizing from past unplanned work is Scrum Inc.'s advice (22 May 2026,
 * https://www.scruminc.com/interrupt-buffer/); a bigger buffer where the
 * commitment matters is Mike Cohn's.
 *
 * Pace: buffer used against sprint gone, with 20% either side as on track,
 * is Mike Cohn's too (updated 11 Jul 2024):
 * https://www.mountaingoatsoftware.com/blog/managing-sprint-interruptions-by-tracking-buffer-use
 *
 * Pure; server-safe. Example rows are the caller's to leave out.
 */

import {
  DEFAULT_CALENDAR,
  addWorkingDays,
  countWorkingDays,
  isoDayNumber,
  isoFromDayNumber,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";
import { bufferHistory, pointsText, type InterruptBufferStatus } from "@/lib/sprints/interrupts";
import { percentile } from "@/lib/sprints/metrics";
import type { InterruptItem, Sprint } from "@/lib/stores/workspace-types";

/** Finished sprints read, the latest: about a quarter of two-week sprints. */
export const RECORD_SPRINTS = 6;
/** The share of sprints a safer buffer should have been enough for. */
const SAFER_PCT = 80;
/** From this many sprints a "holds in 4 of 5" size says something. */
const SAFER_MIN = 4;

export interface BufferSize {
  points: number;
  /** How many of the sprints read needed no more than this. */
  held: number;
}

export interface BufferRecord {
  /** Finished sprints that kept a buffer or logged an interrupt, the latest RECORD_SPRINTS. */
  sprints: number;
  average: BufferSize;
  /** The size that would have held in about 4 of 5; null under SAFER_MIN sprints or when no bigger. */
  safer: BufferSize | null;
}

/**
 * What earlier sprints needed. A sprint that kept a buffer and logged nothing
 * counts as 0: leaving it out would make every buffer look too small. One
 * whose interrupts have no sizes is left out, as it isn't a 0.
 */
export function bufferRecord(
  sprints: readonly Sprint[],
  items: readonly InterruptItem[]
): BufferRecord | null {
  const used = bufferHistory(
    sprints.filter((s) => s.status === "completed"),
    items
  )
    // Interrupts logged without a size: what the sprint needed isn't known.
    .filter((r) => r.status.total === 0 || r.status.usedPoints > 0)
    .slice(0, RECORD_SPRINTS)
    .map((r) => r.status.usedPoints);
  if (used.length === 0 || used.every((u) => u === 0)) return null;
  const size = (points: number): BufferSize => ({
    points,
    held: used.filter((u) => u <= points).length,
  });
  const average = size(Math.round((used.reduce((a, b) => a + b, 0) / used.length) * 10) / 10);
  const most = used.length >= SAFER_MIN ? percentile(used, SAFER_PCT) : null;
  return {
    sprints: used.length,
    average,
    safer: most !== null && most > average.points ? size(most) : null,
  };
}

/** The record in a sentence or two. */
export function bufferRecordText(r: BufferRecord): string {
  const last = r.sprints === 1 ? "The last sprint" : `The last ${r.sprints} sprints`;
  const lead = `${last} needed ${pointsText(r.average.points)}${r.sprints === 1 ? "" : " on average"}.`;
  if (r.sprints === 1) return lead;
  const held = `That much would have been enough in ${r.average.held} of ${r.sprints}`;
  return r.safer
    ? `${lead} ${held}; ${pointsText(r.safer.points)} in ${r.safer.held} of ${r.sprints}.`
    : `${lead} ${held}.`;
}

/** Points of a share either side of the sprint's own pace that still count as on track. */
const ON_TRACK = 0.2;
/** One interrupt is an event, not a pace. */
const PACE_MIN_INTERRUPTS = 2;

export interface BufferPace {
  /** The working day today is in the sprint, from 1, and how many there are. */
  day: number;
  days: number;
  /** Shares of the sprint gone (today included) and of the buffer used, 0 to 1. */
  sprintShare: number;
  usedShare: number;
  fast: boolean;
  /** The day it runs out at this pace, when that is before the sprint's last day. */
  runsOutOn: string | null;
}

/**
 * This sprint's pace; null outside a running sprint, without a buffer in
 * points, once it is over, or before PACE_MIN_INTERRUPTS interrupts.
 */
export function bufferPace(
  sprint: Pick<Sprint, "startDate" | "endDate" | "status">,
  status: Pick<InterruptBufferStatus, "usedShare" | "total" | "state">,
  today: string,
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): BufferPace | null {
  const { usedShare } = status;
  if (sprint.status !== "active" || usedShare === null || usedShare >= 1) return null;
  if (status.total < PACE_MIN_INTERRUPTS || usedShare === 0) return null;
  const start = isoDayNumber(sprint.startDate);
  const end = isoDayNumber(sprint.endDate);
  const now = isoDayNumber(today);
  if (start === null || end === null || now === null || now < start || now > end) return null;
  const days = countWorkingDays(start, end + 1, calendar);
  const day = countWorkingDays(start, now + 1, calendar);
  if (days === 0 || day === 0) return null;
  const sprintShare = day / days;
  const fast = usedShare > sprintShare + ON_TRACK;
  // Whole working days this buffer lasts at so much a day, counted from the start.
  const lasts = Math.ceil(day / usedShare);
  return {
    day,
    days,
    sprintShare,
    usedShare,
    fast,
    runsOutOn: fast && lasts < days ? nthWorkingDay(sprint.startDate, lasts, calendar) : null,
  };
}

/** The date of the nth working day from `from`, itself counted when it is one. */
function nthWorkingDay(from: string, n: number, calendar: WorkingCalendar): string | null {
  const after = isoDayNumber(addWorkingDays(from, n, calendar));
  return after === null ? null : isoFromDayNumber(after - 1);
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The pace in a sentence; `dayText` writes a date the page's way. */
export function bufferPaceText(p: BufferPace, dayText: (iso: string) => string): string {
  const where = `Day ${p.day} of ${p.days}: ${pct(p.usedShare)} of the buffer used with ${pct(p.sprintShare)} of the sprint gone`;
  if (!p.fast) return `${where}.`;
  const out = p.runsOutOn ? ` At this pace it runs out on ${dayText(p.runsOutOn)}.` : "";
  return `${where}.${out} Agree with the Product Owner what can wait.`;
}
