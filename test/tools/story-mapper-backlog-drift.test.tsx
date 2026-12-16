import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  STORY_MAP_ID,
  type Story,
  type StoryMap,
  type StoryMapCard,
} from "@/lib/stores/workspace-types";

/**
 * A story-map card sent to the backlog and changed since (audit J03). The
 * send is a one-time copy, so a later edit to the card's title or points
 * never reached its story while both still said "In backlog". Now the link
 * notes what was sent, the card says "Changed since sent", and the user
 * chooses: Update story (the card's title and points, but not the points of
 * a story already started) or Keep separate. Either choice is logged.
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
import { storyUpdateFromCard } from "@/app/(tools)/story-mapper/backlog";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";

beforeAll(async () => {
  await loadSendToMenuItems();
});

const card = (id: string, title: string, extra: Partial<StoryMapCard> = {}): StoryMapCard => ({
  id,
  title,
  description: "",
  color: "#00f0ff",
  ...extra,
});

const MAP: StoryMap = {
  id: STORY_MAP_ID,
  steps: [{ id: "st", name: "Checkout" }],
  slices: [
    {
      id: "rel-a",
      name: "Release A",
      cards: {
        st: [card("a1", "A1 Pay", { estimate: "8" }), card("a2", "A2 Receipt", { estimate: "5" })],
      },
    },
    { id: "rel-b", name: "Release B", cards: { st: [card("b1", "B1 Refund", { estimate: "3" })] } },
  ],
};

const ws = () => useWorkspaceStore.getState();
const cardById = (id: string) =>
  ws()
    .storyMaps?.find((m) => m.id === STORY_MAP_ID)
    ?.slices.flatMap((sl) => Object.values(sl.cards).flat())
    .find((c) => c.id === id);
const storyFor = (cardId: string) =>
  ws().stories.find((s) => s.sourceRef?.tool === "story-mapper" && s.sourceRef.id === cardId);
const editor = () => screen.getByRole("button", { name: "Save" }).closest("form")!;
const lastToast = () => toastSpy.mock.calls.at(-1)!;
const logged = () => logSpy.mock.calls.map(([action]) => action);

function editCard(title: string, next: { title?: string; points?: string }) {
  fireEvent.click(screen.getByRole("button", { name: `Edit ${title}` }));
  if (next.title !== undefined) {
    fireEvent.change(within(editor()).getByRole("textbox", { name: /Title/ }), {
      target: { value: next.title },
    });
  }
  if (next.points) fireEvent.click(within(editor()).getByRole("radio", { name: next.points }));
  fireEvent.submit(editor());
}

function sendReleaseA() {
  render(<StoryMapperClient />);
  fireEvent.click(screen.getByRole("button", { name: "Send 2 to backlog from Release A" }));
}

beforeEach(() => {
  logSpy.mockReset();
  toastSpy.mockReset();
  useWorkspaceStore.setState({ storyMaps: [structuredClone(MAP)], stories: [] });
});

describe("Story Mapper: a sent card changed since", () => {
  it("says so, and Update story gives the story the card's title and points, with Undo", () => {
    sendReleaseA();
    expect(screen.queryByText("Changed since sent")).toBeNull();

    editCard("A1 Pay", { title: "A1 Pay revised", points: "13" });
    // The story kept what was sent; the card says so, beside "In backlog".
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 8 });
    expect(screen.getAllByText("In backlog")).toHaveLength(2);
    expect(screen.getAllByText("Changed since sent")).toHaveLength(1);
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay revised" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay revised", points: 13 });
    expect(storyFor("a2")).toMatchObject({ title: "A2 Receipt", points: 5 });
    expect(cardById("a1")?.sentTo?.[0].sent).toEqual({ title: "A1 Pay revised", points: 13 });
    expect(screen.queryByText("Changed since sent")).toBeNull();
    expect(lastToast()[0]).toBe("Updated “A1 Pay revised” in the backlog");
    expect(lastToast()[1].description).toBeUndefined();
    expect(logged()).toContain("sent_story_updated");

    // Undo: the story's title and points, and the flag, come back.
    act(() => lastToast()[1].action.onClick());
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 8 });
    expect(cardById("a1")?.sentTo?.[0].sent).toEqual({ title: "A1 Pay", points: 8 });
    expect(screen.getAllByText("Changed since sent")).toHaveLength(1);
  });

  it("keeps the points of a story already in progress, and says so", () => {
    sendReleaseA();
    const sent = storyFor("a1")!;
    act(() => ws().upsertStory({ ...sent, status: "in_progress", sprintId: "sp1" }));
    editCard("A1 Pay", { title: "A1 Pay by card", points: "13" });

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay by card" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay by card", points: 8 });
    expect(lastToast()[1].description).toBe("Its 8 points stay: the story is already in progress.");
    // The card stops asking: the choice was made.
    expect(screen.queryByText("Changed since sent")).toBeNull();
  });

  it("Keep separate leaves the story as it is until the card changes again", () => {
    sendReleaseA();
    editCard("A1 Pay", { points: "13" });
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Keep separate: A1 Pay" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 8 });
    expect(screen.queryByText("Changed since sent")).toBeNull();
    expect(cardById("a1")?.sentTo?.[0].sent).toEqual({ title: "A1 Pay", points: 13 });
    expect(logged()).toContain("sent_card_kept_separate");

    editCard("A1 Pay", { points: "21" });
    expect(screen.getAllByText("Changed since sent")).toHaveLength(1);
    expect(screen.getByText("Sent as “A1 Pay”, 13 pts.")).toBeInTheDocument();
  });

  it("notes a card sent alone from its menu too", () => {
    render(<StoryMapperClient />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Send or move B1 Refund" }), {
      key: "Enter",
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Add to the backlog" }));
    expect(cardById("b1")?.sentTo).toEqual([
      expect.objectContaining({
        route: "backlog-story",
        targetId: storyFor("b1")!.id,
        sent: { title: "B1 Refund", points: 3 },
      }),
    ]);

    editCard("B1 Refund", { title: "B1 Refund an order" });
    expect(screen.getAllByText("Changed since sent")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Update story: B1 Refund an order" }));
    expect(storyFor("b1")).toMatchObject({ title: "B1 Refund an order", points: 3 });
  });

  it("asks nothing for a link stored before sends were noted", () => {
    const story: Story = { id: "story_old", title: "Old title", status: "backlog", points: 2 };
    const map = structuredClone(MAP);
    map.slices[1].cards.st[0].sentTo = [
      { route: "backlog-story", targetId: story.id, at: "2026-11-01T10:00:00.000Z" },
    ];
    useWorkspaceStore.setState({ storyMaps: [map], stories: [story] });
    render(<StoryMapperClient />);
    expect(screen.getAllByText("In backlog")).toHaveLength(1);
    expect(screen.queryByText("Changed since sent")).toBeNull();
  });
});

describe("storyUpdateFromCard", () => {
  const story = (patch: Partial<Story> = {}): Story => ({
    id: "s1",
    title: "Pay",
    status: "backlog",
    points: 8,
    ...patch,
  });

  it("gives a story not yet started the card's title and points", () => {
    expect(storyUpdateFromCard(card("c", "Pay by card", { estimate: "13" }), story())).toEqual({
      story: story({ title: "Pay by card", points: 13 }),
    });
    expect(
      storyUpdateFromCard(card("c", "Pay", { estimate: "5" }), story({ status: "todo" })).story
        .points
    ).toBe(5);
  });

  it("keeps the points of a story in progress, in review or done", () => {
    for (const status of ["in_progress", "review", "done"] as const) {
      expect(storyUpdateFromCard(card("c", "Pay", { estimate: "13" }), story({ status }))).toEqual({
        story: story({ status }),
        pointsKept: "started",
      });
    }
  });

  it("keeps the story's points when the card has none in points", () => {
    expect(storyUpdateFromCard(card("c", "Pay", { estimate: "XL" }), story())).toEqual({
      story: story(),
      pointsKept: "unsized",
    });
    // Nothing to keep when neither has points.
    expect(storyUpdateFromCard(card("c", "Pay"), story({ points: undefined }))).toEqual({
      story: story({ points: undefined }),
    });
  });
});
