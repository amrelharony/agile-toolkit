"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { WhiteboardTable, WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../../use-canvas-store";
import { tableCellAt, toLocalPoint } from "../../lib/board-hit-test";
import { sayBoardNote } from "../../lib/board-note";
import { TABLE_ROWS_FULL_NOTE, canAddTableRow } from "../../lib/table-edit";
import { beginTouchEdit } from "../../hooks/use-edit-on-touch";
import { useEditSession, type EditSession } from "../../hooks/use-edit-session";
import { useMediaQuery } from "@/hooks/use-media-query";
import { editorFontFit } from "../../lib/touch-text";
import { DRAG_SLOP_PX, pastDragSlop } from "../../lib/gesture-constants";
import { drawsOverObjects, isSweepTool } from "../../lib/tool-catalog";
import { cellColor, tableFractions } from "../../lib/table-edit";
import { CARD_CORNERS, cssCorners, inkMix } from "../../lib/object-ink";
import { readableInk } from "@/lib/whiteboard/table-look";
import { PEN, sheetShadow } from "./drawn-parts";

/** The table's text size, px: its cells', and their editor's. */
const TABLE_FONT_PX = 12;
/** The band of paint behind the header, and the lines ruled between cells: lighter than the outline. */
const HEAD_PAINT = inkMix("var(--pigment-accent)", "var(--card)", 0.2);
const RULED = inkMix("var(--border)", "var(--card)", 0.6);

/**
 * Renderer for the WhiteboardTable object.
 *
 * Features:
 *   - Header row (row 0) rendered as <th> by default; toggle via
 *     `headerRow: false` on the object.
 *   - Per-column width: `columnFractions[i]` is i'th column's share
 *     of total width. Defaults to even distribution.
 *   - A click on a cell of the selected table edits it (as does a
 *     double-click on any table's, or Enter on the selected one, which
 *     starts at the first cell): an `<input>` overlays the cell, Enter /
 *     Tab / Esc / blur commit. While one is edited, a click on another
 *     goes on there. A new table opens in its first cell. A press on a
 *     cell selects the table and drags it, as on any object.
 *   - Tab during edit moves to the next cell (wraps to next row);
 *     Shift+Tab moves backwards. Enter without Shift moves to the
 *     row below same column (Excel-style).
 *   - Column-resize handles between columns, the table's whole height:
 *     drag to change `columnFractions`, one undo step a drag. Locked
 *     objects skip the resize handle. A finger
 *     steps a column's width in the More sheet (a phone's) or the hold
 *     menu (a tablet's) instead.
 *   - Rows and columns: the + strips at the selected table's edges
 *     (components/table-edge-add), the property bar's Row, Column and
 *     Cell colour, for the cell last pressed (outlined), and the More
 *     sheet's Table group or the hold menu (a finger's), all through
 *     lib/table-edit.
 *
 * By touch (the touch model): a finger on an unselected table pans the
 * board and its tap selects the table (use-object-interactions). On the
 * selected table a tap edits the cell under it and a drag moves the
 * table. While a cell is edited, a tap on another cell moves the editor
 * there, and a drag scrolls the table's rows (its touch-action).
 *
 * Out of scope (would push past session budget):
 *   - Rich text per cell (would require Tiptap × N — heavy).
 *   - Cell selection / multi-cell paste.
 *   - Formulas.
 */
