/**
 * Dense objects by touch (PR 13 of the mobile-first Canvas plan).
 *
 * - A table: a finger on an unselected one pans the board and its tap
 *   selects it; on the selected one a tap edits the cell under it (the
 *   keyboard rising in the same tap) and a drag moves it; a double-tap
 *   goes straight to the cell. While a cell is edited, a tap on another
 *   moves the editor there and a drag scrolls the rows (touch-action).
 *   The keyboard reveal pans the edited cell into view, not the table.
 *   The same on a tablet (coarse, not compact); a viewer's selected table
 *   scrolls its rows; a grouped one moves with its group.
 * - The More sheet's Table group: rows, columns and a column-width
 *   stepper with its own column picker, one undo step each, for a finger;
 *   a tablet's hold menu has the same; a mouse keeps the table's own
 *   buttons, which a coarse pointer doesn't draw.
 * - Votes and timers work in one tap, selected or not; a mind map's
 *   collapse toggle and a kanban's column headers are 44 px to a finger,
 *   and a finger's resize handles give way to the toggle, to a comment
 *   pin on the selected object and to a selected timer's buttons.
 *
 * jsdom has no layout: sizes are asserted from class names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import {
  kanbanFixture,
  mindMapNodeFixture,
  stickyFixture,
  tableFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import {
  TABLE_MENU_HEIGHT,
  objectMenuSide,
} from "@/app/(tools)/canvas/components/canvas-object-menu";
import { KEYBOARD_PROXY_SELECTOR } from "@/app/(tools)/canvas/hooks/use-edit-on-touch";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";
import {
  localBoxToWorld,
  tableCellAt,
  tableCellBox,
} from "@/app/(tools)/canvas/lib/board-hit-test";
import {
  COLUMN_WIDTH_STEP,
  MIN_COLUMN_FRACTION,
  addTableColumn,
  addTableRow,
  removeTableColumn,
  removeTableRow,
  stepTableColumn,
  tableFractions,
} from "@/app/(tools)/canvas/lib/table-edit";
import {
  KANBAN_HEADER_HIT_CLASS,
  WORLD_CORNER_TOUCH_HIT_CLASS,
  WORLD_TOUCH_HIT_PAIR_FIRST_CLASS,
  WORLD_TOUCH_HIT_PAIR_SECOND_CLASS,
  pairTouchHitBox,
} from "@/app/(tools)/canvas/lib/touch-hit";
import { timerButtonsBox } from "@/app/(tools)/canvas/components/objects/timer-object";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import type { WhiteboardObject, WhiteboardTable } from "@/lib/stores/workspace-types";

const BOARD = "board-dense";
// At the default camera a client point is the board point. The table's
// four cells are 100 x 80 (jsdom lays no rows out: they share its height).
const table = tableFixture({ id: "t", boardId: BOARD, x: 100, y: 100, w: 200, h: 160, z: 1 });
const vote = votingFixture({ id: "v", boardId: BOARD, x: 400, y: 60, w: 240, h: 140, z: 2 });
const timer = timerFixture({ id: "tm", boardId: BOARD, x: 400, y: 240, w: 160, h: 100, z: 3 });
const kanban = kanbanFixture({ id: "k", boardId: BOARD, x: 100, y: 360, w: 400, h: 200, z: 0 });
const ALL: WhiteboardObject[] = [table, vote, timer, kanban];

let restoreLayout: () => void;
const realMatchMedia = window.matchMedia;

/** A touch screen (pointer: coarse), never a compact board by its size. */
function stubCoarse() {
  window.matchMedia = ((query: string) => ({
    matches: query === "(pointer: coarse)",
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function reset(objects: WhiteboardObject[] = ALL) {
  localStorage.clear();
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({
    selectMore: false,
    keepToolLocked: false,
    keepProportions: null,
    boardPointer: null,
    sheet: null,
  });
  useWorkspaceStore.setState({
    whiteboardObjects: objects,
    whiteboardActivityLog: [],
    whiteboardCommentThreads: [],
  });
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
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
  });
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  reset();
});

afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  Reflect.deleteProperty(window, "visualViewport");
  Reflect.deleteProperty(document.documentElement, "clientHeight");
  restoreLayout();
});

/** The page's compact bottom row, as canvas-client lays it out. */
function Row() {
  const editing = useCanvasStore((s) => s.editingObjectId !== null);
  return (
    <BoardBottomRow side="right" hidden={editing}>
      <BottomRowBar role="editor" />
    </BoardBottomRow>
  );
}

function renderBoard(props: { readOnly?: boolean } = {}) {
  const undo = renderHook(() => useUndoAvailability(BOARD));
  const edit = renderHook(() => useOpenCanvasActions());
  render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} {...props} />
      <Row />
    </BoardPortalHost>
  );
  return { canUndo: () => undo.result.current.canUndo, edit: () => edit.result.current! };
}

const state = () => useCanvasStore.getState();
const board = () => screen.getByRole("application");
const proxy = () => document.querySelector<HTMLTextAreaElement>(KEYBOARD_PROXY_SELECTOR)!;
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;
const findTable = (id = "t") => find(id) as WhiteboardTable;
const select = (...ids: string[]) => act(() => state().setSelection(ids));
/** Table `id`'s cell at (`row`, `col`), the header row 0. */
const cellEl = (row: number, col: number, id = "t") =>
  objectEl(id).querySelectorAll("tr")[row].children[col] as HTMLElement;
const field = (name: string) => screen.getByRole("textbox", { name });
const handleEls = () => Array.from(document.querySelectorAll<HTMLElement>("[data-resize-handle]"));
const handleIds = () => handleEls().map((el) => el.getAttribute("data-resize-handle"));

/**
 * The resize handle or rotation knob a finger's press at (x, y) lands on,
 * from their targets' styles (screen px), if any: they're over the board
 * in z, so they take it from whatever the board draws there.
 */
function handleTargetAt(x: number, y: number): HTMLElement | null {
  const knob = screen.queryByRole("slider", { name: "Rotate selection" });
  let hit: HTMLElement | null = null;
  for (const el of [...handleEls(), ...(knob ? [knob] : [])]) {
    const left = parseFloat(el.style.left);
    const top = parseFloat(el.style.top);
    const inside =
      x >= left &&
      x < left + parseFloat(el.style.width) &&
      y >= top &&
      y < top + parseFloat(el.style.height);
    if (inside) hit = el;
  }
  return hit;
}

