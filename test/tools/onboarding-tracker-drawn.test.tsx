import { describe, expect, it } from "vitest";
import { layoutJourney, type JourneyStop } from "@/app/(tools)/onboarding-tracker/journey";

/** Where a new joiner's milestones stand on their line of days. */

const PLAN = [3, 7, 14, 30, 60, 90];
const stops = (days: number[], state: JourneyStop["state"] = "later"): JourneyStop[] =>
  days.map((day) => ({ day, state }));

describe("a new joiner's line of days", () => {
  it("stands each flag, and today, at its share of the days", () => {
    const line = layoutJourney(800, stops(PLAN), 45)!;
    const at = (day: number) => line.flags.find((f) => f.day === day)!.x;
    const start = 6;
    expect(at(90)).toBeCloseTo(line.end);
    expect((at(30) - start) / (at(90) - start)).toBeCloseTo(1 / 3);
    expect((line.now!.x - start) / (at(90) - start)).toBeCloseTo(0.5);
    expect(line.now!.beyond).toBe(false);
    expect(line.rows).toBe(1);
    expect(line.labels.map((l) => l.text).sort()).toEqual([
      "14",
      "3",
      "30",
      "60",
      "7",
      "90",
      "today",
    ]);
  });

  it("flies crowded flags one above the other, and drops the days with no room", () => {
    const line = layoutJourney(200, stops(PLAN), 5)!;
    expect(line.rows).toBeGreaterThan(1);
    for (const a of line.flags)
      for (const b of line.flags)
        if (a !== b && a.row === b.row) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(16);
    const labels = [...line.labels].sort((a, b) => a.x - b.x);
    expect(labels.some((l) => l.text === "today")).toBe(true);
    for (let i = 1; i < labels.length; i++)
      expect(labels[i].x - labels[i - 1].x).toBeGreaterThan(
        ((labels[i].text.length + labels[i - 1].text.length) * 7) / 2
      );
  });

  it("runs on to today a little past the last target, and points on when it is far past", () => {
    const soon = layoutJourney(800, stops(PLAN, "done"), 95)!;
    expect(soon.now!.x).toBeCloseTo(soon.end);
    expect(soon.flags[5].x).toBeLessThan(soon.end);
    const long = layoutJourney(800, stops(PLAN, "done"), 400)!;
    expect(long.now).toEqual({ x: long.end, beyond: true });
    expect(long.flags[5].x).toBeCloseTo(6 + (long.end - 6) / 1.3);
  });

  it("has no today before the first day, or without one", () => {
    expect(layoutJourney(800, stops(PLAN), -3)!.now).toBeNull();
    expect(layoutJourney(800, stops(PLAN), null)!.now).toBeNull();
    expect(layoutJourney(800, stops(PLAN), 0)!.now!.x).toBe(6);
  });

  it("shares a flag between milestones of one day, in the state that asks for more", () => {
    const line = layoutJourney(
      800,
      [
        { day: 7, state: "done" },
        { day: 7, state: "overdue" },
        { day: 0, state: "later" },
        { day: 30, state: "next" },
      ],
      10
    )!;
    expect(line.flags.map((f) => [f.day, f.state])).toEqual([
      [7, "overdue"],
      [30, "next"],
    ]);
  });

  it("draws nothing with no target or no width", () => {
    expect(layoutJourney(800, [], 5)).toBeNull();
    expect(layoutJourney(800, stops([0]), 5)).toBeNull();
    expect(layoutJourney(0, stops(PLAN), 5)).toBeNull();
  });
});
