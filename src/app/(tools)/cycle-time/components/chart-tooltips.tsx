"use client";

/**
 * Custom Recharts tooltips for the cycle-time histogram + scatter charts.
 */

import { plural } from "@/lib/charts/chart-text";
import type { ScatterDatum } from "../types";
import { SOURCE_LABEL } from "../helpers";

export function HistogramTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: { bucket: string; count: number } }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-surface border border-border rounded-lg p-3 shadow-xl text-sm">
      <p className="text-sub mb-1">{d.bucket}</p>
      <p className="font-data font-bold text-accent">{plural(d.count, "item")}</p>
    </div>
  );
}

export function ScatterTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ScatterDatum }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    // A long name wraps: Recharts keeps a tooltip on one line, wider than the page.
    <div className="max-w-[min(20rem,70vw)] whitespace-normal bg-surface border border-border rounded-lg p-3 shadow-xl text-sm [overflow-wrap:anywhere]">
      <p className="text-sub mb-1">
        {d.name || "(unnamed)"} · {SOURCE_LABEL[d.source]}
      </p>
      <p className="text-xs text-sub">Finished {d.doneOn}</p>
      <p className="font-data font-bold text-accent">{plural(d.cycleTime, "day")}</p>
    </div>
  );
}
