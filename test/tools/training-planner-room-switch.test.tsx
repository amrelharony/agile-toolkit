import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TrainingPlan } from "@/lib/stores/workspace-types";
import type { LiveVoteRoom } from "@/components/collab/vote-room/vote-round-panel";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";

/**
 * The ROTI round borrows Quick Vote's room through one page-level panel,
 * which keeps the plan it was opened on while the room is open. Showing
 * another plan, deleting the plan, New plan and Load example ask first,
 * then end the room with the signed end; Save round writes to the plan the
 * round was opened on, even after a switch, and refuses, with a sentence,
 * when that plan has gone meanwhile.
 *
 * The room is a stand-in: it goes live and tells the page as the real
 * panel does (`onLiveChange`, null when it ends), and sets `endRoomRef`.
 */

const h = vi.hoisted(() => ({
  mounts: [] as string[],
  ends: 0,
  unsaved: false,
  save: null as null | ((r: VoteRoundResult) => false | (() => void)),
  logs: [] as string[],
}));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: (action: string) => h.logs.push(action), toolRunId: "t" }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/training-planner",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
  useAuthOptional: () => null,
}));

function FakeLive({
  onLiveChange,
  endRoomRef,
  onEnd,
  onRoomEndedChange,
}: {
  onLiveChange: (room: LiveVoteRoom | null) => void;
  endRoomRef: { current: (() => Promise<void>) | null };
  onEnd: () => void;
  onRoomEndedChange?: (ended: boolean) => void;
}) {
  const report = useRef(onLiveChange);
  report.current = onLiveChange;
  useEffect(() => {
    report.current({ minN: 3, unsaved: h.unsaved });
    endRoomRef.current = async () => {
      h.ends += 1;
      onEnd();
    };
    return () => {
      endRoomRef.current = null;
      report.current(null);
    };
  }, [endRoomRef, onEnd]);
  return (
    <>
      <span>The room is live</span>
      {/* The room ending on its own (End room, idle, its limit): its ended panel stays until Close. */}
      <button type="button" onClick={() => onRoomEndedChange?.(true)}>
        Fake the room ending
      </button>
    </>
  );
}

function FakeRound({
  planId,
  onSave,
  onLiveChange,
  onRoomEndedChange,
  endRoomRef,
  blockedReason,
}: {
  planId: string;
  onSave: (r: VoteRoundResult) => false | (() => void);
  onLiveChange: (room: LiveVoteRoom | null) => void;
  onRoomEndedChange?: (ended: boolean) => void;
  endRoomRef: { current: (() => Promise<void>) | null };
  blockedReason?: string | null;
}) {
  const [live, setLive] = useState(false);
  h.save = onSave;
  useEffect(() => {
    h.mounts.push(planId);
  }, [planId]);
  const end = useRef(() => setLive(false)).current;
  return (
    <div data-testid="roti" data-plan={planId}>
      {live ? (
        <FakeLive
          onLiveChange={onLiveChange}
          endRoomRef={endRoomRef}
          onEnd={end}
          onRoomEndedChange={onRoomEndedChange}
        />
      ) : blockedReason ? (
        <p>{blockedReason}</p>
      ) : (
        <button type="button" onClick={() => setLive(true)}>
          Go live
        </button>
      )}
    </div>
  );
}

vi.mock("@/app/(tools)/training-planner/roti-round", () => ({
  RotiRound: (props: Parameters<typeof FakeRound>[0]) => <FakeRound {...props} />,
}));

import { TrainingPlannerClient } from "@/app/(tools)/training-planner/training-planner-client";
import { TRAINING_PLAN_GONE, normalizeTrainingPlan } from "@/lib/training/model";
import { rotiRound } from "@/lib/training/roti";

const AT = "2026-11-20T09:00:00.000Z";
const plan = (id: string, title: string): TrainingPlan => ({
  id,
  title,
  objectives: [],
  modules: [],
  createdAt: AT,
  updatedAt: AT,
});
const stored = (id: string) =>
  normalizeTrainingPlan(
    (useWorkspaceStore.getState().trainingPlans ?? []).find((p) => p.id === id)
  );

