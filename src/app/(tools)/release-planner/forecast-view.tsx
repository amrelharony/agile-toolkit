"use client";

import { useId, useMemo, useState, type Ref } from "react";
import dynamic from "next/dynamic";
import { ChartSketch } from "@/components/charts/chart-sketch";
import { BarChart3 } from "lucide-react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { AmrStill } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { ChartFigure } from "@/components/shared/chart-card";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { part } from "@/components/shared/page-part";
import { changeText } from "@/lib/analytics/changepoint";
import { coverageText, enoughData } from "@/lib/analytics/min-sample";
import { fmt, lastOf, plural } from "@/lib/charts/chart-text";
import { COIN, PROMISE, SCOPE_CRATE, SHOE } from "@/lib/ink/drawings/options/release-planner";
import { AMR_NO_ESTIMATES } from "@/lib/mascot/pictures/no-estimates";
import { simulationHistogramText } from "./chart-text";
import { finishDate, formatDay, ITERATIONS, MAX_SPRINTS } from "@/lib/sprints/release-forecast";
import { p85Range, paceChange, type P85Range } from "./advanced";
import { daysOffLine, perSprintText, sampleText } from "./describe";
import type { ConfidenceRow, ReleasePlan, TargetAnswer } from "./plan";
import { FinishLine, OddsRuns, ScopeCrate } from "./planner-art";
import { cappedSprintsNote, releaseVerdict } from "./verdict";

// Recharts loads with the chart, not the page; the placeholder holds the
// chart's 350px height while it does.
const SimulationHistogramChart = dynamic(
  part(() => import("./charts").then((m) => m.SimulationHistogramChart)),
  {
    ssr: false,
    loading: () => <ChartSketch className="h-[350px]" />,
  }
);

const TONE: Record<ConfidenceRow["pct"], string> = {
  50: "text-accent",
  75: "text-accent-green",
  85: "text-warning",
  95: "text-danger",
};

const CONFIDENCE_COLUMNS: DataTableColumn<ConfidenceRow>[] = [
  {
    key: "pct",
    header: "Confidence",
    primary: true,
    cell: (r) => <span className={`font-data font-bold ${TONE[r.pct]}`}>{r.pct}% confident</span>,
  },
  {
    key: "sprints",
    header: "Sprints",
    align: "right",
    cell: (r) => <span className="font-data text-text">{r.sprints ?? "—"}</span>,
  },
  {
    key: "date",
    header: "Finished by",
    cell: (r) =>
      r.sprints === null ? (
        <span className="text-sub">Not within {MAX_SPRINTS} sprints</span>
      ) : (
        <span className="font-semibold text-text">{formatDay(r.date)}</span>
      ),
  },
];

/** The target date's answers: the chance of finishing (with a forecast) and the scope to commit to. */
function TargetPanel({
  target,
  scope,
  id,
}: {
  target: TargetAnswer;
  /** The points asked for by then, when there are any. */
  scope: number | null;
  id: string;
}) {
  return (
    <div
      className="rounded-lg border border-border bg-surface-deep p-4 @container"
      aria-labelledby={id}
      role="group"
    >
      <div className="flex items-center gap-3">
        <CalendarLeaf date={target.date} />
        <h3 id={id} className="min-w-0 text-sm font-semibold text-text">
          By {formatDay(target.date)}{" "}
          <span className="font-normal text-sub">
            ({plural(target.sprints, "sprint")} from the start)
          </span>
        </h3>
      </div>
      {target.sprints === 0 ? (
        <p className="mt-2 text-sm text-sub">
          No full sprint fits before then. Pick a later date or an earlier start.
        </p>
      ) : (
        <dl className="mt-4 grid gap-x-6 gap-y-5 @xl:grid-cols-2">
          {target.chance !== null && (
            <div>
              <dt className="text-xs text-sub">Probability of finishing by then</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 font-data text-4xl text-text">
                {Math.round(target.chance * 100)}%
                <OddsRuns chance={target.chance} />
              </dd>
            </div>
          )}
          {target.deliverable && (
            <div>
              <dt className="text-xs text-sub">Scope we can deliver by then</dt>
              <dd className="mt-1 flex items-center gap-4 text-sm text-text">
                <ScopeCrate
                  p85={target.deliverable.p85}
                  p50={target.deliverable.p50}
                  scope={scope}
                />
                <span className="min-w-0">
                  <span className="font-data text-2xl">
                    {fmt(Math.floor(target.deliverable.p85), 0)}
                  </span>{" "}
                  pts to commit to (P85) ·{" "}
                  <span className="font-data">{fmt(Math.floor(target.deliverable.p50), 0)}</span> on
                  a coin flip (P50)
                </span>
              </dd>
            </div>
          )}
        </dl>
      )}
      {target.deliverable?.cappedAt !== undefined && (
        <p className="mt-2 text-xs text-sub">
          {cappedSprintsNote(target.deliverable.cappedAt, target.sprints)}
        </p>
      )}
    </div>
  );
}

