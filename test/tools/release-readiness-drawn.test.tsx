import { describe, expect, it } from "vitest";
import { labelOf, layoutDays, type DayLineLayout } from "@/app/(tools)/release-readiness/day-line";
import type { Release } from "@/lib/stores/workspace-types";

/** Where a release's days stand on its drawn line. */

const release = (over: Partial<Release>): Release => ({
  id: "r",
  name: "v1",
  plannedDate: "2026-11-20",
  status: "shipped",
  gates: {},
  ...over,
});

const post = (line: DayLineLayout, word: string) =>
  line.posts.find((p) => labelOf(p.kinds).toLowerCase().includes(word))!;

function apart(line: DayLineLayout, width: number) {
  for (const a of line.posts) {
    expect(a.left).toBeGreaterThanOrEqual(0);
    expect(a.left + a.width).toBeLessThanOrEqual(width);
    for (const b of line.posts) {
      if (a === b) continue;
      if (a.row === b.row)
        expect(a.left + a.width <= b.left || b.left + b.width <= a.left).toBe(true);
      if (b.row >= a.row) expect(b.x > a.left && b.x < a.left + a.width).toBe(false);
    }
  }
}

describe("a release's day line", () => {
  it("draws a late ship as many ticks past its plan as it was days late", () => {
    const line = layoutDays(release({ shippedDate: "2026-11-24" }), "2026-12-28", 580)!;
    const tick = line.ticks[1] - line.ticks[0];
    expect(post(line, "shipped").x - post(line, "planned").x).toBeCloseTo(4 * tick);
    expect(line.gap).toMatchObject({ late: true, from: post(line, "planned").x });
    // Four days don't fill the line: it shows two weeks at least.
    expect(tick).toBeCloseTo(560 / 14);
    apart(line, 580);
  });

  it("puts an early ship before the plan, and one on the day on the same post", () => {
    const early = layoutDays(release({ shippedDate: "2026-11-18" }), "2026-12-28", 580)!;
    expect(post(early, "shipped").x).toBeLessThan(post(early, "planned").x);
    expect(early.gap?.late).toBe(false);
    const same = layoutDays(release({ shippedDate: "2026-11-20" }), "2026-12-28", 580)!;
    expect(same.posts.map((p) => p.kinds)).toEqual([["planned", "shipped"]]);
    expect(same.gap).toBeNull();
  });

  it("shows today while it is planned, and only what is known of a rollback", () => {
    const ahead = layoutDays(release({ status: "planning" }), "2026-11-10", 580)!;
    expect(ahead.posts.map((p) => p.kinds)).toEqual([["today"], ["planned"]]);
    expect(ahead.gap).toBeNull();
    const overdue = layoutDays(release({ status: "planning" }), "2026-11-23", 580)!;
    expect(overdue.gap?.late).toBe(true);
    const back = release({ status: "rolled_back", shippedDate: "2026-11-20" });
    expect(layoutDays(back, "2026-12-28", 580)!.posts).toHaveLength(1);
    const dated = layoutDays({ ...back, rolledBackAt: "2026-11-21" }, "2026-12-28", 580)!;
    expect(dated.posts.map((p) => p.kinds)).toEqual([["planned", "shipped"], ["back"]]);
  });

  it("keeps its words apart on a phone, with a plan that moved and a day between each", () => {
    const line = layoutDays(
      release({
        plannedDate: "2026-11-21",
        plans: [
          { date: "2026-11-20", on: "2026-11-01" },
          { date: "2026-11-21", on: "2026-11-10" },
        ],
        status: "rolled_back",
        shippedDate: "2026-11-22",
        rolledBackAt: "2026-11-23",
      }),
      "2026-12-28",
      300
    )!;
    expect(line.posts.map((p) => p.kinds[0])).toEqual(["first", "planned", "shipped", "back"]);
    apart(line, 300);
  });

  it("rules weeks over a long wait, and none where they would run together", () => {
    const months = layoutDays(release({ status: "planning" }), "2026-07-01", 580)!;
    expect(months.ticks.length).toBeGreaterThan(18);
    expect(months.ticks.length).toBeLessThan(24);
    const years = layoutDays(release({ status: "planning" }), "2023-07-01", 300)!;
    expect(years.ticks).toEqual([]);
  });

  it("draws nothing without a planned day, a ship day or a width", () => {
    expect(
      layoutDays(release({ plannedDate: "", shippedDate: "2026-11-20" }), "2026-12-28", 580)
    ).toBeNull();
    expect(layoutDays(release({}), "2026-12-28", 580)).toBeNull();
    expect(layoutDays(release({ shippedDate: "2026-11-20" }), "2026-12-28", 0)).toBeNull();
  });
});
