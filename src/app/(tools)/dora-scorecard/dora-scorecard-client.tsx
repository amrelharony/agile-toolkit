"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { BarChart3, Gauge, Plus, ChevronDown } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ActionRow } from "@/components/shared/action-row";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { ChartFigure } from "@/components/shared/chart-card";
import { EmptyState } from "@/components/shared/empty-state";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { ResetButton } from "@/components/shared/reset-button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useDayClock } from "@/hooks/use-today";
import { generateDoraPrompts } from "@/lib/ai-prompts/dora-scorecard";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  KANBAN_BOARD_ID,
  type DoraDerivedFrom,
  type DoraSample,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { DORA_ACTIONS } from "@/lib/history/event-actions";
import { todayIso } from "@/lib/sprints/series";
import { undoable } from "@/lib/utils/undoable";
import { toast } from "@/lib/utils/toast";
import { cn } from "@/lib/utils";
import { RELEASE_DOC_ID } from "@/lib/releases/gates";
import { cardItems, storyItems } from "@/lib/flow";
import { quarterIndex } from "@/lib/roadmap/quarters";
import {
  DORA_BANDS,
  DORA_BAND_ORDER,
  DORA_METRICS,
  DORA_METRIC_LABEL,
  NOT_MEASURED,
  bandRanges,
  bandsCitation,
  formatMetric,
  type DoraBand,
  type DoraMetric,
} from "@/lib/dora/bands";
import {
  DORA_DOC_ID,
  latestSample,
  measuredValue,
  metricDetail,
  restoreIsAverage,
  sampleBands,
  sortSamples,
  usableSamples,
} from "@/lib/dora/samples";
import { INCIDENT_DOC_ID, deriveDoraSample } from "@/lib/dora/derive";
import { doraVerdict } from "@/lib/dora/verdict";
import { AMR_DORA } from "@/lib/mascot/pictures/dora";
import { metricTrendText, type DoraTrendRow } from "./chart-text";
import { CultureLine } from "./culture-line";
import { analyseDora } from "./analysis";
import { DoraAdvanced } from "./advanced";
import { BandKey } from "./band-key";
import { buildExample } from "./example";
import {
  applyValues,
  newSample,
  nextQuarterToLog,
  restorable,
  type DoraDraft,
  type DoraValues,
} from "./form";
import { LogForm } from "./log-form";
import { BAND_TEXT, SampleRow, type RefillResult } from "./sample-row";
import { toMarkdown } from "./markdown";

export const TOOL_ID = "dora-scorecard";

// Recharts loads with the charts, not the page; the figure reserves the space.
const MetricTrendChart = dynamic(
  part(() => import("./charts").then((m) => m.MetricTrendChart)),
  {
    ssr: false,
  }
);

const NO_SAMPLES: DoraSample[] = [];

const TONE: Record<DoraBand, "success" | "default" | "warning" | "danger"> = {
  Elite: "success",
  High: "default",
  Medium: "warning",
  Low: "danger",
};

/** Charts need two quarters to show a direction. */
const CHART_MIN_QUARTERS = 2;

type SampleUpdate = (fn: (list: readonly DoraSample[]) => DoraSample[]) => void;

/** Writes the scorecard document the agent's tool.dora_scorecard reads too. */
const writeStore: SampleUpdate = (fn) => {
  const { doraScorecards, upsertDoraScorecard } = useWorkspaceStore.getState();
  const cur = (doraScorecards ?? []).find((d) => d.id === DORA_DOC_ID);
  const list = Array.isArray(cur?.samples) ? cur.samples : [];
  upsertDoraScorecard({ ...(cur ?? {}), id: DORA_DOC_ID, samples: fn(list) });
};

/**
 * A sample's metric as the CSV writes it: the number, the change failure
 * rate as a percentage (as the form takes it and the page and the Markdown
 * show it; it is stored 0..1, and the old CSV wrote that fraction under a
 * header with no unit), or "not measured".
 */
function csvCell(s: DoraSample, m: DoraMetric): number | string {
  const v = measuredValue(s, m);
  if (v === null) return NOT_MEASURED;
  return m === "changeFailRate" ? Math.round(v * 100 * 100) / 100 : v;
}

