/**
 * The team's ceremony cadence: when the Daily Scrum, Planning, Refinement,
 * Review and Retro happen relative to a sprint's dates. Pure helpers; the
 * stored value and its hook live in ./use-ceremony-cadence.ts.
 *
 * Times are local "HH:MM". Days are the sprint's own day numbers (day 0 is
 * the first day, see ./series.ts), so one cadence applies to every sprint.
 *
 * The cadence also holds the team's working week and holidays (optional;
 * Monday to Friday and none until set), which the sprint maths count with
 * (`cadenceCalendar`, ./calendar.ts). No ceremony falls on a day the team
 * has off: planning is on the sprint's first working day, review and retro
 * on its last.
 */

import { CEREMONY_CADENCE_ID, type Sprint } from "@/lib/stores/workspace-types";
import { dayDate, hasSyntheticDates, sprintLengthDays } from "./series";
import {
  countWorkingDays,
  DEFAULT_WORKING_DAYS,
  isoDayNumber,
  normalizeCalendar,
  normalizeHolidays,
  normalizeWorkingDays,
  weekdayOf,
  type WorkingCalendar,
} from "./calendar";

export type CeremonyKind = "planning" | "daily" | "refinement" | "review" | "retro";

export const CEREMONY_KINDS: readonly CeremonyKind[] = [
  "planning",
  "daily",
  "refinement",
  "review",
  "retro",
];

export const CEREMONY_LABEL: Record<CeremonyKind, string> = {
  planning: "Sprint Planning",
  daily: "Daily Scrum",
  refinement: "Backlog Refinement",
  review: "Sprint Review",
  retro: "Sprint Retrospective",
};

/** Where each ceremony is run in the toolkit. */
export const CEREMONY_HREF: Record<CeremonyKind, string> = {
  planning: "/sprint-planning",
  daily: "/standup",
  refinement: "/refinement",
  review: "/sprint-review",
  retro: "/retro",
};

/**
 * Timeboxes in minutes for a sprint of four weeks or more: the Scrum
 * Guide's (planning 8 h, review 4 h, retro 3 h, a 15-minute Daily Scrum),
 * and an hour for a refinement session, which the guide doesn't timebox.
 */
const TIMEBOX_FOUR_WEEKS: Record<CeremonyKind, number> = {
  planning: 480,
  daily: 15,
  refinement: 60,
  review: 240,
  retro: 180,
};

/**
 * How long `kind` should take in a sprint of `sprintLengthDays` calendar
 * days. Planning, review and retro shrink with shorter sprints (a two-week
 * sprint: 4 h, 2 h, 1 h 30), rounded to 15 minutes with 15 the least; the
 * Daily Scrum and refinement stay as they are.
 */
export function ceremonyTimeboxMinutes(kind: CeremonyKind, sprintLengthDays: number): number {
  const full = TIMEBOX_FOUR_WEEKS[kind];
  if (kind === "daily" || kind === "refinement") return full;
  const days = Number.isFinite(sprintLengthDays) && sprintLengthDays > 0 ? sprintLengthDays : 14;
  const scaled = full * Math.min(1, days / 28);
  return Math.max(15, Math.round(scaled / 15) * 15);
}

