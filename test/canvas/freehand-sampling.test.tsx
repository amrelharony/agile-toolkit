/**
 * The points a Pen stroke keeps (mobile-first Canvas PR 12,
 * lib/freehand-sampling). A finger's and a pen's moves carry their
 * coalesced samples, so a fast curve keeps its shape; a finger drops a
 * sample under 1.5 screen px from the last point kept (its contact's
 * wobble); a pen keeps every sample with its pressure; a mouse is as it
 * was, one point per move, 1 board px apart. A click or a tap leaves a dot.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  appendStrokeSamples,
  FINGER_MIN_STEP_PX,
  strokeSamples,
} from "@/app/(tools)/canvas/lib/freehand-sampling";
import { crossesStroke } from "@/app/(tools)/canvas/lib/eraser";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardFreehand } from "@/lib/stores/workspace-types";
import { exportSvg } from "@/lib/whiteboard/export";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { WIRE_CHARS } from "@/lib/whiteboard/picture-wire";
import { freehandFixture } from "./object-fixtures";

/** A move carrying `coalesced` as its coalesced samples, as a browser's does. */
function withCoalesced(ev: PointerEvent, coalesced: PointerEventInit[]): PointerEvent {
  const samples = coalesced.map(
    (init) => new PointerEvent("pointermove", { pointerType: ev.pointerType, ...init })
  );
  Object.defineProperty(ev, "getCoalescedEvents", { value: () => samples });
  return ev;
}

const at = (x: number, y: number, pressure = 0.5) => ({ x, y, pressure });

describe("strokeSamples", () => {
  it("reads a finger's and a pen's coalesced samples", () => {
    for (const pointerType of ["touch", "pen"]) {
      const ev = withCoalesced(pointerAt("pointermove", pointerType, 30, 30), [
        { clientX: 10, clientY: 10, pressure: 0.2 },
        { clientX: 20, clientY: 20, pressure: 0.4 },
        { clientX: 30, clientY: 30, pressure: 0.6 },
      ]);
      expect(strokeSamples(ev).map((s) => [s.clientX, s.clientY, s.pressure])).toEqual([
        [10, 10, expect.closeTo(0.2)],
        [20, 20, expect.closeTo(0.4)],
        [30, 30, expect.closeTo(0.6)],
      ]);
    }
  });

  it("falls back to the event itself where the browser has none", () => {
    // A browser without getCoalescedEvents at all.
    const plain = pointerAt("pointermove", "touch", 40, 50);
    Object.defineProperty(plain, "getCoalescedEvents", { value: undefined });
    expect(strokeSamples(plain)).toEqual([plain]);
    // An empty list (a synthetic event, jsdom's) is no samples: the event again.
    const empty = withCoalesced(pointerAt("pointermove", "pen", 40, 50), []);
    expect(strokeSamples(empty)).toEqual([empty]);
  });

  it("keeps a mouse to the event, as before", () => {
    const ev = withCoalesced(pointerAt("pointermove", "mouse", 30, 30), [
      { clientX: 10, clientY: 10 },
      { clientX: 30, clientY: 30 },
    ]);
    expect(strokeSamples(ev)).toEqual([ev]);
  });
});

