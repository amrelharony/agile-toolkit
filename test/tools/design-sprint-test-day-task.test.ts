import { describe, it, expect } from "vitest";
import { designSprintDates } from "@/lib/design-sprint/day";
import { DEFAULT_DESIGN_SPRINT_TASKS, newDesignSprintPlan } from "@/lib/design-sprint/plan";

/**
 * Audit V3 T073: day 2's recruiting task named Friday's test, but the Test
 * day is the fifth working day from the start date (a Tuesday start tests on
 * the Monday after), and the start date can change later. The task names the
 * day by its number instead, which the timeline dates.
 */
const WEEKDAYS = /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/;

describe("Design Sprint: the recruiting task", () => {
  it("names the test day by its number, never a weekday", () => {
    // A Tuesday 15 Dec start tests on Monday 21 Dec.
    expect(designSprintDates("2026-12-15")[4]).toBe("2026-12-21");
    const plan = newDesignSprintPlan({ name: "x", startDate: "2026-12-15" }, { newId: () => "id" });
    const recruit = plan.days[1].tasks.find((t) => /recruit/i.test(t.text));
    expect(recruit?.text).toBe("Recruit users for the test on day 5");
    for (const tasks of Object.values(DEFAULT_DESIGN_SPRINT_TASKS)) {
      for (const text of tasks) expect(text).not.toMatch(WEEKDAYS);
    }
  });
});
