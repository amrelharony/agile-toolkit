import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Story Mapper: deleting a card, step or slice offers Undo, which puts it back
 * where it was; Reset asks first, with counts, and is undoable too.
 */

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
  all: [] as { label: string; revert: () => void }[],
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    undo.all.push(a);
    a.apply();
  },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { StoryMapperClient } from "@/app/(tools)/story-mapper/story-mapper-client";

/** Postgres jsonb lists an object's keys shortest first, then by letter. */
const jsonbOrder = (_key: string, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(
        Object.entries(v).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
      )
    : v;

const SM_ID = "story-mapper:current";
const card = (id: string, title: string) => ({ id, title, description: "", color: "#00f0ff" });

beforeEach(() => {
  undo.last = null;
  undo.all = [];
  useWorkspaceStore.setState({
    storyMaps: [
      {
        id: SM_ID,
        steps: [
          { id: "s1", name: "Discover" },
          { id: "s2", name: "Use" },
        ],
        slices: [
          {
            id: "a",
            name: "Walking Skeleton",
            cards: { s1: [card("c1", "Browse"), card("c2", "Search")], s2: [card("c3", "Buy")] },
          },
          { id: "b", name: "MVP", cards: { s1: [], s2: [] } },
        ],
      },
    ],
  });
});

const map = () => useWorkspaceStore.getState().storyMaps?.find((m) => m.id === SM_ID);
const titles = (sliceIdx: number, stepId: string) =>
  map()?.slices[sliceIdx].cards[stepId].map((c) => c.title);

describe("Story Mapper undo", () => {
  it("puts a deleted card back in its cell, at its old position", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Browse" }));

    expect(titles(0, "s1")).toEqual(["Search"]);
    expect(screen.queryByRole("button", { name: "Delete Browse" })).toBeNull();
    expect(undo.last?.label).toBe("Deleted “Browse”");

    act(() => undo.last!.revert());
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
    expect(screen.getByRole("button", { name: "Delete Browse" })).toBeInTheDocument();

    // A second revert (or one after something else restored it) can't duplicate it.
    act(() => undo.last!.revert());
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
  });

  it("puts a removed step back with its cards", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Remove step Discover" }));

    expect(map()?.steps.map((s) => s.name)).toEqual(["Use"]);
    expect(undo.last?.label).toBe("Removed step “Discover” and 2 cards");

    act(() => undo.last!.revert());
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Use"]);
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
    expect(titles(1, "s1")).toEqual([]);
  });

  it("puts a removed slice back in its row", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Remove slice Walking Skeleton" }));

    expect(map()?.slices.map((s) => s.name)).toEqual(["MVP"]);
    expect(undo.last?.label).toBe("Removed slice “Walking Skeleton”");

    act(() => undo.last!.revert());
    expect(map()?.slices.map((s) => s.name)).toEqual(["Walking Skeleton", "MVP"]);
    expect(titles(0, "s2")).toEqual(["Buy"]);
  });

  it("confirms Reset with counts, and Undo restores the map", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Reset the story map?");
    expect(dialog).toHaveTextContent("Its 3 stories, 2 steps and 2 slices are replaced");
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset map" }));
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Learn", "Use"]);

    act(() => undo.last!.revert());
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Use"]);
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
  });

  /* Several toasts stand at once, and any of them can be pressed first. */

  const press = (label: string) => act(() => undo.all.find((u) => u.label === label)!.revert());
  const remove = (what: string) =>
    fireEvent.click(screen.getByRole("button", { name: `Remove ${what}` }));
  const expectAllBack = () => {
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Use"]);
    expect(map()?.slices.map((s) => s.name)).toEqual(["Walking Skeleton", "MVP"]);
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
    expect(titles(0, "s2")).toEqual(["Buy"]);
    expect(titles(1, "s1")).toEqual([]);
  };

  it.each([
    ["the slice", "the slice first", ["slice Walking Skeleton", "step Discover"], [0, 1]],
    ["the slice", "the step first", ["slice Walking Skeleton", "step Discover"], [1, 0]],
    ["the step", "the step first", ["step Discover", "slice Walking Skeleton"], [0, 1]],
    ["the step", "the slice first", ["step Discover", "slice Walking Skeleton"], [1, 0]],
  ])("keeps every card with %s removed first and %s undone", (_first, _undone, removals, order) => {
    render(<StoryMapperClient />);
    for (const what of removals) remove(what);
    const [a, b] = order.map((i) => undo.all[i].label);
    press(a);
    press(b);
    expectAllBack();
  });

  it("puts a deleted card back once the slice it was in is back", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Browse" }));
    remove("slice Walking Skeleton");
    press("Deleted “Browse”");
    expect(map()?.slices.map((s) => s.name)).toEqual(["MVP"]);
    press("Removed slice “Walking Skeleton”");
    expectAllBack();
  });

  /* Undo takes back one action, not what was done after it. */

  const add = (what: "step" | "slice", name: string) => {
    fireEvent.click(screen.getByRole("button", { name: `Add ${what}` }));
    const field = screen.getByLabelText(`New ${what} name`);
    fireEvent.change(field, { target: { value: name } });
    fireEvent.submit(field.closest("form")!);
  };

  it("keeps a step and a slice added after Clear example", () => {
    useWorkspaceStore.setState({ storyMaps: [] });
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    add("step", "My own step");
    add("slice", "My own slice");
    act(() => undo.last!.revert());
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Learn", "Use", "My own step"]);
    expect(map()?.slices.map((s) => s.name)).toEqual(["Walking Skeleton", "MVP", "My own slice"]);
    expect(titles(1, "example-step-use")).toEqual(["Add to cart", "Pay with a saved card"]);
    // Every slice has a cell for every step.
    for (const sl of map()!.slices) {
      expect(Object.keys(sl.cards).sort()).toEqual(
        map()!
          .steps.map((s) => s.id)
          .sort()
      );
    }
  });

  it("keeps what was added after Reset, and takes only the example out again", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reset map" }));
    add("step", "My own step");
    act(() => undo.last!.revert());
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Use", "My own step"]);
    expect(map()?.slices.map((s) => s.name)).toEqual(["Walking Skeleton", "MVP"]);
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
    expect(titles(0, "s2")).toEqual(["Buy"]);
  });

  it("takes the example out again when the account handed the map back with its fields in another order", () => {
    render(<StoryMapperClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reset map" }));
    act(() =>
      useWorkspaceStore.setState({ storyMaps: [JSON.parse(JSON.stringify(map()), jsonbOrder)] })
    );
    act(() => undo.last!.revert());
    expect(map()?.steps.map((s) => s.name)).toEqual(["Discover", "Use"]);
    expect(titles(0, "s1")).toEqual(["Browse", "Search"]);
    expect(titles(0, "s2")).toEqual(["Buy"]);
  });

  it("keeps a story added to the example after Reset, with its step and slice", () => {
    // A map that grew out of the example: the same ids, its own names and stories.
    const own = {
      id: SM_ID,
      steps: [
        { id: "example-step-discover", name: "Find" },
        { id: "s9", name: "Return" },
      ],
      slices: [
        {
          id: "example-slice-mvp",
          name: "First release",
          cards: { "example-step-discover": [card("c1", "Browse")], s9: [card("c2", "Refund")] },
        },
      ],
    };
    useWorkspaceStore.setState({ storyMaps: [own] });
    render(<StoryMapperClient />);
    const reset = () => {
      fireEvent.click(screen.getByRole("button", { name: "Reset" }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Reset map" })
      );
    };
    // Nothing done since: the old map exactly.
    reset();
    act(() => undo.last!.revert());
    expect(map()).toEqual(own);

    reset();
    fireEvent.click(screen.getByRole("button", { name: "Add card to Use, MVP" }));
    const field = screen.getByLabelText("New story in Use, MVP");
    fireEvent.change(field, { target: { value: "Gift cards" } });
    fireEvent.submit(field.closest("form")!);
    act(() => undo.last!.revert());
    expect(map()?.steps.map((s) => s.name)).toEqual(["Find", "Return", "Use"]);
    expect(map()?.slices.map((s) => s.name)).toEqual(["First release"]);
    expect(titles(0, "example-step-discover")).toEqual(["Browse"]);
    expect(titles(0, "s9")).toEqual(["Refund"]);
    expect(titles(0, "example-step-use")).toEqual(["Gift cards"]);
  });
});
