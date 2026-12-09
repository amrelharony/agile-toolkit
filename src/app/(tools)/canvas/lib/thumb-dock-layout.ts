import type { CanvasTool } from "../use-canvas-store";
import { amrReservePx, type AmrReserveInput } from "./amr-reserve";

/**
 * The compact board's thumb dock, measured in rem.
 *
 * The dock is a row of 44 px wide slots, each its icon over its name, along
 * the board's bottom edge: Select, Sticky, Text, Pen and Tools (which opens
 * every other tool). It runs from
 * the board's edge to Amr's reserve (lib/amr-reserve), and where that's too
 * narrow for all five, Text goes into Tools first, then Pen, then Sticky.
 * The slots are sized in rem, so larger text drops slots too. The dock's
 * classes do it with container queries (`@[NNrem]:`), and these numbers are
 * the same ones, so a test can say which slots show at a width
 * (test/canvas/thumb-dock.test.tsx checks the classes against them).
 *
 * On a landscape board (a phone on its side) the dock is a column down the
 * side away from Amr instead, from the board's bottom edge up towards the
 * top bar, and the slots drop by the board's height the same way (the
 * stage's `board-from-[NNrem]:` height queries, DOCK_COLUMN_SHOW_FROM).
 * On a landscape board BOARD_SHORT_REM tall or less, the column's names
 * go: each slot is a 44 px square named by its aria-label (`board-short:`).
 * An upright board's row keeps them, at any text size.
 */

/** A dock slot: one of four tools, or Tools. */
export type DockSlotId = Extract<CanvasTool, "select" | "sticky" | "text" | "freehand"> | "tools";

/** Every slot, in the dock's order. */
export const DOCK_SLOTS: readonly DockSlotId[] = ["select", "sticky", "text", "freehand", "tools"];

/** The slots that go into Tools as the dock narrows, first to go first. */
export const DOCK_DROP_ORDER = ["text", "freehand", "sticky"] as const;

/** A slot's width: 44 px at a 16 px root. */
export const DOCK_SLOT_REM = 2.75;
/**
 * A slot's height, its icon over its name: 48 px at a 16 px root (h-12).
 * On a short screen the names go and it's DOCK_SLOT_REM, a 44 px square.
 */
export const DOCK_SLOT_H_REM = 3;
/** The gap between slots (gap-0.5). */
const SLOT_GAP_REM = 0.125;
/** The dock's padding (p-1, both ends) and its 1 px border (both ends, as rem at 16 px). */
const DOCK_FRAME_REM = 0.5 + 0.125;

/** The dock's width with `n` slots, rem. */
export function dockWidthRem(n: number): number {
  return n * DOCK_SLOT_REM + (n - 1) * SLOT_GAP_REM + DOCK_FRAME_REM;
}

/**
 * The stage height (rem) at or under which a landscape board is short (a
 * phone on its side, about 300 px): the slots' names go, here and on the
 * edit bar. The `board-short:` variant (tailwind.config.ts) is the same
 * height, for a board wider than it is tall only (isDockColumn's shape):
 * in rem, an upright board at a large text size could be that short too,
 * and its row has room for the names.
 */
export const BOARD_SHORT_REM = 20.625;

/**
 * A column's room from the stage's top: the compact top bar (top-2, h-11)
 * and a 0.5rem gap under it.
 */
export const DOCK_COLUMN_TOP_REM = 0.5 + 2.75 + 0.5;

/** The dock's height as a column with `n` slots, their names shown or not, rem. */
export function dockColumnHeightRem(n: number, named: boolean): number {
  const slot = named ? DOCK_SLOT_H_REM : DOCK_SLOT_REM;
  return n * slot + (n - 1) * SLOT_GAP_REM + DOCK_FRAME_REM;
}

/** The dock's a column: on a landscape board, wider than it is tall (once laid out). */
export function isDockColumn(stageWidth: number, stageHeight: number): boolean {
  return stageHeight > 0 && stageWidth > stageHeight;
}

/**
 * The stage height (rem) from which each droppable slot shows in the
 * column: its slots as squares (a board this short has no names), under
 * the top bar's room and above the board's edge (0.5rem, DOCK_EDGE_REM).
 * Over BOARD_SHORT_REM the names come back and all five still fit
 * (test/canvas/landscape-compact).
 */
export const DOCK_COLUMN_SHOW_FROM: Readonly<Record<(typeof DOCK_DROP_ORDER)[number], number>> = {
  text: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(5, false) + 0.5,
  freehand: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(4, false) + 0.5,
  sticky: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(3, false) + 0.5,
};

/** The slots that show in a column on a stage `stageHeightPx` tall at a `remPx` root. */
export function dockColumnSlotsFor(stageHeightPx: number, remPx: number): DockSlotId[] {
  const rem = stageHeightPx / remPx;
  return DOCK_SLOTS.filter((id) => {
    if (id === "select" || id === "tools") return true;
    return rem >= DOCK_COLUMN_SHOW_FROM[id];
  });
}

/**
 * The container width (rem) from which each droppable slot shows: Text with
 * all five, Pen with four, Sticky with three. Select and Tools always show.
 */
export const DOCK_SHOW_FROM: Readonly<Record<(typeof DOCK_DROP_ORDER)[number], number>> = {
  text: dockWidthRem(5),
  freehand: dockWidthRem(4),
  sticky: dockWidthRem(3),
};

/** The slots that show in a container `containerPx` wide at a `remPx` root. */
export function dockSlotsFor(containerPx: number, remPx: number): DockSlotId[] {
  const rem = containerPx / remPx;
  return DOCK_SLOTS.filter((id) => {
    if (id === "select" || id === "tools") return true;
    return rem >= DOCK_SHOW_FROM[id];
  });
}

/** The board's inset from its own edge for the bottom row: 0.5rem (left-2 / right-2). */
export const DOCK_EDGE_REM = 0.5;

/**
 * Fewest slots worth keeping beside Amr (Select, Sticky, Tools). With less
 * room than that beside him, the row goes up over his spot instead and
 * takes the board's full width (`lifted`); beside a top corner (a short
 * screen's) it takes the full width where it is, under him.
 */
export const DOCK_MIN_BESIDE = 3;

export interface DockPlacement {
  /** The row goes over Amr's spot, the full width, rather than beside him. */
  lifted: boolean;
  /** The row keeps the reserve on his side (false: the full width). */
  beside: boolean;
  /** The dock's container width, px. */
  containerPx: number;
  /** The slots that show there. */
  slots: DockSlotId[];
}

/**
 * Where a compact board's bottom row goes, for a stage `stageWidth` px wide
 * at a `remPx` root: beside Amr (from the far edge to his reserve), or,
 * with too little room there for DOCK_MIN_BESIDE slots, over his spot.
 */
export function dockPlacement(
  stageWidth: number,
  remPx: number,
  amr: Readonly<AmrReserveInput>
): DockPlacement {
  const reserve = amrReservePx(amr, remPx);
  const edge = DOCK_EDGE_REM * remPx;
  const beside = stageWidth - edge - (reserve > 0 ? reserve : edge);
  if (reserve === 0 || beside >= dockWidthRem(DOCK_MIN_BESIDE) * remPx) {
    return {
      lifted: false,
      beside: reserve > 0,
      containerPx: beside,
      slots: dockSlotsFor(beside, remPx),
    };
  }
  const full = stageWidth - 2 * edge;
  return {
    lifted: amr.corner.startsWith("bottom"),
    beside: false,
    containerPx: full,
    slots: dockSlotsFor(full, remPx),
  };
}
