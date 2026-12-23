import { useMemo, useRef } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Camera } from "@/lib/geometry/bbox";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasPointerMachine } from "@/app/(tools)/canvas/hooks/use-canvas-pointer-machine";
import { createGestureStep } from "@/app/(tools)/canvas/lib/gesture-step";
import { useCanvasStore, type CanvasTool } from "@/app/(tools)/canvas/use-canvas-store";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

// For the whole board, below.
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

/**
 * Two-finger pan (mobile audit #22). The pinch pans and zooms the board,
 * but each finger also reached the pointer machine as a one-finger
 * gesture: a two-finger pan with the select tool cleared the selection
 * and marquee-selected what lay between the fingers, and with the hand
 * tool it panned by the jumps between fingers over the pinch's camera.
 * Now a second finger cancels the first one's gesture and the machine
 * leaves touches to the pinch until a fresh first finger lands.
 */

// jsdom has no pointer capture.
const captureMethods = ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const;
beforeAll(() => {
  for (const name of captureMethods) {
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      value: name === "hasPointerCapture" ? () => false : () => {},
    });
  }
});
afterAll(() => {
  for (const name of captureMethods) Reflect.deleteProperty(Element.prototype, name);
});

// A sticky between the two fingers: a stray marquee would select it.
const between = stickyFixture({ id: "between", x: 90, y: 40, w: 20, h: 20 });

function MachineHarness(props: {
  tool: CanvasTool;
  throttledSetCamera?: (c: Camera) => void;
  multiTouch?: (ref: { readonly current: boolean | null }) => void;
  /** A press on the object stand-in, which keeps it from the board as an object does. */
  onObjectPress?: (e: React.PointerEvent) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const viewportRectRef = useRef<DOMRect | null>({ left: 0, top: 0 } as DOMRect);
  // Stable like the board's own refs: the machine's effects depend on them.
  const spaceHeldRef = useRef(false);
  const topZRef = useRef(10);
  const dragGuidesRef = useRef([]);
  const anyPenActiveRef = useRef(new Set<number>());
  const wetInkApiRef = useRef(null);
  const s = useCanvasStore();
  const ws = useWorkspaceStore();
  const objects = useMemo(() => ws.whiteboardObjects ?? [], [ws.whiteboardObjects]);
  const objectsById = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);
  const noop = () => {};
  const machine = useCanvasPointerMachine({
    boardId: "board-1",
    readOnly: false,
    canComment: false,
    camera: s.camera,
    tool: props.tool,
    snapToGridEnabled: false,
    snapToObjectsEnabled: false,
    pendingConnectorFromId: null,
    drag: s.drag,
    resize: s.resize,
    rotation: s.rotation,
    marquee: s.marquee,
    drawing: s.drawing,
    setMarquee: s.setMarquee,
    setDrawing: s.setDrawing,
    setDrag: s.setDrag,
    setResize: s.setResize,
    setRotation: s.setRotation,
    setPendingConnectorFromId: s.setPendingConnectorFromId,
    setDragGuides: s.setDragGuides,
    setEditingObjectId: s.setEditingObjectId,
    setTool: s.setTool,
    selection: s.selection,
    setSelection: s.setSelection,
    clearSelection: s.clearSelection,
    objects,
    objectsById,
    upsert: ws.upsertWhiteboardObject,
    upsertMany: ws.upsertWhiteboardObjects,
    upsertCommentThread: vi.fn(),
    viewportRef,
    viewportRectRef,
    spaceHeldRef,
    topZRef,
    dragGuidesRef,
    anyPenActiveRef,
    wetInkApiRef,
    throttledSetCamera: props.throttledSetCamera ?? noop,
    setCamera: s.setCamera,
    clientToWorld: (x, y) => ({ x, y }),
    publish: noop,
    setPreviewCursor: noop,
    setActiveCommentThreadId: noop,
    addObjectAt: noop,
    pushSnapshot: noop,
    log: vi.fn(),
    logActivity: noop,
  });
  props.multiTouch?.(machine.multiTouchRef);
  return (
    <div
      ref={viewportRef}
      data-testid="viewport"
      onPointerDown={machine.onCanvasPointerDown}
      onPointerMove={machine.onCanvasPointerMove}
      onPointerUp={machine.onCanvasPointerUp}
      onPointerCancel={machine.onCanvasPointerUp}
    >
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        data-testid="object"
        onPointerDown={(e) => {
          e.stopPropagation();
          props.onObjectPress?.(e);
        }}
      />
    </div>
  );
}

