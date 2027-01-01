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
 * chooses: Update story (what changed on the card, but never a field the
 * story changed since too, nor the points of a story already started) or
 * Keep separate. Either choice is logged. What the link notes as sent stays
 * what the story took: a choice made never stands in for it, so the "Sent
 * as" line stays true and a later Update story can still carry a field kept.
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
import {
  sentNoteAfterUpdate,
  sentSnapshot,
  storyUpdateFromCard,
} from "@/app/(tools)/story-mapper/backlog";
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

  it("keeps points given to the story since when the update is undone", () => {
    sendReleaseA();
    editCard("A1 Pay", { title: "A1 Pay revised", points: "13" });
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay revised" }));
    const [, opts] = lastToast();
    act(() => useWorkspaceStore.getState().upsertStory({ ...storyFor("a1")!, points: 3 }));
    act(() => opts.action.onClick());
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 3 });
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

  it("writes only the card's change: a re-estimate made since stays", () => {
    sendReleaseA();
    // The team re-estimated the story since, as Refinement into Planning Poker does.
    act(() => ws().upsertStory({ ...storyFor("a1")!, points: 5 }));
    editCard("A1 Pay", { title: "A1 Pay by card" });

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay by card" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay by card", points: 5 });
    expect(lastToast()[0]).toBe("Updated “A1 Pay by card” in the backlog");
    expect(lastToast()[1].description).toBeUndefined();
  });

  it("writes only the card's change: a rename made since stays", () => {
    sendReleaseA();
    act(() => ws().upsertStory({ ...storyFor("a1")!, title: "Pay with a saved card" }));
    editCard("A1 Pay", { points: "13" });

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(storyFor("a1")).toMatchObject({ title: "Pay with a saved card", points: 13 });
    expect(lastToast()[0]).toBe("Updated “Pay with a saved card” in the backlog");
  });

  it("keeps what the story changed since too, and says so", () => {
    sendReleaseA();
    act(() => ws().upsertStory({ ...storyFor("a1")!, title: "Pay with a saved card", points: 5 }));
    editCard("A1 Pay", { title: "A1 Pay by card", points: "13" });

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay by card" }));
    expect(storyFor("a1")).toMatchObject({ title: "Pay with a saved card", points: 5 });
    expect(lastToast()[0]).toBe("Kept “Pay with a saved card” as it is in the backlog");
    expect(lastToast()[1].description).toBe(
      "It keeps the title “Pay with a saved card”: the story was renamed after the card was sent. " +
        "Its 5 points stay: the story was re-estimated after the card was sent."
    );
    // The choice was made: the card stops asking.
    expect(screen.queryByText("Changed since sent")).toBeNull();
  });

  it("Undo takes back only what Update story wrote", () => {
    sendReleaseA();
    editCard("A1 Pay", { title: "A1 Pay by card" });
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay by card" }));
    const undo = lastToast()[1].action.onClick;
    // Re-estimated after the update, before its Undo.
    act(() => ws().upsertStory({ ...storyFor("a1")!, points: 5 }));

    act(() => undo());
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 5 });
    expect(screen.getAllByText("Changed since sent")).toHaveLength(1);
  });

  it("Keep separate leaves the story as it is until the card changes again", () => {
    sendReleaseA();
    editCard("A1 Pay", { points: "13" });
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Keep separate: A1 Pay" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 8 });
    expect(screen.queryByText("Changed since sent")).toBeNull();
    // What the story took stays noted as sent; the card as kept is noted apart.
    expect(cardById("a1")?.sentTo?.[0]).toMatchObject({
      sent: { title: "A1 Pay", points: 8 },
      seen: { title: "A1 Pay", points: 13 },
    });
    expect(logged()).toContain("sent_card_kept_separate");

    editCard("A1 Pay", { points: "21" });
    expect(screen.getAllByText("Changed since sent")).toHaveLength(1);
    // 13 never went: the line names what the story got.
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();

    // Synced after all: the story takes 21, as nobody re-estimated it.
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 21 });
    expect(lastToast()[0]).toBe("Updated “A1 Pay” in the backlog");
    expect(lastToast()[1].description).toBeUndefined();
    expect(cardById("a1")?.sentTo?.[0].sent).toEqual({ title: "A1 Pay", points: 21 });
    expect(cardById("a1")?.sentTo?.[0].seen).toBeUndefined();
    expect(screen.queryByText("Changed since sent")).toBeNull();
  });

  it("carries a rename kept separate once the card is renamed again", () => {
    sendReleaseA();
    editCard("A1 Pay", { title: "A1 Pay by card" });
    fireEvent.click(screen.getByRole("button", { name: "Keep separate: A1 Pay by card" }));
    editCard("A1 Pay by card", { title: "A1 Pay with a saved card" });
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay with a saved card" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay with a saved card", points: 8 });
    expect(lastToast()[0]).toBe("Updated “A1 Pay with a saved card” in the backlog");
    expect(lastToast()[1].description).toBeUndefined();
  });

  it("asks nothing once a card kept separate is put back as its story took it", () => {
    sendReleaseA();
    editCard("A1 Pay", { points: "13" });
    fireEvent.click(screen.getByRole("button", { name: "Keep separate: A1 Pay" }));
    editCard("A1 Pay", { points: "8" });
    // The card says what its story got: nothing to carry.
    expect(screen.queryByText("Changed since sent")).toBeNull();
  });

  it("carries points kept from a started story once it is back in to-do", () => {
    sendReleaseA();
    act(() => ws().upsertStory({ ...storyFor("a1")!, status: "in_progress", sprintId: "sp1" }));
    editCard("A1 Pay", { points: "13" });
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(storyFor("a1")?.points).toBe(8);
    expect(cardById("a1")?.sentTo?.[0]).toMatchObject({
      sent: { title: "A1 Pay", points: 8 },
      seen: { title: "A1 Pay", points: 13 },
    });

    act(() => ws().upsertStory({ ...storyFor("a1")!, status: "todo" }));
    editCard("A1 Pay", { points: "21" });
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(storyFor("a1")?.points).toBe(21);
    expect(lastToast()[0]).toBe("Updated “A1 Pay” in the backlog");
    expect(lastToast()[1].description).toBeUndefined();
  });

  it("carries points once a card that had none to give is sized again", () => {
    sendReleaseA();
    // A Planning Poker T-shirt round leaves a size on the card, not points.
    act(() => {
      const map = structuredClone(ws().storyMaps!.find((m) => m.id === STORY_MAP_ID)!);
      map.slices[0].cards.st[0].estimate = "M";
      ws().upsertStoryMap(map);
    });
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(lastToast()[1].description).toBe("Its 8 points stay: the card has no points to give.");

    editCard("A1 Pay", { points: "21" });
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(storyFor("a1")?.points).toBe(21);
    expect(lastToast()[0]).toBe("Updated “A1 Pay” in the backlog");
    expect(lastToast()[1].description).toBeUndefined();
  });

  it("notes as sent only the fields Update story gave the story, with Undo", () => {
    sendReleaseA();
    act(() => ws().upsertStory({ ...storyFor("a1")!, title: "Pay with a saved card" }));
    editCard("A1 Pay", { title: "A1 Pay by card", points: "13" });
    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay by card" }));
    // The story took 13, and kept its own title: the title noted as sent stays.
    expect(storyFor("a1")).toMatchObject({ title: "Pay with a saved card", points: 13 });
    expect(cardById("a1")?.sentTo?.[0]).toMatchObject({
      sent: { title: "A1 Pay", points: 13 },
      seen: { title: "A1 Pay by card", points: 13 },
    });
    const undo = lastToast()[1].action.onClick;

    act(() => undo());
    expect(storyFor("a1")).toMatchObject({ title: "Pay with a saved card", points: 8 });
    expect(cardById("a1")?.sentTo?.[0].sent).toEqual({ title: "A1 Pay", points: 8 });
    expect(cardById("a1")?.sentTo?.[0].seen).toBeUndefined();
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

  it("distinguishes a zero-point card in the story, link and last sent label", () => {
    const map = structuredClone(MAP);
    map.slices[0].cards.st[1].estimate = "0";
    useWorkspaceStore.setState({ storyMaps: [map] });
    sendReleaseA();
    expect(storyFor("a2")?.points).toBe(0);
    expect(cardById("a2")?.sentTo?.[0].sent).toEqual({ title: "A2 Receipt", points: 0 });

    editCard("A2 Receipt", { title: "A2 Email receipt" });
    expect(screen.getByText("Sent as “A2 Receipt”, 0 pts.")).toBeInTheDocument();
  });

  it("updates an unchanged backlog estimate from 8 to 0 and can undo it", () => {
    sendReleaseA();
    // A Planning Poker write-back can leave 0 on the card (the editor's deck has none).
    act(() => {
      const map = structuredClone(ws().storyMaps!.find((m) => m.id === STORY_MAP_ID)!);
      map.slices[0].cards.st[0].estimate = "0";
      ws().upsertStoryMap(map);
    });
    expect(screen.getByText("Sent as “A1 Pay”, 8 pts.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Update story: A1 Pay" }));
    expect(storyFor("a1")).toMatchObject({ title: "A1 Pay", points: 0 });
    expect(cardById("a1")?.sentTo?.[0].sent).toEqual({ title: "A1 Pay", points: 0 });
    expect(lastToast()[0]).toBe("Updated “A1 Pay” in the backlog");
    act(() => lastToast()[1].action.onClick());
    expect(storyFor("a1")?.points).toBe(8);
    expect(cardById("a1")?.sentTo?.[0].sent?.points).toBe(8);
  });
});

