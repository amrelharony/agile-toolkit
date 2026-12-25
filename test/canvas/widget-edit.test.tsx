/**
 * A widget's own text, edited in place (Canvas round 2, PR 5): a vote's
 * question, a timer's label, a plain kanban's name and its columns'
 * names. A double-click (a finger's double-tap) or Enter opens it, as it
 * opens a sticky's; Enter or a press outside saves it as one undo step.
 * A column's name opens where it was double-clicked, and the bar's Edit
 * columns renames, adds and takes away columns. None of these editors
 * chains to a next one (that's a sticky's), and a Sprint board's text is
 * its sprint's: nothing of it opens here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  cardFixture,
  kanbanFixture,
  stickyFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { canEditSelection } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { SPRINT_BOARD_TOOL } from "@/app/(tools)/canvas/lib/live-board-ids";
import {
  addColumnPatch,
  columnKey,
  kanbanPartAt,
  lockedRightOf,
  removeColumnEntries,
  renameColumnPatch,
} from "@/app/(tools)/canvas/lib/kanban-columns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { issuesToCards } from "@/lib/whiteboard/jira-import";
import { MAX_SHORT_LEN, MAX_TITLE_LEN } from "@/lib/whiteboard/object-validator";
import type {
  WhiteboardKanbanFrame,
  WhiteboardObject,
  WhiteboardVoting,
} from "@/lib/stores/workspace-types";

const BOARD = "board-widgets";
const vote = votingFixture({ id: "v1", boardId: BOARD, x: 40, y: 40, w: 240, h: 160, z: 1 });
const timer = timerFixture({
  id: "t1",
  boardId: BOARD,
  x: 40,
  y: 300,
  w: 140,
  h: 100,
  z: 2,
  label: "Retro",
});
const kanban = kanbanFixture({
  id: "k1",
  boardId: BOARD,
  x: 400,
  y: 100,
  w: 600,
  h: 400,
  z: 3,
  label: "Team board",
  columns: ["todo", "doing", "done"],
  columnLabels: ["To Do", "Doing", "Done"],
});
const sprint = kanbanFixture({
  id: "sb",
  boardId: BOARD,
  x: 40,
  y: 440,
  w: 300,
  h: 150,
  z: 4,
  label: "Sprint 7",
  sourceRef: { tool: SPRINT_BOARD_TOOL, entityId: "sp7" },
});
const ALL: WhiteboardObject[] = [vote, timer, kanban, sprint];

let restoreLayout: () => void;

function reset(objects: WhiteboardObject[] = ALL) {
  localStorage.clear();
  useBoardChromeStore.setState({ selectMore: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    editPoint: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  reset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
});

function UndoProbe() {
  const { canUndo } = useUndoAvailability(BOARD);
  return <span data-testid="can-undo">{String(canUndo)}</span>;
}

function renderBoard(objects?: WhiteboardObject[]) {
  if (objects) reset(objects);
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
      <UndoProbe />
    </BoardPortalHost>
  );
}

const state = () => useCanvasStore.getState();
const board = () => screen.getByRole("application");
const objects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const find = <T extends WhiteboardObject>(id: string) =>
  objects().find((o) => o.id === id) as T | undefined;
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const columnEl = (id: string, i: number) =>
  objectEl(id).querySelector(`[data-kanban-column="${i}"]`) as HTMLElement;
const canUndo = () => screen.getByTestId("can-undo").textContent === "true";
const field = (name: string) => screen.getByRole("textbox", { name });

/** Types `text` over what the editor holds, and presses Enter. */
function typeAndEnter(el: HTMLElement, text: string, init: KeyboardEventInit = {}) {
  fireEvent.change(el, { target: { value: text } });
  fireEvent.keyDown(el, { key: "Enter", ...init });
}

