/**
 * Connectors by finger and pen (mobile-first Canvas PR 12). With the
 * Connector tool:
 *
 *  - a drag from an object pulls a connector out of it, a dashed line from
 *    the object (ringed) to the finger, and the object it's let go on is
 *    the other end; near the board's edge the board pans;
 *  - a tap picks the source (ringed, the status slot saying "Tap a second
 *    object" with a 44 px Cancel), a tap on a second object connects the
 *    two; a tap on bare board, or Cancel, drops the source;
 *  - a pinch takes a finger's connector back.
 *
 * A selected connector's ends move with Reconnect start / end, in the More
 * sheet and the long-press menu: the next object tapped is the new end.
 * A mouse keeps its two clicks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { stickyFixture, lineFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  CONNECTOR_MENU_HEIGHT,
  objectMenuSide,
} from "@/app/(tools)/canvas/components/canvas-object-menu";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { dispatchCanvasLongPress } from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import {
  canReconnectTo,
  connectorTargetAt,
  isConnectable,
  newConnector,
} from "@/app/(tools)/canvas/lib/connector-pick";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useUndoAvailability } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-wires";
// At the default camera a client point is the board point.
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 400, y: 100, w: 100, h: 100, z: 2 });
const c = stickyFixture({ id: "c", boardId: BOARD, x: 100, y: 350, w: 100, h: 100, z: 3 });
const wire = newConnector({ id: "wire", boardId: BOARD, fromId: "a", toId: "b", z: 4 });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  localStorage.clear();
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [a, b, c] });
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
    drawing: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
    pendingConnectorFromId: null,
    reconnecting: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  frames.restore();
  restoreLayout();
});

/** The board, on a phone (compact) or wider; with `tool` picked. */
function renderBoard(opts: { compact?: boolean; tool?: "connector" | "select" } = {}) {
  if (opts.compact) localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  const undo = renderHook(() => useUndoAvailability(BOARD));
  const view = render(<WhiteboardCanvas boardId={BOARD} />);
  if (opts.tool) act(() => useCanvasStore.getState().setTool(opts.tool!));
  return { ...view, canUndo: () => undo.result.current.canUndo };
}

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const ring = () => screen.queryByTestId("connector-source-ring");
/** The dashed line from the source to the finger. */
const rubberBand = () => document.querySelector('line[stroke-dasharray="6 4"][opacity="0.7"]');
const slot = () => screen.queryByTestId("board-status-slot");
const state = () => useCanvasStore.getState();
const all = () => useWorkspaceStore.getState().whiteboardObjects ?? [];
const connectors = () => all().filter((o): o is WhiteboardConnector => o.type === "connector");
const find = (id: string) => all().find((o) => o.id === id) as WhiteboardObject | undefined;

const press = (el: Element, type: string, x: number, y: number) =>
  fireEvent(el, pointerAt("pointerdown", type, x, y));
const move = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointermove", type, x, y));
const lift = (type: string, x: number, y: number) =>
  fireEvent(board(), pointerAt("pointerup", type, x, y));
const tap = (el: Element, type: string, x: number, y: number) => {
  press(el, type, x, y);
  lift(type, x, y);
};

describe("what a connector can end on", () => {
  it("boxes, not strokes", () => {
    expect(isConnectable(a)).toBe(true);
    expect(isConnectable(lineFixture("arrow"))).toBe(false);
    expect(isConnectable(wire)).toBe(false);
    expect(isConnectable(undefined)).toBe(false);
  });

  it("the topmost under the point", () => {
    const over = stickyFixture({ id: "over", x: 150, y: 150, w: 100, h: 100, z: 9 });
    expect(connectorTargetAt([a, over], { x: 160, y: 160 })?.id).toBe("over");
    expect(connectorTargetAt([a, over], { x: 110, y: 110 })?.id).toBe("a");
    expect(connectorTargetAt([a, over], { x: 600, y: 600 })).toBeNull();
  });

  it("a Reconnect's new end: not the other end, nor a stroke", () => {
    expect(canReconnectTo(wire, "to", c)).toBe(true);
    expect(canReconnectTo(wire, "to", a)).toBe(false);
    expect(canReconnectTo(wire, "from", b)).toBe(false);
    expect(canReconnectTo(wire, "from", lineFixture("line"))).toBe(false);
  });
});

