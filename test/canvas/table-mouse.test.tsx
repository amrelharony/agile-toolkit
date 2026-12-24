/**
 * A table with a mouse: a press on a cell is the table's (it selects it and
 * drags it), a click on the selected one opens the cell, and another cell's
 * while one is edited goes on there. A new table opens in its first cell. A
 * column drag is one undo step. The bar's Row, Column and Cell colour work
 * on the cell last pressed, and a cell's colour stays with it as rows and
 * columns come and go.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tableFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import {
  cellColor,
  insertTableColumn,
  insertTableRow,
  removeTableColumnAt,
  removeTableRowAt,
  scopeColor,
  setCellColor,
} from "@/app/(tools)/canvas/lib/table-edit";
import { useEditSessionStore } from "@/app/(tools)/canvas/hooks/use-edit-session";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardTable } from "@/lib/stores/workspace-types";
import { isValidObject } from "@/lib/whiteboard/object-validator";

const BOARD = "board-table";
const ROWS = [
  ["A", "B"],
  ["1", "2"],
  ["3", "4"],
];
const table = tableFixture({ id: "t", boardId: BOARD, x: 100, y: 100, w: 200, h: 150, rows: ROWS });

let restore: () => void = () => {};
beforeEach(() => {
  restore = stubBoardLayout();
  localStorage.clear();
  useWorkspaceStore.setState({ whiteboardObjects: [table] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    editPoint: null,
    tableCell: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
  });
});
afterEach(() => {
  act(() => dismissBoardNote());
  cleanup();
  restore();
});

function renderBoard() {
  const edit = renderHook(() => useOpenCanvasActions());
  render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
    </BoardPortalHost>
  );
  return () => edit.result.current!;
}

const state = () => useCanvasStore.getState();
const tables = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardTable => o.type === "table"
  );
const now = () => tables().find((o) => o.id === "t")!;
const board = () => screen.getByRole("application");
const cellEl = (row: number, col: number) =>
  document.querySelector('[data-canvas-object-id="t"]')!.querySelectorAll("tr")[row].children[
    col
  ] as HTMLElement;
/** Where that cell is on the board, its middle. */
const spot = (row: number, col: number): [number, number] => [150 + col * 100, 125 + row * 50];
/** A mouse's click on a cell: the lift goes to what the press captured. */
const click = (row: number, col: number, captured = true) => {
  const [x, y] = spot(row, col);
  fireEvent(cellEl(row, col), pointerAt("pointerdown", "mouse", x, y));
  fireEvent(captured ? board() : cellEl(row, col), pointerAt("pointerup", "mouse", x, y));
};
const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: /column \d$/ });