describe("lib/kanban-columns", () => {
  it("tells a column's name from the kanban's by where the edit started", () => {
    expect(kanbanPartAt(kanban, { x: 450, y: 110 })).toBe(0);
    expect(kanbanPartAt(kanban, { x: 950, y: 120 })).toBe(2);
    expect(kanbanPartAt(kanban, { x: 450, y: 300 })).toBe("name");
    expect(kanbanPartAt(kanban, { x: 450, y: 90 })).toBe("name");
    // Zoomed out, a finger's band of names is 44 px on screen: deeper on the board.
    expect(kanbanPartAt(kanban, { x: 650, y: 170 }, 0.5)).toBe(1);
  });

  it("renames, adds and takes away columns, keeping their cards where they are", () => {
    expect(renameColumnPatch(kanban, 1, "  Review ")).toEqual({
      columnLabels: ["To Do", "Review", "Done"],
    });
    // A blank or unchanged name keeps the old.
    expect(renameColumnPatch(kanban, 1, "  ")).toBeNull();
    expect(renameColumnPatch(kanban, 1, "Doing")).toBeNull();
    expect(columnKey("Blocked!", ["todo"])).toBe("blocked");
    expect(columnKey("To-do", ["to_do"])).toBe("to_do_2");
    expect(addColumnPatch(kanban, "Blocked")).toEqual({
      columns: ["todo", "doing", "done", "blocked"],
      columnLabels: ["To Do", "Doing", "Done", "Blocked"],
      w: 800,
    });
    const inDone = cardFixture({
      id: "c",
      x: 850,
      y: 200,
      w: 100,
      h: 80,
      frameId: "k1",
      status: "done",
    });
    // A column with a card in it stays; the last column too.
    expect(removeColumnEntries(kanban, 2, [kanban, inDone])).toBeNull();
    expect(removeColumnEntries({ ...kanban, columns: ["todo"] }, 0, [kanban])).toBeNull();
    // Taking one away moves the cards right of it left with their columns.
    expect(removeColumnEntries(kanban, 1, [kanban, inDone])).toEqual([
      {
        id: "k1",
        patch: { columns: ["todo", "done"], columnLabels: ["To Do", "Done"], w: 400 },
      },
      { id: "c", patch: { x: 650 } },
    ]);
  });

  it("goes by what is in a column by where it is: a Jira import's cards, stickies too", () => {
    // An import's cards carry their column's status, but no frameId.
    const imported = issuesToCards(BOARD, [
      { key: "A-1", summary: "Login", status: "To Do" },
      { key: "A-2", summary: "Search", status: "In Progress" },
      { key: "A-3", summary: "Pay", status: "Done" },
    ]);
    const k = imported.find((o): o is WhiteboardKanbanFrame => o.type === "kanban")!;
    const [todo, doing, done] = imported.filter((o) => o.type === "card");
    expect(doing.frameId).toBeUndefined();
    const colW = k.w / 3;
    // A column with an imported card in it stays; so does one with a sticky.
    expect(removeColumnEntries(k, 1, imported)).toBeNull();
    const withoutDoing = imported.filter((o) => o.id !== doing.id);
    const note = stickyFixture({ id: "n", x: k.x + colW + 20, y: k.y + 300, w: 100, h: 100 });
    expect(removeColumnEntries(k, 1, [...withoutDoing, note])).toBeNull();
    // Taken away, what's right of it moves left with its column, by where
    // it is: the imported card and a sticky in Done, not what's outside.
    const inDone = stickyFixture({ id: "d", x: k.x + 2 * colW + 20, y: k.y + 300, w: 100, h: 100 });
    const outside = stickyFixture({ id: "o", x: k.x + k.w + 40, y: k.y + 300, w: 100, h: 100 });
    const entries = removeColumnEntries(k, 1, [...withoutDoing, inDone, outside]);
    expect(entries?.map((e) => e.id)).toEqual([k.id, done.id, "d"]);
    expect(entries?.[1].patch).toEqual({ x: done.x - colW });
    expect(entries?.[2].patch).toEqual({ x: inDone.x - colW });
    expect(entries?.some((e) => e.id === todo.id)).toBe(false);
  });

  it("keeps a column while something locked right of it would have to move", () => {
    // A locked sticky in Done (locked so nobody drags it) can't slide left.
    const wip = stickyFixture({ id: "w", x: 850, y: 300, w: 100, h: 100, locked: true });
    expect(lockedRightOf(kanban, 1, [kanban, wip])).toEqual([wip]);
    expect(removeColumnEntries(kanban, 1, [kanban, wip])).toBeNull();
    // Right of the last column there's nothing to move: Done can go.
    const inTodo = { ...wip, x: 450 };
    expect(lockedRightOf(kanban, 2, [kanban, inTodo])).toEqual([]);
    expect(removeColumnEntries(kanban, 2, [kanban, inTodo])?.map((e) => e.id)).toEqual(["k1"]);
  });
});

