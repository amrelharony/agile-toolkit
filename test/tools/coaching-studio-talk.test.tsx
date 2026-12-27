import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CoachingItem, CoachingSession } from "@/lib/stores/workspace-types";

/**
 * Coaching Studio's Talk it through (P3.2 B): on a session about your own
 * situation, the guide's questions with no AI (nothing written to the
 * session until a line is added from Sum up, with Undo); Add and Add all;
 * the 8-question cap; one talk at a time, ending with an ask; the talk in
 * this tab's sessionStorage only, ended with its session; the support line
 * on a concern and the guide alone after it; Amr's AI with names swapped
 * out and back in, the AI line and the uses left; the live-room line; the
 * example's guide-only talk; Clean Language's picked words.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => undefined }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/coaching-studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/hooks/use-client-today", () => ({ useClientToday: () => "2026-12-01" }));

import { CoachingStudioClient } from "@/app/(tools)/coaching-studio/coaching-studio-client";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { readSessions } from "@/lib/coaching/model";
import { TALK_STORE_KEY, useTalkStore, type CoachTalk } from "@/lib/coaching/talk-store";
import { useAgentStore } from "@/lib/agent/store";
import { TOOL_AI_UNAVAILABLE_TEXT } from "@/lib/ai/use-tool-ai";
import { enterLiveVisitorRoom } from "@/lib/realtime/live-visitor-room";
import {
  COACH_TALK_AI_LINE,
  COACHING_AI_PAUSED_LINE,
  COACHING_SUPPORT_LINE,
  COACHING_TALK_NOTICE,
} from "@/lib/site/coaching-disclosure";
import { exampleId } from "@/lib/utils/example-id";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";

// The menu's items and the talk's panel load on demand: in before the first
// test, so none waits for a slow machine to load them.
beforeAll(async () => {
  await Promise.all([loadSendToMenuItems(), import("@/app/(tools)/coaching-studio/talk-panel")]);
}, 60_000);

const ws = () => useWorkspaceStore.getState();
const sessions = () => readSessions(ws().coachingSessions ?? []);
const logged = (action: string) => logs.filter((l) => l.action === action);

function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

const AT = "2026-11-20T09:00:00.000Z";
const ABOUT = "Priya Sharma reports to me every morning. The Daily Scrum runs 25 minutes.";
const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "My Daily Scrum",
  self: true,
  about: ABOUT,
  date: "2026-11-20",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <CoachingStudioClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const talkList = () => screen.getByRole("list", { name: "The talk so far" });
const talkPanel = async () =>
  (await screen.findByRole("heading", { name: "Talk it through" })).closest("section")!;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const answer = (text: string) =>
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: text } });
const storedTalk = () => useTalkStore.getState().talk;

/** A talk already under way on a session, as the tab holds it. */
const talkOn = (sessionId: string, over: Partial<CoachTalk> = {}): CoachTalk => ({
  sessionId,
  model: "grow",
  step: "goal",
  turns: [
    { role: "coach", text: "What do you want to be different when this is sorted?", step: "goal" },
  ],
  guideOnly: null,
  finished: false,
  ...over,
});

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  logs.length = 0;
  toastSpy.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/coaching-studio");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    coachingSessions: [session()],
    coachingAgreements: [],
    stanceReadings: [],
    practicePlans: [],
    teamMembers: [{ id: "m1", name: "Priya Sharma" }],
    impediments: [],
  });
  useTalkStore.setState({ talk: null, practice: null });
  useAgentStore.setState({ visitorQuota: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Talk it through without AI", () => {
  it("shows on a session about your own situation, with the talk's notice and the guide's buttons", async () => {
    renderPage();
    const panel = await talkPanel();
    expect(within(panel).getByText(COACHING_TALK_NOTICE)).toBeInTheDocument();
    // AI is off here: the buttons answer from the guide, and nothing says it sends.
    expect(within(panel).getByRole("button", { name: "Next guide question" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Sum up without AI" })).toBeInTheDocument();
    expect(within(panel).queryByText(COACH_TALK_AI_LINE)).toBeNull();
  });

  it("asks the guide's questions one at a time, focuses the answer box and writes nothing to the session", async () => {
    renderPage();
    await talkPanel();
    press("Next guide question");
    expect(
      within(talkList()).getByText("What do you want to be different when this is sorted?")
    ).toBeInTheDocument();
    expect(within(talkList()).getByText("Guide")).toBeInTheDocument();
    expect(screen.getByText("Step: Goal")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Your answer")).toHaveFocus());
    answer("A Daily Scrum the team runs.");
    press("Next guide question");
    expect(within(talkList()).getByText("A Daily Scrum the team runs.")).toBeInTheDocument();
    expect(
      within(talkList()).getByText("What would make this talk worth your time?")
    ).toBeInTheDocument();
    expect(sessions()[0].sections).toEqual({});
    // The talk is in this tab only: sessionStorage, never the workspace or localStorage.
    expect(sessionStorage.getItem(TALK_STORE_KEY)).toContain("A Daily Scrum the team runs.");
    expect(JSON.stringify(ws().coachingSessions)).not.toContain("A Daily Scrum the team runs.");
    for (let i = 0; i < localStorage.length; i++) {
      expect(localStorage.getItem(localStorage.key(i)!)).not.toContain("the team runs");
    }
  });

  it("asks for an answer before the next question, and for what's going on before the first", async () => {
    useWorkspaceStore.setState({ coachingSessions: [session({ about: undefined })] });
    renderPage();
    await talkPanel();
    press("Next guide question");
    expect(screen.getAllByText("Write what's going on first.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("list", { name: "The talk so far" })).toBeNull();
  });

  it("sums up without AI, adds a line with Add and takes it back with Undo", async () => {
    useTalkStore.setState({ talk: talkOn("csession_1") });
    renderPage();
    await talkPanel();
    answer("A Daily Scrum the team runs, in 15 minutes.");
    press("Sum up without AI");
    const list = screen.getByRole("region", { name: "Your points from the talk" });
    // The typed answer joined the talk when it was summed up.
    expect(
      within(talkList()).getByText("A Daily Scrum the team runs, in 15 minutes.")
    ).toBeInTheDocument();
    expect(sessions()[0].sections).toEqual({});
    fireEvent.click(
      within(list).getByRole("button", { name: /^Add: A Daily Scrum the team runs/ })
    );
    const goal = (sessions()[0].sections.goal ?? []) as CoachingItem[];
    expect(goal.map((i) => i.text)).toEqual(["A Daily Scrum the team runs, in 15 minutes."]);
    expect(logged(COACHING_STUDIO_ACTIONS.LINES_ADDED)).toEqual([
      {
        action: COACHING_STUDIO_ACTIONS.LINES_ADDED,
        payload: { sessionId: "csession_1", step: "goal", count: 1 },
      },
    ]);
    expect(logged(COACHING_STUDIO_ACTIONS.TALK_SUMMED_UP)[0].payload).toEqual({
      sessionId: "csession_1",
      model: "grow",
      questions: 1,
      kept: 1,
      source: "fallback",
    });
    undo("Added 1 line from the talk");
    expect(sessions()[0].sections.goal ?? []).toEqual([]);
  });

  it("adds every line with Add all, says what didn't fit and links tools that might help", async () => {
    const full = Array.from({ length: 6 }, (_, i) => ({ id: `g${i}`, text: `Goal ${i}` }));
    useWorkspaceStore.setState({
      coachingSessions: [session({ kind: "status-daily", sections: { goal: full } })],
    });
    useTalkStore.setState({
      talk: talkOn("csession_1", {
        step: "reality",
        turns: [
          { role: "coach", text: "What do you want?", step: "goal" },
          { role: "me", text: "A shorter Daily Scrum.", step: "goal" },
          { role: "coach", text: "What's happening now?", step: "reality" },
          { role: "me", text: "Everyone reports to me.", step: "reality" },
          { role: "coach", text: "What have you tried?", step: "reality" },
          { role: "me", text: "Standing at the back.", step: "reality" },
        ],
      }),
    });
    renderPage();
    await talkPanel();
    press("Sum up without AI");
    expect(screen.getByText("1 line didn't fit the steps and was left out.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Standup Tracker" })).toHaveAttribute(
      "href",
      "/standup"
    );
    const list = screen.getByRole("region", { name: "Your points from the talk" });
    fireEvent.click(within(list).getByRole("button", { name: /^Add all/ }));
    expect((sessions()[0].sections.reality ?? []).map((i) => i.text)).toEqual([
      "Everyone reports to me.",
      "Standing at the back.",
    ]);
    expect(logged(COACHING_STUDIO_ACTIONS.TALK_SUMMED_UP)).toHaveLength(1);
    undo("Added 2 lines from the talk");
    expect(sessions()[0].sections.reality ?? []).toEqual([]);
  });

  it("stops at 8 questions", async () => {
    const turns = Array.from({ length: 8 }, (_, i) => [
      { role: "coach" as const, text: `Question ${i}?`, step: "goal" },
      ...(i < 7 ? [{ role: "me" as const, text: `Answer ${i}.`, step: "goal" }] : []),
    ]).flat();
    useTalkStore.setState({ talk: talkOn("csession_1", { turns }) });
    renderPage();
    await talkPanel();
    expect(
      screen.getByText("That's 8 questions, the most in one talk. Sum it up, or start again.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next guide question" })).toBeNull();
    // The last answer can still be typed and summed up.
    expect(screen.getByLabelText("Your answer")).toBeInTheDocument();
  });

  it("focuses the summing up on Keep it once the talk asks no more", async () => {
    const turns = Array.from({ length: 8 }, (_, i) => [
      { role: "coach" as const, text: `Question ${i}?`, step: "goal" },
      { role: "me" as const, text: `Answer ${i}.`, step: "goal" },
    ]).flat();
    useTalkStore.setState({ talk: talkOn("csession_1", { turns }) });
    renderPage();
    await talkPanel();
    press("Start again");
    press("Keep it");
    expect(screen.getByRole("button", { name: /sum/i })).toHaveFocus();
  });

  it("asks before Start again ends the talk, and keeps it on Keep it", async () => {
    useTalkStore.setState({ talk: talkOn("csession_1") });
    renderPage();
    await talkPanel();
    press("Start again");
    expect(
      screen.getByText("This ends the talk that's open. Its lines aren't saved.")
    ).toBeInTheDocument();
    press("Keep it");
    expect(storedTalk()).not.toBeNull();
    press("Start again");
    press("End it");
    expect(storedTalk()).toBeNull();
    expect(screen.queryByRole("list", { name: "The talk so far" })).toBeNull();
  });

  it("asks before starting a talk while another session's is open", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({
          id: "csession_2",
          title: "Older",
          date: "2026-11-01",
          createdAt: "2026-11-01T09:00:00.000Z",
        }),
      ],
    });
    useTalkStore.setState({ talk: talkOn("csession_2") });
    renderPage();
    await talkPanel();
    expect(screen.getByText("A talk on another session is open in this tab.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next guide question" })).toBeNull();
    press("Start a talk here");
    press("End it");
    expect(storedTalk()).toBeNull();
    press("Next guide question");
    expect(storedTalk()?.sessionId).toBe("csession_1");
  });

  it("ends the talk when its session is deleted, and Undo brings back the session only", async () => {
    useTalkStore.setState({ talk: talkOn("csession_1") });
    renderPage();
    await talkPanel();
    press("Delete this session");
    expect(storedTalk()).toBeNull();
    undo(/^Deleted “My Daily Scrum”/);
    expect(sessions()).toHaveLength(1);
    expect(storedTalk()).toBeNull();
  });

  it("shows the support line on a word that may need it, answers from the guide and keeps the talk there", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    useTalkStore.setState({ talk: talkOn("csession_1") });
    renderPage();
    await talkPanel();
    expect(screen.getByRole("button", { name: "Ask Amr" })).toBeInTheDocument();
    answer("One of the developers is bullying a new joiner.");
    expect(screen.getByText(COACHING_SUPPORT_LINE)).toBeInTheDocument();
    expect(screen.getByText(COACHING_AI_PAUSED_LINE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask Amr" })).toBeNull();
    press("Next guide question");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storedTalk()?.guideOnly).toBe("concern");
    // The rest of the talk stays with the guide.
    expect(screen.getByText(COACHING_AI_PAUSED_LINE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask Amr" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask Amr to sum up" })).toBeNull();
  });

  it("keeps the talk with the guide when a flagged answer joins it through Sum up", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    useTalkStore.setState({ talk: talkOn("csession_1") });
    renderPage();
    await talkPanel();
    expect(screen.getByRole("button", { name: "Ask Amr to sum up" })).toBeInTheDocument();
    answer("I'm being bullied by my manager.");
    press("Sum up without AI");
    expect(within(talkList()).getByText("I'm being bullied by my manager.")).toBeInTheDocument();
    expect(storedTalk()?.guideOnly).toBe("concern");
    // The answer box is empty again, and the AI stays paused for the talk.
    expect(screen.queryByLabelText("Your answer")).toBeNull();
    expect(screen.getByText(COACHING_SUPPORT_LINE)).toBeInTheDocument();
    expect(screen.getByText(COACHING_AI_PAUSED_LINE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask Amr" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask Amr to sum up" })).toBeNull();
    press("Next guide question");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps an example session's talk to the guide's questions", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    useWorkspaceStore.setState({ coachingSessions: [session({ id: exampleId("session") })] });
    renderPage();
    await talkPanel();
    expect(
      screen.getByText("Examples use the guide's questions. Start your own session to ask Amr.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask Amr" })).toBeNull();
    press("Next guide question");
    expect(storedTalk()?.guideOnly).toBe("example");
  });

  it("waits for a done session to open again", async () => {
    useWorkspaceStore.setState({ coachingSessions: [session({ status: "done", doneAt: AT })] });
    renderPage();
    expect(
      await screen.findByText("Open the session again to talk it through.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Talk it through" })).toBeNull();
  });

  it("asks Clean Language's next question about the words picked in your answer", async () => {
    useWorkspaceStore.setState({ coachingSessions: [session({ model: "clean" })] });
    useTalkStore.setState({
      talk: talkOn("csession_1", {
        model: "clean",
        step: "outcome",
        turns: [
          { role: "coach", text: "What would you like, in your own words?", step: "outcome" },
        ],
      }),
    });
    renderPage();
    await talkPanel();
    answer("A calm sprint with room to think.");
    // Even a one-letter word's chip is a 44 px target on touch.
    expect(screen.getByRole("button", { name: "Ask about “A”, word 1" })).toHaveClass(
      "pointer-coarse:min-h-11",
      "pointer-coarse:min-w-11"
    );
    fireEvent.click(screen.getByRole("button", { name: "Ask about “calm”, word 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask about “sprint”, word 3" }));
    press("Next guide question");
    expect(
      within(talkList()).getByText("What would “calm sprint” be like, once it's there?")
    ).toBeInTheDocument();
  });
});