/** A finger's press on `el` at (x, y); returns whether nothing prevented it. */
const press = (el: Element, x: number, y: number, type = "touch") =>
  fireEvent(el, pointerAt("pointerdown", type, x, y));
const move = (x: number, y: number, type = "touch") =>
  fireEvent(board(), pointerAt("pointermove", type, x, y));
/** The lift, where the browser sends it: to the element the press captured. */
const lift = (el: Element, x: number, y: number, type = "touch") =>
  fireEvent(el, pointerAt("pointerup", type, x, y));
const tap = (el: Element, x: number, y: number, type = "touch") => {
  press(el, x, y, type);
  lift(el, x, y, type);
};

/**
 * What took focus while `run` ran, in order. Synchronous: what it records
 * was focused in the gesture, as iOS needs for its keyboard.
 */
function focusedDuring(run: () => void): Element[] {
  const seen: Element[] = [];
  const on = (e: FocusEvent) => seen.push(e.target as Element);
  document.addEventListener("focusin", on, true);
  try {
    run();
  } finally {
    document.removeEventListener("focusin", on, true);
  }
  return seen;
}

describe("a table under a finger", () => {
  it("unselected, is the board's: a tap selects it, editing nothing", () => {
    const { canUndo } = renderBoard();
    tap(cellEl(1, 1), 250, 220);
    expect(state().selection).toEqual(["t"]);
    expect(state().editingObjectId).toBeNull();
    expect(canUndo()).toBe(false);
  });

  it("unselected, a drag on it pans the board, the table staying put", () => {
    const frames = stubFrames();
    try {
      renderBoard();
      press(cellEl(1, 1), 250, 220);
      move(250, 240);
      move(250, 260);
      act(() => frames.run());
      lift(board(), 250, 260);
      expect(state().camera).toEqual({ x: 0, y: -40, zoom: 1 });
      expect(findTable()).toMatchObject({ x: 100, y: 100 });
      expect(state().selection).toEqual([]);
    } finally {
      frames.restore();
    }
  });

  it("selected, a tap edits the cell under it, the keyboard's proxy focused in the tap", () => {
    renderBoard();
    select("t");
    let unprevented = true;
    const seen = focusedDuring(() => {
      // No compatibility mousedown after it to take focus back to the board.
      unprevented = press(cellEl(1, 1), 250, 220);
      lift(board(), 250, 220);
    });
    expect(unprevented).toBe(false);
    expect(seen[0]).toBe(proxy());
    expect(document.activeElement).toBe(field("Row 1, column 2"));
    expect(state().editingObjectId).toBe("t");
    // The point it opened at was read once, and is gone.
    expect(state().editPoint).toBeNull();
    expect(state().tableCell).toEqual({ id: "t", row: 1, col: 1 });
  });

  it("selected, a drag past the slop moves it, and edits nothing", () => {
    renderBoard();
    select("t");
    press(cellEl(0, 0), 150, 140);
    move(155, 140);
    expect(findTable()).toMatchObject({ x: 100 });
    move(180, 150);
    lift(board(), 180, 150);
    expect(findTable()).toMatchObject({ x: 130, y: 110 });
    expect(state().editingObjectId).toBeNull();
  });

  it("a double-tap on an unselected one goes straight to the cell", () => {
    renderBoard();
    tap(cellEl(1, 0), 150, 220);
    tap(cellEl(1, 0), 150, 220);
    expect(state().editingObjectId).toBe("t");
    expect(document.activeElement).toBe(field("Row 1, column 1"));
    expect(state().editPoint).toBeNull();
  });

  it("takes no finger's drag for its own rows until a cell is edited", () => {
    renderBoard();
    const root = objectEl("t");
    expect(root.style.touchAction).toBe("none");
    select("t");
    expect(root.style.touchAction).toBe("none");
    expect(root).not.toHaveAttribute("data-board-control");
    tap(cellEl(1, 1), 250, 220);
    // Edited: a drag scrolls its rows, its scroll kept from the board's.
    expect(root.style.touchAction).toBe("pan-x pan-y");
    expect(root.style.overscrollBehavior).toBe("contain");
    // Its presses are its own: no board hold or double-tap on them.
    expect(root).toHaveAttribute("data-board-control");
  });

  it("selected but locked, its rows scroll under a finger", () => {
    reset([{ ...table, locked: true }]);
    renderBoard();
    select("t");
    expect(objectEl("t").style.touchAction).toBe("pan-x pan-y");
    // A tap edits nothing.
    tap(cellEl(1, 1), 250, 220);
    expect(state().editingObjectId).toBeNull();
  });

  it("selected by a viewer's tap on a read-only board, its rows scroll under a finger", () => {
    renderBoard({ readOnly: true });
    expect(objectEl("t").style.touchAction).toBe("none");
    tap(cellEl(1, 1), 250, 220);
    expect(state().selection).toEqual(["t"]);
    expect(objectEl("t").style.touchAction).toBe("pan-x pan-y");
    expect(objectEl("t").style.overscrollBehavior).toBe("contain");
    // A second tap edits nothing, and it draws no edit buttons.
    tap(cellEl(1, 1), 250, 220);
    expect(state().editingObjectId).toBeNull();
    expect(within(objectEl("t")).queryByRole("button", { name: "Add row" })).toBeNull();
  });

  it("in a selected group, a finger's drag moves the group, not the board", () => {
    const sticky = stickyFixture({ id: "s", boardId: BOARD, x: 400, y: 100, groupId: "g" });
    reset([{ ...table, groupId: "g" }, sticky]);
    renderBoard();
    // A tap takes the group whole.
    tap(cellEl(1, 1), 250, 220);
    expect(state().selection).toEqual(["t", "s"]);
    press(cellEl(1, 1), 250, 220);
    move(260, 220);
    move(280, 230);
    lift(board(), 280, 230);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(findTable()).toMatchObject({ x: 130, y: 110 });
    expect(find("s")).toMatchObject({ x: 430, y: 110 });
  });

  it("a mouse's press on a cell selects the table, and moves it, as on any object", () => {
    renderBoard();
    press(cellEl(1, 1), 250, 220, "mouse");
    lift(board(), 250, 220, "mouse");
    expect(state().selection).toEqual(["t"]);
    expect(state().editingObjectId).toBeNull();
    // The bar's Row, Column and Cell colour, and the width stepper, work on it.
    expect(state().tableCell).toEqual({ id: "t", row: 1, col: 1 });
    press(cellEl(1, 1), 250, 220, "mouse");
    move(280, 230, "mouse");
    lift(board(), 280, 230, "mouse");
    expect(findTable()).toMatchObject({ x: 130, y: 110 });
    expect(state().editingObjectId).toBeNull();
  });
});

