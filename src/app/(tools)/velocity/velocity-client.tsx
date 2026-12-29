"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { Activity, Gauge, Plus } from "lucide-react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CapacityPlan, Sprint, SprintSeries, Story } from "@/lib/stores/workspace-types";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { ChartCard, ChartFigure } from "@/components/shared/chart-card";
import { EmptyState } from "@/components/shared/empty-state";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { CloseSprintDialog, type CarryOverPlan } from "@/components/sprints/close-sprint-dialog";
import { NewSprintDialog } from "@/components/sprints/new-sprint-dialog";
import { nextSprintName } from "@/components/sprints/sprint-picker";
import { InkArt } from "@/components/ink/ink-art";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ImportHistoryButton } from "@/components/work-history/import-history-button";
import { useToday } from "@/hooks/use-today";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { VELOCITY_ACTIONS } from "@/lib/history/event-actions";
import { undoable } from "@/lib/utils/undoable";
import { enoughData, MIN_SAMPLE, needMore } from "@/lib/analytics/min-sample";
import { stdDev } from "@/lib/analytics/anomaly";
import { pointsAtNextLength } from "@/lib/sprints/at-next-length";
import {
  byLengthText,
  comparablePoints,
  forecastNextSprint,
  nextSprint,
  rangeText,
  type NextSprint,
} from "@/lib/sprints/next-sprint";
import { mannKendall } from "@/lib/analytics/trend-test";
import { AMR_VELOCITY } from "@/lib/mascot/pictures/velocity";
import { DEFAULT_VELOCITY_WINDOW, fitLine, noVelocityReason } from "@/lib/sprints/metrics";
import { fmt, points } from "@/lib/sprints/hub-view";
import { useSprintMigrationStatus } from "@/lib/sprints/migration-status";
import { endDateFor, seriesFor } from "@/lib/sprints/series";
import { carryOver } from "@/lib/sprints/progress";
import { removeSprintWithSeries, updateSprint } from "@/lib/sprints/store";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { useSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { carryOverLine, closeSprint, type ClosedSprint } from "@/app/(tools)/sprint/close";
import { toMarkdown } from "./markdown";
import { velocityPrompts } from "./prompts";
import { changepointMarkers as buildChangepointMarkers } from "./changepoints";
import { forecastChartText, velocityChartText } from "./chart-text";
import type { VelocityChartRow } from "./charts";
import { buildExample, type VelocityExample } from "./example";
import { POINTS_ERROR, SprintRow, validatePoints } from "./sprint-row";
import { sayDoScale, spreadArt } from "./drawn";
import { velocityVerdict } from "./verdict";
import {
  completedPointsPatch,
  finishedRows,
  nextSprintDates,
  perDayText,
  sprintDates,
  sprintSpan,
  statusLabel,
  toVelocityRows,
  velocitySummary,
} from "./view";
import { pText } from "@/lib/analytics/p-text";
import { FLAG_ASKED, SAY_DO_FLAGS } from "@/lib/ink/drawings/options/signs";
import { PERSON_DAY, SPRINT_LOAD } from "@/lib/ink/drawings/options/velocity";
import { outlined } from "@/lib/ink/unpainted";

// Recharts loads with the chart, not the page; the chart boxes reserve the
// space while it does.
const VelocityChart = dynamic(
  part(() => import("./charts").then((m) => m.VelocityChart)),
  {
    ssr: false,
  }
);
const ForecastChart = dynamic(
  part(() => import("./charts").then((m) => m.ForecastChart)),
  {
    ssr: false,
  }
);

const NO_LOAD = outlined(SPRINT_LOAD);

const NO_PLANS: CapacityPlan[] = [];
const NO_STORIES: Story[] = [];
const NO_SERIES: SprintSeries[] = [];

const TITLE = "Velocity Tracker";
const DESCRIPTION =
  "Your team's velocity from the shared sprints: the last three finished sprints, graded say/do and points per person-day.";

/** A name short enough for a one-line toast. */
function shortName(name: string, max = 40): string {
  const t = name.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where a new sprint came from, for its history event. */
type NewSprintSource = "add" | "plan";

/**
 * Where the suggested points come from, and how far off the sprint may land.
 * `dates` names the sprint: once the next one is planned, the chart's "next
 * sprint" is that one, and this box makes the one after it.
 */
function suggestionHint(suggested: number, sprint: NextSprint | null, dates: string | null) {
  const byLength = sprint && byLengthText(sprint, "this one's");
  const range = sprint && rangeText(sprint);
  return [
    `Optional. Blank: ${points(suggested)} (${byLength ?? "the velocity"}).`,
    ...(range ? [`${dates ? `A sprint on ${dates}` : "It"} lands ${range}.`] : []),
  ].join(" ");
}

/**
 * Velocity over the shared sprints: each row IS a workspace sprint (the same
 * one Burndown, Burnup, Sprint Comparison and the cockpit show), and an
 * edit writes to it straight away. Closing a sprint goes through the
 * cockpit's close dialog (carry-over, one Undo), never as a side effect of
 * typing points, and new sprints are created through the New sprint dialog
 * only. The example is an in-memory preview and is never saved.
 */
export function VelocityClient() {
  const { log } = useHistoryLogger("velocity");
  const announce = useAnnounce();
  const migration = useSprintMigrationStatus();
  const { sprints: ownSprints, selected, select } = useSelectedSprint();
  const ownPlans = useWorkspaceStore((s) => s.capacityPlans) ?? NO_PLANS;
  const stories = useWorkspaceStore((s) => s.stories) ?? NO_STORIES;
  const allSeries = useWorkspaceStore((s) => s.sprintSeries) ?? NO_SERIES;
  const [cadence] = useCeremonyCadence();
  const today = useToday();

  // The example: read-only, in memory, gone on "Clear example".
  const [example, setExample] = useState<VelocityExample | null>(null);
  const preview = example !== null;
  const sprints = example ? example.sprints : ownSprints;
  const plans = example ? example.capacityPlans : ownPlans;
  const selectedId = example ? example.current.id : selected?.id;

  const [creating, setCreating] = useState<{ source: NewSprintSource; points?: number } | null>(
    null
  );
  const [closingId, setClosingId] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  /* -- Writes ---------------------------------------------------------------- */

  const logUpdate = (id: string, field: string, value: unknown) =>
    log(VELOCITY_ACTIONS.SPRINT_UPDATED, { sprintId: id, field, value });

  const rename = (id: string, name: string) => {
    if (updateSprint(id, { name })) logUpdate(id, "name", name);
  };

  const setGoal = (id: string, goal: string) => {
    if (updateSprint(id, { goal: goal || undefined })) logUpdate(id, "goal", goal);
  };

  const setCommitted = (id: string, n: number) => {
    if (updateSprint(id, { pointsPlanned: n })) logUpdate(id, "committed", n);
  };

  // Points only: closing the sprint is its own, confirmed step.
  const setCompleted = (id: string, n: number | null) => {
    if (updateSprint(id, completedPointsPatch(n))) logUpdate(id, "completed", n);
  };

  const removeSprint = (sprint: Sprint) => {
    let restore: (() => void) | null = null;
    const name = shortName(sprint.name);
    const label = name
      ? `Removed “${name}” from every sprint tool`
      : "Removed a sprint from every sprint tool";
    // Said here, so nobody looks for the sprint's open work in vain.
    const open = carryOver(sprint, useWorkspaceStore.getState().stories).stories.length;
    const description =
      open > 0
        ? `${open} unfinished ${open === 1 ? "story" : "stories"} went back to the backlog.`
        : undefined;
    undoable({
      label,
      description,
      apply: () => {
        restore = removeSprintWithSeries(sprint.id);
        log(VELOCITY_ACTIONS.SPRINT_REMOVED, { sprintId: sprint.id, name: sprint.name });
      },
      revert: () => restore?.(),
    });
    announce(description ? `${label}. ${description}` : label);
  };

  const closing = closingId ? ownSprints.find((s) => s.id === closingId) : undefined;
  // The close just made, so the dialog's finished step can add the goal
  // answer to it (and to its Undo).
  const lastClose = useRef<ClosedSprint | null>(null);

  // The cockpit's close: the sprint, its points and every story it moves
  // are one change with one Undo.
  const confirmClose = (sprintId: string, done: number, carry?: CarryOverPlan) => {
    const current = useWorkspaceStore.getState().sprints.find((s) => s.id === sprintId);
    if (!current) return;
    const closed: { result: ClosedSprint | null } = { result: null };
    const label = `Closed ${current.name} with ${points(done)} done`;
    // The close dialog starts from the board's (or the daily log's) number,
    // not the one typed in the row: say when the close replaced it, so it
    // isn't lost without a word and Undo can bring it back.
    const typed = current.pointsCompleted;
    const replaced =
      typeof typed === "number" && Number.isFinite(typed) && typed !== done
        ? `It replaces the ${points(typed)} typed here.`
        : undefined;
    const description = [carryOverLine(carry), replaced].filter(Boolean).join(" ") || undefined;
    undoable({
      label,
      description,
      apply: () => {
        closed.result = closeSprint(sprintId, done, carry);
      },
      revert: () => closed.result?.revert(),
    });
    const result = closed.result;
    lastClose.current = result;
    if (!result) return;
    log(VELOCITY_ACTIONS.SPRINT_CLOSED, {
      sprintId,
      name: result.sprint.name,
      pointsPlanned: result.sprint.pointsPlanned,
      pointsCompleted: done,
      ...(carry
        ? {
            carryOver: carry.target,
            unfinished: carry.stories.length,
            moved: result.moved,
            ...(result.movedTo ? { movedTo: result.movedTo.id } : {}),
          }
        : {}),
    });
    announce(replaced ? `${label}. ${replaced}` : label);
  };

  const onCreated = (sprint: Sprint) => {
    const source = creating?.source ?? "add";
    setExample(null);
    select(sprint.id);
    log(source === "plan" ? VELOCITY_ACTIONS.NEXT_SPRINT_PLANNED : VELOCITY_ACTIONS.SPRINT_ADDED, {
      sprintId: sprint.id,
      name: sprint.name,
      committed: sprint.pointsPlanned,
    });
    announce(`Added ${sprint.name}`);
  };

  /* -- Derived rows and numbers ---------------------------------------------- */

  const rows = useMemo(
    () => toVelocityRows(sprints, plans, { includeExamples: preview }),
    [sprints, plans, preview]
  );
  const summary = useMemo(
    () => velocitySummary(sprints, plans, { includeExamples: preview }),
    [sprints, plans, preview]
  );
  const verdict = velocityVerdict(rows, summary);
  const sprintById = useMemo(() => new Map(sprints.map((s) => [s.id, s])), [sprints]);

  // Only finished sprints (done, with completed points) feed the analytics:
  // a planned or running sprint would drag the average toward zero.
  const finished = useMemo(() => finishedRows(rows), [rows]);
  const completedSeries = useMemo(() => finished.map((r) => r.completed), [finished]);
  const n = completedSeries.length;

  const finishedSprints = useMemo(
    () => finished.flatMap((r) => sprintById.get(r.id) ?? []),
    [finished, sprintById]
  );

  // Sprints of different lengths are compared by the working day: in points
  // alone, a steady team that moved to shorter sprints is trending down.
  const comparable = useMemo(
    () => comparablePoints(finishedSprints, sprints, cadence),
    [finishedSprints, sprints, cadence]
  );
  const showTrend = enoughData(n, "trend") && !comparable.perDay;
  const chartData = useMemo<VelocityChartRow[]>(() => {
    // Cancelled sprints stay in the table (to be fixed or removed), not the chart.
    const plotted = rows.filter((r) => r.status !== "cancelled");
    const fit = showTrend ? fitLine(completedSeries) : null;
    const finishedIndex = new Map(finished.map((r, i) => [r.id, i]));
    return plotted.map((r) => {
      const i = finishedIndex.get(r.id);
      const rolling = summary.rolling.get(r.id);
      return {
        name: r.name,
        committed: r.committed,
        completed: i !== undefined ? r.completed : null,
        ...(r.sayDo ? { grade: r.sayDo.grade, sayDoPct: r.sayDo.pct } : {}),
        // The rolling velocity once its window is full.
        ...(i !== undefined && i >= DEFAULT_VELOCITY_WINDOW - 1 && rolling !== undefined
          ? { rollingAvg: rolling }
          : {}),
        ...(fit && i !== undefined
          ? { trend: Math.max(0, Math.round((fit.slope * i + fit.intercept) * 10) / 10) }
          : {}),
      };
    });
  }, [rows, finished, completedSeries, showTrend, summary.rolling]);
  const chartText = useMemo(
    () => velocityChartText(chartData, summary.velocity),
    [chartData, summary.velocity]
  );

  /* -- Advanced analysis: each method only from its minimum sample -------- */

  // One answer for the sprint that comes next: this chart, the export, the
  // card above and Home quote the same number and range.
  const expected = useMemo(() => forecastNextSprint(sprints, cadence), [sprints, cadence]);
  const forecast = enoughData(n, "forecast") ? expected : null;
  const markers = useMemo(
    () =>
      buildChangepointMarkers(
        finished.map((r, i) => ({ name: r.name, completed: comparable.values[i] })),
        { perDay: comparable.perDay }
      ),
    [finished, comparable]
  );
  const trendTest = useMemo(
    () => (enoughData(n, "trend") ? mannKendall(comparable.values) : null),
    [n, comparable]
  );
  const forecastData = useMemo<VelocityChartRow[]>(() => {
    const data: VelocityChartRow[] = finished.map((r) => ({
      name: r.name,
      committed: r.committed,
      completed: r.completed,
    }));
    const fc = forecast;
    if (fc && data.length > 0) {
      const last = data[data.length - 1];
      // The line and the band both start at the last finished sprint's points.
      data[data.length - 1] = {
        ...last,
        forecast: last.completed ?? undefined,
        band80Lower: last.completed ?? undefined,
        band80Upper: last.completed ?? undefined,
      };
      data.push({
        name: "Next",
        committed: 0,
        completed: null,
        forecast: fc.points,
        band80Lower: fc.low80 ?? fc.points,
        band80Upper: fc.high80 ?? fc.points,
        forecastOnly: true,
      });
    }
    return data;
  }, [finished, forecast]);
  const forecastText = useMemo(
    () => forecastChartText(forecastData, markers, forecast),
    [forecastData, markers, forecast]
  );
  // In points, so at the next sprint's length, as the forecast's range is.
  const atNext = useMemo(
    () => pointsAtNextLength(finishedSprints, sprints, cadence),
    [finishedSprints, sprints, cadence]
  );
  const spread = enoughData(n, "distribution") ? stdDev(atNext.points) : null;

  /* -- The tiles' pictures ------------------------------------------------- */

  const spreadPicture = useMemo(
    () => (spread === null ? undefined : spreadArt(atNext.points, spread)),
    [atNext, spread]
  );
  const sayDoTop = useMemo(() => sayDoScale(rows.map((r) => r.sayDo?.pct ?? 0)), [rows]);

  /* -- Export data --------------------------------------------------------- */

  const csvData = useMemo(
    () => ({
      headers: [
        "Sprint",
        "Status",
        "Goal",
        "Committed",
        "Completed",
        "Say/do %",
        "Points per person-day",
      ],
      rows: rows.map((r) => [
        r.name,
        statusLabel(r.status),
        r.description ?? "",
        r.committed,
        r.completed ?? "",
        r.sayDo ? r.sayDo.pct : "",
        r.perDay ?? "",
      ]),
    }),
    [rows]
  );

  const markdown = useMemo(
    () => toMarkdown(rows, new Date(), { summary, verdict, next: expected }),
    [rows, summary, verdict, expected]
  );

  const promptConfig = useMemo(
    () => ({
      toolName: TITLE,
      prompts: velocityPrompts(
        finished.map((r) => ({ name: r.name, committed: r.committed, completed: r.completed })),
        {
          velocity: summary.velocity,
          sayDo: {
            count: summary.sayDo.count,
            met: summary.sayDo.byGrade.met,
            pct: summary.sayDo.pct,
          },
          spread,
          spreadAt: atNext.at,
          trend: trendTest ? trendTest.trend : "not enough sprints to say",
        }
      ),
    }),
    [finished, summary, spread, atNext.at, trendTest]
  );

  /* -- Plan next sprint -------------------------------------------------- */

  const nextDates = useMemo(() => nextSprintDates(ownSprints, cadence), [ownSprints, cadence]);
  // The plan box is about the sprint it would create, which comes after any
  // already planned: its own dates, so its own number.
  const newDates = useMemo(
    () => ({
      startDate: nextDates.start,
      endDate: endDateFor(nextDates.start, nextDates.lengthDays),
    }),
    [nextDates]
  );
  const newSprint = useMemo(
    () => nextSprint(ownSprints, { next: newDates, cadence }),
    [ownSprints, newDates, cadence]
  );
  const suggested = newSprint === null || preview ? undefined : Math.round(newSprint.points);
  const [planDraft, setPlanDraft] = useState("");
  const [planError, setPlanError] = useState<string | null>(null);
  const planInput = useRef<HTMLInputElement>(null);
  const planNext = (e: React.FormEvent) => {
    e.preventDefault();
    // Text a number box can't read ("5-") comes as blank, which here means the velocity.
    const check = planInput.current?.validity?.badInput
      ? { ok: false as const, error: POINTS_ERROR }
      : validatePoints(planDraft, true);
    if (!check.ok) {
      setPlanError(check.error);
      // Submitted with the button: take the user to the field that's wrong.
      planInput.current?.focus();
      return;
    }
    setPlanError(null);
    // Nothing is saved here: the dialog shows the name, dates and points first.
    setCreating({ source: "plan", points: check.value ?? suggested });
  };

  /* -- Render -------------------------------------------------------------- */

  const newSprintDialog = (
    <NewSprintDialog
      open={creating !== null}
      onOpenChange={(open) => {
        if (!open) setCreating(null);
      }}
      onCreated={(s) => {
        onCreated(s);
        setPlanDraft("");
      }}
      defaultName={nextSprintName(ownSprints)}
      defaultPoints={creating?.points}
    />
  );

  const closeDialog = closing && (
    <CloseSprintDialog
      open
      onOpenChange={(open) => {
        if (!open) setClosingId(null);
      }}
      sprint={closing}
      series={seriesFor(allSeries, closing.id)}
      mode="close"
      stories={stories}
      sprints={ownSprints}
      onConfirm={(done, carry) => confirmClose(closing.id, done, carry)}
      // The finished step's goal answer joins that close, under its Undo.
      onGoalOutcome={(values) => {
        if (lastClose.current?.sprint.id === closing.id) lastClose.current.answerGoal(values);
      }}
    />
  );

  const wrap = (children: React.ReactNode) => (
    <ToolPageWrapper
      toolId="velocity"
      title={TITLE}
      description={DESCRIPTION}
      category="Metrics & Dashboards"
      nextStep={{ preview }}
    >
      {children}
      {newSprintDialog}
      {closeDialog}
    </ToolPageWrapper>
  );

  if (migration === "pending" && !example) {
    return wrap(
      <p role="status" className="py-12 text-center text-sm text-sub">
        Loading sprints…
      </p>
    );
  }

  if (rows.length === 0) {
    return wrap(
      <EmptyState
        picture={AMR_VELOCITY}
        icon={Activity}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="toolkit"
              onClick={() => setCreating({ source: "add" })}
            >
              <Plus aria-hidden="true" />
              Create your first sprint
            </Button>
            <ImportHistoryButton toolId="velocity" />
            <LoadExampleButton onLoad={() => setExample(buildExample(today))} />
          </div>
        }
      >
        No sprints yet. Add each sprint with the points the team committed to; close it with the
        points it finished. Burndown, Burnup, Sprint Comparison and the cockpit use the same
        sprints.
      </EmptyState>
    );
  }

  const v = summary.velocity;
  // More sprints closed without points wouldn't fill the tiles below.
  const finishedUnit = v.unpointed
    ? (["finished sprint with points", "finished sprints with points"] as const)
    : (["finished sprint", "finished sprints"] as const);
  const sd = summary.sayDo;
  const pd = summary.perPersonDay;
  // Each figure reads its own window: name the sprints behind each one.
  const vSpan = sprintSpan(v.sprintIds, rows);
  const sdSpan = sprintSpan(
    sd.sprints.map((x) => x.sprintId),
    rows
  );
  const pdSpan = sprintSpan(
    pd.perSprint.map((x) => x.sprintId),
    rows
  );

  return wrap(
    <div ref={exportRef} className="space-y-6">
      {example && (
        <div>
          <ExampleNotice onClear={() => setExample(null)} readOnly />
          <div className="-mt-2 flex flex-wrap items-center gap-2 text-xs text-sub">
            <span>
              Example: four finished sprints and one running, each with a capacity plan. A preview
              only: nothing in it is saved.
            </span>
            <Button
              type="button"
              size="sm"
              variant="toolkit"
              onClick={() => setCreating({ source: "add" })}
            >
              <Plus aria-hidden="true" />
              Start your own
            </Button>
          </div>
        </div>
      )}

      <p className="text-sm font-medium text-text">{verdict}</p>

      {/* ---- Tiles: the shared definitions, each from its minimum sample ---- */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2 @4xl:grid-cols-4">
          <StatCard
            label="Velocity"
            value={v.average === null ? "—" : fmt(v.average)}
            unit={v.average === null ? undefined : "pts"}
            hint={
              v.average === null
                ? v.unpointed
                  ? noVelocityReason(v)
                  : "Close a sprint with its completed points"
                : v.count === 1
                  ? `The last finished sprint (${vSpan})`
                  : `Last ${v.count} finished sprints, by end date (${vSpan})`
            }
            art={v.average === null ? NO_LOAD : SPRINT_LOAD}
          />
          <StatCard
            label="Met the commitment"
            value={
              sd.count === 0 ? (
                "—"
              ) : (
                <>
                  <span className="block">{`${sd.byGrade.met} of ${sd.count}`}</span>
                  {/* How each of them went, oldest first; the hint counts them in words. */}
                  <span className="mt-1.5 flex flex-wrap gap-1.5 print:hidden" aria-hidden="true">
                    {sd.sprints.map((x) => (
                      <InkArt
                        key={x.sprintId}
                        drawing={SAY_DO_FLAGS[x.grade]}
                        still
                        className="h-6 w-6 shrink-0"
                      />
                    ))}
                  </span>
                </>
              )
            }
            hint={
              sd.count === 0
                ? "No finished sprint with a commitment yet"
                : `Last ${plural(sd.count, "sprint")} with a commitment (${sdSpan}), 90–110% of it · mean ${sd.meanSayDoPct}% · ${sd.byGrade.close} close, ${sd.byGrade.missed} missed, ${sd.byGrade.over} over`
            }
            art={sd.count === 0 ? FLAG_ASKED : undefined}
          />
          {pd.average !== null && pd.count >= MIN_SAMPLE.average ? (
            <StatCard
              label="Per person-day"
              value={perDayText(pd.average)}
              unit="pts"
              hint={`Last ${plural(pd.count, "sprint")}, from their capacity plans (${pdSpan})`}
              art={PERSON_DAY}
            />
          ) : v.count < MIN_SAMPLE.average ? (
            // Plans can't make up for sprints that haven't finished yet.
            <NotEnoughData
              have={v.count}
              need="average"
              unit={finishedUnit}
              action="Close"
              what="points per person-day"
              className="h-full"
            />
          ) : (
            <div className="flex h-full flex-col gap-1">
              <NotEnoughData
                have={pd.count}
                need="average"
                unit={[
                  `capacity plan for the last ${DEFAULT_VELOCITY_WINDOW} sprints`,
                  `capacity plans for the last ${DEFAULT_VELOCITY_WINDOW} sprints`,
                ]}
                action="Add"
                what="points per person-day"
                className="flex-1"
              />
              {!preview && (
                <Link
                  href="/capacity-planner"
                  className="px-1 text-xs text-accent underline-offset-2 hover:underline"
                >
                  Plan capacity in Capacity Planner
                </Link>
              )}
            </div>
          )}
          {spread !== null ? (
            <StatCard
              label="Spread"
              value={`±${fmt(spread)}`}
              unit="pts"
              hint={`Standard deviation over ${plural(n, "finished sprint")}${atNext.at ? `, each ${atNext.at}` : ""}`}
              art={spreadPicture}
            />
          ) : (
            <NotEnoughData
              have={n}
              need="distribution"
              unit={finishedUnit}
              action="Close"
              what="the spread"
              className="h-full"
            />
          )}
        </div>
      </div>

      {/* ---- Chart ---- */}
      <ChartCard
        title="Velocity chart"
        icon={Activity}
        height={350}
        summary={chartText.summary}
        table={chartText.table}
        headerExtras={
          <>
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename="velocity-tracker"
              csvData={csvData}
              markdown={markdown}
              targetRef={exportRef}
            />
          </>
        }
      >
        <VelocityChart data={chartData} />
      </ChartCard>
      {!enoughData(n, "trend") && n > 0 && (
        <NotEnoughData
          have={n}
          need="trend"
          unit={finishedUnit}
          action="Close"
          what="a trend line"
          amr
        />
      )}

      {/* ---- Advanced: forecast, change points, trend test ---- */}
      <AdvancedAnalysis summary="Advanced analysis: forecast and trend tests">
        {enoughData(n, "forecast") ? (
          <ChartFigure
            label="Velocity forecast"
            summary={forecastText.summary}
            table={forecastText.table}
            caption="Completed points and the forecast by sprint"
            plotClassName="h-[260px]"
          >
            <ForecastChart data={forecastData} markers={markers} />
          </ChartFigure>
        ) : (
          <NotEnoughData
            have={n}
            need="forecast"
            unit={finishedUnit}
            action="Close"
            what="a forecast of the next sprint"
          />
        )}
        {!enoughData(n, "changePoint") && (
          <NotEnoughData
            have={n}
            need="changePoint"
            unit={finishedUnit}
            action="Close"
            what="lasting changes in velocity"
          />
        )}
        {trendTest ? (
          <p className="text-sm text-text">
            {trendTest.significant
              ? `Mann-Kendall: velocity is trending ${trendTest.trend} (${pText(trendTest.pValue)}). The forecast is an average of recent sprints, so expect the next one nearer its ${trendTest.trend === "up" ? "upper" : "lower"} end.`
              : `Mann-Kendall: no significant trend over ${plural(n, "finished sprint")} (${pText(trendTest.pValue)}).`}
            {comparable.perDay &&
              " The sprints differ in length, so this goes by points a working day."}
          </p>
        ) : (
          <NotEnoughData
            have={n}
            need="trend"
            unit={finishedUnit}
            action="Close"
            what="a trend test"
          />
        )}
      </AdvancedAnalysis>

      {/* ---- Plan next sprint: through the New sprint dialog ---- */}
      {!example && (
        <SectionCard title="Plan next sprint" titleSize="lg" headerClassName="pb-4" icon={Gauge}>
          <form
            onSubmit={planNext}
            noValidate
            className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,16rem)_auto]"
          >
            <Field
              label="Points to commit"
              hint={
                suggested === undefined
                  ? v.unpointed
                    ? "Optional. There is no velocity to suggest a number from."
                    : "Optional. Close a sprint first to get a suggestion from the velocity."
                  : suggestionHint(suggested, newSprint, sprintDates(newDates))
              }
              error={planError ?? undefined}
            >
              {(control) => (
                <Input
                  {...control}
                  ref={planInput}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={planDraft}
                  placeholder={suggested === undefined ? "Points" : String(suggested)}
                  onChange={(e) => {
                    setPlanDraft(e.target.value);
                    if (planError) setPlanError(null);
                  }}
                  className="bg-surface-deep border-border text-text font-data"
                />
              )}
            </Field>
            <Button type="submit" size="sm" variant="toolkit" className="gap-1.5 sm:mt-7">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Commit
            </Button>
          </form>
          <p className="mt-2 text-xs text-sub">
            Commit opens the new sprint with its name and dates to check before it is saved.
            {needMore(v.count, "average") > 0 && v.count > 0
              ? ` The velocity is from ${plural(v.count, "sprint")} only, so plan with care.`
              : ""}
          </p>
        </SectionCard>
      )}

      {/* ---- Data table ---- */}
      <SectionCard
        title="Sprint data"
        titleSize="lg"
        headerClassName="pb-4"
        contentClassName="space-y-3"
        actions={
          !example && (
            <div className="flex flex-wrap justify-end gap-2">
              <ImportHistoryButton toolId="velocity" variant="outline" />
              <Button
                size="sm"
                variant="toolkit"
                onClick={() => setCreating({ source: "add" })}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add sprint
              </Button>
            </div>
          )
        }
      >
        <p className="px-1 text-xs text-sub">
          These are your shared sprints: changes show in Burndown, Burnup, Sprint Comparison and the
          cockpit too. Oldest first by end date, the order velocity counts them in.
        </p>
        <div className="hidden grid-cols-[1fr_0.6fr_0.6fr_auto] gap-3 border-b border-border px-1 pb-2 sm:grid">
          <span className="text-xs font-medium uppercase tracking-wider text-sub">Sprint</span>
          <span className="text-xs font-medium uppercase tracking-wider text-sub">Committed</span>
          <span className="text-xs font-medium uppercase tracking-wider text-sub">Completed</span>
          <span className="w-9" />
        </div>

        {rows.map((row) => {
          const sprint = sprintById.get(row.id);
          if (!sprint) return null;
          return (
            <SprintRow
              key={row.id}
              row={row}
              sprint={sprint}
              selected={row.id === selectedId}
              readOnly={preview}
              sayDoTop={sayDoTop}
              today={today}
              onRename={(val) => rename(row.id, val)}
              onGoal={(val) => setGoal(row.id, val)}
              onCommitted={(val) => setCommitted(row.id, val)}
              onCompleted={(val) => setCompleted(row.id, val)}
              onRequestClose={() => {
                select(row.id);
                setClosingId(row.id);
              }}
              onRemove={() => removeSprint(sprint)}
            />
          );
        })}
      </SectionCard>
    </div>
  );
}
