/**
 * The Eraser (Canvas round 2, PR 12). A drag fades every pen and
 * highlighter stroke it crosses (within the stroke's hit width,
 * lib/thin-stroke-hit's thinHitWidth) and its lift takes them away, in one
 * undo step, through the board's own removal, so in a live room the
 * deletes stick on every client, old ones too. It never takes a sticky, a
 * shape, a frame, a line or a locked stroke, and its presses never select
 * or open what they land on. A pinch's second finger and Esc drop the
 * drag, erasing nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import {
  freehandFixture,
  frameFixture,
  lineFixture,
  shapeFixture,
  stickyFixture,
  tableFixture,
} from "./object-fixtures";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/realtime/use-room")>();
  type UseRoom = typeof actual.useRoom;
  // The live-room test's fake wire; the board tests get the real hook,
  // solo (no realtime in tests).
  const useRoom = ((...args: Parameters<UseRoom>) =>
    (wire.room as ReturnType<UseRoom> | null) ?? actual.useRoom(...args)) as UseRoom;
  return { ...actual, useRoom };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useEraser } from "@/app/(tools)/canvas/hooks/use-eraser";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useCanvasUndoStack } from "@/app/(tools)/canvas/use-undo-stack";
import {
  crossesStroke,
  isErasable,
  segmentGap,
  strokesCrossed,
} from "@/app/(tools)/canvas/lib/eraser";
import { THIN_HIT_PX } from "@/app/(tools)/canvas/lib/thin-stroke-hit";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardFreehand, WhiteboardObject } from "@/lib/stores/workspace-types";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { FakeChannel, Peer, fakeRoom } from "./room-harness";

const BOARD = "board-eraser";

/** A pen stroke through `points` (flat x,y pairs), its box worked out. */
function stroke(
  id: string,
  points: number[],
  extra: Partial<WhiteboardFreehand> = {}
): WhiteboardFreehand {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return freehandFixture({
    id,
    boardId: BOARD,
    points,
    x,
    y,
    w: Math.max(...xs) - x,
    h: Math.max(...ys) - y,
    strokeWidth: 3,
    ...extra,
  });
}

