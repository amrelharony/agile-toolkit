"use client";

import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import type * as Recharts from "recharts";
import { ChartSketch } from "./chart-sketch";

/**
 * Lazy boundary for Recharts.
 *
 * Why: importing `recharts` directly from a tool page statically pulls
 * the entire Recharts tree (~65 KB gzipped, ~220 KB raw) into that
 * route's bundle. Tools that don't render a chart on first paint pay
 * this cost up front. Wrapping the chart usage in this `<Chart>`
 * component defers the import until the chart actually mounts:
 *
 *   import { Chart } from "@/components/charts/lazy-chart";
 *
 *   <Chart height={280}>
 *     {({ BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer }) => (
 *       <ResponsiveContainer>
 *         <BarChart data={data}>
 *           <XAxis {...baseAxis} dataKey="name" />
 *           <YAxis {...valueAxis} />
 *           <Tooltip contentStyle={chartTheme.tooltipStyle} />
 *           <Bar {...columnMark} dataKey="value" fill={chartTheme.colors.cyan} />
 *         </BarChart>
 *       </ResponsiveContainer>
 *     )}
 *   </Chart>
 *
 * The render prop receives the full Recharts namespace at runtime. The
 * tool file never `import`s recharts at module-load time, so the route
 * bundle stays light. Type-wise, `RechartsNamespace` is imported as a
 * type-only — erased at compile time, zero bundle impact.
 *
 * SSR is disabled because Recharts produces hydration-time DOM
 * differences from server-rendered placeholders for ResponsiveContainer
 * (it queries layout dimensions at mount).
 */
export type RechartsNamespace = typeof Recharts;

interface ChartProps {
  /** Container height in pixels (or CSS string). Wraps with a fixed
   *  box so the skeleton/loading state reserves the right space and
   *  Recharts' ResponsiveContainer measures into a stable parent. */
  height?: number | string;
  className?: string;
  children: (recharts: RechartsNamespace) => React.ReactNode;
}

// The implementation lives in chart-impl so the dynamic import resolves
// to a module that itself static-imports recharts. That module loads
// only when <Chart> mounts on the client. `loading` is shown ONLY while
// the chunk is fetching; once it resolves, only the real chart renders
// — no layered fallback hiding the chart after load.
const ChartImpl = dynamic(
  part(() => import("./chart-impl").then((m) => ({ default: m.ChartImpl }))),
  {
    ssr: false,
    loading: () => <ChartSketch />,
  }
);

export function Chart({ height = 280, className, children }: ChartProps): React.ReactElement {
  const heightStyle = typeof height === "number" ? `${height}px` : height;
  return (
    <div className={className} style={{ width: "100%", height: heightStyle, position: "relative" }}>
      <ChartImpl>{children}</ChartImpl>
    </div>
  );
}
