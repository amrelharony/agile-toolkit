import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  CoachingAgreement,
  CoachingItem,
  CoachingSession,
} from "@/lib/stores/workspace-types";

/**
 * Coaching Studio (P3.2, sessions and agreements): the empty state and the
 * example with Clear example and Undo; starting each kind of session; each
 * model's steps with their purposes, questions and Card Decks cards;
 * OSKAR's scale and Clean Language's words and frames; actions' due days
 * and "Past its date" only once today is known; Mark done (logged, with
 * Amr's cheer) and Open again; sending a line on from your own session,
 * never from an example or a session with someone; Delete with Undo;
 * agreements: who's in it, the Agreed ticks, Mark agreed, End, Back to
 * draft, Reopen, Review due and Log a review (12 kept); the deep links;
 * the export.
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
  usePathname: () => "/coaching-studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
/** "Today", as the page sees it once it has hydrated. */
const clock = vi.hoisted(() => ({ today: "2026-12-01" }));
vi.mock("@/hooks/use-client-today", () => ({ useClientToday: () => clock.today }));
/** Makes every row "too big to save" while on. */
const bigRows = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/utils/json-bytes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/utils/json-bytes")>();
  return {
    ...actual,
    jsonBytes: (value: unknown) => (bigRows.on ? Number.MAX_SAFE_INTEGER : actual.jsonBytes(value)),
  };
});

import { CoachingStudioClient } from "@/app/(tools)/coaching-studio/coaching-studio-client";
import { buildExample } from "@/app/(tools)/coaching-studio/example";
import { sessionToMarkdown, agreementToMarkdown } from "@/app/(tools)/coaching-studio/markdown";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { readAgreements, readSessions } from "@/lib/coaching/model";
import { COACH_SELF_ONLY_LINE, COACHING_RECORDS_NOTICE } from "@/lib/site/coaching-disclosure";
import { COACHING_MAX } from "@/lib/stores/workspace-types";
import { exampleId, isExampleId } from "@/lib/utils/example-id";

// Send to…'s items load the first time a menu shows them: load them once.
beforeAll(async () => {
  await loadSendToMenuItems();
});

const ws = () => useWorkspaceStore.getState();
const sessions = () => readSessions(ws().coachingSessions ?? []);
const agreements = () => readAgreements(ws().coachingAgreements ?? []);
const byId = (id: string) => sessions().find((s) => s.id === id)!;
const agreementById = (id: string) => agreements().find((a) => a.id === id)!;
const logged = (action: string) => logs.filter((l) => l.action === action);

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
}

const AT = "2026-11-20T09:00:00.000Z";
const item = (id: string, text: string, over: Partial<CoachingItem> = {}): CoachingItem => ({
  id,
  text,
  ...over,
});
const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "My Daily Scrum",
  self: true,
  date: "2026-11-20",
  sections: {},
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const agreement = (over: Partial<CoachingAgreement> = {}): CoachingAgreement => ({
  id: "cagree_1",
  title: "Coaching Sam",
  parties: [
    { role: "coach", name: "Me" },
    { role: "coachee", name: "Sam" },
  ],
  sections: {},
  reviews: [],
  status: "draft",
  createdAt: AT,
  updatedAt: AT,
  ...over,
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

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <CoachingStudioClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
const openTab = (name: string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
/** Type into a field and press Enter. */
function enter(label: string, value: string) {
  const el = screen.getByLabelText(label);
  fireEvent.change(el, { target: { value } });
  fireEvent.keyDown(el, { key: "Enter" });
}

beforeEach(() => {
  stubResizeObserver();
  logs.length = 0;
  cheers.length = 0;
  exported.markdown = "";
  clock.today = "2026-12-01";
  bigRows.on = false;
  toastSpy.mockClear();
  window.history.replaceState(null, "", "/coaching-studio");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    coachingSessions: [],
    coachingAgreements: [],
    stanceReadings: [],
    practicePlans: [],
    teamMembers: [],
    impediments: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the page, the empty state and the example", () => {
  it("shows four tabs, the records notice and the empty state", () => {
    renderPage();
    for (const name of ["Sessions", "Practise", "Agreements", "Stances"]) {
      expect(screen.getByRole("tab", { name })).toBeInTheDocument();
    }
    expect(screen.getByText(COACHING_RECORDS_NOTICE)).toBeInTheDocument();
    expect(
      screen.getByText("No coaching session yet. Start one below, or load an example.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start session" })).toBeInTheDocument();
    expect(exported.filename).toBe("coaching-studio");
  });

  it("loads the example in all four parts, never logs it, and clears it with Undo", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    // The example loads on click.
    await waitFor(() => expect(sessions()).toHaveLength(2));
    expect(agreements()).toHaveLength(1);
    expect(ws().stanceReadings).toHaveLength(3);
    expect(ws().practicePlans).toHaveLength(1);
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /The Daily Scrum has turned into a status report/ })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(sessions()).toEqual([]);
    expect(ws().stanceReadings).toEqual([]);
    expect(ws().practicePlans).toEqual([]);
    undo("Cleared the example");
    expect(sessions().every((s) => isExampleId(s.id))).toBe(true);
    expect(sessions()).toHaveLength(2);
    expect(ws().stanceReadings).toHaveLength(3);
    expect(logs).toEqual([]);
  });

  it("gives focus to the shown tab's own button after Clear example, not a hidden tab's", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    await waitFor(() => expect(sessions()).toHaveLength(2));
    openTab("Agreements");
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    // Sessions is still in the page, hidden, with the same button in its empty state.
    expect(screen.getAllByText("Load an example")).toHaveLength(2);
    await waitFor(() =>
      expect(
        within(screen.getByRole("tabpanel", { name: "Agreements" })).getByRole("button", {
          name: "Load an example",
        })
      ).toHaveFocus()
    );
  });

  it("builds an example of made-up people, with every id an example's", () => {
    const ex = buildExample(new Date("2026-12-01T12:00:00Z"));
    const all = [...ex.sessions, ...ex.agreements, ...ex.readings, ...ex.plans];
    expect(all.every((r) => isExampleId(r.id))).toBe(true);
    // No line holds a [placeholder].
    const strings: string[] = [];
    JSON.stringify(ex, (_k, v: unknown) => {
      if (typeof v === "string") strings.push(v);
      return v;
    });
    expect(strings.filter((t) => /\[[^\]]+\]/.test(t))).toEqual([]);
    const [own, noor] = ex.sessions;
    expect(own).toMatchObject({ model: "grow", self: true, kind: "status-daily" });
    expect(noor).toMatchObject({
      model: "oskar",
      self: false,
      who: "Noor",
      scale: { now: 4, wanted: 7 },
    });
  });

  it("shows the Practise and Stances tabs' own words", async () => {
    renderPage();
    openTab("Practise");
    expect(await screen.findByText(/Practise a hard conversation here/)).toBeInTheDocument();
    openTab("Stances");
    expect(
      await screen.findByText(/Spread 20 points over where your time went/)
    ).toBeInTheDocument();
  });
});

