import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PracticePlan } from "@/lib/stores/workspace-types";

/**
 * Coaching Studio's Practise tab (P3.2 B): the setup and its checks; Say it
 * with the scripted replies and their moods; Hint with no AI; Use the
 * guide's replies keeping the AI out; the 12-line cap; the debrief without
 * AI, kept with Add and Undo, counting the practice once; your own notes;
 * takeaways that never hold the talk; Practise again and Delete ending the
 * talk; the example's guide-only practice; the support line; Amr's AI with
 * names swapped out and back in; the deep link.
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
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { readPracticePlans } from "@/lib/coaching/rows";
import { SCENE_LINES } from "@/lib/coaching/scene-lines";
import { useTalkStore, type PracticeTalk } from "@/lib/coaching/talk-store";
import {
  COACHING_SUPPORT_LINE,
  PRACTICE_AI_LINE,
  PRACTICE_AI_PAUSED_LINE,
} from "@/lib/site/coaching-disclosure";
import { exampleId } from "@/lib/utils/example-id";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";

const ws = () => useWorkspaceStore.getState();
const plans = () => readPracticePlans(ws().practicePlans ?? []);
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
const plan = (over: Partial<PracticePlan> = {}): PracticePlan => ({
  id: "practice_1",
  scene: "po-mid-sprint",
  who: "our Product Owner",
  about: "New work keeps arriving after Sprint Planning.",
  want: "Agree that new requests wait.",
  stance: "calm",
  push: "realistic",
  takeaways: [],
  practices: 0,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const run = (over: Partial<PracticeTalk> = {}): PracticeTalk => ({
  planId: "practice_1",
  turns: [
    { role: "me", text: "Have you got ten minutes?" },
    { role: "them", text: "Sure, what's up?", mood: "calm", source: "fallback" },
    { role: "me", text: "You always add work late, and you should stop." },
    {
      role: "them",
      text: "These requests come from the business.",
      mood: "guarded",
      source: "fallback",
    },
  ],
  guideOnly: null,
  ended: false,
  counted: false,
  ...over,
});

const renderPractise = async () => {
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <CoachingStudioClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Practise" }), { button: 0 });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** Press a button once the tab (loaded on first use) shows it. */
const pressWhenShown = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const sayLine = (text: string) =>
  fireEvent.change(screen.getByLabelText("Your line"), { target: { value: text } });
