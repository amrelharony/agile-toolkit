/**
 * Can the epics that end this quarter still make it? What they have left,
 * and the day the team's own pace gets there with nothing else to do.
 *
 * "Ends this quarter at 10%" read the same with twelve weeks to go and with
 * one day. The forecast is the Release Planner's (weekly finishes redrawn at
 * random), read at its median: as likely sooner as later. It gives every
 * finish to these epics, so when even that is past the quarter they most
 * likely won't make it as planned. When it isn't, nothing is promised, since
 * the team has other work too.
 *
 * The forecast counts whole weeks from today, so its last week can't tell a
 * Monday from a Friday: half a day's work "ends" a week from now. The epics
 * are called late only when the week before that one already ends past the
 * quarter.
 *
 * Pure: the caller passes the epics' stories and the team's.
 */

import { storyItems } from "@/lib/flow/items";
import { addDays } from "@/lib/flow/days";
import { todayIso } from "@/lib/sprints/series";
import {
  DEFAULT_CALENDAR,
  countWorkingDays,
  isWorkingDay,
  isoDayNumber,
  workingDaysBetween,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";
import {
  DEFAULT_WINDOW,
  MAX_WEEKS,
  throughputForecast,
  weeklyThroughput,
} from "@/lib/sprints/throughput-forecast";
import type { Story } from "@/lib/stores/workspace-types";
import { currentQuarter, quarterBounds } from "./quarters";

export interface QuarterOutlook {
  /** Their stories not done yet. */
  storiesLeft: number;
  /** Working days left in the quarter, today included. */
  daysLeft: number;
  /** The quarter's last day (YYYY-MM-DD). */
  quarterEnd: string;
  /**
   * The day half the runs have finished them all, when that is surely past
   * the quarter. Null when it isn't, or without four weeks of finished
   * stories.
   */
  until: string | null;
}

/** The last working day of the `weeks` weeks that start on `today`. */
function lastWorkday(today: string, weeks: number, calendar: WorkingCalendar): string | null {
  const last = addDays(today, 7 * weeks - 1);
  for (let day = last; day && day > today; day = addDays(day, -1)) {
    if (isWorkingDay(day, calendar)) return day;
  }
  return last;
}

/**
 * Stories finished in each of the last twelve weeks the team worked, oldest
 * first. A company closure isn't a week in which they finished nothing: read
 * as one, two weeks closed at Christmas put the date off by two weeks until
 * March. A week they worked less than half of isn't a slow week either: like
 * the closed one it is left out, whatever was finished in it.
 */
function workedWeeks(
  finished: Parameters<typeof weeklyThroughput>[0],
  today: string,
  calendar: WorkingCalendar
): number[] {
  const day = isoDayNumber(today) ?? 0;
  // 1 January 1970 was a Thursday, so day 4 a Monday.
  const monday = day - ((day + 3) % 7);
  const weeks = weeklyThroughput(finished, today, MAX_WEEKS).map((w) => w.value);
  return weeks
    .filter((_, i) => {
      const start = monday - 7 * (weeks.length - i);
      return 2 * countWorkingDays(start, start + 7, calendar) >= calendar.workingDays.length;
    })
    .slice(-DEFAULT_WINDOW);
}

/** What the open stories of this quarter's epics need; null without one. */
export function quarterOutlook(
  linked: readonly Story[],
  team: readonly Story[],
  now: Date = new Date(),
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): QuarterOutlook | null {
  const storiesLeft = linked.filter((s) => s.status !== "done").length;
  const quarter = quarterBounds(currentQuarter(now));
  if (storiesLeft === 0 || !quarter) return null;
  const today = todayIso(now);
  const finished = storyItems(team).filter((i) => i.doneOn !== null);
  const samples = workedWeeks(finished, today, calendar);
  // The team's days off count wherever the forecast takes a calendar.
  const input = { samples, items: storiesLeft, start: today, calendar };
  const { when } = throughputForecast(input);
  // The count leaves its last day out, so it runs to the day after the quarter.
  const after = addDays(quarter.end, 1) ?? quarter.end;
  const daysLeft = workingDaysBetween(today, after, calendar) ?? 0;
  const weeks = when?.weeks.p50 ?? null;
  // The last day of the week before the one it ends in.
  const before = weeks === null ? null : addDays(today, 7 * (weeks - 1) - 1);
  const late = before !== null && (before >= quarter.end || daysLeft === 0);
  return {
    storiesLeft,
    daysLeft,
    quarterEnd: quarter.end,
    until: late && weeks !== null ? lastWorkday(today, weeks, calendar) : null,
  };
}
