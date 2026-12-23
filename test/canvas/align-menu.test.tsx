/**
 * Align, on the property bar of several objects (components/align-menu):
 * one bar with their styles and their layout, where a second bar stood
 * under the selection.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";
import { shapeFixture, stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

const BOARD = "board-align-menu";

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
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
  act(() => useCanvasStore.setState({ selection: [] }));
});

const note = (id: string, x: number, y: number, extra: { locked?: boolean } = {}) =>
  stickyFixture({ id, boardId: BOARD, x, y, w: 100, h: 100, ...extra });
const arrow = (id: string, fromId: string, toId: string): WhiteboardConnector => ({
  ...stickyFixture({ id, boardId: BOARD, x: 0, y: 0, w: 0, h: 0 }),
  type: "connector",
  fromId,
  toId,
  routing: "straight",
  stroke: "#64748b",
  strokeWidth: 2,
  arrowEnd: true,
});
const at = (id: string) =>
  useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === id)!;

function board(objects: WhiteboardObject[], selection: string[], readOnly = false) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  render(<WhiteboardCanvas boardId={BOARD} readOnly={readOnly} />);
  act(() => useCanvasStore.getState().setSelection(selection));
}
const bar = () => screen.getByRole("toolbar", { name: "Object properties" });
const chip = () => within(bar()).queryByRole("button", { name: "Align" });
const names = (el: HTMLElement) =>
  within(el)
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? b.textContent);

describe("Align on the property bar", () => {
  it("starts the one bar two objects have, before their styles", () => {
    board(
      [note("a", 100, 200), shapeFixture("rect", { id: "b", boardId: BOARD, x: 300, y: 260 })],
      ["a", "b"]
    );
    expect(screen.getAllByRole("toolbar", { name: /propert|align/i })).toHaveLength(1);
    expect(within(bar()).getAllByRole("button")[0]).toBe(chip());
    fireEvent.click(chip()!);
    // Two have one gap between them, so there's nothing to space out.
    expect(names(screen.getByRole("dialog", { name: "Align" }))).toEqual([
      "Align left",
      "Align centre",
      "Align right",
      "Align top",
      "Align middle",
      "Align bottom",
      "Tidy up",
    ]);
  });

  it("aligns, then spaces out, with the menu left open between them", () => {
    board([note("a", 100, 100), note("b", 180, 230), note("c", 140, 420)], ["a", "b", "c"]);
    fireEvent.click(chip()!);
    fireEvent.click(screen.getByRole("button", { name: "Align left" }));
    expect(["a", "b", "c"].map((id) => at(id).x)).toEqual([100, 100, 100]);
    fireEvent.click(screen.getByRole("button", { name: "Space down" }));
    expect(["a", "b", "c"].map((id) => at(id).y)).toEqual([100, 260, 420]);
    expect(screen.getByRole("dialog", { name: "Align" })).toBeInTheDocument();
  });

  it("has 44 px buttons on touch", () => {
    board([note("a", 100, 200), note("b", 300, 200), note("c", 500, 200)], ["a", "b", "c"]);
    fireEvent.click(chip()!);
    const buttons = within(screen.getByRole("dialog", { name: "Align" })).getAllByRole("button");
    expect(buttons).toHaveLength(9);
    for (const b of buttons) expect(b).toHaveClass("min-touch-coarse", "h-7");
  });

  it("isn't there for one object, for locked ones, or for an arrow and its end", () => {
    board(
      [
        note("a", 100, 200),
        note("b", 300, 200),
        note("l1", 100, 400, { locked: true }),
        note("l2", 300, 400, { locked: true }),
        arrow("k", "a", "b"),
      ],
      ["a"]
    );
    expect(chip()).toBeNull();
    act(() => useCanvasStore.getState().setSelection(["l1", "l2"]));
    expect(chip()).toBeNull();
    // It follows its ends, so there's nothing to line it up with.
    act(() => useCanvasStore.getState().setSelection(["a", "k"]));
    expect(chip()).toBeNull();
    act(() => useCanvasStore.getState().setSelection(["a", "b", "k"]));
    expect(chip()).not.toBeNull();
  });

  it("isn't a viewer's", () => {
    board([note("a", 100, 200), note("b", 300, 200)], ["a", "b"], true);
    expect(screen.queryByRole("button", { name: "Align" })).toBeNull();
  });
});