const practiceList = () => screen.getByRole("list", { name: "The practice so far" });
const stored = () => useTalkStore.getState().practice;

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
    coachingSessions: [],
    coachingAgreements: [],
    stanceReadings: [],
    practicePlans: [plan()],
    teamMembers: [{ id: "m1", name: "Priya Sharma" }],
  });
  useTalkStore.setState({ talk: null, practice: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("setting up a practice", () => {
  it("starts empty, with the setup, and says it's for everyday work talks", async () => {
    useWorkspaceStore.setState({ practicePlans: [] });
    await renderPractise();
    expect(
      await screen.findByText(
        "No practice yet. Practise a hard conversation here before you have it: set one up below."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("Practise everyday work conversations here.")).toBeInTheDocument();
    expect(screen.getByText(COACHING_SUPPORT_LINE)).toBeInTheDocument();
  });

  it("goes back to New practice on Cancel", async () => {
    await renderPractise();
    await pressWhenShown("New practice");
    press("Cancel");
    await waitFor(() => expect(screen.getByRole("button", { name: "New practice" })).toHaveFocus());
  });

  it("checks the setup, fills it from a scene and saves the plan", async () => {
    useWorkspaceStore.setState({ practicePlans: [] });
    await renderPractise();
    await pressWhenShown("Save and practise");
    expect(screen.getByText("Pick a scene, or My own talk.")).toBeInTheDocument();
    expect(screen.getByText("Say who you'll talk to, by their role.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Scene/), { target: { value: "missing-daily" } });
    expect(screen.getByLabelText(/^Who you'll talk to/)).toHaveValue("a developer on the team");
    fireEvent.click(screen.getByRole("radio", { name: "Defensive" }));
    fireEvent.click(screen.getByRole("radio", { name: "Tough" }));
    press("Save and practise");
    expect(plans()).toHaveLength(1);
    expect(plans()[0]).toMatchObject({
      scene: "missing-daily",
      who: "a developer on the team",
      stance: "defensive",
      push: "tough",
      practices: 0,
    });
    expect(logged(COACHING_STUDIO_ACTIONS.PRACTICE_SAVED)[0].payload).toEqual({
      planId: plans()[0].id,
      scene: "missing-daily",
      stance: "defensive",
      push: "tough",
    });
    expect(
      screen.getByRole("heading", { name: "A developer who keeps missing the Daily Scrum" })
    ).toBeInTheDocument();
  });
});

describe("the practice talk without AI", () => {
  it("answers Say it from the scene's lines, with their mood, and focuses your line again", async () => {
    await renderPractise();
    sayLine("Have you got ten minutes?");
    press("Say it");
    const list = practiceList();
    expect(within(list).getByText("Have you got ten minutes?")).toBeInTheDocument();
    expect(within(list).getByText(SCENE_LINES["po-mid-sprint"].open[0])).toBeInTheDocument();
    expect(within(list).getByText("Guide")).toBeInTheDocument();
    expect(within(list).getByText("Calm")).toBeInTheDocument();
    expect(within(list).getByText("Our Product Owner")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Your line")).toHaveFocus());
    expect(screen.getByLabelText("Your line")).toHaveValue("");
    expect(JSON.stringify(ws().practicePlans)).not.toContain("Have you got ten minutes?");
  });

  it("hints at a line before you say it, with no AI", async () => {
    await renderPractise();
    sayLine("You always add work late, and you should stop.");
    press("Hint");
    const watch = screen.getByRole("list", { name: "To watch" });
    expect(
      within(watch).getByText("“always” can sound like blame. Name one time instead.")
    ).toBeInTheDocument();
    expect(
      within(watch).getByText("“you should” tells them what to do. Try asking.")
    ).toBeInTheDocument();
    sayLine("Thanks for making time.");
    expect(screen.queryByRole("list", { name: "To watch" })).toBeNull();
  });

  it("stops at 12 of your lines", async () => {
    const turns = Array.from({ length: 12 }, (_, i) => [
      { role: "me" as const, text: `Line ${i}` },
      { role: "them" as const, text: `Reply ${i}`, mood: "calm", source: "fallback" as const },
    ]).flat();
    useTalkStore.setState({ practice: run({ turns }) });
    await renderPractise();
    expect(
      await screen.findByText(
        "That's 12 lines, the most in one practice. Ask for a debrief, or practise again."
      )
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Your line")).toBeNull();
  });

  it("moves focus to the debrief when the 12th line's reply ends the practice", async () => {
    const turns = Array.from({ length: 11 }, (_, i) => [
      { role: "me" as const, text: `Line ${i}` },
      { role: "them" as const, text: `Reply ${i}`, mood: "calm", source: "fallback" as const },
    ]).flat();
    useTalkStore.setState({ practice: run({ turns }) });
    await renderPractise();
    sayLine("One last thing.");
    press("Say it");
    expect(
      screen.getByText(
        "That's 12 lines, the most in one practice. Ask for a debrief, or practise again."
      )
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Debrief without AI" })).toHaveFocus()
    );
  });

  it("debriefs without AI, keeps a point with Add and Undo, and counts the practice once", async () => {
    useTalkStore.setState({ practice: run() });
    await renderPractise();
    await pressWhenShown("Debrief without AI");
    expect(
      screen.getByText("Debrief without AI reads English lines only. Add your own notes below.")
    ).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Debrief" });
    fireEvent.click(within(list).getByRole("button", { name: /^Add: “you should” tells them/ }));
    expect(plans()[0].takeaways).toEqual([
      expect.objectContaining({ kind: "try-next", text: expect.stringContaining("“you should”") }),
    ]);
    expect(plans()[0].practices).toBe(1);
    expect(logged(COACHING_STUDIO_ACTIONS.PRACTICE_RUN)).toEqual([
      {
        action: COACHING_STUDIO_ACTIONS.PRACTICE_RUN,
        payload: { planId: "practice_1", lines: 2, source: "fallback" },
      },
    ]);
    expect(logged(COACHING_STUDIO_ACTIONS.DEBRIEF_KEPT)[0].payload).toEqual({
      planId: "practice_1",
      count: 1,
      source: "fallback",
    });
    // The takeaways never hold the talk itself.
    expect(JSON.stringify(ws().practicePlans)).not.toContain(
      "These requests come from the business"
    );
    // A second debrief doesn't count the practice again.
    press("Debrief without AI");
    expect(logged(COACHING_STUDIO_ACTIONS.PRACTICE_RUN)).toHaveLength(1);
    undo("Kept 1 takeaway");
    expect(plans()[0].takeaways).toEqual([]);
  });

  it("adds your own note, and asks for words first", async () => {
    await renderPractise();
    await pressWhenShown("Add note");
    expect(screen.getByText("Write the note first.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("A note of your own"), {
      target: { value: "Start with the Sprint Goal." },
    });
    press("Add note");
    expect(plans()[0].takeaways).toEqual([
      expect.objectContaining({ kind: "note", text: "Start with the Sprint Goal." }),
    ]);
    expect(screen.getByRole("list", { name: "My note" })).toBeInTheDocument();
    expect(logged(COACHING_STUDIO_ACTIONS.DEBRIEF_KEPT)).toEqual([]);
    fireEvent.click(
      screen.getByRole("button", { name: "Delete takeaway: Start with the Sprint Goal." })
    );
    expect(plans()[0].takeaways).toEqual([]);
    undo("Deleted the takeaway");
    expect(plans()[0].takeaways).toHaveLength(1);
  });

  it("says so when the note or the debrief point is in the takeaways already, and adds nothing", async () => {
    // The guide's debrief of a plain hello offers this as its try-next point.
    const tip = "Ask one more question before you suggest a way forward.";
    useWorkspaceStore.setState({
      practicePlans: [
        plan({
          takeaways: [
            { id: "take_note0001", kind: "note", text: "Start with the Sprint Goal." },
            { id: "take_tryn0001", kind: "try-next", text: tip },
          ],
        }),
      ],
    });
    useTalkStore.setState({
      practice: run({
        turns: [
          { role: "me", text: "Hello." },
          { role: "them", text: "Hi.", mood: "calm", source: "fallback" },
        ],
      }),
    });
    await renderPractise();
    const field = await screen.findByLabelText("A note of your own");
    fireEvent.change(field, { target: { value: "start with the  Sprint Goal." } });
    press("Add note");
    expect(screen.getByText("You already have that note.")).toBeInTheDocument();
    expect(field).toHaveValue("start with the  Sprint Goal.");
    expect(plans()[0].takeaways).toHaveLength(2);
    expect(toastSpy).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("live-polite")).not.toHaveTextContent("Added the note.");
    // A debrief point the takeaways hold leaves the list, with nothing written.
    press("Debrief without AI");
    const list = screen.getByRole("region", { name: "Debrief" });
    fireEvent.click(within(list).getByRole("button", { name: `Add: ${tip}` }));
    expect(screen.getByText("That point is in your takeaways already.")).toBeInTheDocument();
    expect(plans()[0].takeaways).toHaveLength(2);
    expect(toastSpy).not.toHaveBeenCalled();
    expect(logged(COACHING_STUDIO_ACTIONS.DEBRIEF_KEPT)).toEqual([]);
  });

  it("gives a note and a debrief keep their own Undo, so one never takes back the other", async () => {
    useTalkStore.setState({ practice: run() });
    await renderPractise();
    fireEvent.change(await screen.findByLabelText("A note of your own"), {
      target: { value: "Start with the Sprint Goal." },
    });
    press("Add note");
    press("Debrief without AI");
    const list = screen.getByRole("region", { name: "Debrief" });
    fireEvent.click(within(list).getByRole("button", { name: /^Add: “you should” tells them/ }));
    expect(plans()[0].takeaways.map((t) => t.kind)).toEqual(["note", "try-next"]);
    const ids = toastSpy.mock.calls.map((c) => (c[1] as { id?: string } | undefined)?.id);
    expect(new Set(ids).size).toBe(2);
    undo("Kept 1 takeaway");
    expect(plans()[0].takeaways).toEqual([
      expect.objectContaining({ kind: "note", text: "Start with the Sprint Goal." }),
    ]);
  });

  it("asks before Practise again, counts the practice and clears the talk", async () => {
    useTalkStore.setState({ practice: run() });
    await renderPractise();
    await pressWhenShown("Practise again");
    expect(
      screen.getByText("This ends the talk that's open. Its lines aren't saved.")
    ).toBeInTheDocument();
    press("End it");
    expect(stored()).toBeNull();
    expect(plans()[0].practices).toBe(1);
    expect(logged(COACHING_STUDIO_ACTIONS.PRACTICE_RUN)).toHaveLength(1);
  });

  it("deletes a practice with Undo, ending its talk", async () => {
    useTalkStore.setState({ practice: run() });
    await renderPractise();
    await pressWhenShown("Delete this practice");
    expect(plans()).toEqual([]);
    expect(stored()).toBeNull();
    expect(logged(COACHING_STUDIO_ACTIONS.PRACTICE_REMOVED)[0].payload).toEqual({
      planId: "practice_1",
    });
    undo(/^Deleted the practice/);
    expect(plans()).toHaveLength(1);
    expect(stored()).toBeNull();
  });

  it("keeps an example plan to the guide's replies and never logs it", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    useWorkspaceStore.setState({ practicePlans: [plan({ id: exampleId("practice") })] });
    await renderPractise();
    expect(
      await screen.findByText(
        "Examples use the guide's replies. Set up your own practice to have Amr play them."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(PRACTICE_AI_LINE)).toBeNull();
    sayLine("Hello.");
    press("Say it");
    expect(stored()?.guideOnly).toBe("example");
    press("Debrief without AI");
    expect(logs).toEqual([]);
  });
});

describe("the practice with Amr's AI", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
  });

  it("swaps team names out of what Say it sends and back into the reply", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            data: { line: "Did Teammate A ask you to raise this?", mood: "guarded" },
            source: "ai",
          }),
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetchMock);
    await renderPractise();
    expect(await screen.findByText(PRACTICE_AI_LINE)).toBeInTheDocument();
    sayLine("Priya Sharma asked me to talk to you.");
    press("Say it");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = String(fetchMock.mock.calls[0][1].body);
    expect(body).toContain('"task":"coaching-studio.reply"');
    expect(body).toContain("Teammate A asked me to talk to you.");
    expect(body).not.toContain("Priya");
    expect(
      await within(practiceList()).findByText("Did Priya Sharma ask you to raise this?")
    ).toBeInTheDocument();
    expect(within(practiceList()).getByText("Guarded")).toBeInTheDocument();
  });

  it("keeps the whole practice from the AI with Use the guide's replies", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderPractise();
    const toggle = await screen.findByRole("button", { name: "Use the guide's replies" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(PRACTICE_AI_LINE)).toBeNull();
    sayLine("Have you got ten minutes?");
    press("Say it");
    expect(
      within(practiceList()).getByText(SCENE_LINES["po-mid-sprint"].open[0])
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask Amr to debrief" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the support line on a word that may need it, and pauses the AI for the practice", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderPractise();
    sayLine("I think this counts as harassment.");
    expect(await screen.findByText(COACHING_SUPPORT_LINE)).toBeInTheDocument();
    expect(screen.getByText(PRACTICE_AI_PAUSED_LINE)).toBeInTheDocument();
    press("Say it");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(stored()?.guideOnly).toBe("concern");
    expect(screen.queryByRole("button", { name: "Use the guide's replies" })).toBeNull();
  });

  it("keeps the debrief from the AI too while a line that may need support is in the box", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    useTalkStore.setState({ practice: run() });
    await renderPractise();
    expect(await screen.findByRole("button", { name: "Ask Amr to debrief" })).toBeInTheDocument();
    expect(screen.getByText(PRACTICE_AI_LINE)).toBeInTheDocument();
    sayLine("I think this counts as harassment.");
    // The page says the AI is paused, so nothing offers to send.
    expect(screen.getByText(PRACTICE_AI_PAUSED_LINE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask Amr to debrief" })).toBeNull();
    expect(screen.queryByText(PRACTICE_AI_LINE)).toBeNull();
    press("Debrief without AI");
    expect(screen.getByRole("region", { name: "Debrief" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the deep link", () => {
  it("opens ?practice= on the Practise tab", async () => {
    useWorkspaceStore.setState({
      practicePlans: [
        plan(),
        plan({ id: "practice_2", scene: "skip-retro", createdAt: "2026-11-01T09:00:00.000Z" }),
      ],
    });
    window.history.replaceState(null, "", "/coaching-studio?practice=practice_2");
    render(
      <TooltipProvider>
        <LiveAnnouncerProvider>
          <CoachingStudioClient />
        </LiveAnnouncerProvider>
      </TooltipProvider>
    );
    expect(
      await screen.findByRole("heading", { name: "A team that wants to skip the retro" })
    ).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});