describe("appendStrokeSamples", () => {
  const start = { points: [0, 0] };

  it("drops a finger's sample under 1.5 screen px from the last kept, at zoom 1", () => {
    expect(FINGER_MIN_STEP_PX).toBe(1.5);
    const next = appendStrokeSamples(
      start,
      [at(1, 0), at(1.4, 0), at(1.6, 0), at(2.5, 0), at(3.2, 0)],
      { pointerType: "touch", zoom: 1 }
    );
    // 1 and 1.4 are under 1.5 from 0; 1.6 is kept; 2.5 is 0.9 on; 3.2 is 1.6.
    expect(next?.points).toEqual([0, 0, 1.6, 0, 3.2, 0]);
    expect(next?.pressures).toBeUndefined();
  });

  it("at zoom 2 the same 1.5 screen px is 0.75 on the board", () => {
    const next = appendStrokeSamples(start, [at(0.5, 0), at(0.8, 0), at(1.2, 0), at(1.6, 0)], {
      pointerType: "touch",
      zoom: 2,
    });
    expect(next?.points).toEqual([0, 0, 0.8, 0, 1.6, 0]);
  });

  it("is null when a finger's samples are all wobble", () => {
    expect(
      appendStrokeSamples(start, [at(0.5, 0.5), at(1, 0)], { pointerType: "touch", zoom: 1 })
    ).toBeNull();
  });

  it("keeps every sample of a pen that moved, with its pressure", () => {
    const next = appendStrokeSamples(
      { points: [0, 0], pressures: [0.3] },
      [at(0.2, 0, 0.4), at(0.2, 0, 0.9), at(0.5, 0.1, 0.5), at(3, 3, 0.7)],
      { pointerType: "pen", zoom: 1 }
    );
    // The repeat at 0.2 didn't move: dropped.
    expect(next?.points).toEqual([0, 0, 0.2, 0, 0.5, 0.1, 3, 3]);
    expect(next?.pressures).toEqual([0.3, 0.4, 0.5, 0.7]);
    expect(next?.kept).toHaveLength(3);
  });

  it("keeps a hundredth of a board px, not a dozen digits", () => {
    const next = appendStrokeSamples(
      { points: [0, 0], pressures: [0.5] },
      [at(12.345678901234, 7.000000001, 0.507874), at(12.3461, 7.0004, 0.6)],
      { pointerType: "pen", zoom: 3 }
    );
    // The second is the same place, to the hundredth: it didn't move.
    expect(next?.points).toEqual([0, 0, 12.35, 7]);
    expect(next?.pressures).toEqual([0.5, 0.51]);
  });

  it("a stroke that goes on and on stays one a live room takes", () => {
    let stroke: { points: number[]; pressures?: number[] } = { points: [0, 0], pressures: [0.5] };
    for (let i = 1; i <= 12_000; i += 40) {
      const samples = Array.from({ length: 40 }, (_, k) =>
        at(1_000 * Math.sin((i + k) / 70), (i + k) * 1.123456789, 0.1 + ((i + k) % 80) / 99)
      );
      stroke = appendStrokeSamples(stroke, samples, { pointerType: "pen", zoom: 1 })!;
      expect(stroke.pressures).toHaveLength(stroke.points.length / 2);
    }
    const o = freehandFixture(stroke);
    expect(isValidObject(o)).toBe(true);
    expect(JSON.stringify(o).length).toBeLessThan(WIRE_CHARS);
    // From where it began to where the pen is.
    expect(o.points.slice(0, 2)).toEqual([0, 0]);
    expect(o.points[o.points.length - 1]).toBeCloseTo(12_000 * 1.123456789, 1);
  });

  it("keeps a mouse's 1 board px step, whatever the zoom", () => {
    const opts = { pointerType: "mouse", zoom: 4 };
    expect(appendStrokeSamples(start, [at(0.9, 0)], opts)).toBeNull();
    expect(appendStrokeSamples(start, [at(1, 0)], opts)?.points).toEqual([0, 0, 1, 0]);
  });
});

// ─── On the board ──────────────────────────────────────────────────────

const BOARD = "board-ink";
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    drawing: null,
    marquee: null,
    pendingConnectorFromId: null,
    reconnecting: null,
  });
});

