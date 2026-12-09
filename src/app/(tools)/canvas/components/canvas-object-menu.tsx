"use client";

import { useEffect, useState, type RefObject } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  FoldHorizontal,
  FoldVertical,
  Minus,
  Plus,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { WhiteboardObject, WhiteboardTable } from "@/lib/stores/workspace-types";
import type { CanvasObjectActions } from "../hooks/use-canvas-shortcuts";
import { useTableEdit } from "../hooks/use-table-edit";
import { isCanvasLongPress } from "../hooks/use-canvas-touch-gestures";
import {
  OBJECT_MENU_ACTIONS,
  useSelectionActions,
  type SelectionAction,
} from "../hooks/use-selection-actions";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { useBoardPortal } from "./board-portal-host";
import { BOARD_Z } from "../lib/layers";
import { objectIdOf } from "../lib/board-hit-test";

interface CanvasObjectMenuProps {
  /** The board viewport the long-press `contextmenu` bubbles to. */
  viewportRef: RefObject<HTMLDivElement | null>;
  /** The board's own shortcut handlers (see useCanvasShortcuts). */
  actions: CanvasObjectActions;
  /** Read when a long-press lands: true when there's a selection to act
   * on and nothing else owns the gesture (select tool, no editor open). */
  canOpen: () => boolean;
  /** Every selected object is locked, so the lock item reads "Unlock". */
  allLocked: boolean;
  /** Runs as the menu opens (the caller ends the drag the press began). */
  onOpen?: () => void;
  /**
   * On a compact board, opens the selection's More sheet in place of this
   * menu: for a long-press, and for a mouse's right-click on an object
   * (after onOpen). Left out, a compact board opens the menu as any other.
   */
  onCompactMenu?: () => void;
  /**
   * With one connector selected: Reconnect start ("from") or end ("to"),
   * which then waits for a tap on the object that end goes to.
   */
  reconnect?: (end: "from" | "to") => void;
  /**
   * With one table selected: it, and how its rows, columns and column
   * widths change (one undo step each). A tablet finger's way to them, as
   * the More sheet's Table group is a phone's.
   */
  table?: WhiteboardTable;
  patchTable?: (patch: Partial<WhiteboardObject>) => void;
}

/** Touch rows reach 44 px; desktop never opens this menu. */
const ITEM = "pointer-coarse:min-h-11";
/** Delete, set apart in the danger colour. */
const DESTRUCTIVE_ITEM = `${ITEM} text-danger focus:bg-danger/10 focus:text-danger`;

function MenuItem({ action }: { action: SelectionAction }) {
  const Icon = action.icon;
  return (
    <DropdownMenuItem
      className={action.destructive ? DESTRUCTIVE_ITEM : ITEM}
      onSelect={action.run}
    >
      <Icon aria-hidden="true" />
      {action.label}
    </DropdownMenuItem>
  );
}

/** The menu's height with 44 px rows: six rows, a separator, padding. */
export const TOUCH_MENU_HEIGHT = 290;
/** With a connector's two Reconnect rows and their separator. */
export const CONNECTOR_MENU_HEIGHT = TOUCH_MENU_HEIGHT + 2 * 44 + 9;
/** With a table's six rows, the width's label over its two, and their separator. */
export const TABLE_MENU_HEIGHT = TOUCH_MENU_HEIGHT + 6 * 44 + 32 + 9;

/**
 * A table's rows, columns and column widths: the More sheet's Table group
 * (useTableEdit), as menu rows. Taken one after another as that group's
 * are, so a pick leaves the menu open. The widths are the column of the
 * cell the finger held (useCanvasStore.tableCell), the first before one.
 */
function TableItems({
  table,
  patch,
}: {
  table: WhiteboardTable;
  patch: (patch: Partial<WhiteboardObject>) => void;
}) {
  const t = useTableEdit(table);
  const n = t.col + 1;
  const row = (label: string, Icon: LucideIcon, change: Partial<WhiteboardObject> | null) => (
    <DropdownMenuItem
      className={ITEM}
      disabled={!change}
      onSelect={(e) => {
        e.preventDefault();
        if (change) patch(change);
      }}
    >
      <Icon aria-hidden="true" />
      {label}
    </DropdownMenuItem>
  );
  return (
    <>
      <DropdownMenuSeparator />
      {row("Add row", BetweenHorizontalEnd, t.addRow)}
      {row("Remove last row", FoldVertical, t.removeRow)}
      {row("Add column", BetweenVerticalEnd, t.addColumn)}
      {row("Remove last column", FoldHorizontal, t.removeColumn)}
      {t.numCols > 1 && (
        <>
          <DropdownMenuLabel aria-live="polite" className="font-normal text-sub">
            Column {n} width: {t.width}%
          </DropdownMenuLabel>
          {row(`Make column ${n} narrower`, Minus, t.narrower)}
          {row(`Make column ${n} wider`, Plus, t.wider)}
        </>
      )}
    </>
  );
}
/** The gap to the finger (sideOffset) plus the collision padding. */
const MENU_GAP = 12 + 8;

/**
 * Which side of the finger the menu opens on. Above it, so the hand
 * doesn't hide it, whenever the whole menu fits above or below (Radix
 * flips top to bottom by itself). On a short board, such as a tablet's
 * with a table's longer menu, it fits neither way and would scroll with
 * Delete out of view, so it opens beside the finger instead: Radix slides
 * it up or down to fit and flips it to the left near the right edge.
 */
