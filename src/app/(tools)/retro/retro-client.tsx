"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useToday } from "@/hooks/use-today";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { OVERALL_RETRO_FORMAT, type RetroFormat } from "@/lib/constants/retro-formats";
import { plural } from "@/lib/charts/chart-text";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import type { RetroBoard, Sprint } from "@/lib/stores/workspace-types";
import { RETRO_ACTIONS } from "@/lib/history/event-actions";
import {
  RETRO_CURRENT_ID,
  blankRetroBoard,
  newestArchivedRetro,
  nextRetroSprint,
} from "@/lib/retro/board";
import { sprintsNewestFirst } from "@/lib/sprints/series";
import { readSprintParam } from "@/lib/sprints/use-selected-sprint";
import type { BoardState } from "./types";
import { FormatSelector } from "./components/format-selector";
import { Board } from "./components/board";
import {
  archivedRetroCopy,
  boardBeforeNewRetro,
  hasRetroContent,
  pastRetros,
  retroArchivesToPrune,
} from "./archive";
import {
  buildExample,
  buildOverallExample,
  isOverallExampleBoard,
  withoutExampleCards,
} from "./example";
import { votesFreedBy, withVotesSpent } from "./helpers";
import { clearPlan } from "./plan-store";
import { placeOnEmptiedPage } from "@/components/tool-frame/after-clear-example";
import { focusSoon } from "../sprint-goal/focus";

// ── Root Client ──────────────────────────────────────────────

// The retro board is a singleton document in the synced workspace store (one
// row under a fixed id) — previously it was ephemeral useState that reset on
// reload. Now it persists and syncs, and MCP-written cards round-trip in.
// The id is lib/retro/board's, which the agent actions and hand-offs use too.
const RB_ID = RETRO_CURRENT_ID;

const NO_SPRINTS: Sprint[] = [];

