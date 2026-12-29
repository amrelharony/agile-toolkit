import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useEffect, type CSSProperties } from "react";

const { chart, mounted, widths } = vi.hoisted(() => ({
  chart: { width: 600 },
  mounted: [] as number[],
  widths: [] as unknown[],
}));

vi.mock("recharts", () => ({
  useChartWidth: () => chart.width,
  // Recharts measures its legend as it mounts, and not again.
  Legend: function Legend({ wrapperStyle }: { wrapperStyle?: CSSProperties }) {
    useEffect(() => {
      mounted.push(chart.width);
      widths.push(wrapperStyle?.width);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
  },
}));

import { ChartImpl } from "@/components/charts/chart-impl";
import { Legend } from "@/components/charts/chart-legend";
import { chartLegend } from "@/components/charts/chart-theme";

beforeEach(() => {
  chart.width = 600;
  mounted.length = 0;
  widths.length = 0;
});

describe("the charts' legend", () => {
  it("is measured again when the chart gets narrower, and not at every render", () => {
    const { rerender } = render(<Legend />);
    rerender(<Legend />);
    expect(mounted).toEqual([600]);
    chart.width = 390;
    rerender(<Legend />);
    expect(mounted).toEqual([600, 390]);
  });

  it("is measured in px, as the chart's box still has the old width when it narrows", () => {
    const { rerender } = render(<Legend {...chartLegend} />);
    chart.width = 390;
    rerender(<Legend {...chartLegend} />);
    expect(widths).toEqual([600, 390]);
  });

  it("keeps a width of its own", () => {
    render(<Legend wrapperStyle={{ width: 120 }} />);
    expect(widths).toEqual([120]);
  });

  it("is the one a chart that loads late gets, too", () => {
    render(<ChartImpl>{(parts) => <parts.Legend {...chartLegend} />}</ChartImpl>);
    expect(widths).toEqual([600]);
  });
});