describe("sentSnapshot", () => {
  it("keeps all numeric estimates, including zero, separate from non-point labels", () => {
    expect(sentSnapshot(card("c", "Pay", { estimate: "8" }))).toEqual({ title: "Pay", points: 8 });
    expect(sentSnapshot(card("c", "Pay", { estimate: "½" }))).toEqual({
      title: "Pay",
      points: 0.5,
    });
    expect(sentSnapshot(card("c", "Pay", { estimate: "0" }))).toEqual({ title: "Pay", points: 0 });
    for (const estimate of ["XL", undefined]) {
      expect(sentSnapshot(card("c", "Pay", { estimate }))).toEqual({ title: "Pay" });
    }
  });
});

describe("sentNoteAfterUpdate", () => {
  const sent = { title: "Pay", points: 8 };
  const story = (patch: Partial<Story> = {}): Story => ({
    id: "s1",
    title: "Pay",
    status: "backlog",
    points: 8,
    ...patch,
  });

  it("notes the card as sent once the story holds all of it", () => {
    expect(
      sentNoteAfterUpdate(
        card("c", "Pay by card", { estimate: "13" }),
        story({ title: "Pay by card", points: 13 }),
        sent
      )
    ).toEqual({ sent: { title: "Pay by card", points: 13 } });
  });

  it("keeps what was sent for a field the story kept, and notes the card as seen", () => {
    // Points kept (a started story, or one re-estimated since): the title went.
    expect(
      sentNoteAfterUpdate(
        card("c", "Pay by card", { estimate: "13" }),
        story({ title: "Pay by card", status: "in_progress" }),
        sent
      )
    ).toEqual({
      sent: { title: "Pay by card", points: 8 },
      seen: { title: "Pay by card", points: 13 },
    });
    // The card has no points to give: the story's 8 stay noted as sent.
    expect(sentNoteAfterUpdate(card("c", "Pay", { estimate: "XL" }), story(), sent)).toEqual({
      sent,
      seen: { title: "Pay" },
    });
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

  /** What went: the story was made from this. */
  const sent = { title: "Pay", points: 8 };
  const none = { title: false, points: false };

  it("gives a story not yet started what changed on the card", () => {
    expect(
      storyUpdateFromCard(card("c", "Pay by card", { estimate: "13" }), story(), sent)
    ).toEqual({
      story: story({ title: "Pay by card", points: 13 }),
      wrote: { title: true, points: true },
    });
    expect(
      storyUpdateFromCard(card("c", "Pay", { estimate: "5" }), story({ status: "todo" }), sent)
        .story.points
    ).toBe(5);
  });

  it("writes only the field the card changed", () => {
    // The title alone: the story's points, re-estimated since, stay.
    expect(
      storyUpdateFromCard(card("c", "Pay by card", { estimate: "8" }), story({ points: 5 }), sent)
    ).toEqual({
      story: story({ title: "Pay by card", points: 5 }),
      wrote: { title: true, points: false },
    });
    // The points alone: the story's title, renamed since, stays.
    expect(
      storyUpdateFromCard(
        card("c", "Pay", { estimate: "13" }),
        story({ title: "Pay with a saved card" }),
        sent
      )
    ).toEqual({
      story: story({ title: "Pay with a saved card", points: 13 }),
      wrote: { title: false, points: true },
    });
  });

  it("keeps a field the story changed since too", () => {
    expect(
      storyUpdateFromCard(
        card("c", "Pay by card", { estimate: "13" }),
        story({ title: "Saved card", points: 5 }),
        sent
      )
    ).toEqual({
      story: story({ title: "Saved card", points: 5 }),
      wrote: none,
      titleKept: "changed",
      pointsKept: "changed",
    });
    // A story that already says what the card now says has nothing to keep.
    const already = story({ title: "Saved card", points: 5 });
    expect(storyUpdateFromCard(card("c", "Saved card", { estimate: "5" }), already, sent)).toEqual({
      story: already,
      wrote: none,
    });
  });

  it("does not replace points edited in the backlog with a card's new zero", () => {
    const edited = story({ points: 3 });
    expect(storyUpdateFromCard(card("c", "Pay", { estimate: "0" }), edited, sent)).toEqual({
      story: edited,
      wrote: none,
      pointsKept: "changed",
    });
    const active = story({ status: "in_progress" });
    expect(storyUpdateFromCard(card("c", "Pay", { estimate: "0" }), active, sent)).toEqual({
      story: active,
      wrote: none,
      pointsKept: "started",
    });
  });

  it("keeps the points of a story in progress, in review or done", () => {
    for (const status of ["in_progress", "review", "done"] as const) {
      expect(
        storyUpdateFromCard(card("c", "Pay", { estimate: "13" }), story({ status }), sent)
      ).toEqual({
        story: story({ status }),
        wrote: none,
        pointsKept: "started",
      });
    }
  });

  it("keeps the story's points when the card has none in points", () => {
    expect(storyUpdateFromCard(card("c", "Pay", { estimate: "XL" }), story(), sent)).toEqual({
      story: story(),
      wrote: none,
      pointsKept: "unsized",
    });
    // Nothing to keep when neither has points.
    expect(
      storyUpdateFromCard(card("c", "Pay"), story({ points: undefined }), { title: "Pay" })
    ).toEqual({
      story: story({ points: undefined }),
      wrote: none,
    });
  });
});
