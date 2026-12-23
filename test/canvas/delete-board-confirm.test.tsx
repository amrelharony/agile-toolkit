import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { boardActions, openMenu, pickRow } from "./board-bars-harness";

/**
 * Deleting a board asks first, on every screen size (mobile-first PR 7).
 * The board toolbar's old trash armed on a first press and deleted on a
 * second within 3 s: a phone's double tap deleted a board outright. The
 * board menu's Delete opens an alert dialog now, and only its Delete
 * board button deletes.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));

import { BoardBar } from "@/app/(tools)/canvas/components/board-bar";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const A = "wb_delete_a";
const B = "wb_delete_b";

beforeEach(() => {
  const now = new Date().toISOString();
  const ws = useWorkspaceStore.getState();
  ws.upsertWhiteboard({ id: A, name: "Retro", createdAt: now, updatedAt: now });
  ws.upsertWhiteboard({ id: B, name: "Planning", createdAt: now, updatedAt: now });
  useCanvasStore.getState().setActiveBoard(A);
});
afterEach(() => {
  useWorkspaceStore.getState().removeWhiteboard(A);
  useWorkspaceStore.getState().removeWhiteboard(B);
  useCanvasStore.getState().setActiveBoard(null);
});

const boardIds = () => (useWorkspaceStore.getState().whiteboards ?? []).map((b) => b.id);

/** Opens the board's menu and picks Delete board…. */
async function askToDelete() {
  openMenu(/Board menu$/);
  await pickRow(/Delete board/);
  return screen.findByRole("alertdialog");
}

describe("Deleting a board", () => {
  it("never deletes on the menu pick alone, however fast the presses", async () => {
    render(<BoardBar mode="editor" actions={boardActions()} onExport={vi.fn()} />);
    const dialog = await askToDelete();
    expect(dialog).toHaveTextContent('Delete "Retro"?');
    expect(dialog).toHaveTextContent("can't be undone");
    expect(boardIds()).toContain(A);
  });

  it("keeps the board on Cancel", async () => {
    render(<BoardBar mode="editor" actions={boardActions()} onExport={vi.fn()} />);
    await askToDelete();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(boardIds()).toContain(A);
    expect(useCanvasStore.getState().activeBoardId).toBe(A);
  });

  it("deletes the open board on Delete board, and opens another", async () => {
    render(<BoardBar mode="editor" actions={boardActions()} onExport={vi.fn()} />);
    await askToDelete();
    fireEvent.click(screen.getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(boardIds()).not.toContain(A);
    expect(useCanvasStore.getState().activeBoardId).toBe(B);
  });
});