describe("a table under a tablet's finger (coarse, not compact)", () => {
  function tablet(objects: WhiteboardObject[] = ALL) {
    reset(objects);
    localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
    stubCoarse();
  }

  it("unselected, a tap selects it; selected, a tap edits the cell under it in the same tap", () => {
    tablet();
    renderBoard();
    expect(document.documentElement).not.toHaveAttribute(FORCE_COMPACT_ATTR);
    tap(cellEl(1, 1), 250, 220);
    expect(state().selection).toEqual(["t"]);
    expect(state().editingObjectId).toBeNull();
    const seen = focusedDuring(() => {
      press(cellEl(1, 1), 250, 220);
      lift(board(), 250, 220);
    });
    expect(seen[0]).toBe(proxy());
    expect(document.activeElement).toBe(field("Row 1, column 2"));
    expect(state().tableCell).toEqual({ id: "t", row: 1, col: 1 });
  });

  it("selected, a drag past the slop moves it, and a double-tap goes straight to the cell", () => {
    tablet();
    renderBoard();
    select("t");
    press(cellEl(0, 0), 150, 140);
    move(180, 150);
    lift(board(), 180, 150);
    expect(findTable()).toMatchObject({ x: 130, y: 110 });
    expect(state().editingObjectId).toBeNull();
    act(() => state().setSelection([]));
    tap(cellEl(1, 0), 180, 230);
    tap(cellEl(1, 0), 180, 230);
    expect(document.activeElement).toBe(field("Row 1, column 1"));
  });

  it("pans the edited cell clear of the keyboard, and follows it to the next", () => {
    const frames = stubFrames();
    try {
      const tall = tableFixture({
        id: "tall",
        boardId: BOARD,
        x: 100,
        y: 100,
        w: 200,
        h: 400,
        rows: [
          ["H1", "H2"],
          ["a", "b"],
          ["c", "d"],
          ["e", "f"],
          ["g", "h"],
        ],
      });
      tablet([tall]);
      // A keyboard leaving 300 of the 600 px page above it.
      Object.defineProperty(document.documentElement, "clientHeight", {
        configurable: true,
        value: 600,
      });
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        value: {
          height: 300,
          offsetTop: 0,
          scale: 1,
          addEventListener: () => {},
          removeEventListener: () => {},
        },
      });
      renderBoard();
      select("tall");
      // Row 1 (180 to 260) is above the keyboard already: the board stays.
      tap(cellEl(1, 0, "tall"), 150, 220);
      expect(document.activeElement).toBe(field("Row 1, column 1"));
      act(() => frames.run(2));
      expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
      // Row 4 (420 to 500) is under it: its bottom 8 px over the keyboard's
      // top (300), the cell's, not the whole table's; never a zoom.
      tap(cellEl(4, 0, "tall"), 150, 470);
      expect(document.activeElement).toBe(field("Row 4, column 1"));
      act(() => frames.run(2));
      expect(state().camera.zoom).toBe(1);
      expect(state().camera.x).toBe(0);
      expect(500 - state().camera.y).toBe(292);
    } finally {
      frames.restore();
    }
  });
});

describe("a finger on the cells while one is edited", () => {
  /** Edits cell (1, 1) by a finger's tap on the selected table. */
  function editCell() {
    const tools = renderBoard();
    select("t");
    tap(cellEl(1, 1), 250, 220);
    expect(document.activeElement).toBe(field("Row 1, column 2"));
    return tools;
  }
  const typeIn = (value: string) =>
    fireEvent.change(document.activeElement!, { target: { value } });

  it("a tap on another cell keeps the text and moves the editor there, the keyboard held up", () => {
    // Every write of the board's objects, to count the table's.
    const upsert = useWorkspaceStore.getState().upsertWhiteboardObjects;
    const writes = vi.fn(upsert);
    useWorkspaceStore.setState({ upsertWhiteboardObjects: writes });
    try {
      editCell();
      writes.mockClear();
      typeIn("X");
      const seen = focusedDuring(() => tap(cellEl(0, 0), 150, 140));
      expect(seen[0]).toBe(proxy());
      expect(document.activeElement).toBe(field("Header, column 1"));
      expect(state().editingObjectId).toBe("t");
      // Committed once: the proxy taking the field's focus isn't a second.
      expect(writes.mock.calls.filter(([o]) => o.some((x) => x.id === "t"))).toHaveLength(1);
      expect(findTable().rows).toEqual([
        ["A", "B"],
        ["1", "X"],
      ]);
      expect(state().tableCell).toEqual({ id: "t", row: 0, col: 0 });
    } finally {
      useWorkspaceStore.setState({ upsertWhiteboardObjects: upsert });
    }
  });

  it("a tap on the edited cell itself leaves its field be", () => {
    editCell();
    const now = field("Row 1, column 2");
    const seen = focusedDuring(() => tap(cellEl(1, 1), 290, 250));
    expect(seen).toEqual([]);
    expect(document.activeElement).toBe(now);
  });

  it("a drag on the cells moves no editor (it scrolls the rows), nor does a cancelled press", () => {
    editCell();
    press(cellEl(0, 0), 150, 140);
    lift(cellEl(0, 0), 150, 170);
    expect(document.activeElement).toBe(field("Row 1, column 2"));
    press(cellEl(0, 0), 150, 140);
    fireEvent(cellEl(0, 0), pointerAt("pointercancel", "touch", 150, 140));
    lift(cellEl(0, 0), 150, 140);
    expect(document.activeElement).toBe(field("Row 1, column 2"));
  });

  it("a double-tap there opens no other edit, and leaves no point behind", () => {
    editCell();
    tap(cellEl(0, 1), 250, 140);
    tap(cellEl(0, 1), 250, 140);
    expect(document.activeElement).toBe(field("Header, column 2"));
    expect(state().editPoint).toBeNull();
  });
});

