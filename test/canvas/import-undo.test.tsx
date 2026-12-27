/**
 * An import is one undo step of its own, whichever box it came from: one
 * undo takes it back and leaves the edit before it, and an import onto an
 * empty board can be undone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));

import { ImportModal } from "@/app/(tools)/canvas/components/import-modal";
import { useCanvasUndoStack } from "@/app/(tools)/canvas/use-undo-stack";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";
import { stickyFixture } from "./object-fixtures";

const BOARD = "b-import";
const note = (content: string, version: number) =>
  stickyFixture({ id: "mine", boardId: BOARD, content, version });
const objects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];

function paste(label: string, csv: string, button: RegExp) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: csv } });
  fireEvent.click(screen.getByRole("button", { name: button }));
}

const IMPORTS: [string, () => void][] = [
  ["stories", () => fireEvent.click(screen.getByRole("button", { name: /Stories/ }))],
  ["Jira", () => paste("Jira → Kanban", "Issue key,Summary\nA-1,One", /Import 1 issue/)],
  ["a diagram", () => paste("Smart Diagram → Cards", "name,parent\nCEO,\nEng,CEO", /rows as/)],
  ["a table", () => paste("CSV → Table", "Name,Role\nAlex,PM", /Import as table/)],
];

beforeEach(() => {
  useWorkspaceStore.setState({
    stories: [{ id: "s1", title: "Refund an order", status: "todo" } as Story],
    risks: [],
    okrs: [],
    whiteboardObjects: [],
  });
});

afterEach(() => {
  cleanup();
  useWorkspaceStore.setState({ stories: [], whiteboardObjects: [] });
});

describe("undo after an import", () => {
  it.each(IMPORTS)("takes back only the import: %s", (_, run) => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    act(() => useWorkspaceStore.getState().upsertWhiteboardObjects([note("", 1)]));
    act(() => {
      result.current.pushSnapshot();
      useWorkspaceStore.getState().upsertWhiteboardObjects([note("My own note", 2)]);
    });
    render(<ImportModal boardId={BOARD} onClose={() => {}} />);
    run();
    expect(objects().length).toBeGreaterThan(1);

    act(() => result.current.undo());
    expect(objects()).toMatchObject([{ id: "mine", content: "My own note" }]);
  });

  it("works when the import was the first thing on the board", () => {
    const { result } = renderHook(() => useCanvasUndoStack(BOARD));
    render(<ImportModal boardId={BOARD} onClose={() => {}} />);
    paste("CSV → Table", "Name,Role\nAlex,PM", /Import as table/);
    expect(objects()).toHaveLength(1);
    act(() => result.current.undo());
    expect(objects()).toHaveLength(0);
  });
});
