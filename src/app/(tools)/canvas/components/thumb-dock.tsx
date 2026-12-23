"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { LayoutGrid, Lock, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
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
  DOCK_COLUMN_VAR,
} from "../hooks/use-board-bottom-row";
import { useBottomBarFocus } from "../hooks/use-bottom-bar-focus";
import { BOARD_Z } from "../lib/layers";
import { PEN_KIT, isCreationTool, isPenKitTool, toolDef } from "../lib/tool-catalog";
import type { DockSlotId } from "../lib/thumb-dock-layout";
import { useRecentTool } from "../hooks/use-recent-tool";
import { AskAmr } from "./ask-amr";
import { ToolStrip } from "./tool-strip";
import { PenPeekSheet, StickyPeekSheet, ToolsSheet } from "./tools-sheet";

/**
 * When each droppable slot shows: from the dock's container width in
 * lib/thumb-dock-layout's DOCK_SHOW_FROM, written out so the content scan
 * sees them. A dropped tool is still in Tools.
 */
export const DOCK_SLOT_SHOW: Readonly<Record<"recent" | "text" | "freehand" | "sticky", string>> = {
  recent: "hidden @[21.375rem]:flex",
  text: "hidden @[17.75rem]:flex",
  freehand: "hidden @[14.875rem]:flex",
  sticky: "hidden @[12rem]:flex",
};

/**
 * The same as a column (a landscape board): from the stage's height in
 * lib/thumb-dock-layout's DOCK_COLUMN_SHOW_FROM, by the stage's own height
 * queries (`board-from-`).
 */
export const DOCK_COLUMN_SHOW: Readonly<Record<"recent" | "text" | "freehand" | "sticky", string>> =
  {
    recent: "hidden board-from-[26.625rem]:flex",
    text: "hidden board-from-[22rem]:flex",
    freehand: "hidden board-from-[19.125rem]:flex",
    sticky: "hidden board-from-[16.25rem]:flex",
  };

/**
 * A dock slot: its icon over its name, in rem, so it grows with the text
 * size (lib/thumb-dock-layout's DOCK_SLOT_H_REM tall). On a short
 * landscape board (a phone on its side, under about 380 px tall: the
 * stage's own query, `board-short:`) the names go, leaving a 44 px square
 * named by its aria-label.
 */
const SLOT =
  "h-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-accent board-short:h-11";
/** An editor's slot: 44 px wide, as lib/thumb-dock-layout counts it. */
const SLOT_W = "w-11";
/** A commenter's two slots: as wide as "Comment" needs, 44 px at least. */
const SLOT_W_WIDE = "min-w-11 px-1.5";
/** Tools goes unlit from where the last picked's slot shows (DOCK_SLOT_SHOW, DOCK_COLUMN_SHOW). */
const UNLIT_BY_RECENT = {
  row: "@[21.375rem]:bg-transparent @[21.375rem]:text-sub",
  column: "board-from-[26.625rem]:bg-transparent board-from-[26.625rem]:text-sub",
} as const;
/** The last picked's slot: 56 px, as lib/thumb-dock-layout counts it. */
const SLOT_W_RECENT = "w-14";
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

/** The dock's bar, and the selection's and the edit's in its place. */
export const BOTTOM_BAR =
  "pointer-events-auto flex items-center gap-0.5 rounded-xl border border-border bg-surface/95 p-1 shadow-lg backdrop-blur-sm";
/** Along the board's whole width, its slots spread out (a phone's; a wide window's stops at 28rem). */
export const BOTTOM_BAR_WIDE = "w-full max-w-[28rem] justify-between";
/**
 * The dock as a column, standing on the row's bottom edge (the board's,
 * 0.5rem up) and reaching up, its slots as wide as the widest.
 */
export const DOCK_COLUMN = "absolute bottom-0 flex-col items-stretch";

/** The bottom row's bar with a strip over it (tool-strip): both the row's width, the bar at its foot. */
export function BarStack({ children }: { children: ReactNode }) {
  return <div className="flex w-full min-w-0 flex-col items-center gap-2">{children}</div>;
}

/** What the row tells the dock in it: a column or a row. */
const DockColumnContext = createContext(false);

/** The tools the dock has a slot for: the Pen's holds its whole kit (PEN_KIT). */
const DOCK_TOOLS: ReadonlySet<CanvasTool> = new Set<CanvasTool>([
  "select",
  "sticky",
  "text",
  ...PEN_KIT,
]);

/**
 * A compact board's bottom row: the thumb dock, or the selection's bar in
 * its place, along the board's bottom edge and its whole width (the stage
 * publishes the box, useBoardBottomRow's --board-row-*). The row is the
 * dock's container, so the slots that show follow its width.
 *
 * On a landscape board (`column`) the dock is a column instead, down the
 * left side and standing on the board's bottom edge: the stage moves the
 * row's left edge past it (useBoardBottomRow's DOCK_COLUMN_VAR), for what
 * keeps to the row's box, and the column steps back out by as much.
 */
