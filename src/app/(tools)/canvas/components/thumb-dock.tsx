"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { LayoutGrid, Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AmrSide } from "@/components/agent/mascot/amr-geometry";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { useBoardChromeStore, type BoardSheetId } from "../hooks/use-board-chrome-store";
import {
  DOCK_COLUMN_ATTR,
  DOCK_ROW_ATTR,
  DOCK_ROW_HIDDEN_ATTR,
  dockColumnRoomVar,
} from "../hooks/use-board-bottom-row";
import { useBottomBarFocus } from "../hooks/use-bottom-bar-focus";
import { BOARD_Z } from "../lib/layers";
import { PEN_KIT, isCreationTool, isPenKitTool, toolDef } from "../lib/tool-catalog";
import type { DockSlotId } from "../lib/thumb-dock-layout";
import { PenPeekSheet, StickyPeekSheet, ToolsSheet } from "./tools-sheet";

/**
 * When each droppable slot shows: from the dock's container width in
 * lib/thumb-dock-layout's DOCK_SHOW_FROM (Text with all five slots, Pen
 * with four, Sticky with three), written out so the content scan sees
 * them. A dropped tool is still in Tools.
 */
export const DOCK_SLOT_SHOW: Readonly<Record<"text" | "freehand" | "sticky", string>> = {
  text: "hidden @[14.875rem]:flex",
  freehand: "hidden @[12rem]:flex",
  sticky: "hidden @[9.125rem]:flex",
};

/**
 * The same as a column (a landscape board): from the stage's height in
 * lib/thumb-dock-layout's DOCK_COLUMN_SHOW_FROM, by the stage's own height
 * queries (`board-from-`).
 */
export const DOCK_COLUMN_SHOW: Readonly<Record<"text" | "freehand" | "sticky", string>> = {
  text: "hidden board-from-[19.125rem]:flex",
  freehand: "hidden board-from-[16.25rem]:flex",
  sticky: "hidden board-from-[13.375rem]:flex",
};

/**
 * A dock slot: its icon over its name, in rem, so it grows with the text
 * size (lib/thumb-dock-layout's DOCK_SLOT_H_REM tall). On a short
 * landscape board (a phone on its side, about 330 px tall or less: the
 * stage's own query, `board-short:`) the names go, leaving a 44 px square
 * named by its aria-label.
 */
const SLOT =
  "h-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-accent board-short:h-11";
/** An editor's slot: 44 px wide, as lib/thumb-dock-layout counts it. */
const SLOT_W = "w-11";
/** A commenter's two slots: as wide as "Comment" needs, 44 px at least. */
const SLOT_W_WIDE = "min-w-11 px-1.5";
/** A slot's name, under its icon (the slot's aria-label says it too). */
const SLOT_NAME = "text-xs leading-none whitespace-nowrap board-short:hidden";
const SLOT_ON = "bg-accent/20 text-accent";
const SLOT_OFF = "text-sub hover:text-text hover:bg-surface-deep";
/** A dock slot's classes, for the bar that takes the dock's place (selection-action-bar). */
export const DOCK_SLOT_CLASSES = {
  slot: SLOT,
  width: SLOT_W,
  name: SLOT_NAME,
  on: SLOT_ON,
  off: SLOT_OFF,
} as const;
/**
 * On a compact board's stage (and the guest's board box): a size container
 * named `board`, which the `board-short:` and `board-from-` variants query
 * (tailwind.config.ts), so the dock and the edit bar follow the board's own
 * height. Its size is the page's to give (a fill height, a flex share),
 * never its content's, so containing it changes nothing else.
 */
export const BOARD_SIZE_CONTAINER =
  "compact-board:[container-type:size] compact-board:[container-name:board]";

/** The dock's and the pill's bar. */
export const BOTTOM_BAR =
  "pointer-events-auto flex items-center gap-0.5 rounded-xl border border-border bg-surface/95 p-1 shadow-lg backdrop-blur-sm";
