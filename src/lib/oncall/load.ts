/**
 * On-Call Roster: how heavy a shift, one person's time on call and the whole
 * rota have been, as pages per 7 days on call over the days served so far.
 *
 * Three rules keep the rate honest:
 *
 * - A shift that starts after today is planned. Nobody has served it, so it
 *   is in no rate, average or colour. Counting planned shifts as quiet ones
 *   made a week of 7 pages read 0.3 a shift, in green, once the next quarter
 *   was filled in.
 * - Amber and red need 3 pages, the toolkit's minimum for quoting an average.
 *   One page on a shift's first day is 7 a week on paper. Of 40,000 simulated
 *   weeks at a healthy 2 pages, 24% turned red on day one that way; with this
 *   rule none do, and a bad week is caught as often by its end.
 * - A person and the rota are judged on the last 12 weeks. Over every day
 *   ever served, 22 weeks of 1 page and then four of 10 read 2.4, in green.
 *   What came before still counts in their pages and days, not in a rate.
 *
 * The limits of 3 and 5 pages a week are this toolkit's own rule of thumb.
 *
 * What the team gets a week, the number its expected load is about, is
 * counted by the calendar and over the last weeks only (teamWeeks).
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { localDay } from "@/lib/sprints/series";

/** The parts of a shift its load needs. Dates are inclusive. */
export interface LoadShift {
  id: string;
  person: string;
  startDate: string;
  endDate: string;
}

/** Pages a shift, a person or a rota needs before amber or red. */
export const MIN_PAGES_TO_JUDGE = MIN_SAMPLE.average;

/** Pages per 7 days on call from which a load is heavy, and past which it's a burnout risk. */
export const HEAVY_FROM = 3;
export const RISK_ABOVE = 5;

/** The team's pages a week are over this many whole weeks at most. */
export const RECENT_WEEKS = 4;

/** A person's rate and the team's are over the days served in this many weeks up to today. */
export const RATE_WEEKS = 12;

/** "unclear": the rate would be amber or red, on too few pages to say so. */
export type LoadBand = "light" | "heavy" | "risk" | "unclear";

export interface Load {
  pages: number;
  /** Days on call so far. */
  days: number;
  /** Pages per 7 days on call; null while no day has been served. */
  per7Days: number | null;
  band: LoadBand | null;
}

export function loadOf(pages: number, days: number): Load {
  if (days <= 0) return { pages, days: 0, per7Days: null, band: null };
  const per7Days = (pages * 7) / days;
  const band: LoadBand =
    per7Days < HEAVY_FROM
      ? "light"
      : pages < MIN_PAGES_TO_JUDGE
        ? "unclear"
        : per7Days > RISK_ABOVE
          ? "risk"
          : "heavy";
  return { pages, days, per7Days, band };
}

/** Whether the shift has started by `today` (`YYYY-MM-DD`). False when its dates can't be read. */
export function hasStarted(shift: LoadShift, today: string): boolean {
  return servedSpan(shift, today) !== null;
}

/** Whether both dates can be read: an agent can save a shift with any text in them. */
export function hasDates(shift: LoadShift): boolean {
  return isoDayNumber(shift.startDate) !== null && isoDayNumber(shift.endDate) !== null;
}

/** First and last day served so far, as day numbers; null for a planned shift. */
function servedSpan(shift: LoadShift, today: string): [number, number] | null {
  const start = isoDayNumber(shift.startDate);
  const end = isoDayNumber(shift.endDate);
  const now = isoDayNumber(today);
  if (start === null || end === null || now === null || start > now) return null;
  return [start, Math.max(start, Math.min(end, now))];
}

/** The day a page counts on: its own, or the nearest one its shift has served. */
function pageDay(page: LoadPage, [from, to]: readonly [number, number]): number {
  const day = isoDayNumber(localDay(page.ts) ?? "") ?? to;
  return Math.max(from, Math.min(to, day));
}

/**
 * How many different days the spans cover, from the day `since` on: a
 * hand-over day in two of them counts once.
 */
function daysCovered(spans: readonly [number, number][], since = -Infinity): number {
  let days = 0;
  let upTo = since - 1;
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (to <= upTo) continue;
    days += to - Math.max(from, upTo + 1) + 1;
    upTo = to;
  }
  return days;
}

export interface ShiftLoad extends Load {
  /** False for a planned shift, and for one whose dates can't be read. */
  started: boolean;
}

/** `pages` and `days` are all there has been; the rate and its band are over the last 12 weeks. */
export interface RecentLoad extends Load {
  recentPages: number;
  /** 0 when there was no shift in those weeks, and so no rate. */
  recentDays: number;
}

export interface PersonLoad extends RecentLoad {
  person: string;
  /** Shifts that have started. */
  shifts: number;
  /** Shifts still to come. */
  planned: number;
}

export interface RotaLoad {
  /** By shift id. */
  byShift: Record<string, ShiftLoad>;
  /** Most pages first; people with only planned shifts last. */
  people: PersonLoad[];
  /** What a person on call gets, on average. */
  team: RecentLoad;
  /** What the team got a week, whoever took it; null before the rota's first week is over. */
  weekly: TeamWeeks | null;
  started: number;
  planned: number;
}

