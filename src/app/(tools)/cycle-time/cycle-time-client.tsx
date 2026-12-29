"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { BarChart3, Clock, Hourglass, Keyboard, ListChecks, Target } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { AdvancedAnalysis } from "@/components/shared/advanced-analysis";
import { ResetButton } from "@/components/shared/reset-button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ExampleNotice, LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImportHistoryButton } from "@/components/work-history/import-history-button";
import { generateCycleTimePrompts } from "@/lib/ai-prompts/cycle-time";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { fmt, plural } from "@/lib/charts/chart-text";
import {
  CYCLE_WINDOW_DAYS,
  STAGE_LABEL,
  cleanStageIds,
  lastDaysText,
  type StageId,
} from "@/lib/flow";
import { cycleWindowDaysOf } from "@/lib/health-dashboard/settings";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CYCLE_TIME_ACTIONS } from "@/lib/history/event-actions";
import { AVERAGE, MEDIAN, MOST, SPREAD } from "@/lib/ink/drawings/options/cycle-time";
import { AMR_CYCLE_TIME } from "@/lib/mascot/pictures/cycle-time";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { KANBAN_BOARD_ID, type KanbanCard, type Story } from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import type { CycleTimeNextStepPage } from "@/lib/tools/next-steps";
import { parseNumber } from "@/lib/utils/form";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { cn } from "@/lib/utils";
import { useToday } from "../health-check/use-today";
import { useCycleTimeStore } from "./use-cycle-time-store";
import { SLE_PERCENTILES, type CycleSource, type SlePercentile, type WorkItem } from "./types";
import { SLE_TARGET_DAYS, workflowSle } from "./workflow-sle";
import {
  PERCENTILE_KEYS,
  SOURCE_LABEL,
  ageingPaces,
  ageingRows,
  boardRows,
  boardStages,
  cycleStats,
  finishedWithoutStart,
  histogram,
  periodOptions,
  periodRange,
  rowsFrom,
  rowsIn,
  scatterPoints,
  sleDays,
  trendNeedsLongerPeriod,
  typedRows,
  weeklyMeans,
  withinTarget,
  type CyclePeriod,
} from "./helpers";
import { analyseCycleTimes, trendSentence } from "./analysis";
import { cycleTimeVerdict, daysOrDash, noStartVerdict } from "./verdict";
import { cycleTimeToMarkdown } from "./markdown";
import { buildExample, type CycleTimeExample } from "./example";
import { StatCard } from "./components/stat-card";
import { HistogramTab } from "./components/histogram-tab";
import { ScatterTab } from "./components/scatter-tab";
import { SlePromise } from "./components/sle-promise";
import { WorkItemsTable, typedItemRows, type ItemRow } from "./components/work-items-table";
import { AgeingTable } from "./components/ageing-table";
import { AddItemForm } from "./components/add-item-form";
import { TYPE_ITEM_ID, TYPE_ITEM_TITLE_ID } from "./form";
import { StageSection } from "./components/stage-section";

export const TOOL_ID = "cycle-time";

const NO_STORIES: Story[] = [];
const NO_CARDS: KanbanCard[] = [];
const ALL_SOURCES: readonly CycleSource[] = ["story", "card", "typed"];
const EVERY_SOURCE: ReadonlySet<CycleSource> = new Set(ALL_SOURCES);
const FINISHED = ["finished item", "finished items"] as const;
const dayCount = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** The unit beside a stat card's figure, as `daysOrDash` prints it. */
const dayUnit = (shown: string) => (shown === "1" ? "day" : "days");
/** "between 2 and 4 days", or "3 days" when both ends read the same. */
const dayRange = ({ lower, upper }: { lower: number; upper: number }) =>
  fmt(lower) === fmt(upper) ? plural(lower, "day") : `between ${fmt(lower)} and ${fmt(upper)} days`;
const BOARD_WORDS = { sprint: "the Sprint board", flow: "the Flow board" } as const;
const WEEKS = ["week with a finish", "weeks with a finish"] as const;
/** An Analysis tab: a label that may wrap, centred, in its phone column. */
const ANALYSIS_TAB = "gap-2 max-sm:whitespace-normal max-sm:px-1 max-sm:text-center";
/** Its icon, left out on a phone so the label has the room. */
const ANALYSIS_TAB_ICON = "h-4 w-4 shrink-0 max-sm:hidden";

const INTERPRETATION: Record<(typeof PERCENTILE_KEYS)[number], string> = {
  50: "Half of items finish within this time",
  75: "Most items finish within this time",
  85: "The usual service-level expectation",
  90: "A high-confidence commitment",
  95: "Near the worst case seen",
};

