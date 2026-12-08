/**
 * "Add the next six sessions to your calendar": the community's next six
 * meeting days as six single timed entries in one iCalendar file
 * (lib/sprints/ics), for every rhythm. No entry repeats on its own: a weekly
 * repeat would write a series with no end. Times are the browser's local
 * times, as the sprint calendar's are.
 *
 * Loaded by the page on first use (it brings the iCalendar writer).
 */

import { UID_DOMAIN, icsFile, uidPart, type CalendarEntry } from "@/lib/sprints/ics";
import type { PracticeCommunity } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { nextSessionDays } from "./cadence";

/** How many meetings the file holds. */
export const CALENDAR_SESSIONS = 6;

/** A meeting's length when the rhythm names none. */
export const DEFAULT_MINUTES = 60;

/** The community's next six meetings as calendar entries; none without a rhythm and a time. */
export function communityCalendarEntries(
  c: Pick<PracticeCommunity, "id" | "name" | "cadence">,
  today: string,
  origin: string
): CalendarEntry[] {
  const cadence = c.cadence;
  if (!cadence?.time) return [];
  const [hh, mm] = cadence.time.split(":").map(Number);
  const minutes = cadence.minutes ?? DEFAULT_MINUTES;
  const base = origin.trim().replace(/\/+$/, "") || `https://${UID_DOMAIN}`;
  const url = `${base}/community-of-practice?community=${encodeURIComponent(c.id)}`;
  // A calendar title stays short; the description says the rest.
  const name = cutText(c.name.replace(/\s+/g, " ").trim(), 100).trimEnd();
  return nextSessionDays(cadence, today, CALENDAR_SESSIONS).map((day) => {
    const [y, m, d] = day.split("-").map(Number);
    const start = new Date(y, m - 1, d, hh, mm);
    return {
      uid: `community-${uidPart(c.id)}-${day}@${UID_DOMAIN}`,
      when: { type: "timed", start, end: new Date(start.getTime() + minutes * 60_000) },
      summary: `${name} session`,
      description: `A session of ${name}. Topics and notes are in the Community of Practice Kit.`,
      url,
    };
  });
}

/** The file's text, or null when there is nothing to put in it. */
export function communityCalendar(
  c: Pick<PracticeCommunity, "id" | "name" | "cadence">,
  today: string,
  origin: string,
  now: Date
): string | null {
  const entries = communityCalendarEntries(c, today, origin);
  return entries.length > 0 ? icsFile(entries, now) : null;
}
