/**
 * What can't be turned (lib/turn). A pen drawing, a kanban, a vote and an
 * embed are always drawn straight, yet the rotate knob turned the
 * selection's frame over them and saved an angle nothing showed. A kanban
 * "turned" like that left its cards behind and stopped stacking them. The
 * knob leaves them alone now, and an angle already saved counts for nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import {
  cardFixture,
  diagramShapeFixture,
  embedFixture,
  frameFixture,
  freehandFixture,
  imageFixture,
  kanbanFixture,
  lineFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  tableFixture,
  textFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { hitsObject } from "@/app/(tools)/canvas/lib/board-hit-test";
import { boardList } from "@/app/(tools)/canvas/lib/board-list";
import { kanbanAt } from "@/app/(tools)/canvas/lib/kanban-columns";
import { kanbanCarry, relayoutEntries, stackEntries } from "@/app/(tools)/canvas/lib/kanban-layout";
import { turnedFrame } from "@/app/(tools)/canvas/lib/selection-box";
import { spotPoint } from "@/app/(tools)/canvas/lib/stuck-ends";
import { canTurn, drawnTurn } from "@/app/(tools)/canvas/lib/turn";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-turn";

describe("the kinds the knob turns", () => {
  it.each([
    stickyFixture({ rotation: 30 }),
    shapeFixture("rect", { rotation: 30 }),
    shapeFixture("triangle", { rotation: 30 }),
    textFixture({ rotation: 30 }),
    frameFixture({ rotation: 30 }),
    lineFixture("line", { rotation: 30 }),
    lineFixture("arrow", { rotation: 30 }),
    freehandFixture({ rotation: 30 }),
    imageFixture({ rotation: 30 }),
    embedFixture({ rotation: 30 }),
    kanbanFixture({ rotation: 30 }),
    timerFixture({ rotation: 30 }),
    votingFixture({ rotation: 30 }),
    cardFixture({ rotation: 30 }),
    tableFixture({ rotation: 30 }),
    mindMapNodeFixture({ rotation: 30 }),
    diagramShapeFixture({ rotation: 30 }),
  ] as WhiteboardObject[])("are the ones drawn turned: $type", (object) => {
    const { container } = render(<ObjectRenderer object={object} selected={false} />);
    const el = container.querySelector<HTMLElement>(`[data-canvas-object-kind="${object.type}"]`)!;
    expect(el.style.transform.includes("rotate")).toBe(canTurn(object));
    expect(drawnTurn(object)).toBe(canTurn(object) ? 30 : 0);
    cleanup();
  });
});

const kanban = kanbanFixture({
  id: "k",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 600,
  h: 300,
  z: 1,
  rotation: 30,
});
const card = cardFixture({
  id: "c",
  boardId: BOARD,
  x: 120,
  y: 200,
  w: 160,
  h: 80,
  z: 2,
  status: "todo",
  frameId: "k",
});

describe("an angle saved on a kanban before", () => {
  it("doesn't stop it holding, stacking or carrying its cards", () => {
    const board = [kanban, card];
    expect(kanbanAt(board, { x: 110, y: 110 })?.id).toBe("k");
    expect(kanbanCarry(kanban, board).map((o) => o.id)).toEqual(["c"]);
    expect(stackEntries(kanban, board)).toEqual([{ id: "c", patch: { x: 120, y: 132, w: 160 } }]);
    const wider = { ...kanban, w: 900 };
    expect(relayoutEntries(kanban, wider, board).map((e) => e.id)).toEqual(["c"]);
    expect(boardList(board).find((g) => g.rows.some((o) => o.id === "c"))?.place).toEqual({
      kind: "column",
      id: "k",
      col: 0,
    });
  });
});

describe("an angle saved on a vote or an embed before", () => {
  const vote = votingFixture({ id: "v", x: 100, y: 100, w: 400, h: 40, rotation: 90 });

  it("counts for nothing in a hit, in what stands beside it, or where a line's end sits", () => {
    expect(hitsObject(vote, { x: 110, y: 110 })).toBe(true);
    // Where its turned box would be.
    expect(hitsObject(vote, { x: 300, y: 280 })).toBe(false);
    const frame = { x: 100, y: 100, w: 400, h: 40 };
    expect(turnedFrame([vote], frame)).toEqual(frame);
    expect(spotPoint(vote, [1, 0.5])).toEqual({ x: 500, y: 120 });
  });
});

describe("the knob on the board", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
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
  });
  afterEach(() => {
    cleanup();
    restoreLayout();
    useWorkspaceStore.setState({ whiteboardObjects: [] });
  });

  const board = () => screen.getByRole("application");
  const knob = () => screen.queryByRole("slider", { name: "Rotate selection" });
  const find = (id: string) =>
    useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === id)!;
  function open(objects: WhiteboardObject[], selection: string[]) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(selection));
  }

  it.each([
    freehandFixture({ id: "o", boardId: BOARD }),
    kanbanFixture({ id: "o", boardId: BOARD }),
    votingFixture({ id: "o", boardId: BOARD }),
    embedFixture({ id: "o", boardId: BOARD }),
  ] as WhiteboardObject[])("isn't there for a $type, whose handles stay", (object) => {
    open([object], ["o"]);
    expect(knob()).toBeNull();
    expect(document.querySelector('[data-resize-handle="se"]')).not.toBeNull();
    cleanup();
    open([stickyFixture({ id: "o", boardId: BOARD })], ["o"]);
    expect(knob()).not.toBeNull();
  });

  it("turns the note of a mixed selection and leaves its ink straight", () => {
    const note = stickyFixture({ id: "note", boardId: BOARD, x: 100, y: 100, w: 200, h: 200 });
    const ink = freehandFixture({ id: "ink", boardId: BOARD, x: 100, y: 100, w: 200, h: 200 });
    open([note, ink], ["note", "ink"]);
    fireEvent(knob()!, pointerAt("pointerdown", "mouse", 200, 80));
    fireEvent(board(), pointerAt("pointermove", "mouse", 260, 110));
    fireEvent(board(), pointerAt("pointermove", "mouse", 320, 200));
    fireEvent(board(), pointerAt("pointerup", "mouse", 320, 200));
    expect(find("note").rotation).toBeCloseTo(90);
    expect(find("ink").rotation).toBeUndefined();
    // With the arrow keys on it too.
    fireEvent.keyDown(knob()!, { key: "ArrowRight" });
    expect(find("note").rotation).toBeCloseTo(91);
    expect(find("ink").rotation).toBeUndefined();
    expect(find("ink").version).toBe(ink.version);
  });

  it("carries the cards of a kanban turned before, and draws its frame straight", () => {
    open([kanban, card], ["k"]);
    expect(document.querySelector("[data-selection-turned]")).toBeNull();
    const el = document.querySelector('[data-canvas-object-id="k"]')!;
    fireEvent(el, pointerAt("pointerdown", "mouse", 690, 390));
    fireEvent(board(), pointerAt("pointermove", "mouse", 700, 390));
    fireEvent(board(), pointerAt("pointermove", "mouse", 730, 390));
    fireEvent(board(), pointerAt("pointerup", "mouse", 730, 390));
    expect(find("k").x).toBe(140);
    expect(find("c").x).toBe(160);
  });
});
