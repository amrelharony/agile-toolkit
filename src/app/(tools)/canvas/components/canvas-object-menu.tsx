"use client";

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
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
import type { Vec2 } from "@/lib/geometry/bbox";
import { isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import type { CanvasObjectActions } from "../hooks/use-canvas-shortcuts";
import { useTableEdit } from "../hooks/use-table-edit";
import { isCanvasLongPress } from "../hooks/use-canvas-touch-gestures";
import {
  availableGroups,
  selectionMenuOptions,
  objectMenuFacts,
  objectMenuGroups,
  useSelectionActions,
  type ObjectMenuGroup,
} from "../hooks/use-selection-actions";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { useBoardPortal } from "./board-portal-host";
import { BOARD_Z } from "../lib/layers";
import { objectIdOf } from "../lib/board-hit-test";
import { isRightClickMenuEvent } from "../lib/secondary-click";
import { OBJECT_MENU_ITEM, ObjectMenuGroups } from "./object-menu-rows";

/**
 * How the board opens the menu from the keyboard (Shift+F10, the Menu
 * key): at a point on screen, by the selection (on a compact board, the
 * More sheet in its place, onCompactMenu). `expectContextMenu` is for
 * when the board menu opened instead: the browser's own `contextmenu`
 * that follows the key is then let go by, without opening anything.
 */
export interface ObjectMenuApi {
  openAt: (at: { clientX: number; clientY: number }) => void;
  expectContextMenu: () => void;
}

interface CanvasObjectMenuProps {
  /** The board viewport the long-press `contextmenu` bubbles to. */
  viewportRef: RefObject<HTMLDivElement | null>;
  /** The board's own shortcut handlers (see useCanvasShortcuts). */
  actions: CanvasObjectActions;
  /** Read when a long-press or a right-click lands: true when there's a
   * selection to act on and nothing else owns the gesture (select tool,
   * no editor open). */
  canOpen: () => boolean;
  /** Every selected object is locked, so the lock item reads "Unlock". */
  allLocked: boolean;
  /** The selected objects: which rows the menu has (objectMenuGroups). */
  selected?: readonly WhiteboardObject[];
  /** A viewer or a commenter: only the rows that change nothing. */
  readOnly?: boolean;
  /** Runs as the menu opens (the caller ends the drag the press began). */
  onOpen?: () => void;
  /**
   * On a compact board, opens the selection's More sheet in place of this
   * menu: for a long-press, and for a mouse's right-click on an object
   * (after onOpen). Left out, a compact board opens the menu as any other.
   */
  onCompactMenu?: () => void;
  /**
   * A mouse's right-click on bare board, on a wider board: opens the
   * board menu there and returns true, or returns false to leave the
   * browser's own menu.
   */
  onBoardMenu?: (e: MouseEvent) => boolean;
  /** Screen to board coordinates: a right-click's Paste here lands there. */
  toWorld?: (clientX: number, clientY: number) => Vec2;
  /** Filled with the menu's keyboard opener (ObjectMenuApi). */
  apiRef?: MutableRefObject<ObjectMenuApi | null>;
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

/** A touch row, a separator between groups, and the menu's padding. */
const ROW_H = 44;
const SEPARATOR_H = 9;
const MENU_PADDING = 17;

/**
 * The menu's height with 44 px touch rows: one row per action, one for a
 * group under a row of its own (Arrange ▸) or side by side in one (the
 * stamps), a separator between groups,
 * and `extra` (a connector's or a table's rows).
 */
export function objectMenuHeight(groups: readonly ObjectMenuGroup[], extra = 0): number {
  const rows = groups.reduce((n, g) => n + (g.submenu || g.inline ? 1 : g.ids.length), 0);
  return rows * ROW_H + Math.max(groups.length - 1, 0) * SEPARATOR_H + MENU_PADDING + extra;
}

/** A connector's two Reconnect rows and their separator. */
const CONNECTOR_ROWS_H = 2 * ROW_H + SEPARATOR_H;
/** A table's six rows, the width's label over its two, and their separator. */
const TABLE_ROWS_H = 6 * ROW_H + 32 + SEPARATOR_H;

/** The menu for one unlocked, ungrouped object: its usual height. */
export const TOUCH_MENU_HEIGHT = objectMenuHeight(
  objectMenuGroups({
    readOnly: false,
    allLocked: false,
    canGroup: false,
    canUngroup: false,
    hasLink: false,
  })
);
/** With a connector's two Reconnect rows and their separator. */
export const CONNECTOR_MENU_HEIGHT = TOUCH_MENU_HEIGHT + CONNECTOR_ROWS_H;
/** With a table's six rows, the width's label over its two, and their separator. */
export const TABLE_MENU_HEIGHT = TOUCH_MENU_HEIGHT + TABLE_ROWS_H;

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
      className={OBJECT_MENU_ITEM}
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
 * Where a right-click keeps the browser's own menu: a field or a text
 * being edited (its spelling, Paste), an embed's frame (its page's own
 * menu), and the board's bars, which are controls rather than board.
 */
export function keepsBrowserMenu(target: EventTarget | null): boolean {
  if (isTextEntryTarget(target)) return true;
  if (typeof Element === "undefined" || !(target instanceof Element)) return false;
  return !!target.closest("iframe, input, textarea, [contenteditable='true'], [data-board-bar]");
}

/** Bare board: the viewport, its grid, or a part marked empty. */
function isBareBoard(target: EventTarget | null, viewport: HTMLElement): boolean {
  return (
    target === viewport ||
    target === viewport.firstChild ||
    (target instanceof Element && target.hasAttribute("data-canvas-empty"))
  );
}

/** How the menu was opened: a finger's hold, or a mouse or a key. */
type OpenedBy = "touch" | "pointer";

/**
 * The selection's menu, the one list of what can be done to it, wherever
 * it's asked for:
 *
 *  - A finger held on an object selects it (the pointer machine) and,
 *    after the hold, use-canvas-touch-gestures dispatches a marked
 *    `contextmenu` at the touch point; the menu opens there, above the
 *    finger.
 *  - A mouse's right-click on an object (its press selected it) opens it
 *    at the pointer, with each row's key printed at its end; on bare board
 *    the board menu opens instead (onBoardMenu). Shift+right-click, a
 *    field or an editor, an embed and the board's bars keep the
 *    browser's own menu. A pen's right-click and a Mac's Ctrl+click are
 *    one too; a touch screen's own long-press menu event is not
 *    (lib/secondary-click).
 *  - Shift+F10 or the Menu key opens it by the selection (apiRef).
 *
 * The rows come from objectMenuGroups and useSelectionActions: each runs
 * the same handler as its key. A connector's menu adds Reconnect start
 * and end (`reconnect`); a table's, its rows, columns and column widths
 * (`table`). On a compact board the selection bar's More sheet opens
 * instead (onCompactMenu), which has these actions and the rest.
 */
export function CanvasObjectMenu({
  viewportRef,
  actions,
  canOpen,
  allLocked,
  selected = [],
  readOnly = false,
  onOpen,
  onCompactMenu,
  onBoardMenu,
  toWorld,
  apiRef,
  reconnect,
  table,
  patchTable,
}: CanvasObjectMenuProps) {
  // Where the menu is anchored, in viewport px, where it was asked for on
  // the screen (its clientY and the screen's height), how, and where on
  // the board (Paste here); null until it first opens. Kept as it closes:
  // Radix plays the menu's way out after `open` goes false, and an anchor
  // back at 0,0 sent the closing menu to the board's corner, its Paste
  // here renamed Paste.
  const [at, setAt] = useState<{
    x: number;
    y: number;
    clientY: number;
    screenH: number;
    by: OpenedBy;
    world: Vec2 | null;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const items = useSelectionActions(actions, {
    allLocked,
    pasteAt: at?.world ?? null,
    ...selectionMenuOptions(selected),
  });
  const groups = availableGroups(objectMenuGroups(objectMenuFacts(selected, readOnly)), items);
  const host = useBoardPortal();
  const showReconnect = !readOnly && !!reconnect;
  const tableRows = !readOnly && !!table && !!patchTable;
  const menuHeight = objectMenuHeight(
    groups,
    (showReconnect ? CONNECTOR_ROWS_H : 0) + (tableRows ? TABLE_ROWS_H : 0)
  );
  // The side from the menu's height as it renders, not as the hold's
  // listener last saw it: a hold that selects what it's on (a table or a
  // connector whose press was the board's) opens the menu before the
  // board renders with that selection's rows.
  const side = at ? objectMenuSide(at.clientY, at.screenH, menuHeight) : "top";
  // When a key opened a menu: the browser's own `contextmenu` that the
  // Menu key (or Shift+F10) sends after it is let go by.
  const keyOpenedAtRef = useRef(-Infinity);

  const latest = useRef({ canOpen, onOpen, onCompactMenu, onBoardMenu, toWorld });
  latest.current = { canOpen, onOpen, onCompactMenu, onBoardMenu, toWorld };

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const openAt = (clientX: number, clientY: number, by: OpenedBy, world: Vec2 | null) => {
      const rect = el.getBoundingClientRect();
      setAt({
        x: clientX - rect.left,
        y: clientY - rect.top,
        clientY,
        screenH: window.innerHeight,
        by,
        world,
      });
      setOpen(true);
      latest.current.onOpen?.();
    };
    if (apiRef) {
      apiRef.current = {
        openAt: ({ clientX, clientY }) => {
          keyOpenedAtRef.current = performance.now();
          // A compact board's More sheet, as for a right-click there: this
          // menu is hidden on one.
          const { onOpen, onCompactMenu } = latest.current;
          if (onCompactMenu && isCompactBoardViewport()) {
            onOpen?.();
            onCompactMenu();
            return;
          }
          openAt(clientX, clientY, "pointer", null);
        },
        expectContextMenu: () => {
          keyOpenedAtRef.current = performance.now();
        },
      };
    }
    // The key's own menu event, which the browser sends after it (on
    // Windows, as the Menu key comes up): the menu it opened is open
    // already. It goes to what has focus by then, the menu (in the board's
    // portal host, outside the viewport) or the More sheet, so it's caught
    // on its way down from the document. A press since is a right-click
    // of its own.
    const onKeyMenuEvent = (e: MouseEvent) => {
      if (isCanvasLongPress(e) || performance.now() - keyOpenedAtRef.current >= 800) return;
      keyOpenedAtRef.current = -Infinity;
      e.preventDefault();
      e.stopPropagation();
    };
    const onPress = () => {
      keyOpenedAtRef.current = -Infinity;
    };
    const onContextMenu = (e: MouseEvent) => {
      const { canOpen, onOpen, onCompactMenu, onBoardMenu, toWorld } = latest.current;
      const longPress = isCanvasLongPress(e);
      // A touch screen's own long-press menu event: the board's hold sends
      // its marked one when it's held long enough, and this one would open
      // a mouse's menu under the finger, or open one again.
      if (!longPress && !isRightClickMenuEvent(e)) return;
      if (onCompactMenu && isCompactBoardViewport()) {
        // A right-click on bare board keeps the browser's menu.
        if ((!longPress && objectIdOf(e.target) === null) || !canOpen()) return;
        e.preventDefault();
        onOpen?.();
        onCompactMenu();
        return;
      }
      if (longPress) {
        if (!canOpen()) return;
        e.preventDefault();
        openAt(e.clientX, e.clientY, "touch", toWorld?.(e.clientX, e.clientY) ?? null);
        return;
      }
      // A mouse's right-click: Shift, a field, an editor, an embed or a
      // bar keep the browser's menu.
      if (e.shiftKey || keepsBrowserMenu(e.target)) return;
      if (objectIdOf(e.target) !== null) {
        if (!canOpen()) return;
        e.preventDefault();
        openAt(e.clientX, e.clientY, "pointer", toWorld?.(e.clientX, e.clientY) ?? null);
        return;
      }
      if (isBareBoard(e.target, el) && onBoardMenu?.(e)) e.preventDefault();
    };
    el.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("contextmenu", onKeyMenuEvent, true);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      el.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("contextmenu", onKeyMenuEvent, true);
      document.removeEventListener("pointerdown", onPress, true);
      if (apiRef) apiRef.current = null;
    };
  }, [viewportRef, apiRef]);

  const byPointer = at?.by === "pointer";
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (!next) setOpen(false);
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
        // A compact board's More sheet stands in for it (an editor's).
        className={onCompactMenu ? "min-w-[14rem] compact-board:!hidden" : "min-w-[14rem]"}
        // A mouse's or a key's: below and right of the point, as a
        // desktop menu opens. A finger's: above it, so the hand doesn't
        // hide it (flips below near the top edge); beside it on a short
        // screen (objectMenuSide).
        side={byPointer ? "bottom" : side}
        align={byPointer ? "start" : "center"}
        sideOffset={byPointer ? 2 : 12}
        collisionPadding={8}
        // Taps after a long-press can move focus to the board; only an
        // outside press, Esc or a pick should close the menu.
        onFocusOutside={(e) => e.preventDefault()}
        // Back to the board, not the invisible anchor, so its shortcuts
        // stay live for anyone with a keyboard attached. Unless a row
        // opened something that took focus (Dot vote…'s sheet): Radix
        // moves focus after the row has run, and would pull it out.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const active = document.activeElement;
          if (!active || active === document.body) {
            viewportRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        <ObjectMenuGroups groups={groups.filter((g) => g.id !== "delete")} items={items} />
        {showReconnect && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={OBJECT_MENU_ITEM} onSelect={() => reconnect?.("from")}>
              <ArrowLeftToLine aria-hidden="true" />
              Reconnect start
            </DropdownMenuItem>
            <DropdownMenuItem className={OBJECT_MENU_ITEM} onSelect={() => reconnect?.("to")}>
              <ArrowRightToLine aria-hidden="true" />
              Reconnect end
            </DropdownMenuItem>
          </>
        )}
        {tableRows && table && patchTable && <TableItems table={table} patch={patchTable} />}
        {groups.some((g) => g.id === "delete") && (
          <>
            <DropdownMenuSeparator />
            <ObjectMenuGroups groups={groups.filter((g) => g.id === "delete")} items={items} />
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
