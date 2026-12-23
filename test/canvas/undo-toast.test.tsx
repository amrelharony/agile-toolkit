/**
 * Undo toasts (PR 9 of the mobile-first Canvas plan): after Delete and
 * Cut on every screen size, and after a finger's move of several objects,
 * a toast offers Undo. Its Undo takes the edit back only while it is still
 * the board's newest step: after a newer edit (or a Cmd+Z of its own) it
 * does nothing, rather than take back something else.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { cardFixture, kanbanFixture, shapeFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

const toastApi = vi.hoisted(() => {
  let n = 0;
  const toast = Object.assign(
    vi.fn(() => `toast-${++n}`),
    { info: vi.fn(), error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }
  );
  return { toast };
});
vi.mock("@/lib/utils/toast", () => toastApi);
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { useUndoToast } from "@/app/(tools)/canvas/hooks/use-undo-toast";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useCanvasUndoStack } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
const r1 = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 400, y: 100, w: 100, h: 100 });

const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;

/** Moves `id` to `x` as an edit does: a new version. */
function moveTo(id: string, x: number) {
  const o = find(id)!;
  useWorkspaceStore.getState().upsertWhiteboardObject({ ...o, x, version: o.version + 1 });
}

/** The undo toasts offered so far: their label, and their Undo. */
type ToastCall = [string, { kind?: string; action: { label: string; onClick: () => void } }?];
function undoToasts() {
  return (toastApi.toast.mock.calls as unknown as ToastCall[])
    .map(([label, opts], i) => ({
      label,
      opts,
      id: toastApi.toast.mock.results[i]?.value as string,
    }))
    .filter(({ opts }) => opts?.kind === "undo")
    .map(({ label, opts, id }) => ({ label, id, action: opts!.action }));
}
const lastUndo = () => undoToasts().at(-1)!;

beforeEach(() => {
  toastApi.toast.mockClear();
  toastApi.toast.dismiss.mockClear();
  useWorkspaceStore.setState({ whiteboardObjects: [s1, r1], whiteboardActivityLog: [] });
  useCanvasStore.setState({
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
  });
});

afterEach(() => {
  cleanup();
});

describe("useUndoToast", () => {
  function useBoardUndo(boardId: string) {
    const stack = useCanvasUndoStack(boardId);
    const offer = useUndoToast({ boardId, isTopSnapshot: stack.isTopSnapshot, undo: stack.undo });
    return { ...stack, offer };
  }

  it("takes the offer away as a newer step is recorded: its button could do nothing", () => {
    const { result } = renderHook(() => useBoardUndo(BOARD));
    act(() => {
      const token = result.current.pushSnapshot();
      moveTo("s1", 500);
      result.current.offer("Moved 2 objects", token);
    });
    const { id } = lastUndo();
    expect(toastApi.toast.dismiss).not.toHaveBeenCalled();
    act(() => {
      result.current.pushSnapshot();
      moveTo("r1", 700);
    });
    expect(toastApi.toast.dismiss).toHaveBeenCalledWith(id);
  });

  it("offers Undo in an undo toast, which takes the edit back", () => {
    const { result } = renderHook(() => useBoardUndo(BOARD));
    act(() => {
      const token = result.current.pushSnapshot();
      moveTo("s1", 300);
      result.current.offer("Moved 1 object", token);
    });
    const t = lastUndo();
    expect(t.label).toBe("Moved 1 object");
    expect(t.action.label).toBe("Undo");
    expect(toastApi.toast).toHaveBeenCalledWith(
      "Moved 1 object",
      expect.objectContaining({ kind: "undo", closeButton: true, duration: 8000 })
    );
    act(() => t.action.onClick());
    expect(find("s1")).toMatchObject({ x: 100 });
  });

  it("a stale token after a newer edit does nothing", () => {
    const { result } = renderHook(() => useBoardUndo(BOARD));
    act(() => {
      const first = result.current.pushSnapshot();
      moveTo("s1", 200);
      result.current.offer("Moved 1 object", first);
    });
    const stale = lastUndo();
    // A newer edit: Cmd+Z would take back this one now, not the first.
    act(() => {
      result.current.pushSnapshot();
      moveTo("r1", 600);
    });
    act(() => stale.action.onClick());
    expect(find("s1")).toMatchObject({ x: 200 });
    expect(find("r1")).toMatchObject({ x: 600 });
    // The stack is as it was: two steps to undo.
    act(() => result.current.undo());
    expect(find("r1")).toMatchObject({ x: 400 });
    act(() => result.current.undo());
    expect(find("s1")).toMatchObject({ x: 100 });
  });

  it("does nothing once the edit was undone another way, so it never takes back an older one", () => {
    const { result } = renderHook(() => useBoardUndo(BOARD));
    act(() => {
      result.current.pushSnapshot();
      moveTo("r1", 500);
    });
    act(() => {
      const token = result.current.pushSnapshot();
      moveTo("s1", 300);
      result.current.offer("Moved 1 object", token);
    });
    const t = lastUndo();
    act(() => result.current.undo());
    expect(find("s1")).toMatchObject({ x: 100 });
    act(() => t.action.onClick());
    // The older edit stays.
    expect(find("r1")).toMatchObject({ x: 500 });
  });

  it("offers none for a step already under a newer one, whose Undo could never work", () => {
    const { result } = renderHook(() => useBoardUndo(BOARD));
    const story = { undo: vi.fn(), redo: vi.fn() };
    act(() => {
      // A finger's drag of a sticky and a live card, dropped in another
      // column: the drop records the story's move after the drag's step.
      const token = result.current.pushSnapshot();
      moveTo("s1", 300);
      result.current.pushUndoEffect(story);
      result.current.offer("Moved 2 objects", token);
    });
    expect(undoToasts()).toHaveLength(0);
  });

  it("offers nothing without a step, and closes its toasts as the board changes", () => {
    const { result, rerender } = renderHook(({ id }) => useBoardUndo(id), {
      initialProps: { id: BOARD },
    });
    act(() => result.current.offer("Deleted 1 object", null));
    expect(undoToasts()).toHaveLength(0);
    act(() => {
      const token = result.current.pushSnapshot();
      moveTo("s1", 300);
      result.current.offer("Deleted 1 object", token);
    });
    const t = lastUndo();
    rerender({ id: "board-2" });
    expect(toastApi.toast.dismiss).toHaveBeenCalledWith(t.id);
  });
});

