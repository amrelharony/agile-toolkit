import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SpaceRadar } from "@/app/(tools)/space-pulse/space-radar";

/** SPACE Pulse's web: the latest quarter in full, the one before it in dashes, a ring for each point. */

const AXES = ["Satisfaction", "Performance", "Activity", "Communication", "Efficiency"].map(
  (label) => ({ id: label.toLowerCase(), label })
);
const now = { quarter: "2026-Q4", values: [5, 4, 3, 2, 1] };
const before = { quarter: "2026-Q3", values: [3, 3, 3, 3, 3] };

const series = (c: HTMLElement, name: string) => c.querySelector(`[data-series="${name}"]`);

describe("SpaceRadar", () => {
  it("draws both quarters, writes each rating and is named by its title", () => {
    const { container } = render(<SpaceRadar axes={AXES} latest={now} prior={before} />);
    expect(screen.getByRole("figure", { name: "Radar — 2026-Q4" })).toBeInTheDocument();
    expect(series(container, "current")).not.toBeNull();
    expect(series(container, "compare")).not.toBeNull();
    const scores = Array.from(
      container.querySelectorAll("[data-axis]"),
      (a) => a.lastElementChild!.textContent
    );
    expect(scores).toEqual(["5", "4", "3", "2", "1"]);
  });

  it("puts each rating on its own ring, a 5 on the rim", () => {
    const { container } = render(<SpaceRadar axes={AXES} latest={now} />);
    const points = series(container, "current")!
      .getAttribute("points")!
      .split(" ")
      .map((p) => p.split(",").map(Number));
    const box = container.querySelector('[data-testid="radar-figure"]')!;
    const cx = Number(box.getAttribute("viewBox")!.split(" ")[2]) / 2;
    // Satisfaction stands straight above the middle, all the way out; the other spokes
    // lean 72 degrees on, so how far across a point lies gives its place on its own.
    expect(points[0][0]).toBeCloseTo(cx, 1);
    const reach = points.map(([x], i) => Math.abs((x - cx) / Math.sin((2 * Math.PI * i) / 5)));
    const rim = reach[1] / 0.8;
    expect(reach[2] / rim).toBeCloseTo(0.6, 2);
    expect(reach[3] / rim).toBeCloseTo(0.4, 2);
    expect(reach[4] / rim).toBeCloseTo(0.2, 2);
    const cy = points[1][1] + Math.cos((2 * Math.PI) / 5) * reach[1];
    expect(cy - points[0][1]).toBeCloseTo(rim, 1);
    expect(series(container, "compare")).toBeNull();
  });

  it("shows the empty web before the first pulse", () => {
    const { container } = render(<SpaceRadar axes={AXES} />);
    expect(screen.getByRole("figure", { name: "Radar" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-axis]")).toHaveLength(5);
    expect(container.querySelector("[data-series]")).toBeNull();
  });
});