describe("a finger drags a connector out", () => {
  it("with a ring on the source and a rubber band to the finger, onto the target", () => {
    renderBoard({ tool: "connector" });
    press(objectEl("a"), "touch", 150, 150);
    // Inside the 8 px slop: nothing yet, it may be a tap.
    move("touch", 155, 150);
    expect(state().pendingConnectorFromId).toBeNull();
    expect(ring()).toBeNull();
    move("touch", 300, 160);
    expect(state().pendingConnectorFromId).toBe("a");
    expect(ring()).not.toBeNull();
    const band = rubberBand()!;
    expect(band).not.toBeNull();
    expect([band.getAttribute("x1"), band.getAttribute("y1")]).toEqual(["150", "150"]);
    expect([band.getAttribute("x2"), band.getAttribute("y2")]).toEqual(["300", "160"]);
    move("touch", 450, 150);
    lift("touch", 450, 150);
    expect(connectors()).toEqual([
      expect.objectContaining({ fromId: "a", toId: "b", fromAnchor: "auto", toAnchor: "auto" }),
    ]);
    // Armed on touch: the tool stays, the new connector isn't selected.
    expect(state().tool).toBe("connector");
    expect(state().selection).toEqual([]);
    expect(state().pendingConnectorFromId).toBeNull();
    expect(ring()).toBeNull();
    expect(rubberBand()).toBeNull();
  });

  it("let go on nothing, the source stays picked for a tap on the target", () => {
    renderBoard({ compact: true, tool: "connector" });
    press(objectEl("a"), "touch", 150, 150);
    move("touch", 300, 300);
    lift("touch", 300, 300);
    expect(connectors()).toEqual([]);
    expect(state().pendingConnectorFromId).toBe("a");
    expect(ring()).not.toBeNull();
    expect(rubberBand()).toBeNull();
    expect(slot()).toHaveTextContent("Tap a second object");
    tap(objectEl("c"), "touch", 150, 400);
    expect(connectors()).toEqual([expect.objectContaining({ fromId: "a", toId: "c" })]);
  });

  it("a pen drags one out past its 4 px slop", () => {
    renderBoard({ tool: "connector" });
    press(objectEl("a"), "pen", 150, 150);
    move("pen", 153, 150);
    expect(state().pendingConnectorFromId).toBeNull();
    move("pen", 155, 150);
    expect(state().pendingConnectorFromId).toBe("a");
    move("pen", 160, 400);
    lift("pen", 160, 400);
    expect(connectors()).toEqual([expect.objectContaining({ fromId: "a", toId: "c" })]);
  });

  it("near the board's edge the board pans, and the band follows the finger", () => {
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "far", boardId: BOARD, x: 600, y: 200, w: 100, h: 100 }),
      ],
    });
    renderBoard({ tool: "connector" });
    press(objectEl("far"), "touch", 650, 250);
    move("touch", 720, 250);
    move("touch", 790, 250);
    act(() => frames.run(10));
    const cam = state().camera;
    expect(cam.x).toBeGreaterThan(0);
    // The finger stays at client 790: its board point moved with the camera.
    expect(Number(rubberBand()!.getAttribute("x2"))).toBeCloseTo(790 + cam.x);
    lift("touch", 790, 250);
    act(() => frames.run(5));
    expect(state().camera).toEqual(cam);
  });

  it("a second finger takes it back: no source, no band, no connector", () => {
    renderBoard({ tool: "connector" });
    press(objectEl("a"), "touch", 150, 150);
    move("touch", 300, 160);
    expect(state().pendingConnectorFromId).toBe("a");
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 600, 500, { pointerId: 2, isPrimary: false })
    );
    expect(state().pendingConnectorFromId).toBeNull();
    expect(rubberBand()).toBeNull();
    fireEvent(
      board(),
      pointerAt("pointerup", "touch", 600, 500, { pointerId: 2, isPrimary: false })
    );
    lift("touch", 450, 150);
    expect(connectors()).toEqual([]);
  });

  it("Esc mid-pull ends it: letting go on the target makes nothing", () => {
    renderBoard({ tool: "connector" });
    press(objectEl("a"), "pen", 150, 150);
    move("pen", 300, 160);
    expect(state().pendingConnectorFromId).toBe("a");
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(state().pendingConnectorFromId).toBeNull();
    move("pen", 420, 150);
    expect(rubberBand()).toBeNull();
    lift("pen", 450, 150);
    expect(connectors()).toEqual([]);
    expect(state().pendingConnectorFromId).toBeNull();
  });

  it("so do the status slot's Cancel and another tool", () => {
    renderBoard({ compact: true, tool: "connector" });
    press(objectEl("a"), "pen", 150, 150);
    move("pen", 300, 160);
    fireEvent.click(within(slot()!).getByRole("button", { name: "Cancel the connector" }));
    lift("pen", 450, 150);
    expect(connectors()).toEqual([]);
    expect(state().pendingConnectorFromId).toBeNull();

    press(objectEl("a"), "pen", 150, 150);
    move("pen", 300, 160);
    act(() => useCanvasStore.getState().setTool("select"));
    lift("pen", 450, 150);
    expect(connectors()).toEqual([]);
    expect(state().pendingConnectorFromId).toBeNull();
  });

  it("a pinch over a tapped source puts back the one picked before", () => {
    renderBoard({ tool: "connector" });
    tap(objectEl("a"), "touch", 150, 150);
    expect(state().pendingConnectorFromId).toBe("a");
    press(objectEl("c"), "touch", 150, 400);
    move("touch", 300, 400);
    expect(state().pendingConnectorFromId).toBe("c");
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 600, 500, { pointerId: 2, isPrimary: false })
    );
    expect(state().pendingConnectorFromId).toBe("a");
  });
});

