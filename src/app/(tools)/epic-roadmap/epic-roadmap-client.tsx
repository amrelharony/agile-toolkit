"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { ChartGantt, ListTree, Milestone, Pencil, Plus, Trash2 } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ExportButton } from "@/components/shared/export-button";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { AmrStill } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { CalloutAlert } from "@/components/shared/callout-alert";
import { ResortChip } from "@/components/shared/resort-chip";
import { SectionCard } from "@/components/shared/section-card";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { SourceLink } from "@/components/handoff/source-link";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ToggleGroup, type ToggleOption } from "@/components/ui/toggle-group";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { useStableOrder } from "@/hooks/use-stable-order";
import { generateEpicRoadmapPrompts } from "@/lib/ai-prompts/epic-roadmap";
import { plural } from "@/lib/charts/chart-text";
import { getHandoffRoute } from "@/lib/handoffs/registry";
import { POKER_LOG_ID, storyQueueSource } from "@/lib/handoffs/targets/poker-queue";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  Epic,
  EpicHorizon,
  PokerQueueItem,
  Story,
  StrategyMap,
} from "@/lib/stores/workspace-types";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { HORIZON_LABEL, horizonOf, withHorizon } from "@/lib/roadmap/horizons";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { EPIC_ROADMAP_ACTIONS } from "@/lib/history/event-actions";
import { selectEvents } from "@/lib/history/selectors";
import { useHistoryStore } from "@/lib/history/history-store";
import { VIEW_HORIZONS, VIEW_TIMELINE } from "@/lib/ink/drawings/options/epic-roadmap";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import { AMR_ROAD_MAP } from "@/lib/mascot/pictures/road-map";
import { AMR_WAITING_TOO_LONG } from "@/lib/mascot/pictures/waiting-too-long";
import { undoable } from "@/lib/utils/undoable";
import { stillSaved } from "@/lib/utils/still-saved";
import { cn } from "@/lib/utils";
import {
  EpicAddForm,
  EpicEditor,
  changedFields,
  newEpicDraft,
  useEpicAddForm,
  withEpicValues,
  type EpicValues,
} from "./epic-form";
import { useNow } from "../kanban/use-now";
import { EpicMark } from "./epic-mark";
import { EpicStories } from "./epic-stories";
import { buildExample } from "./example";
import { toMarkdown } from "./markdown";
import { nextColor } from "@/lib/roadmap/palette";
import { QuarterPicker } from "./pickers";
import {
  MAX_QUARTERS_SPAN,
  normalizeQuarter,
  quartersBetween,
  requestedSpan,
} from "@/lib/roadmap/quarters";
import { SCHEDULE_LABEL, rollupLabel, type EpicSchedule } from "@/lib/roadmap/rollup";
import { quarterOutlook } from "@/lib/roadmap/outlook";
import { cadenceCalendar } from "@/lib/sprints/cadence";
import { useCeremonyCadence } from "@/lib/sprints/use-ceremony-cadence";
import { RoadmapTimeline } from "./timeline";
import { HorizonsBoard } from "./horizons-board";
import { readRoadmapView, useRoadmapView, type RoadmapView } from "./view-store";
import { useFocusAfter } from "./use-focus-after";
import {
  byStart,
  endingStories,
  epicName,
  epicViews,
  fitRange,
  placementCounts,
  roadmapVerdict,
  timelineSummary,
  type EpicView,
} from "./view";

const ER_ID = "epicRoadmap:current"; // MUST match ER_ID in lib/actions/tools/epic-roadmap.ts.
const EMPTY_EPICS: Epic[] = [];
const NO_MAPS: StrategyMap[] = [];

const VIEW_OPTIONS: ToggleOption<RoadmapView>[] = [
  { value: "timeline", label: "Timeline", art: VIEW_TIMELINE },
  { value: "horizons", label: "Now, Next, Later", art: VIEW_HORIZONS },
];

/** Focus `el` once it is on screen, scrolling to it. */
function focusOn(el: HTMLElement | null | undefined): boolean {
  if (!el) return false;
  el.scrollIntoView?.({ block: "nearest" });
  el.focus();
  return true;
}

