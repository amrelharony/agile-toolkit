"use client";

import { useId, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { ArrowRight, ListChecks, Plus, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InkArt } from "@/components/ink/ink-art";
import { formatPicture } from "@/components/retro/retro-formats/format-art";
import { AmrStill } from "@/components/shared/amr-still";
import { ExportButton } from "@/components/shared/export-button";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { part } from "@/components/shared/page-part";
import {
  ExampleNotice,
  LoadExampleButton,
  isExampleId,
} from "@/components/tool-frame/example-data";
import {
  useNextStepPreview,
  type NextStepPreviewProps,
} from "@/components/tool-frame/next-step-preview";
import { useToday } from "@/hooks/use-today";
import { getHandoffRoute } from "@/lib/handoffs/registry";
import type { HandoffLink } from "@/lib/handoffs/types";
import { carriedOverCard } from "@/app/(tools)/retro/archive";
import { restoreRemovedCards, votesFreedBy, withVotesSpent } from "@/app/(tools)/retro/helpers";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, Sprint } from "@/lib/stores/workspace-types";
import { useTeamRoster, useWorkspaceHydrated } from "@/lib/team/use-team-roster";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { RETRO_ACTIONS_ACTIONS } from "@/lib/history/event-actions";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import { AMR_CHECK_LAST_TIME } from "@/lib/mascot/pictures/check-last-time";
import { AMR_NO_MATCH_FILTER } from "@/lib/mascot/pictures/no-match-filter";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import {
  RETRO_CURRENT_ID,
  actionCard,
  collectRetroActions,
  actionDestinations,
  quickAddBoard,
  rateRetros,
  retroLabel,
  summarizeRetroActions,
  targetDoneOnIn,
  withActionDone,
  withActionPatch,
  withAddedAction,
  type NewRetroAction,
  type RetroAction,
  type RetroActionPatch,
} from "@/lib/retro/actions";
import { ActionTally } from "./action-marks";
import { ActionRow } from "./action-row";
import { buildExample, type RetroActionsExample } from "./example";
import {
  CHART_MIN_RETROS,
  FOLLOW_THROUGH_NOTE,
  followThroughPoints,
  followThroughText,
  ratedRetros,
  retroShortName,
  type SprintNameOf,
} from "./follow-through";
import { actionsToCsv } from "./csv";
import { actionsToMarkdown } from "./markdown";
import { EVERYONE, NO_OWNER, matchesOwner, ownerLabel, ownerOptions } from "./owners";
import { QuickAddForm } from "./quick-add";
import { retroActionsVerdict } from "./verdict";
import { isOverallRetro } from "@/lib/retro/overall-format";
import { archivedRetroCount, recurringThemes } from "@/lib/retro/recurring-themes";

export const TOOL_ID = "retro-actions";

// Recharts loads with the chart, not the page; the fixed-height box
// reserves the space while it does.
const FollowThroughChart = dynamic(
  part(() => import("./charts").then((m) => m.FollowThroughChart)),
  {
    ssr: false,
  }
);

// The recurring themes load with their panel, not the page: its Ask Amr
// brings the AI kit and the task's schemas, which the page needs no sooner.
const RecurringThemesPanel = dynamic(
  part(() => import("./recurring-themes-panel").then((m) => m.RecurringThemesPanel)),
  { ssr: false }
);

const NO_BOARDS: RetroBoard[] = [];
const NO_SPRINTS: Sprint[] = [];
const NOTHING_KEPT: ReadonlySet<string> = new Set();

type Filter = "open" | "overdue" | "done" | "all";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "overdue", label: "Overdue" },
  { id: "done", label: "Done" },
  { id: "all", label: "All" },
];

function matchesFilter(a: RetroAction, filter: Filter): boolean {
  if (filter === "open") return !a.done;
  if (filter === "overdue") return a.overdue;
  if (filter === "done") return a.done;
  return true;
}

/** A change to one board; null when it doesn't apply (the card is gone). */
type BoardUpdate = (board: RetroBoard) => RetroBoard | null;
/** Apply an update to a board by id; true when it applied. */
type BoardWriter = (boardId: string, update: BoardUpdate) => boolean;

