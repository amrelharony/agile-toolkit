import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HandoffLink, StoryMap } from "@/lib/stores/workspace-types";

/**
 * Planning Poker's queue in the UI: the lobby shows how many stories other
 * tools queued and can start a session with them, the host can add stories
 * queued later, and accepting an estimate writes it back to the Story Mapper
 * card or the workspace story, and says where, or why it couldn't (audit
 * FLOW-06). A guest's screen has neither control.
 */

const h = vi.hoisted(() => ({
  auth: null as Partial<AuthContextValue> | null,
  success: [] as { message: unknown; opts?: { description?: unknown } }[],
  warning: [] as { message: unknown; opts?: { description?: unknown } }[],
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));
vi.mock("@/lib/realtime/supabase-client", () => ({
  isRealtimeAvailable: () => false,
  getSupabaseClient: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { apply: () => void }) => a.apply(),
}));
vi.mock("@/lib/utils/toast", () => {
  const none = () => 1;
  const toast = Object.assign(none, {
    success: (message: unknown, opts?: { description?: unknown }) => {
      h.success.push({ message, opts });
      return 1;
    },
    error: none,
    info: none,
    warning: (message: unknown, opts?: { description?: unknown }) => {
      h.warning.push({ message, opts });
      return 1;
    },
    message: none,
    loading: none,
    dismiss: () => {},
  });
  return { toast };
});
vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motionProps = new Set([
    "initial",
    "animate",
    "exit",
    "transition",
    "layout",
    "whileHover",
    "whileTap",
  ]);
  const strip = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key)));
  const cache = new Map<string, unknown>();
  const component = (tag: string) => {
    if (!cache.has(tag)) {
      const C = React.forwardRef<HTMLElement, Record<string, unknown>>((props, ref) =>
        React.createElement(tag, { ...strip(props), ref })
      );
      C.displayName = `Motion(${tag})`;
      cache.set(tag, C);
    }
    return cache.get(tag);
  };
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
    motion: new Proxy({}, { get: (_target, tag: string) => component(tag) }),
  };
});

import { PlanningPokerClient } from "@/app/(tools)/planning-poker/planning-poker-client";
import { SessionScreen } from "@/app/(tools)/planning-poker/session-screen";
import type { Session } from "@/app/(tools)/planning-poker/types";
import { sendHandoff } from "@/lib/handoffs/send";
import { STORY_MAP_ID } from "@/lib/handoffs/poker-writeback";
import {
  POKER_LOG_ID,
  pokerQueueRoute,
  storyQueueSource,
} from "@/lib/handoffs/targets/poker-queue";

const ws = () => useWorkspaceStore.getState();
const queue = () => ws().pokerEstimationLogs?.find((d) => d.id === POKER_LOG_ID)?.queue ?? [];
const card = (id: string) =>
  ws()
    .storyMaps?.find((m) => m.id === STORY_MAP_ID)
    ?.slices.flatMap((sl) => Object.values(sl.cards).flat())
    .find((c) => c.id === id);

function storyMap(): StoryMap {
  return {
    id: STORY_MAP_ID,
    steps: [{ id: "st1", name: "Browse" }],
    slices: [
      {
        id: "sl1",
        name: "MVP",
        cards: {
          st1: [
            { id: "c1", title: "Search products", description: "", color: "#00f0ff" },
            { id: "c2", title: "Filter by price", description: "", color: "#00f0ff" },
          ],
        },
      },
    ],
  };
}

function queueCard(id: string, title: string) {
  let links: HandoffLink[] = [];
  sendHandoff(
    "poker-queue",
    { title, sourceRef: { tool: "story-mapper", id, doc: STORY_MAP_ID } },
    { getLinks: () => links, setLinks: (u) => (links = u(links)) }
  );
}

beforeEach(() => {
  // A visitor: a browser-only session, so no Realtime channel is needed.
  h.auth = { status: "anonymous", user: null };
  h.success = [];
  h.warning = [];
  window.localStorage.clear();
  useWorkspaceStore.setState({ storyMaps: [storyMap()], pokerEstimationLogs: [] });
});

function voteRevealAccept(value: string) {
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: "Your vote" })).getByRole("radio", {
      name: value,
    })
  );
  fireEvent.click(screen.getByRole("button", { name: /^Reveal/ }));
  // The only vote is the suggested card, so Accept starts on it.
  fireEvent.click(screen.getByRole("button", { name: `Accept ${value}` }));
}