describe("what the Eraser's drag crosses", () => {
  const across = stroke("a", [100, 100, 300, 100]);

  it("takes pen and highlighter strokes, never a sticky, a shape, a frame, a line or a locked stroke", () => {
    const highlight = stroke("h", [100, 200, 300, 200], { strokeWidth: 20, opacity: 0.35 });
    const objects: WhiteboardObject[] = [
      across,
      highlight,
      stickyFixture({ id: "s", boardId: BOARD, x: 150, y: 50, w: 100, h: 200 }),
      shapeFixture("rect", { id: "r", boardId: BOARD, x: 150, y: 50, w: 100, h: 200 }),
      frameFixture({ id: "f", boardId: BOARD, x: 0, y: 0, w: 500, h: 500 }),
      lineFixture("line", { id: "l", boardId: BOARD, x: 100, y: 150, w: 200, h: 0 }),
      stroke("locked", [100, 160, 300, 160], { locked: true }),
    ];
    expect(objects.filter(isErasable).map((o) => o.id)).toEqual(["a", "h"]);
    // A drag straight down through them all.
    expect(strokesCrossed(objects, { x: 200, y: 20 }, { x: 200, y: 260 }, 1)).toEqual(["a", "h"]);
    // Crossed already in this drag: not again.
    expect(
      strokesCrossed(objects, { x: 200, y: 20 }, { x: 200, y: 260 }, 1, new Set(["a"]))
    ).toEqual(["h"]);
  });

  it("reaches as far as the stroke's hit width: THIN_HIT_PX on screen for a thin one", () => {
    const reach = THIN_HIT_PX / 2;
    // A tap just inside half the hit width of a 3 px stroke, and just outside.
    expect(
      crossesStroke(across, { x: 200, y: 100 + reach - 1 }, { x: 200, y: 100 + reach - 1 }, 1)
    ).toBe(true);
    expect(
      crossesStroke(across, { x: 200, y: 100 + reach + 1 }, { x: 200, y: 100 + reach + 1 }, 1)
    ).toBe(false);
    // Zoomed in 2x, the same 12 px on screen is 6 on the board.
    expect(crossesStroke(across, { x: 200, y: 108 }, { x: 200, y: 108 }, 2)).toBe(false);
    expect(crossesStroke(across, { x: 200, y: 105 }, { x: 200, y: 105 }, 2)).toBe(true);
    // A wide highlighter reaches as far as its own ink.
    const wide = stroke("w", [100, 100, 300, 100], { strokeWidth: 40 });
    expect(crossesStroke(wide, { x: 200, y: 119 }, { x: 200, y: 119 }, 1)).toBe(true);
  });

  it("catches a stroke a fast flick jumps over between two samples", () => {
    expect(crossesStroke(across, { x: 200, y: 0 }, { x: 200, y: 400 }, 1)).toBe(true);
    expect(segmentGap({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toBe(0);
    expect(segmentGap({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 })).toBe(5);
  });
});

// ─── On the board ──────────────────────────────────────────────────────

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const onBoard = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
const ids = () => onBoard().map((o) => o.id);

const pen = stroke("pen", [100, 100, 300, 100]);
const highlight = stroke("hl", [100, 200, 300, 200], { strokeWidth: 20, opacity: 0.35 });
const note = stickyFixture({ id: "note", boardId: BOARD, x: 400, y: 50, w: 120, h: 120, z: 3 });
const far = stroke("far", [100, 500, 300, 500]);

let restoreLayout: () => void;

function setBoard(objects: WhiteboardObject[] = [pen, highlight, note, far]) {
  useWorkspaceStore.setState({ whiteboardObjects: objects, whiteboardActivityLog: [] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "eraser",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    drawing: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
  });
}

/** A drag with `pointerType` from `from` through `through`, its lift at the last. */
function drag(
  pointerType: string,
  from: [number, number],
  through: [number, number][],
  on: Element = board(),
  lift = true
) {
  fireEvent(on, pointerAt("pointerdown", pointerType, from[0], from[1]));
  for (const [x, y] of through) fireEvent(board(), pointerAt("pointermove", pointerType, x, y));
  if (!lift) return;
  const [x, y] = through[through.length - 1] ?? from;
  fireEvent(board(), pointerAt("pointerup", pointerType, x, y));
}

describe("the Eraser on the board", () => {
  beforeEach(() => {
    wire.room = null;
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
    setBoard();
  });

  afterEach(() => {
    cleanup();
    restoreLayout();
    useCanvasStore.setState({ tool: "select" });
  });

  it("fades what a mouse's drag crosses, and takes it away on the lift in one undo step", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    // Down through the pen stroke and the highlight, then across the note.
    drag(
      "mouse",
      [200, 60],
      [
        [200, 150],
        [200, 250],
        [460, 110],
      ],
      board(),
      false
    );
    expect(objectEl("pen")).toHaveAttribute("data-erasing", "true");
    expect(objectEl("hl")).toHaveAttribute("data-erasing", "true");
    expect(objectEl("far")).not.toHaveAttribute("data-erasing");
    // Nothing goes until the lift.
    expect(ids()).toEqual(["pen", "hl", "note", "far"]);
    fireEvent(board(), pointerAt("pointerup", "mouse", 460, 110));
    expect(ids()).toEqual(["note", "far"]);
    // The note it crossed is untouched, and nothing was selected or opened.
    expect(useCanvasStore.getState()).toMatchObject({
      selection: [],
      editingObjectId: null,
      tool: "eraser",
    });
    // One step brings both back.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(ids().sort()).toEqual(["far", "hl", "note", "pen"]);
  });

  it("never selects or opens a sticky it presses on, a mouse's double-click included", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    for (let i = 0; i < 2; i++) {
      fireEvent(objectEl("note"), pointerAt("pointerdown", "mouse", 460, 110));
      fireEvent(board(), pointerAt("pointerup", "mouse", 460, 110));
    }
    // The browser sends a captured pointer's double-click to the board.
    fireEvent.doubleClick(board(), { clientX: 460, clientY: 110 });
    // And one that reaches the note itself opens nothing either.
    fireEvent.doubleClick(objectEl("note"), { clientX: 460, clientY: 110 });
    expect(useCanvasStore.getState()).toMatchObject({ selection: [], editingObjectId: null });
    expect(ids()).toContain("note");
  });

  it("erases from a press on a table's cell or column edge, never resizing, selecting or opening it", () => {
    const table = tableFixture({ id: "tbl", boardId: BOARD, x: 600, y: 300, w: 300, h: 120, z: 2 });
    const over = stroke("over", [620, 380, 880, 380], { z: 4 });
    setBoard([table, over]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    const cell = objectEl("tbl").querySelector("td") as HTMLElement;
    // A mouse's press on a cell, then down through the mark over the row.
    drag("mouse", [650, 360], [[650, 400]], cell);
    expect(ids()).toEqual(["tbl"]);
    // A press on a column's edge, where a mouse's drag would resize it.
    const edge = objectEl("tbl").querySelector('th [aria-hidden="true"]') as HTMLElement;
    expect(edge).not.toBeNull();
    fireEvent(edge, pointerAt("pointerdown", "mouse", 750, 310));
    fireEvent(edge, pointerAt("pointermove", "mouse", 820, 310));
    fireEvent(board(), pointerAt("pointerup", "mouse", 820, 310));
    // And a double-click that reaches a cell itself opens nothing.
    fireEvent.doubleClick(cell, { clientX: 650, clientY: 360 });
    expect(onBoard()).toEqual([table]);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(useCanvasStore.getState()).toMatchObject({
      selection: [],
      editingObjectId: null,
      tool: "eraser",
    });
  });

  it("erases with a finger too, staying on; a second finger landing erases nothing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    drag("touch", [200, 60], [[200, 150]]);
    expect(ids()).toEqual(["hl", "note", "far"]);
    expect(useCanvasStore.getState().tool).toBe("eraser");
    // A finger across the highlight, then a second finger: a pinch.
    drag("touch", [150, 160], [[150, 230]], board(), false);
    expect(objectEl("hl")).toHaveAttribute("data-erasing", "true");
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 400, 400, { pointerId: 2, isPrimary: false })
    );
    expect(objectEl("hl")).not.toHaveAttribute("data-erasing");
    fireEvent(board(), pointerAt("pointerup", "touch", 150, 230));
    fireEvent(
      board(),
      pointerAt("pointerup", "touch", 400, 400, { pointerId: 2, isPrimary: false })
    );
    expect(ids()).toEqual(["hl", "note", "far"]);
  });

  it("drops a drag on Esc, and Esc again puts the Eraser away", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    drag("mouse", [200, 60], [[200, 150]], board(), false);
    expect(objectEl("pen")).toHaveAttribute("data-erasing", "true");
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(objectEl("pen")).not.toHaveAttribute("data-erasing");
    expect(useCanvasStore.getState().tool).toBe("eraser");
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 150));
    expect(ids()).toContain("pen");
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(useCanvasStore.getState().tool).toBe("select");
  });

  it("drops a drag on Esc before it has crossed anything, the Eraser staying on", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    // Pressed and moving over bare board: nothing crossed yet.
    drag("mouse", [200, 20], [[200, 40]], board(), false);
    fireEvent.keyDown(board(), { key: "Escape" });
    expect(useCanvasStore.getState().tool).toBe("eraser");
    // Still held, on across the pen stroke and the highlight: nothing fades or goes.
    fireEvent(board(), pointerAt("pointermove", "mouse", 200, 150));
    fireEvent(board(), pointerAt("pointermove", "mouse", 200, 250));
    expect(objectEl("pen")).not.toHaveAttribute("data-erasing");
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 250));
    expect(ids()).toEqual(["pen", "hl", "note", "far"]);
  });

  it("ends a drag when another tool is picked mid-way, erasing nothing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    drag("mouse", [200, 60], [[200, 150]], board(), false);
    expect(objectEl("pen")).toHaveAttribute("data-erasing", "true");
    fireEvent.keyDown(board(), { key: "v" });
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(objectEl("pen")).not.toHaveAttribute("data-erasing");
    fireEvent(board(), pointerAt("pointermove", "mouse", 200, 250));
    fireEvent(board(), pointerAt("pointerup", "mouse", 200, 250));
    expect(ids()).toEqual(["pen", "hl", "note", "far"]);
  });

  it("is armed by E", () => {
    setBoard();
    useCanvasStore.setState({ tool: "select" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => board().focus());
    fireEvent.keyDown(board(), { key: "e" });
    expect(useCanvasStore.getState().tool).toBe("eraser");
  });
});

