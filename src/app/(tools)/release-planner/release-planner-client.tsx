"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type Ref } from "react";
import Link from "@/components/motion/transition-link";
import { CalendarRange, Gauge, Layers, Rocket } from "lucide-react";
import { selectActiveSprint, useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  KANBAN_BOARD_ID,
  type Epic,
  type KanbanCard,
  type Sprint,
  type Story,
} from "@/lib/stores/workspace-types";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { Button } from "@/components/ui/button";
import { methodFit, usableHistory } from "./method-fit";
import { ScenarioPanel } from "./scenario-panel";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { ResetButton } from "@/components/shared/reset-button";
import { SectionCard } from "@/components/shared/section-card";
import { Field } from "@/components/ui/field";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  ExampleNotice,
  LoadExampleButton,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { ImportHistoryButton } from "@/components/work-history/import-history-button";
import { useToday } from "@/hooks/use-today";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { RELEASE_PLANNER_ACTIONS } from "@/lib/history/event-actions";
import { STORY_MAP_ID } from "@/lib/handoffs/poker-writeback";
import { cadenceCalendar } from "@/lib/sprints/cadence";
import { teamCycleDays } from "@/lib/sprints/next-sprint";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { fmt, plural } from "@/lib/charts/chart-text";
import { AMR_PLAN_AHEAD } from "@/lib/mascot/pictures/plan-ahead";
import { finishCsv, itemRows, sprintRows } from "./finish-evidence";
import { RECORD_HISTORY_WEEKS } from "@/lib/sprints/forecast-record";
import { createForecastCache, weeklyThroughput } from "@/lib/sprints/throughput-forecast";
import { removeWithUndo } from "@/lib/utils/undoable";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { keptNote } from "@/lib/utils/undo-note";
import type { ReleasePlannerNextStepPage } from "@/lib/tools/next-steps";
import { cn } from "@/lib/utils";
import {
  EMPTY_CONFIG,
  isEmptyConfig,
  useReleasePlannerStore,
  type ReleasePlannerConfig,
} from "./store";
import {
  SCOPE_SOURCE_LABEL,
  SLICE_PARAM,
  backlogScope,
  readSliceParam,
  resizedText,
  resolveScope,
  resolveScopeSource,
  shownStoryMap,
  storyMapSlices,
  sliceLeft,
  type ScopeSource,
} from "./scope-source";
import {
  DEFAULT_SPRINT_WINDOW,
  effectiveStartDate,
  headlineVelocity,
  parseVelocities,
  replayedSprints,
  resolveVelocitySource,
  sprintEndingBefore,
  type PaceChange,
  type SprintWindow,
  type VelocitySource,
} from "./velocity-source";
import { LengthHint, SprintWindowField, StartHint } from "./plan-hints";
import { planRelease, resolveTargetDate, signedPct, type VelocitySample } from "./plan";
import { releaseNextStep } from "./next-step";
import { atLengthText, headlineText, sliceDoneText, unestimatedText } from "./describe";
import { validateScopeChange, validateScopePoints, validateSprintLength } from "./validate";
import { DateField, NumberField, VelocityField, inputCls } from "./inputs";
import { ForecastView } from "./forecast-view";
import { clearedExample, withExample } from "./example";
import { toMarkdown } from "./markdown";
import { releasePrompts } from "./prompts";
import {
  EPIC_ROADMAP_ID,
  featureRows,
  finishedOn,
  itemsLeft,
  itemsMarkdown,
  movedFeature,
  planItems,
  resolveItemsSource,
  resolveThroughputSource,
  storiesToWrite,
  throughputSample,
  usualEpicSize,
  type ForecastMode,
  type ReleaseFeature,
} from "./throughput";
import { CutLineCard, ItemsCard, ItemsResults, ModeSwitch, ThroughputCard } from "./items-mode";
import { TrackRecordCard, recordMarkdown } from "./track-record";
import { PastColumns } from "./planner-art";

const NO_SPRINTS: Sprint[] = [];
const NO_STORIES: Story[] = [];
const NO_CARDS: KanbanCard[] = [];
const NO_EPICS: Epic[] = [];
const linkCls = "text-accent underline-offset-2 hover:underline";

/**
 * How long the typing in Items left or the weekly counts pauses before the
 * item forecast follows it.
 */
export const TYPING_PAUSE_MS = 250;

/** The typed values the item forecast reads. */
type ItemsTyped = Pick<ReleasePlannerConfig, "itemsCount" | "throughputInput" | "scopeChangePct">;
const itemsTyped = (c: ReleasePlannerConfig): ItemsTyped => ({
  itemsCount: c.itemsCount,
  throughputInput: c.throughputInput,
  scopeChangePct: c.scopeChangePct,
});