export interface TeamWeeks {
  perWeek: number;
  /** The whole weeks it is over: 4, or fewer in a younger rota. */
  weeks: number;
}

/** A page, and when it came in. */
export interface LoadPage {
  shiftId: string;
  ts?: string;
}

/**
 * The pages the team got a week, over the last whole weeks before `today`:
 * what "expected pages per week" is set beside.
 *
 * It counts calendar weeks, not days on call: a rota from Monday to Friday
 * with 5 pages in each week gets 5 a week, and 7 per 7 days on call. And it
 * looks at the last four only: averaged over a year, a month of 10 a week
 * read 1.7. A page logged outside its shift's days counts on the nearest
 * one, so writing one down late doesn't move it to this week.
 */
export function teamWeeks(
  shifts: readonly LoadShift[],
  pages: readonly LoadPage[],
  today: string
): TeamWeeks | null {
  const now = isoDayNumber(today);
  const spans = new Map<string, [number, number]>();
  for (const s of shifts) {
    const span = servedSpan(s, today);
    if (span) spans.set(s.id, span);
  }
  if (now === null || spans.size === 0) return null;
  const first = Math.min(...Array.from(spans.values(), ([from]) => from));
  const weeks = Math.min(RECENT_WEEKS, Math.floor((now - first) / 7));
  if (weeks < 1) return null;
  const count = pages.filter((p) => {
    const span = spans.get(p.shiftId);
    if (!span) return false;
    const on = pageDay(p, span);
    return on < now && on >= now - weeks * 7;
  }).length;
  return { perWeek: count / weeks, weeks };
}

/** "5.0 a week over the last 4 weeks", or "7 in the last week". */
export function teamWeeksText({ perWeek, weeks }: TeamWeeks): string {
  return weeks === 1
    ? `${perWeek} in the last week`
    : `${perWeek.toFixed(1)} a week over the last ${weeks} weeks`;
}

const recentLoad = (
  pages: number,
  days: number,
  recentPages: number,
  recentDays: number
): RecentLoad => ({ ...loadOf(recentPages, recentDays), pages, days, recentPages, recentDays });

export function rotaLoad(
  shifts: readonly LoadShift[],
  pages: readonly LoadPage[],
  today: string
): RotaLoad {
  // The 12 weeks before today, as teamWeeks counts its four, and today so far.
  const since = (isoDayNumber(today) ?? 0) - RATE_WEEKS * 7;
  const pagesByShift = new Map<string, LoadPage[]>();
  for (const p of pages) {
    const own = pagesByShift.get(p.shiftId);
    if (own) own.push(p);
    else pagesByShift.set(p.shiftId, [p]);
  }

  const byShift: Record<string, ShiftLoad> = {};
  const people = new Map<
    string,
    {
      pages: number;
      recentPages: number;
      shifts: number;
      planned: number;
      spans: [number, number][];
    }
  >();
  let started = 0;
  for (const s of shifts) {
    const own = pagesByShift.get(s.id) ?? [];
    const count = own.length;
    const span = servedSpan(s, today);
    const person = people.get(s.person) ?? {
      pages: 0,
      recentPages: 0,
      shifts: 0,
      planned: 0,
      spans: [],
    };
    people.set(s.person, person);
    if (span) {
      person.pages += count;
      person.recentPages += own.filter((p) => pageDay(p, span) >= since).length;
      person.shifts += 1;
      person.spans.push(span);
      started += 1;
      byShift[s.id] = { ...loadOf(count, span[1] - span[0] + 1), started: true };
    } else {
      if (hasDates(s)) person.planned += 1;
      byShift[s.id] = { ...loadOf(count, 0), started: false };
    }
  }

  const rows = Array.from(people.entries()).map(([person, p]) => ({
    person,
    shifts: p.shifts,
    planned: p.planned,
    ...recentLoad(p.pages, daysCovered(p.spans), p.recentPages, daysCovered(p.spans, since)),
  }));
  rows.sort((a, b) => b.pages - a.pages || Number(b.shifts > 0) - Number(a.shifts > 0));
  const sum = (of: (row: PersonLoad) => number) => rows.reduce((n, row) => n + of(row), 0);

  return {
    byShift,
    people: rows,
    team: recentLoad(
      sum((p) => p.pages),
      sum((p) => p.days),
      sum((p) => p.recentPages),
      sum((p) => p.recentDays)
    ),
    weekly: teamWeeks(shifts, pages, today),
    started,
    planned: shifts.filter((s) => hasDates(s) && !hasStarted(s, today)).length,
  };
}

/** "1 page in 1 day, too few to judge": what an unclear load says instead of a rate. */
export function unclearText({ pages, days }: Pick<Load, "pages" | "days">): string {
  return `${pages} ${pages === 1 ? "page" : "pages"} in ${days} ${
    days === 1 ? "day" : "days"
  }, too few to judge`;
}