type Finger = { pointerId: number; isPrimary: boolean };
const F1: Finger = { pointerId: 1, isPrimary: true };
const F2: Finger = { pointerId: 2, isPrimary: false };

const touch = (finger: Finger, clientX: number, clientY: number) => ({
  pointerType: "touch",
  button: 0,
  ...finger,
  clientX,
  clientY,
});

const viewport = () => screen.getByTestId("viewport");

beforeEach(() => {
  useWorkspaceStore.setState({ whiteboardObjects: [between] });
  useCanvasStore.setState({
    selection: ["kept"],
    marquee: null,
    drag: null,
    resize: null,
    rotation: null,
    drawing: null,
    camera: { x: 0, y: 0, zoom: 1 },
  });
});

describe("two fingers on the board belong to the pinch", () => {
  it("select tool: no marquee or pan between the fingers, and the selection stays", () => {
    const throttledSetCamera = vi.fn();
    render(<MachineHarness tool="select" throttledSetCamera={throttledSetCamera} />);
    // One finger on bare board is a touch press: no marquee, and the
    // selection waits for a tap to clear it.
    fireEvent.pointerDown(viewport(), touch(F1, 50, 50));
    expect(useCanvasStore.getState().marquee).toBeNull();
    expect(useCanvasStore.getState().selection).toEqual(["kept"]);

    // The second finger makes it a pinch.
    fireEvent.pointerDown(viewport(), touch(F2, 150, 50));

    // Both fingers drag across the sticky between them: nothing selects,
    // and the first finger doesn't pan over the pinch's camera.
    for (const x of [70, 90, 110]) {
      fireEvent.pointerMove(viewport(), touch(F1, x, 60));
      fireEvent.pointerMove(viewport(), touch(F2, x + 100, 60));
    }
    fireEvent.pointerUp(viewport(), touch(F1, 110, 60));
    fireEvent.pointerUp(viewport(), touch(F2, 210, 60));
    expect(throttledSetCamera).not.toHaveBeenCalled();
    expect(useCanvasStore.getState().marquee).toBeNull();
    expect(useCanvasStore.getState().selection).toEqual(["kept"]);
  });

  it("a pinch over a one-finger pan starts where the pan got to", () => {
    const flush = vi.fn();
    const throttledSetCamera = Object.assign(vi.fn(), { flush });
    render(<MachineHarness tool="select" throttledSetCamera={throttledSetCamera} />);
    fireEvent.pointerDown(viewport(), touch(F1, 50, 50));
    fireEvent.pointerMove(viewport(), touch(F1, 80, 50));
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: -30, y: 0, zoom: 1 });
    // The pan's last frame lands before the pinch reads the camera.
    fireEvent.pointerDown(viewport(), touch(F2, 150, 50));
    expect(flush).toHaveBeenCalled();
  });

  it("ends the first finger's gesture before the board's own listeners hear of the second", () => {
    // The cancel renders, and @use-gesture binds its listeners again on
    // every render: run beside them, the cancel cost it the second
    // finger's press, and a pinch begun on a selected note never zoomed.
    let multiTouch: { readonly current: boolean | null } = { current: null };
    render(<MachineHarness tool="select" multiTouch={(ref) => (multiTouch = ref)} />);
    const heard: (boolean | null)[] = [];
    viewport().addEventListener("pointerdown", () => heard.push(multiTouch.current));
    const onIt = viewport().firstElementChild!;
    fireEvent.pointerDown(onIt, touch(F1, 50, 50));
    fireEvent.pointerDown(onIt, touch(F2, 150, 50));
    expect(heard).toEqual([false, true]);
    const early: (boolean | null)[] = [];
    onIt.addEventListener("pointerdown", () => early.push(multiTouch.current));
    fireEvent.pointerDown(onIt, touch(F2, 150, 50));
    expect(early).toEqual([true]);
  });

  it("hand tool: the fingers don't pan over the pinch's camera", () => {
    const throttledSetCamera = vi.fn();
    render(<MachineHarness tool="hand" throttledSetCamera={throttledSetCamera} />);
    // One finger still pans.
    fireEvent.pointerDown(viewport(), touch(F1, 50, 50));
    fireEvent.pointerMove(viewport(), touch(F1, 60, 50));
    expect(throttledSetCamera).toHaveBeenCalledTimes(1);

    throttledSetCamera.mockClear();
    fireEvent.pointerDown(viewport(), touch(F2, 150, 50));
    fireEvent.pointerMove(viewport(), touch(F1, 80, 70));
    fireEvent.pointerMove(viewport(), touch(F2, 170, 70));
    fireEvent.pointerMove(viewport(), touch(F1, 100, 90));
    expect(throttledSetCamera).not.toHaveBeenCalled();
  });

  it("a fresh finger after the pinch is a one-finger gesture again; the mouse never waits", () => {
    let multiTouch: { readonly current: boolean | null } = { current: null };
    const throttledSetCamera = vi.fn();
    render(
      <MachineHarness
        tool="select"
        throttledSetCamera={throttledSetCamera}
        multiTouch={(ref) => (multiTouch = ref)}
      />
    );
    fireEvent.pointerDown(viewport(), touch(F1, 50, 50));
    fireEvent.pointerDown(viewport(), touch(F2, 150, 50));
    // Object presses read this to ignore the pinch's fingers too.
    expect(multiTouch.current).toBe(true);

    // One finger lifts; the other keeps moving: still the pinch's.
    fireEvent.pointerUp(viewport(), touch(F1, 50, 50));
    fireEvent.pointerMove(viewport(), touch(F2, 120, 80));
    expect(useCanvasStore.getState().marquee).toBeNull();
    fireEvent.pointerUp(viewport(), touch(F2, 120, 80));

    // A mouse isn't held up by the latch.
    fireEvent.pointerDown(viewport(), { pointerType: "mouse", pointerId: 9, button: 0 });
    expect(useCanvasStore.getState().marquee).not.toBeNull();
    fireEvent.pointerUp(viewport(), { pointerType: "mouse", pointerId: 9, button: 0 });
    expect(useCanvasStore.getState().marquee).toBeNull();

    // A new first finger pans the board again.
    const F3 = { pointerId: 3, isPrimary: true };
    fireEvent.pointerDown(viewport(), touch(F3, 40, 40));
    expect(multiTouch.current).toBe(false);
    fireEvent.pointerMove(viewport(), touch(F3, 60, 40));
    expect(throttledSetCamera).toHaveBeenLastCalledWith({ x: -20, y: 0, zoom: 1 });
  });

  it("recovers even if a lift was never seen", () => {
    const throttledSetCamera = vi.fn();
    render(<MachineHarness tool="select" throttledSetCamera={throttledSetCamera} />);
    fireEvent.pointerDown(viewport(), touch(F1, 50, 50));
    fireEvent.pointerDown(viewport(), touch(F2, 150, 50));
    // No pointerup reached us (say, the browser took the touch over).
    // The next touch is the primary one of a new sequence: it counts.
    const F4 = { pointerId: 4, isPrimary: true };
    fireEvent.pointerDown(viewport(), touch(F4, 40, 40));
    fireEvent.pointerMove(viewport(), touch(F4, 60, 40));
    expect(throttledSetCamera).toHaveBeenCalledWith({ x: -20, y: 0, zoom: 1 });
  });
});

