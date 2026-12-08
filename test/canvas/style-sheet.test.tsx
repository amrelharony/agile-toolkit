/**
 * A compact board's Style peek (PR 9 of the mobile-first Canvas plan),
 * opened from the selection bar's Style: the property bar's controls in a
 * strip at most 45% of the board tall, in the bottom row's place. Not
 * modal: a tap on the board, on another object, keeps it open and makes
 * it that object's; it closes as the selection clears.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { shapeFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

const BOARD = "board-style";
// At the default camera a client point is the board point.
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
const r1 = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 400, y: 100, w: 100, h: 100 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [s1, r1] });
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
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  restoreLayout();
});

function Row() {
  const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
  return (
    <BoardBottomRow side="right" hidden={styleOpen}>
      <BottomRowBar role="editor" />
    </BoardBottomRow>
  );
}

function renderBoard() {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
      <Row />
    </BoardPortalHost>
  );
}

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const peek = () => screen.getByRole("dialog", { name: "Style" });
const queryPeek = () => screen.queryByRole("dialog", { name: "Style" });
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;

/** A finger's tap on `el` at (x, y): down and up in place. */
function tap(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "touch", x, y));
  fireEvent(board(), pointerAt("pointerup", "touch", x, y));
}

function openStyle() {
  fireEvent.click(
    within(screen.getByRole("toolbar", { name: "Selection" })).getByRole("button", {
      name: "Style",
    })
  );
}

describe("the Style peek", () => {
  it("opens from the selection bar as a peek in the row's place, with the property bar's controls", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    const p = peek();
    expect(p).toHaveAttribute("data-sheet-size", "peek");
    expect(p).toHaveAttribute("data-sheet-placement", "bottom");
    // At most 45% of the board tall.
    expect(p.style.maxHeight).toMatch(/^min\(45dvh,/);
    // Not modal: no scrim, the board stays in use under it.
    expect(screen.queryByTestId("canvas-sheet-scrim")).toBeNull();
    // Fits and reveals keep clear of it.
    expect(p).toHaveAttribute("data-board-chrome", "bottom");
    // The row steps aside for it.
    expect(document.querySelector("[data-board-dock-row]")).toHaveClass("hidden");
    // The property bar's sections, swatches named.
    fireEvent.click(within(p).getByRole("button", { name: "Sticky color Lime" }));
    expect(find("s1")).toMatchObject({ color: "#bef264" });
    expect(within(p).getByRole("button", { name: "Sticky color Lime" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(p).getByRole("button", { name: "Tags" })).toBeInTheDocument();
  });

  it("a tap on the board, on another object, keeps it open and makes it that object's", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    expect(within(peek()).getByRole("group", { name: "Sticky color" })).toBeInTheDocument();
    tap(objectEl("r1"), 450, 150);
    expect(useCanvasStore.getState().selection).toEqual(["r1"]);
    expect(useBoardChromeStore.getState().sheet).toBe("style");
    const p = peek();
    expect(within(p).queryByRole("group", { name: "Sticky color" })).toBeNull();
    expect(within(p).getByRole("group", { name: "Fill" })).toBeInTheDocument();
  });

  it("closes as the selection clears, and the row comes back", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    expect(queryPeek()).not.toBeNull();
    // A tap on bare board clears the selection.
    tap(board(), 700, 500);
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(queryPeek()).toBeNull();
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(document.querySelector("[data-board-dock-row]")).toHaveClass("flex");
  });

  it("closes when the tool leaves Select", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    expect(queryPeek()).not.toBeNull();
    act(() => useCanvasStore.getState().setTool("hand"));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(queryPeek()).toBeNull();
  });
});