/**
 * Keep a ?slice= link pointing at the slice on screen (or drop it when the
 * scope comes from elsewhere), so a refresh doesn't jump back to the slice
 * the link named.
 */
function syncSliceParam(sliceId: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(SLICE_PARAM)) return;
    if (sliceId) url.searchParams.set(SLICE_PARAM, sliceId);
    else url.searchParams.delete(SLICE_PARAM);
    window.history.replaceState(window.history.state, "", url);
  } catch {
    /* no history API: the saved choice still applies */
  }
}

export function ReleasePlannerClient() {
  const config = useReleasePlannerStore((s) => s.config);
  const updateConfigRaw = useReleasePlannerStore((s) => s.updateConfig);
  const setConfig = useReleasePlannerStore((s) => s.setConfig);
  const resetRaw = useReleasePlannerStore((s) => s.reset);
  const { log } = useHistoryLogger("release-planner");
  const chartRef = useRef<HTMLDivElement>(null);

  // Quiet while typing, logged on commit (blur, Enter, a click), so typing
  // "120" doesn't write three history events (BUG-T7-release-planner-1).
  const updateConfigQuiet = updateConfigRaw;
  const updateConfig = useCallback(
    (updates: Partial<ReleasePlannerConfig>) => {
      updateConfigRaw(updates);
      log(RELEASE_PLANNER_ACTIONS.RELEASE_UPDATED, { fields: Object.keys(updates) });
    },
    [updateConfigRaw, log]
  );

  /* -- The workspace: sprints, stories, the story map, the cadence -------- */
  const sprints = useWorkspaceStore((s) => s.sprints) ?? NO_SPRINTS;
  const stories = useWorkspaceStore((s) => s.stories) ?? NO_STORIES;
  const storyMap = useWorkspaceStore((s) => (s.storyMaps ?? []).find((m) => m.id === STORY_MAP_ID));
  // The "count items" mode reads the Flow board's cards and the roadmap's epics too.
  const cards =
    useWorkspaceStore((s) => (s.kanbanBoards ?? []).find((b) => b.id === KANBAN_BOARD_ID)?.cards) ??
    NO_CARDS;
  const epics =
    useWorkspaceStore((s) => (s.epicRoadmaps ?? []).find((d) => d.id === EPIC_ROADMAP_ID)?.epics) ??
    NO_EPICS;
  const [cadence] = useCeremonyCadence();
  const today = useToday();
  const mode: ForecastMode = config.mode === "items" ? "items" : "points";

  // The Story Mapper's "Plan release" links here with ?slice=<id>: plan that
  // slice (an example on screen gives way to it).
  useEffect(() => {
    const slice = readSliceParam(window.location.search);
    if (!slice) return;
    const current = useReleasePlannerStore.getState().config;
    if (current.scopeSource === "slice" && current.sliceId === slice) return;
    updateConfigRaw({
      ...(current.example ? clearedExample(current) : {}),
      scopeSource: "slice",
      sliceId: slice,
    });
  }, [updateConfigRaw]);

  /* -- Dates ---------------------------------------------------------------- */
  const activeSprint = useMemo(() => selectActiveSprint({ sprints }), [sprints]);
  const calendar = useMemo(() => cadenceCalendar(cadence), [cadence]);
  // Where the scope is counted, before the start says whose stories to leave
  // out: a backlog with only the running sprint's stories is still a backlog.
  const openBacklog = useMemo(() => backlogScope(stories, sprints), [stories, sprints]);
  const scopeSource = resolveScopeSource(config, openBacklog);
  const itemsSource = resolveItemsSource(config.itemsSource, openBacklog);
  const typedScope = (mode === "items" ? itemsSource : scopeSource) === "typed";
  const start = useMemo(
    () => effectiveStartDate(config.startDate, sprints, { cadence, today, typedScope }),
    [config.startDate, sprints, cadence, today, typedScope]
  );
  // Typed, else the length the team picked, else as its sprints have run: a
  // history of three-week sprints is replayed three weeks at a time while
  // the cadence still has the two weeks it came with.
  const teamLength = useMemo(
    () => teamCycleDays(sprints, cadence, today),
    [sprints, cadence, today]
  );
  const lengthDays = config.sprintLengthDays ?? teamLength;
  const target = resolveTargetDate(config, start.date, lengthDays, calendar);
  // The forecast starts once the running sprint is over: that sprint's open
  // stories are its own work, not the release's (see backlogScope). One that
  // is past its last day has no days left for them, so they count.
  const runningBefore = sprintEndingBefore(activeSprint, start.date, today);

  /* -- Scope ---------------------------------------------------------------- */
  const backlog = useMemo(
    () => backlogScope(stories, sprints, runningBefore?.id),
    [stories, sprints, runningBefore?.id]
  );
  // The map the Story Mapper shows, its example included while none is saved.
  const shownMap = useMemo(() => shownStoryMap(storyMap), [storyMap]);
  const slices = useMemo(() => storyMapSlices(shownMap), [shownMap]);
  const slicesLeft = useMemo(
    () => sliceLeft(slices, shownMap, stories, runningBefore?.id),
    [slices, shownMap, stories, runningBefore?.id]
  );
  const scope = useMemo(
    () => resolveScope(scopeSource, config, backlog, slicesLeft),
    [scopeSource, config, backlog, slicesLeft]
  );

  /* -- Velocity ------------------------------------------------------------- */
  const velocitySource = resolveVelocitySource(config);
  const typed = useMemo(() => parseVelocities(config.velocityInput), [config.velocityInput]);
  const fromSprints = useMemo(
    () =>
      replayedSprints(sprints, config.velocityWindow ?? DEFAULT_SPRINT_WINDOW, {
        ...cadence,
        sprintLengthDays: lengthDays,
      }),
    [sprints, config.velocityWindow, cadence, lengthDays]
  );
  const sample = useMemo<VelocitySample>(() => {
    if (velocitySource === "manual") {
      return { points: typed, labels: typed.map((_, i) => `Sprint ${i + 1}`) };
    }
    const names = new Map(sprints.map((s) => [s.id, s.name]));
    const { change } = fromSprints;
    return {
      points: fromSprints.points,
      labels: fromSprints.sprintIds.map((id) => names.get(id) ?? id),
      onFile: fromSprints.onFile,
      at: fromSprints.at,
      weights: fromSprints.weights,
      change,
      ...(change ? { changedAt: names.get(change.sprintId) ?? "that sprint" } : {}),
    };
  }, [velocitySource, typed, fromSprints, sprints]);
  const headline = useMemo(
    () => headlineVelocity(velocitySource, sprints, typed, fromSprints),
    [velocitySource, sprints, typed, fromSprints]
  );

  const plan = useMemo(
    () =>
      planRelease({
        scope,
        scopeChangePct: config.scopeChangePct,
        velocitySource,
        sample,
        headline,
        lengthDays,
        lengthFrom:
          config.sprintLengthDays !== null
            ? "user"
            : teamLength === cadence.sprintLengthDays
              ? "cadence"
              : "sprints",
        start,
        calendar,
        targetDate: target.date,
        targetFrom: target.from,
      }),
    [
      scope,
      config.scopeChangePct,
      velocitySource,
      sample,
      headline,
      lengthDays,
      config.sprintLengthDays,
      teamLength,
      cadence.sprintLengthDays,
      start,
      calendar,
      target.date,
      target.from,
    ]
  );

  // The next step under the page is the forecast's own (./next-step): it
  // reads the scope source and the velocities, typed ones included, that
  // the workspace's rule can't see, so it wins, none included. The item
  // count mode has none: its forecast says itself what it still needs.
  const nextStep = useMemo(
    () => ({
      data: {
        step: mode === "items" ? null : releaseNextStep(plan),
      } satisfies ReleasePlannerNextStepPage,
    }),
    [mode, plan]
  );

  /* -- The "count items" mode ---------------------------------------------- */
  // Each valid keystroke in Items left or the weekly counts still saves
  // quietly, but the forecast (up to three 10,000-run simulations) keeps
  // the values from before the typing until it pauses or the field commits
  // (blur, Enter): a long backlog no longer holds up every keystroke.
  const [held, setHeld] = useState<ItemsTyped | null>(null);
  const typeItems = useCallback(
    (updates: Partial<ReleasePlannerConfig>) => {
      const before = itemsTyped(useReleasePlannerStore.getState().config);
      setHeld((h) => h ?? before);
      updateConfigRaw(updates);
    },
    [updateConfigRaw]
  );
  const commitItems = useCallback(
    (updates: Partial<ReleasePlannerConfig>) => {
      setHeld(null);
      updateConfig(updates);
    },
    [updateConfig]
  );
  useEffect(() => {
    if (!held) return;
    // Every keystroke starts the wait again.
    const timer = window.setTimeout(() => setHeld(null), TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [held, config.itemsCount, config.throughputInput, config.scopeChangePct]);
  const forecastTyped = held ?? itemsTyped(config);
  // Each answer's runs are kept until what they read changes (ForecastCache).
  const [forecastCache] = useState(createForecastCache);

  const finished = useMemo(() => finishedOn(stories, cards), [stories, cards]);
  const throughputSource = resolveThroughputSource(config.throughputSource, finished);
  // An epic's open stories count as Items left counts the backlog.
  const features = useMemo(
    () =>
      featureRows(config.features, stories, epics, { sprints, skipSprintId: runningBefore?.id }),
    [config.features, stories, epics, sprints, runningBefore?.id]
  );
  // The weekly counts as they stand, for the Throughput card.
  const liveSample = useMemo(
    () =>
      throughputSample(throughputSource, {
        finished,
        typed: config.throughputInput ?? "",
        window: config.throughputWeeks,
        today,
        calendar,
      }),
    [throughputSource, finished, config.throughputInput, config.throughputWeeks, today, calendar]
  );
  // Consider a second board only for the automatic source. A manual choice is sticky.
  const otherSamples = useMemo(() => {
    if (config.throughputSource || usableHistory(liveSample.values)) return [];
    return (["stories", "cards"] as const)
      .filter((k) => k !== liveSample.source && finished[k].length)
      .map((k) =>
        throughputSample(k, {
          finished,
          typed: "",
          window: config.throughputWeeks,
          today,
          calendar,
        })
      );
  }, [liveSample, config.throughputSource, config.throughputWeeks, finished, today, calendar]);
  const fit = methodFit(mode, {
    points: scope.points,
    pointHistory: sample.points,
    pointSource: velocitySource,
    items: itemsLeft(itemsSource, backlog, config.itemsCount, features),
    weekly: liveSample,
    others: otherSamples,
    partial: scope.unestimated > 0,
    slice: scope.source === "slice",
  });
  const forecastInput = forecastTyped.throughputInput;
  const forecastSample = useMemo(
    () =>
      forecastInput === config.throughputInput
        ? liveSample
        : throughputSample(throughputSource, {
            finished,
            typed: forecastInput ?? "",
            window: config.throughputWeeks,
            today,
            calendar,
          }),
    [
      forecastInput,
      config.throughputInput,
      liveSample,
      throughputSource,
      finished,
      config.throughputWeeks,
      today,
      calendar,
    ]
  );
  // Only the item count mode forecasts items: the points mode runs none of it.
  const itemsPlan = useMemo(
    () =>
      mode !== "items"
        ? null
        : planItems(
            {
              sample: forecastSample,
              itemsSource,
              items: itemsLeft(itemsSource, backlog, forecastTyped.itemsCount, features),
              changePct: forecastTyped.scopeChangePct,
              features,
              start,
              target: target.date || null,
              calendar,
            },
            forecastCache
          ),
    [
      mode,
      forecastSample,
      itemsSource,
      backlog,
      forecastTyped.itemsCount,
      forecastTyped.scopeChangePct,
      features,
      start,
      target.date,
      calendar,
      forecastCache,
    ]
  );
  const addFeature = (values: Omit<ReleaseFeature, "id">) => {
    const list = useReleasePlannerStore.getState().config.features ?? [];
    updateConfig({ features: [...list, { id: crypto.randomUUID(), ...values }] });
  };
  const moveFeature = (id: string, direction: -1 | 1) => {
    const list = useReleasePlannerStore.getState().config.features ?? [];
    updateConfig({ features: movedFeature(list, id, direction) });
  };
  /** A size for an epic nobody has split into stories yet; null takes it back. */
  const estimateFeature = (id: string, items: number | null) => {
    const list = useReleasePlannerStore.getState().config.features ?? [];
    updateConfig({
      features: list.map((f) => (f.id === id ? { ...f, items: items ?? undefined } : f)),
    });
  };
  const epicSize = useMemo(() => usualEpicSize(stories), [stories]);
  const removeFeature = (feature: ReleaseFeature) => {
    const name = features.find((f) => f.id === feature.id)?.name ?? feature.name;
    removeWithUndo<ReleaseFeature>({
      label: `Removed “${name}” from the features`,
      update: (fn) =>
        updateConfigRaw({ features: fn(useReleasePlannerStore.getState().config.features ?? []) }),
      match: (f) => f.id === feature.id,
    });
    log(RELEASE_PLANNER_ACTIONS.RELEASE_UPDATED, { fields: ["features"] });
  };

  /* -- Example, reset, export ----------------------------------------------- */
  // Reset, Load example and Clear example replace every field at once. The
  // inputs remount (no draft or message left from before), and focus moves
  // to the Scope heading: the button pressed is gone (the empty state's,
  // the notice's) or disabled (Reset, with nothing left to reset), and
  // focus would otherwise drop to the top of the document.
  const [round, setRound] = useState(0);
  const scopeHeading = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (round > 0) scopeHeading.current?.focus();
  }, [round]);
  const restart = () => {
    setRound((n) => n + 1);
    // Nothing typed is waiting any more: the forecast reads the new values at once.
    setHeld(null);
  };

  // Reset and Load example leave the slice a link named: a refresh must not
  // bring it back over them, or over what is typed next. (Undo of a reset
  // needs no link: the restored settings hold the slice.)
  const loadExample = () => {
    updateConfig(withExample(useReleasePlannerStore.getState().config));
    syncSliceParam(null);
    restart();
  };
  const clearExample = () => {
    updateConfigRaw(clearedExample(useReleasePlannerStore.getState().config));
    restart();
  };
  // Not a ref: a clear made after this one would write over what its Undo needs.
  let snapshot: ReleasePlannerConfig = EMPTY_CONFIG;
  const reset = () => {
    snapshot = useReleasePlannerStore.getState().config;
    resetRaw();
    syncSliceParam(null);
    restart();
    log(RELEASE_PLANNER_ACTIONS.RELEASE_RESET, {});
  };

  // Every complete week on file, to check past forecasts against: a board's
  // whole history, not only the weeks this forecast reads.
  const recordWindow = forecastSample.source === "typed" ? undefined : forecastSample.window;
  const recordWeeks = useMemo(() => {
    if (mode !== "items") return [];
    if (forecastSample.source === "typed") return forecastSample.weeks;
    return weeklyThroughput(finished[forecastSample.source], today, RECORD_HISTORY_WEEKS, calendar);
  }, [mode, forecastSample, finished, today, calendar]);

  const markdown = useMemo(
    () =>
      itemsPlan
        ? itemsMarkdown(itemsPlan) + recordMarkdown(recordWeeks, recordWindow)
        : toMarkdown(plan),
    [itemsPlan, plan, recordWeeks, recordWindow]
  );
  const csvData = useMemo(() => {
    if (itemsPlan) {
      const { when, howMany } = itemsPlan.forecast;
      return finishCsv(when ? itemRows(when, howMany, itemsPlan.target) : [], "Weeks");
    }
    return finishCsv(sprintRows(plan), "Sprints");
  }, [itemsPlan, plan]);

  const promptConfig = useMemo(
    () => ({ toolName: "Release Planner", prompts: releasePrompts(plan) }),
    [plan]
  );

  // Read from what is typed now, not from the forecast waiting for a pause.
  const nothingYet =
    mode === "items"
      ? liveSample.values.length === 0 &&
        itemsLeft(itemsSource, backlog, config.itemsCount, features) === null &&
        features.length === 0 &&
        !config.example
      : scope.points === null && sample.points.length === 0 && !config.example;

  return (
    <ToolPageWrapper
      toolId="release-planner"
      title="Release Planner"
      description="Forecast a release from the backlog or a story-map slice and the team's real velocity: the date to commit to, and the chance of hitting the one stakeholders ask about."
      category="Sprint Planning & Estimation"
      nextStep={nextStep}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ResetButton
            title="Reset the Release Planner?"
            description="This clears the typed scope and velocities, the expected scope change, the sprint length the dates and any saved forecasts. Your backlog, sprints and story map stay as they are."
            confirmLabel="Reset planner"
            doneLabel="Reset the Release Planner"
            onReset={reset}
            // A number typed since the reset stays. An example loaded since
            // goes: its numbers would stand where the user's come back.
            onUndo={() => {
              const now = useReleasePlannerStore.getState().config;
              const since = now.example ? { ...now, ...clearedExample(now) } : now;
              setConfig(putBackDoc(since, snapshot, EMPTY_CONFIG, keptNote("the plan")));
            }}
            disabled={isEmptyConfig(config)}
            variant="danger-ghost"
          />
          <div className="flex items-center gap-2">
            <AiPromptGenerator config={promptConfig} />
            <ExportButton
              filename="release-forecast"
              clipboardText={markdown}
              csvData={csvData}
              markdown={markdown}
              targetRef={chartRef}
            />
          </div>
        </div>

        {isExampleId(config.example) && <ExampleNotice onClear={clearExample} />}

        <ModeSwitch
          mode={mode}
          onMode={(m) => updateConfig({ mode: m === "items" ? "items" : undefined })}
        />

        {fit && !held && (
          <aside
            className="space-y-2 rounded-xl border border-border bg-surface-deep p-4 text-sm"
            aria-label="Alternative forecast"
          >
            <p className="font-medium text-text">{fit.why}</p>
            <p className="text-sub">{fit.description} You can switch back above.</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                updateConfig({
                  mode: fit.mode === "items" ? "items" : undefined,
                  ...(fit.source && fit.source !== throughputSource
                    ? { throughputSource: fit.source }
                    : {}),
                });
                restart();
              }}
            >
              {fit.mode === "items" ? "Start with item count" : "Start with story points"}
            </Button>
          </aside>
        )}

        <Fragment key={round}>
          {mode === "items" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <ItemsCard
                headingRef={scopeHeading}
                config={config}
                source={itemsSource}
                backlog={backlog}
                toWrite={storiesToWrite(features)}
                onSource={(v) => updateConfig({ itemsSource: v })}
                onQuiet={typeItems}
                onCommit={commitItems}
              />
              <ThroughputCard
                config={config}
                sample={liveSample}
                finished={{ stories: finished.stories.length, cards: finished.cards.length }}
                onSource={(v) => updateConfig({ throughputSource: v })}
                onWindow={(v) => updateConfig({ throughputWeeks: v })}
                onQuiet={typeItems}
                onCommit={commitItems}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <ScopeCard
                headingRef={scopeHeading}
                config={config}
                source={scopeSource}
                scope={scope}
                backlog={backlog}
                runningBefore={runningBefore}
                slices={slicesLeft}
                effective={plan.effective}
                onSource={(v) => {
                  updateConfig({ scopeSource: v });
                  syncSliceParam(v === "slice" ? (config.sliceId ?? null) : null);
                }}
                onSlice={(id) => {
                  updateConfig({ sliceId: id || undefined });
                  syncSliceParam(id || null);
                }}
                onQuiet={updateConfigQuiet}
                onCommit={updateConfig}
              />
              <VelocityCard
                config={config}
                source={velocitySource}
                sample={sample}
                averageLine={
                  headline.average === null ? null : `${headlineText({ headline, sample })}.`
                }
                window={config.velocityWindow ?? DEFAULT_SPRINT_WINDOW}
                change={fromSprints.change}
                changedAt={sample.changedAt ?? "that sprint"}
                average={headline.average}
                averageOf={headline.count}
                onSource={(v) => updateConfig({ velocitySource: v })}
                onWindow={(v) =>
                  updateConfig({ velocityWindow: v === DEFAULT_SPRINT_WINDOW ? undefined : v })
                }
                onQuiet={updateConfigQuiet}
                onCommit={updateConfig}
              />
            </div>
          )}

          <SectionCard title="Dates" icon={CalendarRange} contentClassName="@container/dates">
            {/* Disabled until hydration: text typed earlier would be lost. */}
            <ReadyFieldset>
              <div
                className={cn(
                  "grid grid-cols-1 gap-4",
                  mode === "items" ? "@[24rem]/dates:grid-cols-2" : "@[39rem]/dates:grid-cols-3"
                )}
              >
                <DateField
                  label="Start"
                  value={start.date}
                  onCommit={(v) => updateConfig({ startDate: v })}
                  hint={<StartHint start={start} />}
                />
                {mode === "points" && (
                  <NumberField
                    label="Sprint length"
                    suffix="days"
                    value={config.sprintLengthDays}
                    placeholder={String(teamLength)}
                    validate={validateSprintLength}
                    onChange={(v) => updateConfigQuiet({ sprintLengthDays: v })}
                    onCommit={(v) => updateConfig({ sprintLengthDays: v })}
                    hint={
                      <LengthHint
                        typed={config.sprintLengthDays !== null}
                        team={teamLength}
                        cadence={cadence.sprintLengthDays}
                      />
                    }
                  />
                )}
                <DateField
                  label="Target date (optional)"
                  value={config.targetDate || (target.from === "legacy" ? target.date : "")}
                  onCommit={(v) =>
                    updateConfig({ targetDate: v, sprintsToReleaseTarget: undefined })
                  }
                  hint={
                    target.from === "legacy"
                      ? `Your earlier target of ${plural(Number(config.sprintsToReleaseTarget), "sprint")} from the start.`
                      : "The date stakeholders ask about: see the chance of making it."
                  }
                />
              </div>
            </ReadyFieldset>
          </SectionCard>
        </Fragment>

        {nothingYet ? (
          <EmptyState
            picture={AMR_PLAN_AHEAD}
            icon={Rocket}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ImportHistoryButton toolId="release-planner" />
                <LoadExampleButton onLoad={loadExample} />
              </div>
            }
          >
            {mode === "items"
              ? "Nothing to forecast yet. Set the items left and the weekly throughput above, or load an example to see a forecast."
              : "Nothing to forecast yet. Choose the scope and the velocity above, or load an example to see a forecast."}
          </EmptyState>
        ) : itemsPlan ? (
          <>
            <ItemsResults plan={itemsPlan} plotRef={chartRef} />
            {itemsPlan.forecast.enough && (
              <TrackRecordCard history={recordWeeks} window={recordWindow} />
            )}
            <CutLineCard
              plan={itemsPlan}
              features={config.features ?? []}
              epics={epics}
              onAdd={addFeature}
              onMove={moveFeature}
              onRemove={removeFeature}
              onEstimate={estimateFeature}
              epicSize={epicSize}
            />
          </>
        ) : (
          <ForecastView plan={plan} plotRef={chartRef} />
        )}
        <ScenarioPanel
          captured={today}
          items={itemsPlan}
          plan={plan}
          pointWindow={config.velocityWindow ?? DEFAULT_SPRINT_WINDOW}
          pending={!!held}
          calendar={calendar}
          saved={config.scenarios}
          onSave={(scenarios) =>
            updateConfig({ scenarios: scenarios.length ? scenarios : undefined })
          }
        />
      </div>
    </ToolPageWrapper>
  );
}

