"use client";

/**
 * A table's controls on the bar: its rows, its columns and its cells'
 * colours, each for the cell last pressed or edited, which the table
 * outlines (useCanvasStore.tableCell; the first cell before one is). What
 * each writes is lib/table-edit's, one undo step a pick.
 */

import { useState, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Columns3,
  Minus,
  PaintBucket,
  Plus,
  Rows3,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { WhiteboardObject, WhiteboardTable } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../../use-canvas-store";
import {
  canAddTableColumn,
  canAddTableRow,
  insertTableColumn,
  insertTableRow,
  removeTableColumnAt,
  removeTableRowAt,
  scopeColor,
  setCellColor,
  stepTableColumn,
  tableColumnCount,
  type CellAt,
  type CellScope,
} from "../../lib/table-edit";
import { STICKY_COLORS, PaletteRow, type SectionProps } from "./shared";
import { BarPopover, ChipButton, IDLE, Segmented, useBarLayout } from "./primitives";

type Patch = Partial<WhiteboardObject>;

/** The cell the controls work on, and how to move it. */
function useActiveCell(table: WhiteboardTable) {
  const cell = useCanvasStore((s) => (s.tableCell?.id === table.id ? s.tableCell : null));
  const at: CellAt = {
    row: Math.min(cell?.row ?? 0, Math.max(0, (table.rows?.length ?? 0) - 1)),
    col: Math.min(cell?.col ?? 0, Math.max(0, tableColumnCount(table) - 1)),
  };
  const move = (row: number, col: number) =>
    useCanvasStore.getState().setTableCell({
      id: table.id,
      row: Math.max(0, row),
      col: Math.max(0, col),
    });
  return { at, move };
}

/** Which row that is, said as the table shows it: the header, or a row under it. */
function rowName(table: WhiteboardTable, row: number): string {
  if (table.headerRow === false) return `Row ${row + 1}`;
  return row === 0 ? "Header" : `Row ${row}`;
}

const ICON = "h-3.5 w-3.5 shrink-0";

/** A control's chip and its popover; in the phone's sheet, the rows themselves. */
function TableChip({
  label,
  icon: Icon,
  title,
  testId,
  children,
}: {
  label: string;
  icon: LucideIcon;
  title: string;
  testId: string;
  children: (close: () => void) => ReactNode;
}) {
  const sheet = useBarLayout() === "sheet";
  const [open, setOpen] = useState(false);
  if (sheet) return <div className="flex w-full flex-col gap-0.5">{children(() => {})}</div>;
  return (
    <BarPopover
      label={title}
      open={open}
      onOpenChange={setOpen}
      className="flex min-w-44 flex-col gap-0.5"
      data-testid={testId}
      trigger={
        <ChipButton label={title} className="gap-1 px-1.5">
          <Icon className={ICON} aria-hidden="true" />
          {label}
        </ChipButton>
      }
    >
      {children(() => setOpen(false))}
    </BarPopover>
  );
}

function Row({
  label,
  icon: Icon,
  danger = false,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const sheet = useBarLayout() === "sheet";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded px-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        sheet ? "min-h-11" : "min-h-8 pointer-coarse:min-h-11",
        IDLE,
        danger && "hover:text-danger"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );
}

const one = (sel: SectionProps["sel"]) => sel.tables[0];

/** Rows: one above or below the cell's, the cell's own gone, and the header on or off. */
export function TableRowSection({ sel, onPatch }: SectionProps) {
  const table = one(sel);
  const { at, move } = useActiveCell(table);
  const patch = (p: Patch | null) => p && onPatch([{ id: table.id, patch: p }]);
  const name = rowName(table, at.row);
  const header = table.headerRow !== false;
  const gone = removeTableRowAt(table, at.row);
  const full = !canAddTableRow(table);
  return (
    <TableChip label="Row" title={`Row: ${name}`} icon={Rows3} testId="table-row-popover">
      {(close) => (
        <>
          <Row
            label="Add row above"
            icon={ArrowUpToLine}
            // Above the header there's nothing: a row there would be the header.
            disabled={full || (header && at.row === 0)}
            onClick={() => {
              patch(insertTableRow(table, at.row));
              move(at.row, at.col);
              close();
            }}
          />
          <Row
            label="Add row below"
            icon={ArrowDownToLine}
            disabled={full}
            onClick={() => {
              patch(insertTableRow(table, at.row + 1));
              move(at.row + 1, at.col);
              close();
            }}
          />
          <Row
            label={`Delete ${name.toLowerCase()}`}
            icon={Trash2}
            danger
            disabled={!gone}
            onClick={() => {
              patch(gone);
              move(Math.min(at.row, table.rows.length - 2), at.col);
              close();
            }}
          />
          <Row
            label={header ? "Make the header a plain row" : "Make the first row the header"}
            icon={Rows3}
            onClick={() => {
              patch({ headerRow: !header } as Patch);
              close();
            }}
          />
        </>
      )}
    </TableChip>
  );
}

/** Columns: one left or right of the cell's, its width a step at a time, and it gone. */
export function TableColumnSection({ sel, onPatch }: SectionProps) {
  const table = one(sel);
  const { at, move } = useActiveCell(table);
  const patch = (p: Patch | null) => p && onPatch([{ id: table.id, patch: p }]);
  const n = at.col + 1;
  const cols = tableColumnCount(table);
  const gone = removeTableColumnAt(table, at.col);
  const full = !canAddTableColumn(table);
  const narrower = stepTableColumn(table, at.col, -1);
  const wider = stepTableColumn(table, at.col, 1);
  return (
    <TableChip
      label="Column"
      title={`Column: ${n} of ${cols}`}
      icon={Columns3}
      testId="table-column-popover"
    >
      {(close) => (
        <>
          <Row
            label="Add column left"
            icon={ArrowLeftToLine}
            disabled={full}
            onClick={() => {
              patch(insertTableColumn(table, at.col));
              move(at.row, at.col);
              close();
            }}
          />
          <Row
            label="Add column right"
            icon={ArrowRightToLine}
            disabled={full}
            onClick={() => {
              patch(insertTableColumn(table, at.col + 1));
              move(at.row, at.col + 1);
              close();
            }}
          />
          {/* A step each, so these leave it open. */}
          <Row label="Wider" icon={Plus} disabled={!wider} onClick={() => patch(wider)} />
          <Row label="Narrower" icon={Minus} disabled={!narrower} onClick={() => patch(narrower)} />
          <Row
            label={`Delete column ${n}`}
            icon={Trash2}
            danger
            disabled={!gone}
            onClick={() => {
              patch(gone);
              move(at.row, Math.min(at.col, cols - 2));
              close();
            }}
          />
        </>
      )}
    </TableChip>
  );
}

const SCOPES: { value: CellScope; label: string; name: string }[] = [
  { value: "cell", label: "Cell", name: "This cell" },
  { value: "row", label: "Row", name: "Its row" },
  { value: "column", label: "Column", name: "Its column" },
];

/** The colour of the cell, its row or its column: the stickies' pastels, or none. */
export function TableCellColorSection({ sel, onPatch }: SectionProps) {
  const table = one(sel);
  const { at } = useActiveCell(table);
  const [scope, setScope] = useState<CellScope>("cell");
  const current = scopeColor(table, at, scope);
  return (
    <TableChip
      label="Cell colour"
      title={`Cell colour: ${rowName(table, at.row)}, column ${at.col + 1}`}
      icon={PaintBucket}
      testId="table-color-popover"
    >
      {() => (
        <div className="flex flex-col gap-2 p-1">
          <Segmented label="Colour" options={SCOPES} value={scope} onChange={setScope} />
          <PaletteRow
            label="Cell colour"
            colors={["transparent", ...STICKY_COLORS]}
            current={current === undefined ? null : (current ?? "transparent")}
            onPick={(c) =>
              onPatch([
                {
                  id: table.id,
                  patch: setCellColor(table, at, scope, c === "transparent" ? null : c),
                },
              ])
            }
          />
        </div>
      )}
    </TableChip>
  );
}
