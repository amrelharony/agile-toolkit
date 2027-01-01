/**
 * What the next sprint is likely to finish: one number and one range, the
 * same on every page that plans on velocity.
 *
 * The number is the velocity, what the last 3 finished sprints averaged.
 * When those sprints, or the one being planned, differ in length by more
 * than a tenth, it is their points per working day times the next sprint's
 * working days instead: 30, 30 and 15 points in two weeks, two weeks and one
 * is a single pace, and the plain average (25) suits neither length. Sprints
 * of one length keep the plain average, to the digit.
 *
 * The range holds the next sprint about 4 times in 5. It is centred on that
 * number and as wide as the last 6 sprints at most were spread, from 4 on
 * (MIN_SAMPLE.forecast): t · s · √(1 + 1/3), the prediction interval around
 * a mean of three. Those 6 are put on the next sprint's length whenever they
 * differ, also when the last 3 don't: three sprints after a team moved from
 * two weeks to one, 31, 28, 32, 15, 16 and 14 points gave "between 1 and
 * 30". On 6,000 simulated histories each of a steady, a climbing, a
 * wandering and a lumpy team the next sprint fell inside 78 to 81% of the
 * time. The page used to forecast the mean of the last 6 here and plan on
 * the mean of the last 3: two answers to one question.
 */

import { NEXT_VALUE_WINDOW, t80 } from "@/lib/analytics/next-value";
import { enoughData } from "@/lib/analytics/min-sample";
import type { Sprint } from "@/lib/stores/workspace-types";
import {
  countWorkingDays,
  DEFAULT_CALENDAR,
  isoDayNumber,
  isoFromDayNumber,
  isWorkingDay,
  type WorkingCalendar,
} from "./calendar";
import {
  cadenceCalendar,
  comparableDays,
  DEFAULT_CADENCE,
  modWeek,
  mostCommon,
  pickedSprintLength,
  usualSprintDays,
  type CeremonyCadence,
} from "./cadence";
import { DEFAULT_VELOCITY_WINDOW, velocity } from "./metrics";
import { normalizedPoints, roundedVelocity } from "./plan";
import {
  endDateFor,
  hasSyntheticDates,
  sprintLengthDays,
  sprintsNewestFirst,
  todayIso,
} from "./series";

/** Lengths this close count as one: a holiday in a two-week sprint changes nothing. */
export const SAME_LENGTH = 0.1;

type Cadence = Pick<
  CeremonyCadence,
  "sprintLengthDays" | "sprintLengthSet" | "workingDays" | "holidays"
>;

export interface NextSprint {
  /** Points, including sub-point estimates. */
  points: number;
  /** The 80% range, never below 0, null under 4 finished sprints. */
  low80: number | null;
  high80: number | null;
  /** The finished sprints the number averages. */
  count: number;
  /** The finished sprints the range is read from; 0 without a range. */
  rangeCount: number;
  /** Set when the sprints' lengths changed the number. */
  byLength: {
    /** Points per working day over those sprints. */
    perDay: number;
    /** The next sprint's working days. */
    days: number;
    /** The shortest and longest of the sprints averaged, in working days. */
    shortest: number;
    longest: number;
  } | null;
}

