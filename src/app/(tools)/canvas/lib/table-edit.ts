import { PASTE_TABLE_MAX_COLS, PASTE_TABLE_MAX_ROWS } from "@/lib/whiteboard/paste-text";
import type { WhiteboardObject, WhiteboardTable } from "@/lib/stores/workspace-types";

/**
 * A table's rows and columns, changed: each function returns the patch
 * for the table (or null when there's nothing to change), which goes
 * through the board's one mutate path (onPatchStyles), one undo step a
 * change. The property bar's Row, Column and Cell colour, the + strips at
 * the table's edges (a mouse's), and the More sheet's Table group (a
 * finger's) all build their patches here.
 */

type TableShape = Pick<WhiteboardTable, "rows" | "columnFractions" | "headerRow" | "cellColors"> &
  // Its box, which grows and shrinks with its rows and columns.
  Partial<Pick<WhiteboardTable, "w" | "h">>;

/** The narrowest a column gets, as a share of the table's width. */
export const MIN_COLUMN_FRACTION = 0.05;
/** How much the More sheet's column-width stepper moves a column, a share of the width. */
export const COLUMN_WIDTH_STEP = 0.05;

/** Float noise in fractions that should be equal. */
const EPSILON = 1e-6;

export const tableColumnCount = (t: TableShape): number => t.rows?.[0]?.length ?? 0;

/**
 * Each column's share of the table's width, summing to 1: the stored
 * `columnFractions` when there's one per column (normalised, as stored
 * sums drift), else even shares.
 */
export function tableFractions(t: TableShape): number[] {
  const numCols = tableColumnCount(t);
  if (t.columnFractions && t.columnFractions.length === numCols) {
    const sum = t.columnFractions.reduce((a, b) => a + b, 0);
    if (sum > 0) return t.columnFractions.map((f) => f / sum);
  }
  return Array.from({ length: numCols }, () => 1 / Math.max(1, numCols));
}

/**
 * Whether the last row can go: a table with a header keeps one data row
 * under it, so it never shrinks to a header alone.
 */
export function canRemoveTableRow(t: TableShape): boolean {
  const rows = t.rows ?? [];
  const showHeader = t.headerRow !== false && rows.length > 0;
  return rows.length > (showHeader ? 2 : 1);
}

export const canRemoveTableColumn = (t: TableShape): boolean => tableColumnCount(t) > 1;

/**
 * Whether another row, or column, fits: a shared board takes no table past
 * these, and one that grew over them stopped changing for everyone else.
 */
export const canAddTableRow = (t: TableShape): boolean =>
  (t.rows ?? []).length < PASTE_TABLE_MAX_ROWS;
export const canAddTableColumn = (t: TableShape): boolean =>
  tableColumnCount(t) < PASTE_TABLE_MAX_COLS;

/** What the board says when a row, or a column, didn't fit. */
export const TABLE_ROWS_FULL_NOTE = `A table holds ${PASTE_TABLE_MAX_ROWS} rows at most`;
export const TABLE_COLUMNS_FULL_NOTE = `A table holds ${PASTE_TABLE_MAX_COLS} columns at most`;

/** A cell's place, the header row 0 (when there is one). */
export interface CellAt {
  row: number;
  col: number;
}
/** What a colour goes on: one cell, or its whole row or column. */
export type CellScope = "cell" | "row" | "column";

const clampIndex = (i: number, max: number) => Math.min(Math.max(0, i), max);
const withAt = <T>(list: readonly T[], at: number, item: T): T[] => [
  ...list.slice(0, at),
  item,
  ...list.slice(at),
];
const withoutAt = <T>(list: readonly T[], at: number): T[] => list.filter((_, i) => i !== at);

/** The colour of the cell at (`row`, `col`), or null for none. */
export function cellColor(t: TableShape, { row, col }: CellAt): string | null {
  return t.cellColors?.[row]?.[col] || null;
}

/**
 * The colours as a full grid, "" for none: the same rows and columns as the
 * text, whatever an older client's added row left short. Null when no cell
 * has one, so a plain table's patches don't mention them.
 */
