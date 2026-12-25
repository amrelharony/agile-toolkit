/**
 * A plain kanban stacks its cards (lib/kanban-layout): a card dropped in a
 * column joins its stack where it was dropped, and the column it left
 * closes up, in the drag's one step. Its cards go with it when it's moved,
 * with their columns when it's resized or its columns change, and by their
 * status. Each column says how many cards it holds, against its limit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { cardFixture, kanbanFixture, stickyFixture } from "./object-fixtures";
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
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { SPRINT_BOARD_TOOL } from "@/app/(tools)/canvas/lib/live-board-ids";
import { removeColumnEntries } from "@/app/(tools)/canvas/lib/kanban-columns";
import {
  columnCounts,
  columnLimit,
  kanbanCarry,
  limitPatch,
  relayoutEntries,
  stackEntries,
  statusMoveEntries,
} from "@/app/(tools)/canvas/lib/kanban-layout";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import type {
  WhiteboardCard,
  WhiteboardKanbanFrame,
  WhiteboardObject,
} from "@/lib/stores/workspace-types";

const BOARD = "board-stack";
// Three columns 200 wide, from x 100; a stack starts at y 132.
const kanban = kanbanFixture({
  id: "k",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 600,
  h: 500,
  z: 1,
  columns: ["todo", "doing", "done"],
  columnLabels: ["To Do", "Doing", "Done"],
});
const TOP = 132;
const card = (id: string, x: number, y: number, extra: Partial<WhiteboardCard> = {}) =>
  cardFixture({ id, boardId: BOARD, x, y, w: 160, h: 80, z: 5, frameId: "k", ...extra });
// Stacked in To Do: a over b.
const a = card("a", 120, TOP, { status: "todo" });
const b = card("b", 120, TOP + 92, { status: "todo" });
const c = card("c", 320, TOP, { status: "doing" });

const patchOf = (
  entries: readonly { id: string; patch: Partial<WhiteboardObject> }[],
  id: string
) => entries.find((e) => e.id === id)?.patch;

describe("lib/kanban-layout", () => {
  it("stacks a column from under its name, in the order its cards stand in", () => {
    const loose = [card("low", 130, 400), card("high", 90, 180, { w: 260 }), c];
    const entries = stackEntries(kanban, [kanban, ...loose]);
    // The wide one is made to fit its column, less a gap each side.
    expect(patchOf(entries, "high")).toEqual({ x: 112, y: TOP, w: 176 });
    expect(patchOf(entries, "low")).toEqual({ x: 120, y: TOP + 92, w: 160 });
    // One in its place already isn't touched.
    expect(patchOf(entries, "c")).toBeUndefined();
  });

  it("stacks past what it may not move: a locked card, a sticky", () => {
    const pinned = card("pin", 110, 150, { locked: true });
    const note = stickyFixture({ id: "s", boardId: BOARD, x: 120, y: 340, w: 100, h: 60, z: 6 });
    const entries = stackEntries(kanban, [kanban, pinned, note, card("n", 120, 240), a]);
    expect(entries.map((e) => e.id).sort()).toEqual(["a", "n"]);
    // Under the locked one (its foot at 230), then under the sticky (400).
    expect(patchOf(entries, "a")).toMatchObject({ y: 242 });
    expect(patchOf(entries, "n")).toMatchObject({ y: 412 });
  });

  it("grows to hold a tall stack, and leaves a locked kanban as it is", () => {
    const many = [0, 1, 2, 3, 4, 5].map((i) => card(`m${i}`, 120, 140 + i * 60));
    const entries = stackEntries(kanban, [kanban, ...many]);
    // Six cards of 80 with 12 between, and the "+ Add card" row's 40.
    expect(patchOf(entries, "k")).toEqual({ h: 32 + 6 * 80 + 5 * 12 + 40 });
    const locked = { ...kanban, locked: true };
    expect(stackEntries(locked, [locked, ...many])).toEqual([]);
  });

  it("leaves a Sprint board to its sprint", () => {
    const sprint = { ...kanban, sourceRef: { tool: SPRINT_BOARD_TOOL, entityId: "s7" } };
    expect(stackEntries(sprint, [sprint, a, card("x", 130, 300)])).toEqual([]);
    expect(kanbanCarry(sprint, [sprint, a])).toEqual([]);
  });

  it("takes each card with its column when the columns change", () => {
    const four = {
      ...kanban,
      columns: ["backlog", "todo", "doing", "done"],
      columnLabels: ["Backlog", "To Do", "Doing", "Done"],
    };
    const entries = relayoutEntries(kanban, four, [kanban, a, b, c]);
    // 150 wide now: To Do is the second column, from 250.
    expect(patchOf(entries, "a")).toMatchObject({ x: 262, y: TOP, w: 126 });
    expect(patchOf(entries, "b")).toMatchObject({ x: 262, y: TOP + 92 });
    expect(patchOf(entries, "c")).toMatchObject({ x: 412 });
    expect(patchOf(entries, "a")).not.toHaveProperty("status");
    // A column that goes: its cards join the nearest left, as its status says.
    const two = { ...kanban, columns: ["todo", "done"], columnLabels: ["To Do", "Done"] };
    expect(patchOf(relayoutEntries(kanban, two, [kanban, a, b, c]), "c")).toMatchObject({
      status: "done",
      x: 470,
    });
  });

  it("moves a card given another column's status to that column's foot", () => {
    const entries = statusMoveEntries(a, "doing", [kanban, a, b, c]);
    expect(patchOf(entries, "a")).toMatchObject({ x: 320, y: TOP + 92, status: "doing" });
    expect(patchOf(entries, "b")).toMatchObject({ y: TOP });
    expect(statusMoveEntries(a, "todo", [kanban, a])).toEqual([]);
    expect(statusMoveEntries(a, "elsewhere", [kanban, a])).toEqual([]);
  });

  it("keeps a limit by the column's key, and drops it with the column", () => {
    const limited = { ...kanban, ...limitPatch(kanban, 1, 2) } as WhiteboardKanbanFrame;
    expect(limited.limits).toEqual({ doing: 2 });
    expect([0, 1, 2].map((i) => columnLimit(limited, i))).toEqual([null, 2, null]);
    expect(limitPatch(limited, 1, 2)).toBeNull();
    expect(limitPatch(limited, 1, null)).toEqual({ limits: undefined });
    expect(removeColumnEntries(limited, 1, [limited])?.[0].patch).toMatchObject({ limits: {} });
    expect(isValidObject(limited)).toBe(true);
    for (const limits of [[2], { doing: 0 }, { doing: 1.5 }, { doing: "2" }, null]) {
      expect(isValidObject({ ...kanban, limits })).toBe(false);
    }
  });

  it("counts the cards in each column", () => {
    expect(columnCounts(kanban, [kanban, a, b, c, card("out", 900, 900)])).toEqual([2, 1, 0]);
  });
});

let restoreLayout: () => void;

function renderBoard(objects: WhiteboardObject[]) {
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    editPoint: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
    drawing: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
    </BoardPortalHost>
  );
}

const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as WhiteboardCard;
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const board = () => screen.getByRole("application");
const undo = () => {
  board().focus();
  fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
};
const count = (col: number) =>
  document.querySelector(`[data-kanban-count="${col}"]`)?.textContent ?? null;

function drag(id: string, from: [number, number], to: [number, number], init = {}) {
  fireEvent(objectEl(id), pointerAt("pointerdown", "mouse", ...from, init));
  fireEvent(board(), pointerAt("pointermove", "mouse", from[0] + 10, from[1] + 10, init));
  fireEvent(board(), pointerAt("pointermove", "mouse", ...to, init));
  fireEvent(board(), pointerAt("pointerup", "mouse", ...to, init));
}

describe("on the board", () => {
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
  });
  afterEach(() => {
    cleanup();
    dismissBoardNote();
    localStorage.clear();
    restoreLayout();
  });

  it("puts a dropped card in the stack where it fell, and closes up behind it", () => {
    renderBoard([kanban, a, b, c]);
    // Dropped above c's middle: over it.
    drag("a", [130, 140], [345, 135]);
    expect(find("a")).toMatchObject({ x: 320, y: TOP, status: "doing", frameId: "k" });
    expect(find("c")).toMatchObject({ x: 320, y: TOP + 92 });
    expect(find("b")).toMatchObject({ x: 120, y: TOP });
    undo();
    expect([find("a"), find("b"), find("c")].map((o) => [o.x, o.y, o.status])).toEqual([
      [120, TOP, "todo"],
      [120, TOP + 92, "todo"],
      [320, TOP, "doing"],
    ]);
  });

  it("sorts a card dragged within its column", () => {
    renderBoard([kanban, a, b, c]);
    drag("a", [130, 140], [130, 260]);
    expect([find("a").y, find("b").y]).toEqual([TOP + 92, TOP]);
  });

  it("closes up when a card is dragged off the kanban, or deleted", () => {
    renderBoard([kanban, a, b, c]);
    drag("a", [130, 140], [830, 140]);
    expect(find("a").frameId).toBeUndefined();
    expect(find("a").x).toBe(820);
    expect(find("b").y).toBe(TOP);
    cleanup();
    renderBoard([kanban, a, b, c]);
    act(() => useCanvasStore.setState({ selection: ["a"] }));
    board().focus();
    fireEvent.keyDown(board(), { key: "Delete" });
    expect(find("a")).toBeUndefined();
    expect(find("b").y).toBe(TOP);
    undo();
    expect([find("a").y, find("b").y]).toEqual([TOP, TOP + 92]);
  });

  it("rearranges nothing for a click on a card in a board from before stacking", () => {
    const loose = card("loose", 130, 380, { status: "todo" });
    renderBoard([kanban, loose]);
    fireEvent(objectEl("loose"), pointerAt("pointerdown", "mouse", 140, 390));
    fireEvent(board(), pointerAt("pointerup", "mouse", 140, 390));
    expect(find("loose")).toMatchObject({ x: 130, y: 380, version: loose.version });
  });

  it("takes its cards along when it's dragged, but not with Alt", () => {
    renderBoard([kanban, a, b, c]);
    drag("k", [690, 590], [740, 610]);
    expect(find("k")).toMatchObject({ x: 150, y: 120 });
    expect(find("a")).toMatchObject({ x: 170, y: TOP + 20, status: "todo" });
    expect(find("c")).toMatchObject({ x: 370, y: TOP + 20 });
    undo();
    expect(find("a")).toMatchObject({ x: 120, y: TOP });
  });

  it("counts each column's cards, and marks one over its limit", () => {
    renderBoard([{ ...kanban, limits: { doing: 1 } }, a, b, c]);
    expect([0, 1, 2].map(count)).toEqual(["2", "1/1", "0"]);
    expect(document.querySelector("[data-kanban-over]")).toBeNull();
    drag("a", [130, 140], [345, 135]);
    expect([0, 1, 2].map(count)).toEqual(["1", "2/1", "0"]);
    expect(document.querySelector('[data-kanban-over="1"]')).not.toBeNull();
    return Promise.resolve().then(() =>
      expect(getBoardNote()?.text).toBe("Doing is over its limit: 2 of 1")
    );
  });

  it("sets a column's limit in Edit columns", () => {
    renderBoard([kanban, a, b, c]);
    act(() => useCanvasStore.setState({ selection: ["k"] }));
    fireEvent.click(screen.getByRole("button", { name: "Edit columns" }));
    const field = within(screen.getByTestId("kanban-columns-popover")).getByRole("spinbutton", {
      name: "Card limit for Doing",
    });
    fireEvent.change(field, { target: { value: "3" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect((find("k") as unknown as WhiteboardKanbanFrame).limits).toEqual({ doing: 3 });
    expect(count(1)).toBe("1/3");
    // "3-" reads as a blank, but it's no number: the limit stays.
    fireEvent.change(field, { target: { value: "" } });
    const validity = vi.spyOn(field as HTMLInputElement, "validity", "get");
    validity.mockReturnValue({ badInput: true } as ValidityState);
    fireEvent.blur(field);
    expect(count(1)).toBe("1/3");
    expect(field).toHaveValue(3);
    validity.mockRestore();
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    expect(count(1)).toBe("1");
  });
});
