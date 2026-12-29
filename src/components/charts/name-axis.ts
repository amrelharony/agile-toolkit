"use client";

import { useMediaQuery } from "@/hooks/use-media-query";
import { axisName, textWidth } from "@/lib/charts/chart-text";
import { baseAxis, chartTheme } from "./chart-theme";

/** Room for a name on a phone, where the bars need theirs, and from sm. */
const NARROW = 112;
const WIDE = 220;

/** As wide as the longest name needs on one line, up to `most`. Pure, for tests. */
export function nameAxisWidth(names: readonly string[], most: number): number {
  return Math.min(most, Math.ceil(Math.max(24, ...names.map(textWidth))));
}

/**
 * The axis of a lying chart that carries names a team typed: just wide enough for
 * the longest, and a name that is longer still goes over two lines, then ends in
 * "…". Spread it on the chart's `YAxis`. The data keeps the whole names, so the
 * tooltip shows them (`nameTooltipStyle`), and the chart keeps 8 px of left margin:
 * what the axis leaves free between a name and its line.
 */
export function useNameAxis(names: readonly string[]) {
  const width = nameAxisWidth(names, useMediaQuery("(min-width: 640px)") ? WIDE : NARROW);
  return {
    type: "category",
    width,
    interval: 0,
    tickFormatter: (name: string) => axisName(name, width),
    // As a style: the axis measures its lines by that alone, else as if at 16 px.
    tick: { fill: chartTheme.axisColor, style: { fontSize: "12px" } },
    axisLine: baseAxis.axisLine,
    tickLine: false,
  } as const;
}