/**
 * The board without one card; null when the card isn't on it. Cards grouped
 * under it stay on the board, ungrouped: deleting an action here never takes
 * other cards with it.
 */
const withoutCard =
  (cardId: string): BoardUpdate =>
  (board) =>
    board.cards.some((c) => c.id === cardId)
      ? {
          ...board,
          cards: board.cards
            .filter((c) => c.id !== cardId)
            .map((c) => (c.groupedWith === cardId ? { ...c, groupedWith: null } : c)),
        }
      : null;

/**
 * Logged when an action is deleted here. Not in RETRO_ACTIONS_ACTIONS
 * (lib/history/event-actions.ts) yet; named like the events that are.
 */
const ACTION_REMOVED = "action_removed";

/**
 * The column a quick-added action goes in: the board's first, as the
 * agent's tool.retro_actions.add files it. A legacy board without a format
 * has no columns to name.
 */
function quickAddColumn(board: RetroBoard): { key: string; label?: string } {
  const first = board.format?.columns?.[0];
  return first ? { key: first.key, label: first.label } : { key: "start" };
}

/** Writes to the workspace: the boards the cockpit, the Retro page and the agent read. */
const writeStore: BoardWriter = (boardId, update) => {
  const { retroBoards, upsertRetroBoard } = useWorkspaceStore.getState();
  const board = (retroBoards ?? []).find((b) => b.id === boardId);
  const next = board ? update(board) : null;
  if (next) upsertRetroBoard(next);
  return next !== null;
};

/**
 * The doneAt for a done day picked by hand: noon on that day, local, so it
 * reads as the same day for teammates a few time zones away.
 */
const doneAtOn = (day: string): string => new Date(`${day}T12:00:00`).toISOString();

/**
 * Retro Actions: every action item the team agreed, across the current
 * retro and the archives, with owner, due date and done — done also when
 * the impediment, Kanban card or story it was sent to is finished. Actions can be
 * added here without opening the board (and deleted, with Undo), open ones
 * carried onto the current retro or sent to another tool, and each past
 * retro shows how much of what it agreed got done once the next one starts.
 */
