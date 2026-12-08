// @vitest-environment node
/**
 * A community's rhythm (lib/community/cadence) and its calendar file
 * (lib/community/calendar): meeting days counted from the first one every
 * time, a month kept to its last day, the next three from today, and six
 * single timed entries with no repeat rule, for every rhythm.
 */

import { describe, expect, it } from "vitest";
import { meetingDay, nextSessionDays } from "@/lib/community/cadence";
import {
  CALENDAR_SESSIONS,
  communityCalendar,
  communityCalendarEntries,
} from "@/lib/community/calendar";
import { COMMUNITY_CADENCES } from "@/lib/stores/workspace-types";

describe("meeting days", () => {
  it("steps by week, fortnight, month and quarter from the first day", () => {
    expect(meetingDay("2026-01-05", "weekly", 2)).toBe("2026-01-19");
    expect(meetingDay("2026-01-05", "fortnightly", 2)).toBe("2026-02-02");
    expect(meetingDay("2026-01-31", "monthly", 1)).toBe("2026-02-28");
    expect(meetingDay("2026-01-31", "monthly", 2)).toBe("2026-03-31");
    expect(meetingDay("2026-11-30", "quarterly", 1)).toBe("2027-02-28");
    expect(meetingDay("2024-01-31", "monthly", 1)).toBe("2024-02-29");
  });

  it("gives the next three from today, today included", () => {
    const cadence = { every: "monthly" as const, from: "2026-01-15" };
    expect(nextSessionDays(cadence, "2026-11-15")).toEqual([
      "2026-11-15",
      "2026-12-15",
      "2027-01-15",
    ]);
    expect(nextSessionDays(cadence, "2026-11-16")).toEqual([
      "2026-12-15",
      "2027-01-15",
      "2027-02-15",
    ]);
    // Before the first meeting: the first ones.
    expect(nextSessionDays({ every: "weekly", from: "2027-01-04" }, "2026-11-20", 2)).toEqual([
      "2027-01-04",
      "2027-01-11",
    ]);
    // Long ago: still exact.
    expect(nextSessionDays({ every: "monthly", from: "1990-01-31" }, "2026-02-01", 1)).toEqual([
      "2026-02-28",
    ]);
    expect(nextSessionDays({ every: "weekly", from: "1990-01-01" }, "2026-11-20", 1)).toEqual([
      "2026-11-23",
    ]);
    expect(nextSessionDays(undefined, "2026-11-20")).toEqual([]);
    expect(nextSessionDays(cadence, "")).toEqual([]);
  });
});

describe("the calendar file", () => {
  const c = (every: (typeof COMMUNITY_CADENCES)[number], time?: string) => ({
    id: "cop_1",
    name: "Testing guild",
    cadence: { every, from: "2026-01-05", ...(time ? { time } : {}), minutes: 45 },
  });

  it.each(COMMUNITY_CADENCES)("holds six single entries with no repeat rule, %s", (every) => {
    const ics = communityCalendar(
      c(every, "12:30"),
      "2026-11-20",
      "https://example.test",
      new Date(Date.UTC(2026, 10, 20))
    );
    expect(ics).not.toBeNull();
    expect(ics!.match(/BEGIN:VEVENT/g)).toHaveLength(CALENDAR_SESSIONS);
    expect(ics).not.toContain("RRULE");
    expect(ics).toContain("SUMMARY:Testing guild session");
  });

  it("needs a time, and each entry lasts the meeting's minutes", () => {
    expect(communityCalendarEntries(c("weekly"), "2026-11-20", "")).toEqual([]);
    const [first] = communityCalendarEntries(c("weekly", "12:30"), "2026-11-20", "https://x.test/");
    expect(first.when.type).toBe("timed");
    if (first.when.type !== "timed") return;
    expect(first.when.start.getHours()).toBe(12);
    expect(first.when.start.getMinutes()).toBe(30);
    expect(first.when.end.getTime() - first.when.start.getTime()).toBe(45 * 60_000);
    expect(first.url).toBe("https://x.test/community-of-practice?community=cop_1");
  });
});