/** "Drawn from other 8 sprints like these, it lands between 5 and 7 sprints: Mar 12 to Apr 9, 2027." */
function rangeText(plan: ReleasePlan, { low, high }: P85Range): string {
  const on = (n: number) =>
    formatDay(finishDate(plan.start.date, n, plan.lengthDays, plan.calendar));
  const made = `The forecast made again from 200 other histories of ${plan.sample.points.length} sprints, drawn from these,`;
  if (low === null) return `${made} mostly doesn't finish.`;
  if (high === null) {
    return `${made} puts the 85% answer at ${plural(low, "sprint")} (${on(low)}) or later, and in more than 1 in 10 doesn't finish.`;
  }
  return low === high
    ? `${made} gives the same 85% answer 8 times in 10: ${plural(low, "sprint")}.`
    : `${made} puts the 85% answer between ${low} and ${plural(high, "sprint")} 8 times in 10: ${on(low)} to ${on(high)}.`;
}

/**
 * Whether the pace changed among the sprints replayed, or null with too few
 * to tell. From completed sprints it is the change the Velocity card found in
 * all of them: looked for again in the last ten alone, a fall the card warned
 * of was "no clear lasting change" here for one team in four.
 */
function paceText({ sample, velocitySource }: ReleasePlan): string | null {
  const n = sample.points.length;
  const none = `No clear lasting change over these ${n} sprints. On a history this short, only a large one would show.`;
  if (velocitySource === "sprints") {
    if (!enoughData(sample.onFile ?? n, "changePoint")) return null;
    const change = sample.change;
    if (!change) return none;
    const pace = `At ${sample.changedAt ?? "one of them"} the pace ${changeText(change)} points a sprint`;
    return change.since === n
      ? `${pace}. The forecast replays only the sprints since.`
      : `${pace}, so the forecast mixes the old pace with the new one. The Velocity card has which sprints it replays.`;
  }
  const change = paceChange(sample.points);
  if (change === undefined) return null;
  if (change === null) return none;
  return `At ${sample.labels[change.index] ?? `sprint ${change.index + 1}`} the pace ${changeText(change)} points a sprint, so the forecast mixes the old pace with the new one. If the new one is here to stay, type only the sprints since.`;
}