describe("tap, then tap", () => {
  it("rings the source and asks for a second object, with a 44 px Cancel", () => {
    renderBoard({ compact: true, tool: "connector" });
    expect(slot()).toHaveTextContent("Tap the source object, then the target");
    tap(objectEl("a"), "touch", 150, 150);
    expect(state().pendingConnectorFromId).toBe("a");
    expect(ring()).not.toBeNull();
    // A tap doesn't hover: no band to a stale point.
    expect(rubberBand()).toBeNull();
    expect(slot()).toHaveTextContent("Tap a second object");
    const cancel = within(slot()!).getByRole("button", { name: "Cancel the connector" });
    expect(cancel).toHaveClass("min-h-11", "min-w-11");
    tap(objectEl("b"), "touch", 450, 150);
    expect(connectors()).toEqual([expect.objectContaining({ fromId: "a", toId: "b" })]);
    expect(state().pendingConnectorFromId).toBeNull();
    expect(ring()).toBeNull();
    expect(state().tool).toBe("connector");
  });

  it("Cancel drops the source; the tool stays on", () => {
    renderBoard({ compact: true, tool: "connector" });
    tap(objectEl("a"), "touch", 150, 150);
    fireEvent.click(within(slot()!).getByRole("button", { name: "Cancel the connector" }));
    expect(state().pendingConnectorFromId).toBeNull();
    expect(ring()).toBeNull();
    expect(state().tool).toBe("connector");
  });

  it("a tap on bare board drops the source; a drag there pans, keeping it", () => {
    renderBoard({ compact: true, tool: "connector" });
    tap(objectEl("a"), "touch", 150, 150);
    press(board(), "touch", 600, 500);
    move("touch", 650, 520);
    act(() => frames.run());
    lift("touch", 650, 520);
    expect(state().camera).toEqual({ x: -50, y: -20, zoom: 1 });
    expect(state().pendingConnectorFromId).toBe("a");
    tap(board(), "touch", 600, 500);
    expect(state().pendingConnectorFromId).toBeNull();
    expect(connectors()).toEqual([]);
  });

  it("a second tap on the source drops it", () => {
    renderBoard({ tool: "connector" });
    tap(objectEl("a"), "touch", 150, 150);
    tap(objectEl("a"), "touch", 150, 150);
    expect(state().pendingConnectorFromId).toBeNull();
    expect(connectors()).toEqual([]);
  });

  it("a pen taps too", () => {
    renderBoard({ tool: "connector" });
    tap(objectEl("a"), "pen", 150, 150);
    tap(objectEl("c"), "pen", 150, 400);
    expect(connectors()).toEqual([expect.objectContaining({ fromId: "a", toId: "c" })]);
  });

  it("a mouse keeps its two clicks, and goes back to Select with the new one selected", () => {
    renderBoard({ tool: "connector" });
    press(objectEl("a"), "mouse", 150, 150);
    lift("mouse", 150, 150);
    expect(state().pendingConnectorFromId).toBe("a");
    press(objectEl("b"), "mouse", 450, 150);
    lift("mouse", 450, 150);
    const [made] = connectors();
    expect(made).toMatchObject({ fromId: "a", toId: "b" });
    expect(state().tool).toBe("select");
    expect(state().selection).toEqual([made.id]);
  });

  it("a mouse's drag from one to the other connects them too", () => {
    renderBoard({ tool: "connector" });
    press(objectEl("a"), "mouse", 150, 150);
    move("mouse", 300, 160);
    expect(rubberBand()).not.toBeNull();
    move("mouse", 450, 150);
    lift("mouse", 450, 150);
    const [made] = connectors();
    expect(made).toMatchObject({ fromId: "a", toId: "b" });
    expect(state()).toMatchObject({ tool: "select", selection: [made.id] });
  });

  it("the right button picks nothing", () => {
    renderBoard({ tool: "connector" });
    fireEvent(objectEl("a"), pointerAt("pointerdown", "mouse", 150, 150, { button: 2 }));
    lift("mouse", 150, 150);
    expect(state().pendingConnectorFromId).toBeNull();
  });
});

