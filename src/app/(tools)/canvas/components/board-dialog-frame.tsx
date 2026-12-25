"use client";

import type { ReactNode, RefObject } from "react";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { cn } from "@/lib/utils";
import { BOARD_Z } from "../lib/layers";
import { useBackdropClose } from "../hooks/use-backdrop-close";
import { CanvasSheet } from "./canvas-sheet";

/**
 * Where the site's top bar ends: its height (globals.css), 0 where a page has
 * none, under the app's notices (components/layout/shell-notices). A dialog's
 * backdrop starts there, or the bar would cover a tall one's close button.
 */
export const HEADER_END = "calc(var(--shell-notice-h, 0px) + var(--header-h, 0px))";
/** The tallest a dialog's box is in the room left, with its backdrop's padding (p-3). */
export const DIALOG_MAX_H = `calc(100dvh - ${HEADER_END} - 1.5rem)`;

/**
 * The frame of the board's own dialogs (Share, Import, Templates): a
 * centred dialog over a backdrop on wider screens, as they always were,
 * and a full sheet on a compact board (CanvasSheet), which stops above
 * Amr's band, keeps him in reach and closes on a swipe down. The dialog's
 * own close button hides on a compact board (`compact-board:hidden`),
 * where the sheet's header has one. A short one (Send to…) can be a half
 * sheet there (`compactSize`), and keep its buttons in reach under its
 * scrolling list (`footer`, the sheet's pinned footer).
 */
export function BoardDialogFrame({
  label,
  title,
  closeLabel,
  onClose,
  dialogRef,
  className,
  compactSize = "full",
  footer,
  layer = BOARD_Z.modal,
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
  /** The sheet's size on a compact board. */
  compactSize?: "half" | "full";
  /**
   * Buttons after the body, always in view: on a compact board the sheet's
   * pinned footer, on wider screens under the body, which scrolls instead
   * of the box (so `className` leaves overflow to it).
   */
  footer?: ReactNode;
  /**
   * The backdrop's layer on wider screens. `modal` for a dialog rendered in
   * place, in the tool page (`isolate`, under Amr and the header whatever
   * its value); one in the board's portal host, at <body> level, passes
   * BOARD_Z.boardDialog, or its backdrop would cover Amr.
   */
  layer?: string;
  children: ReactNode;
}) {
  const compact = useCompactBoard();
  const backdrop = useBackdropClose(onClose);
  if (compact) {
    return (
      <CanvasSheet
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        size={compactSize}
        title={title}
        label={label}
        closeLabel={closeLabel}
        bodyClassName="p-4"
        footer={footer}
      >
        {children}
      </CanvasSheet>
    );
  }
  return (
    // Backdrop: clicking outside the panel closes (Esc does the same from
    // the keyboard). The dialog role sits on the panel itself.
    //
    // It starts below the site's top bar (HEADER_END, 0 on a guest's
    // board), and the panel is no taller than the room left. The tool
    // page is `isolate`, so this backdrop stacks under that bar whatever
    // its z-index: a panel as tall as the window (the template gallery)
    // had its close button under the bar, where a click hit the bar.
    <div
      role="presentation"
      className={`fixed inset-0 ${layer} flex items-center justify-center bg-bg/80 backdrop-blur-sm p-3`}
      style={{ top: HEADER_END }}
      {...backdrop}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        ref={dialogRef}
        className={footer ? cn(className, "flex flex-col") : className}
        style={{ maxHeight: DIALOG_MAX_H }}
      >
        {footer ? (
          <>
            {/* The body scrolls and the buttons stay in view under it, as a
                long preview would push them below the fold. Its 4 px into the
                box's padding keep a focus ring at its sides from being cut. */}
            <div
              data-dialog-body=""
              className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain-strict px-1"
            >
              {children}
            </div>
            {footer}
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
