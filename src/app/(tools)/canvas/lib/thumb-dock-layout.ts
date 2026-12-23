import type { CanvasTool } from "../use-canvas-store";

/**
 * The compact board's thumb dock, measured in rem.
 *
 * The dock is a row of 44 px wide slots, each its icon over its name, along
 * the board's bottom edge, the board's full width: Select, Sticky, Text,
 * Pen, the last tool picked from Tools (Shape to begin with), Tools (which
 * opens every other tool), and Amr on a page that has him. Where that's
 * too narrow for all of them (a 320 px phone), the last picked goes first,
 * then Text goes into Tools, then Pen, then Sticky. The slots are sized in
 * rem, so larger text drops slots too. The dock's classes do it with
 * container queries (`@[NNrem]:`), and these numbers are the same ones, so
 * a test can say which slots show at a width (test/canvas/thumb-dock.test.tsx
 * checks the classes against them).
 *
 * On a landscape board (a phone on its side) the dock is a column down the
 * left side instead, from the board's bottom edge up towards the top bar,
 * and the slots drop by the board's height the same way (the stage's
 * `board-from-[NNrem]:` height queries, DOCK_COLUMN_SHOW_FROM). On a
 * landscape board BOARD_SHORT_REM tall or less, the column's names go: each
 * slot is a 44 px square named by its aria-label (`board-short:`). An
 * upright board's row keeps them, at any text size.
 */

/** A dock slot: one of four tools, the last picked from Tools, Tools, or Amr. */
export type DockSlotId =
  | Extract<CanvasTool, "select" | "sticky" | "text" | "freehand">
  | "recent"
  | "tools"
  | "amr";

/** Every slot, in the dock's order. */
export const DOCK_SLOTS: readonly DockSlotId[] = [
  "select",
  "sticky",
  "text",
  "freehand",
  "recent",
  "tools",
  "amr",
];

/** The slots that go into Tools as the dock narrows, first to go first. */
export const DOCK_DROP_ORDER = ["recent", "text", "freehand", "sticky"] as const;

/** Whether a slot always shows. */
const STAYS: ReadonlySet<DockSlotId> = new Set<DockSlotId>(["select", "tools", "amr"]);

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
/** The last picked's slot is wider, for names such as Comment: 56 px. */
export const DOCK_RECENT_REM = 3.5;

/**
 * The stage height (rem) at or under which a landscape board is short (most
 * phones on their side): the slots' names go, here and on the
 * edit bar. The `board-short:` variant (tailwind.config.ts) is the same
 * height, for a board wider than it is tall only (isDockColumn's shape):
 * in rem, an upright board at a large text size could be that short too,
 * and its row has room for the names.
 */
export const BOARD_SHORT_REM = 23.5;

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
 * column: its slots as squares (a board this short has no names; one with
 * room for all seven has them), under
 * the top bar's room and above the board's edge (0.5rem, DOCK_EDGE_REM).
 * Over BOARD_SHORT_REM the names come back, and all but the last picked
 * still fit (test/canvas/landscape-compact).
 */
export const DOCK_COLUMN_SHOW_FROM: Readonly<Record<(typeof DOCK_DROP_ORDER)[number], number>> = {
  recent: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(7, true) + 0.5,
  text: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(6, false) + 0.5,
  freehand: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(5, false) + 0.5,
  sticky: DOCK_COLUMN_TOP_REM + dockColumnHeightRem(4, false) + 0.5,
};

/** The stage height (rem) from which Amr's slot shows in the column: with Select and Tools. */
export const DOCK_COLUMN_AMR_FROM = DOCK_COLUMN_TOP_REM + dockColumnHeightRem(3, false) + 0.5;

/** The slots that show in a column on a stage `stageHeightPx` tall at a `remPx` root. */
export function dockColumnSlotsFor(stageHeightPx: number, remPx: number): DockSlotId[] {
  const rem = stageHeightPx / remPx;
  return DOCK_SLOTS.filter((id) => {
    if (id === "amr") return rem >= DOCK_COLUMN_AMR_FROM;
    if (STAYS.has(id)) return true;
    return rem >= DOCK_COLUMN_SHOW_FROM[id as (typeof DOCK_DROP_ORDER)[number]];
  });
}

/**
 * The container width (rem) from which each droppable slot shows: the last
 * picked with all seven, Text with six, Pen with five, Sticky with four.
 * Select, Tools and Amr always show.
 */
export const DOCK_SHOW_FROM: Readonly<Record<(typeof DOCK_DROP_ORDER)[number], number>> = {
  recent: dockWidthRem(7) + DOCK_RECENT_REM - DOCK_SLOT_REM,
  text: dockWidthRem(6),
  freehand: dockWidthRem(5),
  sticky: dockWidthRem(4),
};

/** The slots that show in a container `containerPx` wide at a `remPx` root. */
export function dockSlotsFor(containerPx: number, remPx: number): DockSlotId[] {
  const rem = containerPx / remPx;
  return DOCK_SLOTS.filter((id) => {
    if (STAYS.has(id)) return true;
    return rem >= DOCK_SHOW_FROM[id as (typeof DOCK_DROP_ORDER)[number]];
  });
}

/** The board's inset from its own edge for the bottom row: 0.5rem (left-2 / right-2). */
export const DOCK_EDGE_REM = 0.5;