/**
 * The dock as a column, standing on the row's bottom edge (the board's,
 * 0.5rem up) and reaching up: out of the row's flow, so the pill keeps
 * the row to itself, and its slots as wide as the widest.
 */
export const DOCK_COLUMN = "absolute bottom-0 flex-col items-stretch";

/** What the row tells the dock in it: a column or a row, and Amr's side. */
interface BottomRowShape {
  column: boolean;
  side: AmrSide | null;
}
const BottomRowContext = createContext<BottomRowShape>({ column: false, side: null });

/** The tools the dock has a slot for: the Pen's holds its whole kit (PEN_KIT). */
const DOCK_TOOLS: ReadonlySet<CanvasTool> = new Set<CanvasTool>([
  "select",
  "sticky",
  "text",
  ...PEN_KIT,
]);

/**
 * A compact board's bottom row: the thumb dock and the utility pill, along
 * the board's bottom edge. It stops at Amr's reserve on his side (the
 * stage's --board-amr-reserve, lib/amr-reserve), so he never stands over
 * it or steps aside for it; mirrored when he is parked bottom-left, and
 * the board's full width when he's at the top or not on the page. With
 * too little room beside him (large text) it goes up over his spot. The
 * stage publishes the box (useBoardBottomRow's --board-row-*). The dock
 * comes first; the pill goes at the end by him, on the same line where
 * both fit, else on a line above (flex-wrap-reverse). The row is the
 * dock's container, so the slots that show follow its width.
 *
 * On a landscape board (`column`) the dock is a column instead, on the
 * side away from Amr (the left with no Amr), standing on the board's
 * bottom edge, and the row is the pill's: the stage moves the row's edge
 * on that side past the column (useBoardBottomRow's dockColumnRoomVar),
 * and the column steps back out to the board's edge by as much.
 */
export function BoardBottomRow({
  side,
  column = false,
  hidden = false,
  children,
}: {
  /** The side Amr stands at (useBoardBottomRow's `side`), or null. */
  side: AmrSide | null;
  /** The dock is a column (useBoardBottomRow's `column`). */
  column?: boolean;
  /**
   * Something stands in for it (the selection's Style peek, or the edit
   * bar while text is edited): out of view, still mounted, so focus goes
   * back to the slot that opened the peek as it closes. Marked, so the
   * room it takes is measured again as it comes back (useBoardBottomRow),
   * and not while it's gone.
   */
  hidden?: boolean;
  children: ReactNode;
}) {
  const shape = useMemo(() => ({ column, side }), [column, side]);
  return (
    <BottomRowContext.Provider value={shape}>
      <div
        {...{ [DOCK_ROW_ATTR]: "" }}
        {...{ [DOCK_ROW_HIDDEN_ATTR]: hidden ? "" : undefined }}
        data-amr-side={side ?? "none"}
        data-canvas-export-ignore="true"
        className={cn(
          "@container pointer-events-none absolute flex-wrap-reverse items-end gap-2",
          hidden ? "hidden" : "flex",
          side === "left" && "flex-row-reverse",
          BOARD_Z.bottomRow
        )}
        style={ROW_BOX}
      >
        {children}
      </div>
    </BottomRowContext.Provider>
  );
}

/** The row's box, as the stage publishes it. */
const ROW_BOX: CSSProperties = {
  left: "var(--board-row-left, 0.5rem)",
  right: "var(--board-row-right, 0.5rem)",
  bottom: "var(--board-row-bottom, 0.5rem)",
};

/**
 * The thumb dock: Select, Sticky, Text, Pen and Tools, in reach of a thumb
 * (Text, then Pen, then Sticky go into Tools when the row is narrow:
 * DOCK_SLOT_SHOW). A roving toolbar, as the tool rail is: the arrows move
 * along it, past the slots the row has no room for, and each slot is still
 * a Tab stop of its own (no roving tabindex: Tab cycling on touch waits,
 * by plan). Pen stays armed between strokes; a tap on it while it's
 * armed opens its colour and width (PenPeekSheet; Tools has a way in too,
 * for when the dock has no room for Pen). The Pen's slot is its whole kit:
 * with the Highlighter, the Eraser or the Laser on, it shows that one's
 * icon, pressed, and its tap opens the same peek, where the kit's row
 * switches between them. A tap on the armed Sticky
 * its colour (StickyPeekSheet, Tools' way in again; the dot on it is the
 * colour it places).
 * The armed tool shows a lock while it's kept on. Tools opens every tool
 * (ToolsSheet); it lights up while a tool without a slot here is armed.
 *
 * A commenter gets [Pan] [Comment]: a finger pans the board, and with
 * Comment on, a tap drops a comment there. A viewer has no dock.
 */