/** A timebox in words: "15 min", "2 h", "1 h 30". */
export function timeboxLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m}`;
}

export interface CeremonyCadence {
  /** Calendar days from the first day to the last day (a two-week sprint is 14). */
  sprintLengthDays: number;
  /** The team picked that length. Absent: it is the default (`pickedSprintLength`). */
  sprintLengthSet?: boolean;
  /** Local "HH:MM". */
  dailyTime: string;
  /** Weekdays the Daily Scrum runs on: 0 = Sunday … 6 = Saturday. */
  dailyWeekdays: number[];
  /** Planning is on the sprint's first working day. */
  planningTime: string;
  /** Review and retro are on its last. */
  reviewTime: string;
  retroTime: string;
  /** Weekly refinement, or null when the team folds it into other sessions. */
  refinement: { weekday: number; time: string } | null;
  /** Weekdays the team works (0 = Sunday … 6 = Saturday). Absent: Monday to Friday. */
  workingDays?: number[];
  /** Team holidays, "YYYY-MM-DD": no work, no Daily Scrum, no refinement. */
  holidays?: string[];
}

export const DEFAULT_CADENCE: CeremonyCadence = {
  sprintLengthDays: 14,
  dailyTime: "09:30",
  dailyWeekdays: [1, 2, 3, 4, 5],
  planningTime: "10:00",
  reviewTime: "14:00",
  retroTime: "15:30",
  refinement: { weekday: 3, time: "11:00" },
};

export const WEEKDAY_LABEL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** A local time as "HH:MM", 24-hour. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A sprint is at least one and at most this many calendar days long. */
export const MAX_SPRINT_LENGTH_DAYS = 60;

/**
 * What's wrong with a sprint's last day, as its form says it, or null. The
 * longest one is there for a wrong year (easy in December): a sprint a year
 * too long looks right in a list, "Dec 24 – Jan 6", and every chart of its
 * days has 365 more to draw.
 */
export function lastDayProblem(startDate: string, endDate: string): string | null {
  if (endDate <= startDate) return "The last day comes after the first.";
  if (startDate < "2000-01-01" || endDate > "2099-12-31") return "Check the year.";
  const days = sprintLengthDays({ startDate, endDate });
  if (days <= MAX_SPRINT_LENGTH_DAYS) return null;
  return `A sprint lasts ${MAX_SPRINT_LENGTH_DAYS} days at most, and this makes it ${days.toLocaleString("en-US")}. Check the year.`;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME_PATTERN.test(value);
}

function isWeekday(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6;
}

/** The cadence a workspace holds, or the default one. */
export function cadenceOf(w: {
  ceremonyCadences?: readonly { id: string }[] | null;
}): CeremonyCadence {
  return normalizeCadence((w.ceremonyCadences ?? []).find((c) => c.id === CEREMONY_CADENCE_ID));
}

/** A usable cadence from whatever was stored (older shapes, hand edits). */
export function normalizeCadence(raw: unknown): CeremonyCadence {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof CeremonyCadence, unknown>
  >;
  // Said not to be picked: the default, whatever length is still stored.
  const length = r.sprintLengthSet === false ? NaN : Number(r.sprintLengthDays);
  const weekdays = Array.isArray(r.dailyWeekdays)
    ? Array.from(new Set(r.dailyWeekdays.filter(isWeekday))).sort((a, b) => a - b)
    : DEFAULT_CADENCE.dailyWeekdays;
  const ref = r.refinement as { weekday?: unknown; time?: unknown } | null | undefined;
  return {
    sprintLengthDays:
      Number.isInteger(length) && length >= 1 && length <= MAX_SPRINT_LENGTH_DAYS
        ? length
        : DEFAULT_CADENCE.sprintLengthDays,
    ...(r.sprintLengthSet === true ? { sprintLengthSet: true } : {}),
    dailyTime: isTime(r.dailyTime) ? r.dailyTime : DEFAULT_CADENCE.dailyTime,
    dailyWeekdays: weekdays.length > 0 ? weekdays : DEFAULT_CADENCE.dailyWeekdays,
    planningTime: isTime(r.planningTime) ? r.planningTime : DEFAULT_CADENCE.planningTime,
    reviewTime: isTime(r.reviewTime) ? r.reviewTime : DEFAULT_CADENCE.reviewTime,
    retroTime: isTime(r.retroTime) ? r.retroTime : DEFAULT_CADENCE.retroTime,
    refinement:
      ref === null
        ? null
        : ref && isWeekday(ref.weekday)
          ? { weekday: ref.weekday, time: isTime(ref.time) ? ref.time : "11:00" }
          : DEFAULT_CADENCE.refinement,
    // Kept only when set, so a cadence without them reads (and saves) as before.
    ...optionalCalendarFields(r.workingDays, r.holidays),
  };
}

function optionalCalendarFields(
  workingDays: unknown,
  holidays: unknown
): Pick<CeremonyCadence, "workingDays" | "holidays"> {
  const days = normalizeWorkingDays(workingDays);
  const off = normalizeHolidays(holidays);
  return { ...(days ? { workingDays: days } : {}), ...(off.length > 0 ? { holidays: off } : {}) };
}

/**
 * The sprint length the team picked, or null while it never did. An untouched
 * cadence holds two weeks as well, so those count only once they are picked:
 * a team on one-week sprints that never opened the form isn't on two.
 */
export function pickedSprintLength(
  cadence: Pick<CeremonyCadence, "sprintLengthDays" | "sprintLengthSet">
): number | null {
  return cadence.sprintLengthSet || cadence.sprintLengthDays !== DEFAULT_CADENCE.sprintLengthDays
    ? cadence.sprintLengthDays
    : null;
}

/** Whether the team works that weekday; true while it hasn't said which it works. */
export const worksOn = (
  { workingDays }: Pick<CeremonyCadence, "workingDays">,
  weekday: number
): boolean => workingDays === undefined || workingDays.includes(weekday);

/** The weekdays with a Daily Scrum: the team's own, less any it doesn't work. */
export const dailyDays = (
  cadence: Pick<CeremonyCadence, "dailyWeekdays" | "workingDays">
): number[] => cadence.dailyWeekdays.filter((day) => worksOn(cadence, day));

/**
 * A new working week. A Daily Scrum on every day the team works moves with
 * it (a Sunday-to-Thursday team kept one on Friday and had none on Sunday);
 * on days of its own it stays.
 */
export function withWorkingDays(
  cadence: Pick<CeremonyCadence, "dailyWeekdays" | "workingDays">,
  workingDays: number[]
): Pick<CeremonyCadence, "workingDays"> & Partial<Pick<CeremonyCadence, "dailyWeekdays">> {
  const everyDay = cadenceCalendar(cadence).workingDays.join() === cadence.dailyWeekdays.join();
  return { workingDays, ...(everyDay ? { dailyWeekdays: workingDays } : {}) };
}

/** The team's working calendar from its cadence (the default week when unset). */
export function cadenceCalendar(
  cadence: Pick<CeremonyCadence, "workingDays" | "holidays"> | null | undefined
): WorkingCalendar {
  return normalizeCalendar(cadence);
}

/**
 * The team's usual sprint in working days: the cadence's sprint length on
 * its working week, with no holidays (a 14-day sprint on Monday to Friday is
 * 10 days). At least 1. "A normal sprint" for the capacity forecast.
 */
export function usualSprintDays(
  cadence: Pick<CeremonyCadence, "sprintLengthDays" | "workingDays" | "holidays">
): number {
  const perWeek = cadenceCalendar(cadence).workingDays.length;
  return Math.max(1, Math.round((cadence.sprintLengthDays * perWeek) / 7));
}

export interface SprintLength {
  /** Working days: the team's working weekdays, less team holidays. At least 1. */
  workingDays: number;
  /** Working weekdays before the holidays come off. */
  weekdays: number;
  /** Team holidays on a working weekday inside the sprint, "YYYY-MM-DD". */
  holidays: string[];
  /** From the sprint's own dates, or from the cadence's sprint length. */
  source: "dates" | "cadence";
  /** Calendar days from the first day to the last: the sprint's, or the cadence's. */
  calendarDays: number;
}

/**
 * How many working days the sprint has. With real dates: the team's working
 * days (the cadence's working week and holidays, lib/sprints/calendar) from
 * the first day up to the last, which is the convention the burndown's
 * working-day axis uses (`sprintWorkingDays`): the last day is the review
 * and retro. Without real dates, the cadence's sprint length scaled to the
 * working week (a 14-day sprint on Monday to Friday is 10 days).
 */
export function sprintLength(
  sprint: Pick<Sprint, "startDate" | "endDate"> | undefined,
  cadence: Pick<CeremonyCadence, "sprintLengthDays" | "workingDays" | "holidays">
): SprintLength {
  const calendar = cadenceCalendar(cadence);
  if (sprint && !hasSyntheticDates(sprint)) {
    const a = isoDayNumber(sprint.startDate) as number;
    const b = isoDayNumber(sprint.endDate) as number;
    if (b > a) {
      const holidays = calendar.holidays.filter((h) => {
        const n = isoDayNumber(h);
        const weekday = weekdayOf(h);
        return (
          n !== null &&
          n >= a &&
          n < b &&
          weekday !== null &&
          calendar.workingDays.includes(weekday)
        );
      });
      return {
        workingDays: Math.max(1, countWorkingDays(a, b, calendar)),
        weekdays: countWorkingDays(a, b, { ...calendar, holidays: [] }),
        holidays,
        source: "dates",
        calendarDays: b - a,
      };
    }
  }
  const working = usualSprintDays(cadence);
  return {
    workingDays: working,
    weekdays: working,
    holidays: [],
    source: "cadence",
    calendarDays: cadence.sprintLengthDays,
  };
}

/** A dated sprint's working days, two ways. */
export interface SprintDays {
  /** Up to the last day, which isn't counted, as `sprintLength` does. */
  days: number;
  /** With the last day, unless it is the next sprint's first (`comparableDays`). */
  full: number;
}

type SprintDates = Pick<Sprint, "startDate" | "endDate">;

export const modWeek = (n: number) => ((n % 7) + 7) % 7;

/** The most common value; of two as common, the later one. Null for none. */
export function mostCommon(values: readonly number[]): number | null {
  const times = (v: number) => values.filter((x) => x === v).length;
  return values.reduce<number | null>(
    (best, v) => (best === null || times(v) >= times(best) ? v : best),
    null
  );
}

/**
 * The working days of a sprint and of the finished ones it is compared with,
 * counted alike; null for one without real dates.
 *
 * One team dates a week Monday to Friday, another Monday to the next Monday,
 * and `sprintLength` leaves the last day out of both: 4 days and 5. So the
 * last day counts here unless it belongs to the next sprint: one starts on
 * it, or the sprint ends on the weekday it began. It does count when the next
 * sprint starts later, or would after no more working days. Any other sprint,
 * such as one that ends in the middle of a week, goes by the finished ones.
 *
 * A finished sprint has a day at least. The one being planned has none when
 * the team is off all through it: it isn't a day's work.
 */
export function comparableDays(
  {
    sprint,
    past,
    sprints = [],
  }: {
    /** The sprint being planned, if there is one. */
    sprint?: SprintDates;
    /** The finished sprints, oldest first. */
    past: readonly (SprintDates | undefined)[];
    /** Every sprint, for the one that starts where another ends. */
    sprints?: readonly SprintDates[];
  },
  cadence: Pick<CeremonyCadence, "sprintLengthDays" | "workingDays" | "holidays">
): { sprint: SprintDays | null; past: (SprintDays | null)[] } {
  const calendar = cadenceCalendar(cadence);
  const dated = (s: SprintDates | undefined) => {
    return s && sprintLength(s, cadence).source === "dates"
      ? {
          first: isoDayNumber(s.startDate) as number,
          last: isoDayNumber(s.endDate) as number,
        }
      : null;
  };
  type Dated = NonNullable<ReturnType<typeof dated>>;
  const finished = past.map(dated);
  const known = finished.filter((s): s is Dated => s !== null);
  const usualStart = mostCommon(known.map((s) => modWeek(s.first)));
  const starts = sprints.flatMap((s) => dated(s)?.first ?? []);

  /** Null when the sprint's own dates don't say. */
  const lastDayCounts = ({ first, last }: Dated): boolean | null => {
    if (starts.includes(last) || modWeek(last) === modWeek(first)) return false;
    if (starts.some((day) => day > last)) return true;
    // With none planned after it, the next would start on the usual weekday.
    const next = last + 1 + modWeek((usualStart ?? modWeek(first)) - last - 1);
    return countWorkingDays(last + 1, next, calendar) === 0 ? true : null;
  };
  const said = known.map(lastDayCounts);
  const team = said.filter((v) => v === false).length <= said.filter((v) => v === true).length;
  const read = (s: Dated | null, least: 0 | 1): SprintDays | null => {
    if (!s) return null;
    const days = Math.max(least, countWorkingDays(s.first, s.last, calendar));
    const withLast = countWorkingDays(s.first, s.last + 1, calendar);
    return { days, full: (lastDayCounts(s) ?? team) ? Math.max(least, withLast) : days };
  };
  return { sprint: read(dated(sprint), 0), past: finished.map((s) => read(s, 1)) };
}

export interface CeremonyOccurrence {
  kind: CeremonyKind;
  /** Local date and time. */
  at: Date;
  /** The sprint day it falls on. */
  day: number;
}

/** A local Date for `YYYY-MM-DD` at `HH:MM`, or null when either is malformed. */
export function localDateTime(iso: string, time: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const t = TIME_PATTERN.exec(time);
  if (!m || !t) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(t[1]), Number(t[2]), 0, 0);
}

/**
 * The days of a sprint that the team works, first to last. While it hasn't
 * said which weekdays those are: Monday to Friday, and any other it starts a
 * sprint or holds a ceremony on. So Monday-to-Sunday sprints are reviewed on
 * the Friday, and a team that starts on a Sunday plans on it.
 */
function workedDays(sprint: Sprint, cadence: CeremonyCadence): { day: number; weekday: number }[] {
  const week: readonly (number | null | undefined)[] = cadence.workingDays ?? [
    ...DEFAULT_WORKING_DAYS,
    ...cadence.dailyWeekdays,
    cadence.refinement?.weekday,
    weekdayOf(sprint.startDate),
  ];
  const holidays = new Set(normalizeHolidays(cadence.holidays));
  const days: { day: number; weekday: number }[] = [];
  for (let day = 0; day <= sprintLengthDays(sprint); day++) {
    const date = dayDate(sprint, day);
    const weekday = date ? weekdayOf(date) : null;
    if (date && weekday !== null && week.includes(weekday) && !holidays.has(date)) {
      days.push({ day, weekday });
    }
  }
  return days;
}

/**
 * Every ceremony of a sprint, in time order: planning on its first working
 * day, review and retro on its last. They were on the first and the last
 * day whatever the team's calendar said, so a sprint that ended on New
 * Year's Day had its review then. Empty when the sprint has no real dates,
 * or the team is off all through it.
 */
export function ceremonyDates(sprint: Sprint, cadence: CeremonyCadence): CeremonyOccurrence[] {
  const days = hasSyntheticDates(sprint) ? [] : workedDays(sprint, cadence);
  if (days.length === 0) return [];
  const last = days[days.length - 1].day;
  const out: CeremonyOccurrence[] = [];
  const push = (kind: CeremonyKind, day: number, time: string) => {
    const date = dayDate(sprint, day);
    const at = date ? localDateTime(date, time) : null;
    if (at) out.push({ kind, at, day });
  };
  push("planning", days[0].day, cadence.planningTime);
  for (const { day, weekday } of days.slice(1)) {
    if (cadence.dailyWeekdays.includes(weekday)) push("daily", day, cadence.dailyTime);
    if (cadence.refinement && day < last && weekday === cadence.refinement.weekday) {
      push("refinement", day, cadence.refinement.time);
    }
  }
  push("review", last, cadence.reviewTime);
  push("retro", last, cadence.retroTime);
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The next `limit` ceremonies from `now` on. Empty once the sprint is over. */
export function nextCeremonies(
  sprint: Sprint,
  cadence: CeremonyCadence,
  now: Date,
  limit = 2
): CeremonyOccurrence[] {
  return ceremonyDates(sprint, cadence)
    .filter((o) => o.at.getTime() >= now.getTime())
    .slice(0, limit);
}

/** "Today 09:30", "Tomorrow 14:00", or "Fri 31 Oct 14:00". */
export function whenLabel(at: Date, now: Date): string {
  const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(at) - startOf(now)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  const date = at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return `${date} ${time}`;
}