describe("starting a session", () => {
  it("asks for a title and who it's about, then starts a GROW session about your own situation", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(screen.getByText("Give the session a title.")).toBeInTheDocument();
    expect(screen.getByText("Say who it's about.")).toBeInTheDocument();
    expect(sessions()).toEqual([]);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Our Daily Scrum" } });
    fireEvent.click(screen.getByRole("button", { name: /^About my own situation/ }));
    fireEvent.change(screen.getByLabelText("What's going on"), {
      target: { value: "It runs long." },
    });
    fireEvent.change(screen.getByLabelText("Starter"), { target: { value: "status-daily" } });
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    const [s] = sessions();
    expect(s).toMatchObject({
      model: "grow",
      self: true,
      title: "Our Daily Scrum",
      about: "It runs long.",
      kind: "status-daily",
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(logged(COACHING_STUDIO_ACTIONS.SESSION_STARTED)).toEqual([
      { action: "session_started", payload: { sessionId: s.id, model: "grow", self: true } },
    ]);
    expect(screen.getByRole("heading", { name: "Our Daily Scrum" })).toBeInTheDocument();
    for (const label of ["Goal", "Reality", "Options", "Will"]) {
      expect(screen.getByRole("textbox", { name: `Add to ${label}` })).toBeInTheDocument();
    }
    expect(
      screen.getByText("Agree what they want, from this talk and from the situation.")
    ).toBeInTheDocument();
    expect(screen.getByText("What would make this talk worth your time?")).toBeInTheDocument();
  });

  it("starts an OSKAR session with someone from the team, under an agreement, with no AI", () => {
    useWorkspaceStore.setState({
      teamMembers: [{ id: "member_sam", name: "Sam" }],
      coachingAgreements: [agreement(), agreement({ id: exampleId("a"), title: "The example's" })],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^OSKAR/ }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Backlog ownership" } });
    fireEvent.click(screen.getByRole("button", { name: /^Someone I coach/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(screen.getByText("Name the person you coach.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Who you coach/), { target: { value: "Sam" } });
    const runsUnder = screen.getByLabelText("Runs under") as HTMLSelectElement;
    // The example's agreement isn't offered to a real session.
    expect(Array.from(runsUnder.options).map((o) => o.textContent)).toEqual([
      "No agreement",
      "Coaching Sam",
    ]);
    fireEvent.change(runsUnder, { target: { value: "cagree_1" } });
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    const [s] = sessions();
    expect(s).toMatchObject({
      model: "oskar",
      self: false,
      who: "Sam",
      whoMemberId: "member_sam",
      agreementId: "cagree_1",
    });
    expect(screen.getByText(COACH_SELF_ONLY_LINE)).toBeInTheDocument();
    expect(screen.queryByLabelText("What's going on")).toBeNull();
    for (const label of ["Outcome", "Scale", "Know-how", "Affirm", "Action", "Review"]) {
      expect(screen.getByRole("textbox", { name: `Add to ${label}` })).toBeInTheDocument();
    }
    // A session with someone never sends a line on.
    expect(screen.queryAllByRole("button", { name: /^Send to…/ })).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /^Runs under: Coaching Sam/ }));
    expect(screen.getByRole("tab", { name: "Agreements" })).toHaveAttribute("data-state", "active");
  });

  it("wraps a long agreement title in Runs under rather than run off a phone", () => {
    const title = "Coaching Sam through the move from developer to Product Owner ".repeat(2).trim();
    const long = `${title} for payments`.slice(0, 120);
    expect(long).toHaveLength(120);
    useWorkspaceStore.setState({
      coachingAgreements: [agreement({ title: long })],
      coachingSessions: [session({ self: false, who: "Sam", agreementId: "cagree_1" })],
    });
    renderPage();
    const link = screen.getByRole("button", { name: `Runs under: ${long}` });
    expect(link).toHaveClass("whitespace-normal", "h-auto", "md-fine:h-auto", "max-w-full");
    expect(link).not.toHaveClass("whitespace-nowrap");
    expect(link).not.toHaveClass("md-fine:h-8");
  });

  it("points a process problem to Improve's Coach me", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "Improve" })).toHaveAttribute("href", "/improve");
  });
});

