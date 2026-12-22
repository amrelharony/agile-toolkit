import { describe, expect, it } from "vitest";
import {
  bufferPace,
  bufferPaceText,
  bufferRecord,
  bufferRecordText,
} from "@/lib/sprints/buffer-use";
import { interruptBufferStatus } from "@/lib/sprints/interrupts";
import type { InterruptItem, Sprint } from "@/lib/stores/workspace-types";

const sprint = (over: Partial<Sprint>): Sprint => ({
  id: "s",
  name: "Sprint",
  startDate: "2026-11-02",
  endDate: "2026-11-13",
  pointsPlanned: 30,
  status: "active",
  interruptBuffer: { points: 10 },
  ...over,
});
const item = (id: string, sprintId: string, size?: number): InterruptItem => ({
  id,
  sprintId,
  title: id,
  kind: "bug",
  size,
  emergency: false,
  loggedAt: "2026-11-03T09:00:00.000Z",
});

describe("bufferRecord", () => {
  const done = (used: number[]) => ({
    sprints: used.map((_, i) =>
      sprint({
        id: `d${i}`,
        status: "completed",
        startDate: `2026-0${i + 1}-05`,
        endDate: `2026-0${i + 1}-16`,
      })
    ),
    items: used.flatMap((u, i) => (u > 0 ? [item(`i${i}`, `d${i}`, u)] : [])),
  });

  it("says how often the average would have held, and the size that holds in most", () => {
    const { sprints, items } = done([2, 8, 1, 3, 9]);
    const r = bufferRecord(sprints, items);
    expect(r).toEqual({
      sprints: 5,
      average: { points: 4.6, held: 3 },
      safer: { points: 8, held: 4 },
    });
    expect(bufferRecordText(r!)).toBe(
      "The last 5 sprints needed 4.6 points on average. That much would have been enough in 3 of 5; 8 points in 4 of 5."
    );
  });

  it("counts a quiet sprint that kept a buffer as zero, and only the latest six", () => {
    expect(bufferRecord(...args(done([6, 0])))?.average).toEqual({ points: 3, held: 1 });
    expect(bufferRecord(...args(done([50, 1, 1, 1, 1, 1, 1])))).toEqual({
      sprints: 6,
      average: { points: 1, held: 6 },
      safer: null,
    });
  });

  it("leaves out a sprint whose interrupts were never sized", () => {
    const { sprints, items } = done([6, 0]);
    expect(bufferRecord(sprints, [...items, item("u", "d1")])).toMatchObject({
      sprints: 1,
      average: { points: 6 },
    });
  });

  it("has nothing to say without a finished sprint that was interrupted", () => {
    expect(bufferRecord([sprint({})], [item("a", "s", 4)])).toBeNull();
    expect(bufferRecord(...args(done([0, 0])))).toBeNull();
    expect(bufferRecordText(bufferRecord(...args(done([4])))!)).toBe(
      "The last sprint needed 4 points."
    );
  });
});

const args = (d: { sprints: Sprint[]; items: InterruptItem[] }): [Sprint[], InterruptItem[]] => [
  d.sprints,
  d.items,
];

describe("bufferPace", () => {
  const s = sprint({});
  const pace = (sizes: number[], today: string) =>
    bufferPace(
      s,
      interruptBufferStatus(
        s,
        sizes.map((n, i) => item(`${i}`, "s", n))
      ),
      today
    );

  it("warns when the buffer goes much faster than the sprint, with the day it runs out", () => {
    const p = pace([4, 3], "2026-11-04"); // Wednesday, day 3 of 10: 7 of 10 points.
    expect(p).toMatchObject({ day: 3, days: 10, usedShare: 0.7, fast: true });
    // 7 points in 3 days: 10 points in 4.3, so during the fifth day, a Friday.
    expect(p?.runsOutOn).toBe("2026-11-06");
    expect(bufferPaceText(p!, (d) => d)).toBe(
      "Day 3 of 10: 70% of the buffer used with 30% of the sprint gone. At this pace it runs out on 2026-11-06. Agree with the Product Owner what can wait."
    );
  });

  it("stays calm at the same use late in the sprint", () => {
    const p = pace([4, 4], "2026-11-12");
    expect(p).toMatchObject({ day: 9, fast: false, runsOutOn: null });
    expect(bufferPaceText(p!, (d) => d)).toBe(
      "Day 9 of 10: 80% of the buffer used with 90% of the sprint gone."
    );
  });

  it("says nothing from one interrupt, once it is used up, or outside the sprint", () => {
    expect(pace([7], "2026-11-03")).toBeNull();
    expect(pace([6, 5], "2026-11-04")).toBeNull();
    expect(pace([4, 3], "2026-11-20")).toBeNull();
    expect(
      bufferPace(
        sprint({ interruptBuffer: undefined }),
        interruptBufferStatus(sprint({ interruptBuffer: undefined }), []),
        "2026-11-04"
      )
    ).toBeNull();
  });
});
