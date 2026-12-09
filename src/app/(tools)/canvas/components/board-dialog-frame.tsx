"use client";

import type { ReactNode, RefObject } from "react";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { BOARD_Z } from "../lib/layers";
import { CanvasSheet } from "./canvas-sheet";

/**
 * The frame of the board's own dialogs (Share, Import, Templates): a
 * centred dialog over a backdrop on wider screens, as they always were,
 * and a full sheet on a compact board (CanvasSheet), which stops above
 * Amr's band, keeps him in reach and closes on a swipe down. The dialog's
 * own close button hides on a compact board (`compact-board:hidden`),
 * where the sheet's header has one.
 */
export function BoardDialogFrame({
  label,
  title,
  closeLabel,
  onClose,
  dialogRef,
  className,
  children,
}: {
  /** The dialog's accessible name. */
  label: string;
  /** The sheet's visible title on a compact board. */
  title: ReactNode;
  /** The sheet's close button's name. */
  closeLabel: string;
  onClose: () => void;
  /** The dialog box (for its focus trap) on wider screens. */
  dialogRef: RefObject<HTMLDivElement>;
  /** The dialog box's classes on wider screens. */
  className: string;
  children: ReactNode;
}) {
  const compact = useCompactBoard();
  if (compact) {
    return (
      <CanvasSheet
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        size="full"
        title={title}
        label={label}
        closeLabel={closeLabel}
        bodyClassName="p-4"
      >
        {children}
      </CanvasSheet>
    );
  }
  return (
    // Backdrop: clicking outside the panel closes (Esc does the same from
    // the keyboard). The dialog role sits on the panel itself.
    <div
      role="presentation"
      className={`fixed inset-0 ${BOARD_Z.modal} flex items-center justify-center bg-bg/80 backdrop-blur-sm p-3`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={label} ref={dialogRef} className={className}>
        {children}
      </div>
    </div>
  );
}
