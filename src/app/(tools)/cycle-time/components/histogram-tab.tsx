"use client";

/**
 * Histogram view: cycle-time distribution across fixed day-buckets, with
 * P50/P85/P95 reference lines drawn only when the percentile lands inside a
 * defined bucket, plus a legend.
 */

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ChartFigure } from "@/components/shared/chart-card";
import { part } from "@/components/shared/page-part";
import { histogramText, markersByBucket, type QuotedPercentiles } from "../chart-text";
import type { HistogramDatum } from "../types";

// Recharts loads with the chart, not the page. The placeholder keeps the
// chart's 380px height while the chunk loads.
const CycleTimeHistogramChart = dynamic(
  part(() => import("../charts").then((m) => m.CycleTimeHistogramChart)),
  {
    ssr: false,
    loading: () => <ChartSketch className="h-[380px]" />,
  }
);

export function HistogramTab({
  histogramData,
  stats,
}: {
  histogramData: HistogramDatum[];
  stats: QuotedPercentiles;
}) {
  const text = useMemo(() => histogramText(histogramData, stats), [histogramData, stats]);
  return (
    <>
      <ChartFigure label="Cycle time histogram" summary={text.summary} table={text.table}>
        <CycleTimeHistogramChart histogramData={histogramData} stats={stats} />
      </ChartFigure>
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-sub">
        {/* The chart's own marker colours, so each swatch matches its line. */}
        {markersByBucket(stats).map(({ bucket, marks }) => (
          <span key={bucket} className="flex flex-wrap items-center gap-1.5">
            <span
              className="w-5 border-t-2 border-dashed"
              style={{ borderColor: marks[marks.length - 1].color }}
              aria-hidden="true"
            />
            {marks.map((m, i) => (
              <span key={m.key}>
                {i > 0 && <span aria-hidden="true">/ </span>}
                {m.label} ({stats[m.key]}d)
              </span>
            ))}
          </span>
        ))}
      </div>
    </>
  );
}
