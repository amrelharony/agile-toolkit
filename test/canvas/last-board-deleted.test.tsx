import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * Deleting the only board makes a fresh one, whenever that board was made.
 * One made by the same visit was the page's only try at it, so deleting it
 * left "Pick or create a board to start." with every tool dead.
 */

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/app/(tools)/canvas/components/whiteboard-canvas", () => ({
  WhiteboardCanvas: () => <div data-testid="whiteboard" />,
}));

import { CanvasClient } from "@/app/(tools)/canvas/canvas-client";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const boards = () => useWorkspaceStore.getState().whiteboards ?? [];

afterEach(() => {
  cleanup();
  useWorkspaceStore.setState({ whiteboards: [] });
  useCanvasStore.getState().setActiveBoard(null);
});

it("makes a new board each time the last one is deleted", async () => {
  useWorkspaceStore.setState({ whiteboards: [] });
  render(<CanvasClient />);
  await screen.findByTestId("whiteboard");
  await waitFor(() => expect(boards()).toHaveLength(1));
  for (let i = 0; i < 2; i++) {
    const gone = boards()[0].id;
    act(() => {
      useWorkspaceStore.getState().removeWhiteboard(gone);
      useCanvasStore.getState().setActiveBoard(null);
    });
    await waitFor(() => expect(boards()).toHaveLength(1));
    expect(boards()[0].id).not.toBe(gone);
    expect(useCanvasStore.getState().activeBoardId).toBe(boards()[0].id);
  }
});
