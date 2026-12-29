import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SprintDays, sprintDayMarks } from "@/components/sprints/sprint-days";
import type { Sprint } from "@/lib/stores/workspace-types";

const sprint = (over: Partial<Sprint> = {}): Sprint =>
  ({
    id: "s1",
    name: "Sprint 1",
    startDate: "2026-12-23",
    endDate: "2027-01-06",
    status: "active",
    ...over,
  }) as Sprint;

describe("the sprint as a ruler", () => {
  it("stands today on its own day, with the days behind it painted and a flag on the last", () => {
    expect(sprintDayMarks(sprint(), "2026-12-28")).toEqual({
      length: 14,
      marks: [
        { kind: "range", from: 0, to: 5 },
        { kind: "flag", at: 14 },
        { kind: "now", at: 5 },
      ],
    });
  });

  it("paints nothing on the first day and everything on the last", () => {
    expect(sprintDayMarks(sprint(), "2026-12-23")?.marks).toEqual([
      { kind: "flag", at: 14 },
      { kind: "now", at: 0 },
    ]);
    expect(sprintDayMarks(sprint(), "2027-01-06")?.marks).toContainEqual({
      kind: "range",
      from: 0,
      to: 14,
    });
  });

  it("leaves today off before the sprint, after it and once it's closed", () => {
    const flagOnly = [{ kind: "flag", at: 14 }];
    expect(sprintDayMarks(sprint({ status: "planned" }), "2026-12-20")?.marks).toEqual(flagOnly);
    expect(sprintDayMarks(sprint(), "2027-01-09")?.marks).toEqual(flagOnly);
    expect(sprintDayMarks(sprint({ status: "completed" }), "2026-12-28")?.marks).toEqual(flagOnly);
  });

  it("rules a mark a day, and none when they would stand too close", () => {
    const marks = (s: Sprint) =>
      render(<SprintDays sprint={s} today="2026-12-28" />).container.querySelectorAll(
        "[data-ruler] svg:first-of-type path"
      ).length;
    // The line itself, then a mark at each end of every day.
    expect(marks(sprint())).toBeGreaterThanOrEqual(1 + 15);
    expect(marks(sprint({ endDate: "2027-03-23" }))).toBeLessThan(8);
  });

  it("is decorative: the day is written beside it", () => {
    const { container } = render(<SprintDays sprint={sprint()} today="2026-12-28" />);
    expect(container.querySelector("[data-ruler]")).toHaveAttribute("aria-hidden", "true");
  });
});