export function RetroActionsTracker({ onPreviewChange }: NextStepPreviewProps = {}) {
  const hydrated = useWorkspaceHydrated();
  const stored = useWorkspaceStore((s) => s.retroBoards) ?? NO_BOARDS;
  // Read so a resolved impediment, a finished Kanban card or a done story
  // re-renders the list.
  const impediments = useWorkspaceStore((s) => s.impediments);
  const kanbanBoards = useWorkspaceStore((s) => s.kanbanBoards);
  const stories = useWorkspaceStore((s) => s.stories);
  const sprints = useWorkspaceStore((s) => s.sprints) ?? NO_SPRINTS;
  const roster = useTeamRoster();
  const { log } = useHistoryLogger(TOOL_ID);
  const announce = useAnnounce();
  const today = useToday();
  const [filter, setFilter] = useState<Filter>("open");
  const [owner, setOwner] = useState(EVERYONE);
  // Rows changed since the filters were last set stay on screen, so ticking
  // Done under "Open" doesn't whisk the row (and its Undo) away.
  const [kept, setKept] = useState<ReadonlySet<string>>(NOTHING_KEPT);
  // The row to move focus to once it's on screen: a carried copy, whose
  // original row goes from under the Carry over button just pressed.
  const [focusId, setFocusId] = useState<string | null>(null);
  // The example lives here only: nothing in it reaches the workspace.
  const [example, setExample] = useState<RetroActionsExample | null>(null);
  const preview = example !== null;
  useNextStepPreview(preview, onPreviewChange);
  const boards = example?.boards ?? stored;
  const ownerId = useId();
  const filterId = useId();

  const keep = (id: string) => setKept((s) => new Set(s).add(id));
  const chooseFilter = (next: Filter) => {
    setFilter(next);
    setKept(NOTHING_KEPT);
  };
  const chooseOwner = (next: string) => {
    setOwner(next);
    setKept(NOTHING_KEPT);
  };

  const writeExample: BoardWriter = (boardId, update) => {
    setExample((ex) => {
      const board = ex?.boards.find((b) => b.id === boardId);
      const next = ex && board ? update(board) : null;
      return ex && next
        ? { ...ex, boards: ex.boards.map((b) => (b.id === boardId ? next : b)) }
        : ex;
    });
    return true;
  };
  // Fixed for the render an edit starts in, so its Undo goes back to the
  // same place even if the example is loaded or cleared in between. The
  // example's edits aren't the team's history, so they aren't logged.
  const write = preview ? writeExample : writeStore;
  const record: typeof log = preview ? () => undefined : log;

  const targetDone = useMemo(
    () =>
      (link: HandoffLink): boolean =>
        isExampleId(link.targetId)
          ? (example?.doneTargets.has(link.targetId) ?? false)
          : (getHandoffRoute(link.route).isDone?.(link.targetId) ?? false),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- targets live in these slices
    [example, impediments, kanbanBoards, stories]
  );
  const actions = useMemo(
    () => collectRetroActions(boards, { today, targetDone }),
    [boards, today, targetDone]
  );
  const targetDoneOn = useMemo(() => {
    const stored = targetDoneOnIn({ impediments, kanbanBoards, stories });
    return (link: HandoffLink) =>
      isExampleId(link.targetId) ? example?.doneTargetOn[link.targetId] : stored(link);
  }, [example, impediments, kanbanBoards, stories]);
  // Each retro's rate, as Sprint Metrics and the next step read it too.
  const finished = useMemo(() => ({ targetDone, targetDoneOn }), [targetDone, targetDoneOn]);
  const { settled, pending } = useMemo(() => rateRetros(boards, finished), [boards, finished]);
  const summary = useMemo(() => summarizeRetroActions(actions), [actions]);
  // The retro being followed up is where a quick-added action goes, and it
  // isn't rated yet: the verdict, chart and export read the others.
  const target = quickAddBoard(boards);
  const verdict = retroActionsVerdict(summary, settled);
  // Amr shows one thing: all done, else nothing matching, else what the chart needs.
  const allDone = actions.length > 0 && summary.open === 0;

  const sprintName: SprintNameOf = (id) =>
    id ? (example?.sprintNames[id] ?? sprints.find((s) => s.id === id)?.name) : undefined;
  const sprintOfBoard = new Map(boards.map((b) => [b.id, sprintName(b.sprintId)]));
  const chart = followThroughText(settled, sprintName);
  const points = followThroughPoints(settled, sprintName);
  const rated = ratedRetros(settled);
  const destinations = useMemo(
    () =>
      new Map(
        actions.map((a) => [
          a.id,
          actionDestinations(
            a.sentTo,
            preview ? {} : { impediments, kanbanBoards, stories },
            targetDone
          ),
        ])
      ),
    [actions, preview, impediments, kanbanBoards, stories, targetDone]
  );
  const remaining = actions.filter(
    (a) => a.done && destinations.get(a.id)?.some((d) => d.status === "open")
  );
  const goToDone = () => {
    chooseOwner(EVERYONE);
    chooseFilter("done");
    const first = remaining[0] ?? actions.find((a) => a.done);
    if (first) setFocusId(first.id);
  };
  const inProgress = actions.filter((a) => a.current).length;
  const pendingSprint = pending ? sprintName(pending.sprintId) : undefined;
  // As many as the list shows under it, a carried one included.
  const waiting = pending ? actions.filter((a) => a.boardId === pending.boardId).length : 0;
  // An overall retro's actions are several teams': they never count in this
  // team's rate, and its own newest retro is still the one waiting.
  const overallNow = boards.some(
    (b) => b.id === RETRO_CURRENT_ID && !b.archivedAt && isOverallRetro(b)
  );
  const currentNote =
    inProgress === 0
      ? null
      : overallNow
        ? `The current retro is an overall one: its ${inProgress === 1 ? "action stays" : `${inProgress} actions stay`} out of the team's rate.`
        : `The current retro (${inProgress === 1 ? "1 action" : `${inProgress} actions`}) isn't rated until the next retro starts.`;
  const pendingNote =
    pending && waiting > 0
      ? `The latest retro, ${pendingSprint ? `for ${pendingSprint}` : pending.retroLabel} (${waiting === 1 ? "1 action" : `${waiting} actions`}), isn't rated until the ${overallNow ? "team's " : ""}next retro starts.`
      : null;
  const notRated = [currentNote, overallNow || !currentNote ? pendingNote : null].filter(Boolean);

  const owners = ownerOptions(actions, roster);
  // The chosen owner's option, by name key: its spelling can change under
  // the filter (an owner edited from "sam" to "Sam"), and the select needs
  // its exact value or it shows "Everyone" while the list stays filtered.
  const ownerOption =
    owner === EVERYONE || owner === NO_OWNER
      ? undefined
      : owners.find((o) => matchesOwner({ assignee: o.name }, owner));
  const ownerMissing = owner !== EVERYONE && owner !== NO_OWNER && !ownerOption;
  const unowned = actions.filter((a) => !a.done && !a.assignee.trim()).length;

  const shown = actions.filter(
    (a) => kept.has(a.id) || (matchesFilter(a, filter) && matchesOwner(a, owner))
  );
  const groups: { boardId: string; label: string; actions: RetroAction[] }[] = [];
  for (const a of shown) {
    const last = groups[groups.length - 1];
    if (last && last.boardId === a.boardId) last.actions.push(a);
    else groups.push({ boardId: a.boardId, label: a.retroLabel, actions: [a] });
  }
  // Recurring themes across the past retros, named by sprint where there is one.
  const pastCount = archivedRetroCount(boards);
  const retroName = (boardId: string): string => {
    const board = boards.find((b) => b.id === boardId);
    return sprintName(board?.sprintId) ?? (board ? retroLabel(board) : "a past retro");
  };
  const shortName = (boardId: string): string => {
    const board = boards.find((b) => b.id === boardId);
    return board ? retroShortName(board, sprintName) : "";
  };
  const themes = useMemo(() => recurringThemes(boards, finished), [boards, finished]);
  const markdown = actionsToMarkdown(actions, summary, {
    followThrough: settled,
    sprintName,
    verdict,
    themes,
    retroName,
  });

  /* ── Where a quick-added action goes ──────────────────────────────── */

  const targetLabel = !target ? "" : target.archivedAt ? retroLabel(target) : "the current retro";
  const targetSprint = target ? sprintName(target.sprintId) : undefined;
  const targetColumn = target ? quickAddColumn(target).label : undefined;
  // The column is named: on the Retro board the action is a card in it.
  const into = targetColumn ? `in the ${targetColumn} column of` : "on";
  const ofSprint = targetSprint ? ` (${targetSprint})` : "";
  const targetText = !target
    ? ""
    : preview
      ? // The example's boards, not the workspace's, which may well have a retro in progress.
        `In the example, it goes ${into} ${target.archivedAt ? `its latest retro: ${targetLabel}` : "its current retro"}${ofSprint}. Nothing is saved.`
      : target.archivedAt
        ? `No retro is in progress, so it goes ${into} the latest one: ${targetLabel}${ofSprint}.`
        : `Goes ${into} the current retro${ofSprint}.`;

  /* ── Changes ──────────────────────────────────────────────────────── */

  const cardOf = (a: RetroAction) =>
    boards.find((b) => b.id === a.boardId)?.cards.find((c) => c.id === a.id);

  const add = (values: NewRetroAction) => {
    const board = quickAddBoard(
      preview ? boards : (useWorkspaceStore.getState().retroBoards ?? [])
    );
    if (!board) return;
    const card = actionCard(values, quickAddColumn(board).key);
    keep(card.id);
    undoable({
      label: `Added “${card.text}”`,
      apply: () => {
        if (write(board.id, (b) => withAddedAction(b, card))) {
          record(RETRO_ACTIONS_ACTIONS.ACTION_ADDED, {
            boardId: board.id,
            cardId: card.id,
            text: card.text,
          });
        }
      },
      revert: () => write(board.id, withoutCard(card.id)),
    });
    announce(`Added “${card.text}” to ${targetLabel || "the retro"}`);
  };

  const setDone = (a: RetroAction, done: boolean) => {
    const card = cardOf(a);
    if (!card) return;
    // Undo puts back the done day it had, not a new one.
    const before: RetroActionPatch = { done: card.done, doneAt: card.doneAt };
    keep(a.id);
    undoable({
      label: done ? `Done: “${a.text}”` : `Reopened “${a.text}”`,
      apply: () => {
        if (write(a.boardId, (b) => withActionDone(b, a.id, done))) {
          record(done ? RETRO_ACTIONS_ACTIONS.ACTION_DONE : RETRO_ACTIONS_ACTIONS.ACTION_REOPENED, {
            boardId: a.boardId,
            cardId: a.id,
            text: a.text,
          });
        }
      },
      revert: () => write(a.boardId, (b) => withActionPatch(b, a.id, before)),
    });
    announce(done ? `Marked “${a.text}” done` : `Reopened “${a.text}”`);
  };

  const edit = (a: RetroAction, patch: RetroActionPatch, field: keyof RetroActionPatch) => {
    keep(a.id);
    if (write(a.boardId, (b) => withActionPatch(b, a.id, patch))) {
      record(RETRO_ACTIONS_ACTIONS.ACTION_EDITED, { boardId: a.boardId, cardId: a.id, field });
    }
  };

  const patchLinks = (
    a: RetroAction,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    write(a.boardId, (b) => ({
      ...b,
      cards: b.cards.map((c) => (c.id === a.id ? { ...c, sentTo: update(c.sentTo) } : c)),
    }));
  };

  const carryOver = (a: RetroAction) => {
    if (preview) return;
    const current = (useWorkspaceStore.getState().retroBoards ?? []).find(
      (b) => b.id === RETRO_CURRENT_ID && !b.archivedAt
    );
    if (!current?.format) {
      toast.error("Open the Retro board and pick a format first.");
      return;
    }
    const original = cardOf(a);
    if (!original) return;
    const card = carriedOverCard(
      original,
      current.format.columns.map((c) => c.key),
      crypto.randomUUID()
    );
    keep(card.id);
    undoable({
      label: `Carried “${a.text}” over to the current retro`,
      ...(a.overdue ? { description: "Still overdue until you set a new date." } : {}),
      apply: () => {
        if (writeStore(RETRO_CURRENT_ID, (b) => withAddedAction(b, card))) {
          log(RETRO_ACTIONS_ACTIONS.ACTION_CARRIED_OVER, { cardId: a.id, boardId: a.boardId });
        }
      },
      revert: () => {
        writeStore(RETRO_CURRENT_ID, withoutCard(card.id));
        // The original row comes back as the copy goes: focus follows it.
        keep(a.id);
        setFocusId(a.id);
      },
    });
    setFocusId(card.id);
    announce(
      `Carried “${a.text}” over to the current retro${a.overdue ? ". Still overdue until you set a new date." : ""}`
    );
  };

  const remove = (a: RetroAction) => {
    const board = boards.find((b) => b.id === a.boardId);
    if (!board?.cards.some((c) => c.id === a.id)) return;
    // Undo puts it back in its place on the board, regrouping any card that
    // was grouped under it, and keeps edits made to other cards meanwhile.
    const before = board.cards;
    const removed = new Set([a.id]);
    // The votes on it are free to use again, as when it's deleted on the board.
    const freed = votesFreedBy(board, removed);
    // Focus moves to the next row on screen (or the one before) as this one goes.
    const at = shown.findIndex((s) => s.id === a.id);
    const neighbour = shown[at + 1] ?? shown[at - 1];
    keep(a.id);
    undoable({
      label: `Deleted “${a.text}”`,
      apply: () => {
        const without: BoardUpdate = (b) => withoutCard(a.id)(withVotesSpent(b, freed, -1));
        if (write(a.boardId, without)) {
          record(ACTION_REMOVED, { boardId: a.boardId, cardId: a.id, text: a.text });
        }
      },
      revert: () => {
        write(a.boardId, (b) => ({
          ...withVotesSpent(b, freed, 1),
          cards: restoreRemovedCards(b.cards, before, removed),
        }));
        setFocusId(a.id);
      },
    });
    setFocusId(neighbour?.id ?? null);
    announce(`Deleted “${a.text}”`);
  };

  const loadExample = () => {
    setExample(buildExample());
    setKept(NOTHING_KEPT);
  };
  const clearExample = () => {
    setExample(null);
    setKept(NOTHING_KEPT);
  };

  if (!hydrated) {
    return <WorkspaceLoading>Loading retro actions…</WorkspaceLoading>;
  }

  return (
    <div className="space-y-4">
      {preview && (
        <div>
          <ExampleNotice onClear={clearExample} />
          <p className="-mt-2 text-xs text-sub">
            Example: a checkout team&apos;s last three retros. Nothing in it is saved, carried over
            or sent to another tool, and your own retros stay as they are.
          </p>
        </div>
      )}

      {target && (
        <SectionCard title="Add an action" icon={Plus}>
          <QuickAddForm onAdd={add} target={targetText} offerAddToRoster={!preview} />
        </SectionCard>
      )}

      {actions.length === 0 ? (
        <EmptyState
          picture={AMR_CHECK_LAST_TIME}
          icon={ListChecks}
          action={<LoadExampleButton onLoad={loadExample} className="mt-4" />}
        >
          {target
            ? "No action items yet. Add one above, or mark a card as an action item on the Retro board; "
            : "No retro yet. Hold one on the Retro board and mark the cards the team will act on as action items; "}
          they appear here, across every retro, until they&apos;re done.{" "}
          <Link href="/retro" className="font-medium text-accent hover:underline">
            Open the Retro board
          </Link>
        </EmptyState>
      ) : (
        <>
          <div className="flex items-center gap-3">
            {allDone && <AmrStill picture={AMR_ALL_DONE} size="sm" decorative />}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm font-medium text-text">{verdict}</p>
              <ActionTally done={summary.done} open={summary.open} overdue={summary.overdue} />
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-end gap-4">
              <div>
                <p id={filterId} className="mb-1 text-xs font-medium text-sub">
                  Show
                </p>
                <div role="group" aria-labelledby={filterId} className="flex flex-wrap gap-1">
                  {FILTERS.map((f) => (
                    <Button
                      key={f.id}
                      type="button"
                      size="sm"
                      variant={filter === f.id ? "default" : "outline"}
                      aria-pressed={filter === f.id}
                      onClick={() => chooseFilter(f.id)}
                    >
                      {f.label}
                      <span className="ml-1 font-mono text-xs opacity-80">
                        {f.id === "open"
                          ? summary.open
                          : f.id === "overdue"
                            ? summary.overdue
                            : f.id === "done"
                              ? summary.done
                              : actions.length}
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
              <div className="min-w-0">
                <label htmlFor={ownerId} className="mb-1 block text-xs font-medium text-sub">
                  Filter by owner
                </label>
                <select
                  id={ownerId}
                  className="flex h-9 max-w-full rounded-md border border-input bg-background px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={ownerOption?.name ?? owner}
                  onChange={(e) => chooseOwner(e.target.value)}
                >
                  <option value={EVERYONE}>Everyone</option>
                  {owners.map((o) => (
                    <option key={o.name} value={o.name} dir="auto">
                      {ownerLabel(o)}
                    </option>
                  ))}
                  {ownerMissing && (
                    <option value={owner} dir="auto">
                      {owner}
                    </option>
                  )}
                  <option value={NO_OWNER}>
                    {unowned > 0 ? `No owner (${unowned} open)` : "No owner"}
                  </option>
                </select>
              </div>
            </div>
            <ExportButton
              filename="retro-actions"
              markdown={markdown}
              clipboardText={markdown}
              csvData={actionsToCsv(actions)}
            />
          </div>

          {filter === "open" && !allDone && remaining.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-sub">
              <p>
                {remaining.length === 1
                  ? "One completed action still has open work."
                  : `${remaining.length} completed actions still have open work.`}
              </p>
              <Button variant="outline" type="button" size="sm" onClick={goToDone}>
                See linked work in Done
              </Button>
            </div>
          )}
          {groups.length === 0 ? (
            <div className="flex items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-card px-4 py-8">
              {!allDone && <AmrStill picture={AMR_NO_MATCH_FILTER} size="sm" decorative />}
              {allDone && (filter === "open" || filter === "overdue") ? (
                <div className="space-y-2 text-center">
                  <p className="text-sm text-text">
                    All actions are done.
                    {remaining.length > 0 ? " Some linked work is still open." : ""}
                  </p>
                  <Button type="button" variant="outline" onClick={goToDone}>
                    View Done actions
                  </Button>
                </div>
              ) : (
                <p className="min-w-0 text-sm text-sub">Nothing matches. Try another filter.</p>
              )}
            </div>
          ) : (
            groups.map((group) => {
              const sprint = sprintOfBoard.get(group.boardId);
              const format = boards.find((b) => b.id === group.boardId)?.format;
              return (
                <section key={group.boardId} aria-label={group.label} className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    {format && (
                      <InkArt drawing={formatPicture(format)} still className="h-9 w-9 shrink-0" />
                    )}
                    <h2 className="min-w-0 text-sm font-semibold text-text">
                      {group.label}
                      {sprint && <span className="font-normal text-sub"> · {sprint}</span>}
                    </h2>
                  </div>
                  <ul className="ink-box divide-y divide-border">
                    {group.actions.map((a) => (
                      <ActionRow
                        key={a.id}
                        action={a}
                        destinations={destinations.get(a.id)}
                        preview={preview}
                        today={today}
                        takeFocus={focusId === a.id}
                        onFocusTaken={() => setFocusId(null)}
                        onDone={setDone}
                        onDoneDay={(row, day) => edit(row, { doneAt: doneAtOn(day) }, "doneAt")}
                        onText={(row, text) => edit(row, { text }, "text")}
                        onOwner={(row, assignee) => edit(row, { assignee }, "assignee")}
                        onDueDate={(row, dueDate) => edit(row, { dueDate }, "dueDate")}
                        onCarryOver={carryOver}
                        onDelete={remove}
                        onLinksChange={patchLinks}
                      />
                    ))}
                  </ul>
                </section>
              );
            })
          )}

          <SectionCard title="Follow-through per retro" icon={TrendingUp}>
            {rated.length >= CHART_MIN_RETROS ? (
              <ChartFigure
                label="Follow-through per retro"
                summary={chart.summary}
                table={chart.table}
                caption="Follow-through per retro"
                plotClassName="h-[220px]"
              >
                <FollowThroughChart data={points} />
              </ChartFigure>
            ) : (
              <NotEnoughData
                have={rated.length}
                need={CHART_MIN_RETROS}
                unit={["retro with actions", "retros with actions"]}
                action="Hold"
                what="the follow-through per retro"
                amr={!allDone && groups.length > 0}
              />
            )}
            {rated.length >= CHART_MIN_RETROS && (
              <p className="mt-3 text-xs text-sub">{FOLLOW_THROUGH_NOTE}</p>
            )}
            {notRated.length > 0 && <p className="mt-3 text-xs text-sub">{notRated.join(" ")}</p>}
          </SectionCard>

          <p className="text-sm text-sub">
            {/* On touch, -my-2 cancels the py-2 so the line keeps its height
                while the tap area grows to 36 px (space-y-4 above it). */}
            <Link
              href="/retro"
              className="inline-flex items-center gap-1 font-medium text-accent hover:underline pointer-coarse:-my-2 pointer-coarse:py-2"
            >
              Retro board
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>{" "}
            — the next retro opens with these actions to check.
          </p>
        </>
      )}

      {pastCount > 0 && (
        <RecurringThemesPanel
          boards={boards}
          themes={themes}
          retroName={retroName}
          shortName={shortName}
          finished={finished}
          preview={preview}
        />
      )}
    </div>
  );
}