/* -------------------------------------------------------------------------- */
/*  Scope                                                                      */
/* -------------------------------------------------------------------------- */

function ScopeCard({
  headingRef,
  config,
  source,
  scope,
  backlog,
  runningBefore,
  slices,
  effective,
  onSource,
  onSlice,
  onQuiet,
  onCommit,
}: {
  /** Where focus lands after Reset or the example (see the client). */
  headingRef: Ref<HTMLSpanElement>;
  config: ReleasePlannerConfig;
  source: ScopeSource;
  scope: ReturnType<typeof resolveScope>;
  backlog: ReturnType<typeof backlogScope>;
  /** The running sprint the forecast starts after; its stories are left out. */
  runningBefore: Sprint | undefined;
  slices: ReturnType<typeof storyMapSlices>;
  effective: number | null;
  onSource: (v: ScopeSource) => void;
  onSlice: (id: string) => void;
  onQuiet: (updates: Partial<ReleasePlannerConfig>) => void;
  onCommit: (updates: Partial<ReleasePlannerConfig>) => void;
}) {
  const skippedNote =
    backlog.skipped > 0 && runningBefore
      ? `Leaves out ${plural(backlog.skipped, "open story", "open stories")} in ${runningBefore.name}, which ends before the forecast starts.`
      : null;
  return (
    <SectionCard
      title={
        <span ref={headingRef} tabIndex={-1} className="outline-none">
          Scope
        </span>
      }
      icon={Layers}
    >
      {/* Disabled until hydration: text typed earlier would be lost. */}
      <ReadyFieldset>
        <div className="space-y-4">
          <ToggleGroup<ScopeSource>
            label="Where the scope comes from"
            size="sm"
            value={source}
            onValueChange={onSource}
            options={(["backlog", "slice", "typed"] as const).map((v) => ({
              value: v,
              label: SCOPE_SOURCE_LABEL[v],
            }))}
          />

          {source === "backlog" &&
            (backlog.stories === 0 ? (
              <div className="space-y-1 text-sm text-sub">
                <p>
                  No open stories yet. Add them in{" "}
                  <Link href="/sprint-planning" className={linkCls}>
                    Sprint Planning
                  </Link>
                  , or pick another source.
                </p>
                {skippedNote && <p>{skippedNote}</p>}
              </div>
            ) : (
              <div className="space-y-1 text-sm text-sub">
                <p>
                  <span className="font-data text-base text-text">
                    {fmt(backlog.points)} points
                  </span>{" "}
                  in {plural(backlog.stories, "open story", "open stories")}.
                </p>
                {scope.unestimated > 0 && <p className="text-warning">{unestimatedText(scope)}</p>}
                {backlog.inOpenSprints > 0 && (
                  <p>
                    Includes {plural(backlog.inOpenSprints, "open story", "open stories")} in
                    running or planned sprints.
                  </p>
                )}
                {skippedNote && <p>{skippedNote}</p>}
              </div>
            ))}

          {source === "slice" &&
            (slices.length === 0 ? (
              <p className="text-sm text-sub">
                The story map has no slices yet. Build one in the{" "}
                <Link href="/story-mapper" className={linkCls}>
                  Story Mapper
                </Link>
                .
              </p>
            ) : (
              <div className="space-y-2">
                <Field
                  label="Story-map slice"
                  error={
                    scope.sliceMissing
                      ? "That slice is no longer on the story map. Pick another."
                      : undefined
                  }
                >
                  {(props) => (
                    <select
                      {...props}
                      value={scope.slice?.id ?? ""}
                      onChange={(e) => onSlice(e.target.value)}
                      className={cn(inputCls, "h-9 w-full rounded-md border px-2 text-sm")}
                    >
                      <option value="">Choose a slice…</option>
                      {slices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {isExampleId(s.id) ? " (example)" : ""} · {fmt(s.points)} pts
                          {s.done ? " left" : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                {scope.slice && (
                  <div className="space-y-1 text-sm text-sub">
                    <p>
                      <span className="font-data text-base text-text">
                        {fmt(scope.slice.points)} points
                      </span>{" "}
                      {scope.slice.done ? "left " : ""}in {plural(scope.slice.cards, "card")}.
                    </p>
                    {scope.slice.done && <p>{sliceDoneText(scope.slice)}.</p>}
                    {scope.slice.resized && <p>{resizedText(scope.slice)}.</p>}
                    {scope.slice.skipped && runningBefore && (
                      <p>
                        Leaves out {plural(scope.slice.skipped, "card")} in {runningBefore.name},
                        which ends before the forecast starts.
                      </p>
                    )}
                    {scope.unestimated > 0 && (
                      <p className="text-warning">{unestimatedText(scope)}</p>
                    )}
                  </div>
                )}
              </div>
            ))}

          {source === "typed" && (
            <NumberField
              label="Points left to deliver"
              suffix="pts"
              value={config.backlogSize}
              placeholder="e.g. 120"
              validate={validateScopePoints}
              onChange={(v) => onQuiet({ backlogSize: v })}
              onCommit={(v) => onCommit({ backlogSize: v })}
            />
          )}

          <NumberField
            label="Expected scope change"
            suffix="%"
            value={config.scopeChangePct}
            placeholder="0"
            allowNegative
            validate={validateScopeChange}
            onChange={(v) => onQuiet({ scopeChangePct: v })}
            onCommit={(v) => onCommit({ scopeChangePct: v })}
            hint="Scope usually grows as the work is understood (10–25% is common). Negative for planned cuts."
          />

          <p className="text-sm text-sub">
            Scope to forecast:{" "}
            {effective === null ? (
              "not set yet."
            ) : (
              <>
                <span className="font-data text-accent">{fmt(effective)} points</span>
                {config.scopeChangePct
                  ? ` (${fmt(scope.points ?? 0)} with a ${signedPct(config.scopeChangePct)} change).`
                  : "."}
              </>
            )}
          </p>
        </div>
      </ReadyFieldset>
    </SectionCard>
  );
}

/* -------------------------------------------------------------------------- */
/*  Velocity                                                                   */
/* -------------------------------------------------------------------------- */

function VelocityCard({
  config,
  source,
  sample,
  averageLine,
  window,
  change,
  changedAt,
  average,
  averageOf,
  onSource,
  onWindow,
  onQuiet,
  onCommit,
}: {
  config: ReleasePlannerConfig;
  source: VelocitySource;
  sample: VelocitySample;
  /** "21 points per sprint, the average of the last 3 sprints." */
  averageLine: string | null;
  /** How many finished sprints the forecast replays. */
  window: SprintWindow;
  /** The pace changed among the sprints replayed, and the sprint it changed at. */
  change: PaceChange | null;
  changedAt: string;
  /** The headline velocity, and how many of the latest sprints it is of. */
  average: number | null;
  averageOf: number;
  onSource: (v: VelocitySource) => void;
  onWindow: (v: SprintWindow) => void;
  onQuiet: (updates: Partial<ReleasePlannerConfig>) => void;
  onCommit: (updates: Partial<ReleasePlannerConfig>) => void;
}) {
  const onFile = sample.onFile ?? sample.points.length;
  const at = atLengthText(sample);
  const columns = sample.points.length > 0 && (
    <PastColumns
      values={sample.points}
      average={average}
      over={averageOf}
      since={source === "sprints" ? change?.since : undefined}
      rose={change?.direction === "up"}
    />
  );
  return (
    <SectionCard title="Velocity" icon={Gauge}>
      {/* Disabled until hydration: text typed earlier would be lost. */}
      <ReadyFieldset>
        <div className="space-y-4">
          <ToggleGroup<VelocitySource>
            label="Where the velocities come from"
            size="sm"
            value={source}
            onValueChange={onSource}
            options={[
              { value: "sprints", label: "From completed sprints" },
              { value: "manual", label: "Type them" },
            ]}
          />
          {source === "sprints" ? (
            sample.points.length === 0 ? (
              <p className="text-sm text-sub">
                No completed sprints with points yet. Close them in{" "}
                <Link href="/velocity" className={linkCls}>
                  Velocity
                </Link>
                , or type the numbers instead.
              </p>
            ) : (
              <div className="space-y-1 text-sm text-sub">
                <p>
                  {onFile > sample.points.length
                    ? `The last ${sample.points.length} of ${onFile} completed sprints`
                    : plural(sample.points.length, "completed sprint")}
                  , oldest first:{" "}
                  <span className="font-data text-text">
                    {sample.points.map((p) => fmt(p)).join(", ")}
                  </span>
                </p>
                {at && <p>{`${at.charAt(0).toUpperCase()}${at.slice(1)}.`}</p>}
                <div className="py-1">{columns}</div>
                {averageLine && <p>{averageLine}</p>}
                <SprintWindowField
                  window={window}
                  onFile={onFile}
                  change={change}
                  changedAt={changedAt}
                  onWindow={onWindow}
                />
                <p>
                  <Link href="/velocity" className={linkCls}>
                    Edit in Velocity
                  </Link>
                </p>
              </div>
            )
          ) : (
            <VelocityField
              value={config.velocityInput}
              onChange={(v) => onQuiet({ velocityInput: v })}
              onCommit={(v) => onCommit({ velocityInput: v })}
              hint={
                sample.points.length === 0
                  ? "Commas, spaces or one per line. A sprint that delivered 0 counts too."
                  : `${plural(sample.points.length, "sprint")}. ${averageLine ?? ""}`
              }
            />
          )}
          {source !== "sprints" && columns}
        </div>
      </ReadyFieldset>
    </SectionCard>
  );
}