describe("Planning Poker lobby queue", () => {
  it("shows nothing when the queue is empty", () => {
    render(<PlanningPokerClient />);
    expect(screen.queryByText(/queued for estimation/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Start with the queue" })).toBeNull();
  });

  it("starts a session with the queued stories, and the estimate goes back to the card", () => {
    queueCard("c1", "Search products");
    render(<PlanningPokerClient />);
    expect(screen.getByText("1 story queued for estimation")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Start with the queue" }));
    expect(screen.getByRole("heading", { name: "Search products" })).toBeInTheDocument();
    expect(queue()[0].sessionStoryId).toEqual(expect.any(String));

    voteRevealAccept("5");
    expect(card("c1")?.estimate).toBe("5");
    expect(queue()).toEqual([]);
    expect(card("c2")?.estimate).toBeUndefined();
    // The toast names where the estimate went: the card on the story map.
    expect(h.success).toEqual([
      { message: "Saved 5 on the story map", opts: { description: "“Search products”" } },
    ]);
  });

  it("says a workspace story's estimate became its points, not a story-map card's", () => {
    // Queued as Sprint Planning's "Estimate N in Planning Poker" does (and
    // Refinement, the Epic Roadmap and Relative Sizing).
    useWorkspaceStore.setState({
      stories: [{ id: "st-refund", title: "Refund", status: "todo", sprintId: "sp1" }],
    });
    pokerQueueRoute.send(storyQueueSource({ id: "st-refund", title: "Refund" }));
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start with the queue" }));

    voteRevealAccept("8");
    expect(ws().stories[0].points).toBe(8);
    expect(card("c1")?.estimate).toBeUndefined();
    expect(h.success).toEqual([
      { message: "Saved 8 as the story's points", opts: { description: "“Refund”" } },
    ]);
    expect(h.warning).toEqual([]);
  });

  it("says a size accepted for a workspace story isn't its points, and it still needs some", () => {
    useWorkspaceStore.setState({
      stories: [{ id: "st-refund", title: "Refund", status: "todo", sprintId: "sp1" }],
    });
    pokerQueueRoute.send(storyQueueSource({ id: "st-refund", title: "Refund" }));
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "T-Shirt" }));
    fireEvent.click(screen.getByRole("button", { name: "Start with the queue" }));

    voteRevealAccept("M");
    // No points invented, and the story has left the queue: the host is told.
    expect(ws().stories[0].points).toBeUndefined();
    expect(queue()).toEqual([]);
    expect(h.success).toEqual([]);
    expect(h.warning).toEqual([
      {
        message: "Agreed M: “Refund” still needs points",
        opts: { description: "A story's points take a plain number, like 3 or 0.5." },
      },
    ]);
  });

  it("says a size accepted for a story that already has points keeps them, not that it needs some", () => {
    useWorkspaceStore.setState({
      stories: [{ id: "st-refund", title: "Refund", status: "todo", sprintId: "sp1" }],
    });
    pokerQueueRoute.send(storyQueueSource({ id: "st-refund", title: "Refund" }));
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "T-Shirt" }));
    fireEvent.click(screen.getByRole("button", { name: "Start with the queue" }));
    // Sized elsewhere while it waited in the queue.
    act(() => useWorkspaceStore.setState({ stories: [{ ...ws().stories[0], points: 1 }] }));

    voteRevealAccept("M");
    expect(ws().stories[0].points).toBe(1);
    expect(queue()).toEqual([]);
    expect(h.success).toEqual([]);
    expect(h.warning).toEqual([
      {
        message: "Agreed M: “Refund” keeps its 1 point",
        opts: { description: "A story's points take a plain number, like 3 or 0.5." },
      },
    ]);
  });

  it("says an item queued from a tool Poker can't write to wasn't saved there, not that it's gone", () => {
    // An agent can queue from any tool; the Kanban card may still be there.
    pokerQueueRoute.send({ title: "Export CSV", sourceRef: { tool: "kanban", id: "k1" } });
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start with the queue" }));

    voteRevealAccept("5");
    expect(queue()).toEqual([]);
    expect(h.success).toEqual([]);
    expect(h.warning).toEqual([
      {
        message: "Agreed 5 for “Export CSV”",
        opts: {
          description:
            "Planning Poker saves estimates only to story-map cards and stories, so nothing was saved where it came from.",
        },
      },
    ]);
  });

  it("says nothing was saved when the card was deleted before Accept", () => {
    queueCard("c1", "Search products");
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start with the queue" }));
    act(() => useWorkspaceStore.setState({ storyMaps: [] }));

    voteRevealAccept("5");
    expect(queue()).toEqual([]);
    expect(h.success).toEqual([]);
    expect(h.warning).toEqual([
      {
        message: "Agreed 5, but “Search products” is gone",
        opts: { description: "Nothing was saved where it came from." },
      },
    ]);
  });

  it("adds stories queued after the session started", () => {
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    expect(screen.queryByRole("button", { name: /Add queued stories/ })).toBeNull();

    act(() => queueCard("c2", "Filter by price"));
    fireEvent.click(screen.getByRole("button", { name: "Add queued stories (1)" }));
    expect(screen.getByRole("heading", { name: "Filter by price" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add queued stories/ })).toBeNull();

    voteRevealAccept("8");
    expect(card("c2")?.estimate).toBe("8");
  });

  it("leaves a story the host typed in alone", () => {
    queueCard("c1", "Search products");
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    fireEvent.change(screen.getByPlaceholderText("Story title…"), {
      target: { value: "Search products" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add story" }));

    voteRevealAccept("3");
    // Same title, but not the queued story: nothing is written back.
    expect(card("c1")?.estimate).toBeUndefined();
    expect(queue()).toHaveLength(1);
  });
});

describe("a guest's session screen", () => {
  it("has no queue button and can't accept an estimate", () => {
    const onAddQueued = vi.fn();
    const onEstimateAccepted = vi.fn();
    const session: Session = {
      roomCode: "ABC234",
      sessionName: "Sprint Planning",
      scale: ["1", "2", "3", "5", "8"],
      scaleType: "fibonacci",
      host: "Host",
      hostId: "host-1",
      participants: [
        { id: "host-1", name: "Host", vote: "5" },
        { id: "guest-1", name: "Guest", vote: "5" },
      ],
      stories: [{ id: "s1", title: "Search products", finalEstimate: null }],
      currentStoryIdx: 0,
      revealed: true,
    };
    render(
      <SessionScreen
        session={session}
        onUpdateSession={() => {}}
        localParticipantId="guest-1"
        isHost={false}
        onLeave={() => {}}
        queuedCount={3}
        onAddQueued={onAddQueued}
        onEstimateAccepted={onEstimateAccepted}
      />
    );
    expect(screen.queryByRole("button", { name: /Add queued stories/ })).toBeNull();
    expect(screen.queryByText("Accept estimate:")).toBeNull();
    expect(onEstimateAccepted).not.toHaveBeenCalled();
  });
});