describe("Talk it through with Amr's AI", () => {
  const answerWith = (data: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify({ ok: true, data, source: "ai" }), { status: 200, headers });

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
  });

  it("swaps team names out of what it sends, puts them back in what shows, and says what it sends", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      answerWith(
        { question: "What does Teammate A want from the Daily Scrum?", step: "goal" },
        { "x-visitor-ai-remaining": "7", "x-visitor-ai-limit": "100" }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    const panel = await talkPanel();
    expect(within(panel).getByText(COACH_TALK_AI_LINE)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Next guide question" })).toBeInTheDocument();
    press("Ask Amr");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body)) as {
      task: string;
      input: { about: string };
    };
    expect(body.task).toBe("coaching-studio.next_question");
    expect(body.input.about).toBe(
      "Teammate A reports to me every morning. The Daily Scrum runs 25 minutes."
    );
    expect(JSON.stringify(body)).not.toContain("Priya");
    expect(
      await within(talkList()).findByText("What does Priya Sharma want from the Daily Scrum?")
    ).toBeInTheDocument();
    expect(within(talkList()).getByText("Amr")).toBeInTheDocument();
    expect(await screen.findByText("7 AI uses left today.")).toBeInTheDocument();
  });

  it("pauses the AI for the rest of the talk when Amr flags a concern", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        answerWith({ question: "What would help you feel safe?", step: "reality", concern: true })
      )
    );
    renderPage();
    await talkPanel();
    press("Ask Amr");
    expect(await screen.findByText(COACHING_SUPPORT_LINE)).toBeInTheDocument();
    expect(screen.getByText(COACHING_AI_PAUSED_LINE)).toBeInTheDocument();
    expect(storedTalk()?.guideOnly).toBe("concern");
    expect(screen.queryByRole("button", { name: "Ask Amr" })).toBeNull();
  });

  it("holds Next guide question back while a question waits for its answer", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    useTalkStore.setState({ talk: talkOn("csession_1") });
    renderPage();
    const panel = await talkPanel();
    expect(within(panel).getByRole("button", { name: "Ask Amr" })).toBeInTheDocument();
    const guide = within(panel).getByRole("button", { name: "Next guide question" });
    expect(guide).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(guide);
    // No second question stacks up, and nothing is sent.
    expect(storedTalk()?.turns).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
    // The reason shows once, under Ask Amr, and the press announces it.
    expect(within(panel).getAllByText("Answer the question first.")).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Answer the question first.")
    );
  });

  it("says why the AI is off while a live room is open in this browser", async () => {
    const leave = enterLiveVisitorRoom();
    try {
      renderPage();
      const panel = await talkPanel();
      expect(within(panel).getByText(TOOL_AI_UNAVAILABLE_TEXT.live_room)).toBeInTheDocument();
      expect(within(panel).queryByText(COACH_TALK_AI_LINE)).toBeNull();
      expect(
        within(panel).getByRole("button", { name: "Next guide question" })
      ).toBeInTheDocument();
    } finally {
      leave();
    }
  });
});
