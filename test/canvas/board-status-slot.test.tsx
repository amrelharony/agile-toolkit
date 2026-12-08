/**
 * The board's status slot on a compact board (mobile-first Canvas PR 7):
 * one line saying what the board is doing, with the one button that ends
 * it. pick-status.test covers which status shows; this covers the slot on
 * the board: what it says, and what its buttons do.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { SELECT_MORE_ANNOUNCEMENT } from "@/app/(tools)/canvas/lib/pick-status";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { describeSelection } from "@/lib/whiteboard/search";

const BOARD = "board-1";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 300, y: 100, w: 100, h: 100, z: 2 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  // A compact board (use-compact-board's development override).
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({ selectMore: false });
  useWorkspaceStore.setState({ whiteboardObjects: [a, b] });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const slot = () => screen.queryByTestId("board-status-slot");
const liveRegion = () => board().querySelector('[role="status"]') as HTMLElement;
const stickyEl = (i: number) =>
  document.querySelectorAll('[data-canvas-object-kind="sticky"]')[i] as HTMLElement;
function tap(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "touch", x, y));
  fireEvent(board(), pointerAt("pointerup", "touch", x, y));
}

describe("the status slot on a compact board", () => {
  it("says Select more's instruction once, then lets the selection speak", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    expect(liveRegion()).toHaveTextContent(SELECT_MORE_ANNOUNCEMENT);
    tap(stickyEl(0), 150, 150);
    expect(slot()).toHaveTextContent("Selecting more · 1");
    // The count changed, the instruction didn't: what was added is heard.
    expect(liveRegion()).toHaveTextContent(describeSelection([a]));
    tap(stickyEl(1), 350, 150);
    expect(slot()).toHaveTextContent("Selecting more · 2");
    expect(liveRegion()).toHaveTextContent(describeSelection([a, b]));
  });
});