function colorGrid(t: TableShape): string[][] | null {
  if (!t.cellColors?.some((r) => r.some(Boolean))) return null;
  return (t.rows ?? []).map((r, row) => r.map((_, col) => t.cellColors?.[row]?.[col] ?? ""));
}

/**
 * A row of empty cells put in at `at` (0 is above the header), the table as
 * much taller; null for a full one (canAddTableRow).
 */
export function insertTableRow(t: TableShape, at: number): Partial<WhiteboardObject> | null {
  if (!canAddTableRow(t)) return null;
  const rows = t.rows ?? [];
  const cols = tableColumnCount(t);
  const i = clampIndex(at, rows.length);
  const colors = colorGrid(t);
  return {
    rows: withAt(
      rows,
      i,
      Array.from({ length: cols }, () => "")
    ),
    ...(colors
      ? {
          cellColors: withAt(
            colors,
            i,
            Array.from({ length: cols }, () => "")
          ),
        }
      : {}),
    ...(t.h && rows.length > 0 ? { h: t.h * ((rows.length + 1) / rows.length) } : {}),
  } as Partial<WhiteboardObject>;
}

/** A row of empty cells at the bottom, or null for a full table. */
export function addTableRow(t: TableShape): Partial<WhiteboardObject> | null {
  return insertTableRow(t, (t.rows ?? []).length);
}

/**
 * Row `at` gone, the table as much shorter, or null when it has to stay
 * (canRemoveTableRow). The header going leaves plain rows: the next one
 * isn't made the header.
 */
export function removeTableRowAt(t: TableShape, at: number): Partial<WhiteboardObject> | null {
  const rows = t.rows ?? [];
  const header = t.headerRow !== false && rows.length > 0;
  const isHeader = header && at === 0;
  if (isHeader ? rows.length < 2 : !canRemoveTableRow(t)) return null;
  if (at < 0 || at >= rows.length) return null;
  const colors = colorGrid(t);
  return {
    rows: withoutAt(rows, at),
    ...(isHeader ? { headerRow: false } : {}),
    ...(colors ? { cellColors: withoutAt(colors, at) } : {}),
    ...(t.h ? { h: t.h * ((rows.length - 1) / rows.length) } : {}),
  } as Partial<WhiteboardObject>;
}

/** The last row gone, or null when it has to stay (canRemoveTableRow). */
export function removeTableRow(t: TableShape): Partial<WhiteboardObject> | null {
  return canRemoveTableRow(t) ? removeTableRowAt(t, (t.rows ?? []).length - 1) : null;
}

/**
 * A column of empty cells put in at `at`, as wide as the others are on
 * average, the table as much wider: every other column keeps its width.
 * Null for a full table (canAddTableColumn).
 */
export function insertTableColumn(t: TableShape, at: number): Partial<WhiteboardObject> | null {
  if (!canAddTableColumn(t)) return null;
  const rows = t.rows ?? [];
  const cols = tableColumnCount(t);
  const i = clampIndex(at, cols);
  const colors = colorGrid(t);
  // tableFractions normalises the stored ones first: their sum drifts, and
  // a share worked out from a sum over 1 came out negative.
  const kept = t.columnFractions?.length === cols && cols > 0 ? tableFractions(t) : null;
  return {
    rows: rows.map((r) => withAt(r, i, "")),
    ...(kept
      ? {
          columnFractions: withAt(
            kept.map((f) => f * (cols / (cols + 1))),
            i,
            1 / (cols + 1)
          ),
        }
      : {}),
    ...(colors ? { cellColors: colors.map((r) => withAt(r, i, "")) } : {}),
    ...(t.w && cols > 0 ? { w: t.w * ((cols + 1) / cols) } : {}),
  } as Partial<WhiteboardObject>;
}

/** A column of empty cells on the right, or null for a full table. */
export function addTableColumn(t: TableShape): Partial<WhiteboardObject> | null {
  return insertTableColumn(t, tableColumnCount(t));
}