export function ThumbDock({ commenter = false }: { commenter?: boolean }) {
  const { column } = useContext(BottomRowContext);
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  const sheet = useBoardChromeStore((s) => s.sheet);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  // "Keep tool selected" (Tools, the Sticky peek): the armed slot shows a lock.
  const kept = useBoardChromeStore((s) => s.keepToolLocked);
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  // Its sheets go with it (the board no longer compact, or presenting):
  // left open with nothing to show them, one would hold the board's one
  // sheet slot, and the AI panel couldn't come back into it.
  useEffect(
    () => () => {
      const chrome = useBoardChromeStore.getState();
      chrome.closeSheet("tools");
      chrome.closeSheet("pen");
      chrome.closeSheet("sticky");
    },
    []
  );

  if (commenter) {
    const commenting = tool === "comment";
    const pan = toolDef("hand");
    const comment = toolDef("comment");
    return (
      <Dock label="Commenting">
        <Slot
          label={pan.label}
          icon={pan.icon}
          pressed={!commenting}
          wide
          onClick={() => setTool("select")}
        />
        <Slot
          label={comment.label}
          icon={comment.icon}
          pressed={commenting}
          wide
          title={commenting ? "Stop commenting" : "Tap the board to comment"}
          onClick={() => setTool(commenting ? "select" : "comment")}
        />
      </Dock>
    );
  }

  const toolSlot = (id: Exclude<DockSlotId, "tools">) => {
    const def = toolDef(id);
    // The Pen's slot is armed with any of its kit, and shows that one.
    const kit = id === "freehand" && isPenKitTool(tool) ? tool : null;
    const armed = tool === id || kit !== null;
    // Armed, the Pen opens its colour and width and the Sticky its colour
    // (their peeks) rather than toggling off: say so, as Tools does.
    const peek = armed ? PEEKS[id] : undefined;
    const peekLabel =
      kit && kit !== "freehand" ? `Pen tools (${toolDef(kit).label} on)` : peek?.label;
    return (
      <Slot
        key={id}
        id={id}
        label={def.label}
        icon={kit ? toolDef(kit).icon : def.icon}
        pressed={armed}
        popup={peek && peekLabel ? { label: peekLabel, open: sheet === peek.sheet } : undefined}
        locked={armed && kept && isCreationTool(kit ?? id)}
        dot={id === "sticky" ? stickyColor : undefined}
        className={id === "select" ? undefined : (column ? DOCK_COLUMN_SHOW : DOCK_SLOT_SHOW)[id]}
        onClick={() => {
          if (peek) {
            if (sheet === peek.sheet) closeSheet(peek.sheet);
            else openSheet(peek.sheet);
            return;
          }
          setTool(id);
        }}
      />
    );
  };
  const toolsOpen = sheet === "tools";
  // Pan included: picked from Tools by mistake, it's why taps stop selecting.
  const elsewhere = !DOCK_TOOLS.has(tool);
  const elsewhereLocked = elsewhere && kept && isCreationTool(tool);

  return (
    <>
      <Dock label="Board tools">
        {toolSlot("select")}
        {toolSlot("sticky")}
        {toolSlot("text")}
        {toolSlot("freehand")}
        <button
          type="button"
          data-dock-slot="tools"
          aria-label={
            elsewhere
              ? `Tools (${toolDef(tool).label} on${elsewhereLocked ? ", kept selected" : ""})`
              : "Tools"
          }
          title="All tools"
          aria-haspopup="dialog"
          aria-expanded={toolsOpen}
          onMouseDown={keepBoardFocus}
          onClick={() => (toolsOpen ? closeSheet("tools") : openSheet("tools"))}
          className={cn("relative flex", SLOT, SLOT_W, toolsOpen || elsewhere ? SLOT_ON : SLOT_OFF)}
        >
          <LayoutGrid className="h-5 w-5" aria-hidden="true" />
          <span aria-hidden="true" className={SLOT_NAME}>
            Tools
          </span>
          {elsewhereLocked && <LockMark />}
        </button>
      </Dock>
      <ToolsSheet />
      <PenPeekSheet />
      <StickyPeekSheet />
    </>
  );
}

