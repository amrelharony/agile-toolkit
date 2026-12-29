"use client";

import { usePlotArea, XAxis } from "recharts";
import { cutToWidth } from "@/lib/charts/chart-text";
import { baseAxis } from "./chart-theme";

/** Left free between one column's name and the next. */
const GAP = 8;
/** Always room for "Sprint 14": columns closer than this let the axis thin its names out. */
const LEAST = 72;

/** How wide a name may stand under one of `columns` in a plot this wide. Pure, for tests. */
export function columnRoom(plotWidth: number | undefined, columns: number): number {
  return Math.max(LEAST, (plotWidth ?? 0) / Math.max(1, columns) - GAP);
}

/**
 * The axis under a standing chart that carries names a team typed. The axis
 * leaves out a name that runs into its neighbour, so one long name left its own
 * column without any: here it is cut to its column and ends in "…". The data keeps
 * the whole names, so the tooltip shows them.
 */
export function ColumnNames({
  columns,
  dataKey = "name",
  labelEverySprint = false,
}: {
  columns: number;
  dataKey?: string;
  labelEverySprint?: boolean;
}) {
  const width = usePlotArea()?.width;
  const room = columnRoom(width, columns);
  const slot = (width ?? 0) / Math.max(1, columns);
  const tilt = labelEverySprint && slot >= 23 && slot < LEAST + GAP;
  return (
    <XAxis
      {...baseAxis}
      dataKey={dataKey}
      // The first and the newest are always named. Not "equidistantPreserveEnd": with many
      // columns the last name sticks out of the plot, and that rule then names only it.
      interval={tilt ? 0 : "preserveStartEnd"}
      {...(tilt ? { angle: -58, textAnchor: "end" as const, height: 78 } : {})}
      // The usual 5 px left out three names of six on a tablet.
      minTickGap={2}
      tickFormatter={(name: string) => cutToWidth(name, room)}
    />
  );
}