// The synced workspace singleton wrapping the epics[] array. Writes read
// the store at the moment they run, so an agent's add between two clicks
// isn't overwritten.
function useEpics(): [Epic[], (u: (p: Epic[]) => Epic[]) => void] {
  const doc = useWorkspaceStore(
    useShallow((s) => (s.epicRoadmaps ?? []).find((d) => d.id === ER_ID))
  );
  const upsert = useWorkspaceStore((s) => s.upsertEpicRoadmap);
  const epics = doc?.epics ?? EMPTY_EPICS;
  const setEpics = (u: (p: Epic[]) => Epic[]) => {
    const cur =
      (useWorkspaceStore.getState().epicRoadmaps ?? []).find((d) => d.id === ER_ID)?.epics ?? [];
    upsert({ id: ER_ID, epics: u(cur) });
  };
  return [epics, setEpics];
}

/** Link a story to an epic, or unlink it (`epicId` undefined), as stored now. */
function setStoryEpic(storyId: string, epicId: string | undefined) {
  const ws = useWorkspaceStore.getState();
  const story = ws.stories.find((s) => s.id === storyId);
  if (!story || story.epicId === epicId) return;
  const next: Story = { ...story };
  if (epicId) next.epicId = epicId;
  else delete next.epicId;
  ws.upsertStory(next);
}

/** The Undo of a link or an unlink: only while the story is still where that put it. */
function takeStoryBack(story: Story, put: string | undefined, before: string | undefined) {
  const now = useWorkspaceStore.getState().stories.find((s) => s.id === story.id);
  if (!now) return;
  if (stillSaved(now.epicId, put, `the epic of “${short(now.title)}”`, before)) {
    setStoryEpic(story.id, before);
  }
}

/** Ids of the workspace stories already waiting in the Planning Poker queue. */
function queuedStoryIds(queue: readonly PokerQueueItem[] | undefined): Set<string> {
  return new Set(
    (queue ?? []).filter((q) => q.sourceRef.tool === "story").map((q) => q.sourceRef.id)
  );
}
const EMPTY_QUEUE: PokerQueueItem[] = [];

const short = (s: string, max = 40) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const keyOf = (v: EpicView) => v.epic.id;

/** The id after `id` in `ids` (else the one before), for where focus goes after a removal. */
function neighbourOf(ids: readonly string[], id: string): string | undefined {
  const at = ids.indexOf(id);
  if (at < 0) return undefined;
  return ids[at + 1] ?? ids[at - 1];
}

const SCHEDULE_TONE: Record<EpicSchedule, string> = {
  unscheduled: "text-warning",
  upcoming: "text-sub",
  "in-progress": "text-sub",
  ending: "text-warning",
  overdue: "text-danger",
  done: "text-success",
};

