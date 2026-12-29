import { render } from "@testing-library/react";
import { Bar, BarChart, XAxis, YAxis } from "recharts";
import { describe, expect, it } from "vitest";
import { BarValues, figuresFit } from "@/components/charts/marks";
import { textWidth } from "@/lib/charts/chart-text";

/** The figures over `n` standing bars in a chart 300 px wide. */
function figuresOver(n: number, lying = false) {
  const data = Array.from({ length: n }, (_, i) => ({ name: `S${i + 1}`, pct: 40 + i }));
  const { container } = render(
    <BarChart
      width={300}
      height={200}
      data={data}
      layout={lying ? "vertical" : "horizontal"}
      margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
    >
      <XAxis {...(lying ? { type: "number" } : { dataKey: "name" })} />
      <YAxis {...(lying ? { type: "category", dataKey: "name" } : {})} width={0} />
      <Bar dataKey="pct" isAnimationActive={false}>
        <BarValues lying={lying} format={(v) => `${v}%`} />
      </Bar>
    </BarChart>
  );
  return Array.from(container.querySelectorAll(".recharts-label"), (el) => el.textContent);
}

describe("the figures over a chart's bars", () => {
  it("are written when each stands clear of the next", () => {
    expect(figuresOver(6)).toEqual(["40%", "41%", "42%", "43%", "44%", "45%"]);
  });

  it("are left out together when they would touch", () => {
    expect(figuresOver(30)).toEqual([]);
  });

  it("stay beside bars that lie down, however many", () => {
    expect(figuresOver(30, true)).toHaveLength(30);
  });

  it("need the widest figure's room, and wait for a chart that has no size yet", () => {
    const room = (textWidth("120%") + 2) * 10;
    expect(figuresFit("120%", room, 10)).toBe(true);
    expect(figuresFit("120%", room - 1, 10)).toBe(false);
    expect(figuresFit("120%", 0, 10)).toBe(true);
    expect(figuresFit("120%", 300, 0)).toBe(true);
  });
});