describe("a mouse on a table", () => {
  it("selects it, then opens the cell a click lands on, then goes on to another", () => {
    renderBoard();
    click(1, 1);
    expect(state().selection).toEqual(["t"]);
    expect(screen.queryByRole("textbox", { name: /column \d$/ })).toBeNull();
    click(1, 1);
    expect(field()).toHaveAccessibleName("Row 1, column 2");
    fireEvent.change(field(), { target: { value: "two" } });
    // While one is edited the press stays the cell's own.
    click(2, 0, false);
    expect(field()).toHaveAccessibleName("Row 2, column 1");
    expect(now().rows[1]).toEqual(["1", "two"]);
    expect(now()).toMatchObject({ x: 100, y: 100 });
  });

  it("saves nothing for cells opened and left as they were: one undo step for one change", () => {
    const edit = renderBoard();
    const tab = () => fireEvent.keyDown(field(), { key: "Tab" });
    click(1, 0);
    click(1, 0);
    // Through three cells and out, nothing typed.
    tab();
    tab();
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(now()).toEqual(table);

    click(1, 0);
    fireEvent.change(field(), { target: { value: "Sara" } });
    tab();
    tab();
    tab();
    tab();
    expect(now().rows[1]).toEqual(["Sara", "2"]);
    expect(now().version).toBe(table.version + 1);
    fireEvent.keyDown(screen.queryByRole("textbox", { name: /column \d$/ }) ?? board(), {
      key: "Escape",
    });
    act(() => edit().undo());
    expect(now().rows).toEqual(ROWS);
  });

  it("keeps a teammate's words in a cell this person opened and typed nothing in", () => {
    renderBoard();
    click(1, 0);
    click(1, 0);
    const theirs = [["A", "B"], ["Sara", "2"], ROWS[2]];
    act(() =>
      useWorkspaceStore.setState({ whiteboardObjects: [{ ...table, rows: theirs, version: 5 }] })
    );
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(now()).toMatchObject({ rows: theirs, version: 5 });
    // Typed in, it says what was typed; put back to how it was opened too.
    click(1, 1);
    for (const words of ["two", "2"]) {
      fireEvent.change(field(), { target: { value: words } });
      fireEvent.keyDown(field(), { key: "Tab" });
      fireEvent.keyDown(field(), { key: "Tab", shiftKey: true });
      expect(now().rows[1]).toEqual(["Sara", words]);
    }
  });

  it("fills out a short row once, so Tab has the next cell to go to", () => {
    act(() =>
      useWorkspaceStore.setState({
        whiteboardObjects: [{ ...table, rows: [["A", "B"], ["1"], ["3", "4"]] }],
      })
    );
    renderBoard();
    click(1, 0);
    click(1, 0);
    fireEvent.keyDown(field(), { key: "Tab" });
    expect(field()).toHaveAccessibleName("Row 1, column 2");
    fireEvent.keyDown(field(), { key: "Tab" });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(now().rows[1]).toEqual(["1", ""]);
    expect(now().version).toBe(table.version + 1);
  });

  it("opens nothing with Shift, which takes it out of the selection", () => {
    renderBoard();
    click(1, 1);
    const [x, y] = spot(1, 1);
    fireEvent(cellEl(1, 1), pointerAt("pointerdown", "mouse", x, y, { shiftKey: true }));
    fireEvent(board(), pointerAt("pointerup", "mouse", x, y, { shiftKey: true }));
    expect(state().selection).toEqual([]);
    expect(state().editingObjectId).toBeNull();
  });

  it("draws a new one ready to type in its first cell", () => {
    renderBoard();
    act(() => state().setTool("table"));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 500, 400));
    fireEvent(board(), pointerAt("pointerup", "mouse", 500, 400));
    const made = tables().find((o) => o.id !== "t")!;
    expect(state().selection).toEqual([made.id]);
    expect(field()).toHaveAccessibleName("Header, column 1");
    expect(field()).toHaveFocus();
  });

  it("drags a column's edge in any row, as one undo step", () => {
    const edit = renderBoard();
    const handle = cellEl(2, 0).querySelector<HTMLElement>('[aria-hidden="true"]')!;
    fireEvent(handle, pointerAt("pointerdown", "mouse", 200, 225));
    for (const x of [210, 220, 230]) fireEvent(handle, pointerAt("pointermove", "mouse", x, 225));
    // Shown as it goes, saved as it's let go.
    expect(now().columnFractions).toBeUndefined();
    fireEvent(handle, pointerAt("pointerup", "mouse", 230, 225));
    expect(now().columnFractions).toEqual([expect.closeTo(0.65), expect.closeTo(0.35)]);
    act(() => edit().undo());
    expect(now().columnFractions).toBeUndefined();
  });
});