describe("the edited cell kept above the keyboard", () => {
  // Five rows of 80 (jsdom lays none out): from 100 to 500 on the board.
  const tall = tableFixture({
    id: "tall",
    boardId: BOARD,
    x: 100,
    y: 100,
    w: 200,
    h: 400,
    rows: [
      ["H1", "H2"],
      ["a", "b"],
      ["c", "d"],
      ["e", "f"],
      ["g", "h"],
    ],
  });
  /** The edit bar's box, 48 px tall, its bottom its lift above the board's (600). */
  function barBoxNow(bar: HTMLElement): [number, number, number, number] {
    const lift = /(\d+)px\)$/.exec(bar.parentElement?.style.bottom ?? "");
    const bottom = 600 - (lift ? Number(lift[1]) : 8);
    return [0, bottom - 48, 800, bottom];
  }
  function stubChrome() {
    return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      const chrome = this.hasAttribute("data-board-chrome");
      const bar = chrome && this.getAttribute("data-testid") === "edit-accessory-bar";
      const [left, top, right, bottom] = bar
        ? barBoxNow(this)
        : chrome
          ? [0, 0, 0, 0]
          : [0, 0, 800, 600];
      return {
        x: left,
        y: top,
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        toJSON: () => ({}),
      } as DOMRect;
    });
  }
  /** A keyboard leaving `height` of the 600 px page above it. */
  function keyboard(height: number) {
    Object.defineProperty(document.documentElement, "clientHeight", {
      configurable: true,
      value: 600,
    });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        height,
        offsetTop: 0,
        scale: 1,
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    });
  }
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    frames = stubFrames();
  });
  afterEach(() => frames.restore());

  it("pans the cell, not the whole table, clear of the keyboard, and follows it to the next", () => {
    reset([tall]);
    stubChrome();
    keyboard(300);
    renderBoard();
    select("tall");
    tap(cellEl(1, 0, "tall"), 150, 220);
    expect(document.activeElement).toBe(field("Row 1, column 1"));
    act(() => frames.run(2));
    // The cell's bottom (260) 8 px over the edit bar's top (244), the bar
    // 8 px over the keyboard's (300); never a zoom.
    expect(state().camera.zoom).toBe(1);
    expect(state().camera.x).toBe(0);
    expect(260 - state().camera.y).toBe(236);

    // On to the last row's cell, under the keyboard: the board pans on to it.
    tap(cellEl(4, 0, "tall"), 150, 470);
    expect(document.activeElement).toBe(field("Row 4, column 1"));
    act(() => frames.run(2));
    expect(500 - state().camera.y).toBe(236);
  });

  it("keeps a kanban column's name in view as it's edited, not the kanban's name tab", () => {
    // Three columns of 400: Done's from 900 to 1300 on the board.
    const wide = kanbanFixture({
      id: "wk",
      boardId: BOARD,
      x: 100,
      y: 100,
      w: 1200,
      h: 300,
      z: 1,
      label: "Team",
      columns: ["todo", "doing", "done"],
      columnLabels: ["To Do", "Doing", "Done"],
    });
    reset([wide]);
    stubChrome();
    keyboard(300);
    renderBoard();
    // Panned to Done: 300 to 700 on the 800 px screen.
    act(() => useCanvasStore.setState({ camera: { x: 600, y: 0, zoom: 1 } }));
    const head = objectEl("wk").querySelector('[data-kanban-column="2"]')!;
    tap(head, 500, 114);
    tap(head, 500, 114);
    expect(state().editingObjectId).toBe("wk");
    expect(field("Column name")).toHaveValue("Done");
    act(() => frames.run(2));
    // Done's name still on screen (the name tab, at 106, would take the
    // board back left and Done off its right edge).
    const left = 900 - state().camera.x;
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + 400).toBeLessThanOrEqual(800);
    expect(state().camera.zoom).toBe(1);
  });
});

