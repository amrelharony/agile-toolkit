"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useShallow } from "zustand/react/shallow";
import { BookOpen, CalendarDays, ClipboardList, Clock, Heart, Target, X } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { ActionRow } from "@/components/shared/action-row";
import { AiPromptGenerator } from "@/components/shared/ai-prompt-generator";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ExportButton } from "@/components/shared/export-button";
import { OnSearchParams, dropSearchParam } from "@/components/shared/on-search-params";
import { part } from "@/components/shared/page-part";
import {
  ExampleNotice,
  LoadExampleButton,
  hasExampleItems,
  isExampleId,
} from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { durationText } from "@/app/(tools)/ceremony-timer/agenda";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { generateLiberatingStructuresPrompts } from "@/lib/ai-prompts/liberating-structures";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import {
  LS_CATALOG,
  LS_FAMILIES,
  LS_FAMILY_LABEL,
  LS_PURPOSE_LABEL,
  lsPeopleLabel,
  lsStructure,
  type LsFamily,
  type LsPurpose,
  type LsStructure,
} from "@/lib/liberating-structures/catalog";
import { LS_DOC_ID } from "@/lib/liberating-structures/doc";
import { onRunStarted } from "@/lib/liberating-structures/run-events";
import { readRunHeads, type WorkshopRunHead } from "@/lib/liberating-structures/run-head";
import { AMR_FAVOURITES } from "@/lib/mascot/pictures/favourites";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import type { CeremonyKind } from "@/lib/sprints/cadence";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LsFavorite, Workspace, WorkshopRun } from "@/lib/stores/workspace-types";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { currentStep } from "@/lib/timer/step-timer";
import { cn } from "@/lib/utils";
import { todayLocalISO } from "@/lib/utils/formatters";
import { removeWithUndo, undoable } from "@/lib/utils/undoable";
import { ChipFilter } from "./components/filter-chips";
import { PeopleFilter } from "./components/people-filter";
import { StepTimerPanel } from "./components/step-timer-panel";
import { StructureCard } from "./components/structure-card";
import { EXAMPLE_CEREMONY } from "./example-ids";
import { catalogFavorites, withFavorite } from "./favorites";
import {
  CEREMONY_CHIP,
  LS_FILTER_CEREMONIES,
  LS_FILTER_PURPOSES,
  TIMING_BUCKETS,
  TIMING_LABEL,
  filterStructures,
  readDeepLink,
  relaxLsFilter,
  validatePeople,
  type LsFilters,
  type RelaxableLsFilter,
  type TimingBucket,
} from "./filters";
import { toMarkdown } from "./markdown";
import {
  LS_HREF,
  advanceStepTimer,
  runIsLive,
  startStepTimer,
  stopStepTimer,
  useLsSession,
} from "./session";
import { LS_FILTER_NAME, lsVerdict } from "./verdict";
import type { RunReport } from "./run-panel";
import { roomHolds, type RunRoomState } from "./run-handle";
import { RunsList } from "./runs-list";
import { cantLoad } from "@/lib/utils/cant-load";

/** A workshop run open on the page: loaded with the capture formats when a run opens. */
const RunPanel = dynamic(
  part(() => import("./run-panel").then((m) => m.RunPanel)),
  {
    ssr: false,
    loading: () => <p className="text-sm text-sub">Loading the run…</p>,
  }
);

const NO_FAVORITES: LsFavorite[] = [];
const NO_RUNS: WorkshopRun[] = [];

/** Said when Amr starts a run while a live room is up: the room keeps the screen. */
export const AMR_RUN_WAITS = "Amr started a run. Open it from Runs when the room is closed.";

