"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { nanoid } from "nanoid";
import { useShallow } from "zustand/react/shallow";
import { Clock, FileUp, GitPullRequest, Layers, Pencil, Trash2, TrendingUp } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { ChartCard, ChartFigure } from "@/components/shared/chart-card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { KpiGrid } from "@/components/shared/kpi-grid";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard } from "@/components/shared/stat-card";
import { ExampleNotice, LoadExampleButton, exampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useToday } from "@/hooks/use-today";
import { generateCodeReviewPrompts } from "@/lib/ai-prompts/code-review-metrics";
import { bootstrapQuantile } from "@/lib/analytics/bootstrap";
import { xmrLimits } from "@/lib/analytics/control-chart";
import { enoughData } from "@/lib/analytics/min-sample";
import { periodLabel } from "@/lib/analytics/periods";
import { mannKendall } from "@/lib/analytics/trend-test";
import { listAnd, plural } from "@/lib/charts/chart-text";
import { CODE_REVIEW_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { AMR_CODE_REVIEW } from "@/lib/mascot/pictures/code-review";
import {
  CODE_REVIEW_LOG_ID,
  formatReviewHours,
  isOpen,
  newSampleId,
  nowWallClock,
  openFor,
  prKey,
  reviewSummary,
  reviewTimes,
  reviewVerdict,
  sampleFromDraft,
  windowMinutes,
  workingBasisLabel,
  type ReviewTimes,
} from "@/lib/quality/review";
import { cadenceCalendar, normalizeCadence } from "@/lib/sprints/cadence";
import { selectCadenceDoc } from "@/lib/sprints/use-ceremony-cadence";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  CodeReviewLog,
  CodeReviewWorkingWindow,
  PrSample,
} from "@/lib/stores/workspace-types";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { CsvImport } from "./csv-import";
import { buildExample } from "./example";
import { reviewMarkdown } from "./markdown";
import { ReviewTrack, planReviewTrack } from "./review-track";
import { SampleForm, type SampleDraftText } from "./sample-form";
import {
  bandChartText,
  hoursText,
  importBasisText,
  p85Hint,
  scatterText,
  stateText,
  waitHint,
  waitingText,
  weeklyChartText,
  whenText,
  type ScatterPoint,
} from "./view";
import { WorkWeek } from "./work-week";
import { WorkingWindowForm } from "./working-window";
import { pText } from "@/lib/analytics/p-text";

// Recharts loads with each chart, not the page. The fixed-height boxes
// reserve the space while the chunk loads.
const BandChart = dynamic(
  part(() => import("./charts").then((m) => m.BandChart)),
  { ssr: false }
);
const WeeklyMedianChart = dynamic(
  part(() => import("./charts").then((m) => m.WeeklyMedianChart)),
  {
    ssr: false,
  }
);
const PrSizeScatterChart = dynamic(
  part(() => import("./charts").then((m) => m.PrSizeScatterChart)),
  {
    ssr: false,
  }
);

// A stable empty list: zustand re-renders forever on a selector that
// returns a fresh array each call.
const NONE: PrSample[] = [];

/** Weeks with a median before the weekly line is drawn: one point is the verdict's job. */
const CHART_MIN_WEEKS = 2;

type Write = (fn: (log: CodeReviewLog) => CodeReviewLog) => void;

const storedLog = () =>
  (useWorkspaceStore.getState().codeReviewLogs ?? []).find((d) => d.id === CODE_REVIEW_LOG_ID) ??
  null;

const samplesOf = (log: CodeReviewLog | null | undefined) =>
  Array.isArray(log?.samples) ? log.samples : NONE;

/**
 * The synced singleton (CODE_REVIEW_LOG_ID) that agents write too. Every
 * write starts from the stored log and spreads it, so the working window an
 * agent set (set_working_window) is kept; the old hook upserted
 * {id, samples} and erased it.
 */