/** A quarter's numbers as the charts plot them: a metric not measured is a gap, never a 0. */
const trendRow = (s: DoraSample): DoraTrendRow => {
  const rate = measuredValue(s, "changeFailRate");
  return {
    quarter: s.quarter,
    deployFreqPerWeek: measuredValue(s, "deployFreqPerWeek"),
    leadTimeHours: measuredValue(s, "leadTimeHours"),
    changeFailRatePct: rate === null ? null : rate * 100,
    mttrHours: measuredValue(s, "mttrHours"),
    bands: sampleBands(s),
    ...(restoreIsAverage(s) ? { restoreIsAverage: true } : {}),
  };
};

/**
 * DORA Scorecard: one sample per quarter of the four DORA metrics, banded
 * by the 2023 Accelerate State of DevOps Report's clusters (lib/dora/bands),
 * typed or filled from the team's releases, boards and incidents, edited in
 * place and deleted with Undo. Charts per metric, each in its own unit; the
 * trend tests and control limits wait for enough quarters, collapsed.
 */
export function DoraScorecardClient() {
  const hydrated = useWorkspaceHydrated();
  const doc = useWorkspaceStore((s) => (s.doraScorecards ?? []).find((d) => d.id === DORA_DOC_ID));
  const releases = useWorkspaceStore((s) =>
    (s.releaseReadinesses ?? []).find((d) => d.id === RELEASE_DOC_ID)
  );
  const stories = useWorkspaceStore((s) => s.stories);
  const flowBoard = useWorkspaceStore((s) =>
    (s.kanbanBoards ?? []).find((b) => b.id === KANBAN_BOARD_ID)
  );
  const incidents = useWorkspaceStore((s) =>
    (s.incidentCommanders ?? []).find((d) => d.id === INCIDENT_DOC_ID)
  );
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const { refFor, returnTo } = useReturnFocus();
  const now = useDayClock();
  const today = todayIso(now);
  // The example lives here only: nothing in it reaches the workspace.
  const [example, setExample] = useState<DoraSample[] | null>(null);
  // The row being edited, and what the log form had typed when its
  // "Edit 2026-Q3" opened it.
  const [editing, setEditing] = useState<{ id: string; seed?: Partial<DoraDraft> } | null>(null);
  const editingId = editing?.id ?? null;
  const setEditingId = (id: string | null) => setEditing(id ? { id } : null);
  const preview = example !== null;

  const stored = useMemo(() => usableSamples(doc, { includeExamples: true }), [doc]);
  const samples = example ?? stored ?? NO_SAMPLES;
  // What Undo checks against: the list as it is when Undo is clicked, not
  // when the toast opened.
  const latestSamples = useRef(samples);
  latestSamples.current = samples;
  const sorted = useMemo(() => sortSamples(samples), [samples]);
  const newestFirst = useMemo(() => [...sorted].reverse(), [sorted]);
  const latest = latestSample(samples);
  const latestBands = latest ? sampleBands(latest) : null;
  const verdict = doraVerdict(samples);
  const rows = useMemo(
    () => sorted.filter((s) => quarterIndex(s.quarter) !== 0).map(trendRow),
    [sorted]
  );
  const analysis = useMemo(() => analyseDora(rows), [rows]);
  const markdown = useMemo(() => toMarkdown(samples), [samples]);
  const storedExamples = !preview && hasExampleItems(stored);

  const update: SampleUpdate = preview
    ? (fn) => setExample((ex) => (ex ? fn(ex) : ex))
    : writeStore;
  // The example's edits aren't the team's history, so they aren't logged.
  const record: typeof log = preview ? () => undefined : log;

  const derive = (quarter: string) =>
    deriveDoraSample({
      quarter,
      releases,
      items: [...storyItems(stories ?? []), ...cardItems(flowBoard?.cards ?? [])],
      incidents,
      today,
    });

  /* ── Changes ──────────────────────────────────────────────────────── */

  const add = (values: DoraValues, derived?: { quarter: string; derivedFrom: DoraDerivedFrom }) => {
    const sample = newSample(values, crypto.randomUUID(), derived, new Date().toISOString());
    undoable({
      label: `Logged ${sample.quarter}`,
      apply: () => {
        update((list) => [...list, sample]);
        record(
          sample.source === "derived" ? DORA_ACTIONS.SAMPLE_DERIVED : DORA_ACTIONS.SAMPLE_LOGGED,
          {
            sampleId: sample.id,
            quarter: sample.quarter,
            deployFreqPerWeek: sample.deployFreqPerWeek,
            leadTimeHours: sample.leadTimeHours,
            changeFailRate: sample.changeFailRate,
            mttrHours: sample.mttrHours,
            ...(sample.derivedFrom ? { derivedFrom: sample.derivedFrom } : {}),
          }
        );
      },
      revert: () => update((list) => list.filter((s) => s.id !== sample.id)),
    });
    announce(`Logged ${sample.quarter}`);
  };

  const startEdit = (s: DoraSample, seed?: Partial<DoraDraft>) =>
    setEditing({ id: s.id, ...(seed && Object.keys(seed).length > 0 ? { seed } : {}) });

  const saveEdit = (s: DoraSample, values: DoraValues, refill?: RefillResult) => {
    const next = applyValues(s, values, new Date().toISOString(), refill);
    if (next !== s) {
      update((list) => list.map((x) => (x.id === s.id ? next : x)));
      record(DORA_ACTIONS.SAMPLE_UPDATED, { sampleId: s.id, quarter: next.quarter });
      announce(`Saved ${next.quarter}`);
    }
    setEditingId(null);
    returnTo(`edit:${s.id}`);
  };

  const cancelEdit = (s: DoraSample) => {
    setEditingId(null);
    returnTo(`edit:${s.id}`);
  };

  /** Undo found a quarter logged again since: say so rather than make it two. */
  const keptOutNotice = (kept: readonly DoraSample[]) => {
    const quarters = kept.map((k) => k.quarter).join(", ");
    const message = `Not put back: ${quarters} ${kept.length === 1 ? "has" : "have"} a new sample since, and a quarter keeps one.`;
    toast(message, { description: "Edit the new sample to change its numbers." });
    announce(message);
  };

  const remove = (s: DoraSample) => {
    // Focus moves to the next row on screen (or the one before) as this one
    // goes; with none left, to the log form's quarter.
    const at = newestFirst.findIndex((x) => x.id === s.id);
    const neighbour = newestFirst[at + 1] ?? newestFirst[at - 1];
    if (editingId === s.id) setEditingId(null);
    let removed: { item: DoraSample; index: number } | null = null;
    undoable({
      label: `Deleted the ${s.quarter || "undated"} sample`,
      apply: () =>
        update((list) => {
          // Reset first: React may run an updater twice (StrictMode).
          removed = null;
          const index = list.findIndex((x) => x.id === s.id);
          if (index >= 0) removed = { item: list[index], index };
          return list.filter((x) => x.id !== s.id);
        }),
      // Like removeWithUndo, back at its old place, but never next to a
      // sample logged for the same quarter since (one quarter, one sample).
      revert: () => {
        const back = removed;
        if (!back) return;
        const { restore, keptOut } = restorable(latestSamples.current, [back.item]);
        if (keptOut.length > 0) return keptOutNotice(keptOut);
        if (restore.length === 0) return;
        update((list) => {
          const next = [...list];
          if (!next.some((x) => x.id === back.item.id)) {
            next.splice(Math.min(back.index, next.length), 0, back.item);
          }
          return next;
        });
      },
    });
    record(DORA_ACTIONS.SAMPLE_REMOVED, { sampleId: s.id, quarter: s.quarter });
    returnTo(neighbour ? `delete:${neighbour.id}` : "log:quarter");
    announce(`Deleted the ${s.quarter || "undated"} sample`);
  };

  // Captured when the reset runs, so Undo puts back exactly what went. Not a
  // ref: a clear made after this one would write over what its Undo needs.
  let cleared: { samples: DoraSample[]; update: SampleUpdate } | null = null;
  const clearAll = () => {
    const before = [...samples];
    cleared = { samples: before, update };
    setEditingId(null);
    update((list) => list.filter((s) => !before.some((b) => b.id === s.id)));
    record(DORA_ACTIONS.DORA_RESET, { samples: before.length });
    // The Quarters list and its button go: focus waits on the log form.
    returnTo("log:quarter");
    announce(`Cleared ${before.length === 1 ? "1 sample" : `${before.length} samples`}`);
  };
  const undoClear = () => {
    const c = cleared;
    if (!c) return;
    // Back where it was cleared from, keeping any sample logged since; a
    // quarter logged again since keeps its new sample.
    const { keptOut } = restorable(latestSamples.current, c.samples);
    c.update((list) => [...restorable(list, c.samples).restore, ...list]);
    if (keptOut.length > 0) keptOutNotice(keptOut);
  };

  const loadExample = () => {
    setExample(buildExample(now));
    setEditingId(null);
  };
  const clearExample = () => {
    if (preview) setExample(null);
    else writeStore((list) => list.filter((s) => !isExampleId(s.id)));
    setEditingId(null);
  };

  const promptConfig = useMemo(
    () => ({ toolName: "DORA Scorecard", prompts: generateDoraPrompts({ samples: sorted }) }),
    [sorted]
  );

  if (!hydrated) {
    return (
      <ToolPageWrapper
        toolId={TOOL_ID}
        title="DORA Scorecard"
        description="The DORA metrics quarter by quarter, with the four classic ones banded by the 2023 State of DevOps Report."
        category="Engineering Excellence"
      >
        <p
          role="status"
          className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-sub"
        >
          Loading the scorecard…
        </p>
      </ToolPageWrapper>
    );
  }

  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="DORA Scorecard"
      description="The DORA metrics quarter by quarter, typed or filled from your releases, boards and incidents, with the four classic ones banded by the 2023 State of DevOps Report."
      category="Engineering Excellence"
      nextStep={{ preview: preview || storedExamples }}
    >
      {(preview || storedExamples) && (
        <div>
          <ExampleNotice onClear={clearExample} />
          {preview && (
            <p className="-mt-2 mb-4 text-xs text-sub">
              Example: six quarters of a team moving to trunk-based delivery. Nothing in it is
              saved; your own scorecard stays as it is.
            </p>
          )}
        </div>
      )}

      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename="dora-scorecard"
          markdown={markdown}
          clipboardText={markdown}
          csvData={{
            headers: [
              "Quarter",
              "Deploys a week",
              "Lead time (h)",
              "Change failure rate (%)",
              "Time to restore (h)",
              "Deployment rework rate (%)",
              "Source",
              "Description",
            ],
            rows: sorted.map((s) => [
              s.quarter,
              ...DORA_METRICS.map((m) => csvCell(s, m)),
              s.reworkRate == null ? "" : Math.round(s.reworkRate * 100 * 100) / 100,
              s.source ?? "manual",
              s.description ?? "",
            ]),
          }}
          jsonData={{ samples: sorted }}
        />
      </ActionRow>

      {latest ? (
        <section aria-labelledby="dora-latest" className="space-y-2">
          <p id="dora-latest" className="text-sm font-medium text-text" aria-live="polite">
            {verdict}
          </p>
          <KpiGrid cols={4} gap="lg">
            {DORA_METRICS.map((m) => {
              const band = latestBands?.[m] ?? null;
              return (
                <StatCard
                  key={m}
                  variant="compact"
                  label={DORA_METRIC_LABEL[m]}
                  value={
                    <>
                      {formatMetric(m, measuredValue(latest, m))}
                      <BandKey band={band} metric={m} className="my-1.5 block h-12 w-[7.5rem]" />
                    </>
                  }
                  hint={[band, metricDetail(latest, m), latest.quarter].filter(Boolean).join(" · ")}
                  tone={band ? TONE[band] : "default"}
                />
              );
            })}
          </KpiGrid>
          <BandsNote quarter={latest.quarter} bands={latestBands} />
        </section>
      ) : (
        <EmptyState
          picture={AMR_DORA}
          icon={Gauge}
          action={!preview ? <LoadExampleButton onLoad={loadExample} /> : undefined}
        >
          No quarters logged yet. Log the last quarter below: type the four numbers, or fill them
          from your releases (Release Readiness), your Sprint and Flow boards and your incidents.
        </EmptyState>
      )}

      <div className="mt-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <SectionCard title="Log a quarter" icon={Plus} titleSize="lg">
          <LogForm
            samples={samples}
            defaultQuarter={nextQuarterToLog(samples, now)}
            now={now}
            today={today}
            derive={derive}
            onAdd={add}
            onEdit={startEdit}
            quarterRef={refFor("log:quarter")}
          />
        </SectionCard>

        <SectionCard title="Trend across quarters" icon={BarChart3} titleSize="lg">
          {rows.length >= CHART_MIN_QUARTERS ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-5">
              {DORA_METRICS.map((m) => {
                const text = metricTrendText(m, rows);
                return (
                  <div key={m}>
                    <h3 className="mb-1 text-sm font-semibold text-text">{DORA_METRIC_LABEL[m]}</h3>
                    <ChartFigure
                      label={`${DORA_METRIC_LABEL[m]} by quarter`}
                      summary={text.summary}
                      table={text.table}
                      plotClassName="h-[180px]"
                    >
                      <MetricTrendChart metric={m} data={rows} />
                    </ChartFigure>
                  </div>
                );
              })}
            </div>
          ) : (
            <NotEnoughData
              have={rows.length}
              need={CHART_MIN_QUARTERS}
              unit={["quarter", "quarters"]}
              action="Log"
              what="each metric's trend"
              amr={rows.length > 0}
            />
          )}
        </SectionCard>
      </div>

      <CultureLine />

      {newestFirst.length > 0 && (
        <SectionCard
          title="Quarters"
          titleSize="lg"
          className="mt-6"
          actions={
            <ResetButton
              label="Clear all samples"
              title="Clear every quarter from the scorecard?"
              description={`All ${samples.length === 1 ? "1 sample" : `${samples.length} samples`} go, with their notes.`}
              confirmLabel="Clear samples"
              doneLabel="Cleared the scorecard"
              onReset={clearAll}
              onUndo={undoClear}
            />
          }
        >
          <ul className="space-y-2" aria-label="Quarters, newest first">
            {newestFirst.map((s) => (
              <SampleRow
                key={s.id}
                sample={s}
                samples={samples}
                editing={editingId === s.id}
                seed={editingId === s.id ? editing?.seed : undefined}
                now={now}
                today={today}
                derive={derive}
                refFor={refFor}
                onEdit={startEdit}
                onSave={saveEdit}
                onCancel={cancelEdit}
                onDelete={remove}
              />
            ))}
          </ul>
        </SectionCard>
      )}

      {rows.length > 0 && (
        <div className="mt-6">
          <DoraAdvanced analysis={analysis} />
        </div>
      )}
    </ToolPageWrapper>
  );
}

