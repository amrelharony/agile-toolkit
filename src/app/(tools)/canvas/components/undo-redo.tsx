"use client";

import { Redo2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { useUndoAvailability } from "../use-undo-stack";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";

const BUTTON =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sub hover:text-text hover:bg-surface-deep disabled:opacity-40 disabled:hover:bg-transparent";

/**
 * A phone's Undo and Redo, 44 px each, in its board's top bar (a phone has
 * no Cmd+Z; two fingers tapped together undo too, and three redo). Greyed
 * out with nothing to undo or redo, from the board's own history. Nothing
 * for anyone who can't edit.
 */
export function UndoRedo({ boardId, className }: { boardId: string | null; className?: string }) {
  const history = useOpenCanvasActions();
  const { canUndo, canRedo } = useUndoAvailability(boardId);
  if (!history) return null;
  return (
    <span className={cn("flex shrink-0 items-center", className)}>
      <button
        type="button"
        aria-label="Undo"
        title="Undo"
        disabled={!canUndo}
        onMouseDown={keepBoardFocus}
        onClick={history.undo}
        className={BUTTON}
      >
        <Undo2 className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Redo"
        title="Redo"
        disabled={!canRedo}
        onMouseDown={keepBoardFocus}
        onClick={history.redo}
        className={BUTTON}
      >
        <Redo2 className="h-5 w-5" aria-hidden="true" />
      </button>
    </span>
  );
}
