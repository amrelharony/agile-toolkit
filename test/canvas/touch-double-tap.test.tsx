/**
 * A double-tap is read from the board under the finger (PR 5 of the
 * mobile-first Canvas plan): on an object it edits, as a double-click
 * does (a card's title, a frame's name and the table cell under the
 * finger too, which a finger had no way into); on bare board it fits.
 * It used to fit wherever it landed. The browser's own dblclick for that
 * double-tap is swallowed, so an object doesn't run its desktop
 * double-click as well.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  cardFixture,
  frameFixture,
  embedFixture,
  imageFixture,
  stickyFixture,
  tableFixture,
  textFixture,
} from "./object-fixtures";
import { GestureHarness, pointerAt, stubBoardLayout, touchPointer } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Two taps at client (x, y) on `el`. */
function doubleTap(el: Element, x: number, y: number) {
  for (let i = 0; i < 2; i++) {
    el.dispatchEvent(touchPointer("pointerdown", { clientX: x, clientY: y }));
    el.dispatchEvent(touchPointer("pointerup", { clientX: x, clientY: y }));
  }
}

describe("useCanvasTouchGestures: double-tap", () => {
  // The harness viewport sits at (10, 20): client (110, 120) is board (100, 100).
  const sticky = stickyFixture({ id: "s", x: 100, y: 100, w: 100, h: 100, z: 2 });
  const frame = frameFixture({ id: "f", x: 300, y: 100, w: 200, h: 150, z: 1 });

  it("on an object: hands it the board point, and doesn't fit", () => {
    const onObjectDoubleTap = vi.fn();
    const setCamera = vi.fn();
    render(
      <GestureHarness
        objects={[sticky]}
        onObjectDoubleTap={onObjectDoubleTap}
        setCamera={setCamera}
      />
    );
    doubleTap(screen.getByTestId("item"), 160, 170);
    expect(onObjectDoubleTap).toHaveBeenCalledWith("s", { x: 150, y: 150 });
    expect(setCamera).not.toHaveBeenCalled();
  });

  it("on bare board, or an unselected frame's body: fits", () => {
    const onObjectDoubleTap = vi.fn();
    const setCamera = vi.fn();
    const { rerender } = render(
      <GestureHarness
        objects={[sticky, frame]}
        onObjectDoubleTap={onObjectDoubleTap}
        setCamera={setCamera}
      />
    );
    doubleTap(screen.getByTestId("item"), 30, 40);
    expect(setCamera).toHaveBeenCalledTimes(1);
    doubleTap(screen.getByTestId("item"), 410, 200);
    expect(setCamera).toHaveBeenCalledTimes(2);
    expect(onObjectDoubleTap).not.toHaveBeenCalled();

    // Its name tab is the frame's; so is all of it once it's selected.
    doubleTap(screen.getByTestId("item"), 330, 110);
    expect(onObjectDoubleTap).toHaveBeenLastCalledWith("f", { x: 320, y: 90 });
    rerender(
      <GestureHarness
        objects={[sticky, frame]}
        selection={["f"]}
        onObjectDoubleTap={onObjectDoubleTap}
        setCamera={setCamera}
      />
    );
    doubleTap(screen.getByTestId("item"), 410, 200);
    expect(onObjectDoubleTap).toHaveBeenLastCalledWith("f", { x: 400, y: 180 });
    expect(setCamera).toHaveBeenCalledTimes(2);
  });

  it("fits from bare board beside a frame's name tab", () => {
    // The tab is only as wide as "Frame label" (about 115 px from the
    // frame's left), not the frame's width: board (470, 90) is past it.
    const onObjectDoubleTap = vi.fn();
    const setCamera = vi.fn();
    render(
      <GestureHarness
        objects={[frame]}
        onObjectDoubleTap={onObjectDoubleTap}
        setCamera={setCamera}
      />
    );
    doubleTap(screen.getByTestId("item"), 480, 110);
    expect(setCamera).toHaveBeenCalledTimes(1);
    expect(onObjectDoubleTap).not.toHaveBeenCalled();
  });

  it("swallows the browser's dblclick for the double-tap, for half a second", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000);
    render(<GestureHarness objects={[sticky]} onObjectDoubleTap={() => {}} />);
    const item = screen.getByTestId("item");
    const seen = vi.fn();
    item.addEventListener("dblclick", seen);
    doubleTap(item, 160, 170);
    item.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(seen).not.toHaveBeenCalled();
    now.mockReturnValue(1_501);
    item.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("a double-tap on the board edits", () => {
  const BOARD = "board-1";
  let restoreLayout: () => void;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
      selection: [],
      tool: "select",
      editingObjectId: null,
      editPoint: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      marquee: null,
    });
  });
  afterEach(() => restoreLayout());

  function renderBoard(objects: WhiteboardObject[]) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    render(<WhiteboardCanvas boardId={BOARD} />);
  }
  const objectEl = (kind: string) =>
    document.querySelector(`[data-canvas-object-kind="${kind}"]`) as HTMLElement;
  /** Two taps at board (x, y) on `el` (client = board at the default camera). */
  function tapTwice(el: Element, x: number, y: number) {
    for (let i = 0; i < 2; i++) {
      fireEvent(el, pointerAt("pointerdown", "touch", x, y));
      fireEvent(el, pointerAt("pointerup", "touch", x, y));
    }
  }

  it("a sticky: its editor opens", () => {
    renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 })]);
    tapTwice(objectEl("sticky"), 150, 150);
    expect(useCanvasStore.getState().editingObjectId).toBe("s");
    expect(useCanvasStore.getState().selection).toEqual(["s"]);
  });

  it("a card: its title", () => {
    renderBoard([cardFixture({ id: "c", boardId: BOARD, x: 100, y: 100, w: 200, h: 120 })]);
    tapTwice(objectEl("card"), 150, 150);
    expect(useCanvasStore.getState().editingObjectId).toBe("c");
  });

  it("a frame: its name, from the name tab", () => {
    renderBoard([frameFixture({ id: "f", boardId: BOARD, x: 100, y: 100, w: 300, h: 200 })]);
    const tab = document.querySelector('[data-canvas-title-tab="f"]') as HTMLElement;
    tapTwice(tab, 150, 90);
    expect(useCanvasStore.getState().editingObjectId).toBe("f");
    expect(screen.getByRole("textbox", { name: "Frame name" })).toBeInTheDocument();
  });

  it("a text box: on a line it grew below its stored height, over a sticky", () => {
    // 240 x 40 stored; three lines of 18 px text draw it about 80 tall,
    // over a sticky whose top is at y 130.
    const before = useCanvasStore.getState().camera;
    renderBoard([
      stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 130, w: 100, h: 100, z: 1 }),
      textFixture({ id: "t", boardId: BOARD, x: 100, y: 100, w: 240, h: 40, z: 2 }),
    ]);
    tapTwice(objectEl("text"), 150, 170);
    expect(useCanvasStore.getState().editingObjectId).toBe("t");
    expect(useCanvasStore.getState().selection).toEqual(["t"]);
    // No fit either.
    expect(useCanvasStore.getState().camera).toBe(before);
  });

  it("a connector: its label, from its stroke", () => {
    const before = useCanvasStore.getState().camera;
    const connector: WhiteboardConnector = {
      id: "c",
      boardId: BOARD,
      type: "connector",
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      z: 3,
      version: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      fromId: "a",
      toId: "b",
      routing: "straight",
      stroke: "#94a3b8",
      strokeWidth: 2,
      label: "depends on",
    };
    renderBoard([
      stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 }),
      stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 100, w: 100, h: 100, z: 2 }),
      connector,
    ]);
    const stroke = document.querySelector('path[data-canvas-object-id="c"]') as Element;
    tapTwice(stroke, 300, 150);
    expect(useCanvasStore.getState().editingObjectId).toBe("c");
    expect(screen.getByRole("textbox", { name: "Connector label" })).toHaveValue("depends on");
    expect(useCanvasStore.getState().camera).toBe(before);
  });

  it("an unselected frame's body: fits, even right below its name", () => {
    renderBoard([frameFixture({ id: "f", boardId: BOARD, x: 100, y: 100, w: 300, h: 200 })]);
    const before = useCanvasStore.getState().camera;
    tapTwice(objectEl("frame"), 150, 105);
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    expect(useCanvasStore.getState().camera).not.toEqual(before);
  });

  it("a table: the cell under the finger", () => {
    // 200 x 160 at (100, 80): two columns, a header row and a data row.
    renderBoard([tableFixture({ id: "t", boardId: BOARD })]);
    const cell = screen.getByText("2");
    tapTwice(cell, 250, 200);
    expect(useCanvasStore.getState().editingObjectId).toBe("t");
    expect(screen.getByRole("textbox", { name: "Row 1, column 2" })).toHaveValue("2");
    // Read once: Enter on the table later starts at its first cell.
    expect(useCanvasStore.getState().editPoint).toBeNull();
  });

  it("bare board stays put under a finger's Pen or Highlighter, whose taps leave a dot each", () => {
    for (const tool of ["freehand", "highlighter"] as const) {
      useCanvasStore.setState({ tool, camera: { x: 0, y: 0, zoom: 1 } });
      renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 })]);
      const before = useCanvasStore.getState().camera;
      tapTwice(screen.getByRole("application"), 600, 450);
      expect(useCanvasStore.getState().camera, tool).toEqual(before);
      expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(3);
      expect(useCanvasStore.getState().tool).toBe(tool);
      cleanup();
    }
  });

  it("bare board stays put under the Eraser or the Laser, whose taps erase or point", () => {
    for (const tool of ["eraser", "laser"] as const) {
      useCanvasStore.setState({ tool, camera: { x: 0, y: 0, zoom: 1 } });
      renderBoard([stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 })]);
      const before = useCanvasStore.getState().camera;
      tapTwice(screen.getByRole("application"), 600, 450);
      expect(useCanvasStore.getState().camera, tool).toEqual(before);
      cleanup();
    }
  });

  it("a viewer's double-tap fits whatever tool the store holds", () => {
    useCanvasStore.setState({ tool: "eraser" });
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "s", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 }),
      ],
    });
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    const before = useCanvasStore.getState().camera;
    tapTwice(screen.getByRole("application"), 600, 450);
    expect(useCanvasStore.getState().camera).not.toEqual(before);
    useCanvasStore.setState({ tool: "select" });
  });

  it("nothing for an object with no editor, and no fit either", () => {
    renderBoard([embedFixture({ id: "e", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 })]);
    const before = useCanvasStore.getState().camera;
    tapTwice(objectEl("embed"), 150, 150);
    expect(useCanvasStore.getState().editingObjectId).toBeNull();
    expect(useCanvasStore.getState().camera).toBe(before);
  });

  it("a picture's crop, with no keyboard raised for it", () => {
    renderBoard([imageFixture({ id: "i", boardId: BOARD, x: 100, y: 100, w: 100, h: 100 })]);
    const before = useCanvasStore.getState().camera;
    tapTwice(objectEl("image"), 150, 150);
    expect(document.activeElement).toBe(screen.getByRole("group", { name: /^Crop the picture/ }));
    expect(useCanvasStore.getState().camera).toBe(before);
  });
});

