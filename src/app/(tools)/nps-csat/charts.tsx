"use client";

// Recharts lives here so the NPS / CSAT page loads it only when the score
// trend chart mounts. Import this module through next/dynamic.
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import type { PeriodPoint } from "@/lib/nps/score";

const { colors } = chartTheme;

interface Row {
  label: string;
  nps: number | null;
  csat: number | null;
  npsN: number;
  csatN: number;
  enoughNps: boolean;
  enoughCsat: boolean;
}

/** A period's dot: filled with enough responses, hollow below the minimum. */
function dot(stroke: string, enough: (r: Row) => boolean) {
  const full = dotMark(stroke);
  function PeriodDot(props: { cx?: number; cy?: number; payload?: Row; index?: number }) {
    const { cx, cy, payload, index } = props;
    if (cx === undefined || cy === undefined || !payload) return <g key={index} />;
    if (enough(payload)) return <circle key={index} cx={cx} cy={cy} {...full} />;
    return (
      <circle
        key={index}
        cx={cx}
        cy={cy}
        r={4}
        stroke={stroke}
        strokeWidth={2}
        strokeDasharray=""
        fill={chartTheme.cardBackground}
      />
    );
  }
  return PeriodDot;
}

/**
 * NPS and CSAT (% satisfied) per week or month, oldest first, on one scale:
 * both are points out of a hundred, and only NPS can go below zero, so the scale
 * starts at −100 once it does. A hollow dot marks a period below the minimum
 * responses; the table and summary say the same in words. A period with no
 * answers of a kind leaves a gap rather than a zero.
 */
export function ScoreTrendChart({ points }: { points: readonly PeriodPoint[] }) {
  const data: Row[] = points.map((p) => ({
    label: p.label,
    nps: p.nps.score,
    csat: p.csat.satisfiedPct,
    npsN: p.nps.n,
    csatN: p.csat.n,
    enoughNps: p.enoughNps,
    enoughCsat: p.enoughCsat,
  }));
  const below = data.some((r) => r.nps !== null && r.nps < 0);
  return (
    <ResponsiveContainer width="100%" height={240}>
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <LineChart
        data={data}
        margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="label" interval="preserveStartEnd" />
        <YAxis
          {...valueAxis}
          domain={[below ? -100 : 0, 100]}
          ticks={below ? [-100, -50, 0, 50, 100] : [0, 25, 50, 75, 100]}
        />
        {below && <ReferenceLine y={0} stroke={chartTheme.axisColor} />}
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(value, name, item) => {
            const row = item?.payload as Row | undefined;
            if (!row) return [String(value), String(name)];
            return name === "NPS"
              ? [`${value} (n ${row.npsN}${row.enoughNps ? "" : ", few"})`, "NPS"]
              : [`${value}% (n ${row.csatN}${row.enoughCsat ? "" : ", few"})`, "CSAT satisfied"];
          }}
          itemSorter={asDrawn}
        />
        <Legend {...chartLegend} />
        <Line
          type="monotone"
          dataKey="nps"
          name="NPS"
          stroke={colors.cyan}
          strokeWidth={2}
          // A hollow ring in the key would name the few-answers dot.
          legendType="plainline"
          dot={dot(colors.cyan, (r) => r.enoughNps)}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="csat"
          name="CSAT % satisfied"
          stroke={colors.purple}
          strokeWidth={2}
          legendType="plainline"
          dot={dot(colors.purple, (r) => r.enoughCsat)}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
