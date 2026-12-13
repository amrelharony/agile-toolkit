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
  /**
   * Settles `id` now, its edit having ended: left blank, it goes (and its
   * making's step with it, while that's the newest). As the edit's end
   * does on the next render; for a caller about to make the next step
   * itself (a kept tool's next note), which must come after this.
   * Whether it went.
   */
  settle(id: string): boolean;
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
  // Read when an edit ends, so a change of these doesn't re-run that.
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const [fresh] = useState<BoardFreshEdits>(() => {
    const base = createFreshEdits();
    return {
      ...base,
      dropsCommit: (id, text) => base.has(id) && isBlankText(text),
      settle: (id) => {
        // Still being typed in: not yet.
        if (useCanvasStore.getState().editingObjectId === id) return false;
        const token = base.take(id);
        if (token === undefined) return false;
        const note = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
          (o) => o.id === id
        );
        if (
          !note ||
          (note.type !== "sticky" && note.type !== "text") ||
          !isBlankText(note.content)
        ) {
          return false;
        }
        const { removeMany, pushSnapshot, discardSnapshot } = paramsRef.current;
        if (!discardSnapshot(token)) pushSnapshot();
        removeMany([id]);
        const canvas = useCanvasStore.getState();
        if (canvas.selection.includes(id)) {
          canvas.setSelection(canvas.selection.filter((s) => s !== id));
        }
        return true;
      },
    };
  });

  useEffect(() => () => fresh.clear(), [boardId, fresh]);

  const prevRef = useRef(editingObjectId);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = editingObjectId;
    if (prev === null || prev === editingObjectId) return;
    fresh.settle(prev);
  }, [editingObjectId, fresh]);

  return fresh;
}
