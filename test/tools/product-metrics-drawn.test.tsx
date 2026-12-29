/** Product Metrics' drawings: every band, bar and dot stands where its number says. */

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FunnelPiece, funnelBands } from "@/app/(tools)/product-metrics/funnel-picture";
import { NorthStarPanel, Sparkline } from "@/app/(tools)/product-metrics/views";
import { funnelView } from "@/lib/product-metrics/model";
import { AARRR_STAGES, type AarrrStage, type ProductMetric } from "@/lib/stores/workspace-types";

const NOW = "2026-11-01T00:00:00.000Z";
const metric = (over: Partial<ProductMetric>): ProductMetric => ({
  id: "metric_a",
  name: "Weekly teams",
  direction: "increase",
  readings: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});
const bandsOf = (counts: Partial<Record<AarrrStage, number>>) =>
  funnelBands(
    funnelView(
      AARRR_STAGES.filter((s) => counts[s] !== undefined).map((s) =>
        metric({
          id: `metric_${s}`,
          name: s,
          aarrr: s,
          readings: [{ id: `r_${s}`, date: "2026-12-01", value: counts[s] as number }],
        })
      )
    ).stages
  );
const widths = (counts: Partial<Record<AarrrStage, number>>) => bandsOf(counts).map((b) => b.width);

describe("the funnel", () => {
  it("makes every band as wide as its share of everyone acquired", () => {
    expect(
      widths({ acquisition: 4000, activation: 1400, retention: 700, referral: 120, revenue: 90 })
    ).toEqual([100, 35, 17.5, 3, 2.25]);
  });

  it("keeps a zero, a missing count and one over the top apart", () => {
    expect(widths({ acquisition: 100, retention: 40, referral: 0, revenue: 10 })).toEqual([
      100,
      null,
      40,
      0,
      10,
    ]);
    expect(widths({ acquisition: 10, activation: 20 })).toEqual([100, 100, null, null, null]);
    expect(widths({ acquisition: 0, activation: 0 })).toEqual([null, null, null, null, null]);
  });

  it("forks after Retention only when both spouts fit beside each other", () => {
    const centres = (referral: number, revenue: number) =>
      bandsOf({ acquisition: 100, activation: 100, retention: 100, referral, revenue }).map(
        (b) => b.centre
      );
    expect(centres(90, 95)).toEqual([50, 50, 50, 50, 50]);
    const bands = bandsOf({
      acquisition: 100,
      activation: 90,
      retention: 60,
      referral: 45,
      revenue: 30,
    });
    const [referral, revenue] = bands.slice(3);
    const edge = (b: (typeof bands)[number], side: number) =>
      b.centre + (side * (b.width as number)) / 2;
    expect(edge(referral, 1)).toBeLessThan(edge(revenue, -1));
    expect(edge(referral, -1)).toBeGreaterThanOrEqual(0);
    expect(edge(revenue, 1)).toBeLessThanOrEqual(100);
  });

  it("draws the band at its exact place, and drips only on the stage that leaks", () => {
    const bands = bandsOf({ acquisition: 100, activation: 35, retention: 30 });
    const { container } = render(<FunnelPiece bands={bands} index={1} leaks />);
    const bar = container.querySelector("[data-band=activation]");
    expect(bar).toHaveAttribute("x", "32.5");
    expect(bar).toHaveAttribute("width", "35");
    expect(container.querySelector("[data-drips]")).not.toBeNull();
    const sound = render(<FunnelPiece bands={bands} index={2} leaks={false} />);
    expect(sound.container.querySelector("[data-drips]")).toBeNull();
  });
});

describe("the North Star", () => {
  it("draws an arm for every input, and none without inputs", () => {
    const panel = (n: number) =>
      render(
        <NorthStarPanel
          northStar={metric({ role: "north-star" })}
          inputs={Array.from({ length: n }, (_, i) => metric({ id: `metric_${i}`, role: "input" }))}
          productGoal="A goal"
          readOnly
        />
      ).container.querySelector("[data-arms]");
    expect(panel(3)?.querySelectorAll("path")).toHaveLength(3);
    expect(panel(0)).toBeNull();
  });

  it("puts the line's dot on the latest reading, and the target's level only among them", () => {
    const readings = [10, 30, 20].map((value, i) => ({
      id: `r${i}`,
      date: `2026-11-0${i + 1}`,
      value,
    }));
    const { container } = render(<Sparkline metric={metric({ readings, target: 80 })} />);
    // Halfway between the lowest (26) and the highest (4).
    expect(container.querySelector("path[stroke-linecap]")).toHaveAttribute("d", "M100 15h0.01");
    expect(container.querySelector("path[stroke-dasharray]")).toBeNull();
    const passed = render(<Sparkline metric={metric({ readings, target: 30 })} />);
    expect(passed.container.querySelector("path[stroke-dasharray]")).toHaveAttribute(
      "d",
      "M0 4H100"
    );
  });
});