afterEach(() => {
  cleanup();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const strokes = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
    (o): o is WhiteboardFreehand => o.boardId === BOARD && o.type === "freehand"
  );

function draw(pointerType: string, moves: PointerEvent[], end: [number, number]) {
  render(<WhiteboardCanvas boardId={BOARD} />);
  act(() => useCanvasStore.getState().setTool("freehand"));
  fireEvent(board(), pointerAt("pointerdown", pointerType, 100, 100, { pressure: 0.5 }));
  for (const m of moves) fireEvent(board(), m);
  fireEvent(board(), pointerAt("pointerup", pointerType, end[0], end[1]));
  return strokes();
}

describe("a stroke on the board", () => {
  it("a finger's keeps each coalesced sample that moved 1.5 px", () => {
    const move = withCoalesced(pointerAt("pointermove", "touch", 130, 100), [
      { clientX: 101, clientY: 100 },
      { clientX: 110, clientY: 100 },
      { clientX: 110.5, clientY: 100 },
      { clientX: 120, clientY: 100 },
      { clientX: 130, clientY: 100 },
    ]);
    const [ink] = draw("touch", [move], [130, 100]);
    expect(ink.points).toEqual([100, 100, 110, 100, 120, 100, 130, 100]);
    expect(ink.pressures).toBeUndefined();
  });

  it("a finger's at zoom 2 keeps samples 0.75 board px apart", () => {
    useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 2 } });
    // Board x = client x / 2: 50, 50.5 (dropped), 51, 52.
    const move = withCoalesced(pointerAt("pointermove", "touch", 104, 100), [
      { clientX: 101, clientY: 100 },
      { clientX: 102, clientY: 100 },
      { clientX: 104, clientY: 100 },
    ]);
    const [ink] = draw("touch", [move], [104, 100]);
    expect(ink.points).toEqual([50, 50, 51, 50, 52, 50]);
  });

  it("a finger's without coalesced samples reads the event, as before", () => {
    const moves = [110, 120, 130].map((x) => pointerAt("pointermove", "touch", x, 100));
    const [ink] = draw("touch", moves, [130, 100]);
    expect(ink.points).toEqual([100, 100, 110, 100, 120, 100, 130, 100]);
  });

  it("a pen's keeps every sample and its pressure", () => {
    const move = withCoalesced(pointerAt("pointermove", "pen", 103, 100, { pressure: 0.9 }), [
      { clientX: 100.5, clientY: 100, pressure: 0.6 },
      { clientX: 101, clientY: 100, pressure: 0.7 },
      { clientX: 103, clientY: 100, pressure: 0.9 },
    ]);
    const [ink] = draw("pen", [move], [103, 100]);
    expect(ink.points).toEqual([100, 100, 100.5, 100, 101, 100, 103, 100]);
    expect(ink.pressures?.map((p) => Math.round(p * 10) / 10)).toEqual([0.5, 0.6, 0.7, 0.9]);
  });

  it("a mouse's is as it was: the event alone, 1 board px apart", () => {
    const moves = [
      withCoalesced(pointerAt("pointermove", "mouse", 100.5, 100), [{ clientX: 140, clientY: 0 }]),
      pointerAt("pointermove", "mouse", 110, 100),
      pointerAt("pointermove", "mouse", 120, 100),
    ];
    const [ink] = draw("mouse", moves, [120, 100]);
    expect(ink.points).toEqual([100, 100, 110, 100, 120, 100]);
    expect(ink.pressures).toBeUndefined();
  });

  it("a second finger takes a finger's stroke back (PR 4's pinch)", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    fireEvent(board(), pointerAt("pointerdown", "touch", 100, 100));
    for (const x of [120, 140, 160]) fireEvent(board(), pointerAt("pointermove", "touch", x, 100));
    expect(useCanvasStore.getState().drawing).not.toBeNull();
    const second = { pointerId: 2, isPrimary: false };
    fireEvent(board(), pointerAt("pointerdown", "touch", 400, 300, second));
    expect(useCanvasStore.getState().drawing).toBeNull();
    fireEvent(board(), pointerAt("pointerup", "touch", 400, 300, second));
    fireEvent(board(), pointerAt("pointerup", "touch", 160, 100));
    expect(strokes()).toEqual([]);
  });
});