describe("a widget's text, edited in place", () => {
  it("a double-click edits a vote's question; Enter saves it as one undo step", () => {
    renderBoard();
    fireEvent.doubleClick(objectEl("v1"));
    expect(state().editingObjectId).toBe("v1");
    const question = field("Vote question");
    expect(question).toHaveValue("Estimate?");
    expect(document.activeElement).toBe(question);
    typeAndEnter(question, "How big is login?");
    expect(find<WhiteboardVoting>("v1")?.question).toBe("How big is login?");
    expect(state().editingObjectId).toBeNull();
    expect(canUndo()).toBe(true);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find<WhiteboardVoting>("v1")?.question).toBe("Estimate?");
  });

  it("a double-click on a vote's buttons votes, and opens nothing", () => {
    renderBoard();
    fireEvent.doubleClick(within(objectEl("v1")).getByRole("button", { name: "Vote 3" }));
    fireEvent.doubleClick(within(objectEl("t1")).getByRole("button", { name: "Start timer" }));
    expect(state().editingObjectId).toBeNull();
  });

  it("Enter opens a selected vote's, timer's or kanban's text, as a sticky's", () => {
    renderBoard();
    for (const [id, name, value] of [
      ["v1", "Vote question", "Estimate?"],
      ["t1", "Timer label", "Retro"],
      ["k1", "Kanban name", "Team board"],
    ] as const) {
      act(() => state().setSelection([id]));
      fireEvent.keyDown(board(), { key: "Enter" });
      expect(state().editingObjectId).toBe(id);
      expect(field(name)).toHaveValue(value);
      // No longer than the room's validator takes, or a peer refuses it.
      expect(field(name)).toHaveAttribute("maxlength", String(MAX_TITLE_LEN));
      fireEvent.keyDown(field(name), { key: "Escape" });
      expect(state().editingObjectId).toBeNull();
    }
  });

  it("the phone's Edit opens them too, but not a Sprint board's", () => {
    expect(canEditSelection([vote])).toBe(true);
    expect(canEditSelection([timer])).toBe(true);
    expect(canEditSelection([kanban])).toBe(true);
    expect(canEditSelection([sprint])).toBe(false);
    expect(canEditSelection([{ ...timer, locked: true }])).toBe(false);
  });

  it("a double-click on a kanban's column name renames that column, and only it", () => {
    renderBoard();
    fireEvent.doubleClick(columnEl("k1", 1));
    expect(state().editingObjectId).toBe("k1");
    const name = field("Column name");
    expect(name).toHaveValue("Doing");
    expect(name).toHaveAttribute("maxlength", String(MAX_SHORT_LEN));
    typeAndEnter(name, "Review");
    expect(find<WhiteboardKanbanFrame>("k1")).toMatchObject({
      label: "Team board",
      columns: ["todo", "doing", "done"],
      columnLabels: ["To Do", "Review", "Done"],
    });
    expect(state().editingObjectId).toBeNull();
    expect(state().editPoint).toBeNull();
    // One step: Cmd+Z puts the old name back, and there's none left.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "Doing", "Done"]);
    expect(canUndo()).toBe(false);
  });

  it("a blank column name keeps the old one", () => {
    renderBoard();
    fireEvent.doubleClick(columnEl("k1", 0));
    typeAndEnter(field("Column name"), "   ");
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "Doing", "Done"]);
    expect(canUndo()).toBe(false);
  });

  it("a column name open here with nothing typed keeps the one a teammate gives it", () => {
    renderBoard();
    fireEvent.doubleClick(columnEl("k1", 1));
    const name = field("Column name");
    const theirs = { ...find<WhiteboardKanbanFrame>("k1")! };
    theirs.columnLabels = ["To Do", "In review", "Done"];
    act(() => useWorkspaceStore.getState().upsertWhiteboardObject(theirs));
    fireEvent.blur(name);
    expect(state().editingObjectId).toBeNull();
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "In review", "Done"]);
    expect(canUndo()).toBe(false);
  });

  it("a double-click on its body renames the kanban", () => {
    renderBoard();
    fireEvent.doubleClick(objectEl("k1"));
    const name = field("Kanban name");
    typeAndEnter(name, "Team Rocket");
    expect(find<WhiteboardKanbanFrame>("k1")).toMatchObject({
      label: "Team Rocket",
      columnLabels: ["To Do", "Doing", "Done"],
    });
  });

  it("a finger's double-tap on the column names renames the column under it", () => {
    renderBoard();
    const head = columnEl("k1", 2);
    for (let i = 0; i < 2; i++) {
      fireEvent(head, pointerAt("pointerdown", "touch", 900, 110));
      fireEvent(head, pointerAt("pointerup", "touch", 900, 110));
    }
    expect(state().editingObjectId).toBe("k1");
    expect(field("Column name")).toHaveValue("Done");
  });

  it("never chains to a next one: Tab or Mod+Enter makes no sticky", () => {
    renderBoard();
    const before = objects().length;
    fireEvent.doubleClick(objectEl("v1"));
    fireEvent.keyDown(field("Vote question"), { key: "Tab" });
    expect(objects()).toHaveLength(before);
    typeAndEnter(field("Vote question"), "Size?", { ctrlKey: true });
    expect(objects()).toHaveLength(before);
    expect(find<WhiteboardVoting>("v1")?.question).toBe("Size?");
    expect(state().editingObjectId).toBeNull();
  });

  it("opens nothing of a Sprint board's, nor of a locked widget's", () => {
    renderBoard([...ALL.filter((o) => o.id !== "t1"), { ...timer, locked: true }]);
    fireEvent.doubleClick(objectEl("sb"));
    fireEvent.doubleClick(columnEl("sb", 0));
    expect(state().editingObjectId).toBeNull();
    act(() => state().setSelection(["sb"]));
    fireEvent.keyDown(board(), { key: "Enter" });
    expect(state().editingObjectId).toBeNull();
    fireEvent.doubleClick(objectEl("t1"));
    expect(state().editingObjectId).toBeNull();
  });
});

