"use client";

import type { WhiteboardObject, WhiteboardTable } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../use-canvas-store";
import {
  addTableColumn,
  addTableRow,
  removeTableColumn,
  removeTableRow,
  stepTableColumn,
  tableColumnCount,
  tableFractions,
} from "../lib/table-edit";

type Patch = Partial<WhiteboardObject>;

/** What a finger can change on one table, as the More sheet and the hold menu offer it. */
export interface TableEdit {
  numRows: number;
  numCols: number;
  /** The column the width steps work on (0-based). */
  col: number;
  /** Its share of the table's width, a whole percent. */
  width: number;
  /** Makes column `c` the one the width steps work on. */
  pickColumn: (c: number) => void;
  /** Each change's patch (lib/table-edit), null when it can't be made. */
  addRow: Patch | null;
  removeRow: Patch | null;
  addColumn: Patch | null;
  removeColumn: Patch | null;
  narrower: Patch | null;
  wider: Patch | null;
}

/**
 * A table's rows, columns and column widths, for a finger: the patches
 * lib/table-edit builds (none on a locked table), and the column the
 * width steps work on. That's the cell last pressed or edited on this
 * table (useCanvasStore.tableCell: a hold on a cell picks its column), or
 * the one picked here, the first before either.
 */
export function useTableEdit(table: WhiteboardTable): TableEdit {
  const tableCell = useCanvasStore((s) => s.tableCell);
  const numRows = table.rows?.length ?? 0;
  const numCols = tableColumnCount(table);
  const locked = !!table.locked;
  const mine = tableCell?.id === table.id ? tableCell : null;
  const col = Math.min(mine?.col ?? 0, Math.max(0, numCols - 1));
  return {
    numRows,
    numCols,
    col,
    width: Math.round((tableFractions(table)[col] ?? 0) * 100),
    pickColumn: (c) =>
      useCanvasStore.getState().setTableCell({
        id: table.id,
        row: mine?.row ?? 0,
        col: Math.min(Math.max(0, c), Math.max(0, numCols - 1)),
      }),
    addRow: locked ? null : addTableRow(table),
    removeRow: locked ? null : removeTableRow(table),
    addColumn: locked ? null : addTableColumn(table),
    removeColumn: locked ? null : removeTableColumn(table),
    narrower: locked ? null : stepTableColumn(table, col, -1),
    wider: locked ? null : stepTableColumn(table, col, 1),
  };
}