describe("the More sheet's Table group", () => {
  const openMore = () => act(() => useBoardChromeStore.getState().openSheet("more"));
  const group = () =>
    within(screen.getByTestId("more-sheet")).getByRole("region", { name: "Table" });
  const tile = (name: string) => within(group()).getByRole("button", { name });

  it("adds and removes rows and columns, one undo step each, staying open", () => {
    const { edit } = renderBoard();
    select("t");
    openMore();
    expect(within(group()).getByText("2 rows, 2 columns")).toBeInTheDocument();
    // A header and one row: that row stays.
    expect(tile("Remove last row")).toBeDisabled();

    fireEvent.click(tile("Add row"));
    expect(findTable().rows).toEqual([
      ["A", "B"],
      ["1", "2"],
      ["", ""],
    ]);
    expect(useBoardChromeStore.getState().sheet).toBe("more");
    expect(within(group()).getByText("3 rows, 2 columns")).toBeInTheDocument();
    fireEvent.click(tile("Remove last row"));
    expect(findTable().rows).toHaveLength(2);

    fireEvent.click(tile("Add column"));
    expect(findTable().rows).toEqual([
      ["A", "B", ""],
      ["1", "2", ""],
    ]);
    fireEvent.click(tile("Remove last column"));
    fireEvent.click(tile("Remove last column"));
    expect(findTable().rows).toEqual([["A"], ["1"]]);
    expect(tile("Remove last column")).toBeDisabled();

    act(() => edit().undo());
    expect(findTable().rows).toEqual([
      ["A", "B"],
      ["1", "2"],
    ]);
    act(() => edit().undo());
    expect(findTable().rows[0]).toHaveLength(3);
  });

  it("steps the width of the column last tapped, saying the width", () => {
    const { edit } = renderBoard();
    select("t");
    openMore();
    // Before a cell is tapped, the first column's.
    let stepper = within(group()).getByRole("group", { name: "Column 1 width" });
    expect(within(stepper).getByText("50%")).toBeInTheDocument();
    const wider = within(stepper).getByRole("button", { name: "Make column 1 wider" });
    expect(wider.className).toContain("h-11");
    expect(wider.className).toContain("w-11");
    fireEvent.click(wider);
    expect(findTable().columnFractions?.[0]).toBeCloseTo(0.5 + COLUMN_WIDTH_STEP);
    expect(within(stepper).getByText("55%")).toBeInTheDocument();
    expect(within(stepper).getByText("55%").tagName).toBe("OUTPUT");
    expect(within(stepper).getByText("55%")).toHaveAttribute("aria-live", "polite");
    act(() => edit().undo());
    expect(findTable().columnFractions).toBeUndefined();

    act(() => state().setTableCell({ id: "t", row: 1, col: 1 }));
    stepper = within(group()).getByRole("group", { name: "Column 2 width" });
    fireEvent.click(within(stepper).getByRole("button", { name: "Make column 2 narrower" }));
    const f = findTable().columnFractions!;
    expect(f[1]).toBeCloseTo(0.45);
    expect(f[0] + f[1]).toBeCloseTo(1);
    expect(useBoardChromeStore.getState().sheet).toBe("more");
  });

  it("picks the stepper's column itself, the sheet open over the board", () => {
    reset([
      tableFixture({
        ...table,
        rows: [
          ["A", "B", "C"],
          ["1", "2", "3"],
        ],
      }),
    ]);
    const { edit } = renderBoard();
    select("t");
    openMore();
    const picker = within(group()).getByRole("group", { name: "Column" });
    const prev = within(picker).getByRole("button", { name: "Previous column" });
    const next = within(picker).getByRole("button", { name: "Next column" });
    for (const b of [prev, next]) expect(b).toHaveClass("h-11", "w-11");
    expect(within(picker).getByText("1 of 3")).toHaveAttribute("aria-live", "polite");
    expect(prev).toBeDisabled();
    // No tap on a cell asked for: the sheet's scrim would take it.
    expect(within(group()).queryByText(/Tap a cell/)).toBeNull();

    fireEvent.click(next);
    fireEvent.click(next);
    expect(within(picker).getByText("3 of 3")).toBeInTheDocument();
    expect(next).toBeDisabled();
    expect(state().tableCell).toEqual({ id: "t", row: 0, col: 2 });
    const stepper = within(group()).getByRole("group", { name: "Column 3 width" });
    fireEvent.click(within(stepper).getByRole("button", { name: "Make column 3 wider" }));
    expect(findTable().columnFractions?.[2]).toBeCloseTo(1 / 3 + COLUMN_WIDTH_STEP);
    expect(useBoardChromeStore.getState().sheet).toBe("more");

    // Back one, from the cell a hold or an edit picked: its row is kept.
    act(() => state().setTableCell({ id: "t", row: 1, col: 1 }));
    fireEvent.click(prev);
    expect(state().tableCell).toEqual({ id: "t", row: 1, col: 0 });
    // Picking is no edit.
    act(() => edit().undo());
    expect(findTable().columnFractions).toBeUndefined();
  });

  it("wraps a stepper's controls under its name as a whole when they don't fit beside it", () => {
    renderBoard();
    select("t");
    openMore();
    for (const name of ["Column", "Column 1 width"]) {
      const row = within(group()).getByRole("group", { name });
      expect(row).toHaveClass("flex", "flex-wrap");
      const [label, controls] = Array.from(row.children) as HTMLElement[];
      // The name keeps a width it fits in (in rem, so it grows with the
      // text) and breaks its words, never running under the buttons.
      expect(label).toHaveClass("min-w-32", "flex-1", "break-words");
      expect(controls).toHaveClass("flex", "shrink-0");
      expect(within(controls).getAllByRole("button")).toHaveLength(2);
    }
  });

  it("has nothing to change on a locked table", () => {
    reset([{ ...table, locked: true }]);
    renderBoard();
    select("t");
    openMore();
    for (const name of ["Add row", "Remove last row", "Add column", "Remove last column"]) {
      expect(tile(name)).toBeDisabled();
    }
    expect(within(group()).getByRole("button", { name: "Make column 1 wider" })).toBeDisabled();
  });

  it("leaves a mouse the + strips at the table's edges, which a finger doesn't get", () => {
    reset([{ ...table, columnFractions: [0.6, 0.6] }]);
    const { edit } = renderBoard();
    select("t");
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    expect(findTable().rows).toEqual([
      ["A", "B", ""],
      ["1", "2", ""],
    ]);
    // Stored widths that drifted from 1 shared out from their sum, and the
    // table as much wider, so the columns there keep theirs.
    expect(findTable().columnFractions).toEqual([
      expect.closeTo(1 / 3),
      expect.closeTo(1 / 3),
      expect.closeTo(1 / 3),
    ]);
    expect(findTable().w).toBeCloseTo(table.w * 1.5);
    fireEvent.click(screen.getByRole("button", { name: "Add row" }));
    expect(findTable().rows).toHaveLength(3);
    expect(findTable().h).toBeCloseTo(table.h * 1.5);
    act(() => edit().undo());
    act(() => edit().undo());
    expect(findTable()).toMatchObject({ rows: table.rows, w: table.w, h: table.h });
    cleanup();

    stubCoarse();
    renderBoard();
    select("t");
    expect(document.querySelector("[data-table-add]")).toBeNull();
  });

  it("isn't there for anything but one table", () => {
    renderBoard();
    select("t", "v");
    openMore();
    expect(
      within(screen.getByTestId("more-sheet")).queryByRole("region", { name: "Table" })
    ).toBeNull();
  });
});

describe("a table's rows, columns and widths in a tablet's hold menu", () => {
  /** A touch screen too big for a compact board (a tablet). */
  function tablet(objects: WhiteboardObject[] = ALL) {
    reset(objects);
    localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
    stubCoarse();
  }
  /** A finger held on the cell at (`row`, `col`) of the table, at (x, y). */
  function holdCell(row: number, col: number, x: number, y: number) {
    press(cellEl(row, col), x, y);
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS + 50));
    lift(board(), x, y);
  }
  const menu = () => screen.getByRole("menu", { name: "Object actions" });
  const item = (name: string) => within(menu()).getByRole("menuitem", { name });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  it("are there for a hold on a cell, the widths its column's, each pick leaving the menu open", () => {
    tablet();
    const { edit } = renderBoard();
    select("t");
    holdCell(1, 1, 250, 220);
    expect(state().editingObjectId).toBeNull();
    expect(menu()).toHaveAttribute("data-side", "right");
    for (const name of ["Add row", "Add column", "Remove last column", "Make column 2 wider"]) {
      expect(item(name)).toHaveClass("pointer-coarse:min-h-11");
    }
    // A header and one row: that row stays.
    expect(item("Remove last row")).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(item("Add row"));
    expect(findTable().rows).toHaveLength(3);
    expect(within(menu()).getByText("Column 2 width: 50%")).toBeInTheDocument();
    fireEvent.click(item("Make column 2 narrower"));
    expect(findTable().columnFractions?.[1]).toBeCloseTo(0.45);
    expect(within(menu()).getByText("Column 2 width: 45%")).toHaveAttribute("aria-live", "polite");
    fireEvent.click(item("Add column"));
    expect(findTable().rows[0]).toHaveLength(3);

    // One undo step each.
    act(() => edit().undo());
    expect(findTable().rows[0]).toHaveLength(2);
    act(() => edit().undo());
    expect(findTable().columnFractions).toBeUndefined();
    act(() => edit().undo());
    expect(findTable().rows).toHaveLength(2);
  });

  it("an unselected table's hold selects it and opens them, from the cell held", () => {
    tablet();
    renderBoard();
    holdCell(1, 0, 150, 220);
    expect(state().selection).toEqual(["t"]);
    expect(item("Make column 1 wider")).toBeInTheDocument();
    // On the side that has room for the table's rows, though the hold
    // selected it as the menu opened: here, beside the finger.
    expect(objectMenuSide(220, window.innerHeight, TABLE_MENU_HEIGHT)).toBe("right");
    expect(menu()).toHaveAttribute("data-side", "right");
  });

  it("have nothing to change on a locked table, and aren't there for anything else", () => {
    tablet([{ ...table, locked: true }, vote]);
    renderBoard();
    select("t");
    holdCell(1, 1, 250, 220);
    for (const name of ["Add row", "Add column", "Remove last column", "Make column 2 wider"]) {
      expect(item(name)).toHaveAttribute("aria-disabled", "true");
    }
    fireEvent.keyDown(menu(), { key: "Escape" });
    act(() => state().setSelection(["v"]));
    press(screen.getByText("Estimate?"), 420, 75);
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS + 50));
    expect(within(menu()).queryByRole("menuitem", { name: "Add row" })).toBeNull();
  });
});

