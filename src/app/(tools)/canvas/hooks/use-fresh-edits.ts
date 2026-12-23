"use client";

import { useEffect, useRef, useState } from "react";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { useHistoryLogger } from "@/lib/history/use-history-logger";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";
import { useCanvasStore } from "../use-canvas-store";
import { canvasAuthor } from "../lib/canvas-author";
import { createFreshEdits, freshText, isBlankText, type FreshEdits } from "../lib/fresh-edits";
import type { UndoToken } from "../use-undo-stack";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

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
  /**
   * Whether a blank new note went in the press (a pointer's or a key's)
   * under way, once: an Undo or Redo pressed with one open takes only it
   * away. The press's own default (the button taking the board's focus)
   * ends that edit just before its click, and the note's going already
   * took its step back: popping one more would undo the edit before too.
   */
  wentThisPress(): boolean;
}

/**
 * The board's fresh notes (lib/fresh-edits), cleaned up as their edit
 * ends, however it ends: a commit (Enter, Esc, Done, a tap outside), a
 * chain's Tab, or an edit closed with nothing typed. One left blank is
 * removed, with what else its making changed (FreshEdits.mark), its
 * making's undo step taken back off the stack while it's the newest;
 * under a newer step, the removal is a step of its own. Any
 * other note's edit ending leaves it be, and so does one a teammate made
 * theirs under the open editor (private writing): it only looks blank
 * here. None is carried to another board.
 * Its making was logged, and told to the room's activity: so is its going.
 */
export function useFreshEdits(params: {
  boardId: string;
  editingObjectId: string | null;
  removeMany: (ids: string[]) => void;
  pushSnapshot: () => UndoToken | null;
  discardSnapshot: (token: UndoToken | null | undefined) => boolean;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
}): BoardFreshEdits {
  const { boardId, editingObjectId } = params;
  // Read when an edit ends, so a change of these doesn't re-run that.
  const paramsRef = useRef(params);
  paramsRef.current = params;
  // The page's presses so far, and the one a blank new note last went in.
  const pressRef = useRef(0);
  const wentInRef = useRef(-1);
  const [fresh] = useState<BoardFreshEdits>(() => {
    const base = createFreshEdits();
    const settle = (id: string): boolean => {
      // Still being typed in: not yet.
      if (useCanvasStore.getState().editingObjectId === id) return false;
      const undoMaking = base.undoMaking(id);
      const token = base.take(id);
      if (token === undefined) return false;
      const note = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
      // A teammate's private note shows no words here, written in or not:
      // one that became theirs (they wrote in it first, private writing
      // on) is theirs to keep, never a blank note of ours to take away.
      if (note && isHiddenFrom(note, canvasAuthor()?.id)) return false;
      const text = note ? freshText(note) : null;
      if (!note || text === null || !isBlankText(text)) return false;
      const { removeMany, pushSnapshot, discardSnapshot, log, logActivity } = paramsRef.current;
      if (!discardSnapshot(token)) pushSnapshot();
      removeMany([id]);
      // In the same step: the kanban grown for a card shrinks back.
      undoMaking?.();
      log(CANVAS_ACTIONS.OBJECT_REMOVED, { count: 1, ids: [id], action: "empty" });
      logActivity("deleted", `Removed empty ${note.type}`);
      wentInRef.current = pressRef.current;
      const canvas = useCanvasStore.getState();
      if (canvas.selection.includes(id)) {
        canvas.setSelection(canvas.selection.filter((s) => s !== id));
      }
      return true;
    };
    return {
      ...base,
      dropsCommit: (id, text) => base.has(id) && isBlankText(text),
      wentThisPress: () => {
        const went = wentInRef.current === pressRef.current;
        wentInRef.current = -1;
        return went;
      },
      settle,
    };
  });

  useEffect(() => () => fresh.clear(), [boardId, fresh]);

  useEffect(() => {
    const onPress = () => {
      pressRef.current += 1;
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("keydown", onPress, true);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("keydown", onPress, true);
    };
  }, []);

  const prevRef = useRef(editingObjectId);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = editingObjectId;
    if (prev === null || prev === editingObjectId) return;
    fresh.settle(prev);
  }, [editingObjectId, fresh]);

  return fresh;
}
