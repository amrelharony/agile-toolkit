import type { WhiteboardObject, WhiteboardTable } from "@/lib/stores/workspace-types";

/**
 * A table's rows and columns, changed: each function returns the patch
 * for the table (or null when there's nothing to change), which goes
 * through the board's one mutate path (onPatchStyles), one undo step a
 * change. The table's own add and remove buttons (a mouse's) and the
 * More sheet's Table group (a finger's) both build their patches here.
 */

type TableShape = Pick<WhiteboardTable, "rows" | "columnFractions" | "headerRow">;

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

/** A row of empty cells at the bottom. */
export function addTableRow(t: TableShape): Partial<WhiteboardObject> {
  const rows = t.rows ?? [];
  const newRow = Array.from({ length: tableColumnCount(t) }, () => "");
  return { rows: [...rows, newRow] } as Partial<WhiteboardObject>;
}

/** The last row gone, or null when it has to stay (canRemoveTableRow). */
export function removeTableRow(t: TableShape): Partial<WhiteboardObject> | null {
  if (!canRemoveTableRow(t)) return null;
  return { rows: (t.rows ?? []).slice(0, -1) } as Partial<WhiteboardObject>;
}

/**
 * A column of empty cells on the right, with an equal share of the width;
 * the others give up theirs in proportion.
 */
export function addTableColumn(t: TableShape): Partial<WhiteboardObject> {
  const rows = t.rows ?? [];
  const numCols = tableColumnCount(t);
  const nextRows = rows.map((r) => [...r, ""]);
  // BUG-RD3-table-object-1: stored fractions can drift from summing
  // exactly to 1 (the resize handle writes `.toFixed(3)` percentages
  // through the render path on each move). The prior arithmetic
  // `1 - existing.reduce(...) * scale` produced a negative new-col
  // fraction when sum > 1, or > 1/(N+1) when sum < 1 — NaN/invalid
  // colgroup widths on the next render. Normalise the stored
  // fractions to sum to 1 before splitting.
  let nextFractions: number[] | undefined;
  if (t.columnFractions && t.columnFractions.length === numCols) {
    const sum = t.columnFractions.reduce((a, b) => a + b, 0);
    const normalised =
      sum > 0
        ? t.columnFractions.map((f) => f / sum)
        : Array.from({ length: numCols }, () => 1 / Math.max(1, numCols));
    const scale = numCols / (numCols + 1);
    nextFractions = [...normalised.map((f) => f * scale), 1 / (numCols + 1)];
  }
  return {
    rows: nextRows,
    ...(nextFractions ? { columnFractions: nextFractions } : {}),
  } as Partial<WhiteboardObject>;
}

/** The last column gone, the others sharing its width; null for the only column. */
export function removeTableColumn(t: TableShape): Partial<WhiteboardObject> | null {
  if (!canRemoveTableColumn(t)) return null;
  const numCols = tableColumnCount(t);
  const nextRows = (t.rows ?? []).map((r) => r.slice(0, -1));
  let nextFractions: number[] | undefined;
  if (t.columnFractions && t.columnFractions.length === numCols) {
    // Rescale remaining columns to sum to 1.
    const remaining = t.columnFractions.slice(0, -1);
    const sum = remaining.reduce((a, b) => a + b, 0);
    nextFractions = sum > 0 ? remaining.map((f) => f / sum) : undefined;
  }
  return {
    rows: nextRows,
    ...(nextFractions ? { columnFractions: nextFractions } : {}),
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
