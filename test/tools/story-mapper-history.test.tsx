import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { STORY_MAP_ID, type StoryMap } from "@/lib/stores/workspace-types";

/**
 * Story Mapper's history (audit J03): a card's edits and deletes, step and
 * slice renames, and every send (a slice to the backlog, one card from its
 * menu) are logged, as adding and moving cards always were. An Undo of a
 * send logs nothing more.
 */

const logSpy = vi.hoisted(() => vi.fn());
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: logSpy, toolRunId: "test" }),
}));

import { StoryMapperClient } from "@/app/(tools)/story-mapper/story-mapper-client";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";

beforeAll(async () => {
  await loadSendToMenuItems();
});

const MAP: StoryMap = {
  id: STORY_MAP_ID,
  steps: [{ id: "st", name: "Checkout" }],
  slices: [
    {
      id: "rel-a",
      name: "Release A",
      cards: {
        st: [
          { id: "a1", title: "A1 Pay", description: "", color: "#00f0ff", estimate: "8" },
          { id: "a2", title: "A2 Receipt", description: "", color: "#00f0ff", estimate: "5" },
        ],
      },
    },
    {
      id: "rel-b",
      name: "Release B",
      cards: { st: [{ id: "b1", title: "B1 Refund", description: "", color: "#00f0ff" }] },
    },
  ],
};

const logged = () => logSpy.mock.calls.map(([action, payload]) => [action, payload]);
const editor = () => screen.getByRole("button", { name: "Save" }).closest("form")!;

beforeEach(() => {
  logSpy.mockReset();
  toastSpy.mockReset();
  useWorkspaceStore.setState({ storyMaps: [structuredClone(MAP)], stories: [] });
});

describe("Story Mapper history", () => {
  it("logs a card's edit and its delete, and not a save that changed nothing", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit A1 Pay" }));
    fireEvent.submit(editor());
    expect(logged()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Edit A1 Pay" }));
    fireEvent.change(within(editor()).getByRole("textbox", { name: /Title/ }), {
      target: { value: "A1 Pay by card" },
    });
    fireEvent.submit(editor());
    fireEvent.click(screen.getByRole("button", { name: "Delete A2 Receipt" }));

    expect(logged()).toEqual([
      ["card_edited", { cardId: "a1" }],
      ["card_removed", { cardId: "a2" }],
    ]);
  });

  it("logs step and slice renames", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    const step = screen.getByRole("textbox", { name: "Rename Checkout" });
    fireEvent.change(step, { target: { value: "Pay" } });
    fireEvent.keyDown(step, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Release A" }));
    const slice = screen.getByRole("textbox", { name: "Rename Release A" });
    fireEvent.change(slice, { target: { value: "MVP" } });
    fireEvent.keyDown(slice, { key: "Enter" });

    expect(logged()).toEqual([
      ["step_renamed", { stepId: "st", name: "Pay" }],
      ["slice_renamed", { sliceId: "rel-a", name: "MVP" }],
    ]);
  });

  it("logs a slice sent to the backlog and a card sent from its menu, but not the Undo", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Send 2 to backlog from Release A" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Send or move B1 Refund" }), {
      key: "Enter",
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Add to the backlog" }));
    expect(useWorkspaceStore.getState().stories.map((s) => s.title)).toEqual([
      "A1 Pay",
      "A2 Receipt",
      "B1 Refund",
    ]);
    expect(logged()).toEqual([
      ["cards_sent", { route: "backlog-story", count: 2, sliceId: "rel-a" }],
      ["cards_sent", { route: "backlog-story", count: 1 }],
    ]);

    // Undo the card's send: its story goes, and nothing more is logged.
    act(() => toastSpy.mock.calls.at(-1)![1].action.onClick());
    expect(useWorkspaceStore.getState().stories).toHaveLength(2);
    expect(logSpy).toHaveBeenCalledTimes(2);
  });
});
