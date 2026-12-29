import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { flaggedDays } from "@/app/(tools)/vuln-burndown/charts";
import { FUSE, Fuse, fuseMarks } from "@/app/(tools)/vuln-burndown/fuse";
import type { VulnStatus } from "@/lib/stores/workspace-types";

const share = (x: number, end: number) => (x - FUSE.from) / (end - FUSE.from);

describe("the fuse of a deadline", () => {
  it("burns by the share of the days that has gone", () => {
    const m = fuseMarks(12, 30);
    expect(m.late).toBe(false);
    expect(share(m.now, FUSE.bomb)).toBeCloseTo(0.4);
    expect(m.deadline).toBeCloseTo(FUSE.bomb);
  });

  it("isn't late on the day of the deadline itself, like the words", () => {
    expect(fuseMarks(30, 30)).toMatchObject({ late: false, now: FUSE.bomb });
    expect(fuseMarks(31, 30).late).toBe(true);
  });

  it("measures by the age once it is late, with the deadline inside it", () => {
    const m = fuseMarks(210, 90);
    expect(m.now).toBeCloseTo(FUSE.end);
    expect(share(m.deadline, FUSE.end)).toBeCloseTo(90 / 210);
  });

  const state = (age: number, sla: number, status: VulnStatus) =>
    render(<Fuse age={age} sla={sla} status={status} />)
      .container.querySelector("svg")
      ?.getAttribute("data-fuse");

  it("is lit, gone, out or never lit by the status", () => {
    expect(state(3, 30, "open")).toBe("lit");
    expect(state(40, 30, "in_progress")).toBe("gone");
    expect(state(40, 30, "resolved")).toBe("out");
    expect(state(40, 30, "accepted")).toBe("unlit");
  });

  it("draws a day-old, a zero-day and a missing deadline without a broken line", () => {
    const { container } = render(
      <>
        <Fuse age={0} sla={1} status="open" />
        <Fuse age={0} sla={0} status="open" />
        <Fuse age={3} sla={undefined as unknown as number} status="open" />
      </>
    );
    expect(container.querySelectorAll("svg")).toHaveLength(2);
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });
});

describe("the flags on the chart", () => {
  const rows = (...totals: number[]) =>
    totals.map((n, i) => ({ date: `d${i}`, critical: 0, high: n, medium: 0, low: 0 }));

  it("marks the peak and the last day", () => {
    expect(flaggedDays(rows(1, 6, 4, 3, 3, 2))).toEqual([
      { date: "d1", count: 6, side: "right" },
      { date: "d5", count: 2, side: "left" },
    ]);
  });

  it("marks one day when the last is the peak, or stands too near it", () => {
    expect(flaggedDays(rows(1, 2, 3))).toEqual([{ date: "d2", count: 3, side: "left" }]);
    expect(flaggedDays(rows(1, 1, 1, 1, 1, 1, 1, 1, 1, 5, 4))).toEqual([
      { date: "d9", count: 5, side: "left" },
    ]);
  });

  it("marks nothing without a range or without anything open", () => {
    expect(flaggedDays(rows(4))).toEqual([]);
    expect(flaggedDays(rows(0, 0, 0))).toEqual([]);
  });
});