describe("a session's steps", () => {
  it("adds a line with Enter (logged), and deletes it with Undo", () => {
    useWorkspaceStore.setState({ coachingSessions: [session()] });
    renderPage();
    enter("Add to Reality", "Everyone reports to me");
    expect(byId("csession_1").sections.reality.map((i) => i.text)).toEqual([
      "Everyone reports to me",
    ]);
    expect(logged(COACHING_STUDIO_ACTIONS.LINES_ADDED)).toEqual([
      { action: "lines_added", payload: { sessionId: "csession_1", step: "reality", count: 1 } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Delete “Everyone reports to me”" }));
    expect(byId("csession_1").sections.reality).toEqual([]);
    undo("Deleted “Everyone reports to me”");
    expect(byId("csession_1").sections.reality.map((i) => i.text)).toEqual([
      "Everyone reports to me",
    ]);
  });

  it("opens More from Card Decks on a step, loading the deck's cards", async () => {
    useWorkspaceStore.setState({ coachingSessions: [session()] });
    renderPage();
    const more = screen.getByRole("button", { name: "More from Card Decks for Goal" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    const list = await screen.findByRole("list", { name: "Card Decks cards for Goal" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(
      within(list).getByText("What would a good outcome of this conversation look like?")
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Open Card Decks" })[0]).toHaveAttribute(
      "href",
      "/card-decks"
    );
  });

  it("sets OSKAR's two numbers on the 0 to 10 line", () => {
    useWorkspaceStore.setState({ coachingSessions: [session({ model: "oskar" })] });
    renderPage();
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Where things are today" })).getByRole(
        "radio",
        { name: "4" }
      )
    );
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Where you'd be happy" })).getByRole("radio", {
        name: "7",
      })
    );
    expect(byId("csession_1").scale).toEqual({ now: 4, wanted: 7 });
  });

  it("fills Clean Language's questions with their words, each with Copy", () => {
    useWorkspaceStore.setState({ coachingSessions: [session({ model: "clean" })] });
    renderPage();
    expect(screen.getByText("What is … like for you?")).toBeInTheDocument();
    enter("Add their words", "a brick wall");
    expect(byId("csession_1").words).toEqual(["a brick wall"]);
    expect(screen.getByRole("button", { name: "“a brick wall”" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText("What is “a brick wall” like for you?")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy “What is “a brick wall” like for you?”" })
    ).toBeInTheDocument();
    // Clean Language adds nothing of yours: no cards.
    expect(screen.queryByRole("button", { name: /More from Card Decks/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete “a brick wall”" }));
    expect(byId("csession_1")).not.toHaveProperty("words");
    undo("Deleted “a brick wall”");
    expect(byId("csession_1").words).toEqual(["a brick wall"]);
  });

  it("says so when their words are full, beside the field, not in its placeholder", () => {
    const words = Array.from({ length: COACHING_MAX.words }, (_, i) => `word ${i + 1}`);
    useWorkspaceStore.setState({ coachingSessions: [session({ model: "clean", words })] });
    renderPage();
    const field = screen.getByLabelText("Add their words");
    expect(field).toHaveAttribute("placeholder", "e.g. a brick wall");
    expect(field).toHaveAttribute("readonly");
    const full = `That's ${COACHING_MAX.words}, the most. Delete one to add another.`;
    expect(field).toHaveAccessibleDescription(full);
    expect(screen.getByRole("button", { name: "Add to their words" })).toHaveAccessibleDescription(
      full
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete “word 12”" }));
    expect(screen.queryByText(full)).toBeNull();
    expect(screen.getByLabelText("Add their words")).not.toHaveAttribute("readonly");
  });

  it("gives an action a due day, and says Past its date only once today is known, while open", () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session({
          sections: {
            will: [item("w1", "Ask the team"), item("w2", "Old one", { due: "2026-11-25" })],
          },
        }),
      ],
    });
    clock.today = "";
    const { unmount } = renderPage();
    expect(screen.getByText("by 25 Nov 2026")).toBeInTheDocument();
    expect(screen.queryByText("Past its date")).toBeNull();
    unmount();
    clock.today = "2026-12-01";
    renderPage();
    expect(screen.getAllByText("Past its date")).toHaveLength(1);
    const due = screen.getByLabelText("Due day for “Ask the team”");
    fireEvent.change(due, { target: { value: "2026-12-03" } });
    fireEvent.blur(due);
    expect(byId("csession_1").sections.will[0].due).toBe("2026-12-03");
    expect(screen.getByText("by 3 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText(/1 action past its date/)).toBeInTheDocument();
    // A done session isn't chased: no chip, as its header and next steps.
    fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(screen.getByText("by 25 Nov 2026")).toBeInTheDocument();
    expect(screen.queryByText("Past its date")).toBeNull();
    expect(screen.queryByText(/past its date/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open again" }));
    expect(screen.getAllByText("Past its date")).toHaveLength(1);
  });

  it("keeps a saved due day while a day is half typed, and clears it only when emptied", () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session({ sections: { will: [item("w1", "Ask the team", { due: "2026-12-10" })] } }),
      ],
    });
    renderPage();
    const due = screen.getByLabelText("Due day for “Ask the team”");
    // A browser reports a day with a part missing as "" with validity.badInput.
    const half = (bad: boolean) =>
      Object.defineProperty(due, "validity", { configurable: true, value: { badInput: bad } });
    half(true);
    fireEvent.change(due, { target: { value: "" } });
    fireEvent.blur(due);
    expect(byId("csession_1").sections.will[0].due).toBe("2026-12-10");
    expect(screen.getByRole("alert")).toHaveTextContent("Finish the date, or clear it.");
    half(false);
    fireEvent.blur(due);
    expect(byId("csession_1").sections.will[0]).not.toHaveProperty("due");
  });

  it("marks a session done (logged, with Amr's cheer), reads only, then opens again", () => {
    useWorkspaceStore.setState({
      coachingSessions: [session({ sections: { goal: [item("g1", "Calmer days")] } })],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(byId("csession_1")).toMatchObject({ status: "done" });
    expect(screen.getByText("Marked done.")).toBeInTheDocument();
    expect(logged(COACHING_STUDIO_ACTIONS.SESSION_DONE)).toEqual([
      { action: "session_done", payload: { sessionId: "csession_1", model: "grow" } },
    ]);
    expect(cheers).toEqual([["coaching-studio", "done"]]);
    expect(screen.queryByRole("textbox", { name: "Add to Goal" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open again" }));
    expect(byId("csession_1").status).toBe("open");
    expect(logged(COACHING_STUDIO_ACTIONS.SESSION_REOPENED)).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Add to Goal" })).toBeInTheDocument();
  });

  it("sends a Reality line on as an impediment, with its back-link, logged by route", () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session({
          sections: {
            reality: [item("r1", "Nobody updates the board")],
            goal: [item("g1", "Calm")],
          },
        }),
      ],
    });
    renderPage();
    // Goal lines don't send; Reality, Options and Will do.
    expect(screen.getAllByRole("button", { name: /^Send to…/ })).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole("button", { name: "Send to… Nobody updates the board" }), {
      key: "Enter",
    });
    expect(screen.getByRole("menuitem", { name: /Retro topic/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: /^Impediment/ }));
    const [imp] = ws().impediments ?? [];
    expect(imp).toMatchObject({
      title: "Nobody updates the board",
      sourceRef: { tool: "coaching-studio", id: "r1", doc: "csession_1" },
    });
    expect(byId("csession_1").sections.reality[0].sentTo).toEqual([
      expect.objectContaining({ route: "impediment", targetId: imp.id }),
    ]);
    expect(logged(COACHING_STUDIO_ACTIONS.LINE_SENT)).toEqual([
      { action: "line_sent", payload: { sessionId: "csession_1", route: "impediment" } },
    ]);
  });

  it("never sends an example's lines, and says why once", () => {
    const [own] = buildExample().sessions;
    useWorkspaceStore.setState({ coachingSessions: [own] });
    renderPage();
    const send = screen.getAllByRole("button", { name: /^Send to…/ });
    expect(send.length).toBeGreaterThan(3);
    for (const b of send) expect(b).toBeDisabled();
    // Once per sending step: Reality, Options and Will.
    expect(screen.getAllByText("Example lines aren't sent anywhere.")).toHaveLength(3);
  });

  it("deletes a session with Undo, logged, and shows the next one", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: "csession_2", title: "Older", date: "2026-11-01" }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete this session" }));
    expect(sessions().map((s) => s.id)).toEqual(["csession_2"]);
    expect(logged(COACHING_STUDIO_ACTIONS.SESSION_REMOVED)).toEqual([
      { action: "session_removed", payload: { sessionId: "csession_1" } },
    ]);
    await waitFor(() =>
      expect(screen.getByText("Older", { selector: "span[tabindex]" })).toHaveFocus()
    );
    undo("Deleted “My Daily Scrum”");
    expect(
      sessions()
        .map((s) => s.id)
        .sort()
    ).toEqual(["csession_1", "csession_2"]);
  });

  it("lists sessions newest first, each with its model, day, status and who", () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session({
          id: "csession_old",
          title: "Older",
          date: "2026-10-01",
          status: "done",
          doneAt: AT,
        }),
        session({
          id: "csession_new",
          model: "clean",
          title: "Newer",
          self: false,
          who: "Sam",
          date: "2026-11-25",
        }),
      ],
    });
    renderPage();
    const nav = screen.getByRole("navigation", { name: "Coaching sessions" });
    const buttons = within(nav)
      .getAllByRole("button")
      .filter((b) => b.hasAttribute("aria-current") || /Older|Newer/.test(b.textContent ?? ""));
    expect(buttons.map((b) => b.textContent)).toEqual([
      "NewerClean Language · 25 Nov 2026 · Open · With Sam",
      "OlderGROW · 1 Oct 2026 · Done · About me",
    ]);
    expect(buttons[0]).toHaveAttribute("aria-current", "true");
  });

  it("refuses a change that would make the session too big to save, and keeps the words", () => {
    useWorkspaceStore.setState({ coachingSessions: [session()] });
    renderPage();
    bigRows.on = true;
    enter("Add to Goal", "One more line");
    expect(
      screen.getByText(
        "This record is too big to save. Shorten or remove some lines. Nothing was saved."
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Add to Goal" })).toHaveValue("One more line");
    expect(byId("csession_1").sections).toEqual({});
    expect(logged(COACHING_STUDIO_ACTIONS.LINES_ADDED)).toEqual([]);
  });

  it("keeps changes to an example out of history", () => {
    const [own] = buildExample().sessions;
    useWorkspaceStore.setState({ coachingSessions: [own] });
    renderPage();
    enter("Add to Goal", "A calmer morning");
    fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
    expect(logs).toEqual([]);
    expect(cheers).toEqual([]);
  });
});