export function objectMenuSide(
  clientY: number,
  viewportHeight: number,
  menuHeight: number = TOUCH_MENU_HEIGHT
): "top" | "right" {
  const room = Math.max(clientY, viewportHeight - clientY) - MENU_GAP;
  return room >= menuHeight ? "top" : "right";
}

/**
 * The long-press menu for the selection on touch screens. A finger held
 * on an object selects it (the pointer machine) and, after the hold,
 * use-canvas-touch-gestures dispatches a marked `contextmenu` at the
 * touch point; this opens a menu there with the actions a keyboard user
 * reaches by shortcut. Every item calls the same handler as its key; the
 * items and their labels come from useSelectionActions. A connector's
 * menu adds Reconnect start and end (`reconnect`); a table's, its rows,
 * columns and column widths (`table`).
 *
 * A mouse right-click isn't marked, so it keeps the browser's own menu
 * and desktop behaves exactly as before. On a compact board both open
 * the selection bar's More sheet instead (onCompactMenu), which has
 * these actions and the rest.
 */
export function CanvasObjectMenu({
  viewportRef,
  actions,
  canOpen,
  allLocked,
  onOpen,
  onCompactMenu,
  reconnect,
  table,
  patchTable,
}: CanvasObjectMenuProps) {
  // Where the menu is anchored, in viewport px, and where the finger was
  // held on the screen (its clientY and the screen's height); null while
  // closed.
  const [at, setAt] = useState<{ x: number; y: number; clientY: number; screenH: number } | null>(
    null
  );
  const items = useSelectionActions(actions, { allLocked });
  const menu = OBJECT_MENU_ACTIONS.map((id) => items[id]);
  const host = useBoardPortal();
  const tableRows = !!table && !!patchTable;
  const menuHeight = reconnect
    ? CONNECTOR_MENU_HEIGHT
    : tableRows
      ? TABLE_MENU_HEIGHT
      : TOUCH_MENU_HEIGHT;
  // The side from the menu's height as it renders, not as the hold's
  // listener last saw it: a hold that selects what it's on (a table or a
  // connector whose press was the board's) opens the menu before the
  // board renders with that selection's rows.
  const side = at ? objectMenuSide(at.clientY, at.screenH, menuHeight) : "top";

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onContextMenu = (e: MouseEvent) => {
      const longPress = isCanvasLongPress(e);
      if (onCompactMenu && isCompactBoardViewport()) {
        // A right-click on bare board keeps the browser's menu.
        if ((!longPress && objectIdOf(e.target) === null) || !canOpen()) return;
        e.preventDefault();
        onOpen?.();
        onCompactMenu();
        return;
      }
      if (!longPress || !canOpen()) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      setAt({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        clientY: e.clientY,
        screenH: window.innerHeight,
      });
      onOpen?.();
    };
    el.addEventListener("contextmenu", onContextMenu);
    return () => el.removeEventListener("contextmenu", onContextMenu);
  }, [viewportRef, canOpen, onOpen, onCompactMenu]);

  return (
    <DropdownMenu
      open={at !== null}
      onOpenChange={(open) => {
        if (!open) setAt(null);
      }}
      // Non-modal: the finger that opened it is still down, captured by
      // the board; a modal menu's `pointer-events: none` on <body> could
      // swallow that finger's pointerup and leave the gesture hanging.
      modal={false}
    >
      <DropdownMenuTrigger asChild>
        {/* Anchor only: a 1 px point at the touch, never pressed itself. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          // Names the menu too (Radix labels the content by its trigger).
          aria-label="Object actions"
          data-canvas-export-ignore="true"
          className="pointer-events-none absolute h-px w-px opacity-0"
          style={{ left: at?.x ?? 0, top: at?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        // Into the board's portal host (its theme, out of the viewport).
        container={host ?? undefined}
        // Over the board's own layers, not under them. Inline: cn() doesn't
        // know the theme's named z values, so a class would sit beside
        // the menu's z-modal and win only by stylesheet order. Radix
        // copies this onto its positioning wrapper.
        style={{ zIndex: BOARD_Z.objectMenu }}
        // A compact board's More sheet stands in for it.
        className="compact-board:!hidden"
        // Above the finger, so the hand doesn't hide it (flips below near
        // the top edge); beside it on a short screen (objectMenuSide).
        side={side}
        align="center"
        sideOffset={12}
        collisionPadding={8}
        // Taps after a long-press can move focus to the board; only an
        // outside press, Esc or a pick should close the menu.
        onFocusOutside={(e) => e.preventDefault()}
        // Back to the board, not the invisible anchor, so its shortcuts
        // stay live for anyone with a keyboard attached.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          viewportRef.current?.focus({ preventScroll: true });
        }}
      >
        {menu
          .filter((a) => !a.destructive)
          .map((a) => (
            <MenuItem key={a.id} action={a} />
          ))}
        {reconnect && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={ITEM} onSelect={() => reconnect("from")}>
              <ArrowLeftToLine aria-hidden="true" />
              Reconnect start
            </DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onSelect={() => reconnect("to")}>
              <ArrowRightToLine aria-hidden="true" />
              Reconnect end
            </DropdownMenuItem>
          </>
        )}
        {table && patchTable && <TableItems table={table} patch={patchTable} />}
        <DropdownMenuSeparator />
        {menu
          .filter((a) => a.destructive)
          .map((a) => (
            <MenuItem key={a.id} action={a} />
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
