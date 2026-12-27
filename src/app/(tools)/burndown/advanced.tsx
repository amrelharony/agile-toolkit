"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { part } from "@/components/shared/page-part";
import { offDayRanges, type BurnSeries, type BurnStatus } from "@/lib/sprints/burn";
import { burnAnalysis, forecastText, paceSentence, type BurnPick } from "./analysis";

// Recharts loads with the chart, and only once the section is opened and has data.
const ForecastChart = dynamic(
  part(() => import("./charts").then((m) => m.ForecastChart)),
  {
    ssr: false,
    loading: () => <div className="h-[240px]" />,
  }
);

const WORKING_DAYS = ["working day", "working days"] as const;

/**
 * Where the pace so far leads, with an 80% range, and the pace of the first
 * half against the second, closed by default: the verdict, the tiles and the
 * chart above are the headline. Each reads the working-day samples of the
 * burn shown, and says how many more days it needs until it has enough.
 */
export function BurnAdvanced({
  burn,
  status,
  pick,
}: {
  burn: BurnSeries;
  /** The headline's: where it names no finish, there is no forecast here either. */
  status: BurnStatus;
  pick: BurnPick;
}) {
  const analysis = useMemo(() => burnAnalysis(burn, pick, status), [burn, pick, status]);
  const text = useMemo(() => forecastText(analysis, pick), [analysis, pick]);
  const offDays = useMemo(() => offDayRanges(burn), [burn]);
  // The samples skip days off, but the shading needs those days on the axis:
  // each comes in without a value, and the lines run on through it.
  const chartRows = useMemo(() => {
    const byDay = new Map(analysis.rows.map((r) => [r.day, r]));
    return analysis.rows.length === 0
      ? []
      : burn.days.map(
          (d) => byDay.get(d.day) ?? { day: d.day, actual: null, forecast: null, band: null }
        );
  }, [analysis.rows, burn.days]);
  const n = analysis.samples.length;
  const name = pick === "remaining" ? "Points left" : "Points done";
  // The board fills its days in itself: there is nothing to log, only days to wait for.
  const action = burn.source === "stories" ? "Wait for" : "Log";

  return (
    <AdvancedAnalysis summary="Advanced analysis: forecast and pace">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-text">Forecast</h3>
        {analysis.quiet ? (
          <p className="text-sm text-text">{text.summary}</p>
        ) : analysis.forecastReady ? (
          <ChartFigure
            label={`Forecast of the ${name.toLowerCase()}`}
            summary={text.summary}
            table={text.table}
          >
            <ForecastChart
              data={chartRows}
              name={name}
              offDays={offDays}
              todayDay={burn.todayDay}
            />
          </ChartFigure>
        ) : (
          <NotEnoughData
            have={n}
            need="forecast"
            unit={WORKING_DAYS}
            action={action}
            what="a forecast"
            amr
          />
        )}
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-text">Pace so far</h3>
        {analysis.halves ? (
          <p className="text-sm text-text">{paceSentence(analysis.halves, pick)}</p>
        ) : (
          <NotEnoughData
            have={n}
            need="trend"
            unit={WORKING_DAYS}
            action={action}
            what="how the pace is changing"
          />
        )}
      </section>
    </AdvancedAnalysis>
  );
}
