"use client";

import { useId } from "react";
import dynamic from "next/dynamic";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ChartFigure } from "@/components/shared/chart-card";
import { part } from "@/components/shared/page-part";
import { chartTable, type RunChart } from "@/lib/flow-games/model";

const RunPlot = dynamic(
  part(() => import("./plots").then((m) => m.RunPlot)),
  { ssr: false, loading: () => <ChartSketch /> }
);

/**
 * A game's chart: one group of bars per batch size or round, one bar per
 * series, with the sentence under its heading and "View as table" (the
 * same rows). Recharts loads when the chart mounts.
 */
export function RunChartView({ chart, summary }: { chart: RunChart; summary: string }) {
  const titleId = useId();
  return (
    <div className="min-w-0 space-y-2">
      <h3 id={titleId} className="text-sm font-medium text-text">
        {chart.title}
      </h3>
      <ChartFigure
        labelledBy={titleId}
        summary={summary}
        table={chartTable(chart)}
        plotClassName="h-60"
      >
        <RunPlot chart={chart} />
      </ChartFigure>
    </div>
  );
}
