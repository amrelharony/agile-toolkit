"use client";

/**
 * The bar's ⋯ menu. A compact bar (a sticky's) keeps some sections off the
 * bar itself, as rows here (Font, Tags…); every bar's then lists the
 * selection's actions, the object menu's own list (objectMenuGroups), so
 * each runs the board's own handler, as its shortcut and the right-click
 * and long-press menu do.
 *
 * A row can open a popover beside ⋯ (Tags…): it opens once the menu has
 * closed, as the menu otherwise takes focus back to ⋯ and the popover,
 * losing it, closes at once. A row that opens one of the board's sheets
 * (Dot vote…) leaves focus in that sheet as the menu closes.
 */

import { Fragment, useRef, useState, type ReactNode, type RefObject } from "react";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { BOARD_Z } from "../../lib/layers";
import {
  availableGroups,
  selectionMenuOptions,
  objectMenuFacts,
  objectMenuGroups,
  useSelectionActions,
  type SelectionAction,
  type SelectionActionId,
} from "../../hooks/use-selection-actions";
import type { CanvasObjectActions } from "../../hooks/use-canvas-shortcuts";
import { useBoardChromeStore, type BoardSheetId } from "../../hooks/use-board-chrome-store";
import { useBoardPortal } from "../board-portal-host";
import { focusSheetStart } from "../canvas-sheet";
import { ObjectMenuGroupRows } from "../object-menu-rows";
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
 * The selection's actions as the ⋯ menu's groups, after any rows of the
 * bar's own: the object menu's list (objectMenuGroups, Arrange ▸ and
 * all), Delete set apart last in the danger colour. `readOnly`: a viewer's
 * or a commenter's, the rows that change nothing.
 */
export function selectionMenuGroups(
  selection: readonly WhiteboardObject[],
  items: Record<SelectionActionId, SelectionAction>,
  readOnly = false
): BarMenuGroup[] {
  return availableGroups(objectMenuGroups(objectMenuFacts(selection, readOnly)), items).map(
    (g) => ({
      id: `actions-${g.id}`,
      render: () => <ObjectMenuGroupRows group={g} items={items} />,
    })
  );
}

/**
 * ⋯ with the selection's actions only: the end of a bar that keeps all
 * its sections on the bar (any but a sticky's), so a mouse reaches the
 * same list as a right-click does. A viewer's or a commenter's
 * (`readOnly`): Open link, Copy and Zoom to selection, which a finger
 * has no other way to.
 */
export function SelectionMenuButton({
  selection,
  actions,
  allLocked,
  readOnly = false,
}: {
  selection: readonly WhiteboardObject[];
  actions: CanvasObjectActions;
  allLocked: boolean;
  readOnly?: boolean;
}) {
  const items = useSelectionActions(actions, { allLocked, ...selectionMenuOptions(selection) });
  return <BarOverflowMenu groups={selectionMenuGroups(selection, items, readOnly)} />;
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
  // The board's sheet open as the menu opened: one a row opens differs.
  const sheetRef = useRef<BoardSheetId | null>(null);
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
          if (!open) return;
          boardRef.current = boardOf(triggerRef.current);
          sheetRef.current = useBoardChromeStore.getState().sheet;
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
          className="min-w-[12rem]"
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
            // A row opened one of the board's sheets (Dot vote…): into it,
            // its own move having come while this menu held focus.
            const sheet = useBoardChromeStore.getState().sheet;
            const box =
              sheet !== null && sheet !== sheetRef.current
                ? document.querySelector<HTMLElement>('[role="dialog"][data-sheet-placement]')
                : null;
            if (box) {
              e.preventDefault();
              if (!box.contains(document.activeElement)) focusSheetStart(box);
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