export function TableObject({
  object,
  selected,
  readOnly,
  editing: boardEditing = false,
  onEditEnd,
  onPointerDown,
  onMutate,
}: {
  object: WhiteboardTable;
  selected: boolean;
  readOnly: boolean;
  /** Board-level edit flag — set by Enter on the selected table, the
   *  keyboard route to the double-click cell editor (WCAG 2.1.1). */
  editing?: boolean;
  /** Clears the board-level edit flag once cell editing finishes. */
  onEditEnd?: () => void;
  onPointerDown?: (e: React.PointerEvent) => void;
  onMutate: (id: string, patch: Partial<WhiteboardObject>) => void;
}) {
  const rows = object.rows ?? [];
  const numCols = rows[0]?.length ?? 0;

  // Per-column width fractions — defaults to even distribution. A column
  // being dragged shows its new width here and is saved as it's let go:
  // one change, one undo step.
  const [liveFractions, setLiveFractions] = useState<number[] | null>(null);
  const saved = tableFractions(object);
  const fractions = liveFractions?.length === numCols ? liveFractions : saved;
  // The cell last pressed or edited, outlined while the table is selected:
  // the one the bar's Row, Column and Cell colour work on.
  const active = useCanvasStore((s) =>
    selected && !readOnly && s.tableCell?.id === object.id ? s.tableCell : null
  );

  const showHeader = object.headerRow !== false && rows.length > 0;
  const dataRows = showHeader ? rows.slice(1) : rows;
  const headerRow = showHeader ? rows[0] : null;
  // The colour someone gave its lines is every line's; without one the
  // outline is the pen's and the lines inside are ruled more lightly.
  const outline = object.borderColor ?? PEN;
  const borderColor = object.borderColor ?? RULED;

  // ── Cell editing state ──────────────────────────────────────────
  const [editing, setEditing] = useState<{ row: number; col: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  /**
   * The cell a board edit starts in: the one under a touch double-tap
   * (the canvas store's edit point, set by the board and read once
   * here), else the first. Measured from the rendered rows, which grow
   * with their text, and the table's own scroll.
   */
  const firstEditCell = (): { row: number; col: number } => {
    const { editPoint, setEditPoint } = useCanvasStore.getState();
    if (!editPoint || editPoint.id !== object.id) return { row: 0, col: 0 };
    setEditPoint(null);
    const root = rootRef.current;
    const heights = Array.from(root?.querySelectorAll("tr") ?? [], (tr) => tr.offsetHeight);
    const scroll = { x: root?.scrollLeft ?? 0, y: root?.scrollTop ?? 0 };
    return (
      tableCellAt(
        { w: object.w, h: object.h, rows },
        fractions,
        heights,
        toLocalPoint(object, editPoint),
        scroll
      ) ?? { row: 0, col: 0 }
    );
  };

  // Enter on the board opens the first cell; when cell editing ends
  // (Esc, Tab past the last cell, blur) hand the board its flag back so
  // its shortcuts and focus resume. The ref tells "just started" apart
  // from "finished" — both see `editing === null`.
  const boardEditStartedRef = useRef(false);
  useEffect(() => {
    if (!boardEditing) {
      boardEditStartedRef.current = false;
      return;
    }
    if (!boardEditStartedRef.current) {
      boardEditStartedRef.current = true;
      if (readOnly || object.locked || rows.length === 0 || numCols === 0) onEditEnd?.();
      else setEditing(firstEditCell());
      return;
    }
    if (editing === null) onEditEnd?.();
    // Only the edit flags drive this; the rest is read at transition time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardEditing, editing]);

  const commitCell = (row: number, col: number, text: string) => {
    // A cell opened and left as it was is no change: each took an undo step
    // that did nothing, and a new version over a teammate's edit elsewhere.
    // A table with a short row still gets its missing cells (below), or the
    // next one along isn't there to move to.
    if (rows[row]?.[col] === text && rows.every((r) => r.length >= numCols)) return;
    const nextRows = rows.map((r) => r.slice());
    if (!nextRows[row]) nextRows[row] = [];
    nextRows[row][col] = text;
    // Pad shorter rows to keep column count consistent (caller
    // may have built an empty cell with no trailing keystrokes).
    for (const r of nextRows) {
      while (r.length < numCols) r.push("");
    }
    onMutate(object.id, { rows: nextRows } as Partial<WhiteboardObject>);
  };

  const moveEditingTo = (row: number, col: number) => {
    // Bound the indices so Tab past the last cell wraps to the next
    // row, and past the last cell of the last row stops there; Shift+Tab
    // (Prev cell) before a row's first cell goes back to the end of the
    // row above, and at the table's first cell stays in it.
    if (col < 0) {
      col = numCols - 1;
      row -= 1;
    }
    if (col >= numCols) {
      col = 0;
      row += 1;
    }
    if (row < 0) {
      row = 0;
      col = 0;
    }
    if (row >= rows.length) {
      setEditing(null);
      return;
    }
    // Staying in the same cell: its field stays, and keeps focus.
    if (editing?.row === row && editing.col === col) {
      setEditing({ row, col });
      return;
    }
    // The cell's field goes as the next one mounts: a touch screen's
    // keyboard is held up over the change (use-edit-on-touch).
    beginTouchEdit(object.id, { force: true });
    setEditing({ row, col });
  };

  // The edit bar's Add row: the cell's text and a new row in one change
  // (two would each start from the rows as they were, the second undoing
  // the first), then on into the new row's cell below this one.
  const commitCellAndAddRow = (row: number, col: number, text: string) => {
    if (!canAddTableRow(object)) {
      // The text is kept all the same, and its cell stays open.
      commitCell(row, col, text);
      sayBoardNote(TABLE_ROWS_FULL_NOTE);
      return;
    }
    const nextRows = rows.map((r) => r.slice());
    if (!nextRows[row]) nextRows[row] = [];
    nextRows[row][col] = text;
    for (const r of nextRows) {
      while (r.length < numCols) r.push("");
    }
    nextRows.push(Array.from({ length: numCols }, () => ""));
    onMutate(object.id, { rows: nextRows } as Partial<WhiteboardObject>);
    beginTouchEdit(object.id, { force: true });
    setEditing({ row: nextRows.length - 1, col });
  };

  // ── A finger on the cells ───────────────────────────────────────
  // The cell last pressed, for the More sheet's column-width stepper, and
  // the one edited, for the keyboard reveal (useCanvasStore.tableCell).
  const noteCell = (row: number, col: number) =>
    useCanvasStore.getState().setTableCell({ id: object.id, row, col });
  useEffect(() => {
    if (editing) noteCell(editing.row, editing.col);
    // The cell's place is what changes; noteCell reads the id as it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.row, editing?.col]);

  // While a cell is edited, a click or a finger's tap on another cell moves
  // the editor there (the keyboard staying up), and a finger's drag scrolls
  // the rows.
  const cellPressRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    row: number;
    col: number;
  } | null>(null);
  // The open cell editor's own commit, which the tap runs before it moves on.
  const cellEditorRef = useRef<CellEditorHandle | null>(null);
  // A tool whose press goes over objects (lib/tool-catalog's
  // drawsOverObjects: the Highlighter, the Eraser, the Laser, a stylus's
  // Pen) goes over the table too, a mouse's and a stylus's press included:
  // on to the board, to mark, erase or point across the rows, rather than
  // being a cell's or a column edge's. Not while a cell is edited.
  const drawsOver = (e: React.PointerEvent) =>
    !readOnly &&
    editing === null &&
    drawsOverObjects({ tool: useCanvasStore.getState().tool, pointerType: e.pointerType });
  const onCellPointerDown = (row: number, col: number, e: React.PointerEvent) => {
    // A finger on a cell while none is edited is the table's: on to its
    // press (use-object-interactions), which taps, pans, drags or edits.
    if (e.pointerType === "touch" && editing === null) {
      noteCell(row, col);
      // On the selected table a tap opens the cell's editor: no
      // compatibility mousedown after it, which would move focus to the
      // board and close the editor straight away.
      if (selected) e.preventDefault();
      return;
    }
    if (drawsOver(e)) return;
    // A mouse's press is the table's too: it selects it and drags it, and
    // on the selected one a click opens the cell (use-object-interactions).
    if (editing === null) {
      noteCell(row, col);
      return;
    }
    e.stopPropagation();
    if (e.button !== 0 || readOnly || object.locked) return;
    // Focus stays in the cell's field until the tap moves it on.
    e.preventDefault();
    cellPressRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, row, col };
  };
  const onCellPointerUp = (e: React.PointerEvent) => {
    const press = cellPressRef.current;
    if (!press || press.pointerId !== e.pointerId) return;
    cellPressRef.current = null;
    if (editing === null || (editing.row === press.row && editing.col === press.col)) return;
    if (pastDragSlop(e.clientX - press.x, e.clientY - press.y, DRAG_SLOP_PX.touch)) return;
    const to = () => moveEditingTo(press.row, press.col);
    // Its text is kept as Tab keeps it: committed, then on to the next.
    if (cellEditorRef.current) cellEditorRef.current.commitAnd(to);
    else to();
  };
  const onCellPointerCancel = () => {
    cellPressRef.current = null;
  };

  // What a finger's drag on the table does: the board's (it pans the board
  // over an unselected table and moves a selected one), unless there it
  // has nothing to do, when the table's own rows scroll under it: while
  // one of its cells is edited, and on a selected table that can't move
  // (locked, or a read-only board). As a scroller (overflow: auto) the
  // table would otherwise take every finger's drag for its own, under
  // the board's touch-action: none.
  const rowsScroll = editing !== null || (selected && (readOnly || !!object.locked));

  // ── Column resize ───────────────────────────────────────────────
  const resizeRef = useRef<{
    colIdx: number;
    startX: number;
    startFractions: number[];
    width: number;
    /** Camera zoom captured at drag start — see `onResizePointerMove`. */
    zoom: number;
  } | null>(null);

  const onResizePointerDown = (colIdx: number, e: React.PointerEvent) => {
    // A finger presses the cell (a stepper in the More sheet sets its width).
    if (readOnly || object.locked || e.pointerType === "touch" || drawsOver(e)) return;
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    // Snapshot the zoom alongside startX/startFractions so the whole
    // gesture is measured against one consistent frame of reference.
    const z = useCanvasStore.getState().camera.zoom;
    resizeRef.current = {
      colIdx,
      startX: e.clientX,
      startFractions: [...fractions],
      width: object.w,
      zoom: z > 0 && Number.isFinite(z) ? z : 1,
    };
  };
  const onResizePointerMove = (e: React.PointerEvent) => {
    const r = resizeRef.current;
    if (!r) return;
    const dxPx = e.clientX - r.startX;
    // `dxPx` is a SCREEN delta but `r.width` is `object.w` in WORLD
    // units, and canvas-world-layer applies `scale(camera.zoom)` — the
    // table is `object.w * zoom` px wide on screen. Dividing by the raw
    // world width made the divider lag the cursor at zoom < 1 and
    // overshoot into the 5% clamp at zoom > 1; only zoom 1 was correct.
    const widthPx = Math.max(1, r.width * r.zoom);
    const dxFrac = dxPx / widthPx;
    // Move width between colIdx and colIdx+1 so total stays at 1.
    // Both sides are clamped to a 5% minimum; whichever side hit the
    // floor first determines the snap, so we compute the constrained
    // left and let newRight follow from the invariant sumPair.
    const proposedLeft = r.startFractions[r.colIdx] + dxFrac;
    const sumPair = r.startFractions[r.colIdx] + r.startFractions[r.colIdx + 1];
    const newLeft = Math.min(sumPair - 0.05, Math.max(0.05, proposedLeft));
    const newRight = sumPair - newLeft;
    const next = [...r.startFractions];
    next[r.colIdx] = newLeft;
    next[r.colIdx + 1] = newRight;
    setLiveFractions(next);
  };
  const onResizePointerUp = (e: React.PointerEvent) => {
    if (!resizeRef.current) return;
    if (liveFractions) {
      onMutate(object.id, { columnFractions: liveFractions } as Partial<WhiteboardObject>);
      setLiveFractions(null);
    }
    // Guard the release: if the user alt-tabbed / switched desktops
    // mid-drag the browser fires `pointercancel` and drops capture
    // before pointer-up arrives. Calling release on a pointer we
    // don't hold throws `NotFoundError`. Same fix as the
    // canvas-level pointer machine.
    const target = e.currentTarget as HTMLDivElement;
    if (target.hasPointerCapture?.(e.pointerId)) {
      target.releasePointerCapture(e.pointerId);
    }
    resizeRef.current = null;
  };

  // BUG-RD3-table-object-2: document-level pointerup / pointercancel
  // fallback. The handle's own pointerup fires reliably WHEN capture
  // works, but if the release happens after the user clicks an
  // external window (browser dropping capture silently in some
  // engines) the resize state stays armed — the next stray pointer
  // event over the canvas re-enters the move handler with stale
  // `startFractions` / `startX`, producing a phantom jump on the
  // unrelated column. Listen on document so we always clear the ref.
  useEffect(() => {
    const onDocUp = () => {
      if (!resizeRef.current) return;
      resizeRef.current = null;
      setLiveFractions(null);
    };
    document.addEventListener("pointerup", onDocUp);
    document.addEventListener("pointercancel", onDocUp);
    return () => {
      document.removeEventListener("pointerup", onDocUp);
      document.removeEventListener("pointercancel", onDocUp);
    };
  }, []);

  // ── Render ──────────────────────────────────────────────────────
  return (
    <div
      ref={rootRef}
      onPointerDown={onPointerDown}
      // While a cell is edited a finger's presses on the table are its
      // own (a tap moves the editor, a drag scrolls), not the board's
      // hold or double-tap (use-canvas-touch-gestures).
      data-board-control={editing !== null ? "" : undefined}
      data-canvas-object-kind="table"
      data-canvas-object-id={object.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${object.x}px, ${object.y}px, 0)${object.rotation ? ` rotate(${object.rotation}deg)` : ""}`,
        width: object.w,
        height: object.h,
        boxSizing: "border-box",
        overflow: "auto",
        touchAction: rowsScroll ? "pan-x pan-y" : "none",
        ...(rowsScroll ? { overscrollBehavior: "contain" } : {}),
        background: "var(--card)",
        // 1 px, so its words wrap as they did; the rest of the pen's width is outside it.
        border: `1px solid ${outline}`,
        borderRadius: cssCorners(CARD_CORNERS),
        boxShadow: `0 0 0 0.75px ${outline}, ${sheetShadow(selected)}`,
        color: "var(--text)",
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        fontSize: TABLE_FONT_PX,
        cursor: object.locked ? "default" : "move",
        zIndex: object.z,
        opacity: object.locked ? 0.85 : 1,
      }}
    >
      <table
        style={{
          width: "100%",
          height: "100%",
          borderCollapse: "collapse",
          tableLayout: "fixed",
        }}
      >
        <colgroup>
          {fractions.map((f, i) => (
            <col key={i} style={{ width: `${(f * 100).toFixed(3)}%` }} />
          ))}
        </colgroup>
        {showHeader && headerRow && (
          <thead>
            <tr>
              {headerRow.map((cell, colIdx) => (
                <TableHeaderCell
                  key={colIdx}
                  label={`Header, column ${colIdx + 1}`}
                  text={cell}
                  isEditing={editing?.row === 0 && editing?.col === colIdx}
                  readOnly={readOnly || !!object.locked}
                  onStartEdit={() => setEditing({ row: 0, col: colIdx })}
                  onCommit={(text) => {
                    commitCell(0, colIdx, text);
                    setEditing(null);
                  }}
                  onMove={(dir) => {
                    if (dir === "next") moveEditingTo(0, colIdx + 1);
                    else if (dir === "prev") moveEditingTo(0, colIdx - 1);
                    else if (dir === "down") moveEditingTo(1, colIdx);
                  }}
                  onAddRow={(text) => commitCellAndAddRow(0, colIdx, text)}
                  editorRef={cellEditorRef}
                  onCellPointerDown={(e) => onCellPointerDown(0, colIdx, e)}
                  onCellPointerUp={onCellPointerUp}
                  onCellPointerCancel={onCellPointerCancel}
                  showResizeHandle={colIdx < numCols - 1 && !readOnly && !object.locked}
                  onResizePointerDown={(e) => onResizePointerDown(colIdx, e)}
                  onResizePointerMove={onResizePointerMove}
                  onResizePointerUp={onResizePointerUp}
                  borderColor={borderColor}
                  lastCol={colIdx === numCols - 1}
                  lastRow={rows.length === 1}
                  ruleColor={outline}
                  color={cellColor(object, { row: 0, col: colIdx })}
                  active={active?.row === 0 && active.col === colIdx}
                  clickEdits={selected}
                />
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {dataRows.map((row, dIdx) => {
            const rowIdx = showHeader ? dIdx + 1 : dIdx;
            return (
              <tr key={rowIdx}>
                {row.map((cell, colIdx) => (
                  <TableDataCell
                    key={colIdx}
                    label={`Row ${dIdx + 1}, column ${colIdx + 1}`}
                    text={cell}
                    isEditing={editing?.row === rowIdx && editing?.col === colIdx}
                    readOnly={readOnly || !!object.locked}
                    onStartEdit={() => setEditing({ row: rowIdx, col: colIdx })}
                    onCommit={(text) => {
                      commitCell(rowIdx, colIdx, text);
                      setEditing(null);
                    }}
                    onMove={(dir) => {
                      if (dir === "next") moveEditingTo(rowIdx, colIdx + 1);
                      else if (dir === "prev") moveEditingTo(rowIdx, colIdx - 1);
                      else if (dir === "down") moveEditingTo(rowIdx + 1, colIdx);
                    }}
                    onAddRow={(text) => commitCellAndAddRow(rowIdx, colIdx, text)}
                    editorRef={cellEditorRef}
                    onCellPointerDown={(e) => onCellPointerDown(rowIdx, colIdx, e)}
                    onCellPointerUp={onCellPointerUp}
                    onCellPointerCancel={onCellPointerCancel}
                    showResizeHandle={colIdx < numCols - 1 && !readOnly && !object.locked}
                    onResizePointerDown={(e) => onResizePointerDown(colIdx, e)}
                    onResizePointerMove={onResizePointerMove}
                    onResizePointerUp={onResizePointerUp}
                    borderColor={borderColor}
                    lastCol={colIdx === numCols - 1}
                    lastRow={rowIdx === rows.length - 1}
                    color={cellColor(object, { row: rowIdx, col: colIdx })}
                    active={active?.row === rowIdx && active.col === colIdx}
                    clickEdits={selected}
                  />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type CellMove = "next" | "prev" | "down";

/** What the open cell editor lets its table do: commit, then run `then`. */
interface CellEditorHandle {
  commitAnd: (then?: () => void) => void;
}

interface CellProps {
  /** Accessible name for the cell editor ("Row 2, column 3"). */
  label: string;
  text: string;
  isEditing: boolean;
  readOnly: boolean;
  onStartEdit: () => void;
  onCommit: (text: string) => void;
  onMove: (dir: CellMove) => void;
  /** Commits `text` and adds a row, editing on in it (the edit bar's Add row). */
  onAddRow: (text: string) => void;
  /** Set to the cell's editor while it's open. */
  editorRef: React.MutableRefObject<CellEditorHandle | null>;
  /** A press on the cell, and its lift (a finger's, while a cell is edited). */
  onCellPointerDown: (e: React.PointerEvent) => void;
  onCellPointerUp: (e: React.PointerEvent) => void;
  onCellPointerCancel: (e: React.PointerEvent) => void;
  showResizeHandle: boolean;
  onResizePointerDown: (e: React.PointerEvent) => void;
  onResizePointerMove: (e: React.PointerEvent) => void;
  onResizePointerUp: (e: React.PointerEvent) => void;
  borderColor: string;
  /** At the table's own edge, whose outline is its line there. */
  lastCol: boolean;
  lastRow: boolean;
  /** Its background, null for none. */
  color: string | null;
  /** The cell the bar's Row, Column and Cell colour work on: outlined. */
  active: boolean;
  /** A click opens it: the table is selected. */
  clickEdits: boolean;
}

/** `ruleColor`: of the two lines ruled under the header. */
function TableHeaderCell(props: CellProps & { ruleColor: string }) {
  return <CellBase as="th" headerStyle {...props} />;
}

/** Two lines under the header, the lower one the heavier: laid over the cell's foot, so its row is no taller. */
function HeaderRule({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: "absolute",
        left: 0,
        right: -1,
        bottom: -1,
        height: 5,
        boxSizing: "border-box",
        borderTop: `1px solid ${color}`,
        borderBottom: `2px solid ${color}`,
        pointerEvents: "none",
      }}
    />
  );
}

function TableDataCell(props: CellProps) {
  return <CellBase as="td" {...props} />;
}

function CellBase({
  as,
  label,
  text,
  isEditing,
  readOnly,
  onStartEdit,
  onCommit,
  onMove,
  onAddRow,
  editorRef,
  onCellPointerDown,
  onCellPointerUp,
  onCellPointerCancel,
  showResizeHandle,
  onResizePointerDown,
  onResizePointerMove,
  onResizePointerUp,
  borderColor,
  lastCol,
  lastRow,
  color,
  active,
  clickEdits,
  headerStyle = false,
  ruleColor = PEN,
}: CellProps & { as: "th" | "td"; headerStyle?: boolean; ruleColor?: string }) {
  const Tag = as;
  const paint = color ?? (headerStyle ? HEAD_PAINT : "transparent");
  return (
    <Tag
      onPointerDown={onCellPointerDown}
      onPointerUp={onCellPointerUp}
      onPointerCancel={onCellPointerCancel}
      onDoubleClick={(e) => {
        if (readOnly) return;
        // The Eraser's and the Laser's two presses open nothing, as on the
        // board (use-object-interactions' onObjectDoubleClick).
        if (isSweepTool(useCanvasStore.getState().tool)) return;
        e.stopPropagation();
        onStartEdit();
      }}
      style={{
        position: "relative",
        padding: 6,
        borderRight: `1px solid ${lastCol ? paint : borderColor}`,
        borderBottom: `1px solid ${lastRow ? paint : borderColor}`,
        verticalAlign: "top",
        textAlign: "start",
        fontWeight: headerStyle ? 600 : 400,
        background: paint,
        ...(color ? { color: readableInk(color) } : {}),
        ...(active && !isEditing
          ? { outline: `1px dashed ${color ? "currentColor" : "var(--accent)"}`, outlineOffset: -2 }
          : {}),
        cursor: !readOnly && clickEdits ? "text" : "inherit",
        // wrap long cell content; overflow scrolls inside the outer
        // <div> rather than the cell itself for predictable layout.
        wordBreak: "break-word",
        whiteSpace: "pre-wrap",
      }}
    >
      {isEditing ? (
        <CellEditor
          label={label}
          initial={text}
          onCommit={onCommit}
          onMove={onMove}
          onAddRow={onAddRow}
          handleRef={editorRef}
        />
      ) : (
        text || <span style={{ opacity: 0.35 }}>&nbsp;</span>
      )}
      {headerStyle && <HeaderRule color={ruleColor} />}
      {showResizeHandle && (
        <div
          aria-hidden="true"
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          // Wide invisible hit target so the user doesn't need pixel-
          // perfect aim, narrow visible line so it isn't busy. Sits
          // on the right border of the cell.
          style={{
            position: "absolute",
            top: 0,
            right: -3,
            width: 6,
            height: "100%",
            cursor: "col-resize",
            zIndex: 1,
          }}
        />
      )}
    </Tag>
  );
}

function CellEditor({
  label,
  initial,
  onCommit,
  onMove,
  onAddRow,
  handleRef,
}: {
  label: string;
  initial: string;
  onCommit: (text: string) => void;
  onMove: (dir: CellMove) => void;
  onAddRow: (text: string) => void;
  handleRef: React.MutableRefObject<CellEditorHandle | null>;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const valueRef = useRef(initial);
  // What the field had when it opened, or at its last commit: with nothing
  // typed since, the cell keeps the words it has now, which a teammate may
  // have written there meanwhile.
  const openedWithRef = useRef(initial);
  const words = () => {
    const untouched = valueRef.current === openedWithRef.current;
    openedWithRef.current = valueRef.current;
    return untouched ? initial : valueRef.current;
  };
  // On a touch screen the cell's 12 px text is set at 16 px and scaled
  // back down, as InlineEditor's is (lib/touch-text's editorFontFit): iOS
  // doesn't zoom in, and the row doesn't grow on each Next cell. The
  // field is a block a line high at 16 px, drawn at `s` from its corner:
  // as wide as the cell, and its margin takes back the height it gains.
  const coarse = useMediaQuery("(pointer: coarse)");
  const fit = editorFontFit(TABLE_FONT_PX, coarse);
  const s = fit.scale;
  // Committed already (Enter, Tab, Esc, the edit bar): the blur that
  // follows as the next cell takes over, or a touch keyboard's proxy
  // does (use-edit-on-touch), doesn't commit again. Only for that
  // update: an editor that stays (a one-cell table's Tab) commits again.
  const doneRef = useRef(false);
  const markDone = () => {
    doneRef.current = true;
    queueMicrotask(() => {
      doneRef.current = false;
    });
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);
  const commitAnd = (then?: () => void) => {
    markDone();
    onCommit(words());
    then?.();
  };
  const latest = useRef({ commitAnd, markDone, words, onMove, onAddRow });
  latest.current = { commitAnd, markDone, words, onMove, onAddRow };
  // The edit bar's Prev cell, Next cell and Add row (a touch keyboard has no Tab).
  const session = useMemo<EditSession>(
    () => ({
      table: {
        move: (dir) => latest.current.commitAnd(() => latest.current.onMove(dir)),
        addRow: () => {
          latest.current.markDone();
          latest.current.onAddRow(latest.current.words());
        },
      },
    }),
    []
  );
  useEditSession(session);
  useEffect(() => {
    const handle: CellEditorHandle = { commitAnd: (then) => latest.current.commitAnd(then) };
    handleRef.current = handle;
    return () => {
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [handleRef]);
  return (
    <input
      ref={ref}
      dir="auto"
      aria-label={label}
      defaultValue={initial}
      onChange={(e) => {
        valueRef.current = e.target.value;
      }}
      onBlur={() => {
        if (!doneRef.current) onCommit(words());
      }}
      // A touch keyboard's Return key goes on down the column.
      enterKeyHint="next"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          commitAnd(() => onMove("down"));
        } else if (e.key === "Tab") {
          e.preventDefault();
          commitAnd(() => onMove(e.shiftKey ? "prev" : "next"));
        } else if (e.key === "Escape") {
          e.preventDefault();
          commitAnd();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      // Set at 16 px itself on touch: out from under the board's floor.
      data-own-font={s < 1 ? "" : undefined}
      style={{
        ...(s < 1
          ? {
              display: "block",
              width: `${100 / s}%`,
              height: "1.25em",
              marginBottom: `${1.25 * (s - 1)}em`,
              transform: `scale(${s})`,
              transformOrigin: "0 0",
              fontSize: fit.fontSize,
            }
          : { width: "100%", fontSize: "inherit" }),
        boxSizing: "border-box",
        background: "transparent",
        border: "none",
        outline: `${1 / s}px solid var(--accent)`,
        outlineOffset: -1 / s,
        color: "inherit",
        fontFamily: "inherit",
        fontWeight: "inherit",
        padding: 0,
      }}
    />
  );
}