// ─── A stylus's eraser end ─────────────────────────────────────────────

describe("a stylus's eraser end, with the Pen or the Highlighter armed (PR 17)", () => {
  // Pointer Events: the eraser end presses as button 5, held as buttons 32.
  const ERASER_END = { button: 5, buttons: 32 };

  beforeEach(() => {
    wire.room = null;
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
    setBoard();
  });

  afterEach(() => {
    cleanup();
    restoreLayout();
    useCanvasStore.setState({ tool: "select" });
  });

  it.each(["freehand", "highlighter"] as const)(
    "with %s armed, erases the strokes it crosses as the Eraser does, in one undo step, and the tip draws again",
    (tool) => {
      useCanvasStore.setState({ tool });
      render(<WhiteboardCanvas boardId={BOARD} />);
      // Down through the pen stroke and the highlight, then across the note.
      fireEvent(board(), pointerAt("pointerdown", "pen", 200, 60, ERASER_END));
      fireEvent(board(), pointerAt("pointermove", "pen", 200, 150, { buttons: 32 }));
      fireEvent(board(), pointerAt("pointermove", "pen", 200, 250, { buttons: 32 }));
      fireEvent(board(), pointerAt("pointermove", "pen", 460, 110, { buttons: 32 }));
      expect(objectEl("pen")).toHaveAttribute("data-erasing", "true");
      expect(objectEl("hl")).toHaveAttribute("data-erasing", "true");
      // Nothing drawn under it.
      expect(useCanvasStore.getState().drawing).toBeNull();
      fireEvent(board(), pointerAt("pointerup", "pen", 460, 110, { button: 5, buttons: 0 }));
      expect(ids()).toEqual(["note", "far"]);
      // The armed tool stays, and nothing was selected or opened.
      expect(useCanvasStore.getState()).toMatchObject({
        tool,
        selection: [],
        editingObjectId: null,
        drawing: null,
      });
      // One step brings both back.
      fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
      expect(ids().sort()).toEqual(["far", "hl", "note", "pen"]);
      // The tip draws as ever.
      fireEvent(board(), pointerAt("pointerdown", "pen", 600, 400, { button: 0, buttons: 1 }));
      expect(useCanvasStore.getState().drawing).toMatchObject({ type: "freehand" });
      expect(objectEl("pen")).not.toHaveAttribute("data-erasing");
    }
  );

  it("erases with the Eraser armed too, as its tip does", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 200, 60, ERASER_END));
    fireEvent(board(), pointerAt("pointermove", "pen", 200, 150, { buttons: 32 }));
    fireEvent(board(), pointerAt("pointerup", "pen", 200, 150, { button: 5, buttons: 0 }));
    expect(ids()).toEqual(["hl", "note", "far"]);
    expect(useCanvasStore.getState().tool).toBe("eraser");
  });

  it("with another tool armed, it is that tool's press as before (a shape's place)", () => {
    useCanvasStore.setState({ tool: "rect" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent(board(), pointerAt("pointerdown", "pen", 200, 100, ERASER_END));
    expect(useCanvasStore.getState().drawing).toMatchObject({ type: "rect" });
    expect(objectEl("pen")).not.toHaveAttribute("data-erasing");
    act(() => useCanvasStore.setState({ drawing: null }));
    expect(ids()).toContain("pen");
  });
});

