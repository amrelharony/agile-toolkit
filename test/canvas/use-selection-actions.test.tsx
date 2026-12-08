/**
 * useSelectionActions: what can be done with the selection, with the
 * labels and icons every surface shows. The long-press object menu reads
 * its items from it; each item runs the board's own shortcut handler.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { BringToFront, Copy, CopyPlus, Lock, LockOpen, SendToBack, Trash2 } from "lucide-react";
import type { CanvasObjectActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import {
  OBJECT_MENU_ACTIONS,
  useSelectionActions,
} from "@/app/(tools)/canvas/hooks/use-selection-actions";

afterEach(cleanup);

function boardActions(): CanvasObjectActions {
  return {
    deleteSelected: vi.fn(),
    duplicate: vi.fn(),
    copy: vi.fn(),
    bringToFront: vi.fn(),
    sendToBack: vi.fn(),
    toggleLock: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
  };
}

describe("useSelectionActions", () => {
  it("the object menu's items, in order, with Delete last", () => {
    expect(OBJECT_MENU_ACTIONS).toEqual([
      "duplicate",
      "copy",
      "bringToFront",
      "sendToBack",
      "toggleLock",
      "delete",
    ]);
  });

  it("labels and icons match the object menu's", () => {
    const { result } = renderHook(() => useSelectionActions(boardActions(), { allLocked: false }));
    const view = OBJECT_MENU_ACTIONS.map((id) => {
      const a = result.current[id];
      return [a.id, a.label, a.icon, a.destructive];
    });
    expect(view).toEqual([
      ["duplicate", "Duplicate", CopyPlus, false],
      ["copy", "Copy", Copy, false],
      ["bringToFront", "Bring to front", BringToFront, false],
      ["sendToBack", "Send to back", SendToBack, false],
      ["toggleLock", "Lock", Lock, false],
      ["delete", "Delete", Trash2, true],
    ]);
  });

  it("the lock action reads Unlock when everything selected is locked", () => {
    const { result, rerender } = renderHook(
      ({ allLocked }: { allLocked: boolean }) => useSelectionActions(boardActions(), { allLocked }),
      { initialProps: { allLocked: true } }
    );
    expect(result.current.toggleLock.label).toBe("Unlock");
    expect(result.current.toggleLock.icon).toBe(LockOpen);
    rerender({ allLocked: false });
    expect(result.current.toggleLock.label).toBe("Lock");
    expect(result.current.toggleLock.icon).toBe(Lock);
  });

  it("each action runs the board's own handler, the one its key runs", () => {
    const actions = boardActions();
    const { result } = renderHook(() => useSelectionActions(actions, { allLocked: false }));
    const handlerFor: Record<string, keyof CanvasObjectActions> = {
      duplicate: "duplicate",
      copy: "copy",
      bringToFront: "bringToFront",
      sendToBack: "sendToBack",
      toggleLock: "toggleLock",
      delete: "deleteSelected",
    };
    for (const id of OBJECT_MENU_ACTIONS) {
      result.current[id].run();
      const handler = actions[handlerFor[id]];
      expect(handler).toHaveBeenCalledTimes(1);
    }
    expect(actions.undo).not.toHaveBeenCalled();
    expect(actions.redo).not.toHaveBeenCalled();
  });

  it("keeps the same items across renders while its inputs hold", () => {
    const actions = boardActions();
    const { result, rerender } = renderHook(() =>
      useSelectionActions(actions, { allLocked: false })
    );
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