describe("a second finger takes back what the first one dragged", () => {
  const found = () =>
    useWorkspaceStore.getState().whiteboardObjects?.find((o) => o.id === "between");

  /** Sets up the drag a press on `between` makes (use-object-interactions). */
  function dragOnPress(undo: { pushSnapshot: () => number; discardSnapshot: () => boolean }) {
    return (e: React.PointerEvent) =>
      useCanvasStore.getState().setDrag({
        startWorld: { x: e.clientX, y: e.clientY },
        initialRects: { between: { x: 90, y: 40, w: 20, h: 20 } },
        step: createGestureStep({
          press: e,
          ids: ["between"],
          ...undo,
          upsertMany: useWorkspaceStore.getState().upsertWhiteboardObjects,
        }),
      });
  }

  it("the dragged objects go back and the drag's undo step is discarded", () => {
    const undo = { pushSnapshot: vi.fn(() => 7), discardSnapshot: vi.fn(() => true) };
    render(<MachineHarness tool="select" onObjectPress={dragOnPress(undo)} />);
    fireEvent.pointerDown(screen.getByTestId("object"), touch(F1, 100, 50));
    fireEvent.pointerMove(viewport(), touch(F1, 130, 60));
    expect(found()).toMatchObject({ x: 120, y: 50 });
    expect(undo.pushSnapshot).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(viewport(), touch(F2, 200, 60));
    expect(found()).toMatchObject({ x: 90, y: 40 });
    expect(undo.discardSnapshot).toHaveBeenCalledWith(7);
    expect(useCanvasStore.getState().drag).toBeNull();
    // The fingers moving on, and lifting, write nothing more.
    const settled = found();
    fireEvent.pointerMove(viewport(), touch(F1, 160, 80));
    fireEvent.pointerUp(viewport(), touch(F1, 160, 80));
    fireEvent.pointerUp(viewport(), touch(F2, 200, 60));
    expect(found()).toBe(settled);
  });

  it("a finished drag stays where it was put when a later pinch lands", () => {
    const undo = { pushSnapshot: vi.fn(() => 7), discardSnapshot: vi.fn(() => true) };
    render(<MachineHarness tool="select" onObjectPress={dragOnPress(undo)} />);
    fireEvent.pointerDown(screen.getByTestId("object"), touch(F1, 100, 50));
    fireEvent.pointerMove(viewport(), touch(F1, 130, 60));
    fireEvent.pointerUp(viewport(), touch(F1, 130, 60));
    fireEvent.pointerDown(viewport(), touch({ pointerId: 3, isPrimary: true }, 300, 300));
    fireEvent.pointerDown(viewport(), touch({ pointerId: 4, isPrimary: false }, 400, 300));
    expect(found()).toMatchObject({ x: 120, y: 50 });
    expect(undo.discardSnapshot).not.toHaveBeenCalled();
  });
});