// ─── In a live room ────────────────────────────────────────────────────

describe("the Eraser in a live room, with an old client", () => {
  afterEach(() => {
    cleanup();
    wire.room = null;
    vi.unstubAllGlobals();
  });

  const settle = async (channel: FakeChannel) => {
    // Out: the room's 100 ms gap between patches. In: its flush.
    await act(() => new Promise((r) => setTimeout(r, 130)));
    channel.deliver();
    await act(async () => {});
  };

  it("erases a teammate's strokes for everyone, and its undo brings them back", async () => {
    // The room's inbound merge in a microtask, not a frame.
    vi.stubGlobal("requestAnimationFrame", undefined);
    const samsLine = stroke("s1", [100, 100, 300, 100], { createdBy: "sam", updatedBy: "sam" });
    const samsMark = stroke("s2", [100, 200, 300, 200], {
      createdBy: "sam",
      updatedBy: "sam",
      strokeWidth: 20,
      opacity: 0.35,
    });
    const mine = stickyFixture({ id: "n", boardId: BOARD, createdBy: "me", updatedBy: "me" });
    const start: WhiteboardObject[] = [samsLine, samsMark, mine];
    const channel = new FakeChannel();
    wire.room = fakeRoom(channel, "me");
    act(() =>
      useWorkspaceStore.setState({
        whiteboardObjects: structuredClone(start),
        whiteboards: [
          { id: BOARD, name: "Retro", createdAt: "2026-12-01", updatedAt: "2026-12-01" },
        ],
      })
    );
    useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 } });
    const sam = new Peer("sam", channel, "new", start);
    const old = new Peer("old", channel, "old", start);
    const hook = renderHook(() => {
      useCanvasRoom({ roomId: BOARD, boardId: BOARD });
      const undo = useCanvasUndoStack(BOARD);
      const eraser = useEraser({
        boardId: BOARD,
        getObjects: () =>
          (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD),
        removeMany: (ids) => useWorkspaceStore.getState().removeWhiteboardObjects(ids),
        pushSnapshot: () => undo.pushSnapshot(),
        log: () => {},
        logActivity: () => {},
      });
      return { undo, eraser };
    });
    await settle(channel);
    const { gesture } = hook.result.current.eraser;
    act(() => {
      gesture.press({ pointerId: 1, pointerType: "mouse" }, { x: 200, y: 50 });
      gesture.move({ x: 200, y: 150 });
      gesture.move({ x: 200, y: 250 });
      gesture.lift({ x: 200, y: 250 });
    });
    await settle(channel);
    for (const p of [sam, old]) p.heartbeat();
    await settle(channel);
    const here = () =>
      (useWorkspaceStore.getState().whiteboardObjects ?? []).map((o) => o.id).sort();
    for (const view of [here(), sam.objects.map((o) => o.id), old.objects.map((o) => o.id)]) {
      expect(view).toEqual(["n"]);
    }
    // One undo step, which puts both back everywhere.
    act(() => void hook.result.current.undo.undo());
    await settle(channel);
    for (const view of [here(), sam.objects.map((o) => o.id).sort()]) {
      expect(view).toEqual(["n", "s1", "s2"]);
    }
    expect(sam.find("s2")).toMatchObject({ opacity: 0.35 });
  });
});