function Dock({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useBottomBarFocus(ref);
  const { column, side } = useContext(BottomRowContext);
  // A column goes on the side away from Amr.
  const edge = side === "left" ? "right" : "left";
  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={label}
      aria-orientation={column ? "vertical" : undefined}
      {...{ [ROVING_TOOLBAR_ATTR]: "" }}
      onKeyDown={(e) => {
        rovingToolbarKeyDown(e);
      }}
      data-testid="thumb-dock"
      // Fits keep above it, or beside it as a column (board-safe-rect);
      // the toasts go over it.
      data-board-chrome={column ? edge : "bottom"}
      {...{ [DOCK_COLUMN_ATTR]: column ? edge : undefined }}
      data-canvas-export-ignore="true"
      className={cn(BOTTOM_BAR, column && DOCK_COLUMN)}
      // Out to the board's edge, past the room the row keeps for it.
      style={column ? { [edge]: `calc(-1 * var(${dockColumnRoomVar(edge)}, 0px))` } : undefined}
    >
      {children}
    </div>
  );
}

/** The armed slots that open a peek of their own, and what it's called. */
const PEEKS: Partial<Record<DockSlotId, { sheet: BoardSheetId; label: string }>> = {
  freehand: { sheet: "pen", label: "Pen colour and width" },
  sticky: { sheet: "sticky", label: "Sticky colour" },
};

/** A small lock in a slot's corner: its tool stays on after each use. */
function LockMark() {
  return (
    <Lock
      aria-hidden="true"
      data-testid="dock-lock"
      className="absolute left-1 top-1 h-3 w-3"
      strokeWidth={2.5}
    />
  );
}

function Slot({
  id,
  label,
  icon: Icon,
  pressed,
  title,
  popup,
  locked = false,
  dot,
  className,
  wide = false,
  onClick,
}: {
  id?: string;
  /** Its name: shown under the icon, and its aria-label. */
  label: string;
  icon: LucideIcon;
  pressed: boolean;
  title?: string;
  /** It opens a sheet now, named `label` (its aria-label and title). */
  popup?: { label: string; open: boolean };
  /** Its tool is kept on after each use: a lock in its corner. */
  locked?: boolean;
  /** The colour its tool places (the Sticky's), as a dot in its corner. */
  dot?: string;
  className?: string;
  /** As wide as its name needs (the commenter's dock), not 44 px. */
  wide?: boolean;
  onClick: () => void;
}) {
  const name = popup?.label ?? label;
  return (
    <button
      type="button"
      data-dock-slot={id}
      aria-label={locked ? `${name} (kept selected)` : name}
      aria-pressed={pressed}
      aria-haspopup={popup ? "dialog" : undefined}
      aria-expanded={popup ? popup.open : undefined}
      title={popup?.label ?? title ?? label}
      onMouseDown={keepBoardFocus}
      onClick={onClick}
      className={cn(
        className ?? "flex",
        "relative",
        SLOT,
        wide ? SLOT_W_WIDE : SLOT_W,
        pressed ? SLOT_ON : SLOT_OFF
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span aria-hidden="true" className={SLOT_NAME}>
        {label}
      </span>
      {dot && (
        <span
          aria-hidden="true"
          data-testid="dock-color-dot"
          className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border border-black/20"
          style={{ background: dot }}
        />
      )}
      {locked && <LockMark />}
    </button>
  );
}