function useCodeReviewLog(): [CodeReviewLog | null, Write] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.codeReviewLogs ?? []).find((d) => d.id === CODE_REVIEW_LOG_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertCodeReviewLog);
  const write: Write = (fn) => {
    const cur = storedLog();
    const base: CodeReviewLog = cur
      ? { ...cur, samples: samplesOf(cur) }
      : { id: CODE_REVIEW_LOG_ID, samples: [] };
    const next = fn(base);
    if (next !== base) upsert({ ...next, id: CODE_REVIEW_LOG_ID });
  };
  return [doc ?? null, write];
}

/** Focus what `find` returns once React has re-rendered (the focused control may have gone). */
function focusSoon(find: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => find()?.focus());
}

const firstFieldOf = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>("input, select, textarea");

/**
 * The PRs' Edit buttons, one per PR in screen order (the table's sort). The
 * table and its phone cards both render them (one of the two hidden), so
 * the ones on screen are used when any are.
 */
function editButtons(): HTMLElement[] {
  const all = Array.from(document.querySelectorAll<HTMLElement>("[data-edit-pr]"));
  const shown = all.filter((el) => el.getClientRects().length > 0);
  const seen = new Set<string>();
  return (shown.length > 0 ? shown : all).filter((el) => {
    const id = el.getAttribute("data-edit-pr") ?? "";
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

const editButtonOf = (id: string) =>
  editButtons().find((el) => el.getAttribute("data-edit-pr") === id);

/** Focus the Edit button of PR `id` once React has re-rendered. */
function focusEditButton(id: string) {
  focusSoon(() => editButtonOf(id));
}

/** The PR after `id` on screen, else the one before it: where focus goes when it is deleted. */
function neighbourPr(id: string): string | null {
  const ids = editButtons().map((el) => el.getAttribute("data-edit-pr"));
  const at = ids.indexOf(id);
  return (at < 0 ? null : (ids[at + 1] ?? ids[at - 1])) ?? null;
}

const finite = (xs: readonly (number | null)[]) =>
  xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));

const prName = (s: PrSample, today: string) =>
  s.prNumber ? `PR ${s.prNumber}` : `the PR opened ${whenText(s.openedAt, today)}`;

/**
 * A link or an email typed as a PR or an author wraps, or it pushes the
 * dates and Edit off the table. Only those: a name that may break anywhere
 * is broken in the middle ("Moham/med") as soon as the table is tight.
 */
const longText = (text: string) =>
  /[^\s-]{20,}/.test(text) ? "[overflow-wrap:anywhere]" : undefined;

interface Row {
  sample: PrSample;
  times: ReviewTimes;
  /** An open PR's working hours so far, up to when it was last saved; null when it can't be timed. */
  openH: number | null;
}

export function CodeReviewMetricsClient() {
  const [stored, writeStored] = useCodeReviewLog();
  const today = useToday();
  // The team calendar: the ceremony cadence's working days and holidays.
  const cadence = useWorkspaceStore(selectCadenceDoc);
  const calendar = useMemo(() => cadenceCalendar(normalizeCadence(cadence)), [cadence]);
  // The example lives here only: nothing in it reaches the workspace.
  const [example, setExample] = useState<CodeReviewLog | null>(null);
  const preview = example !== null;
  const doc = example ?? stored;
  const samples = samplesOf(doc);
  const workingWindow = doc?.workingWindow;
  // windowMinutes returns a fresh object, and the memos below run
  // workingHoursBetween over every PR: key it on the times, not the object.
  const winStart = workingWindow?.start;
  const winEnd = workingWindow?.end;
  const win = useMemo(
    () =>
      winStart === undefined || winEnd === undefined
        ? undefined
        : windowMinutes({ start: winStart, end: winEnd }),
    [winStart, winEnd]
  );
  // Bound to the mode the change was made in, so an Undo lands where it
  // was made even if the example is loaded or cleared in between.
  const write: Write = preview ? (fn) => setExample((ex) => (ex ? fn(ex) : ex)) : writeStored;
  const newId = () => (preview ? exampleId(`pr-${nanoid(6)}`) : newSampleId());

  const { log: logHistory } = useHistoryLogger("code-review-metrics");
  // The example's edits aren't the team's history, so they aren't logged.
  const log: typeof logHistory = (...args) => {
    if (!preview) logHistory(...args);
  };
  const announce = useAnnounce();
  const exportRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  // The rows a CSV check found ready, to say what their working hours count.
  const [importReady, setImportReady] = useState<readonly PrSample[] | null>(null);

  const summary = useMemo(
    () => reviewSummary(samples, calendar, win, nowWallClock()),
    [samples, calendar, win]
  );
  const rows: Row[] = useMemo(
    () =>
      samples.map((sample) => ({
        sample,
        times: reviewTimes(sample, calendar, win),
        openH: openFor(sample, calendar, win)?.workingH ?? null,
      })),
    [samples, calendar, win]
  );
  const verdict = reviewVerdict(summary);
  // The export works the summary out again from the log: only when it changes.
  const markdown = useMemo(() => reviewMarkdown(doc, calendar), [doc, calendar]);
  const basis = workingBasisLabel(calendar, workingWindow);
  const describeReady = (ready: readonly PrSample[]) =>
    importBasisText(ready, calendar, workingWindow);
  const importBasis = importReady ? describeReady(importReady) : null;
  const h = summary.headline;
  const track = planReviewTrack(h.medianFirstReviewWorkingH, h.medianCycleWorkingH);
  const editing = samples.find((s) => s.id === editingId);

  /* ── Changes ── */

  function add(draft: SampleDraftText) {
    // datetime-local values are this browser's wall-clock already.
    const sample = sampleFromDraft(draft, newId(), { now: nowWallClock() });
    write((d) => ({ ...d, samples: [...d.samples, sample] }));
    log(CODE_REVIEW_ACTIONS.PR_LOGGED, {
      sampleId: sample.id,
      prNumber: sample.prNumber,
      reviewerCount: sample.reviewerCount,
      commentCount: sample.commentCount,
      linesChanged: sample.linesChanged,
    });
    announce(`Logged ${prName(sample, today)}`);
  }

  function save(s: PrSample, draft: SampleDraftText) {
    // Saving an open PR as it is says it is still open now (openAsOf).
    const next = sampleFromDraft(draft, s.id, { now: nowWallClock() });
    const keys = [...Object.keys(s), ...Object.keys(next)] as (keyof PrSample)[];
    const fields = keys.filter((k, i) => keys.indexOf(k) === i && next[k] !== s[k]);
    closeEditor(s.id);
    if (fields.length === 0) return;
    write((d) => ({ ...d, samples: d.samples.map((x) => (x.id === s.id ? next : x)) }));
    const typed = fields.filter((f) => f !== "openAsOf");
    if (typed.length > 0) log(CODE_REVIEW_ACTIONS.PR_UPDATED, { sampleId: s.id, fields: typed });
    announce(`Saved ${prName(next, today)}`);
  }

  function closeEditor(id: string) {
    setEditingId(null);
    focusEditButton(id);
  }

  function remove(s: PrSample) {
    if (editingId === s.id) setEditingId(null);
    // The focused Delete button goes with its row: focus moves to the
    // neighbouring PR's Edit, or to the log form once none are left.
    const near = neighbourPr(s.id);
    focusSoon(() => (near && editButtonOf(near)) || firstFieldOf(formRef.current));
    removeWithUndo<PrSample>({
      label: `Deleted ${prName(s, today)}`,
      update: (fn) => write((d) => ({ ...d, samples: fn(d.samples) })),
      match: (x) => x.id === s.id,
    });
    log(CODE_REVIEW_ACTIONS.PR_REMOVED, { sampleId: s.id, prNumber: s.prNumber });
    announce(`Deleted ${prName(s, today)}`);
  }

  function importRows(checked: PrSample[], skipped: number, closed: PrSample[]) {
    // The rows were checked against the log at "Check rows". A PR number
    // logged since (by the form, an Undo or an agent's add_sample) is
    // dropped here, as the form and add_sample refuse it, so an import never
    // stores a second copy of one. A row with a logged PR's id brings it up
    // to date, unless it has been merged since; so are the ones to take out.
    const current = samplesOf(preview ? example : storedLog());
    const logged = new Set(current.map((s) => prKey(s.prNumber)).filter((n) => n !== ""));
    const before = new Map(current.map((s) => [s.id, s]));
    const stillOpen = (s: PrSample) => {
      const was = before.get(s.id);
      return was !== undefined && isOpen(was);
    };
    const updated = checked.filter(stillOpen);
    const added = checked.filter((s) => !before.has(s.id) && !logged.has(prKey(s.prNumber)));
    // Where each one was, for Undo.
    const removed = closed
      .filter(stillOpen)
      .map((s) => ({
        was: before.get(s.id) as PrSample,
        at: current.findIndex((x) => x.id === s.id),
      }))
      .sort((a, b) => a.at - b.at);
    const late = checked.length + closed.length - added.length - updated.length - removed.length;
    if (added.length + updated.length + removed.length === 0) {
      announce(`Nothing imported: ${plural(late, "row was", "rows were")} logged since the check`);
      return;
    }
    const lateNote = late > 0 ? `${plural(late, "row")} skipped, logged since the check` : "";
    const ids = new Set(added.map((s) => s.id));
    const fresh = new Map(updated.map((s) => [s.id, s]));
    const gone = new Set(removed.map((r) => r.was.id));
    if (editingId !== null && gone.has(editingId)) setEditingId(null);
    const n = updated.length;
    const steps = [
      ...(added.length > 0 ? [`imported ${plural(added.length, "pull request")}`] : []),
      ...(n > 0
        ? [
            added.length > 0
              ? `updated ${n} open ${n === 1 ? "one" : "ones"}`
              : `updated ${plural(n, "open pull request")}`,
          ]
        : []),
      ...(removed.length > 0
        ? [
            added.length + n > 0
              ? `took out ${removed.length} closed without merging`
              : `took out ${plural(removed.length, "pull request")} closed without merging`,
          ]
        : []),
    ];
    const said = listAnd(steps);
    const done = `${said[0].toUpperCase()}${said.slice(1)}`;
    undoable({
      label: done,
      description: lateNote || undefined,
      apply: () => {
        write((d) => ({
          ...d,
          samples: [
            ...d.samples.filter((s) => !gone.has(s.id)).map((s) => fresh.get(s.id) ?? s),
            ...added,
          ],
        }));
        log(CODE_REVIEW_ACTIONS.PRS_IMPORTED, {
          added: added.length,
          ...(updated.length > 0 ? { updated: updated.length } : {}),
          ...(removed.length > 0 ? { removed: removed.length } : {}),
          skipped: skipped + late,
        });
      },
      // An updated PR goes back to what it was, unless it has changed again
      // since; one taken out goes back to its place.
      revert: () =>
        write((d) => {
          const samples = d.samples
            .filter((s) => !ids.has(s.id))
            .map((s) => (fresh.get(s.id) === s ? (before.get(s.id) as PrSample) : s));
          for (const { was, at } of removed) {
            if (!samples.some((s) => s.id === was.id)) {
              samples.splice(Math.min(at, samples.length), 0, was);
            }
          }
          return { ...d, samples };
        }),
    });
    announce(`${done}${lateNote ? `; ${lateNote}` : ""}`);
  }

  function setWindow(next: CodeReviewWorkingWindow | null) {
    write((d) => {
      const out: CodeReviewLog = { ...d };
      if (next) out.workingWindow = next;
      else delete out.workingWindow;
      return out;
    });
    log(
      CODE_REVIEW_ACTIONS.WORKING_WINDOW_CHANGED,
      next ? { start: next.start, end: next.end } : {}
    );
    announce(
      next
        ? `Counting ${next.start}–${next.end} of each working day`
        : "Counting whole working days"
    );
  }

  /** Each "Delete all" keeps what it took for its own Undo; the working window stays. */
  function deleteAll() {
    const removed = samplesOf(preview ? example : storedLog());
    setEditingId(null);
    undoable({
      label: `Deleted ${plural(removed.length, "pull request")}`,
      apply: () => {
        write((d) => ({ ...d, samples: [] }));
        log(CODE_REVIEW_ACTIONS.CODE_REVIEW_RESET, { samples: removed.length });
      },
      revert: () =>
        write((d) => ({
          ...d,
          samples: [...removed.filter((r) => !d.samples.some((x) => x.id === r.id)), ...d.samples],
        })),
    });
    // The log and its Delete all button give way to the empty state.
    focusSoon(() => firstFieldOf(formRef.current));
  }

  /* ── Exports ── */

  const promptConfig = useMemo(
    () => ({
      toolName: "Code Review Metrics",
      // The page's medians in working hours, on its calendar and working window.
      prompts: generateCodeReviewPrompts({ samples, calendar, workingWindow }),
    }),
    [samples, calendar, workingWindow]
  );

  const csvData = {
    headers: [
      "PR Number",
      "Author",
      "Opened At",
      "First Review At",
      "Merged At",
      "Hours to first review (working)",
      "Cycle hours (working)",
      "Cycle hours (elapsed)",
      "Open as of",
      "Open so far (working)",
      "Reviewer Count",
      "Comment Count",
      "Lines Changed",
      "Description",
      "Working hours basis",
    ],
    rows: rows.map(({ sample: s, times: t, openH }) => [
      s.prNumber ?? "",
      s.author,
      s.openedAt,
      s.firstReviewAt ?? "",
      s.mergedAt ?? "",
      t.toFirstReviewWorkingH === null ? "" : formatReviewHours(t.toFirstReviewWorkingH),
      t.cycleWorkingH === null ? "" : formatReviewHours(t.cycleWorkingH),
      t.cycleH === null ? "" : formatReviewHours(t.cycleH),
      openH === null ? "" : (s.openAsOf ?? ""),
      openH === null ? "" : formatReviewHours(openH),
      s.reviewerCount,
      s.commentCount,
      s.linesChanged,
      s.description ?? "",
      basis,
    ]),
  };

  // The JSON says what its working hours count too (the calendar is the
  // team's, not the log's): list_state's workingBasis, with the holidays.
  const jsonData = doc && {
    ...doc,
    workingBasis: {
      label: basis,
      workingDays: [...calendar.workingDays],
      holidays: [...calendar.holidays],
      window: win && workingWindow ? { start: workingWindow.start, end: workingWindow.end } : null,
    },
  };

  /* ── Charts ── */

  const bandChart = bandChartText(summary.bySize);
  const weekly = summary.weekly;
  const weeklyChart = weeklyChartText(weekly);
  const timedWeeks = weekly.filter((w) => w.medianCycleWorkingH !== null);
  const weeklyData = weekly.map((w) => ({
    week: w.week.slice(5),
    median: w.medianCycleWorkingH === null ? null : Math.round(w.medianCycleWorkingH * 10) / 10,
  }));
  const scatter: ScatterPoint[] = rows.flatMap(({ sample: s, times: t }) =>
    t.cycleWorkingH === null
      ? []
      : [
          {
            label: s.prNumber ?? whenText(s.openedAt, today),
            linesChanged: s.linesChanged,
            cycleWorkingH: t.cycleWorkingH,
          },
        ]
  );
  const scatterChart = scatterText(scatter);

  // Advanced: bootstrap intervals from MIN_SAMPLE.distribution merges; the
  // weekly medians' control limits and trend from their own minimums.
  const cycles = finite(rows.map((r) => r.times.cycleWorkingH));
  const intervals = enoughData(cycles.length, "distribution")
    ? { p50: bootstrapQuantile(cycles, 0.5), p85: bootstrapQuantile(cycles, 0.85) }
    : null;
  const medians = finite(timedWeeks.map((w) => w.medianCycleWorkingH));
  const control = enoughData(medians.length, "changePoint") ? xmrLimits(medians, true) : null;
  const trend = enoughData(medians.length, "trend") ? mannKendall(medians) : null;

  const columns: DataTableColumn<Row>[] = [
    {
      key: "pr",
      header: "PR",
      primary: true,
      cell: (r) =>
        r.sample.prNumber ? (
          <span className={longText(r.sample.prNumber)}>{r.sample.prNumber}</span>
        ) : (
          <span className="text-sub">No number</span>
        ),
    },
    {
      key: "author",
      header: "Author",
      cell: (r) => <span className={longText(r.sample.author)}>{r.sample.author}</span>,
    },
    {
      key: "opened",
      header: "Opened",
      sortValue: (r) => r.sample.openedAt,
      cell: (r) => <span className="font-data">{whenText(r.sample.openedAt, today)}</span>,
    },
    {
      key: "review",
      header: "First review",
      hiddenBelow: "lg",
      cell: (r) => (
        <span className="font-data">
          {whenText(r.sample.firstReviewAt, today)}
          {r.times.reviewOutOfOrder && <span className="ml-1 text-warning">(out of order)</span>}
        </span>
      ),
    },
    {
      key: "merged",
      header: "Merged",
      hiddenBelow: "lg",
      cell: (r) => <span className="font-data">{whenText(r.sample.mergedAt, today)}</span>,
    },
    {
      key: "state",
      header: "Cycle",
      sortValue: (r) => r.times.cycleWorkingH,
      cell: (r) => (
        <span className={r.times.status === "invalid" ? "text-warning" : "font-data"}>
          {stateText(r.times, r.openH)}
        </span>
      ),
    },
    {
      key: "lines",
      header: "Lines",
      align: "right",
      sortValue: (r) => r.sample.linesChanged,
      cell: (r) => <span className="font-data">{r.sample.linesChanged}</span>,
    },
    {
      key: "comments",
      header: "Comments",
      align: "right",
      hiddenBelow: "lg",
      cell: (r) => <span className="font-data">{r.sample.commentCount}</span>,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (r) => (
        <span className="inline-flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-edit-pr={r.sample.id}
            aria-label={`Edit ${prName(r.sample, today)}`}
            aria-expanded={editingId === r.sample.id}
            onClick={() => setEditingId(r.sample.id)}
          >
            <Pencil aria-hidden="true" />
            Edit
          </Button>
          <IconButton
            label={`Delete ${prName(r.sample, today)}`}
            icon={<Trash2 aria-hidden="true" />}
            onClick={() => remove(r.sample)}
            className="text-sub hover:text-danger"
          />
        </span>
      ),
    },
  ];

  const waiting = waitingText(summary, today);

  return (
    <ToolPageWrapper
      toolId="code-review-metrics"
      title="Code Review Metrics"
      description="Log pull requests by hand or paste a CSV to see time to first review and cycle time in working hours, and how review flows by PR size for the team."
      category="Quality Engineering"
      nextStep={{ preview }}
    >
      <div ref={exportRef} className="space-y-6">
        {preview && (
          <ExampleNotice
            onClear={() => {
              setExample(null);
              setEditingId(null);
            }}
          />
        )}

        <SectionCard title="Log a pull request" icon={GitPullRequest}>
          <div ref={formRef}>
            <SampleForm key={preview ? "example" : "saved"} samples={samples} onSave={add} />
          </div>
        </SectionCard>

        <SectionCard title="Import from CSV" icon={FileUp}>
          <CsvImport
            key={preview ? "example" : "saved"}
            existing={samples}
            newId={newId}
            onImport={importRows}
            describeReady={describeReady}
            onChecked={setImportReady}
          />
          {importBasis && <p className="text-xs text-sub">{importBasis}</p>}
        </SectionCard>

        <SectionCard title="Working hours" icon={Clock} contentClassName="space-y-3">
          <p className="text-sm text-text" id="working-hours-basis">
            Times count <strong>{basis}</strong>. Working days and holidays come from the
            team&apos;s ceremony cadence; set the hours of a working day here, or leave them blank
            to count whole days.
          </p>
          <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
            <WorkWeek days={calendar.workingDays} window={workingWindow} minutes={win} />
            <div className="min-w-0 grow basis-72">
              <WorkingWindowForm
                // It follows a save from elsewhere itself (useStoredItemForm), so
                // a save here leaves focus where it was.
                key={preview ? "example" : "saved"}
                window={workingWindow}
                onSave={(w) => setWindow(w)}
                onClear={() => setWindow(null)}
              />
            </div>
          </div>
        </SectionCard>

        {samples.length === 0 ? (
          <EmptyState
            picture={AMR_CODE_REVIEW}
            icon={GitPullRequest}
            action={<LoadExampleButton onLoad={() => setExample(buildExample(today))} />}
          >
            No pull requests logged yet. Log one above or paste a CSV, or load an example of eight
            weeks of reviews.
          </EmptyState>
        ) : (
          <>
            {track ? (
              <div className="ink-box space-y-3 p-4">
                <p className="text-sm font-medium text-text">{verdict}</p>
                <ReviewTrack plan={track} />
              </div>
            ) : (
              <p className="text-sm font-medium text-text">{verdict}</p>
            )}

            <div className="space-y-2">
              <KpiGrid cols={4}>
                <StatCard
                  variant="compact"
                  icon={Clock}
                  label="Median time to first review"
                  value={hoursText(h.medianFirstReviewWorkingH)}
                  hint={waitHint(summary.toFirstReview, "review")}
                  valueClassName="text-accent"
                />
                <StatCard
                  variant="compact"
                  icon={Clock}
                  label="Median cycle time"
                  value={hoursText(h.medianCycleWorkingH)}
                  hint={waitHint(summary.toMerge, "merge")}
                  valueClassName="text-accent"
                />
                <StatCard
                  variant="compact"
                  icon={Clock}
                  label="P85 cycle time"
                  value={hoursText(h.p85CycleWorkingH)}
                  hint={p85Hint(summary.toMerge)}
                />
                <StatCard
                  variant="compact"
                  icon={GitPullRequest}
                  label="Still open"
                  value={summary.open}
                  hint={
                    summary.awaitingReview
                      ? `${summary.awaitingReview} awaiting a first review`
                      : `${summary.merged} merged`
                  }
                />
              </KpiGrid>
              <p className="text-xs text-sub">
                In working hours: {basis}.
                {summary.invalid > 0 &&
                  ` ${plural(summary.invalid, "PR")} with dates out of order ${summary.invalid === 1 ? "is" : "are"} counted but not timed: edit ${summary.invalid === 1 ? "it" : "them"} below.`}
                {waiting && ` ${waiting}`}
              </p>
            </div>

            <SectionCard title="Review flow by PR size" icon={Layers} contentClassName="space-y-4">
              {summary.largeNoComments > 0 && (
                <CalloutAlert tone="warning">
                  {plural(summary.largeNoComments, "large PR")} (over 400 lines){" "}
                  {summary.largeNoComments === 1 ? "was" : "were"} merged with no review comment.
                </CalloutAlert>
              )}
              <ChartFigure
                label="Median working hours by PR size"
                summary={bandChart.summary}
                table={bandChart.table}
                plotClassName="h-[220px]"
              >
                <BandChart
                  data={summary.bySize.map((b) => ({
                    band: b.label,
                    firstReview:
                      b.medianFirstReviewWorkingH === null
                        ? null
                        : Math.round(b.medianFirstReviewWorkingH * 10) / 10,
                    cycle:
                      b.medianCycleWorkingH === null
                        ? null
                        : Math.round(b.medianCycleWorkingH * 10) / 10,
                  }))}
                />
              </ChartFigure>
            </SectionCard>

            <SectionCard title="Weekly median cycle time" icon={TrendingUp}>
              {timedWeeks.length >= CHART_MIN_WEEKS ? (
                <ChartFigure
                  label="Median working cycle time per week"
                  summary={weeklyChart.summary}
                  table={weeklyChart.table}
                  plotClassName="h-[220px]"
                >
                  <WeeklyMedianChart data={weeklyData} />
                </ChartFigure>
              ) : (
                <NotEnoughData
                  have={timedWeeks.length}
                  need={CHART_MIN_WEEKS}
                  unit={["week with three merges", "weeks with three merges"]}
                  action="Log"
                  what="the weekly median"
                  amr
                />
              )}
            </SectionCard>

            <SectionCard
              title={`Logged pull requests (${samples.length})`}
              icon={GitPullRequest}
              contentClassName="space-y-4"
              actions={
                <>
                  <AiPromptGenerator config={promptConfig} />
                  <ExportButton
                    filename="code-review-metrics"
                    csvData={csvData}
                    jsonData={jsonData}
                    markdown={markdown}
                    targetRef={exportRef}
                  />
                  <Button
                    type="button"
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => setConfirmDeleteAll(true)}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete all
                  </Button>
                  <ConfirmDialog
                    open={confirmDeleteAll}
                    onOpenChange={setConfirmDeleteAll}
                    title={
                      samples.length === 1
                        ? "Delete the 1 pull request?"
                        : `Delete all ${samples.length} pull requests?`
                    }
                    description="The log starts again from nothing, for agents too. The working hours are kept."
                    confirmLabel="Delete all"
                    onConfirm={deleteAll}
                  />
                </>
              }
            >
              <DataTable
                caption="Logged pull requests"
                columns={columns}
                rows={rows}
                rowKey={(r) => r.sample.id}
                defaultSort={{ key: "opened", dir: "desc" }}
              />
              {editing && (
                <EditPanel key={editing.id} title={`Edit ${prName(editing, today)}`}>
                  <SampleForm
                    samples={samples}
                    editing={editing}
                    onSave={(d) => save(editing, d)}
                    onCancel={() => closeEditor(editing.id)}
                  />
                </EditPanel>
              )}
            </SectionCard>

            {scatter.length > 0 && (
              <ChartCard
                title="PR size against working hours to merge"
                icon={Layers}
                height={280}
                summary={scatterChart.summary}
                table={scatterChart.table}
              >
                <PrSizeScatterChart data={scatter} />
              </ChartCard>
            )}

            <AdvancedAnalysis>
              {intervals ? (
                <p className="text-sm text-text">
                  Bootstrap 95% intervals over {plural(cycles.length, "merged PR")}
                  {summary.open > 0 && " alone, without the open ones"}: the median cycle lies
                  between {hoursText(intervals.p50.lower)} and {hoursText(intervals.p50.upper)} of
                  working time, and P85 between {hoursText(intervals.p85.lower)} and{" "}
                  {hoursText(intervals.p85.upper)}.
                </p>
              ) : (
                <NotEnoughData
                  have={cycles.length}
                  need="distribution"
                  unit={["merged pull request", "merged pull requests"]}
                  action="Log"
                  what="intervals around the median"
                />
              )}
              {control ? (
                <ChartFigure
                  label="Weekly median cycle time, with control limits"
                  summary={`A week above ${hoursText(control.ucl)} is out of the usual run; the weekly medians average ${hoursText(control.centerLine)}.`}
                  table={weeklyChart.table}
                  plotClassName="h-[220px]"
                >
                  <WeeklyMedianChart data={weeklyData} control={control} />
                </ChartFigure>
              ) : (
                <NotEnoughData
                  have={medians.length}
                  need="changePoint"
                  unit={["week with three merges", "weeks with three merges"]}
                  action="Log"
                  what="control limits on the weekly median"
                />
              )}
              {trend ? (
                <p className="text-sm text-text">
                  Mann-Kendall over {plural(medians.length, "week")}:{" "}
                  {trend.trend === "none" || !trend.significant
                    ? "no clear trend in the weekly median"
                    : `the weekly median is trending ${trend.trend}`}{" "}
                  ({pText(trend.pValue, 3)}), from {periodLabel(timedWeeks[0].week)}.
                </p>
              ) : (
                <NotEnoughData
                  have={medians.length}
                  need="trend"
                  unit={["week with three merges", "weeks with three merges"]}
                  action="Log"
                  what="a trend test"
                />
              )}
            </AdvancedAnalysis>
          </>
        )}
      </div>
    </ToolPageWrapper>
  );
}

/** The in-place editor under the table, focused when it opens. */
function EditPanel({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, []);
  return (
    <div ref={ref} className="rounded-lg border border-accent/40 bg-card p-3 sm:p-4">
      <h3 className="mb-3 text-sm font-semibold text-text">{title}</h3>
      {children}
    </div>
  );
}
