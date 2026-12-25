import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

/** The dashed band lines the chart drew. Recharts has nothing to measure in jsdom. */
const { lines } = vi.hoisted(() => ({ lines: [] as { y: number; label: string }[] }));

vi.mock("recharts", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Box,
    LineChart: Box,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
    Line: () => null,
    ReferenceLine: (p: { y: number; label: { value: string } }) => {
      lines.push({ y: p.y, label: p.label.value });
      return null;
    },
  };
});

import { MetricTrendChart } from "@/app/(tools)/dora-scorecard/charts";
import { DORA_BANDS, doraBand } from "@/lib/dora/bands";

beforeEach(() => {
  lines.length = 0;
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
});
