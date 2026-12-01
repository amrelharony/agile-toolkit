/**
 * A community's rhythm: how often it meets, from which day. The days it meets
 * are counted from that first day every time (never from the last one
 * worked out), so a monthly community that starts on the 31st meets on the
 * last day of a shorter month and goes back to the 31st after it.
 *
 * Pure and server-safe: days are "YYYY-MM-DD" strings, read in UTC.
 */

import type { CommunityCadence, PracticeCommunity } from "@/lib/stores/workspace-types";
import { isDay } from "./model";

/** About how many days apart the meetings are, for "late" checks. */
export const CADENCE_DAYS: Readonly<Record<CommunityCadence, number>> = {
  weekly: 7,
  fortnightly: 14,
  monthly: 30,
  quarterly: 91,
};

/** The most days a step can take, so a jump toward today never passes it. */
const JUMP_DAYS: Readonly<Record<CommunityCadence, number>> = {
  weekly: 7,
  fortnightly: 14,
  monthly: 31,
  quarterly: 92,
};

const DAY_MS = 86_400_000;
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);

/** The day `months` calendar months after `from`, kept to the last day of a shorter month. */
function addMonths(from: string, months: number): string {
  const d = toDate(from);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return toDay(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last))));
}

/** The `n`th meeting day counted from the first (`n` = 0 is the first). */
export function meetingDay(from: string, every: CommunityCadence, n: number): string {
  if (every === "weekly") return toDay(new Date(toDate(from).getTime() + n * 7 * DAY_MS));
  if (every === "fortnightly") return toDay(new Date(toDate(from).getTime() + n * 14 * DAY_MS));
  return addMonths(from, every === "monthly" ? n : n * 3);
}

/** The most meeting days walked through to reach today (about 190 years of weeks). */
const WALK_MAX = 10_000;

/**
 * The next `count` days the community meets, today included, from its
 * rhythm; none without one, or before today is known (`today` empty while
 * a page prerenders).
 */
export function nextSessionDays(
  cadence: PracticeCommunity["cadence"],
  today: string,
  count = 3
): string[] {
  if (!cadence || !isDay(cadence.from) || !isDay(today) || count <= 0) return [];
  const out: string[] = [];
  // Jump close to today first (never past it: a month counts as its longest), then walk.
  const gap = Math.max(
    0,
    Math.floor((toDate(today).getTime() - toDate(cadence.from).getTime()) / DAY_MS)
  );
  let n = Math.max(0, Math.floor(gap / JUMP_DAYS[cadence.every]) - 1);
  for (let steps = 0; out.length < count && steps < WALK_MAX; steps++, n++) {
    const day = meetingDay(cadence.from, cadence.every, n);
    if (day >= today) out.push(day);
  }
  return out;
}
