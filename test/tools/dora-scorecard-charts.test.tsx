import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

/** The dashed band lines the chart drew. Recharts has nothing to measure in jsdom. */
const { lines, overflow, tooltip } = vi.hoisted(() => ({
  lines: [] as { y: number; label: string | undefined }[],
  overflow: new Set<string | undefined>(),
  tooltip: { format: (v: unknown): unknown => v },
}));

vi.mock("recharts", async (importOriginal) => {
  const { getNiceTickValues } = await importOriginal<typeof import("recharts")>();
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    getNiceTickValues,
    // No scale: the names stay where their lines are.
    useYAxisScale: () => undefined,
    ResponsiveContainer: Box,
    LineChart: Box,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: (p: { formatter: (v: unknown) => unknown }) => {
      tooltip.format = p.formatter;
      return null;
    },
    Line: () => null,
    ReferenceLine: (p: { y: number; label?: { value: string }; ifOverflow?: string }) => {
      lines.push({ y: p.y, label: p.label?.value });
      overflow.add(p.ifOverflow);
      return null;
    },
  };
});

import { MetricTrendChart } from "@/app/(tools)/dora-scorecard/charts";
import { DORA_BANDS, doraBand } from "@/lib/dora/bands";

beforeEach(() => {
  lines.length = 0;
  overflow.clear();
});

describe("the DORA trend chart's band lines", () => {
  it("never draws a week's or a month's pace under the line of the band it is in (158)", () => {
    render(<MetricTrendChart metric="deployFreqPerWeek" data={[]} />);
    // Every Monday of a 90-day quarter, of a 92-day one, and one a month.
    for (const pace of [0.93, 0.99, 0.23]) {
      const line = lines.find((l) => l.label === doraBand("deployFreqPerWeek", pace))!;
      expect(pace, `${pace} a week against ${line.label}`).toBeGreaterThanOrEqual(line.y);
    }
  });

  it("draws the other metrics' lines where the report's ranges start", () => {
    render(<MetricTrendChart metric="leadTimeHours" data={[]} />);
    const cut = DORA_BANDS.cut.leadTimeHours;
    expect(lines).toEqual([
      { y: cut.elite, label: "Elite" },
      { y: cut.high, label: "High" },
      { y: cut.medium, label: "Medium" },
    ]);
  });

  it("leaves out a name with no room beside a better band's, and keeps its line", () => {
    const quarter = (deploys: number) => ({
      quarter: "2026-Q3",
      deployFreqPerWeek: deploys,
      leadTimeHours: 20,
      changeFailRatePct: 7,
      mttrHours: 2,
    });
    render(<MetricTrendChart metric="deployFreqPerWeek" data={[quarter(3)]} />);
    expect(lines.map((l) => l.label)).toEqual(["Elite", "High", "Medium"]);
    lines.length = 0;
    // At 8, the example's best quarter, there is just room.
    render(<MetricTrendChart metric="deployFreqPerWeek" data={[quarter(8)]} />);
    expect(lines.map((l) => l.label)).toEqual(["Elite", "High", "Medium"]);
    lines.length = 0;
    // At 12 a week the High and Medium lines are a few pixels apart.
    render(<MetricTrendChart metric="deployFreqPerWeek" data={[quarter(12)]} />);
    expect(lines.map((l) => l.label)).toEqual(["Elite", "High", undefined]);
  });

  it('drops a line past the scale with its name: "hidden" left half of "High" at the top', () => {
    render(<MetricTrendChart metric="leadTimeHours" data={[]} />);
    expect(Array.from(overflow)).toEqual(["discard"]);
  });

  it("shows a 7% change failure rate as 7 in the tooltip, not 7.000000000000001", () => {
    render(<MetricTrendChart metric="changeFailRate" data={[]} />);
    expect(tooltip.format(0.07 * 100)).toBe("7");
    expect(tooltip.format(12.35)).toBe("12.35");
  });
});