describe("opening something saved keeps a half-filled new form", () => {
  const title = () => screen.getByRole("textbox", { name: /^Title/ });

  it("beside the session clicked in the list", () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: "csession_2", title: "A quiet retro", date: "2026-11-10" }),
      ],
    });
    renderPage();
    const list = screen.getByRole("navigation", { name: "Coaching sessions" });
    const open = (name: RegExp) => fireEvent.click(within(list).getByRole("button", { name }));
    fireEvent.click(within(list).getByRole("button", { name: "New session" }));
    fireEvent.change(title(), { target: { value: "Moving into the PO role" } });
    open(/^A quiet retro/);
    expect(screen.getByRole("heading", { name: "A quiet retro" })).toBeInTheDocument();
    expect(title()).toHaveValue("Moving into the PO role");
    // Cancel is what drops it, and a form with nothing in it closes as before.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: /^Title/ })).not.toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "New session" }));
    expect(title()).toHaveValue("");
    open(/^My Daily Scrum/);
    expect(screen.queryByRole("textbox", { name: /^Title/ })).not.toBeInTheDocument();
  });

  it("beside the agreement opened from a session or clicked in the list", () => {
    useWorkspaceStore.setState({
      coachingSessions: [session({ self: false, who: "Sam", agreementId: "cagree_1" })],
      coachingAgreements: [agreement(), agreement({ id: "cagree_2", title: "Coaching Ana" })],
    });
    renderPage();
    openTab("Agreements");
    fireEvent.click(screen.getByRole("button", { name: "New agreement" }));
    fireEvent.change(title(), { target: { value: "Coaching a new PO" } });
    openTab("Sessions");
    fireEvent.click(screen.getByRole("button", { name: /Coaching Sam/ }));
    expect(screen.getByRole("heading", { name: "Coaching Sam" })).toBeInTheDocument();
    expect(title()).toHaveValue("Coaching a new PO");
    fireEvent.click(screen.getByRole("button", { name: /^Coaching Ana/ }));
    expect(screen.getByRole("heading", { name: "Coaching Ana" })).toBeInTheDocument();
    expect(title()).toHaveValue("Coaching a new PO");
  });

  it("when the example is loaded, and when the last session is deleted", async () => {
    renderPage();
    fireEvent.change(title(), { target: { value: "Moving into the PO role" } });
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    await waitFor(() => expect(sessions().length).toBeGreaterThan(0));
    expect(title()).toHaveValue("Moving into the PO role");
    act(() => {
      for (const s of sessions()) ws().removeCoachingSession(s.id);
    });
    expect(title()).toHaveValue("Moving into the PO role");
    // Started: the next new session is an empty form again.
    fireEvent.click(screen.getByRole("button", { name: /^About my own situation/ }));
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(sessions()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "New session" }));
    expect(title()).toHaveValue("");
  });
});

