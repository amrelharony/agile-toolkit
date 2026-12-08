import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { COMMUNITY_PULSE_QUESTION_IDS, type PracticeCommunity } from "@/lib/stores/workspace-types";
import type { Questionnaire } from "@/lib/realtime/vote-room/protocol";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";

/**
 * The pulse room holds its community: once a round is live, a rename, a
 * sync or the community going from the store never changes what the phones
 * are asked, and the room stays on screen. Showing another community,
 * deleting this one or the example's changes ask first, then end the room
 * with the signed end before going on. Save round writes to the community
 * the round's id names, and says so when it's gone.
 *
 * The vote kit is a stand-in here: it goes live, reports its signals and
 * hands the page a revealed result, as the real one does.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "t" }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/community-of-practice",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

const ended = vi.hoisted(() => ({ count: 0 }));
const saved = vi.hoisted(() => ({ result: null as unknown }));

interface FakeProps {
  tool: string;
  questionnaire: Questionnaire | null;
  onSave: (r: VoteRoundResult) => false | (() => void);
  onLiveChange?: (room: { minN: number; unsaved: boolean } | null) => void;
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef?: MutableRefObject<(() => Promise<void>) | null>;
}

function FakePanel({
  tool,
  questionnaire,
  onSave,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
}: FakeProps) {
  const [live, setLive] = useState(false);
  const [over, setOver] = useState(false);
  // As the real kit: says when the open room has ended, and when that's over.
  const onEndedRef = useRef(onRoomEndedChange);
  onEndedRef.current = onRoomEndedChange;
  const endedNow = live && over;
  const reportedEnded = useRef(false);
  useEffect(() => {
    if (reportedEnded.current === endedNow) return;
    reportedEnded.current = endedNow;
    onEndedRef.current?.(endedNow);
  }, [endedNow]);
  useEffect(
    () => () => {
      if (reportedEnded.current) onEndedRef.current?.(false);
    },
    []
  );
  // As the real kit: an ended room stays reported (non-null) until its host
  // closes it, and the panel going reports null.
  const onLiveChangeRef = useRef(onLiveChange);
  onLiveChangeRef.current = onLiveChange;
  useEffect(() => {
    if (!live) return;
    return () => onLiveChangeRef.current?.(null);
  }, [live]);
  useEffect(() => {
    if (!live || !endRoomRef) return;
    endRoomRef.current = async () => {
      ended.count++;
      setOver(true);
    };
    return () => {
      endRoomRef.current = null;
    };
  }, [live, endRoomRef]);
  const result = (): VoteRoundResult => ({
    roundId: "r1",
    tool: "quick-vote",
    questionnaireId: questionnaire!.id,
    title: questionnaire!.title,
    scale: questionnaire!.scale,
    closedAt: "2026-11-20T10:00:00.000Z",
    minN: 3,
    ballots: 4,
    source: "live",
    questions: COMMUNITY_PULSE_QUESTION_IDS.map((id) => ({
      id,
      text: id,
      responses: 4,
      distribution: [0, 0, 0, 4, 0],
    })),
  });
  return (
    <div
      data-testid="room"
      data-tool={tool}
      data-round={questionnaire?.id}
      data-title={questionnaire?.title}
    >
      {live && over ? (
        <>
          <span>The host ended the room</span>
          <button
            type="button"
            onClick={() => {
              setLive(false);
              setOver(false);
            }}
          >
            Close the room
          </button>
        </>
      ) : live ? (
        <>
          <span>The room is live</span>
          <button type="button" onClick={() => onLiveChange?.({ minN: 3, unsaved: true })}>
            Reveal
          </button>
          {/* The room ending on its own (End room, idle, its limit). */}
          <button type="button" onClick={() => setOver(true)}>
            End the room
          </button>
          <button
            type="button"
            onClick={() => {
              saved.result = onSave(result());
            }}
          >
            Save round
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => {
            setLive(true);
            onLiveChange?.({ minN: 3, unsaved: false });
          }}
        >
          Run a live round
        </button>
      )}
    </div>
  );
}

vi.mock("@/components/collab/vote-room", () => ({
  VoteRoundPanel: (props: FakeProps) => <FakePanel {...props} />,
}));

import { CommunityOfPracticeClient } from "@/app/(tools)/community-of-practice/community-of-practice-client";
import { buildExample } from "@/app/(tools)/community-of-practice/example";
import { PULSE_COMMUNITY_GONE } from "@/app/(tools)/community-of-practice/handle";
import { COMMUNITY_TOO_BIG } from "@/lib/community/model";
import { nearCap } from "../community/near-cap";

beforeAll(async () => {
  await import("@/app/(tools)/community-of-practice/pulse-room");
});

