import { describe, expect, it } from "vitest";
import {
  countTop,
  crateLevels,
  fitColumns,
  layoutLine,
  runsThatMakeIt,
  type Post,
} from "@/app/(tools)/release-planner/planner-layout";

/** Where things stand in the Release Planner's drawings, worked out from the plan. */

describe("the chance as twenty runs", () => {
  it("draws none and all only where the page says 0% and 100%", () => {
    expect(runsThatMakeIt(0)).toBe(0);
    expect(runsThatMakeIt(0.004)).toBe(0);
    expect(runsThatMakeIt(0.01)).toBe(1);
    expect(runsThatMakeIt(0.28)).toBe(6);
    expect(runsThatMakeIt(0.5)).toBe(10);
    expect(runsThatMakeIt(0.99)).toBe(19);
    expect(runsThatMakeIt(1)).toBe(20);
  });
});

describe("the crate", () => {
  it("is as full as the share of the scope that can be committed to", () => {
    expect(crateLevels(150, 180, 200)).toEqual({ p85: 0.75, p50: 0.9, over: false });
    expect(crateLevels(0, 0, 200)).toEqual({ p85: 0, p50: 0, over: false });
    expect(crateLevels(250, 300, 200)).toEqual({ p85: 1, p50: 1, over: true });
  });
  it("has something to fill without a scope", () => {
    const open = crateLevels(60, 100, null);
    expect(open.p50).toBeCloseTo(1 / 1.2);
    expect(open.p85).toBeCloseTo(0.5);
    expect(crateLevels(0, 0, null)).toEqual({ p85: 0, p50: 0, over: false });
  });
});

describe("the calendar line", () => {
  const row = (pct: number, date: string) => ({ pct, date });
  const apart = (posts: Post[]) => {
    for (const a of posts)
      for (const b of posts) {
        if (a === b) continue;
        if (a.row === b.row) {
          expect(a.left + a.width <= b.left || b.left + b.width <= a.left).toBe(true);
        }
        // No post runs up through another's label.
        if (b.row >= a.row) expect(b.x > a.left && b.x < a.left + a.width).toBe(false);
      }
  };

  it("puts each date at its share of the time, those of one day on one post", () => {
    // 100 days, of which the first finish takes 50.
    const line = layoutLine(
      816,
      "2027-01-01",
      [row(50, "2027-02-20"), row(75, "2027-02-20"), row(85, "2027-03-17"), row(95, "2027-04-11")],
      "2027-02-20"
    )!;
    const at = (key: string) => line.posts.find((p) => p.pcts.join() === key)!.x;
    expect(at("50,75")).toBeCloseTo(8 + 800 * 0.5);
    expect(at("85")).toBeCloseTo(8 + 800 * 0.75);
    expect(at("95")).toBeCloseTo(808);
    expect(at("")).toBeCloseTo(8 + 800 * 0.5);
    expect(line.months.map((m) => m.label)).toEqual(["Feb", "Mar", "Apr"]);
    apart(line.posts);
  });

  it("keeps the labels apart on a phone, with dates a week from each other", () => {
    const line = layoutLine(
      276,
      "2027-01-04",
      [row(50, "2027-06-04"), row(75, "2027-06-11"), row(85, "2027-06-18"), row(95, "2027-06-25")],
      "2027-06-14"
    )!;
    expect(line.posts).toHaveLength(5);
    for (const p of line.posts) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left + p.width).toBeLessThanOrEqual(276);
    }
    apart(line.posts);
  });

  it("leaves the confidences that never finish past the end", () => {
    const line = layoutLine(
      500,
      "2027-01-04",
      [row(50, "2028-01-04"), row(75, ""), row(95, "")],
      null
    )!;
    expect(line.never).toEqual([75, 95]);
    expect(line.posts).toHaveLength(1);
    expect(line.posts[0].x).toBeCloseTo(line.end);
    expect(line.end).toBeLessThan(450);
    expect(line.months.some((m) => m.label === "2028")).toBe(false);
  });

  it("keeps the last date's label clear of the confidences that never finish", () => {
    for (const width of [276, 600]) {
      const line = layoutLine(
        width,
        "2027-01-04",
        [row(50, "2027-07-04"), row(75, ""), row(85, ""), row(95, "")],
        "2027-06-30"
      )!;
      // "75 · 85 · 95%" is written from the right edge, over the arrow.
      const never = width - 6 - 93;
      for (const p of line.posts) expect(p.left + p.width).toBeLessThan(never);
      expect(line.end).toBeGreaterThan(width / 2);
      apart(line.posts);
    }
  });

  it("draws nothing without a width or a date", () => {
    expect(layoutLine(0, "2027-01-04", [row(50, "2027-02-04")], null)).toBeNull();
    expect(layoutLine(500, "2027-01-04", [], null)).toBeNull();
    expect(layoutLine(500, "", [row(50, "2027-02-04")], null)).toBeNull();
  });
});

describe("columns of the past", () => {
  it("shows them all where they fit, else the latest", () => {
    expect(fitColumns(800, 8)).toEqual({ from: 0, each: 96 });
    expect(fitColumns(260, 40)).toEqual({ from: 20, each: 13 });
    expect(fitColumns(260, 1)).toEqual({ from: 0, each: 96 });
  });
  it("ends the scale on a round count", () => {
    expect(countTop([0, 0])).toBe(1);
    expect(countTop([7, 3])).toBe(8);
    expect(countTop([11])).toBe(12);
    expect(countTop([27])).toBe(30);
    expect(countTop([410])).toBe(500);
  });
});