describe("a finger on a connector's band", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, c, wire] });
  });
  /** The connector's hit stroke, which runs from (200, 150) to (400, 150). */
  const band = () => document.querySelector('path[data-canvas-object-id="wire"]') as Element;
  function drag(el: Element) {
    press(el, "touch", 300, 150);
    move("touch", 340, 170);
    act(() => frames.run());
    lift("touch", 340, 170);
  }
  const home = () => act(() => useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 } }));

  it("with Select, a drag pans and selects nothing; a tap selects it", () => {
    renderBoard();
    drag(band());
    expect(state().camera).toEqual({ x: -40, y: -20, zoom: 1 });
    expect(state().selection).toEqual([]);
    home();
    tap(band(), "touch", 300, 150);
    expect(state().selection).toEqual(["wire"]);
  });

  it("with the Connector, a drag pans, keeping the source; a tap drops it", () => {
    renderBoard({ tool: "connector" });
    tap(objectEl("a"), "touch", 150, 150);
    expect(state().pendingConnectorFromId).toBe("a");
    drag(band());
    expect(state().camera).toEqual({ x: -40, y: -20, zoom: 1 });
    expect(state().pendingConnectorFromId).toBe("a");
    home();
    tap(band(), "touch", 300, 150);
    expect(state().pendingConnectorFromId).toBeNull();
    expect(connectors()).toEqual([wire]);
  });

  it("in Select more, a tap adds it and a second takes it out", () => {
    useBoardChromeStore.setState({ selectMore: true });
    useCanvasStore.setState({ selection: ["a"] });
    renderBoard();
    tap(band(), "touch", 300, 150);
    expect(state().selection).toEqual(["a", "wire"]);
    tap(band(), "touch", 300, 150);
    expect(state().selection).toEqual(["a"]);
  });

  it("a hold selects it and opens its menu, with Reconnect", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // A screen with room above or below a finger at 150 for the object
    // menu's rows, not for those and Reconnect's two.
    const screenH = vi.spyOn(window, "innerHeight", "get").mockReturnValue(700);
    try {
      renderBoard();
      press(band(), "touch", 300, 150);
      act(() => vi.advanceTimersByTime(600));
      expect(state().selection).toEqual(["wire"]);
      const menu = screen.getByRole("menu", { name: "Object actions" });
      expect(within(menu).getByRole("menuitem", { name: "Reconnect start" })).toBeTruthy();
      expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
      // On the side with room for its Reconnect rows, though the hold
      // selected it as the menu opened.
      expect(objectMenuSide(150, 700)).toBe("top");
      expect(objectMenuSide(150, 700, CONNECTOR_MENU_HEIGHT)).toBe("right");
      expect(menu).toHaveAttribute("data-side", "right");
    } finally {
      screenH.mockRestore();
      vi.useRealTimers();
    }
  });

  it("a viewer's drag pans, and a tap selects it", () => {
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, c, wire] });
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    drag(band());
    expect(state().camera).toEqual({ x: -40, y: -20, zoom: 1 });
    expect(state().selection).toEqual([]);
    home();
    tap(band(), "touch", 300, 150);
    expect(state().selection).toEqual(["wire"]);
  });

  it("a mouse still selects it on the press", () => {
    renderBoard();
    press(band(), "mouse", 300, 150);
    expect(state().selection).toEqual(["wire"]);
    lift("mouse", 300, 150);
  });
});