describe("Cancel on a new form", () => {
  it("goes back to the button that opened it", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [session()],
      coachingAgreements: [agreement()],
    });
    renderPage();
    for (const name of ["New session", "New agreement"]) {
      if (name === "New agreement") openTab("Agreements");
      fireEvent.click(screen.getByRole("button", { name }));
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.getByRole("button", { name })).toHaveFocus());
    }
  });
});

describe("a look at another tab keeps what was entered", () => {
  const title = () => screen.getByRole("textbox", { name: /^Title/ });
  const who = () => screen.getByRole("combobox", { name: /^Who you coach/ });
  const under = () => screen.getByRole("combobox", { name: /^Runs under/ });

  it("in a new session, which can then run under an agreement started meanwhile", () => {
    renderPage();
    fireEvent.change(title(), { target: { value: "Moving into the PO role" } });
    fireEvent.click(screen.getByRole("button", { name: /^Someone I coach/ }));
    fireEvent.change(who(), { target: { value: "Sam" } });

    openTab("Agreements");
    fireEvent.change(title(), { target: { value: "Coaching a new PO" } });
    fireEvent.change(screen.getByRole("combobox", { name: /^Person coached/ }), {
      target: { value: "Sam" },
    });
    openTab("Sessions");
    expect(title()).toHaveValue("Moving into the PO role");
    // The half-filled agreement waits too.
    openTab("Agreements");
    expect(title()).toHaveValue("Coaching a new PO");
    fireEvent.click(screen.getByRole("button", { name: "Start agreement" }));

    openTab("Sessions");
    expect(title()).toHaveValue("Moving into the PO role");
    expect(who()).toHaveValue("Sam");
    fireEvent.change(under(), { target: { value: agreements()[0].id } });
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(sessions()[0]).toMatchObject({
      title: "Moving into the PO role",
      who: "Sam",
      agreementId: agreements()[0].id,
    });
  });

  it("in a new session, without an agreement deleted meanwhile", () => {
    useWorkspaceStore.setState({ coachingAgreements: [agreement()] });
    renderPage();
    fireEvent.change(title(), { target: { value: "Moving into the PO role" } });
    fireEvent.click(screen.getByRole("button", { name: /^Someone I coach/ }));
    fireEvent.change(who(), { target: { value: "Sam" } });
    fireEvent.change(under(), { target: { value: agreement().id } });
    openTab("Agreements");
    act(() => ws().removeCoachingAgreement(agreement().id));
    openTab("Sessions");
    fireEvent.click(screen.getByRole("button", { name: "Start session" }));
    expect(sessions()[0]).toMatchObject({ title: "Moving into the PO role", who: "Sam" });
    expect(sessions()[0].agreementId).toBeUndefined();
  });

  it("in a practice being set up", async () => {
    renderPage();
    openTab("Practise");
    const about = await screen.findByRole(
      "textbox",
      { name: /^What it's about/ },
      { timeout: 5000 }
    );
    fireEvent.change(about, { target: { value: "New work arrives mid-sprint" } });
    openTab("Sessions");
    openTab("Practise");
    expect(screen.getByRole("textbox", { name: /^What it's about/ })).toHaveValue(
      "New work arrives mid-sprint"
    );
  });
});

describe("agreements", () => {
  it("starts an agreement with a sponsor (logged three-way), after asking for the people", () => {
    renderPage();
    openTab("Agreements");
    expect(
      screen.getByText("No coaching agreement yet. Start one below, or load an example.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Working Agreement" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start agreement" }));
    expect(screen.getByText("Give the agreement a title.")).toBeInTheDocument();
    expect(screen.getByText("Name the person you coach.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /^Title/ }), {
      target: { value: "Coaching a new PO" },
    });
    fireEvent.change(screen.getByLabelText(/^Person coached/), { target: { value: "Sam" } });
    fireEvent.change(screen.getByLabelText(/^Sponsor/), { target: { value: "Head of product" } });
    fireEvent.click(screen.getByRole("button", { name: "Start agreement" }));
    const [a] = agreements();
    expect(a).toMatchObject({ title: "Coaching a new PO", status: "draft" });
    expect(a.parties.map((p) => [p.role, p.name])).toEqual([
      ["coach", "Me"],
      ["coachee", "Sam"],
      ["sponsor", "Head of product"],
    ]);
    expect(logged(COACHING_STUDIO_ACTIONS.AGREEMENT_CREATED)).toEqual([
      { action: "agreement_created", payload: { agreementId: a.id, threeWay: true } },
    ]);
    expect(screen.getByRole("heading", { name: "Coaching a new PO" })).toBeInTheDocument();
  });

  it("is marked agreed only once each person ticked Agreed, then ends, reopens and goes back to draft", () => {
    useWorkspaceStore.setState({ coachingAgreements: [agreement()] });
    renderPage();
    openTab("Agreements");
    const mark = screen.getByRole("button", { name: "Mark agreed" });
    expect(mark).toHaveAttribute("aria-disabled", "true");
    // What to do shows once, beside the button, not in the status line too.
    expect(screen.getByText("Each person ticks Agreed first.")).toBeInTheDocument();
    expect(screen.getByText("A draft.")).toBeInTheDocument();
    expect(screen.queryByText(/then mark it agreed/)).toBeNull();
    fireEvent.click(mark);
    expect(agreementById("cagree_1").status).toBe("draft");
    fireEvent.click(screen.getByRole("button", { name: "Agreed: Coach" }));
    fireEvent.click(screen.getByRole("button", { name: "Agreed: Person coached" }));
    expect(screen.getByRole("button", { name: "Agreed: Coach" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText("A draft. Everyone has ticked Agreed.")).toBeInTheDocument();
    expect(screen.queryByText("Each person ticks Agreed first.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mark agreed" }));
    expect(agreementById("cagree_1").status).toBe("agreed");
    expect(logged(COACHING_STUDIO_ACTIONS.AGREEMENT_AGREED)).toEqual([
      { action: "agreement_agreed", payload: { agreementId: "cagree_1" } },
    ]);
    expect(cheers).toEqual([["coaching-studio", "agreed"]]);
    fireEvent.click(screen.getByRole("button", { name: "End agreement" }));
    expect(agreementById("cagree_1").status).toBe("ended");
    expect(logged(COACHING_STUDIO_ACTIONS.AGREEMENT_ENDED)).toHaveLength(1);
    // An ended agreement reads only.
    expect(screen.queryByRole("textbox", { name: "Add to What we hope will change" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(agreementById("cagree_1").status).toBe("agreed");
    fireEvent.click(screen.getByRole("button", { name: "Back to draft" }));
    const back = agreementById("cagree_1");
    expect(back.status).toBe("draft");
    expect(back.parties.every((p) => !p.agreedAt)).toBe(true);
    expect(logged(COACHING_STUDIO_ACTIONS.AGREEMENT_REOPENED).map((l) => l.payload)).toEqual([
      { agreementId: "cagree_1", to: "agreed" },
      { agreementId: "cagree_1", to: "draft" },
    ]);
  });

  it("keeps an agreed agreement's sections read only until it goes back to draft", () => {
    useWorkspaceStore.setState({
      coachingAgreements: [
        agreement({
          status: "agreed",
          agreedAt: AT,
          parties: [
            { role: "coach", name: "Me", agreedAt: AT },
            { role: "coachee", name: "Sam", agreedAt: AT },
          ],
          sections: { privacy: [{ id: "p1", text: "Nothing leaves the room" }] },
        }),
      ],
    });
    renderPage();
    openTab("Agreements");
    expect(
      screen.getByText(/Back to draft to change it\. Everyone ticks Agreed again\./)
    ).toBeInTheDocument();
    expect(screen.getByText("Nothing leaves the room")).toBeInTheDocument();
    for (const def of ["What we hope will change", "What stays between us", "How it ends"]) {
      expect(screen.queryByRole("textbox", { name: `Add to ${def}` })).toBeNull();
    }
    expect(screen.queryByLabelText("Why we're doing this")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete “Nothing leaves the room”/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to draft" }));
    expect(
      screen.getByRole("textbox", { name: "Add to What stays between us" })
    ).toBeInTheDocument();
  });

  it("changes a name in a draft, with a sponsor added, and clears that person's tick", () => {
    useWorkspaceStore.setState({
      coachingAgreements: [
        agreement({
          parties: [
            { role: "coach", name: "Me", agreedAt: AT },
            { role: "coachee", name: "Sam", agreedAt: AT },
          ],
        }),
      ],
    });
    renderPage();
    openTab("Agreements");
    fireEvent.click(screen.getByRole("button", { name: "Person coached: Sam. Change" }));
    fireEvent.change(screen.getByLabelText(/^Person coached/), { target: { value: "Sam Lee" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Sponsor: No sponsor. Change" }));
    fireEvent.change(screen.getByLabelText(/^Sponsor/), { target: { value: "Head of product" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const a = agreementById("cagree_1");
    expect(a.parties).toEqual([
      { role: "coach", name: "Me", agreedAt: AT },
      { role: "coachee", name: "Sam Lee" },
      { role: "sponsor", name: "Head of product" },
    ]);
    expect(screen.getByRole("button", { name: "Agreed: Sponsor" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("links a renamed person to a real team member only, never an example one", () => {
    useWorkspaceStore.setState({
      teamMembers: [
        { id: exampleId("m1"), name: "Priya" },
        { id: "member_noor", name: "Noor" },
      ],
      coachingAgreements: [agreement()],
    });
    renderPage();
    openTab("Agreements");
    fireEvent.click(screen.getByRole("button", { name: "Person coached: Sam. Change" }));
    fireEvent.change(screen.getByLabelText(/^Person coached/), { target: { value: "Priya" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(agreementById("cagree_1").parties[1]).toEqual({ role: "coachee", name: "Priya" });
    fireEvent.click(screen.getByRole("button", { name: "Person coached: Priya. Change" }));
    fireEvent.change(screen.getByLabelText(/^Person coached/), { target: { value: "Noor" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(agreementById("cagree_1").parties[1]).toEqual({
      role: "coachee",
      name: "Noor",
      memberId: "member_noor",
    });
  });

  it("fills its sections, a long purpose and lists", () => {
    useWorkspaceStore.setState({ coachingAgreements: [agreement()] });
    renderPage();
    openTab("Agreements");
    enter("Add to What we hope will change", "Sam orders the backlog alone");
    fireEvent.change(screen.getByLabelText("Why we're doing this"), {
      target: { value: "Grow into the role." },
    });
    fireEvent.blur(screen.getByLabelText("Why we're doing this"));
    const a = agreementById("cagree_1");
    expect(a.sections.goals.map((i) => i.text)).toEqual(["Sam orders the backlog alone"]);
    expect(a.sections.purpose.map((i) => i.text)).toEqual(["Grow into the role."]);
  });

  it("says Review due from its day, logs a review, and keeps the 12 newest", () => {
    const reviews = Array.from({ length: 12 }, (_, i) => ({
      at: `2026-10-${String(i + 1).padStart(2, "0")}T09:00:00.000Z`,
    }));
    useWorkspaceStore.setState({
      coachingAgreements: [
        agreement({
          status: "agreed",
          agreedAt: AT,
          parties: [
            { role: "coach", name: "Me", agreedAt: AT },
            { role: "coachee", name: "Sam", agreedAt: AT },
          ],
          reviewOn: "2026-11-28",
          reviews,
        }),
      ],
    });
    renderPage();
    openTab("Agreements");
    expect(screen.getByText("Review due")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("What you looked at"), {
      target: { value: "Still useful" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log a review" }));
    const a = agreementById("cagree_1");
    expect(a.reviews).toHaveLength(12);
    expect(a.reviews.at(-1)?.note).toBe("Still useful");
    expect(a.reviews[0].at).toBe("2026-10-02T09:00:00.000Z");
    expect(logged(COACHING_STUDIO_ACTIONS.AGREEMENT_REVIEWED)).toEqual([
      { action: "agreement_reviewed", payload: { agreementId: "cagree_1" } },
    ]);
    expect(screen.queryByText("Review due")).toBeNull();
    // That was the review day's review: the past day goes, and the page asks for the next.
    expect(a).not.toHaveProperty("reviewOn");
    expect(screen.queryByText(/Next review 28 Nov 2026/)).toBeNull();
    const day = screen.getByLabelText("Next review");
    expect(day).toHaveValue("");
    expect(day).toHaveFocus();
    expect(day).toHaveAccessibleDescription("Set the next review day.");
    fireEvent.change(day, { target: { value: "2027-01-15" } });
    fireEvent.blur(day);
    expect(agreementById("cagree_1").reviewOn).toBe("2027-01-15");
    expect(screen.queryByText("Set the next review day.")).toBeNull();
    expect(screen.getByText(/Next review 15 Jan 2027/)).toBeInTheDocument();
  });

  it("keeps the review day while a day is half typed", () => {
    useWorkspaceStore.setState({ coachingAgreements: [agreement({ reviewOn: "2026-12-10" })] });
    renderPage();
    openTab("Agreements");
    const day = screen.getByLabelText("Next review");
    Object.defineProperty(day, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.change(day, { target: { value: "" } });
    fireEvent.blur(day);
    expect(agreementById("cagree_1").reviewOn).toBe("2026-12-10");
    expect(screen.getByRole("alert")).toHaveTextContent("Finish the date, or clear it.");
  });

  it("keeps a keyboard's place as an agreement's status changes", async () => {
    useWorkspaceStore.setState({
      coachingAgreements: [
        agreement({
          parties: [
            { role: "coach", name: "Me", agreedAt: AT },
            { role: "coachee", name: "Sam", agreedAt: AT },
          ],
        }),
      ],
    });
    renderPage();
    openTab("Agreements");
    for (const [name, line] of [
      ["Mark agreed", /^Agreed/],
      ["End agreement", /^Ended/],
      ["Reopen", /^Agreed/],
      ["Back to draft", /^A draft/],
    ] as const) {
      const button = screen.getByRole("button", { name });
      button.focus();
      fireEvent.click(button);
      await waitFor(() => expect(document.activeElement).toHaveTextContent(line));
    }
  });

  it("keeps the review day when a review is logged before it", () => {
    useWorkspaceStore.setState({
      coachingAgreements: [
        agreement({
          status: "agreed",
          agreedAt: AT,
          parties: [
            { role: "coach", name: "Me", agreedAt: AT },
            { role: "coachee", name: "Sam", agreedAt: AT },
          ],
          reviewOn: "2026-12-10",
        }),
      ],
    });
    renderPage();
    openTab("Agreements");
    fireEvent.click(screen.getByRole("button", { name: "Log a review" }));
    expect(agreementById("cagree_1").reviewOn).toBe("2026-12-10");
    expect(agreementById("cagree_1").reviews).toHaveLength(1);
    expect(screen.getByLabelText("Next review")).toHaveValue("2026-12-10");
    expect(screen.queryByText("Set the next review day.")).toBeNull();
  });

  it("deletes an agreement with Undo, logged", () => {
    useWorkspaceStore.setState({ coachingAgreements: [agreement()] });
    renderPage();
    openTab("Agreements");
    fireEvent.click(screen.getByRole("button", { name: "Delete this agreement" }));
    expect(agreements()).toEqual([]);
    expect(logged(COACHING_STUDIO_ACTIONS.AGREEMENT_REMOVED)).toEqual([
      { action: "agreement_removed", payload: { agreementId: "cagree_1" } },
    ]);
    undo("Deleted “Coaching Sam”");
    expect(agreements()).toHaveLength(1);
  });
});

describe("links and the export", () => {
  it("opens ?session= on the Sessions tab and drops the parameter", async () => {
    useWorkspaceStore.setState({
      coachingSessions: [
        session(),
        session({ id: "csession_2", title: "The older one", date: "2026-11-01" }),
      ],
    });
    window.history.replaceState(null, "", "/coaching-studio?session=csession_2");
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^The older one/ })).toHaveAttribute(
        "aria-current",
        "true"
      )
    );
    expect(window.location.search).toBe("");
  });

  it("opens ?agreement= on the Agreements tab, and ?tab= on its tab", async () => {
    useWorkspaceStore.setState({ coachingAgreements: [agreement()] });
    window.history.replaceState(null, "", "/coaching-studio?tab=agreements&agreement=cagree_1");
    const { unmount } = renderPage();
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Agreements" })).toHaveAttribute(
        "data-state",
        "active"
      )
    );
    expect(screen.getByRole("heading", { name: "Coaching Sam" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
    unmount();
    window.history.replaceState(null, "", "/coaching-studio?tab=stances");
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Stances" })).toHaveAttribute("data-state", "active")
    );
  });

  it("exports the session or agreement on screen, and everything from the other tabs", () => {
    const ex = buildExample();
    useWorkspaceStore.setState({
      coachingSessions: ex.sessions,
      coachingAgreements: ex.agreements,
      stanceReadings: ex.readings,
      practicePlans: ex.plans,
    });
    renderPage();
    // The newest session shows first: the OSKAR one with Noor.
    const shown = sessions().find((s) => s.model === "oskar")!;
    expect(exported.markdown).toBe(sessionToMarkdown(shown));
    expect(exported.markdown).toContain("Scale: today 4/10, happy at 7/10");
    expect(exported.markdown).toMatch(/## Action\n\n- .+ \(by \d{1,2} [A-Z][a-z]{2} \d{4}\)/);
    expect(exported.markdown).toContain("OSKAR comes from");
    openTab("Agreements");
    expect(exported.markdown).toBe(agreementToMarkdown(agreements()[0]));
    expect(exported.markdown).toContain("| Coach | Me | Yes |");
    openTab("Stances");
    expect(exported.markdown).toContain("# Scrum Master stances");
    expect(exported.markdown).toContain("# Practice: Asking the PO to stop adding work mid-sprint");
    // A practice exports its setup and takeaways, never a talk.
    expect(exported.markdown).toContain("## Takeaways");
  });

  it("shows when a thing was done, agreed or reviewed on the person's own day", () => {
    // Local times either side of midnight: in any zone but UTC, one of
    // them falls on another UTC day.
    const justAfter = new Date(2026, 11, 4, 0, 30).toISOString();
    const justBefore = new Date(2026, 11, 3, 23, 30).toISOString();
    useWorkspaceStore.setState({
      coachingSessions: [session({ date: "2026-12-04", status: "done", doneAt: justAfter })],
      coachingAgreements: [
        agreement({
          status: "agreed",
          agreedAt: justBefore,
          parties: [
            { role: "coach", name: "Me", agreedAt: justBefore },
            { role: "coachee", name: "Sam", agreedAt: justBefore },
          ],
          reviews: [{ at: justAfter, note: "Still useful" }],
        }),
      ],
    });
    renderPage();
    expect(screen.getByText(/^Done on 4 Dec 2026\./)).toBeInTheDocument();
    openTab("Agreements");
    expect(screen.getByText(/^Agreed on 3 Dec 2026\./)).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Reviews logged" })).getByText("4 Dec 2026")
    ).toBeInTheDocument();
    expect(exported.markdown).toContain("Coaching agreement · Agreed on 3 Dec 2026");
    expect(exported.markdown).toContain("- 4 Dec 2026: Still useful");
  });
});
