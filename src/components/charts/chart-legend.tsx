"use client";

import { Legend as Measured, useChartWidth, type LegendProps } from "recharts";

/**
 * Recharts' legend, measured again whenever the chart's width changes: on its
 * own it is measured once, so when a page got narrower under it and the key
 * took a second line, that line lay over the axis. Its width is in px: at the
 * library's "100%" it is measured in a box that still has the old width. For
 * every chart here, in place of the library's own (chart-impl hands it out too).
 */
export function Legend(props: Omit<LegendProps, "ref">) {
  const width = useChartWidth();
  const style = props.wrapperStyle;
  const whole = style?.width === undefined || style.width === "100%";
  return (
    <Measured key={width} {...props} wrapperStyle={width && whole ? { ...style, width } : style} />
  );
}
