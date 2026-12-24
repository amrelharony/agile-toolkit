import type { WhiteboardTable } from "@/lib/stores/workspace-types";
import { contrastRatio } from "./color-contrast";

/** How a table looks: its columns' widths and its cells' colours, the same on the board and in a drawing of it. */

type TableLook = Pick<WhiteboardTable, "rows" | "columnFractions" | "cellColors">;

export const tableColumnCount = (t: TableLook): number => t.rows?.[0]?.length ?? 0;

/**
 * Each column's share of the table's width, summing to 1: the stored
 * `columnFractions` when there's one per column (normalised, as stored
 * sums drift), else even shares.
 */
export function tableFractions(t: TableLook): number[] {
  const numCols = tableColumnCount(t);
  if (t.columnFractions && t.columnFractions.length === numCols) {
    const sum = t.columnFractions.reduce((a, b) => a + b, 0);
    if (sum > 0) return t.columnFractions.map((f) => f / sum);
  }
  return Array.from({ length: numCols }, () => 1 / Math.max(1, numCols));
}

/** The colour of the cell at (`row`, `col`), or null for none. */
export function cellColor(t: TableLook, { row, col }: { row: number; col: number }): string | null {
  return t.cellColors?.[row]?.[col] || null;
}

/** The table's text on a coloured cell: dark on a light one, light on a dark one. */
const DARK_INK = "#0b0f17";
const LIGHT_INK = "#f8fafc";
export const readableInk = (color: string) =>
  (contrastRatio(DARK_INK, color) ?? 1) >= (contrastRatio(LIGHT_INK, color) ?? 1)
    ? DARK_INK
    : LIGHT_INK;
