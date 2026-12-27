"use client";

import { useEffect } from "react";
import { useChartWidth } from "recharts";

/**
 * Tells the component that draws a chart how wide the chart is, for a layout
 * that changes on a phone (a smaller radar, wrapped labels). Recharts 3's
 * ResponsiveContainer gives its size through a context only the chart's
 * children can read, not as `width` on the chart. Put it inside the chart.
 */
export function ReportChartWidth({ onWidth }: { onWidth: (width: number) => void }) {
  const width = useChartWidth();
  useEffect(() => {
    if (width !== undefined && width > 0) onWidth(width);
  }, [width, onWidth]);
  return null;
}