describe("lib/table-edit", () => {
  const t = (extra: Partial<WhiteboardTable> = {}) => tableFixture(extra);

  it("builds a row's and a column's patches, the table's box with them", () => {
    const { w, h } = t();
    expect(addTableRow(t())).toEqual({
      h: h * 1.5,
      rows: [
        ["A", "B"],
        ["1", "2"],
        ["", ""],
      ],
    });
    expect(removeTableRow(t())).toBeNull();
    expect(removeTableRow(t({ headerRow: false }))).toEqual({ rows: [["A", "B"]], h: h / 2 });
    // Stored widths that drifted from 1 are shared out from their sum.
    const added = addTableColumn(t({ columnFractions: [0.6, 0.6] })) as WhiteboardTable;
    expect(added.columnFractions).toEqual([
      expect.closeTo(1 / 3),
      expect.closeTo(1 / 3),
      expect.closeTo(1 / 3),
    ]);
    const removed = removeTableColumn(t({ columnFractions: [0.25, 0.75] })) as WhiteboardTable;
    expect(removed).toEqual({ rows: [["A"], ["1"]], columnFractions: [1], w: w * 0.25 });
  });

  it("steps a column by its step, the others giving or taking in proportion, never under the narrowest", () => {
    const three = t({ rows: [["a", "b", "c"]], columnFractions: [0.5, 0.3, 0.2] });
    const wider = stepTableColumn(three, 0, 1) as WhiteboardTable;
    expect(wider.columnFractions![0]).toBeCloseTo(0.55);
    // 0.25 and 0.15 above the narrowest: they give 5 x 0.25/0.4 and 5 x 0.15/0.4.
    expect(wider.columnFractions![1]).toBeCloseTo(0.3 - 0.05 * (0.25 / 0.4));
    expect(wider.columnFractions![2]).toBeCloseTo(0.2 - 0.05 * (0.15 / 0.4));
    const narrower = stepTableColumn(three, 0, -1) as WhiteboardTable;
    expect(narrower.columnFractions).toEqual([
      expect.closeTo(0.45),
      expect.closeTo(0.33),
      expect.closeTo(0.22),
    ]);

    // At the narrowest it goes no narrower; with the others there, no wider.
    const thin = t({ columnFractions: [MIN_COLUMN_FRACTION, 1 - MIN_COLUMN_FRACTION] });
    expect(stepTableColumn(thin, 0, -1)).toBeNull();
    expect(stepTableColumn(thin, 1, 1)).toBeNull();
    // Nearly there: as far as it goes.
    const near = t({ columnFractions: [0.07, 0.93] });
    expect((stepTableColumn(near, 0, -1) as WhiteboardTable).columnFractions).toEqual([
      expect.closeTo(MIN_COLUMN_FRACTION),
      expect.closeTo(1 - MIN_COLUMN_FRACTION),
    ]);
    // One column has no width to step.
    expect(stepTableColumn(t({ rows: [["a"]] }), 0, 1)).toBeNull();
    expect(tableFractions(t())).toEqual([0.5, 0.5]);
  });

  it("finds a cell's box as tableCellAt finds the cell, scrolled and turned", () => {
    const grid = { w: 200, h: 160, rows: table.rows };
    const box = tableCellBox(grid, [0.25, 0.75], [30, 130], { row: 1, col: 1 }, { x: 0, y: 20 })!;
    expect(box).toEqual({ x: 50, y: 10, w: 150, h: 130 });
    const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    expect(tableCellAt(grid, [0.25, 0.75], [30, 130], mid, { x: 0, y: 20 })).toEqual({
      row: 1,
      col: 1,
    });
    // Rows not laid out yet share the height.
    expect(tableCellBox(grid, [0.5, 0.5], [0, 0], { row: 1, col: 0 })).toEqual({
      x: 0,
      y: 80,
      w: 100,
      h: 80,
    });
    // A quarter turn about the table's centre (200, 180).
    const turned = localBoxToWorld({ ...table, rotation: 90 }, { x: 0, y: 0, w: 100, h: 80 });
    expect(turned.x).toBeCloseTo(200);
    expect(turned.y).toBeCloseTo(80);
    expect(turned.w).toBeCloseTo(80);
    expect(turned.h).toBeCloseTo(100);
  });
});