const AT = "2026-11-01T09:00:00.000Z";
const community = (
  id: string,
  name: string,
  over: Partial<PracticeCommunity> = {}
): PracticeCommunity => ({
  id,
  name,
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const ws = () => useWorkspaceStore.getState();
const byId = (id: string) => (ws().practiceCommunities ?? []).find((c) => c.id === id);

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <CommunityOfPracticeClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

async function goLive() {
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Pulse" }));
  fireEvent.click(screen.getByRole("button", { name: "Take the pulse" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Run a live round" }, { timeout: 5000 })
  );
  expect(screen.getByText("The room is live")).toBeInTheDocument();
}

beforeEach(() => {
  ended.count = 0;
  saved.result = null;
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/community-of-practice");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    practiceCommunities: [community("cop_a", "Alpha"), community("cop_b", "Beta")],
    communitySessions: [],
    trainingPlans: [],
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the pulse room on Quick Vote's room", () => {
  it("borrows Quick Vote's room and names the community in its round", async () => {
    renderPage();
    await goLive();
    const room = screen.getByTestId("room");
    expect(room).toHaveAttribute("data-tool", "quick-vote");
    expect(room).toHaveAttribute("data-round", "cop-pulse:cop_a");
    expect(room).toHaveAttribute("data-title", "Community pulse: Alpha");
  });

  it("holds its round through a rename and stays on screen through other tabs", async () => {
    renderPage();
    await goLive();
    act(() => {
      ws().upsertPracticeCommunity({ ...byId("cop_a")!, name: "Renamed" });
    });
    expect(screen.getByTestId("room")).toHaveAttribute("data-title", "Community pulse: Alpha");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Topics" }));
    expect(screen.getByText("The room is live")).toBeInTheDocument();
  });

  it("asks before showing another community, then ends the room for every phone first", async () => {
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: /^Beta/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("The pulse round on “Alpha” is still live.");
    fireEvent.click(screen.getByRole("button", { name: "Keep the room" }));
    expect(screen.getByRole("heading", { level: 2, name: /Alpha/ })).toBeInTheDocument();
    expect(ended.count).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /^Beta/ }));
    fireEvent.click(await screen.findByRole("button", { name: "End it and switch" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: /Beta/ })).toBeInTheDocument()
    );
    expect(ended.count).toBe(1);
  });

  it("never calls an ended pulse live: it asks only about totals not saved", async () => {
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    fireEvent.click(screen.getByRole("button", { name: "End the room" }));
    fireEvent.click(screen.getByRole("button", { name: /^Beta/ }));
    const dialog = await screen.findByRole("dialog", { name: "Lose the pulse's totals?" });
    expect(dialog).toHaveTextContent(
      "The pulse round on “Alpha” has ended, and its totals aren't saved. Showing another community loses them."
    );
    expect(dialog).not.toHaveTextContent(/still live|ends it for everyone/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the totals" }));
    expect(screen.getByRole("heading", { level: 2, name: /Alpha/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Beta/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Switch anyway" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: /Beta/ })).toBeInTheDocument()
    );
  });

  it("says an ended pulse with nothing to save is only closed", async () => {
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "End the room" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete community" }));
    const dialog = await screen.findByRole("dialog", { name: "The pulse has ended" });
    expect(dialog).toHaveTextContent(
      "The pulse round on “Alpha” has ended, with nothing left to save. Deleting the community closes it."
    );
    expect(within(dialog).getByRole("button", { name: "Delete anyway" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Keep the room" })).toBeInTheDocument();
  });

  it("warns that unsaved totals would be lost, and asks before deleting its community", async () => {
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete community" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("its totals aren't saved, so they'd be lost");
    fireEvent.click(screen.getByRole("button", { name: "End it and delete" }));
    await waitFor(() => expect(byId("cop_a")).toBeUndefined());
    expect(ended.count).toBe(1);
  });

  it("saves to the community its round names, and refuses when that one is gone", async () => {
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(typeof saved.result).toBe("function");
    expect(byId("cop_a")?.pulses).toEqual([
      expect.objectContaining({ source: "room", responses: 4, at: expect.any(String) }),
    ]);
    // Another tab deletes the community: the room stays, and its save says so.
    act(() => {
      ws().removePracticeCommunity("cop_a");
    });
    expect(screen.getByText("The room is live")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Alpha/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(saved.result).toBe(false);
    expect(
      screen.getByText("That community isn't here any more, so nothing was saved.")
    ).toBeInTheDocument();
    expect(byId("cop_b")?.pulses).toBeUndefined();
  });

  it("moves off the cleared example while its room ends, to the community left", async () => {
    const { community: ex, sessions: exs } = buildExample();
    useWorkspaceStore.setState({
      practiceCommunities: [community("cop_a", "Alpha"), community("cop_b", "Beta"), ex],
      communitySessions: exs,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${ex.name}`) }));
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    fireEvent.click(await screen.findByRole("button", { name: "End it and go on" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: /Alpha/ })).toBeInTheDocument()
    );
    expect(ended.count).toBe(1);
    expect(byId(ex.id)).toBeUndefined();
    expect(screen.queryByTestId("room")).toBeNull();
    expect(screen.getByRole("button", { name: /^Alpha/ })).toHaveAttribute("aria-current", "true");
    // The room went with its panel: showing Beta asks nothing.
    fireEvent.click(screen.getByRole("button", { name: /^Beta/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: /Beta/ })).toBeInTheDocument();
  });

  it("says the community is too big to save another pulse, not that it's gone", async () => {
    useWorkspaceStore.setState({
      practiceCommunities: [nearCap(community("cop_a", "Alpha"), 20), community("cop_b", "Beta")],
    });
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    expect(saved.result).toBe(false);
    expect(screen.getByText(COMMUNITY_TOO_BIG)).toBeInTheDocument();
    expect(screen.queryByText(PULSE_COMMUNITY_GONE)).toBeNull();
    expect(byId("cop_a")?.pulses).toBeUndefined();
    // The room stays, with Save round, for when there's room again.
    expect(screen.getByRole("button", { name: "Save round" })).toBeInTheDocument();
  });
});