export function BoardBottomRow({
  column = false,
  hidden = false,
  children,
}: {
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
  return (
    <DockColumnContext.Provider value={column}>
      <div
        {...{ [DOCK_ROW_ATTR]: "" }}
        {...{ [DOCK_ROW_HIDDEN_ATTR]: hidden ? "" : undefined }}
        data-canvas-export-ignore="true"
        className={cn(
          "@container pointer-events-none absolute items-end justify-center",
          hidden ? "hidden" : "flex",
          BOARD_Z.bottomRow
        )}
        style={ROW_BOX}
      >
        {children}
      </div>
    </DockColumnContext.Provider>
  );
}

/** The row's box, as the stage publishes it. */
const ROW_BOX: CSSProperties = {
  left: "var(--board-row-left, 0.5rem)",
  right: "var(--board-row-right, 0.5rem)",
  bottom: "var(--board-row-bottom, 0.5rem)",
};

/** The last picked's name where its own is too long for the slot. */
const SHORT_NAME: Partial<Record<CanvasTool, string>> = {
  rect: "Shape",
  diagramShape: "Shape",
  connector: "Connect",
};

/**
 * The thumb dock: Select, Sticky, Text, Pen, the last tool picked from
 * Tools (use-recent-tool; a shape to begin with), Tools and Amr, in reach
 * of a thumb (the last picked, then Text, Pen and Sticky go into Tools when
 * the row is narrow: DOCK_SLOT_SHOW). A roving toolbar, as the tool rail
 * is: the arrows move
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
export function ThumbDock({
  commenter = false,
  amr = false,
}: {
  commenter?: boolean;
  /** Amr is on the page (not on the guest board): his head ends the dock. */
  amr?: boolean;
}) {
  const column = useContext(DockColumnContext);
  const recent = useRecentTool();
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
        {amr && <AmrSlot />}
      </Dock>
    );
  }

  const toolSlot = (id: "select" | "sticky" | "text" | "freehand") => {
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
  // The last picked counts too: where its own slot has no room, Tools says
  // it's on.
  const elsewhere = !DOCK_TOOLS.has(tool);
  const recentDef = toolDef(recent);
  const recentName = SHORT_NAME[recent];
  const recentOn = tool === recent;
  const elsewhereLocked = elsewhere && kept && isCreationTool(tool);

  return (
    <BarStack>
      <ToolStrip />
      <Dock label="Board tools" wide>
        {toolSlot("select")}
        {toolSlot("sticky")}
        {toolSlot("text")}
        {toolSlot("freehand")}
        <Slot
          id="recent"
          // Its name starts with what it shows (WCAG 2.5.3).
          label={recentName === "Shape" ? `Shape: ${recentDef.label}` : recentDef.label}
          name={recentName}
          icon={recentDef.icon}
          pressed={recentOn}
          locked={recentOn && kept && isCreationTool(recent)}
          width={column ? undefined : SLOT_W_RECENT}
          className={(column ? DOCK_COLUMN_SHOW : DOCK_SLOT_SHOW).recent}
          onClick={() => setTool(recentOn ? "select" : recent)}
        />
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
          className={cn(
            "relative flex",
            SLOT,
            SLOT_W,
            toolsOpen || elsewhere ? SLOT_ON : SLOT_OFF,
            // The last picked's own slot is lit instead, where it has room.
            !toolsOpen && recentOn && (column ? UNLIT_BY_RECENT.column : UNLIT_BY_RECENT.row)
          )}
        >
          <LayoutGrid className="h-5 w-5" aria-hidden="true" />
          <span aria-hidden="true" className={SLOT_NAME}>
            Tools
          </span>
          {elsewhereLocked && <LockMark />}
        </button>
        {amr && <AmrSlot />}
      </Dock>
      <ToolsSheet />
      <PenPeekSheet />
      <StickyPeekSheet />
    </BarStack>
  );
}

function Dock({
  label,
  wide = false,
  children,
}: {
  label: string;
  /** Along the whole row (an editor's), not as wide as its slots. */
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useBottomBarFocus(ref);
  const column = useContext(DockColumnContext);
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
      data-board-chrome={column ? "left" : "bottom"}
      {...{ [DOCK_COLUMN_ATTR]: column ? "" : undefined }}
      data-canvas-export-ignore="true"
      className={cn(BOTTOM_BAR, column ? DOCK_COLUMN : wide && BOTTOM_BAR_WIDE)}
      // Out to the board's edge, past the room the row keeps for it.
      style={column ? { left: `calc(-1 * var(${DOCK_COLUMN_VAR}, 0px))` } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * Amr's slot, at the dock's end. A column too short for him too (large
 * text on a phone on its side: DOCK_COLUMN_AMR_FROM) leaves him for when
 * the phone is upright, clear of the top bar.
 */
function AmrSlot() {
  const column = useContext(DockColumnContext);
  return (
    <AskAmr
      slot={{
        button: cn(
          "relative text-sub hover:bg-surface-deep",
          column ? "hidden board-from-[13.375rem]:flex" : "flex",
          SLOT,
          SLOT_W
        ),
        name: SLOT_NAME,
      }}
    />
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
  name: shortName,
  width,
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
  /** Its name under the icon, where the label is too long for it. */
  name?: string;
  /** Its width class, when not 44 px. */
  width?: string;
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
        width ?? (wide ? SLOT_W_WIDE : SLOT_W),
        pressed ? SLOT_ON : SLOT_OFF
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span aria-hidden="true" className={SLOT_NAME}>
        {shortName ?? label}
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
