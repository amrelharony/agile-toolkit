"use client";

import { useCallback, useMemo } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Whiteboard, WhiteboardObject } from "@/lib/stores/workspace-types";
import { emitSignal } from "@/lib/signals/signal-bus";
import { toast } from "@/lib/utils/toast";
import { forgetBoard } from "@/lib/whiteboard/board-versions";
import { wbId } from "@/lib/whiteboard/clipboard";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { canvasAuthorInPublic } from "../lib/canvas-author";
import { copyName, copyOfBoard } from "../lib/duplicate-board";
import { useCanvasStore } from "../use-canvas-store";

export interface BoardManagement {
  /** Every board, in the workspace's order. */
  boards: readonly Whiteboard[];
  /** The open board, if it still exists. */
  board: Whiteboard | undefined;
  /** Opens another board. */
  switchBoard: (id: string) => void;
  /** Adds "Board N" and opens it. */
  createBoard: () => void;
  /** Makes a copy of the open board, with everything on it, and opens it. */
  duplicateBoard: () => void;
  /** Makes a board called `name` of `objects` (an earlier version of the open one) and opens it. */
  openAsBoard: (objects: readonly WhiteboardObject[], name: string) => void;
  /**
   * Renames the open board (blank names become "Untitled board"). `opened`
   * is the board as its name field opened on it: a name left as it was
   * saves nothing, nor does one typed for a board no longer open, so a
   * rename from another tab or person meanwhile stays.
   */
  renameBoard: (name: string, opened?: Whiteboard) => void;
  /**
   * Deletes the open board, at once, and opens the next one. Asking
   * first is the caller's job (DeleteBoardDialog).
   */
  deleteBoard: () => void;
}

/**
 * Switch, create, duplicate, rename and delete boards. The board card's menu,
 * a compact board's top bar, its Boards sheet and its Board menu all use
 * this, so each logs and signals a change the same way.
 */
export function useBoardManagement(): BoardManagement {
  const allBoards = useWorkspaceStore((s) => s.whiteboards);
  const boards = useMemo(() => allBoards ?? [], [allBoards]);
  const activeBoardId = useCanvasStore((s) => s.activeBoardId);
  const setActiveBoard = useCanvasStore((s) => s.setActiveBoard);
  const upsertBoard = useWorkspaceStore((s) => s.upsertWhiteboard);
  const upsertObjects = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
  const removeBoard = useWorkspaceStore((s) => s.removeWhiteboard);
  const board = boards.find((b) => b.id === activeBoardId);
  // History logger — board create/delete are MILESTONE_PAIRS in
  // event-actions.ts, but until now the toolbar wasn't actually
  // calling `log()`, so /history filtered to canvas saw nothing.
  const { log } = useHistoryLogger("canvas");

  const createBoard = useCallback(() => {
    const now = new Date().toISOString();
    const id = wbId("wb_board");
    // The next number free: with one deleted, the count's name is taken.
    const taken = new Set(boards.map((b) => b.name));
    let n = boards.length + 1;
    while (taken.has(`Board ${n}`)) n += 1;
    upsertBoard({ id, name: `Board ${n}`, createdAt: now, updatedAt: now });
    setActiveBoard(id);
    log(CANVAS_ACTIONS.BOARD_CREATED, { boardId: id, totalBoards: boards.length + 1 });
    // Cross-tool signal — anything subscribed to "whiteboard.boardCreated"
    // (analytics, dashboards) wakes up. Existed in the SignalKind union
    // since Phase 22 but had no emit site, so subscribers never fired.
    emitSignal({
      kind: "whiteboard.boardCreated",
      at: now,
      toolId: "canvas",
      payload: { boardId: id },
    });
  }, [boards, upsertBoard, setActiveBoard, log]);

  /** A copy of the open board as `objects` has it, called `name`, and opened. */
  const openCopy = useCallback(
    (objects: readonly WhiteboardObject[], name: string) => {
      if (!board) return;
      const now = new Date().toISOString();
      const id = wbId("wb_board");
      const copy = copyOfBoard(board, objects, { id, name, now, author: canvasAuthorInPublic() });
      upsertBoard(copy.board);
      upsertObjects(copy.objects);
      setActiveBoard(id);
      const hadComments = (useWorkspaceStore.getState().whiteboardCommentThreads ?? []).some(
        (t) => t.boardId === board.id
      );
      toast.success(`You’re on ${copy.board.name}`, {
        description: hadComments ? "The comments stay on the original." : undefined,
      });
      log(CANVAS_ACTIONS.BOARD_CREATED, {
        boardId: id,
        totalBoards: boards.length + 1,
        copyOf: board.id,
      });
      emitSignal({
        kind: "whiteboard.boardCreated",
        at: now,
        toolId: "canvas",
        payload: { boardId: id },
      });
    },
    [board, boards.length, upsertBoard, upsertObjects, setActiveBoard, log]
  );

  const duplicateBoard = useCallback(() => {
    if (!board) return;
    const all = useWorkspaceStore.getState().whiteboardObjects ?? [];
    openCopy(
      all.filter((o) => o.boardId === board.id),
      copyName(
        board.name,
        boards.map((b) => b.name)
      )
    );
  }, [board, boards, openCopy]);

  const renameBoard = useCallback(
    (name: string, opened?: Whiteboard) => {
      if (!board) return;
      if (opened && (opened.id !== board.id || name === opened.name)) return;
      // R11-fix: reject empty / whitespace-only names. The previous
      // implementation accepted "" and the board picker rendered a
      // blank <option> the user couldn't visually identify or recover.
      // Fall back to "Untitled board" if the input trims to empty.
      const trimmed = name.trim();
      const safeName = trimmed.length > 0 ? trimmed : "Untitled board";
      if (safeName === board.name) return; // no-op rename
      upsertBoard({ ...board, name: safeName, updatedAt: new Date().toISOString() });
      log(CANVAS_ACTIONS.BOARD_RENAMED, { boardId: board.id });
    },
    [board, upsertBoard, log]
  );

  const deleteBoard = useCallback(() => {
    if (!board) return;
    const deletedId = board.id;
    removeBoard(deletedId);
    void forgetBoard(deletedId);
    // R5: read the LIVE boards list after removal so we don't pick the
    // board we just deleted (the closure-captured `boards` still
    // contains it). Use getState() to avoid the stale closure.
    const liveBoards = useWorkspaceStore.getState().whiteboards ?? [];
    const next = liveBoards.find((b) => b.id !== deletedId);
    setActiveBoard(next?.id ?? null);
    log(CANVAS_ACTIONS.BOARD_DELETED, { boardId: deletedId });
    emitSignal({
      kind: "whiteboard.boardDeleted",
      at: new Date().toISOString(),
      toolId: "canvas",
      payload: { boardId: deletedId },
    });
  }, [board, removeBoard, setActiveBoard, log]);

  return {
    boards,
    board,
    switchBoard: setActiveBoard,
    createBoard,
    duplicateBoard,
    openAsBoard: openCopy,
    renameBoard,
    deleteBoard,
  };
}