/** A run's words for a sentence: one line, cut to 60 with "…". */
const short = (text: string) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 59).trimEnd()}…` : t;
};

interface RoomQuestion {
  title: string;
  description: string;
  /** The room has ended: the confirm leaves its unsaved results behind. */
  leave: boolean;
}

/** What the dialog asks before taking `room` away, for the change `doing` names. */
function roomQuestion(room: RunRoomState, doing: string): RoomQuestion {
  if (room.live === false) {
    return {
      title: "Leave without saving?",
      description: "The room has ended, and what it sent isn't saved yet. It can't be recovered.",
      leave: true,
    };
  }
  if (room.live === null) {
    // A room that can't tell whether it has ended in between.
    return {
      title: "Close the room?",
      description: `If the room is still live, ${doing.charAt(0).toLowerCase()}${doing.slice(1)} ends it for everyone in it.${
        room.unsaved ? " Its results aren't saved yet, so they would be lost." : ""
      }`,
      leave: false,
    };
  }
  return {
    title: "End the live room?",
    description: `${doing} ends the room for everyone in it${
      room.unsaved ? ", and what it sent isn't saved yet, so it would be lost." : "."
    }`,
    leave: false,
  };
}

/** What a change that would end the live room is called, on the dialog's button. */
const ROOM_SWITCH: Record<string, { doing: string; confirm: string }> = {
  open: { doing: "Opening another run", confirm: "End it and open" },
  start: { doing: "Starting a run", confirm: "End it and start" },
  delete: { doing: "Deleting the run", confirm: "End it and delete" },
  clear: { doing: "Clearing the example", confirm: "End it and clear" },
  done: { doing: "Marking the run done", confirm: "End it and mark done" },
  "close-room": { doing: "Closing the room", confirm: "End it and close" },
  "close-run": { doing: "Closing the run", confirm: "End it and close" },
};

/**
 * The saved favourites (a synced workspace singleton, so the agent's
 * toggles show up here) and a writer that starts from the live document:
 * an Undo or an agent write in between is never overwritten by a stale copy.
 */
function useFavorites(): [
  LsFavorite[],
  (fn: (list: readonly LsFavorite[]) => LsFavorite[]) => void,
] {
  const favorites = useWorkspaceStore(
    (s) => (s.liberatingStructures ?? []).find((d) => d.id === LS_DOC_ID)?.favorites ?? NO_FAVORITES
  );
  const update = (fn: (list: readonly LsFavorite[]) => LsFavorite[]) => {
    const { liberatingStructures, upsertLiberatingStructures } = useWorkspaceStore.getState();
    const cur = (liberatingStructures ?? []).find((d) => d.id === LS_DOC_ID);
    const list = Array.isArray(cur?.favorites) ? cur.favorites : NO_FAVORITES;
    upsertLiberatingStructures({ ...cur, id: LS_DOC_ID, favorites: fn(list) });
  };
  return [Array.isArray(favorites) ? favorites : NO_FAVORITES, update];
}

export function LiberatingStructuresClient() {
  const [favorites, updateFavorites] = useFavorites();
  const { log } = useHistoryLogger("liberating-structures");
  const announce = useAnnounce();
  // The step timer's controls replace each other (Start → the panel at the
  // top → Close → the card again) and the favourites strip opens a card far
  // below it: focus follows to the control now on screen.
  const { refFor, returnTo } = useReturnFocus();

  // ── Filters ───────────────────────────────────────────────
  const [peopleText, setPeopleText] = useState("");
  const [purpose, setPurpose] = useState<LsPurpose | null>(null);
  const [ceremony, setCeremony] = useState<CeremonyKind | null>(null);
  const [timing, setTiming] = useState<TimingBucket | null>(null);
  const [family, setFamily] = useState<LsFamily | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const roster = useTeamRoster();
  const hydrated = useWorkspaceHydrated();
  const teamSize = hydrated && roster.length >= 2 ? roster.length : null;
  const headcount = validatePeople(peopleText);
  const filters: LsFilters = { people: headcount.value, purpose, ceremony, timing, family };
  const matches = filterStructures(LS_CATALOG, filters);
  const relax = matches.length === 0 ? relaxLsFilter(LS_CATALOG, filters) : null;
  const verdict = lsVerdict({ matches, filters, relax });

  const clearFilters = () => {
    setPeopleText("");
    setPurpose(null);
    setCeremony(null);
    setTiming(null);
    setFamily(null);
  };

  // `?structure=ls-troika` opens that card, `?ceremony=retro` picks the ceremony.
  const scrollTo = useRef<string | null>(null);
  /** Bumped by every open, so reopening the card already open still scrolls to it. */
  const [openCount, setOpenCount] = useState(0);
  useEffect(() => {
    const link = readDeepLink(window.location.search);
    // A ceremony that would hide the linked structure is left off.
    const linked = lsStructure(link.structureId);
    if (link.ceremony && (!linked || linked.ceremonies.includes(link.ceremony))) {
      setCeremony(link.ceremony);
    }
    if (link.structureId) {
      scrollTo.current = link.structureId;
      setExpandedId(link.structureId);
    }
  }, []);
  useEffect(() => {
    const id = scrollTo.current;
    if (!id || expandedId !== id) return;
    scrollTo.current = null;
    document.getElementById(`ls-card-${id}`)?.scrollIntoView?.({ block: "start" });
  }, [expandedId, openCount]);

  /**
   * The question the open card shows (its goal filled in, or a picked
   * wording): stored only when Start a run keeps it in the new run.
   */
  const [shownQuestion, setShownQuestion] = useState<{
    structureId: string;
    text: string;
  } | null>(null);
  const onQuestionChange = useCallback((structureId: string, text: string | null) => {
    setShownQuestion((q) => {
      if (text === null) return q?.structureId === structureId ? null : q;
      return q?.structureId === structureId && q.text === text ? q : { structureId, text };
    });
  }, []);

  const handleExpand = (id: string) => {
    const next = expandedId === id ? null : id;
    setExpandedId(next);
    if (next !== null) log(LIBERATING_STRUCTURES_ACTIONS.STRUCTURE_VIEWED, { structureId: id });
  };

  const logFilter = (detail: Record<string, string>) =>
    log(LIBERATING_STRUCTURES_ACTIONS.FILTER_CHANGED, detail);

  /** The People value last logged: "any" or a headcount. */
  const loggedPeople = useRef("any");
  /** Log a settled People value once: valid, and not the one logged last. */
  const commitPeople = (text: string) => {
    const h = validatePeople(text);
    if (h.error) return;
    const value = h.value === null ? "any" : String(h.value);
    if (value === loggedPeople.current) return;
    loggedPeople.current = value;
    logFilter({ people: value });
  };

  /**
   * Nothing matches: drop only the filter the verdict names, keep the rest.
   * The button goes with the empty state, so focus moves to the first card.
   */
  const removeFilter = (key: RelaxableLsFilter) => {
    const first = filterStructures(LS_CATALOG, { ...filters, [key]: null })[0];
    if (first) returnTo(`title:${first.id}`);
    if (key === "people") {
      setPeopleText("");
      commitPeople("");
      return;
    }
    if (key === "purpose") setPurpose(null);
    if (key === "ceremony") setCeremony(null);
    if (key === "timing") setTiming(null);
    if (key === "family") setFamily(null);
    logFilter({ [key]: "all" });
  };

  // ── Favourites ────────────────────────────────────────────
  const shownFavorites = useMemo(() => catalogFavorites(favorites), [favorites]);
  const favSet = useMemo(
    () => new Set(shownFavorites.map((f) => f.structure.id)),
    [shownFavorites]
  );

  const removeFavorite = (s: LsStructure) => {
    removeWithUndo<LsFavorite>({
      label: `Removed ${s.name} from favorites`,
      update: updateFavorites,
      match: (f) => f?.structureId === s.id,
    });
    log(LIBERATING_STRUCTURES_ACTIONS.STRUCTURE_FAVORITED, {
      structureId: s.id,
      action: "removed",
    });
  };

  /** From its chip, which goes with it: focus to the next one's button, or the strip's heading. */
  const removeFavoriteChip = (s: LsStructure) => {
    const at = shownFavorites.findIndex((f) => f.structure.id === s.id);
    const next = shownFavorites[at + 1] ?? shownFavorites[at - 1];
    removeFavorite(s);
    returnTo(next ? `fav-remove:${next.structure.id}` : "favorites-heading");
  };

  const toggleFavorite = (s: LsStructure) => {
    if (favSet.has(s.id)) {
      removeFavorite(s);
      return;
    }
    updateFavorites((list) =>
      withFavorite(list, {
        id: crypto.randomUUID(),
        structureId: s.id,
        ts: new Date().toISOString(),
      })
    );
    log(LIBERATING_STRUCTURES_ACTIONS.STRUCTURE_FAVORITED, { structureId: s.id, action: "added" });
  };

  /** Open a favourite's card, clearing filters that would hide it, and move focus to it. */
  const openFavorite = (s: LsStructure) => {
    const hidden = !matches.some((m) => m.id === s.id);
    if (hidden) clearFilters();
    scrollTo.current = s.id;
    setExpandedId(s.id);
    setOpenCount((n) => n + 1);
    returnTo(`title:${s.id}`);
    if (hidden) announce(`Cleared the filters to show ${s.name}.`);
    log(LIBERATING_STRUCTURES_ACTIONS.STRUCTURE_VIEWED, { structureId: s.id });
  };

  // ── Workshop runs ─────────────────────────────────────────
  const storedRuns = useWorkspaceStore((s) => s.workshopRuns) ?? NO_RUNS;
  const heads = useMemo(() => readRunHeads(storedRuns), [storedRuns]);
  const [openRunId, setOpenRunId] = useState<string | null>(null);
  const openRunIdRef = useRef(openRunId);
  openRunIdRef.current = openRunId;
  /** Runs were listed this visit: the list stays (empty) after its last one goes. */
  const [hadRuns, setHadRuns] = useState(false);
  if (heads.length > 0 && !hadRuns) setHadRuns(true);
  /** The open run's live room (or one ended with something unsaved). */
  const [room, setRoom] = useState<RunRoomState | null>(null);
  const roomRef = useRef(room);
  roomRef.current = room;
  /** A change that would end the room, waiting on the host's answer. */
  const [pending, setPending] = useState<{
    go: () => void;
    what: string;
    /** The question as asked, shown if the room goes while the dialog is open. */
    asked: RoomQuestion;
  } | null>(null);
  const [report, setReport] = useState<RunReport | null>(null);
  const [amrNote, setAmrNote] = useState<string | null>(null);
  const runHeadingRef = useRef<HTMLSpanElement>(null);
  const focusRun = useRef(false);

  /**
   * Run `go`, or, while the open run has a room that may be live or holds
   * something unsaved, ask first: it ends for every phone, or loses what
   * the room sent.
   */
  const guard = useCallback((go: () => void, what: string, when = true) => {
    const r = roomRef.current;
    if (when && roomHolds(r)) {
      setPending({ go, what, asked: roomQuestion(r, ROOM_SWITCH[what]?.doing ?? "This") });
    } else go();
  }, []);

  const showRun = useCallback((id: string) => {
    setOpenRunId(id);
    setAmrNote(null);
    focusRun.current = true;
  }, []);
  // The run's heading arrives with its panel: focus it (and bring it into view) once it's there.
  useEffect(() => {
    if (!focusRun.current || !runHeadingRef.current) return;
    focusRun.current = false;
    runHeadingRef.current.focus();
    runHeadingRef.current.scrollIntoView?.({ block: "start" });
  });

  const openFromList = (id: string) => {
    if (id === openRunId) {
      focusRun.current = true;
      setOpenCount((n) => n + 1);
      return;
    }
    guard(() => showRun(id), "open");
  };

  // `?run=<id>` opens that run (a next step or a sent item's back-link).
  const openFromUrl = useCallback(
    (params: URLSearchParams) => {
      const id = params.get("run");
      if (!id) return;
      dropSearchParam("run");
      guard(() => showRun(id), "open", id !== openRunIdRef.current);
    },
    [guard, showRun]
  );

  // A run Amr starts opens here, unless a room is up: then it waits in Runs.
  useEffect(
    () =>
      onRunStarted((id) => {
        if (roomHolds(roomRef.current)) setAmrNote(AMR_RUN_WAITS);
        else showRun(id);
      }),
    [showRun]
  );

  const startRun = (s: LsStructure) =>
    guard(() => {
      const invite = shownQuestion?.structureId === s.id ? shownQuestion.text : "";
      void import("@/lib/liberating-structures/runs").then(({ blankRun }) => {
        const run = blankRun(
          s.id,
          { title: s.name, invite, date: todayLocalISO() },
          new Date().toISOString()
        );
        if (!run) return;
        useWorkspaceStore.getState().upsertWorkshopRun(run);
        log(LIBERATING_STRUCTURES_ACTIONS.RUN_STARTED, { structureId: s.id });
        announce(`Started a ${s.name} run.`);
        showRun(run.id);
      }, cantLoad("the run sheet"));
    }, "start");

  const closeRun = () =>
    guard(() => {
      const id = openRunIdRef.current;
      setOpenRunId(null);
      if (id) returnTo(`run-open:${id}`);
    }, "close-run");

  const deleteRun = (head: WorkshopRunHead) => {
    const go = () => {
      const saved = (useWorkspaceStore.getState().workshopRuns ?? []).find((r) => r.id === head.id);
      if (!saved) return;
      const at = heads.findIndex((h) => h.id === head.id);
      const neighbour = heads[at + 1] ?? heads[at - 1];
      undoable({
        label: `Deleted “${short(head.title)}”`,
        id: `ls-run-remove-${head.id}`,
        apply: () => useWorkspaceStore.getState().removeWorkshopRun(head.id),
        revert: () => {
          const { workshopRuns, upsertWorkshopRun } = useWorkspaceStore.getState();
          if (!(workshopRuns ?? []).some((r) => r.id === head.id)) upsertWorkshopRun(saved);
        },
      });
      if (!isExampleId(head.id)) {
        log(LIBERATING_STRUCTURES_ACTIONS.RUN_REMOVED, { structureId: head.structureId });
      }
      if (openRunIdRef.current === head.id) setOpenRunId(null);
      // The next run's Open, or the list's heading once it is empty.
      returnTo(neighbour ? `run-open:${neighbour.id}` : "runs-heading");
    };
    guard(go, "delete", openRunIdRef.current === head.id);
  };

  // ── Example ───────────────────────────────────────────────
  // The example loads on click, so no visit downloads it otherwise.
  const loadExample = () =>
    void import("./example").then(({ buildExample, buildRunsExample }) => {
      const ex = buildExample(new Date());
      updateFavorites((list) => ex.favorites.reduce(withFavorite, [...list]));
      const { workshopRuns, upsertWorkshopRun } = useWorkspaceStore.getState();
      for (const run of buildRunsExample(new Date())) {
        if (!(workshopRuns ?? []).some((r) => r.id === run.id)) upsertWorkshopRun(run);
      }
      setCeremony(ex.ceremony);
    }, cantLoad("the example"));
  const clearExample = () => {
    const go = () => {
      let favs: LsFavorite[] = [];
      let runs: WorkshopRun[] = [];
      const ceremonyBefore = ceremony;
      undoable({
        label: "Cleared the example",
        id: "ls-clear-example",
        apply: () => {
          updateFavorites((list) => {
            favs = list.filter((f) => isExampleId(f?.id));
            return list.filter((f) => !isExampleId(f?.id));
          });
          const { workshopRuns, removeWorkshopRun } = useWorkspaceStore.getState();
          runs = (workshopRuns ?? []).filter((r) => isExampleId(r.id));
          for (const r of runs) removeWorkshopRun(r.id);
          if (ceremonyBefore === EXAMPLE_CEREMONY) setCeremony(null);
          if (isExampleId(openRunIdRef.current)) setOpenRunId(null);
        },
        revert: () => {
          updateFavorites((list) =>
            favs.reduce(withFavorite, [...list.filter((f) => !favs.some((x) => x.id === f?.id))])
          );
          const { workshopRuns, upsertWorkshopRun } = useWorkspaceStore.getState();
          for (const r of runs) {
            if (!(workshopRuns ?? []).some((x) => x.id === r.id)) upsertWorkshopRun(r);
          }
          // One picked since the clear stays.
          if (ceremonyBefore === EXAMPLE_CEREMONY) setCeremony((c) => c ?? EXAMPLE_CEREMONY);
        },
      });
    };
    guard(go, "clear", isExampleId(openRunIdRef.current));
  };

  // ── Step timer ────────────────────────────────────────────
  const run = useLsSession((s) => s.run);
  const runStructureId = useLsSession((s) => s.structureId);
  const dock = useDockTimer((s) => s.timer);
  const ownTimer = dock?.href === LS_HREF ? dock : null;
  const otherTimer = dock && dock.href !== LS_HREF ? dock : null;
  const live = runIsLive(run, dock);
  const liveRun = live ? run : null;
  const runStructure = liveRun ? (lsStructure(runStructureId) ?? null) : null;

  // The run is read back once this tab's session has loaded; until then a
  // docked clock of ours isn't an orphan yet.
  const [sessionReady, setSessionReady] = useState(false);
  useEffect(() => {
    const persist = useLsSession.persist;
    void Promise.resolve(persist.hasHydrated() ? undefined : persist.rehydrate()).finally(() =>
      setSessionReady(true)
    );
  }, []);

  // A run whose dock was stopped from the pill on another page is over.
  useEffect(() => {
    if (run && !live) useLsSession.setState({ structureId: null, run: null });
  }, [run, live]);

  // Starting from a card far down the grid: bring the timer into view.
  const panelRef = useRef<HTMLDivElement>(null);
  const [scrollToPanel, setScrollToPanel] = useState(false);
  useEffect(() => {
    if (!scrollToPanel) return;
    setScrollToPanel(false);
    panelRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [scrollToPanel]);

  const startTimer = (s: LsStructure) => {
    const claim = startStepTimer(s);
    if (!claim) return;
    if (!claim.ok) {
      announce(`The ${claim.holder.label} timer is running. Stop it before starting this one.`);
      return;
    }
    const step = currentStep(claim.run);
    announce(
      `${s.name} step timer started. Step 1 of ${claim.run.steps.length}: ${step?.label}, ${durationText(step?.seconds ?? 0)}.`
    );
    log(LIBERATING_STRUCTURES_ACTIONS.STEP_TIMER_STARTED, { structureId: s.id });
    setScrollToPanel(true);
    returnTo("timer:controls");
  };

  const nextStepNow = () => {
    const claim = advanceStepTimer();
    if (!claim) return;
    if (!claim.ok) {
      announce(`The ${claim.holder.label} timer took the clock. Stop it to carry on.`);
      return;
    }
    const r = claim.run;
    const step = currentStep(r);
    if (r.finished || !step) {
      announce(`${r.title}: all steps done.`);
      // Finish gives way to Close.
      returnTo("timer:close");
    } else {
      announce(
        `Step ${r.index + 1} of ${r.steps.length}: ${step.label}, ${durationText(step.seconds)}.`
      );
    }
    log(LIBERATING_STRUCTURES_ACTIONS.STEP_ADVANCED, {
      structureId: runStructureId ?? "",
      index: r.index,
      finished: r.finished,
    });
  };

  const stopTimer = () => {
    const title = run?.title;
    const id = runStructureId;
    stopStepTimer();
    if (title && !run?.finished) announce(`${title} step timer stopped.`);
    // Stop and Close take the panel away: back to the structure's card,
    // on its Start button when the card is open.
    if (id) returnTo(expandedId === id ? `start:${id}` : `title:${id}`);
  };

  const pauseTimer = () => {
    useDockTimer.getState().pause();
    if (run) announce(`${run.title} step timer paused.`);
  };
  const resumeTimer = () => {
    useDockTimer.getState().resume();
    if (run) announce(`${run.title} step timer resumed.`);
  };

  // ── AI prompt and export ──────────────────────────────────
  const workspace = useWorkspaceStore(
    useShallow(
      (s): Workspace => ({
        teamMembers: s.teamMembers,
        sprints: s.sprints,
        stories: s.stories,
        impediments: s.impediments,
        risks: s.risks,
        okrs: s.okrs,
        decisions: s.decisions,
        techDebt: s.techDebt,
        maturityLevel: s.maturityLevel,
        teamName: s.teamName,
      })
    )
  );
  const promptConfig = useMemo(
    () => ({
      toolName: "Liberating Structures & Workshops",
      prompts: generateLiberatingStructuresPrompts(
        {
          catalog: LS_CATALOG.map((s) => ({
            id: s.id,
            name: s.name,
            purpose: s.purpose,
            timing: s.timing,
            groupSize: lsPeopleLabel(s),
            description: s.description,
          })),
          favoriteIds: shownFavorites.map((f) => f.structure.id),
          run: report?.prompt ?? null,
        },
        workspace
      ),
    }),
    [shownFavorites, workspace, report]
  );

  const selected = lsStructure(expandedId) ?? runStructure ?? null;
  const favoriteStructures = shownFavorites.map((f) => f.structure);
  // The export writes the question the open card shows, as Copy the question does.
  const selectedQuestion =
    selected && shownQuestion?.structureId === selected.id ? shownQuestion.text : null;

  // While a run is open, Export writes the run; otherwise the timed plan and the favourites.
  const runReport = report && report.runId === openRunId ? report : null;
  const pendingRoom = pending ? ROOM_SWITCH[pending.what] : null;
  const question = pending
    ? room
      ? roomQuestion(room, pendingRoom?.doing ?? "This")
      : pending.asked
    : null;

  return (
    <ToolPageWrapper
      toolId="liberating-structures"
      title="Liberating Structures & Workshops"
      description="Liberating Structures and four other workshop formats. Filter by people, purpose, Scrum event, timing and source, open a card for the question to ask and its steps, and run them on the step timer, then capture what the room says."
      category="Workshops & Facilitation"
      nextStep={{ preview: hasExampleItems(favorites.filter(Boolean)) || hasExampleItems(heads) }}
    >
      <OnSearchParams onChange={openFromUrl} />
      <ActionRow>
        <AiPromptGenerator config={promptConfig} />
        <ExportButton
          filename={runReport ? "workshop-run" : "liberating-structures"}
          markdown={
            runReport?.markdown ??
            toMarkdown({
              selected,
              favorites: favoriteStructures,
              filters,
              question: selectedQuestion,
            })
          }
          // The CSV and JSON hold the favourites: offered only when no run is open,
          // so nothing named for the run holds something else.
          csvData={
            runReport
              ? undefined
              : {
                  headers: [
                    "Name",
                    "Purpose",
                    "Timing",
                    "People",
                    "Steps",
                    "Source",
                    "Description",
                  ],
                  rows: favoriteStructures.map((s) => [
                    s.name,
                    s.purpose,
                    s.timing,
                    lsPeopleLabel(s),
                    s.steps
                      ? s.steps.map((st) => `${st.label} (${st.minutes} min)`).join("; ")
                      : "",
                    s.source,
                    s.description,
                  ]),
                }
          }
          jsonData={runReport ? undefined : { favorites: favoriteStructures }}
        />
      </ActionRow>

      {(hasExampleItems(favorites.filter(Boolean)) || hasExampleItems(heads)) && (
        <ExampleNotice onClear={clearExample} />
      )}

      {amrNote && (
        <p role="status" className="mb-4 text-sm text-sub">
          {amrNote}
        </p>
      )}

      {openRunId && (
        <div className="mb-6 scroll-mt-10">
          <RunPanel
            key={openRunId}
            runId={openRunId}
            headingRef={runHeadingRef}
            onClose={closeRun}
            onRoomChange={setRoom}
            onReport={setReport}
            askFirst={guard}
          />
        </div>
      )}

      {liveRun ? (
        <div className="mb-6 scroll-mt-10" ref={panelRef}>
          <StepTimerPanel
            run={liveRun}
            timer={ownTimer}
            refFor={refFor}
            onPause={pauseTimer}
            onResume={resumeTimer}
            onNext={nextStepNow}
            onStop={stopTimer}
          />
        </div>
      ) : (
        ownTimer &&
        sessionReady && (
          // The dock is this page's, but no run is behind it (cleared
          // session storage): it can still be stopped.
          <Card className="mb-6 bg-surface border-border">
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <p className="min-w-0 flex-1 text-sm text-text">
                A {ownTimer.label} timer from an earlier visit is still running.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={stopTimer}>
                Stop it
              </Button>
            </CardContent>
          </Card>
        )
      )}

      {/* Filters */}
      <Card className="bg-surface border-border mb-4">
        <CardContent className="p-4 space-y-4">
          <PeopleFilter
            text={peopleText}
            error={headcount.error}
            teamSize={teamSize}
            onChange={setPeopleText}
            onCommit={commitPeople}
          />
          <ChipFilter
            id="ls-filter-purpose"
            icon={<Target className="w-3.5 h-3.5" aria-hidden="true" />}
            label="Purpose"
            choices={LS_FILTER_PURPOSES}
            labelOf={(p) => LS_PURPOSE_LABEL[p]}
            value={purpose}
            onChange={(p) => {
              setPurpose(p);
              logFilter({ purpose: p ?? "all" });
            }}
          />
          <ChipFilter
            id="ls-filter-ceremony"
            icon={<CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />}
            label="Ceremony"
            choices={LS_FILTER_CEREMONIES}
            labelOf={(c) => CEREMONY_CHIP[c]}
            value={ceremony}
            onChange={(c) => {
              setCeremony(c);
              logFilter({ ceremony: c ?? "all" });
            }}
          />
          <ChipFilter
            id="ls-filter-timing"
            icon={<Clock className="w-3.5 h-3.5" aria-hidden="true" />}
            label="Timing"
            choices={TIMING_BUCKETS}
            labelOf={(t) => TIMING_LABEL[t]}
            value={timing}
            onChange={(t) => {
              setTiming(t);
              logFilter({ timing: t ?? "all" });
            }}
          />
          <ChipFilter
            id="ls-filter-family"
            icon={<BookOpen className="w-3.5 h-3.5" aria-hidden="true" />}
            label="From"
            choices={LS_FAMILIES}
            labelOf={(f) => LS_FAMILY_LABEL[f]}
            value={family}
            onChange={(f) => {
              setFamily(f);
              logFilter({ family: f ?? "all" });
            }}
          />
        </CardContent>
      </Card>

      {/* With nothing to show, the verdict goes in the cards' place, by the buttons it names. */}
      {matches.length > 0 && <p className="mb-6 text-sm font-medium text-text">{verdict}</p>}

      {/* Favorites */}
      <section className="mb-6" aria-labelledby="ls-favorites-heading">
        <div className="flex items-center gap-2 mb-2">
          {/* The Heart the cards' Save button uses, so one feature has one icon. */}
          <Heart className="w-4 h-4 text-accent" aria-hidden="true" />
          <h2
            id="ls-favorites-heading"
            ref={refFor("favorites-heading") as (el: HTMLHeadingElement | null) => void}
            tabIndex={-1}
            className="rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Your favorites ({shownFavorites.length})
          </h2>
        </div>
        {shownFavorites.length === 0 ? (
          <EmptyState
            // With no match below as well, that one has him.
            picture={matches.length > 0 ? AMR_FAVOURITES : undefined}
            icon={Heart}
            padding="md"
            action={<LoadExampleButton onLoad={loadExample} label="Load an example retro plan" />}
          >
            No favorites yet. Open a card and Save the structures for your next session, or load an
            example: three structures that make a retro.
          </EmptyState>
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Favorite structures">
            {shownFavorites.map(({ structure: s }) => (
              <li
                key={s.id}
                className="inline-flex items-center rounded-full border border-accent/40 bg-accent/10 pl-3 text-xs text-accent print:pr-3"
              >
                <button
                  type="button"
                  onClick={() => openFavorite(s)}
                  className="min-touch-coarse py-1 font-medium rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {s.name}
                </button>
                <IconButton
                  ref={refFor(`fav-remove:${s.id}`) as (el: HTMLButtonElement | null) => void}
                  label={`Remove ${s.name} from favorites`}
                  icon={<X className="h-3.5 w-3.5" />}
                  className="text-accent hover:text-text"
                  onClick={() => removeFavoriteChip(s)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Workshop runs, once there is one */}
      {heads.length > 0 ? (
        <RunsList
          ref={refFor("runs-heading") as (el: HTMLHeadingElement | null) => void}
          heads={heads}
          openId={openRunId}
          onOpen={openFromList}
          onDelete={deleteRun}
          openRef={(id) => refFor(`run-open:${id}`) as (el: HTMLButtonElement | null) => void}
        />
      ) : (
        hadRuns && (
          <section className="mb-6" aria-labelledby="ls-runs-heading">
            <h2
              id="ls-runs-heading"
              ref={refFor("runs-heading") as (el: HTMLHeadingElement | null) => void}
              tabIndex={-1}
              className="mb-2 rounded-sm text-sm font-semibold text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Runs (0)
            </h2>
            <EmptyState picture={AMR_NOTHING_YET} icon={ClipboardList} padding="md">
              No runs left. Open a card that keeps results and press Start a run.
            </EmptyState>
          </section>
        )
      )}

      {/* Card grid */}
      {matches.length === 0 ? (
        <EmptyState
          picture={AMR_NO_MATCH_FILTER}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {relax && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => removeFilter(relax.filter)}
                >
                  Remove the {LS_FILTER_NAME[relax.filter]} filter
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          }
        >
          {verdict}
        </EmptyState>
      ) : (
        // By the room the cards have, not the window: with the site's menu open a tablet fits one.
        <div className="@container">
          <div
            className={cn(
              "grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3",
              // An open card is long: its neighbours keep their own height beside it.
              matches.some((s) => s.id === expandedId) && "items-start"
            )}
          >
            {matches.map((s) => (
              <StructureCard
                key={s.id}
                structure={s}
                refFor={refFor}
                isFavorite={favSet.has(s.id)}
                expanded={expandedId === s.id}
                onExpand={() => handleExpand(s.id)}
                onToggleFavorite={() => toggleFavorite(s)}
                isRunning={Boolean(liveRun && !liveRun.finished && runStructureId === s.id)}
                ownRunTitle={
                  liveRun && !liveRun.finished && runStructureId !== s.id ? liveRun.title : null
                }
                otherTimer={otherTimer}
                onStartTimer={() => startTimer(s)}
                people={headcount.value}
                onQuestionChange={onQuestionChange}
                onStartRun={() => startRun(s)}
              />
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={question?.title ?? "End the live room?"}
        description={question?.description}
        confirmLabel={question?.leave ? "Leave without saving" : (pendingRoom?.confirm ?? "End it")}
        cancelLabel="Keep the room"
        tone="danger"
        onConfirm={() => {
          const go = pending?.go;
          if (!go) return;
          const r = roomRef.current;
          // Gone, or already ended: nothing to end first.
          if (!r || r.live === false) {
            go();
            return;
          }
          // End the room first, so every phone hears "The host ended the
          // room" now; then go on (after 3 s whatever happens).
          let finished = false;
          const once = () => {
            if (finished) return;
            finished = true;
            go();
          };
          void r.end().then(once, once);
          window.setTimeout(once, 3000);
        }}
      />
    </ToolPageWrapper>
  );
}
