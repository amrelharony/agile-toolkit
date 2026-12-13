"use client";

import { useEffect, useRef, useState } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useCanvasStore } from "../use-canvas-store";
import { createFreshEdits, isBlankText, type FreshEdits } from "../lib/fresh-edits";
import type { UndoToken } from "../use-undo-stack";

export interface BoardFreshEdits extends FreshEdits {
  /**
   * A commit of `text` to `id` that writes nothing: `id` is fresh and
   * `text` blank. The caller only ends the edit; the note goes as it does.
   */
  dropsCommit(id: string, text: string): boolean;
}

/**
 * The board's fresh notes (lib/fresh-edits), cleaned up as their edit
 * ends, however it ends: a commit (Enter, Esc, Done, a tap outside), a
 * chain's Tab, or an edit closed with nothing typed. One left blank is
 * removed, its making's undo step taken back off the stack while it's
 * the newest; under a newer step, the removal is a step of its own. Any
 * other note's edit ending leaves it be. None is carried to another board.
 */
export function useFreshEdits(params: {
  boardId: string;
  editingObjectId: string | null;
  removeMany: (ids: string[]) => void;
  pushSnapshot: () => UndoToken | null;
  discardSnapshot: (token: UndoToken | null | undefined) => boolean;
}): BoardFreshEdits {
  const { boardId, editingObjectId } = params;
  const [fresh] = useState<BoardFreshEdits>(() => {
    const base = createFreshEdits();
    return {
      ...base,
      dropsCommit: (id, text) => base.has(id) && isBlankText(text),
    };
  });
  // Read when an edit ends, so a change of these doesn't re-run that.
  const paramsRef = useRef(params);
  paramsRef.current = params;

  useEffect(() => () => fresh.clear(), [boardId, fresh]);

  const prevRef = useRef(editingObjectId);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = editingObjectId;
    if (prev === null || prev === editingObjectId) return;
    const token = fresh.take(prev);
    if (token === undefined) return;
    const note = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === prev);
    if (!note || (note.type !== "sticky" && note.type !== "text") || !isBlankText(note.content)) {
      return;
    }
    const { removeMany, pushSnapshot, discardSnapshot } = paramsRef.current;
    if (!discardSnapshot(token)) pushSnapshot();
    removeMany([prev]);
    const canvas = useCanvasStore.getState();
    if (canvas.selection.includes(prev)) {
      canvas.setSelection(canvas.selection.filter((id) => id !== prev));
    }
  }, [editingObjectId, fresh]);

  return fresh;
}
