import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ProductMetric } from "@/lib/stores/workspace-types";
import { LadderCard } from "@/app/(tools)/ebm-dashboard/ladder";
import { MeasureNumbers } from "@/app/(tools)/ebm-dashboard/measure-numbers";
import { EbmRadar } from "@/app/(tools)/ebm-dashboard/radar";
import { ReviewRose, rosePoint } from "@/app/(tools)/ebm-dashboard/rose";
import { measureTrack } from "@/app/(tools)/ebm-dashboard/track";

const measure = (
  values: number[],
  target: number | undefined,
  over: Partial<ProductMetric> = {}
): ProductMetric => ({
  id: "metric_a",
  name: "Weekly teams",
  direction: "increase",
  target,
  readings: values.map((value, i) => ({ id: `r${i}`, date: `2026-11-0${i + 1}`, value })),
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...over,
});

describe("a point of the compass rose", () => {
  /** How far out the painted part reaches, along axis `i`. */
  const reach = (i: number, score: number) => {
    const { halves, at } = rosePoint(100, 100, 80, i, score);
    const ends = halves.join("L").match(/-?[\d.]+ -?[\d.]+/g) ?? [];
    const out = ends.map((p) => {
      const [x, y] = p.split(" ").map(Number);
      return [100 - y, x - 100, y - 100, 100 - x][i];
    });
    return { far: Math.max(0, ...out), at };
  };

  it("is painted from the middle out to its score, whichever way it points", () => {
    for (const i of [0, 1, 2, 3]) {
      expect(reach(i, 0.1).far).toBeCloseTo(8, 1);
      expect(reach(i, 0.47).far).toBeCloseTo(37.6, 1);
      expect(reach(i, 1).far).toBeCloseTo(80, 1);
    }
    expect(reach(1, 0.5).at).toEqual([140, 100]);
  });

  it("has no paint at zero, and never paints past its tip", () => {
    expect(rosePoint(100, 100, 80, 0, 0).halves).toEqual(["", ""]);
    expect(reach(2, 1.4).far).toBeCloseTo(80, 1);
    expect(reach(2, -1).far).toBe(0);
  });

  it("stands in dashes and without a score while its area isn't measured", () => {
    const { container } = render(
      <TooltipProvider>
        <EbmRadar scores={{ "current-value": 0, "time-to-market": 0.48 }} />
      </TooltipProvider>
    );
    const svg = container.querySelector("svg[viewBox='0 0 356 284']")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    const dashed = (area: string) =>
      svg.querySelector(`[data-point="${area}"] path[stroke-dasharray]`) !== null;
    expect(dashed("current-value")).toBe(false);
    expect(dashed("time-to-market")).toBe(false);
    expect(dashed("unrealized-value")).toBe(true);
    expect(dashed("ability-to-innovate")).toBe(true);
    const scores = Array.from(svg.querySelectorAll("text:not([data-area])"));
    expect(scores.map((t) => t.textContent)).toEqual(["0%", "48%"]);
  });

  it("is drawn small beside a past review, also one with no score at all", () => {
    const { container } = render(<ReviewRose scores={{}} focus="time-to-market" />);
    expect(container.querySelectorAll("path[stroke-dasharray]")).toHaveLength(4);
    expect(container.firstElementChild).toHaveAttribute("data-focus", "time-to-market");
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });
});

describe("a measure's way to its target", () => {
  it("runs from the start to the target, whichever way is better", () => {
    expect(measureTrack(measure([18, 24, 31], 40))).toMatchObject({ start: 0, target: 1 });
    expect(measureTrack(measure([18, 24, 31], 40))?.now).toBeCloseTo(13 / 22);
    expect(measureTrack(measure([6.5, 4.9], 3, { direction: "decrease" }))?.now).toBeCloseTo(
      1.6 / 3.5
    );
  });

  it("goes on past the target, and back past the start", () => {
    const past = measureTrack(measure([18, 62], 40))!;
    expect(past).toMatchObject({ start: 0, now: 1, target: 0.5, walked: [0, 1] });
    const worse = measureTrack(measure([20, 10], 40))!;
    expect(worse).toMatchObject({ now: 0, target: 1, walked: null });
    expect(worse.start).toBeCloseTo(1 / 3);
  });

  it("is all there when it started at the target or past it, until it falls back", () => {
    expect(measureTrack(measure([3, 3], 3))).toEqual({
      start: 1,
      now: 1,
      target: 1,
      walked: [0, 1],
    });
    const down = { direction: "decrease" as const, baseline: 5 };
    expect(measureTrack(measure([8], 10, down))?.walked).toEqual([0, 0.4]);
    expect(measureTrack(measure([12], 10, down))?.walked).toBeNull();
  });

  it("is not drawn without a target or a reading", () => {
    expect(measureTrack(measure([12], undefined))).toBeNull();
    expect(measureTrack(measure([], 12))).toBeNull();
    const { container } = render(<MeasureNumbers metric={measure([12], undefined)} />);
    expect(container.querySelector("[data-way]")).toBeNull();
    expect(container).toHaveTextContent("Target not set");
    expect(container).toHaveTextContent("Progress: not measured");
  });

  it("paints as much of the tube as the words say", () => {
    const { container } = render(<MeasureNumbers metric={measure([18, 24, 31], 40)} />);
    const walked = container.querySelector<HTMLElement>("[data-walked]")!;
    expect(parseFloat(walked.style.width)).toBeCloseTo(59.09, 1);
    expect(container).toHaveTextContent(
      "59% of the way to the target, from 18 (the first reading)"
    );
  });
});

describe("the mountain beside the goals", () => {
  const marks = (ladder: Parameters<typeof LadderCard>[0]["ladder"]) => {
    const { container } = render(<LadderCard ladder={ladder} onSave={() => {}} />);
    return Array.from(container.querySelectorAll("[data-slice] [data-set]")).map((el) =>
      el.getAttribute("data-set")
    );
  };

  it("has a flag, a camp and boots only for the goals that are written", () => {
    // Drawn twice: above the words on a phone, beside them on a wide page.
    expect(marks({ strategic: null, intermediate: null, tactical: null })).toEqual(
      Array(6).fill("false")
    );
    expect(
      marks({
        strategic: { goal: "Every team improves" },
        intermediate: null,
        tactical: { sprintId: "s", sprintName: "Sprint 9", goal: "Ship reminders" },
      })
    ).toEqual(["true", "false", "true", "true", "false", "true"]);
  });
});