describe("a mouse double-click edits too", () => {
  const BOARD = "board-1";
  let restoreLayout: () => void;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useCanvasStore.setState({
      selection: [],
      tool: "select",
      editingObjectId: null,
      editPoint: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      marquee: null,
    });
  });
  afterEach(() => restoreLayout());

  function renderBoard(objects: WhiteboardObject[]) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    render(<WhiteboardCanvas boardId={BOARD} />);
  }
  const objectEl = (kind: string) =>
    document.querySelector(`[data-canvas-object-kind="${kind}"]`) as HTMLElement;

  it("a card's title (the plan's shared desktop fix)", () => {
    renderBoard([cardFixture({ id: "c", boardId: BOARD, x: 100, y: 100, w: 200, h: 120 })]);
    act(() => {
      fireEvent.doubleClick(objectEl("card"));
    });
    expect(useCanvasStore.getState().editingObjectId).toBe("c");
    expect(useCanvasStore.getState().selection).toEqual(["c"]);
    expect(screen.getByRole("textbox", { name: "Card title" })).toBeInTheDocument();
  });

  it("a frame's name", () => {
    renderBoard([frameFixture({ id: "f", boardId: BOARD, x: 100, y: 100, w: 300, h: 200 })]);
    act(() => {
      fireEvent.doubleClick(objectEl("frame"));
    });
    expect(useCanvasStore.getState().editingObjectId).toBe("f");
    expect(screen.getByRole("textbox", { name: "Frame name" })).toBeInTheDocument();
  });

  it("a table's cell, by the cell's own double-click", () => {
    renderBoard([tableFixture({ id: "t", boardId: BOARD })]);
    act(() => {
      fireEvent.doubleClick(screen.getByText("2"));
    });
    expect(screen.getByRole("textbox", { name: "Row 1, column 2" })).toHaveValue("2");
  });
});
