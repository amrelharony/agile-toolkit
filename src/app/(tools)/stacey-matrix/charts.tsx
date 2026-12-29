"use client";
import { chartTheme } from "@/components/charts/chart-theme";
export interface StaceyPoint {
  title: string;
  x: number;
  y: number;
  region?: string;
}

/** The dot's item and its values. Items plotted at one place share a dot: all of them are named. */
export function DotTooltip({
  active,
  payload,
  data,
}: {
  active?: boolean;
  payload?: Array<{ payload: StaceyPoint }>;
  data: StaceyPoint[];
}) {
  if (!active || !payload?.length) return null;
  const { x, y } = payload[0].payload;
  return (
    <div style={chartTheme.tooltipStyle} className="max-w-[240px] px-3 py-2">
      {data
        .filter((p) => p.x === x && p.y === y)
        .map((p, i) => (
          <p key={i} dir="auto" className="font-semibold text-text [overflow-wrap:anywhere]">
            {p.title}
          </p>
        ))}
      <p className="mt-1 text-xs text-sub">
        Agreement <span className="font-data text-text">{y}</span> · Certainty{" "}
        <span className="font-data text-text">{x}</span>
      </p>
    </div>
  );
}
