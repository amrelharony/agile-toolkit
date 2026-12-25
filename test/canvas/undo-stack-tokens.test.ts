/**
 * Undo tokens (PR 3 of the mobile-first Canvas plan): every step pushed
 * on the canvas's undo stack has an id, handed back as a token, so the
 * code that recorded it can ask whether it is still the newest step (an
 * "Undo" toast) or take it back off unused (a drag cancelled by a pinch),
 * and a store says whether there is anything to undo or redo, for buttons
 * outside the board.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  pushBoardSnapshot,
  useCanvasUndoStack,
  useUndoAvailability,
  type CanvasUndoEffect,
  type UndoOutcome,
} from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { noteRemoteChange } from "@/lib/whiteboard/remote-changes";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { stickyFixture } from "./object-fixtures";

const BOARD = "board-tokens";
const OTHER = "board-tokens-other";

const sticky = (x: number, version: number) =>
  stickyFixture({ id: "s1", boardId: BOARD, x, version }) as WhiteboardObject;

/** Moves s1 the way an edit would: a new version. */
function edit(x: number, version: number) {
  act(() => useWorkspaceStore.getState().upsertWhiteboardObjects([sticky(x, version)]));
}

const x = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === "s1")?.x;

beforeEach(() => {
  useWorkspaceStore.setState({ whiteboardObjects: [sticky(0, 1)] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("undo tokens", () => {
  it("each pushed step gets a new, larger token; existing callers still record as before", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    let first: number | null = null;
    let second: number | null = null;
    act(() => {
      first = result.current.pushSnapshot();
    });
    edit(100, 2);
    act(() => {
      second = result.current.pushSnapshot();
    });
    expect(first).toEqual(expect.any(Number));
    expect(second).toBeGreaterThan(first!);
    edit(200, 3);
    // Two steps back, as without tokens.
    act(() => result.current.undo());
    expect(x()).toBe(100);
    act(() => result.current.undo());
    expect(x()).toBe(0);
  });

  it("no token without an open board", () => {
    const { result } = renderHook(() => useCanvasUndoStack(null));
    let token: number | null = 0;
    act(() => {
      token = result.current.pushSnapshot();
    });
    expect(token).toBeNull();
  });

  it("no step for an edit that began on a board since left", () => {
    const { result, rerender } = renderHook(({ board }) => useCanvasUndoStack(board), {
      initialProps: { board: BOARD },
    });
    // Held as an edit still reading its files holds them.
    const { pushSnapshot, pushUndoEffect } = result.current;
    const effect = { undo: vi.fn(), redo: vi.fn() };
    rerender({ board: OTHER });
    act(() => {
      expect(pushSnapshot()).toBeNull();
      expect(pushUndoEffect(effect)).toBeNull();
    });
    expect(result.current.canUndo()).toBe(false);
    act(() => expect(result.current.undo()).toBeNull());
    expect(effect.undo).not.toHaveBeenCalled();
    // This board's own edits still have theirs.
    act(() => expect(result.current.pushSnapshot()).toEqual(expect.any(Number)));
  });

  it("nothing changed since the newest step: the edit takes it over, with a new token", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    let pressed: number | null = null;
    let deleted: number | null = null;
    // A press on an object records a step and moves nothing; then Delete
    // finds the board as that step holds it, so the step stands for it.
    act(() => {
      pressed = result.current.pushSnapshot();
      deleted = result.current.pushSnapshot();
    });
    expect(deleted).toBeGreaterThan(pressed!);
    edit(100, 2);
    // Delete's "Undo" toast can check its step; the press's token is spent.
    expect(result.current.isTopSnapshot(deleted)).toBe(true);
    expect(result.current.isTopSnapshot(pressed)).toBe(false);
    expect(result.current.discardSnapshot(pressed)).toBe(false);
    // Still one step, and it takes the edit back.
    act(() => result.current.undo());
    expect(x()).toBe(0);
    expect(result.current.canUndo()).toBe(false);
  });

  it("after a teammate's change, the next edit records a step of its own, holding it", () => {
    // Canvas round 2, PR 11: undo keeps what a teammate changed after a
    // step was recorded. The newest step no longer holds the board as it
    // is, so it isn't taken over: the edit gets a new step, whose copy has
    // the teammate's change in it, and its undo leaves that be.
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => {
      result.current.pushSnapshot();
    });
    // Sam's change lands (the canvas room notes it), and Me's edit then
    // records a new step: the board isn't as the old one holds it.
    const sams = { ...sticky(0, 2), content: "Sam" } as WhiteboardObject;
    act(() => {
      useWorkspaceStore.getState().upsertWhiteboardObjects([sams]);
      noteRemoteChange({
        boardId: BOARD,
        changes: [{ id: "s1", before: sticky(0, 1), after: sams, by: "sam" }],
      });
    });
    let token: number | null = null;
    act(() => {
      token = result.current.pushSnapshot();
    });
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObjects([{ ...sams, x: 100, version: 3 } as WhiteboardObject])
    );
    expect(result.current.isTopSnapshot(token)).toBe(true);
    let outcome: UndoOutcome | null = null;
    act(() => {
      outcome = result.current.undo();
    });
    // Back to Sam's version: the move goes, their words stay, nothing kept.
    expect(x()).toBe(0);
    expect(outcome).toEqual({
      label: "moved a sticky",
      restored: ["s1"],
      kept: [],
      changed: true,
    });
  });

  it("a step taken over that way can be discarded by its new holder, restoring nothing", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    let drag: number | null = null;
    act(() => {
      result.current.pushSnapshot();
      drag = result.current.pushSnapshot();
    });
    let discarded = false;
    act(() => {
      discarded = result.current.discardSnapshot(drag);
    });
    expect(discarded).toBe(true);
    expect(result.current.canUndo()).toBe(false);
    expect(x()).toBe(0);
  });

  it("isTopSnapshot: only the newest step, which keeps its token through undo and redo", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    let deleted: number | null = null;
    act(() => {
      deleted = result.current.pushSnapshot();
    });
    edit(100, 2);
    expect(result.current.isTopSnapshot(deleted)).toBe(true);
    expect(result.current.isTopSnapshot(null)).toBe(false);
    act(() => result.current.undo());
    expect(result.current.isTopSnapshot(deleted)).toBe(false);
    act(() => result.current.redo());
    expect(result.current.isTopSnapshot(deleted)).toBe(true);
    // A newer edit: a stale "Undo" toast must leave it alone.
    act(() => {
      result.current.pushSnapshot();
    });
    expect(result.current.isTopSnapshot(deleted)).toBe(false);
  });

  it("discardSnapshot takes back only its own, newest step, and restores nothing", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    let older: number | null = null;
    let newer: number | null = null;
    act(() => {
      older = result.current.pushSnapshot();
    });
    edit(100, 2);
    act(() => {
      newer = result.current.pushSnapshot();
    });
    edit(200, 3);
    const replace = vi.spyOn(useWorkspaceStore.getState(), "replaceBoardWhiteboardObjects");
    const upsert = vi.spyOn(useWorkspaceStore.getState(), "upsertWhiteboardObjects");
    // Not the newest: stays.
    expect(result.current.discardSnapshot(older)).toBe(false);
    expect(result.current.discardSnapshot(undefined)).toBe(false);
    expect(result.current.isTopSnapshot(newer)).toBe(true);
    let discarded = false;
    act(() => {
      discarded = result.current.discardSnapshot(newer);
    });
    expect(discarded).toBe(true);
    // The board is left as it is: never restored from the snapshot.
    expect(replace).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    expect(x()).toBe(200);
    // Once is all: the token is spent.
    expect(result.current.discardSnapshot(newer)).toBe(false);
    // The older step is the newest again, and Cmd+Z still reaches it.
    expect(result.current.isTopSnapshot(older)).toBe(true);
    act(() => result.current.undo());
    expect(x()).toBe(0);
  });

  it("a discarded step gives back the redo steps its push cleared", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => {
      result.current.pushSnapshot();
    });
    edit(100, 2);
    act(() => result.current.undo());
    expect(x()).toBe(0);
    expect(result.current.canRedo()).toBe(true);
    // A drag records its step on the first move: redo is gone...
    let drag: number | null = null;
    act(() => {
      drag = result.current.pushSnapshot();
    });
    expect(result.current.canRedo()).toBe(false);
    // ...a pinch cancels it (the caller put the objects back), and redo
    // is there again.
    act(() => {
      result.current.discardSnapshot(drag);
    });
    expect(result.current.canRedo()).toBe(true);
    act(() => result.current.redo());
    expect(x()).toBe(100);
  });

  it("a step lets go of the redo steps its push cleared once a newer step is recorded", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => {
      result.current.pushSnapshot();
    });
    edit(100, 2);
    act(() => result.current.undo());
    expect(result.current.canRedo()).toBe(true);
    let first: number | null = null;
    let second: number | null = null;
    act(() => {
      first = result.current.pushSnapshot();
    });
    edit(200, 4);
    act(() => {
      second = result.current.pushSnapshot();
    });
    // Each push clears redo, and only the newest step could give it
    // back: the redo slices aren't kept for the life of the stack.
    act(() => {
      result.current.discardSnapshot(second);
      result.current.discardSnapshot(first);
    });
    expect(result.current.isTopSnapshot(first)).toBe(false);
    expect(result.current.canRedo()).toBe(false);
  });

  it("on a full stack, a discarded step puts back the oldest step its push dropped", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    // 50 edits: the stack is full.
    for (let i = 1; i <= 50; i++) {
      act(() => {
        result.current.pushSnapshot();
      });
      edit(i, i + 1);
    }
    // A drag records a 51st step, which pushes the oldest out; a pinch
    // cancels it, putting back what it moved.
    let drag: number | null = null;
    act(() => {
      drag = result.current.pushSnapshot();
    });
    edit(999, 52);
    edit(50, 53);
    act(() => {
      result.current.discardSnapshot(drag);
    });
    // All 50 steps are there, the oldest included.
    for (let i = 0; i < 50; i++) act(() => result.current.undo());
    expect(x()).toBe(0);
    expect(result.current.canUndo()).toBe(false);
  });

  it("discarding a step with a change elsewhere doesn't run its undo", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    const effect: CanvasUndoEffect = { undo: vi.fn(), redo: vi.fn() };
    let token: number | null = null;
    act(() => {
      token = result.current.pushUndoEffect(effect);
    });
    expect(token).toEqual(expect.any(Number));
    act(() => {
      result.current.discardSnapshot(token);
    });
    expect(effect.undo).not.toHaveBeenCalled();
    expect(result.current.canUndo()).toBe(false);
  });

  it("pushBoardSnapshot hands back the open board's token", () => {
    const { result, unmount } = renderHook(() => useCanvasUndoStack(BOARD));
    let token: number | null = null;
    act(() => {
      token = pushBoardSnapshot(BOARD);
    });
    expect(result.current.isTopSnapshot(token)).toBe(true);
    unmount();
    expect(pushBoardSnapshot(BOARD)).toBeNull();
  });

  it("a token from one board never names a step on the next", () => {
    const { result, rerender } = renderHook(({ id }) => useCanvasUndoStack(id), {
      initialProps: { id: BOARD },
    });
    let token: number | null = null;
    act(() => {
      token = result.current.pushSnapshot();
    });
    rerender({ id: OTHER });
    expect(result.current.isTopSnapshot(token)).toBe(false);
    expect(result.current.discardSnapshot(token)).toBe(false);
    act(() => {
      result.current.pushSnapshot();
    });
    expect(result.current.isTopSnapshot(token)).toBe(false);
  });
});