describe("undo", () => {
  it("takes back the new connector alone, not the step before it", () => {
    const { canUndo } = renderBoard({ tool: "select" });
    const edit = renderHook(() => useOpenCanvasActions());
    // A move: an undo step.
    press(objectEl("c"), "mouse", 150, 400);
    move("mouse", 250, 400);
    lift("mouse", 250, 400);
    expect(find("c")).toMatchObject({ x: 200, y: 350 });
    act(() => useCanvasStore.getState().setTool("connector"));
    press(objectEl("a"), "touch", 150, 150);
    move("touch", 300, 160);
    move("touch", 450, 150);
    lift("touch", 450, 150);
    expect(connectors()).toHaveLength(1);
    expect(canUndo()).toBe(true);
    act(() => edit.result.current!.undo());
    expect(connectors()).toEqual([]);
    expect(find("c")).toMatchObject({ x: 200, y: 350 });
  });

  it("a mouse's two clicks are one step too", () => {
    renderBoard({ tool: "select" });
    const edit = renderHook(() => useOpenCanvasActions());
    press(objectEl("c"), "mouse", 150, 400);
    move("mouse", 250, 400);
    lift("mouse", 250, 400);
    act(() => useCanvasStore.getState().setTool("connector"));
    tap(objectEl("a"), "mouse", 150, 150);
    tap(objectEl("b"), "mouse", 450, 150);
    expect(connectors()).toHaveLength(1);
    act(() => edit.result.current!.undo());
    expect(connectors()).toEqual([]);
    expect(find("c")).toMatchObject({ x: 200, y: 350 });
  });
});