describe("votes and timers", () => {
  it("a vote is one tap, selected or not, and selects nothing", () => {
    renderBoard();
    const option = screen.getByRole("button", { name: "Vote 3" });
    press(option, 450, 150);
    lift(option, 450, 150);
    fireEvent.click(option);
    expect(Object.values((find("v") as { votes: Record<string, string> }).votes)).toEqual(["3"]);
    expect(state().selection).toEqual([]);
  });

  it("has 44 px buttons to a finger, its 36 px minimum in a class a coarse pointer's can win over", () => {
    renderBoard();
    const option = screen.getByRole("button", { name: "Vote 3" });
    expect(option).toHaveClass("min-touch-coarse", "min-w-9");
    expect(option.style.minWidth).toBe("");
    expect(option.style.height).toBe("36px");
    // A round runs Reveal, then New round (PR 11): no Hide or Reset now.
    for (const name of ["Vote 3", "Reveal votes", "Start timer", "Reset timer"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAttribute("data-board-control");
      // Their rows are the controls' too, gaps and all.
      expect(button.parentElement).toHaveAttribute("data-board-control");
    }
    for (const name of ["Vote 3", "Reveal votes"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("min-touch-coarse");
    }
  });

  it("keeps a timer's buttons 26 px in its box, 44 on screen to a finger from a hit area each", () => {
    const classesOf = (el: HTMLElement) => el.className.split(/\s+/).filter(Boolean);
    const hasAll = (el: HTMLElement, cls: string) =>
      cls.split(" ").every((c) => classesOf(el).includes(c));
    renderBoard();
    const start = screen.getByRole("button", { name: "Start timer" });
    const reset = screen.getByRole("button", { name: "Reset timer" });
    for (const button of [start, reset]) {
      // Laid out as drawn: a 44 px minimum would spill the timer's label
      // and buttons out of its 100 px box.
      expect(button).not.toHaveClass("min-touch-coarse");
      expect(classesOf(button).some((c) => /^(pointer-coarse:)?min-[hw]-/.test(c))).toBe(false);
      expect(button.style).toMatchObject({ position: "relative", width: "26px", height: "26px" });
      // A coarse pointer's only, 44 px on screen at the board's zoom.
      for (const c of classesOf(button)) expect(c.startsWith("pointer-coarse:before:")).toBe(true);
    }
    expect(hasAll(start, WORLD_TOUCH_HIT_PAIR_FIRST_CLASS)).toBe(true);
    expect(hasAll(reset, WORLD_TOUCH_HIT_PAIR_SECOND_CLASS)).toBe(true);
    expect(WORLD_TOUCH_HIT_PAIR_FIRST_CLASS).toContain("44px/var(--board-zoom,1)");
    // Each grows away from the other, from half the 4 px gap: never over it.
    expect(classesOf(start)).toContain("pointer-coarse:before:right-[-2px]");
    expect(classesOf(reset)).toContain("pointer-coarse:before:left-[-2px]");
    // Pause, in Start's place, the same.
    fireEvent.click(start);
    expect(
      hasAll(screen.getByRole("button", { name: "Pause timer" }), WORLD_TOUCH_HIT_PAIR_FIRST_CLASS)
    ).toBe(true);
  });

  it("a timer starts in one tap, selecting nothing", () => {
    renderBoard();
    const start = screen.getByRole("button", { name: "Start timer" });
    press(start, 450, 300);
    lift(start, 450, 300);
    fireEvent.click(start);
    expect(find("tm")).toMatchObject({ running: true });
    expect(state().selection).toEqual([]);
  });

  it("finds a timer's buttons where it draws them, and their hit area 44 px on screen", () => {
    // An older, smaller timer's column (label, time, row) is 92.4 px tall,
    // centred in its 100; without the label, 69.6.
    const old = { x: 10, y: 20, w: 140, h: 100, durationSec: 300 };
    const box = timerButtonsBox({ ...old, label: "Timer" });
    expect(box).toMatchObject({ x: 52, w: 56, h: 26 });
    expect(box.y).toBeCloseTo(20 + 70.2);
    expect(timerButtonsBox(old).y).toBeCloseTo(20 + 58.8);
    // The row at half size on screen: each hit area 44 px from the gap's
    // middle, and as tall. Big enough on screen, the row itself.
    expect(pairTouchHitBox({ x: 100, y: 100, w: 24, h: 11 })).toEqual({
      x: 68,
      y: 83.5,
      w: 88,
      h: 44,
    });
    const big = { x: 100, y: 100, w: 144, h: 66 };
    expect(pairTouchHitBox(big)).toEqual(big);
  });

  it.each([1, 2])(
    "selected at zoom %s, its buttons lie under no finger's handle, and a tap there starts it",
    (zoom) => {
      stubCoarse();
      // The default timer, its label and all.
      const made = { ...timer, w: 180, h: 130, label: "Timer" };
      reset([made]);
      renderBoard();
      act(() => state().setCamera({ x: 0, y: 0, zoom }));
      select("tm");
      // Every handle, but the bottom edge's where its target would cover them.
      const bottom = zoom === 1 ? [] : ["s"];
      expect(handleIds()).toEqual(["nw", "n", "ne", "e", "se", ...bottom, "sw", "w"]);
      // The buttons end the timer's centred column: its label (13 px at line
      // height 1.6) and its time (36% of its height, at 1.1), then the row
      // 4 px under them, 26 px tall. Their middles, and their hit areas'
      // outer ends.
      const rowMid = made.y + made.h / 2 + (13 * 1.6 + 2 + 46.8 * 1.1 + 4 + 26) / 2 - 13;
      for (const x of [made.x + 75, made.x + 105]) {
        expect(handleTargetAt(x * zoom, rowMid * zoom)).toBeNull();
      }
      for (const dx of [-43, 43]) {
        expect(handleTargetAt((made.x + 90) * zoom + dx, rowMid * zoom + 21)).toBeNull();
      }
      const start = screen.getByRole("button", { name: "Start timer" });
      press(start, (made.x + 75) * zoom, rowMid * zoom);
      lift(start, (made.x + 75) * zoom, rowMid * zoom);
      fireEvent.click(start);
      expect(find("tm")).toMatchObject({ running: true });
      expect(state().selection).toEqual(["tm"]);
    }
  );

  it("a hold on a vote's row of options opens no menu; on its question, the object's", () => {
    renderBoard();
    const menus = vi.fn();
    document.addEventListener("contextmenu", menus);
    vi.useFakeTimers();
    try {
      const row = screen.getByRole("button", { name: "Vote 3" }).parentElement!;
      press(row, 470, 150);
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS + 50));
      lift(row, 470, 150);
      expect(menus).not.toHaveBeenCalled();

      // Held, the vote is picked up; put down where it was, its menu opens.
      const question = screen.getByText("Estimate?");
      press(question, 420, 75);
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS + 50));
      expect(state().selection).toEqual(["v"]);
      expect(menus).not.toHaveBeenCalled();
      lift(question, 420, 75);
      expect(menus).toHaveBeenCalled();
    } finally {
      document.removeEventListener("contextmenu", menus);
    }
  });
});

