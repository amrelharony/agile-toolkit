"use client";

import { ReferenceLine, useYAxisScale } from "recharts";
import { chartTheme } from "./chart-theme";
import { liftSideLabels } from "./side-labels";

const { colors } = chartTheme;

/** Room to the right of the plot for the lines' names. */
export const LIMIT_LABEL_MARGIN = 36;

/**
 * A p-chart's centre line and limits, each named to the right of the plot
 * (give the chart LIMIT_LABEL_MARGIN there); names of lines close together
 * are moved apart.
 */
export function PctLimitLines({
  control,
}: {
  control: { centerLinePct: number; uclPct: number; lclPct: number };
}) {
  const yOf = useYAxisScale();
  const lines = [
    { name: "LCL", y: control.lclPct, color: colors.red },
    { name: "X̄", y: control.centerLinePct, color: colors.cyan },
    { name: "UCL", y: control.uclPct, color: colors.green },
  ].map((l) => ({ ...l, at: yOf?.(l.y) ?? 0 }));
  const at = liftSideLabels(lines.map((l) => l.at));
  return lines.map((l, i) => (
    <ReferenceLine
      key={l.name}
      y={l.y}
      stroke={l.color}
      strokeDasharray="2 4"
      strokeOpacity={0.55}
      ifOverflow="extendDomain"
      label={{
        value: l.name,
        fill: l.color,
        fontSize: 12,
        position: "right",
        dy: at[i] - l.at,
      }}
    />
  ));
}
