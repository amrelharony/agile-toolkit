/**
 * Where copies of joined boxes land. A connector is stored at 0,0 with no
 * size: counted in the copied box, it stretched the box to the board's
 * origin, and the copies landed far from the pointer, often out of view.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import {
  cardFixture,
  freehandFixture,
  kanbanFixture,
  lineFixture,
  stickyFixture,
} from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { boardList } from "@/app/(tools)/canvas/lib/board-list";
import { removeColumnEntries } from "@/app/(tools)/canvas/lib/kanban-columns";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { normalizedRect, rectCenter, rectUnion } from "@/lib/geometry/bbox";
import { copyObjects, duplicateObjects, readClipboardObjects } from "@/lib/whiteboard/clipboard";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardKanbanFrame, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-copies";
const note = (id: string, x: number, y: number) =>
  stickyFixture({ id, boardId: BOARD, x, y, w: 200, h: 200 });
const joined = (): WhiteboardObject[] => [
  note("one", 3000, 2000),
  note("two", 3300, 2000),
  {
    ...lineFixture("line"),
    id: "join",
    boardId: BOARD,
    type: "connector",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    fromId: "one",
    toId: "two",
    fromAnchor: "right",
    toAnchor: "left",
    routing: "orthogonal",
    arrowEnd: true,
    stroke: "#94a3b8",
    strokeWidth: 2,
  } as WhiteboardObject,
];

/** The middle of what `list` draws, connectors left out. */
const middle = (list: readonly WhiteboardObject[]) =>
  rectCenter(
    list
      .filter((o) => o.type !== "connector")
      .map((o) => normalizedRect(o))
      .reduce((a, b) => rectUnion(a, b))
  );

const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  const system = {
    text: "",
    readText: async () => system.text,
    writeText: async (next: string) => {
      system.text = next;
    },
  };
  Object.defineProperty(navigator, "clipboard", { value: system, configurable: true });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 2900, y: 1900, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [] });
  if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

describe("a paste at a point", () => {
  it("centres joined boxes there, the connector with them", async () => {
    await copyObjects(joined());
    const copies = await readClipboardObjects(BOARD, { pasteAt: { x: 3700, y: 2450 } });
    expect(copies).toHaveLength(3);
    expect(middle(copies)).toEqual({ x: 3700, y: 2450 });
  });

  it("centres an up-left line by what it draws", async () => {
    await copyObjects([lineFixture("line", { boardId: BOARD, x: 900, y: 700, w: -300, h: -200 })]);
    const copies = await readClipboardObjects(BOARD, { pasteAt: { x: 100, y: 50 } });
    expect(middle(copies)).toEqual({ x: 100, y: 50 });
  });
});

describe("a pen line held straight", () => {
  it("pastes, level or upright, and still only with everything else about it right", async () => {
    const flat = (extra: object) =>
      freehandFixture({ boardId: BOARD, x: 100, y: 200, w: 300, h: 0, ...extra });
    const level = flat({ points: [100, 200, 400, 200] });
    const upright = flat({ w: 0, h: 80, points: [100, 200, 100, 280] });
    await copyObjects([level, upright, flat({ stroke: 7 }), flat({ h: -4 })]);
    const copies = await readClipboardObjects(BOARD);
    expect(copies.map((o) => o.type === "freehand" && [o.w, o.h, o.points])).toEqual([
      [300, 0, [124, 224, 424, 224]],
      [0, 80, [124, 224, 124, 304]],
    ]);
  });
});

describe("Ctrl+V on the board", () => {
  const board = () => screen.getByRole("application");
  const added = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
      (o) => !["one", "two", "join"].includes(o.id)
    );

  async function copyAll(objects: WhiteboardObject[]) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(objects.map((o) => o.id)));
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toContain("canvas-clipboard")
    );
  }

  it("puts joined boxes under the pointer", async () => {
    await copyAll(joined());
    fireEvent(board(), pointerAt("pointermove", "mouse", 700, 500));
    fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
    await waitFor(() => expect(added()).toHaveLength(3));
    expect(middle(added())).toEqual({ x: 3600, y: 2400 });
  });

  it("counts a pointer between the origin and the boxes as somewhere else", async () => {
    // Close to the origin, the stretched box held the pointer, so the copies
    // went beside the originals.
    const near = joined().map((o) =>
      o.type === "connector" ? o : { ...o, x: o.x - 2600, y: o.y - 1600 }
    );
    useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 } });
    await copyAll(near);
    fireEvent(board(), pointerAt("pointermove", "mouse", 150, 120));
    fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
    await waitFor(() => expect(added()).toHaveLength(3));
    expect(middle(added())).toEqual({ x: 150, y: 120 });
  });

  it("makes nothing, and no error, of a connector copied alone", async () => {
    await copyAll(joined());
    act(() => useCanvasStore.getState().setSelection(["join"]));
    fireEvent.keyDown(board(), { key: "c", ctrlKey: true });
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).not.toContain('"sticky"')
    );
    fireEvent.keyDown(board(), { key: "v", ctrlKey: true });
    await act(() => new Promise((res) => setTimeout(res, 20)));
    expect(added()).toHaveLength(0);
    expect(useCanvasStore.getState().selection).toEqual(["join"]);
  });
});

describe("a copied kanban", () => {
  const kanban = kanbanFixture({ id: "k", boardId: BOARD, x: 100, y: 100, w: 600, h: 300 });
  const card = cardFixture({
    id: "c",
    boardId: BOARD,
    x: 120,
    y: 140,
    w: 160,
    h: 80,
    z: 2,
    status: "todo",
    frameId: "k",
  });

  it("has its cards for its own: they stay in no column of the first", async () => {
    await copyObjects([kanban, card]);
    const pasted = await readClipboardObjects(BOARD, { pasteAt: { x: 2000, y: 250 } });
    for (const copies of [pasted, duplicateObjects([kanban, card], BOARD, null, 1500)]) {
      const [k2, c2] = copies;
      expect(c2.frameId).toBe(k2.id);
      const board = [kanban, ...copies];
      const held = boardList(board).filter((g) => g.rows.length > 0);
      expect(held.map((g) => g.place)).toEqual([{ kind: "column", id: k2.id, col: 0 }]);
      // Its first column is empty, so it can go.
      expect(removeColumnEntries(kanban as WhiteboardKanbanFrame, 0, board)).not.toBeNull();
    }
  });
});