/** Closed by hand, with square shoulders: an oval stretched over a line of words cuts its ends. */
const OWN_CELL = "M13 5Q52 -3 90 3Q100 9 100 50Q99.4 91 90 97Q50 103 9 96Q0 90 0 50Q0.4 8 17 0";

/** A pen ring round the range the latest quarter falls in: the tiles above say it in words. */
function OwnRing({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn("pointer-events-none overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-own-band
    >
      <path
        className="ink-rule ink-tone-ink"
        d={OWN_CELL}
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Whose bands these are, and each band's range, behind a disclosure. */
function BandsNote({
  quarter,
  bands,
}: {
  quarter: string;
  bands: Record<DoraMetric, DoraBand | null> | null;
}) {
  return (
    <details className="group rounded-lg border border-border bg-card px-3 py-2 text-xs text-sub">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-text [&::-webkit-details-marker]:hidden">
        <HeadingIcon icon={Gauge} seed="dora-band-scale" />
        <span className="min-w-0 flex-1">Bands: {bandsCitation()}. How they&apos;re set</span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="scroll-x-snap relative mt-2">
        <table className="w-full min-w-[520px] text-left">
          <caption className="sr-only">
            DORA bands by metric, {DORA_BANDS.report} {DORA_BANDS.year}
          </caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-1 pr-3 font-medium">
                Band
              </th>
              {DORA_METRICS.map((m) => (
                <th key={m} scope="col" className="py-1 pr-3 font-medium">
                  {DORA_METRIC_LABEL[m]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DORA_BAND_ORDER.map((band, i) => (
              <tr key={band} className="border-b border-border last:border-0">
                <th scope="row" className={`py-1 pr-3 font-medium ${BAND_TEXT[band]}`}>
                  <span className="inline-flex items-center gap-2">
                    <BandKey band={band} className="h-6 w-12" />
                    {band}
                  </span>
                </th>
                {DORA_METRICS.map((m) => {
                  const r = bandRanges(m)[i];
                  return (
                    <td key={m} className="py-1.5 pr-3 text-text">
                      <span className="relative mb-1 inline-block">
                        {r.range}
                        {bands?.[m] === band && (
                          <OwnRing className="absolute -inset-x-3 -inset-y-0.5 h-[calc(100%+0.25rem)] w-[calc(100%+1.5rem)]" />
                        )}
                      </span>
                      <span className="block text-sub">report: {r.cluster}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 flex items-center gap-2" aria-hidden="true">
        <OwnRing className="h-4 w-8 shrink-0" />
        {quarter}
      </p>
      <p className="mt-2">{DORA_BANDS.note}</p>
    </details>
  );
}