describe("a second finger on an object or a handle is the pinch's", () => {
  const BOARD = "board-1";
  const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160, z: 1 });
  const s2 = stickyFixture({ id: "s2", boardId: BOARD, x: 400, y: 100, w: 100, h: 100, z: 2 });
  const SECOND = { pointerId: 2, isPrimary: false };
  let restoreLayout: () => void;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useWorkspaceStore.setState({ whiteboardObjects: [s1, s2] });
    useCanvasStore.setState({
      selection: ["s1"],
      tool: "select",
      editingObjectId: null,
      snapToGrid: false,
      snapToObjects: false,
    });
  });

  afterEach(() => {
    cleanup();
    restoreLayout();
  });

  const stickies = () => document.querySelectorAll('[data-canvas-object-kind="sticky"]');
  const stored = (id: string) =>
    useWorkspaceStore.getState().whiteboardObjects?.find((o) => o.id === id);
  /** The first finger rests on the selected sticky, inside the slop: nothing moves. */
  const firstFingerOnS1 = () =>
    fireEvent(stickies()[0], pointerAt("pointerdown", "touch", 150, 150));

  it.each([
    ["a resize handle", () => document.querySelector('[style*="cursor: ew-resize"]')!, "resize"],
    ["the rotate knob", () => screen.getByRole("slider", { name: "Rotate selection" }), "rotation"],
  ] as const)("%s doesn't start a gesture", (_label, target, gesture) => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    firstFingerOnS1();
    fireEvent(target(), pointerAt("pointerdown", "touch", 300, 180, SECOND));
    expect(useCanvasStore.getState()[gesture]).toBeNull();
    expect(useCanvasStore.getState().drag).toBeNull();
    fireEvent(screen.getByRole("application"), pointerAt("pointermove", "touch", 360, 220, SECOND));
    expect(stored("s1")).toEqual(s1);
  });

  it("another object isn't selected or dragged", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    firstFingerOnS1();
    fireEvent(stickies()[1], pointerAt("pointerdown", "touch", 450, 150, SECOND));
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    expect(useCanvasStore.getState().drag).toBeNull();
  });
});
