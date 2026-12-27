import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COMMUNITY_PULSE_QUESTION_IDS,
  ENTITY_ROW_MAX_BYTES,
  type CommunityPulse,
  type CommunitySession,
  type CommunityTopic,
  type PracticeCommunity,
  type TrainingPlan,
} from "@/lib/stores/workspace-types";

/**
 * The Community of Practice Kit (P3.6 B): the empty state and the example,
 * starting a community, the six tabs, the charter (cards, gaps, Draft
 * without AI with accept, Undo and lines that no longer fit), people with
 * no "Add to the team", the rhythm's next days and its calendar file of six
 * single entries, topics (votes, statuses, the Quick Vote link, ideas
 * without AI, Plan a session and Planned in), sessions (log, topics done,
 * delete reopens with Undo, a removed session's topic, each takeaway's send
 * and the example's reason), the pulse (Enter counts, Save round, Undo, held
 * back under 3, no change line under 3), How it's going, the deep links,
 * the export and the too-big refusal.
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
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/community-of-practice",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
const ics = vi.hoisted(() => ({ text: "", filename: "" }));
vi.mock("@/lib/utils/export", () => ({
  exportToICS: (text: string, filename: string) => {
    ics.text = text;
    ics.filename = filename;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/realtime/supabase-client", () => ({
  isRealtimeAvailable: () => false,
  getSupabaseClient: () => null,
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {}, emitRtEvent: () => {} }));

import {
  CommunityOfPracticeClient,
  writeCommunity,
} from "@/app/(tools)/community-of-practice/community-of-practice-client";
import { COMMUNITY_TOO_BIG, dayLabel } from "@/lib/community/model";
import { EXAMPLE_COMMUNITY_ID, buildExample } from "@/app/(tools)/community-of-practice/example";
import { buildExample as buildTrainingExample } from "@/app/(tools)/training-planner/example";
import { sourceHref } from "@/lib/handoffs/sources";
import { communityToMarkdown } from "@/app/(tools)/community-of-practice/markdown";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { POLL_SHORTENED_LINE } from "@/lib/community/poll";
import { COMMUNITY_OF_PRACTICE_ACTIONS as A } from "@/lib/history/event-actions";
import { COMMUNITY_PULSE_LINE } from "@/lib/site/community-disclosure";
import { todayIso } from "@/lib/sprints/series";
import { nearCap } from "../community/near-cap";

beforeAll(async () => {
  await loadSendToMenuItems();
  await import("@/components/collab/vote-room/vote-round-panel");
  await import("@/app/(tools)/community-of-practice/pulse-room");
});

function stubResizeObserver() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
}

const ws = () => useWorkspaceStore.getState();
const communities = () => ws().practiceCommunities ?? [];
const sessions = () => ws().communitySessions ?? [];
const byId = (id: string) => communities().find((c) => c.id === id)!;

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

const AT = "2026-11-01T09:00:00.000Z";
const TODAY = todayIso();
const daysAgo = (n: number) =>
  new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const topic = (id: string, over: Partial<CommunityTopic> = {}): CommunityTopic => ({
  id,
  title: `Topic ${id}`,
  votes: 0,
  status: "open",
  createdAt: AT,
  ...over,
});
const session = (id: string, over: Partial<CommunitySession> = {}): CommunitySession => ({
  id,
  communityId: "cop_1",
  date: daysAgo(3),
  title: `Session ${id}`,
  format: "talk",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const pulseCounts = (c: number[]) =>
  Object.fromEntries(COMMUNITY_PULSE_QUESTION_IDS.map((q) => [q, c])) as CommunityPulse["counts"];

const seed = (cs: PracticeCommunity[], ss: CommunitySession[] = []) =>
  useWorkspaceStore.setState({ practiceCommunities: cs, communitySessions: ss });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <CommunityOfPracticeClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));
/** The add form's name; the Charter's own Name box is still there, hidden. */
const memberName = () => screen.getByRole("combobox", { name: "Name" });
const LOADED = { timeout: 5000 };

beforeEach(() => {
  stubResizeObserver();
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  ics.text = "";
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/community-of-practice");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    practiceCommunities: [],
    communitySessions: [],
    trainingPlans: [],
    teamMembers: [],
    decisions: [],
    impediments: [],
    workingAgreements: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the empty state and the example", () => {
  it("offers a start and the example; Load example and Clear example with Undo", async () => {
    renderPage();
    expect(
      screen.getByText("No community yet. Start one below, or load an example.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    // The example loads on click.
    await waitFor(() => expect(communities().map((c) => c.id)).toEqual([EXAMPLE_COMMUNITY_ID]));
    expect(sessions()).toHaveLength(4);
    expect(screen.getByRole("heading", { level: 2, name: /Testing guild/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(communities()).toEqual([]);
    expect(sessions()).toEqual([]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Load an example/ })).toHaveFocus()
    );
    undo("Cleared the example");
    expect(communities()).toHaveLength(1);
    expect(sessions()).toHaveLength(4);
    expect(logs).toEqual([]);
  });

  it("never sends the example's takeaways, saying why once", () => {
    const { community: c, sessions: ss } = buildExample();
    seed([c], ss);
    renderPage();
    tab("Sessions");
    const send = screen.getAllByRole("button", { name: /^Send to…/ });
    expect(send).toHaveLength(5);
    for (const b of send) expect(b).toBeDisabled();
    expect(screen.getAllByText("Example takeaways aren't sent anywhere.")).toHaveLength(1);
  });
});

describe("starting a community", () => {
  it("needs a name, then starts it getting started and logs it", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start the community" }));
    expect(screen.getByText("Name the community.")).toBeInTheDocument();
    expect(communities()).toEqual([]);
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Product chapter" } });
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "chapter" } });
    fireEvent.click(screen.getByRole("button", { name: "Start the community" }));
    const [c] = communities();
    expect(c).toMatchObject({ name: "Product chapter", kind: "chapter", status: "forming" });
    expect(c.id).toMatch(/^cop_/);
    expect(logs).toEqual([
      { action: A.COMMUNITY_CREATED, payload: { communityId: c.id, kind: "chapter" } },
    ]);
    expect(screen.getByRole("heading", { level: 2, name: /Product chapter/ })).toBeInTheDocument();
  });

  it("goes back to New community on Cancel", async () => {
    seed([community()]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New community" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "New community" })).toHaveFocus()
    );
  });

  it("shows six tabs, by role and name", () => {
    seed([community()]);
    renderPage();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Charter",
      "People and rhythm",
      "Topics",
      "Sessions",
      "Pulse",
      "How it's going",
    ]);
  });
});

