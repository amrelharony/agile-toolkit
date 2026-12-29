"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Dices,
  History,
  ListChecks,
  Users,
} from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AmrBeside } from "@/components/shared/amr-still";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import { ResetButton } from "@/components/shared/reset-button";
import { SectionCard } from "@/components/shared/section-card";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { Button } from "@/components/ui/button";
import {
  ExampleNotice,
  LoadExampleButton,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { newestFirst } from "@/lib/ai-prompts/prompt-utils";
import { generateRefinementPrompts } from "@/lib/ai-prompts/refinement";
import { liveLink } from "@/lib/handoffs/registry";
import { sendHandoff } from "@/lib/handoffs/send";
import { POKER_LOG_ID } from "@/lib/handoffs/targets/poker-queue";
import { REFINEMENT_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { setStorySprint, setStoryStatus } from "@/lib/sprints/store";
import { createRefinedMarks } from "@/lib/sprints/story-status";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story, StoryGwt } from "@/lib/stores/workspace-types";
import { deleteStoryKeepingUndo } from "@/lib/stories/delete";
import {
  gwtCell,
  withStoryDetails,
  withStoryGwt,
  type GwtWrite,
  type StoryDetails,
} from "@/lib/stories/fields";
import { keptForSprintNote, sprintKeepingStory, storyRemoval } from "@/lib/stories/removal";
import { useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { putBack } from "@/lib/utils/put-back";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { putBackDoc } from "@/lib/utils/put-back-doc";
import { keptNote as undoKeptNote } from "@/lib/utils/undo-note";
import { stillSaved } from "@/lib/utils/still-saved";
import { PassRateAdvanced } from "./advanced";
import { CriteriaList } from "./criteria-list";
import { EarlierChecks, type BacklogMatch } from "./earlier-checks";
import { buildExample, buildExampleSession } from "./example";
import { STATE_LABEL, toMarkdown } from "./markdown";
import { queueAllForPoker, queueForPoker, queuedStoryIds } from "./poker";
import { ReadinessCards } from "./readiness-cards";
import {
  isBacklogUnsized,
  isReady,
  isRefinementCandidate,
  isUnsized,
  keepsReady,
  localDateOf,
  metCriteria,
  passRateRecords,
  readinessFromCheck,
  readinessState,
  refinementSession,
  titleKey,
  withReadiness,
} from "./session";
import { ReadyList, StoryCheckPanel, StoryQueue } from "./session-panel";
import {
  DEFAULT_CRITERIA,
  checkCounts,
  useRefinementStore,
  type CheckValues,
  type Criterion,
  type RefinementStore,
  type StorySave,
} from "./store";
import { useMultiTeam } from "./use-multi-team";
import { refinementVerdict } from "./verdict";
import type { SimilarSource } from "@/components/stories/similar-stories";
import { useEstimationGuideStore } from "@/app/(tools)/estimation-guide/store";
import { useCardReferences } from "@/app/(tools)/planning-poker/use-card-references";
import { GUIDE_SCALE, cardsOf } from "@/lib/estimation/decks";
import { numericCards } from "@/lib/estimation/three-point";
import { AMR_READY_TO_GO } from "@/lib/mascot/pictures/ready-to-go";
import { AMR_STORY_CHECK } from "@/lib/mascot/pictures/story-check";
import { UNSIZED_BATCH_MIN, unsizedBacklog } from "@/lib/relative-sizing/unsized";

/*
 * Refinement with several teams loads on first use: the Team row and the
 * summary while a session is open, the start form on its button, the
 * earlier sessions once there is one. A refinement with one team never
 * downloads them (nor the AI kit and the Send to menu they bring).
 */
const StoryTeamRow = dynamic(
  part(() => import("./multi-team-row").then((m) => m.StoryTeamRow)),
  {
    ssr: false,
  }
);
const StartSessionForm = dynamic(
  part(() => import("./multi-team-start").then((m) => m.StartSessionForm)),
  { ssr: false }
);
const MultiTeamSummaryCard = dynamic(
  part(() => import("./multi-team-summary").then((m) => m.MultiTeamSummaryCard)),
  { ssr: false }
);
const EarlierSessions = dynamic(
  part(() => import("./multi-team-earlier").then((m) => m.EarlierSessions)),
  { ssr: false }
);

type ResetSnapshot = Pick<
  RefinementStore,
  "criteria" | "history" | "storyName" | "storyDescription" | "currentChecks"
>;

/** What "Reset checklist" writes over: these fields of the store. */
const resetFields = (s: RefinementStore): ResetSnapshot => ({
  criteria: s.criteria,
  history: s.history,
  storyName: s.storyName,
  storyDescription: s.storyDescription,
  currentChecks: s.currentChecks,
});

/** The same fields as the reset leaves them. */
const PRISTINE_CHECKLIST: ResetSnapshot = {
  criteria: DEFAULT_CRITERIA,
  history: [],
  storyName: "",
  storyDescription: "",
  currentChecks: {},
};

/** A story as it is now: example stories live in this tool's store, the rest in the workspace. */
function findStory(id: string): Story | undefined {
  return isExampleId(id)
    ? useRefinementStore.getState().exampleStories.find((s) => s.id === id)
    : useWorkspaceStore.getState().stories.find((s) => s.id === id);
}

function putStory(story: Story): void {
  if (isExampleId(story.id)) useRefinementStore.getState().putExampleStory(story);
  else useWorkspaceStore.getState().upsertStory(story);
}

/**
 * Delete a story where it lives, and hand back how to put it back in its
 * place (null: there is no such story). A workspace story goes with the
 * Canvas links its delete clears; an example story only leaves the example.
 */
function takeOutStory(id: string): (() => void) | null {
  if (!isExampleId(id)) return deleteStoryKeepingUndo(id);
  const { exampleStories: before, exampleSession } = useRefinementStore.getState();
  const index = before.findIndex((s) => s.id === id);
  if (index < 0) return null;
  const story = before[index];
  const rest = before.filter((s) => s.id !== id);
  // The example's session with several teams goes with its last story.
  const last = rest.length === 0;
  useRefinementStore.setState(
    last ? { exampleStories: rest, exampleSession: null } : { exampleStories: rest }
  );
  return () => {
    const now = useRefinementStore.getState();
    // Back already, or the example was cleared since: leave it as it is.
    if (now.exampleStories.some((s) => s.id === id)) return;
    if (now.exampleStories.length === 0 && before.length > 1) return;
    const next = [...now.exampleStories];
    next.splice(Math.min(index, next.length), 0, story);
    useRefinementStore.setState(
      last && !now.exampleSession
        ? { exampleStories: next, exampleSession }
        : { exampleStories: next }
    );
  };
}

/**
 * Which stories the walk lists. "In the backlog, no points" is the set the
 * cockpit counts behind "Refine the backlog"; "Needs points" adds the
 * unsized stories already planned into a sprint.
 */
type Show = "all" | "unsized" | "backlog-unsized";

/** A story nobody has run the story check on yet. */
const NO_ANSWERS: readonly string[] = [];

/** The guide scale's cards that can hold reference stories: a points scale's, else Fibonacci's. */
function referenceCards(scaleName: string): string[] {
  const own = numericCards(cardsOf(scaleName));
  return own.length > 0 ? own : numericCards(cardsOf(GUIDE_SCALE.fibonacci));
}

export function RefinementClient() {
  const hydrated = useWorkspaceHydrated();
  const stories = useWorkspaceStore((s) => s.stories);
  const sprints = useWorkspaceStore((s) => s.sprints);
  const pokerLogs = useWorkspaceStore((s) => s.pokerEstimationLogs);
  // The decided rank each pulled story's backlog item holds now.
  const backlogItems = useWorkspaceStore((s) => s.backlogItems);
  const { criteria, history, exampleStories } = useRefinementStore(
    useShallow((s) => ({
      criteria: s.criteria,
      history: s.history,
      exampleStories: s.exampleStories,
    }))
  );
  const { log } = useHistoryLogger("refinement");
  const exportRef = useRef<HTMLDivElement>(null);

  // "Like this one" beside an unsized story: the workspace's finished
  // stories, else the guide's reference stories on its points scale.
  const guideScale = useEstimationGuideStore((s) => s.selectedScale);
  const references = useCardReferences(null);
  const similarSource = useMemo<SimilarSource>(
    () => ({
      stories: stories ?? [],
      references: { cards: referenceCards(guideScale), lookup: references },
    }),
    [stories, guideScale, references]
  );
  // Five or more unsized backlog stories are quicker sized together.
  const unsizedBatch = unsizedBacklog(stories ?? []).length;
  // The refinedAt a scenario delete left, so its Undo puts the earlier one back.
  const [gwtMarks] = useState(createRefinedMarks);

  const all = useMemo(() => [...stories, ...exampleStories], [stories, exampleStories]);
  const session = useMemo(() => refinementSession(all, backlogItems), [all, backlogItems]);
  const queued = useMemo(
    () => queuedStoryIds((pokerLogs ?? []).find((d) => d.id === POKER_LOG_ID)),
    [pokerLogs]
  );
  const sprintNames = useMemo(() => new Map(sprints.map((s) => [s.id, s.name])), [sprints]);
  const records = useMemo(() => passRateRecords(all, history, criteria), [all, history, criteria]);

  /* ── Several teams ────────────────────────────────────────────────── */

  const multi = useMultiTeam({ stories, exampleStories, log });
  // The session shown in the summary and the Markdown: the team's, else the example's.
  const shownSessions = [multi.open, multi.example].flatMap((s) => (s ? [s] : []));
  // Each session's stories still to refine, in the walk's order: the example's are the example's.
  const sessionStories = useMemo(() => {
    const candidates = [...session.toRefine, ...session.ready];
    return {
      own: candidates.filter((s) => !isExampleId(s.id)),
      example: candidates.filter((s) => isExampleId(s.id)),
    };
  }, [session]);
  const [starting, setStarting] = useState(false);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  // Focus goes back to "Refine with several teams" when the form, the open
  // session or the last earlier session goes.
  const backToStart = useRef(false);
  const [focusStart, setFocusStart] = useState(0);
  useEffect(() => {
    if (!backToStart.current || starting || multi.open) return;
    backToStart.current = false;
    startButtonRef.current?.focus();
  }, [starting, multi.open, focusStart]);
  // A new session's summary, or the one a `?session=` link opens, takes focus once.
  const [focusSession, setFocusSession] = useState<string | null>(null);
  const [sessionLink, setSessionLink] = useState<string | null>(null);
  const linked = sessionLink && hydrated ? (multi.byId.get(sessionLink) ?? null) : null;
  const linkGone = Boolean(sessionLink && hydrated && !linked);
  const focusedSummary = (linked?.status === "open" ? linked.id : null) ?? focusSession;
  const focusedEarlier = linked?.status === "closed" ? linked.id : null;
  const sessionFocused = useCallback(() => {
    setFocusSession(null);
    setSessionLink(null);
  }, []);

  const startSession = (values: Parameters<typeof multi.start>[0]) => {
    const started = multi.start(values);
    if ("error" in started) return started.error;
    setStarting(false);
    setFocusSession(started.id);
    return null;
  };
  const endSession = () => {
    backToStart.current = true;
    multi.end();
  };
  const removeSession = (s: Parameters<typeof multi.remove>[0]) => {
    const last = multi.closed.length === 1;
    multi.remove(s);
    if (!last) return;
    // The earlier sessions' card goes with its last one.
    if (multi.open) setFocusSession(multi.open.id);
    else {
      backToStart.current = true;
      setFocusStart((n) => n + 1);
    }
  };

  /* ── The walk ─────────────────────────────────────────────────────── */

  const [filter, setFilter] = useState<Show>("all");
  // The backlog filter shows only while it lists fewer stories than "Needs
  // points" (otherwise they're the same list); a filter with nothing left
  // to list (the last story got its points) falls back, and its toggle goes.
  const backlogFilter = session.backlogUnsized > 0 && session.backlogUnsized < session.unsized;
  let show = filter;
  if (show === "backlog-unsized" && !backlogFilter) {
    show = session.backlogUnsized > 0 ? "unsized" : "all";
  }
  if (show === "unsized" && session.unsized === 0) show = "all";
  const filters: [Show, string][] = [
    ["all", `All to refine (${session.toRefine.length})`],
    ["unsized", `Needs points (${session.unsized})`],
  ];
  if (backlogFilter) {
    filters.push(["backlog-unsized", `In the backlog, no points (${session.backlogUnsized})`]);
  }
  const walk = useMemo(
    () =>
      show === "unsized"
        ? session.toRefine.filter(isUnsized)
        : show === "backlog-unsized"
          ? session.toRefine.filter(isBacklogUnsized)
          : session.toRefine,
    [show, session.toRefine]
  );
  const [focusId, setFocusId] = useState<string | null>(null);
  // The story whose panel takes focus when it mounts, so a keyboard user
  // who moves on lands on the next story's name, not back at the top. One
  // shot: cleared once used, so a remount nobody asked for (a filter, the
  // example cleared) leaves focus where it is.
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const picked = focusId ? all.find((s) => s.id === focusId) : undefined;
  const focused =
    picked &&
    isRefinementCandidate(picked) &&
    (walk.some((s) => s.id === picked.id) || isReady(picked))
      ? picked
      : (walk[0] ?? null);
  const index = focused ? walk.findIndex((s) => s.id === focused.id) : -1;
  // The focused story's Team row writes to its own kind's session (the example's for an example story).
  const teamSession = focused ? multi.sessionFor(focused.id) : null;

  const go = (id: string | null) => {
    // Picking the story already open doesn't remount the panel: nothing to move.
    setFocusTarget(id !== focused?.id ? id : null);
    setFocusId(id);
  };
  /** Back to the top of the list without moving focus (a filter, the example). */
  const restart = () => {
    setFocusTarget(null);
    setFocusId(null);
  };
  /** Open a story from an earlier check: a points filter mustn't hide it. */
  const openStory = (id: string) => {
    setFilter("all");
    go(id);
  };

  /** Write a story's readiness, with Undo back to what it had before. */
  function saveReadiness(story: Story, checked: string[], ready: boolean) {
    const current = findStory(story.id);
    if (!current) return;
    const before = current.readiness;
    const wasReady = before?.ready === true;
    let saved = before;
    const { metCount, totalCriteria } = checkCounts(checked, criteria);
    undoable({
      label:
        ready && !wasReady
          ? `Marked “${current.title}” ready`
          : !ready && wasReady
            ? `“${current.title}” is no longer ready`
            : `Saved the checks on “${current.title}”`,
      description: `${metCount} of ${totalCriteria} criteria met`,
      apply: () => {
        putStory(withReadiness(current, checked, ready));
        saved = findStory(current.id)?.readiness;
      },
      // Only the readiness goes back: points estimated meanwhile stay.
      revert: () => {
        const now = findStory(current.id);
        if (!now) return;
        // Checked again since: that check stays.
        if (!stillSaved(now.readiness, saved, `the check of “${now.title}”`)) return;
        const restored: Story = { ...now };
        if (before) restored.readiness = before;
        else delete restored.readiness;
        putStory(restored);
      },
    });
    if (!isExampleId(current.id)) {
      log(REFINEMENT_ACTIONS.STORY_UPDATED, {
        storyId: current.id,
        ready,
        metCount,
        totalCriteria,
      });
    }
  }

  function markReady(story: Story, checked: string[]) {
    const i = walk.findIndex((s) => s.id === story.id);
    // It leaves the list: go on to the one after it (or before, at the end).
    const next = i >= 0 ? (walk[i + 1] ?? walk[i - 1] ?? null) : null;
    saveReadiness(story, checked, true);
    go(next?.id ?? null);
  }

  function saveChecks(story: Story, checked: string[]) {
    const i = walk.findIndex((s) => s.id === story.id);
    // A ready story re-checked with every box still ticked stays ready.
    saveReadiness(story, checked, keepsReady(findStory(story.id) ?? story, checked, criteria));
    const next = i >= 0 ? walk[i + 1] : undefined;
    if (next) go(next.id);
  }

  function queue(story: Story) {
    if (isExampleId(story.id)) return;
    // As stored now: its notes and acceptance criteria go to Poker with it.
    if (queueForPoker(findStory(story.id) ?? story))
      log(REFINEMENT_ACTIONS.STORY_UPDATED, { storyId: story.id, queued: true });
  }

  /* ── The story itself ─────────────────────────────────────────────── */

  /** The story's acceptance criteria, notes, ticket key and link, as its form saved them. */
  function saveDetails(story: Story, details: StoryDetails) {
    const current = findStory(story.id);
    if (!current) return;
    putStory(withStoryDetails(current, details));
    if (!isExampleId(current.id)) {
      log(REFINEMENT_ACTIONS.STORY_UPDATED, { storyId: current.id, details: true });
    }
  }

  /**
   * The story's Given/When/Then scenarios, beside its free-text criteria. A
   * delete's Undo keeps the refinedAt the story had before the delete.
   */
  function saveGwt(story: Story, gwt: StoryGwt[], write?: GwtWrite) {
    const current = findStory(story.id);
    if (!current) return;
    const next = withStoryGwt(current, gwt);
    putStory(write?.kind === "restore" ? gwtMarks.putBack(write.key, next) : next);
    if (write?.kind === "remove") {
      gwtMarks.note(write.key, current.refinedAt, findStory(story.id)?.refinedAt);
    }
    if (!isExampleId(current.id)) {
      log(REFINEMENT_ACTIONS.STORY_UPDATED, { storyId: current.id, gwt: gwt.length });
    }
  }

  /**
   * The bin: the story is deleted, with Undo back to its place, and the walk
   * goes on to the next one. Only where `storyRemoval` allows it (the
   * backlog, or a sprint that hasn't started, for a story no started sprint
   * still counts); this is the guard.
   */
  function deleteStory(story: Story) {
    const current = findStory(story.id);
    if (!current || storyRemoval(current, sprints) !== "delete") return;
    const i = walk.findIndex((s) => s.id === story.id);
    const next = i >= 0 ? (walk[i + 1] ?? walk[i - 1] ?? null) : null;
    let restore: (() => void) | null = null;
    undoable({
      label: `Deleted “${current.title}”`,
      apply: () => {
        restore = takeOutStory(current.id);
      },
      revert: () => restore?.(),
    });
    if (!isExampleId(current.id)) {
      log(REFINEMENT_ACTIONS.STORY_REMOVED, { storyId: current.id, title: current.title });
    }
    go(next?.id ?? null);
  }

  /**
   * In a running sprint a story is never deleted (Burnup and Sprint Metrics
   * read its past from the story): it goes back to the backlog, the move
   * recorded on it as Sprint Planning records it, with Undo.
   */
  function removeFromSprint(story: Story) {
    const before = findStory(story.id);
    if (!before || isExampleId(before.id)) return;
    if (storyRemoval(before, sprints) !== "remove-from-sprint") return;
    const sprintName = (before.sprintId && sprintNames.get(before.sprintId)) || "the sprint";
    let after = before;
    undoable({
      label: `Moved “${before.title}” back to the backlog`,
      description: `It is out of ${sprintName}. Undo puts it back.`,
      apply: () => {
        setStorySprint(before.id, undefined);
        setStoryStatus(before.id, "backlog");
        after = findStory(before.id) ?? before;
      },
      // The move alone, its record with it: what was written since stays.
      revert: () => {
        const now = findStory(before.id);
        if (now) useWorkspaceStore.getState().upsertStory(putBack(now, before, after));
      },
    });
    log(REFINEMENT_ACTIONS.STORY_UPDATED, { storyId: before.id, removedFromSprint: true });
  }

  /** Why a story that has left a running or closed sprint has no bin (undefined: it hasn't). */
  const keptNote = (story: Story) => {
    const kept = sprintKeepingStory(story, sprints);
    return kept ? keptForSprintNote(kept.name) : undefined;
  };

  // The story check's ticks, per story, while the page is open: never saved.
  const [storyCheckOpen, setStoryCheckOpen] = useState(false);
  const [investYes, setInvestYes] = useState<Record<string, string[]>>({});

  const unsizedToQueue = session.toRefine.filter(
    (s) => isUnsized(s) && !isExampleId(s.id) && !queued.has(s.id)
  );
  const queuedHere = session.toRefine.filter((s) => queued.has(s.id)).length;
  const readyOwn = session.ready.filter((s) => !isExampleId(s.id)).length;

  /* ── Criteria ─────────────────────────────────────────────────────── */

  const addCriterion = (label: string, description?: string) =>
    useRefinementStore.getState().addCriterion(label, description);

  const editCriterion = (id: string, label: string, description: string) => {
    const s = useRefinementStore.getState();
    s.setCriterion(id, label);
    s.setCriterionDescription(id, description);
  };

  const removeCriterion = (c: Criterion) =>
    removeWithUndo<Criterion>({
      label: `Deleted “${c.label}”`,
      description: "Stories checked against it keep their ticks.",
      update: useRefinementStore.getState().updateCriteria,
      match: (x) => x.id === c.id,
    });

  /* ── Checks by name ───────────────────────────────────────────────── */

  const addCheck = (values: CheckValues) => {
    const save = useRefinementStore.getState().addCheck(values);
    log(REFINEMENT_ACTIONS.STORY_ADDED, { storyName: save.storyName });
  };

  const editCheck = (id: string, values: Pick<StorySave, "storyName" | "description" | "date">) => {
    useRefinementStore.getState().editCheck(id, values);
    log(REFINEMENT_ACTIONS.STORY_UPDATED, { checkId: id });
  };

  const removeCheck = (h: StorySave) => {
    removeWithUndo<StorySave>({
      label: `Deleted the check on “${h.storyName}”`,
      update: useRefinementStore.getState().updateHistory,
      match: (x) => x.id === h.id,
    });
    log(REFINEMENT_ACTIONS.STORY_REMOVED, { checkId: h.id });
  };

  // Undo puts the cleared checks back below any saved since.
  const clearChecks = () => {
    const cleared = useRefinementStore.getState().history;
    if (cleared.length === 0) return;
    undoable({
      label: `Cleared ${cleared.length} earlier ${cleared.length === 1 ? "check" : "checks"}`,
      apply: useRefinementStore.getState().clearHistory,
      revert: () =>
        useRefinementStore.setState((s) => {
          const kept = new Set(s.history.map((h) => h.id));
          return { history: [...s.history, ...cleared.filter((h) => !kept.has(h.id))] };
        }),
    });
  };

  const addToBacklog = (h: StorySave) => {
    const link = sendHandoff(
      "backlog-story",
      {
        title: h.storyName,
        description: h.description,
        sourceRef: { tool: "refinement", id: h.id },
      },
      {
        getLinks: () => useRefinementStore.getState().history.find((x) => x.id === h.id)?.sentTo,
        setLinks: (update) => useRefinementStore.getState().setCheckLinks(h.id, update),
      }
    );
    // The new story starts from the check's ticks rather than "Not checked".
    // Undo of the hand-off removes the story, ticks and all.
    const created = link ? findStory(link.targetId) : undefined;
    if (created) putStory({ ...created, readiness: readinessFromCheck(h) });
  };

  // The workspace's own stories by title, so a check naming one that's
  // already there links to it instead of offering to add a second copy.
  const byTitle = useMemo(() => {
    const map = new Map<string, Story>();
    for (const s of stories) {
      if (s.status === "done") continue;
      const key = titleKey(s.title);
      if (key && !map.has(key)) map.set(key, s);
    }
    return map;
  }, [stories]);
  const backlogStory = (id: string | undefined): BacklogMatch | null => {
    const s = id ? stories.find((x) => x.id === id) : undefined;
    return s ? { id: s.id, title: s.title, inSession: isRefinementCandidate(s) } : null;
  };
  const backlogStoryOf = (h: StorySave) =>
    backlogStory(
      liveLink(h.sentTo, "backlog-story")?.targetId ?? byTitle.get(titleKey(h.storyName))?.id
    );
  const backlogStoryNamed = (name: string) => backlogStory(byTitle.get(titleKey(name))?.id);

  /* ── Reset and example ────────────────────────────────────────────── */

  // Not a ref: a clear made after this one would write over what its Undo needs.
  let snapshot: ResetSnapshot | null = null;
  const pristine =
    history.length === 0 && JSON.stringify(criteria) === JSON.stringify(DEFAULT_CRITERIA);

  const loadExample = () => {
    const example = buildExample(criteria);
    // The example's session with several teams sits beside its stories.
    useRefinementStore.setState({
      exampleStories: example,
      exampleSession: buildExampleSession(example),
    });
    restart();
  };
  /** The example's stories and its session go, with Undo (unless another example is loaded since). */
  const clearExample = () => {
    const { exampleStories: cleared, exampleSession } = useRefinementStore.getState();
    if (cleared.length === 0 && !exampleSession) return;
    undoable({
      id: "refinement-example-cleared",
      label: "Cleared the example",
      apply: () => useRefinementStore.setState({ exampleStories: [], exampleSession: null }),
      revert: () => {
        const now = useRefinementStore.getState();
        if (now.exampleStories.length > 0 || now.exampleSession) return;
        useRefinementStore.setState({ exampleStories: cleared, exampleSession });
      },
    });
    restart();
  };

  /* ── Exports ──────────────────────────────────────────────────────── */

  const markdownSession = shownSessions[0] ?? null;
  const markdown = useMemo(
    () => toMarkdown(session, criteria, history, new Date(), markdownSession),
    [session, criteria, history, markdownSession]
  );

  const csvData = useMemo(() => {
    const storyRows = [...session.toRefine, ...session.ready].map((s) => {
      const met = s.readiness ? metCriteria(s.readiness.checked, criteria).length : 0;
      const pct =
        criteria.length > 0 && s.readiness ? Math.round((met / criteria.length) * 100) : "";
      return [
        s.title,
        // An example left loaded is marked, so it can't pass for the team's own.
        isExampleId(s.id) ? "Example" : "Backlog",
        isUnsized(s) ? "" : (s.points ?? ""),
        s.readiness ? met : "",
        criteria.length,
        pct,
        STATE_LABEL[readinessState(s, criteria)],
        // The local day, as on the page and in the pass-rate trend (not UTC).
        localDateOf(s.readiness?.updatedAt),
        // Its acceptance criteria both ways, whole: a download isn't capped
        // the way the share link is.
        s.acceptanceCriteria ?? "",
        gwtCell(s.gwt),
      ];
    });
    const checkRows = history.map((h) => [
      h.storyName,
      "Checked by name",
      "",
      h.metCount,
      h.totalCriteria,
      h.passRate,
      h.passRate === 100 ? "Ready" : h.passRate > 0 ? "Partial" : "Not ready",
      h.date,
      "",
      "",
    ]);
    return {
      headers: [
        "Story",
        "Source",
        "Points",
        "Criteria met",
        "Total criteria",
        "% ready",
        "Status",
        "Checked on",
        "Acceptance criteria",
        "Given / When / Then",
      ],
      rows: [...storyRows, ...checkRows],
    };
  }, [session, criteria, history]);

  const promptConfig = useMemo(() => {
    // Stored newest first; newestFirst wants them in the order added.
    const byName = [...history].reverse().map((h) => ({
      at: h.date,
      storyName: h.storyName,
      passRate: h.passRate,
      checks: Object.fromEntries((h.checks ?? []).map((c) => [c.criterionId, c.checked])),
    }));
    const byStory = all
      .filter((s) => s.readiness)
      .map((s) => {
        const checked = s.readiness?.checked ?? [];
        const ticked = new Set(checked);
        return {
          at: s.readiness?.updatedAt,
          storyName: s.title,
          passRate: checkCounts(checked, criteria).passRate,
          checks: Object.fromEntries(criteria.map((c) => [c.id, ticked.has(c.id)])),
        };
      });
    return {
      toolName: "Refinement Checklist",
      // The latest checks first: the prompts list 20 stories.
      prompts: generateRefinementPrompts({
        criteria,
        history: newestFirst([...byStory, ...byName], (c) => c.at),
      }),
    };
  }, [all, criteria, history]);

  /* ── Page ─────────────────────────────────────────────────────────── */

  return (
    <ToolPageWrapper
      toolId="refinement"
      title="Refinement Checklist"
      description="Walk the backlog stories that aren't ready yet: tick the Definition of Ready, queue unsized ones for Planning Poker, and mark them ready for Sprint Planning."
      category="Ceremonies"
      nextStep={{ preview: exampleStories.length > 0 }}
    >
      {/* `?session=<id>`: a dependency's way back opens its session, then the link is dropped. */}
      <OnSearchParams
        onChange={(search) => {
          const id = search.get("session");
          if (!id) return;
          setSessionLink(id);
          dropSearchParam("session");
        }}
      />
      <div ref={exportRef} className="space-y-6">
        {exampleStories.length > 0 && <ExampleNotice onClear={clearExample} />}
        {linkGone && (
          <p role="status" className="text-sm text-sub">
            The refinement session that link opens isn&rsquo;t here any more.
          </p>
        )}

        <SectionCard
          title="Backlog readiness"
          icon={ClipboardCheck}
          actions={
            <>
              <AiPromptGenerator config={promptConfig} />
              <ExportButton
                filename="refinement-session"
                csvData={csvData}
                markdown={markdown}
                targetRef={exportRef}
              />
              <ResetButton
                label="Reset checklist"
                title="Reset the refinement checklist?"
                description={`The ${criteria.length} criteria go back to the ${DEFAULT_CRITERIA.length} defaults and ${history.length} earlier ${history.length === 1 ? "check is" : "checks are"} removed. Readiness saved on backlog stories stays.`}
                confirmLabel="Reset checklist"
                doneLabel="Reset the refinement checklist"
                disabled={pristine}
                onReset={() => {
                  const s = useRefinementStore.getState();
                  snapshot = resetFields(s);
                  s.reset();
                  log(REFINEMENT_ACTIONS.REFINEMENT_RESET, {});
                }}
                onUndo={() => {
                  const was = snapshot;
                  if (!was) return;
                  // What was ticked, added or saved since the reset stays;
                  // its checks go above the ones that come back.
                  useRefinementStore.setState((s) => {
                    const now = resetFields(s);
                    const kept = new Set(s.history.map((h) => h.id));
                    return {
                      ...putBackDoc(now, was, PRISTINE_CHECKLIST, undoKeptNote("the checklist")),
                      history: [...s.history, ...was.history.filter((h) => !kept.has(h.id))],
                    };
                  });
                }}
              />
            </>
          }
        >
          {hydrated || session.total > 0 ? (
            <>
              <p className="text-sm font-medium text-text">{refinementVerdict(session)}</p>
              <ReadinessCards session={session} criteria={criteria} className="mt-3" />
            </>
          ) : (
            <p className="text-sm text-sub">Loading the backlog…</p>
          )}
          {(unsizedToQueue.length > 0 ||
            queuedHere > 0 ||
            readyOwn > 0 ||
            unsizedBatch >= UNSIZED_BATCH_MIN) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {unsizedToQueue.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => queueAllForPoker(unsizedToQueue)}
                >
                  <Dices aria-hidden="true" />
                  Queue {unsizedToQueue.length} unsized for Planning Poker
                </Button>
              )}
              {queuedHere > 0 && (
                <Link href="/planning-poker" className={LINK}>
                  Open Planning Poker ({queuedHere} queued)
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              {unsizedBatch >= UNSIZED_BATCH_MIN && (
                <Link href="/relative-sizing?stories=unsized" className={LINK}>
                  Size {unsizedBatch} unsized stories together in Relative Sizing
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              {readyOwn > 0 && (
                <Link href="/sprint-planning" className={LINK}>
                  Plan the sprint with the ready stories
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </SectionCard>

        <div className="@container">
          {/* The criteria stand beside the session only: the cards after it take the
              whole width, or a third of the page stays empty next to them. */}
          <div className="grid grid-cols-1 items-start gap-6 @[52rem]:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 space-y-6 @[52rem]:contents @[52rem]:space-y-0 @[52rem]:[&>*:not(:first-child)]:col-span-2 @[52rem]:[&>*]:min-w-0">
              {session.total === 0 ? (
                hydrated ? (
                  <EmptyState
                    picture={AMR_STORY_CHECK}
                    icon={ListChecks}
                    action={<LoadExampleButton onLoad={loadExample} />}
                  >
                    The session lists the backlog stories that aren&rsquo;t ready. Add stories in
                    Sprint Planning or send them to the backlog from another tool, or load an
                    example to see one.
                  </EmptyState>
                ) : (
                  // Holds the column until the saved backlog loads, so the lg
                  // grid's left side isn't blank and the swap shifts little.
                  <WorkspaceLoading>Loading the backlog…</WorkspaceLoading>
                )
              ) : (
                <SectionCard
                  title="Refinement session"
                  icon={ListChecks}
                  titleSuffix={`(${session.toRefine.length} to refine)`}
                  contentClassName="space-y-4"
                  actions={
                    hydrated && !multi.open && !starting ? (
                      <Button
                        ref={startButtonRef}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => setStarting(true)}
                      >
                        <Users aria-hidden="true" />
                        Refine with several teams
                      </Button>
                    ) : undefined
                  }
                >
                  {starting && (
                    <StartSessionForm
                      onStart={startSession}
                      onCancel={() => {
                        backToStart.current = true;
                        setStarting(false);
                      }}
                    />
                  )}
                  {session.unsized > 0 && (
                    <div role="group" aria-label="Which stories" className="flex flex-wrap gap-2">
                      {filters.map(([value, text]) => (
                        <Button
                          key={value}
                          type="button"
                          size="sm"
                          variant={show === value ? "toolkit" : "outline"}
                          aria-pressed={show === value}
                          onClick={() => {
                            setFilter(value);
                            restart();
                          }}
                        >
                          {text}
                        </Button>
                      ))}
                    </div>
                  )}

                  {focused ? (
                    <StoryCheckPanel
                      key={focused.id}
                      story={focused}
                      criteria={criteria}
                      position={index >= 0 ? { index, count: walk.length } : null}
                      sprintName={focused.sprintId ? sprintNames.get(focused.sprintId) : undefined}
                      queued={queued.has(focused.id)}
                      example={isExampleId(focused.id)}
                      autoFocus={focusTarget === focused.id}
                      onAutoFocused={() => setFocusTarget(null)}
                      onSaveChecks={(checked) => saveChecks(focused, checked)}
                      onMarkReady={(checked) => markReady(focused, checked)}
                      onQueue={() => queue(focused)}
                      onPrevious={() => index > 0 && go(walk[index - 1].id)}
                      onNext={() => index < walk.length - 1 && go(walk[index + 1].id)}
                      onSaveDetails={(details) => saveDetails(focused, details)}
                      onSaveGwt={(gwt, write) => saveGwt(focused, gwt, write)}
                      removal={storyRemoval(focused, sprints)}
                      keptNote={keptNote(focused)}
                      onDelete={() => deleteStory(focused)}
                      onRemoveFromSprint={() => removeFromSprint(focused)}
                      storyCheck={{
                        open: storyCheckOpen,
                        onOpenChange: setStoryCheckOpen,
                        yes: investYes[focused.id] ?? NO_ANSWERS,
                        onChange: (yes) => setInvestYes((all) => ({ ...all, [focused.id]: yes })),
                      }}
                      similar={similarSource}
                      teamRow={
                        teamSession ? (
                          <StoryTeamRow
                            session={teamSession}
                            storyId={focused.id}
                            storyTitle={focused.title}
                            onChange={(change) => multi.setPick(focused.id, change)}
                          />
                        ) : undefined
                      }
                    />
                  ) : (
                    <AmrBeside picture={AMR_READY_TO_GO}>
                      <p className="text-sm text-sub">
                        Every backlog story is ready. Re-check one below, or plan the sprint with
                        them.
                      </p>
                    </AmrBeside>
                  )}

                  {walk.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-sm font-medium text-text">
                        {show === "unsized"
                          ? "Stories that need points"
                          : show === "backlog-unsized"
                            ? "Backlog stories that need points"
                            : "Stories to refine"}
                      </h3>
                      <StoryQueue
                        stories={walk}
                        criteria={criteria}
                        focusId={focused?.id ?? null}
                        queued={queued}
                        sprintNames={sprintNames}
                        teams={multi.teamOf}
                        onSelect={go}
                      />
                    </div>
                  )}
                </SectionCard>
              )}

              {shownSessions.map((s) => (
                <MultiTeamSummaryCard
                  key={s.id}
                  session={s}
                  example={isExampleId(s.id)}
                  stories={isExampleId(s.id) ? sessionStories.example : sessionStories.own}
                  focus={focusedSummary === s.id}
                  onFocused={sessionFocused}
                  onAccept={multi.acceptSuggestions}
                  getLinks={multi.getLinks}
                  onLinksChange={multi.setLinks}
                  canLink={multi.canLink}
                  onEnd={endSession}
                  onOpenStory={openStory}
                />
              ))}

              {session.ready.length > 0 && (
                <SectionCard
                  title="Ready"
                  icon={CheckCircle2}
                  iconClassName="text-accent-green"
                  titleSuffix={`(${session.ready.length})`}
                >
                  <ReadyList
                    stories={session.ready}
                    criteria={criteria}
                    teams={multi.teamOf}
                    onRecheck={go}
                  />
                </SectionCard>
              )}

              {multi.closed.length > 0 && (
                <EarlierSessions
                  sessions={multi.closed}
                  stories={stories}
                  focusId={focusedEarlier}
                  onFocused={sessionFocused}
                  onRemove={removeSession}
                />
              )}
            </div>

            <div className="min-w-0 space-y-6 @[52rem]:col-start-2 @[52rem]:row-start-1">
              <SectionCard title="Definition of Ready" icon={ListChecks}>
                <CriteriaList
                  criteria={criteria}
                  onAdd={addCriterion}
                  onEdit={editCriterion}
                  onRemove={removeCriterion}
                />
              </SectionCard>
              <SectionCard
                title="Earlier checks"
                icon={History}
                titleSuffix={history.length > 0 ? `(${history.length})` : undefined}
              >
                <EarlierChecks
                  history={history}
                  criteria={criteria}
                  onAdd={addCheck}
                  onEdit={editCheck}
                  onRemove={removeCheck}
                  onClear={clearChecks}
                  onAddToBacklog={addToBacklog}
                  backlogStoryOf={backlogStoryOf}
                  backlogStoryNamed={backlogStoryNamed}
                  onOpenStory={openStory}
                />
              </SectionCard>
            </div>
          </div>
        </div>

        <PassRateAdvanced records={records} />
      </div>
    </ToolPageWrapper>
  );
}

const LINK = cn(
  "inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-accent",
  "underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
);
