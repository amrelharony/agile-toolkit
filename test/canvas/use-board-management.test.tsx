/**
 * useBoardManagement: switch, create, rename and delete boards, each
 * logged to history the same way. The board toolbar's picker uses it
 * today; the phone's Boards sheet and Board menu will too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: h.log }),
}));

import { useBoardManagement } from "@/app/(tools)/canvas/hooks/use-board-management";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Whiteboard } from "@/lib/stores/workspace-types";

const now = "2026-12-08T00:00:00.000Z";
const board = (id: string, name: string): Whiteboard => ({
  id,
  name,
  createdAt: now,
  updatedAt: now,
});

let saved: Whiteboard[] | undefined;

beforeEach(() => {
  saved = useWorkspaceStore.getState().whiteboards;
  useWorkspaceStore.setState({
    whiteboards: [board("wb_a", "Retro"), board("wb_b", "Planning")],
  });
  useCanvasStore.getState().setActiveBoard("wb_a");
  h.log.mockClear();
});

afterEach(() => {
  cleanup();
  useWorkspaceStore.setState({ whiteboards: saved });
  useCanvasStore.getState().setActiveBoard(null);
});

const names = () => (useWorkspaceStore.getState().whiteboards ?? []).map((b) => b.name);

describe("useBoardManagement", () => {
  it("lists the boards and the open one, and switches between them", () => {
    const { result } = renderHook(() => useBoardManagement());
    expect(result.current.boards.map((b) => b.id)).toEqual(["wb_a", "wb_b"]);
    expect(result.current.board?.name).toBe("Retro");
    act(() => result.current.switchBoard("wb_b"));
    expect(useCanvasStore.getState().activeBoardId).toBe("wb_b");
    expect(result.current.board?.name).toBe("Planning");
  });

  it("creates the next numbered board, opens it, and logs it", () => {
    const { result } = renderHook(() => useBoardManagement());
    act(() => result.current.createBoard());
    expect(names()).toEqual(["Retro", "Planning", "Board 3"]);
    const created = useWorkspaceStore.getState().whiteboards!.find((b) => b.name === "Board 3")!;
    expect(useCanvasStore.getState().activeBoardId).toBe(created.id);
    expect(h.log).toHaveBeenCalledWith(CANVAS_ACTIONS.BOARD_CREATED, {
      boardId: created.id,
      totalBoards: 3,
    });
  });

  it("never gives a new board a name one has, after some are deleted", () => {
    useWorkspaceStore.setState({
      whiteboards: [board("wb_a", "Board 1"), board("wb_c", "Board 3")],
    });
    const { result } = renderHook(() => useBoardManagement());
    act(() => result.current.createBoard());
    act(() => result.current.createBoard());
    expect(names()).toEqual(["Board 1", "Board 3", "Board 4", "Board 5"]);
  });

  it("leaves a name from another tab alone when the field closes unchanged, or on another board", () => {
    const { result } = renderHook(() => useBoardManagement());
    const opened = result.current.board!;
    act(() => useWorkspaceStore.getState().upsertWhiteboard(board("wb_a", "From the other tab")));
    act(() => result.current.renameBoard("Retro", opened));
    expect(result.current.board?.name).toBe("From the other tab");
    act(() => result.current.renameBoard("Typed here", opened));
    expect(result.current.board?.name).toBe("Typed here");
    act(() => result.current.switchBoard("wb_b"));
    act(() => result.current.renameBoard("For the first one", opened));
    expect(names()).toEqual(["Typed here", "Planning"]);
  });

  it("renames the open board, trimmed; a blank name becomes Untitled board; the same name is a no-op", () => {
    const { result } = renderHook(() => useBoardManagement());
    act(() => result.current.renameBoard("  Sprint 12 retro  "));
    expect(result.current.board?.name).toBe("Sprint 12 retro");
    expect(h.log).toHaveBeenCalledTimes(1);
    expect(h.log).toHaveBeenLastCalledWith(CANVAS_ACTIONS.BOARD_RENAMED, { boardId: "wb_a" });

    act(() => result.current.renameBoard("   "));
    expect(result.current.board?.name).toBe("Untitled board");
    expect(h.log).toHaveBeenCalledTimes(2);

    act(() => result.current.renameBoard("Untitled board"));
    expect(h.log).toHaveBeenCalledTimes(2);
  });

  it("deletes the open board and opens the next one still there, or none", () => {
    const { result } = renderHook(() => useBoardManagement());
    act(() => result.current.deleteBoard());
    expect(names()).toEqual(["Planning"]);
    expect(useCanvasStore.getState().activeBoardId).toBe("wb_b");
    expect(h.log).toHaveBeenLastCalledWith(CANVAS_ACTIONS.BOARD_DELETED, { boardId: "wb_a" });

    act(() => result.current.deleteBoard());
    expect(names()).toEqual([]);
    expect(useCanvasStore.getState().activeBoardId).toBeNull();
  });
});