describe("useUndoAvailability", () => {
  it("follows push, undo, redo and discard", () => {
    const stack = renderHook(() => useCanvasUndoStack(BOARD));
    const avail = renderHook(() => useUndoAvailability(BOARD));
    expect(avail.result.current).toEqual({ canUndo: false, canRedo: false });
    let token: number | null = null;
    act(() => {
      token = stack.result.current.pushSnapshot();
    });
    expect(avail.result.current).toEqual({ canUndo: true, canRedo: false });
    edit(100, 2);
    act(() => stack.result.current.undo());
    expect(avail.result.current).toEqual({ canUndo: false, canRedo: true });
    act(() => stack.result.current.redo());
    expect(avail.result.current).toEqual({ canUndo: true, canRedo: false });
    act(() => {
      stack.result.current.discardSnapshot(token);
    });
    expect(avail.result.current).toEqual({ canUndo: false, canRedo: false });
  });

  it("only re-renders when the answer changes", () => {
    const stack = renderHook(() => useCanvasUndoStack(BOARD));
    const avail = renderHook(() => useUndoAvailability(BOARD));
    act(() => {
      stack.result.current.pushSnapshot();
    });
    const first = avail.result.current;
    edit(100, 2);
    act(() => {
      stack.result.current.pushSnapshot();
    });
    expect(avail.result.current).toBe(first);
  });

  it("goes back to nothing on a board switch and when the board closes; other boards read nothing", () => {
    const stack = renderHook(({ id }) => useCanvasUndoStack(id), {
      initialProps: { id: BOARD },
    });
    const here = renderHook(() => useUndoAvailability(BOARD));
    const there = renderHook(() => useUndoAvailability(OTHER));
    const none = renderHook(() => useUndoAvailability(null));
    act(() => {
      stack.result.current.pushSnapshot();
    });
    expect(here.result.current.canUndo).toBe(true);
    expect(there.result.current.canUndo).toBe(false);
    expect(none.result.current.canUndo).toBe(false);

    stack.rerender({ id: OTHER });
    expect(here.result.current.canUndo).toBe(false);
    act(() => {
      stack.result.current.pushSnapshot();
    });
    expect(there.result.current.canUndo).toBe(true);

    stack.unmount();
    expect(there.result.current).toEqual({ canUndo: false, canRedo: false });
  });

  it("an older canvas closing leaves the newer one's answer", () => {
    const older = renderHook(() => useCanvasUndoStack(BOARD));
    const newer = renderHook(() => useCanvasUndoStack(BOARD));
    const avail = renderHook(() => useUndoAvailability(BOARD));
    act(() => {
      newer.result.current.pushSnapshot();
    });
    // The older canvas's own steps don't speak for the board.
    act(() => {
      older.result.current.pushSnapshot();
      older.result.current.undo();
    });
    expect(avail.result.current).toEqual({ canUndo: true, canRedo: false });
    older.unmount();
    expect(avail.result.current.canUndo).toBe(true);
    newer.unmount();
    expect(avail.result.current.canUndo).toBe(false);
  });
});
