import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T106: one arrow key can carry a Value vs Effort dot over a pane
 * line into another quadrant. The move was announced but nothing on
 * screen said so and there was no Undo. Now a drag or keys that change the
 * quadrant show "Moved “X” to <quadrant>" in a toast with Undo; a move
 * within a quadrant and a "Place in…" pick stay quiet.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { ValueEffortMatrixClient } from "@/app/(tools)/value-effort-matrix/value-effort-matrix-client";
import { quadrantAt } from "@/app/(tools)/value-effort-matrix/model";
import { dismissUndoToasts } from "@/lib/utils/undoable";

const FW = "value-effort" as const;
const STAMP = "2026-10-20T09:00:00.000Z";
const stored = (id: string) =>
  (useWorkspaceStore.getState().prioritizations ?? []).find((r) => r.id === id);
const row = (id: string, title: string, fields: Record<string, number>): PrioritizationItem => ({
  id,
  framework: FW,
  title,
  fields,
  status: "scored",
  updatedAt: STAMP,
});

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ValueEffortMatrixClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const dotOf = (title: string) =>
  within(screen.getByRole("group", { name: "Value × Effort matrix" })).getByRole("button", {
    name: new RegExp(`^${title}:`),
  });
const lastUndo = () => {
  const call = toastSpy.mock.calls[toastSpy.mock.calls.length - 1];
  return (call[1] as { action: { onClick: () => void } }).action.onClick;
};

beforeEach(() => {
  dismissUndoToasts();
  toastSpy.mockReset();
  useWorkspaceStore.setState({ backlogItems: [], prioritizations: [] });
});

describe("Value vs Effort: a move into another quadrant (T106)", () => {
  it("quadrantAt reads the method's panes", () => {
    expect(quadrantAt({ value: 8, effort: 5 })).toBe("quick_wins");
    expect(quadrantAt({ value: 8, effort: 6 })).toBe("big_bets");
    expect(quadrantAt({ value: null, effort: 6 })).toBeNull();
  });

  it("says where an arrow key took the dot, with Undo that puts it back", () => {
    useWorkspaceStore.setState({
      prioritizations: [row("a", "Search filters", { businessValue: 8, effort: 6 })],
    });
    renderPage();
    const dot = dotOf("Search filters");
    act(() => dot.focus());
    // Effort 6 → 5 crosses from Big Bets into Quick Wins.
    fireEvent.keyDown(dot, { key: "ArrowLeft" });
    fireEvent.keyDown(dot, { key: "Enter" });
    expect(stored("a")?.fields).toEqual({ businessValue: 8, effort: 5 });
    expect(toastSpy).toHaveBeenCalledWith(
      "Moved “Search filters” to Quick Wins",
      expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) })
    );
    act(() => lastUndo()());
    expect(stored("a")?.fields).toEqual({ businessValue: 8, effort: 6 });
    expect(stored("a")?.updatedAt).toBe(STAMP);
  });

  it("stays quiet for a move within the quadrant", () => {
    useWorkspaceStore.setState({
      prioritizations: [row("a", "Search filters", { businessValue: 8, effort: 4 })],
    });
    renderPage();
    const dot = dotOf("Search filters");
    act(() => dot.focus());
    fireEvent.keyDown(dot, { key: "ArrowLeft" });
    fireEvent.keyDown(dot, { key: "Enter" });
    expect(stored("a")?.fields).toEqual({ businessValue: 8, effort: 3 });
    expect(toastSpy).not.toHaveBeenCalled();
  });
});