describe("the charter", () => {
  it("shows a card per section, what's still to write and the credit", () => {
    seed([community()]);
    renderPage();
    for (const label of ["What we care about", "Why it matters now", "How we'll know it helps"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("Still to write")).toBeInTheDocument();
    expect(screen.getByText("“Who it's for” is empty.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Etienne Wenger-Trayner/ })).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\//)
    );
  });

  it("drafts without AI: add one or all, with Undo, and says when a line no longer fits", async () => {
    seed([community({ brief: "Testers who share what works. And more." })]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    const list = await screen.findByTestId("ai-suggestions");
    fireEvent.click(
      within(list).getByRole("button", { name: /^Add: Testers who share what works\./ })
    );
    expect(byId("cop_1").sections.domain.map((i) => i.text)).toEqual([
      "Testers who share what works.",
    ]);
    expect(logs.at(-1)).toEqual({
      action: A.CHARTER_DRAFTED,
      payload: { source: "starter", count: 1 },
    });
    undo("Added 1 drafted line");
    expect(byId("cop_1").sections.domain).toEqual([]);
    // "Why it matters now" fills up from elsewhere: its drafted line no longer fits.
    act(() => {
      ws().upsertPracticeCommunity({
        ...byId("cop_1"),
        sections: { why: Array.from({ length: 6 }, (_, i) => ({ id: `w${i}`, text: `Why ${i}` })) },
      });
    });
    fireEvent.click(within(list).getByRole("button", { name: /^Add: Today \[what's hard\]/ }));
    expect(screen.getByText("1 line didn't fit.")).toBeInTheDocument();
    expect(byId("cop_1").sections.why).toHaveLength(6);
    fireEvent.click(within(list).getByRole("button", { name: /^Add all/ }));
    expect(byId("cop_1").sections.who).toHaveLength(1);
    expect(byId("cop_1").sections.measures).toHaveLength(1);
  });

  it("saves the community's details as they change", () => {
    seed([community()]);
    renderPage();
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "resting" } });
    expect(byId("cop_1").status).toBe("resting");
    const name = screen.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Quality guild" } });
    fireEvent.blur(name);
    expect(byId("cop_1").name).toBe("Quality guild");
    expect(logs.map((l) => l.action)).toEqual([A.COMMUNITY_UPDATED, A.COMMUNITY_UPDATED]);
  });
});

describe("people and rhythm", () => {
  it("adds members from any team, never offering Add to the team, and counts them by role", () => {
    seed([community()]);
    renderPage();
    tab("People and rhythm");
    fireEvent.change(memberName(), { target: { value: "Someone Elsewhere" } });
    expect(screen.queryByRole("button", { name: /Add to the team/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Team"), { target: { value: "Mobile" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "core" } });
    fireEvent.click(screen.getByRole("button", { name: "Add member" }));
    expect(byId("cop_1").members).toEqual([
      expect.objectContaining({ name: "Someone Elsewhere", team: "Mobile", role: "core" }),
    ]);
    expect(logs.at(-1)).toEqual({ action: A.MEMBER_ADDED, payload: { members: 1 } });
    expect(screen.getByText("1 member: 1 core, 0 regular, 0 drop in.")).toBeInTheDocument();
    fireEvent.change(memberName(), { target: { value: "someone elsewhere" } });
    fireEvent.click(screen.getByRole("button", { name: "Add member" }));
    expect(screen.getByText("someone elsewhere is already a member.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Someone Elsewhere" }));
    expect(byId("cop_1").members).toEqual([]);
    undo("Removed Someone Elsewhere");
    expect(byId("cop_1").members).toHaveLength(1);
  });

  it("keeps coordinators to 3", () => {
    seed([community({ coordinators: ["A", "B", "C"] })]);
    renderPage();
    tab("People and rhythm");
    fireEvent.change(screen.getByRole("combobox", { name: "Coordinators" }), {
      target: { value: "D" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to Coordinators" }));
    expect(screen.getByText(/A community has 3 coordinators at most/)).toBeInTheDocument();
    expect(byId("cop_1").coordinators).toEqual(["A", "B", "C"]);
  });

  it("saves the rhythm, shows the next days, and makes six single calendar entries", async () => {
    seed([community()]);
    renderPage();
    tab("People and rhythm");
    expect(
      screen.getByRole("button", { name: "Add the next six sessions to your calendar" })
    ).toBeDisabled();
    expect(screen.getByText("Save a rhythm with a time first.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("How often"), { target: { value: "monthly" } });
    fireEvent.change(screen.getByLabelText("First meeting"), { target: { value: daysAgo(60) } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "12:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rhythm" }));
    expect(byId("cop_1").cadence).toEqual({ every: "monthly", from: daysAgo(60), time: "12:30" });
    expect(screen.getByText(/^Next meetings: /)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Add the next six sessions to your calendar" })
    );
    await waitFor(() => expect(ics.text).not.toBe(""));
    expect(ics.text.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(ics.text).not.toContain("RRULE");
    expect(ics.filename).toBe("testing-guild-sessions");
  });
});

describe("topics", () => {
  it("adds topics, orders them by votes, and votes with + and −", () => {
    seed([community({ topics: [topic("t1", { title: "Older", votes: 1 })] })]);
    renderPage();
    tab("Topics");
    fireEvent.change(screen.getByRole("textbox", { name: /^Topic/ }), {
      target: { value: "Contract tests" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));
    expect(logs.at(-1)).toEqual({ action: A.TOPIC_ADDED, payload: { source: "typed", count: 1 } });
    const added = byId("cop_1").topics![1];
    expect(added).toMatchObject({ title: "Contract tests", votes: 0, status: "open" });
    fireEvent.click(screen.getByRole("button", { name: "Add a vote to Contract tests" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a vote to Contract tests" }));
    expect(byId("cop_1").topics![1].votes).toBe(2);
    expect(logs.at(-1)).toEqual({ action: A.VOTES_SET, payload: { topics: 1, votes: 3 } });
    // The row stays under the pointer while it is voted on; Re-sort puts most votes first.
    const list = screen.getByRole("list", { name: "Topics of Testing guild" });
    const titles = () =>
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.querySelector("p")?.textContent);
    expect(titles()).toEqual(["Older", "Contract tests"]);
    expect(screen.getByText(/Votes changed since the last sort/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Re-sort" }));
    expect(titles()).toEqual(["Contract tests", "Older"]);
    expect(screen.queryByRole("button", { name: "Re-sort" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Take a vote from Contract tests" }));
    expect(byId("cop_1").topics![1].votes).toBe(1);
    // The same title again is refused.
    fireEvent.change(screen.getByRole("textbox", { name: /^Topic/ }), {
      target: { value: "contract  TESTS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));
    expect(screen.getByText("This community already has that topic.")).toBeInTheDocument();
  });

  it("keeps focus on a stepper that can't step, and the votes when a slip is typed", () => {
    seed([community({ topics: [topic("t1", { title: "Contract tests", votes: 1 })] })]);
    renderPage();
    tab("Topics");
    const take = screen.getByRole("button", { name: "Take a vote from Contract tests" });
    take.focus();
    fireEvent.click(take);
    expect(byId("cop_1").topics![0].votes).toBe(0);
    expect(take).toHaveAttribute("aria-disabled", "true");
    expect(take).toBeEnabled();
    expect(take).toHaveFocus();
    const box = screen.getByRole("spinbutton", { name: "Votes for Contract tests" });
    fireEvent.change(box, { target: { value: "12" } });
    fireEvent.blur(box);
    expect(byId("cop_1").topics![0].votes).toBe(12);
    // A browser reports "12-" in a number box as "" with validity.badInput.
    fireEvent.change(box, { target: { value: "" } });
    Object.defineProperty(box, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.blur(box);
    expect(byId("cop_1").topics![0].votes).toBe(12);
    expect(box).toHaveValue(12);
  });

  it("shows the votes it keeps when what is typed comes down to the same number", () => {
    seed([community({ topics: [topic("t1", { title: "Contract tests", votes: 2 })] })]);
    renderPage();
    tab("Topics");
    const votes = (text: string) => {
      const box = screen.getByRole("spinbutton", { name: "Votes for Contract tests" });
      fireEvent.change(box, { target: { value: text } });
      fireEvent.blur(box);
      return screen.getByRole("spinbutton", { name: "Votes for Contract tests" });
    };
    // Rounded to the 2 it has, then past the most and the fewest it can have.
    expect(votes("2.4")).toHaveValue(2);
    expect(votes("999")).toHaveValue(999);
    expect(votes("1500")).toHaveValue(999);
    expect(votes("0")).toHaveValue(0);
    expect(votes("-3")).toHaveValue(0);
    expect(byId("cop_1").topics![0].votes).toBe(0);
  });

  it("keeps every vote on the topic under the pointer", () => {
    seed([
      community({
        topics: ["Alpha", "Bravo", "Charlie"].map((title, i) =>
          topic(`t${i}`, { title, votes: 0, createdAt: `2026-11-0${i + 1}T09:00:00.000Z` })
        ),
      }),
    ]);
    renderPage();
    tab("Topics");
    // Three presses in one place: always the third row's own +.
    const third = () =>
      within(
        within(screen.getByRole("list", { name: "Topics of Testing guild" })).getAllByRole(
          "listitem"
        )[2]
      ).getByRole("button", { name: /^Add a vote to/ });
    for (let i = 0; i < 3; i++) fireEvent.click(third());
    expect(byId("cop_1").topics!.map((t) => [t.title, t.votes])).toEqual([
      ["Alpha", 0],
      ["Bravo", 0],
      ["Charlie", 3],
    ]);
    // Above the list, the chip would push the rows down as it shows up.
    const chip = screen.getByRole("button", { name: "Re-sort" });
    const list = screen.getByRole("list", { name: "Topics of Testing guild" });
    expect(list.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names the buttons and Training Planner in the empty backlog", () => {
    seed([community()]);
    renderPage();
    tab("Topics");
    expect(
      screen.getByText(
        "No topics yet. Use Add topic or Ideas without AI above. Open questions sent from Training Planner land here too."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add topic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ideas without AI" })).toBeInTheDocument();
  });

  it("says a full list needs a delete, since dropped topics still count", () => {
    seed([
      community({
        topics: Array.from({ length: 80 }, (_, i) =>
          topic(`f${i}`, i === 0 ? { status: "dropped" } : {})
        ),
      }),
    ]);
    renderPage();
    tab("Topics");
    fireEvent.change(screen.getByRole("textbox", { name: /^Topic/ }), {
      target: { value: "One more" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));
    expect(
      screen.getByText("This community's topic list is full (80). Delete one first.")
    ).toBeInTheDocument();
    expect(byId("cop_1").topics).toHaveLength(80);
  });

  it("sets a status, and reads a topic done in a removed session", () => {
    seed([
      community({
        topics: [topic("t1"), topic("t2", { status: "done", doneIn: "cops_gone" })],
      }),
    ]);
    renderPage();
    tab("Topics");
    expect(screen.getByText("Done (session removed)")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Status of Topic t1"), { target: { value: "dropped" } });
    expect(byId("cop_1").topics![0].status).toBe("dropped");
    // A delete has Undo, and focus lands on the backlog's heading.
    fireEvent.click(screen.getByRole("button", { name: "Delete Topic t1" }));
    expect(byId("cop_1").topics!.map((t) => t.id)).toEqual(["t2"]);
    expect(screen.getByRole("heading", { name: "Topic backlog" })).toHaveFocus();
    undo("Deleted “Topic t1”");
    expect(byId("cop_1").topics!.map((t) => t.id)).toEqual(["t1", "t2"]);
  });

  it("links a poll of the open topics in Quick Vote, numbered, after the #", async () => {
    seed([community({ topics: [topic("t1")] })]);
    renderPage();
    tab("Topics");
    expect(
      await screen.findByText("Add two open topics to vote on them in Quick Vote.")
    ).toBeInTheDocument();
    cleanup();
    seed([community({ topics: [topic("t1", { votes: 2 }), topic("t2")] })]);
    renderPage();
    tab("Topics");
    const link = await screen.findByRole("link", { name: /Vote in Quick Vote/ });
    const href = link.getAttribute("href")!;
    expect(href.startsWith("/quick-vote#")).toBe(true);
    expect(href).not.toContain("?");
    const params = new URLSearchParams(href.split("#")[1]);
    expect(params.get("options")).toBe("1. Topic t1\n2. Topic t2");
    expect(screen.getByText(POLL_SHORTENED_LINE)).toBeInTheDocument();
  });

  it("offers ideas without AI, accepted with Undo", async () => {
    seed([community()]);
    renderPage();
    tab("Topics");
    fireEvent.click(screen.getByRole("button", { name: "Ideas without AI" }));
    const list = await screen.findByTestId("ai-suggestions");
    fireEvent.click(within(list).getByRole("button", { name: /^Add: Show and tell/ }));
    expect(byId("cop_1").topics?.map((t) => t.title)).toEqual([
      "Show and tell: one thing each of us tried this month",
    ]);
    expect(logs.at(-1)).toEqual({
      action: A.TOPIC_ADDED,
      payload: { source: "starter", count: 1 },
    });
    undo("Added 1 topic");
    expect(byId("cop_1").topics).toEqual([]);
  });

  it("never offers an idea the community already has, a dropped topic included", async () => {
    seed([
      community({
        topics: [
          topic("t1", { title: "What we'd tell a new joiner on day one", status: "dropped" }),
          topic("t2", { title: "show and tell: one thing each of us tried this month" }),
        ],
      }),
    ]);
    renderPage();
    tab("Topics");
    fireEvent.click(screen.getByRole("button", { name: "Ideas without AI" }));
    const list = await screen.findByTestId("ai-suggestions");
    expect(within(list).getAllByRole("button", { name: /^Add: / }).length).toBeGreaterThan(0);
    expect(within(list).queryByRole("button", { name: /^Add: What we'd tell/ })).toBeNull();
    expect(within(list).queryByRole("button", { name: /^Add: Show and tell/ })).toBeNull();
  });

  it("plans a session in Training Planner, then says where it was planned", () => {
    const plan = {
      id: "tplan_1",
      title: "Contract tests, hands on",
      objectives: [],
      modules: [],
      sourceRef: { tool: "community-of-practice", id: "t2" },
      createdAt: AT,
      updatedAt: AT,
    } as unknown as TrainingPlan;
    seed([community({ topics: [topic("t1"), topic("t2")] })]);
    useWorkspaceStore.setState({ trainingPlans: [plan] });
    renderPage();
    tab("Topics");
    // Its name starts with the words it shows, so a voice command finds it.
    expect(screen.getByRole("link", { name: "Plan a session on this: Topic t1" })).toHaveAttribute(
      "href",
      "/training-planner?topic=t1"
    );
    expect(
      screen.getByText("Planned in Training Planner: Contract tests, hands on")
    ).toBeInTheDocument();
  });
});

describe("sessions", () => {
  const logOne = (title: string, topicTitle?: string) => {
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
    if (topicTitle) fireEvent.click(screen.getByRole("checkbox", { name: topicTitle }));
    fireEvent.change(screen.getByLabelText("How many came"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText(/^Takeaways/), {
      target: { value: "Pair across teams" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log the session" }));
  };

  it("logs a session, marks its topics done, cheers, and deleting it reopens them with Undo", () => {
    seed([community({ topics: [topic("t1"), topic("t2")] })]);
    renderPage();
    tab("Sessions");
    logOne("Pairing on tests", "Topic t1");
    const [s] = sessions();
    expect(s).toMatchObject({
      communityId: "cop_1",
      title: "Pairing on tests",
      topicIds: ["t1"],
      attendees: 7,
    });
    expect(s.takeaways?.map((t) => t.text)).toEqual(["Pair across teams"]);
    expect(byId("cop_1").topics![0]).toMatchObject({ status: "done", doneIn: s.id });
    expect(logs.at(-1)).toEqual({
      action: A.SESSION_LOGGED,
      payload: { format: "talk", topics: 1, attendees: 7 },
    });
    expect(cheers).toEqual([["community-of-practice", "done"]]);
    fireEvent.click(
      screen.getByRole("button", {
        name: `Delete the session Pairing on tests on ${dayLabel(TODAY)}`,
      })
    );
    expect(sessions()).toEqual([]);
    expect(byId("cop_1").topics![0]).toEqual(topic("t1"));
    undo("Deleted “Pairing on tests”");
    expect(sessions()).toHaveLength(1);
    expect(byId("cop_1").topics![0]).toMatchObject({ status: "done", doneIn: s.id });
  });

  it("gives each card's controls their own names, a recurring title included", () => {
    seed(
      [community()],
      [
        session("cops_1", { title: "Monthly meetup", date: daysAgo(3), createdAt: AT }),
        session("cops_2", { title: "Monthly meetup", date: daysAgo(3), createdAt: AT }),
        session("cops_3", { title: "Monthly meetup", date: daysAgo(33) }),
      ]
    );
    renderPage();
    tab("Sessions");
    const unique = (re: RegExp) => {
      const names = screen
        .getAllByRole("button", { name: re })
        .map((b) => b.getAttribute("aria-label") ?? b.textContent);
      expect(names).toHaveLength(3);
      expect(new Set(names).size).toBe(3);
      return names;
    };
    expect(unique(/^Add takeaway/)).toEqual([
      `Add takeaway to Monthly meetup on ${dayLabel(daysAgo(3))} (1 of 2)`,
      `Add takeaway to Monthly meetup on ${dayLabel(daysAgo(3))} (2 of 2)`,
      `Add takeaway to Monthly meetup on ${dayLabel(daysAgo(33))}`,
    ]);
    unique(/^Delete the session/);
    expect(screen.getAllByRole("textbox", { name: /^New takeaway for/ })).toHaveLength(3);
  });

  it("refuses a day still to come", () => {
    seed([community()]);
    renderPage();
    tab("Sessions");
    fireEvent.change(screen.getByLabelText(/^Day/), { target: { value: "2999-01-01" } });
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Later" } });
    fireEvent.click(screen.getByRole("button", { name: "Log the session" }));
    expect(screen.getByText("A session is logged once it has met.")).toBeInTheDocument();
    expect(sessions()).toEqual([]);
  });

  it("deletes and sends a takeaway of a restored session with a malformed entry", async () => {
    const restored = session("cops_1", {
      takeaways: [null, { id: "k1", text: "Pair across teams" }, { text: "no id" }],
    } as unknown as Partial<CommunitySession>);
    seed([community()], [restored]);
    renderPage();
    tab("Sessions");
    // Send to reads the takeaway's links through the reader too.
    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… Pair across teams/ }), {
      key: "Enter",
    });
    fireEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", { name: /Decision Log/ })
    );
    await waitFor(() => expect(sessions()[0].takeaways?.[0].sentTo).toHaveLength(1));
    expect(sessions()[0].takeaways?.map((t) => t.id)).toEqual(["k1"]);
    fireEvent.click(screen.getByRole("button", { name: "Delete the takeaway Pair across teams" }));
    expect(sessions()[0].takeaways).toEqual([]);
    undo("Deleted “Pair across teams”");
    expect(sessions()[0].takeaways?.map((t) => t.text)).toEqual(["Pair across teams"]);
  });

  it("sends a takeaway on as a decision, a Working Agreement rule or an impediment", async () => {
    seed(
      [community()],
      [session("cops_1", { takeaways: [{ id: "k1", text: "Pair across teams" }] })]
    );
    renderPage();
    tab("Sessions");
    fireEvent.keyDown(screen.getByRole("button", { name: /^Send to… Pair across teams/ }), {
      key: "Enter",
    });
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByRole("menuitem", { name: /Working Agreement rule/ })
    ).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /Impediment/ })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Decision Log/ }));
    await waitFor(() => expect(sessions()[0].takeaways?.[0].sentTo).toHaveLength(1));
    expect(sessions()[0].takeaways?.[0].sentTo?.[0].route).toBe("decision");
    expect(logs.at(-1)).toEqual({ action: A.TAKEAWAY_SENT, payload: { route: "decision" } });
  });
});

describe("a look at another tab keeps what was typed", () => {
  it("in Log a session, leaving out a ticked topic closed meanwhile", () => {
    seed([community({ topics: [topic("t1"), topic("t2")] })]);
    renderPage();
    tab("Sessions");
    fireEvent.change(screen.getByRole("textbox", { name: /^Title/ }), {
      target: { value: "Monthly meetup" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), {
      target: { value: "We talked for an hour." },
    });
    fireEvent.change(screen.getByRole("textbox", { name: /^Takeaways/ }), {
      target: { value: "Pair across teams\nWrite the guide" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Topic t1" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Topic t2" }));

    tab("Topics");
    expect(screen.queryByRole("textbox", { name: "Notes" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Status of Topic t2"), { target: { value: "dropped" } });
    fireEvent.change(screen.getByRole("textbox", { name: /^Topic/ }), {
      target: { value: "Test data" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));

    tab("Sessions");
    expect(screen.getByRole("textbox", { name: /^Title/ })).toHaveValue("Monthly meetup");
    expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("We talked for an hour.");
    fireEvent.click(screen.getByRole("checkbox", { name: "Test data" }));
    fireEvent.click(screen.getByRole("button", { name: "Log the session" }));
    const added = byId("cop_1").topics!.find((t) => t.title === "Test data")!;
    expect(sessions()[0]).toMatchObject({
      title: "Monthly meetup",
      topicIds: ["t1", added.id],
      takeaways: [{ text: "Pair across teams" }, { text: "Write the guide" }],
    });
    expect(byId("cop_1").topics!.find((t) => t.id === "t2")?.status).toBe("dropped");
  });

  it("in a new topic, a new member and the rhythm", () => {
    seed([community()]);
    renderPage();
    tab("Topics");
    fireEvent.change(screen.getByRole("textbox", { name: /^Topic/ }), {
      target: { value: "Contract tests" },
    });
    tab("People and rhythm");
    fireEvent.change(memberName(), { target: { value: "Sam Okafor" } });
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "45" } });
    tab("Topics");
    expect(screen.getByRole("textbox", { name: /^Topic/ })).toHaveValue("Contract tests");
    tab("People and rhythm");
    expect(memberName()).toHaveValue("Sam Okafor");
    expect(screen.getByLabelText("Minutes")).toHaveValue(45);
  });

  it("in the ideas on offer", async () => {
    seed([community()]);
    renderPage();
    tab("Topics");
    fireEvent.click(screen.getByRole("button", { name: "Ideas without AI" }));
    expect(await screen.findByTestId("ai-suggestions")).toBeVisible();
    tab("Charter");
    expect(screen.getByTestId("ai-suggestions")).not.toBeVisible();
    tab("Topics");
    expect(screen.getByTestId("ai-suggestions")).toBeVisible();
  });

  it("but shows a rhythm saved elsewhere, when none was being typed", () => {
    seed([community()]);
    renderPage();
    tab("People and rhythm");
    tab("Charter");
    act(() =>
      ws().upsertPracticeCommunity({
        ...byId("cop_1"),
        cadence: { every: "monthly", from: "2026-11-05", time: "12:30", minutes: 60 },
      })
    );
    tab("People and rhythm");
    expect(screen.getByLabelText("Minutes")).toHaveValue(60);
    // One being typed stays.
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "90" } });
    act(() =>
      ws().upsertPracticeCommunity({
        ...byId("cop_1"),
        cadence: { every: "monthly", from: "2026-11-05", time: "12:30", minutes: 75 },
      })
    );
    expect(screen.getByLabelText("Minutes")).toHaveValue(90);
  });
});

describe("a refused add keeps what was typed", () => {
  it("keeps a topic's title, detail and proposer when the community already has it", () => {
    seed([community({ topics: [topic("t1", { title: "Contract tests" })] })]);
    renderPage();
    tab("Topics");
    const title = screen.getByRole("textbox", { name: /^Topic/ });
    fireEvent.change(title, { target: { value: "contract  TESTS" } });
    fireEvent.change(screen.getByLabelText("Detail"), {
      target: { value: "Between the payment and ledger services" },
    });
    fireEvent.change(screen.getByLabelText("Proposed by"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));
    expect(screen.getByText("This community already has that topic.")).toBeInTheDocument();
    expect(title).toHaveValue("contract  TESTS");
    expect(screen.getByLabelText("Detail")).toHaveValue("Between the payment and ledger services");
    expect(screen.getByLabelText("Proposed by")).toHaveValue("Sam");
    expect(byId("cop_1").topics).toHaveLength(1);
    // Once it goes in, the form starts again.
    fireEvent.change(title, { target: { value: "Consumer-driven contracts" } });
    fireEvent.click(screen.getByRole("button", { name: "Add topic" }));
    expect(byId("cop_1").topics).toHaveLength(2);
    expect(title).toHaveValue("");
    expect(screen.getByLabelText("Detail")).toHaveValue("");
  });

  it("keeps a member's name, team and role when the community already has them", () => {
    seed([community({ members: [{ id: "m1", name: "Sam Okafor", role: "core" }] })]);
    renderPage();
    tab("People and rhythm");
    fireEvent.change(memberName(), { target: { value: "sam okafor" } });
    fireEvent.change(screen.getByLabelText("Team"), { target: { value: "Payments" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "drop-in" } });
    fireEvent.click(screen.getByRole("button", { name: "Add member" }));
    expect(screen.getByText("sam okafor is already a member.")).toBeInTheDocument();
    expect(memberName()).toHaveValue("sam okafor");
    expect(screen.getByLabelText("Team")).toHaveValue("Payments");
    expect(screen.getByLabelText("Role")).toHaveValue("drop-in");
    expect(byId("cop_1").members).toHaveLength(1);
  });

  it("leaves the day box empty while a day is half typed into it", () => {
    seed([community()]);
    renderPage();
    tab("Sessions");
    const day = screen.getByLabelText<HTMLInputElement>(/^Day/);
    expect(day.value).toBe(todayIso());
    // The box reads empty while a part is half typed; today written back into
    // it then put the rest of the digits in the wrong parts.
    fireEvent.change(day, { target: { value: "" } });
    expect(day.value).toBe("");
  });

  it("keeps the whole Log a session draft when the community can't take it", () => {
    seed([nearCap(community({ topics: [topic("t1")] }), 10)]);
    renderPage();
    tab("Sessions");
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Pairing on tests" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Topic t1" }));
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Good turnout" } });
    fireEvent.change(screen.getByLabelText(/^Takeaways/), {
      target: { value: "Pair across teams" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log the session" }));
    expect(screen.getByText(COMMUNITY_TOO_BIG)).toBeInTheDocument();
    expect(sessions()).toEqual([]);
    expect(byId("cop_1").topics![0].status).toBe("open");
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Pairing on tests");
    expect(screen.getByRole("checkbox", { name: "Topic t1" })).toBeChecked();
    expect(screen.getByLabelText("Notes")).toHaveValue("Good turnout");
    expect(screen.getByLabelText(/^Takeaways/)).toHaveValue("Pair across teams");
  });
});

describe("a write too big to save says so", () => {
  it("keeps a drafted line offered, with no Added toast, when the charter can't take it", async () => {
    seed([nearCap(community({ brief: "Testers who share what works. And more." }), 20)]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Draft without AI" }));
    const list = await screen.findByTestId("ai-suggestions");
    const add = /^Add: Testers who share what works\./;
    fireEvent.click(within(list).getByRole("button", { name: add }));
    expect(screen.getByText(COMMUNITY_TOO_BIG)).toBeInTheDocument();
    expect(toastSpy.mock.calls.some((c) => /^Added/.test(String(c[0])))).toBe(false);
    expect(within(list).getByRole("button", { name: add })).toBeInTheDocument();
    expect(byId("cop_1").sections.domain).toBeUndefined();
    expect(logs.some((l) => l.action === A.CHARTER_DRAFTED)).toBe(false);
    // Add all keeps every line too.
    const offered = within(list).getAllByRole("button", { name: /^Add: / }).length;
    fireEvent.click(within(list).getByRole("button", { name: /^Add all/ }));
    expect(within(list).getAllByRole("button", { name: /^Add: / })).toHaveLength(offered);
    expect(toastSpy.mock.calls.some((c) => /^Added/.test(String(c[0])))).toBe(false);
  });

  it("says why a coordinator wasn't added", () => {
    seed([nearCap(community({ coordinators: ["A"] }), 2)]);
    renderPage();
    tab("People and rhythm");
    fireEvent.change(screen.getByRole("combobox", { name: "Coordinators" }), {
      target: { value: "D" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to Coordinators" }));
    expect(screen.getByText(COMMUNITY_TOO_BIG)).toBeInTheDocument();
    expect(byId("cop_1").coordinators).toEqual(["A"]);
  });

  it("says why a vote wasn't counted", () => {
    seed([nearCap(community({ topics: [topic("t1", { votes: 9 })] }), 0)]);
    renderPage();
    tab("Topics");
    fireEvent.click(screen.getByRole("button", { name: "Add a vote to Topic t1" }));
    expect(screen.getByText(COMMUNITY_TOO_BIG)).toBeInTheDocument();
    expect(byId("cop_1").topics![0].votes).toBe(9);
    expect(logs).toEqual([]);
  });
});

describe("the pulse", () => {
  it("counts paper slips into a round, saves totals with Undo, and logs it", async () => {
    seed([community()]);
    renderPage();
    tab("Pulse");
    expect(screen.getByText(COMMUNITY_PULSE_LINE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take the pulse" }));
    expect(
      await screen.findByText(/Live rounds are off on this site/, {}, LOADED)
    ).toBeInTheDocument();
    const groups = screen.getAllByRole("group").filter((g) => within(g).queryByLabelText("Agree"));
    expect(groups).toHaveLength(5);
    for (const g of groups)
      fireEvent.change(within(g).getByLabelText("Agree"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Show totals" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save round" }));
    const [p] = byId("cop_1").pulses ?? [];
    expect(p).toMatchObject({ source: "count", responses: 4 });
    expect(p.counts.value).toEqual([0, 0, 0, 4, 0]);
    expect(logs.at(-1)).toEqual({
      action: A.PULSE_SAVED,
      payload: { source: "count", responses: 4 },
    });
    undo(/Saved the round/);
    expect(byId("cop_1").pulses).toEqual([]);
  });

  it("holds a mean back under 3 answers, and shows no change when the earlier pulse had fewer", () => {
    seed([
      community({
        pulses: [
          {
            id: "p1",
            at: "2026-09-01",
            source: "count",
            responses: 2,
            counts: pulseCounts([0, 0, 0, 2, 0]),
          },
          {
            id: "p2",
            at: "2026-10-01",
            source: "room",
            responses: 5,
            counts: pulseCounts([0, 0, 0, 0, 5]),
          },
        ],
      }),
    ]);
    renderPage();
    tab("Pulse");
    expect(screen.getAllByText("Held back: fewer than 3 answers")).toHaveLength(5);
    expect(screen.getAllByText("5 of 5")).toHaveLength(5);
    expect(screen.queryByText(/since the pulse before/)).toBeNull();
  });

  it("names each pulse's delete on its own, two from one day included", () => {
    const room = (id: string): CommunityPulse => ({
      id,
      at: "2026-10-01",
      source: "room",
      responses: 5,
      counts: pulseCounts([0, 0, 0, 0, 5]),
    });
    seed([community({ pulses: [room("p1"), room("p2"), { ...room("p3"), source: "count" }] })]);
    renderPage();
    tab("Pulse");
    const names = screen
      .getAllByRole("button", { name: /^Delete the pulse of/ })
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(new Set(names).size).toBe(3);
    expect(names).toContain("Delete the pulse of 1 Oct 2026, 5 answers, counted");
  });
});

describe("how it's going, deep links and the export", () => {
  it("shows the example's line, and nothing stands out for a quiet one", () => {
    const { community: c, sessions: ss } = buildExample();
    seed([c], ss);
    renderPage();
    tab("How it's going");
    expect(
      within(screen.getByRole("list", { name: "How it's going" })).getByText(
        /I've used something from here/
      )
    ).toBeInTheDocument();
    cleanup();
    seed([
      community({
        members: [
          { id: "a", name: "A", role: "core" },
          { id: "b", name: "B", role: "core" },
        ],
      }),
    ]);
    renderPage();
    tab("How it's going");
    expect(screen.getByText(/^Nothing stands out/)).toBeInTheDocument();
  });

  it("opens a topic's community on its Topics tab, and a session's on Sessions", async () => {
    seed(
      [
        community({ id: "cop_a", name: "Alpha" }),
        community({ id: "cop_b", name: "Beta", topics: [topic("tb")] }),
      ],
      [session("cops_a", { communityId: "cop_a", title: "Alpha meet" })]
    );
    window.history.replaceState(null, "", "/community-of-practice?topic=tb");
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: /Beta/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Topics" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(document.activeElement?.getAttribute("data-topic")).toBe("tb"));
    cleanup();
    window.history.replaceState(null, "", "/community-of-practice?session=cops_a");
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: /Alpha/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Sessions" })).toHaveAttribute("aria-selected", "true");
    expect(window.location.search).toBe("");
  });

  it("opens a community by ?community=, and ignores one that isn't there", async () => {
    seed([community({ id: "cop_a", name: "Alpha" }), community({ id: "cop_b", name: "Beta" })]);
    window.history.replaceState(null, "", "/community-of-practice?community=cop_b");
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: /Beta/ })).toBeInTheDocument();
    cleanup();
    window.history.replaceState(null, "", "/community-of-practice?community=cop_gone");
    renderPage();
    expect(await screen.findByRole("heading", { level: 2, name: /Alpha/ })).toBeInTheDocument();
  });

  it("shows where a topic came from, and never plans one from the example", () => {
    const { community: c, sessions: ss } = buildExample();
    seed([c], ss);
    renderPage();
    tab("Topics");
    expect(screen.getByRole("link", { name: /From training plan/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Plan a session on/ })).toBeNull();
  });

  it("links the example's sent topic to a question Training Planner's example really has", () => {
    const { community: c } = buildExample();
    const sent = (c.topics ?? []).filter((t) => t.sourceRef?.tool === "training-planner");
    expect(sent).toHaveLength(1);
    const [topic] = sent;
    const plan = buildTrainingExample().find((p) => p.id === topic.sourceRef?.doc);
    expect(plan).toBeDefined();
    const question = plan?.questions?.find((q) => q.id === topic.sourceRef?.id);
    expect(question?.text).toBe(topic.title);
    // Both sides match: the question names the topic it was sent to.
    expect(question?.sentTo).toEqual([
      expect.objectContaining({ route: "community-topic", targetId: topic.id }),
    ]);
    expect(sourceHref(topic.sourceRef)).toBe(
      `/training-planner?plan=${encodeURIComponent(plan!.id)}`
    );
  });

  it("shows how each statement moved since the pulse before, both with 3 answers", () => {
    const { community: c, sessions: ss } = buildExample();
    seed([c], ss);
    renderPage();
    tab("Pulse");
    expect(screen.getByText("2.4 of 5, down 1.3 since the pulse before")).toBeInTheDocument();
    expect(screen.getAllByText(/no change since the pulse before/).length).toBe(4);
  });

  it("says when who answered can explain a move, in the list and under How it's going", () => {
    const pulse = (id: string, at: string, use: number[]): CommunityPulse => ({
      id,
      at,
      source: "room",
      responses: 5,
      counts: { ...pulseCounts([0, 0, 0, 5, 0]), use },
    });
    const pulses = [
      pulse("p1", "2026-09-01", [0, 0, 1, 3, 1]),
      pulse("p2", "2026-10-01", [0, 0, 3, 2, 0]),
    ];
    seed([community({ pulses })]);
    renderPage();
    tab("Pulse");
    expect(
      screen.getByText("3.4 of 5, down 0.6 since the pulse before, which can be who answered")
    ).toBeInTheDocument();
    tab("How it's going");
    expect(
      screen.getByText(
        "“I've used something from here in my own team's work.” was lower than last time (4, then 3.4). With 5 answers each time, that can be who happened to answer."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/fell from/)).toBeNull();

    // Its five members all answered, both times: they moved it, so both say so.
    const members = ["Ana", "Bo", "Cas", "Dev", "Eli"].map((name, i) => ({
      id: name,
      name,
      role: i < 2 ? ("core" as const) : ("regular" as const),
    }));
    act(() => seed([community({ pulses, members })]));
    expect(
      screen.getByText(
        "“I've used something from here in my own team's work.” fell from 4 to 3.4 since the pulse before."
      )
    ).toBeInTheDocument();
    tab("Pulse");
    expect(screen.getByText("3.4 of 5, down 0.6 since the pulse before")).toBeInTheDocument();
  });

  it("links a session's format to the tool that runs it", () => {
    seed([community()]);
    renderPage();
    tab("Sessions");
    fireEvent.change(screen.getByLabelText("How it ran"), { target: { value: "lean-coffee" } });
    expect(
      screen.getByRole("link", { name: "Run it in Retro with the Lean Coffee format" })
    ).toHaveAttribute("href", "/retro");
  });

  it("exports the community shown as Markdown", () => {
    const { community: c, sessions: ss } = buildExample();
    seed([c], ss);
    renderPage();
    expect(exported.filename).toBe("community-testing-guild");
    expect(exported.markdown).toBe(communityToMarkdown(c, ss, { today: TODAY }));
    expect(exported.markdown).toContain("# Testing guild");
    expect(exported.markdown).toContain("| Priya Raman | Payments | Core |");
    expect(exported.markdown).toContain("Etienne Wenger-Trayner");
  });

  it("refuses a change too big to save, and deletes a community with its sessions, with Undo", () => {
    seed([community()], [session("cops_1")]);
    // Every tab writes through this: a row past one synced row's size is refused, nothing written.
    expect(
      writeCommunity("cop_1", (cur, now) => ({
        ...cur,
        brief: "x".repeat(ENTITY_ROW_MAX_BYTES),
        updatedAt: now,
      }))
    ).toEqual({ ok: false, message: COMMUNITY_TOO_BIG });
    expect(COMMUNITY_TOO_BIG).toBe(
      "This community is too big to save. Shorten or remove some lines. Nothing was saved."
    );
    expect(byId("cop_1").brief).toBeUndefined();
    expect(writeCommunity("cop_gone", (cur) => cur)).toEqual({
      ok: false,
      message: "This community isn't here any more.",
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete community" }));
    expect(communities()).toEqual([]);
    expect(sessions()).toEqual([]);
    expect(logs.at(-1)).toEqual({ action: A.COMMUNITY_REMOVED, payload: { communityId: "cop_1" } });
    undo("Deleted “Testing guild”");
    expect(communities()).toHaveLength(1);
    expect(sessions()).toHaveLength(1);
  });
});