describe("a press on the board with a field of the bar still being typed in", () => {
  /** A press on bare board, or on an object, which takes the bar or its popover away. */
  const pressOn = (el: HTMLElement, pointer = "mouse") => {
    fireEvent(el, pointerAt("pointerdown", pointer, 350, 580));
    fireEvent(el, pointerAt("pointerup", pointer, 350, 580));
  };
  const type = (box: HTMLElement, value: string) => {
    act(() => box.focus());
    fireEvent.change(box, { target: { value } });
  };

  it.each([
    ["the bare board", () => board()],
    ["another object", () => objectEl("v1")],
  ])("sets the timer's length, on %s", (_name, target) => {
    renderBoard();
    act(() => state().setSelection(["t1"]));
    type(field("Timer length, minutes and seconds"), "8");
    pressOn(target());
    expect(state().selection).not.toContain("t1");
    expect(find("t1")).toMatchObject({ durationSec: 480 });
    expect(find("v1")).toEqual(vote);
  });

  it("saves a column's name, once, unless Escape put the old one back", async () => {
    renderBoard();
    act(() => state().setSelection(["k1"]));
    const open = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit columns" }));
      return within(await screen.findByRole("dialog", { name: "Columns" })).getByRole("textbox", {
        name: "Column 1 name",
      });
    };
    const first = await open();
    type(first, "Plans");
    fireEvent.keyDown(first, { key: "Escape" });
    act(() => state().setSelection(["k1"]));
    type(await open(), "Ideas");
    pressOn(board());
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["Ideas", "Doing", "Done"]);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "Doing", "Done"]);
    expect(canUndo()).toBe(false);
  });

  it("sets a sticky's own text size, not the one pressed next", async () => {
    const [a, b] = ["a", "b"].map((id, i) =>
      stickyFixture({ id, boardId: BOARD, x: 40 + i * 300, y: 40, w: 200, h: 160 })
    );
    renderBoard([a, b]);
    act(() => state().setSelection(["a"]));
    fireEvent.click(screen.getByRole("button", { name: /^Custom/ }));
    type(await screen.findByRole("spinbutton", { name: "Font size in px" }), "40");
    pressOn(objectEl("b"));
    expect(find("a")).toMatchObject({ fontSize: 40 });
    expect(find("b")).toEqual(b);
  });

  it("leaves the field alone for a press on the bar itself", () => {
    renderBoard();
    act(() => state().setSelection(["t1"]));
    const length = field("Timer length, minutes and seconds");
    type(length, "8");
    fireEvent(
      screen.getByRole("toolbar", { name: "Object properties" }),
      pointerAt("pointerdown", "mouse", 100, 280)
    );
    expect(length).toHaveFocus();
    expect(length).toHaveValue("8");
  });
});