/** The forecast: verdict, headline dates, the target-date answers, chart, table and extras. */
export function ForecastView({
  plan,
  plotRef,
}: {
  plan: ReleasePlan;
  plotRef: Ref<HTMLDivElement>;
}) {
  const titleId = useId();
  const verdict = releaseVerdict(plan);
  const f = plan.forecast;
  const showForecast = plan.blocked === null && f !== null;
  // There are stories or cards to forecast, and none has a number on it yet.
  const unpointed = plan.blocked === "no-scope" && plan.scope.items > 0;
  const targetSprints = plan.target && plan.target.sprints >= 1 ? plan.target.sprints : null;

  const histogramText = useMemo(
    () =>
      f && f.p50 !== null
        ? simulationHistogramText({
            histogram: f.histogram,
            total: f.iterations,
            p50: f.p50,
            p85: f.p85,
            p95: f.p95,
            target: targetSprints,
          })
        : null,
    [f, targetSprints]
  );
  // 200 more forecasts: only for someone who opened the section.
  const [advanced, setAdvanced] = useState(false);
  const range = useMemo(
    () =>
      advanced && showForecast && plan.effective
        ? p85Range(plan.effective, plan.sample.points, {
            shares: plan.shares,
            weights: plan.sample.weights,
          })
        : null,
    [advanced, showForecast, plan.effective, plan.sample, plan.shares]
  );
  const pace = useMemo(() => paceText(plan), [plan]);
  const daysOff = daysOffLine(plan.daysOff);
  const coverage = coverageText(plan.sample.points.length, ["sprint", "sprints"]);
  const p50 = plan.rows.find((r) => r.pct === 50);
  const p85 = plan.rows.find((r) => r.pct === 85);
  // "Close 2 more sprints": a completed sprint can't be closed again.
  const unit: readonly [string, string] =
    plan.velocitySource === "sprints" ? ["sprint", "sprints"] : ["velocity", "velocities"];

  return (
    <SectionCard title={<span id={titleId}>Forecast</span>} icon={BarChart3} titleSize="lg">
      <div className="space-y-5">
        {/* Short of the minimum sample, NotEnoughData is the verdict: the
            two said the same thing one above the other. */}
        {plan.blocked === "small-sample" ? (
          <NotEnoughData
            have={plan.sample.points.length}
            need="forecast"
            unit={unit}
            action={plan.velocitySource === "sprints" ? "Close" : "Type"}
            what="a forecast"
            amr
          />
        ) : (
          <div className="flex items-center gap-3">
            {unpointed && <AmrStill picture={AMR_NO_ESTIMATES} size="sm" decorative />}
            <p
              className="min-w-0 flex-1 text-sm font-medium text-text"
              data-testid="release-verdict"
            >
              {verdict}
            </p>
          </div>
        )}

        {/* Without a forecast (no scope, or out of reach) the date's answers
            still stand: what the team can deliver by then. */}
        {plan.target && !showForecast && (
          <>
            <TargetPanel target={plan.target} scope={plan.effective} id={`${titleId}-target`} />
            {daysOff && <p className="text-xs text-sub">{daysOff}</p>}
          </>
        )}

        {showForecast && f && (
          <>
            {/* Labels short enough for one line in a 2-up phone row (about
                90 px at 360 wide): one that wrapped put its value a line
                lower than its neighbour's. */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                variant="compact"
                label="Coin flip (P50)"
                art={COIN}
                value={p50?.sprints ? formatDay(p50.date) : "—"}
                hint={p50?.sprints ? plural(p50.sprints, "sprint") : undefined}
              />
              <StatCard
                variant="compact"
                label="Commit (P85)"
                art={PROMISE}
                value={p85?.sprints ? formatDay(p85.date) : "—"}
                hint={
                  p85?.sprints ? plural(p85.sprints, "sprint") : `Not within ${MAX_SPRINTS} sprints`
                }
                valueClassName="text-warning"
              />
              <StatCard
                variant="compact"
                label="Total scope"
                art={SCOPE_CRATE}
                value={fmt(plan.effective ?? 0)}
                unit="pts"
              />
              <StatCard
                variant="compact"
                label="Velocity"
                art={SHOE}
                value={plan.headline.average === null ? "—" : fmt(plan.headline.average)}
                unit={plan.headline.average === null ? undefined : "pts"}
                hint={
                  plan.headline.count > 0
                    ? `per ${perSprintText(plan.sample)}, ${lastOf(plan.headline.count, "sprint")}`
                    : undefined
                }
              />
            </div>

            {plan.target && (
              <TargetPanel target={plan.target} scope={plan.effective} id={`${titleId}-target`} />
            )}

            {histogramText && (
              <ChartFigure
                label="Sprints needed across the simulated runs"
                summary={histogramText.summary}
                table={histogramText.table}
                plotRef={plotRef}
                plotClassName="w-full pt-2"
              >
                <SimulationHistogramChart
                  histogram={f.histogram}
                  total={f.iterations}
                  p50={f.p50}
                  p85={f.p85}
                  p95={f.p95}
                  target={targetSprints}
                />
              </ChartFigure>
            )}

            <FinishLine
              start={plan.start.date}
              rows={plan.rows}
              target={targetSprints !== null && plan.target ? plan.target.date : null}
            />
            <DataTable
              columns={CONFIDENCE_COLUMNS}
              rows={plan.rows}
              rowKey={(r) => String(r.pct)}
            />

            <p className="text-xs text-sub">
              {ITERATIONS.toLocaleString("en-US")} simulated runs, each replaying random sprints
              from {sampleText(plan)}. A sprint that delivered 0 counts like any other.
            </p>
            {daysOff && <p className="text-xs text-sub">{daysOff}</p>}
            {coverage && <p className="text-xs text-sub">{coverage}</p>}
          </>
        )}

        <AdvancedAnalysis onOpenChange={setAdvanced}>
          <div className="space-y-2 text-sm">
            <h3 className="font-medium text-text">How far the 85% date could move</h3>
            <p className="text-sub">
              {range
                ? rangeText(plan, range)
                : showForecast
                  ? "Working it out."
                  : "Runs once there's a forecast."}
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <h3 className="font-medium text-text">Change in pace</h3>
            {pace === null ? (
              <NotEnoughData
                have={plan.sample.onFile ?? plan.sample.points.length}
                need="changePoint"
                unit={unit}
                action={plan.velocitySource === "sprints" ? "Close" : "Type"}
                what="whether the pace has changed"
              />
            ) : (
              <p className="text-sub">{pace}</p>
            )}
          </div>
        </AdvancedAnalysis>
      </div>
    </SectionCard>
  );
}
