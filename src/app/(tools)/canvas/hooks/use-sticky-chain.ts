"use client";

import { useCallback, type MutableRefObject, type RefObject } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { panRectIntoView } from "@/lib/whiteboard/canvas-transform";
import { claimNextZ } from "@/lib/whiteboard/z-order";
import { useCanvasStore } from "../use-canvas-store";
import type { UndoToken } from "../use-undo-stack";
import { canvasAuthor } from "../lib/canvas-author";
import { makeSticky } from "../lib/create-object";
import { withFrameId } from "../lib/frame-membership";
import { nextStickyRect, type NextStickyDir } from "../lib/next-sticky";
import { readBoardSafeRect } from "../lib/board-safe-rect";
import type { BoardFreshEdits } from "./use-fresh-edits";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/**
 * A chain of stickies: the next one beside `id`, that way (lib/next-sticky),
 * the same colour, size, font and text colour, in the frame it lands in, made by
 * whoever is making it (lib/create-object's makeSticky). It's fresh
 * (hooks/use-fresh-edits: left empty, it goes again) and opens for its
 * text at once; on a touch screen the keyboard stays up, the new editor
 * taking it over in the same gesture (hooks/use-edit-on-touch). The view
 * pans (never zooms) only if it would land outside the board's safe rect.
 *
 * From its editor (Tab, Shift+Tab, Mod+Enter, the edit bar's Next) the
 * source's `text` is committed first; from a + button there's no `text`.
 * A new sticky left blank has no next: the key does nothing, and Esc
 * still ends the edit. Returns whether it chained.
 */
export function useStickyChain(params: {
  boardId: string;
  readOnly: boolean;
  topZRef: MutableRefObject<number>;
  viewportRef: RefObject<HTMLElement | null>;
  size: { w: number; h: number };
  compactBoard: boolean;
  fresh: BoardFreshEdits;
  commitEdit: (id: string, text: string) => void;
  upsert: (obj: WhiteboardObject) => void;
  pushSnapshot: () => UndoToken | null;
  setSelection: (ids: string[]) => void;
  setEditingObjectId: (id: string | null) => void;
  setCamera: (cam: Camera) => void;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
}): (id: string, dir: NextStickyDir, text?: string) => boolean {
  const {
    boardId,
    readOnly,
    topZRef,
    viewportRef,
    size,
    compactBoard,
    fresh,
    commitEdit,
    upsert,
    pushSnapshot,
    setSelection,
    setEditingObjectId,
    setCamera,
    log,
    logActivity,
  } = params;

  return useCallback(
    (id: string, dir: NextStickyDir, text?: string) => {
      if (readOnly) return false;
      const onBoard = () =>
        (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === boardId);
      const before = onBoard().find((o) => o.id === id);
      if (!before || before.type !== "sticky" || before.locked) return false;
      if (text !== undefined) {
        if (fresh.dropsCommit(id, text)) return false;
        commitEdit(id, text);
      }
      const objects = onBoard();
      const found = objects.find((o) => o.id === id);
      const src = found?.type === "sticky" ? found : before;
      const rect = nextStickyRect(src, dir, objects);
      // In the frame it lands in, as any new sticky (lib/frame-membership),
      // in its source's colour all the same.
      const note: WhiteboardObject = withFrameId(
        {
          ...makeSticky({ boardId, z: claimNextZ(topZRef), author: canvasAuthor() }, rect, {
            style: { color: src.color, fontSize: src.fontSize, fontFamily: src.fontFamily },
          }),
          ...(src.textColor ? { textColor: src.textColor } : {}),
        },
        objects
      );
      const token = pushSnapshot();
      upsert(note);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { id: note.id, type: note.type });
      logActivity("added", "Created sticky");
      fresh.mark(note.id, token);
      setSelection([note.id]);
      setEditingObjectId(note.id);
      const camera = useCanvasStore.getState().camera;
      const next = panRectIntoView(
        camera,
        rect,
        readBoardSafeRect(viewportRef.current, size, compactBoard)
      );
      if (next !== camera) setCamera(next);
      return true;
    },
    [
      readOnly,
      boardId,
      fresh,
      commitEdit,
      topZRef,
      pushSnapshot,
      upsert,
      log,
      logActivity,
      setSelection,
      setEditingObjectId,
      viewportRef,
      size,
      compactBoard,
      setCamera,
    ]
  );
}