describe("the bar's Row, Column and Cell colour", () => {
  const chip = (name: RegExp) => screen.getByRole("button", { name });

  it("work on the cell last pressed", () => {
    const edit = renderBoard();
    click(1, 0);
    fireEvent.click(chip(/^Row: Row 1$/));
    fireEvent.click(screen.getByRole("button", { name: "Add row above" }));
    expect(now().rows).toEqual([
      ["A", "B"],
      ["", ""],
      ["1", "2"],
      ["3", "4"],
    ]);
    // On to the new row, so a second pick is about that one.
    expect(state().tableCell).toEqual({ id: "t", row: 1, col: 0 });
    fireEvent.click(chip(/^Column: 1 of 2$/));
    fireEvent.click(screen.getByRole("button", { name: "Add column right" }));
    expect(now().rows[0]).toEqual(["A", "", "B"]);
    act(() => edit().undo());
    act(() => edit().undo());
    expect(now().rows).toEqual(ROWS);
  });

  it("colour the cell, or its whole row, and take the colour off", () => {
    renderBoard();
    click(1, 1);
    fireEvent.click(chip(/^Cell colour: Row 1, column 2$/));
    const popover = screen.getByTestId("table-color-popover");
    const swatches = () =>
      within(within(popover).getByRole("group", { name: "Cell colour" })).getAllByRole("button");
    fireEvent.click(swatches()[1]);
    const color = cellColor(now(), { row: 1, col: 1 });
    expect(color).toMatch(/^#/);
    expect(cellColor(now(), { row: 1, col: 0 })).toBeNull();
    fireEvent.click(within(popover).getByRole("radio", { name: "Its row" }));
    fireEvent.click(swatches()[1]);
    expect(cellColor(now(), { row: 1, col: 0 })).toBe(color);
    expect(cellColor(now(), { row: 2, col: 1 })).toBeNull();
    fireEvent.click(swatches()[0]);
    expect(cellColor(now(), { row: 1, col: 1 })).toBeNull();
    expect(isValidObject(now())).toBe(true);
  });

  it("aren't there for two objects, nor for a locked table", () => {
    useWorkspaceStore.setState({ whiteboardObjects: [{ ...table, locked: true }] });
    renderBoard();
    act(() => state().setSelection(["t"]));
    expect(screen.queryByRole("button", { name: /^Row: / })).toBeNull();
    expect(document.querySelector("[data-table-add]")).toBeNull();
  });
});

describe("a table with all the rows and columns a shared board takes", () => {
  const grid = (rows: number, cols: number) =>
    Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${r}.${c}`));
  const strip = (side: "bottom" | "right") =>
    document.querySelector<HTMLElement>(`[data-table-add="${side}"]`)!;

  // A note shows once the task that said it is done.
  const press = (el: HTMLElement) => act(async () => void fireEvent.click(el));

  it("takes no 501st row, and says so", async () => {
    useWorkspaceStore.setState({ whiteboardObjects: [{ ...table, rows: grid(500, 1) }] });
    renderBoard();
    act(() => state().setSelection(["t"]));
    await press(strip("bottom"));
    expect(now().rows).toHaveLength(500);
    expect(isValidObject(now())).toBe(true);
    expect(getBoardNote()?.text).toBe("A table holds 500 rows at most");
    fireEvent.click(screen.getByRole("button", { name: /^Row: / }));
    expect(screen.getByRole("button", { name: "Add row below" })).toBeDisabled();
    // The other way there is room.
    fireEvent.click(strip("right"));
    expect(now().rows[0]).toEqual(["0.0", ""]);
  });

  it("keeps the text typed in a cell, open still, when the edit bar's Add row finds no room", async () => {
    const rows = grid(500, 1);
    useWorkspaceStore.setState({ whiteboardObjects: [{ ...table, rows }] });
    renderBoard();
    act(() => state().setSelection(["t"]));
    act(() => state().setEditingObjectId("t"));
    const cell = document.activeElement as HTMLInputElement;
    expect(cell).toHaveAccessibleName("Header, column 1");
    fireEvent.change(cell, { target: { value: "Name" } });
    await act(async () => useEditSessionStore.getState().session!.table!.addRow());
    expect(now().rows).toEqual([["Name"], ...rows.slice(1)]);
    expect(getBoardNote()?.text).toBe("A table holds 500 rows at most");
    expect(document.activeElement).toBe(cell);
  });

  it("nor a 51st column", async () => {
    useWorkspaceStore.setState({ whiteboardObjects: [{ ...table, rows: grid(2, 50) }] });
    renderBoard();
    act(() => state().setSelection(["t"]));
    await press(strip("right"));
    expect(now().rows[0]).toHaveLength(50);
    expect(getBoardNote()?.text).toBe("A table holds 50 columns at most");
    fireEvent.click(screen.getByRole("button", { name: /^Column: / }));
    for (const name of ["Add column left", "Add column right"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
  });
});

describe("lib/table-edit, anywhere in a table", () => {
  const red = { ...table, ...setCellColor(table, { row: 1, col: 1 }, "cell", "#fca5a5") };
  const after = (patch: object | null) => ({ ...red, ...patch }) as WhiteboardTable;

  it("keeps a cell's colour with it as rows and columns come and go", () => {
    expect(cellColor(after(insertTableRow(red, 1)), { row: 2, col: 1 })).toBe("#fca5a5");
    expect(cellColor(after(insertTableColumn(red, 0)), { row: 1, col: 2 })).toBe("#fca5a5");
    expect(cellColor(after(removeTableRowAt(red, 2)), { row: 1, col: 1 })).toBe("#fca5a5");
    expect(cellColor(after(removeTableColumnAt(red, 0)), { row: 1, col: 0 })).toBe("#fca5a5");
    // A row an older client added has no colours yet: it takes one all the same.
    const older = { ...red, rows: [...red.rows, ["", ""]] };
    expect(cellColor(older, { row: 3, col: 0 })).toBeNull();
    const last = { ...older, ...setCellColor(older, { row: 3, col: 0 }, "row", "#fde68a") };
    expect(scopeColor(last as WhiteboardTable, { row: 3, col: 0 }, "row")).toBe("#fde68a");
    expect(isValidObject(last)).toBe(true);
  });

  it("keeps the other columns' widths, the table's box taking the change", () => {
    const wide = { ...table, columnFractions: [0.25, 0.75] };
    const px = (t: WhiteboardTable) => t.columnFractions!.map((f) => f * t.w);
    expect(px({ ...wide, ...insertTableColumn(wide, 1) } as WhiteboardTable)).toEqual([
      expect.closeTo(50),
      expect.closeTo(100),
      expect.closeTo(150),
    ]);
    expect(px({ ...wide, ...removeTableColumnAt(wide, 0) } as WhiteboardTable)).toEqual([
      expect.closeTo(150),
    ]);
  });

  it("leaves plain rows when the header goes, and never an empty table", () => {
    expect(removeTableRowAt(table, 0)).toMatchObject({ rows: ROWS.slice(1), headerRow: false });
    const two = { ...table, rows: ROWS.slice(0, 2) };
    expect(removeTableRowAt(two, 1)).toBeNull();
    expect(removeTableColumnAt({ ...table, rows: [["A"], ["1"]] }, 0)).toBeNull();
  });

  it("refuses a colour that isn't one", () => {
    expect(isValidObject({ ...table, cellColors: [["url(x)"]] })).toBe(false);
    expect(isValidObject({ ...table, cellColors: "red" })).toBe(false);
  });
});
