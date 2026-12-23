/**
 * A press on one of several selected objects: a drag takes them all, a
 * click picks that one (or its group) alone, a right-click keeps them.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-several";
let restore: () => void = () => {};
const board = () => screen.getByRole("application");
const node = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`) as HTMLElement;

function open(objects: WhiteboardObject[], selection: string[]) {
  useWorkspaceStore.setState({ whiteboardObjects: objects } as never);
  useCanvasStore.setState({ selection });
  render(<WhiteboardCanvas boardId={BOARD} />);
}

beforeEach(() => {
  restore = stubBoardLayout();
  useCanvasStore.setState({
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
  });
});
afterEach(() => restore());

describe("one of several selected", () => {
  const notes = () => [
    stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 }),
    stickyFixture({ id: "s2", boardId: BOARD, x: 300, y: 100, w: 100, h: 100 }),
  ];
  const press = (id: string, x: number, y: number, extra = {}) => {
    fireEvent(node(id), pointerAt("pointerdown", "mouse", x, y, extra));
    fireEvent(board(), pointerAt("pointerup", "mouse", x, y, extra));
  };

  it("a click picks it alone", () => {
    open(notes(), ["s1", "s2"]);
    press("s2", 350, 150);
    expect(useCanvasStore.getState().selection).toEqual(["s2"]);
  });

  it("a drag still takes them all, and a right-click keeps them", () => {
    open(notes(), ["s1", "s2"]);
    press("s2", 350, 150, { button: 2 });
    expect(useCanvasStore.getState().selection).toEqual(["s1", "s2"]);
    fireEvent(node("s2"), pointerAt("pointerdown", "mouse", 350, 150));
    fireEvent(board(), pointerAt("pointermove", "mouse", 350, 250));
    fireEvent(board(), pointerAt("pointermove", "mouse", 350, 350));
    fireEvent(board(), pointerAt("pointerup", "mouse", 350, 350));
    expect(useCanvasStore.getState().selection).toEqual(["s1", "s2"]);
  });

  it("a click on a group's object in a larger selection picks the group", () => {
    const [s1, s2] = notes();
    const s3 = stickyFixture({ id: "s3", boardId: BOARD, x: 500, y: 100, w: 100, h: 100 });
    open([s1, { ...s2, groupId: "g" }, { ...s3, groupId: "g" }], ["s1", "s2", "s3"]);
    press("s2", 350, 150);
    expect(useCanvasStore.getState().selection).toEqual(["s2", "s3"]);
  });
});