describe("a mind map's collapse toggle", () => {
  const root = mindMapNodeFixture({ id: "m1", boardId: BOARD, x: 100, y: 100, w: 120, h: 40 });
  const child = mindMapNodeFixture({
    id: "m2",
    boardId: BOARD,
    x: 300,
    y: 100,
    w: 120,
    h: 40,
    parentNodeId: "m1",
    mindMapId: root.mindMapId,
  });
  const toggle = () => screen.getByRole("button", { name: /(Collapse|Expand) children/ });

  it("is 44 px on screen to a finger, drawn at 22, grown out over the board, not into the node", () => {
    reset([root, child]);
    renderBoard();
    select("m1");
    const classes = toggle().className.split(/\s+/).filter(Boolean);
    for (const c of WORLD_CORNER_TOUCH_HIT_CLASS.split(" ")) expect(classes).toContain(c);
    // At the board's zoom: 44 screen px however far out it is.
    expect(WORLD_CORNER_TOUCH_HIT_CLASS).toContain("44px/var(--board-zoom,1)");
    // From its bottom-left, the node's side: up and to the right only.
    expect(classes).toContain("pointer-coarse:before:bottom-0");
    expect(classes).toContain("pointer-coarse:before:left-0");
    expect(classes.some((c) => c.includes("inset"))).toBe(false);
    // A fine pointer keeps the drawn box.
    for (const c of classes) expect(c.startsWith("pointer-coarse:")).toBe(true);
    expect(toggle().style).toMatchObject({
      position: "absolute",
      top: "-10px",
      right: "-10px",
      width: "22px",
      height: "22px",
    });
  });

  it.each([
    ["one corner", 0.5],
    ["the corners", 1],
    ["every handle", 3],
  ])(
    "lies under no finger's handle with %s (zoom %s), and a tap there collapses the branch",
    (_tier, zoom) => {
      stubCoarse();
      reset([root, child]);
      renderBoard();
      act(() => state().setCamera({ x: 0, y: 0, zoom }));
      select("m1");
      expect(handleEls().length).toBeGreaterThan(0);
      expect(handleIds()).not.toContain("ne");
      // The toggle's middle on screen: it hangs 10 px out of the selected
      // node's padding edge, 2 px inside its border, up and to the right.
      expect(handleTargetAt((root.x + root.w - 3) * zoom, (root.y + 3) * zoom)).toBeNull();
      fireEvent.click(toggle());
      expect(find("m1")).toMatchObject({ collapsed: true });
    }
  );

  it("has the corner to itself, and the handle there is back once the toggle goes", () => {
    reset([root, child]);
    renderBoard();
    select("m1");
    // A mouse's 8 px square there would take the click on the toggle's middle.
    expect(handleIds()).toHaveLength(7);
    expect(handleIds()).not.toContain("ne");
    cleanup();

    stubCoarse();
    reset([root, child]);
    renderBoard();
    select("m1");
    expect(handleIds()).toEqual(["nw", "se", "sw"]);
    // Edited, the node shows no toggle.
    act(() => state().setEditingObjectId("m1"));
    expect(screen.queryByRole("button", { name: /(Collapse|Expand) children/ })).toBeNull();
    expect(handleIds()).toEqual(["nw", "ne", "se", "sw"]);
  });
});

describe("a comment pin on the selected object", () => {
  const sticky = stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
  const thread = {
    id: "th1",
    boardId: BOARD,
    objectId: "s",
    x: 0,
    y: 0,
    comments: [{ id: "c1", author: "u1", text: "Hi", at: "2026-01-01T00:00:00.000Z" }],
  };
  function renderPinned() {
    reset([sticky]);
    useWorkspaceStore.setState({ whiteboardCommentThreads: [thread] });
    renderBoard();
    select("s");
  }
  const pin = () => screen.getByRole("button", { name: /Comment thread 1 of 1/ });

  it("lies under no finger's handle, and a tap opens its thread", () => {
    stubCoarse();
    renderPinned();
    expect(handleIds()).toEqual(["nw", "n", "ne", "e", "s", "sw", "w"]);
    // The pin points 4 px inside the sticky's bottom-right corner.
    expect(handleTargetAt(sticky.x + sticky.w - 4, sticky.y + sticky.h - 4)).toBeNull();
    fireEvent.click(pin());
    expect(useBoardChromeStore.getState().commentThreadId).toBe("th1");
    expect(state().selection).toEqual(["s"]);
  });

  it("leaves a mouse its corner handle", () => {
    renderPinned();
    expect(handleIds()).toContain("se");
  });
});

describe("a kanban's column headers", () => {
  const strip = () => objectEl("k").querySelectorAll<HTMLElement>('[data-canvas-title-tab="k"]')[1];

  it("are a 44 px band to a finger, a coarse pointer's only, after the name tab", () => {
    renderBoard();
    const tabs = objectEl("k").querySelectorAll('[data-canvas-title-tab="k"]');
    // The name tab, the band, and each column's name over it (a
    // double-tap there renames the column: Canvas round 2, PR 5).
    expect(tabs).toHaveLength(2 + kanban.columns.length);
    expect(tabs[0]).toHaveTextContent("Sprint board");
    expect(tabs[2]).toHaveAttribute("data-kanban-column", "0");
    expect(strip()).toHaveAttribute("aria-hidden", "true");
    expect(strip().className).toBe(KANBAN_HEADER_HIT_CLASS);
    expect(strip()).toHaveClass("hidden", "pointer-coarse:block");
    expect(KANBAN_HEADER_HIT_CLASS).toContain("44px/var(--board-zoom,1)");
  });

  it("take the kanban with a tap or a hold, where its body is board", () => {
    const frames = stubFrames();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      renderBoard();
      press(strip(), 300, 370);
      act(() => void vi.advanceTimersByTime(LONG_PRESS_MS + 50));
      expect(state().selection).toEqual(["k"]);
      move(310, 370);
      move(320, 370);
      lift(board(), 320, 370);
      expect(find("k")).toMatchObject({ x: 120, y: 360 });
      expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });

      act(() => state().setSelection([]));
      press(objectEl("k"), 300, 500);
      move(320, 500);
      act(() => frames.run());
      lift(board(), 320, 500);
      expect(state().selection).toEqual([]);
      expect(find("k")).toMatchObject({ x: 120 });
      expect(state().camera).toEqual({ x: -20, y: 0, zoom: 1 });
    } finally {
      frames.restore();
    }
  });
});
