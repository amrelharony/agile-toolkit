"use client";

// Recharts lives here so the Vuln Burndown route loads it only when the chart
// mounts. vuln-burndown-client.tsx imports this via next/dynamic.
import { AreaChart, Area, CartesianGrid, ReferenceDot, XAxis, YAxis, Tooltip } from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import { legendWithPale } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { PoleFlag } from "@/components/ink/ruler";

/** The bands lie on each other: pale, each with its own line on top, and a key that looks the same. */
const BAND_OPACITY = 0.45;
const bandLegend = legendWithPale(BAND_OPACITY);

type SeverityKey = "critical" | "high" | "medium" | "low";

type OpenRow = { date: string } & Record<SeverityKey, number>;

const openOn = (d: OpenRow) => d.critical + d.high + d.medium + d.low;

/** This far along the axis (as a share) a count has no room to its right. */
const NEAR_END = 0.85;

/**
 * The day the most were open (the last of equals), and the last day. The last
 * one goes without a flag when the peak stands so near that the two would meet.
 */
export function flaggedDays(
  data: readonly OpenRow[]
): { date: string; count: number; side: "left" | "right" }[] {
  if (data.length < 2) return [];
  const counts = data.map(openOn);
  const last = data.length - 1;
  const peak = counts.lastIndexOf(Math.max(...counts));
  if (counts[peak] === 0) return [];
  const near = peak / last > NEAR_END;
  return (near ? [peak] : [peak, last]).map((i) => ({
    date: data[i].date,
    count: counts[i],
    side: i / last > NEAR_END ? "left" : "right",
  }));
}

/** A flag on the top edge with that day's count beside it. */
function DayFlag({
  cx,
  cy,
  count,
  side,
}: {
  cx?: number;
  cy?: number;
  count: number;
  side: "left" | "right";
}) {
  if (cx === undefined || cy === undefined) return null;
  return (
    <g>
      <svg x={cx - 2.5} y={cy - 21} width={14} height={22} viewBox="0 0 14 22">
        <PoleFlag />
      </svg>
      <text
        x={side === "left" ? cx - 7 : cx + 14}
        y={cy - 9}
        textAnchor={side === "left" ? "end" : "start"}
        fill="var(--text)"
        fontSize={12}
        fontWeight={600}
        stroke="var(--card)"
        strokeWidth={3}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {count}
      </text>
    </g>
  );
}

interface OpenVulnsChartProps {
  /** One row per date with open counts per severity. */
  data: OpenRow[];
  /** Fill/stroke color per severity. */
  colors: Record<SeverityKey, string>;
  width?: number;
  height?: number;
}

export function OpenVulnsChart({ data, colors, width, height }: OpenVulnsChartProps) {
  const chartMotion = useChartMotion();
  const flagged = flaggedDays(data);
  return (
    <AreaChart
      width={width}
      height={height}
      data={data}
      // The card has a summary and a table, so the plot is hidden from screen readers.
      accessibilityLayer={false}
      // Room over the highest day for its flag.
      margin={{ top: 26, right: 16, left: 0, bottom: 0 }}
    >
      <CartesianGrid {...ruledRows} />
      <XAxis {...baseAxis} dataKey="date" />
      <YAxis {...valueAxis} allowDecimals={false} />
      <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
      {/* Worst first, as drawn: sorted by name, Low came before Medium and Minor before Serious. */}
      <Legend {...chartLegend} content={bandLegend} />
      <Area
        {...chartMotion}
        type="stepAfter"
        dataKey="critical"
        stackId="1"
        stroke={colors.critical}
        fill={colors.critical}
        fillOpacity={BAND_OPACITY}
        name="Critical"
      />
      <Area
        {...chartMotion}
        type="stepAfter"
        dataKey="high"
        stackId="1"
        stroke={colors.high}
        fill={colors.high}
        fillOpacity={BAND_OPACITY}
        name="High"
      />
      <Area
        {...chartMotion}
        type="stepAfter"
        dataKey="medium"
        stackId="1"
        stroke={colors.medium}
        fill={colors.medium}
        fillOpacity={BAND_OPACITY}
        name="Medium"
      />
      <Area
        {...chartMotion}
        type="stepAfter"
        dataKey="low"
        stackId="1"
        stroke={colors.low}
        fill={colors.low}
        fillOpacity={BAND_OPACITY}
        name="Low"
      />
      {flagged.map(({ date, count, side }) => (
        <ReferenceDot
          key={date}
          x={date}
          y={count}
          shape={({ cx, cy }) => <DayFlag cx={cx} cy={cy} count={count} side={side} />}
        />
      ))}
    </AreaChart>
  );
}