/**
 * The element whose `data-<name>` is `value`, the one on screen: the table
 * draws each row twice (a table from md up, cards below it), one hidden.
 * Ids go in no selector, so need no escaping.
 */
function onScreen(name: string, value: string): HTMLElement | undefined {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-${name}]`)).filter(
    (el) => el.getAttribute(`data-${name}`) === value
  );
  return all.find((el) => el.getClientRects().length > 0) ?? all[0];
}

/**
 * Cycle Time Analyzer: how long work takes from start to finish. Finished
 * stories (Sprint board) and cards (Flow board) are read live from their
 * start and done times through lib/flow, with items typed by hand as the
 * fallback; every source counts days the same way (a same-day item is 1).
 * The figures read one period, which starts as the team's cycle time window
 * (the Team Dashboard's setting), so both pages quote the same P85.
 * The scatter runs by completion date, the ageing view flags work in
 * progress already older than the 85th percentile, Time in each status
 * reads the boards' recorded moves (with the flow efficiency once the
 * person marks the statuses where work waits), and the statistics wait for
 * enough items, the heavy ones behind Advanced analysis.
 */
export function CycleTimeClient() {
  const hydrated = useWorkspaceHydrated();
  const stories = useWorkspaceStore((s) => s.stories) ?? NO_STORIES;
  const kanbanBoards = useWorkspaceStore((s) => s.kanbanBoards);
  const cards = (kanbanBoards ?? []).find((b) => b.id === KANBAN_BOARD_ID)?.cards ?? NO_CARDS;
  // The SLE in Kanban's Definition of Workflow, which the SLE tab offers.
  const workflowDefinitions = useWorkspaceStore((s) => s.workflowDefinitions);
  const flowSle = useMemo(() => workflowSle(workflowDefinitions), [workflowDefinitions]);
  const {
    items,
    targetPct,
    sleTargetDays,
    waitingStages,
    addItem,
    updateItem,
    setTargetPct,
    setSleTargetDays,
    setWaitingStages,
    reset,
    restoreItems,
  } = useCycleTimeStore();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  // Follows the clock: work finished after midnight counts on a page left open.
  const today = useToday();
  const [sources, setSources] = useState<ReadonlySet<CycleSource>>(() => new Set(ALL_SOURCES));
  const teamDays = useWorkspaceStore((s) => cycleWindowDaysOf(s.healthDashboards));
  // The period picked on this visit; until then the page follows the team's window.
  const [picked, setPicked] = useState<CyclePeriod | null>(null);
  // The example lives here only: nothing in it reaches the boards or the store.
  const [example, setExample] = useState<CycleTimeExample | null>(null);
  const preview = example !== null;
  // Not a ref: a clear made after this one would write over what its Undo needs.
  let cleared: WorkItem[] = [];
  const addRef = useRef<HTMLDivElement>(null);
  const pctId = useId();
  const periodId = useId();
  const [targetDraft, setTargetDraft] = useState<string | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);

  const typedItems = example?.items ?? items;
  const boardStories = preview ? NO_STORIES : stories;
  const boardCards = example?.cards ?? cards;
  // The example marks its own waiting statuses; toggling them changes only its copy.
  const waiting = example?.waiting ?? waitingStages;

  // The example has its own seven weeks: a team's shorter window mustn't cut it.
  const defaultPeriod = preview ? CYCLE_WINDOW_DAYS : teamDays;
  const period = picked ?? defaultPeriod;
  const range = useMemo(() => periodRange(period, today), [period, today]);

  const allRows = useMemo(
    () => [
      ...boardRows(boardStories, boardCards, { includeExamples: preview }),
      ...typedRows(typedItems),
    ],
    [boardStories, boardCards, typedItems, preview]
  );
  const periodRows = useMemo(() => rowsIn(allRows, range), [allRows, range]);
  const rows = useMemo(() => rowsFrom(periodRows, sources), [periodRows, sources]);
  // The same sources over all time: what a longer period would add.
  const everRows = useMemo(() => rowsFrom(allRows, sources), [allRows, sources]);
  const read = {
    period,
    earlier: everRows.filter((r) => range.from && r.doneOn < range.from).length,
  };
  const stats = useMemo(() => cycleStats(rows), [rows]);
  const p85 = stats.distributionQuoted ? stats.summary.p85 : null;
  const allAgeing = useMemo(
    () => ageingRows(boardStories, boardCards, today, p85, { includeExamples: preview }),
    [boardStories, boardCards, today, p85, preview]
  );
  const ageing = useMemo(() => allAgeing.filter((a) => sources.has(a.kind)), [allAgeing, sources]);
  const stages = useMemo(
    () =>
      boardStages(boardStories, boardCards, sources, waiting, { includeExamples: preview, range }),
    [boardStories, boardCards, sources, waiting, preview, range]
  );
  // The person's own target when they set one, else the SLE at the percentile picked.
  const goalDays = sleTargetDays ?? (stats.distributionQuoted ? sleDays(rows, targetPct) : null);
  const paces = useMemo(
    () =>
      ageingPaces(ageing, rows, goalDays, boardStories, boardCards, sources, {
        includeExamples: preview,
        range,
      }),
    [ageing, rows, goalDays, boardStories, boardCards, sources, preview, range]
  );
  // Finished work with no start day (a tracker's import) has no cycle time.
  const withoutStart = useMemo(
    () => finishedWithoutStart(boardStories, boardCards, sources, { includeExamples: preview }),
    [boardStories, boardCards, sources, preview]
  );
  const typedShown = rows.filter((r) => r.source === "typed").length;
  const showStages = rows.length > typedShown || stages.approximate > 0;
  const sle = { pct: targetPct, days: sleDays(rows, targetPct) };
  const analysis = useMemo(() => analyseCycleTimes(rows), [rows]);
  // No cycle time at all, in the period or before it: say what is missing.
  const verdict =
    noStartVerdict(stats.summary.count + read.earlier, withoutStart) ??
    cycleTimeVerdict(stats, ageing, sle, read);
  const quoted = {
    median: stats.distributionQuoted ? stats.summary.median : null,
    p85,
    p95: stats.percentiles[95],
  };
  const tableRows: ItemRow[] = [
    ...rows.filter((r) => r.source !== "typed").map((r) => ({ key: `${r.source}:${r.id}`, ...r })),
    ...(sources.has("typed") ? typedItemRows(typedItems, range) : []),
  ];
  const counts = Object.fromEntries(
    ALL_SOURCES.map((s) => [s, periodRows.filter((r) => r.source === s).length])
  ) as Record<CycleSource, number>;
  const markdown = cycleTimeToMarkdown({
    today,
    rows,
    sources,
    stats,
    ageing,
    sle,
    read,
    goalDays,
    paces,
    ...(showStages ? { stages } : {}),
    withoutStart,
  });
  // From every source and period, not the ones picked: switching the only
  // source with data off mustn't swap the page for the first-run state, chips
  // and all, and nor must a quiet quarter.
  const empty =
    allRows.length === 0 &&
    typedItems.length === 0 &&
    allAgeing.length === 0 &&
    finishedWithoutStart(boardStories, boardCards, EVERY_SOURCE) === 0;

  // A period picked in the example is the example's, not the next page's.
  const showExample = (next: CycleTimeExample | null) => {
    setPicked(null);
    setExample(next);
  };

  /* ── Typed items: the store, or the example's copy while it shows ─── */

  const writeTyped = (fn: (list: readonly WorkItem[]) => WorkItem[]) => {
    if (preview) setExample((ex) => (ex ? { ...ex, items: fn(ex.items) } : ex));
    else useCycleTimeStore.setState((s) => ({ items: fn(s.items) }));
  };
  const record: typeof log = preview ? () => undefined : log;

  // The form is hidden while the example shows, so an add is always the user's own.
  const add = (values: Omit<WorkItem, "id">) => {
    addItem(values);
    log(CYCLE_TIME_ACTIONS.ITEM_ADDED, { name: values.name });
    announce(`Added ${values.name}`);
  };
  const rename = (item: WorkItem, name: string) => {
    if (preview) writeTyped((list) => list.map((i) => (i.id === item.id ? { ...i, name } : i)));
    else updateItem(item.id, { name });
    record(CYCLE_TIME_ACTIONS.ITEM_UPDATED, { itemId: item.id, field: "name" });
  };
  const redate = (item: WorkItem, field: "startDate" | "endDate", value: string) => {
    if (preview)
      writeTyped((list) => list.map((i) => (i.id === item.id ? { ...i, [field]: value } : i)));
    else updateItem(item.id, { [field]: value });
    record(CYCLE_TIME_ACTIONS.ITEM_UPDATED, { itemId: item.id, field });
  };
  const remove = (item: WorkItem) => {
    const name = item.name.trim() || "the item";
    // Focus moves on to the next typed item's Delete as the table shows
    // them (else the previous one's), or to the form once none is left.
    const shown = Array.from(
      new Set(
        Array.from(document.querySelectorAll<HTMLElement>("[data-item-delete]")).map(
          (el) => el.dataset.itemDelete ?? ""
        )
      )
    );
    const at = shown.indexOf(item.id);
    const neighbour = at >= 0 ? (shown[at + 1] ?? shown[at - 1]) : undefined;
    removeWithUndo<WorkItem>({
      label: `Deleted “${name}”`,
      update: writeTyped,
      match: (i) => i.id === item.id,
    });
    record(CYCLE_TIME_ACTIONS.ITEM_REMOVED, { itemId: item.id });
    announce(`Deleted ${name}`);
    requestAnimationFrame(() =>
      (neighbour
        ? onScreen("item-delete", neighbour)
        : addRef.current?.querySelector<HTMLElement>("input")
      )?.focus()
    );
  };

  const toggleWaiting = (stage: StageId) => {
    const on = !waiting.includes(stage);
    const next = cleanStageIds(on ? [...waiting, stage] : waiting.filter((s) => s !== stage));
    if (preview) setExample((ex) => (ex ? { ...ex, waiting: next } : ex));
    else setWaitingStages(next);
    announce(`${STAGE_LABEL[stage]} counts as ${on ? "waiting" : "active"}`);
  };

  const toggleSource = (s: CycleSource) => {
    setSources((cur) => {
      const next = new Set(cur);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  };

  const commitTarget = () => {
    if (targetDraft === null) return;
    const n = parseNumber(targetDraft);
    if (n === undefined) {
      setSleTargetDays(null);
      setTargetError(null);
    } else if (!Number.isInteger(n) || n < SLE_TARGET_DAYS.min || n > SLE_TARGET_DAYS.max) {
      setTargetError(
        `A target is a whole number of days, from ${SLE_TARGET_DAYS.min} to ${SLE_TARGET_DAYS.max}.`
      );
      return;
    } else {
      setSleTargetDays(n);
      setTargetError(null);
    }
    setTargetDraft(null);
  };
  /**
   * Stated at the Definition of Workflow's percentile, with its days as the
   * target. It overwrites both saved settings in one tap, so Undo puts the
   * page's own back.
   */
  const applyWorkflowSle = () => {
    if (!flowSle) return;
    const prevPct = targetPct;
    const prevDays = sleTargetDays;
    const { pct, days } = flowSle;
    undoable({
      label: "Used the workflow's SLE",
      id: "cycle-time-workflow-sle",
      apply: () => {
        setTargetPct(pct);
        setSleTargetDays(days);
      },
      revert: () => {
        // One of the two set again since stays.
        const now = useCycleTimeStore.getState();
        if (now.targetPct === pct) setTargetPct(prevPct);
        if (now.sleTargetDays === days) setSleTargetDays(prevDays);
      },
    });
    setTargetDraft(null);
    setTargetError(null);
    announce(
      `Stated at the ${flowSle.pct}th percentile, with a target of ${dayCount(flowSle.days)}, as in your Definition of Workflow.`
    );
    // The button goes once the two match: focus moves on to the setting it changed.
    requestAnimationFrame(() => document.getElementById(pctId)?.focus());
  };
  const matchesWorkflow =
    flowSle !== null && targetPct === flowSle.pct && sleTargetDays === flowSle.days;
  const attained = sleTargetDays !== null ? withinTarget(rows, sleTargetDays) : null;
  const pastTarget =
    sleTargetDays !== null
      ? ageing.filter((a) => a.ageDays !== null && a.ageDays > sleTargetDays).length
      : 0;

  const promptConfig = useMemo(
    () => ({
      toolName: "Cycle Time Tracker",
      prompts: generateCycleTimePrompts({
        period: period === "all" ? null : lastDaysText(period),
        items: rows.map((r) => ({
          name: r.title,
          startDate: r.startedOn,
          endDate: r.doneOn,
          cycleTimeDays: r.days,
          description: SOURCE_LABEL[r.source],
        })),
        // Quoted from the same counts as the tiles above.
        stats: {
          mean: stats.averageQuoted ? stats.summary.average : null,
          median: stats.distributionQuoted ? stats.summary.median : null,
          p85: stats.distributionQuoted ? stats.summary.p85 : null,
          p95: stats.distributionQuoted ? stats.summary.p95 : null,
          stdDev: stats.distributionQuoted ? stats.summary.spread : null,
        },
      }),
    }),
    [rows, stats, period]
  );

  // The next step under the page counts the typed items too (the store's,
  // never the example's), and says it's about your own data while the
  // example shows. Its counts read the period on screen, unless that's the
  // example's. Its "type more" step goes to the form below, which the example
  // hides.
  const nextStep = useMemo(
    () => ({
      preview,
      data: {
        typed: items,
        period: preview ? undefined : period,
        form: !preview,
      } satisfies CycleTimeNextStepPage,
    }),
    [preview, items, period]
  );

  if (!hydrated) {
    return (
      <ToolPageWrapper
        toolId={TOOL_ID}
        title="Cycle Time Analyzer"
        description="How long work takes from start to finish, from your boards: set a realistic service level expectation and spot work that's ageing."
        category="Metrics & Dashboards"
      >
        <WorkspaceLoading>Loading the boards…</WorkspaceLoading>
      </ToolPageWrapper>
    );
  }

  return (
    <ToolPageWrapper
      toolId={TOOL_ID}
      title="Cycle Time Analyzer"
      description="How long work takes from start to finish, from your boards: set a realistic service level expectation and spot work that's ageing."
      category="Metrics & Dashboards"
      nextStep={nextStep}
    >
      <div className="space-y-6">
        {preview && (
          <div>
            <ExampleNotice onClear={() => showExample(null)} />
            <p className="-mt-2 text-xs text-sub">
              Example: seven weeks of a team&apos;s Flow board and two items typed by hand, with
              Review marked as a status where work waits. Nothing in it is saved, and your own
              boards stay as they are.
            </p>
          </div>
        )}

        {empty ? (
          <EmptyState
            picture={AMR_CYCLE_TIME}
            icon={Clock}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ImportHistoryButton toolId={TOOL_ID} />
                <LoadExampleButton onLoad={() => showExample(buildExample(today))} />
              </div>
            }
          >
            No finished work yet. Stories and cards that reach Done on the{" "}
            <Link href="/kanban" className="font-medium text-accent hover:underline">
              Sprint or Flow board
            </Link>{" "}
            appear here with their cycle times; or type an item below.
          </EmptyState>
        ) : (
          <>
            <p className="text-sm font-medium text-text" aria-live="polite">
              {verdict}
            </p>

            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <p id={`${pctId}-sources`} className="mb-1 text-xs font-medium text-sub">
                  Include
                </p>
                <div
                  role="group"
                  aria-labelledby={`${pctId}-sources`}
                  className="flex flex-wrap gap-1"
                >
                  {ALL_SOURCES.map((s) => (
                    <Button
                      key={s}
                      type="button"
                      size="sm"
                      variant={sources.has(s) ? "default" : "outline"}
                      aria-pressed={sources.has(s)}
                      onClick={() => toggleSource(s)}
                    >
                      {s === "story"
                        ? "Sprint board stories"
                        : s === "card"
                          ? "Flow board cards"
                          : "Typed"}
                      {/* Read as ", 3 finished", not run into the label ("stories3"). */}
                      <span className="ml-1 font-mono text-xs opacity-80" aria-hidden="true">
                        {counts[s]}
                      </span>
                      <span className="sr-only">, {counts[s]} finished</span>
                    </Button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor={periodId} className="mb-1 block text-xs font-medium text-sub">
                  Finished in
                </label>
                <select
                  id={periodId}
                  value={String(period)}
                  aria-describedby={preview ? undefined : `${periodId}-note`}
                  onChange={(e) =>
                    setPicked(e.target.value === "all" ? "all" : Number(e.target.value))
                  }
                  className="flex h-9 rounded-md border border-input bg-background px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                >
                  {periodOptions(defaultPeriod, period).map((p) => (
                    <option key={p} value={String(p)}>
                      {p === "all" ? "Any time" : `The last ${dayCount(p)}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                {/* A tracker's cycle times come from importing again while work is in progress. */}
                {!preview && <ImportHistoryButton toolId={TOOL_ID} variant="outline" />}
                <AiPromptGenerator config={promptConfig} />
                <ExportButton
                  filename="cycle-time"
                  markdown={markdown}
                  clipboardText={markdown}
                  csvData={{
                    headers: ["Item", "Source", "Started", "Finished", "Cycle Time (days)"],
                    rows: rows.map((r) => [
                      r.title,
                      SOURCE_LABEL[r.source],
                      r.startedOn,
                      r.doneOn,
                      r.days,
                    ]),
                  }}
                  jsonData={{
                    period: { days: period === "all" ? null : period, ...range },
                    items: rows,
                    summary: stats.summary,
                    percentiles: stats.percentiles,
                    ageing: ageing.map((a) => ({
                      ...a,
                      pace: paces.get(`${a.kind}:${a.id}`) ?? null,
                    })),
                    timeInStatus: {
                      stages: stages.stages,
                      flowEfficiency: stages.efficiency,
                      waiting: stages.waiting,
                      items: stages.items,
                    },
                  }}
                />
              </div>
              {!preview && (
                <p
                  id={`${periodId}-note`}
                  className="basis-full text-xs text-sub"
                  data-field="period-note"
                >
                  {period === teamDays && `The same ${dayCount(teamDays)} as `}
                  <Link
                    href="/health-dashboard"
                    className="font-medium text-accent hover:underline"
                  >
                    Team Dashboard
                  </Link>
                  {period !== teamDays
                    ? ` reads ${lastDaysText(teamDays)}, so its figures can differ.`
                    : typedShown > 0
                      ? ", which leaves typed items out."
                      : "."}
                </p>
              )}
            </div>

            {/* By its own width: four across only where a tile holds its label. */}
            <div className="@container">
              <div className="grid grid-cols-2 gap-4 @xl:grid-cols-4">
                <StatCard
                  label="Average"
                  art={AVERAGE}
                  value={daysOrDash(stats.summary.average, stats.averageQuoted)}
                  unit={dayUnit(daysOrDash(stats.summary.average, stats.averageQuoted))}
                  accent
                />
                <StatCard
                  label="Median (50th %ile)"
                  art={MEDIAN}
                  value={daysOrDash(stats.summary.median, stats.distributionQuoted)}
                  unit={dayUnit(daysOrDash(stats.summary.median, stats.distributionQuoted))}
                />
                <StatCard
                  label="85th percentile"
                  art={MOST}
                  value={daysOrDash(stats.summary.p85, stats.distributionQuoted)}
                  unit={dayUnit(daysOrDash(stats.summary.p85, stats.distributionQuoted))}
                  accent
                />
                <StatCard
                  label="Spread (std dev)"
                  art={SPREAD}
                  value={daysOrDash(stats.summary.spread, stats.distributionQuoted)}
                  unit={dayUnit(daysOrDash(stats.summary.spread, stats.distributionQuoted))}
                />
              </div>
            </div>
            {stats.summary.count > 0 && !stats.distributionQuoted && (
              <NotEnoughData
                have={stats.summary.count}
                need="distribution"
                unit={FINISHED}
                action="Finish"
                what="the spread, the percentiles and a service-level expectation"
                amr
              />
            )}

            {rows.length > 0 && (
              <SectionCard title="Analysis" icon={Clock}>
                <Tabs defaultValue="histogram">
                  {/* Three columns on a phone, each label wrapping in its own
                      cell, so SLE is never scrolled out of sight. */}
                  <TabsList className="mb-6 grid h-auto w-full grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,0.65fr)] border border-border bg-surface-deep sm:inline-flex sm:w-auto">
                    <TabsTrigger value="histogram" className={ANALYSIS_TAB}>
                      <BarChart3 className={ANALYSIS_TAB_ICON} aria-hidden="true" />
                      Histogram
                    </TabsTrigger>
                    <TabsTrigger value="scatter" className={ANALYSIS_TAB}>
                      <Target className={ANALYSIS_TAB_ICON} aria-hidden="true" />
                      By completion date
                    </TabsTrigger>
                    <TabsTrigger value="sle" className={ANALYSIS_TAB}>
                      <Clock className={ANALYSIS_TAB_ICON} aria-hidden="true" />
                      SLE
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="histogram">
                    {stats.distributionQuoted ? (
                      <HistogramTab histogramData={histogram(rows)} stats={quoted} />
                    ) : (
                      <NotEnoughData
                        have={stats.summary.count}
                        need="distribution"
                        unit={FINISHED}
                        action="Finish"
                        what="the distribution"
                      />
                    )}
                  </TabsContent>

                  <TabsContent value="scatter">
                    <ScatterTab
                      scatterData={scatterPoints(rows)}
                      stats={quoted}
                      cusumAnnotations={analysis.shifts}
                    />
                  </TabsContent>

                  <TabsContent value="sle">
                    {!stats.distributionQuoted || sle.days === null ? (
                      <NotEnoughData
                        have={stats.summary.count}
                        need="distribution"
                        unit={FINISHED}
                        action="Finish"
                        what="a service-level expectation"
                      />
                    ) : (
                      <div className="space-y-6">
                        <SlePromise pct={sle.pct} days={sle.days} label={dayCount(sle.days)} />

                        <div className="flex flex-wrap items-start gap-4">
                          <div className="flex flex-col gap-1.5">
                            <label htmlFor={pctId} className="text-sm text-text">
                              Stated at
                            </label>
                            <select
                              id={pctId}
                              value={targetPct}
                              onChange={(e) =>
                                setTargetPct(Number(e.target.value) as SlePercentile)
                              }
                              className="flex h-9 rounded-md border border-input bg-background px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                            >
                              {SLE_PERCENTILES.map((p) => (
                                <option key={p} value={p}>
                                  {p}th percentile
                                </option>
                              ))}
                            </select>
                          </div>
                          <Field
                            label="Target (days)"
                            hint="Optional: a target to check finished and ageing work against."
                            error={targetError}
                            className="w-56"
                          >
                            {(p) => (
                              <Input
                                {...p}
                                type="number"
                                inputMode="numeric"
                                min={1}
                                placeholder={sle.days !== null ? `e.g. ${sle.days}` : "e.g. 7"}
                                value={
                                  targetDraft ??
                                  (sleTargetDays !== null ? String(sleTargetDays) : "")
                                }
                                onChange={(e) => setTargetDraft(e.target.value)}
                                onBlur={commitTarget}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") e.currentTarget.blur();
                                }}
                              />
                            )}
                          </Field>
                        </div>
                        {/* The team's own SLE on Kanban, offered here; never with the example open. */}
                        {flowSle && !preview && (
                          <div
                            className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3"
                            data-workflow-sle=""
                          >
                            <p className="min-w-0 flex-1 basis-56 text-sm text-text">
                              {matchesWorkflow
                                ? "Stated at and Target (days) match your Definition of Workflow's SLE"
                                : "Your Definition of Workflow's SLE"}
                              {flowSle.board ? ` for ${BOARD_WORDS[flowSle.board]}` : ""}:{" "}
                              {flowSle.pct}% of items finish within {dayCount(flowSle.days)}.
                            </p>
                            {!matchesWorkflow && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={applyWorkflowSle}
                              >
                                Use the workflow&apos;s SLE
                              </Button>
                            )}
                          </div>
                        )}
                        {attained && sleTargetDays !== null && (
                          <p className="text-sm text-text">
                            {attained.within} of {attained.total} finished items (
                            {fmt(attained.pct ?? 0, 0)}%) made it within {dayCount(sleTargetDays)}
                            {pastTarget > 0
                              ? `; ${pastTarget === 1 ? "1 item" : `${pastTarget} items`} in progress ${
                                  pastTarget === 1 ? "is" : "are"
                                } already older than that.`
                              : "."}
                          </p>
                        )}

                        <div className="relative overflow-x-auto rounded-lg border border-border">
                          <table className="w-full text-sm">
                            <caption className="sr-only">Cycle time at each percentile</caption>
                            <thead>
                              <tr className="border-b border-border bg-surface-deep text-xs uppercase tracking-wider text-sub">
                                <th scope="col" className="px-4 py-2.5 text-left font-medium">
                                  Percentile
                                </th>
                                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                                  Cycle time
                                </th>
                                <th
                                  scope="col"
                                  className="hidden px-4 py-2.5 text-left font-medium sm:table-cell"
                                >
                                  Meaning
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {PERCENTILE_KEYS.map((p) => (
                                <tr
                                  key={p}
                                  className={cn(
                                    "border-b border-border last:border-0",
                                    p === targetPct && "bg-accent/5"
                                  )}
                                >
                                  <th
                                    scope="row"
                                    className="px-4 py-2.5 text-left font-data font-normal text-text"
                                  >
                                    {p}th
                                    {p === targetPct && (
                                      <span className="ml-2 text-xs text-accent">(SLE)</span>
                                    )}
                                  </th>
                                  <td className="px-4 py-2.5 text-right font-data font-bold text-text">
                                    {stats.percentiles[p] === null
                                      ? "—"
                                      : dayCount(stats.percentiles[p])}
                                  </td>
                                  <td className="hidden px-4 py-2.5 text-xs text-sub sm:table-cell">
                                    {INTERPRETATION[p]}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </TabsContent>
                </Tabs>
              </SectionCard>
            )}

            {ageing.length > 0 && (
              <SectionCard title="Ageing work in progress" icon={Hourglass}>
                <p className="mb-3 text-xs text-sub">
                  {p85 !== null
                    ? `In progress or in review, oldest first. Tinted: older than the 85th percentile (${dayCount(p85)}), so likely to miss it.`
                    : `In progress or in review, oldest first. Ages are checked against the 85th percentile once ${MIN_SAMPLE.distribution} items have finished${
                        period === "all" ? "" : ` in ${lastDaysText(period)}`
                      }.`}
                </p>
                {ageing.some((a) => a.ageDays === null) && (
                  <p className="mb-3 text-sm text-sub">
                    {ageing.filter((a) => a.ageDays !== null).length} of {ageing.length} active
                    items have a verified start. Arrival and first observation are shown separately.
                    Only verified ages count toward warnings.
                  </p>
                )}
                <AgeingTable
                  items={ageing}
                  sleDays={p85}
                  medianDays={quoted.median}
                  goalDays={goalDays}
                  paces={paces}
                  preview={preview}
                />
              </SectionCard>
            )}

            {showStages && (
              <StageSection
                breakdown={stages}
                onToggleWaiting={toggleWaiting}
                typedLeftOut={typedShown}
              />
            )}

            {rows.length > 0 && (
              <AdvancedAnalysis summary="Advanced analysis: confidence ranges, change points and trend">
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-text">
                    How sure are the median and the 85th percentile?
                  </h3>
                  {analysis.p50Range && analysis.p85Range ? (
                    <p className="text-sm text-text">
                      Resampling the {stats.summary.count} items, the median is likely{" "}
                      {dayRange(analysis.p50Range)} and the 85th percentile{" "}
                      {dayRange(analysis.p85Range)} (95% bootstrap ranges).
                    </p>
                  ) : (
                    <NotEnoughData
                      have={stats.summary.count}
                      need="distribution"
                      unit={FINISHED}
                      action="Finish"
                      what="confidence ranges"
                    />
                  )}
                </section>
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-text">Change points</h3>
                  {stats.summary.count >= MIN_SAMPLE.changePoint ? (
                    <p className="text-sm text-text">
                      {analysis.shifts.length === 0
                        ? "No sustained shift in cycle time, in order of completion."
                        : `${analysis.shifts.map((s) => s.detail).join(" ")} Marked on the By completion date chart.`}
                    </p>
                  ) : (
                    <NotEnoughData
                      have={stats.summary.count}
                      need="changePoint"
                      unit={FINISHED}
                      action="Finish"
                      what="change points"
                    />
                  )}
                </section>
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-text">Weekly trend</h3>
                  {analysis.trend ? (
                    <p className="text-sm text-text">{trendSentence(analysis.trend)}</p>
                  ) : trendNeedsLongerPeriod(period, weeklyMeans(everRows).length) ? (
                    <p className="text-sm text-sub" data-field="trend-needs">
                      A trend test needs {MIN_SAMPLE.trend} weeks with a finish, and this period has{" "}
                      {analysis.weeks}: pick a longer one.
                    </p>
                  ) : (
                    <NotEnoughData
                      have={analysis.weeks}
                      need="trend"
                      unit={WEEKS}
                      action="Wait for"
                      what="a trend test"
                    />
                  )}
                </section>
              </AdvancedAnalysis>
            )}

            {tableRows.length > 0 && (
              <SectionCard title="Finished items" icon={ListChecks}>
                <WorkItemsTable
                  rows={tableRows}
                  today={today}
                  onRename={rename}
                  onDate={redate}
                  onRemove={remove}
                />
              </SectionCard>
            )}
          </>
        )}

        {/* Not while the example shows: an item typed in would go with Clear example.
            The next step's "Finish N more items" links to the whole card. The
            router scrolls it, title first, clear of the sticky header (the
            header's height, notch included, and a gap) and focuses it; the
            card is named by its title, and Tab goes on into its controls. */}
        {!preview && (
          <div
            id={TYPE_ITEM_ID}
            tabIndex={-1}
            role="group"
            aria-labelledby={TYPE_ITEM_TITLE_ID}
            className="scroll-mt-4 outline-none"
          >
            <SectionCard
              title={<span id={TYPE_ITEM_TITLE_ID}>Type an item</span>}
              icon={Keyboard}
              actions={
                items.length > 0 ? (
                  <ResetButton
                    label="Clear typed items"
                    title="Clear every typed item?"
                    description={`${items.length === 1 ? "The one item you typed goes" : `All ${items.length} items you typed go`}; stories and cards on the boards stay. You can undo this for a few seconds.`}
                    confirmLabel="Clear typed items"
                    doneLabel="Cleared the typed items"
                    onReset={() => {
                      cleared = useCycleTimeStore.getState().items;
                      reset();
                      log(CYCLE_TIME_ACTIONS.CYCLE_TIME_RESET, {
                        items: cleared.length,
                      });
                    }}
                    onUndo={() => restoreItems(cleared)}
                  />
                ) : undefined
              }
            >
              <p className="mb-3 text-xs text-sub">
                For work tracked somewhere the toolkit can&apos;t read. Stories and cards on the
                boards are counted on their own.
              </p>
              <div ref={addRef}>
                <AddItemForm today={today} onAdd={add} />
              </div>
            </SectionCard>
          </div>
        )}
      </div>
    </ToolPageWrapper>
  );
}
