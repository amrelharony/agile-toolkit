import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelCard, WhiteboardObject } from "@/lib/stores/workspace-types";
import { MODEL_CARD_ACTIONS } from "@/lib/history/event-actions";
import { dismissUndoToasts } from "@/lib/utils/undoable";

/**
 * Model Card Builder (audit V3, Model Card in "Remove with no confirm or
 * undo"): Remove deleted a card at once, with no confirm and no Undo. It now
 * offers Undo, which puts the card back exactly as it was, at its old place
 * in the list, and pins again the canvas cards the delete unpinned.
 *
 * Its Remove and Undo named the card by its model alone, so two cards under
 * one name (E14, T099: a model's revisions) shared both. They now add the
 * end of the card's id, as the card shows it.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: (action: string) => logs.push(action) }),
}));
vi.mock("@/lib/signals/signal-bus", () => ({ emitSignal: () => {} }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { ModelCardClient } from "@/app/(tools)/model-card/model-card-client";

const model = (id: string, modelName: string, over: Partial<ModelCard> = {}): ModelCard => ({
  id,
  modelName,
  updatedAt: "2026-12-01T10:00:00.000Z",
  ...over,
});
const A = model("a", "Atlas-A", { intendedUse: "Ticket routing", license: "Internal" });
const B = model("b", "Borealis", {
  intendedUse: "Summaries",
  trainingData: "Public support threads",
  evaluation: "ROUGE-L 0.41",
  limitations: "English only",
  license: "Apache-2.0",
  updatedAt: "2026-12-02T09:30:00.000Z",
});
const C = model("c", "Cirrus", { evaluation: "92% intent accuracy" });

const canvasCard = (id: string, entityId: string): WhiteboardObject =>
  ({
    id,
    boardId: "board",
    type: "card",
    x: 0,
    y: 0,
    w: 10,
    h: 10,
    z: 0,
    version: 1,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    title: "Card",
    sourceRef: { tool: "modelCard", entityId },
  }) as unknown as WhiteboardObject;

const ws = () => useWorkspaceStore.getState();
const pins = () => (ws().whiteboardObjects ?? []).map((o) => [o.id, o.sourceRef?.entityId ?? null]);

beforeEach(() => {
  // The mocked toasts never close: forget the last test's open Undo toasts.
  dismissUndoToasts();
  toastSpy.mockReset();
  logs.length = 0;
  useWorkspaceStore.setState({
    modelCards: [A, B, C],
    whiteboardObjects: [canvasCard("w1", "b"), canvasCard("w2", "c")],
  });
});

describe("Model Card Builder remove", () => {
  it("deletes a card with Undo, which puts it back exactly where it was", () => {
    render(<ModelCardClient />);
    fireEvent.click(screen.getByRole("button", { name: /^Remove model card Borealis/ }));
    expect(ws().modelCards).toEqual([A, C]);
    expect(screen.queryByText("Borealis")).toBeNull();
    // The store's remove unpins the canvas card that pointed at it.
    expect(pins()).toEqual([
      ["w1", null],
      ["w2", "c"],
    ]);
    expect(logs).toEqual([MODEL_CARD_ACTIONS.CARD_REMOVED]);

    // One Undo toast, naming the card.
    expect(toastSpy).toHaveBeenCalledTimes(1);
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Deleted “Borealis, ID b”");
    expect(opts).toMatchObject({ kind: "undo", action: { label: "Undo" } });

    act(() => opts.action.onClick());
    expect(ws().modelCards).toEqual([A, B, C]);
    expect(ws().modelCards?.[1]).toBe(B);
    expect(screen.getByText("Borealis")).toBeInTheDocument();
    expect(pins()).toEqual([
      ["w1", "b"],
      ["w2", "c"],
    ]);
  });

  it("keeps what changed in the meantime: another card's edit, a canvas card's new pin", () => {
    render(<ModelCardClient />);
    fireEvent.click(screen.getByRole("button", { name: /^Remove model card Borealis/ }));
    const opts = toastSpy.mock.calls[0][1];
    const edited = { ...C, license: "MIT" };
    act(() => {
      ws().upsertModelCard(edited);
      ws().upsertWhiteboardObjects([
        { ...ws().whiteboardObjects![0], sourceRef: { tool: "risk", entityId: "r" } },
      ]);
    });

    act(() => opts.action.onClick());
    expect(ws().modelCards).toEqual([A, B, edited]);
    expect(pins()).toEqual([
      ["w1", "r"],
      ["w2", "c"],
    ]);
  });

  it("leaves a card that came back under the id since (another device's copy)", () => {
    render(<ModelCardClient />);
    fireEvent.click(screen.getByRole("button", { name: /^Remove model card Borealis/ }));
    const opts = toastSpy.mock.calls[0][1];
    const other = { ...B, evaluation: "ROUGE-L 0.44" };
    act(() => ws().upsertModelCard(other));

    act(() => opts.action.onClick());
    expect(ws().modelCards).toEqual([A, C, other]);
  });

  it("tells two same-name cards apart in their Remove and their Undo", () => {
    const v1 = model("62f56714-e450-4e8a-81d8-71f2be9672b7", "Atlas-B", { evaluation: "84%" });
    const v2 = model("2234b47b-7160-4b09-9e44-ad75947f6df1", "Atlas-B", { evaluation: "85%" });
    useWorkspaceStore.setState({ modelCards: [v1, v2, C] });
    render(<ModelCardClient />);

    // Each Remove deletes its own card, and its Undo toast names that one.
    fireEvent.click(screen.getByRole("button", { name: "Remove model card Atlas-B, ID be9672b7" }));
    expect(ws().modelCards).toEqual([v2, C]);
    fireEvent.click(screen.getByRole("button", { name: "Remove model card Atlas-B, ID 947f6df1" }));
    expect(ws().modelCards).toEqual([C]);
    expect(toastSpy.mock.calls.map(([label]) => label)).toEqual([
      "Deleted “Atlas-B, ID be9672b7”",
      "Deleted “Atlas-B, ID 947f6df1”",
    ]);

    // The second toast's Undo brings back the second card, not the first.
    act(() => toastSpy.mock.calls[1][1].action.onClick());
    expect(ws().modelCards).toEqual([v2, C]);
  });
});