/** Column `at` gone, the table as much narrower; null for the only column. */
export function removeTableColumnAt(t: TableShape, at: number): Partial<WhiteboardObject> | null {
  const cols = tableColumnCount(t);
  if (!canRemoveTableColumn(t) || at < 0 || at >= cols) return null;
  const f = tableFractions(t);
  const rest = 1 - f[at];
  const colors = colorGrid(t);
  return {
    rows: (t.rows ?? []).map((r) => withoutAt(r, at)),
    ...(t.columnFractions?.length === cols && rest > EPSILON
      ? { columnFractions: withoutAt(f, at).map((x) => x / rest) }
      : {}),
    ...(colors ? { cellColors: colors.map((r) => withoutAt(r, at)) } : {}),
    ...(t.w && rest > EPSILON ? { w: t.w * rest } : {}),
  } as Partial<WhiteboardObject>;
}

/** The last column gone; null for the only column. */
export function removeTableColumn(t: TableShape): Partial<WhiteboardObject> | null {
  return removeTableColumnAt(t, tableColumnCount(t) - 1);
}

/** The cells a colour goes on: `at`, or its whole row or column. */
function inScope(scope: CellScope, at: CellAt, row: number, col: number): boolean {
  if (scope === "row") return row === at.row;
  if (scope === "column") return col === at.col;
  return row === at.row && col === at.col;
}

/** The one colour of the cells in `scope`, null for none, undefined when they differ. */
export function scopeColor(t: TableShape, at: CellAt, scope: CellScope): string | null | undefined {
  let found: string | null | undefined;
  let first = true;
  for (let row = 0; row < (t.rows ?? []).length; row++) {
    for (let col = 0; col < tableColumnCount(t); col++) {
      if (!inScope(scope, at, row, col)) continue;
      const c = cellColor(t, { row, col });
      if (first) found = c;
      else if (found !== c) return undefined;
      first = false;
    }
  }
  return first ? null : found;
}

/** `color` (null for none) on the cell at `at`, or on its whole row or column. */
export function setCellColor(
  t: TableShape,
  at: CellAt,
  scope: CellScope,
  color: string | null
): Partial<WhiteboardObject> {
  return {
    cellColors: (t.rows ?? []).map((r, row) =>
      r.map((_, col) =>
        inScope(scope, at, row, col) ? (color ?? "") : (t.cellColors?.[row]?.[col] ?? "")
      )
    ),
  } as Partial<WhiteboardObject>;
}

/** What a column has above the narrowest (MIN_COLUMN_FRACTION), at least 0. */
const aboveMin = (f: number) => Math.max(0, f - MIN_COLUMN_FRACTION);

/** How far column `col` can narrow and widen (shares of the width), 0 when it can't. */
function columnWidthRoom(t: TableShape, col: number): { narrower: number; wider: number } {
  const f = tableFractions(t);
  if (f.length < 2 || col < 0 || col >= f.length) return { narrower: 0, wider: 0 };
  const others = f.reduce((sum, x, i) => (i === col ? sum : sum + aboveMin(x)), 0);
  return { narrower: aboveMin(f[col]), wider: others };
}

/**
 * Column `col` a step (COLUMN_WIDTH_STEP) wider (`dir` 1) or narrower
 * (-1), or as far as it goes; null when it can't move that way. A column
 * that widens takes the width from the others in proportion to what each
 * has above the narrowest (MIN_COLUMN_FRACTION), so none goes under it;
 * one that narrows hands its width to the others in proportion to theirs.
 */
export function stepTableColumn(
  t: TableShape,
  col: number,
  dir: 1 | -1
): Partial<WhiteboardObject> | null {
  const f = tableFractions(t);
  const room = columnWidthRoom(t, col);
  const change =
    dir > 0 ? Math.min(COLUMN_WIDTH_STEP, room.wider) : -Math.min(COLUMN_WIDTH_STEP, room.narrower);
  if (Math.abs(change) < EPSILON) return null;
  const rest = 1 - f[col];
  const next = f.map((x, i) => {
    if (i === col) return x + change;
    if (change > 0) return x - change * (aboveMin(x) / room.wider);
    return x - change * (rest > EPSILON ? x / rest : 1 / (f.length - 1));
  });
  return { columnFractions: next } as Partial<WhiteboardObject>;
}
