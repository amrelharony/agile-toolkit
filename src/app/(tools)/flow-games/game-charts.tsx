"use client";

import { useId } from "react";
import dynamic from "next/dynamic";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { ChartFigure } from "@/components/shared/chart-card";
import { part } from "@/components/shared/page-part";
import { chartTable, type RunChart } from "@/lib/flow-games/model";

const FlowPlot = dynamic(
  part(() => import("./plots").then((m) => m.FlowPlot)),
  { ssr: false, loading: () => <ChartSketch /> }
);
const DebtValuePlot = dynamic(
  part(() => import("./plots").then((m) => m.DebtValuePlot)),
  { ssr: false, loading: () => <ChartSketch /> }
);
const DebtPlot = dynamic(
  part(() => import("./plots").then((m) => m.DebtPlot)),
  { ssr: false }
);

function Heading({ id, chart }: { id: string; chart: RunChart }) {
  return (
    <h3 id={id} className="text-sm font-medium text-text">
      {chart.title}
    </h3>
  );
}

/**
 * A coin-flip kanban round's cumulative flow: Done, Checking and Doing
 * stacked by day, with the sentence under its heading and "View as table"
 * (the same rows). Recharts loads when the chart mounts.
 */
export function FlowAreaChart({ chart, summary }: { chart: RunChart; summary: string }) {
  const titleId = useId();
  return (
    <div className="min-w-0 space-y-2">
      <Heading id={titleId} chart={chart} />
      <ChartFigure
        labelledBy={titleId}
        summary={summary}
        table={chartTable(chart)}
        plotClassName="h-60"
      >
        <FlowPlot chart={chart} />
      </ChartFigure>
    </div>
  );
}

/**
 * One debt dice team's sprints: the value each sprint as bars, the value so far
 * and the never-invests line so far as lines, and under them the debt, on a chart
 * of its own with the same sprints. "View as table" shows the same rows.
 */
export function DebtChartView({ chart, summary }: { chart: RunChart; summary: string }) {
  const titleId = useId();
  return (
    <div className="min-w-0 space-y-2">
      <Heading id={titleId} chart={chart} />
      <ChartFigure labelledBy={titleId} summary={summary} table={chartTable(chart)}>
        <div className="h-60">
          <DebtValuePlot chart={chart} />
        </div>
        <p className="mt-3 text-xs font-medium text-sub">{chart.series[3].label}</p>
        <div className="h-32">
          <DebtPlot chart={chart} />
        </div>
      </ChartFigure>
    </div>
  );
}