describe("Reconnect start / end", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, c, wire] });
    useCanvasStore.setState({ selection: ["wire"] });
  });

  const sheet = () => screen.getByTestId("more-sheet");
  const openMore = () => act(() => useBoardChromeStore.getState().openSheet("more"));

  it("the More sheet's Reconnect end waits for a tap, and the tapped object is the new end", () => {
    const { canUndo } = renderBoard({ compact: true });
    openMore();
    const group = within(sheet()).getByRole("region", { name: "Connector" });
    fireEvent.click(within(group).getByRole("button", { name: "Reconnect end" }));
    expect(state().reconnecting).toEqual({ connectorId: "wire", end: "to" });
    expect(slot()).toHaveTextContent("Tap the new end object");
    // A drag pans, waiting on.
    press(board(), "touch", 600, 500);
    move("touch", 640, 500);
    act(() => frames.run());
    lift("touch", 640, 500);
    expect(state().reconnecting).not.toBeNull();
    useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 } });
    tap(objectEl("c"), "touch", 150, 400);
    expect(find("wire")).toMatchObject({ fromId: "a", toId: "c", toAnchor: "auto", version: 2 });
    expect(state().reconnecting).toBeNull();
    expect(state().selection).toEqual(["wire"]);
    expect(canUndo()).toBe(true);
  });

  it("Reconnect start moves the other end; the end it can't take leaves it waiting", () => {
    renderBoard({ compact: true });
    openMore();
    fireEvent.click(within(sheet()).getByRole("button", { name: "Reconnect start" }));
    // The other end's object: a loop isn't made here.
    tap(objectEl("b"), "touch", 450, 150);
    expect(find("wire")).toMatchObject({ fromId: "a", toId: "b" });
    expect(state().reconnecting).toEqual({ connectorId: "wire", end: "from" });
    tap(objectEl("c"), "touch", 150, 400);
    expect(find("wire")).toMatchObject({ fromId: "c", toId: "b" });
  });

  it("a tap on bare board, Cancel, Esc or another tool ends the wait", () => {
    renderBoard({ compact: true });
    const start = () =>
      act(() => useCanvasStore.getState().setReconnecting({ connectorId: "wire", end: "to" }));
    start();
    tap(board(), "touch", 600, 500);
    expect(state().reconnecting).toBeNull();
    // Bare board's tap ended the wait, not the selection.
    expect(state().selection).toEqual(["wire"]);
    start();
    fireEvent.click(within(slot()!).getByRole("button", { name: "Cancel the reconnect" }));
    expect(state().reconnecting).toBeNull();
    start();
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(state().reconnecting).toBeNull();
    expect(state().selection).toEqual(["wire"]);
    start();
    act(() => useCanvasStore.getState().setTool("sticky"));
    expect(state().reconnecting).toBeNull();
    expect(find("wire")).toMatchObject({ fromId: "a", toId: "b", version: 1 });
  });

  it("ends when its connector is deleted: the status goes, and the next tap selects", () => {
    renderBoard({ compact: true });
    act(() => useCanvasStore.getState().setReconnecting({ connectorId: "wire", end: "to" }));
    expect(slot()).toHaveTextContent("Tap the new end object");
    act(() => useWorkspaceStore.setState({ whiteboardObjects: [a, b, c] }));
    expect(state().reconnecting).toBeNull();
    expect(slot()?.textContent ?? "").not.toContain("Tap the new end object");
    tap(objectEl("c"), "touch", 150, 400);
    expect(state().selection).toEqual(["c"]);
  });

  it("a finger held on the new object still picks it: no hold, no board menu", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      renderBoard();
      act(() => useCanvasStore.getState().setReconnecting({ connectorId: "wire", end: "to" }));
      press(objectEl("c"), "touch", 150, 400);
      act(() => vi.advanceTimersByTime(600));
      lift("touch", 150, 400);
      expect(find("wire")).toMatchObject({ fromId: "a", toId: "c" });
      expect(state().reconnecting).toBeNull();
      expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is on the property bar for a mouse: a click on the object then is the new end", () => {
    const { canUndo } = renderBoard();
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    const end = within(bar).getByRole("button", { name: "Reconnect end" });
    expect(end).toHaveClass("pointer-coarse:w-11", "pointer-coarse:h-11");
    expect(end).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(end);
    expect(state().reconnecting).toEqual({ connectorId: "wire", end: "to" });
    expect(end).toHaveAttribute("aria-pressed", "true");
    press(objectEl("c"), "mouse", 150, 400);
    lift("mouse", 150, 400);
    expect(find("wire")).toMatchObject({ fromId: "a", toId: "c", toAnchor: "auto" });
    expect(state().reconnecting).toBeNull();
    expect(state().selection).toEqual(["wire"]);
    expect(canUndo()).toBe(true);
    // Start too, from the keyboard's click.
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "Object properties" })).getByRole("button", {
        name: "Reconnect start",
      })
    );
    expect(state().reconnecting).toEqual({ connectorId: "wire", end: "from" });
  });

  it("isn't on the property bar for a sticky, a locked connector or two objects", () => {
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, c, wire] });
    renderBoard();
    const reconnects = () =>
      within(screen.getByRole("toolbar", { name: "Object properties" })).queryByRole("group", {
        name: "Reconnect",
      });
    expect(reconnects()).not.toBeNull();
    act(() => useCanvasStore.getState().setSelection(["a"]));
    expect(reconnects()).toBeNull();
    act(() => useCanvasStore.getState().setSelection(["wire", "a"]));
    expect(reconnects()).toBeNull();
    act(() => {
      useWorkspaceStore.setState({ whiteboardObjects: [a, b, c, { ...wire, locked: true }] });
      useCanvasStore.getState().setSelection(["wire"]);
    });
    expect(reconnects()).toBeNull();
  });

  it("is in the long-press menu on wider screens, for one connector", () => {
    renderBoard();
    act(() => dispatchCanvasLongPress(board(), 300, 150));
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(within(menu).getByRole("menuitem", { name: "Reconnect end" })).toHaveClass(
      "pointer-coarse:min-h-11"
    );
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Reconnect start" }));
    expect(state().reconnecting).toEqual({ connectorId: "wire", end: "from" });
    tap(objectEl("c"), "pen", 150, 400);
    expect(find("wire")).toMatchObject({ fromId: "c", toId: "b" });
  });

  it("not for a sticky, and the menu makes room for its two rows", () => {
    useCanvasStore.setState({ selection: ["a"] });
    renderBoard();
    act(() => dispatchCanvasLongPress(board(), 150, 150));
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(within(menu).queryByRole("menuitem", { name: /Reconnect/ })).toBeNull();
    // Room for the menu below a finger at 150 on a 700 px screen, not
    // with Reconnect's two rows as well.
    expect(objectMenuSide(150, 700)).toBe("top");
    expect(objectMenuSide(150, 700, CONNECTOR_MENU_HEIGHT)).toBe("right");
  });

  it("is in the More sheet only for a connector, and off while it's locked", () => {
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, c, { ...wire, locked: true }] });
    renderBoard({ compact: true });
    openMore();
    expect(within(sheet()).getByRole("button", { name: "Reconnect start" })).toBeDisabled();
    act(() => useCanvasStore.getState().setSelection(["a"]));
    expect(within(sheet()).queryByRole("region", { name: "Connector" })).toBeNull();
  });
});
