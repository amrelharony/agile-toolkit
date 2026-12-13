"use client";

/**
 * The bar's ⋯ menu: what a compact bar (a sticky's) keeps off the bar
 * itself. Sections add rows (Font, Tags…) and the selection's actions
 * follow, from useSelectionActions, so each runs the board's own handler,
 * as its shortcut and the long-press menu do. Later rounds add their rows
 * to BAR_MENU_ACTIONS and to the sections' `menu`.
 *
 * A row can open a popover beside ⋯ (Tags…): it opens once the menu has
 * closed, as the menu otherwise takes focus back to ⋯ and the popover,
 * losing it, closes at once.
 */

import { Fragment, useRef, useState, type ReactNode, type RefObject } from "react";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BOARD_Z } from "../../lib/layers";
import type { SelectionAction, SelectionActionId } from "../../hooks/use-selection-actions";
import { useBoardPortal } from "../board-portal-host";
import { ChipButton, boardOf } from "./primitives";

/** What a menu row can ask of the menu. */
export interface BarMenuApi {
  /** Opens the popover `id` beside ⋯ once the menu has closed. */
  openPopover: (id: string) => void;
}

/** A popover a row opens: open or not, and the ⋯ button it stands beside. */
export interface BarMenuPopoverSlot {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: RefObject<HTMLButtonElement>;
}

/** A group of the menu's rows; the menu puts a separator between groups. */
export interface BarMenuGroup {
  id: string;
  render: (api: BarMenuApi) => ReactNode;
}

export interface BarMenuPopover {
  id: string;
  render: (slot: BarMenuPopoverSlot) => ReactNode;
}

/**
 * The selection's actions in the ⋯ menu, by group (a separator between),
 * after the sections' rows. Delete is set apart last, in the danger colour.
 */
export const BAR_MENU_ACTIONS: readonly (readonly SelectionActionId[])[] = [
  ["toggleLock", "bringToFront", "sendToBack", "duplicate"],
  ["delete"],
];

/** One of the selection's actions as a menu row. */
export function ActionMenuRow({ action }: { action: SelectionAction }) {
  const Icon = action.icon;
  return (
    <DropdownMenuItem
      onSelect={action.run}
      className={
        action.destructive ? "text-danger focus:bg-danger/10 focus:text-danger" : undefined
      }
    >
      <Icon aria-hidden="true" />
      {action.label}
    </DropdownMenuItem>
  );
}

/** The ⋯ button and its menu, and the popovers its rows open. */
export function BarOverflowMenu({
  groups,
  popovers = [],
}: {
  /** Only groups with rows: an empty one would leave two separators together. */
  groups: readonly BarMenuGroup[];
  popovers?: readonly BarMenuPopover[];
}) {
  const host = useBoardPortal();
  const triggerRef = useRef<HTMLButtonElement>(null);
  // The board ⋯ sits in, kept as the menu opens: a row can take ⋯ away.
  const boardRef = useRef<HTMLElement | null>(null);
  // The popover a row asked for, opened as the menu finishes closing.
  const pendingRef = useRef<string | null>(null);
  const [popover, setPopover] = useState<string | null>(null);
  const api: BarMenuApi = {
    openPopover: (id) => {
      pendingRef.current = id;
    },
  };
  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) boardRef.current = boardOf(triggerRef.current);
        }}
      >
        <DropdownMenuTrigger asChild>
          <ChipButton ref={triggerRef} label="More options" chevron={false}>
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </ChipButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          // Into the board's portal host (its theme, out of the bar's scroll).
          container={host ?? undefined}
          align="end"
          className="min-w-[11rem]"
          data-canvas-export-ignore="true"
          // Inline: cn() doesn't know the theme's named z values (see
          // CanvasObjectMenu). Radix copies it onto its positioning wrapper.
          style={{ zIndex: BOARD_Z.barPopover }}
          onCloseAutoFocus={(e) => {
            const next = pendingRef.current;
            pendingRef.current = null;
            if (next) {
              e.preventDefault();
              setPopover(next);
              return;
            }
            // Back on ⋯, as Radix does, unless the row took it away:
            // Delete empties the selection, Lock swaps ⋯ for Unlock.
            if (triggerRef.current?.isConnected) return;
            e.preventDefault();
            boardRef.current?.focus({ preventScroll: true });
          }}
        >
          {groups.map((g, i) => (
            <Fragment key={g.id}>
              {i > 0 && <DropdownMenuSeparator />}
              {g.render(api)}
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {popovers.map((p) => (
        <Fragment key={p.id}>
          {p.render({
            open: popover === p.id,
            onOpenChange: (open) => setPopover(open ? p.id : null),
            anchorRef: triggerRef,
          })}
        </Fragment>
      ))}
    </>
  );
}