describe("the bar's Edit columns", () => {
  async function openColumns() {
    act(() => state().setSelection(["k1"]));
    fireEvent.click(screen.getByRole("button", { name: "Edit columns" }));
    return screen.findByRole("dialog", { name: "Columns" });
  }

  it("renames a column as its field is left", async () => {
    renderBoard();
    const pop = await openColumns();
    const second = within(pop).getByRole("textbox", { name: "Column 2 name" });
    fireEvent.change(second, { target: { value: "In review" } });
    fireEvent.blur(second);
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "In review", "Done"]);
  });

  it("adds a column at the right end, the kanban a column wider", async () => {
    renderBoard();
    const pop = await openColumns();
    const add = within(pop).getByRole("button", { name: "Add column" });
    expect(add).toBeDisabled();
    fireEvent.change(within(pop).getByRole("textbox", { name: "New column name" }), {
      target: { value: "Blocked" },
    });
    fireEvent.click(add);
    expect(find<WhiteboardKanbanFrame>("k1")).toMatchObject({
      columns: ["todo", "doing", "done", "blocked"],
      columnLabels: ["To Do", "Doing", "Done", "Blocked"],
      w: 800,
    });
  });

  it("takes away a column with no cards; one with cards says to move them first", async () => {
    const card = cardFixture({
      id: "c1",
      boardId: BOARD,
      x: 420,
      y: 150,
      w: 160,
      h: 88,
      z: 5,
      frameId: "k1",
      status: "todo",
    });
    // A sticky in Done, by where it is.
    const note = stickyFixture({ id: "n1", boardId: BOARD, x: 850, y: 300, w: 100, h: 100, z: 6 });
    renderBoard([...ALL, card, note]);
    const pop = await openColumns();
    const removeTodo = within(pop).getByRole("button", { name: "Remove column To Do" });
    expect(removeTodo).toHaveAttribute("aria-disabled", "true");
    expect(removeTodo).toHaveAttribute("title", "Move its 1 card out first");
    expect(within(pop).getByRole("button", { name: "Remove column Done" })).toHaveAttribute(
      "title",
      "Move its 1 item out first"
    );
    // Pressed, it says why where a finger sees it, and nothing goes.
    fireEvent.click(removeTodo);
    expect(within(pop).getByRole("status")).toHaveTextContent("To Do: Move its 1 card out first");
    expect(find<WhiteboardKanbanFrame>("k1")?.columns).toEqual(["todo", "doing", "done"]);
    fireEvent.click(within(pop).getByRole("button", { name: "Remove column Doing" }));
    expect(find<WhiteboardKanbanFrame>("k1")).toMatchObject({
      columns: ["todo", "done"],
      columnLabels: ["To Do", "Done"],
      w: 400,
    });
    // Its card stays in its column; the sticky in Done moves with Done.
    expect(find("c1")).toMatchObject({ x: 420, status: "todo" });
    expect(find("n1")).toMatchObject({ x: 650 });
    // Focus goes on to the next column's Remove, inside the popover.
    expect(document.activeElement).toBe(
      within(pop).getByRole("button", { name: "Remove column Done" })
    );
  });

  it("keeps a column while something locked right of it would be left behind", async () => {
    const wip = stickyFixture({
      id: "w1",
      boardId: BOARD,
      x: 850,
      y: 300,
      w: 100,
      h: 100,
      z: 6,
      locked: true,
    });
    renderBoard([...ALL, wip]);
    const pop = await openColumns();
    const removeDoing = within(pop).getByRole("button", { name: "Remove column Doing" });
    expect(removeDoing).toHaveAttribute("aria-disabled", "true");
    expect(removeDoing).toHaveAttribute("title", "Unlock 1 item right of it first");
    fireEvent.click(removeDoing);
    expect(within(pop).getByRole("status")).toHaveTextContent(
      "Doing: Unlock 1 item right of it first"
    );
    expect(find<WhiteboardKanbanFrame>("k1")).toMatchObject({ w: 600 });
    expect(find("w1")).toMatchObject({ x: 850 });
  });

  it("makes a card in a column, for the keyboard: the column's Add card", async () => {
    renderBoard();
    const pop = await openColumns();
    const add = within(pop).getByRole("button", { name: "Add card to Doing" });
    // A key's press on a focused button is its click.
    add.focus();
    fireEvent.click(add);
    const made = objects().find((o) => o.type === "card");
    expect(made).toMatchObject({ status: "doing", frameId: "k1", title: "" });
    expect(state().editingObjectId).toBe(made?.id);
    const title = field("Card title");
    expect(document.activeElement).toBe(title);
    typeAndEnter(title, "Login");
    expect(find(made!.id)).toMatchObject({ title: "Login", status: "doing" });
  });

  it("keeps focus on the last column's Remove once the last one goes", async () => {
    renderBoard();
    const pop = await openColumns();
    fireEvent.click(within(pop).getByRole("button", { name: "Remove column Done" }));
    expect(find<WhiteboardKanbanFrame>("k1")?.columns).toEqual(["todo", "doing"]);
    expect(document.activeElement).toBe(
      within(pop).getByRole("button", { name: "Remove column Doing" })
    );
  });

  it("saves a column's name with Enter and keeps focus in its field", async () => {
    renderBoard();
    const pop = await openColumns();
    const second = within(pop).getByRole("textbox", { name: "Column 2 name" });
    second.focus();
    fireEvent.change(second, { target: { value: "Review" } });
    fireEvent.keyDown(second, { key: "Enter" });
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "Review", "Done"]);
    // The same field, still focused (not remounted, nor left for <body>).
    expect(document.activeElement).toBe(second);
    expect(second).toBeInTheDocument();
    expect(second).toHaveValue("Review");
  });

  it("shows a peer's new name in a field only focused, and leaving it saves nothing over it", async () => {
    renderBoard();
    const pop = await openColumns();
    // The popover opens with focus in the first name.
    const first = within(pop).getByRole("textbox", { name: "Column 1 name" });
    expect(document.activeElement).toBe(first);
    act(() => {
      const k = find<WhiteboardKanbanFrame>("k1")!;
      useWorkspaceStore.getState().upsertWhiteboardObject({
        ...k,
        columnLabels: ["Backlog", "Doing", "Done"],
        version: k.version + 1,
      });
    });
    expect(first).toHaveValue("Backlog");
    fireEvent.blur(first);
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["Backlog", "Doing", "Done"]);
    expect(canUndo()).toBe(false);
  });

  it("keeps a name being typed through a peer's rename, and saves it", async () => {
    renderBoard();
    const pop = await openColumns();
    const first = within(pop).getByRole("textbox", { name: "Column 1 name" });
    fireEvent.change(first, { target: { value: "Ideas" } });
    act(() => {
      const k = find<WhiteboardKanbanFrame>("k1")!;
      useWorkspaceStore.getState().upsertWhiteboardObject({
        ...k,
        columnLabels: ["Backlog", "Doing", "Done"],
        version: k.version + 1,
      });
    });
    expect(first).toHaveValue("Ideas");
    fireEvent.blur(first);
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["Ideas", "Doing", "Done"]);
  });

  it("puts a column's old name back with Escape, saving nothing", async () => {
    renderBoard();
    const pop = await openColumns();
    const second = within(pop).getByRole("textbox", { name: "Column 2 name" });
    second.focus();
    fireEvent.change(second, { target: { value: "Blockd" } });
    fireEvent.keyDown(second, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Columns" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit columns" }));
    expect(find<WhiteboardKanbanFrame>("k1")?.columnLabels).toEqual(["To Do", "Doing", "Done"]);
    expect(canUndo()).toBe(false);
    // Opened again, it shows the name the column has.
    const again = await openColumns();
    expect(within(again).getByRole("textbox", { name: "Column 2 name" })).toHaveValue("Doing");
  });
});
