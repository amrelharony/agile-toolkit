"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";
import type { UndoToken } from "../use-undo-stack";

/** Offers an Undo for the step `token` names, in a toast saying `label`. */
export type OfferUndo = (label: string, token: UndoToken | null) => void;

/**
 * "Deleted 3 objects · Undo": a toast after an edit that's easy to make by
 * mistake and hard to spot (Delete, Cut, a finger's move of several
 * objects), above a compact board's bottom row (the toaster keeps over
 * --board-chrome-bottom).
 *
 * Its Undo takes the edit back only while it is still the board's newest
 * step (`isTopSnapshot`): after a newer edit, an undo would take back that
 * one instead, so the toast's Undo then does nothing. A step that is
 * already not the newest gets no toast at all. Its toasts close as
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
    const id: string | number | undefined = undoable({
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
  }, []);
}