describe("the board's undo toasts", () => {
  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
  });
  afterEach(() => restoreLayout());

  function renderBoard() {
    const edit = renderHook(() => useOpenCanvasActions());
    render(<WhiteboardCanvas boardId={BOARD} />);
    return () => edit.result.current!;
  }

  it("offers Undo after Delete, which puts the objects back", () => {
    const edit = renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1", "r1"]));
    act(() => edit().deleteSelected());
    expect(find("s1")).toBeUndefined();
    const t = lastUndo();
    expect(t.label).toBe("Deleted 2 objects");
    act(() => t.action.onClick());
    expect(find("s1")).toBeDefined();
    expect(find("r1")).toBeDefined();
  });

  it("offers Undo after Cut", () => {
    const edit = renderBoard();
    act(() => useCanvasStore.getState().setSelection(["r1"]));
    act(() => edit().cut());
    expect(find("r1")).toBeUndefined();
    expect(lastUndo().label).toBe("Cut 1 object");
    act(() => lastUndo().action.onClick());
    expect(find("r1")).toBeDefined();
  });

  it("counts what was chosen: a live board that goes with its cards is one object", () => {
    const sprintBoard = kanbanFixture({
      id: "k1",
      boardId: BOARD,
      x: 0,
      y: 400,
      w: 600,
      h: 300,
      sourceRef: { tool: "sprint", entityId: "sprint-7" },
    });
    const cards = ["a", "b", "c"].map((part) =>
      cardFixture({ id: `k1__${part}`, boardId: BOARD, x: 20, y: 450, frameId: "k1" })
    );
    useWorkspaceStore.setState({ whiteboardObjects: [s1, r1, sprintBoard, ...cards] });
    const edit = renderBoard();
    act(() => useCanvasStore.getState().setSelection(["k1"]));
    act(() => edit().deleteSelected());
    // Its cards went with it.
    expect(find("k1__a")).toBeUndefined();
    expect(lastUndo().label).toBe("Deleted 1 object");
    act(() => lastUndo().action.onClick());
    expect(find("k1__a")).toBeDefined();
    act(() => useCanvasStore.getState().setSelection(["k1", "s1"]));
    act(() => edit().cut());
    expect(find("k1__b")).toBeUndefined();
    expect(lastUndo().label).toBe("Cut 2 objects");
  });

  it("does nothing after a newer edit on the board", () => {
    const edit = renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    act(() => edit().deleteSelected());
    const stale = lastUndo();
    act(() => useCanvasStore.getState().setSelection(["r1"]));
    act(() => edit().duplicate());
    const count = useWorkspaceStore.getState().whiteboardObjects!.length;
    act(() => stale.action.onClick());
    expect(find("s1")).toBeUndefined();
    expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(count);
  });

  const objectEl = (id: string) =>
    document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
  const board = () => screen.getByRole("application");
  function dragFrom(id: string, pointerType: string, from: [number, number], to: [number, number]) {
    fireEvent(objectEl(id), pointerAt("pointerdown", pointerType, from[0], from[1]));
    fireEvent(board(), pointerAt("pointermove", pointerType, from[0] + 10, from[1]));
    fireEvent(board(), pointerAt("pointermove", pointerType, to[0], to[1]));
    fireEvent(board(), pointerAt("pointerup", pointerType, to[0], to[1]));
  }

  it("offers Undo after a finger moves several objects", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1", "r1"]));
    dragFrom("s1", "touch", [150, 150], [250, 200]);
    expect(find("s1")).toMatchObject({ x: 200, y: 150 });
    const t = lastUndo();
    expect(t.label).toBe("Moved 2 objects");
    act(() => t.action.onClick());
    expect(find("s1")).toMatchObject({ x: 100, y: 100 });
    expect(find("r1")).toMatchObject({ x: 400, y: 100 });
  });

  it("offers none for one object, nor for a mouse's move", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    dragFrom("s1", "touch", [150, 150], [250, 200]);
    expect(find("s1")).toMatchObject({ x: 200 });
    act(() => useCanvasStore.getState().setSelection(["s1", "r1"]));
    dragFrom("s1", "mouse", [250, 200], [300, 200]);
    expect(find("s1")).toMatchObject({ x: 250 });
    expect(undoToasts()).toHaveLength(0);
  });
});
