import { render } from "@testing-library/react";
import { Bar, BarChart, XAxis } from "recharts";
import { describe, expect, it } from "vitest";
import { BarGroup, GROUP_GAP, columnMark, groupedBarSize } from "@/components/charts/marks";

/** The left edge and the width of every bar, from the path Recharts draws. */
function barsOf(container: HTMLElement) {
  return Array.from(container.querySelectorAll(".recharts-bar-rectangle path"))
    .map((p) => ({ x: Number(p.getAttribute("x")), width: Number(p.getAttribute("width")) }))
    .sort((a, b) => a.x - b.x);
}

function draw(width: number, rows: number) {
  const data = Array.from({ length: rows }, (_, i) => ({ name: `S${i + 1}`, a: 5, b: 7 }));
  const { container } = render(
    <BarChart width={width} height={200} data={data} barGap={GROUP_GAP}>
      <XAxis dataKey="name" />
      <BarGroup places={rows} bars={2}>
        <Bar {...columnMark} dataKey="a" isAnimationActive={false} />
        <Bar {...columnMark} dataKey="b" isAnimationActive={false} />
      </BarGroup>
    </BarChart>
  );
  return barsOf(container);
}

describe("groupedBarSize", () => {
  it("never passes the widest a bar may be, and leaves a quarter of each place empty", () => {
    expect(groupedBarSize(900, 3, 2)).toBe(columnMark.maxBarSize);
    for (const [length, places, bars] of [
      [300, 10, 2],
      [500, 10, 2],
      [320, 6, 3],
    ] as const) {
      const size = groupedBarSize(length, places, bars)!;
      const group = size * bars + GROUP_GAP * (bars - 1);
      expect(group).toBeLessThanOrEqual((length / places) * 0.75);
    }
  });

  it("waits for a plot, and always leaves a bar to see", () => {
    expect(groupedBarSize(undefined, 3, 2)).toBeUndefined();
    expect(groupedBarSize(300, 0, 2)).toBeUndefined();
    expect(groupedBarSize(100, 60, 3)).toBe(2);
  });
});

describe("BarGroup", () => {
  it.each([
    ["wide", 900, 3],
    ["narrow", 320, 8],
  ])("keeps a pair together on a %s chart, and the pairs apart", (_, width, rows) => {
    const bars = draw(width, rows);
    expect(bars).toHaveLength(rows * 2);
    for (let i = 0; i < rows; i++) {
      const [a, b] = [bars[i * 2], bars[i * 2 + 1]];
      expect(b.x - (a.x + a.width)).toBeCloseTo(GROUP_GAP, 0);
      const next = bars[i * 2 + 2];
      if (next) expect(next.x - (b.x + b.width)).toBeGreaterThan(GROUP_GAP * 2);
    }
  });
});