export function EpicRoadmapClient() {
  const [epics, setEpics] = useEpics();
  const stories = useWorkspaceStore((s) => s.stories);
  const pokerQueue = useWorkspaceStore(
    (s) => (s.pokerEstimationLogs ?? []).find((d) => d.id === POKER_LOG_ID)?.queue ?? EMPTY_QUEUE
  );
  const queued = useMemo(() => queuedStoryIds(pokerQueue), [pokerQueue]);
  const { log } = useHistoryLogger("epic-roadmap");
  const exportRef = useRef<HTMLDivElement>(null);
  const focusAfter = useFocusAfter(exportRef);
  const viewFromRef = useRef<HTMLSelectElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openStories, setOpenStories] = useState<ReadonlySet<string>>(new Set());
  // The view range: fitted to the epics until the user picks quarters.
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);

  // "Now" moves on hourly, so a tab left open past a quarter's end (or the
  // 14-day window below) catches up without a reload.
  const now = useNow();

  // Timeline or Now, Next, Later: remembered on this device, the timeline until it loads.
  const view = readRoadmapView(useRoadmapView((s) => s.view));
  useEffect(() => {
    void useRoadmapView.persist.rehydrate();
  }, []);
  const setView = (next: RoadmapView) => useRoadmapView.setState({ view: next });
  const maps = useWorkspaceStore((s) => s.strategyMaps) ?? NO_MAPS;
  const hydrated = useWorkspaceHydrated();
  /** An epic a `?epic=` link asked for, until it is on screen (or known to be gone). */
  const [linkedEpic, setLinkedEpic] = useState<string | null>(null);
  /**
   * The epic a link brought into view, marked until focus leaves it: focus
   * moved there after a click on a link shows no focus ring.
   */
  const [shownEpic, setShownEpic] = useState<{ id: string; on: "row" | "card" } | null>(null);

  const views = useMemo(() => epicViews(epics, stories, now), [epics, stories, now]);
  // Earliest start first; the order on screen stays put while dates are
  // edited, and "Re-sort" catches it up.
  const { ordered, isStale, resort } = useStableOrder(views, keyOf, byStart);
  const allQuarters = useMemo(() => epics.flatMap((e) => [e.startQuarter, e.endQuarter]), [epics]);

  function add(v: EpicValues) {
    const epic: Epic = {
      id: crypto.randomUUID(),
      title: v.title,
      startQuarter: v.startQuarter,
      endQuarter: v.endQuarter,
      progress: 0,
      color: v.color,
      ...(v.owner ? { owner: v.owner } : {}),
      ...(v.description ? { description: v.description } : {}),
    };
    setEpics((s) => [...s, epic]);
    log(EPIC_ROADMAP_ACTIONS.EPIC_ADDED, { epicId: epic.id, title: epic.title });
    form.reset(newEpicDraft(nextColor([...epics, epic]), now));
  }
  const form = useEpicAddForm(() => newEpicDraft(nextColor(epics), now), add);

  /** Close the editor, back on the row's Edit button. */
  function closeEditor(id: string) {
    setEditingId(null);
    focusAfter(`edit:${id}`);
  }

  function save(epic: Epic, v: EpicValues) {
    closeEditor(epic.id);
    const fields = changedFields(epic, withEpicValues(epic, v));
    if (fields.length === 0) return;
    setEpics((s) => s.map((e) => (e.id === epic.id ? withEpicValues(e, v) : e)));
    log(EPIC_ROADMAP_ACTIONS.EPIC_UPDATED, { epicId: epic.id, fields });
  }

  // Removing an epic unlinks its stories (they stay where they are); Undo
  // brings the epic back and relinks the ones nobody has moved since.
  function remove(epic: Epic) {
    const current =
      (useWorkspaceStore.getState().epicRoadmaps ?? []).find((d) => d.id === ER_ID)?.epics ?? [];
    const index = Math.max(
      0,
      current.findIndex((e) => e.id === epic.id)
    );
    const storyIds = useWorkspaceStore
      .getState()
      .stories.filter((s) => s.epicId === epic.id)
      .map((s) => s.id);
    // Focus goes to the next epic in the list (else the one before, else the add form).
    const next = neighbourOf(
      ordered.map((v) => v.epic.id),
      epic.id
    );
    focusAfter(...(next ? [`edit:${next}`] : []), "add");
    undoable({
      label: `Deleted “${short(epicName(epic))}”`,
      description:
        storyIds.length > 0
          ? `${plural(storyIds.length, "linked story", "linked stories")} unlinked; ${
              storyIds.length === 1 ? "it stays" : "they stay"
            } where ${storyIds.length === 1 ? "it is" : "they are"}.`
          : undefined,
      apply: () => {
        setEpics((s) => s.filter((e) => e.id !== epic.id));
        storyIds.forEach((id) => setStoryEpic(id, undefined));
        log(EPIC_ROADMAP_ACTIONS.EPIC_REMOVED, { epicId: epic.id, title: epic.title });
      },
      revert: () => {
        setEpics((s) =>
          s.some((e) => e.id === epic.id) ? s : [...s.slice(0, index), epic, ...s.slice(index)]
        );
        for (const id of storyIds) {
          const story = useWorkspaceStore.getState().stories.find((s) => s.id === id);
          if (story && !story.epicId) setStoryEpic(id, epic.id);
        }
      },
    });
  }

  function link(epic: Epic, story: Story) {
    const previous = story.epicId;
    // Back on the picker, ready for the next story (or on the note that none are left).
    focusAfter(`link:${epic.id}`);
    undoable({
      label: `Linked “${short(story.title)}” to “${short(epicName(epic))}”`,
      apply: () => {
        setStoryEpic(story.id, epic.id);
        log(EPIC_ROADMAP_ACTIONS.EPIC_UPDATED, { epicId: epic.id, fields: ["stories"] });
      },
      revert: () => takeStoryBack(story, epic.id, previous),
    });
  }

  function unlink(epic: Epic, story: Story, linked: readonly Story[]) {
    const next = neighbourOf(
      linked.map((s) => s.id),
      story.id
    );
    focusAfter(...(next ? [`unlink:${next}`] : []), `link:${epic.id}`);
    undoable({
      label: `Unlinked “${short(story.title)}”`,
      apply: () => {
        setStoryEpic(story.id, undefined);
        log(EPIC_ROADMAP_ACTIONS.EPIC_UPDATED, { epicId: epic.id, fields: ["stories"] });
      },
      revert: () => takeStoryBack(story, undefined, epic.id),
    });
  }

  /**
   * Queue the epic's unestimated stories for Planning Poker, where the host
   * pulls them into a session and an accepted estimate is written back to
   * each story's points. Stories already in the queue are skipped; Undo
   * takes these ones off it again.
   */
  function queueForPoker(epic: Epic, unsized: readonly Story[]) {
    const route = getHandoffRoute("poker-queue");
    const fresh = queuedStoryIds(
      (useWorkspaceStore.getState().pokerEstimationLogs ?? []).find((d) => d.id === POKER_LOG_ID)
        ?.queue
    );
    const toQueue = unsized.filter((s) => !fresh.has(s.id));
    if (toQueue.length === 0) return;
    let itemIds: string[] = [];
    focusAfter(`poker:${epic.id}`);
    undoable({
      label: `${plural(toQueue.length, "story", "stories")} queued for Planning Poker`,
      description: `From “${short(epicName(epic))}”`,
      apply: () => {
        // With each story's notes and acceptance criteria, as Poker's description.
        itemIds = toQueue.map((s) => route.send(storyQueueSource(s)));
      },
      revert: () => itemIds.forEach((id) => route.remove(id)),
    });
  }

  /**
   * Move an epic on the Now, Next, Later board by hand, or back to follow
   * its quarters (`null`). Its quarters never change. Focus stays on its
   * horizon select, wherever the card lands; Undo puts the old place back.
   */
  function moveHorizon(epic: Epic, horizon: EpicHorizon | null) {
    const before = epic.horizon ?? null;
    if (before === horizon) return;
    const name = short(epicName(epic));
    focusAfter(`horizon:${epic.id}`);
    const place = (h: EpicHorizon | null) =>
      setEpics((s) => s.map((e) => (e.id === epic.id ? withHorizon(e, h) : e)));
    undoable({
      label: horizon
        ? `Moved “${name}” to ${HORIZON_LABEL[horizon]}`
        : `“${name}” follows its quarters again`,
      apply: () => {
        place(horizon);
        if (!isExampleId(epic.id)) {
          log(EPIC_ROADMAP_ACTIONS.HORIZON_CHANGED, {
            epicId: epic.id,
            ...(horizon ? { horizon } : {}),
          });
        }
      },
      revert: () => {
        // Moved again since: that move stays.
        const now = (useWorkspaceStore.getState().epicRoadmaps ?? [])
          .find((d) => d.id === ER_ID)
          ?.epics.find((e) => e.id === epic.id);
        if (now && !stillSaved(now.horizon, horizon, `the place of “${name}”`, before)) return;
        focusAfter(`horizon:${epic.id}`);
        place(before);
      },
    });
  }

  // A `?epic=<id>` link (a hand-off's "Open"): once the epic is here, bring
  // its card (on the board) or its row into view and focus it.
  useEffect(() => {
    if (!linkedEpic) return;
    const here = epics.some((e) => e.id === linkedEpic);
    if (!here) {
      if (hydrated) {
        setLinkedEpic(null);
        dropSearchParam("epic");
      }
      return;
    }
    const root = exportRef.current;
    const find = (attr: string) =>
      Array.from(root?.querySelectorAll<HTMLElement>(`[${attr}]`) ?? []).find(
        (el) => el.getAttribute(attr) === linkedEpic
      );
    const card = view === "horizons" ? find("data-epic-card") : undefined;
    const shown = card && card.closest("details:not([open])") === null ? card : undefined;
    const target = shown ?? find("data-epic-row");
    if (target && focusOn(target)) {
      const mark = { id: linkedEpic, on: shown ? "card" : "row" } as const;
      setShownEpic(mark);
      target.addEventListener("blur", () => setShownEpic((cur) => (cur === mark ? null : cur)), {
        once: true,
      });
    }
    setLinkedEpic(null);
    dropSearchParam("epic");
  }, [linkedEpic, epics, hydrated, view]);

  const toggleStories = (id: string) =>
    setOpenStories((open) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const loadExample = () => {
    const example = buildExample(now);
    const ids = new Set(example.map((e) => e.id));
    setEpics((s) => [...s.filter((e) => !ids.has(e.id)), ...example]);
    setRange(null);
    form.reset(newEpicDraft(nextColor([...epics, ...example]), now));
  };
  const clearExample = () => setEpics((s) => s.filter((e) => !isExampleId(e.id)));

  const fitted = fitRange(epics, now);
  const from = range?.from ?? fitted.from;
  const to = range?.to ?? fitted.to;
  const columns = useMemo(() => quartersBetween(from, to), [from, to]);
  const span = requestedSpan(from, to);
  const viewEnd = columns[columns.length - 1] ?? to;
  const { outside, unplaced: unscheduled } = placementCounts(views, from, viewEnd);

  // What this quarter's epics still need, and the day the team's pace gets there.
  const [cadence] = useCeremonyCadence();
  const outlook = useMemo(
    () => quarterOutlook(endingStories(views), stories, now, cadenceCalendar(cadence)),
    [views, stories, now, cadence]
  );
  const verdict = roadmapVerdict(views, outlook);
  const anyOverdue = views.some((v) => v.schedule === "overdue");

  const promptConfig = useMemo(
    () => ({
      toolName: "Epic Roadmap",
      // The rolled-up progress, so the prompt sees what the page shows.
      prompts: generateEpicRoadmapPrompts({
        epics: views.map((v) => {
          const place = horizonOf({ epic: v.epic, done: v.rollup.done }, now);
          return {
            ...v.epic,
            progress: v.rollup.pct,
            horizon: `${HORIZON_LABEL[place.horizon]}${place.from === "set" ? " (set by hand)" : ""}`,
          };
        }),
        columns,
      }),
    }),
    [views, columns, now]
  );

  // ── Cross-tool signals: recent sprint completions + OKR updates ─────────
  // Epic timelines depend on both sprint outcomes (capacity to deliver) and
  // OKR shifts (whether the epic still maps to current objectives). When
  // either has changed in the last 14 days, prompt the user to revisit the
  // roadmap. `selectEvents` reads the clock itself, so the memos also
  // re-run when `now` ticks over.
  const events = useHistoryStore((s) => s.events);
  const recentSprintAdds = useMemo(
    () => selectEvents({ toolId: "velocity", action: "sprint_added", sinceDays: 14, limit: 50 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, now]
  );
  const recentOkrUpdates = useMemo(
    () => selectEvents({ toolId: "okrs", action: "progress_updated", sinceDays: 14, limit: 50 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, now]
  );

  const csvData = {
    headers: ["Epic", "Description", "Start Q", "End Q", "Progress", "Progress from", "Owner"],
    rows: views.map((v) => [
      v.epic.title,
      v.epic.description ?? "",
      v.epic.startQuarter,
      v.epic.endQuarter,
      `${v.rollup.pct}%`,
      rollupLabel(v.rollup),
      v.epic.owner ?? "",
    ]),
  };

  return (
    <ToolPageWrapper
      toolId="epic-roadmap"
      title="Epic Roadmap"
      description="Epics on a quarterly timeline or a Now, Next, Later board, with progress rolled up from their stories."
      category="Portfolio & Scaling"
      nextStep={{ preview: hasExampleItems(epics) }}
    >
      <OnSearchParams onChange={(params) => setLinkedEpic(params.get("epic"))} />
      <div ref={exportRef} className="space-y-4">
        {hasExampleItems(epics) && <ExampleNotice onClear={clearExample} />}

        {(recentSprintAdds.length > 0 || recentOkrUpdates.length > 0) && (
          <CalloutAlert tone="info">
            {recentSprintAdds.length} sprint{recentSprintAdds.length === 1 ? "" : "s"} added,{" "}
            {recentOkrUpdates.length} OKR update{recentOkrUpdates.length === 1 ? "" : "s"} in last
            14 days &mdash; review epic timelines.
          </CalloutAlert>
        )}

        {epics.length === 0 ? (
          <EmptyState
            picture={AMR_ROAD_MAP}
            icon={Milestone}
            action={<LoadExampleButton onLoad={loadExample} />}
          >
            No epics yet. Add one below (it starts in this quarter), or load an example roadmap.
          </EmptyState>
        ) : (
          <>
            <SectionCard
              title="Roadmap"
              icon={ChartGantt}
              actions={
                <>
                  <AiPromptGenerator config={promptConfig} />
                  <ExportButton
                    filename="epic-roadmap"
                    csvData={csvData}
                    jsonData={epics}
                    markdown={toMarkdown(views, now, outlook)}
                    targetRef={exportRef}
                  />
                </>
              }
            >
              <div className="mb-3 flex items-center gap-3">
                {anyOverdue ? (
                  <AmrStill picture={AMR_WAITING_TOO_LONG} size="sm" decorative />
                ) : (
                  views.every((v) => v.schedule === "done") && (
                    <AmrStill picture={AMR_ALL_DONE} size="sm" decorative />
                  )
                )}
                <p className="min-w-0 text-sm font-medium text-text">{verdict}</p>
              </div>
              <ToggleGroup<RoadmapView>
                label="Roadmap view"
                size="sm"
                className="mb-3"
                value={view}
                onValueChange={setView}
                options={VIEW_OPTIONS}
              />
              {view === "horizons" ? (
                <HorizonsBoard
                  views={views}
                  maps={maps}
                  now={now}
                  onMove={moveHorizon}
                  highlightedId={shownEpic?.on === "card" ? shownEpic.id : null}
                />
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-start gap-3">
                    <QuarterPicker
                      label="View from"
                      value={normalizeQuarter(from)}
                      onChange={(q) => setRange({ from: q, to })}
                      now={now}
                      also={allQuarters}
                      selectRef={viewFromRef}
                      className="w-full sm:w-44"
                    />
                    <QuarterPicker
                      label="View to"
                      value={normalizeQuarter(to)}
                      onChange={(q) => setRange({ from, to: q })}
                      now={now}
                      also={allQuarters}
                      error={span === 0 ? "End the view on or after its start." : undefined}
                      className="w-full sm:w-44"
                    />
                    {range && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="self-end"
                        onClick={() => {
                          setRange(null);
                          // The button goes with the range it cleared.
                          viewFromRef.current?.focus();
                        }}
                      >
                        Fit to epics
                      </Button>
                    )}
                  </div>
                  {span > MAX_QUARTERS_SPAN && (
                    <p className="mb-3 text-xs text-warning">
                      Showing the first {MAX_QUARTERS_SPAN} quarters of {span}. Narrow the view to
                      see every epic.
                    </p>
                  )}
                  {(outside > 0 || unscheduled > 0) && (
                    <p className="mb-3 text-xs text-sub">
                      {outside > 0 &&
                        `${plural(outside, "epic")} ${outside === 1 ? "falls" : "fall"} outside this view. `}
                      {unscheduled > 0 &&
                        `${plural(unscheduled, "epic")} ${unscheduled === 1 ? "has" : "have"} no valid quarters: edit to place ${unscheduled === 1 ? "it" : "them"}.`}
                    </p>
                  )}
                  {columns.length > 0 && (
                    <RoadmapTimeline
                      views={ordered}
                      columns={columns}
                      summary={timelineSummary(views, from, viewEnd, now)}
                      now={now}
                    />
                  )}
                </>
              )}
            </SectionCard>

            <SectionCard title={`Epics (${epics.length})`} icon={Milestone}>
              <ResortChip isStale={isStale} onResort={resort} what="Dates" />
              <ul className="divide-y divide-border" aria-label="Epics, earliest start first">
                {ordered.map((v) => (
                  <li
                    key={v.epic.id}
                    data-epic-row={v.epic.id}
                    tabIndex={-1}
                    className={cn(
                      "space-y-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      shownEpic?.on === "row" && shownEpic.id === v.epic.id && "ring-2 ring-ring"
                    )}
                  >
                    {editingId === v.epic.id ? (
                      <EpicEditor
                        epic={v.epic}
                        color={v.color}
                        rollup={v.rollup}
                        also={allQuarters}
                        now={now}
                        onSave={(values) => save(v.epic, values)}
                        onCancel={() => closeEditor(v.epic.id)}
                      />
                    ) : (
                      <EpicRow
                        view={v}
                        panelId={`epic-stories-${v.epic.id}`}
                        storiesOpen={openStories.has(v.epic.id)}
                        onToggleStories={() => toggleStories(v.epic.id)}
                        onEdit={() => setEditingId(v.epic.id)}
                        onRemove={() => remove(v.epic)}
                      />
                    )}
                    {openStories.has(v.epic.id) && (
                      <EpicStories
                        id={`epic-stories-${v.epic.id}`}
                        view={v}
                        stories={stories}
                        epics={epics}
                        queued={queued}
                        onLink={(s) => link(v.epic, s)}
                        onUnlink={(s) => unlink(v.epic, s, v.linked)}
                        onQueue={(unsized) => queueForPoker(v.epic, unsized)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </SectionCard>
          </>
        )}

        <SectionCard title="Add an epic" icon={Plus}>
          <div data-focus-key="add">
            <EpicAddForm form={form} also={allQuarters} now={now} />
          </div>
        </SectionCard>
      </div>
    </ToolPageWrapper>
  );
}

/** One epic: colour, name, quarters, owner, schedule, progress and its source, actions. */
function EpicRow({
  view,
  panelId,
  storiesOpen,
  onToggleStories,
  onEdit,
  onRemove,
}: {
  view: EpicView;
  /** The id of the stories panel the "Stories" button opens. */
  panelId: string;
  storiesOpen: boolean;
  onToggleStories: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { epic, rollup, schedule, linked } = view;
  const name = epicName(epic);
  const start = normalizeQuarter(epic.startQuarter);
  const end = normalizeQuarter(epic.endQuarter);
  const quarters =
    !start || !end ? "No valid quarters" : start === end ? start : `${start} → ${end}`;
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 @container/epic">
      <EpicMark view={view} />
      <div className="min-w-0 flex-1 basis-40 space-y-1 sm:basis-56">
        <p className="break-words text-sm font-medium text-text">{name}</p>
        <p className="text-xs text-sub">
          <span className="font-data">{quarters}</span>
          {" · "}
          {epic.owner ? `Owner: ${epic.owner}` : "No owner"}
          {" · "}
          <span className={SCHEDULE_TONE[schedule]}>{SCHEDULE_LABEL[schedule]}</span>
        </p>
        {epic.description && (
          <p className="whitespace-pre-wrap break-words text-xs text-sub">{epic.description}</p>
        )}
        {epic.sourceRef && <SourceLink sourceRef={epic.sourceRef} />}
      </div>
      <div className="col-span-2 flex flex-wrap items-baseline gap-2 @[36rem]/epic:col-span-1 @[36rem]/epic:col-start-2">
        <p className="font-data text-lg leading-tight text-text">{rollup.pct}%</p>
        <p className={cn("text-xs", rollup.source === "typed" ? "text-warning" : "text-sub")}>
          {rollup.source === "typed" ? "Typed: no stories linked" : rollupLabel(rollup)}
        </p>
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={storiesOpen}
          aria-controls={storiesOpen ? panelId : undefined}
          aria-label={`Stories (${linked.length}) in ${name}`}
          onClick={onToggleStories}
          className="min-touch-coarse h-7 gap-1.5 px-2 text-xs text-sub hover:text-accent"
        >
          <ListTree aria-hidden="true" />
          Stories ({linked.length})
        </Button>
        <IconButton
          label={`Edit ${name}`}
          data-focus-key={`edit:${epic.id}`}
          icon={<Pencil className="h-4 w-4" />}
          className="text-sub hover:text-text"
          onClick={onEdit}
        />
        <IconButton
          label={`Delete ${name}`}
          icon={<Trash2 className="h-4 w-4" />}
          className="text-sub hover:text-danger"
          onClick={onRemove}
        />
      </div>
    </div>
  );
}