export interface NextSprintOptions {
  /** The sprint being planned, by its dates. Without it (or real dates), the team's usual length. */
  next?: Pick<Sprint, "startDate" | "endDate">;
  /** The team's cadence: its working week, holidays and usual sprint. */
  cadence?: Cadence;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const sum = (values: readonly number[]) => values.reduce((a, v) => a + v, 0);

/**
 * Finished sprints' points at one length: each one's points per working day
 * times `days`, and its own working days as its `weights`, for an average or
 * a draw that doesn't take a three-day sprint for a whole one. `at` is null,
 * and the points as they are, when the lengths and `days` are within a tenth
 * of each other or a sprint has no real dates.
 */
export function pointsAtLength(
  sampled: readonly { points: number; days: number | null }[],
  days: number
): {
  points: number[];
  weights?: number[];
  at: { days: number; shortest: number; longest: number } | null;
} {
  const lengths = sampled.flatMap((s) =>
    s.days !== null && Number.isFinite(s.days) && s.days > 0 ? [s.days] : []
  );
  const same = { points: sampled.map((s) => s.points), at: null };
  if (lengths.length < sampled.length || lengths.length === 0) return same;
  if (spreadOf([...lengths, days]) <= SAME_LENGTH) return same;
  return {
    // Keep the ratio for each draw. Rounding a half-length sprint from
    // 0.05 back to 0.1 doubles the team's pace.
    points: sampled.map((s, i) => normalizedPoints((s.points * days) / lengths[i])),
    weights: lengths,
    at: { days, shortest: Math.min(...lengths), longest: Math.max(...lengths) },
  };
}

/** Null without a finished sprint. `sprints` in any order; the ones that count are velocity's. */
export function nextSprint(
  sprints: readonly Sprint[],
  { next, cadence = DEFAULT_CADENCE }: NextSprintOptions = {}
): NextSprint | null {
  const recent = velocity(sprints, { window: NEXT_VALUE_WINDOW });
  const count = Math.min(recent.count, DEFAULT_VELOCITY_WINDOW);
  if (count === 0) return null;

  const byId = new Map(sprints.map((s) => [s.id, s]));
  const measured = comparableDays(
    { sprint: next, past: recent.sprintIds.map((id) => byId.get(id)), sprints },
    cadence
  );
  const lengths = measured.past.map((d) => d?.full ?? null);
  const dated = lengths.filter((d): d is number => d !== null);
  const used = lengths.slice(-count).filter((d): d is number => d !== null);
  // One without real dates can't be put on a pace: then they are averaged as they are.
  const known = used.length === count;
  const days = known ? (measured.sprint?.full ?? usualOf(used, dated, sprints, cadence)) : null;
  const longest = Math.max(...used);
  const shortest = Math.min(...used);
  const differ = days !== null && spreadOf([...used, days]) > SAME_LENGTH;
  const rangeDiffers = days !== null && spreadOf([...dated, days]) > SAME_LENGTH;

  /** A sprint's points at the next one's length. */
  const scaled = recent.points.map((p, i) => {
    const length = lengths[i];
    return rangeDiffers && days !== null && length !== null ? (p * days) / length : p;
  });
  const history = recent.points.slice(-count);
  const total = sum(history);
  const value = differ && days !== null ? (total / sum(used)) * days : total / count;

  let half: number | null = null;
  if (enoughData(recent.count, "forecast")) {
    const mean = sum(scaled) / scaled.length;
    const s = Math.sqrt(sum(scaled.map((p) => (p - mean) ** 2)) / (scaled.length - 1));
    half = t80(scaled.length - 1) * s * Math.sqrt(1 + 1 / count);
  }
  return {
    points: roundedVelocity(value, history),
    low80: half === null ? null : roundedVelocity(Math.max(0, value - half), history),
    high80: half === null ? null : roundedVelocity(value + half, history),
    count,
    rangeCount: half === null ? 0 : recent.count,
    byLength:
      differ && days !== null ? { perDay: total / sum(used), days, shortest, longest } : null,
  };
}

/** (longest − shortest) ÷ longest. */
function spreadOf(days: readonly number[]): number {
  const longest = Math.max(...days);
  return longest > 0 ? (longest - Math.min(...days)) / longest : 0;
}

/**
 * No dates given: the length the team picked, else its last two sprints' when
 * they agree (the team is on it now, as in `teamCycleDays`), else the middle
 * one of all that were looked at.
 */
function usualOf(
  used: readonly number[],
  dated: readonly number[],
  sprints: readonly Sprint[],
  cadence: Cadence
): number {
  if (pickedSprintLength(cadence) !== null) return teamSprintDays(sprints, cadence);
  if (spreadOf(used.slice(-2)) <= SAME_LENGTH) return used[used.length - 1];
  return enoughData(dated.length, "average") ? lowerMedian(dated) : usualSprintDays(cadence);
}

/**
 * The working days in a sprint of the cadence's length, the way this team
 * runs its sprints: one that ends on Thursdays has 4 in a week, not the 5 of
 * its calendar. No holidays: it is about the usual sprint. The calendar's
 * count (`usualSprintDays`) while no sprint has dates.
 */
export function teamSprintDays(sprints: readonly Sprint[], cadence: Cadence): number {
  const plain = { ...cadence, holidays: [] };
  const ran = sprints
    .filter((s) => (s.status === "completed" || s.status === "active") && spanOf(s) !== null)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const cycles = cyclesOf(ran, cadenceCalendar(plain));
  const perWeek = comparableDays({ past: ran, sprints }, plain)
    .past.map((d, i) => ((d?.full ?? 0) * 7) / wholeWeeks(cycles[i]))
    .slice(-CYCLE_SPRINTS);
  if (perWeek.length === 0) return usualSprintDays(cadence);
  return Math.max(1, Math.round((cadence.sprintLengthDays * lowerMedian(perWeek)) / 7));
}

function lowerMedian(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
}

/**
 * Finished sprints' points, fit to compare with each other: as they are when
 * the sprints are about as long, else points per working day. In points
 * alone a steady team that moves to shorter sprints reads as one slowing
 * down. `sprints` is every sprint, for the ones that follow each other.
 */
export function comparablePoints(
  finished: readonly Sprint[],
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE
): { values: number[]; perDay: boolean } {
  const points = finished.map((s) => s.pointsCompleted ?? 0);
  const days = comparableDays({ past: finished, sprints }, cadence).past.map((d) => d?.full ?? 0);
  const known = days.length > 0 && days.every((d) => d > 0);
  if (!known || spreadOf(days) <= SAME_LENGTH) return { values: points, perDay: false };
  return { values: points.map((p, i) => normalizedPoints(p / days[i])), perDay: true };
}

const n1 = (n: number) => `${round1(n)}`;
const workingDays = (n: number) => `${n1(n)} working ${n === 1 ? "day" : "days"}`;

/**
 * Where the number comes from when lengths differ: "3 points a working day
 * over sprints of 5 to 10 working days, times the next one's 5." Null when
 * they don't. `whose` is "this one's" on the page of the sprint itself.
 */
export function byLengthText({ byLength }: NextSprint, whose = "the next one's"): string | null {
  if (!byLength) return null;
  const { perDay, days, shortest, longest } = byLength;
  if (days === 0) return "no working day in it, as the team is off";
  const pace = roundedVelocity(perDay, [0.01]);
  const over =
    shortest === longest
      ? `sprints of ${workingDays(longest)}`
      : `sprints of ${n1(shortest)} to ${workingDays(longest)}`;
  return `${pace} ${pace === 1 ? "point" : "points"} a working day over ${over}, times ${whose} ${n1(days)}`;
}

/** "between 24 and 36 about 4 times in 5", or null without a range. Whole points. */
export function rangeText({ low80, high80 }: Pick<NextSprint, "low80" | "high80">): string | null {
  if (low80 === null || high80 === null) return null;
  const low = Math.round(low80);
  const high = Math.round(high80);
  return low === high ? null : `between ${low} and ${high} about 4 times in 5`;
}

/* ── Its dates ───────────────────────────────────────────────────────── */

type SprintDates = Pick<Sprint, "startDate" | "endDate">;

/** The first day and the last of a sprint with real dates, as day numbers. */
function spanOf(sprint: SprintDates): { first: number; last: number } | null {
  if (hasSyntheticDates(sprint)) return null;
  const first = isoDayNumber(sprint.startDate);
  const last = isoDayNumber(sprint.endDate);
  return first !== null && last !== null && last > first ? { first, last } : null;
}

/** Sprints read for the team's rhythm: the last 8. */
const CYCLE_SPRINTS = 8;
/** The longest break between two sprints that still follow each other (Thursday to Monday). */
const MAX_BREAK = 4;

/** The dated ones, oldest first, the last 8. */
function recentSpans(team: readonly SprintDates[]): { first: number; last: number }[] {
  return team
    .flatMap((s) => spanOf(s) ?? [])
    .sort((a, b) => a.first - b.first)
    .slice(-CYCLE_SPRINTS);
}

/** The next weekday the team works. Holidays count: a bank holiday doesn't move its Mondays. */
function nextWorkday(last: number, calendar: WorkingCalendar): number {
  const week = { ...calendar, holidays: [] };
  let day = last + 1;
  while (!isWorkingDay(isoFromDayNumber(day), week)) day++;
  return day;
}

/** The start its own dates give: the day handed over, or the next workday when that is its first day's weekday. */
function plainStart(first: number, last: number, calendar: WorkingCalendar): number | null {
  if ((last - first) % 7 === 0) return last;
  const day = nextWorkday(last, calendar);
  return modWeek(day - first) === 0 ? day : null;
}

/**
 * What a team does as a rule, oldest first: what its last two sprints did
 * when they agree, as one that has changed says so, else what at least two
 * of them and half of them all did. Null without a rule.
 */
function habit(values: readonly number[]): number | null {
  const [before, latest] = values.slice(-2);
  if (latest !== undefined && before === latest) return latest;
  const usual = mostCommon(values);
  const times = values.filter((v) => v === usual).length;
  return times > 1 && times * 2 >= values.length ? usual : null;
}

/**
 * The first day of the sprint after this one. One that ends on the weekday
 * it began (Monday 4 to Monday 18 January, as New sprint suggests) hands
 * that day over: the next starts on it. After a Friday it is the Monday, and
 * after a Tuesday the Wednesday, when that is the day this one began on.
 * Otherwise the sprint ended off its rhythm, or leaves a day out (Monday to
 * Thursday): it is the weekday the `team`'s sprints begin on. While it has
 * run too few to say, this one's own weekday when that leaves one working day
 * out at most. Else the next weekday the team works, as for sprints of 10 or
 * 11 days, which begin on any. Null without real dates.
 *
 * It was the day after, always. Two-week sprints then came 15 days apart, a
 * weekday later each time, and after a sprint that ended on a Friday the
 * next one started on the Saturday.
 */
export function startAfter(
  sprint: SprintDates,
  calendar: WorkingCalendar = DEFAULT_CALENDAR,
  team: readonly SprintDates[] = []
): string | null {
  const span = spanOf(sprint);
  if (!span) return null;
  const { first, last } = span;
  const plain = plainStart(first, last, calendar);
  if (plain !== null) return isoFromDayNumber(plain);
  const onWeekday = (day: number) => last + 1 + modWeek(day - last - 1);
  const began = recentSpans(team).map((s) => modWeek(s.first));
  const usual = habit(began);
  if (usual !== null) return isoFromDayNumber(onWeekday(usual));
  const own = onWeekday(first);
  const leftOut = countWorkingDays(last + 1, own, { ...calendar, holidays: [] });
  const close = leftOut <= 1 && !enoughData(began.length, "average");
  return isoFromDayNumber(close ? own : nextWorkday(last, calendar));
}

/**
 * The sprint after this one, on the same rhythm: `startAfter` for its first
 * day, and a last day that leaves the gap the `team` leaves before the one
 * after it. So Monday-to-Friday sprints are followed by another, also when
 * the last one stopped on the Wednesday before Christmas. `cycleDays` is the
 * days from one start to the next (the cadence's sprint length); this
 * sprint's own when left out.
 */
export function datesAfter(
  sprint: SprintDates,
  {
    cycleDays,
    calendar = DEFAULT_CALENDAR,
    team = [],
  }: { cycleDays?: number; calendar?: WorkingCalendar; team?: readonly SprintDates[] } = {}
): { startDate: string; endDate: string } | null {
  const span = spanOf(sprint);
  const startDate = startAfter(sprint, calendar, team);
  if (!span || startDate === null) return null;
  const start = isoDayNumber(startDate) as number;
  const cycle = cycleDays ?? start - span.first;
  const own = start - span.last;
  const gaps = recentSpans(team)
    .filter((s) => modWeek(start - s.first) === 0)
    .map((s) => modWeek(start - s.last));
  const plain = plainStart(span.first, span.last, calendar) !== null;
  // Two that differ: the shorter gap is the sprint that didn't stop early.
  // Sprints that aren't whole weeks begin on any weekday, so theirs say nothing.
  const gap = cycle % 7 === 0 ? (habit(gaps) ?? (plain ? own : Math.min(own, ...gaps))) : own;
  return { startDate, endDate: isoFromDayNumber(start + Math.max(1, cycle - gap)) };
}

/** Days from each dated sprint's start to the next one's, oldest sprint first. */
function cyclesOf(sprints: readonly SprintDates[], calendar: WorkingCalendar): number[] {
  const run = sprints
    .flatMap((s) => {
      const span = spanOf(s);
      const next = span && isoDayNumber(startAfter(s, calendar, sprints));
      return span && next !== null ? [{ ...span, next }] : [];
    })
    .sort((a, b) => a.first - b.first);
  return run.map(({ first, last, next }) => {
    const after = run.find((s) => s.first >= last && s.first <= last + MAX_BREAK);
    return (after?.first ?? next) - first;
  });
}

/** In whole weeks when it is a day off one: the app itself used to space two-week sprints 15 days apart. */
function wholeWeeks(days: number): number {
  const weeks = Math.round(days / 7) * 7;
  return weeks > 0 && Math.abs(days - weeks) <= 1 ? weeks : days;
}

/**
 * The days from one sprint's start to the next, as the team has run them:
 * the median over its last 8 sprints that have finished or are running. A
 * sprint counts to the start of the one that follows it, or to the next
 * weekday the team works when none does. Null under 3 dated sprints.
 */
export function sprintCycleDays(
  sprints: readonly Sprint[],
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): number | null {
  const cycles = cyclesOf(
    sprints.filter((s) => s.status === "completed" || s.status === "active"),
    calendar
  );
  return enoughData(cycles.length, "average")
    ? wholeWeeks(lowerMedian(cycles.slice(-CYCLE_SPRINTS)))
    : null;
}

/** Planned, never started, and over: it isn't the next sprint, and says nothing about the rhythm. */
const neverRan = (s: Sprint, today: string) =>
  s.status === "planned" && s.endDate.slice(0, 10) < today;

/** The sprints that show the team's rhythm: finished, running, or planned ahead. */
const kept = (sprints: readonly Sprint[], today: string) =>
  sprints.filter((s) => s.status !== "cancelled" && !neverRan(s, today));

/**
 * The days from one start to the next for a sprint nobody has dated yet: the
 * length the team picked; else what its last two sprints took, when they are
 * alike (a team that changes its length shows it in two); else its usual one.
 *
 * It was the last sprint's own, always. After a Christmas week the sprint
 * that followed was dated for a week too, and a team that finishes 30 points
 * in two weeks was told to expect 15.
 */
export function teamCycleDays(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today: string = todayIso()
): number {
  const picked = pickedSprintLength(cadence);
  if (picked !== null) return picked;
  const calendar = cadenceCalendar(cadence);
  const team = kept(sprints, today);
  const cycles = cyclesOf(team, calendar);
  const latest = cycles[cycles.length - 1];
  if (latest === undefined) return cadence.sprintLengthDays;
  const before = cycles[cycles.length - 2] ?? latest;
  // Alike too when both ran as many days, whatever came between them.
  const [a, b] = recentSpans(team)
    .slice(-2)
    .map((s) => s.last - s.first);
  if (Math.abs(latest - before) <= 1 || a === b) return wholeWeeks(latest);
  return sprintCycleDays(sprints, calendar) ?? cadence.sprintLengthDays;
}

/** The most weeks a sprint waits for the team to be back. */
const MAX_WEEKS_OFF = 26;

/**
 * The dates the app gives the sprint after `sprint`, wherever it is created:
 * the team's weekday (`startAfter`) and rhythm (`teamCycleDays`). Set up
 * late, it starts on that weekday nearest today: after a sprint that ended
 * on Friday, Tuesday still gives this Monday, and a month's break gives this
 * week's or the next, not a sprint long over. While the team's holidays take
 * the whole of its first week it waits for the week they are back: a sprint
 * dated over the Christmas break had no working day in it. Null without real
 * dates.
 */
export function sprintAfter(
  sprint: SprintDates,
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today: string = todayIso()
): { startDate: string; endDate: string } | null {
  const calendar = cadenceCalendar(cadence);
  const dates = datesAfter(sprint, {
    cycleDays: teamCycleDays(sprints, cadence, today),
    calendar,
    team: kept(sprints, today),
  });
  if (!dates) return null;
  const start = isoDayNumber(dates.startDate) as number;
  const late = (isoDayNumber(today) ?? start) - start;
  let weeks = Math.max(0, Math.round(late / 7));
  const off = (w: number) => countWorkingDays(start + 7 * w, start + 7 * (w + 1), calendar) === 0;
  for (let i = 0; i < MAX_WEEKS_OFF && off(weeks); i++) weeks++;
  return {
    startDate: isoFromDayNumber(start + 7 * weeks),
    endDate: isoFromDayNumber((isoDayNumber(dates.endDate) as number) + 7 * weeks),
  };
}

/**
 * Suggested dates for the next sprint: after the latest dated one
 * (`sprintAfter`); today and the team's cadence length when no sprint has
 * real dates.
 */
export function nextSprintDates(
  sprints: readonly Sprint[],
  cadence: Cadence,
  today: string = todayIso()
): { start: string; lengthDays: number } {
  const latest = sprintsNewestFirst(sprints).find(
    (s) => s.status !== "cancelled" && !hasSyntheticDates(s) && !neverRan(s, today)
  );
  const dates = latest && sprintAfter(latest, sprints, cadence, today);
  if (!dates) return { start: today, lengthDays: cadence.sprintLengthDays };
  return { start: dates.startDate, lengthDays: sprintLengthDays(dates) };
}

/** The sprint that comes next: its dates, and the sprint itself once it is created. */
export interface ComingSprint {
  startDate: string;
  endDate: string;
  sprint?: Sprint;
}

/**
 * The sprint that comes next: the first one planned that isn't over already,
 * else the dates the app would give a new one (nextSprintDates).
 */
export function comingSprint(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today: string = todayIso()
): ComingSprint {
  const [sprint] = sprints
    .filter((s) => s.status === "planned" && !hasSyntheticDates(s) && !neverRan(s, today))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (sprint) return { startDate: sprint.startDate, endDate: sprint.endDate, sprint };
  const { start, lengthDays } = nextSprintDates(sprints, cadence, today);
  return { startDate: start, endDate: endDateFor(start, lengthDays) };
}

/**
 * `nextSprint` for the one that comes next, the team's holidays taken out.
 * Every page that forecasts "the next sprint" without one picked calls this:
 * the Velocity page took out a Christmas week (9 points) while the card on
 * Home, and the one above Velocity's own chart, still said 31.
 */
export function forecastNextSprint(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today?: string
): NextSprint | null {
  return nextSprint(sprints, { next: comingSprint(sprints, cadence, today), cadence });
}
