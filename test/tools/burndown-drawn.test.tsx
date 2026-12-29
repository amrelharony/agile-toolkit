import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BurnHill, burnHill, HILL } from "@/app/(tools)/burndown/burn-hill";
import { DoneTube, LeftTube } from "@/app/(tools)/burndown/day-tube";
import { ScopePiles, scopePiles } from "@/app/(tools)/burnup/scope-piles";
import { burnSeries, burnStatus } from "@/lib/sprints/burn";
import type { Sprint, SprintSeries } from "@/lib/stores/workspace-types";

/** What Burndown's and Burnup's pictures work out from the burn. */

const SPRINT: Sprint = {
  id: "s1",
  name: "Sprint 7",
  startDate: "2026-10-05",
  endDate: "2026-10-15",
  pointsPlanned: 40,
  status: "active",
};
const burnOf = (days: SprintSeries["days"], today: string, over: Partial<Sprint> = {}) => {
  const sprint = { ...SPRINT, ...over };
  // No calendar: every day counts, so the ideal is one straight line.
  const burn = burnSeries({ sprint, series: { id: "s1", days }, stories: [], today });
  return { burn, status: burnStatus(burn, sprint) };
};
const hillOf = (way: "down" | "up", ...args: Parameters<typeof burnOf>) => {
  const { burn, status } = burnOf(...args);
  return burnHill(burn, status, way);
};
/** A day's place from left to right: the last day is 10, the edge day 12. */
const dayAt = (day: number) => HILL.left + (day / 12) * (HILL.right - HILL.left);
const downAt = (points: number, most = 40) => HILL.ground - (points / most) * (HILL.ground - 15);
const upAt = (points: number, most = 40) => HILL.ground - (points / most) * (HILL.ground - 26);

describe("the verdict's hill", () => {
  it("puts Burndown's ball on today's points left, and the flag on the last day", () => {
    const hill = hillOf(
      "down",
      [
        { day: 0, remaining: 40 },
        { day: 1, remaining: 36 },
        { day: 2, remaining: 32 },
      ],
      "2026-10-07"
    );
    expect(hill.ball?.[0]).toBeCloseTo(dayAt(2));
    expect(hill.ball?.[1]).toBeCloseTo(downAt(32));
    expect(hill.sofar).toHaveLength(3);
    expect(hill.flag).toEqual([dayAt(10), HILL.ground]);
    // The ideal runs from the plan on day 0 to the ground at the flag.
    expect(hill.guide[0][1]).toBeCloseTo(downAt(40));
    expect(hill.guide[hill.guide.length - 1]).toEqual(hill.flag);
  });

  it("cuts a late finish at the picture's edge, on the same line", () => {
    const { burn, status } = burnOf(
      [
        { day: 0, remaining: 40 },
        { day: 1, remaining: 38 },
        { day: 2, remaining: 36 },
      ],
      "2026-10-07"
    );
    const hill = burnHill(burn, status, "down");
    const finish = status.projectedFinishDay as number;
    expect(finish).toBeGreaterThan(12);
    expect(hill.end).toBe("late");
    const [, edge] = hill.ahead;
    expect(edge[0]).toBeCloseTo(HILL.right);
    expect(edge[1]).toBeCloseTo(downAt(36 - (36 * (12 - 2)) / (finish - 2)));
  });

  it("climbs to the scope, a ledge with a step on the day it moved", () => {
    const hill = hillOf(
      "up",
      [
        { day: 0, completed: 0, scope: 40 },
        { day: 1, completed: 5 },
        { day: 2, completed: 10, scope: 50 },
      ],
      "2026-10-07"
    );
    expect(hill.ball?.[1]).toBeCloseTo(upAt(10, 50));
    expect(hill.guide.map((p) => p[0])).toEqual([dayAt(0), dayAt(2), dayAt(2), dayAt(12)]);
    expect(hill.guide[0][1]).toBeCloseTo(upAt(40, 50));
    expect(hill.guide[2][1]).toBeCloseTo(upAt(50, 50));
    expect(hill.flag[1]).toBeCloseTo(upAt(50, 50));
  });

  it("is done at the ground, and at the ledge", () => {
    const log = [
      { day: 0, remaining: 20 },
      { day: 3, remaining: 0 },
    ];
    expect(hillOf("down", log, "2026-10-08")).toMatchObject({ end: "done", ahead: [] });
    expect(hillOf("up", log, "2026-10-08").end).toBe("done");
  });

  it("waits at the top before the sprint, and shows no ball it can't place", () => {
    expect(hillOf("down", [], "2026-10-01").ball).toEqual([dayAt(0), downAt(40)]);
    expect(hillOf("up", [], "2026-10-01").ball).toEqual([dayAt(0), HILL.ground]);
    expect(hillOf("down", [], "2026-10-07").ball).toBeNull();
    expect(
      hillOf("down", [{ day: 0, remaining: 30 }], "2026-10-07", { status: "cancelled" }).ball
    ).toBeNull();
    const none = burnOf([], "2026-10-07", { pointsPlanned: 0 });
    for (const way of ["down", "up"] as const) {
      const { container } = render(<BurnHill {...none} way={way} />);
      expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    }
  });
});

describe("a day's tube", () => {
  const widths = (el: Element) =>
    Array.from(el.querySelectorAll<HTMLElement>("[style]"), (e) => e.style.width);

  it("lays out what is left, added, done and removed on the scale of the fullest day", () => {
    const { container } = render(<LeftTube max={40} left={30} done={6} added={10} removed={4} />);
    expect(widths(container)).toEqual(["50%", "25%", "15%", "10%"]);
    const all = container.querySelectorAll(".meter-fill");
    expect(all[1]).toHaveClass("bg-warning");
    expect(all[2]).toHaveClass("bg-success");
  });

  it("is as long as the scope, with what was removed after its end", () => {
    const { container } = render(<DoneTube max={40} scope={30} done={15} added={3} removed={10} />);
    expect(widths(container)).toEqual(["75%", "50%", "10%", "25%"]);
  });

  it("stays whole with nothing in it", () => {
    const { container } = render(
      <>
        <LeftTube max={0} left={0} done={0} added={0} removed={0} />
        <DoneTube max={0} scope={0} done={0} added={0} removed={0} />
      </>
    );
    expect(container.querySelectorAll(".meter-fill")).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});

describe("the scope's two piles", () => {
  const heights = (parts: { height: number }[]) => parts.map((p) => p.height);

  it("stacks what stayed, what was added and what was taken out on one scale", () => {
    const { before, after } = scopePiles(35, 38, 8, 5);
    const unit = 37 / 43;
    expect(heights(before)).toEqual([35 * unit]);
    expect(heights(after)).toEqual([30 * unit, 8 * unit, 5 * unit]);
    expect(after.map((p) => p.kind)).toEqual(["kept", "added", "removed"]);
    // Each part stands on the one before it.
    expect(after[1].top + after[1].height).toBeCloseTo(after[0].top);
  });

  it("keeps a thin part to be seen, and an empty scope empty", () => {
    expect(scopePiles(400, 401, 1, 0).after[1].height).toBe(2);
    expect(scopePiles(0, 0, 0, 0)).toEqual({ before: [], after: [] });
    const { container } = render(<ScopePiles initial={0} now={0} added={5} removed={5} />);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
});