describe("a click or a tap with the Pen", () => {
  it.each(["mouse", "touch", "pen"])("leaves a dot as wide as the pen: %s", (pointerType) => {
    const [dot, ...rest] = draw(pointerType, [], [100, 100]);
    expect(rest).toEqual([]);
    // The point twice, in a box a live room takes as it is.
    expect(dot).toMatchObject({ points: [100, 100, 100, 100], x: 98.5, y: 98.5, w: 3, h: 3 });
    expect(dot).not.toHaveProperty("pressures");
    expect(isValidObject(dot)).toBe(true);
    const path = document.querySelector(`[data-canvas-object-id="${dot.id}"] path`)!;
    expect(path.getAttribute("d")).toBe("M1.5 1.5L1.5 1.5");
    expect(path.getAttribute("stroke-linecap")).toBe("round");
    // The Pen stays on for the next.
    expect(useCanvasStore.getState()).toMatchObject({ tool: "freehand", drawing: null });
    // One undo step, and the Eraser takes it.
    expect(crossesStroke(dot, { x: 100, y: 90 }, { x: 100, y: 110 }, 1)).toBe(true);
    expect(crossesStroke(dot, { x: 140, y: 90 }, { x: 140, y: 110 }, 1)).toBe(false);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(strokes()).toEqual([]);
  });

  it("is in the SVG export", () => {
    const [dot] = draw("mouse", [], [100, 100]);
    let href = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      href = this.href;
    });
    exportSvg({ id: BOARD, name: "Dots" } as never, [dot]);
    click.mockRestore();
    expect(decodeURIComponent(href)).toMatch(
      /<polyline points="([\d.]+,[\d.]+) \1" [^>]*stroke-width="3" stroke-linecap="round"/
    );
  });

  it("keeps a flick of one move, which was dropped too", () => {
    const [ink] = draw("mouse", [pointerAt("pointermove", "mouse", 108, 100)], [108, 100]);
    expect(ink.points).toEqual([100, 100, 108, 100]);
  });

  it("leaves none when a second finger taps with it, or the browser takes the pointer", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    const second = { pointerId: 2, isPrimary: false };
    fireEvent(board(), pointerAt("pointerdown", "touch", 100, 100));
    fireEvent(board(), pointerAt("pointerdown", "touch", 200, 100, second));
    fireEvent(board(), pointerAt("pointerup", "touch", 200, 100, second));
    fireEvent(board(), pointerAt("pointerup", "touch", 100, 100));
    expect(strokes()).toEqual([]);
    fireEvent(board(), pointerAt("pointerdown", "touch", 300, 300));
    fireEvent(board(), pointerAt("pointercancel", "touch", 300, 300));
    expect(strokes()).toEqual([]);
    expect(useCanvasStore.getState().drawing).toBeNull();
  });

  it("leaves none when the click only closed a menu, but keeps a stroke drawn from it", () => {
    // As Radix has an open one.
    const menu = document.createElement("div");
    menu.setAttribute("data-radix-popper-content-wrapper", "");
    menu.innerHTML = '<div role="menu" data-state="open"></div>';
    document.body.append(menu);
    expect(draw("mouse", [], [100, 100])).toEqual([]);
    const moves = [110, 120, 130].map((x) => pointerAt("pointermove", "mouse", x, 100));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100));
    for (const m of moves) fireEvent(board(), m);
    fireEvent(board(), pointerAt("pointerup", "mouse", 130, 100));
    expect(strokes()).toHaveLength(1);
    // Fading out, it is closed already: the next click is a dot.
    menu.firstElementChild!.setAttribute("data-state", "closed");
    fireEvent(board(), pointerAt("pointerdown", "mouse", 200, 100));
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 100));
    expect(strokes()).toHaveLength(2);
    menu.remove();
  });

  it("leaves none for the mouse's Back and Forward, which are the browser's", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("freehand"));
    for (const button of [3, 4]) {
      fireEvent(board(), pointerAt("pointerdown", "mouse", 100, 100, { button }));
      fireEvent(board(), pointerAt("pointerup", "mouse", 100, 100, { button }));
    }
    expect(strokes()).toEqual([]);
  });
});
