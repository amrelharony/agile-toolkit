"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { toast } from "@/lib/utils/toast";
import { boardUndoable, undoNoteName } from "../lib/board-undoable";
import { dismissBoardNote, getBoardNote } from "../lib/board-note";
import { onUndoStep, type UndoToken } from "../use-undo-stack";

/** Offers an Undo for the step `token` names, in a toast saying `label`. */
export type OfferUndo = (label: string, token: UndoToken | null) => void;

/**
 * "Deleted 3 objects · Undo": a toast after an edit that's easy to make by
 * mistake and hard to spot (Delete, Cut, a finger's move of several
 * objects); on a compact board in the board's own note (lib/board-undoable).
 *
 * Its Undo takes the edit back only while it is still the board's newest
 * step (`isTopSnapshot`): after a newer edit, an undo would take back that
 * one instead, so the offer goes as the newer step is recorded: a button
 * that does nothing is worse than none. A step that is already not the
 * newest gets no toast at all. Its toasts close as
 * the board changes or the canvas goes, as a page's do on navigation
 * (undoable), since their Undo could no longer work.
 */
export function useUndoToast(params: {
  boardId: string | null;
  isTopSnapshot: (token: UndoToken | null | undefined) => boolean;
  undo: () => void;
}): OfferUndo {
  const { boardId, isTopSnapshot, undo } = params;
  const latest = useRef({ boardId, isTopSnapshot, undo });
  useLayoutEffect(() => {
    latest.current = { boardId, isTopSnapshot, undo };
  });
  const open = useRef(new Set<string | number>());
  /** The board's note with this hook's Undo, by its button's name. */
  const noted = useRef<string | null>(null);

  useEffect(
    () =>
      onUndoStep(() => {
        open.current.forEach((id) => toast.dismiss(id));
        open.current.clear();
        const note = getBoardNote();
        if (note?.action && note.action.name === noted.current) dismissBoardNote(note);
        noted.current = null;
      }),
    []
  );

  useEffect(() => {
    const ids = open.current;
    return () => {
      ids.forEach((id) => toast.dismiss(id));
      ids.clear();
    };
  }, [boardId]);

  return useCallback((label: string, token: UndoToken | null) => {
    // Already under a newer step (a drag that dropped a live card on
    // another column records the story's move after its own): its Undo
    // could never work, so none is offered.
    if (token == null || !latest.current.isTopSnapshot(token)) return;
    const board = latest.current.boardId;
    const id: string | number | undefined = boardUndoable({
      label,
      // Already made: the toast only offers to take it back.
      apply: () => {},
      revert: () => {
        if (id !== undefined) open.current.delete(id);
        const now = latest.current;
        if (now.boardId !== board || !now.isTopSnapshot(token)) return;
        now.undo();
      },
    });
    if (id !== undefined) open.current.add(id);
    else noted.current = undoNoteName(label);
  }, []);
}
