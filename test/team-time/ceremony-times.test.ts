/**
 * The ceremonies as Team Time counts who they reach outside their hours: on
 * days the team works, as the calendar file and the next-ceremony card have
 * them. A Sunday-to-Thursday team was shown a Daily Scrum on a Friday.
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_CADENCE, type CeremonyCadence } from "@/lib/sprints/cadence";
import { ceremonyTimes } from "@/lib/team-time/model";

/** Thursday 17 December 2026, 20:00: every ceremony of the day is over. */
const THURSDAY = new Date("2026-12-17T20:00:00Z");
const next = (over: Partial<CeremonyCadence>, now = THURSDAY) =>
  Object.fromEntries(
    ceremonyTimes({ ...DEFAULT_CADENCE, ...over }, now, "UTC").map((c) => [
      c.kind,
      c.start.slice(0, 10),
    ])
  );

const FRIDAY = "2026-12-18";
const SUNDAY = "2026-12-20";
const sundayToThursday = [0, 1, 2, 3, 4];

describe("ceremonyTimes", () => {
  it("is on Friday for a team that hasn't said which days it works", () => {
    expect(next({})).toMatchObject({ daily: FRIDAY, planning: FRIDAY, review: FRIDAY });
  });

  it("waits for the next day the team works", () => {
    const week = { workingDays: sundayToThursday, dailyWeekdays: [0, 1, 2, 3, 4, 5] };
    expect(next(week)).toMatchObject({ daily: SUNDAY, planning: SUNDAY, retro: SUNDAY });
    // A holiday is a day off too.
    expect(next({ ...week, holidays: [SUNDAY] })).toMatchObject({ daily: "2026-12-21" });
  });

  it("has no refinement on a day the team is off all year", () => {
    const refinement = { weekday: 5, time: "11:00" };
    expect(next({ refinement })).toMatchObject({ refinement: FRIDAY });
    expect(next({ refinement, workingDays: sundayToThursday })).not.toHaveProperty("refinement");
  });
});
