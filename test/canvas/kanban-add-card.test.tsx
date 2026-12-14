/**
 * A plain kanban's "+ Add card" (Canvas round 2, PR 5): at the foot of
 * each column, it makes a card in that column (its status and frameId)
 * under the column's last, with its title open; the kanban grows to hold
 * it, in the same step. Left blank, the card goes again with its step,
 * the kanban's growing with it, as a new sticky does. A locked kanban
 * never grows: a full column there makes nothing, and says why in the
 * board's status slot (lib/board-note). A card made in a column any other
 * way (the Card tool) joins it too, as one dropped there always did. A
 * Sprint board keeps its own flow (its cards are its sprint's stories): no
 * "+ Add card" there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { cardFixture, kanbanFixture } from "./object-fixtures";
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
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { SPRINT_BOARD_TOOL } from "@/app/(tools)/canvas/lib/live-board-ids";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import {
  KANBAN_CARD_GAP,
  KANBAN_HEADER_PX,
  kanbanCardSlot,
  kanbanColumnFor,
} from "@/app/(tools)/canvas/lib/kanban-columns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { toast } from "@/lib/utils/toast";
import type {
  WhiteboardCard,
  WhiteboardKanbanFrame,
  WhiteboardObject,
} from "@/lib/stores/workspace-types";

const BOARD = "board-kanban";
const kanban = kanbanFixture({
  id: "k1",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 600,
  h: 400,
  z: 1,
  label: "Team board",
  columns: ["todo", "doing", "done"],
  columnLabels: ["To Do", "Doing", "Done"],
});
const sprint = kanbanFixture({
  id: "sb",
  boardId: BOARD,
  x: 100,
  y: 540,
  w: 300,
  h: 50,
  z: 2,
  label: "Sprint 7",
  sourceRef: { tool: SPRINT_BOARD_TOOL, entityId: "sp7" },
});

let restoreLayout: () => void;

function reset(objects: WhiteboardObject[]) {
  localStorage.clear();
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
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
});

afterEach(() => {
  cleanup();
  dismissBoardNote();
  vi.mocked(toast.info).mockClear();
  localStorage.clear();
  restoreLayout();
});

function UndoProbe() {
  const { canUndo } = useUndoAvailability(BOARD);
  return <span data-testid="can-undo">{String(canUndo)}</span>;
}

function renderBoard(objects: WhiteboardObject[] = [kanban, sprint], readOnly = false) {
  reset(objects);
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} readOnly={readOnly} />
      <UndoProbe />
    </BoardPortalHost>
  );
}

const state = () => useCanvasStore.getState();
const board = () => screen.getByRole("application");
const objects = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const cards = () => objects().filter((o): o is WhiteboardCard => o.type === "card");
const find = <T extends WhiteboardObject>(id: string) =>
  objects().find((o) => o.id === id) as T | undefined;
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const canUndo = () => screen.getByTestId("can-undo").textContent === "true";
const addCard = (column: string) =>
  fireEvent.click(within(objectEl("k1")).getByRole("button", { name: `Add card to ${column}` }));
const titleField = () => screen.getByRole("textbox", { name: "Card title" });

describe("lib/kanban-columns", () => {
  it("puts a column's next card under its last, or under the names, the first", () => {
    const first = kanbanCardSlot(kanban, 1, [kanban])!;
    // As wide as its column less a gap each side, centred in it.
    expect(first.rect).toEqual({
      x: 300 + KANBAN_CARD_GAP,
      y: 100 + KANBAN_HEADER_PX + 4,
      w: 200 - 2 * KANBAN_CARD_GAP,
      h: 88,
    });
    expect(first.growTo).toBeNull();
    const card = cardFixture({ id: "c", x: 320, y: 140, w: 160, h: 120 });
    expect(kanbanCardSlot(kanban, 1, [kanban, card])?.rect.y).toBe(260 + KANBAN_CARD_GAP);
    // A full column grows the kanban to hold it; a locked one has no room.
    const low = cardFixture({ id: "d", x: 320, y: 380, w: 160, h: 100 });
    expect(kanbanCardSlot(kanban, 1, [kanban, low])?.growTo).toBeGreaterThan(400);
    const locked = { ...kanban, locked: true };
    expect(kanbanCardSlot(locked, 1, [locked, low])).toBeNull();
    // Until it's full, a locked one's column takes cards as any does.
    expect(kanbanCardSlot(locked, 1, [locked, card])).toMatchObject({ growTo: null });
  });

  it("finds the plain kanban column a new card's centre is in", () => {
    expect(kanbanColumnFor({ x: 520, y: 200, w: 100, h: 80 }, [kanban])).toEqual({
      status: "done",
      frameId: "k1",
    });
    expect(kanbanColumnFor({ x: 800, y: 200, w: 100, h: 80 }, [kanban])).toBeNull();
    expect(kanbanColumnFor({ x: 120, y: 540, w: 40, h: 20 }, [sprint])).toBeNull();
  });
});

describe("+ Add card", () => {
  it("makes a card in that column, under its name, with its title open", () => {
    renderBoard();
    addCard("Doing");
    expect(cards()).toHaveLength(1);
    const [card] = cards();
    expect(card).toMatchObject({
      status: "doing",
      frameId: "k1",
      title: "",
      x: 300 + KANBAN_CARD_GAP,
      y: 100 + KANBAN_HEADER_PX + 4,
    });
    // Made as any new object is: version 1, its maker stamped.
    expect(card.version).toBe(1);
    expect(card.createdAt).toBeTruthy();
    expect(card.z).toBeGreaterThan(kanban.z);
    expect(state().selection).toEqual([card.id]);
    expect(state().editingObjectId).toBe(card.id);
    expect(document.activeElement).toBe(titleField());
  });

  it("stacks the next one under the column's last", () => {
    renderBoard();
    addCard("To Do");
    fireEvent.change(titleField(), { target: { value: "Login" } });
    fireEvent.keyDown(titleField(), { key: "Enter" });
    expect(state().editingObjectId).toBeNull();
    addCard("To Do");
    const [first, second] = cards();
    expect(first.title).toBe("Login");
    expect(second.y).toBe(first.y + first.h + KANBAN_CARD_GAP);
    expect(second.status).toBe("todo");
  });

  it("left blank, goes again with its step, as a new sticky does", () => {
    renderBoard();
    expect(canUndo()).toBe(false);
    addCard("Done");
    expect(canUndo()).toBe(true);
    fireEvent.keyDown(titleField(), { key: "Enter" });
    expect(cards()).toHaveLength(0);
    expect(canUndo()).toBe(false);
  });

  const low = cardFixture({
    id: "low",
    boardId: BOARD,
    x: 120,
    y: 380,
    w: 160,
    h: 100,
    z: 3,
    frameId: "k1",
    status: "todo",
  });

  it("grows a full column's kanban in the card's step; left blank, both go", () => {
    renderBoard([kanban, low]);
    addCard("To Do");
    const grown = find<WhiteboardKanbanFrame>("k1")!;
    expect(grown.h).toBeGreaterThan(400);
    const made = cards().find((c) => c.id !== "low")!;
    expect(made.y + made.h).toBeLessThan(grown.y + grown.h);
    // Left blank, the card goes, the kanban as it was: nothing to undo.
    fireEvent.keyDown(titleField(), { key: "Enter" });
    expect(cards()).toHaveLength(1);
    expect(find<WhiteboardKanbanFrame>("k1")?.h).toBe(400);
    expect(canUndo()).toBe(false);
  });

  it("titled, takes the kanban's growing back with it on Cmd+Z", () => {
    renderBoard([kanban, low]);
    addCard("To Do");
    fireEvent.change(titleField(), { target: { value: "Login" } });
    fireEvent.keyDown(titleField(), { key: "Enter" });
    expect(find<WhiteboardKanbanFrame>("k1")!.h).toBeGreaterThan(400);
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    // The title's step, then the card's: the kanban shrinks with it.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(cards()).toHaveLength(1);
    expect(find<WhiteboardKanbanFrame>("k1")?.h).toBe(400);
    expect(canUndo()).toBe(false);
  });

  it("on a locked kanban, makes nothing in a full column, and says why", async () => {
    renderBoard([{ ...kanban, locked: true }, low]);
    addCard("To Do");
    expect(cards()).toHaveLength(1);
    expect(find<WhiteboardKanbanFrame>("k1")?.h).toBe(400);
    expect(state().editingObjectId).toBeNull();
    // On the board, in its status slot: not a toast, which the quiet
    // /canvas would hold until the page is left.
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("board-status-slot")).toHaveTextContent(
      "Column full. Unlock the kanban to make room."
    );
    expect(toast.info).not.toHaveBeenCalled();
    // Its other columns still take cards.
    addCard("Doing");
    expect(cards()).toHaveLength(2);
  });

  it("is a plain kanban's only, and an editor's", () => {
    renderBoard();
    expect(within(objectEl("k1")).getAllByRole("button", { name: /^Add card/ })).toHaveLength(3);
    expect(within(objectEl("sb")).queryByRole("button", { name: /^Add card/ })).toBeNull();
    cleanup();
    renderBoard([kanban], true);
    expect(within(objectEl("k1")).queryByRole("button", { name: /^Add card/ })).toBeNull();
  });

  it("takes a finger's press 44 px tall, but never past the kanban's bottom edge", () => {
    renderBoard();
    for (const b of within(objectEl("k1")).getAllByRole("button", { name: /^Add card/ })) {
      // 6 px over the edge, its hit area at most 6 px under it (jsdom has
      // no layout: the classes say it).
      expect(b.style.bottom).toBe("6px");
      expect(b.className).toContain("pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))]");
      expect(b.className).toContain("pointer-coarse:before:bottom-[max(-6px,");
      expect(b.className).not.toMatch(/before:top-/);
    }
  });

  it("is left out of an export", () => {
    renderBoard();
    for (const b of within(objectEl("k1")).getAllByRole("button", { name: /^Add card/ })) {
      expect(b).toHaveAttribute("data-canvas-export-ignore", "true");
      expect(b).toHaveAttribute("data-board-control");
    }
  });
});

describe("a card made or dropped in a column", () => {
  // The Card tool makes a card on a kanban while it's kept ("Keep tool
  // selected"); a one-shot press on the kanban picks the kanban, as before.
  it.each(["touch", "mouse"])("joins the column the Card tool makes it in (%s)", (pointer) => {
    renderBoard();
    act(() => useBoardChromeStore.setState({ keepToolLocked: true }));
    act(() => state().setTool("card"));
    // In Done's column (x 500 to 700), then in Doing's (300 to 500).
    fireEvent(objectEl("k1"), pointerAt("pointerdown", pointer, 600, 300));
    fireEvent(board(), pointerAt("pointerup", pointer, 600, 300));
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toMatchObject({ status: "done", frameId: "k1" });
    act(() => state().setEditingObjectId(null));
    fireEvent(objectEl("k1"), pointerAt("pointerdown", pointer, 400, 300));
    fireEvent(board(), pointerAt("pointerup", pointer, 400, 300));
    expect(cards().map((c) => c.status)).toEqual(["done", "doing"]);
  });

  it("outside any kanban, is in none", () => {
    renderBoard();
    act(() => state().setTool("card"));
    // A one-shot click on bare board.
    fireEvent(board(), pointerAt("pointerdown", "mouse", 760, 300));
    fireEvent(board(), pointerAt("pointerup", "mouse", 760, 300));
    expect(cards()).toHaveLength(1);
    expect(cards()[0].status).toBeUndefined();
    expect(cards()[0].frameId).toBeUndefined();
  });

  it("still takes the column a drag drops it in, and leaves when dragged out", () => {
    const card = cardFixture({
      id: "c1",
      boardId: BOARD,
      x: 120,
      y: 150,
      w: 160,
      h: 100,
      z: 3,
      frameId: "k1",
      status: "todo",
    });
    renderBoard([kanban, card]);
    const el = objectEl("c1");
    fireEvent(el, pointerAt("pointerdown", "mouse", 200, 200));
    fireEvent(board(), pointerAt("pointermove", "mouse", 300, 200));
    fireEvent(board(), pointerAt("pointermove", "mouse", 600, 200));
    fireEvent(board(), pointerAt("pointerup", "mouse", 600, 200));
    expect(find("c1")).toMatchObject({ status: "done", frameId: "k1" });
    fireEvent(objectEl("c1"), pointerAt("pointerdown", "mouse", 600, 200));
    fireEvent(board(), pointerAt("pointermove", "mouse", 700, 200));
    fireEvent(board(), pointerAt("pointermove", "mouse", 760, 560));
    fireEvent(board(), pointerAt("pointerup", "mouse", 760, 560));
    expect(find<WhiteboardCard>("c1")?.frameId).toBeUndefined();
  });
});