const result = (planId: string): VoteRoundResult => {
  const round = rotiRound(planId)!;
  return {
    roundId: "round_000001",
    tool: "quick-vote",
    questionnaireId: round.questionnaire.id,
    title: round.questionnaire.title,
    scale: round.questionnaire.scale,
    closedAt: AT,
    minN: 3,
    ballots: 4,
    source: "live",
    questions: [
      { id: "q1", text: round.questionnaire.title, responses: 4, distribution: [0, 1, 2, 1, 0] },
    ],
  };
};

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <TrainingPlannerClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const shown = () => document.getElementById("training-plan-heading")?.textContent;
const nav = () => screen.getByRole("navigation", { name: "Training plans" });

/** Open the ROTI on the plan shown and go live. */
async function goLive() {
  fireEvent.click(screen.getByRole("button", { name: "Ask the room for a ROTI" }));
  fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
  expect(screen.getByText("The room is live")).toBeInTheDocument();
}

beforeEach(() => {
  h.mounts.length = 0;
  h.ends = 0;
  h.unsaved = false;
  h.save = null;
  h.logs.length = 0;
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/training-planner");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    trainingPlans: [plan("tplan_a", "Scrum basics"), plan("tplan_b", "Kanban basics")],
    practiceCommunities: [],
    skillsMatrices: [],
    teamMembers: [],
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the ROTI room and the plan shown", () => {
  it("holds its plan: showing another asks first, and Keep the round keeps everything", async () => {
    renderPage();
    expect(shown()).toBe("Scrum basics");
    await goLive();
    fireEvent.click(within(nav()).getByRole("button", { name: /Kanban basics/ }));
    const dialog = screen.getByRole("dialog", { name: "End the live round?" });
    expect(dialog).toHaveTextContent(
      "The ROTI round on “Scrum basics” is still open. Showing another plan ends it for everyone in it."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the round" }));
    expect(shown()).toBe("Scrum basics");
    expect(screen.getByText("The room is live")).toBeInTheDocument();
    expect(h.mounts).toEqual(["tplan_a"]);
    expect(h.ends).toBe(0);
  });

  it("never calls an ended round open: it asks only about results not saved", async () => {
    h.unsaved = true;
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Fake the room ending" }));
    fireEvent.click(within(nav()).getByRole("button", { name: /Kanban basics/ }));
    const dialog = screen.getByRole("dialog", { name: "Lose the round's results?" });
    expect(dialog).toHaveTextContent(
      "The ROTI round on “Scrum basics” has ended, and its results aren't saved. Showing another plan loses them."
    );
    expect(dialog).not.toHaveTextContent(/still open|ends it for everyone/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the results" }));
    expect(shown()).toBe("Scrum basics");
    fireEvent.click(within(nav()).getByRole("button", { name: /Kanban basics/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch anyway" }));
    });
    expect(shown()).toBe("Kanban basics");
    expect(screen.queryByTestId("roti")).toBeNull();
  });

  it("says an ended round with nothing to save is only closed", async () => {
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Fake the room ending" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete plan" }));
    const dialog = screen.getByRole("dialog", { name: "The round has ended" });
    expect(dialog).toHaveTextContent(
      "The ROTI round on “Scrum basics” has ended, with nothing left to save. Deleting the plan closes it."
    );
    expect(within(dialog).getByRole("button", { name: "Delete anyway" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Keep the round" })).toBeInTheDocument();
  });

  it("ends the room with the signed end before it switches", async () => {
    renderPage();
    await goLive();
    fireEvent.click(within(nav()).getByRole("button", { name: /Kanban basics/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End it and switch" }));
    });
    expect(h.ends).toBe(1);
    expect(shown()).toBe("Kanban basics");
    expect(screen.queryByTestId("roti")).toBeNull();
  });

  it("says unsaved results would be lost, and asks before deleting, New plan and Load example", async () => {
    h.unsaved = true;
    renderPage();
    await goLive();
    fireEvent.click(screen.getByRole("button", { name: "Delete plan" }));
    let dialog = screen.getByRole("dialog", { name: "End the live round?" });
    expect(dialog).toHaveTextContent(
      "Deleting the plan ends it for everyone in it, and its results aren't saved, so they'd be lost."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the round" }));
    expect(stored("tplan_a")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New plan" }));
    dialog = screen.getByRole("dialog", { name: "End the live round?" });
    expect(dialog).toHaveTextContent("Starting a new plan ends it");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the round" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete plan" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End it and delete" }));
    });
    expect(h.ends).toBe(1);
    expect(stored("tplan_a")).toBeNull();
    expect(shown()).toBe("Kanban basics");
  });

  it("saves the round to the plan it was opened on, even after a switch", async () => {
    renderPage();
    await goLive();
    const save = h.save!;
    fireEvent.click(within(nav()).getByRole("button", { name: /Kanban basics/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End it and switch" }));
    });
    expect(shown()).toBe("Kanban basics");
    let undo: false | (() => void) = false;
    act(() => {
      undo = save(result("tplan_a"));
    });
    expect(typeof undo).toBe("function");
    expect(stored("tplan_a")?.deliveries).toEqual([
      expect.objectContaining({ roti: [0, 1, 2, 1, 0], source: "room" }),
    ]);
    expect(stored("tplan_b")?.deliveries).toBeUndefined();
    act(() => (undo as () => void)());
    expect(stored("tplan_a")?.deliveries ?? []).toEqual([]);
  });

  it("refuses, with a sentence, a round whose plan was deleted meanwhile", async () => {
    renderPage();
    await goLive();
    // Amr (or another tab) deletes the plan the room is on: the room stays.
    act(() => {
      useWorkspaceStore.setState({ trainingPlans: [plan("tplan_b", "Kanban basics")] });
    });
    expect(screen.getByText("The room is live")).toBeInTheDocument();
    // The panel says the plan has gone, but claims nothing about a save not yet tried.
    expect(screen.getByText("That plan isn't here any more.")).toBeInTheDocument();
    expect(screen.queryByText(TRAINING_PLAN_GONE)).toBeNull();
    let out: false | (() => void) = () => {};
    act(() => {
      out = h.save!(result("tplan_a"));
    });
    expect(out).toBe(false);
    // The save's own note says it once.
    expect(screen.getAllByText(TRAINING_PLAN_GONE)).toHaveLength(1);
    expect(stored("tplan_b")?.deliveries).toBeUndefined();
  });

  it("takes focus to the ROTI it opens, and to the open room when pressed again", async () => {
    renderPage();
    const ask = screen.getByRole("button", { name: "Ask the room for a ROTI" });
    expect(ask).not.toHaveAttribute("aria-controls");
    fireEvent.click(ask);
    const heading = await screen.findByRole("heading", { name: "ROTI for “Scrum basics”" });
    expect(heading).toContainElement(document.activeElement as HTMLElement);
    expect(document.getElementById(ask.getAttribute("aria-controls") ?? "")).toContainElement(
      heading
    );
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
    ask.focus();
    fireEvent.click(ask);
    // The room stays open, and focus goes to it.
    expect(screen.getByText("The room is live")).toBeInTheDocument();
    expect(heading).toContainElement(document.activeElement as HTMLElement);
  });

  it("offers no new round for a plan that has gone", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Ask the room for a ROTI" }));
    expect(await screen.findByRole("button", { name: "Go live" })).toBeInTheDocument();
    act(() => {
      useWorkspaceStore.setState({ trainingPlans: [plan("tplan_b", "Kanban basics")] });
    });
    expect(screen.getByText("That plan isn't here any more.")).toBeInTheDocument();
    expect(screen.getByText("A round can't start for a plan that's gone.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go live" })).toBeNull();
  });
});
