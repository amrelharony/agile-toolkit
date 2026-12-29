/** Product Goal's drawings: the trail's days stand where they fall, and each check shows its answer. */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CheckList } from "@/app/(tools)/product-goal/check-list";
import { GoalTrail, trailOf } from "@/app/(tools)/product-goal/goal-trail";
import type { ProductGoal } from "@/lib/stores/workspace-types";

const way = (createdAt: string, targetDate: string | undefined, today: string) =>
  trailOf({ createdAt, targetDate }, today);

describe("the way to the target", () => {
  it("puts today where it falls between the first day and the target", () => {
    const trail = way("2026-10-01", "2026-12-10", "2026-10-15");
    expect(trail).toMatchObject({ start: 0, target: 1 });
    expect(trail?.today).toBeCloseTo(14 / 70);
    // The first of November and of December.
    expect(trail?.posts).toHaveLength(2);
    expect(trail?.posts[0]).toBeCloseTo(31 / 70);
  });

  it("goes on from the flag once the target has passed", () => {
    const trail = way("2026-10-01", "2026-10-11", "2026-10-21");
    expect(trail).toMatchObject({ start: 0, target: 0.5, today: 1 });
  });

  it("holds a target from before the goal was written", () => {
    expect(way("2026-10-11", "2026-10-01", "2026-10-21")).toMatchObject({
      target: 0,
      start: 0.5,
      today: 1,
    });
  });

  it("marks the years on a long way, and draws nothing without a way", () => {
    expect(way("2024-08-01", "2029-06-01", "2026-12-28")?.posts).toHaveLength(5);
    expect(way("2026-10-01", undefined, "2026-10-15")).toBeNull();
    expect(way("2026-10-01", "2026-10-01", "2026-10-01")).toBeNull();
    expect(way("no day", "2026-10-01", "2026-10-01")).toBeNull();
  });

  const goal: ProductGoal = {
    id: "goal_a",
    statement: "A goal",
    measures: [],
    status: "active",
    targetDate: "2026-12-10",
    createdAt: "2026-10-01",
    updatedAt: "2026-10-01",
  };

  it("dots the days nobody walked, and none once the target has passed", () => {
    const dotted = (createdAt: string, today: string) => {
      const { container, unmount } = render(
        <GoalTrail goal={{ ...goal, createdAt }} today={today} />
      );
      const n = container.querySelectorAll("[stroke-dasharray]").length;
      unmount();
      return n;
    };
    expect(dotted("2026-10-01", "2026-10-15")).toBe(1);
    expect(dotted("2026-10-01", "2027-01-15")).toBe(0);
    // Written months after its own day: the posts between still stand on a way.
    expect(dotted("2027-12-01", "2027-12-28")).toBe(1);
  });

  it("is hidden from readers", () => {
    const { container } = render(<GoalTrail goal={goal} today="2026-10-15" />);
    expect(container.querySelector("[data-trail]")).toHaveAttribute("aria-hidden", "true");
    expect(container.textContent).toBe("");
  });
});

describe("the check list", () => {
  it("ticks a box only for a question that is met", () => {
    const check = (id: "outcome" | "single" | "vision", met: boolean | null) => ({
      id,
      label: id,
      hint: "A hint",
      met,
    });
    const { container } = render(
      <CheckList
        title="Check list"
        checks={[check("outcome", true), check("single", false), check("vision", null)]}
      />
    );
    expect(
      Array.from(container.querySelectorAll("[data-tick]"), (b) => b.getAttribute("data-tick"))
    ).toEqual(["done", "open", "open"]);
    expect(Array.from(container.querySelectorAll(".sr-only"), (w) => w.textContent)).toEqual([
      "Looks met.",
      "Not yet.",
      "Your call.",
    ]);
  });
});