export function RetroClient() {
  const board = useWorkspaceStore(
    useShallow((s) => (s.retroBoards ?? []).find((b) => b.id === RB_ID))
  );
  const retroBoards = useWorkspaceStore((s) => s.retroBoards);
  const past = useMemo(() => pastRetros(retroBoards ?? []), [retroBoards]);
  const upsertRetroBoard = useWorkspaceStore((s) => s.upsertRetroBoard);
  const removeRetroBoard = useWorkspaceStore((s) => s.removeRetroBoard);
  // RetroBoard is structurally BoardState + id, so it reads as BoardState here.
  const boardState: BoardState | null = board ?? null;
  const logger = useHistoryLogger("retro");
  // Starting a retro and New Retro swap the whole page, the pressed button
  // with it: focus goes to the new page's heading.
  const swapped = useRef(false);
  const hasBoard = boardState !== null;
  useEffect(() => {
    if (!swapped.current) return;
    swapped.current = false;
    focusSoon(placeOnEmptiedPage);
  }, [hasBoard]);

  // ── The sprint a new board looks back on ──
  const allSprints = useWorkspaceStore((s) => s.sprints) ?? NO_SPRINTS;
  const sprints = useMemo(() => sprintsNewestFirst(allSprints), [allSprints]);
  // A ?sprint= link (the cockpit's "Hold the retro") names it; read after
  // mount, so the server render and the first client render agree. It
  // names the first board started here only: after New Retro the next
  // board goes back to the default.
  const [linkedSprint, setLinkedSprint] = useState<string | null>(null);
  useEffect(() => setLinkedSprint(readSprintParam(window.location.search)), []);
  // undefined: the default below; null: "Not linked" was picked; else the pick.
  const [sprintChoice, setSprintChoice] = useState<string | null | undefined>(undefined);
  // Else the sprint whose retro window holds today, of those whose retro
  // isn't under Past retros yet (`nextRetroSprint`, the cockpit's rule, and
  // tool.retro.start's): the week after a sprint's retro was archived, the
  // next board is the next sprint's, not a second one for the same sprint.
  // Picking that sprint is still possible.
  const today = useToday();
  const defaultSprintId = useMemo(() => {
    if (linkedSprint && allSprints.some((s) => s.id === linkedSprint)) return linkedSprint;
    return nextRetroSprint(retroBoards ?? [], allSprints, today)?.id;
  }, [linkedSprint, allSprints, retroBoards, today]);
  const newBoardSprintId =
    sprintChoice === undefined ? defaultSprintId : (sprintChoice ?? undefined);

  // On an overall retro, which of its teams is ours ("Which team is
  // yours?"), for "Add our last retro's top 3". Page state only, for the
  // board's life: never saved with the board, so it never syncs.
  const [ours, setOurs] = useState<string | null>(null);

  const handleSelectFormat = useCallback(
    (format: RetroFormat, opts?: { surprise?: boolean }) => {
      // The picker only shows when there is no board, so nothing is lost here.
      // The new retro follows the newest archived one, whose actions it
      // offers to carry over, and looks back on the sprint shown above.
      const previous = newestArchivedRetro(useWorkspaceStore.getState().retroBoards ?? []);
      swapped.current = true;
      upsertRetroBoard(
        blankRetroBoard(format, {
          ...(previous ? { previousRetroId: previous.id } : {}),
          ...(newBoardSprintId ? { sprintId: newBoardSprintId } : {}),
        })
      );
      setSprintChoice(undefined);
      setLinkedSprint(null);
      // A format picked by hand drops a Surprise plan picked earlier.
      if (!opts?.surprise) clearPlan();
      logger.log(RETRO_ACTIONS.FORMAT_CHANGED, {
        format: format.name,
        ...(newBoardSprintId ? { sprintId: newBoardSprintId } : {}),
        ...(opts?.surprise ? { surprise: true } : {}),
      });
    },
    [logger, upsertRetroBoard, newBoardSprintId]
  );

  // An overall retro across teams: it follows the last overall retro, and
  // looks back on no sprint (lib/retro/board leaves it out of every
  // team's sprint retro).
  const handleStartOverall = useCallback(
    (teams: string[], oursTeam: string | null) => {
      const boards = useWorkspaceStore.getState().retroBoards ?? [];
      if (boards.some((b) => b.id === RB_ID)) return;
      const previous = newestArchivedRetro(boards, { overall: true });
      const board = blankRetroBoard(OVERALL_RETRO_FORMAT, {
        ...(previous ? { previousRetroId: previous.id } : {}),
        teams,
      });
      swapped.current = true;
      upsertRetroBoard(board);
      setOurs(oursTeam);
      setSprintChoice(undefined);
      setLinkedSprint(null);
      clearPlan();
      logger.log(RETRO_ACTIONS.FORMAT_CHANGED, { format: OVERALL_RETRO_FORMAT.name });
      logger.log(RETRO_ACTIONS.TEAMS_SET, { teams: board.teams?.length ?? 0 });
    },
    [logger, upsertRetroBoard]
  );

  // "New Retro" keeps the finished board under Past retros (with its action
  // items) before clearing the current one. Example cards aren't the team's
  // retro, so they aren't kept. Past retros keep the latest
  // RETRO_ARCHIVE_LIMIT; the confirmation names the one that drops off.
  // Undo puts the board back, the dropped retro too.
  const handleReset = useCallback(() => {
    const boards = useWorkspaceStore.getState().retroBoards ?? [];
    const cur = boards.find((b) => b.id === RB_ID);
    if (!cur) return;
    swapped.current = true;
    if (cur.cards.length === 0) {
      // An empty board has nothing to keep or to undo.
      removeRetroBoard(RB_ID);
      setOurs(null);
      logger.log(RETRO_ACTIONS.RETRO_RESET, {});
      return;
    }
    const own = { ...cur, cards: withoutExampleCards(cur.cards) };
    const keep = hasRetroContent(own);
    const pruneIds = keep ? new Set(retroArchivesToPrune(boards)) : new Set<string>();
    const pruned = boards.filter((b) => pruneIds.has(b.id));
    const archive = keep ? archivedRetroCopy(own) : null;
    undoable({
      label: keep ? "Started a new retro" : "Cleared the example board",
      description: keep
        ? `The last one is under Past retros${pruned.length > 0 ? `; ${pruned.length === 1 ? "the oldest past retro" : `${pruned.length} old retros`} dropped off` : ""}.`
        : undefined,
      apply: () => {
        for (const b of pruned) removeRetroBoard(b.id);
        if (archive) upsertRetroBoard(archive);
        removeRetroBoard(RB_ID);
        clearPlan();
        setOurs(null);
        logger.log(RETRO_ACTIONS.RETRO_RESET, {});
      },
      revert: () => {
        const now = useWorkspaceStore.getState().retroBoards ?? [];
        const copy = archive ? now.find((b) => b.id === archive.id) : undefined;
        const started = now.find((b) => b.id === RB_ID);
        if (archive) removeRetroBoard(archive.id);
        for (const b of pruned) upsertRetroBoard(b);
        upsertRetroBoard({ ...boardBeforeNewRetro(cur, copy, started), id: RB_ID });
      },
    });
  }, [logger, removeRetroBoard, upsertRetroBoard]);

  // What "New Retro" will drop from Past retros, for its confirmation.
  const dropsOff = useMemo(() => {
    const ids = new Set(retroArchivesToPrune(retroBoards ?? []));
    return past.filter((b) => ids.has(b.id));
  }, [retroBoards, past]);

  // Offered only from the format picker, so there is no board to overwrite.
  // Not logged: loading the example isn't the team's work.
  const handleLoadExample = useCallback(() => {
    if ((useWorkspaceStore.getState().retroBoards ?? []).some((b) => b.id === RB_ID)) return;
    upsertRetroBoard({ id: RB_ID, ...buildExample() });
  }, [upsertRetroBoard]);

  // The overall retro's example, from its start form. None of its teams is
  // ours: our last retro's cards never join the example.
  const handleLoadOverallExample = useCallback(() => {
    if ((useWorkspaceStore.getState().retroBoards ?? []).some((b) => b.id === RB_ID)) return;
    upsertRetroBoard({ id: RB_ID, ...buildOverallExample() });
    setOurs(null);
  }, [upsertRetroBoard]);

  // Removes only the example cards. A board left with none of the user's own
  // cards existed just for the example, so it goes back to the format picker.
  const handleClearExample = useCallback(() => {
    const cur = (useWorkspaceStore.getState().retroBoards ?? []).find((b) => b.id === RB_ID);
    if (!cur) return;
    const cards = withoutExampleCards(cur.cards);
    // The overall example's teams are made up: kept, they would become a
    // real overall retro's teams (synced, sent to Amr, followed by the next
    // one), and there is no control to change them. So its board goes
    // whole, with the cards added to it, and Undo brings it all back.
    if (isOverallExampleBoard(cur)) {
      undoable({
        id: `retro-clear-overall-example-${cur.cards[0]?.id ?? "empty"}`,
        label: "Cleared the example",
        description:
          cards.length > 0
            ? `With the ${plural(cards.length, "card")} added to it: its teams were the example's.`
            : undefined,
        apply: () => {
          removeRetroBoard(RB_ID);
          setOurs(null);
        },
        // Unless a new board was started meanwhile: Undo never overwrites it.
        revert: () => {
          const now = useWorkspaceStore.getState().retroBoards ?? [];
          if (!now.some((b) => b.id === RB_ID)) upsertRetroBoard(cur);
        },
      });
      return;
    }
    if (cards.length === 0) {
      removeRetroBoard(RB_ID);
      return;
    }
    // Votes given to the example's cards are free for the team's own.
    const gone = new Set(cur.cards.filter((c) => isExampleId(c.id)).map((c) => c.id));
    upsertRetroBoard({ ...withVotesSpent(cur, votesFreedBy(cur, gone), -1), cards });
  }, [removeRetroBoard, upsertRetroBoard]);

  const handleDeletePast = useCallback(
    (retro: RetroBoard) => {
      undoable({
        label: "Deleted a past retro",
        apply: () => removeRetroBoard(retro.id),
        revert: () => upsertRetroBoard(retro),
      });
    },
    [removeRetroBoard, upsertRetroBoard]
  );

  const handleUpdate = useCallback(
    (updater: (prev: BoardState) => BoardState) => {
      // Read the freshest doc so rapid sequential updates don't clobber. Keep
      // the fixed id whatever the updater returns.
      const cur = (useWorkspaceStore.getState().retroBoards ?? []).find((b) => b.id === RB_ID);
      if (cur) upsertRetroBoard({ ...updater(cur), id: RB_ID });
    },
    [upsertRetroBoard]
  );

  if (!boardState) {
    return (
      <FormatSelector
        onSelect={handleSelectFormat}
        onLoadExample={handleLoadExample}
        onStartOverall={handleStartOverall}
        onLoadOverallExample={handleLoadOverallExample}
        past={past}
        onDeletePast={handleDeletePast}
        sprints={sprints}
        sprintId={newBoardSprintId}
        onSprintChange={(id) => setSprintChoice(id ?? null)}
      />
    );
  }

  return (
    <Board
      state={boardState}
      onUpdate={handleUpdate}
      onReset={handleReset}
      onClearExample={handleClearExample}
      logger={logger}
      dropsOff={dropsOff}
      ours={ours}
      onOursChange={setOurs}
    />
  );
}
