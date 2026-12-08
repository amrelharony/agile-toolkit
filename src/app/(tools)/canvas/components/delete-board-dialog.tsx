"use client";

import { AlertDialog } from "@/components/ui/alert-dialog";
import { useBoardPortal } from "./board-portal-host";

/**
 * "Delete this board?", on every screen size. The board toolbar's old
 * press-twice trash armed on the first press and deleted on a second
 * within 3 s, with only a tint and a hidden status to say so: a phone's
 * double tap deleted a board outright. Now the delete waits for an
 * answer, as the Board menus (the desktop dropdown, the phone's sheet)
 * ask it. Portalled into the board's host so it keeps the board's theme.
 */
export function DeleteBoardDialog({
  open,
  onOpenChange,
  boardName,
  onConfirm,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boardName: string;
  onConfirm: () => void;
  /** Where focus goes once it closes (the menu that asked has gone). */
  returnFocus?: () => HTMLElement | null | undefined;
}) {
  const host = useBoardPortal();
  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete "${boardName}"?`}
      description="The board and everything on it are deleted. This can't be undone."
      confirmLabel="Delete board"
      destructive
      onConfirm={onConfirm}
      returnFocus={returnFocus}
      container={host ?? undefined}
    />
  );
}

/** Focus for after a board menu's dialog: the board itself. */
export function focusBoard(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-canvas-board]");
}
